"""Cover letters and form answers. Uses Google Gemini's free API if GEMINI_API_KEY is set,
otherwise a decent template. No Claude subscription needed."""
import os

import requests

MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")


def _gemini(prompt):
    key = os.getenv("GEMINI_API_KEY")
    if not key:
        return None
    try:
        r = requests.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent",
            headers={"x-goog-api-key": key, "Content-Type": "application/json"},
            json={"contents": [{"parts": [{"text": prompt}]}]}, timeout=60)
        r.raise_for_status()
        return r.json()["candidates"][0]["content"]["parts"][0]["text"].strip()
    except Exception as e:
        print("gemini error:", e)
        return None


def _profile_text(p):
    return (f"Name: {p['name']}\nEducation: {p['degree']}, {p['college']}\n"
            f"Skills: {', '.join(p['skills'])}\nProjects:\n- " + "\n- ".join(p.get("projects", [])) +
            f"\nAvailable: {p.get('available_from')} for {p.get('available_months')} months\n"
            f"GitHub: {p.get('github')}  LinkedIn: {p.get('linkedin')}")


def cover_letter(profile, j):
    out = _gemini(
        "Write a short, honest internship application (120-160 words, plain text, no placeholders, "
        "no subject line, no 'Dear Hiring Manager' if not needed). Mention 2-3 of the candidate's skills/"
        "projects that fit this role. Do not invent experience.\n\n"
        f"CANDIDATE\n{_profile_text(profile)}\n\nINTERNSHIP\n{j['title']} at {j['company']} ({j['location']})\n"
        f"{j['description'][:2000]}")
    if out:
        return out
    fit = [s for s in profile["skills"] if s.lower() in (j["title"] + " " + j["description"]).lower()][:4]
    fit = fit or profile["skills"][:4]
    proj = profile.get("projects", [""])[0]
    return (f"I am {profile['name']}, a {profile['degree']} student at {profile['college']}, and I would love to join "
            f"{j['company'] or 'your team'} as a {j['title']} intern. I have hands-on experience with "
            f"{', '.join(fit)}" + (f", and recently built: {proj}" if proj and not proj.startswith("Add a project") else "") +
            f". I learn fast, enjoy working with real data, and can start {profile.get('available_from', 'immediately')} "
            f"for {profile.get('available_months', 6)} months. Thank you for considering my application.")


def answer_question(profile, j, question):
    """Answer an extra application question. Returns None if it shouldn't be guessed."""
    out = _gemini(
        "Answer this internship application question for the candidate in 1-4 sentences, truthfully, "
        "using ONLY the profile. If the profile does not contain the needed fact (e.g. a link, a number, "
        "a yes/no about something not mentioned), reply exactly UNKNOWN.\n\n"
        f"PROFILE\n{_profile_text(profile)}\n\nROLE: {j['title']} at {j['company']}\nQUESTION: {question}")
    if not out or "UNKNOWN" in out:
        return None
    return out
