import { useState } from "react";
import { buildStoryCard, shareCaption, shareOrDownload, shareToFacebook } from "../lib/share.js";

/** Distribuirea unei provocări rezolvate. Instagram primește imaginea, Facebook pagina publică /s/:id. */
export default function ShareButtons({ quest, eventName, points, photo, submissionId, small = false }) {
  const [msg, setMsg] = useState("");
  const size = small ? "small" : "";

  async function instagram() {
    setMsg("Building your story card…");
    try {
      const outcome = await shareOrDownload({
        blob: await buildStoryCard({ photo, quest, eventName, points, kind: "done" }),
        caption: shareCaption({ quest, eventName, kind: "done" }),
      });
      setMsg(
        outcome === "shared" ? "Shared! 🎉"
        : outcome === "downloaded" ? "Image saved and caption copied. Open Instagram and post it."
        : ""
      );
    } catch {
      setMsg("Couldn't build the image. Try again.");
    }
  }

  return (
    <div className="stack tight">
      <div className="share-row">
        <button className={`btn instagram ${size}`} onClick={instagram}>Share to Instagram</button>
        <button className={`btn facebook ${size}`} disabled={!submissionId} onClick={() => shareToFacebook(submissionId)}>Share to Facebook</button>
      </div>
      {msg && <div className="muted small" role="status">{msg}</div>}
    </div>
  );
}
