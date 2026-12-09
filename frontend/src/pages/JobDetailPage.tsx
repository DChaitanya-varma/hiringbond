import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Bookmark, CheckCircle2, Clock, MapPin, ShieldCheck } from "lucide-react";
import { apiRequest, formatINR, formatLPA } from "../api/client";
import { Layout } from "../components/Layout";
import { MembershipBadge } from "../components/PipelineStepper";
import { QrPaymentModal } from "../components/QrPaymentModal";
import { SeoHead } from "../components/SeoHead";
import { useAuth } from "../context/AuthContext";
import type { JobItem, QrOrderPayload } from "../types";

export function JobDetailPage() {
  const { slug } = useParams();
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [job, setJob] = useState<(JobItem & { my_application?: { id: number; status: string; pending_order?: any } }) | null>(null);
  const [coverNote, setCoverNote] = useState("");
  const [qrOrder, setQrOrder] = useState<QrOrderPayload | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const loadJob = () => {
    if (!slug) return;
    apiRequest<any>(`/jobs/${slug}`).then(setJob).catch((e) => setErr(e.message));
  };

  useEffect(() => {
    loadJob();
  }, [slug, user?.id]);

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!job) return;
    if (!user) {
      navigate("/auth");
      return;
    }
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await apiRequest<any>(`/applications/jobs/${job.id}/apply`, {
        method: "POST",
        body: JSON.stringify({ cover_note: coverNote }),
      });
      if (res.requires_deposit_qr && res.payment_order) {
        setQrOrder({
          order_code: res.payment_order.order_code,
          amount_inr: res.payment_order.amount_inr,
          qr_payload: res.payment_order.qr_payload,
          status: res.payment_order.status,
          title: `Simulated Deposit: ${job.title}`,
          subtitle: `${job.company.company_name} · One-time refundable job workflow (${job.response_buffer_hours}h SLA)`,
          workflowKind: "job_deposit",
        });
      } else {
        setMsg("Application submitted! Track status from your Candidate Dashboard.");
        refreshUser();
      }
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async () => {
    if (!job || !user) return;
    const res = await apiRequest<{ saved: boolean }>(`/applications/jobs/${job.id}/save`, { method: "POST" });
    setMsg(res.saved ? "Saved to your Candidate Dashboard." : "Removed from saved jobs.");
  };

  if (!job) {
    return (
      <Layout breadcrumbs={[{ label: "Homepage", to: "/" }, { label: "Jobs", to: "/jobs" }, { label: "Loading..." }]}>
        <div className="mx-auto max-w-5xl px-4 py-12 text-sm text-[#525B6C]">{err || "Loading job details..."}</div>
      </Layout>
    );
  }

  return (
    <Layout
      breadcrumbs={[
        { label: "Homepage", to: "/" },
        { label: "Jobs", to: "/jobs" },
        { label: job.industry, to: `/categories/${encodeURIComponent(job.industry)}` },
        { label: job.title },
      ]}
    >
      <SeoHead
        title={`${job.title} at ${job.company.company_name}`}
        description={job.description.slice(0, 155)}
        canonicalPath={`/jobs/${job.slug}`}
        jsonLd={{
          "@context": "https://schema.org",
          "@type": "JobPosting",
          title: job.title,
          description: job.description,
          employmentType: job.employment_type,
          hiringOrganization: { "@type": "Organization", name: job.company.company_name },
          jobLocation: { "@type": "Place", address: job.location },
          baseSalary: {
            "@type": "MonetaryAmount",
            currency: "INR",
            value: { "@type": "QuantitativeValue", minValue: job.salary_min_inr, maxValue: job.salary_max_inr, unitText: "YEAR" },
          },
        }}
      />

      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <div className="editorial-card p-7">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <MembershipBadge tierSlug={job.company.membership_tier_slug} isVerified={job.company.is_verified} />
                <h1 className="font-display mt-3 text-3xl text-[#12161F] sm:text-4xl">{job.title}</h1>
                <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[#525B6C]">
                  <Link to={`/companies/${job.company.slug}`} className="font-semibold text-[#0F766E] hover:underline">
                    {job.company.company_name}
                  </Link>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-4 w-4" /> {job.location} ({job.work_mode})
                  </span>
                  <span>·</span>
                  <span>{job.employment_type}</span>
                </p>
              </div>
              <div className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-4 py-3 text-right">
                <p className="text-[11px] uppercase tracking-wider text-[#525B6C]">Compensation</p>
                <p className="font-mono-code text-lg font-bold text-[#12161F] tabular-nums">
                  {formatLPA(job.salary_min_inr)} – {formatLPA(job.salary_max_inr)}
                </p>
              </div>
            </div>

            <div className="mt-6 grid gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 sm:grid-cols-3">
              <div>
                <p className="text-[11px] font-semibold uppercase text-emerald-900">Refundable Deposit</p>
                <p className="font-mono-code mt-0.5 text-base font-bold text-emerald-800 tabular-nums">
                  {formatINR(job.deposit_amount_inr)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase text-emerald-900">Company Response SLA</p>
                <p className="mt-0.5 flex items-center gap-1 text-sm font-bold text-emerald-900">
                  <Clock className="h-4 w-4" /> {job.response_buffer_hours} Hours
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase text-emerald-900">Auto-Refund Guarantee</p>
                <p className="mt-0.5 text-xs text-emerald-900">Rejection, Onboarded, Freeze, Close, SLA Expiry</p>
              </div>
            </div>

            <div className="mt-6 space-y-5 text-sm leading-relaxed text-[#12161F]">
              <div>
                <h2 className="font-grotesk text-base font-bold">Role Overview</h2>
                <p className="mt-2 text-[#525B6C]">{job.description}</p>
              </div>

              {job.responsibilities.length > 0 && (
                <div>
                  <h2 className="font-grotesk text-base font-bold">Key Responsibilities</h2>
                  <ul className="mt-2 space-y-1.5 text-[#525B6C]">
                    {job.responsibilities.map((r, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E]" />
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <h2 className="font-grotesk text-base font-bold">Required Skills &amp; Qualifications</h2>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {job.required_skills.map((s) => (
                    <span key={s} className="rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-1 text-xs font-semibold">
                      {s}
                    </span>
                  ))}
                  {job.soft_skills.map((s) => (
                    <span key={s} className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900">
                      {s}
                    </span>
                  ))}
                </div>
                <p className="mt-3 text-xs text-[#525B6C]">{job.qualification_criteria}</p>
              </div>

              {job.screening_questions.length > 0 && (
                <div>
                  <h2 className="font-grotesk text-base font-bold">Screening Questions</h2>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-[#525B6C]">
                    {job.screening_questions.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Apply + Escrow Action Card */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="editorial-card sticky top-24 p-6">
            <h2 className="font-grotesk text-lg font-bold text-[#12161F]">Apply with Escrow Protection</h2>
            <p className="mt-1 text-xs text-[#525B6C]">
              Deposit of <strong className="text-[#12161F]">{formatINR(job.deposit_amount_inr)}</strong> is held via
              simulated Razorpay QR and automatically refunded under platform rules.
            </p>

            {msg && (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
                {msg}{" "}
                <Link to="/dashboard" className="font-bold underline">
                  Go to Dashboard →
                </Link>
              </div>
            )}
            {err && <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{err}</div>}

            {user?.role === "recruiter" ? (
              <div className="mt-4 rounded-xl bg-[#F6F4EF] p-4 text-xs text-[#525B6C]">
                Recruiters manage applications from the Hiring Dashboard. Switch to a Candidate account to test applying.
              </div>
            ) : job.my_application && job.my_application.status !== "Pending Payment" ? (
              <div className="mt-4 space-y-3">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-900">
                  <p className="flex items-center gap-1.5 text-sm">
                    <CheckCircle2 className="h-4 w-4" /> Applied ({job.my_application.status})
                  </p>
                  <p className="mt-1 font-normal text-emerald-800">
                    Your application has been submitted. Track every stage and deposit status on your Dashboard.
                  </p>
                </div>
                <Link
                  to="/dashboard"
                  className="flex w-full items-center justify-center rounded-xl bg-[#0B0F17] py-3 font-grotesk text-xs font-semibold text-white"
                >
                  Track Application in Dashboard →
                </Link>
              </div>
            ) : (
              <form onSubmit={handleApply} className="mt-4 space-y-3">
                {job.my_application?.status === "Pending Payment" && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    Application is <strong>Pending Payment</strong>. Complete the simulated deposit step below to mark this job as Applied.
                  </div>
                )}
                <div>
                  <label className="text-xs font-semibold text-[#12161F]">Cover Note &amp; Screening Answers</label>
                  <textarea
                    rows={4}
                    value={coverNote}
                    onChange={(e) => setCoverNote(e.target.value)}
                    placeholder="Highlight relevant experience and answers to screening questions..."
                    className="mt-1.5 w-full rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-3 text-xs outline-none focus:border-[#0F766E] focus:bg-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || job.status !== "open"}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F766E] py-3 font-grotesk text-sm font-semibold text-white hover:bg-[#0D5F59] disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {busy
                    ? "Preparing Simulated Checkout..."
                    : job.my_application?.status === "Pending Payment"
                    ? `Resume Simulated Deposit (${formatINR(job.deposit_amount_inr)})`
                    : job.deposit_amount_inr > 0
                    ? `Apply & Complete ${formatINR(job.deposit_amount_inr)} Simulated Deposit`
                    : "Submit Application"}
                </button>
                {user?.role === "candidate" && (
                  <button
                    type="button"
                    onClick={handleSave}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#E4E0D8] py-2.5 text-xs font-semibold text-[#12161F] hover:bg-[#F6F4EF]"
                  >
                    <Bookmark className="h-3.5 w-3.5" /> Save for Later
                  </button>
                )}
              </form>
            )}
          </div>
        </aside>
      </div>

      <QrPaymentModal
        order={qrOrder}
        onClose={() => {
          setQrOrder(null);
          loadJob();
        }}
        onCompleted={() => {
          setQrOrder(null);
          setMsg("Application is now Applied! Simulated deposit recorded.");
          loadJob();
          refreshUser();
        }}
      />
    </Layout>
  );
}
