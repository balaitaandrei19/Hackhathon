import { createContext, useCallback, useContext, useRef, useState } from "react";

// Notificări scurte care apar sus și dispar singure (cu bară de progres).

const ToastContext = createContext(() => {});

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id) => {
    setItems((list) => list.map((t) => (t.id === id ? { ...t, out: true } : t)));
    setTimeout(() => setItems((list) => list.filter((t) => t.id !== id)), 300);
  }, []);

  /** toast("Mesaj") sau toast("Mesaj", { icon: "🎉", kind: "ok" | "err", ms: 3500 }) */
  const toast = useCallback((text, { icon, kind = "", ms = 3500 } = {}) => {
    const id = nextId.current++;
    setItems((list) => [...list.slice(-2), { id, text, icon, kind, ms }]);
    setTimeout(() => dismiss(id), ms);
  }, [dismiss]);

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.kind} ${t.out ? "out" : ""}`} onClick={() => dismiss(t.id)}>
            {t.icon && <span className="ico">{t.icon}</span>}
            <span>{t.text}</span>
            <i className="bar" style={{ animationDuration: `${t.ms}ms` }} />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
