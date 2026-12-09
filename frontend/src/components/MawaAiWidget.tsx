import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Bot, Send, Sparkles, X } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";

interface ChatTurn {
  role: "user" | "assistant";
  content: string;
  provider?: string;
  followups?: string[];
}

const STARTER_PROMPTS = [
  "What skills & projects should I highlight for this job?",
  "Give me likely Technical & HR interview questions for this role.",
  "Explain the refundable deposit & SLA buffer rules for this role.",
];

export function MawaAiWidget() {
  const { user, refreshUser } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [jobs, setJobs] = useState<any[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string>("");
  const [question, setQuestion] = useState("");
  const [consent, setConsent] = useState(false);
  const [providerLabel, setProviderLabel] = useState("Google Gemini / Local");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      role: "assistant",
      content:
        "Hi! I am Mawa AI — your interactive job & interview coach for Premium and Elite members. Pick any job below and ask me anything about role requirements, projects to highlight, interview prep, or deposit SLA rules.",
      followups: STARTER_PROMPTS,
    },
  ]);

  const tierSlug = user?.candidate_profile?.membership_tier_slug || user?.membership_plan?.slug || "";
  const isEligible = user?.role === "candidate" && (tierSlug === "premium-candidate" || tierSlug === "elite-candidate");

  useEffect(() => {
    if (!isEligible || !open) return;
    apiRequest<{ items: any[] }>("/directories/jobs")
      .then((res) => {
        const list = res.items || [];
        setJobs(list);
        const match = location.pathname.match(/^\/jobs\/([^/]+)$/);
        if (match) {
          const slug = match[1];
          const found = list.find((j) => j.slug === slug);
          if (found) setSelectedJobId(String(found.id));
        } else if (!selectedJobId && list.length > 0) {
          setSelectedJobId(String(list[0].id));
        }
      })
      .catch(() => {});

    apiRequest<{ routing?: Record<string, string> }>("/ai/provider-info")
      .then((r) => {
        if (r.routing?.candidate_review) setProviderLabel(r.routing.candidate_review);
      })
      .catch(() => {});
  }, [isEligible, open, location.pathname]);

  if (!isEligible) return null;

  const askMawa = async (promptText: string) => {
    const clean = promptText.trim();
    if (clean.length < 2 || busy) return;
    setError("");
    const nextHistory = [...messages, { role: "user" as const, content: clean }];
    setMessages(nextHistory);
    setQuestion("");
    setBusy(true);
    try {
      const res = await apiRequest<{
        assistant_name: string;
        provider: string;
        answer: string;
        suggested_followups?: string[];
      }>("/ai/mawa-chat", {
        method: "POST",
        body: JSON.stringify({
          job_id: selectedJobId ? Number(selectedJobId) : null,
          question: clean,
          chat_history: nextHistory.slice(-6).map((m) => ({ role: m.role, content: m.content })),
          external_ai_consent: consent,
        }),
      });
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: res.answer,
          provider: res.provider,
          followups: res.suggested_followups || [],
        },
      ]);
      refreshUser();
    } catch (err: any) {
      setError(err.message || "Could not reach Mawa AI");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {/* Floating Side Interactive Button for Premium & Elite Candidates */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed right-5 bottom-6 z-40 inline-flex items-center gap-2.5 rounded-full border border-[#0F766E]/30 bg-[#0B0F17] px-5 py-3 text-xs font-semibold text-white shadow-xl transition hover:-translate-y-0.5 hover:bg-[#0F766E]"
        >
          <Sparkles className="h-4 w-4 text-emerald-400" />
          <span className="font-grotesk text-sm font-bold">Mawa AI</span>
          <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono-code text-[10px] text-emerald-300">
            {tierSlug === "elite-candidate" ? "Elite" : "Premium"}
          </span>
        </button>
      )}

      {/* Side Interactive Drawer */}
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#0B0F17]/40 backdrop-blur-[1px]">
          <div className="flex h-full w-full max-w-md flex-col border-l border-[#E4E0D8] bg-[#F6F4EF] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E4E0D8] bg-[#0B0F17] px-5 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F766E] text-white">
                  <Bot className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-grotesk text-base font-bold">Mawa AI · Job &amp; Interview Coach</h3>
                  <p className="text-[11px] text-slate-300">
                    1 Credit / question · Credits left: <strong className="text-emerald-300">{user.credits_balance}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                aria-label="Close Mawa AI"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2 border-b border-[#E4E0D8] bg-white px-4 py-3 text-xs">
              <select
                value={selectedJobId}
                onChange={(e) => setSelectedJobId(e.target.value)}
                className="w-full rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-2 font-medium"
              >
                <option value="">General Career &amp; Interview Guidance</option>
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title} ({j.company.company_name})
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-2 text-[11px] text-[#525B6C]">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                />
                Allow external AI ({providerLabel}); otherwise uses local Mawa engine.
              </label>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
              {messages.map((m, i) => (
                <div key={i} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                      m.role === "user"
                        ? "bg-[#0F766E] text-white"
                        : "border border-[#E4E0D8] bg-white text-[#12161F]"
                    }`}
                  >
                    <p>{m.content}</p>
                    {m.provider && (
                      <p className="mt-1 font-mono-code text-[10px] text-[#0F766E]">via {m.provider}</p>
                    )}
                  </div>
                  {m.role === "assistant" && m.followups && m.followups.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {m.followups.map((f, j) => (
                        <button
                          key={j}
                          type="button"
                          disabled={busy}
                          onClick={() => askMawa(f)}
                          className="rounded-full border border-[#E4E0D8] bg-white px-2.5 py-1 text-left text-[11px] font-medium text-[#12161F] hover:border-[#0F766E] hover:text-[#0F766E] disabled:opacity-50"
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {busy && <p className="text-[11px] text-[#525B6C]">Mawa AI is thinking...</p>}
              {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">{error}</div>}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                askMawa(question);
              }}
              className="flex gap-2 border-t border-[#E4E0D8] bg-white p-3.5 text-xs"
            >
              <input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask Mawa AI about this job or interview..."
                className="flex-1 rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] px-3 py-2 outline-none focus:border-[#0F766E] focus:bg-white"
              />
              <button
                type="submit"
                disabled={busy || question.trim().length < 2}
                className="inline-flex items-center gap-1 rounded-xl bg-[#0F766E] px-4 py-2 font-semibold text-white hover:bg-[#0D5F59] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" /> Ask
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
