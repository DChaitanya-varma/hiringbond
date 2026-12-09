from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.entities import (
    Application,
    ArticleComment,
    CandidateProfile,
    CareerArticle,
    CompanyProfile,
    CompanyReview,
    DepositEscrow,
    HiringResource,
    Interview,
    JobPosting,
    MembershipPlan,
    PaymentOrder,
    User,
    UserMembership,
)
from app.services.ai_service import compute_candidate_match
from app.services.email_service import dispatch_workflow_email


def _sync_existing_demo_settings(db: Session, plans_data: list[dict]) -> None:
    """Safely align existing seeded plan copy, company size tiers, and demo accounts with current settings."""
    plans_by_slug: dict[str, MembershipPlan] = {}
    for pdata in plans_data:
        plan = db.query(MembershipPlan).filter(MembershipPlan.slug == pdata["slug"]).first()
        if plan:
            plan.features = pdata["features"]
            plan.pricing_note = pdata["pricing_note"]
            plan.recommended_for_size = pdata["recommended_for_size"]
            plans_by_slug[plan.slug] = plan

    size_map = {
        "astra-ai-labs": ("hiring-partner", "Agency (Any Size)", "Product / Agency"),
        "finpulse-systems": ("enterprise-employer", "201+", "Product"),
        "kestrel-cloud-health": ("professional-employer", "11-200", "Startup"),
    }
    for slug, (tier_slug, size_val, ctype) in size_map.items():
        comp = db.query(CompanyProfile).filter(CompanyProfile.slug == slug).first()
        if comp:
            comp.membership_tier_slug = tier_slug
            comp.company_size = size_val
            comp.company_type = ctype

    # Ensure 4th demo company (Startup Employer 1-10 tier) exists for side-by-side tier demos
    if not db.query(CompanyProfile).filter(CompanyProfile.slug == "novaseed-labs").first():
        startup_plan = plans_by_slug.get("startup-employer")
        existing_u = db.query(User).filter(User.email == "founders@novaseed.io").first()
        if startup_plan and not existing_u:
            now = datetime.now(timezone.utc)
            u = User(
                email="founders@novaseed.io",
                password_hash=hash_password("Recruiter@123"),
                role="recruiter",
                full_name="Vikram Sethi",
                credits_balance=startup_plan.monthly_credits,
            )
            db.add(u)
            db.flush()
            db.add(UserMembership(user_id=u.id, plan_id=startup_plan.id, status="active", started_at=now, expires_at=now + timedelta(days=30)))
            cp = CompanyProfile(
                user_id=u.id,
                slug="novaseed-labs",
                company_name="NovaSeed Labs",
                tagline="Developer productivity tooling for early-stage SaaS teams",
                overview="NovaSeed Labs is a lean 8-person seed startup building local-first developer workflows.",
                industry="Developer Tools",
                company_type="Startup",
                company_size="1-10",
                website="https://novaseed.example.com",
                gst_number="29AABCN1122D1Z4",
                hiring_departments=["Engineering", "Design"],
                office_locations=["Bengaluru", "Remote"],
                primary_location="Bengaluru, India",
                culture="Fast-shipping founding team where engineers own product end-to-end.",
                benefits=["Founding Equity", "Remote Stipend", "Flexible Hours"],
                hiring_process=["Portfolio Screen", "Founder Pairing Session", "Final Chat"],
                hiring_status="Actively Hiring",
                company_credits=startup_plan.monthly_credits,
                client_workspaces=["Internal Hiring"],
                membership_tier_slug=startup_plan.slug,
                is_featured=False,
                is_verified=True,
            )
            db.add(cp)
            db.flush()
            u.company_id = cp.id
            db.add(
                JobPosting(
                    company_id=cp.id,
                    slug="founding-fullstack-engineer-novaseed",
                    title="Founding Full-Stack Engineer",
                    description="Build core React + FastAPI features directly with the founders at NovaSeed Labs.",
                    responsibilities=[
                        "Ship end-to-end product features in React, TypeScript, and FastAPI.",
                        "Talk directly with early design-partner engineering teams.",
                    ],
                    required_skills=["React", "TypeScript", "Python", "FastAPI", "PostgreSQL"],
                    soft_skills=["Ownership", "Rapid Prototyping"],
                    qualification_criteria="1-3 years building web applications cleanly.",
                    screening_questions=["Share a product or tool you built from zero to launch."],
                    salary_min_inr=1200000,
                    salary_max_inr=1800000,
                    location="Bengaluru, India",
                    work_mode="Hybrid",
                    experience_min_years=1,
                    experience_max_years=3,
                    experience_level="Mid-Level",
                    employment_type="Full-Time",
                    industry="Developer Tools",
                    department="Engineering",
                    job_role="Full-Stack Engineer",
                    deposit_amount_inr=0,
                    response_buffer_hours=72,
                    min_ats_score=50,
                    is_recommended=True,
                )
            )

    # Ensure seeded candidate projects/consent defaults stay up to date cleanly
    sneha = db.query(CandidateProfile).filter(CandidateProfile.slug == "sneha-iyer").first()
    if sneha and not sneha.projects:
        sneha.projects = [
            {
                "title": "Merchant KYC Drop-Off Analyzer",
                "description": "SQL + Figma experiment framework lifting B2B onboarding completion by 18%.",
                "technologies": ["SQL", "Figma", "A/B Testing", "FinTech"],
                "github_url": "",
                "live_url": "https://snehaiyer.pm/kyc-case-study",
            }
        ]
        sneha.completion_score = 90

    for j in db.query(JobPosting).filter(JobPosting.min_ats_score == 0).all():
        j.min_ats_score = 50

    db.commit()


def seed_initial_data(db: Session) -> None:
    now = datetime.now(timezone.utc)

    # 1. Membership Plans (Candidate & Company - Demo Editable Pricing)
    plans_data = [
        {
            "slug": "free-candidate",
            "role_type": "candidate",
            "name": "Free Candidate",
            "price_inr": 0,
            "badge_label": "Free Member",
            "badge_color": "slate",
            "monthly_credits": 5,
            "search_priority": 1,
            "can_message": True,
            "max_active_jobs": None,
            "hr_seats_limit": 1,
            "sourcing_allowance": 0,
            "client_workspaces_limit": 1,
            "is_purchasable": True,
            "is_agency_plan": False,
            "recommended_for_size": "",
            "pricing_note": "Core access · 5 monthly AI credits",
            "is_featured_tier": False,
            "features": [
                "Build online resume profile & project portfolio",
                "Search, save, and apply to open jobs on equal criteria",
                "5 AI credits / month for basic resume & skills review",
            ],
        },
        {
            "slug": "verified-candidate",
            "role_type": "candidate",
            "name": "Verified Candidate",
            "price_inr": 0,
            "badge_label": "Admin Verified",
            "badge_color": "emerald",
            "monthly_credits": 5,
            "search_priority": 1,
            "can_message": True,
            "max_active_jobs": None,
            "hr_seats_limit": 1,
            "sourcing_allowance": 0,
            "client_workspaces_limit": 1,
            "is_purchasable": False,
            "is_agency_plan": False,
            "recommended_for_size": "",
            "pricing_note": "₹0 · Admin granted after checking submitted evidence (never sold)",
            "is_featured_tier": False,
            "features": [
                "Same core access as Free Candidate",
                "Verified badge granted only after Admin reviews evidence",
                "Cannot be purchased; does not boost match scores",
            ],
        },
        {
            "slug": "premium-candidate",
            "role_type": "candidate",
            "name": "Premium Candidate",
            "price_inr": 1499,
            "badge_label": "Premium Tools",
            "badge_color": "indigo",
            "monthly_credits": 50,
            "search_priority": 1,
            "can_message": True,
            "max_active_jobs": None,
            "hr_seats_limit": 1,
            "sourcing_allowance": 0,
            "client_workspaces_limit": 1,
            "is_purchasable": True,
            "is_agency_plan": False,
            "recommended_for_size": "",
            "pricing_note": "Suggested demo price (unconfirmed · editable in Admin)",
            "is_featured_tier": False,
            "features": [
                "50 AI credits / month (cost shown before every AI action)",
                "Detailed resume feedback & skill-gap analysis against a chosen job",
                "Saved-search alerts (equal job matching, no ranking boost)",
            ],
        },
        {
            "slug": "elite-candidate",
            "role_type": "candidate",
            "name": "Elite Candidate",
            "price_inr": 2999,
            "badge_label": "Elite Tools",
            "badge_color": "amber",
            "monthly_credits": 150,
            "search_priority": 1,
            "can_message": True,
            "max_active_jobs": None,
            "hr_seats_limit": 1,
            "sourcing_allowance": 0,
            "client_workspaces_limit": 1,
            "is_purchasable": True,
            "is_agency_plan": False,
            "recommended_for_size": "",
            "pricing_note": "Suggested demo price (unconfirmed · editable in Admin)",
            "is_featured_tier": True,
            "features": [
                "150 AI credits / month across dedicated Gemini & OpenAI tools",
                "Multiple resume versions & deep Gemini resume review + skill-gap coaching",
                "Exclusive Interactive JD-based Interview Prep (round-by-round Q&A + answer scoring)",
            ],
        },
        {
            "slug": "startup-employer",
            "role_type": "recruiter",
            "name": "Startup Employer",
            "price_inr": 0,
            "badge_label": "Startup (1-10)",
            "badge_color": "slate",
            "monthly_credits": 15,
            "search_priority": 1,
            "can_message": True,
            "max_active_jobs": 3,
            "hr_seats_limit": 2,
            "sourcing_allowance": 15,
            "client_workspaces_limit": 1,
            "is_purchasable": True,
            "is_agency_plan": False,
            "recommended_for_size": "1-10",
            "pricing_note": "Suggested demo tier for 1-10 employees (editable in Admin)",
            "is_featured_tier": False,
            "features": [
                "Company-owned subscription (up to 2 HR seats, 3 active jobs)",
                "Direct manual applicant review (no automated ATS gating) + OpenAI JD helper",
                "Modest candidate sourcing allowance (15 opted-in candidates)",
            ],
        },
        {
            "slug": "professional-employer",
            "role_type": "recruiter",
            "name": "Professional Employer",
            "price_inr": 4999,
            "badge_label": "Professional (11-200)",
            "badge_color": "blue",
            "monthly_credits": 60,
            "search_priority": 2,
            "can_message": True,
            "max_active_jobs": 15,
            "hr_seats_limit": 6,
            "sourcing_allowance": 100,
            "client_workspaces_limit": 1,
            "is_purchasable": True,
            "is_agency_plan": False,
            "recommended_for_size": "11-200",
            "pricing_note": "Suggested demo price for 11-200 employees (unconfirmed · editable in Admin)",
            "is_featured_tier": False,
            "features": [
                "Shared company seats (up to 6 HR users, 15 active jobs)",
                "Automated ATS scoring for ALL applicants to own jobs (NVIDIA Perplexity + skill/project match)",
                "Interactive interview scheduling, reschedule/feedback loop & LinkedIn-style top-10 discovery",
            ],
        },
        {
            "slug": "enterprise-employer",
            "role_type": "recruiter",
            "name": "Enterprise Employer",
            "price_inr": 14999,
            "badge_label": "Enterprise (201+)",
            "badge_color": "violet",
            "monthly_credits": 200,
            "search_priority": 3,
            "can_message": True,
            "max_active_jobs": 50,
            "hr_seats_limit": 25,
            "sourcing_allowance": 500,
            "client_workspaces_limit": 1,
            "is_purchasable": True,
            "is_agency_plan": False,
            "recommended_for_size": "201+",
            "pricing_note": "Suggested demo price for 201+ employees (unconfirmed · editable in Admin)",
            "is_featured_tier": True,
            "features": [
                "Up to 25 shared HR seats & 50 active jobs",
                "Threshold ATS filtering (up to 25 ranked applicants/job above custom Min ATS %) + OpenAI JD helper",
                "Full interview lifecycle management, department workflows & audit history",
            ],
        },
        {
            "slug": "hiring-partner",
            "role_type": "recruiter",
            "name": "Hiring Partner",
            "price_inr": 29999,
            "badge_label": "Agency Partner",
            "badge_color": "amber",
            "monthly_credits": 500,
            "search_priority": 4,
            "can_message": True,
            "max_active_jobs": None,
            "hr_seats_limit": 50,
            "sourcing_allowance": 1000,
            "client_workspaces_limit": 20,
            "is_purchasable": True,
            "is_agency_plan": True,
            "recommended_for_size": "agency",
            "pricing_note": "Agency plan (any size · unconfirmed demo price · editable in Admin)",
            "is_featured_tier": True,
            "features": [
                "Multiple client workspaces & client-specific pipelines",
                "Threshold ATS filtering (25/job above custom Min ATS %) + NVIDIA Perplexity project-skill evaluation",
                "Recruiter collaboration (up to 50 seats) & unlimited active jobs across client accounts",
            ],
        },
    ]

    if db.query(MembershipPlan).count() > 0:
        _sync_existing_demo_settings(db, plans_data)
        return

    plans_by_slug: dict[str, MembershipPlan] = {}
    for p in plans_data:
        plan = MembershipPlan(**p)
        db.add(plan)
        db.flush()
        plans_by_slug[plan.slug] = plan

    # 2. Admin User
    admin = User(
        email="admin@jobbers.io",
        password_hash=hash_password("Admin@123"),
        role="admin",
        full_name="Jobbers Trust Admin",
        credits_balance=999,
    )
    db.add(admin)
    db.flush()

    # 3. Companies / Recruiters
    companies_seed = [
        {
            "email": "talent@astra-ai.io",
            "full_name": "Meera Nair",
            "plan_slug": "hiring-partner",
            "company_name": "Astra AI Labs",
            "slug": "astra-ai-labs",
            "tagline": "Applied foundation models & enterprise agent infrastructure",
            "overview": "Astra AI Labs builds production AI/ML platforms across Bengaluru and Hyderabad with transparent, milestone-backed hiring.",
            "industry": "AI & Machine Learning",
            "company_type": "Recruiter / Agency",
            "company_size": "Agency (Any Size)",
            "website": "https://astra-ai.example.com",
            "gst_number": "29AABCA1234F1Z5",
            "hiring_departments": ["Engineering", "AI Research", "Product"],
            "office_locations": ["Bengaluru", "Hyderabad", "Remote"],
            "primary_location": "Bengaluru, India",
            "culture": "High-ownership engineering squads, weekly research demos, and zero-ghosting SLA guarantees.",
            "benefits": ["Hybrid Flexibility", "Learning Stipend INR 75,000", "Comprehensive Health Insurance", "ESOPs"],
            "hiring_process": ["Resume & AI Match Review", "Practical Assessment", "Technical Deep-Dive", "Founder / HR Culture Chat"],
            "hiring_status": "Actively Hiring",
            "is_featured": True,
        },
        {
            "email": "hiring@finpulse.in",
            "full_name": "Rohan Kulkarni",
            "plan_slug": "enterprise-employer",
            "company_name": "FinPulse Systems",
            "slug": "finpulse-systems",
            "tagline": "Real-time UPI treasury & embedded finance infrastructure",
            "overview": "FinPulse powers high-throughput payment rails and compliance analytics for 4,000+ Indian enterprises.",
            "industry": "FinTech",
            "company_type": "Product",
            "company_size": "201+",
            "website": "https://finpulse.example.com",
            "gst_number": "27AABCF9876K1Z2",
            "hiring_departments": ["Engineering", "Finance Ops", "Risk & Data"],
            "office_locations": ["Mumbai", "Pune"],
            "primary_location": "Mumbai, India",
            "culture": "Security-first architecture, crisp documentation, and rapid product iteration.",
            "benefits": ["Performance Bonus", "MacBook Pro Setup", "Parental Leave", "Wellness Allowance"],
            "hiring_process": ["Screening Review", "System Design Interview", "HR & Offer Alignment"],
            "hiring_status": "Actively Hiring",
            "is_featured": True,
        },
        {
            "email": "people@kestrelhealth.co",
            "full_name": "Dr. Ananya Rao",
            "plan_slug": "professional-employer",
            "company_name": "Kestrel Cloud Health",
            "slug": "kestrel-cloud-health",
            "tagline": "Connected clinical diagnostics & hospital workflow SaaS",
            "overview": "Kestrel digitizes diagnostic labs and care coordination across Tier-1 and Tier-2 hospitals.",
            "industry": "Healthcare Tech",
            "company_type": "Startup",
            "company_size": "11-200",
            "website": "https://kestrelhealth.example.com",
            "gst_number": "29AABCK4321M1Z8",
            "hiring_departments": ["Engineering", "Clinical Operations", "Product Design"],
            "office_locations": ["Chennai", "Bengaluru"],
            "primary_location": "Chennai, India",
            "culture": "Patient-centric engineering with compassionate cross-functional collaboration.",
            "benefits": ["Flexible Hours", "Health Cover for Parents", "Annual Offsite"],
            "hiring_process": ["Profile Review", "Case Study / Code Pairing", "HR Interview"],
            "hiring_status": "Actively Hiring",
            "is_featured": False,
        },
        {
            "email": "founders@novaseed.io",
            "full_name": "Vikram Sethi",
            "plan_slug": "startup-employer",
            "company_name": "NovaSeed Labs",
            "slug": "novaseed-labs",
            "tagline": "Developer productivity tooling for early-stage SaaS teams",
            "overview": "NovaSeed Labs is a lean 8-person seed startup building local-first developer workflows.",
            "industry": "Developer Tools",
            "company_type": "Startup",
            "company_size": "1-10",
            "website": "https://novaseed.example.com",
            "gst_number": "29AABCN1122D1Z4",
            "hiring_departments": ["Engineering", "Design"],
            "office_locations": ["Bengaluru", "Remote"],
            "primary_location": "Bengaluru, India",
            "culture": "Fast-shipping founding team where engineers own product end-to-end.",
            "benefits": ["Founding Equity", "Remote Stipend", "Flexible Hours"],
            "hiring_process": ["Portfolio Screen", "Founder Pairing Session", "Final Chat"],
            "hiring_status": "Actively Hiring",
            "is_featured": False,
        },
    ]

    company_objs: list[CompanyProfile] = []
    for c in companies_seed:
        plan = plans_by_slug[c["plan_slug"]]
        u = User(
            email=c["email"],
            password_hash=hash_password("Recruiter@123"),
            role="recruiter",
            full_name=c["full_name"],
            credits_balance=plan.monthly_credits,
        )
        db.add(u)
        db.flush()
        db.add(UserMembership(user_id=u.id, plan_id=plan.id, status="active", started_at=now, expires_at=now + timedelta(days=30)))
        cp = CompanyProfile(
            user_id=u.id,
            slug=c["slug"],
            company_name=c["company_name"],
            tagline=c["tagline"],
            overview=c["overview"],
            industry=c["industry"],
            company_type=c["company_type"],
            company_size=c["company_size"],
            website=c["website"],
            gst_number=c["gst_number"],
            hiring_departments=c["hiring_departments"],
            office_locations=c["office_locations"],
            primary_location=c["primary_location"],
            culture=c["culture"],
            benefits=c["benefits"],
            hiring_process=c["hiring_process"],
            hiring_status=c["hiring_status"],
            company_credits=plan.monthly_credits,
            client_workspaces=["Internal Hiring"] + (["FinTech Client A", "SaaS Client B"] if plan.is_agency_plan else []),
            membership_tier_slug=plan.slug,
            is_featured=c["is_featured"],
            is_verified=True,
        )
        db.add(cp)
        db.flush()
        u.company_id = cp.id
        db.flush()
        company_objs.append(cp)

    # 4. Candidates
    candidates_seed = [
        {
            "email": "aarav.sharma@example.com",
            "full_name": "Aarav Sharma",
            "slug": "aarav-sharma",
            "plan_slug": "elite-candidate",
            "is_verified": True,
            "headline": "Senior AI/ML & Backend Engineer (Python, FastAPI, LLM Systems)",
            "summary": "5+ years designing distributed Python/FastAPI backends, vector retrieval pipelines, and low-latency inference services.",
            "education": "B.Tech Computer Science, NIT Surathkal (2021)",
            "education_level": "Bachelor's",
            "experience_years": 5.0,
            "experience_level": "Senior",
            "skills": ["Python", "FastAPI", "PostgreSQL", "PyTorch", "LangGraph", "Docker", "AWS"],
            "certifications": ["AWS Solutions Architect Associate", "DeepLearning.AI Generative AI Specialization"],
            "languages": ["English", "Hindi"],
            "location": "Bengaluru, India",
            "expected_salary_inr": 2600000,
            "notice_period_days": 15,
            "availability": "15 Days",
            "linkedin_url": "https://linkedin.com/in/aarav-sharma-demo",
            "github_url": "https://github.com/aarav-sharma-demo",
            "portfolio_url": "https://aaravsharma.dev",
            "projects": [
                {
                    "title": "DocuPulse RAG Engine",
                    "description": "Hybrid BM25 + pgvector enterprise citation engine serving 120k queries/day.",
                    "technologies": ["Python", "FastAPI", "PostgreSQL", "pgvector"],
                    "github_url": "https://github.com/aarav-sharma-demo/docupulse",
                    "live_url": "https://docupulse.demo",
                }
            ],
            "work_history": [
                {"company": "VectorScale Tech", "role": "Senior Backend Engineer", "duration": "2023 - Present"},
                {"company": "CloudMint", "role": "Software Engineer", "duration": "2021 - 2023"},
            ],
        },
        {
            "email": "priya.menon@example.com",
            "full_name": "Priya Menon",
            "slug": "priya-menon",
            "plan_slug": "premium-candidate",
            "is_verified": True,
            "headline": "Full-Stack React & TypeScript Product Engineer",
            "summary": "3 years shipping accessible React + Vite + Node/FastAPI SaaS dashboards and payment workflows.",
            "education": "B.E. Information Science, RVCE Bengaluru (2023)",
            "education_level": "Bachelor's",
            "experience_years": 3.0,
            "experience_level": "Mid-Level",
            "skills": ["React", "TypeScript", "Vite", "Tailwind CSS", "Python", "PostgreSQL", "REST APIs"],
            "certifications": ["Meta Front-End Developer Certificate"],
            "languages": ["English", "Malayalam", "Hindi"],
            "location": "Bengaluru, India",
            "expected_salary_inr": 1600000,
            "notice_period_days": 30,
            "availability": "30 Days",
            "linkedin_url": "https://linkedin.com/in/priya-menon-demo",
            "github_url": "https://github.com/priya-menon-demo",
            "portfolio_url": "https://priyamenon.design",
            "projects": [
                {
                    "title": "LedgerFlow Checkout Kit",
                    "description": "Accessible multi-step QR & escrow checkout UI with real-time webhook status.",
                    "technologies": ["React", "TypeScript", "Tailwind CSS"],
                    "github_url": "https://github.com/priya-menon-demo/ledgerflow",
                    "live_url": "https://ledgerflow.demo",
                }
            ],
            "work_history": [
                {"company": "PayBridge Labs", "role": "Frontend Engineer II", "duration": "2023 - Present"},
            ],
        },
        {
            "email": "kabir.verma@example.com",
            "full_name": "Kabir Verma",
            "slug": "kabir-verma",
            "plan_slug": "verified-candidate",
            "is_verified": True,
            "headline": "AI/ML & Data Engineering Fresher (Python, SQL, Scikit-Learn)",
            "summary": "2026 Computer Science graduate passionate about applied ML evaluation, FastAPI microservices, and data pipelines.",
            "education": "B.Tech CSE (AI & Data Science), VIT Vellore (2026)",
            "education_level": "Bachelor's",
            "experience_years": 0.5,
            "experience_level": "Fresher",
            "skills": ["Python", "SQL", "FastAPI", "Scikit-Learn", "React", "Git"],
            "certifications": ["Google Data Analytics Professional Certificate"],
            "languages": ["English", "Hindi"],
            "location": "Pune, India",
            "expected_salary_inr": 750000,
            "notice_period_days": 0,
            "availability": "Immediate",
            "linkedin_url": "https://linkedin.com/in/kabir-verma-demo",
            "github_url": "https://github.com/kabir-verma-demo",
            "portfolio_url": "",
            "projects": [
                {
                    "title": "ResumeRanker NLP",
                    "description": "Skill-graph candidate-job matcher built during final-year capstone.",
                    "technologies": ["Python", "FastAPI", "React"],
                    "github_url": "https://github.com/kabir-verma-demo/resumeranker",
                    "live_url": "",
                }
            ],
            "work_history": [
                {"company": "Kognos Data", "role": "ML Engineering Intern", "duration": "Jan 2026 - Jun 2026"},
            ],
        },
        {
            "email": "sneha.iyer@example.com",
            "full_name": "Sneha Iyer",
            "slug": "sneha-iyer",
            "plan_slug": "free-candidate",
            "is_verified": False,
            "headline": "Product Manager — FinTech & B2B SaaS Growth",
            "summary": "4 years leading onboarding funnels, KYC compliance flows, and customer retention analytics.",
            "education": "MBA Product & Strategy, IIM Indore (2022)",
            "education_level": "Master's",
            "experience_years": 4.0,
            "experience_level": "Mid-Level",
            "skills": ["Product Strategy", "SQL", "Figma", "A/B Testing", "FinTech", "Stakeholder Management"],
            "certifications": ["Pragmatic Institute PMC-II"],
            "languages": ["English", "Tamil"],
            "location": "Mumbai, India",
            "expected_salary_inr": 2200000,
            "notice_period_days": 30,
            "availability": "30 Days",
            "linkedin_url": "https://linkedin.com/in/sneha-iyer-demo",
            "github_url": "",
            "portfolio_url": "https://snehaiyer.pm",
            "projects": [
                {
                    "title": "Merchant KYC Drop-Off Analyzer",
                    "description": "SQL + Figma experiment framework lifting B2B onboarding completion by 18%.",
                    "technologies": ["SQL", "Figma", "A/B Testing", "FinTech"],
                    "github_url": "",
                    "live_url": "https://snehaiyer.pm/kyc-case-study",
                }
            ],
            "work_history": [
                {"company": "CredOrbit", "role": "Product Manager", "duration": "2022 - Present"},
            ],
        },
    ]

    candidate_objs: list[CandidateProfile] = []
    for cand in candidates_seed:
        plan = plans_by_slug[cand["plan_slug"]]
        u = User(
            email=cand["email"],
            password_hash=hash_password("Candidate@123"),
            role="candidate",
            full_name=cand["full_name"],
            credits_balance=plan.monthly_credits,
        )
        db.add(u)
        db.flush()
        db.add(UserMembership(user_id=u.id, plan_id=plan.id, status="active", started_at=now, expires_at=now + timedelta(days=30)))
        prof = CandidateProfile(
            user_id=u.id,
            slug=cand["slug"],
            headline=cand["headline"],
            summary=cand["summary"],
            education=cand["education"],
            education_level=cand["education_level"],
            experience_years=cand["experience_years"],
            experience_level=cand["experience_level"],
            skills=cand["skills"],
            certifications=cand["certifications"],
            languages=cand["languages"],
            location=cand["location"],
            expected_salary_inr=cand["expected_salary_inr"],
            notice_period_days=cand["notice_period_days"],
            availability=cand["availability"],
            resume_url="/api/v1/content/resources/modern-ats-resume-template/download",
            linkedin_url=cand["linkedin_url"],
            github_url=cand["github_url"],
            portfolio_url=cand["portfolio_url"],
            projects=cand["projects"],
            work_history=cand["work_history"],
            is_verified=cand["is_verified"],
            verification_status="verified" if cand["is_verified"] else "unverified",
            verification_evidence="Verified academic degree & GitHub repositories" if cand["is_verified"] else "",
            discoverable=True,
            membership_tier_slug=plan.slug,
            is_featured=plan.is_featured_tier,
            completion_score=95 if cand["projects"] else 75,
        )
        db.add(prof)
        db.flush()
        candidate_objs.append(prof)

    # 5. Jobs across Industry -> Department -> Job Role -> Skill hierarchy
    jobs_seed = [
        {
            "company": company_objs[0],
            "slug": "senior-ai-platform-engineer-astra-ai",
            "title": "Senior AI Platform Engineer",
            "description": "Architect low-latency LLM orchestration pipelines, retrieval backends, and evaluation harnesses at Astra AI Labs.",
            "responsibilities": [
                "Design and scale FastAPI & PostgreSQL microservices powering AI agents.",
                "Optimize retrieval accuracy using hybrid search and structured evaluation.",
                "Collaborate with applied researchers to bring models cleanly into production.",
            ],
            "required_skills": ["Python", "FastAPI", "PostgreSQL", "PyTorch", "Docker", "AWS"],
            "soft_skills": ["System Ownership", "Clear Technical Writing", "Mentorship"],
            "qualification_criteria": "4+ years backend/AI engineering experience with production Python systems.",
            "screening_questions": [
                "Describe how you measure latency and accuracy in an LLM retrieval pipeline.",
                "What is your notice period?",
            ],
            "salary_min_inr": 2400000,
            "salary_max_inr": 3400000,
            "location": "Bengaluru, India",
            "work_mode": "Hybrid",
            "experience_min_years": 4,
            "experience_max_years": 8,
            "experience_level": "Senior",
            "employment_type": "Full-Time",
            "industry": "AI & Machine Learning",
            "department": "Engineering",
            "job_role": "AI Platform Engineer",
            "deposit_amount_inr": 10000,
            "response_buffer_hours": 72,
            "min_ats_score": 55,
            "is_recommended": True,
        },
        {
            "company": company_objs[0],
            "slug": "junior-ml-engineer-fresher-astra-ai",
            "title": "Junior ML & Data Engineer (2026 Fresher)",
            "description": "Join Astra AI Labs' 2026 fresher cohort to build curated evaluation datasets, FastAPI services, and model monitoring dashboards.",
            "responsibilities": [
                "Build clean Python data ingestion and model evaluation pipelines.",
                "Partner with senior engineers on API endpoints and automated tests.",
            ],
            "required_skills": ["Python", "SQL", "FastAPI", "Scikit-Learn", "Git"],
            "soft_skills": ["Curiosity", "Structured Problem Solving"],
            "qualification_criteria": "2025/2026 B.Tech/M.Tech graduates or 0-1 year experience with strong Python portfolio.",
            "screening_questions": ["Share a GitHub project demonstrating Python or ML work."],
            "salary_min_inr": 700000,
            "salary_max_inr": 1000000,
            "location": "Bengaluru, India",
            "work_mode": "Onsite",
            "experience_min_years": 0,
            "experience_max_years": 1,
            "experience_level": "Fresher",
            "employment_type": "Full-Time",
            "industry": "AI & Machine Learning",
            "department": "AI Research",
            "job_role": "ML Engineer",
            "deposit_amount_inr": 2000,
            "response_buffer_hours": 48,
            "is_recommended": True,
        },
        {
            "company": company_objs[1],
            "slug": "frontend-product-engineer-finpulse",
            "title": "Frontend Product Engineer (React & TypeScript)",
            "description": "Craft high-trust treasury dashboards, QR payment experiences, and real-time settlement workflows at FinPulse Systems.",
            "responsibilities": [
                "Build modular React + TypeScript interfaces with Tailwind CSS.",
                "Partner with backend teams on idempotent payment & escrow API integrations.",
            ],
            "required_skills": ["React", "TypeScript", "Vite", "Tailwind CSS", "REST APIs"],
            "soft_skills": ["Design Sensitivity", "Attention to Detail"],
            "qualification_criteria": "2-5 years shipping production React/TypeScript web apps.",
            "screening_questions": ["How do you handle optimistic UI vs payment finality?"],
            "salary_min_inr": 1400000,
            "salary_max_inr": 2000000,
            "location": "Mumbai, India",
            "work_mode": "Hybrid",
            "experience_min_years": 2,
            "experience_max_years": 5,
            "experience_level": "Mid-Level",
            "employment_type": "Full-Time",
            "industry": "FinTech",
            "department": "Engineering",
            "job_role": "Frontend Engineer",
            "deposit_amount_inr": 5000,
            "response_buffer_hours": 72,
            "is_recommended": True,
        },
        {
            "company": company_objs[1],
            "slug": "product-manager-payments-finpulse",
            "title": "Product Manager — Escrow & Merchant Flows",
            "description": "Own merchant onboarding, automated escrow release rules, and B2B payment conversion funnels.",
            "responsibilities": [
                "Define product specs for automated reconciliation and compliance.",
                "Run SQL funnel analyses and A/B experiments across merchant cohorts.",
            ],
            "required_skills": ["Product Strategy", "SQL", "Figma", "FinTech", "A/B Testing"],
            "soft_skills": ["Stakeholder Alignment", "Customer Empathy"],
            "qualification_criteria": "3+ years in FinTech or B2B SaaS product management.",
            "screening_questions": ["Walk us through a compliance or payment metric you improved."],
            "salary_min_inr": 1800000,
            "salary_max_inr": 2500000,
            "location": "Mumbai, India",
            "work_mode": "Onsite",
            "experience_min_years": 3,
            "experience_max_years": 6,
            "experience_level": "Mid-Level",
            "employment_type": "Full-Time",
            "industry": "FinTech",
            "department": "Product",
            "job_role": "Product Manager",
            "deposit_amount_inr": 5000,
            "response_buffer_hours": 72,
            "is_recommended": False,
        },
        {
            "company": company_objs[2],
            "slug": "full-stack-clinical-engineer-kestrel",
            "title": "Full-Stack Engineer (Clinical Workflow SaaS)",
            "description": "Build fast, reliable diagnostics portals for doctors and labs using React, Python, and PostgreSQL.",
            "responsibilities": [
                "Develop patient & lab workflow APIs in FastAPI + PostgreSQL.",
                "Create responsive clinical dashboards in React.",
            ],
            "required_skills": ["React", "TypeScript", "Python", "FastAPI", "PostgreSQL"],
            "soft_skills": ["Reliability", "Clear Documentation"],
            "qualification_criteria": "1-4 years full-stack web engineering experience.",
            "screening_questions": ["Tell us about a database schema or performance bottleneck you solved."],
            "salary_min_inr": 1100000,
            "salary_max_inr": 1700000,
            "location": "Chennai, India",
            "work_mode": "Remote",
            "experience_min_years": 1,
            "experience_max_years": 4,
            "experience_level": "Mid-Level",
            "employment_type": "Full-Time",
            "industry": "Healthcare Tech",
            "department": "Engineering",
            "job_role": "Full-Stack Engineer",
            "deposit_amount_inr": 5000,
            "response_buffer_hours": 72,
            "is_recommended": True,
        },
        {
            "company": company_objs[2],
            "slug": "clinical-operations-analyst-intern-kestrel",
            "title": "Clinical Operations & Data Analyst Intern",
            "description": "Support hospital onboarding checklists, SLA tracking, and SQL quality reporting.",
            "responsibilities": [
                "Track onboarding metrics and prepare weekly lab SLA reports.",
                "Collaborate with product ops to refine diagnostic workflows.",
            ],
            "required_skills": ["SQL", "Python", "Excel", "Communication"],
            "soft_skills": ["Analytical Rigor", "Empathy"],
            "qualification_criteria": "Final-year students or fresh graduates in Engineering/Life Sciences/Analytics.",
            "screening_questions": ["Are you available for a 6-month full-time remote internship?"],
            "salary_min_inr": 300000,
            "salary_max_inr": 480000,
            "location": "Remote",
            "work_mode": "Remote",
            "experience_min_years": 0,
            "experience_max_years": 1,
            "experience_level": "Fresher",
            "employment_type": "Internship",
            "industry": "Healthcare Tech",
            "department": "Clinical Operations",
            "job_role": "Operations Analyst",
            "deposit_amount_inr": 2000,
            "response_buffer_hours": 48,
            "min_ats_score": 45,
            "is_recommended": False,
        },
        {
            "company": company_objs[3],
            "slug": "founding-fullstack-engineer-novaseed",
            "title": "Founding Full-Stack Engineer",
            "description": "Build core React + FastAPI features directly with the founders at NovaSeed Labs.",
            "responsibilities": [
                "Ship end-to-end product features in React, TypeScript, and FastAPI.",
                "Talk directly with early design-partner engineering teams.",
            ],
            "required_skills": ["React", "TypeScript", "Python", "FastAPI", "PostgreSQL"],
            "soft_skills": ["Ownership", "Rapid Prototyping"],
            "qualification_criteria": "1-3 years building web applications cleanly.",
            "screening_questions": ["Share a product or tool you built from zero to launch."],
            "salary_min_inr": 1200000,
            "salary_max_inr": 1800000,
            "location": "Bengaluru, India",
            "work_mode": "Hybrid",
            "experience_min_years": 1,
            "experience_max_years": 3,
            "experience_level": "Mid-Level",
            "employment_type": "Full-Time",
            "industry": "Developer Tools",
            "department": "Engineering",
            "job_role": "Full-Stack Engineer",
            "deposit_amount_inr": 0,
            "response_buffer_hours": 72,
            "min_ats_score": 50,
            "is_recommended": True,
        },
    ]

    job_objs: list[JobPosting] = []
    for j in jobs_seed:
        comp = j.pop("company")
        jp = JobPosting(company_id=comp.id, **j)
        db.add(jp)
        db.flush()
        job_objs.append(jp)

    # 6. Sample Applications + Escrow + Interview + Verified Review
    # App 1: Aarav -> Senior AI Platform Engineer (Technical Interview stage, Escrow held)
    m1 = compute_candidate_match(candidate_objs[0], job_objs[0])
    app1 = Application(
        job_id=job_objs[0].id,
        candidate_id=candidate_objs[0].id,
        status="Technical Interview",
        cover_note="Built large-scale FastAPI + pgvector pipelines serving 120k daily queries.",
        resume_url=candidate_objs[0].resume_url,
        ai_match_score=m1["score"],
        ai_match_summary=m1["summary"],
        stage_history=[
            {"stage": "Applied", "actor_role": "candidate", "note": "Deposit INR 10,000 held in escrow.", "timestamp": (now - timedelta(days=4)).isoformat()},
            {"stage": "Shortlisted", "actor_role": "recruiter", "note": "Strong Python/RAG match.", "timestamp": (now - timedelta(days=3)).isoformat()},
            {"stage": "Technical Interview", "actor_role": "recruiter", "note": "Scheduled architecture round.", "timestamp": (now - timedelta(days=1)).isoformat()},
        ],
        last_company_action_at=now - timedelta(days=1),
        response_deadline_at=now + timedelta(days=2),
    )
    db.add(app1)
    db.flush()

    pay1 = PaymentOrder(
        order_code="RZP_SIM_SEED001",
        user_id=candidate_objs[0].user_id,
        purpose="job_deposit",
        reference_id=app1.id,
        amount_inr=job_objs[0].deposit_amount_inr,
        qr_payload="upi://pay?pa=jobbers.escrow@razorpay&am=10000&tr=RZP_SIM_SEED001",
        status="held_in_escrow",
        paid_at=now - timedelta(days=4),
    )
    db.add(pay1)
    db.flush()

    db.add(
        DepositEscrow(
            application_id=app1.id,
            job_id=job_objs[0].id,
            candidate_user_id=candidate_objs[0].user_id,
            company_id=company_objs[0].id,
            payment_order_id=pay1.id,
            amount_inr=job_objs[0].deposit_amount_inr,
            escrow_status="held",
        )
    )
    db.add(
        Interview(
            application_id=app1.id,
            job_id=job_objs[0].id,
            company_id=company_objs[0].id,
            candidate_user_id=candidate_objs[0].user_id,
            round_type="Technical Interview",
            scheduled_at=now + timedelta(days=2),
            duration_minutes=60,
            meeting_link_or_location="https://meet.jobbers.local/astra-tech-aarav",
            interviewer_name="Siddharth Rao (Principal AI Architect)",
            notes="Deep dive into distributed FastAPI systems and LLM evaluation metrics.",
            status="scheduled",
            candidate_response="pending",
        )
    )

    # Seed Kabir -> Junior ML & Data Engineer application + interview for interactive confirm/reschedule demos
    mkab = compute_candidate_match(candidate_objs[2], job_objs[1])
    app_kabir = Application(
        job_id=job_objs[1].id,
        candidate_id=candidate_objs[2].id,
        status="Technical Interview",
        cover_note="Built ResumeRanker NLP using Python, FastAPI, and React during my final year capstone.",
        resume_url=candidate_objs[2].resume_url,
        ai_match_score=mkab["score"],
        ai_match_summary=mkab["summary"],
        stage_history=[
            {"stage": "Applied", "actor_role": "candidate", "note": "Deposit INR 2,000 held in escrow.", "timestamp": (now - timedelta(days=3)).isoformat()},
            {"stage": "Technical Interview", "actor_role": "recruiter", "note": "Invited for practical Python & SQL pairing.", "timestamp": (now - timedelta(days=1)).isoformat()},
        ],
        last_company_action_at=now - timedelta(days=1),
        response_deadline_at=now + timedelta(days=2),
    )
    db.add(app_kabir)
    db.flush()
    pay_kabir = PaymentOrder(
        order_code="RZP_SIM_SEED003",
        user_id=candidate_objs[2].user_id,
        purpose="job_deposit",
        reference_id=app_kabir.id,
        amount_inr=job_objs[1].deposit_amount_inr,
        qr_payload="upi://pay?pa=jobbers.escrow@razorpay&am=2000&tr=RZP_SIM_SEED003",
        status="held_in_escrow",
        paid_at=now - timedelta(days=3),
    )
    db.add(pay_kabir)
    db.flush()
    db.add(
        DepositEscrow(
            application_id=app_kabir.id,
            job_id=job_objs[1].id,
            candidate_user_id=candidate_objs[2].user_id,
            company_id=company_objs[0].id,
            payment_order_id=pay_kabir.id,
            amount_inr=job_objs[1].deposit_amount_inr,
            escrow_status="held",
        )
    )
    db.add(
        Interview(
            application_id=app_kabir.id,
            job_id=job_objs[1].id,
            company_id=company_objs[0].id,
            candidate_user_id=candidate_objs[2].user_id,
            round_type="Technical Interview",
            scheduled_at=now + timedelta(days=3),
            duration_minutes=45,
            meeting_link_or_location="https://meet.jobbers.local/astra-ml-kabir",
            interviewer_name="Meera Nair (Hiring Lead)",
            notes="Hands-on FastAPI endpoint + SQL debugging pairing.",
            status="scheduled",
            candidate_response="pending",
        )
    )

    # App 2: Priya -> Frontend Product Engineer (Joined + Refunded + Verified Review)
    m2 = compute_candidate_match(candidate_objs[1], job_objs[2])
    app2 = Application(
        job_id=job_objs[2].id,
        candidate_id=candidate_objs[1].id,
        status="Joined",
        cover_note="Experienced in React, TypeScript, and payment checkout flows.",
        resume_url=candidate_objs[1].resume_url,
        ai_match_score=m2["score"],
        ai_match_summary=m2["summary"],
        stage_history=[
            {"stage": "Applied", "actor_role": "candidate", "note": "Deposit INR 5,000 held.", "timestamp": (now - timedelta(days=14)).isoformat()},
            {"stage": "Technical Interview", "actor_role": "recruiter", "note": "Passed UI pairing.", "timestamp": (now - timedelta(days=10)).isoformat()},
            {"stage": "Selected", "actor_role": "recruiter", "note": "Offer accepted.", "timestamp": (now - timedelta(days=6)).isoformat()},
            {"stage": "Joined", "actor_role": "recruiter", "note": "Onboarding completed.", "timestamp": (now - timedelta(days=2)).isoformat()},
        ],
        last_company_action_at=now - timedelta(days=2),
        response_deadline_at=now + timedelta(days=1),
    )
    db.add(app2)
    db.flush()

    pay2 = PaymentOrder(
        order_code="RZP_SIM_SEED002",
        user_id=candidate_objs[1].user_id,
        purpose="job_deposit",
        reference_id=app2.id,
        amount_inr=job_objs[2].deposit_amount_inr,
        qr_payload="upi://pay?pa=jobbers.escrow@razorpay&am=5000&tr=RZP_SIM_SEED002",
        status="refunded",
        paid_at=now - timedelta(days=14),
    )
    db.add(pay2)
    db.flush()
    db.add(
        DepositEscrow(
            application_id=app2.id,
            job_id=job_objs[2].id,
            candidate_user_id=candidate_objs[1].user_id,
            company_id=company_objs[1].id,
            payment_order_id=pay2.id,
            amount_inr=job_objs[2].deposit_amount_inr,
            escrow_status="refunded",
            refund_reason="Automatic full refund issued upon successful candidate onboarding completion.",
            refund_trigger_rule="candidate_onboarded",
            released_at=now - timedelta(days=2),
        )
    )
    db.add(
        CompanyReview(
            company_id=company_objs[1].id,
            candidate_user_id=candidate_objs[1].user_id,
            application_id=app2.id,
            rating=5,
            title="Transparent interview loop and instant escrow refund on joining",
            pros="Every round had clear feedback within 48 hours and my INR 5,000 deposit refunded automatically when I joined.",
            cons="System design round is thorough, so prepare edge cases well.",
            interview_experience="Positive",
            verified_stage="Joined",
        )
    )
    db.add(
        Interview(
            application_id=app2.id,
            job_id=job_objs[2].id,
            company_id=company_objs[1].id,
            candidate_user_id=candidate_objs[1].user_id,
            round_type="Technical Interview",
            scheduled_at=now - timedelta(days=10),
            duration_minutes=60,
            meeting_link_or_location="https://meet.jobbers.local/finpulse-priya",
            interviewer_name="Rohan Kulkarni",
            notes="React state architecture & escrow idempotency review.",
            status="completed",
            candidate_response="confirmed",
            feedback="Strong React architecture, accessible checkout state transitions, and crisp TypeScript types.",
            interview_score=9,
        )
    )

    # 7. Career Articles & Comments
    art1 = CareerArticle(
        slug="how-refundable-deposits-eliminate-hiring-ghosting",
        title="How Refundable Commitment Deposits Eliminate Ghosting on Both Sides",
        category="Hiring Insights",
        summary="Why transparent escrow rules and response SLAs transform white-collar hiring for freshers and AI/ML roles in 2026.",
        content=(
            "White-collar hiring grew 14% year-over-year in August 2026, led by freshers and AI/ML positions. "
            "Yet traditional portals still suffer from mass spray-and-pray applications and unresponsive pipelines.\n\n"
            "With role-tiered refundable deposits (INR 2,000 for freshers, INR 5,000 for mid-level, INR 10,000 for senior roles) "
            "paired with strict company response buffers, serious candidates stand out immediately while companies stay accountable "
            "to respond on time or trigger an automatic escrow refund."
        ),
        author_name="Jobbers Research Desk",
        tags=["Escrow Hiring", "2026 Trends", "AI/ML"],
    )
    art2 = CareerArticle(
        slug="ace-your-technical-and-hr-interviews-2026",
        title="Preparing for Technical & HR Rounds in AI-Assisted Hiring Pipelines",
        category="Interview Prep",
        summary="A practical checklist covering project storytelling, live debugging, and transparent compensation alignment.",
        content=(
            "Modern recruitment teams combine AI skill matching with structured technical and HR evaluations. "
            "Keep your portfolio projects reproducible, quantify latency or revenue impact, and verify your notice period "
            "before entering final rounds."
        ),
        author_name="Priya Menon · Guest Mentor",
        tags=["Interview Prep", "Portfolio", "Career Guidance"],
    )
    db.add_all([art1, art2])
    db.flush()
    db.add(
        ArticleComment(
            article_id=art1.id,
            user_id=candidate_objs[0].user_id,
            author_name=candidate_objs[0].user.full_name,
            author_role="candidate",
            body="Having a 72-hour SLA timer on my Technical Interview gave me huge peace of mind.",
        )
    )

    # 8. Downloadable Hiring Resources
    db.add_all(
        [
            HiringResource(
                slug="modern-ats-resume-template",
                title="Modern ATS & Portfolio Resume Template (2026)",
                resource_type="Resume Template",
                description="Clean, recruiter-tested markdown resume template tailored for tech, AI/ML, and product roles.",
                file_format="md",
                content_markdown=(
                    "# Full Name\nLocation · Email · LinkedIn · GitHub · Portfolio\n\n"
                    "## Professional Summary\nConcise 3-line summary highlighting domain, years of experience, and measurable impact.\n\n"
                    "## Core Skills\n- Languages & Frameworks:\n- Databases & Cloud:\n\n"
                    "## Experience\n### Role Title — Company (Dates)\n- Action verb + technical implementation + measurable outcome.\n\n"
                    "## Projects & Certifications\n- Project Name (GitHub link): Problem solved and architecture.\n"
                ),
            ),
            HiringResource(
                slug="zero-ghosting-interview-checklist",
                title="Candidate & Recruiter Zero-Ghosting Interview Checklist",
                resource_type="Interview Checklist",
                description="Step-by-step preparation and SLA verification checklist for Technical and HR rounds.",
                file_format="md",
                content_markdown=(
                    "# Interview Readiness & SLA Checklist\n\n"
                    "1. Confirm round type (Assessment / Technical / HR) and duration.\n"
                    "2. Test audio/video & calendar link 15 minutes before start.\n"
                    "3. Review job screening questions and response buffer SLA.\n"
                    "4. Log stage feedback within the response buffer window.\n"
                ),
            ),
            HiringResource(
                slug="first-30-days-onboarding-guide",
                title="First 30 Days Onboarding & Escrow Release Guide",
                resource_type="Onboarding Guide",
                description="Checklist for new hires and hiring managers to complete Day-1 onboarding and trigger deposit release.",
                file_format="md",
                content_markdown=(
                    "# Onboarding Guide (Days 1–30)\n\n"
                    "- Day 1: Mark application status as 'Joined' in Jobbers Dashboard to trigger automatic deposit refund.\n"
                    "- Week 1: Complete environment setup, mentor pairing, and security briefing.\n"
                    "- Day 30: Submit verified company review based on your authentic interview & onboarding journey.\n"
                ),
            ),
        ]
    )

    dispatch_workflow_email(
        db,
        recipient_email=candidate_objs[0].user.email,
        recipient_user_id=candidate_objs[0].user_id,
        subject="Technical Interview Scheduled: Senior AI Platform Engineer",
        body_text="Your Technical Interview with Astra AI Labs has been scheduled. Check your Candidate Dashboard for meeting link and escrow status.",
        event_type="interview_scheduled",
        notification_title="Interview Scheduled with Astra AI Labs",
        link_path="/dashboard",
    )

    db.commit()
