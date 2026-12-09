import { CheckCircle2, Clock, ShieldCheck } from "lucide-react";

const MAIN_STAGES = [
  "Applied",
  "Under Review",
  "Shortlisted",
  "Assessment",
  "Technical Interview",
  "HR Interview",
  "Selected",
  "Joined",
];

export function PipelineStepper({ currentStage }: { currentStage: string }) {
  const isTerminalAlt = currentStage === "Rejected" || currentStage === "Withdrawn";
  const currentIdx = MAIN_STAGES.indexOf(currentStage);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {MAIN_STAGES.map((stage, idx) => {
          const reached = !isTerminalAlt && currentIdx >= idx;
          const isCurrent = currentStage === stage;
          return (
            <div
              key={stage}
              className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                isCurrent
                  ? "border-[#0F766E] bg-[#0F766E] text-white"
                  : reached
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-[#E4E0D8] bg-[#F6F4EF] text-[#525B6C]"
              }`}
            >
              {reached ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3 opacity-50" />}
              <span>{stage}</span>
            </div>
          );
        })}
        {isTerminalAlt && (
          <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-800">
            Final State: {currentStage}
          </span>
        )}
      </div>
    </div>
  );
}

export function MembershipBadge({
  tierSlug,
  isVerified,
}: {
  tierSlug?: string;
  isVerified?: boolean;
}) {
  const labelMap: Record<string, { label: string; style: string }> = {
    "free-candidate": { label: "Standard", style: "bg-slate-100 text-slate-700 border-slate-200" },
    "verified-candidate": { label: "Verified Candidate", style: "bg-emerald-50 text-emerald-800 border-emerald-200" },
    "premium-candidate": { label: "Premium Talent", style: "bg-teal-50 text-teal-800 border-teal-200" },
    "elite-candidate": { label: "Elite Verified", style: "bg-amber-50 text-amber-900 border-amber-300" },
    "startup-employer": { label: "Startup Employer", style: "bg-slate-100 text-slate-700 border-slate-200" },
    "professional-employer": { label: "Pro Employer", style: "bg-sky-50 text-sky-800 border-sky-200" },
    "enterprise-employer": { label: "Enterprise Verified", style: "bg-teal-50 text-teal-900 border-teal-300" },
    "hiring-partner": { label: "Premier Partner", style: "bg-amber-50 text-amber-900 border-amber-300" },
  };
  const info = (tierSlug && labelMap[tierSlug]) || {
    label: tierSlug || "Member",
    style: "bg-slate-100 text-slate-700 border-slate-200",
  };

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${info.style}`}>
        {info.label}
      </span>
      {isVerified && (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
          <ShieldCheck className="h-3 w-3" /> Verified
        </span>
      )}
    </div>
  );
}
