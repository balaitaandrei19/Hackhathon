import { useEffect, useState } from "react";

// Rutare minimă: / (aplicația), /partners (portalul partenerilor), /admin (consola).
// Parametrii din URL (?event=1&tab=map) rămân la fiecare ecran.

const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn(location.pathname));

export function navigate(to, { replace = false } = {}) {
  if (to === location.pathname + location.search) return;
  const go = () => {
    history[replace ? "replaceState" : "pushState"](null, "", to);
    notify();
    window.scrollTo({ top: 0 });
  };
  // Tranziție animată între pagini unde browserul o suportă (View Transitions API).
  if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(go);
  else go();
}

export function usePath() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const onPop = () => setPath(location.pathname);
    listeners.add(setPath);
    window.addEventListener("popstate", onPop);
    return () => {
      listeners.delete(setPath);
      window.removeEventListener("popstate", onPop);
    };
  }, []);
  return path;
}

/** Link intern fără reîncărcarea paginii. */
export function Link({ to, children, ...rest }) {
  return (
    <a
      href={to}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        navigate(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}

/** Citește / scrie un parametru din URL fără să schimbe pagina. */
export function setQueryParam(key, value) {
  const url = new URL(location.href);
  value == null || value === "" ? url.searchParams.delete(key) : url.searchParams.set(key, value);
  history.replaceState(null, "", url);
}
export const getQueryParam = (key) => new URLSearchParams(location.search).get(key);
