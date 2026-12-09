import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Award, ExternalLink, FileUp, Github, Globe, Linkedin, Sparkles } from "lucide-react";
import { apiRequest, formatLPA, resolveAssetUrl } from "../api/client";
import { Layout } from "../components/Layout";
import { MembershipBadge } from "../components/PipelineStepper";
import { SeoHead } from "../components/SeoHead";
import { useAuth } from "../context/AuthContext";

export function CandidateProfilePage() {
  const { slug } = useParams();
  const [searchParams] = useSearchParams();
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
  const [educationText, setEducationText] = useState("");
  const [expYearsText, setExpYearsText] = useState("0");
  const [locationText, setLocationText] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [githubUrl, setGithubUrl] = useState("");
  const [portfolioUrl, setPortfolioUrl] = useState("");
  const [discoverable, setDiscoverable] = useState(true);
  const [externalAiConsent, setExternalAiConsent] = useState(false);
  const [activeProviderLabel, setActiveProviderLabel] = useState("Local Smart Engine");
  const [extractedPreview, setExtractedPreview] = useState<any>(null);
  const [evidenceText, setEvidenceText] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpBusy, setOtpBusy] = useState(false);
  const [openJobs, setOpenJobs] = useState<any[]>([]);
  const [skillGapJobId, setSkillGapJobId] = useState("");
  const [skillGapResult, setSkillGapResult] = useState<any>(null);
  const [interviewPractice, setInterviewPractice] = useState<any>(null);
  const [versionName, setVersionName] = useState("");
  const [aiResult, setAiResult] = useState<any>(null);
  const [providerRouting, setProviderRouting] = useState<Record<string, string>>({});
  const [eliteJobId, setEliteJobId] = useState("");
  const [eliteRound, setEliteRound] = useState<"Technical Interview" | "HR Interview">("Technical Interview");
  const [elitePrep, setElitePrep] = useState<any>(null);
  const [elitePrepLoading, setElitePrepLoading] = useState(false);
  const [eliteAnswers, setEliteAnswers] = useState<Record<number, string>>({});
  const [eliteEvals, setEliteEvals] = useState<Record<number, any>>({});
  const [eliteEvalLoading, setEliteEvalLoading] = useState<number | null>(null);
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
        setEducationText(data.education || "");
        setExpYearsText(String(data.experience_years ?? 0));
        setLocationText(data.location || "");
        setLinkedinUrl(data.linkedin_url || "");
        setGithubUrl(data.github_url || "");
        setPortfolioUrl(data.portfolio_url || "");
        setDiscoverable(data.discoverable !== false);
        setExternalAiConsent(Boolean(data.ai_consent));
        setEvidenceText(data.verification_evidence || "");
        if (user?.role === "recruiter" && data.id) {
          const appIdParam = searchParams.get("application_id");
          const reviewEndpoint = appIdParam
            ? `/applications/${appIdParam}/mark-reviewed`
            : `/applications/candidate/${data.id}/mark-reviewed`;
          apiRequest<any>(reviewEndpoint, { method: "POST" })
            .then((res) => {
              if (res?.updated || (res?.updated_count ?? 0) > 0) {
                setStatusMsg(
                  "Under Review automatically completed while inspecting this candidate's resume, projects, and skills."
                );
              }
            })
            .catch(() => {});
        }
      })
      .catch((e: Error) => setError(e.message));
  };

  useEffect(() => {
    loadProfile();
    if (user?.role === "candidate") {
      apiRequest<{ items: any[] }>("/directories/jobs").then((r) => setOpenJobs(r.items || [])).catch(() => {});
      apiRequest<{ active_provider: string; routing?: Record<string, string> }>("/ai/provider-info")
        .then((r) => {
          setActiveProviderLabel(r.active_provider);
          if (r.routing) setProviderRouting(r.routing);
        })
        .catch(() => {});
    }
  }, [slug]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg("");
    const expNum = Number(expYearsText) || 0;
    const updated = await apiRequest("/profiles/candidate/me", {
      method: "PUT",
      body: JSON.stringify({
        headline,
        summary,
        education: educationText,
        experience_years: expNum,
        experience_level: expNum < 1.5 ? "Fresher" : expNum < 4.5 ? "Mid-Level" : "Senior",
        location: locationText,
        skills: skillsText.split(",").map((s) => s.trim()).filter(Boolean),
        certifications: certsText.split(",").map((s) => s.trim()).filter(Boolean),
        languages: languagesText.split(",").map((s) => s.trim()).filter(Boolean),
        linkedin_url: linkedinUrl,
        github_url: githubUrl,
        portfolio_url: portfolioUrl,
        discoverable,
        ai_consent: externalAiConsent,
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

  const handleSendEmailOtp = async () => {
    setStatusMsg("");
    setOtpBusy(true);
    try {
      const res = await apiRequest<{ message: string }>("/profiles/candidate/send-verification-otp", {
        method: "POST",
      });
      setOtpSent(true);
      setStatusMsg(res.message);
    } catch (err: any) {
      setStatusMsg(err.message);
    } finally {
      setOtpBusy(false);
    }
  };

  const handleVerifyEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (otpCode.trim().length < 6) {
      setStatusMsg("Enter the 6-digit OTP sent to your email.");
      return;
    }
    setStatusMsg("");
    setOtpBusy(true);
    try {
      const res = await apiRequest<any>("/profiles/candidate/verify-email-otp", {
        method: "POST",
        body: JSON.stringify({ code: otpCode.trim() }),
      });
      setOtpCode("");
      setOtpSent(false);
      setStatusMsg(
        res.upgraded_to_verified
          ? "Email verified! Your Free Candidate account is now a Verified Candidate."
          : "Email OTP verified! Verified badge is now active on your profile."
      );
      loadProfile();
      refreshUser();
    } catch (err: any) {
      setStatusMsg(err.message);
    } finally {
      setOtpBusy(false);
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

  const handleElitePrep = async () => {
    if (!eliteJobId) return;
    setStatusMsg("");
    setElitePrepLoading(true);
    try {
      const res = await apiRequest("/ai/elite-interview/prep", {
        method: "POST",
        body: JSON.stringify({
          job_id: Number(eliteJobId),
          round_type: eliteRound,
          external_ai_consent: externalAiConsent,
        }),
      });
      setElitePrep(res);
      setEliteAnswers({});
      setEliteEvals({});
      refreshUser();
    } catch (err: any) {
      setStatusMsg(err.message);
    } finally {
      setElitePrepLoading(false);
    }
  };

  const handleEliteAnswerEval = async (idx: number, question: string) => {
    const answer = (eliteAnswers[idx] || "").trim();
    if (!eliteJobId || answer.length < 15) {
      setStatusMsg("Write at least 15 characters in your practice answer before requesting AI evaluation.");
      return;
    }
    setStatusMsg("");
    setEliteEvalLoading(idx);
    try {
      const res = await apiRequest("/ai/elite-interview/answer", {
        method: "POST",
        body: JSON.stringify({
          job_id: Number(eliteJobId),
          round_type: eliteRound,
          question,
          candidate_answer: answer,
          external_ai_consent: externalAiConsent,
        }),
      });
      setEliteEvals((prev) => ({ ...prev, [idx]: res }));
      refreshUser();
    } catch (err: any) {
      setStatusMsg(err.message);
    } finally {
      setEliteEvalLoading(null);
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

  const handleUploadResumeVersion = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMsg("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const query = versionName.trim() ? `?label=${encodeURIComponent(versionName.trim())}` : "";
      const res = await apiRequest<any>(`/profiles/candidate/resume-versions/upload${query}`, {
        method: "POST",
        body: fd,
      });
      setVersionName("");
      setStatusMsg(
        `Added resume version "${res.added_version?.name}" (auto-detected role from ${file.name}).`
      );
      loadProfile();
    } catch (err: any) {
      setStatusMsg(err.message);
    } finally {
      e.target.value = "";
    }
  };

  const handleDeleteResumeVersion = async (versionId: number) => {
    setStatusMsg("");
    try {
      await apiRequest(`/profiles/candidate/resume-versions/${versionId}`, { method: "DELETE" });
      loadProfile();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const handleUploadResume = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMsg("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiRequest<any>("/profiles/candidate/resume-parse", {
        method: "POST",
        body: fd,
      });
      setExtractedPreview(res.extracted_fields);
      setStatusMsg(
        `Resume uploaded & fields extracted! Review the extracted fields below and click "Confirm & Apply to Profile" to save.`
      );
      loadProfile();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const handleConfirmExtractedFields = async () => {
    if (!extractedPreview) return;
    const f = extractedPreview;
    const updated = await apiRequest("/profiles/candidate/me", {
      method: "PUT",
      body: JSON.stringify({
        headline: f.headline || profile.headline,
        summary: f.summary || profile.summary,
        education: f.education || profile.education,
        education_level: f.education_level || profile.education_level,
        experience_years: f.experience_years ?? profile.experience_years,
        experience_level: f.experience_level || profile.experience_level,
        location: f.location || profile.location,
        skills: f.skills?.length ? f.skills : profile.skills,
        certifications: f.certifications?.length ? f.certifications : profile.certifications,
        linkedin_url: f.linkedin_url || profile.linkedin_url,
        github_url: f.github_url || profile.github_url,
        portfolio_url: f.portfolio_url || profile.portfolio_url,
        projects: f.projects?.length ? f.projects : profile.projects,
        photo_url: f.photo_url || profile.photo_url,
      }),
    });
    setProfile(updated);
    setExtractedPreview(null);
    setStatusMsg("Extracted resume fields saved & synced to your Candidate Profile and Dashboard!");
    refreshUser();
  };

  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    const res = await apiRequest<{ photo_url: string }>("/profiles/candidate/photo", {
      method: "POST",
      body: fd,
    });
    setStatusMsg(`Optional profile photo updated (${res.photo_url}).`);
    loadProfile();
  };

  const handleAiEnhance = async () => {
    setStatusMsg("");
    try {
      const res = await apiRequest("/ai/resume-enhance", {
        method: "POST",
        body: JSON.stringify({ target_role: headline, external_ai_consent: externalAiConsent }),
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
              <div className="flex items-start gap-4">
                {profile.photo_url && (
                  <img
                    src={resolveAssetUrl(profile.photo_url)}
                    alt={profile.full_name}
                    className="h-16 w-16 rounded-2xl border border-white/20 object-cover"
                  />
                )}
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
                  <FileUp className="h-3.5 w-3.5" /> Upload &amp; Parse Resume (PDF/DOCX)
                  <input type="file" accept=".pdf,.docx,.txt" className="hidden" onChange={handleUploadResume} />
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/25 px-4 py-2 font-semibold text-white hover:bg-white/10">
                  Optional Photo
                  <input type="file" accept=".png,.jpg,.jpeg,.webp" className="hidden" onChange={handleUploadPhoto} />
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
                <label className="flex w-full items-center gap-2 pt-1 text-[11px] text-slate-300">
                  <input
                    type="checkbox"
                    checked={externalAiConsent}
                    onChange={(e) => setExternalAiConsent(e.target.checked)}
                  />
                  Consent to external AI processing (Resume/Answer Coaching: {providerRouting.candidate_review || activeProviderLabel} · Elite JD Prep: {providerRouting.elite_interview_prep || "OpenAI"}; otherwise runs locally on-device).
                </label>
              </div>
            )}
          </div>

          {extractedPreview && (
            <div className="border-b border-emerald-200 bg-emerald-50/70 p-6 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-grotesk text-sm font-bold text-[#12161F]">
                    Review Extracted Resume Fields (Pending Confirmation)
                  </h3>
                  <p className="text-[#525B6C]">Verify or edit fields before applying them to your Candidate Profile &amp; Dashboard.</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setExtractedPreview(null)}
                    className="rounded-lg border border-[#E4E0D8] bg-white px-3 py-1.5 font-semibold"
                  >
                    Discard
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmExtractedFields}
                    className="rounded-lg bg-[#0F766E] px-4 py-1.5 font-semibold text-white"
                  >
                    Confirm &amp; Apply to Profile
                  </button>
                </div>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <input
                  value={extractedPreview.headline || ""}
                  onChange={(e) => setExtractedPreview({ ...extractedPreview, headline: e.target.value })}
                  placeholder="Headline"
                  className="rounded-lg border border-[#E4E0D8] bg-white p-2"
                />
                <input
                  value={extractedPreview.education || ""}
                  onChange={(e) => setExtractedPreview({ ...extractedPreview, education: e.target.value })}
                  placeholder="Education"
                  className="rounded-lg border border-[#E4E0D8] bg-white p-2"
                />
                <input
                  value={(extractedPreview.skills || []).join(", ")}
                  onChange={(e) =>
                    setExtractedPreview({
                      ...extractedPreview,
                      skills: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                    })
                  }
                  placeholder="Skills"
                  className="rounded-lg border border-[#E4E0D8] bg-white p-2 sm:col-span-2"
                />
                <textarea
                  rows={2}
                  value={extractedPreview.summary || ""}
                  onChange={(e) => setExtractedPreview({ ...extractedPreview, summary: e.target.value })}
                  placeholder="Summary"
                  className="rounded-lg border border-[#E4E0D8] bg-white p-2 sm:col-span-2"
                />
              </div>
            </div>
          )}

          {isOwnResume && user?.role === "candidate" && (
            <div className="grid gap-4 border-b border-[#E4E0D8] bg-[#F6F4EF] p-6 text-xs md:grid-cols-2">
              <div className="min-w-0 space-y-3 rounded-xl border border-[#E4E0D8] bg-white p-4">
                <div className="flex items-center justify-between">
                  <p className="font-grotesk text-sm font-bold">Candidate Verification (₹0 · Free → Verified)</p>
                  <span className="font-mono-code rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase">
                    {profile.verification_status || "unverified"}
                  </span>
                </div>

                {!profile.is_verified ? (
                  <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-[#12161F]">Instant Email OTP Verification</p>
                      <button
                        type="button"
                        disabled={otpBusy}
                        onClick={handleSendEmailOtp}
                        className="rounded-lg bg-[#0F766E] px-3 py-1.5 font-semibold text-white hover:bg-[#0D5F59] disabled:opacity-50"
                      >
                        {otpBusy ? "Sending..." : otpSent ? "Resend Email OTP" : "Send 6-Digit Email OTP"}
                      </button>
                    </div>
                    <p className="text-[11px] text-[#525B6C]">
                      Verify your email ({profile.email}) with a 6-digit OTP sent via SMTP to upgrade from Free to Verified Candidate.
                    </p>
                    {otpSent && (
                      <form onSubmit={handleVerifyEmailOtp} className="flex gap-2 pt-1">
                        <input
                          required
                          minLength={6}
                          maxLength={12}
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value)}
                          placeholder="Enter 6-digit OTP"
                          className="w-40 rounded-lg border border-[#E4E0D8] bg-white px-2.5 py-1.5 font-mono-code tracking-widest"
                        />
                        <button
                          type="submit"
                          disabled={otpBusy}
                          className="rounded-lg bg-[#0B0F17] px-3 py-1.5 font-semibold text-white disabled:opacity-50"
                        >
                          Verify &amp; Activate
                        </button>
                      </form>
                    )}
                  </div>
                ) : (
                  <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-900">
                    ✓ Verified Candidate active — your profile carries the Verified badge.
                  </p>
                )}

                <form onSubmit={handleRequestVerification} className="space-y-2 border-t border-[#E4E0D8] pt-2.5">
                  <p className="text-[#525B6C]">Or submit degree/employment/GitHub evidence for Admin verification:</p>
                  <div className="flex flex-wrap gap-2">
                    <input
                      required
                      minLength={10}
                      value={evidenceText}
                      onChange={(e) => setEvidenceText(e.target.value)}
                      placeholder="Paste portfolio/credential links or evidence summary..."
                      className="min-w-0 flex-1 rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2"
                    />
                    <button type="submit" className="shrink-0 rounded-lg bg-[#0B0F17] px-3 py-2 font-semibold text-white">
                      Submit
                    </button>
                  </div>
                </form>
              </div>

              <div className="min-w-0 space-y-2 rounded-xl border border-[#E4E0D8] bg-white p-4">
                <p className="font-grotesk text-sm font-bold">Skill-Gap Analysis vs Chosen Job (Cost: 1 Credit)</p>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={skillGapJobId}
                    onChange={(e) => setSkillGapJobId(e.target.value)}
                    className="min-w-0 w-full flex-1 truncate rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2"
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
                    className="shrink-0 whitespace-nowrap rounded-lg bg-[#0F766E] px-3 py-2 font-semibold text-white disabled:opacity-50"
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
            <>
              <div className="border-b border-[#E4E0D8] bg-white p-6 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-grotesk text-sm font-bold">Multiple Resume Versions (Elite Tool · {(profile.resume_versions || []).length})</p>
                    <p className="text-[11px] text-[#525B6C]">
                      Upload a role-specific PDF/DOCX to auto-detect its target role heading, or save your current editor fields.
                    </p>
                  </div>
                  <form onSubmit={handleSaveResumeVersion} className="flex flex-wrap items-center gap-2">
                    <input
                      value={versionName}
                      onChange={(e) => setVersionName(e.target.value)}
                      placeholder="Optional custom label (auto-fills from PDF role)"
                      className="min-w-[200px] rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-1.5"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-1.5 font-semibold text-white hover:bg-[#0D5F59]">
                      <FileUp className="h-3.5 w-3.5" /> Upload PDF / DOCX Version
                      <input type="file" accept=".pdf,.docx,.txt" className="hidden" onChange={handleUploadResumeVersion} />
                    </label>
                    <button type="submit" className="rounded-lg bg-[#0B0F17] px-3 py-1.5 font-semibold text-white">
                      Save Current Snapshot
                    </button>
                  </form>
                </div>
                {(profile.resume_versions || []).length > 0 && (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {profile.resume_versions.map((v: any) => (
                      <div key={v.id} className="space-y-1.5 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-grotesk text-sm font-bold text-[#12161F]">{v.name}</p>
                            {v.file_name && (
                              <p className="font-mono-code text-[10px] text-[#0F766E]">File: {v.file_name}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            {v.resume_url && (
                              <a
                                href={resolveAssetUrl(v.resume_url)}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded border border-[#E4E0D8] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#12161F] hover:border-[#0F766E]"
                              >
                                View File
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setHeadline(v.headline || v.name || "");
                                setSummary(v.summary || "");
                                setSkillsText((v.skills || []).join(", "));
                                setEditing(true);
                                setStatusMsg(`Loaded "${v.name}" into resume editor — click Save Online Resume to apply.`);
                              }}
                              className="rounded border border-[#0F766E] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#0F766E] hover:bg-[#0F766E] hover:text-white"
                            >
                              Load in Editor
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteResumeVersion(v.id)}
                              className="rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700"
                              title="Remove version"
                            >
                              ×
                            </button>
                          </div>
                        </div>
                        {v.summary && <p className="line-clamp-2 text-[11px] text-[#525B6C]">{v.summary}</p>}
                        {(v.skills || []).length > 0 && (
                          <p className="text-[11px] font-medium text-[#12161F]">
                            Skills: {(v.skills || []).slice(0, 6).join(", ")}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border-b border-[#E4E0D8] bg-gradient-to-br from-[#FBF8F3] to-white p-6 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-grotesk text-sm font-bold text-[#12161F]">
                      Elite Interactive JD Interview Coach ({providerRouting.elite_interview_prep || "OpenAI"} + {providerRouting.candidate_review || "Gemini"})
                    </p>
                    <p className="mt-0.5 text-[#525B6C]">
                      Practice tailored questions from a real job description by round, type your response, and receive AI scoring &amp; follow-ups (1 Credit per step).
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <select
                    value={eliteJobId}
                    onChange={(e) => setEliteJobId(e.target.value)}
                    className="min-w-0 w-full sm:w-auto sm:flex-1 truncate rounded-lg border border-[#E4E0D8] bg-white px-2.5 py-2"
                  >
                    <option value="">Select target job for JD interview prep...</option>
                    {openJobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.title} ({j.company.company_name})
                      </option>
                    ))}
                  </select>
                  <select
                    value={eliteRound}
                    onChange={(e) => setEliteRound(e.target.value as any)}
                    className="rounded-lg border border-[#E4E0D8] bg-white px-2.5 py-2"
                  >
                    <option value="Technical Interview">Technical Interview</option>
                    <option value="HR Interview">HR Interview</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleElitePrep}
                    disabled={!eliteJobId || elitePrepLoading}
                    className="rounded-lg bg-[#0B0F17] px-4 py-2 font-semibold text-white disabled:opacity-50"
                  >
                    {elitePrepLoading ? "Generating..." : "Generate JD Prep (1 Cr)"}
                  </button>
                </div>

                {elitePrep && (
                  <div className="mt-4 space-y-3">
                    <div className="rounded-xl border border-[#E4E0D8] bg-white p-3">
                      <p className="font-semibold text-[#12161F]">
                        {elitePrep.job_title} · {elitePrep.round_type} <span className="font-mono-code text-[10px] text-[#0F766E]">[{elitePrep.provider}]</span>
                      </p>
                      <p className="mt-1 text-[#525B6C]">{elitePrep.round_overview}</p>
                    </div>
                    {(elitePrep.questions || []).map((q: any, idx: number) => {
                      const ev = eliteEvals[idx];
                      return (
                        <div key={idx} className="space-y-2 rounded-xl border border-[#E4E0D8] bg-white p-4">
                          <p className="font-semibold text-[#12161F]">
                            Q{idx + 1}. {q.question}
                          </p>
                          <p className="text-[11px] text-[#525B6C]">Why asked: {q.why_asked}</p>
                          {q.key_points_to_cover?.length > 0 && (
                            <p className="text-[11px] text-[#0F766E]">Key points: {q.key_points_to_cover.join(" · ")}</p>
                          )}
                          <textarea
                            rows={3}
                            value={eliteAnswers[idx] || ""}
                            onChange={(e) => setEliteAnswers((prev) => ({ ...prev, [idx]: e.target.value }))}
                            placeholder="Write your structured answer (situation, actions, measurable outcomes)..."
                            className="w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] p-2.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handleEliteAnswerEval(idx, q.question)}
                            disabled={eliteEvalLoading === idx}
                            className="rounded-lg bg-[#0F766E] px-3 py-1.5 font-semibold text-white disabled:opacity-50"
                          >
                            {eliteEvalLoading === idx ? "Scoring..." : "Evaluate My Answer (1 Cr)"}
                          </button>
                          {ev && (
                            <div className="mt-2 space-y-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                              <p className="font-bold text-[#12161F]">
                                Score: {ev.score_out_of_10}/10 <span className="font-mono-code text-[10px] text-[#0F766E]">[{ev.provider}]</span>
                              </p>
                              <p><strong>Strengths:</strong> {(ev.strengths || []).join(" · ")}</p>
                              <p><strong>Improve:</strong> {(ev.improvements || []).join(" · ")}</p>
                              <p><strong>Outline:</strong> {ev.model_answer_outline}</p>
                              <p className="text-[#0F766E]"><strong>Follow-up:</strong> {ev.follow_up_question}</p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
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
                    href={resolveAssetUrl(profile.resume_url)}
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
