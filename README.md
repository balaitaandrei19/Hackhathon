# QuestMap 📍

Aplicație socială gamificată care transformă orice eveniment live (festivaluri, concerte, convenții, evenimente în oraș) într-o hartă interactivă cu provocări (quest-uri).

- **Organizatorii și sponsorii** publică primele provocări oficiale, cu locație pe hartă, puncte și recompense.
- **Participanții** completează provocările la fața locului cu o fotografie. Poza e verificată după locație (geofence) și de AI (Claude vision). Participanții strâng puncte, urcă în clasament și deblochează recompense.
- După ce apar provocările oficiale, **participanții își pot crea propriile provocări** și le pot distribui pe **TikTok / Instagram**, ca imagine de tip story.
- Participanții **evaluează evenimentul principal și fiecare sub-eveniment** (artiști, panel-uri, food court). AI-ul agregă recenziile într-un **scor de hype live**.
- **Generator AI de provocări** pentru organizatori și sponsori.
- **Panou de admin** (`/admin`): adminul aprobă organizatorii și fiecare festival nou. AI-ul verifică provocările create de participanți și pozele trimise: le aprobă, le trimite la admin sau le elimină. Fiecare acțiune intră într-un **jurnal**. Detalii în [`ADMIN.md`](ADMIN.md).

**Stack:** Node.js + Express 5 · **PostgreSQL 16** · React + Leaflet (build în `client/dist`) · Claude API · Docker Compose

## Structura proiectului

| Cale | Ce este |
|---|---|
| `server/src/index.js` | API Express: reguli de joc, geofence, verificare AI, clasament, actualizări live (SSE) |
| `server/src/routes/admin.js`, `portal.js` | API-ul adminului și al portalului pentru organizatori |
| `server/src/audit.js`, `admin-auth.js` | Jurnalul de acțiuni și autentificarea adminului (parolă + token) |
| `server/public/admin/` | Pagina `/admin`: panoul adminului și portalul organizatorilor (HTML/CSS/JS, fără build) |
| `server/src/db.js` | Conexiunea la PostgreSQL (pool `pg`) și helperii `all` / `get` / `run` / `transaction` |
| `server/src/migrate.js` | Aplică migrațiile SQL la pornire |
| `server/db/migrations/` | Schema bazei de date, în fișiere `.sql` numerotate |
| `server/src/seed.js` | Datele demo (se pun doar dacă baza e goală) |
| `server/src/hype.js`, `ai.js`, `live.js` | Scorul de hype, apelurile către Claude, Server-Sent Events |
| `server/scripts/` | `reset-db.js` (revenire la datele demo), `import-sqlite.js` (import din vechea bază SQLite) |
| `client/src/` | Codul sursă al interfeței (React + Leaflet): `App.jsx`, `components/`, `hooks/`, `lib/`, `styles.css` |
| `client/dist/` | Interfața construită din `client/src` (`npm run build`), servită de server |
| `docker-compose.yml`, `Dockerfile` | PostgreSQL și aplicația în containere |

> ℹ️ `client/dist` e păstrat în git, ca aplicația să meargă doar cu `npm start`, fără build. După orice schimbare în `client/src` rulează `npm run build` și pune în commit și `client/dist`. Imaginea Docker construiește oricum interfața direct din sursă.

## Rulare

### Ce trebuie instalat

- **Node.js ≥ 22.13** — `node --version`
- **Docker** (pe Windows: Docker Desktop cu WSL 2) — `docker compose version`

### Varianta 1: PostgreSQL în Docker, serverul cu Node (recomandată pentru dezvoltare)

Din folderul `Hackhathon/`:

```bash
cp server/.env.example server/.env   # o singură dată (setează și ADMIN_PASSWORD)
npm run install:all                  # instalează dependențele serverului și ale interfeței
npm run db:up                        # pornește PostgreSQL în Docker
npm run dev                          # pornește serverul și îl repornește la fiecare modificare
```

În terminal trebuie să apară:

```
migrație aplicată: 001_init.sql
Seeding demo data…
QuestMap API on http://localhost:3001  (AI: mock mode, DB: postgres://questmap:***@localhost:5432/questmap)
```

Deschide http://localhost:3001. La pornirile următoare ajung `npm run db:up` și `npm run dev`.

### Varianta 2: totul în Docker (cum ai rula pe un server)

```bash
npm run docker:up        # = docker compose up -d --build
npm run docker:logs      # urmărește log-urile aplicației
```

Aplicația e pe http://localhost:3001. Oprire: `docker compose down`. Datele rămân în volumul `pgdata`. Cu `docker compose down -v` se șterg și datele.

### Varianta 3: fără Docker

Pune în `server/.env` adresa unei baze PostgreSQL existente: un PostgreSQL instalat local sau o bază gratuită de la Neon, Supabase sau Render. Apoi rulezi `npm run install:all` și `npm run dev`. Schema se creează automat la pornire.

```
DATABASE_URL=postgres://utilizator:parola@host:5432/baza?sslmode=require
```

### Lucrul la interfață (client/src)

Pornește serverul ca de obicei (`npm run dev`), apoi, într-un al doilea terminal:

```bash
npm run dev:client       # interfața pe http://localhost:5173, se reîncarcă la fiecare salvare
```

Cererile către `/api`, `/uploads` și `/admin` sunt trimise automat la serverul de pe portul 3001. Când ai terminat:

```bash
npm run build            # reconstruiește client/dist (pe care îl servește serverul pe portul 3001)
```

| Fișier | Ce conține |
|---|---|
| `src/App.jsx` | Login → lista de evenimente → ecranul unui eveniment |
| `src/components/EventView.jsx` | Ecranul unui eveniment: antet, tab-uri, butonul ＋, actualizări live |
| `src/components/EventMap.jsx` | Harta (Leaflet) cu pinii provocărilor, scenele și poziția ta |
| `src/components/QuestSheet.jsx` | Detaliile unei provocări, poza de dovadă, verdictul AI, distribuirea |
| `src/components/CreateQuestSheet.jsx` | Formularul de provocare nouă, cu idei generate de AI |
| `src/components/QuestList.jsx`, `HypeTab.jsx`, `RankTab.jsx`, `ProfileTab.jsx` | Celelalte tab-uri |
| `src/api.js` | Cererile către server și contul salvat în browser |
| `src/hooks/` | Locația GPS (`useGeo`) și actualizările live (`useLiveEvents`) |
| `src/lib/share.js` | Imaginea de tip „story” pentru TikTok / Instagram |
| `src/styles.css` | Toate stilurile; culorile sunt variabile în `:root` |

### Dacă ceva nu merge

| Problemă | Soluție |
|---|---|
| `Nu mă pot conecta la PostgreSQL` | Baza de date nu e pornită: `npm run db:up`. Verifici cu `docker compose ps`. |
| Portul 5432 e ocupat (ai deja un PostgreSQL local) | `PG_PORT=5433 docker compose up -d db` și în `server/.env`: `...@localhost:5433/questmap` |
| Portul 3001 e ocupat | `PORT=3002` în `server/.env` |
| `Cannot find package 'pg'` | Nu ai rulat `npm run install:all` după actualizare |

## Baza de date

### Comenzi

| Comandă | Ce face |
|---|---|
| `npm run db:up` / `npm run db:down` | Pornește / oprește PostgreSQL |
| `npm run db:migrate` | Aplică migrațiile noi (se face oricum automat la pornirea serverului) |
| `npm run db:reset` | **Șterge toate datele** și pune la loc datele demo. Util înainte de prezentare. |
| `npm run db:import-sqlite` | Copiază datele din vechea bază `server/data/questmap.db` (adaugă `-- --force` dacă PostgreSQL are deja date) |
| `npm run db:psql` | Consolă SQL în baza din Docker (`\dt` = tabele, `\q` = ieșire) |

### Tabele

| Tabelă | Conține |
|---|---|
| `users` | Conturi: `attendee`, `organizer` sau `sponsor` |
| `events` | Evenimente principale (festival, convenție...), cu coordonate |
| `sub_events` | Artiști, panel-uri, scene, food court dintr-un eveniment |
| `challenges` | Provocări: sursă (`official`/`sponsor`/`community`/`ai`), loc, rază, puncte, recompensă |
| `submissions` | Pozele trimise: hash (pentru duplicate), distanță, verdict, puncte |
| `ratings` | Stele și comentarii (o singură evaluare per utilizator per țintă) |
| `hype` | Scorul de hype calculat, cu rezumatul și temele AI (`themes` e `JSONB`) |
| `audit_log` | Jurnalul: cine (utilizator, AI, admin, sistem) a făcut ce, când și de ce |
| `schema_migrations` | Ce migrații s-au aplicat |

### Cum schimbi schema

Nu modifica `001_init.sql` după ce a rulat. Creezi un fișier nou, de exemplu `server/db/migrations/002_badges.sql`:

```sql
ALTER TABLE users ADD COLUMN avatar_url TEXT;
```

La următoarea pornire a serverului (sau cu `npm run db:migrate`), fișierul se aplică o singură dată.

### Cum scrii o interogare nouă

```js
import { all, get, run, transaction } from "./db.js";

const user = await get("SELECT * FROM users WHERE name = $1", name);      // un rând sau null
const list = await all("SELECT * FROM events ORDER BY starts_at");          // toate rândurile
const { rows } = await run("INSERT INTO users (name) VALUES ($1) RETURNING id", name);
await transaction(async ({ run }) => { /* mai multe INSERT-uri: toate sau niciunul */ });
```

Parametrii se scriu `$1, $2, ...` și se trimit separat. Nu lipi niciodată date de la utilizator direct în textul SQL.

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
| Organizator sau sponsor | Ieși din cont (butonul cu numele tău) și intră ca `Pulse Crew` sau `FizzUp`. Un cont nou care alege „Organizer” rămâne participant până îl aprobă adminul. |
| Admin și moderare | http://localhost:3001/admin → `admin` / parola din `server/.env` (în dezvoltare, implicit `admin`). Pașii completi sunt în [`ADMIN.md`](ADMIN.md). |
| Actualizări live | Două ferestre cu conturi diferite (una în modul incognito): rezolvi o provocare într-una și vezi notificarea în cealaltă. |
| Datele chiar sunt în PostgreSQL | `npm run db:psql`, apoi `SELECT name, points_awarded FROM submissions JOIN users u ON u.id = user_id;` |
| Starea serverului | http://localhost:3001/api/health → `{"ok":true,"db":"up"}` |
| Pe telefon | Aceeași rețea Wi-Fi → `http://<IP-calculator>:3001` (IP-ul îl afli cu `ipconfig` pe Windows sau `hostname -I` pe Linux). Pe `http` nu ai GPS, așa că folosește teleportarea. |

Ca s-o iei de la zero cu datele demo: `npm run db:reset`.

### AI

Fără credențiale, serverul rulează în **mod mock**: orice poză făcută în zona provocării e acceptată, iar scorul de hype se calculează doar din stele. Pentru AI real, pune cheia în `server/.env`:

```
ANTHROPIC_API_KEY=sk-ant-...
```

Repornește serverul. Terminalul trebuie să arate `AI: Claude`. Test: trimite o poză care nu are legătură cu provocarea. Ar trebui respinsă. Cu Docker, aceeași cheie din `server/.env` e preluată automat de containerul `app`.

Modelul implicit este `claude-opus-5-5` (se poate schimba cu `CLAUDE_MODEL`).

## Demo

- Baza de date conține două evenimente fictive: *Danube Pulse Festival* și *PixelCon 2026*.
- Conturi demo: `Pulse Crew` (organizator), `FizzUp` (sponsor). Orice alt nume devine participant.
- Dacă nu ești la locație, deschide o provocare și apasă **🛰️ Demo: teleport to this quest**.
- Link-uri directe: `/?as=<nume>&event=1&tab=hype` (tab-uri: map, quests, hype, rank, me).

## Limitări cunoscute (prototip de hackathon)

- Autentificarea se face doar cu un nume, fără parolă (excepție: adminul, care are parolă).
- Locația GPS poate fi falsificată. E nevoie de verificări suplimentare (EXIF, beacon-uri) pentru uz real.
- Pozele se salvează pe disc (`server/uploads`, respectiv volumul Docker `uploads`), nu într-un serviciu de stocare.
- Parola bazei de date din `docker-compose.yml` (`questmap`) e doar pentru dezvoltare locală.
