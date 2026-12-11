import os
from typing import Optional

import requests
from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from ml_engine import (
    compute_hybrid_matches,
    optimize_crew_team,
    parse_query_intent,
)

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY", "")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")

app = FastAPI(title="FilmCrew Hybrid AI Engine")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class SearchRequest(BaseModel):
    query: str


@app.get("/")
def health_check():
    return {
        "status": "FilmCrew Hybrid AI Engine Running",
        "gemini_configured": bool(GEMINI_API_KEY and len(GEMINI_API_KEY.strip()) >= 15),
    }


@app.post("/api/ai-search")
def ai_search(
    body: SearchRequest,
    authorization: Optional[str] = Header(default=None),
):
    query = body.query.strip()
    if not query:
        raise HTTPException(status_code=400, detail="Search query cannot be empty.")

    if not SUPABASE_URL or not SUPABASE_ANON_KEY:
        raise HTTPException(
            status_code=500,
            detail="Backend .env is missing SUPABASE_URL or SUPABASE_ANON_KEY.",
        )

    headers = {
        "apikey": SUPABASE_ANON_KEY,
        "Authorization": authorization or f"Bearer {SUPABASE_ANON_KEY}",
    }

    try:
        res = requests.get(
            f"{SUPABASE_URL}/rest/v1/profiles?select=*",
            headers=headers,
            timeout=10,
        )
        res.raise_for_status()
        profiles = res.json()
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Could not fetch profiles from Supabase: {str(exc)}",
        )

    intent, parser_used = parse_query_intent(query, GEMINI_API_KEY)
    ranked_profiles = compute_hybrid_matches(query, profiles, intent)
    optimal_team = optimize_crew_team(ranked_profiles, intent)

    return {
        "query": query,
        "parser_used": parser_used,
        "parsed_intent": intent,
        "optimal_team": optimal_team,
        "ranked_profiles": ranked_profiles,
    }