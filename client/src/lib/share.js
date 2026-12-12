// Imaginea de tip „story” (1080×1920) pentru TikTok / Instagram și distribuirea ei.

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Scrie textul pe mai multe rânduri (maxim `maxLines`); întoarce poziția y de după el. */
function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 3) {
  const words = text.split(/\s+/);
  let line = "";
  let lines = 0;
  for (const word of words) {
    const test = line ? line + " " + word : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y);
      y += lineHeight;
      line = word;
      if (++lines >= maxLines - 1) break;
    } else {
      line = test;
    }
  }
  ctx.fillText(line, x, y);
  return y + lineHeight;
}

/**
 * Desenează cardul: poza (dacă există), titlul provocării, descrierea, punctele și hashtag-ul.
 * kind: 'done' (am rezolvat-o) sau 'dare' (îi provoc pe prieteni).
 */
export async function buildStoryCard({ photo, quest, eventName, points, kind = "done" }) {
  const W = 1080, H = 1920;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#1a0b33");
  bg.addColorStop(0.55, "#0b0716");
  bg.addColorStop(1, "#2a0a2e");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  if (photo) {
    try {
      const img = await loadImage(photo);
      const box = { x: 80, y: 300, w: 920, h: 1050 };
      const scale = Math.max(box.w / img.width, box.h / img.height); // „cover”
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(box.x, box.y, box.w, box.h, 48);
      ctx.clip();
      ctx.drawImage(img, box.x + (box.w - img.width * scale) / 2, box.y + (box.h - img.height * scale) / 2, img.width * scale, img.height * scale);
      ctx.restore();
      ctx.strokeStyle = "#ff3df2";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.roundRect(box.x, box.y, box.w, box.h, 48);
      ctx.stroke();
    } catch {
      // poza nu s-a putut încărca: cardul iese fără ea
    }
  }

  ctx.fillStyle = "#7cf7ff";
  ctx.font = "800 64px 'Bricolage Grotesque', sans-serif";
  ctx.fillText("📍 QuestMap", 80, 170);
  ctx.fillStyle = "rgba(255,255,255,.7)";
  ctx.font = "500 40px Inter, sans-serif";
  ctx.fillText(eventName, 80, 235);

  ctx.fillStyle = "#fff";
  ctx.font = "800 84px 'Bricolage Grotesque', sans-serif";
  let y = wrapText(ctx, (kind === "done" ? "✓ " : "Quest: ") + quest.title, 80, photo ? 1480 : 520, 920, 96, 2);

  ctx.fillStyle = "rgba(255,255,255,.75)";
  ctx.font = "500 44px Inter, sans-serif";
  y = wrapText(ctx, kind === "done" ? quest.description : `${quest.description} Can you do it?`, 80, y + 10, 920, 58, 3);

  ctx.fillStyle = "#ffd23f";
  ctx.font = "800 72px 'Bricolage Grotesque', sans-serif";
  ctx.fillText(`+${points} pts`, 80, 1770);
  if (quest.hashtag) {
    ctx.fillStyle = "#ff3df2";
    ctx.font = "600 48px Inter, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("#" + quest.hashtag, 1000, 1762);
  }
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

/** Textul și link-ul care însoțesc imaginea. */
export function shareCaption({ quest, eventName, kind }) {
  const url = `${location.origin}/?event=${quest.event_id}`;
  const tags = [quest.hashtag, "QuestMap", eventName.replace(/\W+/g, "")].filter(Boolean).map((t) => "#" + t).join(" ");
  const text = kind === "done"
    ? `Quest complete: ${quest.title} at ${eventName}!`
    : `I challenge you: ${quest.title} at ${eventName}.`;
  return { text: `${text} ${tags}`, url };
}

/**
 * Pe telefon deschide meniul de distribuire (TikTok, Instagram...).
 * Unde nu se poate, descarcă imaginea și copiază textul în clipboard.
 * Întoarce 'shared' | 'cancelled' | 'downloaded'.
 */
export async function shareOrDownload({ blob, caption }) {
  const file = new File([blob], "questmap-story.png", { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text: `${caption.text} ${caption.url}` });
      return "shared";
    } catch (err) {
      if (err.name === "AbortError") return "cancelled";
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "questmap-story.png";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  await navigator.clipboard?.writeText(`${caption.text} ${caption.url}`).catch(() => {});
  return "downloaded";
}

/** Deschide fereastra Facebook cu pagina publică a provocării rezolvate (poza vine din etichetele Open Graph). */
export function shareToFacebook(submissionId) {
  const url = `${location.origin}/s/${submissionId}`;
  window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`, "_blank", "noopener,width=640,height=640");
}
