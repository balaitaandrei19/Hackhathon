import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Panou care urcă de jos (pe desktop: fereastră în centru).
 * Se închide cu ✕, cu Escape, atingând fundalul sau trăgându-l în jos de mâner.
 * `as="form"` îl face formular (onSubmit trece prin `rest`).
 * Se randează direct în <body> (portal), ca nimic din pagină (tab-uri animate, bare fixe) să nu-l acopere.
 */
export default function Sheet({ onClose, as: Tag = "div", children, className = "", label, ...rest }) {
  const [closing, setClosing] = useState(false);
  const sheetRef = useRef(null);
  const drag = useRef(null);

  const close = useCallback(() => {
    if (closing) return;
    setClosing(true);
    setTimeout(onClose, 230);
  }, [closing, onClose]);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [close]);

  // Tras în jos de mâner: urmărește degetul, iar peste 120 px închide panoul.
  const onPointerDown = (e) => {
    drag.current = { y: e.clientY, dy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e) => {
    if (!drag.current || !sheetRef.current) return;
    drag.current.dy = Math.max(0, e.clientY - drag.current.y);
    sheetRef.current.style.transition = "none";
    sheetRef.current.style.transform = `translateY(${drag.current.dy}px)`;
  };
  const onPointerUp = () => {
    if (!drag.current || !sheetRef.current) return;
    const { dy } = drag.current;
    drag.current = null;
    sheetRef.current.style.transition = "transform .35s cubic-bezier(.2,1.3,.35,1)";
    sheetRef.current.style.transform = "";
    if (dy > 120) close();
  };

  return createPortal(
    <div className={`sheet-backdrop ${closing ? "closing" : ""}`} onClick={close}>
      <Tag
        ref={sheetRef}
        className={`sheet ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
        {...rest}
      >
        <div className="sheet-handle" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} />
        <button type="button" className="sheet-close" onClick={close} aria-label="Close">✕</button>
        {children}
      </Tag>
    </div>,
    document.body
  );
}
