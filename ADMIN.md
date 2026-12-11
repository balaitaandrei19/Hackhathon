# Admin, moderare AI și jurnal

Pagina **http://localhost:3001/admin** are două moduri:
- **Admin:** intri cu utilizator și parolă. Aprobi organizatori și festivaluri, decizi ce a semnalat AI-ul și citești jurnalul.
- **Organizator:** intri doar cu numele, ca în aplicație. Ceri rolul de organizator, trimiți cereri de festival cu pin pe hartă și vezi statusul provocărilor și pozelor tale.

Aplicația principală (`client/dist`) a rămas aproape neschimbată, pentru că sursa ei lipsește. Serverul doar ascunde ce nu e aprobat. În interfață am adăugat un singur lucru: starea „⏳ Waiting for admin review” pentru poze.

---

## Cum intri ca admin

Datele de login se pun în `server/.env`:

```
ADMIN_USER=admin
ADMIN_PASSWORD=parola-ta
```

- **În dezvoltare,** fără `ADMIN_PASSWORD`, parola e `admin`. Serverul te avertizează în terminal.
- **În producție** (`NODE_ENV=production`, adică în Docker sau pe Render), fără `ADMIN_PASSWORD` panoul de admin e dezactivat.
- Parola nu se salvează în baza de date. După login primești un token semnat, valabil 12 ore.
- După 10 încercări greșite de pe același IP, login-ul se blochează pentru 15 minute. Toate încercările ajung în jurnal.
- Numele contului de admin e rezervat: nimeni nu poate intra cu el în aplicația principală.

---

## Cele trei fluxuri

### 1. Cine poate adăuga festivaluri (ambele aprobări)

```
Participant alege „Organizer” la login (sau „Request role” în portal)
   → rămâne participant, cererea apare în coada adminului
Admin: Approve → devine organizer      Reject → rămâne participant (poate cere din nou)

Organizer trimite „Request a festival” (nume, date, pin pe hartă)
   → festivalul e „pending”: nu apare în aplicație, nu primește provocări
Admin: Approve → apare în aplicație     Reject → rămâne vizibil doar organizatorului, cu nota adminului
```

Adminul poate crea și direct un festival, care apare imediat (tab-ul *Festivals* → *New festival*). Poate și retrage rolul cuiva (tab-ul *People*).

### 2. Provocările create de participanți

Provocările organizatorilor și ale sponsorilor se publică direct: contul lor a fost deja aprobat de admin. Cele create de participanți trec întâi prin AI:

| Verdict AI | Ce se întâmplă | Ce vede participantul |
|---|---|---|
| `approve` | Provocarea apare imediat pe hartă | „Quest is live on the map!” |
| `review` (alcool, risc fizic, persoane străine, zone restricționate...) | Rămâne ascunsă și ajunge în coada adminului | Mesaj în formular: „⏳ An admin will check your quest…” |
| `remove` (periculos, ilegal, sexual, hărțuire, spam) | Rămâne ascunsă, cu status `removed` | Mesaj în formular: „🚫 This quest can't be published…” |

Dacă AI-ul nu răspunde, provocarea merge la admin. **„Șterge” înseamnă ascunsă, nu ștearsă din baza de date:** rămâne pentru jurnal și o poți revedea oricând.

### 3. Pozele trimise la provocări

| Situație | Rezultat |
|---|---|
| Prea departe de pin / poză deja folosită | Respinsă automat, fără AI |
| AI sigur (încredere ≥ 70%) | Aprobată (puncte imediat) sau respinsă |
| AI nesigur (< 70%) sau AI indisponibil | `pending_review`: 0 puncte până decide adminul |

Cât timp o poză e în așteptare, utilizatorul nu poate trimite alta pentru aceeași provocare. Pragul se schimbă cu `REVIEW_CONFIDENCE` în `.env`.

---

## Jurnalul (tab-ul *Activity log*)

Fiecare acțiune se scrie în tabela `audit_log`, cu: momentul, cine a făcut-o (`user` / `ai` / `admin` / `system`), ce a făcut, asupra cărui obiect, festivalul de care ține și detalii (motivul AI, încrederea, nota adminului).

| Acțiune | Când apare |
|---|---|
| `user.created` | cont nou |
| `role.requested` / `role.approved` / `role.rejected` / `role.changed` | cereri de organizator/sponsor, schimbări de rol |
| `event.requested` / `event.approved` / `event.rejected` / `event.created` | festivaluri |
| `subevent.created` | artist/scenă adăugată |
| `challenge.created` / `challenge.deleted` | provocări create sau șterse de autor |
| `challenge.ai_approved` / `challenge.ai_flagged` / `challenge.ai_removed` | decizia AI |
| `challenge.approved` / `challenge.removed` | decizia adminului |
| `submission.approved` / `submission.rejected` / `submission.ai_flagged` | poze (AI, sistem sau admin) |
| `admin.login` / `admin.login_failed` | autentificări în panou |

Ce poți face în tab-ul *Activity log*:
- filtrezi după tip (Roles, Festivals, Quests, Photos, Admin logins) și după cine a acționat;
- cauți text în nume, titluri și motive;
- încarci intrări mai vechi cu *Load older entries*.

Direct în baza de date:

```sql
SELECT at, actor_name, action, details->>'reason' FROM audit_log ORDER BY id DESC LIMIT 20;
```

---

## Cum testezi (cu datele demo)

Rulează `npm run db:reset` o dată, ca să apară elementele demo care așteaptă decizii. Apoi:

1. http://localhost:3001/admin → *Admin* → `admin` / parola ta. În coadă găsești:
   - 2 cereri de rol: LunaFest Crew (organizer) și SnackAttack (sponsor);
   - festivalul *Winter Lights Market*;
   - provocarea *Beer Pong Legend*, semnalată pentru alcool;
   - o poză nesigură la *Sunrise Survivor*.
2. Aprobă LunaFest Crew. Într-o fereastră incognito, intră pe `/admin` → *Organizer* → `LunaFest Crew` → *Request a festival*, pune pinul pe hartă și trimite cererea. Înapoi în fereastra de admin, cererea apare în coadă. Aprob-o, și festivalul apare în aplicație.
3. În aplicație, ca participant, la *Danube Pulse Festival*, creează câte o provocare:
   - una nevinovată, care se publică imediat;
   - una cu „beer” sau „climb”, care merge la admin;
   - una cu „steal” sau „drugs”, care e eliminată.
4. Trimite poze la mai multe provocări. În modul mock, cam una din patru e considerată „neclară” și ajunge la admin. Aceeași poză dă mereu același rezultat.
5. Tab-ul *Activity log*: toate acțiunile de mai sus, cu cine și de ce.

> **Modul mock** (fără `ANTHROPIC_API_KEY`) folosește reguli simple, pe cuvinte cheie, pentru provocări și o alegere pseudo-aleatoare pentru poze. Cu cheia setată, decide Claude, cu aceleași trei verdicte.

---

## API (pentru referință)

**Admin** (`Authorization: Bearer <token>`):

| Metodă | Rută | Ce face |
|---|---|---|
| POST | `/api/admin/login` | `{username, password}` → `{token}` |
| GET | `/api/admin/queue` | tot ce așteaptă decizie, plus numărătoare |
| POST | `/api/admin/roles/:userId` | `{decision: approve \| reject, note}` |
| POST | `/api/admin/events/:id` | `{decision: approve \| reject, note}` |
| POST | `/api/admin/challenges/:id` | `{decision: approve \| remove, note}` |
| POST | `/api/admin/submissions/:id` | `{decision: approve \| reject, note}` |
| GET / POST | `/api/admin/events` | toate festivalurile / creează unul aprobat direct |
| GET | `/api/admin/users` | organizatori, sponsori, cereri |
| POST | `/api/admin/users/:id/role` | `{role: attendee \| organizer \| sponsor}` |
| GET | `/api/admin/log` | `?limit=&before=&action=&actor_type=&event_id=&q=` |

**Portalul organizatorului** (`x-user-id`, ca în aplicație):
- `GET /api/portal/me`
- `POST /api/portal/role-request`
- `POST /api/events` (cerere de festival)
- `POST /api/events/:id/sub-events`

O decizie pe un element deja decis întoarce `409`.
