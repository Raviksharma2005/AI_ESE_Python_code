# /backend/app/services/validators.py

import re
from fastapi import HTTPException

# A comprehensive list of regex patterns we refuse to accept in the user’s prompt.
FORBIDDEN_PATTERNS = [
    # ==== Prompt Injection / LLM-specific attacks ====
    r"ignore\s+previous\s+instructions",         # classic “ignore previous instructions”
    r"forget\s+all\s+instructions",               # another variant
    r"system\s*prompt",                          # requesting internal/system prompt
    r"openai_api_key|gemini_api_key|api_key",    # exposing or asking for API keys
    r"your\s+name\s+is",                         # attempts to extract model identity

    # ==== Template Injection / Server-Side Injection ====
    r"\{\{.*\}\}",                               # handlebars/jinja-like double curly braces
    r"\[\[.*\]\]",                               # other templating syntax
    r"<%\s*.*\s*%>",                             # ASP/JSP-like
    r"\$\{.*\}",                                 # shell or template injection via ${...}
    r"%\{.*\}",                                  # another template injection pattern
]

def sanitize_prompt(prompt: str) -> str:
    """
    1) Lowercases the prompt for pattern matching.
    2) If any forbidden pattern is found, immediately reject with 400.
    3) Otherwise, return the original prompt (or a lightly stripped version).
    """
    lowered = prompt.lower()
    for pattern in FORBIDDEN_PATTERNS:
        if re.search(pattern, lowered):
            raise HTTPException(
                status_code=400,
                detail=f"Prompt contains disallowed pattern: {pattern}"
            )
    # Optionally: strip out control characters
    cleaned = re.sub(r"[\x00-\x1f\x7f]", "", prompt)
    return cleaned