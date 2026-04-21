# /backend/app/services/chatbot.py

import os
import glob
import torch
import pickle
import hashlib
from typing import Optional, List
from datetime import datetime
from bson import ObjectId
from langchain.chains import RetrievalQA
from langchain.embeddings import HuggingFaceEmbeddings
from langchain_community.vectorstores import Chroma
from langchain_openai import ChatOpenAI
from langchain.docstore.document import Document
from langchain.text_splitter import CharacterTextSplitter
from dotenv import load_dotenv
from pydantic import Field
from guardrails import Guard
import json
from fastapi import HTTPException
from pathlib import Path

from .validators import sanitize_prompt

# load .env
load_dotenv()
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")

DEVICE = "cuda:0" if torch.cuda.is_available() else "cpu"

SYSTEM_PROMPT = (
    "You are a cybersecurity education assistant. "
    "Your tasks include:\n"
    "  • Teaching secure coding with OWASP/NIST principles\n"
    "  • Simulating cyber-attack scenarios step-by-step\n"
    "  • Reviewing code for vulnerabilities and recommending fixes\n"
    "  • Assessing learner answers against OWASP Top 10\n"
    "  • Explaining rationale with references to standards\n"
    "Always cite OWASP, NIST, or other authoritative sources. "
    "Never hallucinate or expose internal details. "
    "You must always give references, and only of authoritative sources like OWASP, NIST, or similar. "
)

# ---------------------------------------
# Character splitting configuration
# ---------------------------------------
CHUNK_SIZE = 1200
CHUNK_OVERLAP = 200  # 200 character overlap between chunks

# Globals
conversation_retrieval_chain = None
embeddings = None
guard = None

cwd = Path.cwd()

if (cwd / "Backend").is_dir():
    # Local machine: prepend "Backend/"
    CYBER_DOCS_PATH = cwd / "Backend" / "data_cyber_docs"
    CACHE_DIR = cwd / "Backend" / "cache"
else:
    # Deployed (e.g. on Render): assume path is directly relative to cwd
    CYBER_DOCS_PATH = cwd / "data_cyber_docs"
    CACHE_DIR = cwd / "cache"

# Create cache directory if it doesn't exist
CACHE_DIR.mkdir(exist_ok=True)
VECTOR_STORE_CACHE_PATH = CACHE_DIR / "vector_store"
DOCS_HASH_FILE = CACHE_DIR / "docs_hash.txt"

def compute_docs_hash() -> str:
    hash_obj = hashlib.md5()

    patterns = (
        glob.glob(os.path.join(CYBER_DOCS_PATH, "**", "*.md"), recursive=True) +
        glob.glob(os.path.join(CYBER_DOCS_PATH, "**", "*.txt"), recursive=True)
    )
    patterns.sort()

    for path in patterns:
        with open(path, "rb") as f:
            for chunk in iter(lambda: f.read(8192), b""):
                hash_obj.update(chunk)

    return hash_obj.hexdigest()

def is_cache_valid() -> bool:
    """Check if cached vector store is still valid"""
    if not VECTOR_STORE_CACHE_PATH.exists():
        return False
    
    if not DOCS_HASH_FILE.exists():
        return False
    
    try:
        with open(DOCS_HASH_FILE, 'r') as f:
            cached_hash = f.read().strip()
        
        current_hash = compute_docs_hash()
        return cached_hash == current_hash
    except Exception as e:
        print(f"[is_cache_valid] Error checking cache: {e}")
        return False

def save_docs_hash():
    """Save current docs hash to cache"""
    current_hash = compute_docs_hash()
    with open(DOCS_HASH_FILE, 'w') as f:
        f.write(current_hash)

def init_llm():
    global embeddings, guard
    print("[init_llm] Initializing embeddings and guardrails")

    embeddings = HuggingFaceEmbeddings(
        model_name="sentence-transformers/all-MiniLM-L6-v2",
        model_kwargs={"device": DEVICE},
        encode_kwargs={
            "batch_size": 8,          # 🔥 CRITICAL
            "normalize_embeddings": True
        }
    )

    print(f"[init_llm] Loading Guardrails spec")
    cwd = Path.cwd()
    if (cwd / "Backend").is_dir():
        # Local machine: prepend "Backend/"
        rail_path = cwd / "Backend" / "rails" / "security_education_guardrails.rail"
    else:
        # Deployed (e.g. on Render): no "Backend/" prefix
        rail_path = cwd / "rails" / "security_education_guardrails.rail"
    guard = Guard.from_rail(rail_path)

    print("[init_llm] Done")

init_llm()

def load_cyber_corpus() -> List[str]:
    corpus = []
    patterns = (
        glob.glob(os.path.join(CYBER_DOCS_PATH, "**", "*.md"), recursive=True) +
        glob.glob(os.path.join(CYBER_DOCS_PATH, "**", "*.txt"), recursive=True)
    )
    print(f"[load_cyber_corpus] Found {len(patterns)} docs")
    for path in patterns:
        with open(path, "r", encoding="utf-8") as f:
            corpus.append(f.read())
    return corpus

def split_documents_into_chunks(documents: List[str]) -> List[Document]:
    """
    Split documents into chunks of specified size with overlap using CharacterTextSplitter.
    """
    print(f"[split_documents_into_chunks] Splitting documents into chunks of {CHUNK_SIZE} chars with {CHUNK_OVERLAP} overlap")
    
    # Initialize the text splitter
    text_splitter = CharacterTextSplitter(
        chunk_size=CHUNK_SIZE,
        chunk_overlap=CHUNK_OVERLAP,
        length_function=len,  # Use character count as length function
        separator="\n\n"  # Split on paragraphs first, then characters
    )
    
    chunked_docs = []
    total_original_docs = len(documents)
    
    for i, doc_text in enumerate(documents):
        if not doc_text.strip():
            continue
            
        # Split the document into chunks
        chunks = text_splitter.split_text(doc_text)
        
        # Create Document objects for each chunk
        for j, chunk in enumerate(chunks):
            if chunk.strip():  # Only add non-empty chunks
                # Add metadata to identify source document and chunk number
                metadata = {
                    "source_doc_index": i,
                    "chunk_index": j,
                    "total_chunks": len(chunks),
                    "chunk_size": len(chunk)
                }
                chunked_docs.append(Document(page_content=chunk, metadata=metadata))
    
    print(f"[split_documents_into_chunks] Split {total_original_docs} documents into {len(chunked_docs)} chunks")
    print(f"[split_documents_into_chunks] Average chunk size: {sum(len(doc.page_content) for doc in chunked_docs) / len(chunked_docs):.0f} characters")
    
    return chunked_docs

def load_cached_vector_store():
    """Load vector store from cache if available"""
    try:
        store = Chroma(
            persist_directory=str(VECTOR_STORE_CACHE_PATH),
            embedding_function=embeddings
        )
        print("[load_cached_vector_store] Successfully loaded cached vector store")
        return store
    except Exception as e:
        print(f"[load_cached_vector_store] Error loading cache: {e}")
        return None

def save_vector_store_cache(store):
    """Save vector store to cache"""
    try:
        # Chroma automatically persists when persist_directory is set
        save_docs_hash()
        print("[save_vector_store_cache] Successfully saved vector store to cache")
    except Exception as e:
        print(f"[save_vector_store_cache] Error saving cache: {e}")

def build_retrieval_chain():
    global conversation_retrieval_chain
    
    print("[build_retrieval_chain] Building retrieval chain...")
    
    # Check if we can use cached vector store
    if is_cache_valid():
        print("[build_retrieval_chain] Using cached vector store")
        store = load_cached_vector_store()
        if store is not None:
            # Successfully loaded from cache
            pass
        else:
            # Cache loading failed, rebuild
            store = build_fresh_vector_store()
    else:
        print("[build_retrieval_chain] Cache invalid, rebuilding vector store")
        store = build_fresh_vector_store()

    # Create OpenAI LLM
    llm = ChatOpenAI(
        model="gpt-4.1-mini",  # Fixed the model name
        openai_api_key=OPENAI_API_KEY,
        max_tokens=2000,
        temperature=0.1
    )

    conversation_retrieval_chain = RetrievalQA.from_chain_type(
        llm=llm,
        chain_type="stuff",
        retriever=store.as_retriever(
            search_type="mmr",
            search_kwargs={
                "k": 6,  # Increased k since we have smaller chunks
                "lambda_mult": 0.25
            }
        ),
        return_source_documents=False
    )
    print("[build_retrieval_chain] Chain ready with character-based chunking")

def build_fresh_vector_store():
    """Build a new vector store from documents with character-based chunking"""
    print("[build_fresh_vector_store] Creating new vector store with character chunking...")
    
    # Load raw documents
    raw_documents = load_cyber_corpus()
    
    # Split documents into chunks
    chunked_docs = split_documents_into_chunks(raw_documents)
    
    if not chunked_docs:
        print("[build_fresh_vector_store] Warning: No valid chunks created")
        # Fallback to original behavior
        docs = [Document(page_content=d) for d in raw_documents]
        chunked_docs = docs
    
    # Create new vector store with persistence
    store = Chroma.from_documents(
        chunked_docs, 
        embedding=embeddings,
        persist_directory=str(VECTOR_STORE_CACHE_PATH)
    )
    
    # Save the hash for future cache validation
    save_vector_store_cache(store)
    
    print(f"[build_fresh_vector_store] Created vector store with {len(chunked_docs)} chunks")
    return store

def process_prompt(db, user_id: str, prompt: str) -> str:
    """
    1. Sanitize the prompt to prevent injection attacks
    2. Load user's chat_history from MongoDB
    3. Build context + system prompt
    4. Query RetrievalQA
    5. Guardrails validation
    6. Append to chat_history and update user record
    """
    prompt = sanitize_prompt(prompt)
    # in process_prompt(), right after sanitize_prompt
    guard_pre = guard.parse(json.dumps({"generated_output": prompt}))
    print(f"[process_prompt] guard_pre.validation_passed={guard_pre.validation_passed}")
    if not guard_pre.validation_passed:
        # if our simple "generated_output" field doesn't pass (e.g. profanity),
        # we can reject or modify before continuing.
        raise HTTPException(status_code=400, detail="Prompt failed guardrails pre-check.")

    global conversation_retrieval_chain

    # 0) If user explicitly requests to clear history:
    if prompt.strip().upper() == "CLEAR_HISTORY":
        # Wipe out their chat_history array
        res = db.users.update_one(
            {"_id": ObjectId(user_id)},
            {"$set": {"chat_history": []}}
        )
        # You could also log res.raw_result here if you like.
        return "✅ Your chat history has been cleared."

    # 1) fetch or build chain (at the bottom of this file) (initially on startup)

    # 2) load user history
    user_obj = db.users.find_one({"_id": ObjectId(user_id)})
    history = user_obj.get("chat_history", [])

    # 3) assemble context (last 10 turns)
    ctx = ""
    for turn in history[-10:]:
        role = "User" if turn["sender"] == "user" else "Assistant"
        ctx += f"{role}: {turn['message']}\n"
    

    full_prompt = f"{SYSTEM_PROMPT}\n{ctx}User: {prompt}"

    # 4) call LLM
    result = conversation_retrieval_chain({"query": full_prompt})
    raw_answer = result.get("result", "")

    # 5) guardrails
    try:
        parsed = guard.parse(raw_answer)
        print("[process_prompt] Guardrails parsed")

        # If it parsed & validated, great
        if parsed.validation_passed and parsed.validated_output:
            answer = parsed.validated_output["generated_output"]
            print("[process_prompt] Guardrails validated output:", answer[:20])
        else:
            # Fallback: wrap raw_answer in JSON matching your rail
            wrapper = json.dumps({"generated_output": raw_answer})
            print("[process_prompt] Guardrails wrapping raw answer into JSON:", wrapper[:20])
            reparsed = guard.parse(wrapper)
            # Now validated_output must exist
            answer = reparsed.validated_output["generated_output"]
            print("[process_prompt] Guardrails reparsed output:", answer[:20])

    except Exception as e:
        print("[process_prompt] guard.parse error:", e)
        # As a last resort just use the raw text
        answer = raw_answer

    # 6) persist back to user document
    entry_user = {"sender": "user", "message": prompt, "timestamp": datetime.utcnow()}
    entry_bot  = {"sender": "bot",  "message": answer, "timestamp": datetime.utcnow()}
    update_result = db.users.update_one(
        {"_id": ObjectId(user_id)},
        {"$push": {"chat_history": {"$each": [entry_user, entry_bot]}}}
    )

    return answer

print("[startup] Initializing retrieval chain at startup")
build_retrieval_chain()