from datetime import datetime
from typing import Any
from pydantic import BaseModel, EmailStr, Field


class CandidateRegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    headline: str = ""
    education: str = Field(min_length=2)
    education_level: str = "Bachelor's"
    experience_years: float = Field(ge=0, le=50)
    experience_level: str = "Fresher"
    skills: list[str] = Field(min_length=1)
    expected_salary_inr: int = Field(ge=0)
    location: str = "Bengaluru, India"
    notice_period_days: int = Field(default=15, ge=0, le=180)
    availability: str = "Immediate"
    resume_url: str = ""
    linkedin_url: str = ""
    github_url: str = ""
    portfolio_url: str = ""


class RecruiterRegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    company_name: str = Field(min_length=2, max_length=180)
    industry: str = Field(min_length=2, max_length=120)
    company_type: str = "Product"
    company_size: str = Field(min_length=2, max_length=60)
    website: str = ""
    gst_number: str = ""
    hiring_departments: list[str] = Field(min_length=1)
    primary_location: str = "Bengaluru, India"
    office_locations: list[str] = Field(default_factory=list)
    tagline: str = ""
    overview: str = ""


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    email: EmailStr
    code: str = Field(min_length=6, max_length=64)
    new_password: str = Field(min_length=6, max_length=128)


class PaymentCompleteRequest(BaseModel):
    simulated_upi_ref: str | None = None


class CreditTopupRequest(BaseModel):
    credits: int = Field(default=25, ge=5, le=500)


class JobCreateRequest(BaseModel):
    title: str = Field(min_length=3, max_length=180)
    description: str = Field(min_length=20)
    responsibilities: list[str] = Field(default_factory=list)
    required_skills: list[str] = Field(min_length=1)
    soft_skills: list[str] = Field(default_factory=list)
    qualification_criteria: str = Field(min_length=5)
    screening_questions: list[str] = Field(default_factory=list)
    salary_min_inr: int = Field(ge=0)
    salary_max_inr: int = Field(ge=0)
    location: str = Field(min_length=2, max_length=120)
    work_mode: str = Field(default="Hybrid")
    experience_min_years: int = Field(ge=0, le=40)
    experience_max_years: int = Field(ge=0, le=40)
    experience_level: str = Field(default="Mid-Level")
    employment_type: str = Field(default="Full-Time")
    industry: str = Field(min_length=2, max_length=120)
    department: str = Field(min_length=2, max_length=120)
    job_role: str = Field(min_length=2, max_length=120)
    deposit_amount_inr: int = Field(default=2000, ge=0, le=100000)
    response_buffer_hours: int = Field(default=72, ge=1, le=720)
    min_ats_score: int = Field(default=0, ge=0, le=100)
    client_workspace: str = ""


class JobUpdateRequest(BaseModel):
    title: str | None = None
    description: str | None = None
    responsibilities: list[str] | None = None
    required_skills: list[str] | None = None
    soft_skills: list[str] | None = None
    qualification_criteria: str | None = None
    screening_questions: list[str] | None = None
    salary_min_inr: int | None = None
    salary_max_inr: int | None = None
    location: str | None = None
    work_mode: str | None = None
    experience_min_years: int | None = None
    experience_max_years: int | None = None
    experience_level: str | None = None
    employment_type: str | None = None
    industry: str | None = None
    department: str | None = None
    job_role: str | None = None
    deposit_amount_inr: int | None = None
    response_buffer_hours: int | None = None
    min_ats_score: int | None = Field(default=None, ge=0, le=100)


class ApplyJobRequest(BaseModel):
    cover_note: str = ""
    resume_url: str = ""


class StageUpdateRequest(BaseModel):
    stage: str
    note: str = ""


class WithdrawApplicationRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=200)
    proof_text: str = Field(min_length=5, max_length=2000)
    proof_document_url: str = ""


class WithdrawalContextRequest(BaseModel):
    company_context: str = Field(min_length=3, max_length=1500)


class WithdrawalDecisionRequest(BaseModel):
    decision: str = Field(pattern="^(approved|rejected)$")
    review_note: str = ""


class InterviewCreateRequest(BaseModel):
    application_id: int
    round_type: str = Field(pattern="^(Technical Interview|HR Interview)$")
    interview_mode: str = Field(default="online", pattern="^(online|offline)$")
    scheduled_at: datetime
    duration_minutes: int = Field(default=45, ge=15, le=240)
    meeting_link_or_location: str = Field(min_length=3, max_length=300)
    interviewer_name: str = "Hiring Panel"
    notes: str = ""


class InterviewRespondRequest(BaseModel):
    candidate_response: str = Field(pattern="^(confirmed|reschedule_requested)$")
    reschedule_reason: str = ""


class InterviewUpdateRequest(BaseModel):
    scheduled_at: datetime | None = None
    duration_minutes: int | None = Field(default=None, ge=15, le=240)
    interview_mode: str | None = Field(default=None, pattern="^(online|offline)$")
    meeting_link_or_location: str | None = None
    interviewer_name: str | None = None
    notes: str | None = None
    status: str | None = Field(default=None, pattern="^(scheduled|completed|cancelled|rescheduled)$")
    feedback: str | None = None
    interview_score: int | None = Field(default=None, ge=1, le=10)


class CandidateProfileUpdateRequest(BaseModel):
    headline: str | None = None
    summary: str | None = None
    education: str | None = None
    education_level: str | None = None
    experience_years: float | None = None
    experience_level: str | None = None
    skills: list[str] | None = None
    certifications: list[str] | None = None
    languages: list[str] | None = None
    location: str | None = None
    expected_salary_inr: int | None = None
    notice_period_days: int | None = None
    availability: str | None = None
    linkedin_url: str | None = None
    github_url: str | None = None
    portfolio_url: str | None = None
    projects: list[dict[str, Any]] | None = None
    work_history: list[dict[str, Any]] | None = None
    discoverable: bool | None = None
    photo_url: str | None = None
    ai_consent: bool | None = None


class CompanyProfileUpdateRequest(BaseModel):
    company_name: str | None = None
    tagline: str | None = None
    overview: str | None = None
    industry: str | None = None
    company_type: str | None = None
    company_size: str | None = None
    website: str | None = None
    gst_number: str | None = None
    hiring_departments: list[str] | None = None
    office_locations: list[str] | None = None
    primary_location: str | None = None
    culture: str | None = None
    benefits: list[str] | None = None
    hiring_process: list[str] | None = None
    hiring_status: str | None = None


class CompanyReviewCreateRequest(BaseModel):
    application_id: int
    rating: int = Field(ge=1, le=5)
    title: str = Field(min_length=4, max_length=160)
    pros: str = Field(min_length=10)
    cons: str = ""
    interview_experience: str = "Positive"


class AIJobDescRequest(BaseModel):
    title: str = Field(min_length=2)
    department: str = Field(min_length=2)
    key_skills: list[str] = Field(min_length=1)
    experience_level: str = "Mid-Level"
    industry: str = "Information Technology"
    employment_type: str = "Full-Time"


class AIResumeEnhanceRequest(BaseModel):
    target_role: str = ""
    external_ai_consent: bool = False


class EliteInterviewPrepRequest(BaseModel):
    job_id: int
    round_type: str = Field(default="Technical Interview", pattern="^(Technical Interview|HR Interview)$")
    external_ai_consent: bool = False


class EliteInterviewAnswerRequest(BaseModel):
    job_id: int
    round_type: str = Field(default="Technical Interview", pattern="^(Technical Interview|HR Interview)$")
    question: str = Field(min_length=5, max_length=1000)
    candidate_answer: str = Field(min_length=5, max_length=4000)
    external_ai_consent: bool = False


class MawaAiChatRequest(BaseModel):
    job_id: int | None = None
    question: str = Field(min_length=2, max_length=1500)
    chat_history: list[dict[str, str]] = Field(default_factory=list)
    external_ai_consent: bool = False


class AdminArticleDraftRequest(BaseModel):
    topic: str = Field(min_length=3, max_length=200)
    category: str = "Hiring Insights"


class SearchHistoryRequest(BaseModel):
    keyword: str = Field(min_length=1, max_length=120)


class ArticleCreateRequest(BaseModel):
    title: str = Field(min_length=5, max_length=220)
    category: str = Field(min_length=2, max_length=80)
    summary: str = Field(min_length=10)
    content: str = Field(min_length=20)
    tags: list[str] = Field(default_factory=list)


class CommentCreateRequest(BaseModel):
    body: str = Field(min_length=2, max_length=1200)


class VerifyCandidateRequest(BaseModel):
    is_verified: bool = True
    verification_note: str = "Verified by Jobbers Trust Team"


class CandidateVerificationRequest(BaseModel):
    evidence: str = Field(min_length=10, max_length=2000)


class VerifyEmailOtpRequest(BaseModel):
    code: str = Field(min_length=6, max_length=12)


class ResumeVersionCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    headline: str = ""
    summary: str = ""
    skills: list[str] = Field(default_factory=list)


class InviteSeatRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    seat_role: str = Field(default="recruiter", pattern="^(recruiter|hiring_manager)$")


class PlanAdminUpdateRequest(BaseModel):
    price_inr: int | None = Field(default=None, ge=0)
    monthly_credits: int | None = Field(default=None, ge=0)
    max_active_jobs: int | None = None
    hr_seats_limit: int | None = Field(default=None, ge=1)
    sourcing_allowance: int | None = Field(default=None, ge=0)
    client_workspaces_limit: int | None = Field(default=None, ge=1)
    pricing_note: str | None = None
    features: list[str] | None = None
