import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { formatWhen, fromInput, toInput } from "../lib/time.js";
import { Button, Empty, ErrorText, Field, Skeleton } from "../ui/bits.jsx";
import Sheet from "../ui/Sheet.jsx";
import { useToast } from "../ui/Toasts.jsx";

const KINDS = ["artist", "stage", "panel", "workshop", "food"];
const EMPTY = { id: null, name: "", kind: "artist", location_name: "", starts_at: "", ends_at: "" };

/** Programul unui festival, pentru organizator și admin: seturi cu scenă și ore. */
export default function LineupEditor({ ev, onClose, onChanged }) {
  const toast = useToast();
  const [sets, setSets] = useState(null);
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);
  const base = `/api/events/${ev.id}/sub-events`;

  const load = useCallback(() => api.get(base).then(setSets), [base]);
  const fail = (err) => { setError(err.message); setNonce((n) => n + 1); };
  useEffect(() => { load().catch(fail); }, [load]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const stages = [...new Set((sets ?? []).map((s) => s.location_name).filter(Boolean))];

  async function act(action, message) {
    setBusy(true);
    setError("");
    try {
      await action();
      toast(message, { icon: "🎤", kind: "ok" });
      setF((x) => ({ ...EMPTY, kind: x.kind, location_name: x.location_name }));
      await load();
      onChanged();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  const submit = (e) => {
    e.preventDefault();
    const body = { name: f.name, kind: f.kind, location_name: f.location_name, starts_at: fromInput(f.starts_at), ends_at: fromInput(f.ends_at) };
    act(() => (f.id ? api.patch(`${base}/${f.id}`, body) : api.post(base, body)), f.id ? `${f.name} updated` : `${f.name} added to the line-up`);
  };
  const remove = (s) =>
    confirm(`Remove ${s.name} from the line-up? Its quests stay, with the times they have now.`) && act(() => api.del(`${base}/${s.id}`), `${s.name} removed`);

  return (
    <Sheet onClose={onClose} label="Line-up">
      <div><div className="eyebrow">{ev.emoji} {ev.name}</div><h2>Line-up</h2></div>
      <form className="card flat stack tight" onSubmit={submit}>
        <Field label={f.id ? "Edit set" : "New set"}><input value={f.name} onChange={set("name")} maxLength={80} required placeholder="Artist, panel or place" /></Field>
        <div className="grid2">
          <Field label="Type"><select value={f.kind} onChange={set("kind")}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select></Field>
          <Field label="Stage">
            <input value={f.location_name} onChange={set("location_name")} maxLength={80} list="stages" placeholder="e.g. Main Stage" />
            <datalist id="stages">{stages.map((s) => <option key={s} value={s} />)}</datalist>
          </Field>
          <Field label="Starts"><input type="datetime-local" value={f.starts_at} onChange={set("starts_at")} /></Field>
          <Field label="Ends"><input type="datetime-local" value={f.ends_at} onChange={set("ends_at")} /></Field>
        </div>
        <ErrorText nonce={nonce}>{error}</ErrorText>
        <div className="row">
          {f.id && <button type="button" className="btn ghost" onClick={() => setF(EMPTY)}>Cancel</button>}
          <Button className="primary grow" busy={busy}>{f.id ? "Save changes" : "Add to line-up"}</Button>
        </div>
      </form>
      {!sets && !error && <Skeleton h={120} />}
      {sets?.length === 0 && <Empty icon="🎤">Nothing here yet. Add the first set.</Empty>}
      {sets?.map((s) => (
        <div key={s.id} className="person">
          <div className="grow">
            <b className="person-name">{s.name}</b>
            <div className="muted small">{[s.location_name || s.kind, s.starts_at ? `${formatWhen(s.starts_at)}${s.ends_at ? ` to ${formatWhen(s.ends_at)}` : ""}` : "no times"].join(" · ")}</div>
          </div>
          <button type="button" className="btn tiny" disabled={busy} onClick={() => setF({ ...s, location_name: s.location_name ?? "", starts_at: toInput(s.starts_at), ends_at: toInput(s.ends_at) })}>Edit</button>
          <button type="button" className="btn tiny danger" disabled={busy} onClick={() => remove(s)}>Remove</button>
        </div>
      ))}
    </Sheet>
  );
}
