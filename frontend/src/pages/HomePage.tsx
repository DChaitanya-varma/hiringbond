import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import {
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronRight,
  Layers,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { apiRequest, formatINR, formatLPA } from "../api/client";
import { Layout } from "../components/Layout";
import { MembershipBadge } from "../components/PipelineStepper";
import { SeoHead } from "../components/SeoHead";
import { ThreeHeroCanvas } from "../components/ThreeHeroCanvas";
import { useAuth } from "../context/AuthContext";
import type { CandidateCard, CategoryIndustry, CompanySummary, JobItem } from "../types";

gsap.registerPlugin(ScrollTrigger, useGSAP);

export function HomePage() {
  const { user, demoLogin } = useAuth();
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [keyword, setKeyword] = useState("");
  const [jobRole, setJobRole] = useState("");
  const [experience, setExperience] = useState("");
  const [location, setLocation] = useState("");

  const [showcase, setShowcase] = useState<{
    stats: { open_jobs: number; verified_companies: number; verified_candidates: number };
    featured_companies: CompanySummary[];
    featured_candidates: CandidateCard[];
    recommended_jobs: JobItem[];
    popular_categories: CategoryIndustry[];
  } | null>(null);

  const [selectedIndustry, setSelectedIndustry] = useState<string>("");
  const [selectedDept, setSelectedDept] = useState<string>("");
  const [selectedRole, setSelectedRole] = useState<string>("");
  const [demoBusy, setDemoBusy] = useState<string>("");
  const [recTopCandidates, setRecTopCandidates] = useState<any[]>([]);

  useEffect(() => {
    apiRequest("/directories/homepage").then((data) => {
      setShowcase(data);
      if (data.popular_categories?.length > 0) {
        const firstInd = data.popular_categories[0];
        setSelectedIndustry(firstInd.industry);
        if (firstInd.departments?.length > 0) {
          setSelectedDept(firstInd.departments[0].department);
          if (firstInd.departments[0].roles?.length > 0) {
            setSelectedRole(firstInd.departments[0].roles[0].job_role);
          }
        }
      }
    });
    if (user?.role === "recruiter") {
      apiRequest<{ items: any[] }>("/directories/candidates/recommended")
        .then((r) => setRecTopCandidates(r.items || []))
        .catch(() => setRecTopCandidates([]));
    } else {
      setRecTopCandidates([]);
    }
  }, [user?.role]);

  useGSAP(
    () => {
      const reduced =
        typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (reduced) return;

      gsap.from(".hero-stagger", {
        y: 18,
        opacity: 0,
        duration: 0.65,
        stagger: 0.08,
        ease: "power2.out",
      });

      gsap.from(".scroll-reveal", {
        y: 22,
        opacity: 0,
        duration: 0.55,
        stagger: 0.08,
        ease: "power2.out",
        scrollTrigger: {
          trigger: ".scroll-section",
          start: "top 85%",
          once: true,
        },
      });
    },
    { scope: containerRef, dependencies: [showcase !== null] }
  );

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (keyword) params.set("keyword", keyword);
    if (jobRole) params.set("job_role", jobRole);
    if (experience) params.set("experience_level", experience);
    if (location) params.set("location", location);
    if (user?.role === "recruiter") {
      navigate(`/candidates?${params.toString()}`);
    } else {
      navigate(`/jobs?${params.toString()}`);
    }
  };

  const handleQuickDemo = async (email: string, password: string, label: string) => {
    setDemoBusy(label);
    try {
      await demoLogin(email, password);
      navigate("/dashboard");
    } finally {
      setDemoBusy("");
    }
  };

  const activeIndustryObj = showcase?.popular_categories.find((c) => c.industry === selectedIndustry);
  const activeDeptObj = activeIndustryObj?.departments.find((d) => d.department === selectedDept);
  const activeRoleObj = activeDeptObj?.roles.find((r) => r.job_role === selectedRole);

  return (
    <Layout breadcrumbs={[{ label: "Homepage" }, { label: "Search & Discovery" }]}>
      <SeoHead
        title="Jobbers · Dual Hiring Directory & Transparent Workflows"
        description="Role-isolated Candidate and Company directories with explainable job-fit matching, admin-verified badges, and simulated deposit workflows."
        canonicalPath="/"
        jsonLd={{
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: "Jobbers Hiring Directory",
          url: window.location.origin,
        }}
      />

      <div ref={containerRef}>
        {/* First Viewport: Clean ThreeUI + TasteSkill Hero (max 4 focused text elements) */}
        <section className="relative overflow-hidden bg-[#0B0F17] text-white">
          <ThreeHeroCanvas />
          <div className="relative z-10 mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24">
            <div className="max-w-3xl">
              <p className="hero-stagger inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 font-mono-code text-xs font-medium text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Trusted Dual Directory · Explainable Matching
              </p>
              <h1 className="hero-stagger font-display mt-5 text-4xl font-bold leading-[1.06] text-white sm:text-6xl">
                Hiring built on <span className="text-emerald-300">verified merit</span>, not application noise.
              </h1>
              <p className="hero-stagger mt-4 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
                Candidates compete strictly on skills, experience, and salary fit. Employers manage shared team
                pipelines with clear SLA timelines and transparent workflows.
              </p>
            </div>

            <form
              onSubmit={handleSearch}
              className="hero-stagger mt-8 grid gap-2.5 rounded-2xl border border-white/15 bg-white/95 p-3 text-[#12161F] shadow-2xl backdrop-blur sm:grid-cols-12"
            >
              <div className="flex items-center gap-2 rounded-xl bg-[#F6F4EF] px-3 py-2.5 sm:col-span-4">
                <Search className="h-4 w-4 shrink-0 text-[#525B6C]" />
                <input
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder={user?.role === "recruiter" ? "Search candidate skill or title..." : "Keyword, skill, or company..."}
                  className="w-full bg-transparent text-sm outline-none placeholder:text-[#525B6C]"
                />
              </div>
              <div className="flex items-center gap-2 rounded-xl bg-[#F6F4EF] px-3 py-2.5 sm:col-span-3">
                <Briefcase className="h-4 w-4 shrink-0 text-[#525B6C]" />
                <input
                  value={jobRole}
                  onChange={(e) => setJobRole(e.target.value)}
                  placeholder="Job role (e.g. ML Engineer)"
                  className="w-full bg-transparent text-sm outline-none placeholder:text-[#525B6C]"
                />
              </div>
              <div className="rounded-xl bg-[#F6F4EF] px-3 py-2.5 sm:col-span-2">
                <select
                  value={experience}
                  onChange={(e) => setExperience(e.target.value)}
                  className="w-full bg-transparent text-sm outline-none"
                >
                  <option value="">Any Experience</option>
                  <option value="Fresher">Fresher (0-1y)</option>
                  <option value="Mid-Level">Mid-Level (2-5y)</option>
                  <option value="Senior">Senior (5y+)</option>
                </select>
              </div>
              <div className="flex items-center gap-2 rounded-xl bg-[#F6F4EF] px-3 py-2.5 sm:col-span-2">
                <MapPin className="h-4 w-4 shrink-0 text-[#525B6C]" />
                <input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Location"
                  className="w-full bg-transparent text-sm outline-none placeholder:text-[#525B6C]"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F766E] px-4 py-2.5 font-grotesk text-sm font-semibold text-white transition hover:bg-[#0D5F59] sm:col-span-1"
              >
                Go <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            <div className="hero-stagger mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-5">
              <div className="flex flex-wrap items-center gap-6 text-xs text-slate-300">
                <div>
                  <span className="font-mono-code text-base font-bold text-white tabular-nums">
                    {showcase?.stats.open_jobs ?? "0"}
                  </span>{" "}
                  Open Jobs
                </div>
                <div>
                  <span className="font-mono-code text-base font-bold text-white tabular-nums">
                    {showcase?.stats.verified_companies ?? "0"}
                  </span>{" "}
                  Verified Companies
                </div>
                <div>
                  <span className="font-mono-code text-base font-bold text-white tabular-nums">
                    {showcase?.stats.verified_candidates ?? "0"}
                  </span>{" "}
                  Admin-Verified Candidates
                </div>
              </div>

              {!user && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] uppercase tracking-wider text-slate-400">Quick Demo Walkthrough:</span>
                  <button
                    onClick={() => handleQuickDemo("aarav.sharma@example.com", "Candidate@123", "cand")}
                    disabled={!!demoBusy}
                    className="rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 text-xs font-medium text-white hover:bg-white/20"
                  >
                    {demoBusy === "cand" ? "Signing in..." : "Candidate (Aarav)"}
                  </button>
                  <button
                    onClick={() => handleQuickDemo("talent@astra-ai.io", "Recruiter@123", "rec")}
                    disabled={!!demoBusy}
                    className="rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
                  >
                    {demoBusy === "rec" ? "Signing in..." : "Recruiter (Astra AI)"}
                  </button>
                  <button
                    onClick={() => handleQuickDemo("admin@jobbers.io", "Admin@123", "adm")}
                    disabled={!!demoBusy}
                    className="rounded-lg border border-white/25 bg-white/10 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-white/20"
                  >
                    {demoBusy === "adm" ? "Signing in..." : "Admin"}
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Navigation Workflow Ribbon */}
        <section className="border-b border-[#E4E0D8] bg-white">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-xs sm:px-6">
            <span className="font-grotesk font-semibold uppercase tracking-wider text-[#0F766E]">
              Navigation Workflow
            </span>
            <div className="flex flex-wrap items-center gap-2 text-[#525B6C]">
              <span className="font-semibold text-[#12161F]">1. Homepage Search</span>
              <ChevronRight className="h-3.5 w-3.5" />
              <Link to={user?.role === "recruiter" ? "/candidates" : "/jobs"} className="hover:text-[#0F766E]">
                2. Directory Listings
              </Link>
              <ChevronRight className="h-3.5 w-3.5" />
              <Link
                to={
                  user?.role === "recruiter"
                    ? recTopCandidates[0]
                      ? `/candidates/${recTopCandidates[0].slug}`
                      : "/candidates"
                    : showcase?.recommended_jobs?.[0]
                    ? `/jobs/${showcase.recommended_jobs[0].slug}`
                    : "/jobs"
                }
                className="font-medium text-[#12161F] hover:text-[#0F766E] hover:underline"
              >
                3. Detail &amp; Job-Fit
              </Link>
              <ChevronRight className="h-3.5 w-3.5" />
              <Link
                to={
                  user?.role === "candidate"
                    ? "/dashboard"
                    : showcase?.recommended_jobs?.[0]
                    ? `/jobs/${showcase.recommended_jobs[0].slug}`
                    : "/plans"
                }
                className="font-medium text-[#12161F] hover:text-[#0F766E] hover:underline"
              >
                4. Application / Simulated Deposit
              </Link>
              <ChevronRight className="h-3.5 w-3.5" />
              <Link to="/dashboard" className="font-semibold text-[#0F766E] hover:underline">
                5. Role Dashboard
              </Link>
            </div>
          </div>
        </section>

        <div className="scroll-section mx-auto max-w-7xl space-y-14 px-4 py-12 sm:px-6">
          {/* Recruiter Top 10 Recommended Opted-In Candidates */}
          {user?.role === "recruiter" && recTopCandidates.length > 0 && (
            <section className="scroll-reveal">
              <div className="flex items-end justify-between">
                <div>
                  <p className="font-mono-code text-xs font-semibold uppercase tracking-wider text-[#0F766E]">
                    LinkedIn-Style Discovery (Top 10 Matches for Your Jobs)
                  </p>
                  <h2 className="font-display mt-1 text-3xl font-bold text-[#12161F]">
                    Recommended Candidates
                  </h2>
                </div>
                <Link to="/candidates" className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline">
                  Full Candidate Search <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="mt-5 grid gap-4 md:grid-cols-2">
                {recTopCandidates.map((cand) => (
                  <Link key={cand.id} to={`/candidates/${cand.slug}`} className="editorial-card p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-grotesk text-base font-bold text-[#12161F]">{cand.full_name}</h3>
                        <p className="text-xs text-[#525B6C]">{cand.headline}</p>
                        <p className="mt-1 text-[11px] font-semibold text-[#0F766E]">
                          Matches: {cand.best_job_title} ({cand.match?.score}%)
                        </p>
                      </div>
                      <MembershipBadge tierSlug={cand.membership_tier_slug} isVerified={cand.is_verified} />
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* 4-Level Popular Categories Explorer */}
          {(!user || user.role !== "recruiter") && (
          <section className="scroll-reveal">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="font-mono-code text-xs font-semibold uppercase tracking-wider text-[#0F766E]">
                  4-Level Taxonomy Navigation
                </p>
                <h2 className="font-display mt-1 text-3xl font-bold text-[#12161F]">
                  Explore Popular Categories
                </h2>
              </div>
              <p className="text-xs text-[#525B6C]">Industry → Department → Job Role → Skill</p>
            </div>

            <div className="mt-5 grid gap-4 rounded-2xl border border-[#E4E0D8] bg-white p-5 md:grid-cols-4">
              <div className="space-y-1.5 border-b border-[#E4E0D8] pb-4 md:border-b-0 md:border-r md:pb-0 md:pr-4">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#525B6C]">
                  <Layers className="h-3.5 w-3.5 text-[#0F766E]" /> 1. Industry
                </p>
                {showcase?.popular_categories.map((ind) => (
                  <button
                    key={ind.industry}
                    onClick={() => {
                      setSelectedIndustry(ind.industry);
                      const firstD = ind.departments[0];
                      setSelectedDept(firstD?.department || "");
                      setSelectedRole(firstD?.roles[0]?.job_role || "");
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-semibold transition ${
                      selectedIndustry === ind.industry ? "bg-[#0B0F17] text-white" : "hover:bg-[#F6F4EF] text-[#12161F]"
                    }`}
                  >
                    <span>{ind.industry}</span>
                    <ChevronRight className="h-3.5 w-3.5 opacity-60" />
                  </button>
                ))}
              </div>

              <div className="space-y-1.5 border-b border-[#E4E0D8] pb-4 md:border-b-0 md:border-r md:pb-0 md:pr-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#525B6C]">2. Department</p>
                {activeIndustryObj?.departments.map((dept) => (
                  <button
                    key={dept.department}
                    onClick={() => {
                      setSelectedDept(dept.department);
                      setSelectedRole(dept.roles[0]?.job_role || "");
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-semibold transition ${
                      selectedDept === dept.department ? "bg-[#0F766E] text-white" : "hover:bg-[#F6F4EF] text-[#12161F]"
                    }`}
                  >
                    <span>{dept.department}</span>
                    <ChevronRight className="h-3.5 w-3.5 opacity-60" />
                  </button>
                ))}
              </div>

              <div className="space-y-1.5 border-b border-[#E4E0D8] pb-4 md:border-b-0 md:border-r md:pb-0 md:pr-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#525B6C]">3. Job Role</p>
                {activeDeptObj?.roles.map((r) => (
                  <button
                    key={r.job_role}
                    onClick={() => setSelectedRole(r.job_role)}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-semibold transition ${
                      selectedRole === r.job_role ? "bg-emerald-50 text-[#0F766E] ring-1 ring-[#0F766E]" : "hover:bg-[#F6F4EF] text-[#12161F]"
                    }`}
                  >
                    <span>{r.job_role}</span>
                    <ChevronRight className="h-3.5 w-3.5 opacity-60" />
                  </button>
                ))}
              </div>

              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#525B6C]">4. Target Skills</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {activeRoleObj?.skills.map((sk) => (
                    <Link
                      key={sk}
                      to={`/categories/${encodeURIComponent(selectedIndustry)}?department=${encodeURIComponent(
                        selectedDept
                      )}&job_role=${encodeURIComponent(selectedRole)}&skill=${encodeURIComponent(sk)}`}
                      className="rounded-full border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-1 text-xs font-medium text-[#12161F] transition hover:border-[#0F766E] hover:bg-emerald-50"
                    >
                      {sk}
                    </Link>
                  ))}
                </div>
                {selectedIndustry && (
                  <Link
                    to={`/categories/${encodeURIComponent(selectedIndustry)}?department=${encodeURIComponent(selectedDept)}`}
                    className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline"
                  >
                    Browse all {selectedIndustry} roles <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            </div>
          </section>
          )}

          {/* Recommended Jobs */}
          {(!user || user.role !== "recruiter") && (
            <section className="scroll-reveal">
              <div className="flex items-end justify-between">
                <div>
                  <p className="font-mono-code text-xs font-semibold uppercase tracking-wider text-[#0F766E]">
                    Active Opportunities
                  </p>
                  <h2 className="font-display mt-1 text-3xl font-bold text-[#12161F]">Recommended Jobs</h2>
                </div>
                <Link to="/jobs" className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline">
                  View all jobs <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {showcase?.recommended_jobs.map((job) => (
                  <Link key={job.id} to={`/jobs/${job.slug}`} className="editorial-card flex flex-col justify-between p-5">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono-code rounded-md bg-[#F6F4EF] px-2 py-0.5 text-[11px] font-semibold text-[#525B6C]">
                          {job.work_mode} · {job.employment_type}
                        </span>
                        <span className="font-mono-code rounded-full border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-0.5 text-[11px] font-semibold text-[#12161F] tabular-nums">
                          Demo Deposit {formatINR(job.deposit_amount_inr)}
                        </span>
                      </div>
                      <h3 className="font-grotesk mt-3 text-base font-bold text-[#12161F]">{job.title}</h3>
                      <p className="mt-1 text-xs font-medium text-[#525B6C]">
                        {job.company.company_name} · {job.location}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {job.required_skills.slice(0, 4).map((s) => (
                          <span key={s} className="rounded-md border border-[#E4E0D8] px-2 py-0.5 text-[11px] text-[#525B6C]">
                            {s}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-[#E4E0D8] pt-3 text-xs">
                      <span className="font-mono-code font-semibold text-[#12161F] tabular-nums">
                        {formatLPA(job.salary_min_inr)} to {formatLPA(job.salary_max_inr)}
                      </span>
                      <span className="font-semibold text-[#0F766E]">SLA {job.response_buffer_hours}h →</span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Featured Companies */}
          {showcase && showcase.featured_companies.length > 0 && (
            <section className="scroll-reveal">
              <div className="flex items-end justify-between">
                <div>
                  <p className="font-mono-code text-xs font-semibold uppercase tracking-wider text-[#0F766E]">
                    Verified Employers
                  </p>
                  <h2 className="font-display mt-1 text-3xl font-bold text-[#12161F]">Featured Companies</h2>
                </div>
                <Link to="/companies" className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline">
                  Explore Company Directory <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="mt-5 grid gap-4 md:grid-cols-2">
                {showcase.featured_companies.map((c) => (
                  <Link key={c.id} to={`/companies/${c.slug}`} className="editorial-card p-6">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0B0F17] text-emerald-400">
                          <Building2 className="h-5 w-5" />
                        </div>
                        <div>
                          <h3 className="font-grotesk text-base font-bold text-[#12161F]">{c.company_name}</h3>
                          <p className="text-xs text-[#525B6C]">
                            {c.industry} · {c.company_size} employees · {c.primary_location}
                          </p>
                        </div>
                      </div>
                      <MembershipBadge tierSlug={c.membership_tier_slug} isVerified={c.is_verified} />
                    </div>
                    <p className="mt-3 text-sm text-[#525B6C]">{c.tagline}</p>
                    <div className="mt-4 flex items-center justify-between text-xs font-semibold text-[#0F766E]">
                      <span>{c.open_jobs_count || 0} active openings</span>
                      <span>View Company Landing Page →</span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Featured Candidates */}
          {showcase && showcase.featured_candidates.length > 0 && (
            <section className="scroll-reveal">
              <div className="flex items-end justify-between">
                <div>
                  <p className="font-mono-code text-xs font-semibold uppercase tracking-wider text-[#0F766E]">
                    Opted-In Talent Pool
                  </p>
                  <h2 className="font-display mt-1 text-3xl font-bold text-[#12161F]">Discoverable Candidates</h2>
                </div>
                {user && (user.role === "recruiter" || user.role === "admin") ? (
                  <Link to="/candidates" className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline">
                    Search Candidate Directory <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                ) : (
                  <Link to="/auth?mode=register" className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline">
                    Employers sign in to search full directory <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
              <div className="mt-5 grid gap-4 md:grid-cols-2">
                {showcase.featured_candidates.map((cand) => (
                  <div key={cand.id} className="editorial-card p-6">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-[#0F766E]">
                          <UserCheck className="h-5 w-5" />
                        </div>
                        <div>
                          <h3 className="font-grotesk text-base font-bold text-[#12161F]">{cand.full_name}</h3>
                          <p className="text-xs text-[#525B6C]">{cand.headline}</p>
                        </div>
                      </div>
                      <MembershipBadge tierSlug={cand.membership_tier_slug} isVerified={cand.is_verified} />
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {cand.skills.slice(0, 5).map((s) => (
                        <span key={s} className="rounded-md bg-[#F6F4EF] px-2 py-0.5 text-[11px] font-medium text-[#12161F]">
                          {s}
                        </span>
                      ))}
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-[#E4E0D8] pt-3 text-xs text-[#525B6C]">
                      <span>
                        {cand.experience_years}y · {cand.availability} · {cand.location}
                      </span>
                      {user && (user.role === "recruiter" || user.role === "admin") ? (
                        <Link to={`/candidates/${cand.slug}`} className="font-semibold text-[#0F766E] hover:underline">
                          Open Resume Profile →
                        </Link>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#525B6C]">
                          <Sparkles className="h-3 w-3 text-[#0F766E]" /> Recruiter access
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Core Fairness & Workflow Pillars */}
          <section className="scroll-reveal rounded-2xl border border-[#E4E0D8] bg-white p-8">
            <div className="grid gap-6 md:grid-cols-3">
              <div>
                <CheckCircle2 className="h-6 w-6 text-[#0F766E]" />
                <h3 className="font-grotesk mt-3 text-base font-bold">Equal-Merit Job Matching</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#525B6C]">
                  Paid plans never boost match scores or search ranking. Candidates compete on skills, experience,
                  and salary alignment; credits only power optional AI career tools.
                </p>
              </div>
              <div>
                <ShieldCheck className="h-6 w-6 text-[#0F766E]" />
                <h3 className="font-grotesk mt-3 text-base font-bold">Company-Owned Subscriptions</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#525B6C]">
                  One company subscription covers invited recruiters and hiring managers across shared jobs,
                  explainable job-fit reviews, and interview schedules.
                </p>
              </div>
              <div>
                <Sparkles className="h-6 w-6 text-[#0F766E]" />
                <h3 className="font-grotesk mt-3 text-base font-bold">Separate Simulated Workflows</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#525B6C]">
                  Membership tools are strictly separated from one-time simulated application deposit workflows.
                  All demo payments are clearly marked simulated with no real money charged.
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>
    </Layout>
  );
}
