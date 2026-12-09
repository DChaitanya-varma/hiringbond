import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Building2, Filter, Lock, MapPin } from "lucide-react";
import { apiRequest } from "../api/client";
import { Layout } from "../components/Layout";
import { MembershipBadge } from "../components/PipelineStepper";
import { SeoHead } from "../components/SeoHead";
import { useAuth } from "../context/AuthContext";
import type { CompanySummary } from "../types";

export function CompaniesDirectoryPage() {
  const { user } = useAuth();
  const [industry, setIndustry] = useState("");
  const [companyType, setCompanyType] = useState("");
  const [department, setDepartment] = useState("");
  const [companySize, setCompanySize] = useState("");
  const [location, setLocation] = useState("");
  const [hiringStatus, setHiringStatus] = useState("");

  const [companies, setCompanies] = useState<CompanySummary[]>([]);
  const [blockedMsg, setBlockedMsg] = useState("");

  useEffect(() => {
    setBlockedMsg("");
    apiRequest<{ total: number; items: CompanySummary[] }>("/directories/companies", {
      query: {
        industry,
        company_type: companyType,
        department,
        company_size: companySize,
        location,
        hiring_status: hiringStatus,
      },
    })
      .then((res) => setCompanies(res.items))
      .catch((err: Error) => setBlockedMsg(err.message));
  }, [industry, companyType, department, companySize, location, hiringStatus, user?.role]);

  return (
    <Layout breadcrumbs={[{ label: "Homepage", to: "/" }, { label: "Companies Directory" }]}>
      <SeoHead
        title="Verified Companies Directory"
        description="Explore verified employers filtered by industry, company type, size, hiring status, department, and membership badge."
        canonicalPath="/companies"
      />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <h1 className="font-display text-3xl text-[#12161F]">Verified Companies Directory</h1>
        <p className="mt-1 text-xs text-[#525B6C]">
          Discover hiring organizations with landing-page profiles, open escrow roles, and verified interview reviews.
        </p>

        {blockedMsg ? (
          <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-900">
            <Lock className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-grotesk font-bold">Recruiter Visibility Isolation Active</p>
              <p className="mt-1 text-xs">{blockedMsg}</p>
              <Link to="/candidates" className="mt-3 inline-block rounded-lg bg-[#0B0F17] px-3 py-1.5 text-xs font-semibold text-white">
                Go to Candidate Search Directory →
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 lg:grid-cols-12">
            <aside className="editorial-card h-fit space-y-3 p-5 text-xs lg:col-span-3">
              <div className="flex items-center gap-1.5 font-grotesk text-sm font-bold">
                <Filter className="h-4 w-4 text-[#0F766E]" /> Company Filters
              </div>
              <div>
                <label className="font-semibold">Industry</label>
                <input value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="FinTech, AI & Machine Learning..." className="mt-1 w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2" />
              </div>
              <div>
                <label className="font-semibold">Company Type</label>
                <select value={companyType} onChange={(e) => setCompanyType(e.target.value)} className="mt-1 w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2">
                  <option value="">All Types</option>
                  <option>Product</option>
                  <option>Startup</option>
                  <option>Service</option>
                  <option>MNC</option>
                </select>
              </div>
              <div>
                <label className="font-semibold">Company Size</label>
                <select value={companySize} onChange={(e) => setCompanySize(e.target.value)} className="mt-1 w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2">
                  <option value="">Any Size</option>
                  <option>11-50</option>
                  <option>51-200</option>
                  <option>201-500</option>
                  <option>500+</option>
                </select>
              </div>
              <div>
                <label className="font-semibold">Hiring Department</label>
                <input value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="Engineering, Product..." className="mt-1 w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2" />
              </div>
              <div>
                <label className="font-semibold">Location</label>
                <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Bengaluru, Mumbai..." className="mt-1 w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2" />
              </div>
              <div>
                <label className="font-semibold">Hiring Status</label>
                <select value={hiringStatus} onChange={(e) => setHiringStatus(e.target.value)} className="mt-1 w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2">
                  <option value="">Any Status</option>
                  <option>Actively Hiring</option>
                  <option>Selective</option>
                  <option>Paused</option>
                </select>
              </div>
            </aside>

            <div className="grid gap-4 md:grid-cols-2 lg:col-span-9">
              {companies.map((c) => (
                <Link key={c.id} to={`/companies/${c.slug}`} className="editorial-card flex flex-col justify-between p-6">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0B0F17] text-emerald-400">
                          <Building2 className="h-5 w-5" />
                        </div>
                        <div>
                          <h2 className="font-grotesk text-base font-bold text-[#12161F]">{c.company_name}</h2>
                          <p className="text-xs text-[#525B6C]">{c.industry} · {c.company_type}</p>
                        </div>
                      </div>
                      <MembershipBadge tierSlug={c.membership_tier_slug} isVerified={c.is_verified} />
                    </div>
                    <p className="mt-3 text-xs leading-relaxed text-[#525B6C]">{c.tagline}</p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-[#E4E0D8] pt-3 text-xs">
                    <span className="inline-flex items-center gap-1 text-[#525B6C]">
                      <MapPin className="h-3 w-3" /> {c.primary_location} · {c.company_size}
                    </span>
                    <span className="font-semibold text-[#0F766E]">{c.open_jobs_count} open jobs →</span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
