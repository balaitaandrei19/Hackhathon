# QuestMap: interfața web

React 19 + Leaflet (react-leaflet 5), construită cu Vite. O singură aplicație cu trei zone:
`/` (fani), `/partners` (organizatori și sponsori), `/admin` (consola adminului).

```bash
npm install          # o singură dată
npm run dev          # http://localhost:5173 (serverul trebuie să ruleze pe 3001)
npm run build        # → dist/, pe care îl servește serverul
```

Din rădăcina proiectului, aceleași comenzi sunt `npm run dev:client` și `npm run build`.

## Structura

```
src/
  main.jsx                pornirea aplicației + importul stilurilor
  App.jsx                 alege zona după adresă: /, /partners, /admin
  auth.jsx                sesiunea curentă (întreabă serverul cine e logat; cookie-ul e trimis automat)
  api.js                  cererile către server; la 401 sesiunea e considerată expirată
  router.jsx              rutare minimă (navigate, Link, parametri din URL), cu View Transitions
  constants.js            tipurile de provocări, tab-urile, nivelurile
  app/                    aplicația pentru fani
    FanApp.jsx            login → lista de evenimente → ecranul unui eveniment
    AuthScreen.jsx        intrare / cont nou
    Home.jsx              salut, nivel, carduri de evenimente (înclinare 3D, LIVE)
    EventView.jsx         antet cu puncte animate, tab-uri cu tranziții, flux live, butonul ＋
    EventMap.jsx          harta: pini care pulsează, scene, poziția ta
    LineupTab.jsx         programul pe zile și scene, stele, colegii de echipă
    FlashBanner.jsx       bannerul și toast-ul flash quests, Countdown, eticheta de timp a unei provocări
    pins.js               HTML-ul pinilor, comun hărții 2D și 3D
    QuestList.jsx  QuestSheet.jsx  CreateQuestSheet.jsx  HypeTab.jsx  RankTab.jsx  ProfileTab.jsx
  partners/               portalul partenerilor (login, cerere de cont, festivaluri, statistici)
  admin/                  consola (Overview, Queue, Festivals, People, ActivityLog)
  map3d/                  harta 3D: catalog, modele (three.js), motor (MapLibre), vedere și editor
  claim/                  pagina deschisă de QR-ul unui premiu
  ui/                     componente comune
    bits.jsx              Aurora (fundal), LogoPin, CountUp, Segmented, Field, PasswordField, Button, …
    Sheet.jsx             panou care urcă de jos (portal în <body>, se închide trăgându-l în jos)
    Toasts.jsx            notificări cu bară de progres
    HypeMeter.jsx         inelul de hype animat
    MapPicker.jsx         hartă pentru ales locul unui festival + previzualizare
    WindowPicker.jsx      „When is it open?”: oricând / în timpul unui set / interval / flash
    FestivalForm.jsx      formularul de festival (organizatori și admin)
    ChangePassword.jsx    schimbarea parolei (și ecranul obligatoriu după o parolă generată)
  hooks/                  useGeo (GPS + teleportare demo), useLiveEvents (Server-Sent Events, cu verificare periodică),
                          useNow / useBoundary (timp), useReminders (toast înainte de un set salvat)
  lib/                    format (distanțe, ore), time (ceasul serverului, ferestre de timp), share (imaginea story), confetti
  styles/                 base.css (design system + animații), app.css, console.css
```

## Animații

Animațiile folosesc doar `transform` și `opacity`, ca să meargă fluid și pe telefoane:
- fundalul „aurora”;
- intrarea ecranelor și a listelor, în cascadă;
- tab-urile care alunecă, cu indicatorul animat;
- cifrele care numără până la valoarea nouă;
- bula „+80” când primești puncte;
- pinii care pulsează;
- podiumul care se ridică;
- confetti când rezolvi o provocare.

Pentru cine are activat în sistem „reduce motion”, toate se opresc.

## Istoric

Sursa originală a interfeței nu a fost niciodată pusă în git. A fost întâi reconstruită identic din build. Apoi interfața a fost refăcută complet: design nou animat, conturi cu parolă, portalul partenerilor și consola adminului în React.
