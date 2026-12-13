import { useRef, useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { SOURCES } from "../constants.js";
import { confetti } from "../lib/confetti.js";
import { distanceMeters, formatDistance } from "../lib/format.js";
import { useBoundary } from "../hooks/useNow.js";
import { formatWhen, isFlash, windowState } from "../lib/time.js";
import { buildStoryCard, shareCaption, shareOrDownload } from "../lib/share.js";
import { Button, ErrorText } from "../ui/bits.jsx";
import RewardQr from "../ui/RewardQr.jsx";
import ShareButtons from "../ui/ShareButtons.jsx";
import Sheet from "../ui/Sheet.jsx";
import { useToast } from "../ui/Toasts.jsx";
import { Countdown } from "./FlashBanner.jsx";

/**
 * Detaliile unei provocări: ce trebuie făcut, cât de departe ești,
 * poza de dovadă, verdictul AI și butoanele de distribuire.
 */
export default function QuestSheet({ quest, ev, geo, aiOn, onClose, onDone, onDeleted }) {
  const { user } = useAuth();
  const toast = useToast();
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [shareMsg, setShareMsg] = useState("");
  const [showQr, setShowQr] = useState(false);
  const fileInput = useRef(null);

  const src = SOURCES[quest.source];
  const subEvent = ev.sub_events.find((s) => s.id === quest.sub_event_id);
  const distance = distanceMeters(geo.location, quest);
  const inRange = distance != null && distance <= quest.radius_m + Math.min(geo.location?.accuracy || 0, 200);
  const completed = quest.my_status === "approved" || result?.status === "approved";
  const submissionId = result?.status === "approved" ? result.id : quest.my_submission_id;
  const won = result?.status === "approved" ? !!result.reward : quest.my_reward_won;
  const soldOut = quest.rewards_left === 0;
  const canShowQr = completed && won && quest.reward_claimable;
  const waiting = quest.my_status === "pending_review" && !result;
  const timing = windowState(quest, useBoundary([quest.active_from, quest.active_until]));
  const isMine = quest.creator_id === user.id;
  // Cât de aproape ești, ca procent (pentru inelul de distanță).
  const closeness = distance == null ? 0 : Math.max(0, Math.min(100, 100 - ((distance - quest.radius_m) / 1000) * 100));

  function pickPhoto(e) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setResult(null);
    setError("");
  }

  async function submit() {
    if (!geo.location) return setError("We need your location to check you're at the quest spot.");
    setBusy(true);
    setError("");
    const form = new FormData();
    form.append("photo", file);
    form.append("lat", geo.location.lat);
    form.append("lng", geo.location.lng);
    form.append("accuracy", geo.location.accuracy || 0);
    try {
      const res = await api.post(`/api/challenges/${quest.id}/submit`, form);
      setResult(res);
      if (res.status === "approved") {
        confetti();
        toast(`Quest complete! +${res.points} pts`, { icon: "🏆", kind: "ok" });
      }
      onDone(res);
    } catch (err) {
      // Serverul scrie ora României; aici o arătăm în ora telefonului.
      setError(err.data?.code === "quest_not_open" ? `This quest opens at ${formatWhen(err.data.active_from)}` : err.message);
    } finally {
      setBusy(false);
    }
  }

  async function dare() {
    setShareMsg("Building your story card…");
    const outcome = await shareOrDownload({
      blob: await buildStoryCard({ photo: null, quest, eventName: ev.name, points: quest.points, kind: "dare" }),
      caption: shareCaption({ quest, eventName: ev.name, kind: "dare" }),
    });
    setShareMsg(
      outcome === "shared" ? "Shared! 🎉"
      : outcome === "downloaded" ? "Story image saved and caption copied. Post it on TikTok or Instagram."
      : ""
    );
  }

  return (
    <Sheet onClose={onClose} label={quest.title} className="quest-sheet" style={{ "--c": src.color }}>
      <div className="quest-tags">
        <span className="tag" style={{ borderColor: src.color, color: src.color }}>
          {src.icon} {quest.source === "sponsor" ? quest.sponsor_name : src.label}
        </span>
        {subEvent && <span className="tag">{subEvent.name}{subEvent.location_name ? ` · ${subEvent.location_name}` : ""}</span>}
        <span className="tag pts">+{quest.points} pts</span>
      </div>
      {!completed && (quest.active_from || quest.active_until) && (
        <div className={`notice small ${timing === "open" ? (isFlash(quest) ? "flash" : "") : "warn"}`}>
          {timing === "soon" ? <>🕘 Opens at <b>{formatWhen(quest.active_from)}</b>{subEvent && quest.window_kind === "set" ? `, when ${subEvent.name} starts` : ""}</>
            : timing === "ended" ? "This quest has ended. Thanks for playing!"
            : isFlash(quest) ? <>⚡ Flash quest: <b><Countdown until={quest.active_until} /></b> left</>
            : quest.active_until ? <>Open until <b>{formatWhen(quest.active_until)}</b></> : "Open now"}
        </div>
      )}
      <h2 className="quest-title">{quest.title}</h2>
      <p className="quest-desc">{quest.description}</p>
      <div className="proof"><b>📸 Proof:</b> {quest.proof}</div>
      {canShowQr && !result && <RewardButton reward={quest.reward} onClick={() => setShowQr(true)} />}
      {quest.reward && !(canShowQr && !result) && (
        <div className={`reward ${soldOut && !won ? "gone" : ""}`}>
          🎁 Reward: {quest.reward}
          {quest.reward_claimable && !completed && !soldOut && <small> · claim with a QR code</small>}
          {quest.reward_stock != null && !won && (
            <div className="small">{soldOut ? (completed ? "All rewards were already taken. The points are yours." : "All rewards are gone. You can still earn the points.") : `${quest.rewards_left} of ${quest.reward_stock} left`}</div>
          )}
        </div>
      )}

      <div className="distance-row">
        <div className="distance-ring" style={{ "--p": inRange ? 100 : closeness }}>
          <span>{inRange ? "✓" : distance == null ? "?" : "📍"}</span>
        </div>
        <div className="small">
          <div>
            {distance == null ? "Waiting for your location…" : inRange ? <b className="ok">You're in the zone!</b> : <>You're <b className="far">{formatDistance(distance)}</b> away</>}
          </div>
          <div className="muted">Must be within {quest.radius_m} m · {quest.completions} completed</div>
        </div>
      </div>

      {!completed && !isMine && !waiting && (timing === "open" || busy || result) && (
        <>
          {!inRange && (
            <button className="btn ghost small" onClick={() => geo.setDemo({ lat: quest.lat, lng: quest.lng, accuracy: 5 })}>
              🛰️ Demo: teleport to this quest
            </button>
          )}
          <input ref={fileInput} type="file" accept="image/*" capture="environment" hidden onChange={pickPhoto} />
          {preview ? (
            <div className={`photo-preview ${busy ? "scanning" : ""}`}>
              <img src={preview} alt="Your submission" />
              {busy && (
                <div className="scan">
                  <div className="scanline" />
                  <span>{aiOn ? "AI is checking your photo…" : "Verifying…"}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="capture-dock">
              <button className={`btn capture ${inRange ? "ready" : ""}`} onClick={() => fileInput.current.click()}>
                <span className="capture-ico" aria-hidden="true">📷</span>
                <span className="capture-text">
                  <b>Snap proof photo</b>
                  <small>
                    {inRange ? `+${quest.points} pts · you're in the zone`
                      : distance == null ? "Waiting for your location…"
                      : `${formatDistance(distance)} away · get closer first`}
                  </small>
                </span>
                <span className="capture-go" aria-hidden="true">→</span>
              </button>
            </div>
          )}
          {preview && !busy && !result && (
            <div className="row">
              <button className="btn ghost grow" onClick={() => fileInput.current.click()}>Retake</button>
              <Button className="primary grow" onClick={submit}>Submit for verification</Button>
            </div>
          )}
        </>
      )}

      {waiting && <div className="verdict pending_review"><div className="verdict-head">⏳ Waiting for admin review</div><div>Your photo is with an admin. Points arrive once it's approved.</div></div>}

      {result && (
        <div className={`verdict ${result.status}`}>
          <div className="verdict-head">
            {result.status === "approved" ? `✅ Verified! +${result.points} pts`
              : result.status === "pending_review" ? "⏳ Waiting for admin review"
              : "❌ Not verified"}
            {result.confidence != null && <small> · {Math.round(result.confidence * 100)}% confidence</small>}
          </div>
          <div>{result.reason}</div>
          {result.detected?.length > 0 && <div className="detected">{result.detected.map((d) => <span key={d}>{d}</span>)}</div>}
          {result.reward && (canShowQr
            ? <RewardButton reward={result.reward} onClick={() => setShowQr(true)} />
            : <div className="reward">🎁 Unlocked: {result.reward} (in your profile)</div>)}
          {result.status === "rejected" && (
            <button className="btn ghost small" onClick={() => fileInput.current?.click()}>Try another photo</button>
          )}
        </div>
      )}
      {completed && !result && <div className="verdict approved"><div className="verdict-head">✅ You completed this quest</div></div>}
      <ErrorText>{error}</ErrorText>

      {showQr && submissionId && <RewardQr submissionId={submissionId} onClose={() => setShowQr(false)} />}

      {completed && (
        <ShareButtons
          quest={quest} eventName={ev.name} points={quest.points}
          photo={result?.image || quest.my_photo || null}
          submissionId={submissionId}
        />
      )}
      <div className="share-row">
        <button className="btn ghost" onClick={dare}>Dare friends ↗</button>
      </div>
      {shareMsg && <div className="muted small">{shareMsg}</div>}
      {isMine && (
        <button
          className="link danger small"
          onClick={async () => {
            if (confirm("Delete this quest?")) await api.del(`/api/challenges/${quest.id}`).then(onDeleted).catch((e) => setError(e.message));
          }}
        >
          Delete my quest
        </button>
      )}
    </Sheet>
  );
}

/** Premiul câștigat: o atingere deschide codul QR cu care îl ridici. */
function RewardButton({ reward, onClick }) {
  return (
    <button type="button" className="reward reward-btn" onClick={onClick}>
      <span className="grow">🎁 You won: {reward}<small>Tap to show your QR code</small></span>
      <span className="qr-ico" aria-hidden="true">▦</span>
    </button>
  );
}
