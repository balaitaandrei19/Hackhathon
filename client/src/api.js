// Comunicarea cu serverul. Sesiunea e un cookie httpOnly trimis automat de browser,
// deci aici nu se păstrează nicio parolă sau token.

let onSessionLost = () => {};
/** AuthProvider se abonează aici: dacă serverul răspunde 401, sesiunea a expirat. */
export const setSessionLostHandler = (fn) => { onSessionLost = fn; };

/** Eroare cu codul HTTP și datele extra trimise de server (ex. `redirect`). */
export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request(method, url, body) {
  const headers = {};
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers["content-type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const res = await fetch(url, { method, headers, body: payload, credentials: "same-origin" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith("/api/auth/")) onSessionLost();
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status, data);
  }
  return data;
}

export const api = {
  get: (url) => request("GET", url),
  post: (url, body) => request("POST", url, body ?? {}),
  put: (url, body) => request("PUT", url, body ?? {}),
  patch: (url, body) => request("PATCH", url, body ?? {}),
  del: (url) => request("DELETE", url),
};
