import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Calendar,
  CheckCircle2,
  Copy,
  FilePlus2,
  PauseCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  XCircle,
} from "lucide-react";
import { apiRequest, formatINR, formatLPA } from "../api/client";
import { Layout } from "../components/Layout";
import { MembershipBadge, PipelineStepper } from "../components/PipelineStepper";
import { SeoHead } from "../components/SeoHead";
import { useAuth } from "../context/AuthContext";

const PIPELINE_OPTIONS = [
  "Applied",
  "Under Review",
  "Shortlisted",
  "Assessment",
  "Technical Interview",
  "HR Interview",
  "Selected",
  "Rejected",
  "Joined",
];

export function DashboardPage() {
  const { user, loading, refreshUser, setOutboxOpen } = useAuth();

  if (loading) {
    return (
      <Layout breadcrumbs={[{ label: "Homepage", to: "/" }, { label: "Dashboard" }]}>
        <div className="mx-auto max-w-7xl px-4 py-12 text-sm text-[#525B6C]">Loading workspace...</div>
      </Layout>
    );
  }

  if (!user) {
    return (
      <Layout breadcrumbs={[{ label: "Homepage", to: "/" }, { label: "Dashboard" }]}>
        <div className="mx-auto max-w-3xl px-4 py-16 text-center">
          <h1 className="font-display text-3xl">Sign in to access your role dashboard</h1>
          <p className="mt-2 text-sm text-[#525B6C]">
            Candidates, Companies, and Admins each maintain isolated dashboards.
          </p>
          <Link
            to="/auth"
            className="mt-5 inline-block rounded-xl bg-[#0F766E] px-6 py-3 font-grotesk text-sm font-semibold text-white"
          >
            Sign In / Register
          </Link>
        </div>
      </Layout>
    );
  }

  return (
    <Layout breadcrumbs={[{ label: "Homepage", to: "/" }, { label: `${user.role.toUpperCase()} Dashboard` }]}>
      <SeoHead
        title={`${user.full_name} — ${user.role} Dashboard`}
        description="Manage applications, hiring pipelines, refundable deposit escrows, interviews, and AI workflows."
        canonicalPath="/dashboard"
      />
      {user.role === "candidate" ? (
        <CandidateDashboard user={user} refreshUser={refreshUser} openOutbox={() => setOutboxOpen(true)} />
      ) : user.role === "recruiter" ? (
        <RecruiterDashboard user={user} refreshUser={refreshUser} openOutbox={() => setOutboxOpen(true)} />
      ) : (
        <AdminDashboard user={user} refreshUser={refreshUser} />
      )}
    </Layout>
  );
}

function CandidateDashboard({
  user,
  refreshUser,
  openOutbox,
}: {
  user: any;
  refreshUser: () => void;
  openOutbox: () => void;
}) {
  const [apps, setApps] = useState<any[]>([]);
  const [escrows, setEscrows] = useState<any[]>([]);
  const [interviews, setInterviews] = useState<any[]>([]);
  const [recommended, setRecommended] = useState<any[]>([]);
  const [withdrawTarget, setWithdrawTarget] = useState<any>(null);
  const [withdrawReason, setWithdrawReason] = useState("Accepted competing offer");
  const [withdrawProof, setWithdrawProof] = useState("");
  const [feedback, setFeedback] = useState("");

  const loadAll = () => {
    apiRequest<any[]>("/applications/mine").then(setApps);
    apiRequest<any[]>("/deposits/escrows").then(setEscrows);
    apiRequest<any[]>("/interviews/mine").then(setInterviews);
    apiRequest<any[]>("/ai/recommended-jobs").then(setRecommended);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!withdrawTarget) return;
    const res = await apiRequest<any>(`/applications/${withdrawTarget.id}/withdraw`, {
      method: "POST",
      body: JSON.stringify({ reason: withdrawReason, proof_text: withdrawProof }),
    });
    setFeedback(
      `Withdrawal submitted (${res.withdrawal_request.status}). AI Refund Eval: ${res.withdrawal_request.ai_evaluation.rationale}`
    );
    setWithdrawTarget(null);
    setWithdrawProof("");
    loadAll();
    refreshUser();
  };

  const handleCheckSla = async () => {
    const res = await apiRequest<any>("/deposits/check-sla", { method: "POST" });
    setFeedback(`SLA Buffer Audit complete: ${res.processed_count} expired deposit(s) auto-refunded.`);
    loadAll();
  };

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
      {/* Header Summary */}
      <div className="editorial-card flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <MembershipBadge
            tierSlug={user.candidate_profile?.membership_tier_slug}
            isVerified={user.candidate_profile?.is_verified}
          />
          <h1 className="font-display mt-2 text-3xl text-[#12161F]">Candidate Workspace · {user.full_name}</h1>
          <p className="mt-1 text-xs text-[#525B6C]">
            Resume Completion:{" "}
            <strong className="text-[#0F766E]">{user.candidate_profile?.completion_score || 0}%</strong> · Credits:{" "}
            <strong>{user.credits_balance}</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/resume-builder" className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-4 py-2 text-xs font-semibold">
            Edit Online Resume
          </Link>
          <button onClick={handleCheckSla} className="rounded-xl border border-[#E4E0D8] bg-white px-4 py-2 text-xs font-semibold hover:border-[#0F766E]">
            Check SLA Refunds
          </button>
          <button onClick={openOutbox} className="rounded-xl bg-[#0B0F17] px-4 py-2 text-xs font-semibold text-white">
            View Email Outbox
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-medium text-emerald-900">
          {feedback}
        </div>
      )}

      {/* Applications & Pipeline Tracking */}
      <section className="space-y-4">
        <h2 className="font-display text-2xl">My Applications &amp; Pipeline Tracker ({apps.length})</h2>
        {apps.length === 0 ? (
          <div className="editorial-card p-6 text-xs text-[#525B6C]">
            No applications yet. <Link to="/jobs" className="font-semibold text-[#0F766E] underline">Browse open jobs →</Link>
          </div>
        ) : (
          apps.map((app) => (
            <div key={app.id} className="editorial-card space-y-4 p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Link to={`/jobs/${app.job_slug}`} className="font-grotesk text-base font-bold hover:text-[#0F766E]">
                    {app.job_title}
                  </Link>
                  <p className="text-xs text-[#525B6C]">
                    <Link to={`/companies/${app.company_slug}`} className="font-semibold hover:underline">
                      {app.company_name}
                    </Link>{" "}
                    · {app.location} ({app.work_mode}) · AI Match:{" "}
                    <span className="font-mono-code font-bold text-[#0F766E]">{app.ai_match_score}%</span>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {app.escrow && (
                    <span className="font-mono-code rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-800">
                      Deposit {formatINR(app.escrow.amount_inr)} · {app.escrow.escrow_status.toUpperCase()}
                    </span>
                  )}
                  {!["Joined", "Rejected", "Withdrawn"].includes(app.status) && (
                    <button
                      onClick={() => setWithdrawTarget(app)}
                      className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-900"
                    >
                      Withdraw with Proof
                    </button>
                  )}
                </div>
              </div>
              <PipelineStepper currentStage={app.status} />
              {app.escrow?.refund_reason && (
                <p className="rounded-lg bg-[#F6F4EF] p-2.5 text-xs text-[#525B6C]">
                  <strong>Refund Note ({app.escrow.refund_trigger_rule}):</strong> {app.escrow.refund_reason}
                </p>
              )}
            </div>
          ))
        )}
      </section>

      {/* Withdraw with Proof Modal */}
      {withdrawTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0F17]/60 p-4">
          <form onSubmit={handleWithdraw} className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="font-grotesk text-base font-bold">Withdraw Application: {withdrawTarget.job_title}</h3>
            <p className="text-xs text-[#525B6C]">
              Provide genuine supporting context so AI &amp; Admin refund evaluation can validate your deposit return.
            </p>
            <input
              required
              value={withdrawReason}
              onChange={(e) => setWithdrawReason(e.target.value)}
              placeholder="Reason"
              className="w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5 text-xs"
            />
            <textarea
              required
              rows={3}
              value={withdrawProof}
              onChange={(e) => setWithdrawProof(e.target.value)}
              placeholder="Supporting details (e.g. attached competing offer letter reference, medical emergency, or unresponsive SLA)..."
              className="w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setWithdrawTarget(null)} className="rounded-xl border px-4 py-2 text-xs">
                Cancel
              </button>
              <button type="submit" className="rounded-xl bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white">
                Submit &amp; Evaluate Refund
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Interviews + AI Job Recommendations */}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="editorial-card p-6">
          <h2 className="flex items-center gap-2 font-grotesk text-base font-bold">
            <Calendar className="h-4 w-4 text-[#0F766E]" /> Scheduled Interviews ({interviews.length})
          </h2>
          <div className="mt-4 space-y-3">
            {interviews.length === 0 ? (
              <p className="text-xs text-[#525B6C]">No interviews scheduled yet.</p>
            ) : (
              interviews.map((iv) => (
                <div key={iv.id} className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-3.5 text-xs">
                  <p className="font-bold text-[#12161F]">
                    {iv.round_type} · {iv.job_title}
                  </p>
                  <p className="mt-0.5 text-[#525B6C]">
                    {iv.company_name} · {new Date(iv.scheduled_at).toLocaleString()} ({iv.duration_minutes}m)
                  </p>
                  <p className="mt-1 font-mono-code text-[11px] text-[#0F766E]">{iv.meeting_link_or_location}</p>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="editorial-card p-6">
          <h2 className="flex items-center gap-2 font-grotesk text-base font-bold">
            <Sparkles className="h-4 w-4 text-[#C27803]" /> AI Recommended Jobs
          </h2>
          <div className="mt-4 space-y-3">
            {recommended.slice(0, 4).map((rec) => (
              <Link key={rec.job.id} to={`/jobs/${rec.job.slug}`} className="block rounded-xl border border-[#E4E0D8] p-3.5 hover:border-[#0F766E]">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#12161F]">{rec.job.title}</span>
                  <span className="font-mono-code rounded bg-emerald-50 px-2 py-0.5 font-bold text-emerald-800">
                    {rec.recommendation_score}% Fit
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[#525B6C]">
                  {rec.job.company.company_name} · {formatLPA(rec.job.salary_min_inr)}–{formatLPA(rec.job.salary_max_inr)}
                </p>
              </Link>
            ))}
          </div>
        </section>
      </div>

      {/* Deposit Escrow Ledger */}
      <section className="editorial-card p-6">
        <h2 className="font-grotesk text-base font-bold">Escrow Deposit &amp; Refund Ledger ({escrows.length})</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E4E0D8] text-[#525B6C]">
                <th className="py-2">Job</th>
                <th className="py-2">Company</th>
                <th className="py-2">Amount</th>
                <th className="py-2">Status</th>
                <th className="py-2">Trigger Rule</th>
              </tr>
            </thead>
            <tbody>
              {escrows.map((e) => (
                <tr key={e.id} className="border-b border-[#E4E0D8]/60">
                  <td className="py-2.5 font-semibold">{e.job_title}</td>
                  <td className="py-2.5">{e.company_name}</td>
                  <td className="py-2.5 font-mono-code tabular-nums">{formatINR(e.amount_inr)}</td>
                  <td className="py-2.5 uppercase font-semibold text-[#0F766E]">{e.escrow_status}</td>
                  <td className="py-2.5 text-[#525B6C]">{e.refund_trigger_rule || "Active Escrow"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function RecruiterDashboard({
  user,
  refreshUser,
  openOutbox,
}: {
  user: any;
  refreshUser: () => void;
  openOutbox: () => void;
}) {
  const [jobs, setJobs] = useState<any[]>([]);
  const [selectedJob, setSelectedJob] = useState<any>(null);
  const [applicants, setApplicants] = useState<any[]>([]);
  const [aiMatches, setAiMatches] = useState<any[]>([]);
  const [escrows, setEscrows] = useState<any[]>([]);
  const [withdrawals, setWithdrawals] = useState<any[]>([]);
  const [interviews, setInterviews] = useState<any[]>([]);
  const [teamInfo, setTeamInfo] = useState<any>(null);
  const [seatName, setSeatName] = useState("");
  const [seatEmail, setSeatEmail] = useState("");
  const [seatRole, setSeatRole] = useState("recruiter");
  const [showCreateJob, setShowCreateJob] = useState(false);
  const [interviewTarget, setInterviewTarget] = useState<any>(null);
  const [msg, setMsg] = useState("");

  // Job creation wizard
  const [jTitle, setJTitle] = useState("");
  const [jDept, setJDept] = useState("Engineering");
  const [jRole, setJRole] = useState("Software Engineer");
  const [jIndustry, setJIndustry] = useState(user.company_profile?.industry || "AI & Machine Learning");
  const [jSkills, setJSkills] = useState("Python, FastAPI, PostgreSQL");
  const [jExpLevel, setJExpLevel] = useState("Mid-Level");
  const [jEmpType, setJEmpType] = useState("Full-Time");
  const [jWorkMode, setJWorkMode] = useState("Hybrid");
  const [jLocation, setJLocation] = useState("Bengaluru, India");
  const [jSalMin, setJSalMin] = useState("1200000");
  const [jSalMax, setJSalMax] = useState("1800000");
  const [jDeposit, setJDeposit] = useState("5000");
  const [jSla, setJSla] = useState("72");
  const [jDesc, setJDesc] = useState("");
  const [jQual, setJQual] = useState("2+ years practical engineering experience.");
  const [jResp, setJResp] = useState<string[]>([]);
  const [jSoft, setJSoft] = useState<string[]>([]);
  const [jQuestions, setJQuestions] = useState<string[]>([]);

  // Interview form
  const [ivRound, setIvRound] = useState("Technical Interview");
  const [ivDate, setIvDate] = useState("2026-12-15T11:00");
  const [ivLink, setIvLink] = useState("https://meet.jobbers.local/interview-room");
  const [ivPanel, setIvPanel] = useState(user.full_name);

  const loadJobs = async () => {
    const list = await apiRequest<any[]>("/jobs/mine");
    setJobs(list);
    if (list.length > 0 && !selectedJob) {
      selectJob(list[0]);
    }
  };

  const selectJob = async (job: any) => {
    setSelectedJob(job);
    const [apps, matches] = await Promise.all([
      apiRequest<any[]>(`/applications/jobs/${job.id}/applicants`),
      apiRequest<any>(`/ai/jobs/${job.id}/candidate-matches`),
    ]);
    setApplicants(apps);
    setAiMatches(matches.matches || []);
  };

  const loadSideData = () => {
    apiRequest<any[]>("/deposits/escrows").then(setEscrows);
    apiRequest<any[]>("/deposits/withdrawals").then(setWithdrawals);
    apiRequest<any[]>("/interviews/mine").then(setInterviews);
    apiRequest<any>("/profiles/company/team").then(setTeamInfo).catch(() => {});
  };

  const handleInviteSeat = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    try {
      await apiRequest("/profiles/company/invite-seat", {
        method: "POST",
        body: JSON.stringify({
          full_name: seatName,
          email: seatEmail,
          password: "Password@123",
          seat_role: seatRole,
        }),
      });
      setSeatName("");
      setSeatEmail("");
      setMsg("Invited HR team member under shared company subscription (temp password: Password@123).");
      loadSideData();
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  useEffect(() => {
    loadJobs();
    loadSideData();
  }, []);

  const handleGenerateAiJd = async () => {
    setMsg("");
    try {
      const res = await apiRequest<any>("/ai/job-description", {
        method: "POST",
        body: JSON.stringify({
          title: jTitle || "Senior AI Engineer",
          department: jDept,
          key_skills: jSkills.split(",").map((s) => s.trim()).filter(Boolean),
          experience_level: jExpLevel,
          industry: jIndustry,
          employment_type: jEmpType,
        }),
      });
      setJDesc(res.description);
      setJQual(res.qualification_criteria);
      setJResp(res.responsibilities || []);
      setJSoft(res.soft_skills || []);
      setJQuestions(res.screening_questions || []);
      setMsg(`AI drafted JD (${res.provider}). Remaining credits: ${res.credits_remaining}`);
      refreshUser();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    const created = await apiRequest<any>("/jobs", {
      method: "POST",
      body: JSON.stringify({
        title: jTitle,
        description: jDesc,
        responsibilities: jResp,
        required_skills: jSkills.split(",").map((s) => s.trim()).filter(Boolean),
        soft_skills: jSoft,
        qualification_criteria: jQual,
        screening_questions: jQuestions,
        salary_min_inr: Number(jSalMin),
        salary_max_inr: Number(jSalMax),
        location: jLocation,
        work_mode: jWorkMode,
        experience_min_years: jExpLevel === "Fresher" ? 0 : jExpLevel === "Mid-Level" ? 2 : 5,
        experience_max_years: jExpLevel === "Fresher" ? 1 : jExpLevel === "Mid-Level" ? 5 : 10,
        experience_level: jExpLevel,
        employment_type: jEmpType,
        industry: jIndustry,
        department: jDept,
        job_role: jRole,
        deposit_amount_inr: Number(jDeposit),
        response_buffer_hours: Number(jSla),
      }),
    });
    setShowCreateJob(false);
    setMsg(`Published '${created.title}'!`);
    await loadJobs();
    selectJob(created);
  };

  const handleJobAction = async (jobId: number, action: "duplicate" | "closed" | "frozen" | "archived" | "open") => {
    if (action === "duplicate") {
      await apiRequest(`/jobs/${jobId}/duplicate`, { method: "POST" });
      setMsg("Job duplicated.");
    } else {
      const res = await apiRequest<any>(`/jobs/${jobId}/status?status_value=${action}`, { method: "POST" });
      setMsg(`Job marked '${action}'. Auto-refunded escrows: ${res.auto_refunded_deposits}`);
    }
    loadJobs();
    loadSideData();
  };

  const handleStageChange = async (appId: number, stage: string) => {
    await apiRequest(`/applications/${appId}/stage`, {
      method: "POST",
      body: JSON.stringify({ stage, note: `Updated by recruiter to ${stage}` }),
    });
    setMsg(`Applicant updated to ${stage} (automated email sent).`);
    if (selectedJob) selectJob(selectedJob);
    loadSideData();
  };

  const handleScheduleInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!interviewTarget) return;
    await apiRequest("/interviews", {
      method: "POST",
      body: JSON.stringify({
        application_id: interviewTarget.id,
        round_type: ivRound,
        scheduled_at: new Date(ivDate).toISOString(),
        duration_minutes: 45,
        meeting_link_or_location: ivLink,
        interviewer_name: ivPanel,
      }),
    });
    setInterviewTarget(null);
    setMsg("Interview scheduled & candidate notified via Email Outbox!");
    if (selectedJob) selectJob(selectedJob);
    loadSideData();
  };

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
      {/* Header */}
      <div className="editorial-card flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <MembershipBadge tierSlug={user.company_profile?.membership_tier_slug} isVerified={user.company_profile?.is_verified} />
          <h1 className="font-display mt-2 text-3xl text-[#12161F]">
            Recruitment Dashboard · {user.company_profile?.company_name}
          </h1>
          <p className="mt-1 text-xs text-[#525B6C]">
            Strict Recruiter Isolation Active · AI Credits: <strong>{user.credits_balance}</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setShowCreateJob(!showCreateJob)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F766E] px-4 py-2 font-grotesk text-xs font-semibold text-white"
          >
            <FilePlus2 className="h-4 w-4" /> {showCreateJob ? "Close Wizard" : "Post New Job (AI)"}
          </button>
          <Link to="/candidates" className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E0D8] bg-white px-4 py-2 text-xs font-semibold">
            <Users className="h-4 w-4 text-[#0F766E]" /> Search Candidate Directory
          </Link>
          <button onClick={openOutbox} className="rounded-xl bg-[#0B0F17] px-4 py-2 text-xs font-semibold text-white">
            Email Outbox
          </button>
        </div>
      </div>

      {/* Analytics Summary */}
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="editorial-card p-4">
          <p className="text-xs text-[#525B6C]">Open Jobs</p>
          <p className="font-mono-code mt-1 text-2xl font-bold tabular-nums">{jobs.filter((j) => j.status === "open").length}</p>
        </div>
        <div className="editorial-card p-4">
          <p className="text-xs text-[#525B6C]">Active Applicants (Selected Job)</p>
          <p className="font-mono-code mt-1 text-2xl font-bold tabular-nums">{applicants.length}</p>
        </div>
        <div className="editorial-card p-4">
          <p className="text-xs text-[#525B6C]">Scheduled Interviews</p>
          <p className="font-mono-code mt-1 text-2xl font-bold tabular-nums">{interviews.length}</p>
        </div>
        <div className="editorial-card p-4">
          <p className="text-xs text-[#525B6C]">Escrow Deposits Tracked</p>
          <p className="font-mono-code mt-1 text-2xl font-bold tabular-nums">{escrows.length}</p>
        </div>
      </div>

      {msg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-900">{msg}</div>}

      {/* AI Job Creation Wizard */}
      {showCreateJob && (
        <form onSubmit={handleCreateJob} className="editorial-card space-y-4 p-6 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E0D8] pb-3">
            <h2 className="font-grotesk text-base font-bold">Job Posting Wizard (All Mandatory Custom Filters)</h2>
            <button
              type="button"
              onClick={handleGenerateAiJd}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 px-3.5 py-2 font-grotesk font-semibold text-amber-900 ring-1 ring-amber-300"
            >
              <Sparkles className="h-3.5 w-3.5" /> Generate with AI (1 Credit)
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <input required value={jTitle} onChange={(e) => setJTitle(e.target.value)} placeholder="Job Title *" className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
            <input required value={jDept} onChange={(e) => setJDept(e.target.value)} placeholder="Department *" className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
            <input required value={jRole} onChange={(e) => setJRole(e.target.value)} placeholder="Job Role *" className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
            <input required value={jIndustry} onChange={(e) => setJIndustry(e.target.value)} placeholder="Industry *" className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
            <input required value={jSkills} onChange={(e) => setJSkills(e.target.value)} placeholder="Required Skills (comma-separated) *" className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
            <input required value={jLocation} onChange={(e) => setJLocation(e.target.value)} placeholder="Location *" className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
            <select value={jExpLevel} onChange={(e) => setJExpLevel(e.target.value)} className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5">
              <option>Fresher</option>
              <option>Mid-Level</option>
              <option>Senior</option>
            </select>
            <select value={jEmpType} onChange={(e) => setJEmpType(e.target.value)} className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5">
              <option>Full-Time</option>
              <option>Part-Time</option>
              <option>Contract</option>
              <option>Internship</option>
            </select>
            <select value={jWorkMode} onChange={(e) => setJWorkMode(e.target.value)} className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5">
              <option>Hybrid</option>
              <option>Remote</option>
              <option>Onsite</option>
            </select>
            <input type="number" required value={jSalMin} onChange={(e) => setJSalMin(e.target.value)} placeholder="Salary Min INR" className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
            <input type="number" required value={jSalMax} onChange={(e) => setJSalMax(e.target.value)} placeholder="Salary Max INR" className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
            <div className="flex gap-2">
              <input type="number" required value={jDeposit} onChange={(e) => setJDeposit(e.target.value)} placeholder="Deposit ₹" className="w-1/2 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
              <input type="number" required value={jSla} onChange={(e) => setJSla(e.target.value)} placeholder="SLA Hrs" className="w-1/2 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
            </div>
          </div>
          <textarea required rows={3} value={jDesc} onChange={(e) => setJDesc(e.target.value)} placeholder="Detailed job description (or click Generate with AI)..." className="w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-3" />
          <input required value={jQual} onChange={(e) => setJQual(e.target.value)} placeholder="Qualification criteria" className="w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
          <button type="submit" className="rounded-xl bg-[#0F766E] px-6 py-2.5 font-grotesk font-semibold text-white">
            Publish Job Posting
          </button>
        </form>
      )}

      {/* Company Jobs + Selected Job Pipeline */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-5">
          <h2 className="font-grotesk text-base font-bold">My Company Jobs ({jobs.length})</h2>
          {jobs.map((j) => (
            <div
              key={j.id}
              onClick={() => selectJob(j)}
              className={`editorial-card cursor-pointer p-4 ${
                selectedJob?.id === j.id ? "border-[#0F766E] ring-1 ring-[#0F766E]/40" : ""
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-grotesk text-sm font-bold">{j.title}</h3>
                  <p className="text-[11px] text-[#525B6C]">
                    {j.status.toUpperCase()} · {j.applicant_count || 0} applicants · Deposit {formatINR(j.deposit_amount_inr)}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]" onClick={(e) => e.stopPropagation()}>
                <button onClick={() => handleJobAction(j.id, "duplicate")} className="inline-flex items-center gap-1 rounded border px-2 py-0.5 hover:bg-[#F6F4EF]">
                  <Copy className="h-3 w-3" /> Duplicate
                </button>
                {j.status === "open" && (
                  <>
                    <button onClick={() => handleJobAction(j.id, "frozen")} className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-amber-900">
                      <PauseCircle className="h-3 w-3" /> Freeze
                    </button>
                    <button onClick={() => handleJobAction(j.id, "closed")} className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-0.5 text-red-700">
                      <XCircle className="h-3 w-3" /> Close &amp; Refund
                    </button>
                  </>
                )}
                {j.status !== "open" && (
                  <button onClick={() => handleJobAction(j.id, "open")} className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-emerald-800">
                    <RefreshCw className="h-3 w-3" /> Reopen
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-6 lg:col-span-7">
          {selectedJob && (
            <>
              <div className="editorial-card p-6">
                <h2 className="font-grotesk text-base font-bold">
                  Applicant Pipeline — {selectedJob.title} ({applicants.length})
                </h2>
                <div className="mt-4 space-y-4">
                  {applicants.length === 0 ? (
                    <p className="text-xs text-[#525B6C]">No applicants yet for this posting.</p>
                  ) : (
                    applicants.map((app) => (
                      <div key={app.id} className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-4 text-xs">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <Link to={`/candidates/${app.candidate.slug}`} className="font-grotesk text-sm font-bold text-[#12161F] hover:text-[#0F766E]">
                              {app.candidate.full_name}
                            </Link>
                            <p className="text-[#525B6C]">
                              AI Fit: <strong className="text-[#0F766E]">{app.ai_match_score}%</strong> · {app.ai_match_summary}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={app.status}
                              onChange={(e) => handleStageChange(app.id, e.target.value)}
                              className="rounded-lg border border-[#E4E0D8] bg-white px-2.5 py-1.5 font-semibold"
                            >
                              {PIPELINE_OPTIONS.map((st) => (
                                <option key={st}>{st}</option>
                              ))}
                            </select>
                            <button
                              onClick={() => setInterviewTarget(app)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#0B0F17] px-3 py-1.5 font-semibold text-white"
                            >
                              <Calendar className="h-3 w-3" /> Schedule Interview
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* AI Candidate Match Ranking across Opted-In Directory */}
              <div className="editorial-card p-6">
                <h3 className="flex items-center gap-1.5 font-grotesk text-base font-bold">
                  <Sparkles className="h-4 w-4 text-[#0F766E]" /> Explainable Job-Fit Matches (Equal Criteria · Opted-In Pool)
                </h3>
                <div className="mt-3 space-y-2.5">
                  {aiMatches.slice(0, 4).map((m) => (
                    <div key={m.candidate_id} className="flex items-start justify-between gap-3 rounded-xl border border-[#E4E0D8] p-3 text-xs">
                      <div>
                        <Link to={`/candidates/${m.slug}`} className="font-bold hover:text-[#0F766E]">
                          {m.full_name}
                        </Link>
                        <p className="text-[#525B6C]">{m.summary}</p>
                        {m.reasons && (
                          <p className="mt-1 text-[11px] text-[#525B6C]">{m.reasons.join(" · ")}</p>
                        )}
                      </div>
                      <span className="font-mono-code shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 font-bold text-emerald-800">
                        {m.score}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Company-Owned Subscription & Shared HR Seats */}
      {teamInfo && (
        <section className="editorial-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-grotesk text-base font-bold">
                Company HR Seats ({teamInfo.seats.length} / {teamInfo.hr_seats_limit} used)
              </h2>
              <p className="text-xs text-[#525B6C]">
                Subscription belongs to {teamInfo.company_name} ({teamInfo.plan_name}); invited recruiters share all company entitlements.
              </p>
            </div>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              {teamInfo.seats.map((s: any) => (
                <div key={s.id} className="flex items-center justify-between rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 text-xs">
                  <span>
                    <strong>{s.full_name}</strong> ({s.email})
                  </span>
                  <span className="font-mono-code rounded bg-white px-2 py-0.5 text-[10px] font-semibold uppercase">{s.seat_role}</span>
                </div>
              ))}
            </div>
            <form onSubmit={handleInviteSeat} className="space-y-2 rounded-xl border border-[#E4E0D8] p-3.5 text-xs">
              <p className="font-semibold">Invite HR / Hiring Manager Seat</p>
              <div className="grid gap-2 sm:grid-cols-3">
                <input required value={seatName} onChange={(e) => setSeatName(e.target.value)} placeholder="Full name" className="rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-1.5" />
                <input required type="email" value={seatEmail} onChange={(e) => setSeatEmail(e.target.value)} placeholder="Work email" className="rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-1.5" />
                <select value={seatRole} onChange={(e) => setSeatRole(e.target.value)} className="rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-1.5">
                  <option value="recruiter">Recruiter</option>
                  <option value="hiring_manager">Hiring Manager</option>
                </select>
              </div>
              <button type="submit" className="rounded-lg bg-[#0B0F17] px-3.5 py-1.5 font-semibold text-white">
                Add Seat to Company Plan
              </button>
            </form>
          </div>
        </section>
      )}

      {/* Withdrawal Review Queue */}
      {withdrawals.length > 0 && (
        <section className="editorial-card p-6">
          <h2 className="font-grotesk text-base font-bold">Refund &amp; Withdrawal Requests</h2>
          <div className="mt-3 space-y-2">
            {withdrawals.map((w) => (
              <div key={w.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-3 text-xs">
                <div>
                  <p className="font-bold">
                    {w.candidate_name} · {w.job_title} ({w.status})
                  </p>
                  <p className="text-[#525B6C]">{w.reason} — {w.proof_text}</p>
                </div>
                {w.status === "pending" && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => apiRequest(`/deposits/withdrawals/${w.id}/decide`, { method: "POST", body: JSON.stringify({ decision: "approved", review_note: "Approved by recruiter" }) }).then(loadSideData)}
                      className="rounded-lg bg-[#0F766E] px-3 py-1.5 font-semibold text-white"
                    >
                      Approve Refund
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Schedule Interview Modal */}
      {interviewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0F17]/60 p-4">
          <form onSubmit={handleScheduleInterview} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 text-xs shadow-2xl">
            <h3 className="font-grotesk text-base font-bold">Schedule Interview — {interviewTarget.candidate.full_name}</h3>
            <select value={ivRound} onChange={(e) => setIvRound(e.target.value)} className="w-full rounded-xl border bg-[#F6F4EF] p-2.5">
              <option>Assessment</option>
              <option>Technical Interview</option>
              <option>HR Interview</option>
            </select>
            <input type="datetime-local" value={ivDate} onChange={(e) => setIvDate(e.target.value)} className="w-full rounded-xl border bg-[#F6F4EF] p-2.5" />
            <input required value={ivLink} onChange={(e) => setIvLink(e.target.value)} placeholder="Meeting URL or Office Address" className="w-full rounded-xl border bg-[#F6F4EF] p-2.5" />
            <input required value={ivPanel} onChange={(e) => setIvPanel(e.target.value)} placeholder="Interviewer Name" className="w-full rounded-xl border bg-[#F6F4EF] p-2.5" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setInterviewTarget(null)} className="rounded-xl border px-4 py-2">Cancel</button>
              <button type="submit" className="rounded-xl bg-[#0F766E] px-4 py-2 font-semibold text-white">Send Invitation</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function AdminDashboard({ user, refreshUser }: { user: any; refreshUser: () => void }) {
  const [candidates, setCandidates] = useState<any[]>([]);
  const [withdrawals, setWithdrawals] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [msg, setMsg] = useState("");

  const loadAll = () => {
    apiRequest<{ items: any[] }>("/directories/candidates").then((r) => setCandidates(r.items));
    apiRequest<any[]>("/deposits/withdrawals").then(setWithdrawals);
    apiRequest<any[]>("/plans").then(setPlans);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const toggleVerify = async (cand: any, approve: boolean) => {
    await apiRequest(`/admin/candidates/${cand.id}/verify`, {
      method: "POST",
      body: JSON.stringify({
        is_verified: approve,
        verification_note: approve ? "Evidence verified by Admin" : "Verification evidence insufficient",
      }),
    });
    setMsg(`Updated verification status for ${cand.full_name}.`);
    loadAll();
    refreshUser();
  };

  const handlePlanSave = async (plan: any) => {
    await apiRequest(`/admin/plans/${plan.id}`, {
      method: "PUT",
      body: JSON.stringify({
        price_inr: Number(plan.price_inr),
        monthly_credits: Number(plan.monthly_credits),
        hr_seats_limit: Number(plan.hr_seats_limit),
        sourcing_allowance: Number(plan.sourcing_allowance),
        max_active_jobs: plan.max_active_jobs === "" || plan.max_active_jobs === null ? null : Number(plan.max_active_jobs),
      }),
    });
    setMsg(`Saved demo prices & limits for '${plan.name}'.`);
    loadAll();
  };

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
      <div className="editorial-card p-6">
        <h1 className="font-display text-3xl">Platform Trust &amp; Admin Console · {user.full_name}</h1>
        <p className="mt-1 text-xs text-[#525B6C]">
          Inspect submitted verification evidence (Verified badge is ₹0 and never sold), edit demo plan prices/limits, and resolve simulated deposit disputes.
        </p>
      </div>
      {msg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-900">{msg}</div>}

      <section className="editorial-card p-6">
        <h2 className="font-grotesk text-base font-bold">Candidate Verification Evidence Queue</h2>
        <div className="mt-4 space-y-2.5">
          {candidates.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-3.5 text-xs">
              <div>
                <p className="font-bold">
                  {c.full_name} · {c.headline}
                </p>
                <p className="text-[#525B6C]">
                  Status: <strong className="uppercase">{c.verification_status || "unverified"}</strong> · Evidence:{" "}
                  {c.verification_evidence || "None submitted yet"}
                </p>
              </div>
              <div className="flex gap-2">
                {!c.is_verified ? (
                  <button
                    onClick={() => toggleVerify(c, true)}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#0F766E] px-3.5 py-2 font-semibold text-white"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" /> Approve Verified (₹0)
                  </button>
                ) : (
                  <button
                    onClick={() => toggleVerify(c, false)}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#E4E0D8] bg-white px-3.5 py-2 font-semibold"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" /> Revoke Badge
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="editorial-card p-6">
        <h2 className="font-grotesk text-base font-bold">Editable Demo Plans &amp; Limits</h2>
        <p className="mt-0.5 text-xs text-[#525B6C]">Adjust suggested demo prices, monthly credits, HR seats, job limits, and sourcing allowances.</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E4E0D8] text-[#525B6C]">
                <th className="py-2">Plan</th>
                <th className="py-2">Role</th>
                <th className="py-2">Price (₹)</th>
                <th className="py-2">Credits/mo</th>
                <th className="py-2">HR Seats</th>
                <th className="py-2">Sourcing</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {plans.map((p, idx) => (
                <tr key={p.id} className="border-b border-[#E4E0D8]/60">
                  <td className="py-2 font-semibold">{p.name}</td>
                  <td className="py-2 uppercase text-[#525B6C]">{p.role_type}</td>
                  <td className="py-2">
                    <input
                      type="number"
                      disabled={!p.is_purchasable}
                      value={p.price_inr}
                      onChange={(e) => {
                        const copy = [...plans];
                        copy[idx] = { ...p, price_inr: e.target.value };
                        setPlans(copy);
                      }}
                      className="w-24 rounded border border-[#E4E0D8] bg-[#F6F4EF] px-2 py-1"
                    />
                  </td>
                  <td className="py-2">
                    <input
                      type="number"
                      value={p.monthly_credits}
                      onChange={(e) => {
                        const copy = [...plans];
                        copy[idx] = { ...p, monthly_credits: e.target.value };
                        setPlans(copy);
                      }}
                      className="w-20 rounded border border-[#E4E0D8] bg-[#F6F4EF] px-2 py-1"
                    />
                  </td>
                  <td className="py-2">
                    <input
                      type="number"
                      value={p.hr_seats_limit}
                      onChange={(e) => {
                        const copy = [...plans];
                        copy[idx] = { ...p, hr_seats_limit: e.target.value };
                        setPlans(copy);
                      }}
                      className="w-16 rounded border border-[#E4E0D8] bg-[#F6F4EF] px-2 py-1"
                    />
                  </td>
                  <td className="py-2">
                    <input
                      type="number"
                      value={p.sourcing_allowance}
                      onChange={(e) => {
                        const copy = [...plans];
                        copy[idx] = { ...p, sourcing_allowance: e.target.value };
                        setPlans(copy);
                      }}
                      className="w-20 rounded border border-[#E4E0D8] bg-[#F6F4EF] px-2 py-1"
                    />
                  </td>
                  <td className="py-2">
                    <button
                      onClick={() => handlePlanSave(p)}
                      className="rounded-lg bg-[#0B0F17] px-3 py-1 font-semibold text-white hover:bg-[#0F766E]"
                    >
                      Save
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="editorial-card p-6">
        <h2 className="font-grotesk text-base font-bold">Withdrawal &amp; Escrow Escalations ({withdrawals.length})</h2>
        <div className="mt-4 space-y-2">
          {withdrawals.map((w) => (
            <div key={w.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4E0D8] p-3.5 text-xs">
              <div>
                <p className="font-bold">{w.candidate_name} · {w.job_title} [{w.status}]</p>
                <p className="text-[#525B6C]">{w.reason} — {w.proof_text}</p>
              </div>
              {w.status === "pending" && (
                <button
                  onClick={() =>
                    apiRequest(`/deposits/withdrawals/${w.id}/decide`, {
                      method: "POST",
                      body: JSON.stringify({ decision: "approved", review_note: "Admin approved" }),
                    }).then(loadAll)
                  }
                  className="inline-flex items-center gap-1 rounded-xl bg-[#0F766E] px-3 py-1.5 font-semibold text-white"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Approve Refund
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
