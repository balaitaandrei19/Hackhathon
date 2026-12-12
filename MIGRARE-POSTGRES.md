# Trecerea de la SQLite la PostgreSQL

Documentul ăsta descrie ce s-a schimbat în proiect, de ce, și pașii pe care îi ai de făcut. Pentru rularea de zi cu zi, vezi `README.md`.

---

## 1. Analiza aplicației (înainte de schimbare)

**Ce funcționa bine:**
- Logica jocului e completă și coerentă: geofence cu formula haversine, detectarea pozelor duplicate prin hash SHA-256, limite pentru provocările comunității (maxim 5 pe eveniment, maxim 60 de puncte, deblocate doar după cele oficiale).
- AI-ul are mod mock, deci aplicația merge și fără cheie de API.
- Scorul de hype combină trei semnale (stele, entuziasmul din comentarii, activitatea recentă) și se recalculează live prin Server-Sent Events.

**Probleme găsite:**

| Problemă | Rezolvat? |
|---|---|
| Baza de date era un fișier SQLite **pus în git**: fiecare test o modifica și apărea în `git status` | ✅ Acum e PostgreSQL. Fișierul `.db` nu mai e urmărit de git. |
| `server/node_modules` era pus în git (≈5.500 de fișiere) | ✅ Scos din git, se reinstalează cu `npm install` |
| `.gitignore` ignora `client/dist`, adică singura versiune a interfeței | ✅ Corectat: `client/dist` rămâne în git |
| Un id invalid în URL (ex. `/api/events/abc`) | ✅ Acum întoarce 404 |
| O dată calendaristică greșită sau o legătură către ceva inexistent dădea eroare 500 | ✅ Acum întoarce 400 |
| Două login-uri simultane cu același nume puteau da eroare | ✅ `INSERT ... ON CONFLICT DO NOTHING` |
| La `/api/events/:id`, statisticile se calculau cu 2 interogări pentru fiecare provocare (N+1) | ✅ O singură interogare cu subselecții |
| Terminații de linie amestecate Windows/Linux (CRLF/LF) | ✅ Adăugat `.gitattributes` |
| **Lipsea sursa interfeței (`client/src/`)** | ✅ Rescrisă ulterior în React și apoi refăcută complet, cu design animat, conturi cu parolă, portal de parteneri și consolă de admin. Vezi `client/README.md`. |
| Autentificare doar cu nume, fără parolă | ✅ Rezolvat ulterior: conturi cu parolă și sesiuni cookie de 30 de zile (vezi `README.md` → „Conturi și sesiuni”). |

---

## 2. De ce PostgreSQL

- E o bază de date de tip server: mai mulți utilizatori și mai multe instanțe ale aplicației pot scrie simultan.
- Rulează identic local (Docker) și online (Neon, Supabase, Render, AWS RDS), deci aplicația poate fi pusă pe internet pentru juriu.
- Are tipuri reale pentru date: `TIMESTAMPTZ` pentru momente de timp, `JSONB` pentru temele AI, `CHECK` pentru valorile permise (rol, sursă, status).
- E standardul în industrie, așa că integrarea cu Docker Compose, migrații și health check arată ca un proiect real.

---

## 3. Ce s-a schimbat, fișier cu fișier

| Fișier | Schimbare |
|---|---|
| `server/db/migrations/001_init.sql` | **Nou.** Schema pentru PostgreSQL: aceleași 7 tabele, cu tipuri PostgreSQL, constrângeri `CHECK` și indexuri pe coloanele folosite des. |
| `server/src/migrate.js` | **Nou.** Aplică fișierele din `migrations/` o singură dată, în ordine, și le notează în `schema_migrations`. Folosește un advisory lock, ca două instanțe pornite simultan să nu migreze în paralel. |
| `server/src/db.js` | **Rescris.** În loc de `node:sqlite`: un pool de conexiuni `pg`, helperii `all` / `get` / `run` (acum asincroni), `transaction()` și `waitForDb()`, care așteaptă baza de date la pornire. Conversiile de tipuri țin JSON-ul trimis interfeței identic cu cel de înainte. |
| `server/src/index.js` | Toate rutele sunt `async` și folosesc `await`. Parametrii trec de la `?` la `$1, $2…`, iar `lastInsertRowid` e înlocuit de `RETURNING id`. Am adăugat `/api/health`, mesaje clare de eroare și oprire curată la Ctrl+C. |
| `server/src/hype.js` | Asincron. `datetime('now')` devine `now()`. `themes` e `JSONB`, deci nu mai e nevoie de `JSON.parse`. |
| `server/src/seed.js` | Asincron, într-o singură tranzacție. |
| `server/scripts/import-sqlite.js` | **Nou.** Copiază datele din vechiul `questmap.db` în PostgreSQL, cu aceleași id-uri, și convertește orele în UTC. |
| `server/scripts/reset-db.js` | **Nou.** Golește baza și pune la loc datele demo. |
| `docker-compose.yml` | **Nou.** Serviciul `db` (PostgreSQL 16, cu health check și volum persistent) și serviciul `app`. |
| `Dockerfile`, `.dockerignore` | **Noi.** Imaginea aplicației (Node 22 Alpine, rulează ca utilizator neprivilegiat). |
| `server/.env.example` | **Nou.** Model pentru `server/.env` (`DATABASE_URL`, `PORT`, cheia AI). |
| `server/package.json` | Dependența `pg` și scripturile `db:migrate`, `db:reset`, `db:import-sqlite`. |
| `package.json` (rădăcină) | Comenzi scurte: `db:up`, `db:down`, `db:psql`, `docker:up`, `docker:logs` etc. |
| `.gitignore`, `.gitattributes` | Reguli corectate (vezi tabelul de mai sus). |
| `README.md` | Rescris pentru PostgreSQL. |

`ai.js` și `live.js` au rămas neschimbate.

**Ce NU s-a schimbat:** interfața și API-ul. Rutele, câmpurile și formatul JSON sunt aceleași, deci `client/dist` funcționează fără nicio modificare.

---

## 4. Pașii tăi, în ordine

### Pasul 1: Instalează Docker

- **Windows:** Docker Desktop (https://www.docker.com/products/docker-desktop/). La instalare, lasă bifat „Use WSL 2”. După instalare, pornește Docker Desktop.
- **Linux (Ubuntu):** `sudo apt install docker.io docker-compose-v2`, apoi `sudo usermod -aG docker $USER` și te deloghezi și te loghezi la loc.

Verificare: `docker compose version`

### Pasul 2: Înlocuiește proiectul

Dezarhivează `Hackhathon.zip` peste folderul vechi (sau într-unul nou) și intră în el:

```bash
cd Hackhathon
```

### Pasul 3: Configurează și instalează

```bash
cp server/.env.example server/.env
npm run install:all
```

Dacă ai cheie de API Claude, adaug-o în `server/.env` (`ANTHROPIC_API_KEY=...`).

### Pasul 4: Pornește baza de date și aplicația

```bash
npm run db:up
npm run dev
```

Deschide http://localhost:3001 și verifică scenariile din tabelul „Cum testezi” din README.

### Pasul 5 (opțional): Adu datele vechi din SQLite

Datele demo se creează automat. Dacă vrei datele vechi (inclusiv ce ai adăugat la teste), oprește serverul și rulează:

```bash
npm run db:import-sqlite -- --force
npm run dev
```

### Pasul 6: Salvează în git

Schimbările sunt deja pregătite (staged), dar **nu am făcut commit**. Verifică și salvează:

```bash
git status
git commit -m "Trecere de la SQLite la PostgreSQL, Docker Compose, curățenie repo"
git push
```

Commit-ul va arăta ≈5.500 de fișiere șterse. Sunt fișierele din `server/node_modules` scoase din git: ele rămân pe disc și se reinstalează oricând cu `npm install`.

### Pasul 7 (opțional): Pune aplicația online pentru juriu

1. Creează o bază PostgreSQL gratuită pe [Neon](https://neon.tech) sau [Supabase](https://supabase.com) și copiază URL-ul de conexiune.
2. Pe [Render](https://render.com) sau [Railway](https://railway.app), creează un serviciu web din repo-ul GitHub, folosind `Dockerfile`-ul din proiect.
3. Setează variabilele de mediu `DATABASE_URL` (URL-ul de la pasul 1, cu `?sslmode=require`) și, dacă vrei AI real, `ANTHROPIC_API_KEY`.
4. La prima pornire, aplicația creează singură tabelele și datele demo. Bonus: pe `https` merge și GPS-ul de pe telefon.

### Înainte de prezentare

```bash
npm run db:reset     # date demo curate
```

---

## 5. Cum a fost testat

Testele au rulat pe PostgreSQL 16:
- **34 de verificări automate pe API:** login, puncte, provocări, respingere pentru distanță și pentru poză duplicată, a doua rezolvare a aceleiași provocări, rating și re-rating, provocări ale comunității și reguli de deblocare, permisiuni de organizator, id-uri și date invalide, feed, clasament, SSE. Toate au trecut.
- **Test în browser** (Chromium, ecran de telefon 400×820): toate tab-urile, plus o provocare rezolvată cap-coadă cu teleportare și încărcare de poză (✅ Verified, +80 pts). Nicio eroare JavaScript. Singurele cereri eșuate au fost tile-urile hărții și fonturile Google, pentru că mediul de test nu avea acces la internet.
- **Importul din SQLite:** toate cele 7 tabele, cu id-urile și orele corecte. După import, conturile noi primesc id-uri care nu se suprapun.
- **`db:reset`, `db:migrate`, oprirea cu Ctrl+C și mesajul afișat când baza de date nu e pornită.**

**Netestat:** construirea imaginii Docker (`docker compose up --build`), pentru că mediul de test nu avea Docker pornit. Fișierul compose a fost validat cu `docker compose config`. Dacă imaginea nu se construiește, Varianta 1 din README (doar PostgreSQL în Docker) e suficientă pentru hackathon.
