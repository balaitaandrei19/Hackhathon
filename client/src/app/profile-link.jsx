import { createContext, useContext } from "react";

/** FanApp pune aici funcția care deschide pagina de profil a unui utilizator (după id). */
export const ProfileContext = createContext(() => {});

/** Orice arată o persoană (poză, nume) devine un buton către profilul ei. */
export function ProfileLink({ user, className = "", children }) {
  const open = useContext(ProfileContext);
  return (
    <button type="button" className={`profile-link ${className}`} onClick={() => open(user.id)} aria-label={`Open ${user.name}'s profile`}>
      {children}
    </button>
  );
}
