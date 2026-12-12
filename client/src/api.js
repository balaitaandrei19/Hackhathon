// Comunicarea cu serverul și contul salvat în browser.

const USER_KEY = "questmap.user";

/** Utilizatorul logat, ținut în localStorage între vizite. */
export const userStore = {
  get: () => JSON.parse(localStorage.getItem(USER_KEY) || "null"),
  set: (user) => localStorage.setItem(USER_KEY, JSON.stringify(user)),
  clear: () => localStorage.removeItem(USER_KEY),
};

/**
 * Cerere către API. Trimite id-ul utilizatorului în `x-user-id`,
 * JSON pentru obiecte și FormData pentru încărcarea pozelor.
 * La eroare aruncă mesajul primit de la server.
 */
async function request(method, url, body) {
  const headers = {};
  const user = userStore.get();
  if (user) headers["x-user-id"] = user.id;

  let payload;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    headers["content-type"] = "application/json";
    payload = JSON.stringify(body);
  }

  const res = await fetch(url, { method, headers, body: payload });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const api = {
  get: (url) => request("GET", url),
  post: (url, body) => request("POST", url, body),
  del: (url) => request("DELETE", url),
};
