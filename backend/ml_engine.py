import json
import re
from itertools import product
from typing import Any, Dict, List, Optional, Tuple

import requests
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

CRAFTS_24 = [
    "Director",
    "Producer",
    "Story & Screenplay Writer",
    "Dialogue Writer",
    "Cinematographer (DOP)",
    "Editor",
    "Music Director",
    "Lyricist",
    "Playback Singer",
    "Actor / Artist",
    "Art Director / Production Designer",
    "Costume Designer",
    "Makeup Artist",
    "Hair Stylist",
    "Stunt Master / Action Choreographer",
    "Dance Choreographer",
    "Sound Designer / Audiographer",
    "Dubbing Artist",
    "VFX / CGI Artist",
    "DI / Colorist",
    "Production Manager / Executive",
    "Still Photographer",
    "Publicity & Poster Designer",
    "Lightman / Gaffer",
]

CRAFT_SYNONYMS = {
    "director": "Director",
    "filmmaker": "Director",
    "producer": "Producer",
    "writer": "Story & Screenplay Writer",
    "screenplay": "Story & Screenplay Writer",
    "script": "Story & Screenplay Writer",
    "dialogue": "Dialogue Writer",
    "dop": "Cinematographer (DOP)",
    "cinematographer": "Cinematographer (DOP)",
    "camera": "Cinematographer (DOP)",
    "cameraman": "Cinematographer (DOP)",
    "editor": "Editor",
    "editing": "Editor",
    "music": "Music Director",
    "bgm": "Music Director",
    "composer": "Music Director",
    "lyricist": "Lyricist",
    "singer": "Playback Singer",
    "actor": "Actor / Artist",
    "actress": "Actor / Artist",
    "artist": "Actor / Artist",
    "cast": "Actor / Artist",
    "art director": "Art Director / Production Designer",
    "production designer": "Art Director / Production Designer",
    "costume": "Costume Designer",
    "makeup": "Makeup Artist",
    "hair": "Hair Stylist",
    "stunt": "Stunt Master / Action Choreographer",
    "fight": "Stunt Master / Action Choreographer",
    "choreographer": "Dance Choreographer",
    "dance": "Dance Choreographer",
    "sound": "Sound Designer / Audiographer",
    "sfx": "Sound Designer / Audiographer",
    "dubbing": "Dubbing Artist",
    "vfx": "VFX / CGI Artist",
    "cgi": "VFX / CGI Artist",
    "colorist": "DI / Colorist",
    "di": "DI / Colorist",
    "grading": "DI / Colorist",
    "production manager": "Production Manager / Executive",
    "photographer": "Still Photographer",
    "poster": "Publicity & Poster Designer",
    "publicity": "Publicity & Poster Designer",
    "lightman": "Lightman / Gaffer",
    "gaffer": "Lightman / Gaffer",
    "lighting": "Lightman / Gaffer",
}

KNOWN_GENRES = [
    "Thriller",
    "Action",
    "Comedy",
    "Drama",
    "Horror",
    "Romance",
    "Sci-Fi",
    "Documentary",
]

KNOWN_CITIES = [
    "Hyderabad",
    "Tirupati",
    "Puttur",
    "Vijayawada",
    "Visakhapatnam",
    "Vizag",
    "Chennai",
    "Bengaluru",
    "Bangalore",
    "Mumbai",
    "Remote",
]


def _extract_budget_regex(text: str) -> Optional[int]:
    lower = text.lower()
    if any(w in lower for w in ["free", "zero budget", "no budget", "student collab"]):
        return 0

    lakh_match = re.search(r"(\d+(?:\.\d+)?)\s*(?:lakh|lakhs|lac|lacs)", lower)
    if lakh_match:
        return int(float(lakh_match.group(1)) * 100000)

    k_match = re.search(r"(\d+(?:\.\d+)?)\s*k\b", lower)
    if k_match:
        return int(float(k_match.group(1)) * 1000)

    num_match = re.search(
        r"(?:under|within|budget|below|max|rs\.?|inr|₹)\s*[:\-]?\s*₹?\s*([\d,]{3,9})",
        lower,
    )
    if num_match:
        return int(num_match.group(1).replace(",", ""))

    plain_num = re.search(r"\b(\d{4,7})\b", lower)
    if plain_num:
        return int(plain_num.group(1))

    return None


def _fallback_parse_intent(query: str) -> Dict[str, Any]:
    lower = query.lower()

    found_roles: List[str] = []
    for key, canonical in CRAFT_SYNONYMS.items():
        if re.search(rf"\b{re.escape(key)}\b", lower) and canonical not in found_roles:
            found_roles.append(canonical)

    found_genres = [g for g in KNOWN_GENRES if g.lower() in lower]
    if "scifi" in lower or "sci fi" in lower or "time travel" in lower:
        if "Sci-Fi" not in found_genres:
            found_genres.append("Sci-Fi")
    if "suspense" in lower or "crime" in lower or "mystery" in lower:
        if "Thriller" not in found_genres:
            found_genres.append("Thriller")

    found_city = None
    for c in KNOWN_CITIES:
        if re.search(rf"\b{re.escape(c.lower())}\b", lower):
            found_city = (
                "Bengaluru"
                if c.lower() == "bangalore"
                else ("Visakhapatnam" if c.lower() == "vizag" else c)
            )
            break

    max_budget = _extract_budget_regex(query)
    words = re.findall(r"[a-zA-Z]{3,}", lower)
    stop = {
        "need",
        "want",
        "looking",
        "for",
        "with",
        "under",
        "budget",
        "movie",
        "film",
        "short",
        "and",
        "the",
        "from",
        "near",
    }
    keywords = [w for w in words if w not in stop][:10]

    return {
        "roles": found_roles,
        "genres": found_genres,
        "max_budget": max_budget,
        "city": found_city,
        "keywords": keywords,
    }


def parse_query_intent(
    query: str, gemini_api_key: Optional[str]
) -> Tuple[Dict[str, Any], str]:
    fallback = _fallback_parse_intent(query)

    if not gemini_api_key or len(gemini_api_key.strip()) < 15:
        return fallback, "NLP Rule Engine + Scikit-Learn ML"

    prompt = f"""
You are a multilingual Indian film crew search AI.
The user's search query can be in ANY Indian language (Telugu, Hindi, Tamil, Kannada, Malayalam, Marathi, Bengali, Gujarati, Punjabi, Urdu, Odia, Assamese) or mixed English (Tenglish/Hinglish/Tanglish).

User Query: "{query}"

Understand the query in its original language, translate the intent into English, and extract structured film crew search filters.

Allowed crafts list: {json.dumps(CRAFTS_24)}
Allowed genres list: {json.dumps(KNOWN_GENRES)}

Return ONLY valid JSON with exact keys:
{{
  "roles": ["matching crafts from Allowed crafts list in English, or custom English role if not listed"],
  "genres": ["matching genres from Allowed genres list in English"],
  "max_budget": integer in INR (0 if free/student collab, null if not mentioned),
  "city": string city name in English or "Remote" or null,
  "keywords": ["5 to 8 English creative/skill keywords translated from the query"]
}}
"""
    try:
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"gemini-2.5-flash:generateContent?key={gemini_api_key.strip()}"
        )
        payload = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {
                "responseMimeType": "application/json",
                "temperature": 0.1,
            },
        }
        resp = requests.post(url, json=payload, timeout=10)
        resp.raise_for_status()
        raw_text = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(raw_text)

        merged = {
            "roles": parsed.get("roles") or fallback["roles"],
            "genres": parsed.get("genres") or fallback["genres"],
            "max_budget": (
                parsed.get("max_budget")
                if parsed.get("max_budget") is not None
                else fallback["max_budget"]
            ),
            "city": parsed.get("city") or fallback["city"],
            "keywords": parsed.get("keywords") or fallback["keywords"],
        }
        return merged, "Gemini Multilingual LLM + Scikit-Learn ML"
    except Exception:
        return fallback, "NLP Fallback + Scikit-Learn ML"


def _role_matches(profile_role: str, target_role: str) -> bool:
    pr = (profile_role or "").lower()
    tr = (target_role or "").lower()
    if pr == tr or tr in pr or pr in tr:
        return True
    pr_tokens = set(re.findall(r"[a-z]+", pr))
    tr_tokens = set(re.findall(r"[a-z]+", tr))
    return len(pr_tokens & tr_tokens) > 0


def compute_hybrid_matches(
    query: str, profiles: List[Dict[str, Any]], intent: Dict[str, Any]
) -> List[Dict[str, Any]]:
    if not profiles:
        return []

    # 1. Build text corpus for Scikit-Learn TF-IDF + Cosine Similarity
    profile_docs = []
    for p in profiles:
        genres_str = " ".join(p.get("genres") or [])
        doc = f"{p.get('role', '')} {genres_str} {p.get('bio', '')} {p.get('city', '')}"
        profile_docs.append(doc)

    enriched_query = (
        f"{query} {' '.join(intent.get('roles', []))} "
        f"{' '.join(intent.get('genres', []))} {' '.join(intent.get('keywords', []))}"
    )

    try:
        vectorizer = TfidfVectorizer(stop_words="english", ngram_range=(1, 2))
        tfidf_matrix = vectorizer.fit_transform([enriched_query] + profile_docs)
        cos_scores = cosine_similarity(tfidf_matrix[0:1], tfidf_matrix[1:]).flatten()
    except ValueError:
        cos_scores = [0.0] * len(profiles)

    max_cos = (
        float(max(cos_scores))
        if len(cos_scores) > 0 and max(cos_scores) > 0
        else 1.0
    )

    req_roles = intent.get("roles") or []
    req_genres = [g.lower() for g in (intent.get("genres") or [])]
    max_budget = intent.get("max_budget")
    req_city = (intent.get("city") or "").lower()
    role_budget_cap = (
        max_budget / max(1, len(req_roles))
        if (max_budget is not None and max_budget > 0)
        else max_budget
    )

    ranked = []
    for idx, p in enumerate(profiles):
        # Factor 1: ML Cosine Similarity (40 pts)
        raw_cos = float(cos_scores[idx])
        ml_norm = (
            min(1.0, (raw_cos * 0.5) + ((raw_cos / max_cos) * 0.5))
            if raw_cos > 0
            else 0.0
        )
        ml_points = round(ml_norm * 40.0, 1)

        # Factor 2: Craft & Genre Alignment (30 pts)
        reasons: List[str] = []
        role_pts = 0.0
        matched_role = None
        if req_roles:
            for r in req_roles:
                if _role_matches(p.get("role", ""), r):
                    role_pts = 18.0
                    matched_role = r
                    reasons.append(f"Craft match: {p.get('role')}")
                    break
        else:
            role_pts = 12.0

        p_genres = [g.lower() for g in (p.get("genres") or [])]
        if req_genres:
            overlap = set(req_genres) & set(p_genres)
            genre_pts = (len(overlap) / len(req_genres)) * 12.0
            if overlap:
                reasons.append("Genre fit: " + ", ".join(g.title() for g in overlap))
        else:
            genre_pts = 8.0

        craft_genre_points = round(role_pts + genre_pts, 1)

        # Factor 3: Budget Fit (20 pts)
        fee = int(p.get("expected_fee") or 0)
        if max_budget is None:
            budget_points = 16.0
        elif max_budget == 0:
            if fee == 0:
                budget_points = 20.0
                reasons.append("Free / Student Collab match")
            else:
                budget_points = 4.0
        else:
            if fee <= role_budget_cap:
                budget_points = 20.0
                reasons.append(
                    "Free Collab" if fee == 0 else f"Fits budget (₹{fee:,})"
                )
            elif fee <= max_budget:
                budget_points = 13.0
                reasons.append(f"Within total budget (₹{fee:,})")
            else:
                over_ratio = min(1.0, (fee - max_budget) / max(1, max_budget))
                budget_points = round(max(2.0, 10.0 * (1.0 - over_ratio)), 1)

        # Factor 4: Location & Experience (10 pts)
        p_city = (p.get("city") or "").lower()
        loc_pts = 0.0
        if not req_city:
            loc_pts = 5.0
        elif req_city in p_city or p_city in req_city:
            loc_pts = 6.0
            reasons.append(f"Location match: {p.get('city')}")
        elif "remote" in p_city or req_city == "remote":
            loc_pts = 4.5
            reasons.append("Available remotely")
        else:
            loc_pts = 1.5

        exp_count = int(p.get("experience_count") or 0)
        exp_pts = min(4.0, (exp_count / 5.0) * 4.0)
        loc_exp_points = round(loc_pts + exp_pts, 1)

        if raw_cos > 0.05:
            reasons.append(f"ML skill similarity: {int(round(ml_norm * 100))}%")

        total_score = int(
            round(min(99.0, ml_points + craft_genre_points + budget_points + loc_exp_points))
        )

        enriched = dict(p)
        enriched["match_percent"] = total_score
        enriched["matched_role"] = matched_role
        enriched["match_reasons"] = reasons[:4]
        enriched["score_breakdown"] = {
            "ml_similarity": ml_points,
            "craft_genre": craft_genre_points,
            "budget_fit": budget_points,
            "location_exp": loc_exp_points,
        }
        ranked.append(enriched)

    ranked.sort(
        key=lambda x: (x["match_percent"], x.get("experience_count", 0)), reverse=True
    )
    return ranked


def optimize_crew_team(
    ranked_profiles: List[Dict[str, Any]], intent: Dict[str, Any]
) -> Dict[str, Any]:
    req_roles = intent.get("roles") or []
    max_budget = intent.get("max_budget")

    if not ranked_profiles:
        return {
            "members": [],
            "total_cost": 0,
            "max_budget": max_budget,
            "remaining_budget": max_budget,
            "within_budget": True,
            "budget_split": [],
        }

    target_roles = req_roles[:5]
    if not target_roles:
        seen = []
        for p in ranked_profiles:
            r = p.get("role")
            if r and r not in seen:
                seen.append(r)
            if len(seen) == 3:
                break
        target_roles = seen

    role_buckets: List[Tuple[str, List[Dict[str, Any]]]] = []
    for role in target_roles:
        candidates = [p for p in ranked_profiles if _role_matches(p.get("role", ""), role)]
        if candidates:
            role_buckets.append((role, candidates[:6]))

    if not role_buckets:
        return {
            "members": [],
            "total_cost": 0,
            "max_budget": max_budget,
            "remaining_budget": max_budget,
            "within_budget": True,
            "budget_split": [],
        }

    best_under_budget = None
    best_under_score = -1
    best_overall = None
    best_overall_key = None

    candidate_lists = [bucket[1] for bucket in role_buckets]
    for combo in product(*candidate_lists):
        ids = [m["id"] for m in combo]
        if len(set(ids)) != len(ids):
            continue

        cost = sum(int(m.get("expected_fee") or 0) for m in combo)
        score = sum(m["match_percent"] for m in combo)

        if max_budget is not None and cost <= max_budget:
            if score > best_under_score:
                best_under_score = score
                best_under_budget = (combo, cost)

        key = (-cost, score) if max_budget is not None else (score, -cost)
        if best_overall_key is None or key > best_overall_key:
            best_overall_key = key
            best_overall = (combo, cost)

    chosen = best_under_budget or best_overall
    if not chosen:
        return {
            "members": [],
            "total_cost": 0,
            "max_budget": max_budget,
            "remaining_budget": max_budget,
            "within_budget": True,
            "budget_split": [],
        }

    combo, total_cost = chosen
    within_budget = True if max_budget is None else (total_cost <= max_budget)
    remaining = (max_budget - total_cost) if max_budget is not None else None

    budget_split = []
    for idx, member in enumerate(combo):
        fee = int(member.get("expected_fee") or 0)
        pct = round((fee / total_cost) * 100, 1) if total_cost > 0 else 0.0
        budget_split.append(
            {
                "requested_role": role_buckets[idx][0],
                "member_name": member.get("full_name"),
                "member_role": member.get("role"),
                "fee": fee,
                "share_percent": pct,
                "match_percent": member["match_percent"],
            }
        )

    return {
        "members": list(combo),
        "total_cost": total_cost,
        "max_budget": max_budget,
        "remaining_budget": remaining,
        "within_budget": within_budget,
        "budget_split": budget_split,
    }
