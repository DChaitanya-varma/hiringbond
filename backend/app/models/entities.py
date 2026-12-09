from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(32), index=True, nullable=False)  # candidate | recruiter | admin
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    credits_balance: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    company_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    seat_role: Mapped[str] = mapped_column(String(40), default="owner", nullable=False)  # owner | recruiter | hiring_manager
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    candidate_profile: Mapped["CandidateProfile | None"] = relationship(back_populates="user", uselist=False)
    company_profile: Mapped["CompanyProfile | None"] = relationship(back_populates="user", uselist=False)


class MembershipPlan(Base):
    __tablename__ = "membership_plans"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    slug: Mapped[str] = mapped_column(String(80), unique=True, index=True, nullable=False)
    role_type: Mapped[str] = mapped_column(String(32), index=True, nullable=False)  # candidate | recruiter
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    price_inr: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    badge_label: Mapped[str] = mapped_column(String(80), nullable=False)
    badge_color: Mapped[str] = mapped_column(String(40), default="slate", nullable=False)
    monthly_credits: Mapped[int] = mapped_column(Integer, default=10, nullable=False)
    search_priority: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    can_message: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    max_active_jobs: Mapped[int | None] = mapped_column(Integer, nullable=True)
    hr_seats_limit: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    sourcing_allowance: Mapped[int] = mapped_column(Integer, default=10, nullable=False)
    client_workspaces_limit: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    is_purchasable: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_agency_plan: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    recommended_for_size: Mapped[str] = mapped_column(String(60), default="", nullable=False)
    pricing_note: Mapped[str] = mapped_column(String(200), default="Suggested demo pricing (editable in Admin)", nullable=False)
    is_featured_tier: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    features: Mapped[list] = mapped_column(JSON, default=list, nullable=False)


class UserMembership(Base):
    __tablename__ = "user_memberships"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    plan_id: Mapped[int] = mapped_column(ForeignKey("membership_plans.id"), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="active", nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    plan: Mapped["MembershipPlan"] = relationship()


class CandidateProfile(Base):
    __tablename__ = "candidate_profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    slug: Mapped[str] = mapped_column(String(160), unique=True, index=True, nullable=False)
    headline: Mapped[str] = mapped_column(String(200), default="", nullable=False)
    summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    education: Mapped[str] = mapped_column(Text, default="", nullable=False)
    education_level: Mapped[str] = mapped_column(String(80), default="Bachelor's", nullable=False)
    experience_years: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    experience_level: Mapped[str] = mapped_column(String(40), default="Fresher", nullable=False)
    skills: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    certifications: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    languages: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    location: Mapped[str] = mapped_column(String(120), default="Bengaluru, India", nullable=False)
    expected_salary_inr: Mapped[int] = mapped_column(Integer, default=600000, nullable=False)
    notice_period_days: Mapped[int] = mapped_column(Integer, default=15, nullable=False)
    availability: Mapped[str] = mapped_column(String(60), default="Immediate", nullable=False)
    resume_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    photo_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    ai_consent: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    supporting_docs: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    linkedin_url: Mapped[str] = mapped_column(String(300), default="", nullable=False)
    github_url: Mapped[str] = mapped_column(String(300), default="", nullable=False)
    portfolio_url: Mapped[str] = mapped_column(String(300), default="", nullable=False)
    projects: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    work_history: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    verification_status: Mapped[str] = mapped_column(String(32), default="unverified", nullable=False)  # unverified | pending | verified | rejected
    verification_evidence: Mapped[str] = mapped_column(Text, default="", nullable=False)
    verification_note: Mapped[str] = mapped_column(String(300), default="", nullable=False)
    discoverable: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    resume_versions: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    membership_tier_slug: Mapped[str] = mapped_column(String(80), default="free-candidate", nullable=False)
    is_featured: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    saved_job_ids: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    search_history: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    completion_score: Mapped[int] = mapped_column(Integer, default=40, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user: Mapped["User"] = relationship(back_populates="candidate_profile")
    applications: Mapped[list["Application"]] = relationship(back_populates="candidate")


class CompanyProfile(Base):
    __tablename__ = "company_profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    slug: Mapped[str] = mapped_column(String(160), unique=True, index=True, nullable=False)
    company_name: Mapped[str] = mapped_column(String(180), index=True, nullable=False)
    tagline: Mapped[str] = mapped_column(String(240), default="", nullable=False)
    overview: Mapped[str] = mapped_column(Text, default="", nullable=False)
    industry: Mapped[str] = mapped_column(String(120), default="Information Technology", nullable=False)
    company_type: Mapped[str] = mapped_column(String(80), default="Product", nullable=False)
    company_size: Mapped[str] = mapped_column(String(60), default="51-200", nullable=False)
    website: Mapped[str] = mapped_column(String(300), default="", nullable=False)
    gst_number: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    hiring_departments: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    office_locations: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    primary_location: Mapped[str] = mapped_column(String(120), default="Bengaluru, India", nullable=False)
    culture: Mapped[str] = mapped_column(Text, default="", nullable=False)
    benefits: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    hiring_process: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    hiring_status: Mapped[str] = mapped_column(String(60), default="Actively Hiring", nullable=False)
    company_credits: Mapped[int] = mapped_column(Integer, default=15, nullable=False)
    client_workspaces: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    membership_tier_slug: Mapped[str] = mapped_column(String(80), default="startup-employer", nullable=False)
    is_featured: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user: Mapped["User"] = relationship(back_populates="company_profile")
    jobs: Mapped[list["JobPosting"]] = relationship(back_populates="company")


class JobPosting(Base):
    __tablename__ = "job_postings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("company_profiles.id", ondelete="CASCADE"), index=True, nullable=False)
    slug: Mapped[str] = mapped_column(String(200), unique=True, index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(180), index=True, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    responsibilities: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    required_skills: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    soft_skills: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    qualification_criteria: Mapped[str] = mapped_column(Text, default="", nullable=False)
    screening_questions: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    salary_min_inr: Mapped[int] = mapped_column(Integer, nullable=False)
    salary_max_inr: Mapped[int] = mapped_column(Integer, nullable=False)
    location: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    work_mode: Mapped[str] = mapped_column(String(40), default="Hybrid", nullable=False)
    experience_min_years: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    experience_max_years: Mapped[int] = mapped_column(Integer, default=3, nullable=False)
    experience_level: Mapped[str] = mapped_column(String(40), default="Fresher", nullable=False)
    employment_type: Mapped[str] = mapped_column(String(40), default="Full-Time", nullable=False)
    industry: Mapped[str] = mapped_column(String(120), default="Information Technology", nullable=False)
    department: Mapped[str] = mapped_column(String(120), default="Engineering", nullable=False)
    job_role: Mapped[str] = mapped_column(String(120), default="Software Engineer", nullable=False)
    deposit_amount_inr: Mapped[int] = mapped_column(Integer, default=2000, nullable=False)
    response_buffer_hours: Mapped[int] = mapped_column(Integer, default=72, nullable=False)
    min_ats_score: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    client_workspace: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="open", index=True, nullable=False)  # open | closed | archived | frozen
    is_recommended: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    company: Mapped["CompanyProfile"] = relationship(back_populates="jobs")
    applications: Mapped[list["Application"]] = relationship(back_populates="job")


class Application(Base):
    __tablename__ = "applications"
    __table_args__ = (UniqueConstraint("job_id", "candidate_id", name="uq_job_candidate_application"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("job_postings.id", ondelete="CASCADE"), index=True, nullable=False)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidate_profiles.id", ondelete="CASCADE"), index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(48), default="Applied", index=True, nullable=False)
    cover_note: Mapped[str] = mapped_column(Text, default="", nullable=False)
    resume_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    ai_match_score: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    ai_match_summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    stage_history: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    last_company_action_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    response_deadline_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    job: Mapped["JobPosting"] = relationship(back_populates="applications")
    candidate: Mapped["CandidateProfile"] = relationship(back_populates="applications")
    escrow: Mapped["DepositEscrow | None"] = relationship(back_populates="application", uselist=False)
    interviews: Mapped[list["Interview"]] = relationship(back_populates="application")


class PaymentOrder(Base):
    __tablename__ = "payment_orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    order_code: Mapped[str] = mapped_column(String(80), unique=True, index=True, nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    purpose: Mapped[str] = mapped_column(String(48), nullable=False)  # membership_plan | job_deposit | credit_topup
    reference_id: Mapped[int] = mapped_column(Integer, nullable=False)
    amount_inr: Mapped[int] = mapped_column(Integer, nullable=False)
    currency: Mapped[str] = mapped_column(String(12), default="INR", nullable=False)
    qr_payload: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)  # pending | paid | held_in_escrow | refunded
    metadata_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class DepositEscrow(Base):
    __tablename__ = "deposit_escrows"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), unique=True, nullable=False)
    job_id: Mapped[int] = mapped_column(ForeignKey("job_postings.id", ondelete="CASCADE"), nullable=False)
    candidate_user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    company_id: Mapped[int] = mapped_column(ForeignKey("company_profiles.id", ondelete="CASCADE"), index=True, nullable=False)
    payment_order_id: Mapped[int | None] = mapped_column(ForeignKey("payment_orders.id"), nullable=True)
    amount_inr: Mapped[int] = mapped_column(Integer, nullable=False)
    escrow_status: Mapped[str] = mapped_column(String(32), default="held", index=True, nullable=False)  # held | refund_requested | refunded
    refund_reason: Mapped[str] = mapped_column(Text, default="", nullable=False)
    refund_trigger_rule: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    ai_refund_evaluation: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    released_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    application: Mapped["Application"] = relationship(back_populates="escrow")


class WithdrawalRequest(Base):
    __tablename__ = "withdrawal_requests"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), index=True, nullable=False)
    candidate_user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    reason: Mapped[str] = mapped_column(String(200), nullable=False)
    proof_text: Mapped[str] = mapped_column(Text, nullable=False)
    proof_document_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)  # pending | approved | rejected
    ai_evaluation: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    reviewed_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    review_note: Mapped[str] = mapped_column(Text, default="", nullable=False)
    company_context: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    application: Mapped["Application"] = relationship()


class Interview(Base):
    __tablename__ = "interviews"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), index=True, nullable=False)
    job_id: Mapped[int] = mapped_column(ForeignKey("job_postings.id", ondelete="CASCADE"), nullable=False)
    company_id: Mapped[int] = mapped_column(ForeignKey("company_profiles.id", ondelete="CASCADE"), index=True, nullable=False)
    candidate_user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    round_type: Mapped[str] = mapped_column(String(60), nullable=False)  # Technical Interview | HR Interview
    interview_mode: Mapped[str] = mapped_column(String(20), default="online", nullable=False)  # online | offline
    scheduled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    duration_minutes: Mapped[int] = mapped_column(Integer, default=45, nullable=False)
    meeting_link_or_location: Mapped[str] = mapped_column(String(300), nullable=False)
    interviewer_name: Mapped[str] = mapped_column(String(120), default="Hiring Panel", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="scheduled", nullable=False)
    candidate_response: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)  # pending | confirmed | reschedule_requested
    reschedule_reason: Mapped[str] = mapped_column(Text, default="", nullable=False)
    feedback: Mapped[str] = mapped_column(Text, default="", nullable=False)
    interview_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    application: Mapped["Application"] = relationship(back_populates="interviews")


class CompanyReview(Base):
    __tablename__ = "company_reviews"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("company_profiles.id", ondelete="CASCADE"), index=True, nullable=False)
    candidate_user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), nullable=False)
    rating: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    pros: Mapped[str] = mapped_column(Text, nullable=False)
    cons: Mapped[str] = mapped_column(Text, default="", nullable=False)
    interview_experience: Mapped[str] = mapped_column(String(40), default="Positive", nullable=False)
    verified_stage: Mapped[str] = mapped_column(String(60), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class CareerArticle(Base):
    __tablename__ = "career_articles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    slug: Mapped[str] = mapped_column(String(180), unique=True, index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(220), nullable=False)
    category: Mapped[str] = mapped_column(String(80), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    author_name: Mapped[str] = mapped_column(String(120), default="Jobbers Editorial", nullable=False)
    tags: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    published_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    comments: Mapped[list["ArticleComment"]] = relationship(back_populates="article", cascade="all, delete-orphan")


class ArticleComment(Base):
    __tablename__ = "article_comments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    article_id: Mapped[int] = mapped_column(ForeignKey("career_articles.id", ondelete="CASCADE"), index=True, nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    author_name: Mapped[str] = mapped_column(String(120), nullable=False)
    author_role: Mapped[str] = mapped_column(String(32), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    article: Mapped["CareerArticle"] = relationship(back_populates="comments")


class HiringResource(Base):
    __tablename__ = "hiring_resources"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    slug: Mapped[str] = mapped_column(String(180), unique=True, index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    resource_type: Mapped[str] = mapped_column(String(80), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    file_format: Mapped[str] = mapped_column(String(24), default="md", nullable=False)
    content_markdown: Mapped[str] = mapped_column(Text, nullable=False)
    download_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class EmailOutbox(Base):
    __tablename__ = "email_outbox"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    recipient_email: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    recipient_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True)
    subject: Mapped[str] = mapped_column(String(250), nullable=False)
    body_html: Mapped[str] = mapped_column(Text, nullable=False)
    body_text: Mapped[str] = mapped_column(Text, nullable=False)
    event_type: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    delivery_mode: Mapped[str] = mapped_column(String(40), default="in_app_outbox", nullable=False)
    delivery_status: Mapped[str] = mapped_column(String(32), default="sent", nullable=False)  # sent | failed | outbox_only
    delivery_error: Mapped[str] = mapped_column(Text, default="", nullable=False)
    related_type: Mapped[str] = mapped_column(String(40), default="", nullable=False)
    related_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    link_path: Mapped[str] = mapped_column(String(300), default="/dashboard", nullable=False)
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    event_type: Mapped[str] = mapped_column(String(80), nullable=False)
    link_path: Mapped[str] = mapped_column(String(300), default="/dashboard", nullable=False)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    token_hash: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class EmailVerificationOtp(Base):
    __tablename__ = "email_verification_otps"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    token_hash: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
