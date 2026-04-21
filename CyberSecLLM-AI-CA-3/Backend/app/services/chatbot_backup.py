# /backend/app/services/chatbot.py

import os
import glob
import torch
import pickle
import hashlib
from typing import Optional, List
from     print("[init_llm] Initializing embeddings and guardrails")

    embeddings = HuggingFaceEmbeddings(
        model_name="sentence-transformers/all-MiniLM-L6-v2",
        model_kwargs={"device": DEVICE}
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

    print("[init_llm] Done")time
from bson import ObjectId
from langchain.chains import RetrievalQA
from langchain.embeddings import HuggingFaceEmbeddings
from langchain.vectorstores import Chroma
from langchain_openai import ChatOpenAI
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
    "Your tasks include:
"
    "  • Teaching secure coding with OWASP/NIST principles
"
    "  • Simulating cyber-attack scenarios step-by-step
"
    "  • Reviewing code for vulnerabilities and recommending fixes
"
    "  • Assessing learner answers against OWASP Top 10
"
    "  • Explaining rationale with references to standards
"
    "Always cite OWASP, NIST, or other authoritative sources. "
    "Never hallucinate or expose internal details."
    "You must always give references, and only of authoritative sources like OWASP, NIST, or similar. "
)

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

# Globals
conversation_retrieval_chain = None
embeddings = None
guard = None

cwd = Path.cwd()

if (cwd / "Backend").is_dir():
    # Local machine: prepend “Backend/”
    CYBER_DOCS_PATH = cwd / "Backend" / "data_cyber_docs"
else:
    # Deployed (e.g. on Render): assume path is directly relative to cwd
    CYBER_DOCS_PATH = cwd / "data_cyber_docs"

# Create cache directory if it doesn't exist
CACHE_DIR.mkdir(exist_ok=True)
VECTOR_STORE_CACHE_PATH = CACHE_DIR / "vector_store"
DOCS_HASH_FILE = CACHE_DIR / "docs_hash.txt"

def compute_docs_hash() -> str:
    """Compute hash of all cyber docs to detect changes"""
    hash_obj = hashlib.md5()
    
    # Get all doc files
    patterns = (
        glob.glob(os.path.join(CYBER_DOCS_PATH, "**", "*.md"), recursive=True) +
        glob.glob(os.path.join(CYBER_DOCS_PATH, "**", "*.txt"), recursive=True)
    )
    
    # Sort to ensure consistent hashing
    patterns.sort()
    
    for path in patterns:
        # Include file path and modification time in hash
        stat = os.stat(path)
        hash_obj.update(f"{path}:{stat.st_mtime}".encode('utf-8'))
        
        # Also include file content hash
        with open(path, "rb") as f:
            for chunk in iter(lambda: f.read(4096), b""):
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
    os.environ["GEMINI_API_KEY"] = GEMINI_API_KEY

    embeddings = HuggingFaceEmbeddings(
        model_name="sentence-transformers/all-MiniLM-L6-v2",
        model_kwargs={"device": DEVICE}
    )

    print(f"[init_llm] Loading Guardrails spec")
    cwd = Path.cwd()
    if (cwd / "Backend").is_dir():
        # Local machine: prepend “Backend/”
        rail_path = cwd / "Backend" / "rails" / "security_education_guardrails.rail"
    else:
        # Deployed (e.g. on Render): no “Backend/” prefix
        rail_path = cwd / "rails" / "security_education_guardrails.rail"
    guard = Guard.from_rail(rail_path)

    os.environ.pop("GEMINI_API_KEY", None)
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

def build_retrieval_chain():
    global conversation_retrieval_chain

    from langchain.docstore.document import Document
    docs = [Document(page_content=d) for d in load_cyber_corpus()]

    store = Chroma.from_documents(docs, embedding=embeddings)
    conversation_retrieval_chain = RetrievalQA.from_chain_type(
        llm=GeminiLLM(
            model_name="gemini-2.5-flash-preview-05-20",
            api_key=GEMINI_API_KEY,
            max_tokens=600,
            temperature=0.1
        ),
        chain_type="stuff",
        retriever=store.as_retriever(
            search_type="mmr",
            search_kwargs={"k": 6, "lambda_mult": 0.25}
        ),
        return_source_documents=False
    )
    print("[build_retrieval_chain] Chain ready")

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
        # if our simple “generated_output” field doesn’t pass (e.g. profanity),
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

    # 1) fetch or build chain
    if conversation_retrieval_chain is None:
        build_retrieval_chain()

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
