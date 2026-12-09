import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Award, ExternalLink, FileUp, Github, Globe, Linkedin, Sparkles } from "lucide-react";
import { apiRequest, formatLPA } from "../api/client";
import { Layout } from "../components/Layout";
import { MembershipBadge } from "../components/PipelineStepper";
import { SeoHead } from "../components/SeoHead";
import { useAuth } from "../context/AuthContext";

export function CandidateProfilePage() {
  const { slug } = useParams();
  const { user, refreshUser } = useAuth();
  const [profile, setProfile] = useState<any>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);

  // Editable resume fields
  const [headline, setHeadline] = useState("");
  const [summary, setSummary] = useState("");
  const [skillsText, setSkillsText] = useState("");
  const [certsText, setCertsText] = useState("");
  const [languagesText, setLanguagesText] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [githubUrl, setGithubUrl] = useState("");
  const [portfolioUrl, setPortfolioUrl] = useState("");
  const [discoverable, setDiscoverable] = useState(true);
  const [evidenceText, setEvidenceText] = useState("");
  const [openJobs, setOpenJobs] = useState<any[]>([]);
  const [skillGapJobId, setSkillGapJobId] = useState("");
  const [skillGapResult, setSkillGapResult] = useState<any>(null);
  const [interviewPractice, setInterviewPractice] = useState<any>(null);
  const [versionName, setVersionName] = useState("");
  const [aiResult, setAiResult] = useState<any>(null);
  const [statusMsg, setStatusMsg] = useState("");

  const isOwnResume = !slug || (user?.candidate_profile?.slug === slug);

  const loadProfile = () => {
    const endpoint = slug ? `/profiles/candidates/${slug}` : "/profiles/candidate/me";
    apiRequest(endpoint)
      .then((data) => {
        setProfile(data);
        setHeadline(data.headline || "");
        setSummary(data.summary || "");
        setSkillsText((data.skills || []).join(", "));
        setCertsText((data.certifications || []).join(", "));
        setLanguagesText((data.languages || []).join(", "));
        setLinkedinUrl(data.linkedin_url || "");
        setGithubUrl(data.github_url || "");
        setPortfolioUrl(data.portfolio_url || "");
        setDiscoverable(data.discoverable !== false);
        setEvidenceText(data.verification_evidence || "");
      })
      .catch((e: Error) => setError(e.message));
  };

  useEffect(() => {
    loadProfile();
    if (user?.role === "candidate") {
      apiRequest<{ items: any[] }>("/directories/jobs").then((r) => setOpenJobs(r.items || [])).catch(() => {});
    }
  }, [slug]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg("");
    const updated = await apiRequest("/profiles/candidate/me", {
      method: "PUT",
      body: JSON.stringify({
        headline,
        summary,
        skills: skillsText.split(",").map((s) => s.trim()).filter(Boolean),
        certifications: certsText.split(",").map((s) => s.trim()).filter(Boolean),
        languages: languagesText.split(",").map((s) => s.trim()).filter(Boolean),
        linkedin_url: linkedinUrl,
        github_url: githubUrl,
        portfolio_url: portfolioUrl,
        discoverable,
      }),
    });
    setProfile(updated);
    setEditing(false);
    setStatusMsg("Online resume updated!");
    refreshUser();
  };

  const handleRequestVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg("");
    try {
      await apiRequest("/profiles/candidate/request-verification", {
        method: "POST",
        body: JSON.stringify({ evidence: evidenceText }),
      });
      setStatusMsg("Verification evidence submitted for Admin review (₹0, never sold).");
      loadProfile();
      refreshUser();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const handleSkillGap = async () => {
    if (!skillGapJobId) return;
    setStatusMsg("");
    try {
      const res = await apiRequest(`/ai/skill-gap/${skillGapJobId}`, { method: "POST" });
      setSkillGapResult(res);
      refreshUser();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const handleInterviewPractice = async () => {
    setStatusMsg("");
    try {
      const res = await apiRequest("/ai/interview-practice", {
        method: "POST",
        body: JSON.stringify({ target_role: headline }),
      });
      setInterviewPractice(res);
      refreshUser();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const handleSaveResumeVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!versionName.trim()) return;
    setStatusMsg("");
    try {
      await apiRequest("/profiles/candidate/resume-versions", {
        method: "POST",
        body: JSON.stringify({
          name: versionName,
          headline,
          summary,
          skills: skillsText.split(",").map((s) => s.trim()).filter(Boolean),
        }),
      });
      setVersionName("");
      setStatusMsg("Saved tailored resume version!");
      loadProfile();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const handleUploadResume = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    const res = await apiRequest<{ url: string; completion_score: number }>("/profiles/candidate/resume", {
      method: "POST",
      body: fd,
    });
    setStatusMsg(`Resume uploaded! Completion: ${res.completion_score}%`);
    loadProfile();
  };

  const handleAiEnhance = async () => {
    setStatusMsg("");
    try {
      const res = await apiRequest("/ai/resume-enhance", {
        method: "POST",
        body: JSON.stringify({ target_role: headline }),
      });
      setAiResult(res);
      refreshUser();
    } catch (e: any) {
      setStatusMsg(e.message);
    }
  };

  if (error) {
    return (
      <Layout breadcrumbs={[{ label: "Homepage", to: "/" }, { label: "Candidate Resume" }]}>
        <div className="mx-auto max-w-4xl px-4 py-12">
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-900">{error}</div>
        </div>
      </Layout>
    );
  }

  if (!profile) {
    return (
      <Layout breadcrumbs={[{ label: "Homepage", to: "/" }, { label: "Resume Profile" }]}>
        <div className="mx-auto max-w-5xl px-4 py-12 text-sm text-[#525B6C]">Loading resume profile...</div>
      </Layout>
    );
  }

  return (
    <Layout
      breadcrumbs={[
        { label: "Homepage", to: "/" },
        ...(user?.role === "recruiter" ? [{ label: "Candidate Directory", to: "/candidates" }] : [{ label: "Dashboard", to: "/dashboard" }]),
        { label: profile.full_name },
      ]}
    >
      <SeoHead
        title={`${profile.full_name} — Verified Online Resume`}
        description={profile.headline}
        canonicalPath={`/candidates/${profile.slug}`}
        jsonLd={{
          "@context": "https://schema.org",
          "@type": "Person",
          name: profile.full_name,
          jobTitle: profile.headline,
          url: profile.portfolio_url || profile.github_url,
        }}
      />

      <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
        {/* Online Resume Sheet Header */}
        <div className="editorial-card overflow-hidden">
          <div className="bg-[#0B0F17] p-8 text-white">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <MembershipBadge tierSlug={profile.membership_tier_slug} isVerified={profile.is_verified} />
                <h1 className="font-display mt-3 text-4xl">{profile.full_name}</h1>
                <p className="mt-1 text-base text-slate-300">{profile.headline}</p>
                <p className="mt-2 text-xs text-slate-400">
                  {profile.location} · {profile.experience_years} yrs ({profile.experience_level}) · Expected{" "}
                  {formatLPA(profile.expected_salary_inr)} · Availability: {profile.availability} (
                  {profile.notice_period_days}d notice)
                </p>
              </div>
              <div className="text-right">
                <span className="font-mono-code text-xs text-emerald-300">
                  Resume Completion {profile.completion_score}%
                </span>
                <div className="mt-3 flex flex-wrap justify-end gap-2">
                  {profile.linkedin_url && (
                    <a href={profile.linkedin_url} target="_blank" rel="noreferrer" className="rounded-lg border border-white/20 p-2 hover:bg-white/10">
                      <Linkedin className="h-4 w-4" />
                    </a>
                  )}
                  {profile.github_url && (
                    <a href={profile.github_url} target="_blank" rel="noreferrer" className="rounded-lg border border-white/20 p-2 hover:bg-white/10">
                      <Github className="h-4 w-4" />
                    </a>
                  )}
                  {profile.portfolio_url && (
                    <a href={profile.portfolio_url} target="_blank" rel="noreferrer" className="rounded-lg border border-white/20 p-2 hover:bg-white/10">
                      <Globe className="h-4 w-4" />
                    </a>
                  )}
                </div>
              </div>
            </div>

            {isOwnResume && user?.role === "candidate" && (
              <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-white/15 pt-4 text-xs">
                <button
                  onClick={() => setEditing(!editing)}
                  className="rounded-xl bg-white px-4 py-2 font-grotesk font-semibold text-[#12161F]"
                >
                  {editing ? "Cancel Editing" : "Edit Resume Fields"}
                </button>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/25 px-4 py-2 font-semibold text-white hover:bg-white/10">
                  <FileUp className="h-3.5 w-3.5" /> Upload Resume PDF/Doc
                  <input type="file" className="hidden" onChange={handleUploadResume} />
                </label>
                <button
                  onClick={handleAiEnhance}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F766E] px-4 py-2 font-grotesk font-semibold text-white"
                >
                  <Sparkles className="h-3.5 w-3.5" /> AI Resume Review (Cost: 1 Credit)
                </button>
                <button
                  onClick={handleInterviewPractice}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 px-4 py-2 font-grotesk font-semibold text-white hover:bg-white/10"
                >
                  Interview Practice (Cost: 2 Credits)
                </button>
              </div>
            )}
          </div>

          {isOwnResume && user?.role === "candidate" && (
            <div className="grid gap-4 border-b border-[#E4E0D8] bg-[#F6F4EF] p-6 text-xs md:grid-cols-2">
              <form onSubmit={handleRequestVerification} className="space-y-2 rounded-xl border border-[#E4E0D8] bg-white p-4">
                <div className="flex items-center justify-between">
                  <p className="font-grotesk text-sm font-bold">Admin Verification (₹0 · Not Sold)</p>
                  <span className="font-mono-code rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase">
                    {profile.verification_status || "unverified"}
                  </span>
                </div>
                <p className="text-[#525B6C]">Submit degree, work proof, or GitHub/LinkedIn evidence for an admin to review.</p>
                <div className="flex gap-2">
                  <input
                    required
                    minLength={10}
                    value={evidenceText}
                    onChange={(e) => setEvidenceText(e.target.value)}
                    placeholder="Paste portfolio/credential links or evidence summary..."
                    className="flex-1 rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2"
                  />
                  <button type="submit" className="rounded-lg bg-[#0B0F17] px-3 py-2 font-semibold text-white">
                    Submit
                  </button>
                </div>
              </form>

              <div className="space-y-2 rounded-xl border border-[#E4E0D8] bg-white p-4">
                <p className="font-grotesk text-sm font-bold">Skill-Gap Analysis vs Chosen Job (Cost: 1 Credit)</p>
                <div className="flex gap-2">
                  <select
                    value={skillGapJobId}
                    onChange={(e) => setSkillGapJobId(e.target.value)}
                    className="flex-1 rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2"
                  >
                    <option value="">Choose an open job...</option>
                    {openJobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.title} ({j.company.company_name})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleSkillGap}
                    disabled={!skillGapJobId}
                    className="rounded-lg bg-[#0F766E] px-3 py-2 font-semibold text-white disabled:opacity-50"
                  >
                    Analyze (1 Cr)
                  </button>
                </div>
                <label className="flex items-center gap-2 pt-1 text-[11px] text-[#525B6C]">
                  <input
                    type="checkbox"
                    checked={discoverable}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setDiscoverable(next);
                      apiRequest("/profiles/candidate/me", {
                        method: "PUT",
                        body: JSON.stringify({ discoverable: next }),
                      }).then(setProfile);
                    }}
                  />
                  Opt-in to Employer Candidate Directory discovery
                </label>
              </div>
            </div>
          )}

          {skillGapResult && (
            <div className="border-b border-[#E4E0D8] bg-emerald-50/70 p-6 text-xs">
              <p className="font-grotesk text-sm font-bold text-[#12161F]">
                Skill-Gap Analysis: {skillGapResult.job_title} ({skillGapResult.fit_score}% job-criteria fit)
              </p>
              <p className="mt-1 text-[#525B6C]">
                Matched: {skillGapResult.matched_skills.join(", ") || "None"} · Missing:{" "}
                {skillGapResult.missing_skills.join(", ") || "None"}
              </p>
              <ul className="mt-2 list-disc pl-5 text-[#12161F]">
                {skillGapResult.action_plan.map((step: string, i: number) => (
                  <li key={i}>{step}</li>
                ))}
              </ul>
            </div>
          )}

          {interviewPractice && (
            <div className="border-b border-[#E4E0D8] bg-slate-50 p-6 text-xs">
              <p className="font-grotesk text-sm font-bold">Interview Practice Prompts ({interviewPractice.target_role})</p>
              <div className="mt-2 space-y-2">
                {interviewPractice.questions.map((q: any, i: number) => (
                  <div key={i} className="rounded-lg border border-[#E4E0D8] bg-white p-3">
                    <span className="font-mono-code text-[10px] font-bold text-[#0F766E]">{q.round}</span>
                    <p className="font-semibold text-[#12161F]">{q.question}</p>
                    <p className="text-[#525B6C]">Focus: {q.focus}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {isOwnResume && profile.membership_tier_slug === "elite-candidate" && (
            <div className="border-b border-[#E4E0D8] bg-white p-6 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-grotesk text-sm font-bold">Multiple Resume Versions (Elite Tool · {(profile.resume_versions || []).length})</p>
                <form onSubmit={handleSaveResumeVersion} className="flex gap-2">
                  <input
                    value={versionName}
                    onChange={(e) => setVersionName(e.target.value)}
                    placeholder="Version label (e.g. AI Backend)"
                    className="rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-1.5"
                  />
                  <button type="submit" className="rounded-lg bg-[#0B0F17] px-3 py-1.5 font-semibold text-white">
                    Save Snapshot
                  </button>
                </form>
              </div>
              {(profile.resume_versions || []).length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {profile.resume_versions.map((v: any) => (
                    <span key={v.id} className="rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-1 font-semibold">
                      {v.name} ({(v.skills || []).slice(0, 3).join(", ")})
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {statusMsg && (
            <div className="border-b border-emerald-200 bg-emerald-50 px-8 py-3 text-xs font-semibold text-emerald-900">
              {statusMsg}
            </div>
          )}

          {aiResult && (
            <div className="border-b border-[#E4E0D8] bg-amber-50/70 p-6 text-xs">
              <div className="flex items-center justify-between">
                <p className="font-grotesk text-sm font-bold text-[#12161F]">AI Resume Suggestions</p>
                <button
                  onClick={() => {
                    setSummary(aiResult.improved_summary);
                    setEditing(true);
                  }}
                  className="rounded-lg bg-[#0F766E] px-3 py-1 font-semibold text-white"
                >
                  Apply Summary to Editor
                </button>
              </div>
              <p className="mt-2 text-[#12161F]">{aiResult.improved_summary}</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[#525B6C]">
                {aiResult.highlighted_bullets?.map((b: string, i: number) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </div>
          )}

          {editing ? (
            <form onSubmit={handleSaveProfile} className="grid gap-4 p-8 text-xs sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="font-semibold">Professional Headline</label>
                <input value={headline} onChange={(e) => setHeadline(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold">Executive Summary</label>
                <textarea rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
              </div>
              <div>
                <label className="font-semibold">Skills (comma-separated)</label>
                <input value={skillsText} onChange={(e) => setSkillsText(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
              </div>
              <div>
                <label className="font-semibold">Certifications (comma-separated)</label>
                <input value={certsText} onChange={(e) => setCertsText(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
              </div>
              <div>
                <label className="font-semibold">Languages</label>
                <input value={languagesText} onChange={(e) => setLanguagesText(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
              </div>
              <div>
                <label className="font-semibold">LinkedIn URL</label>
                <input value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
              </div>
              <div>
                <label className="font-semibold">GitHub URL</label>
                <input value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
              </div>
              <div>
                <label className="font-semibold">Portfolio URL</label>
                <input value={portfolioUrl} onChange={(e) => setPortfolioUrl(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
              </div>
              <div className="sm:col-span-2">
                <button type="submit" className="rounded-xl bg-[#0F766E] px-6 py-2.5 font-grotesk font-semibold text-white">
                  Save Online Resume
                </button>
              </div>
            </form>
          ) : (
            <div className="grid gap-8 p-8 md:grid-cols-3">
              <div className="space-y-6 md:col-span-2">
                <div>
                  <h2 className="font-grotesk text-sm font-bold uppercase tracking-wider text-[#525B6C]">Summary</h2>
                  <p className="mt-2 text-sm leading-relaxed text-[#12161F]">{profile.summary || "No summary added yet."}</p>
                </div>

                <div>
                  <h2 className="font-grotesk text-sm font-bold uppercase tracking-wider text-[#525B6C]">Work History</h2>
                  <div className="mt-2 space-y-3">
                    {(profile.work_history || []).map((w: any, i: number) => (
                      <div key={i} className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-3.5">
                        <p className="font-grotesk text-sm font-bold">{w.role}</p>
                        <p className="text-xs text-[#525B6C]">{w.company} · {w.duration}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h2 className="font-grotesk text-sm font-bold uppercase tracking-wider text-[#525B6C]">Project Portfolio</h2>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    {(profile.projects || []).map((p: any, i: number) => (
                      <div key={i} className="rounded-xl border border-[#E4E0D8] p-4">
                        <h4 className="font-grotesk text-sm font-bold">{p.title}</h4>
                        <p className="mt-1 text-xs text-[#525B6C]">{p.description}</p>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {(p.technologies || []).map((t: string) => (
                            <span key={t} className="rounded bg-[#F6F4EF] px-2 py-0.5 text-[10px] font-medium">{t}</span>
                          ))}
                        </div>
                        {p.github_url && (
                          <a href={p.github_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F766E]">
                            Repository <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-6">
                <div>
                  <h2 className="font-grotesk text-sm font-bold uppercase tracking-wider text-[#525B6C]">Skills</h2>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(profile.skills || []).map((s: string) => (
                      <span key={s} className="rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-1 text-xs font-semibold">
                        {s}
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <h2 className="font-grotesk text-sm font-bold uppercase tracking-wider text-[#525B6C]">Education</h2>
                  <p className="mt-1 text-xs text-[#12161F]">{profile.education}</p>
                </div>

                <div>
                  <h2 className="font-grotesk text-sm font-bold uppercase tracking-wider text-[#525B6C]">Certifications</h2>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#12161F]">
                    {(profile.certifications || []).map((c: string) => (
                      <li key={c} className="flex items-center gap-1.5">
                        <Award className="h-3.5 w-3.5 text-[#C27803]" /> {c}
                      </li>
                    ))}
                  </ul>
                </div>

                {profile.resume_url && (
                  <a
                    href={profile.resume_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#12161F] py-2.5 text-xs font-semibold hover:bg-[#0B0F17] hover:text-white"
                  >
                    Download Uploaded Resume
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
