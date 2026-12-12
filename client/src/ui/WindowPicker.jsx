import { formatWhen, fromInput } from "../lib/time.js";
import { Field, Segmented } from "./bits.jsx";

export const NO_WINDOW = { kind: "none", from: "", until: "", minutes: 15, later: false };

/** Forma cerută de server: { kind, from, until, minutes }, cu momente exacte. */
export const windowPayload = (w) =>
  w.kind === "custom" ? { kind: "custom", from: fromInput(w.from), until: fromInput(w.until) }
  : w.kind === "flash" ? { kind: "flash", minutes: Number(w.minutes), from: w.later ? fromInput(w.from) : null }
  : { kind: w.kind };

/** Când e deschisă provocarea. `set` = setul ales la „Linked to” (pentru „During a set”). */
export default function WindowPicker({ value: w, onChange, set }) {
  const put = (fields) => onChange({ ...w, ...fields });
  const input = (key) => ({ type: "datetime-local", value: w[key], onChange: (e) => put({ [key]: e.target.value }) });

  return (
    <div className="stack tight">
      <div className="field">
        <span>When is it open?</span>
        <Segmented
          label="When is it open?"
          value={w.kind}
          onChange={(kind) => put({ kind })}
          options={[
            { value: "none", label: "Anytime" },
            { value: "set", label: "During a set" },
            { value: "custom", label: "Custom" },
            { value: "flash", label: "⚡ Flash" },
          ]}
        />
      </div>
      {w.kind === "set" && (
        <div className="muted small">
          {!set ? "Pick the set under “Linked to”."
            : set.starts_at && set.ends_at ? `Open while ${set.name} is on: ${formatWhen(set.starts_at)} to ${formatWhen(set.ends_at)}. It follows the set if the schedule changes.`
            : `${set.name} has no start and end time yet. Add them in the line-up first.`}
        </div>
      )}
      {w.kind === "custom" && (
        <div className="grid2">
          <Field label="Opens (optional)"><input {...input("from")} /></Field>
          <Field label="Ends (optional)"><input {...input("until")} /></Field>
        </div>
      )}
      {w.kind === "flash" && (
        <>
          <div className="grid2">
            <Field label="Lasts (minutes)"><input type="number" min={5} max={120} value={w.minutes} onChange={(e) => put({ minutes: e.target.value })} required /></Field>
            <Field label="Starts">
              <select value={w.later ? "later" : "now"} onChange={(e) => put({ later: e.target.value === "later" })}>
                <option value="now">Right now</option>
                <option value="later">At a set time</option>
              </select>
            </Field>
          </div>
          {w.later && <Field label="Start time"><input {...input("from")} required /></Field>}
          <div className="muted small">Everyone at the festival gets an alert when it starts. Until then it stays a secret.</div>
        </>
      )}
    </div>
  );
}
