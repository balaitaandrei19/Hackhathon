import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, setSessionLostHandler } from "./api.js";

// Sesiunea curentă pentru toată interfața.
// La pornire întrebăm serverul cine e logat (cookie-ul e trimis automat):
// dacă sesiunea e validă, utilizatorul intră direct în cont, fără login.

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = încă verificăm, null = nelogat

  const refresh = useCallback(async () => {
    try {
      const { user } = await api.get("/api/auth/me");
      setUser(user);
      return user;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    refresh();
    setSessionLostHandler(() => setUser(null));
  }, [refresh]);

  const logout = useCallback(async () => {
    await api.post("/api/auth/logout").catch(() => {});
    setUser(null);
  }, []);

  return <AuthContext.Provider value={{ user, setUser, refresh, logout }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

export const isPartner = (u) => u?.role === "organizer" || u?.role === "sponsor";
