import { useMemo, useState } from "react";
import { CheckCircle2, Info, QrCode, ShieldCheck, X } from "lucide-react";
import { apiRequest, formatINR } from "../api/client";
import type { QrOrderPayload } from "../types";

interface QrPaymentModalProps {
  order: QrOrderPayload | null;
  onClose: () => void;
  onCompleted: (result: any) => void;
}

function buildDeterministicMatrix(seedStr: string, size = 21): boolean[][] {
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const placeFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = isBorder || isCenter;
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;
      hash = Math.imul(hash ^ (r * 31 + c * 17), 16777619);
      grid[r][c] = (hash >>> 0) % 2 === 0;
    }
  }
  return grid;
}

export function QrPaymentModal({ order, onClose, onCompleted }: QrPaymentModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const matrix = useMemo(() => {
    if (!order) return [];
    return buildDeterministicMatrix(`${order.order_code}:${order.qr_payload}`, 21);
  }, [order]);

  if (!order) return null;

  const handleCompletePayment = async () => {
    setSubmitting(true);
    setError("");
    try {
      const result = await apiRequest(`/payments/${order.order_code}/complete`, {
        method: "POST",
        body: JSON.stringify({ simulated_upi_ref: `SIM_DEMO_${order.order_code}` }),
      });
      setDone(true);
      setTimeout(() => {
        setDone(false);
        onCompleted(result);
      }, 650);
    } catch (err: any) {
      setError(err.message || "Could not confirm simulated workflow");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0F17]/75 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-[#E4E0D8] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E4E0D8] bg-[#0B0F17] px-6 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F766E] text-white">
              <QrCode className="h-4 w-4" />
            </div>
            <div>
              <p className="font-grotesk text-sm font-semibold tracking-tight">Simulated Demo Checkout</p>
              <p className="font-mono-code text-[11px] text-emerald-300">{order.order_code}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
            aria-label="Close payment dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6">
          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-950">
            <span className="inline-flex items-center gap-1 font-bold">
              <Info className="h-3.5 w-3.5" /> SIMULATED PAYMENT WORKFLOW (NO REAL MONEY)
            </span>
            <p className="mt-0.5">
              {order.workflowKind === "job_deposit"
                ? "Separate one-time job application deposit demo. No real money or real financial escrow is processed."
                : "Simulated platform subscription checkout. Credits and plan features activate only after you click confirm below."}
            </p>
          </div>

          <div className="mb-5 flex items-start justify-between rounded-xl border border-[#E4E0D8] bg-[#F6F4EF] p-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#525B6C]">Demo Step</p>
              <h3 className="font-grotesk mt-0.5 text-base font-bold text-[#12161F]">{order.title}</h3>
              <p className="mt-0.5 text-xs text-[#525B6C]">{order.subtitle}</p>
            </div>
            <div className="text-right">
              <p className="text-xs text-[#525B6C]">Demo Amount</p>
              <p className="font-mono-code text-xl font-bold tabular-nums text-[#0F766E]">
                {formatINR(order.amount_inr)}
              </p>
            </div>
          </div>

          <div className="flex flex-col items-center">
            <div className="rounded-2xl border-2 border-[#12161F] bg-white p-4 shadow-sm">
              {done ? (
                <div className="flex h-44 w-44 flex-col items-center justify-center gap-2 text-[#0F766E]">
                  <CheckCircle2 className="h-14 w-14" />
                  <span className="font-grotesk text-sm font-semibold">Simulated Step Done</span>
                </div>
              ) : (
                <svg viewBox="0 0 21 21" className="h-44 w-44" shapeRendering="crispEdges" role="img" aria-label="Simulated QR Code">
                  <rect width="21" height="21" fill="#FFFFFF" />
                  {matrix.map((row, r) =>
                    row.map((filled, c) =>
                      filled ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#12161F" /> : null
                    )
                  )}
                </svg>
              )}
            </div>
          </div>

          {error && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
          )}

          <button
            onClick={handleCompletePayment}
            disabled={submitting || done}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-4 py-3 font-grotesk text-sm font-semibold text-white transition hover:bg-[#0D5F59] disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" />
            {submitting ? "Confirming Simulation..." : done ? "Confirmed!" : "Complete Simulated Payment"}
          </button>
        </div>
      </div>
    </div>
  );
}
