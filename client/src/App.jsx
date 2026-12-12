import { lazy, Suspense } from "react";
import { AuthProvider, useAuth } from "./auth.jsx";
import { usePath } from "./router.jsx";
import { Aurora, Splash } from "./ui/bits.jsx";
import { ToastProvider } from "./ui/Toasts.jsx";
import { ForcePasswordChange } from "./ui/ChangePassword.jsx";
import FanApp from "./app/FanApp.jsx";

// Portalul partenerilor și consola adminului se încarcă doar când e nevoie de ele.
const PartnersApp = lazy(() => import("./partners/PartnersApp.jsx"));
const ClaimPage = lazy(() => import("./claim/ClaimPage.jsx"));
const AdminApp = lazy(() => import("./admin/AdminApp.jsx"));

/**
 * Trei zone, o singură aplicație:
 *   /          aplicația pentru fani (login / înregistrare, evenimente, hartă, provocări)
 *   /partners  portalul organizatorilor și sponsorilor (login separat, cerere de cont)
 *   /admin     consola adminului
 *   /claim/…   pagina deschisă de QR-ul unui premiu (pentru echipa care îl predă)
 * Sesiunea (cookie) e comună: cine s-a logat o dată intră direct în cont data viitoare.
 */
export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <Aurora />
        <Routes />
      </ToastProvider>
    </AuthProvider>
  );
}

function Routes() {
  const path = usePath();
  const { user } = useAuth();

  if (user === undefined) return <Splash />; // verificăm sesiunea
  if (user?.must_change_password) return <ForcePasswordChange />;

  return (
    <Suspense fallback={<Splash />}>
      {path.startsWith("/claim/") ? <ClaimPage code={path.split("/")[2]} /> : path.startsWith("/admin") ? <AdminApp /> : path.startsWith("/partners") ? <PartnersApp /> : <FanApp />}
    </Suspense>
  );
}
