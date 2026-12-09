export type UserRole = "candidate" | "recruiter" | "admin";

export interface MembershipPlan {
  id: number;
  slug: string;
  role_type: "candidate" | "recruiter";
  name: string;
  price_inr: number;
  badge_label: string;
  badge_color: string;
  monthly_credits: number;
  search_priority: number;
  can_message: boolean;
  max_active_jobs: number | null;
  hr_seats_limit: number;
  sourcing_allowance: number;
  client_workspaces_limit: number;
  is_purchasable: boolean;
  is_agency_plan: boolean;
  recommended_for_size: string;
  pricing_note: string;
  is_featured_tier: boolean;
  features: string[];
}

export interface AuthUser {
  id: number;
  email: string;
  role: UserRole;
  seat_role?: string;
  full_name: string;
  credits_balance: number;
  unread_notifications: number;
  membership_plan: {
    slug: string;
    name: string;
    badge_label: string;
    badge_color: string;
    price_inr: number;
    hr_seats_limit?: number;
    max_active_jobs?: number | null;
    sourcing_allowance?: number;
    is_agency_plan?: boolean;
  } | null;
  candidate_profile?: {
    id: number;
    slug: string;
    headline: string;
    is_verified: boolean;
    verification_status?: string;
    discoverable?: boolean;
    membership_tier_slug: string;
    completion_score: number;
    location: string;
    experience_level: string;
  };
  company_profile?: {
    id: number;
    slug: string;
    company_name: string;
    company_size?: string;
    industry: string;
    membership_tier_slug: string;
    is_verified: boolean;
    hiring_status: string;
    company_credits?: number;
    client_workspaces?: string[];
  };
}

export interface CompanySummary {
  id: number;
  slug: string;
  company_name: string;
  tagline?: string;
  industry: string;
  company_type?: string;
  company_size: string;
  primary_location: string;
  office_locations?: string[];
  hiring_departments?: string[];
  hiring_status?: string;
  membership_tier_slug: string;
  is_featured: boolean;
  is_verified: boolean;
  open_jobs_count?: number;
}

export interface JobItem {
  id: number;
  slug: string;
  title: string;
  description: string;
  responsibilities: string[];
  required_skills: string[];
  soft_skills: string[];
  qualification_criteria: string;
  screening_questions: string[];
  salary_min_inr: number;
  salary_max_inr: number;
  location: string;
  work_mode: string;
  experience_min_years: number;
  experience_max_years: number;
  experience_level: string;
  employment_type: string;
  industry: string;
  department: string;
  job_role: string;
  deposit_amount_inr: number;
  response_buffer_hours: number;
  status: string;
  is_recommended: boolean;
  created_at: string;
  applicant_count?: number;
  company: CompanySummary;
}

export interface CandidateCard {
  id: number;
  slug: string;
  full_name: string;
  headline: string;
  education: string;
  education_level: string;
  experience_years: number;
  experience_level: string;
  skills: string[];
  certifications: string[];
  location: string;
  expected_salary_inr: number;
  notice_period_days: number;
  availability: string;
  is_verified: boolean;
  verification_status?: string;
  verification_evidence?: string;
  discoverable?: boolean;
  membership_tier_slug: string;
  is_featured: boolean;
  completion_score: number;
}

export interface QrOrderPayload {
  order_code: string;
  amount_inr: number;
  qr_payload: string;
  status: string;
  title: string;
  subtitle: string;
  workflowKind?: "subscription" | "job_deposit" | "credits";
}

export interface CategoryIndustry {
  industry: string;
  departments: {
    department: string;
    roles: {
      job_role: string;
      skills: string[];
    }[];
  }[];
}
