export type LinhoState =
  | "idle"
  | "listening"
  | "thinking"
  | "speaking"
  | "success"
  | "error";

interface LinhoMascotProps {
  state: LinhoState;
  size?: number;
}

export default function LinhoMascot({ state, size = 40 }: LinhoMascotProps) {
  const accent =
    state === "listening"
      ? "#22C55E"
      : state === "error"
      ? "#EF4444"
      : state === "success"
      ? "#16A34A"
      : "#A68A64";

  return (
    <div
      className={`linho-mascot state-${state}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" width={size} height={size}>
        {/* Aura / ring */}
        <circle
          cx="32"
          cy="32"
          r="29"
          fill="#171717"
          stroke={accent}
          strokeWidth="2.5"
          className="linho-ring"
        />
        {/* Antenna / hanger crest */}
        <path
          d="M27 16 Q32 10 37 16"
          fill="none"
          stroke={accent}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="32" cy="11" r="2.2" fill={accent} />
        {/* Face visor */}
        <rect
          x="16"
          y="22"
          width="32"
          height="20"
          rx="10"
          fill="#262420"
          stroke="rgba(245,240,232,0.25)"
          strokeWidth="1.2"
        />
        {/* Eyes */}
        {state === "error" ? (
          <>
            <path d="M23 29 L27 33 M27 29 L23 33" stroke="#FCA5A5" strokeWidth="2" strokeLinecap="round" />
            <path d="M37 29 L41 33 M41 29 L37 33" stroke="#FCA5A5" strokeWidth="2" strokeLinecap="round" />
          </>
        ) : state === "success" ? (
          <>
            <path d="M22 32 Q25 28 28 32" fill="none" stroke="#86EFAC" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M36 32 Q39 28 42 32" fill="none" stroke="#86EFAC" strokeWidth="2.2" strokeLinecap="round" />
          </>
        ) : (
          <>
            <circle cx="25" cy="32" r={state === "thinking" ? 2.4 : 3} fill="#F5F0E8" className="linho-eye" />
            <circle cx="39" cy="32" r={state === "thinking" ? 2.4 : 3} fill="#F5F0E8" className="linho-eye" />
          </>
        )}
        {/* Mouth / sound wave */}
        {state === "speaking" ? (
          <path
            d="M25 46 Q32 51 39 46"
            fill="none"
            stroke={accent}
            strokeWidth="2.4"
            strokeLinecap="round"
            className="linho-mouth-speak"
          />
        ) : state === "listening" ? (
          <circle cx="32" cy="47" r="3" fill={accent} className="linho-pulse-dot" />
        ) : (
          <path
            d="M26 46 Q32 49 38 46"
            fill="none"
            stroke="#F5F0E8"
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.85"
          />
        )}
      </svg>
    </div>
  );
}
