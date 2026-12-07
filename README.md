# QuestMap 📍

Aplicație socială gamificată care transformă orice eveniment live (festivaluri, concerte, convenții, evenimente în oraș) într-o hartă interactivă cu provocări (quest-uri).

- **Organizatorii și sponsorii** publică primele provocări oficiale, cu locație pe hartă, puncte și recompense.
- **Participanții** completează provocările la fața locului cu o fotografie. Poza e verificată după locație (geofence) și de AI (Claude vision). Participanții strâng puncte, urcă în clasament și deblochează recompense.
- După ce apar provocările oficiale, **participanții își pot crea propriile provocări** și le pot distribui pe **TikTok / Instagram**, ca imagine de tip story.
- Participanții **evaluează evenimentul principal și fiecare sub-eveniment** (artiști, panel-uri, food court). AI-ul agregă recenziile într-un **scor de hype live**.
- **Generator AI de provocări** pentru organizatori și sponsori.

## Structura proiectului

| Cale | Ce este |
|---|---|
| `server/src/` | API Express: reguli de joc, geofence, verificare AI, scor de hype, actualizări live (SSE) |
| `server/package.json` | Dependențele și scripturile serverului |
| `client/dist/` | Interfața web (React + Leaflet) deja construită, servită de server |
| `server/data/questmap.db` | Baza de date SQLite cu date demo (se creează automat dacă lipsește) |
| `package.json` | Scripturi din rădăcină: `install:all`, `start`, `dev` |

> ℹ️ Codul sursă al interfeței (`client/src/`) nu e în repo, doar build-ul ei (`client/dist/`). Aplicația funcționează complet, dar ca să modifici interfața e nevoie de sursa clientului.

## Rulare

Necesită **Node.js ≥ 22.13** (folosește modulul integrat `node:sqlite`). Din folderul `Hackhathon/`:

```bash
npm run install:all    # instalează dependențele serverului
npm start              # pornește aplicația pe http://localhost:3001
```

În terminal trebuie să apară `QuestMap API on http://localhost:3001 (AI: mock mode)`. Dacă portul e ocupat: `PORT=3002 npm start`.

## Cum testezi

Deschide http://localhost:3001 în browser.

| Ce testezi | Cum |
|---|---|
| Participant | Intră cu orice nume, apoi alege *Danube Pulse Festival*. |
| Rezolvarea unei provocări | *Quests* → alege o provocare → **🛰️ Demo: teleport** → **📷 Snap proof photo** → încarcă o poză → *Submit*. |
| Respingere pentru distanță | Trimite o poză fără să folosești teleportarea. |
| Respingere pentru poză duplicată | Trimite aceeași poză la altă provocare. |
| Rating și scor de hype | *Hype* → *Rate* → dă stele și scrie un comentariu. |
| Provocare proprie | **＋** → atinge harta → *Ideas* (AI) → alege o idee → *Publish*. |
| Organizator sau sponsor | Ieși din cont (butonul cu numele tău) și intră ca `Pulse Crew` sau `FizzUp`. |
| Actualizări live | Două ferestre cu conturi diferite (una în modul incognito): rezolvi o provocare într-una și vezi notificarea în cealaltă. |
| Pe telefon | Aceeași rețea Wi-Fi → `http://<IP-calculator>:3001` (IP-ul îl afli cu `hostname -I`). Pe `http` nu ai GPS, așa că folosește teleportarea. |

Ca s-o iei de la zero cu datele demo, oprește serverul, șterge `server/data/` și pornește-l din nou.

### AI

Fără credențiale, serverul rulează în **mod mock**: orice poză făcută în zona provocării e acceptată, iar scorul de hype se calculează doar din stele. Pentru AI real:

```bash
echo "ANTHROPIC_API_KEY=sk-ant-..." > server/.env    # cheia ta de API
npm start
```

Terminalul trebuie să arate `AI: Claude`. Test: trimite o poză care nu are legătură cu provocarea. Ar trebui respinsă.

Alternativ, fără cheie: autentificare din browser cu CLI-ul `ant` (`ant auth login`). CLI-ul **nu e instalat implicit**. Pe Linux, comanda de instalare e în [ghidul oficial](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart). Dacă ai Go: `go install github.com/anthropics/anthropic-cli/v2/cmd/ant@latest`.

Modelul implicit este `claude-opus-5-5` (se poate schimba cu `CLAUDE_MODEL`).

## Demo

- Baza de date conține două evenimente fictive: *Danube Pulse Festival* și *PixelCon 2026*.
- Conturi demo: `Pulse Crew` (organizator), `FizzUp` (sponsor). Orice alt nume devine participant.
- Dacă nu ești la locație, deschide o provocare și apasă **🛰️ Demo: teleport to this quest**.
- Link-uri directe: `/?as=<nume>&event=1&tab=hype` (tab-uri: map, quests, hype, rank, me).

## Limitări cunoscute (prototip de hackathon)

- Autentificarea se face doar cu un nume, fără parolă.
- Locația GPS poate fi falsificată. E nevoie de verificări suplimentare (EXIF, beacon-uri) pentru uz real.
