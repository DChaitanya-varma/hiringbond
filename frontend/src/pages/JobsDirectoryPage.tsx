import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Filter, MapPin, ShieldCheck } from "lucide-react";
import { apiRequest, formatINR, formatLPA } from "../api/client";
import { Layout } from "../components/Layout";
import { MembershipBadge } from "../components/PipelineStepper";
import { SeoHead } from "../components/SeoHead";
import type { JobItem } from "../types";

export function JobsDirectoryPage() {
  const [searchParams] = useSearchParams();
  const { industry: routeIndustry, location: routeLocation } = useParams();

  const [keyword, setKeyword] = useState(searchParams.get("keyword") || "");
  const [jobRole, setJobRole] = useState(searchParams.get("job_role") || "");
  const [industry, setIndustry] = useState(routeIndustry || searchParams.get("industry") || "");
  const [department, setDepartment] = useState(searchParams.get("department") || "");
  const [skill, setSkill] = useState(searchParams.get("skill") || "");
  const [location, setLocation] = useState(routeLocation || searchParams.get("location") || "");
  const [workMode, setWorkMode] = useState("");
  const [employmentType, setEmploymentType] = useState("");
  const [experienceLevel, setExperienceLevel] = useState(searchParams.get("experience_level") || "");
  const [minSalary, setMinSalary] = useState("");

  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest<{ total: number; items: JobItem[] }>("/directories/jobs", {
      query: {
        keyword,
        job_role: jobRole,
        industry,
        department,
        skill,
        location,
        work_mode: workMode,
        employment_type: employmentType,
        experience_level: experienceLevel,
        min_salary: minSalary || undefined,
      },
    })
      .then((res) => setJobs(res.items))
      .finally(() => setLoading(false));
  }, [keyword, jobRole, industry, department, skill, location, workMode, employmentType, experienceLevel, minSalary]);

  const pageTitle = routeIndustry
    ? `${routeIndustry} Jobs & Openings`
    : routeLocation
    ? `Jobs in ${routeLocation}`
    : "Jobs Directory — Escrow-Protected Openings";

  return (
    <Layout
      breadcrumbs={[
        { label: "Homepage", to: "/" },
        { label: "Jobs Directory", to: "/jobs" },
        ...(routeIndustry ? [{ label: routeIndustry }] : []),
        ...(routeLocation ? [{ label: routeLocation }] : []),
      ]}
    >
      <SeoHead
        title={pageTitle}
        description={`Browse ${jobs.length} verified, deposit-protected job openings filtered by salary, work mode, department, skills, and SLA response buffer.`}
        canonicalPath={routeIndustry ? `/categories/${encodeURIComponent(routeIndustry)}` : routeLocation ? `/locations/${encodeURIComponent(routeLocation)}` : "/jobs"}
      />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E4E0D8] pb-5">
          <div>
            <p className="font-mono-code text-xs font-semibold uppercase tracking-wider text-[#0F766E]">
              Custom Job Directory
            </p>
            <h1 className="font-display mt-1 text-3xl text-[#12161F]">{pageTitle}</h1>
          </div>
          <span className="font-mono-code text-xs font-semibold text-[#525B6C] tabular-nums">
            {jobs.length} open positions
          </span>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          {/* Custom Filter Sidebar */}
          <aside className="editorial-card h-fit space-y-4 p-5 lg:col-span-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-grotesk text-sm font-bold">
                <Filter className="h-4 w-4 text-[#0F766E]" /> Custom Filters
              </span>
              <button
                onClick={() => {
                  setKeyword("");
                  setJobRole("");
                  setIndustry("");
                  setDepartment("");
                  setSkill("");
                  setLocation("");
                  setWorkMode("");
                  setEmploymentType("");
                  setExperienceLevel("");
                  setMinSalary("");
                }}
                className="text-xs font-semibold text-[#0F766E] hover:underline"
              >
                Reset
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold">Keyword</label>
                <input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Title or keyword" className="mt-1 w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2" />
              </div>
              <div>
                <label className="font-semibold">Skill</label>
                <input value={skill} onChange={(e) => setSkill(e.target.value)} placeholder="e.g. FastAPI, React" className="mt-1 w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2" />
              </div>
              <div>
                <label className="font-semibold">Department</label>
                <input value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="e.g. Engineering" className="mt-1 w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2" />
              </div>
              <div>
                <label className="font-semibold">Location</label>
                <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Bengaluru, Mumbai, Remote" className="mt-1 w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2" />
              </div>
              <div>
                <label className="font-semibold">Work Mode</label>
                <select value={workMode} onChange={(e) => setWorkMode(e.target.value)} className="mt-1 w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2">
                  <option value="">All Modes</option>
                  <option>Remote</option>
                  <option>Hybrid</option>
                  <option>Onsite</option>
                </select>
              </div>
              <div>
                <label className="font-semibold">Employment Type</label>
                <select value={employmentType} onChange={(e) => setEmploymentType(e.target.value)} className="mt-1 w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2">
                  <option value="">All Types</option>
                  <option>Full-Time</option>
                  <option>Part-Time</option>
                  <option>Contract</option>
                  <option>Internship</option>
                </select>
              </div>
              <div>
                <label className="font-semibold">Experience Level</label>
                <select value={experienceLevel} onChange={(e) => setExperienceLevel(e.target.value)} className="mt-1 w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2">
                  <option value="">All Levels</option>
                  <option>Fresher</option>
                  <option>Mid-Level</option>
                  <option>Senior</option>
                </select>
              </div>
              <div>
                <label className="font-semibold">Min Max-Salary (INR/yr)</label>
                <select value={minSalary} onChange={(e) => setMinSalary(e.target.value)} className="mt-1 w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2">
                  <option value="">Any Salary</option>
                  <option value="600000">₹6 LPA+</option>
                  <option value="1200000">₹12 LPA+</option>
                  <option value="2000000">₹20 LPA+</option>
                </select>
              </div>
            </div>
          </aside>

          {/* Job Listings */}
          <div className="space-y-4 lg:col-span-9">
            {loading ? (
              <div className="editorial-card p-8 text-sm text-[#525B6C]">Searching verified jobs...</div>
            ) : jobs.length === 0 ? (
              <div className="editorial-card p-8 text-sm text-[#525B6C]">No matching open jobs found. Try clearing one filter.</div>
            ) : (
              jobs.map((job) => (
                <div key={job.id} className="editorial-card p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link to={`/jobs/${job.slug}`} className="font-grotesk text-lg font-bold text-[#12161F] hover:text-[#0F766E]">
                          {job.title}
                        </Link>
                        <MembershipBadge tierSlug={job.company.membership_tier_slug} isVerified={job.company.is_verified} />
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#525B6C]">
                        <Link to={`/companies/${job.company.slug}`} className="font-semibold text-[#12161F] hover:underline">
                          {job.company.company_name}
                        </Link>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" /> {job.location} ({job.work_mode})
                        </span>
                        <span>·</span>
                        <span>{job.department}</span>
                        <span>·</span>
                        <span>{job.experience_level}</span>
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono-code text-sm font-bold text-[#12161F] tabular-nums">
                        {formatLPA(job.salary_min_inr)} – {formatLPA(job.salary_max_inr)}
                      </p>
                      <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono-code text-[11px] font-semibold text-emerald-800">
                        <ShieldCheck className="h-3 w-3" /> Deposit {formatINR(job.deposit_amount_inr)} · {job.response_buffer_hours}h SLA
                      </p>
                    </div>
                  </div>
                  <p className="mt-3 line-clamp-2 text-sm text-[#525B6C]">{job.description}</p>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E0D8] pt-3">
                    <div className="flex flex-wrap gap-1.5">
                      {job.required_skills.map((sk) => (
                        <span key={sk} className="rounded-md bg-[#F6F4EF] px-2 py-0.5 text-[11px] font-medium text-[#12161F]">
                          {sk}
                        </span>
                      ))}
                    </div>
                    <Link
                      to={`/jobs/${job.slug}`}
                      className="rounded-xl bg-[#0B0F17] px-4 py-2 font-grotesk text-xs font-semibold text-white hover:bg-[#0F766E]"
                    >
                      Inspect &amp; Apply →
                    </Link>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}
