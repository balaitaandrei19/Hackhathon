import { CountUp } from "./bits.jsx";

/** Inelul cu scorul de hype (0–100). Peste 80 „arde”: inelul pulsează și apare flacăra. */
export default function HypeMeter({ score, size = 72, label = "hype" }) {
  const value = Math.max(0, Math.min(100, score ?? 0));
  const r = size / 2 - 6;
  const circumference = 2 * Math.PI * r;
  const color = value >= 80 ? "#ff3df2" : value >= 60 ? "#ff8a3d" : value >= 40 ? "#5ef4ff" : "#8a84a3";
  const hot = value >= 80;

  return (
    <div className={`hype-meter ${hot ? "hot" : ""}`} style={{ width: size, height: size, "--c": color }} aria-label={`Hype score ${score ?? 0} of 100`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,.09)" strokeWidth="5" fill="none" />
        <circle
          className="hype-arc"
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - value / 100)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="hype-num" style={{ fontSize: size * 0.3 }}>
        {score == null ? "–" : <CountUp value={score} />}
      </div>
      {size >= 60 && <div className="hype-label">{hot ? "🔥 " : ""}{label}</div>}
    </div>
  );
}
