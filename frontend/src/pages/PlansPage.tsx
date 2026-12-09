import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Check, Coins, Info, QrCode, ShieldCheck } from "lucide-react";
import { apiRequest, formatINR } from "../api/client";
import { Layout } from "../components/Layout";
import { QrPaymentModal } from "../components/QrPaymentModal";
import { SeoHead } from "../components/SeoHead";
import { useAuth } from "../context/AuthContext";
import type { MembershipPlan, QrOrderPayload } from "../types";

export function PlansPage() {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [costs, setCosts] = useState<Record<string, number>>({});
  const [roleFilter, setRoleFilter] = useState<"candidate" | "recruiter">(
    user?.role === "recruiter" ? "recruiter" : "candidate"
  );
  const [qrOrder, setQrOrder] = useState<QrOrderPayload | null>(null);
  const [message, setMessage] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    apiRequest<MembershipPlan[]>("/plans").then(setPlans);
    apiRequest<Record<string, number>>("/ai/cost-catalog").then(setCosts).catch(() => {});
  }, []);

  useEffect(() => {
    if (user?.role === "candidate") setRoleFilter("candidate");
    if (user?.role === "recruiter") setRoleFilter("recruiter");
  }, [user?.role]);

  const handleSelectPlan = async (plan: MembershipPlan) => {
    if (!user) {
      navigate("/auth");
      return;
    }
    if (!plan.is_purchasable) {
      navigate("/resume-builder");
      return;
    }
    setErr("");
    setMessage("");
    try {
      const res = await apiRequest<any>(`/plans/${plan.id}/checkout`, { method: "POST" });
      if (res.auto_activated) {
        setMessage(`Activated ${plan.name}!`);
        refreshUser();
      } else {
        setQrOrder({
          order_code: res.order_code,
          amount_inr: res.amount_inr,
          qr_payload: res.qr_payload,
          status: res.status,
          title: `Simulated Plan Checkout: ${plan.name}`,
          subtitle: `${plan.monthly_credits} monthly AI credits · Demo unconfirmed pricing`,
          workflowKind: "subscription",
        });
      }
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleTopupCredits = async (credits: number) => {
    if (!user) {
      navigate("/auth");
      return;
    }
    const res = await apiRequest<any>("/payments/topup", {
      method: "POST",
      body: JSON.stringify({ credits }),
    });
    setQrOrder({
      order_code: res.order_code,
      amount_inr: res.amount_inr,
      qr_payload: res.qr_payload,
      status: res.status,
      title: `Simulated Credit Pack: +${credits} AI Credits`,
      subtitle: "Optional AI tool credits only (never affects candidate match scores)",
      workflowKind: "credits",
    });
  };

  const visiblePlans = plans.filter((p) => p.role_type === roleFilter);

  return (
    <Layout breadcrumbs={[{ label: "Homepage", to: "/" }, { label: "Plans & Badges" }]}>
      <SeoHead
        title="Jobbers Plans, Verification & Simulated Demo Checkout"
        description="Draft demo plans for Candidates and Companies. Verification is free and admin-granted; AI credits power optional tools without boosting match rankings."
        canonicalPath="/plans"
      />

      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono-code text-xs font-semibold uppercase tracking-wider text-[#0F766E]">
              Editable Demo Plans · Simulated Checkout Only
            </p>
            <h1 className="font-display mt-1 text-4xl font-bold text-[#12161F]">
              Membership Plans &amp; Verification
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-[#525B6C]">
              Suggested demo prices and limits (editable in Admin). Subscriptions buy platform tools only and never
              raise candidate match scores or recruiter search rankings.
            </p>
          </div>

          {(!user || user.role === "admin") && (
            <div className="flex rounded-xl border border-[#E4E0D8] bg-white p-1 text-xs font-semibold">
              <button
                onClick={() => setRoleFilter("candidate")}
                className={`rounded-lg px-4 py-2 ${roleFilter === "candidate" ? "bg-[#0B0F17] text-white" : "text-[#525B6C]"}`}
              >
                Candidate Plans
              </button>
              <button
                onClick={() => setRoleFilter("recruiter")}
                className={`rounded-lg px-4 py-2 ${roleFilter === "recruiter" ? "bg-[#0B0F17] text-white" : "text-[#525B6C]"}`}
              >
                Company Plans
              </button>
            </div>
          )}
        </div>

        {/* Fair Rules Notice */}
        <div className="mt-6 grid gap-3 rounded-2xl border border-[#E4E0D8] bg-white p-4 text-xs sm:grid-cols-3">
          <div className="flex items-start gap-2">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E]" />
            <span>
              <strong>Admin-Granted Verification:</strong> Verified Candidate is ₹0 and granted only after an
              administrator reviews submitted evidence. It is never sold.
            </span>
          </div>
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E]" />
            <span>
              {roleFilter === "candidate"
                ? "Equal Job Matching: Paid candidate plans never boost match scores or recruiter search rank."
                : "Company-Owned Seats: One employer subscription attaches to the company; invited HR seats share jobs, sourcing, and credits."}
            </span>
          </div>
          <div className="flex items-start gap-2">
            <Coins className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E]" />
            <span>
              <strong>Transparent Credit Costs:</strong> JD Gen ({costs.job_description ?? 1} cr), Resume Feedback (
              {costs.resume_enhance ?? 1} cr), Skill Gap ({costs.skill_gap ?? 1} cr), Interview Practice (
              {costs.interview_practice ?? 2} cr).
            </span>
          </div>
        </div>

        {message && (
          <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
            {message}
          </div>
        )}
        {err && <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">{err}</div>}

        <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {visiblePlans.map((plan) => {
            const isCurrent = user?.membership_plan?.slug === plan.slug;
            return (
              <div
                key={plan.id}
                className={`editorial-card flex flex-col justify-between p-6 ${
                  plan.is_featured_tier ? "border-[#0F766E] ring-1 ring-[#0F766E]/30" : ""
                }`}
              >
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-0.5 text-[11px] font-semibold">
                    <ShieldCheck className="h-3 w-3 text-[#0F766E]" /> {plan.badge_label}
                  </span>
                  <h2 className="font-grotesk mt-3 text-lg font-bold text-[#12161F]">{plan.name}</h2>
                  <p className="font-mono-code mt-2 text-3xl font-bold text-[#12161F] tabular-nums">
                    {formatINR(plan.price_inr)}
                    <span className="text-xs font-normal text-[#525B6C]">
                      {plan.price_inr > 0 ? " / mo (demo)" : ""}
                    </span>
                  </p>
                  <p className="mt-1 text-[11px] text-[#525B6C]">{plan.pricing_note}</p>

                  <div className="mt-3 rounded-lg bg-[#F6F4EF] p-2.5 text-[11px] font-medium text-[#12161F]">
                    {plan.role_type === "candidate" ? (
                      <span>{plan.monthly_credits} AI tool credits / month</span>
                    ) : (
                      <span>
                        {plan.max_active_jobs ?? "Unlimited"} jobs · {plan.hr_seats_limit} HR seats ·{" "}
                        {plan.sourcing_allowance} sourcing
                      </span>
                    )}
                  </div>

                  <ul className="mt-4 space-y-2 text-xs text-[#525B6C]">
                    {plan.features.map((f, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0F766E]" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {!plan.is_purchasable ? (
                  user?.candidate_profile?.is_verified ? (
                    <div className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 py-2.5 font-grotesk text-xs font-semibold text-emerald-800">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Verified Active
                    </div>
                  ) : (
                    <Link
                      to={user ? "/resume-builder" : "/auth"}
                      className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl border border-[#0F766E] bg-emerald-50 py-2.5 font-grotesk text-xs font-semibold text-[#0F766E] hover:bg-[#0F766E] hover:text-white"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Verify Email OTP or Submit Evidence
                    </Link>
                  )
                ) : (
                  <button
                    onClick={() => handleSelectPlan(plan)}
                    disabled={isCurrent}
                    className={`mt-6 flex w-full items-center justify-center gap-2 rounded-xl py-2.5 font-grotesk text-xs font-semibold transition ${
                      isCurrent
                        ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "bg-[#0B0F17] text-white hover:bg-[#0F766E]"
                    }`}
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    {isCurrent
                      ? "Current Plan"
                      : plan.price_inr === 0
                      ? "Activate Free Plan"
                      : "Simulated QR Checkout"}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Credit Top-up Strip */}
        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E4E0D8] bg-white p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-[#0F766E]">
              <Coins className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-grotesk text-base font-bold">Simulated AI Credit Pack</h3>
              <p className="text-xs text-[#525B6C]">
                Credits pay only for optional AI tools and never change candidate match scores or search rank.
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => handleTopupCredits(25)}
              className="rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-4 py-2 font-grotesk text-xs font-semibold hover:border-[#0F766E]"
            >
              +25 Credits (Simulated ₹500)
            </button>
            <button
              onClick={() => handleTopupCredits(100)}
              className="rounded-xl bg-[#0F766E] px-4 py-2 font-grotesk text-xs font-semibold text-white hover:bg-[#0D5F59]"
            >
              +100 Credits (Simulated ₹2,000)
            </button>
          </div>
        </div>
      </div>

      <QrPaymentModal
        order={qrOrder}
        onClose={() => setQrOrder(null)}
        onCompleted={() => {
          setQrOrder(null);
          setMessage("Simulated checkout confirmed! Plan tools and monthly credits updated.");
          refreshUser();
        }}
      />
    </Layout>
  );
}
