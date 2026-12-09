import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Calendar,
  CheckCircle2,
  Copy,
  ExternalLink,
  FilePlus2,
  MapPin,
  PauseCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
  XCircle,
} from "lucide-react";
import { apiRequest, formatINR, formatLPA } from "../api/client";
import { AtsSemiGauge } from "../components/AtsSemiGauge";
import { Layout } from "../components/Layout";
import { MembershipBadge, PipelineStepper } from "../components/PipelineStepper";
import { SeoHead } from "../components/SeoHead";
import { useAuth } from "../context/AuthContext";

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
  const [withdrawError, setWithdrawError] = useState("");
  const [withdrawBusy, setWithdrawBusy] = useState(false);
  const [rescheduleDrafts, setRescheduleDrafts] = useState<Record<number, string>>({});
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpBusy, setOtpBusy] = useState(false);
  const [feedback, setFeedback] = useState("");

  const handleSendVerificationOtp = async () => {
    setFeedback("");
    setOtpBusy(true);
    try {
      const res = await apiRequest<{ message: string }>("/profiles/candidate/send-verification-otp", {
        method: "POST",
      });
      setOtpSent(true);
      setFeedback(res.message);
    } catch (err: any) {
      setFeedback(err.message);
    } finally {
      setOtpBusy(false);
    }
  };

  const handleVerifyEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (otpCode.trim().length < 6) {
      setFeedback("Enter the 6-digit OTP sent to your email.");
      return;
    }
    setFeedback("");
    setOtpBusy(true);
    try {
      const res = await apiRequest<any>("/profiles/candidate/verify-email-otp", {
        method: "POST",
        body: JSON.stringify({ code: otpCode.trim() }),
      });
      setOtpCode("");
      setOtpSent(false);
      setFeedback(
        res.upgraded_to_verified
          ? "Email OTP verified! Upgraded from Free Candidate to Verified Candidate."
          : "Email OTP verified! Verified badge is now active."
      );
      refreshUser();
      loadAll();
    } catch (err: any) {
      setFeedback(err.message);
    } finally {
      setOtpBusy(false);
    }
  };

  const handleInterviewRespond = async (
    interviewId: number,
    candidate_response: "confirmed" | "reschedule_requested"
  ) => {
    setFeedback("");
    try {
      const reason = (rescheduleDrafts[interviewId] || "").trim();
      if (candidate_response === "reschedule_requested" && reason.length < 3) {
        setFeedback("Please enter a short reschedule reason (at least 3 characters).");
        return;
      }
      await apiRequest(`/interviews/${interviewId}/respond`, {
        method: "POST",
        body: JSON.stringify({
          candidate_response,
          reschedule_reason: candidate_response === "reschedule_requested" ? reason : "",
        }),
      });
      setFeedback(
        candidate_response === "confirmed"
          ? "Interview attendance confirmed! Recruiter notified via outbox."
          : "Reschedule request sent to recruiter."
      );
      loadAll();
    } catch (err: any) {
      setFeedback(err.message);
    }
  };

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
    setWithdrawError("");
    if (withdrawReason.trim().length < 3) {
      setWithdrawError("Please enter a clear withdrawal reason (at least 3 characters).");
      return;
    }
    if (withdrawProof.trim().length < 5) {
      setWithdrawError("Please enter supporting proof details (at least 5 characters).");
      return;
    }
    setWithdrawBusy(true);
    try {
      const res = await apiRequest<any>(`/applications/${withdrawTarget.id}/withdraw`, {
        method: "POST",
        body: JSON.stringify({
          reason: withdrawReason.trim(),
          proof_text: withdrawProof.trim(),
        }),
      });
      setFeedback(
        `Withdrawal submitted (${res.withdrawal_request.status.toUpperCase()} — awaiting Admin final decision). AI Assessment: ${res.withdrawal_request.ai_evaluation.rationale}`
      );
      setWithdrawTarget(null);
      setWithdrawProof("");
      loadAll();
      refreshUser();
    } catch (err: any) {
      setWithdrawError(err.message || "Could not submit withdrawal proof");
    } finally {
      setWithdrawBusy(false);
    }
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
            Edit &amp; Parse Online Resume
          </Link>
          <button onClick={openOutbox} className="rounded-xl bg-[#0B0F17] px-4 py-2 text-xs font-semibold text-white">
            View Email Outbox
          </button>
        </div>
      </div>

      {!user.candidate_profile?.is_verified && (
        <div className="editorial-card flex flex-wrap items-center justify-between gap-3 border-emerald-200 bg-emerald-50/60 p-4 text-xs">
          <div>
            <p className="font-grotesk text-sm font-bold text-[#12161F]">
              Verify Your Email to Unlock Verified Candidate Status (₹0)
            </p>
            <p className="text-[#525B6C]">
              Send a 6-digit verification OTP to <strong>{user.email}</strong> via SMTP to upgrade from Free to Verified Candidate.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={otpBusy}
              onClick={handleSendVerificationOtp}
              className="rounded-xl bg-[#0F766E] px-3.5 py-2 font-semibold text-white hover:bg-[#0D5F59] disabled:opacity-50"
            >
              {otpBusy ? "Sending..." : otpSent ? "Resend OTP" : "Send Email OTP"}
            </button>
            {otpSent && (
              <form onSubmit={handleVerifyEmailOtp} className="flex items-center gap-2">
                <input
                  required
                  minLength={6}
                  maxLength={12}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="6-digit OTP"
                  className="w-32 rounded-xl border border-[#E4E0D8] bg-white px-2.5 py-2 font-mono-code tracking-widest"
                />
                <button
                  type="submit"
                  disabled={otpBusy}
                  className="rounded-xl bg-[#0B0F17] px-3.5 py-2 font-semibold text-white disabled:opacity-50"
                >
                  Verify OTP
                </button>
              </form>
            )}
          </div>
        </div>
      )}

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
                  {!["Joined", "Rejected", "Withdrawn", "Pending Payment"].includes(app.status) && (
                    <button
                      onClick={() => {
                        setWithdrawError("");
                        setWithdrawTarget(app);
                      }}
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
              minLength={5}
              rows={3}
              value={withdrawProof}
              onChange={(e) => setWithdrawProof(e.target.value)}
              placeholder="Supporting details (at least 5 characters: offer letter ref, medical emergency, or delay details)..."
              className="w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5 text-xs"
            />
            {withdrawError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{withdrawError}</div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setWithdrawTarget(null)} className="rounded-xl border px-4 py-2 text-xs">
                Cancel
              </button>
              <button type="submit" disabled={withdrawBusy} className="rounded-xl bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                {withdrawBusy ? "Submitting..." : "Submit for Admin Review"}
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
                <div key={iv.id} className="space-y-2 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-[#12161F]">
                      {iv.round_type} · {iv.job_title}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[10px] font-semibold uppercase text-[#12161F]">
                        {iv.interview_mode === "offline" ? (
                          <><MapPin className="h-3 w-3 text-[#C27803]" /> Offline</>
                        ) : (
                          <><Video className="h-3 w-3 text-[#0F766E]" /> Online</>
                        )}
                      </span>
                      <span className="font-mono-code rounded bg-white px-2 py-0.5 text-[10px] font-semibold uppercase text-[#12161F]">
                        {iv.status || "scheduled"}
                      </span>
                      <span className="font-mono-code rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-900">
                        {iv.candidate_response || "pending"}
                      </span>
                    </div>
                  </div>
                  <p className="text-[#525B6C]">
                    {iv.company_name} · {new Date(iv.scheduled_at).toLocaleString()} ({iv.duration_minutes}m)
                  </p>
                  {iv.interview_mode === "offline" ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-2.5 py-2">
                      <span className="text-[#12161F]">
                        <strong>Venue:</strong> {iv.meeting_link_or_location}
                      </span>
                      <a
                        href={
                          iv.maps_url ||
                          `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(iv.meeting_link_or_location)}`
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-md bg-[#0F766E] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0D5F59]"
                      >
                        <MapPin className="h-3 w-3" /> Open in Google Maps <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  ) : (
                    <a
                      href={iv.meeting_link_or_location}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono-code text-[11px] text-[#0F766E] underline"
                    >
                      <Video className="h-3 w-3" /> {iv.meeting_link_or_location}
                    </a>
                  )}
                  {iv.reschedule_reason && (
                    <p className="text-[11px] text-amber-800">
                      <strong>Reschedule Note:</strong> {iv.reschedule_reason}
                    </p>
                  )}
                  {iv.feedback && (
                    <div className="rounded-lg border border-emerald-200 bg-white p-2.5 text-[11px]">
                      <strong>Interviewer Feedback</strong>
                      {iv.interview_score ? ` (${iv.interview_score}/10)` : ""}: {iv.feedback}
                    </div>
                  )}
                  {iv.status !== "cancelled" && iv.status !== "completed" && (
                    <div className="space-y-1.5 border-t border-[#E4E0D8] pt-2">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleInterviewRespond(iv.id, "confirmed")}
                          className="rounded-lg bg-[#0F766E] px-3 py-1 font-semibold text-white"
                        >
                          Confirm Attendance
                        </button>
                        <input
                          value={rescheduleDrafts[iv.id] || ""}
                          onChange={(e) =>
                            setRescheduleDrafts((prev) => ({ ...prev, [iv.id]: e.target.value }))
                          }
                          placeholder="Reason if requesting new time..."
                          className="min-w-[160px] flex-1 rounded-lg border border-[#E4E0D8] bg-white px-2 py-1"
                        />
                        <button
                          type="button"
                          onClick={() => handleInterviewRespond(iv.id, "reschedule_requested")}
                          className="rounded-lg border border-[#E4E0D8] bg-white px-3 py-1 font-semibold text-[#12161F] hover:bg-amber-50"
                        >
                          Request Reschedule
                        </button>
                      </div>
                    </div>
                  )}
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
  const [jMinAts, setJMinAts] = useState("50");
  const [jDesc, setJDesc] = useState("");
  const [atsData, setAtsData] = useState<any>(null);
  const [atsError, setAtsError] = useState("");
  const [atsPage, setAtsPage] = useState(1);
  const [atsViewMode, setAtsViewMode] = useState<"cards" | "table">("cards");
  const [atsWithAiNote, setAtsWithAiNote] = useState(false);
  const [contextDrafts, setContextDrafts] = useState<Record<number, string>>({});
  const [ivManageTarget, setIvManageTarget] = useState<any>(null);
  const [ivManageStatus, setIvManageStatus] = useState("completed");
  const [ivManageMode, setIvManageMode] = useState<"online" | "offline">("online");
  const [ivManageDate, setIvManageDate] = useState("");
  const [ivManageLink, setIvManageLink] = useState("");
  const [ivManageFeedback, setIvManageFeedback] = useState("");
  const [ivManageScore, setIvManageScore] = useState("8");
  const [jQual, setJQual] = useState("2+ years practical engineering experience.");
  const [jResp, setJResp] = useState<string[]>([]);
  const [jSoft, setJSoft] = useState<string[]>([]);
  const [jQuestions, setJQuestions] = useState<string[]>([]);

  // Interview form
  const [ivRound, setIvRound] = useState("Technical Interview");
  const [ivMode, setIvMode] = useState<"online" | "offline">("online");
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

  const loadAts = async (jobId: number, pageNum = 1, minScoreOverride?: number, withAiOverride?: boolean) => {
    setAtsError("");
    const useAi = withAiOverride !== undefined ? withAiOverride : atsWithAiNote;
    try {
      const res = await apiRequest<any>(`/ai/jobs/${jobId}/ats-applicants`, {
        query: {
          page: pageNum,
          page_size: 25,
          min_score: minScoreOverride,
          with_ai_note: useAi,
        },
      });
      setAtsData(res);
      setAtsPage(res.page || pageNum);
    } catch (err: any) {
      setAtsData(null);
      setAtsError(err.message);
    }
  };

  const handleRecruiterUpdateInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ivManageTarget) return;
    setMsg("");
    try {
      const payload: any = { status: ivManageStatus, interview_mode: ivManageMode };
      if (ivManageDate) payload.scheduled_at = new Date(ivManageDate).toISOString();
      if (ivManageLink.trim()) payload.meeting_link_or_location = ivManageLink.trim();
      if (ivManageFeedback.trim()) payload.feedback = ivManageFeedback.trim();
      if (ivManageStatus === "completed" && ivManageScore) {
        payload.interview_score = Number(ivManageScore);
      }
      await apiRequest(`/interviews/${ivManageTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      setMsg(`Updated interview (${ivManageStatus}) and notified candidate.`);
      setIvManageTarget(null);
      if (selectedJob) selectJob(selectedJob);
      loadSideData();
    } catch (err: any) {
      setMsg(err.message);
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
    loadAts(job.id, 1);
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
        min_ats_score: Number(jMinAts) || 0,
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
    setMsg("");
    try {
      await apiRequest(`/applications/${appId}/stage`, {
        method: "POST",
        body: JSON.stringify({ stage, note: `Updated by recruiter to ${stage}` }),
      });
      setMsg(`Applicant updated to ${stage} (automated email sent).`);
      if (selectedJob) selectJob(selectedJob);
      loadSideData();
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  const handleScheduleInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!interviewTarget) return;
    setMsg("");
    try {
      await apiRequest("/interviews", {
        method: "POST",
        body: JSON.stringify({
          application_id: interviewTarget.id,
          round_type: ivRound,
          interview_mode: ivMode,
          scheduled_at: new Date(ivDate).toISOString(),
          duration_minutes: 45,
          meeting_link_or_location: ivLink,
          interviewer_name: ivPanel,
        }),
      });
      setInterviewTarget(null);
      setMsg(`${ivRound} (${ivMode}) scheduled & candidate notified via Email Outbox!`);
      if (selectedJob) selectJob(selectedJob);
      loadSideData();
    } catch (err: any) {
      setMsg(err.message);
    }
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
              <input type="number" required value={jDeposit} onChange={(e) => setJDeposit(e.target.value)} placeholder="Deposit ₹" className="w-1/3 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
              <input type="number" required value={jSla} onChange={(e) => setJSla(e.target.value)} placeholder="SLA Hrs" className="w-1/3 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
              <input type="number" min={0} max={100} value={jMinAts} onChange={(e) => setJMinAts(e.target.value)} placeholder="Min ATS %" className="w-1/3 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5" />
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
                      <div key={app.id} className="space-y-3 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-4 text-xs">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                to={`/candidates/${app.candidate.slug}?application_id=${app.id}`}
                                className="font-grotesk text-sm font-bold text-[#12161F] hover:text-[#0F766E]"
                              >
                                {app.candidate.full_name}
                              </Link>
                              <span className="font-mono-code rounded-full border border-[#0F766E]/25 bg-white px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#0F766E]">
                                {app.status}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[#525B6C]">
                              AI Fit: <strong className="text-[#0F766E]">{app.ai_match_score}%</strong> · {app.ai_match_summary}
                            </p>
                          </div>
                          <Link
                            to={`/candidates/${app.candidate.slug}?application_id=${app.id}`}
                            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-semibold ${
                              app.status === "Applied"
                                ? "bg-[#0F766E] text-white"
                                : "border border-[#E4E0D8] bg-white text-[#12161F] hover:border-[#0F766E]"
                            }`}
                          >
                            {app.status === "Applied" ? "Review Resume & Projects (Auto Under Review)" : "View Resume, Projects & Skills"}
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                        </div>

                        <PipelineStepper currentStage={app.status} />

                        {(app.interviews || []).length > 0 && (
                          <div className="space-y-1.5 rounded-lg border border-[#E4E0D8] bg-white p-2.5">
                            {app.interviews.map((iv: any) => (
                              <div key={iv.id} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <div>
                                  <span className="font-bold text-[#12161F]">{iv.round_type}</span>{" "}
                                  <span className="rounded bg-[#F6F4EF] px-1.5 py-0.5 font-mono-code text-[10px] uppercase">
                                    {iv.interview_mode || "online"} · {iv.status}
                                  </span>
                                  {iv.interview_mode === "offline" && iv.maps_url && (
                                    <a
                                      href={iv.maps_url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="ml-2 inline-flex items-center gap-0.5 font-semibold text-[#0F766E] underline"
                                    >
                                      <MapPin className="h-3 w-3" /> Maps
                                    </a>
                                  )}
                                  {iv.feedback && (
                                    <span className="ml-2 text-[#525B6C]">
                                      Score {iv.interview_score || "-"}/10: {iv.feedback}
                                    </span>
                                  )}
                                </div>
                                {iv.status !== "completed" && iv.status !== "cancelled" && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setIvManageTarget({ ...iv, candidate_name: app.candidate.full_name });
                                      setIvManageStatus("completed");
                                      setIvManageMode(iv.interview_mode === "offline" ? "offline" : "online");
                                      setIvManageDate(iv.scheduled_at ? iv.scheduled_at.slice(0, 16) : "");
                                      setIvManageLink(iv.meeting_link_or_location || "");
                                      setIvManageFeedback(iv.feedback || "");
                                      setIvManageScore(String(iv.interview_score || 8));
                                    }}
                                    className="rounded-md bg-[#0B0F17] px-2.5 py-1 font-semibold text-white hover:bg-[#0F766E]"
                                  >
                                    Log Interview Result
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {app.status === "Selected" ? (
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 p-3">
                            <div>
                              <p className="font-grotesk text-xs font-bold text-emerald-950">
                                Offer Extended &amp; Selected — Ready for Onboarding
                              </p>
                              <p className="text-[11px] text-emerald-800">
                                Confirm Joining after onboarding day-1 to automatically release any held deposit escrow.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleStageChange(app.id, "Joined")}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F766E] px-4 py-2 font-grotesk font-semibold text-white shadow-sm hover:bg-[#0D5F59]"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Confirm Joined &amp; Release Escrow
                            </button>
                          </div>
                        ) : app.status === "Joined" ? (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-[11px]">
                            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800">
                              <CheckCircle2 className="h-4 w-4 text-[#0F766E]" /> Candidate Onboarded (Joined)
                            </span>
                            {app.escrow && (
                              <span className="font-mono-code rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold uppercase text-emerald-900">
                                Escrow: {app.escrow.escrow_status}
                              </span>
                            )}
                          </div>
                        ) : app.status === "Rejected" || app.status === "Withdrawn" ? (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4E0D8] bg-white px-3 py-2 text-[11px] text-[#525B6C]">
                            <span>Final Pipeline State: <strong>{app.status}</strong></span>
                            {app.escrow && (
                              <span className="font-mono-code rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold uppercase">
                                Escrow: {app.escrow.escrow_status}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E4E0D8] pt-2.5">
                            {app.status === "Applied" ? (
                              <span className="text-[11px] text-[#525B6C]">
                                Open <strong>Review Resume &amp; Projects</strong> above (or run AI Review in ATS below) to move to <strong>Under Review</strong>.
                              </span>
                            ) : app.status === "Under Review" ? (
                              <>
                                <span className="text-[11px] font-medium text-[#12161F]">
                                  Under Review complete — decide whether to pass candidate for interview:
                                </span>
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleStageChange(app.id, "Shortlisted")}
                                    className="rounded-lg bg-[#0F766E] px-3.5 py-1.5 font-semibold text-white hover:bg-[#0D5F59]"
                                  >
                                    ✓ Pass for Interview (Shortlist)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleStageChange(app.id, "Rejected")}
                                    className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-1.5 font-semibold text-red-700 hover:bg-red-100"
                                  >
                                    ✕ Do Not Pass (Reject)
                                  </button>
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setIvRound("Technical Interview");
                                      setIvMode("online");
                                      setIvLink("https://meet.jobbers.local/interview-room");
                                      setInterviewTarget(app);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#0B0F17] px-3 py-1.5 font-semibold text-white"
                                  >
                                    <Calendar className="h-3 w-3" /> Schedule Tech Interview
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setIvRound("HR Interview");
                                      setIvMode("online");
                                      setIvLink("https://meet.jobbers.local/hr-round");
                                      setInterviewTarget(app);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#E4E0D8] bg-white px-3 py-1.5 font-semibold text-[#12161F] hover:border-[#0F766E]"
                                  >
                                    <Calendar className="h-3 w-3" /> Schedule HR Interview
                                  </button>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  {!app.has_completed_interview && (
                                    <span className="text-[10px] text-[#525B6C]">
                                      Log completed interview result to unlock Select Candidate
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    disabled={!app.has_completed_interview}
                                    onClick={() => handleStageChange(app.id, "Selected")}
                                    className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    Select Candidate
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleStageChange(app.id, "Rejected")}
                                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 font-semibold text-red-700 hover:bg-red-100"
                                  >
                                    Reject
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Plan-Tiered Applicant ATS Panel (Semi-Circular Gauge + Skills & Projects Comparison) */}
              <div className="editorial-card p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-1.5 font-grotesk text-base font-bold">
                      <Sparkles className="h-4 w-4 text-[#0F766E]" /> Applicant ATS Review ({selectedJob.title})
                    </h3>
                    <p className="text-[11px] text-[#525B6C]">
                      Compares applicant skills &amp; portfolio projects against job requirements.
                    </p>
                  </div>
                  {atsData && (
                    <div className="flex items-center gap-2 text-xs">
                      {atsData.mode === "threshold_paginated" && (
                        <label className="flex items-center gap-1.5 rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-1">
                          <span>Min ATS %</span>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={selectedJob.min_ats_score ?? 0}
                            onChange={(e) => {
                              const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                              setSelectedJob({ ...selectedJob, min_ats_score: val });
                              apiRequest(`/jobs/${selectedJob.id}`, {
                                method: "PATCH",
                                body: JSON.stringify({ min_ats_score: val }),
                              }).then(() => loadAts(selectedJob.id, 1, val));
                            }}
                            className="w-14 rounded border bg-white px-1.5 py-0.5 text-center font-mono-code"
                          />
                        </label>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          apiRequest<any>(`/ai/jobs/${selectedJob.id}/ai-under-review`, { method: "POST" })
                            .then((r) => {
                              setMsg(`AI Under Review completed for ${r.reviewed_count} applicant(s).`);
                              selectJob(selectedJob);
                            })
                            .catch((e: any) => setMsg(e.message));
                        }}
                        className="rounded-lg bg-[#0F766E] px-2.5 py-1 font-semibold text-white hover:bg-[#0D5F59]"
                      >
                        Run AI Under Review
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !atsWithAiNote;
                          setAtsWithAiNote(next);
                          loadAts(selectedJob.id, atsPage, undefined, next);
                        }}
                        className={`rounded-lg border px-2.5 py-1 font-semibold ${
                          atsWithAiNote ? "border-[#0F766E] bg-emerald-50 text-[#0F766E]" : "border-[#E4E0D8] hover:bg-[#F6F4EF]"
                        }`}
                      >
                        {atsWithAiNote ? "NVIDIA Perplexity Note: ON" : "Add NVIDIA Perplexity Note"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAtsViewMode(atsViewMode === "cards" ? "table" : "cards")}
                        className="rounded-lg border border-[#E4E0D8] px-2.5 py-1 font-semibold hover:bg-[#F6F4EF]"
                      >
                        {atsViewMode === "cards" ? "Structured Table" : "Gauge Cards"}
                      </button>
                    </div>
                  )}
                </div>

                {atsError ? (
                  <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                    <strong>
                      {atsError.toLowerCase().includes("startup") || atsError.toLowerCase().includes("plan")
                        ? "Plan Entitlement:"
                        : "ATS Notice:"}
                    </strong>{" "}
                    {atsError}
                    {atsError === "Not Found" && (
                      <span className="mt-1 block text-[11px] text-amber-800">
                        Restart the FastAPI backend server (`uvicorn`) so the latest `/ai/jobs/.../ats-applicants` route is active.
                      </span>
                    )}
                  </div>
                ) : atsData ? (
                  <>
                    {atsData.items.length === 0 ? (
                      <p className="mt-3 text-xs text-[#525B6C]">
                        No applicants meet the current minimum ATS threshold ({atsData.min_ats_score}%).
                      </p>
                    ) : atsViewMode === "table" ? (
                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#E4E0D8] text-[#525B6C]">
                              <th className="py-2">Applicant</th>
                              <th className="py-2">ATS</th>
                              <th className="py-2">Matched Skills</th>
                              <th className="py-2">Project Overlap</th>
                              <th className="py-2">Stage</th>
                            </tr>
                          </thead>
                          <tbody>
                            {atsData.items.map((item: any) => (
                              <tr key={item.application_id} className="border-b border-[#E4E0D8]/60">
                                <td className="py-2 font-semibold">
                                  <Link to={`/candidates/${item.slug}`} className="hover:text-[#0F766E]">
                                    {item.full_name}
                                  </Link>
                                </td>
                                <td className="py-2 font-mono-code font-bold text-[#0F766E]">{item.score}%</td>
                                <td className="py-2">{(item.matched_skills || []).join(", ") || "None"}</td>
                                <td className="py-2">
                                  {(item.matched_projects || []).map((p: any) => p.title).join(", ") || "None"}
                                </td>
                                <td className="py-2">{item.application_status}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="mt-4 space-y-3">
                        {atsData.items.map((item: any) => (
                          <div key={item.application_id} className="flex items-start justify-between gap-4 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-4 text-xs">
                            <div className="flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <Link
                                  to={`/candidates/${item.slug}?application_id=${item.application_id}`}
                                  className="font-grotesk text-sm font-bold text-[#12161F] hover:text-[#0F766E]"
                                >
                                  {item.full_name}
                                </Link>
                                <span className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-[#525B6C]">
                                  {item.application_status}
                                </span>
                                {item.application_status === "Under Review" && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleStageChange(item.application_id, "Shortlisted")}
                                      className="rounded bg-[#0F766E] px-2 py-0.5 text-[10px] font-semibold text-white"
                                    >
                                      ✓ Pass for Interview
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleStageChange(item.application_id, "Rejected")}
                                      className="rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700"
                                    >
                                      ✕ Reject
                                    </button>
                                  </>
                                )}
                              </div>
                              <p className="text-[#525B6C]">{item.summary}</p>
                              <div className="flex flex-wrap gap-1">
                                {(item.matched_skills || []).map((sk: string) => (
                                  <span key={sk} className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-900">
                                    ✓ {sk}
                                  </span>
                                ))}
                                {(item.missing_skills || []).map((sk: string) => (
                                  <span key={sk} className="rounded bg-slate-200 px-2 py-0.5 text-[10px] text-slate-700">
                                    Missing: {sk}
                                  </span>
                                ))}
                              </div>
                              {(item.matched_projects || []).length > 0 && (
                                <p className="text-[11px] text-[#12161F]">
                                  <strong>Matching Projects:</strong>{" "}
                                  {item.matched_projects.map((p: any) => `${p.title} (${p.matched_technologies.join(", ")})`).join(" · ")}
                                </p>
                              )}
                              {item.ats_ai_note && (
                                <p className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-[11px] text-[#12161F]">
                                  <strong className="text-[#0F766E]">{item.ats_ai_provider || "NVIDIA Perplexity"}:</strong> {item.ats_ai_note}
                                </p>
                              )}
                            </div>
                            <AtsSemiGauge score={item.score} />
                          </div>
                        ))}
                      </div>
                    )}
                    {atsData.total_pages > 1 && (
                      <div className="mt-4 flex items-center justify-between border-t border-[#E4E0D8] pt-3 text-xs">
                        <span className="text-[#525B6C]">
                          Page {atsData.page} of {atsData.total_pages} ({atsData.total} applicants)
                        </span>
                        <div className="flex gap-2">
                          <button
                            disabled={atsPage <= 1}
                            onClick={() => loadAts(selectedJob.id, atsPage - 1)}
                            className="rounded-lg border px-3 py-1 font-semibold disabled:opacity-40"
                          >
                            Prev 25
                          </button>
                          <button
                            disabled={atsPage >= atsData.total_pages}
                            onClick={() => loadAts(selectedJob.id, atsPage + 1)}
                            className="rounded-lg border px-3 py-1 font-semibold disabled:opacity-40"
                          >
                            Next 25
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                ) : null}
              </div>

              {/* LinkedIn-Style Top 10 Opted-In Candidate Discovery */}
              <div className="editorial-card p-6">
                <h3 className="flex items-center gap-1.5 font-grotesk text-base font-bold">
                  <Users className="h-4 w-4 text-[#0F766E]" /> Top 10 Recommended Opted-In Candidates (Discovery)
                </h3>
                <div className="mt-3 space-y-2.5">
                  {aiMatches.slice(0, 10).map((m) => (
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

      {/* Scheduled Interviews Management (Reschedule, Cancel, Complete & Log Feedback) */}
      <section className="editorial-card p-6">
        <h2 className="flex items-center gap-2 font-grotesk text-base font-bold">
          <Calendar className="h-4 w-4 text-[#0F766E]" /> Scheduled Interviews ({interviews.length})
        </h2>
        <div className="mt-3 space-y-2.5">
          {interviews.length === 0 ? (
            <p className="text-xs text-[#525B6C]">No interviews scheduled yet. Schedule one from any applicant card above.</p>
          ) : (
            interviews.map((iv) => (
              <div key={iv.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-3.5 text-xs">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[#12161F]">
                      {iv.candidate_name} · {iv.round_type} ({iv.job_title})
                    </span>
                    <span className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[10px] font-semibold uppercase">
                      {iv.interview_mode === "offline" ? (
                        <><MapPin className="h-3 w-3 text-[#C27803]" /> Offline</>
                      ) : (
                        <><Video className="h-3 w-3 text-[#0F766E]" /> Online</>
                      )}
                    </span>
                    <span className="font-mono-code rounded bg-white px-2 py-0.5 text-[10px] font-semibold uppercase">
                      {iv.status || "scheduled"}
                    </span>
                    <span className="font-mono-code rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-900">
                      Candidate: {iv.candidate_response || "pending"}
                    </span>
                  </div>
                  <p className="text-[#525B6C]">
                    {new Date(iv.scheduled_at).toLocaleString()} ({iv.duration_minutes}m) · Panel: {iv.interviewer_name} ·{" "}
                    <span className="font-mono-code text-[#0F766E]">{iv.meeting_link_or_location}</span>
                    {iv.interview_mode === "offline" && (
                      <a
                        href={
                          iv.maps_url ||
                          `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(iv.meeting_link_or_location)}`
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="ml-2 inline-flex items-center gap-1 font-semibold text-[#0F766E] underline"
                      >
                        Open Maps <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </p>
                  {iv.reschedule_reason && (
                    <p className="text-[11px] text-amber-800">
                      <strong>Reschedule Note:</strong> {iv.reschedule_reason}
                    </p>
                  )}
                  {iv.feedback && (
                    <p className="text-[11px] text-[#12161F]">
                      <strong>Feedback ({iv.interview_score || "-"}/10):</strong> {iv.feedback}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIvManageTarget(iv);
                      setIvManageStatus(iv.status === "scheduled" ? "completed" : iv.status || "rescheduled");
                      setIvManageMode(iv.interview_mode === "offline" ? "offline" : "online");
                      setIvManageDate(iv.scheduled_at ? iv.scheduled_at.slice(0, 16) : "");
                      setIvManageLink(iv.meeting_link_or_location || "");
                      setIvManageFeedback(iv.feedback || "");
                      setIvManageScore(String(iv.interview_score || 8));
                    }}
                    className="rounded-lg bg-[#0B0F17] px-3 py-1.5 font-semibold text-white hover:bg-[#0F766E]"
                  >
                    Manage / Log Outcome
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Withdrawal Review Queue (Company adds context; Admin makes final decision) */}
      {withdrawals.length > 0 && (
        <section className="editorial-card p-6">
          <h2 className="font-grotesk text-base font-bold">Withdrawal Requests (Add Context for Admin Review)</h2>
          <div className="mt-3 space-y-3">
            {withdrawals.map((w) => (
              <div key={w.id} className="space-y-2 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold">
                    {w.candidate_name} · {w.job_title} ({w.status.toUpperCase()})
                  </p>
                  <span className="font-mono-code rounded bg-white px-2 py-0.5 text-[10px] font-semibold">
                    Escrow: {w.escrow_status || "n/a"}
                  </span>
                </div>
                <p className="text-[#525B6C]">{w.reason} · Proof: {w.proof_text}</p>
                {w.company_context && (
                  <p className="text-[#12161F]"><strong>Company Context:</strong> {w.company_context}</p>
                )}
                {w.status === "pending" && (
                  <div className="flex gap-2">
                    <input
                      value={contextDrafts[w.id] || ""}
                      onChange={(e) => setContextDrafts({ ...contextDrafts, [w.id]: e.target.value })}
                      placeholder="Add optional company context for Admin..."
                      className="flex-1 rounded-lg border border-[#E4E0D8] bg-white px-2.5 py-1.5"
                    />
                    <button
                      onClick={() => {
                        const txt = (contextDrafts[w.id] || "").trim();
                        if (txt.length < 3) return;
                        apiRequest(`/deposits/withdrawals/${w.id}/context`, {
                          method: "POST",
                          body: JSON.stringify({ company_context: txt }),
                        }).then(() => {
                          setMsg("Added company context for Admin review.");
                          loadSideData();
                        });
                      }}
                      className="rounded-lg bg-[#0B0F17] px-3 py-1.5 font-semibold text-white"
                    >
                      Save Context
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
            <select value={ivRound} onChange={(e) => setIvRound(e.target.value)} className="w-full rounded-xl border bg-[#F6F4EF] p-2.5 font-semibold">
              <option>Technical Interview</option>
              <option>HR Interview</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setIvMode("online");
                  if (!ivLink || !ivLink.startsWith("http")) setIvLink("https://meet.jobbers.local/interview-room");
                }}
                className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 font-semibold ${
                  ivMode === "online" ? "border-[#0F766E] bg-emerald-50 text-[#0F766E]" : "border-[#E4E0D8] bg-[#F6F4EF]"
                }`}
              >
                <Video className="h-3.5 w-3.5" /> Online Meeting
              </button>
              <button
                type="button"
                onClick={() => {
                  setIvMode("offline");
                  if (ivLink.startsWith("http")) {
                    setIvLink(user.company_profile?.primary_location || "Astra AI Labs, Indiranagar 100ft Rd, Bengaluru");
                  }
                }}
                className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 font-semibold ${
                  ivMode === "offline" ? "border-[#C27803] bg-amber-50 text-[#C27803]" : "border-[#E4E0D8] bg-[#F6F4EF]"
                }`}
              >
                <MapPin className="h-3.5 w-3.5" /> Offline Venue
              </button>
            </div>
            <input type="datetime-local" value={ivDate} onChange={(e) => setIvDate(e.target.value)} className="w-full rounded-xl border bg-[#F6F4EF] p-2.5" />
            <input
              required
              value={ivLink}
              onChange={(e) => setIvLink(e.target.value)}
              placeholder={ivMode === "online" ? "Meeting URL (e.g. Google Meet / Zoom link)" : "Full office / venue address for Google Maps"}
              className="w-full rounded-xl border bg-[#F6F4EF] p-2.5"
            />
            {ivMode === "offline" && ivLink.trim().length >= 3 && (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ivLink.trim())}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F766E] underline"
              >
                <MapPin className="h-3 w-3" /> Preview Google Maps Location <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <input required value={ivPanel} onChange={(e) => setIvPanel(e.target.value)} placeholder="Interviewer Name" className="w-full rounded-xl border bg-[#F6F4EF] p-2.5" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setInterviewTarget(null)} className="rounded-xl border px-4 py-2">Cancel</button>
              <button type="submit" className="rounded-xl bg-[#0F766E] px-4 py-2 font-semibold text-white">Send Invitation</button>
            </div>
          </form>
        </div>
      )}

      {/* Manage / Reschedule / Complete Interview Modal */}
      {ivManageTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0F17]/60 p-4">
          <form onSubmit={handleRecruiterUpdateInterview} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 text-xs shadow-2xl">
            <h3 className="font-grotesk text-base font-bold">
              Manage Interview — {ivManageTarget.candidate_name}
            </h3>
            <select
              value={ivManageStatus}
              onChange={(e) => setIvManageStatus(e.target.value)}
              className="w-full rounded-xl border bg-[#F6F4EF] p-2.5 font-semibold"
            >
              <option value="completed">Mark Completed (Log Feedback &amp; Score)</option>
              <option value="rescheduled">Reschedule Date/Time</option>
              <option value="cancelled">Cancel Interview</option>
              <option value="scheduled">Keep Scheduled</option>
            </select>
            {(ivManageStatus === "rescheduled" || ivManageStatus === "scheduled") && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIvManageMode("online")}
                    className={`rounded-xl border py-2 font-semibold ${
                      ivManageMode === "online" ? "border-[#0F766E] bg-emerald-50 text-[#0F766E]" : "border-[#E4E0D8] bg-[#F6F4EF]"
                    }`}
                  >
                    Online
                  </button>
                  <button
                    type="button"
                    onClick={() => setIvManageMode("offline")}
                    className={`rounded-xl border py-2 font-semibold ${
                      ivManageMode === "offline" ? "border-[#C27803] bg-amber-50 text-[#C27803]" : "border-[#E4E0D8] bg-[#F6F4EF]"
                    }`}
                  >
                    Offline (Maps)
                  </button>
                </div>
                <input
                  type="datetime-local"
                  value={ivManageDate}
                  onChange={(e) => setIvManageDate(e.target.value)}
                  className="w-full rounded-xl border bg-[#F6F4EF] p-2.5"
                />
                <input
                  value={ivManageLink}
                  onChange={(e) => setIvManageLink(e.target.value)}
                  placeholder={ivManageMode === "offline" ? "Office / venue address for Maps" : "Updated meeting URL"}
                  className="w-full rounded-xl border bg-[#F6F4EF] p-2.5"
                />
              </>
            )}
            {ivManageStatus === "completed" && (
              <div className="flex items-center gap-2">
                <span className="font-semibold">Score (1-10):</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={ivManageScore}
                  onChange={(e) => setIvManageScore(e.target.value)}
                  className="w-20 rounded-xl border bg-[#F6F4EF] p-2"
                />
              </div>
            )}
            <textarea
              rows={3}
              value={ivManageFeedback}
              onChange={(e) => setIvManageFeedback(e.target.value)}
              placeholder="Interviewer notes or candidate feedback..."
              className="w-full rounded-xl border bg-[#F6F4EF] p-2.5"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setIvManageTarget(null)} className="rounded-xl border px-4 py-2">
                Close
              </button>
              <button type="submit" className="rounded-xl bg-[#0F766E] px-4 py-2 font-semibold text-white">
                Save Update
              </button>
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
  const [artTopic, setArtTopic] = useState("How to write verifiable project bullets for technical ATS screening");
  const [artCategory, setArtCategory] = useState("Interview Prep");
  const [artTitle, setArtTitle] = useState("");
  const [artSummary, setArtSummary] = useState("");
  const [artContent, setArtContent] = useState("");
  const [artTags, setArtTags] = useState("ATS, Projects, Interviews");
  const [artBusy, setArtBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const handleDraftArticle = async () => {
    setArtBusy(true);
    setMsg("");
    try {
      const res = await apiRequest<any>("/admin/articles/draft-ai", {
        method: "POST",
        body: JSON.stringify({ topic: artTopic, category: artCategory }),
      });
      setArtTitle(res.title || "");
      setArtSummary(res.summary || "");
      setArtContent(res.content || "");
      setArtTags((res.tags || []).join(", "));
      setMsg(`Drafted career article via ${res.provider}. Review & publish below.`);
    } catch (err: any) {
      setMsg(err.message);
    } finally {
      setArtBusy(false);
    }
  };

  const handlePublishArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    try {
      await apiRequest("/admin/articles", {
        method: "POST",
        body: JSON.stringify({
          title: artTitle,
          category: artCategory,
          summary: artSummary,
          content: artContent,
          tags: artTags.split(",").map((s) => s.trim()).filter(Boolean),
        }),
      });
      setMsg(`Published career guide "${artTitle}" to /resources!`);
      setArtTitle("");
      setArtSummary("");
      setArtContent("");
    } catch (err: any) {
      setMsg(err.message);
    }
  };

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

      <section className="editorial-card space-y-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-grotesk text-base font-bold">Editable Demo Plans &amp; Limits</h2>
            <p className="mt-0.5 text-xs text-[#525B6C]">
              Candidate plans edit only candidate pricing/credits (no HR seat fields). Company plans edit seats, jobs, and sourcing.
            </p>
          </div>
          <button
            onClick={() =>
              apiRequest<any>("/deposits/check-sla", { method: "POST" }).then((r) =>
                setMsg(`SLA Audit complete: ${r.processed_count} expired deposit(s) refunded.`)
              )
            }
            className="rounded-xl bg-[#0B0F17] px-3.5 py-2 text-xs font-semibold text-white"
          >
            Run SLA Buffer Refund Check
          </button>
        </div>

        <div>
          <h3 className="font-grotesk text-xs font-bold uppercase tracking-wider text-[#0F766E]">Candidate Plans</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E4E0D8] text-[#525B6C]">
                  <th className="py-2">Plan</th>
                  <th className="py-2">Price (₹)</th>
                  <th className="py-2">AI Credits / mo</th>
                  <th className="py-2">Verification Rule</th>
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {plans
                  .map((p, idx) => ({ p, idx }))
                  .filter(({ p }) => p.role_type === "candidate")
                  .map(({ p, idx }) => (
                    <tr key={p.id} className="border-b border-[#E4E0D8]/60">
                      <td className="py-2 font-semibold">{p.name}</td>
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
                      <td className="py-2 text-[#525B6C]">
                        {p.is_purchasable ? "Optional AI tools only" : "Admin-granted (Not sold)"}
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
        </div>

        <div>
          <h3 className="font-grotesk text-xs font-bold uppercase tracking-wider text-[#0F766E]">Company Plans</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E4E0D8] text-[#525B6C]">
                  <th className="py-2">Plan</th>
                  <th className="py-2">Price (₹)</th>
                  <th className="py-2">Credits/mo</th>
                  <th className="py-2">HR Seats</th>
                  <th className="py-2">Sourcing</th>
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {plans
                  .map((p, idx) => ({ p, idx }))
                  .filter(({ p }) => p.role_type === "recruiter")
                  .map(({ p, idx }) => (
                    <tr key={p.id} className="border-b border-[#E4E0D8]/60">
                      <td className="py-2 font-semibold">{p.name}</td>
                      <td className="py-2">
                        <input
                          type="number"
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
        </div>
      </section>

      <section className="editorial-card p-6">
        <h2 className="font-grotesk text-base font-bold">Withdrawal &amp; Escrow Escalations ({withdrawals.length})</h2>
        <div className="mt-4 space-y-2">
          {withdrawals.map((w) => (
            <div key={w.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4E0D8] p-3.5 text-xs">
              <div className="space-y-1">
                <p className="font-bold">
                  {w.candidate_name} · {w.job_title} ({w.company_name}) [{w.status.toUpperCase()}]
                </p>
                <p className="text-[#525B6C]">Reason: {w.reason} · Proof: {w.proof_text}</p>
                {w.ai_evaluation?.rationale && (
                  <p className="text-[11px] text-[#0F766E]">
                    AI Assist ({w.ai_evaluation.recommendation}): {w.ai_evaluation.rationale}
                  </p>
                )}
                {w.company_context && (
                  <p className="text-[11px] text-[#12161F]">
                    <strong>Company Context:</strong> {w.company_context}
                  </p>
                )}
              </div>
              {w.status === "pending" && (
                <div className="flex gap-2">
                  <button
                    onClick={() =>
                      apiRequest(`/deposits/withdrawals/${w.id}/decide`, {
                        method: "POST",
                        body: JSON.stringify({ decision: "approved", review_note: "Admin approved after reviewing proof" }),
                      }).then(loadAll)
                    }
                    className="inline-flex items-center gap-1 rounded-xl bg-[#0F766E] px-3 py-1.5 font-semibold text-white"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve Refund
                  </button>
                  <button
                    onClick={() =>
                      apiRequest(`/deposits/withdrawals/${w.id}/decide`, {
                        method: "POST",
                        body: JSON.stringify({ decision: "rejected", review_note: "Admin rejected insufficient proof" }),
                      }).then(loadAll)
                    }
                    className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 font-semibold text-red-700"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="editorial-card space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 font-grotesk text-base font-bold">
              <Sparkles className="h-4 w-4 text-[#0F766E]" /> Publish Career Guide (OpenAI Admin Helper)
            </h2>
            <p className="text-xs text-[#525B6C]">
              Draft a career article with OpenAI, edit it below, and publish directly to the Resources Hub.
            </p>
          </div>
          <button
            type="button"
            disabled={artBusy}
            onClick={handleDraftArticle}
            className="rounded-xl bg-[#0B0F17] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0F766E] disabled:opacity-50"
          >
            {artBusy ? "Drafting..." : "Draft Article with OpenAI"}
          </button>
        </div>
        <div className="grid gap-3 text-xs sm:grid-cols-3">
          <input
            value={artTopic}
            onChange={(e) => setArtTopic(e.target.value)}
            placeholder="Article topic..."
            className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5 sm:col-span-2"
          />
          <input
            value={artCategory}
            onChange={(e) => setArtCategory(e.target.value)}
            placeholder="Category (e.g. Interview Prep)"
            className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5"
          />
        </div>
        <form onSubmit={handlePublishArticle} className="space-y-3 text-xs">
          <input
            required
            value={artTitle}
            onChange={(e) => setArtTitle(e.target.value)}
            placeholder="Article Title"
            className="w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5 font-semibold"
          />
          <input
            required
            value={artSummary}
            onChange={(e) => setArtSummary(e.target.value)}
            placeholder="Concise Summary"
            className="w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5"
          />
          <textarea
            required
            rows={4}
            value={artContent}
            onChange={(e) => setArtContent(e.target.value)}
            placeholder="Full Markdown / structured career guide body..."
            className="w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              value={artTags}
              onChange={(e) => setArtTags(e.target.value)}
              placeholder="Comma-separated tags"
              className="min-w-[220px] flex-1 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-2.5"
            />
            <button type="submit" className="rounded-xl bg-[#0F766E] px-5 py-2.5 font-semibold text-white">
              Publish to Resources
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
