#!/usr/bin/env python3
"""
Test script to verify the vector store caching functionality
"""
import os
import sys
import time
from pathlib import Path

# Add the app directory to Python path
APP_DIR = Path(__file__).parent / "app"
sys.path.append(str(APP_DIR))

from app.services.chatbot import (
    compute_docs_hash, 
    is_cache_valid, 
    build_retrieval_chain,
    VECTOR_STORE_CACHE_PATH,
    DOCS_HASH_FILE
)

def test_caching():
    print("=== Testing Vector Store Caching ===\n")
    
    # Test 1: Check initial state
    print("1. Initial cache state:")
    print(f"   Cache directory exists: {VECTOR_STORE_CACHE_PATH.exists()}")
    print(f"   Hash file exists: {DOCS_HASH_FILE.exists()}")
    print(f"   Cache valid: {is_cache_valid()}")
    
    # Test 2: Compute docs hash
    print(f"\n2. Computing docs hash...")
    start_time = time.time()
    docs_hash = compute_docs_hash()
    hash_time = time.time() - start_time
    print(f"   Docs hash: {docs_hash}")
    print(f"   Hash computation time: {hash_time:.2f}s")
    
    # Test 3: Build retrieval chain (first time - should create cache)
    print(f"\n3. Building retrieval chain (first time)...")
    start_time = time.time()
    build_retrieval_chain()
    first_build_time = time.time() - start_time
    print(f"   First build time: {first_build_time:.2f}s")
    print(f"   Cache directory exists after build: {VECTOR_STORE_CACHE_PATH.exists()}")
    print(f"   Cache valid after build: {is_cache_valid()}")
    
    # Test 4: Build retrieval chain (second time - should use cache)
    print(f"\n4. Building retrieval chain (second time - should be faster)...")
    start_time = time.time()
    build_retrieval_chain()
    second_build_time = time.time() - start_time
    print(f"   Second build time: {second_build_time:.2f}s")
    
    # Test 5: Compare times
    print(f"\n5. Performance comparison:")
    if first_build_time > 0 and second_build_time > 0:
        speedup = first_build_time / second_build_time
        print(f"   Speedup: {speedup:.2f}x faster with cache")
        if speedup > 2:
            print("   ✅ Cache is working well!")
        else:
            print("   ⚠️  Cache speedup is marginal")
    else:
        print("   ⚠️  Could not measure performance difference")

if __name__ == "__main__":
    try:
        test_caching()
    except Exception as e:
        print(f"Error during testing: {e}")
        import traceback
        traceback.print_exc()
