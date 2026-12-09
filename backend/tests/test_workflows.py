from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.main import app
from app.models.entities import Application
from app.services.seed_service import seed_initial_data


TEST_ENGINE = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=TEST_ENGINE)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


def setup_test_client() -> TestClient:
    from app.core.config import settings

    settings.SMTP_HOST = ""
    settings.SMTP_USER = ""
    settings.RESEND_API_KEY = ""

    Base.metadata.drop_all(bind=TEST_ENGINE)
    Base.metadata.create_all(bind=TEST_ENGINE)
    db = TestingSessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()

    app.dependency_overrides[get_db] = override_get_db
    return TestClient(app)


def test_dual_registration_and_strict_role_isolation():
    client = setup_test_client()

    # Candidate registration
    cand_resp = client.post(
        "/api/v1/auth/register/candidate",
        json={
            "full_name": "Neha Kapoor",
            "email": "neha.kapoor@test.io",
            "password": "Password@123",
            "education": "B.Tech IT, DTU",
            "experience_years": 2,
            "experience_level": "Mid-Level",
            "skills": ["Python", "FastAPI", "React", "PostgreSQL"],
            "expected_salary_inr": 1400000,
            "location": "Delhi, India",
            "notice_period_days": 15,
            "availability": "15 Days",
        },
    )
    assert cand_resp.status_code == 201, cand_resp.text
    cand_token = cand_resp.json()["access_token"]
    cand_headers = {"Authorization": f"Bearer {cand_token}"}

    # Recruiter registration
    rec_resp = client.post(
        "/api/v1/auth/register/recruiter",
        json={
            "full_name": "Vikram Desai",
            "email": "vikram@orbitlabs.io",
            "password": "Password@123",
            "company_name": "Orbit Labs",
            "industry": "Cloud SaaS",
            "company_type": "Startup",
            "company_size": "11-50",
            "website": "https://orbitlabs.example.com",
            "gst_number": "29AABCO1234L1Z1",
            "hiring_departments": ["Engineering", "Product"],
            "primary_location": "Bengaluru, India",
        },
    )
    assert rec_resp.status_code == 201, rec_resp.text
    rec_token = rec_resp.json()["access_token"]
    rec_headers = {"Authorization": f"Bearer {rec_token}"}

    # Role Isolation: Recruiter CANNOT browse other companies/recruiters OR other companies' jobs
    r_companies = client.get("/api/v1/directories/companies", headers=rec_headers)
    assert r_companies.status_code == 403

    r_jobs = client.get("/api/v1/directories/jobs", headers=rec_headers)
    assert r_jobs.status_code == 403

    r_other_company = client.get("/api/v1/profiles/companies/astra-ai-labs", headers=rec_headers)
    assert r_other_company.status_code == 403

    r_other_job = client.get("/api/v1/jobs/senior-ai-platform-engineer-astra-ai", headers=rec_headers)
    assert r_other_job.status_code == 403

    # Role Isolation: Candidate CANNOT browse candidate talent directory
    c_candidates = client.get("/api/v1/directories/candidates", headers=cand_headers)
    assert c_candidates.status_code == 403

    # Candidate CAN browse companies & jobs; Recruiter CAN browse candidates
    assert client.get("/api/v1/directories/companies", headers=cand_headers).status_code == 200
    assert client.get("/api/v1/directories/candidates", headers=rec_headers).status_code == 200

    # Email Outbox received welcome emails
    outbox = client.get("/api/v1/notifications/outbox", headers=cand_headers).json()
    assert any(e["event_type"] == "candidate_registered" for e in outbox)


def test_qr_membership_job_application_interview_and_escrow_refund_workflows():
    client = setup_test_client()

    # Login seeded candidate (Kabir) and recruiter (Astra AI Labs)
    cand_login = client.post(
        "/api/v1/auth/login",
        json={"email": "kabir.verma@example.com", "password": "Candidate@123"},
    )
    assert cand_login.status_code == 200
    cand_headers = {"Authorization": f"Bearer {cand_login.json()['access_token']}"}

    rec_login = client.post(
        "/api/v1/auth/login",
        json={"email": "talent@astra-ai.io", "password": "Recruiter@123"},
    )
    assert rec_login.status_code == 200
    rec_headers = {"Authorization": f"Bearer {rec_login.json()['access_token']}"}

    # 1. Candidate upgrades to Premium Candidate via Simulated QR Payment
    plans = client.get("/api/v1/plans?role_type=candidate").json()
    premium_plan = next(p for p in plans if p["slug"] == "premium-candidate")
    checkout = client.post(f"/api/v1/plans/{premium_plan['id']}/checkout", headers=cand_headers).json()
    assert checkout["status"] == "pending"
    assert checkout["qr_payload"].startswith("upi://pay?")

    complete_pay = client.post(f"/api/v1/payments/{checkout['order_code']}/complete", headers=cand_headers)
    assert complete_pay.status_code == 200
    assert complete_pay.json()["status"] == "paid"

    me = client.get("/api/v1/auth/me", headers=cand_headers).json()
    assert me["membership_plan"]["slug"] == "premium-candidate"

    # 2. Recruiter generates JD with AI and creates a new job with INR 5,000 refundable deposit
    ai_jd = client.post(
        "/api/v1/ai/job-description",
        headers=rec_headers,
        json={
            "title": "Applied AI Backend Developer",
            "department": "Engineering",
            "key_skills": ["Python", "FastAPI", "SQL"],
            "experience_level": "Mid-Level",
        },
    )
    assert ai_jd.status_code == 200
    jd_data = ai_jd.json()

    job_resp = client.post(
        "/api/v1/jobs",
        headers=rec_headers,
        json={
            "title": "Applied AI Backend Developer",
            "description": jd_data["description"],
            "responsibilities": jd_data["responsibilities"],
            "required_skills": jd_data["required_skills"],
            "soft_skills": jd_data["soft_skills"],
            "qualification_criteria": jd_data["qualification_criteria"],
            "screening_questions": jd_data["screening_questions"],
            "salary_min_inr": 1000000,
            "salary_max_inr": 1600000,
            "location": "Bengaluru, India",
            "work_mode": "Hybrid",
            "experience_min_years": 0,
            "experience_max_years": 3,
            "experience_level": "Mid-Level",
            "employment_type": "Full-Time",
            "industry": "AI & Machine Learning",
            "department": "Engineering",
            "job_role": "AI Backend Developer",
            "deposit_amount_inr": 5000,
            "response_buffer_hours": 48,
        },
    )
    assert job_resp.status_code == 201, job_resp.text
    job_id = job_resp.json()["id"]

    # 3. Candidate applies -> stays Pending Payment until QR completes, and can resume checkout
    apply_resp = client.post(
        f"/api/v1/applications/jobs/{job_id}/apply",
        headers=cand_headers,
        json={"cover_note": "Strong Python & FastAPI internship experience."},
    )
    assert apply_resp.status_code == 201, apply_resp.text
    apply_data = apply_resp.json()
    assert apply_data["requires_deposit_qr"] is True
    assert apply_data["application"]["status"] == "Pending Payment"
    app_id = apply_data["application"]["id"]
    dep_order_code = apply_data["payment_order"]["order_code"]

    # Before payment, applicant is NOT visible as Applied to recruiter; candidate can resume checkout
    assert len(client.get(f"/api/v1/applications/jobs/{job_id}/applicants", headers=rec_headers).json()) == 0
    resume_apply = client.post(
        f"/api/v1/applications/jobs/{job_id}/apply",
        headers=cand_headers,
        json={"cover_note": "Resuming checkout"},
    )
    assert resume_apply.status_code == 201
    assert resume_apply.json()["resumed_pending_payment"] is True
    assert resume_apply.json()["payment_order"]["order_code"] == dep_order_code

    dep_paid = client.post(f"/api/v1/payments/{dep_order_code}/complete", headers=cand_headers)
    assert dep_paid.status_code == 200
    assert dep_paid.json()["status"] == "held_in_escrow"
    assert dep_paid.json()["details"]["application_status"] == "Applied"

    # Auto-review marks Applied -> Under Review when recruiter visits candidate projects/skills page
    mark_rev = client.post(f"/api/v1/applications/{app_id}/mark-reviewed", headers=rec_headers)
    assert mark_rev.status_code == 200
    assert mark_rev.json()["updated"] is True
    assert mark_rev.json()["application"]["status"] == "Under Review"

    # Selected and Rejected are blocked before an interview is completed; Assessment round is removed
    assert (
        client.post(
            f"/api/v1/applications/{app_id}/stage",
            headers=rec_headers,
            json={"stage": "Selected", "note": "Premature selection attempt"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/v1/interviews",
            headers=rec_headers,
            json={
                "application_id": app_id,
                "round_type": "Assessment",
                "scheduled_at": (datetime.now(timezone.utc) + timedelta(days=2)).isoformat(),
                "meeting_link_or_location": "https://meet.jobbers.local/x",
            },
        ).status_code
        == 422
    )

    # 4. Recruiter schedules Offline Technical Interview (with Google Maps link) -> moves stage + sends email
    iv_resp = client.post(
        "/api/v1/interviews",
        headers=rec_headers,
        json={
            "application_id": app_id,
            "round_type": "Technical Interview",
            "interview_mode": "offline",
            "scheduled_at": (datetime.now(timezone.utc) + timedelta(days=2)).isoformat(),
            "duration_minutes": 45,
            "meeting_link_or_location": "Astra AI Labs, Indiranagar 100ft Rd, Bengaluru",
            "interviewer_name": "Meera Nair",
            "notes": "API design & SQL query optimization",
        },
    )
    assert iv_resp.status_code == 201, iv_resp.text
    iv_data = iv_resp.json()
    assert iv_data["interview_mode"] == "offline"
    assert iv_data["maps_url"].startswith("https://www.google.com/maps/search/?api=1&query=")

    # Complete interview before moving to Selected -> Joined
    assert (
        client.patch(
            f"/api/v1/interviews/{iv_data['id']}",
            headers=rec_headers,
            json={"status": "completed", "feedback": "Solid system design", "interview_score": 9},
        ).status_code
        == 200
    )

    # Candidate can now submit a verified company review
    rev_resp = client.post(
        "/api/v1/profiles/companies/astra-ai-labs/reviews",
        headers=cand_headers,
        json={
            "application_id": app_id,
            "rating": 5,
            "title": "Prompt technical scheduling",
            "pros": "Clear expectations and responsive hiring team.",
            "cons": "",
            "interview_experience": "Positive",
        },
    )
    assert rev_resp.status_code == 201, rev_resp.text

    # 5. Joined requires Selected first; Selected -> Joined -> Escrow auto-refunds
    assert (
        client.post(
            f"/api/v1/applications/{app_id}/stage",
            headers=rec_headers,
            json={"stage": "Joined", "note": "Skip selected attempt"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            f"/api/v1/applications/{app_id}/stage",
            headers=rec_headers,
            json={"stage": "Selected", "note": "Great technical round"},
        ).status_code
        == 200
    )
    joined_resp = client.post(
        f"/api/v1/applications/{app_id}/stage",
        headers=rec_headers,
        json={"stage": "Joined", "note": "Completed onboarding"},
    )
    assert joined_resp.status_code == 200
    assert joined_resp.json()["escrow"]["escrow_status"] == "refunded"
    assert joined_resp.json()["escrow"]["refund_trigger_rule"] == "candidate_onboarded"

    # Check Email Outbox captured interview & refund emails
    outbox = client.get("/api/v1/notifications/outbox", headers=cand_headers).json()
    event_types = {e["event_type"] for e in outbox}
    assert "deposit_held" in event_types
    assert "interview_scheduled" in event_types
    assert "deposit_refunded" in event_types


def test_sla_expiry_and_withdrawal_with_proof_refunds():
    client = setup_test_client()

    cand_login = client.post(
        "/api/v1/auth/login",
        json={"email": "sneha.iyer@example.com", "password": "Candidate@123"},
    )
    cand_headers = {"Authorization": f"Bearer {cand_login.json()['access_token']}"}

    # Find FinPulse PM job
    jobs = client.get("/api/v1/directories/jobs?keyword=Product Manager").json()["items"]
    assert len(jobs) >= 1
    pm_job = jobs[0]

    # Apply + pay deposit
    apply_resp = client.post(
        f"/api/v1/applications/jobs/{pm_job['id']}/apply",
        headers=cand_headers,
        json={"cover_note": "4 years FinTech PM"},
    ).json()
    app_id = apply_resp["application"]["id"]
    client.post(f"/api/v1/payments/{apply_resp['payment_order']['order_code']}/complete", headers=cand_headers)

    # Candidate withdraws with proof -> stays PENDING for Admin final decision (AI assists only)
    withdraw_resp = client.post(
        f"/api/v1/applications/{app_id}/withdraw",
        headers=cand_headers,
        json={
            "reason": "Accepted competing offer letter",
            "proof_text": "Attached signed offer letter from previous interview loop and medical family relocation schedule.",
        },
    )
    assert withdraw_resp.status_code == 200, withdraw_resp.text
    wdata = withdraw_resp.json()
    assert wdata["withdrawal_request"]["status"] == "pending"
    assert wdata["application"]["escrow"]["escrow_status"] == "refund_requested"
    withdrawal_id = wdata["withdrawal_request"]["id"]

    # Company adds context (cannot decide final refund), then Admin makes final decision
    fin_login = client.post(
        "/api/v1/auth/login",
        json={"email": "hiring@finpulse.in", "password": "Recruiter@123"},
    ).json()
    fin_headers = {"Authorization": f"Bearer {fin_login['access_token']}"}
    assert (
        client.post(
            f"/api/v1/deposits/withdrawals/{withdrawal_id}/context",
            headers=fin_headers,
            json={"company_context": "Candidate notified us early before technical interview."},
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/v1/deposits/withdrawals/{withdrawal_id}/decide",
            headers=fin_headers,
            json={"decision": "approved", "review_note": "Recruiter attempt"},
        ).status_code
        == 403
    )

    adm_login = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@jobbers.io", "password": "Admin@123"},
    ).json()
    adm_headers = {"Authorization": f"Bearer {adm_login['access_token']}"}
    adm_decide = client.post(
        f"/api/v1/deposits/withdrawals/{withdrawal_id}/decide",
        headers=adm_headers,
        json={"decision": "approved", "review_note": "Verified offer proof and company context"},
    )
    assert adm_decide.status_code == 200
    assert adm_decide.json()["escrow_status"] == "refunded"

    # Test SLA expiry trigger restricted to trusted role (candidate blocked, admin allowed)
    jobs2 = client.get("/api/v1/directories/jobs?keyword=Full-Stack").json()["items"]
    job2 = next(j for j in jobs2 if j["deposit_amount_inr"] > 0)
    apply2 = client.post(
        f"/api/v1/applications/jobs/{job2['id']}/apply",
        headers=cand_headers,
        json={"cover_note": "Applying for SLA test"},
    ).json()
    app2_id = apply2["application"]["id"]
    client.post(f"/api/v1/payments/{apply2['payment_order']['order_code']}/complete", headers=cand_headers)

    # Simulate SLA deadline elapsed in DB
    db = TestingSessionLocal()
    try:
        app_row = db.query(Application).filter(Application.id == app2_id).first()
        app_row.response_deadline_at = datetime.now(timezone.utc) - timedelta(hours=5)
        db.commit()
    finally:
        db.close()

    assert client.post("/api/v1/deposits/check-sla", headers=cand_headers).status_code == 403
    sla_resp = client.post("/api/v1/deposits/check-sla", headers=adm_headers)
    assert sla_resp.status_code == 200
    assert sla_resp.json()["processed_count"] >= 1
    assert any(e["application_id"] == app2_id and e["refund_trigger_rule"] == "company_response_buffer_exceeded" for e in sla_resp.json()["refunded_escrows"])


def test_plan_rules_verification_evidence_and_shared_company_seats():
    client = setup_test_client()

    # 1. Verified Candidate cannot be purchased; must submit evidence for Admin review
    cand_login = client.post(
        "/api/v1/auth/login",
        json={"email": "sneha.iyer@example.com", "password": "Candidate@123"},
    ).json()
    cand_headers = {"Authorization": f"Bearer {cand_login['access_token']}"}

    plans = client.get("/api/v1/plans?role_type=candidate").json()
    ver_plan = next(p for p in plans if p["slug"] == "verified-candidate")
    assert ver_plan["price_inr"] == 0
    assert ver_plan["is_purchasable"] is False

    buy_ver = client.post(f"/api/v1/plans/{ver_plan['id']}/checkout", headers=cand_headers)
    assert buy_ver.status_code == 400

    req_ver = client.post(
        "/api/v1/profiles/candidate/request-verification",
        headers=cand_headers,
        json={"evidence": "IIM Indore MBA transcript + CredOrbit employment letter"},
    )
    assert req_ver.status_code == 200
    assert req_ver.json()["verification_status"] == "pending"

    # Admin verifies evidence and edits a plan limit
    adm_login = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@jobbers.io", "password": "Admin@123"},
    ).json()
    adm_headers = {"Authorization": f"Bearer {adm_login['access_token']}"}

    cand_me = client.get("/api/v1/profiles/candidate/me", headers=cand_headers).json()
    adm_ver = client.post(
        f"/api/v1/admin/candidates/{cand_me['id']}/verify",
        headers=adm_headers,
        json={"is_verified": True, "verification_note": "Checked degree and employment proof"},
    )
    assert adm_ver.status_code == 200
    assert adm_ver.json()["is_verified"] is True

    prem_plan = next(p for p in plans if p["slug"] == "premium-candidate")
    edit_plan = client.put(
        f"/api/v1/admin/plans/{prem_plan['id']}",
        headers=adm_headers,
        json={"price_inr": 1299, "monthly_credits": 60},
    )
    assert edit_plan.status_code == 200
    assert edit_plan.json()["price_inr"] == 1299

    # 2. Company owns one subscription; invited HR seat shares company jobs & plan
    rec_login = client.post(
        "/api/v1/auth/login",
        json={"email": "talent@astra-ai.io", "password": "Recruiter@123"},
    ).json()
    rec_headers = {"Authorization": f"Bearer {rec_login['access_token']}"}

    invite = client.post(
        "/api/v1/profiles/company/invite-seat",
        headers=rec_headers,
        json={
            "full_name": "Arjun HR Manager",
            "email": "arjun.hr@astra-ai.io",
            "password": "Password@123",
            "seat_role": "hiring_manager",
        },
    )
    assert invite.status_code == 201, invite.text

    hr_login = client.post(
        "/api/v1/auth/login",
        json={"email": "arjun.hr@astra-ai.io", "password": "Password@123"},
    ).json()
    hr_headers = {"Authorization": f"Bearer {hr_login['access_token']}"}
    hr_jobs = client.get("/api/v1/jobs/mine", headers=hr_headers).json()
    assert len(hr_jobs) >= 2


def test_tiered_ats_resume_docx_parse_consent_and_readonly_get():
    from io import BytesIO
    from docx import Document

    client = setup_test_client()

    # 1. Startup recruiter blocked from ATS; Astra (Hiring Partner) gets threshold-paginated ATS + top 10 discovery
    startup_reg = client.post(
        "/api/v1/auth/register/recruiter",
        json={
            "full_name": "Startup Owner",
            "email": "owner@tinyseed.io",
            "password": "Password@123",
            "company_name": "TinySeed AI",
            "industry": "AI & Machine Learning",
            "company_type": "Startup",
            "company_size": "1-10",
            "hiring_departments": ["Engineering"],
            "primary_location": "Bengaluru, India",
        },
    ).json()
    startup_headers = {"Authorization": f"Bearer {startup_reg['access_token']}"}
    startup_job = client.post(
        "/api/v1/jobs",
        headers=startup_headers,
        json={
            "title": "Founding Python Engineer",
            "description": "Build fast backend services with Python and FastAPI.",
            "required_skills": ["Python", "FastAPI"],
            "qualification_criteria": "1+ year Python",
            "salary_min_inr": 800000,
            "salary_max_inr": 1400000,
            "location": "Bengaluru, India",
            "experience_min_years": 1,
            "experience_max_years": 3,
            "industry": "AI & Machine Learning",
            "department": "Engineering",
            "job_role": "Backend Engineer",
            "deposit_amount_inr": 0,
        },
    ).json()
    # Startup recruiter blocked from ATS & AI Under Review; Astra (Hiring Partner) gets threshold-paginated ATS + AI Under Review + top 10 discovery
    assert client.post(f"/api/v1/ai/jobs/{startup_job['id']}/ai-under-review", headers=startup_headers).status_code == 403
    assert client.get(f"/api/v1/ai/jobs/{startup_job['id']}/ats-applicants", headers=startup_headers).status_code == 403

    # Verify post-Under Review decision rules on Startup manual flow:
    # Cannot reject untouched Applied, CAN reject after Under Review, CANNOT select without completed interview
    sneha_l = client.post("/api/v1/auth/login", json={"email": "sneha.iyer@example.com", "password": "Candidate@123"}).json()
    sneha_h = {"Authorization": f"Bearer {sneha_l['access_token']}"}
    s_apply = client.post(f"/api/v1/applications/jobs/{startup_job['id']}/apply", headers=sneha_h, json={"cover_note": "Testing review gate"}).json()
    s_app_id = s_apply["application"]["id"]
    assert client.post(f"/api/v1/applications/{s_app_id}/stage", headers=startup_headers, json={"stage": "Rejected"}).status_code == 400
    assert client.post(f"/api/v1/applications/{s_app_id}/mark-reviewed", headers=startup_headers).status_code == 200
    assert client.post(f"/api/v1/applications/{s_app_id}/stage", headers=startup_headers, json={"stage": "Selected"}).status_code == 400
    assert client.post(f"/api/v1/applications/{s_app_id}/stage", headers=startup_headers, json={"stage": "Rejected", "note": "Did not pass screening"}).status_code == 200

    astra_login = client.post(
        "/api/v1/auth/login",
        json={"email": "talent@astra-ai.io", "password": "Recruiter@123"},
    ).json()
    astra_headers = {"Authorization": f"Bearer {astra_login['access_token']}"}
    astra_jobs = client.get("/api/v1/jobs/mine", headers=astra_headers).json()
    senior_job = next(j for j in astra_jobs if j["slug"] == "senior-ai-platform-engineer-astra-ai")
    assert client.post(f"/api/v1/ai/jobs/{senior_job['id']}/ai-under-review", headers=astra_headers).status_code == 200
    ats_resp = client.get(f"/api/v1/ai/jobs/{senior_job['id']}/ats-applicants?page=1&page_size=25", headers=astra_headers)
    assert ats_resp.status_code == 200
    assert ats_resp.json()["mode"] == "threshold_paginated"
    assert len(ats_resp.json()["items"]) >= 1
    assert "matched_projects" in ats_resp.json()["items"][0]

    rec_cand = client.get("/api/v1/directories/candidates/recommended", headers=astra_headers)
    assert rec_cand.status_code == 200
    assert len(rec_cand.json()["items"]) <= 10

    # 2. Resume DOCX extraction requires explicit confirmation before saving & AI consent respected
    cand_login = client.post(
        "/api/v1/auth/login",
        json={"email": "kabir.verma@example.com", "password": "Candidate@123"},
    ).json()
    cand_headers = {"Authorization": f"Bearer {cand_login['access_token']}"}

    doc = Document()
    doc.add_paragraph("Kabir Verma")
    doc.add_paragraph("Applied ML Engineer with 2 years experience in Bengaluru")
    doc.add_paragraph("Skills: Python, FastAPI, PostgreSQL, Docker, PyTorch")
    doc.add_paragraph("https://github.com/kabir-parsed-demo")
    buf = BytesIO()
    doc.save(buf)
    buf.seek(0)

    parse_resp = client.post(
        "/api/v1/profiles/candidate/resume-parse",
        headers=cand_headers,
        files={"file": ("kabir_resume.docx", buf.getvalue(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
    )
    assert parse_resp.status_code == 200, parse_resp.text
    extracted = parse_resp.json()["extracted_fields"]
    assert "PyTorch" in extracted["skills"]
    assert extracted["github_url"] == "https://github.com/kabir-parsed-demo"

    # Profile was NOT overwritten before explicit save
    prof_before = client.get("/api/v1/profiles/candidate/me", headers=cand_headers).json()
    assert prof_before["github_url"] != "https://github.com/kabir-parsed-demo"

    # External AI consent=False must not call external provider
    ai_no_consent = client.post(
        "/api/v1/ai/resume-enhance",
        headers=cand_headers,
        json={"target_role": "ML Engineer", "external_ai_consent": False},
    )
    assert ai_no_consent.status_code == 200
    assert "local-smart-engine" in ai_no_consent.json()["provider"]

    # GET /directories/jobs stays read-only (does not write search_history)
    assert client.get("/api/v1/directories/jobs?keyword=UniqueSearchTerm99", headers=cand_headers).status_code == 200
    db = TestingSessionLocal()
    try:
        from app.models.entities import CandidateProfile
        p = db.query(CandidateProfile).filter(CandidateProfile.slug == "kabir-verma").first()
        assert "UniqueSearchTerm99" not in (p.search_history or [])
    finally:
        db.close()


def test_dedicated_ai_routing_interviews_and_elite_prep():
    from app.services import ai_service

    client = setup_test_client()

    # 1. Dedicated AI routing map is exposed by /ai/provider-info
    pinfo = client.get("/api/v1/ai/provider-info")
    assert pinfo.status_code == 200
    routing = pinfo.json()["routing"]
    assert "candidate_review" in routing
    assert "refund_review" in routing
    assert "recruiter_admin_helper" in routing
    assert "ats_scoring" in routing
    assert "elite_interview_prep" in routing
    assert ai_service.get_ai_provider_routing_map() == routing

    # 2. Candidate confirm / request reschedule + Recruiter reschedule / complete & feedback
    astra_login = client.post(
        "/api/v1/auth/login",
        json={"email": "talent@astra-ai.io", "password": "Recruiter@123"},
    ).json()
    astra_headers = {"Authorization": f"Bearer {astra_login['access_token']}"}

    cand_login = client.post(
        "/api/v1/auth/login",
        json={"email": "kabir.verma@example.com", "password": "Candidate@123"},
    ).json()
    cand_headers = {"Authorization": f"Bearer {cand_login['access_token']}"}

    cand_ivs = client.get("/api/v1/interviews/mine", headers=cand_headers).json()
    if not cand_ivs:
        astra_jobs = client.get("/api/v1/jobs/mine", headers=astra_headers).json()
        target_astra_job = astra_jobs[0]
        cand_apps = client.get("/api/v1/applications/mine", headers=cand_headers).json()
        app_for_astra = next((a for a in cand_apps if a["job_id"] == target_astra_job["id"]), None)
        if not app_for_astra:
            apply_res = client.post(
                f"/api/v1/applications/jobs/{target_astra_job['id']}/apply",
                headers=cand_headers,
                json={"cover_note": "Testing interview workflow"},
            ).json()
            if apply_res.get("payment_order"):
                client.post(
                    f"/api/v1/payments/{apply_res['payment_order']['order_code']}/complete",
                    headers=cand_headers,
                )
            app_id_for_iv = apply_res["application"]["id"]
        else:
            app_id_for_iv = app_for_astra["id"]
        client.post(
            "/api/v1/interviews",
            headers=astra_headers,
            json={
                "application_id": app_id_for_iv,
                "round_type": "Technical Interview",
                "scheduled_at": "2026-12-20T11:00:00Z",
                "duration_minutes": 45,
                "meeting_link_or_location": "https://meet.jobbers.local/test-iv",
                "interviewer_name": "Astra Lead",
                "notes": "Initial interview slot",
            },
        )
        cand_ivs = client.get("/api/v1/interviews/mine", headers=cand_headers).json()

    assert len(cand_ivs) >= 1
    iv_id = cand_ivs[0]["id"]

    # Candidate requests reschedule, then confirms after recruiter updates
    resched_req = client.post(
        f"/api/v1/interviews/{iv_id}/respond",
        headers=cand_headers,
        json={"candidate_response": "reschedule_requested", "reschedule_reason": "University exam overlap at 11am"},
    )
    assert resched_req.status_code == 200, resched_req.text
    assert resched_req.json()["candidate_response"] == "reschedule_requested"
    assert "exam overlap" in resched_req.json()["reschedule_reason"]

    # Non-owner candidate cannot update recruiter fields
    assert (
        client.patch(
            f"/api/v1/interviews/{iv_id}",
            headers=cand_headers,
            json={"status": "cancelled"},
        ).status_code
        == 403
    )

    rec_resched = client.patch(
        f"/api/v1/interviews/{iv_id}",
        headers=astra_headers,
        json={"status": "rescheduled", "notes": "Moved to 4 PM IST"},
    )
    assert rec_resched.status_code == 200
    assert rec_resched.json()["status"] == "rescheduled"

    cand_confirm = client.post(
        f"/api/v1/interviews/{iv_id}/respond",
        headers=cand_headers,
        json={"candidate_response": "confirmed"},
    )
    assert cand_confirm.status_code == 200
    assert cand_confirm.json()["candidate_response"] == "confirmed"

    rec_complete = client.patch(
        f"/api/v1/interviews/{iv_id}",
        headers=astra_headers,
        json={"status": "completed", "feedback": "Strong distributed systems clarity", "interview_score": 9},
    )
    assert rec_complete.status_code == 200
    assert rec_complete.json()["status"] == "completed"
    assert rec_complete.json()["interview_score"] == 9
    assert "distributed systems" in rec_complete.json()["feedback"]

    # 3. Elite JD-based Interactive Interview Prep: blocked for Free/Premium (403), works for Elite (200)
    jobs = client.get("/api/v1/directories/jobs").json()["items"]
    target_job_id = jobs[0]["id"]

    sneha_login = client.post(
        "/api/v1/auth/login",
        json={"email": "sneha.iyer@example.com", "password": "Candidate@123"},
    ).json()
    sneha_headers = {"Authorization": f"Bearer {sneha_login['access_token']}"}
    assert (
        client.post(
            "/api/v1/ai/elite-interview/prep",
            headers=sneha_headers,
            json={"job_id": target_job_id, "round_type": "Technical Interview", "external_ai_consent": False},
        ).status_code
        == 403
    )

    # Mawa AI is blocked (403) for Free/Verified candidates, allowed (200) for Premium/Elite
    assert (
        client.post(
            "/api/v1/ai/mawa-chat",
            headers=sneha_headers,
            json={"job_id": target_job_id, "question": "What skills matter most?", "external_ai_consent": False},
        ).status_code
        == 403
    )

    # Upgrade Kabir to Elite Candidate via simulated checkout and verify Elite JD prep + Mawa AI unlock
    c_plans = client.get("/api/v1/plans?role_type=candidate").json()
    elite_plan = next(p for p in c_plans if p["slug"] == "elite-candidate")
    chk = client.post(f"/api/v1/plans/{elite_plan['id']}/checkout", headers=cand_headers)
    assert chk.status_code == 200, chk.text
    order_code = chk.json()["order_code"]
    assert client.post(f"/api/v1/payments/{order_code}/complete", headers=cand_headers).status_code == 200

    mawa_resp = client.post(
        "/api/v1/ai/mawa-chat",
        headers=cand_headers,
        json={"job_id": target_job_id, "question": "How should I prepare for interviews?", "external_ai_consent": False},
    )
    assert mawa_resp.status_code == 200, mawa_resp.text
    assert mawa_resp.json()["assistant_name"] == "Mawa AI"
    assert len(mawa_resp.json()["answer"]) >= 10

    # Elite Multiple Resume Versions: upload a DOCX/PDF resume and auto-title by detected role
    from io import BytesIO
    from docx import Document

    v_doc = Document()
    v_doc.add_paragraph("Kabir Verma")
    v_doc.add_paragraph("Senior Distributed Backend Engineer")
    v_doc.add_paragraph("Skills: Python, FastAPI, PostgreSQL, Docker, Kubernetes")
    v_buf = BytesIO()
    v_doc.save(v_buf)
    ver_upload = client.post(
        "/api/v1/profiles/candidate/resume-versions/upload",
        headers=cand_headers,
        files={
            "file": (
                "backend_cv.docx",
                v_buf.getvalue(),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert ver_upload.status_code == 200, ver_upload.text
    added_ver = ver_upload.json()["added_version"]
    assert "Backend Engineer" in added_ver["name"]
    assert added_ver["resume_url"].startswith("/uploads/")
    assert "Kubernetes" in added_ver["skills"]

    prep_resp = client.post(
        "/api/v1/ai/elite-interview/prep",
        headers=cand_headers,
        json={"job_id": target_job_id, "round_type": "Technical Interview", "external_ai_consent": False},
    )
    assert prep_resp.status_code == 200, prep_resp.text
    prep_json = prep_resp.json()
    assert len(prep_json["questions"]) >= 3

    ans_resp = client.post(
        "/api/v1/ai/elite-interview/answer",
        headers=cand_headers,
        json={
            "job_id": target_job_id,
            "round_type": "Technical Interview",
            "question": prep_json["questions"][0]["question"],
            "candidate_answer": "I implemented async FastAPI caching and reduced P99 latency by 42% using PostgreSQL indexes and structured metrics.",
            "external_ai_consent": False,
        },
    )
    assert ans_resp.status_code == 200, ans_resp.text
    assert 1 <= ans_resp.json()["score_out_of_10"] <= 10
    assert ans_resp.json()["follow_up_question"]

    # 4. Admin OpenAI article helper
    adm_login = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@jobbers.io", "password": "Admin@123"},
    ).json()
    adm_headers = {"Authorization": f"Bearer {adm_login['access_token']}"}
    draft_resp = client.post(
        "/api/v1/admin/articles/draft-ai",
        headers=adm_headers,
        json={"topic": "Structured project storytelling", "category": "Interview Prep"},
    )
    assert draft_resp.status_code == 200, draft_resp.text
    assert draft_resp.json()["title"]
    assert draft_resp.json()["content"]


def test_forgot_and_reset_password_flow():
    import re
    from app.models.entities import EmailOutbox

    client = setup_test_client()

    # Unknown email returns 404 (not registered)
    unk = client.post("/api/v1/auth/forgot-password", json={"email": "nobody@example.com"})
    assert unk.status_code == 404

    # Valid email generates 6-digit code in EmailOutbox + hashes in DB
    fp = client.post("/api/v1/auth/forgot-password", json={"email": "sneha.iyer@example.com"})
    assert fp.status_code == 200

    db = TestingSessionLocal()
    try:
        mail = (
            db.query(EmailOutbox)
            .filter(
                EmailOutbox.recipient_email == "sneha.iyer@example.com",
                EmailOutbox.event_type == "password_reset",
            )
            .order_by(EmailOutbox.id.desc())
            .first()
        )
        assert mail is not None
        m = re.search(r"reset OTP is:\s*(\d{6})", mail.body_text)
        assert m is not None
        code = m.group(1)
    finally:
        db.close()

    # Wrong code fails 400
    bad_reset = client.post(
        "/api/v1/auth/reset-password",
        json={"email": "sneha.iyer@example.com", "code": "000000", "new_password": "NewPassword@99"},
    )
    assert bad_reset.status_code == 400

    # Valid code updates password & invalidates reuse
    good_reset = client.post(
        "/api/v1/auth/reset-password",
        json={"email": "sneha.iyer@example.com", "code": code, "new_password": "NewPassword@99"},
    )
    assert good_reset.status_code == 200, good_reset.text

    reuse = client.post(
        "/api/v1/auth/reset-password",
        json={"email": "sneha.iyer@example.com", "code": code, "new_password": "AnotherPassword@99"},
    )
    assert reuse.status_code == 400

    # Old password rejected, new password succeeds
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "sneha.iyer@example.com", "password": "Candidate@123"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "sneha.iyer@example.com", "password": "NewPassword@99"},
        ).status_code
        == 200
    )


def test_free_user_email_otp_upgrade_to_verified():
    import re
    from app.models.entities import EmailOutbox

    client = setup_test_client()

    # Sneha starts as Free Candidate (unverified)
    login = client.post(
        "/api/v1/auth/login",
        json={"email": "sneha.iyer@example.com", "password": "Candidate@123"},
    ).json()
    headers = {"Authorization": f"Bearer {login['access_token']}"}
    me_before = client.get("/api/v1/profiles/candidate/me", headers=headers).json()
    assert me_before["membership_tier_slug"] == "free-candidate"
    assert me_before["is_verified"] is False

    # Send Email OTP
    send_resp = client.post("/api/v1/profiles/candidate/send-verification-otp", headers=headers)
    assert send_resp.status_code == 200, send_resp.text

    db = TestingSessionLocal()
    try:
        mail = (
            db.query(EmailOutbox)
            .filter(
                EmailOutbox.recipient_email == "sneha.iyer@example.com",
                EmailOutbox.event_type == "email_verification_otp",
            )
            .order_by(EmailOutbox.id.desc())
            .first()
        )
        assert mail is not None
        m = re.search(r"verification OTP is:\s*(\d{6})", mail.body_text)
        assert m is not None
        otp = m.group(1)
    finally:
        db.close()

    # Invalid OTP fails 400
    assert (
        client.post(
            "/api/v1/profiles/candidate/verify-email-otp",
            headers=headers,
            json={"code": "000000"},
        ).status_code
        == 400
    )

    # Valid OTP promotes free-candidate -> verified-candidate cleanly
    ok_resp = client.post(
        "/api/v1/profiles/candidate/verify-email-otp",
        headers=headers,
        json={"code": otp},
    )
    assert ok_resp.status_code == 200, ok_resp.text
    assert ok_resp.json()["verified"] is True
    assert ok_resp.json()["upgraded_to_verified"] is True
    assert ok_resp.json()["profile"]["is_verified"] is True
    assert ok_resp.json()["profile"]["membership_tier_slug"] == "verified-candidate"

    # Reusing same OTP fails 400
    assert (
        client.post(
            "/api/v1/profiles/candidate/verify-email-otp",
            headers=headers,
            json={"code": otp},
        ).status_code
        == 400
    )

    # Clear Outbox removes user's own outbox messages without affecting other users
    my_outbox = client.get("/api/v1/notifications/outbox", headers=headers).json()
    assert len(my_outbox) >= 1

    aarav_login = client.post(
        "/api/v1/auth/login",
        json={"email": "aarav.sharma@example.com", "password": "Candidate@123"},
    ).json()
    aarav_headers = {"Authorization": f"Bearer {aarav_login['access_token']}"}
    aarav_outbox_before = client.get("/api/v1/notifications/outbox", headers=aarav_headers).json()
    assert len(aarav_outbox_before) >= 1

    # Cannot delete another user's outbox item
    assert (
        client.delete(
            f"/api/v1/notifications/outbox/{aarav_outbox_before[0]['id']}",
            headers=headers,
        ).status_code
        == 403
    )

    # User clears their own entire outbox + marks alerts read
    clr = client.post("/api/v1/notifications/outbox/clear", headers=headers)
    assert clr.status_code == 200
    assert clr.json()["cleared_count"] >= 1
    assert client.get("/api/v1/notifications/outbox", headers=headers).json() == []
    assert len(client.get("/api/v1/notifications/outbox", headers=aarav_headers).json()) == len(aarav_outbox_before)


