// Verifică dacă cheia AI din server/.env funcționează:  npm run ai:check
import sharp from "sharp";
import { aiEnabled, aiName, moderateChallenge, verifySubmission } from "../src/ai.js";

if (!aiEnabled) {
  console.log("Mod mock: nu există nicio cheie. Pune GEMINI_API_KEY în server/.env și salvează fișierul.");
} else {
  console.log(`Testez ${aiName}…`);
  const event = { name: "Test Fest", kind: "festival", venue: "Park" };
  const challenge = { title: "Red wall", description: "Find the red wall", proof: "A plain red surface" };
  try {
    const m = await moderateChallenge({ challenge, event });
    console.log(`✅ Text: ${m.decision} — ${m.reason}`);
    const imageBuffer = await sharp({ create: { width: 320, height: 240, channels: 3, background: "#d01818" } }).jpeg().toBuffer();
    const v = await verifySubmission({ challenge, event, imageBuffer, mediaType: "image/jpeg" });
    console.log(`✅ Poze: approved=${v.approved}, confidence=${v.confidence} — ${v.reason}`);
    console.log("Cheia funcționează.");
  } catch (err) {
    console.error(`❌ ${err.message}`);
    process.exitCode = 1;
  }
}
