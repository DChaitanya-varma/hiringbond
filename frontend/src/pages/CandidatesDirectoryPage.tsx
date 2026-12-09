import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Filter, Lock, UserCheck } from "lucide-react";
import { apiRequest, formatLPA } from "../api/client";
import { Layout } from "../components/Layout";
import { MembershipBadge } from "../components/PipelineStepper";
import { SeoHead } from "../components/SeoHead";
import { useAuth } from "../context/AuthContext";
import type { CandidateCard } from "../types";

export function CandidatesDirectoryPage() {
  const { user } = useAuth();
  const [keyword, setKeyword] = useState("");
  const [skill, setSkill] = useState("");
  const [experienceLevel, setExperienceLevel] = useState("");
  const [education, setEducation] = useState("");
  const [certification, setCertification] = useState("");
  const [location, setLocation] = useState("");
  const [availability, setAvailability] = useState("");
  const [verifiedOnly, setVerifiedOnly] = useState(false);

  const [candidates, setCandidates] = useState<CandidateCard[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      setError("");
      apiRequest<{ total: number; items: CandidateCard[] }>("/directories/candidates", {
        query: {
          keyword,
          skill,
          experience_level: experienceLevel,
          education,
          certification,
          location,
          availability,
          verified_only: verifiedOnly || undefined,
        },
      })
        .then((res) => {
          if (!cancelled) setCandidates(res.items);
        })
        .catch((err: Error) => {
          if (!cancelled) setError(err.message);
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [user, keyword, skill, experienceLevel, education, certification, location, availability, verifiedOnly]);

  return (
    <Layout breadcrumbs={[{ label: "Homepage", to: "/" }, { label: "Candidate Search Directory" }]}>
      <SeoHead
        title="Candidate Talent Directory"
        description="Search verified candidates filtered by skills, experience, education, certifications, availability, notice period, and membership tier."
        canonicalPath="/candidates"
      />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <h1 className="font-display text-3xl text-[#12161F]">Candidate Search Directory</h1>
        <p className="mt-1 text-xs text-[#525B6C]">
          Verified talent ranked by membership tier, profile completeness, and credentials.
        </p>

        {!user || (user.role !== "recruiter" && user.role !== "admin") || error ? (
          <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-900">
            <Lock className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-grotesk font-bold">Recruiter / Admin Access Only</p>
              <p className="mt-1 text-xs">
                {error || "Sign in with a Company / Recruiter account to search the Candidate Directory."}
              </p>
            </div>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 lg:grid-cols-12">
            <aside className="editorial-card h-fit space-y-3 p-5 text-xs lg:col-span-3">
              <div className="flex items-center gap-1.5 font-grotesk text-sm font-bold">
                <Filter className="h-4 w-4 text-[#0F766E]" /> Candidate Filters
              </div>
              <div>
                <label className="font-semibold">Keyword</label>
                <input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Name or headline" className="mt-1 w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2" />
              </div>
              <div>
                <label className="font-semibold">Skill</label>
                <input value={skill} onChange={(e) => setSkill(e.target.value)} placeholder="Python, React..." className="mt-1 w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2" />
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
                <label className="font-semibold">Education</label>
                <input value={education} onChange={(e) => setEducation(e.target.value)} placeholder="B.Tech, MBA..." className="mt-1 w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2" />
              </div>
              <div>
                <label className="font-semibold">Certification</label>
                <input value={certification} onChange={(e) => setCertification(e.target.value)} placeholder="AWS, Google..." className="mt-1 w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2" />
              </div>
              <div>
                <label className="font-semibold">Location</label>
                <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Bengaluru, Pune..." className="mt-1 w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2" />
              </div>
              <div>
                <label className="font-semibold">Availability</label>
                <select value={availability} onChange={(e) => setAvailability(e.target.value)} className="mt-1 w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2">
                  <option value="">Any</option>
                  <option>Immediate</option>
                  <option>15 Days</option>
                  <option>30 Days</option>
                </select>
              </div>
              <label className="flex items-center gap-2 pt-1 font-semibold">
                <input type="checkbox" checked={verifiedOnly} onChange={(e) => setVerifiedOnly(e.target.checked)} />
                Admin Verified Candidates Only
              </label>
            </aside>

            <div className="grid gap-4 md:grid-cols-2 lg:col-span-9">
              {candidates.map((c) => (
                <div key={c.id} className="editorial-card flex flex-col justify-between p-6">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-[#0F766E]">
                          <UserCheck className="h-5 w-5" />
                        </div>
                        <div>
                          <h2 className="font-grotesk text-base font-bold text-[#12161F]">{c.full_name}</h2>
                          <p className="text-xs text-[#525B6C]">{c.headline}</p>
                        </div>
                      </div>
                      <MembershipBadge tierSlug={c.membership_tier_slug} isVerified={c.is_verified} />
                    </div>
                    <p className="mt-3 text-xs text-[#525B6C]">
                      {c.education} · {c.experience_years}y ({c.experience_level}) · {c.location}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {c.skills.map((s) => (
                        <span key={s} className="rounded-md bg-[#F6F4EF] px-2 py-0.5 text-[11px] font-medium">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-[#E4E0D8] pt-3 text-xs">
                    <span className="font-mono-code font-semibold text-[#12161F] tabular-nums">
                      Expected {formatLPA(c.expected_salary_inr)} · {c.availability}
                    </span>
                    <Link to={`/candidates/${c.slug}`} className="font-semibold text-[#0F766E] hover:underline">
                      View Resume Profile →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
