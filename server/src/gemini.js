// Apelurile către Google Gemini (Interactions API): https://aistudio.google.com/docs/interactions-overview
// Fără SDK: un singur POST cu `fetch`. Cheia gratuită se ia din https://aistudio.google.com/apikey
const URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const KEY = (process.env.GEMINI_API_KEY || "").trim();
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

export const geminiEnabled = !!KEY;

const RETRY_DELAY_MS = 1500;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function post(body) {
  const res = await fetch(URL, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": KEY, "api-revision": "2026-05-20" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const data = await res.json().catch(() => null);
  if (res.ok && data) return data;
  const message = (Array.isArray(data) ? data[0] : data)?.error?.message || `HTTP ${res.status}`;
  throw Object.assign(new Error(`Gemini: ${message.split("\n")[0].slice(0, 200)}`), { httpStatus: res.status });
}

/** Aceeași interfață ca varianta Claude din ai.js: întoarce JSON-ul cerut prin `schema` sau aruncă o eroare. */
export async function geminiJSON({ system, content, schema, effort, maxTokens }) {
  const parts = typeof content === "string" ? [{ type: "text", text: content }] : content;
  const body = {
    model: MODEL,
    store: false, // nu păstra cererea (poza) în istoricul de interacțiuni de la Google
    system_instruction: system,
    input: parts.map((p) =>
      p.type === "image" ? { type: "image", data: p.source.data, mime_type: p.source.media_type } : { type: "text", text: p.text }
    ),
    response_format: { type: "text", mime_type: "application/json", schema },
    generation_config: { thinking_level: effort, max_output_tokens: maxTokens },
  };
  let out;
  try {
    out = await post(body);
  } catch (err) {
    // Limita pe minut (429) sau server aglomerat (5xx): mai încercăm o singură dată.
    if (err.httpStatus !== 429 && !(err.httpStatus >= 500)) throw err;
    await wait(RETRY_DELAY_MS);
    out = await post(body);
  }
  if (out.status !== "completed") throw new Error(`Gemini: response ${out.status}`);
  const text = (out.steps || [])
    .filter((s) => s.type === "model_output")
    .flatMap((s) => s.content || [])
    .filter((c) => c.type === "text")
    .map((c) => c.text)
    .join("");
  if (!text) throw new Error("Gemini: empty response");
  return JSON.parse(text);
}
