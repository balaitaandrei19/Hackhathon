import { useEffect, useRef, useState } from "react";

// Componente mici, folosite peste tot.

/** Fundalul animat (trei pete de lumină care plutesc). */
export const Aurora = () => (
  <div className="aurora" aria-hidden="true"><i /><i /><i /></div>
);

/** Pinul-logo QuestMap, animat. */
export const LogoPin = ({ emoji = "📍" }) => (
  <div className="logo-pin" aria-hidden="true"><b><span>{emoji}</span></b></div>
);

export const Splash = () => (
  <div className="splash"><LogoPin /></div>
);

/** Număr care „numără” animat până la valoarea nouă. */
export function CountUp({ value, duration = 900, format = (n) => n }) {
  const target = Number(value) || 0;
  const [shown, setShown] = useState(target);
  const from = useRef(target);

  useEffect(() => {
    const start = from.current;
    if (start === target || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      from.current = target;
      setShown(target);
      return;
    }
    let raf;
    const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const v = Math.round(start + (target - start) * eased);
      setShown(v);
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      from.current = target;
    };
  }, [target, duration]);

  return <>{value == null ? "–" : format(shown)}</>;
}

/** Comutator cu „pastilă” care alunecă sub opțiunea aleasă. */
export function Segmented({ options, value, onChange, label }) {
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div className="seg" role="tablist" aria-label={label}>
      <span className="seg-thumb" style={{ width: `calc((100% - 8px) / ${options.length})`, transform: `translateX(${index * 100}%)` }} />
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={o.value === value} className={o.value === value ? "on" : ""} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Câmp de formular cu etichetă. */
export const Field = ({ label, hint, children }) => (
  <label className="field">
    <span>{label}</span>
    {children}
    {hint && <small className="hint">{hint}</small>}
  </label>
);

/** Câmp de parolă cu buton „arată / ascunde”. */
export function PasswordField({ label = "Password", value, onChange, autoComplete = "current-password", hint, ...rest }) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="field">
      <span>{label}</span>
      <div className="pw">
        <input type={visible ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} {...rest} />
        <button type="button" onClick={() => setVisible((v) => !v)} aria-label={visible ? "Hide password" : "Show password"}>
          {visible ? "🙈" : "👁"}
        </button>
      </div>
      {hint && <small className="hint">{hint}</small>}
    </label>
  );
}

/** Buton care arată un indicator de încărcare. */
export const Button = ({ busy, children, className = "", disabled, ...rest }) => (
  <button className={`btn ${className}`} disabled={disabled || busy} {...rest}>
    {busy && <span className="spinner" />}
    {children}
  </button>
);

/** Mesaj de eroare; `nonce` îl face să „tremure” din nou când aceeași eroare se repetă. */
export function ErrorText({ children, nonce = 0 }) {
  if (!children) return null;
  return <div className="error" key={`${children}|${nonce}`} role="alert">{children}</div>;
}

export const STATUS_TEXT = {
  pending: "Pending", pending_review: "In review", approved: "Approved", rejected: "Rejected",
  removed: "Removed", active: "Active", disabled: "Disabled",
};
export const StatusPill = ({ status }) => <span className={`pill ${status}`}><i className="dot" />{STATUS_TEXT[status] || status}</span>;

/** Bloc de încărcare care strălucește. */
export const Skeleton = ({ h = 80, w = "100%", r }) => <div className="skel" style={{ height: h, width: w, borderRadius: r }} />;

export const Empty = ({ icon = "✨", children }) => (
  <div className="empty"><span className="big">{icon}</span>{children}</div>
);

/** Copiază text în clipboard și confirmă vizual. */
export function CopyButton({ text, className = "small" }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={`btn ${className}`}
      onClick={async () => {
        await navigator.clipboard?.writeText(text).catch(() => {});
        setDone(true);
        setTimeout(() => setDone(false), 1600);
      }}
    >
      {done ? "✓ Copied" : "Copy"}
    </button>
  );
}

/** Index pentru animațiile în cascadă (`.stagger > *`). */
export const stagger = (i) => ({ "--i": Math.min(i, 12) });
