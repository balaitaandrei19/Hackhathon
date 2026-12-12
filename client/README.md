# QuestMap: interfața web

React 19 + Leaflet (react-leaflet 5), construită cu Vite.

```bash
npm install          # o singură dată
npm run dev          # http://localhost:5173 (serverul trebuie să ruleze pe 3001)
npm run build        # → dist/, pe care îl servește serverul
```

Din rădăcina proiectului, aceleași comenzi sunt `npm run dev:client` și `npm run build`.

## De unde vine această sursă

Sursa originală (`client/src`) nu a fost niciodată pusă în git. Exista doar build-ul ei (`dist/`), un singur fișier JavaScript minificat. Codul din `src/` a fost rescris pornind de la acel build: aceleași componente, aceleași texte, aceeași logică, de data asta cu nume clare și comentarii. CSS-ul e cel original.

Verificări făcute la rescriere:
- **Texte:** toate cele 1.564 de texte din bundle-ul nou (etichete, mesaje, URL-uri, clase CSS) sunt identice cu cele din bundle-ul vechi.
- **CSS:** CSS-ul rezultat la build e identic, octet cu octet, cu cel vechi.
- **Ecrane:** 26 de ecrane și fluxuri (login, listă, hartă, filtre, provocare, trimiterea unei poze aprobate și a uneia trimise la admin, creare de provocare cu idei AI și moderare, hype, comentarii, evaluare, clasament, profil, desktop) au fost fotografiate cu interfața veche și cu cea nouă. Imaginile sunt identice pixel cu pixel.

## Structura

```
src/
  main.jsx              pornirea aplicației + importul stilurilor
  App.jsx               login → lista de evenimente → ecranul unui eveniment
  api.js                cererile către server, contul salvat în localStorage
  constants.js          tipurile de provocări, rolurile, tab-urile
  styles.css            toate stilurile (variabilele de culoare sunt în :root)
  hooks/
    useGeo.js           locația GPS + „teleportarea” demo
    useLiveEvents.js    actualizări live de la server (Server-Sent Events)
  lib/
    format.js           distanțe și ore
    share.js            imaginea de tip story pentru TikTok / Instagram
  components/
    Login.jsx  Home.jsx  HypeMeter.jsx  Sheet.jsx
    EventView.jsx       ecranul unui eveniment (tab-uri, butonul ＋, notificări)
    EventMap.jsx        harta cu pini, scene și poziția ta
    QuestList.jsx       tab-ul Quests
    QuestSheet.jsx      detaliile unei provocări + trimiterea pozei
    CreateQuestSheet.jsx  formularul de provocare nouă (cu idei AI)
    HypeTab.jsx         scorurile de hype, comentariile, evaluarea
    RankTab.jsx         clasamentul + pozele aprobate
    ProfileTab.jsx      nivelul, recompensele, istoricul pozelor
```
