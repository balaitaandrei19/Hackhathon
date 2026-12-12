/** Cercul cu scorul de hype (0–100); culoarea crește de la gri la roz. */
export default function HypeMeter({ score, size = 72, label = "hype" }) {
  const value = score ?? 0;
  const r = size / 2 - 6;
  const circumference = 2 * Math.PI * r;
  const color = value >= 80 ? "#ff3df2" : value >= 60 ? "#ffb13d" : value >= 40 ? "#7cf7ff" : "#8a84a3";

  return (
    <div className="hype-meter" style={{ width: size, height: size }} aria-label={`Hype score ${value} of 100`}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,.1)" strokeWidth="5" fill="none" />
        <circle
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
          style={{ transition: "stroke-dashoffset .8s ease, stroke .8s", filter: `drop-shadow(0 0 6px ${color})` }}
        />
      </svg>
      <div className="hype-num" style={{ fontSize: size * 0.3 }}>{score ?? "–"}</div>
      {size >= 60 && <div className="hype-label">{label}</div>}
    </div>
  );
}
