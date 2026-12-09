export function AtsSemiGauge({ score, size = 76 }: { score: number; size?: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const r = 30;
  const cx = 38;
  const cy = 36;
  const circumference = Math.PI * r;
  const dashOffset = circumference - (clamped / 100) * circumference;
  const strokeColor = clamped >= 75 ? "#0F766E" : clamped >= 50 ? "#D97706" : "#64748B";

  return (
    <div className="inline-flex flex-col items-center" style={{ width: size }}>
      <svg viewBox="0 0 76 44" className="w-full overflow-visible" role="img" aria-label={`ATS score ${clamped}%`}>
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke="#E4E0D8"
          strokeWidth="6.5"
          strokeLinecap="round"
        />
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke={strokeColor}
          strokeWidth="6.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
        <text
          x={cx}
          y={cy - 4}
          textAnchor="middle"
          className="font-mono-code fill-[#12161F] text-[13px] font-bold"
        >
          {clamped}%
        </text>
      </svg>
      <span className="-mt-1 text-[9px] font-semibold uppercase tracking-wider text-[#525B6C]">ATS Fit</span>
    </div>
  );
}
