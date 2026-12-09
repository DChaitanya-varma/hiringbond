import json
import re
import httpx
from app.core.config import settings
from app.models.entities import CandidateProfile, JobPosting


def _try_llm_json(prompt: str) -> tuple[dict | None, str]:
    """Optional external LLM call when an API key is configured in .env."""
    provider = settings.AI_PROVIDER.lower()

    if settings.ANTHROPIC_API_KEY and provider in ("auto", "anthropic"):
        try:
            resp = httpx.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": settings.ANTHROPIC_API_KEY,
                    "anthropic-version": "2023-06-01",
                    "content-type": "application/json",
                },
                json={
                    "model": "claude-3-5-haiku-latest",
                    "max_tokens": 900,
                    "messages": [{"role": "user", "content": prompt}],
                },
                timeout=15.0,
            )
            if resp.status_code == 200:
                text = resp.json()["content"][0]["text"]
                match = re.search(r"\{.*\}", text, re.S)
                if match:
                    return json.loads(match.group(0)), "anthropic"
        except Exception:
            pass

    if settings.GEMINI_API_KEY and provider in ("auto", "gemini"):
        for model_name in ("gemini-3.5-flash-lite", "gemini-3.8-flash"):
            try:
                resp = httpx.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={settings.GEMINI_API_KEY}",
                    json={
                        "contents": [{"parts": [{"text": prompt}]}],
                        "generationConfig": {"responseMimeType": "application/json"},
                    },
                    timeout=18.0,
                )
                if resp.status_code == 200:
                    text = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
                    match = re.search(r"\{.*\}", text, re.S)
                    if match:
                        return json.loads(match.group(0)), f"gemini ({model_name})"
            except Exception:
                pass

    if settings.OPENAI_API_KEY and provider in ("auto", "openai"):
        try:
            resp = httpx.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {settings.OPENAI_API_KEY}"},
                json={
                    "model": "gpt-4o-mini",
                    "messages": [{"role": "user", "content": prompt}],
                    "response_format": {"type": "json_object"},
                },
                timeout=15.0,
            )
            if resp.status_code == 200:
                text = resp.json()["choices"][0]["message"]["content"]
                return json.loads(text), "openai"
        except Exception:
            pass

    return None, "local-smart-engine"


def generate_job_description(
    *,
    title: str,
    department: str,
    key_skills: list[str],
    experience_level: str,
    industry: str = "Information Technology",
    employment_type: str = "Full-Time",
) -> dict:
    prompt = (
        f"Generate a JSON object with keys description (string), responsibilities (list of 5 strings), "
        f"required_skills (list of strings), soft_skills (list of 4 strings), qualification_criteria (string), "
        f"and screening_questions (list of 4 strings) for a {experience_level} {employment_type} {title} role "
        f"in {department} ({industry}) with key skills: {', '.join(key_skills)}."
    )
    llm_data, provider = _try_llm_json(prompt)
    if llm_data and "description" in llm_data:
        llm_data["provider"] = provider
        return llm_data

    skills_clean = [s.strip() for s in key_skills if s.strip()] or ["Problem Solving", "System Design", "Communication"]
    skills_str = ", ".join(skills_clean)
    return {
        "provider": "local-smart-engine",
        "description": (
            f"We are seeking a motivated {experience_level} {title} to join our {department} team in the "
            f"{industry} domain ({employment_type}). You will work closely with cross-functional stakeholders to "
            f"deliver reliable, high-impact outcomes using {skills_str}, while maintaining clear documentation "
            f"and responsive collaboration across our transparent hiring and delivery workflows."
        ),
        "responsibilities": [
            f"Design, build, and maintain core deliverables for {title} initiatives within {department}.",
            f"Apply hands-on expertise in {skills_str} to solve production and customer challenges.",
            "Collaborate with product, engineering, and business leads during sprint planning and reviews.",
            "Maintain quality benchmarks through structured testing, peer reviews, and measurable KPIs.",
            "Document workflows, mentor junior teammates where applicable, and communicate progress clearly.",
        ],
        "required_skills": skills_clean,
        "soft_skills": [
            "Structured Problem Solving",
            "Clear Written & Verbal Communication",
            "Ownership & Accountability",
            "Cross-Functional Collaboration",
        ],
        "qualification_criteria": (
            f"Bachelor's degree or equivalent practical experience suited for a {experience_level} role, "
            f"with proven hands-on projects or production work involving {skills_clean[0]}."
        ),
        "screening_questions": [
            f"Describe a recent project where you applied {skills_clean[0]} to solve a measurable problem.",
            f"How do you prioritize quality vs speed when working on {department} deliverables?",
            "What is your current notice period and availability to start?",
            "Are you comfortable completing a structured technical or practical assessment round?",
        ],
    }


def compute_candidate_match(candidate: CandidateProfile, job: JobPosting) -> dict:
    cand_skills = {s.strip().lower(): s.strip() for s in (candidate.skills or []) if s.strip()}
    req_skills = [s.strip() for s in (job.required_skills or []) if s.strip()]

    matched = [s for s in req_skills if s.lower() in cand_skills]
    missing = [s for s in req_skills if s.lower() not in cand_skills]

    # Score strictly on job-related criteria (never boosted by candidate plan or badge)
    skill_ratio = (len(matched) / len(req_skills)) if req_skills else 0.75
    skill_score = skill_ratio * 60

    exp = float(candidate.experience_years or 0)
    if job.experience_min_years <= exp <= job.experience_max_years:
        exp_score = 25
        exp_fit = "Exact experience match"
    elif exp > job.experience_max_years:
        exp_score = 21
        exp_fit = "Exceeds minimum experience"
    else:
        gap = max(0.0, job.experience_min_years - exp)
        exp_score = max(5, 22 - int(gap * 5))
        exp_fit = "Slightly below preferred years"

    sal_fit = "Within budget"
    if candidate.expected_salary_inr <= job.salary_max_inr:
        sal_score = 15
    elif candidate.expected_salary_inr <= int(job.salary_max_inr * 1.15):
        sal_score = 9
        sal_fit = "Slightly above upper band"
    else:
        sal_score = 3
        sal_fit = "Above stated budget"

    total_score = max(15, min(99, round(skill_score + exp_score + sal_score)))

    reasons = [
        f"Skills: matched {len(matched)}/{len(req_skills) or 1} ({', '.join(matched) if matched else 'transferable baseline'})",
        f"Experience: {exp:g} yrs ({exp_fit})",
        f"Salary expectation: {sal_fit}",
    ]
    summary = (
        f"{total_score}% job-criteria fit: {len(matched)}/{len(req_skills) or 1} required skills matched; "
        f"{exp_fit}; {sal_fit}."
    )
    return {
        "score": total_score,
        "matched_skills": matched,
        "missing_skills": missing,
        "experience_fit": exp_fit,
        "salary_fit": sal_fit,
        "reasons": reasons,
        "summary": summary,
    }


def recommend_jobs_for_candidate(candidate: CandidateProfile, jobs: list[JobPosting]) -> list[dict]:
    saved_ids = set(candidate.saved_job_ids or [])
    history_terms = " ".join(candidate.search_history or []).lower()
    cand_loc = (candidate.location or "").split(",")[0].strip().lower()

    ranked = []
    for job in jobs:
        if job.status != "open":
            continue
        match = compute_candidate_match(candidate, job)
        score = match["score"]
        reasons = [match["summary"]]
        if job.work_mode.lower() == "remote" or (cand_loc and cand_loc in job.location.lower()):
            score = min(99, score + 4)
            reasons.append("Location/remote preference fit")
        if history_terms and any(tok in (job.title + " " + job.job_role).lower() for tok in history_terms.split() if len(tok) > 2):
            score = min(99, score + 3)
            reasons.append("Matches recent searches")
        if job.id in saved_ids:
            score = min(99, score + 2)
        ranked.append({"job": job, "recommendation_score": score, "match": match, "reasons": reasons})

    ranked.sort(key=lambda item: item["recommendation_score"], reverse=True)
    return ranked


def enhance_candidate_resume(candidate: CandidateProfile, target_role: str = "") -> dict:
    role = target_role.strip() or candidate.headline or "Software & Technology Professional"
    skills = candidate.skills or ["Problem Solving", "Communication"]
    prompt = (
        f"Return JSON with keys improved_summary (string), highlighted_bullets (list of 4 strings), "
        f"and suggested_skills (list of 4 strings) for a candidate targeting '{role}' with skills {skills} "
        f"and {candidate.experience_years} years experience."
    )
    llm_data, provider = _try_llm_json(prompt)
    if llm_data and "improved_summary" in llm_data:
        llm_data["provider"] = provider
        return llm_data

    return {
        "provider": "local-smart-engine",
        "improved_summary": (
            f"Results-driven {role} with {candidate.experience_years:g} years of hands-on experience delivering "
            f"scalable solutions using {', '.join(skills[:5])}. Verified commitment to transparent hiring, "
            f"clear technical communication, and measurable delivery."
        ),
        "highlighted_bullets": [
            f"Engineered production workflows leveraging {skills[0]} to improve reliability and turnaround speed.",
            f"Collaborated across product and engineering teams to ship high-impact {role} milestones.",
            "Documented architecture decisions, automated tests, and operational runbooks for long-term maintainability.",
            "Earned verified credentials and maintained a strong portfolio of practical implementations.",
        ],
        "suggested_skills": [s for s in ["System Design", "CI/CD", "SQL Optimization", "Stakeholder Communication"] if s not in skills][:4],
    }


def analyze_skill_gap(candidate: CandidateProfile, job: JobPosting) -> dict:
    match = compute_candidate_match(candidate, job)
    missing = match["missing_skills"]
    prompt = (
        f"Return JSON with key action_plan (list of 3 concise actionable strings) for a candidate with skills "
        f"{candidate.skills} applying to '{job.title}' requiring {job.required_skills}. Missing skills: {missing}."
    )
    llm_data, provider = _try_llm_json(prompt)
    study_plan = (llm_data or {}).get("action_plan") or [
        f"Build a small reproducible demo or benchmark using {skill} to cover '{job.title}' requirements."
        for skill in missing[:4]
    ]
    if not study_plan:
        study_plan = ["All core required skills are present. Focus on system design depth and quantified impact."]
    return {
        "provider": provider,
        "job_id": job.id,
        "job_title": job.title,
        "fit_score": match["score"],
        "matched_skills": match["matched_skills"],
        "missing_skills": missing,
        "experience_fit": match["experience_fit"],
        "salary_fit": match["salary_fit"],
        "action_plan": study_plan,
    }


def generate_interview_practice(candidate: CandidateProfile, target_role: str = "") -> dict:
    role = target_role.strip() or candidate.headline or "Software Engineer"
    skills = candidate.skills or ["Python", "SQL", "System Design"]
    prompt = (
        f"Return JSON with key questions (list of 3 objects, each with keys round, question, focus) "
        f"for a {role} candidate with skills {skills[:5]}."
    )
    llm_data, provider = _try_llm_json(prompt)
    if llm_data and isinstance(llm_data.get("questions"), list) and llm_data["questions"]:
        return {
            "provider": provider,
            "target_role": role,
            "questions": llm_data["questions"],
        }
    return {
        "provider": "local-smart-engine",
        "target_role": role,
        "questions": [
            {
                "round": "Technical",
                "question": f"Walk through an architecture decision where {skills[0]} improved latency or reliability.",
                "focus": "Quantified metrics, trade-offs, failure handling",
            },
            {
                "round": "Technical",
                "question": f"How would you test and observe a production {role} workflow using {skills[min(1, len(skills)-1)]}?",
                "focus": "Testing pyramid, monitoring, rollback safety",
            },
            {
                "round": "HR & Alignment",
                "question": "Tell us about a time requirements changed mid-sprint and how you aligned stakeholders.",
                "focus": "Structured communication, ownership, delivery clarity",
            },
        ],
    }


def evaluate_refund_request(
    *,
    reason: str,
    proof_text: str,
    application_status: str,
    hours_since_last_action: float,
    response_buffer_hours: int,
) -> dict:
    combined = f"{reason} {proof_text}".lower()
    valid_keywords = [
        "offer",
        "medical",
        "emergency",
        "hospital",
        "relocation",
        "family",
        "delay",
        "unresponsive",
        "no response",
        "reschedule",
        "conflict",
        "document",
        "letter",
        "proof",
    ]
    matched_signals = [kw for kw in valid_keywords if kw in combined]
    sla_breached = hours_since_last_action >= response_buffer_hours

    if sla_breached:
        return {
            "recommendation": "APPROVE_REFUND",
            "confidence": 0.97,
            "rule_matched": "company_response_buffer_exceeded",
            "rationale": (
                f"Company response buffer ({response_buffer_hours}h) has been exceeded "
                f"({hours_since_last_action:.1f}h elapsed). Deposit qualifies for automatic refund."
            ),
        }
    if len(proof_text.strip()) >= 25 and matched_signals:
        return {
            "recommendation": "APPROVE_REFUND",
            "confidence": 0.89,
            "rule_matched": "candidate_withdrawal_with_valid_proof",
            "rationale": (
                f"Detailed withdrawal justification provided ({len(proof_text.strip())} chars) with verifiable "
                f"context markers ({', '.join(matched_signals[:3])}) while in stage '{application_status}'."
            ),
        }
    return {
        "recommendation": "MANUAL_REVIEW",
        "confidence": 0.62,
        "rule_matched": "insufficient_withdrawal_proof",
        "rationale": (
            "Withdrawal explanation is brief or lacks supporting proof context. Escalated for Admin/Company review."
        ),
    }
