import { useEffect } from "react";

/**
 * Panou care urcă de jos peste ecran (folosit pentru provocări, formulare și evaluări).
 * Se închide cu ✕, cu Escape sau atingând zona din afara lui. `as="form"` îl face formular.
 */
export default function Sheet({ onClose, as: Tag = "div", children, ...rest }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <Tag className="sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} {...rest}>
        <div className="sheet-handle" />
        <button type="button" className="sheet-close" onClick={onClose} aria-label="Close">✕</button>
        {children}
      </Tag>
    </div>
  );
}
