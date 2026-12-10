import json
import re
import time
import httpx
from app.core.config import settings
from app.models.entities import CandidateProfile, JobPosting
from app.services.resume_parser import extract_resume_file_signals


def get_ai_provider_routing_map() -> dict:
    return {
        "candidate_review": "Google Gemini (gemini-3.5-flash-lite)" if settings.GEMINI_API_KEY else "Local Smart Engine",
        "refund_review": "Google Gemini (gemini-3.5-flash-lite)" if settings.GEMINI_API_KEY else "Local Rule Engine",
        "recruiter_admin_helper": "OpenAI (gpt-4o-mini)" if settings.OPENAI_API_KEY else "Local Smart Engine",
        "ats_scoring": "NVIDIA NIM (perplexity-ai/pplx-decider-v1.3)" if settings.NVIDIA_API_KEY else "Local Deterministic ATS",
        "elite_interview_prep": (
            "OpenAI / Google Gemini"
            if (settings.OPENAI_API_KEY or settings.GEMINI_API_KEY)
            else "Local Smart Engine"
        ),
    }


def get_active_ai_provider_label() -> str:
    routing = get_ai_provider_routing_map()
    return f"Dedicated Routing ({routing['candidate_review']} · {routing['recruiter_admin_helper']} · {routing['ats_scoring']})"


def _call_gemini(prompt: str) -> tuple[dict | None, str]:
    if not settings.GEMINI_API_KEY:
        return None, ""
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
    return None, ""


def _call_openai(prompt: str) -> tuple[dict | None, str]:
    if not settings.OPENAI_API_KEY:
        return None, ""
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
            return json.loads(text), "openai (gpt-4o-mini)"
    except Exception:
        pass
    return None, ""


def _call_nvidia(prompt: str) -> tuple[dict | None, str]:
    if not settings.NVIDIA_API_KEY:
        return None, ""
    for nv_model in ("nvidia/nemotron-3.5-lightning-30b-a3b", "nvidia/nemotron-3.5-bolt-e4b"):
        try:
            payload: dict = {
                "model": nv_model,
                "messages": [{"role": "user", "content": prompt}],
                "temperature": 0.2,
                "max_tokens": 900,
            }
            if "lightning" in nv_model:
                payload["chat_template_kwargs"] = {"enable_thinking": False}
            resp = httpx.post(
                "https://integrate.api.nvidia.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {settings.NVIDIA_API_KEY}"},
                json=payload,
                timeout=httpx.Timeout(8.0, connect=3.0),
            )
            if resp.status_code == 200:
                msg_obj = resp.json()["choices"][0]["message"]
                text = msg_obj.get("content") or msg_obj.get("reasoning_content") or ""
                match = re.search(r"\{.*\}", text, re.S)
                if match:
                    return json.loads(match.group(0)), f"nvidia ({nv_model})"
        except Exception:
            pass
    return None, ""


def _call_nvidia_perplexity_decider(
    candidate: CandidateProfile,
    job: JobPosting,
    base_match: dict,
    *,
    candidate_name: str | None = None,
) -> dict | None:
    """Call NVIDIA NIM Perplexity Decider v1.3 (/v1/decisions) for structured ATS classification & shortlist probability."""
    if not settings.NVIDIA_API_KEY:
        return None
    cand_name = candidate_name or (candidate.user.full_name if candidate.user else "Applicant")
    proj_titles = ", ".join(p.get("title", "") for p in (candidate.projects or []) if p.get("title")) or "None listed"
    state = (
        f"Role: {job.title} ({job.experience_level}, {job.work_mode}, {job.location}). "
        f"Required Skills: {', '.join(job.required_skills or [])}. "
        f"Candidate: {cand_name} ({candidate.experience_years:g} yrs, "
        f"{candidate.experience_level}). Skills: {', '.join(candidate.skills or [])}. "
        f"Matched Skills: {', '.join(base_match.get('matched_skills') or []) or 'None'}. "
        f"Missing Skills: {', '.join(base_match.get('missing_skills') or []) or 'None'}. "
        f"Portfolio Projects: {proj_titles}. Base Fit Score: {base_match.get('score', 0)}%."
    )
    payload = {
        "model": "perplexity-ai/pplx-decider-v1.3",
        "state": state,
        "questions": {
            "fit_tier": {
                "type": "choice",
                "instructions": "Classify overall candidate ATS alignment against required skills and projects.",
                "criteria": {
                    "strong_fit": "Covers most required skills, relevant portfolio projects, and experience level.",
                    "moderate_fit": "Covers core baseline skills with 1-3 learnable gaps.",
                    "weak_fit": "Missing most core role skills or experience alignment.",
                },
            },
            "shortlist_recommended": {
                "type": "noul",
                "instructions": "Should the hiring team shortlist this applicant for Technical or HR interview?",
                "criteria": {
                    "true": "Sufficient skill and project match to warrant interview.",
                    "false": "Insufficient overlap for this specific role.",
                },
            },
        },
    }
    for attempt in range(2):
        try:
            resp = httpx.post(
                "https://integrate.api.nvidia.com/v1/decisions",
                headers={"Authorization": f"Bearer {settings.NVIDIA_API_KEY}"},
                json=payload,
                timeout=httpx.Timeout(7.0, connect=2.5),
            )
            if resp.status_code == 200:
                answers = resp.json().get("answers") or {}
                tier_ans = answers.get("fit_tier") or {}
                shortlist_ans = answers.get("shortlist_recommended") or {}
                choice = tier_ans.get("choice") or (
                    "strong_fit" if base_match["score"] >= 75 else ("moderate_fit" if base_match["score"] >= 50 else "weak_fit")
                )
                conf = round(float(tier_ans.get("confidence", 0.75)) * 100)
                prob = round(float(shortlist_ans.get("noul", 0.5)) * 100)
                return {
                    "provider": "nvidia (perplexity-ai/pplx-decider-v1.3)",
                    "ats_verdict": choice,
                    "ats_confidence": conf,
                    "shortlist_probability": prob,
                }
            if resp.status_code in (429, 502, 503, 504) and attempt == 0:
                time.sleep(0.3)
                continue
            break
        except Exception:
            if attempt == 0:
                time.sleep(0.2)
                continue
    return None


def _call_anthropic(prompt: str) -> tuple[dict | None, str]:
    if not settings.ANTHROPIC_API_KEY:
        return None, ""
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
                return json.loads(match.group(0)), "anthropic (claude-3-5-haiku)"
    except Exception:
        pass
    return None, ""


def _try_llm_json(prompt: str, preferred_provider: str = "auto") -> tuple[dict | None, str]:
    """Dedicated per-service LLM routing with ordered fallbacks."""
    env_override = settings.AI_PROVIDER.lower()
    target = preferred_provider.lower() if env_override == "auto" else env_override

    dispatchers = {
        "gemini": _call_gemini,
        "openai": _call_openai,
        "nvidia": _call_nvidia,
        "anthropic": _call_anthropic,
    }

    if target in dispatchers:
        order = [target] + [p for p in ("gemini", "openai", "nvidia", "anthropic") if p != target]
    else:
        order = ["gemini", "openai", "nvidia", "anthropic"]

    for name in order:
        data, label = dispatchers[name](prompt)
        if data:
            return data, label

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
    """Recruiter Helper -> Routed to OpenAI first."""
    prompt = (
        f"Generate a JSON object with keys description (string), responsibilities (list of 5 strings), "
        f"required_skills (list of strings), soft_skills (list of 4 strings), qualification_criteria (string), "
        f"and screening_questions (list of 4 strings) for a {experience_level} {employment_type} {title} role "
        f"in {department} ({industry}) with key skills: {', '.join(key_skills)}."
    )
    llm_data, provider = _try_llm_json(prompt, preferred_provider="openai")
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


def draft_admin_career_article(*, topic: str, category: str = "Hiring Insights") -> dict:
    """Admin Helper -> Routed to OpenAI first."""
    prompt = (
        f"Return JSON with keys title (string), summary (string, 2 sentences), "
        f"content (string, 3 concise paragraphs), and tags (list of 3 short strings) "
        f"for an editorial career article on '{topic}' in category '{category}'."
    )
    llm_data, provider = _try_llm_json(prompt, preferred_provider="openai")
    if llm_data and "title" in llm_data and "content" in llm_data:
        llm_data["provider"] = provider
        return llm_data

    return {
        "provider": "local-smart-engine",
        "title": f"{topic.strip()}: Practical Guide for 2026 Hiring Teams & Candidates",
        "summary": f"Actionable strategies on {topic.strip()} across transparent, skill-verified hiring pipelines.",
        "content": (
            f"{topic.strip()} plays a central role in modern recruitment workflows.\n\n"
            "Candidates stand out by backing skills with verifiable portfolio projects, clear notice-period expectations, "
            "and structured answers tailored to each job description.\n\n"
            "Hiring managers improve conversion by maintaining clear SLA response timelines and transparent interview rubrics."
        ),
        "tags": [category, "Career Guide", "2026 Hiring"],
    }


def compute_candidate_match(candidate: CandidateProfile, job: JobPosting) -> dict:
    cand_skills = {s.strip().lower(): s.strip() for s in (candidate.skills or []) if s.strip()}
    req_skills = [s.strip() for s in (job.required_skills or []) if s.strip()]
    req_lower = {s.lower() for s in req_skills}

    resume_signals = extract_resume_file_signals(candidate.resume_url or "")
    resume_lower_text = resume_signals.get("lower_text", "")
    resume_matched_skills: list[str] = []
    if resume_lower_text:
        for sk in resume_signals.get("skills") or []:
            cand_skills.setdefault(sk.lower(), sk)
        for r in req_skills:
            if re.search(rf"(?<!\w){re.escape(r.lower())}(?!\w)", resume_lower_text):
                cand_skills.setdefault(r.lower(), r)
                resume_matched_skills.append(r)

    matched = [s for s in req_skills if s.lower() in cand_skills]
    missing = [s for s in req_skills if s.lower() not in cand_skills]

    # Compare candidate projects & technologies against job requirements
    matched_projects: list[dict] = []
    project_skill_hits: set[str] = set()
    for proj in (candidate.projects or []):
        title = str(proj.get("title", "")).strip()
        desc = str(proj.get("description", "")).lower()
        techs = [str(t).strip() for t in (proj.get("technologies") or []) if str(t).strip()]
        overlap = [t for t in techs if t.lower() in req_lower]
        for r in req_skills:
            if r.lower() in desc and r not in overlap:
                overlap.append(r)
        if overlap:
            project_skill_hits.update(o.lower() for o in overlap)
            matched_projects.append({"title": title or "Project", "matched_technologies": overlap})

    skill_ratio = (len(matched) / len(req_skills)) if req_skills else 0.75
    skill_score = skill_ratio * 50

    project_ratio = (len(project_skill_hits) / len(req_skills)) if req_skills else (0.5 if candidate.projects else 0.0)
    project_score = min(15.0, project_ratio * 15.0 + (3.0 if matched_projects else 0.0))

    exp = float(candidate.experience_years or 0)
    if exp == 0 and resume_signals.get("experience_years"):
        exp = float(resume_signals["experience_years"])
    if job.experience_min_years <= exp <= job.experience_max_years:
        exp_score = 22
        exp_fit = "Exact experience match"
    elif exp > job.experience_max_years:
        exp_score = 19
        exp_fit = "Exceeds minimum experience"
    else:
        gap = max(0.0, job.experience_min_years - exp)
        exp_score = max(4, 19 - int(gap * 5))
        exp_fit = "Slightly below preferred years"

    sal_fit = "Within budget"
    if candidate.expected_salary_inr <= job.salary_max_inr:
        sal_score = 13
    elif candidate.expected_salary_inr <= int(job.salary_max_inr * 1.15):
        sal_score = 8
        sal_fit = "Slightly above upper band"
    else:
        sal_score = 3
        sal_fit = "Above stated budget"

    total_score = max(15, min(99, round(skill_score + project_score + exp_score + sal_score)))

    reasons = [
        f"Skills: {len(matched)}/{len(req_skills) or 1} ({', '.join(matched) if matched else 'none direct'})",
        f"Projects: {len(matched_projects)} relevant project(s) matching required stack",
        f"Experience: {exp:g} yrs ({exp_fit})",
        f"Salary: {sal_fit}",
    ]
    summary = (
        f"{total_score}% ATS fit: {len(matched)}/{len(req_skills) or 1} skills, "
        f"{len(matched_projects)} project match(es); {exp_fit}; {sal_fit}."
    )
    return {
        "score": total_score,
        "matched_skills": matched,
        "missing_skills": missing,
        "matched_projects": matched_projects,
        "resume_file_analyzed": bool(resume_lower_text),
        "resume_filename": resume_signals.get("filename", ""),
        "resume_matched_skills": resume_matched_skills,
        "experience_fit": exp_fit,
        "salary_fit": sal_fit,
        "reasons": reasons,
        "summary": summary,
    }


def evaluate_applicant_ats_with_nvidia(
    candidate: CandidateProfile,
    job: JobPosting,
    base_match: dict,
    *,
    candidate_name: str | None = None,
) -> dict:
    """ATS Scoring Evaluator -> Routed to NVIDIA Perplexity Decider v1.3 first."""
    fallback_verdict = (
        "strong_fit" if base_match["score"] >= 75 else ("moderate_fit" if base_match["score"] >= 50 else "weak_fit")
    )
    if not candidate.ai_consent:
        return {
            "provider": "local-deterministic-ats (candidate external AI consent not granted)",
            "ai_ats_note": base_match["summary"],
            "ats_verdict": fallback_verdict,
            "ats_confidence": base_match["score"],
            "shortlist_probability": base_match["score"],
        }

    decider = _call_nvidia_perplexity_decider(candidate, job, base_match, candidate_name=candidate_name)
    matched_skills = ", ".join(base_match.get("matched_skills") or []) or "none"
    missing_skills = ", ".join(base_match.get("missing_skills") or []) or "none"
    matched_projs = ", ".join(p.get("title", "") for p in (base_match.get("matched_projects") or [])) or "none"

    if decider:
        verdict_label = decider["ats_verdict"].replace("_", " ").title()
        note = (
            f"Perplexity Decider classifies as {verdict_label} ({decider['ats_confidence']}% confidence, "
            f"{decider['shortlist_probability']}% shortlist score). "
            f"Matched skills: {matched_skills}; projects: {matched_projs}; gaps: {missing_skills}."
        )
        return {
            "provider": decider["provider"],
            "ai_ats_note": note,
            "ats_verdict": decider["ats_verdict"],
            "ats_confidence": decider["ats_confidence"],
            "shortlist_probability": decider["shortlist_probability"],
        }

    prompt = (
        f"Return JSON with key ai_ats_note (one concise 2-sentence hiring rubric evaluation comparing "
        f"candidate skills {candidate.skills} and projects {[p.get('title') for p in (candidate.projects or [])]} "
        f"against job '{job.title}' requiring {job.required_skills}). Deterministic score is {base_match['score']}%."
    )
    llm_data, provider = _try_llm_json(prompt, preferred_provider="nvidia")
    if llm_data and llm_data.get("ai_ats_note"):
        return {
            "provider": provider,
            "ai_ats_note": str(llm_data["ai_ats_note"]),
            "ats_verdict": fallback_verdict,
            "ats_confidence": base_match["score"],
            "shortlist_probability": base_match["score"],
        }
    return {
        "provider": "local-deterministic-ats",
        "ai_ats_note": base_match["summary"],
        "ats_verdict": fallback_verdict,
        "ats_confidence": base_match["score"],
        "shortlist_probability": base_match["score"],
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


def enhance_candidate_resume(
    candidate: CandidateProfile,
    target_role: str = "",
    external_ai_consent: bool = False,
) -> dict:
    """Candidate Review -> Routed to Google Gemini first."""
    role = target_role.strip() or candidate.headline or "Software & Technology Professional"
    skills = candidate.skills or ["Problem Solving", "Communication"]
    if external_ai_consent:
        prompt = (
            f"Return JSON with keys improved_summary (string), highlighted_bullets (list of 4 strings), "
            f"and suggested_skills (list of 4 strings) for a candidate targeting '{role}' with skills {skills} "
            f"and {candidate.experience_years} years experience."
        )
        llm_data, provider = _try_llm_json(prompt, preferred_provider="gemini")
        if llm_data and "improved_summary" in llm_data:
            llm_data["provider"] = provider
            return llm_data

    provider_note = "local-smart-engine" if external_ai_consent else "local-smart-engine (external AI skipped without consent)"
    return {
        "provider": provider_note,
        "improved_summary": (
            f"Results-driven {role} with {candidate.experience_years:g} years of hands-on experience delivering "
            f"scalable solutions using {', '.join(skills[:5])}. Verified commitment to transparent hiring, "
            f"clear technical communication, and measurable delivery."
        ),
        "highlighted_bullets": [
            f"Engineered production workflows leveraging {skills[0]} to improve reliability and turnaround speed.",
            f"Collaborated across product and engineering teams to ship high-impact {role} milestones.",
            "Documented architecture decisions, automated tests, and operational runbooks for long-term maintainability.",
            "Maintained practical project implementations aligned with industry standards.",
        ],
        "suggested_skills": [s for s in ["System Design", "CI/CD", "SQL Optimization", "Stakeholder Communication"] if s not in skills][:4],
    }


def analyze_skill_gap(candidate: CandidateProfile, job: JobPosting, external_ai_consent: bool = False) -> dict:
    """Candidate Skill-Gap Review -> Routed to Google Gemini first."""
    match = compute_candidate_match(candidate, job)
    missing = match["missing_skills"]
    llm_data, provider = (None, "local-smart-engine")
    if external_ai_consent:
        prompt = (
            f"Return JSON with key action_plan (list of 3 concise actionable strings) for a candidate with skills "
            f"{candidate.skills} applying to '{job.title}' requiring {job.required_skills}. Missing skills: {missing}."
        )
        llm_data, provider = _try_llm_json(prompt, preferred_provider="gemini")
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
        "matched_projects": match["matched_projects"],
        "experience_fit": match["experience_fit"],
        "salary_fit": match["salary_fit"],
        "action_plan": study_plan,
    }


def generate_interview_practice(
    candidate: CandidateProfile,
    target_role: str = "",
    external_ai_consent: bool = False,
) -> dict:
    role = target_role.strip() or candidate.headline or "Software Engineer"
    skills = candidate.skills or ["Python", "SQL", "System Design"]
    if external_ai_consent:
        prompt = (
            f"Return JSON with key questions (list of 3 objects, each with keys round, question, focus) "
            f"for a {role} candidate with skills {skills[:5]}."
        )
        llm_data, provider = _try_llm_json(prompt, preferred_provider="gemini")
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


def generate_jd_interview_prep(
    *,
    candidate: CandidateProfile,
    job: JobPosting,
    round_type: str,
    external_ai_consent: bool = False,
) -> dict:
    """Elite Candidate JD-based Interview Prep -> Routed to OpenAI / Gemini."""
    if external_ai_consent:
        prompt = (
            f"Return JSON with keys round_overview (string) and questions (list of 4 objects, each with keys "
            f"question, why_asked, key_points_to_cover (list of 3 strings)) tailored to the '{round_type}' round "
            f"for job '{job.title}' ({job.experience_level}, skills: {job.required_skills}, "
            f"responsibilities: {job.responsibilities[:3]}, JD: {job.description[:400]})."
        )
        llm_data, provider = _try_llm_json(prompt, preferred_provider="openai")
        if llm_data and isinstance(llm_data.get("questions"), list) and llm_data["questions"]:
            return {
                "provider": provider,
                "job_id": job.id,
                "job_title": job.title,
                "round_type": round_type,
                "round_overview": llm_data.get("round_overview", f"Focused {round_type} prep for {job.title}."),
                "questions": llm_data["questions"],
            }

    req = job.required_skills or ["Core Engineering"]
    return {
        "provider": "local-smart-engine" if external_ai_consent else "local-smart-engine (external AI skipped without consent)",
        "job_id": job.id,
        "job_title": job.title,
        "round_type": round_type,
        "round_overview": f"Structured {round_type} preparation tailored to {job.title} at {job.company.company_name}.",
        "questions": [
            {
                "question": f"How have you applied {req[0]} in production or portfolio work relevant to '{job.title}'?",
                "why_asked": f"Validates hands-on depth in {req[0]} from the job requirements.",
                "key_points_to_cover": ["Problem statement & constraints", "Architecture or implementation trade-offs", "Quantified outcome"],
            },
            {
                "question": f"In '{job.title}', how would you handle edge cases or failures involving {req[min(1, len(req)-1)]}?",
                "why_asked": "Tests reliability thinking and debugging rigor.",
                "key_points_to_cover": ["Failure modes & detection", "Graceful fallback", "Automated test coverage"],
            },
            {
                "question": f"Walk through a project in your portfolio that best prepares you for {job.department} at {job.company.company_name}.",
                "why_asked": "Connects your project history directly to the JD.",
                "key_points_to_cover": ["Your direct ownership", "Tech stack choices", "Lessons learned"],
            },
            {
                "question": (job.screening_questions[0] if job.screening_questions else f"Why are you targeting this {job.experience_level} {job.job_role} role?"),
                "why_asked": "Assesses role alignment and communication clarity.",
                "key_points_to_cover": ["Motivation aligned with JD", "Availability & notice clarity", "Growth trajectory"],
            },
        ],
    }


def evaluate_jd_interview_answer(
    *,
    job: JobPosting,
    round_type: str,
    question: str,
    candidate_answer: str,
    external_ai_consent: bool = False,
) -> dict:
    """Elite Candidate Interactive Answer Coaching -> Routed to Gemini / OpenAI."""
    if external_ai_consent:
        prompt = (
            f"Return JSON with keys score_out_of_10 (int 1-10), strengths (list of 2 strings), "
            f"improvements (list of 2 strings), model_answer_outline (string), and follow_up_question (string) "
            f"evaluating a candidate's answer for '{job.title}' ({round_type}).\n"
            f"Question: {question}\nCandidate Answer: {candidate_answer}"
        )
        llm_data, provider = _try_llm_json(prompt, preferred_provider="gemini")
        if llm_data and "score_out_of_10" in llm_data:
            llm_data["provider"] = provider
            return llm_data

    word_count = len(candidate_answer.split())
    matched_terms = [s for s in (job.required_skills or []) if s.lower() in candidate_answer.lower()]
    score = min(9, max(4, 4 + (2 if word_count >= 25 else 0) + min(3, len(matched_terms))))
    return {
        "provider": "local-smart-engine" if external_ai_consent else "local-smart-engine (external AI skipped without consent)",
        "score_out_of_10": score,
        "strengths": [
            f"Addressed the {round_type} prompt ({word_count} words).",
            f"Referenced JD-relevant concepts: {', '.join(matched_terms) if matched_terms else 'structured reasoning'}.",
        ],
        "improvements": [
            "Quantify impact with concrete metrics (latency, accuracy, throughput, or conversion).",
            f"Explicitly tie your example back to {job.required_skills[0] if job.required_skills else 'core JD skills'}.",
        ],
        "model_answer_outline": (
            f"Situation/Goal in {job.department} → Concrete architecture using {', '.join((job.required_skills or ['core stack'])[:2])} → Measured impact & trade-off."
        ),
        "follow_up_question": f"What trade-off did you make, and what would you change at 10x scale for {job.title}?",
    }


def ask_mawa_job_ai(
    *,
    candidate: CandidateProfile | None,
    job: JobPosting | None,
    question: str,
    chat_history: list[dict] | None = None,
    external_ai_consent: bool = False,
) -> dict:
    """Mawa AI -> Interactive job & interview Q&A assistant for Premium/Elite candidates."""
    cand_skills = set(candidate.skills or []) if candidate else set()
    req_skills = list(job.required_skills or []) if job else []
    matched = [s for s in req_skills if s in cand_skills]
    missing = [s for s in req_skills if s not in cand_skills]

    if external_ai_consent:
        job_ctx = (
            f"Job: {job.title} at {job.company.company_name if job.company else 'Company'} | "
            f"Location: {job.location} ({job.work_mode}) | Skills: {', '.join(req_skills)} | "
            f"Criteria: {job.qualification_criteria} | Deposit: INR {job.deposit_amount_inr} | "
            f"Response SLA: {job.response_buffer_hours}h | Description: {job.description[:600]}"
            if job
            else "No specific job selected; answer about HiringBond interviews, resumes, and refundable escrow workflow."
        )
        cand_ctx = (
            f"Candidate skills: {', '.join(candidate.skills or [])}; Experience: {candidate.experience_years} yrs"
            if candidate
            else ""
        )
        history_ctx = " | ".join(
            f"{m.get('role', 'user')}: {str(m.get('content', ''))[:160]}" for m in (chat_history or [])[-4:]
        )
        prompt = (
            "You are Mawa AI, a crisp, helpful job & interview advisor on HiringBond. "
            "Return strict JSON with keys: answer (string, concise actionable response in 3-5 sentences), "
            "suggested_followups (array of 3 short follow-up questions the candidate can click).\n"
            f"{job_ctx}\n{cand_ctx}\nRecent chat: {history_ctx}\nQuestion: {question}"
        )
        llm_data, provider = _try_llm_json(prompt, preferred_provider="gemini")
        if llm_data and llm_data.get("answer"):
            return {
                "assistant_name": "Mawa AI",
                "provider": provider,
                "answer": str(llm_data["answer"]),
                "suggested_followups": list(llm_data.get("suggested_followups") or [])[:3],
            }

    # Deterministic local smart fallback
    q_low = question.lower()
    if job:
        if "deposit" in q_low or "refund" in q_low or "sla" in q_low or "money" in q_low:
            ans = (
                f"For {job.title} at {job.company.company_name if job.company else 'this company'}, "
                f"the refundable commitment deposit is INR {job.deposit_amount_inr} (0 means free apply) "
                f"with a {job.response_buffer_hours}-hour company response SLA. "
                "Your deposit stays held in escrow and refunds automatically if the SLA expires, if you are rejected, "
                "when you onboard ('Joined'), or upon Admin-approved withdrawal with proof."
            )
        elif "interview" in q_low or "question" in q_low or "prepare" in q_low or "round" in q_low:
            focus_skills = ", ".join(req_skills[:3]) or "core stack"
            ans = (
                f"Expect Technical Interview & HR Interview rounds for {job.title} (conducted online or offline with Maps directions). "
                f"Focus heavily on {focus_skills}, live system/code walkthroughs of your portfolio projects, "
                f"and preparation for their screening prompt: '{(job.screening_questions or ['Describe your strongest relevant project impact.'])[0]}'."
            )
        elif "project" in q_low or "skill" in q_low or "fit" in q_low or "resume" in q_low or "chance" in q_low:
            ans = (
                f"Against {job.title}, you currently match {', '.join(matched) if matched else 'core baseline criteria'}"
                + (f", while {', '.join(missing[:3])} should be highlighted or refreshed before applying." if missing else ".")
                + " Lead your resume summary and project descriptions with measurable metrics tied directly to these required skills."
            )
        else:
            ans = (
                f"{job.title} ({job.work_mode} · {job.location}) requires {', '.join(req_skills[:5])}. "
                f"Qualification bar: {job.qualification_criteria} "
                f"Highlight matching hands-on projects in your Online Resume before submitting."
            )
        followups = [
            f"What Technical Interview questions will they ask for {job.title}?",
            f"Which of my skills or projects match {job.title} best?",
            f"How does the INR {job.deposit_amount_inr} deposit & {job.response_buffer_hours}h SLA work?",
        ]
    else:
        ans = (
            "Select any open job from the dropdown above and ask me anything about required skills, "
            "portfolio projects to highlight, Technical & HR interview prep, or refundable deposit SLA rules."
        )
        followups = [
            "How do Technical & HR interviews work here?",
            "How do I unlock higher interview readiness?",
            "When does a refundable job deposit auto-refund?",
        ]

    return {
        "assistant_name": "Mawa AI",
        "provider": "local-mawa-engine" if not external_ai_consent else "local-mawa-fallback",
        "answer": ans,
        "suggested_followups": followups,
    }


def evaluate_refund_request(
    *,
    reason: str,
    proof_text: str,
    application_status: str,
    hours_since_last_action: float,
    response_buffer_hours: int,
    use_external_gemini: bool = False,
) -> dict:
    """Refund Proof Evaluation -> Rule/SLA check + optional Gemini assist (Admin still decides)."""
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
            "provider": "rule-engine",
            "rationale": (
                f"Company response buffer ({response_buffer_hours}h) has been exceeded "
                f"({hours_since_last_action:.1f}h elapsed). Recommend Admin refund approval."
            ),
        }

    if use_external_gemini and settings.GEMINI_API_KEY:
        prompt = (
            f"Return JSON with keys recommendation ('APPROVE_REFUND' or 'MANUAL_REVIEW'), confidence (float 0-1), "
            f"and rationale (1 concise sentence) evaluating candidate withdrawal proof in stage '{application_status}'. "
            f"Reason: {reason}. Proof: {proof_text}"
        )
        llm_data, provider = _try_llm_json(prompt, preferred_provider="gemini")
        if llm_data and llm_data.get("recommendation") in ("APPROVE_REFUND", "MANUAL_REVIEW"):
            return {
                "recommendation": llm_data["recommendation"],
                "confidence": float(llm_data.get("confidence", 0.85)),
                "rule_matched": "gemini_withdrawal_proof_review",
                "provider": provider,
                "rationale": str(llm_data.get("rationale", "Reviewed by Gemini assistant; Admin final decision required.")),
            }

    if len(proof_text.strip()) >= 15 and matched_signals:
        return {
            "recommendation": "APPROVE_REFUND",
            "confidence": 0.89,
            "rule_matched": "candidate_withdrawal_with_valid_proof",
            "provider": "local-rule-engine",
            "rationale": (
                f"Withdrawal justification includes verifiable context markers "
                f"({', '.join(matched_signals[:3])}) in stage '{application_status}'. Pending Admin confirmation."
            ),
        }
    return {
        "recommendation": "MANUAL_REVIEW",
        "confidence": 0.62,
        "rule_matched": "insufficient_withdrawal_proof",
        "provider": "local-rule-engine",
        "rationale": (
            "Withdrawal explanation requires Admin inspection and optional company context before decision."
        ),
    }
