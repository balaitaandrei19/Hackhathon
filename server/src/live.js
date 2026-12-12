// Server-Sent Events fan-out, one channel per event.
const channels = new Map(); // eventId -> Set<res>

export function subscribe(eventId, res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.write("retry: 3000\n\n");
  const set = channels.get(eventId) || new Set();
  set.add(res);
  channels.set(eventId, set);
  // Semn de viață vizibil și pentru aplicație: dacă nu ajunge (ex. un tunel care nu lasă SSE), clientul trece pe verificări periodice.
  const alive = () => res.write("event: ping\ndata: {}\n\n");
  alive();
  const ping = setInterval(alive, 20000);
  res.on("close", () => {
    clearInterval(ping);
    set.delete(res);
  });
}

export function broadcast(eventId, type, data) {
  const set = channels.get(Number(eventId));
  if (!set) return;
  const msg = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of set) res.write(msg);
}
