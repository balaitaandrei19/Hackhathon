import { useEffect, useState } from "react";
import { api } from "../api.js";
import CreateQuestSheet from "../app/CreateQuestSheet.jsx";
import { useToast } from "../ui/Toasts.jsx";

/** Adminul creează o provocare (oficială sau în numele lui `partner`), cu locul ales direct în formular. */
export default function AdminQuest({ eventId, partner, onClose, onCreated }) {
  const toast = useToast();
  const [ev, setEv] = useState(null);

  useEffect(() => {
    api.get(`/api/events/${eventId}`).then(setEv).catch((e) => {
      toast(e.message, { icon: "⚠️", kind: "err" });
      onClose();
    });
  }, [eventId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ev) return null;
  return <CreateQuestSheet ev={ev} at={{ lat: ev.lat, lng: ev.lng }} pickSpot partner={partner} onClose={onClose} onCreated={onCreated} />;
}
