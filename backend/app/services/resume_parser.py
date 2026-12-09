from io import BytesIO
from pathlib import Path
import re
import secrets
from docx import Document
from pypdf import PdfReader

from app.core.config import settings


KNOWN_SKILLS = [
    "Python", "FastAPI", "Django", "Flask", "React", "TypeScript", "JavaScript", "Vite", "Next.js",
    "Node.js", "PostgreSQL", "SQL", "MySQL", "MongoDB", "Redis", "Docker", "Kubernetes", "AWS",
    "GCP", "Azure", "PyTorch", "TensorFlow", "Scikit-Learn", "LangGraph", "LangChain", "Tailwind CSS",
    "Git", "CI/CD", "Figma", "Product Strategy", "A/B Testing", "FinTech", "REST APIs", "GraphQL",
    "Java", "Spring Boot", "Go", "C++", "Pandas", "NumPy", "Machine Learning", "Deep Learning",
]


ROLE_PATTERN = re.compile(
    r"\b(?:(?:senior|sr\.?|junior|jr\.?|lead|principal|staff|associate|founding|applied|full[\s-]?stack|"
    r"front[\s-]?end|back[\s-]?end|ai/ml|ml|ai|data|software|cloud|devops|product|clinical|operations|"
    r"qa|test|ui/ux)\s+)*"
    r"(?:engineer|developer|architect|scientist|analyst|manager|designer|specialist|consultant|intern)\b",
    re.I,
)


def _detect_resume_role(lines: list[str], matched_skills: list[str]) -> str:
    for ln in lines[:12]:
        m_prefix = re.match(r"^(?:role|target role|title|position|headline)\s*[:\-]\s*(.+)$", ln, re.I)
        if m_prefix:
            return m_prefix.group(1).strip()[:90]
    for ln in lines[:12]:
        if "@" in ln or "http" in ln.lower() or len(ln) > 95 or len(ln) < 4:
            continue
        if ROLE_PATTERN.search(ln):
            clean = re.split(r"\s+with\s+\d+|\s+\|\s+", ln, maxsplit=1, flags=re.I)[0].strip()
            return clean[:90]
    if matched_skills:
        return f"{' & '.join(matched_skills[:2])} Resume"
    return (lines[1][:90] if len(lines) >= 2 and "@" not in lines[1] else (lines[0][:90] if lines else "General Resume"))


def _save_extracted_image(raw_bytes: bytes, ext: str, candidate_id: int) -> str:
    if not raw_bytes or len(raw_bytes) < 1024 or len(raw_bytes) > 3 * 1024 * 1024:
        return ""
    clean_ext = ext.lower().lstrip(".")
    if clean_ext not in ("png", "jpg", "jpeg", "webp"):
        return ""
    filename = f"cand_{candidate_id}_photo_{secrets.token_hex(4)}.{clean_ext}"
    dest = settings.upload_path / filename
    dest.write_bytes(raw_bytes)
    return f"/uploads/{filename}"


def parse_resume_bytes(file_bytes: bytes, filename: str, candidate_id: int) -> dict:
    ext = Path(filename or "").suffix.lower()
    raw_text = ""
    extracted_photo_url = ""

    if ext == ".pdf":
        reader = PdfReader(BytesIO(file_bytes))
        pages_text = []
        for page in reader.pages:
            pages_text.append(page.extract_text() or "")
            if not extracted_photo_url:
                try:
                    for img in page.images:
                        img_ext = Path(img.name or "photo.png").suffix
                        extracted_photo_url = _save_extracted_image(img.data, img_ext, candidate_id)
                        if extracted_photo_url:
                            break
                except Exception:
                    pass
        raw_text = "\n".join(pages_text)
    elif ext == ".docx":
        doc = Document(BytesIO(file_bytes))
        paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                paragraphs.append(" | ".join(cell.text.strip() for cell in row.cells if cell.text.strip()))
        raw_text = "\n".join(paragraphs)
        try:
            for rel in doc.part.rels.values():
                if "image" in rel.reltype:
                    part = rel.target_part
                    img_ext = Path(part.partname).suffix or ".png"
                    extracted_photo_url = _save_extracted_image(part.blob, img_ext, candidate_id)
                    if extracted_photo_url:
                        break
        except Exception:
            pass
    else:
        raw_text = file_bytes.decode("utf-8", errors="ignore")

    lines = [ln.strip() for ln in raw_text.splitlines() if ln.strip()]
    lower_text = raw_text.lower()

    # Extract URLs
    linkedin_match = re.search(r"https?://(?:www\.)?linkedin\.com/in/[^\s,;)]+", raw_text, re.I)
    github_match = re.search(r"https?://(?:www\.)?github\.com/[^\s,;)]+", raw_text, re.I)
    portfolio_match = re.search(r"https?://(?!(?:www\.)?(?:linkedin|github)\.com)[^\s,;)]+\.[a-z]{2,}[^\s,;)]*", raw_text, re.I)

    # Extract skills
    matched_skills = [sk for sk in KNOWN_SKILLS if re.search(rf"\b{re.escape(sk.lower())}\b", lower_text)]

    # Extract experience years
    exp_match = re.search(r"(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\b", lower_text)
    exp_years = float(exp_match.group(1)) if exp_match else None
    exp_level = None
    if exp_years is not None:
        exp_level = "Fresher" if exp_years < 1.5 else ("Mid-Level" if exp_years < 4.5 else "Senior")

    # Extract education line
    edu_line = ""
    edu_level = ""
    for ln in lines:
        if any(k in ln.lower() for k in ("b.tech", "b.e.", "bachelor", "m.tech", "master", "mba", "b.sc", "university", "institute", "college")):
            edu_line = ln[:200]
            if any(k in ln.lower() for k in ("m.tech", "master", "mba", "ms ")):
                edu_level = "Master's"
            elif any(k in ln.lower() for k in ("phd", "doctorate")):
                edu_level = "PhD"
            else:
                edu_level = "Bachelor's"
            break

    # Extract headline, detected target role, and summary candidates
    detected_role = _detect_resume_role(lines, matched_skills)
    headline = detected_role
    if len(lines) >= 2 and len(lines[1]) <= 140 and "@" not in lines[1]:
        headline = lines[1]
    elif lines:
        headline = lines[0][:140]

    summary_lines = [ln for ln in lines[:8] if len(ln) > 35 and "@" not in ln]
    summary = " ".join(summary_lines[:2])[:600]

    # Extract simple project entries
    projects = []
    in_projects = False
    for ln in lines:
        if re.match(r"^(projects|key projects|academic projects)\b", ln.lower()):
            in_projects = True
            continue
        if in_projects and re.match(r"^(education|experience|skills|certifications|work history)\b", ln.lower()):
            in_projects = False
            continue
        if in_projects and len(ln) > 8:
            proj_skills = [sk for sk in KNOWN_SKILLS if sk.lower() in ln.lower()]
            projects.append({
                "title": ln.split(":")[0].split("-")[0].strip()[:90],
                "description": ln[:240],
                "technologies": proj_skills[:5],
                "github_url": "",
                "live_url": "",
            })
            if len(projects) >= 3:
                break

    # Extract location heuristic
    location = ""
    for city in ("Bengaluru", "Bangalore", "Mumbai", "Pune", "Hyderabad", "Chennai", "Delhi", "Noida", "Gurugram", "Remote"):
        if city.lower() in lower_text:
            location = f"{city}, India" if city != "Remote" else "Remote"
            break

    # Extract certifications
    certs = []
    for ln in lines:
        if any(k in ln.lower() for k in ("certified", "certificate", "aws ", "specialization", "coursera")):
            certs.append(ln[:140])
            if len(certs) >= 4:
                break

    return {
        "raw_text_preview": raw_text[:1200],
        "extracted_fields": {
            "detected_role": detected_role,
            "headline": headline,
            "summary": summary,
            "education": edu_line,
            "education_level": edu_level,
            "experience_years": exp_years,
            "experience_level": exp_level,
            "skills": matched_skills,
            "certifications": certs,
            "location": location,
            "linkedin_url": linkedin_match.group(0) if linkedin_match else "",
            "github_url": github_match.group(0) if github_match else "",
            "portfolio_url": portfolio_match.group(0) if portfolio_match else "",
            "projects": projects,
            "photo_url": extracted_photo_url,
        },
    }
