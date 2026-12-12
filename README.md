# QuestMap 📍

Aplicație socială gamificată care transformă orice eveniment live (festivaluri, concerte, convenții, evenimente în oraș) într-o hartă interactivă cu provocări (quest-uri).

- **Fanii** își fac cont (nume + parolă) și rămân logați 30 de zile. Rezolvă provocări la fața locului cu o fotografie, verificată după locație (geofence) și de AI. Strâng puncte, urcă în clasament și deblochează recompense.
- **Partenerii** (organizatori și sponsori) au conturi separate, private, pe `/partners`. Conturile sunt cerute și aprobate de admin, sau create direct de admin cu o parolă generată. Partenerii pun festivaluri pe hartă (cu aprobare) și publică provocări oficiale sau sponsorizate.
- **Adminul** (`/admin`) aprobă partenerii și festivalurile, decide ce a semnalat AI-ul, gestionează conturile și citește **jurnalul** cu tot ce s-a întâmplat. Detalii în [`ADMIN.md`](ADMIN.md).
- **AI-ul** verifică pozele și provocările create de fani: le aprobă, le trimite la admin sau le elimină. Tot AI-ul generează idei de provocări și calculează un **scor de hype live** din recenzii.
- Fanii își pot face propriile provocări și le pot distribui pe **TikTok / Instagram**, ca imagine de tip story.

**Stack:** Node.js + Express 5 · **PostgreSQL 16** · React 19 + Leaflet (Vite) · Gemini sau Claude API · Docker Compose

## Cele trei zone ale aplicației

| Adresă | Pentru cine | Ce găsești |
|---|---|---|
| http://localhost:3001/ | fani | login / cont nou, evenimente, hartă, provocări, hype, clasament, profil |
| http://localhost:3001/partners | organizatori, sponsori | login de partener, cerere de cont, portalul cu festivalurile și statisticile tale |
| http://localhost:3001/admin | admin | panou de control, coada de aprobări, festivaluri, conturi, jurnal |

### Conturi demo (după `npm run db:reset`)

| Cont | Unde | Parolă |
|---|---|---|
| `ana.beats`, `mihai_r`, `ioana.v` … (fani) | `/` | `questmap` |
| `Pulse Crew` (organizer) | `/partners` | `questmap` |
| `FizzUp` (sponsor) | `/partners` | `questmap` |
| `LunaFest Crew`, `SnackAttack` | cereri de partener care **așteaptă aprobarea** | `questmap` |
| `admin` | `/admin` | `ADMIN_PASSWORD` din `server/.env` (în dezvoltare, implicit `admin`) |

## Conturi și sesiuni

- **Login persistent:** după login, serverul pune un cookie `httpOnly`, care nu poate fi citit de scripturi. Sesiunea durează 30 de zile și se prelungește singură cât folosești aplicația. Când redeschizi aplicația, intri direct în cont.
- **Parolele** sunt salvate doar ca hash (scrypt). În baza de date, sesiunile se păstrează doar ca hash al token-ului.
- **Închiderea sesiunilor:** logout închide sesiunea de pe dispozitivul curent. Schimbarea parolei, resetarea ei de către admin sau dezactivarea contului închid sesiunile de pe celelalte dispozitive (sau de pe toate).
- **Protecții:**
  - cererile venite de pe alte site-uri sunt blocate (CSRF);
  - după 10 parole greșite pentru același cont, login-ul se blochează 15 minute;
  - fiecare login, reușit sau nu, apare în jurnal.
- **Conturi separate:** fanii intră pe `/`, partenerii pe `/partners`, adminul pe `/admin`. Dacă cineva încearcă pagina greșită, primește un link către cea corectă.
- **Parolă temporară:** un cont creat de admin primește o parolă generată (de forma `k7mq-x9pt-4rwd`), pe care partenerul trebuie să o schimbe la primul login.
- **Conturi vechi:** conturile de fan create înainte de parole (de exemplu cele importate din SQLite) își aleg parola la primul login. Conturile vechi de partener primesc parolă de la admin (*People → Reset password*).

## Profil, prieteni, login social

- **Nume unic:** un nume de utilizator = un singur cont, indiferent de litere mari sau mici. Regula e garantată de baza de date (index unic pe `lower(name)`).
- **My account** (meniul din dreapta sus sau tab-ul *Me*): poză de profil, nume complet, telefon, oraș, descriere. Telefonul îl vede doar proprietarul; numele complet, orașul și descrierea le văd prietenii.
- **Friends:** adaugi pe cineva după numele de utilizator, iar el acceptă sau refuză. Sugestiile pun întâi prietenii comuni, apoi oamenii de la aceleași evenimente.
- **Pagina de profil:** apasă pe cineva în *Friends*, în clasamente, în echipă sau în fluxul de poze. Oricine e logat vede punctele, nivelul, prietenii comuni, festivalurile și pozele aprobate; numele complet, orașul și descrierea le văd doar prietenii, iar telefonul nimeni.
- **Distribuire:** o provocare rezolvată are *Share to Instagram* (imagine story, prin meniul telefonului; pe desktop se descarcă) și *Share to Facebook* (pagina publică `/s/:id`, cu poza). Facebook poate citi pagina doar dacă aplicația e pe internet, nu pe `localhost`.

### Login cu Facebook și Instagram

1. Creează o aplicație pe https://developers.facebook.com/apps și adaugă *Facebook Login*, respectiv *Instagram → API setup with Instagram login*.
2. Adaugă adresele de întoarcere (*Valid OAuth Redirect URIs*):
   - `https://<domeniu>/api/auth/oauth/facebook/callback`
   - `https://<domeniu>/api/auth/oauth/instagram/callback`
3. Pune în `server/.env`: `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`, `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET` și `PUBLIC_URL=https://<domeniu>`, apoi repornește serverul.

Limitări impuse de Meta: login-ul cu Instagram merge doar pentru conturi **profesionale** (business / creator), iar până la aprobarea aplicației se pot loga doar conturile adăugate de tine în ea.

Cine are deja cont cu parolă își leagă Facebook / Instagram din *My account → Connected accounts*. Conturile nu se unesc automat după nume.

## Premii cu cod QR

1. Organizatorul, sponsorul sau adminul creează o provocare, scrie un premiu la *Reward* și lasă bifat *Claim with a QR code*. Adminul face asta din `/admin` → *Festivals* → *＋ quest*.
2. Fanul rezolvă provocarea. După aprobarea pozei apasă pe premiu, în provocare sau în tab-ul *Me → Rewards wallet*, și apare codul QR.
3. Echipa scanează QR-ul cu camera telefonului sau cu *Scan QR* din portal / consolă (ori scrie codul), se loghează dacă e nevoie și apasă *Mark as handed out*.

**Stoc:** la *How many rewards* se poate pune un număr limitat de premii. Premiul se dă la aprobarea pozei, în ordinea aprobării; când stocul s-a terminat, provocarea dă doar puncte. O poză care așteaptă adminul nu rezervă un premiu.

**Scanner:** camera live merge doar pe `https` (sau `localhost`). Pe `http` se poate fotografia QR-ul din același panou.

Codul merge o singură dată. Premiul poate fi predat doar de cel care a creat provocarea, de organizatorul festivalului sau de admin. Fiecare predare apare în jurnal.

QR-ul conține adresa de la care fanul a deschis aplicația. Dacă o deschide pe `localhost`, telefonul altcuiva nu o poate accesa: la teste folosește `http://<IP-calculator>:3001`.

## Programul festivalului (Lineup) și provocările cu fereastră de timp

**Lineup.** Tab-ul *Lineup* arată programul pe zile și scene, cu *Now playing* și *Up next*. Seturile de după miezul nopții (până la 06:00) apar la seara dinainte.
- **Steaua** salvează un set. Cu 10 minute înainte apare un toast, oriunde ești în aplicație.
- **Echipa:** pe fiecare set vezi avatarele colegilor de echipă care l-au salvat. Altcineva nu vede ce ai salvat.
- **Provocările legate de un set** apar și pe cardul lui.
- **Organizatorul** editează programul din `/partners` → *Edit the line-up*; adminul, și din `/admin` → *Festivals* → *line-up*. Când muți un set, se mută și provocările „during a set”.

**Când e deschisă o provocare** aleg partenerii și adminul, la *When is it open?*:

| Opțiune | Ce înseamnă |
|---|---|
| *Anytime* | fără limită |
| *During a set* | cât ține setul de la *Linked to*; urmează programul dacă se schimbă |
| *Custom* | început și/sau sfârșit alese |
| *⚡ Flash* | începe acum sau la o oră aleasă și ține 5–120 de minute (implicit 15) |

Înainte de început, provocarea apare estompată, cu *Opens at …*. După final dispare din listă și de pe hartă, dar rămâne în profilul celor care au rezolvat-o. **Regula e pe server:** o poză ajunsă în afara ferestrei primește 409, iar una ajunsă la timp rămâne valabilă și dacă adminul o aprobă mai târziu.

**Flash quests.** Cât nu sunt active, fanii nu le văd. Când încep (și cele programate), toți cei cu festivalul deschis primesc un toast și un banner cu numărătoare inversă, o singură dată. Un partener poate avea o singură flash quest la un moment dat.

**Orele** se salvează ca momente exacte și se afișează în ora telefonului. Textele scrise de server folosesc `EVENT_TZ` (implicit `Europe/Bucharest`).

**Fără SSE** (de exemplu prin tunelul rapid Cloudflare), aplicația verifică la 20 de secunde, deci flash quests ajung oricum.

**Pentru prezentare**, la *Danube Pulse*:
- `npm run demo:lineup` aliniază programul la ora curentă (un set live, unul peste 20 de minute), fără să șteargă conturi, puncte sau poze. Rulează-l chiar înainte de demo.
- `npm run demo:flash` lansează o flash quest de 15 minute; `npm run demo:flash -- 5`, una de 5 minute.

Artiștii din programul demo sunt reali, dar apar **doar cu numele**, sub textul *Demo lineup*: orele și provocările sunt inventate, iar recenzii demo despre ei nu există.

## Harta 3D (opțională)

Orice festival poate avea, pe lângă harta 2D, o hartă 3D. Fanul trece de la una la alta din comutatorul **2D / 3D** de pe hartă, iar alegerea se ține minte pe dispozitiv. Provocările, prietenii, punctul de întâlnire și GPS-ul sunt aceleași pe ambele. Festivalurile fără hartă 3D nu arată comutatorul și nu descarcă nimic în plus.

- **Adminul:** `/admin` → *Festivals* → coloana *3D map* → *＋ add* / *edit*. Se publică direct.
- **Organizatorul:** `/partners` → cardul festivalului → *Propose one*. Apare fanilor după aprobarea din *Review queue*, unde adminul o poate previzualiza. Cât timp o versiune nouă așteaptă, rămâne vizibilă cea veche.
- **Editorul:** alegi un obiect (scenă, roată, cort, food stall…), atingi harta, apoi îi schimbi rotația, mărimea, culoarea și numele. Unghiul camerei din momentul salvării devine vederea de pornire.

**Hărțile demo:** `npm run db:demo-3d` pune hartă 3D la *Danube Pulse* (festival fictiv, pe planul real al Parcului Regele Mihai I din București) și adaugă festivalul *Nibiru* din Costinești, fără să atingă restul datelor (după `db:reset` există deja). Nibiru e o demonstrație neoficială: zonele sunt așezate aproximativ la locul lor real, modelele sunt stilizate, iar provocările sunt inventate.

Tehnic: [MapLibre](https://maplibre.org) + three.js. Străzile și clădirile vin gratuit, fără cheie, de la [OpenFreeMap](https://openfreemap.org) (date © OpenStreetMap). Fără internet rămân terenul și obiectele festivalului. E nevoie de WebGL 2; altfel aplicația rămâne pe 2D. Un obiect nou se adaugă în `client/src/map3d/catalog.js`, `models.js` și în `OBJECT_TYPES` din `server/src/map3d.js`.

## Echipe și prieteni pe hartă

**Echipe („crews”).** În tab-ul *Rank → Crews* creezi o echipă (nume + emoji) la festivalul curent și îți inviți prietenii. Reguli:
- cel mult **6 oameni** (membri + invitați) și **o singură echipă pe festival** pentru fiecare om (impus și de baza de date);
- inviți doar prieteni acceptați; orice membru poate invita, nu există „căpitan” și nimeni nu e dat afară;
- punctele echipei sunt suma punctelor membrilor la acest festival; când pleacă ultimul membru, echipa dispare;
- o invitație nouă apare ca punct roz pe tab-ul *Rank*.

**Clasamente.** *Rank* are trei vederi: *Everyone* (podiumul de până acum), *Friends* (tu și prietenii tăi, cu „încă X puncte ca să-l depășești pe Y”) și *Crews*.

**Punctul de întâlnire.** Din cardul echipei, *Set on map / Move* → atingi harta → alegi o etichetă → 🚩 apare pe harta tuturor membrilor echipei.

**Prietenii pe hartă.** Butonul *Share location* de pe hartă e **oprit implicit**. Pornit, te văd doar prietenii acceptați și colegii de echipă de la acel festival. Poziția se păstrează doar cât ești la mai puțin de 5 km de festival (altfel ești ascuns, ca nimeni să nu vadă unde locuiești). Oprirea șterge poziția; după 12 ore fără actualizări se șterge singură. Pozițiile nu trec prin fluxul live public, ci doar printr-o rută cu sesiune, citită de aplicație la 15 secunde. Pinii mai vechi de 15 minute apar estompați.

**Demo:** după `npm run db:reset`, *ana.beats* e în echipa *Bass Pirates* cu *mihai_r* (*ioana.v* e invitată) și îi vede pe hartă pe *mihai_r* și *ioana.v*. Pozițiile demo expiră după 12 ore, iar `db:reset` le reîmprospătează. Dacă te loghezi ca *mihai_r* departe de festival, telefonul lui trimite locația reală și el dispare de pe harta Anei; folosește *Demo: teleport* dintr-o provocare ca să „fii” la festival.

## Structura proiectului

| Cale | Ce este |
|---|---|
| `server/src/index.js` | API Express: reguli de joc, geofence, verificare AI, clasament, actualizări live (SSE) |
| `server/src/auth.js` | Parole (scrypt), sesiuni cookie, protecție CSRF, limitarea încercărilor |
| `server/src/routes/` | `auth.js` (conturi), `oauth.js` (login social), `profile.js`, `friends.js`, `users.js` (pagina de profil), `crews.js` (echipe, clasamentul prietenilor), `locations.js` (prietenii pe hartă), `maps.js` (harta 3D), `lineup.js` (programul și stelele), `claims.js` (predarea premiilor), `admin.js` (consola), `portal.js` (parteneri) |
| `server/src/windows.js`, `flash.js`, `reminders.js` | Ferestrele de timp ale provocărilor, anunțarea flash quests, ce seturi trebuie anunțate și când |
| `server/src/photo.js` | Curățarea pozelor de dovadă: JPEG fără metadate (EXIF / GPS), maxim 2048 px |
| `server/src/audit.js` | Jurnalul de acțiuni |
| `server/src/db.js`, `migrate.js` | Conexiunea la PostgreSQL și aplicarea migrațiilor |
| `server/db/migrations/` | Schema bazei de date, în fișiere `.sql` numerotate |
| `server/src/seed.js` | Datele demo (se pun doar dacă baza e goală) |
| `server/src/hype.js`, `ai.js`, `gemini.js`, `live.js` | Scorul de hype, apelurile AI (Claude / Gemini), Server-Sent Events |
| `server/scripts/` | `reset-db.js` (revenire la datele demo), `import-sqlite.js` (import din vechea bază SQLite) |
| `client/src/` | Interfața React: `app/` (fani), `partners/`, `admin/`, `ui/` (componente comune), `styles/` |
| `client/dist/` | Interfața construită (`npm run build`), servită de server |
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
npm run install:all                  # dependențele serverului și ale interfeței
npm run db:up                        # pornește PostgreSQL în Docker
npm run dev                          # pornește serverul și îl repornește la fiecare modificare
```

În terminal trebuie să apară `migrație aplicată: ...` (doar prima dată) și:

```
QuestMap API on http://localhost:3001  (AI: mock mode, DB: postgres://questmap:***@localhost:5432/questmap)
Partners: http://localhost:3001/partners   Admin: http://localhost:3001/admin
```

Ca să pornești de la zero cu conturile demo de mai sus: `npm run db:reset`.

### Varianta 2: totul în Docker (cum ai rula pe un server)

```bash
npm run docker:up        # = docker compose up -d --build
npm run docker:logs      # urmărește log-urile aplicației
```

În Docker, aplicația rulează în producție, deci **`ADMIN_PASSWORD` trebuie să fie setată în `server/.env`**. Altfel `/admin` rămâne dezactivat.

### Varianta 3: fără Docker

Pune în `server/.env` adresa unei baze PostgreSQL existente (Neon, Supabase, Render sau una instalată local):

```
DATABASE_URL=postgres://utilizator:parola@host:5432/baza?sslmode=require
```

### Lucrul la interfață (client/src)

Pornește serverul ca de obicei (`npm run dev`), apoi, într-un al doilea terminal:

```bash
npm run dev:client       # interfața pe http://localhost:5173, se reîncarcă la fiecare salvare
npm run build            # când ai terminat: reconstruiește client/dist
```

Cererile către `/api` și `/uploads` sunt trimise automat la serverul de pe portul 3001. Structura interfeței e descrisă în [`client/README.md`](client/README.md).

### Dacă ceva nu merge

| Problemă | Soluție |
|---|---|
| `Nu mă pot conecta la PostgreSQL` | Baza de date nu e pornită: `npm run db:up`. Verifici cu `docker compose ps`. |
| `password authentication failed` / portul 5432 e ocupat | Ai un PostgreSQL instalat local. Pune `PG_PORT=5433` într-un fișier `.env` în rădăcina proiectului și `...@localhost:5433/questmap` în `server/.env`, apoi rulează `docker compose down` și `npm run db:up`. |
| Portul 3001 e ocupat | `PORT=3002` în `server/.env` |
| `Cannot find package 'pg'` / `vite` | Nu ai rulat `npm run install:all` după actualizare |
| „Too many attempts” la login | 10 parole greșite pentru același cont: așteaptă 15 minute sau repornește serverul |
| Un partener vechi nu poate intra | Contul nu are parolă: în `/admin` → *People* → *Reset password* |

## Baza de date

### Comenzi

| Comandă | Ce face |
|---|---|
| `npm run db:up` / `npm run db:down` | Pornește / oprește PostgreSQL |
| `npm run db:migrate` | Aplică migrațiile noi (se face oricum automat la pornirea serverului) |
| `npm run db:reset` | **Șterge toate datele** și pune la loc datele demo. Util înainte de prezentare. |
| `npm run demo:lineup` / `npm run demo:flash` | Programul demo la ora curentă / o flash quest imediată, la Danube Pulse |
| `npm run db:demo-3d` | Adaugă hărțile 3D demo (Danube Pulse, Nibiru) fără să șteargă nimic |
| `npm run db:import-sqlite` | Copiază datele din vechea bază `server/data/questmap.db` (adaugă `-- --force` dacă PostgreSQL are deja date) |
| `npm run db:psql` | Consolă SQL în baza din Docker (`\dt` = tabele, `\q` = ieșire) |

### Tabele

| Tabelă | Conține |
|---|---|
| `users` | Conturi: rol (`attendee` / `organizer` / `sponsor` / `admin`), status (`active` / `pending` / `rejected` / `disabled`), hash-ul parolei |
| `sessions` | Sesiunile de login (hash-ul token-ului din cookie, expirare, dispozitiv) |
| `friendships` | Prietenii și cereri (`pending` / `accepted`), una per pereche |
| `social_accounts` | Conturile Facebook / Instagram legate de un utilizator |
| `crews`, `crew_members` | Echipele de la un festival, membrii și invitațiile; punctul de întâlnire |
| `live_locations` | Locația live împărțită cu prietenii (un rând per om, cât partajarea e pornită) |
| `event_maps` | Hărțile 3D: versiunea publicată, propunerile și istoricul lor |
| `events` | Festivaluri, cu coordonate și status de aprobare |
| `sub_events` | Artiști, panel-uri, scene, food court dintr-un festival, cu scenă și ore |
| `saved_sets` | Seturile salvate de fani (*My lineup*) |
| `challenges` | Provocări: sursă (`official` / `sponsor` / `community` / `ai`), loc, rază, puncte, recompensă, verdictul AI |
| `submissions` | Pozele trimise: hash (pentru duplicate), distanță, verdict, puncte |
| `ratings` | Stele și comentarii (o evaluare per utilizator per țintă) |
| `hype` | Scorul de hype, cu rezumatul și temele AI (`themes` e `JSONB`) |
| `audit_log` | Jurnalul: cine (utilizator, AI, admin, sistem) a făcut ce, când și de ce |
| `schema_migrations` | Ce migrații s-au aplicat |

### Cum schimbi schema

Nu modifica migrațiile care au rulat deja. Creezi un fișier nou, de exemplu `server/db/migrations/013_badges.sql`:

```sql
ALTER TABLE users ADD COLUMN badge TEXT;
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

Parametrii se scriu `$1, $2, ...` și se trimit separat. Nu lipi niciodată date de la utilizator direct în textul SQL. Când trimiți un cont către client, folosește `publicUser(u)` din `auth.js`, ca hash-ul parolei să nu plece niciodată din server.

## Cum testezi

| Ce testezi | Cum |
|---|---|
| Cont nou de fan | `/` → *Create account* → nume + parolă (minim 8 caractere). |
| Rămâi logat | Închide tab-ul sau browserul și redeschide `/`: intri direct în cont. |
| Provocare rezolvată | *Danube Pulse Festival* → *Quests* → o provocare → **🛰️ Demo: teleport** → **📷 Snap proof photo** → *Submit*. La verificare reușită apare confetti. |
| Poză trimisă la admin | În modul mock, cam una din patru poze e „neclară” și ajunge în coada adminului. |
| Program și stele | `ana.beats` → *Danube Pulse* → *Lineup*: un set e live, altul începe curând. Apasă steaua unui set. |
| Flash quest | Ține festivalul deschis și rulează `npm run demo:flash`: în câteva secunde apar toast-ul și bannerul. |
| Provocare proprie | Butonul **＋** → atinge harta → *Ideas* (AI) → *Publish*. Una cu „beer” merge la admin, una cu „steal” e respinsă. |
| Hype | *Hype* → *Rate* → stele + comentariu. |
| Cerere de partener | `/partners` → *Request account*. Apoi, în `/admin` → *Review queue*, aprob-o. |
| Partener creat de admin | `/admin` → *People* → *Create partner account*. Te loghezi cu parola afișată pe `/partners` și ți se cere imediat o parolă nouă. |
| Festival nou | Ca `Pulse Crew` pe `/partners` → *Request a festival* → pin pe hartă. Îl aprobi în `/admin`, iar apoi apare pe `/`. |
| Cont dezactivat | `/admin` → *People* → *Disable*. Utilizatorul e scos din aplicație imediat. |
| Jurnal | `/admin` → *Activity log* → filtrul *Accounts* (login-uri, conturi, aprobări). |
| Actualizări live | Două ferestre cu conturi diferite (una incognito): rezolvi o provocare într-una și o vezi apărând în cealaltă. |
| Starea serverului | http://localhost:3001/api/health → `{"ok":true,"db":"up"}` |
| Pe telefon | Aceeași rețea Wi-Fi → `http://<IP-calculator>:3001`. GPS-ul real merge doar pe `https`, deci pe `http` folosește teleportarea. |

### AI

Fără cheie, serverul rulează în **mod mock**: reguli simple pentru provocări, iar pozele din zona provocării sunt în general acceptate.

**Gratuit, cu Gemini:**
1. Creează o cheie la https://aistudio.google.com/apikey, într-un proiect **fără facturare activată**.
2. Pune-o în `server/.env`: `GEMINI_API_KEY=...`
3. Verifică: `npm run ai:check`, apoi repornește serverul. Terminalul trebuie să arate `AI: Gemini`.

Modelul implicit e `gemini-3.5-flash-lite` (se schimbă cu `GEMINI_MODEL`). Planul gratuit are limite de cereri pe minut și pe zi. Când sunt depășite, pozele și provocările fanilor merg la admin, iar *Ideas* cere să încerci mai târziu.

⚠️ Pe planul gratuit, Google poate folosi conținutul trimis, **inclusiv pozele participanților**, ca să-și îmbunătățească produsele. La un eveniment real folosiți planul plătit sau anunțați participanții.

**Cu Claude:** lasă `GEMINI_API_KEY` gol și pune `ANTHROPIC_API_KEY=sk-ant-...` (modelul se schimbă cu `CLAUDE_MODEL`). Dacă există ambele chei, se folosește Gemini. `AI_MODE=mock` forțează modul mock.

## Limitări cunoscute (prototip de hackathon)

- Nu există resetare de parolă prin email: o face adminul (*People → Reset password*).
- Locația GPS poate fi falsificată. Pentru uz real e nevoie de verificări suplimentare (EXIF, beacon-uri).
- Pozele se salvează pe disc (`server/uploads`, respectiv volumul Docker `uploads`), nu într-un serviciu de stocare.
- Parola bazei de date din `docker-compose.yml` (`questmap`) e doar pentru dezvoltare locală.
