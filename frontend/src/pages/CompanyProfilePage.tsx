import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Building2, Globe, MapPin, Star } from "lucide-react";
import { apiRequest, formatLPA } from "../api/client";
import { Layout } from "../components/Layout";
import { MembershipBadge } from "../components/PipelineStepper";
import { SeoHead } from "../components/SeoHead";
import { useAuth } from "../context/AuthContext";

export function CompanyProfilePage() {
  const { slug } = useParams();
  const { user } = useAuth();
  const [company, setCompany] = useState<any>(null);
  const [error, setError] = useState("");
  const [myApps, setMyApps] = useState<any[]>([]);

  // Verified review form
  const [selectedAppId, setSelectedAppId] = useState("");
  const [rating, setRating] = useState("5");
  const [revTitle, setRevTitle] = useState("");
  const [revPros, setRevPros] = useState("");
  const [revCons, setRevCons] = useState("");
  const [revMsg, setRevMsg] = useState("");

  const loadCompany = () => {
    const target = slug ? `/profiles/companies/${slug}` : "/profiles/company/me";
    apiRequest(target)
      .then(setCompany)
      .catch((e: Error) => setError(e.message));
  };

  useEffect(() => {
    loadCompany();
    if (user?.role === "candidate") {
      apiRequest<any[]>("/applications/mine").then(setMyApps).catch(() => {});
    }
  }, [slug, user?.role]);

  const eligibleApps = myApps.filter(
    (a) =>
      company &&
      a.company_slug === company.slug &&
      (["Technical Interview", "HR Interview", "Selected", "Rejected", "Joined"].includes(a.status) ||
        (a.interviews && a.interviews.length > 0))
  );

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company || !selectedAppId) return;
    setRevMsg("");
    try {
      await apiRequest(`/profiles/companies/${company.slug}/reviews`, {
        method: "POST",
        body: JSON.stringify({
          application_id: Number(selectedAppId),
          rating: Number(rating),
          title: revTitle,
          pros: revPros,
          cons: revCons,
        }),
      });
      setRevMsg("Verified review published!");
      setRevTitle("");
      setRevPros("");
      setRevCons("");
      loadCompany();
    } catch (err: any) {
      setRevMsg(err.message);
    }
  };

  if (error) {
    return (
      <Layout breadcrumbs={[{ label: "Homepage", to: "/" }, { label: "Company Landing Page" }]}>
        <div className="mx-auto max-w-4xl px-4 py-12">
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-900">{error}</div>
        </div>
      </Layout>
    );
  }

  if (!company) {
    return (
      <Layout breadcrumbs={[{ label: "Homepage", to: "/" }, { label: "Company" }]}>
        <div className="mx-auto max-w-6xl px-4 py-12 text-sm text-[#525B6C]">Loading company landing page...</div>
      </Layout>
    );
  }

  return (
    <Layout
      breadcrumbs={[
        { label: "Homepage", to: "/" },
        { label: "Companies", to: "/companies" },
        { label: company.company_name },
      ]}
    >
      <SeoHead
        title={`${company.company_name} — Careers, Culture & Verified Reviews`}
        description={company.tagline || company.overview}
        canonicalPath={`/companies/${company.slug}`}
        jsonLd={{
          "@context": "https://schema.org",
          "@type": "Organization",
          name: company.company_name,
          url: company.website,
          description: company.overview,
        }}
      />

      {/* Brand Landing Hero */}
      <section className="border-b border-[#E4E0D8] bg-[#0B0F17] py-14 text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="max-w-2xl">
              <MembershipBadge tierSlug={company.membership_tier_slug} isVerified={company.is_verified} />
              <h1 className="font-display mt-3 text-4xl sm:text-5xl">{company.company_name}</h1>
              <p className="mt-2 text-base text-slate-300">{company.tagline}</p>
              <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <Building2 className="h-3.5 w-3.5 text-emerald-400" /> {company.industry} · {company.company_size}
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-emerald-400" /> {(company.office_locations || []).join(", ")}
                </span>
                {company.website && (
                  <a href={company.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-emerald-300 hover:underline">
                    <Globe className="h-3.5 w-3.5" /> Website
                  </a>
                )}
              </div>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/5 px-5 py-4 text-right">
              <p className="text-xs text-slate-400">Hiring Status</p>
              <p className="font-grotesk text-base font-bold text-emerald-300">{company.hiring_status}</p>
              {company.average_rating && (
                <p className="mt-1 inline-flex items-center gap-1 text-xs text-amber-300">
                  <Star className="h-3.5 w-3.5 fill-amber-300" /> {company.average_rating} / 5 Verified Rating
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-10 px-4 py-10 sm:px-6">
        {/* Overview + Culture + Benefits */}
        <div className="grid gap-6 md:grid-cols-3">
          <div className="editorial-card p-6 md:col-span-2">
            <h2 className="font-grotesk text-lg font-bold">About {company.company_name}</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#525B6C]">{company.overview}</p>
            <h3 className="font-grotesk mt-5 text-sm font-bold">Engineering &amp; Workplace Culture</h3>
            <p className="mt-1.5 text-sm text-[#525B6C]">{company.culture || "Transparent communication and structured growth."}</p>
          </div>
          <div className="editorial-card space-y-4 p-6">
            <div>
              <h3 className="font-grotesk text-sm font-bold">Hiring Departments</h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(company.hiring_departments || []).map((d: string) => (
                  <span key={d} className="rounded-md bg-[#F6F4EF] px-2.5 py-1 text-xs font-medium">{d}</span>
                ))}
              </div>
            </div>
            <div>
              <h3 className="font-grotesk text-sm font-bold">Employee Benefits</h3>
              <ul className="mt-2 space-y-1 text-xs text-[#525B6C]">
                {(company.benefits || []).map((b: string) => (
                  <li key={b}>• {b}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Hiring Process Timeline */}
        <section className="editorial-card p-6">
          <h2 className="font-grotesk text-lg font-bold">Transparent Hiring Process</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-4">
            {(company.hiring_process || []).map((step: string, idx: number) => (
              <div key={idx} className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-4">
                <span className="font-mono-code text-xs font-bold text-[#0F766E]">STEP 0{idx + 1}</span>
                <p className="font-grotesk mt-1 text-sm font-semibold text-[#12161F]">{step}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Open Positions */}
        <section>
          <h2 className="font-display text-3xl text-[#12161F]">Open Positions ({company.open_jobs?.length || 0})</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {(company.open_jobs || []).map((job: any) => (
              <Link key={job.id} to={`/jobs/${job.slug}`} className="editorial-card p-5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-grotesk text-base font-bold text-[#12161F]">{job.title}</h3>
                  <span className="font-mono-code text-xs font-bold text-[#0F766E]">
                    {formatLPA(job.salary_min_inr)} – {formatLPA(job.salary_max_inr)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#525B6C]">
                  {job.department} · {job.location} ({job.work_mode}) · Deposit ₹{job.deposit_amount_inr}
                </p>
              </Link>
            ))}
          </div>
        </section>

        {/* Verified Company Reviews */}
        <section className="grid gap-6 md:grid-cols-12">
          <div className="space-y-4 md:col-span-7">
            <h2 className="font-display text-3xl text-[#12161F]">Verified Interview &amp; Culture Reviews</h2>
            {(company.reviews || []).length === 0 ? (
              <p className="text-xs text-[#525B6C]">No verified reviews yet.</p>
            ) : (
              company.reviews.map((r: any) => (
                <div key={r.id} className="editorial-card p-5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 font-mono-code text-xs font-bold text-amber-600">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" /> {r.rating}/5
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                      Verified Stage: {r.verified_stage}
                    </span>
                  </div>
                  <h4 className="font-grotesk mt-2 text-sm font-bold">{r.title}</h4>
                  <p className="mt-1 text-xs text-[#525B6C]"><strong>Pros:</strong> {r.pros}</p>
                  {r.cons && <p className="mt-1 text-xs text-[#525B6C]"><strong>Cons:</strong> {r.cons}</p>}
                </div>
              ))
            )}
          </div>

          <div className="editorial-card h-fit p-6 md:col-span-5">
            <h3 className="font-grotesk text-base font-bold">Submit Verified Review</h3>
            <p className="mt-1 text-xs text-[#525B6C]">
              Only candidates who completed an interview round or onboarded at {company.company_name} can post a review.
            </p>
            {eligibleApps.length === 0 ? (
              <p className="mt-4 rounded-xl bg-[#F6F4EF] p-3 text-xs text-[#525B6C]">
                No eligible completed interview or onboarding applications found for your account at this company.
              </p>
            ) : (
              <form onSubmit={handleReviewSubmit} className="mt-4 space-y-3 text-xs">
                <select
                  required
                  value={selectedAppId}
                  onChange={(e) => setSelectedAppId(e.target.value)}
                  className="w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5"
                >
                  <option value="">Select verified application...</option>
                  {eligibleApps.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.job_title} ({a.status})
                    </option>
                  ))}
                </select>
                <select value={rating} onChange={(e) => setRating(e.target.value)} className="w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5">
                  <option value="5">5 - Exceptional</option>
                  <option value="4">4 - Strong</option>
                  <option value="3">3 - Balanced</option>
                  <option value="2">2 - Needs Work</option>
                  <option value="1">1 - Poor</option>
                </select>
                <input required value={revTitle} onChange={(e) => setRevTitle(e.target.value)} placeholder="Review headline" className="w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
                <textarea required rows={3} value={revPros} onChange={(e) => setRevPros(e.target.value)} placeholder="Pros / interview clarity" className="w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
                <textarea rows={2} value={revCons} onChange={(e) => setRevCons(e.target.value)} placeholder="Constructive feedback (optional)" className="w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
                {revMsg && <p className="font-semibold text-[#0F766E]">{revMsg}</p>}
                <button type="submit" className="w-full rounded-xl bg-[#0F766E] py-2.5 font-grotesk font-semibold text-white">
                  Publish Verified Review
                </button>
              </form>
            )}
          </div>
        </section>
      </div>
    </Layout>
  );
}
