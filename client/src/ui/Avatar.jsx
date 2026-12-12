/** Poza de profil sau, dacă lipsește, inițiala numelui. */
export default function Avatar({ user, className = "" }) {
  return (
    <div className={`avatar ${className}`}>
      {user.avatar_url ? <img src={user.avatar_url} alt="" /> : user.name[0].toUpperCase()}
    </div>
  );
}
