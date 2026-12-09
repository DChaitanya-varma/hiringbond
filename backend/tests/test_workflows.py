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

    # Role Isolation: Recruiter CANNOT browse other companies/recruiters
    r_companies = client.get("/api/v1/directories/companies", headers=rec_headers)
    assert r_companies.status_code == 403

    r_other_company = client.get("/api/v1/profiles/companies/astra-ai-labs", headers=rec_headers)
    assert r_other_company.status_code == 403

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

    # 3. Candidate applies and completes Deposit QR Checkout
    apply_resp = client.post(
        f"/api/v1/applications/jobs/{job_id}/apply",
        headers=cand_headers,
        json={"cover_note": "Strong Python & FastAPI internship experience."},
    )
    assert apply_resp.status_code == 201, apply_resp.text
    apply_data = apply_resp.json()
    assert apply_data["requires_deposit_qr"] is True
    app_id = apply_data["application"]["id"]
    dep_order_code = apply_data["payment_order"]["order_code"]

    dep_paid = client.post(f"/api/v1/payments/{dep_order_code}/complete", headers=cand_headers)
    assert dep_paid.status_code == 200
    assert dep_paid.json()["status"] == "held_in_escrow"

    # 4. Recruiter schedules Technical Interview -> moves stage + sends email
    iv_resp = client.post(
        "/api/v1/interviews",
        headers=rec_headers,
        json={
            "application_id": app_id,
            "round_type": "Technical Interview",
            "scheduled_at": (datetime.now(timezone.utc) + timedelta(days=2)).isoformat(),
            "duration_minutes": 45,
            "meeting_link_or_location": "https://meet.jobbers.local/tech-round",
            "interviewer_name": "Meera Nair",
            "notes": "API design & SQL query optimization",
        },
    )
    assert iv_resp.status_code == 201, iv_resp.text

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

    # 5. Recruiter moves candidate to Selected -> Joined -> Escrow auto-refunds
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

    # Candidate withdraws with valid proof -> AI auto-approves refund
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
    assert wdata["withdrawal_request"]["status"] == "approved"
    assert wdata["application"]["escrow"]["escrow_status"] == "refunded"

    # Test SLA expiry trigger on another seeded job
    jobs2 = client.get("/api/v1/directories/jobs?keyword=Full-Stack").json()["items"]
    job2 = jobs2[0]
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

    sla_resp = client.post("/api/v1/deposits/check-sla", headers=cand_headers)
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

