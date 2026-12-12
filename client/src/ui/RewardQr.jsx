import { useEffect, useState } from "react";
import { api } from "../api.js";
import { formatTime } from "../lib/format.js";
import { ErrorText, Skeleton } from "./bits.jsx";
import Sheet from "./Sheet.jsx";

/** „A1B2C3D4E5F6” → „A1B2-C3D4-E5F6”, mai ușor de citit. */
export const prettyCode = (code) => code.match(/.{1,4}/g).join("-");

/** Codul QR al unui premiu câștigat. Se actualizează singur când echipa îl scanează. */
export default function RewardQr({ submissionId, onClose }) {
  const [reward, setReward] = useState(null);
  const [qr, setQr] = useState(null);
  const [error, setError] = useState("");
  const claimed = !!reward?.claimed_at;

  useEffect(() => {
    if (claimed) return;
    let alive = true;
    const load = () => api.get(`/api/me/rewards/${submissionId}`)
      .then((r) => { if (alive) { setReward(r); setError(""); } })
      .catch((e) => alive && setError(e.message));
    load();
    const id = setInterval(() => !document.hidden && load(), 4000);
    return () => { alive = false; clearInterval(id); };
  }, [submissionId, claimed]);

  const code = reward?.code;
  useEffect(() => {
    if (!code) return;
    import("qrcode")
      .then((m) => m.default.toDataURL(`${location.origin}/claim/${code}`, { width: 560, margin: 2, errorCorrectionLevel: "M" }))
      .then(setQr)
      .catch(() => setError("Couldn't draw the QR code. Show the code below instead."));
  }, [code]);

  return (
    <Sheet onClose={onClose} label="Claim your reward">
      <div className="center stack">
        {reward && (
          <div>
            <div className="eyebrow">{reward.event_name}</div>
            <h2>🎁 {reward.reward}</h2>
            <p className="muted small">{reward.title}</p>
          </div>
        )}
        {!reward && !error && <Skeleton h={280} />}
        {claimed ? (
          <>
            <div className="sent-check">✓</div>
            <p><b className="ok">Reward claimed</b><br /><span className="muted small">{formatTime(reward.claimed_at)}. Enjoy!</span></p>
          </>
        ) : reward && (
          <>
            {qr && <img className="qr" src={qr} alt="QR code for your reward" />}
            <code className="claim-code">{prettyCode(code)}</code>
            <p className="muted small">Show this to the event team. It works once, so don't share it.</p>
          </>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
    </Sheet>
  );
}
