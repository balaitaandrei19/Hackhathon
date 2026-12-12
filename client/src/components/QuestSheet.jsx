import { useRef, useState } from "react";
import { api } from "../api.js";
import { SOURCES } from "../constants.js";
import { distanceMeters, formatDistance } from "../lib/format.js";
import { buildStoryCard, shareCaption, shareOrDownload } from "../lib/share.js";
import Sheet from "./Sheet.jsx";

/**
 * Detaliile unei provocări: ce trebuie făcut, cât de departe ești,
 * poza de dovadă, verdictul AI și butoanele de distribuire.
 */
export default function QuestSheet({ quest, ev, user, geo, aiOn, onClose, onDone, onDeleted }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [shareMsg, setShareMsg] = useState("");
  const fileInput = useRef();

  const src = SOURCES[quest.source];
  const subEvent = ev.sub_events.find((s) => s.id === quest.sub_event_id);
  const distance = distanceMeters(geo.location, quest);
  const inRange = distance != null && distance <= quest.radius_m + Math.min(geo.location?.accuracy || 0, 200);
  const completed = quest.my_status === "approved" || result?.status === "approved";
  const isMine = quest.creator_id === user.id;

  function pickPhoto(e) {
    const f = e.target.files?.[0];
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
      onDone(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function share(kind) {
    setShareMsg("Building your story card…");
    const outcome = await shareOrDownload({
      blob: await buildStoryCard({
        photo: kind === "done" ? result?.image || preview : null,
        quest,
        eventName: ev.name,
        points: quest.points,
        kind,
      }),
      caption: shareCaption({ quest, eventName: ev.name, kind }),
    });
    setShareMsg(
      outcome === "shared" ? "Shared! 🎉"
      : outcome === "downloaded" ? "Story image saved and caption copied. Post it on TikTok or Instagram."
      : ""
    );
  }

  return (
    <Sheet onClose={onClose}>
      <div className="quest-tags">
        <span className="tag" style={{ borderColor: src.color, color: src.color }}>
          {src.icon} {quest.source === "sponsor" ? quest.sponsor_name : src.label}
        </span>
        {subEvent && <span className="tag">{subEvent.name}{subEvent.location_name ? ` · ${subEvent.location_name}` : ""}</span>}
        <span className="tag pts">+{quest.points} pts</span>
      </div>
      <h2>{quest.title}</h2>
      <p>{quest.description}</p>
      <div className="proof"><b>📸 Proof:</b> {quest.proof}</div>
      {quest.reward && <div className="reward">🎁 Reward: {quest.reward}</div>}
      <div className="muted small">
        {quest.completions} completed · must be within {quest.radius_m} m
        {distance != null && (
          <> · you're <b className={inRange ? "ok" : "far"}>{formatDistance(distance)}</b> away</>
        )}
      </div>

      {!completed && !isMine && (
        <>
          {!inRange && (
            <button className="btn ghost small" onClick={() => geo.setDemo({ lat: quest.lat, lng: quest.lng, accuracy: 5 })}>
              🛰️ Demo: teleport to this quest
            </button>
          )}
          <input ref={fileInput} type="file" accept="image/*" capture="environment" hidden onChange={pickPhoto} />
          {preview ? (
            <div className="photo-preview">
              <img src={preview} alt="Your submission" />
              {busy && (
                <div className="scan">
                  <div className="scanline" />
                  <span>{aiOn ? "Claude is checking your photo…" : "Verifying…"}</span>
                </div>
              )}
            </div>
          ) : (
            <button className="btn capture" onClick={() => fileInput.current.click()}>📷 Snap proof photo</button>
          )}
          {preview && !busy && !result && (
            <div className="row">
              <button className="btn ghost" onClick={() => fileInput.current.click()}>Retake</button>
              <button className="btn primary" onClick={submit}>Submit for verification</button>
            </div>
          )}
        </>
      )}

      {result && (
        <div className={`verdict ${result.status}`}>
          <div className="verdict-head">
            {result.status === "approved" ? `✅ Verified! +${result.points} pts`
              : result.status === "pending_review" ? "⏳ Waiting for admin review"
              : "❌ Not verified"}
            {result.confidence != null && <small> · {Math.round(result.confidence * 100)}% confidence</small>}
          </div>
          <div>{result.reason}</div>
          {result.detected?.length > 0 && (
            <div className="detected">{result.detected.map((d) => <span key={d}>{d}</span>)}</div>
          )}
          {result.reward && <div className="reward">🎁 Unlocked: {result.reward} (in your profile)</div>}
          {result.status === "rejected" && (
            <button className="btn ghost small" onClick={() => fileInput.current.click()}>Try another photo</button>
          )}
        </div>
      )}
      {error && <div className="error">{error}</div>}

      <div className="share-row">
        {completed && <button className="btn social" onClick={() => share("done")}>Share my win to TikTok / IG</button>}
        <button className="btn ghost" onClick={() => share("dare")}>Dare friends ↗</button>
      </div>
      {shareMsg && <div className="muted small">{shareMsg}</div>}
      {isMine && (
        <button
          className="link danger"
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
