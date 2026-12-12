# Admin, parteneri, moderare AI și jurnal

| Pagina | Cine intră | Cum |
|---|---|---|
| **/admin** | adminul | utilizator + parolă din `server/.env` |
| **/partners** | organizatori și sponsori; adminul, cu sesiunea lui | numele și parola contului de partener (aprobat sau creat de admin) |
| **/** | fanii | nume + parolă (își fac singuri contul) |

Toate trei folosesc aceeași sesiune: un cookie sigur, valabil 30 de zile, care se prelungește singur cât e folosit. Cine s-a logat o dată intră direct în cont data viitoare.

---

## Contul de admin

```
ADMIN_USER=admin
ADMIN_PASSWORD=parola-ta
```

- **În dezvoltare,** fără `ADMIN_PASSWORD`, parola e `admin`. Serverul te avertizează în terminal.
- **În producție** (`NODE_ENV=production`, adică în Docker sau pe Render), fără `ADMIN_PASSWORD` panoul de admin e dezactivat.
- Parola de admin nu se salvează în baza de date. După login, adminul primește aceeași sesiune cookie ca orice cont.
- Login-ul de admin nu are limită de încercări, deci pune o parolă puternică înainte de a publica aplicația. Toate încercările ajung în jurnal.
- Numele contului de admin e rezervat: nimeni nu poate crea un cont de fan sau de partener cu el.

---

## Consola (/admin)

| Tab | Ce faci acolo |
|---|---|
| **Overview** | Cifre live (fani, parteneri, festivaluri, provocări, poze, cine e online), ce așteaptă decizia ta, activitatea recentă |
| **Review queue** | Aprobi sau respingi, cu o notă opțională salvată în jurnal: cereri de cont de partener, festivaluri noi, provocări și poze semnalate de AI |
| **Festivals** | Toate festivalurile cu statusul lor; *New festival* publică direct unul (cu pin pe hartă), *＋ quest* adaugă o provocare oficială (cu premiu, dacă vrei), iar *Hand out a reward* verifică un cod de premiu |
| **People** | Toate conturile; *Create partner account* (cu parolă generată), *Reset password*, *Disable / Enable*, schimbarea rolului |
| **Activity log** | Jurnalul complet, cu filtre (Accounts, care include și prietenii și echipele, Festivals, Quests, Photos), după cine a acționat și căutare |

---

## Conturile de partener (organizer / sponsor)

Partenerii au o pagină de login separată (`/partners`). Pe pagina fanilor (`/`) nu pot intra: primesc un link către pagina lor. Invers e la fel.

**Varianta 1: partenerul cere contul**
```
/partners → Request account (tip, organizație, nume, parolă, contact, mesaj)
   → contul e „pending”: nu se poate loga
Admin → Review queue → Approve → partenerul intră pe /partners cu parola aleasă de el
                     → Reject  → la login vede motivul scris de admin
```

**Varianta 2: adminul creează contul**
```
Admin → People → Create partner account (tip, nume, organizație)
   → apare o parolă generată, de forma „k7mq-x9pt-4rwd”, afișată o singură dată (buton Copy)
Partenerul intră pe /partners cu ea → e obligat să-și aleagă imediat o parolă nouă
```

Alte acțiuni din *People*:
- **Reset password:** generează o parolă nouă și deconectează utilizatorul de peste tot. La primul login trebuie să o schimbe.
- **Disable:** contul e deconectat imediat și nu se mai poate loga, până la *Enable*.
- **Rolul:** poate fi schimbat (fan ↔ organizer ↔ sponsor). Utilizatorul trebuie să se logheze din nou.

**Portalurile, din contul de admin:** în `/partners` (sau *People → Open portal*) adminul alege un partener și lucrează în portalul lui, fără să schimbe contul: festivaluri (publicate direct), artiști și scene, provocări cu premii. Festivalurile și provocările aparțin partenerului, dar în jurnal apare adminul. Parola și contul partenerului nu se pot schimba de aici.

---

## Festivalurile (ambele aprobări)

Un organizator aprobat trimite din portal *Request a festival* (nume, tip, iconiță, date, descriere, pin pe hartă). Festivalul rămâne **ascuns din aplicație** până îl aprobă adminul. Cât timp e în așteptare, organizatorul îi poate adăuga artiști și scene. Adminul poate publica și direct un festival (*Festivals → New festival*).

---

### Programul și flash quests

Din *Festivals* → *line-up* poți edita programul oricărui festival (organizatorul o face din portal). La *＋ quest* alegi când e deschisă provocarea: oricând, în timpul unui set, într-un interval sau ca flash quest. Detalii în [`README.md`](README.md).

### Harta 3D

Opțională, pentru orice festival. Adminul o adaugă direct din *Festivals* (coloana *3D map*); organizatorul o propune din portal, iar tu o previzualizezi și o aprobi din *Review queue*. *Remove*, din editor, lasă festivalul doar cu harta 2D.

---

## Moderarea AI

### Provocările create de fani

Provocările organizatorilor și sponsorilor se publică direct: contul lor a fost deja aprobat. Cele create de fani trec întâi prin AI:

| Verdict AI | Ce se întâmplă | Ce vede fanul |
|---|---|---|
| `approve` | Apare imediat pe hartă | „Quest is live on the map!” |
| `review` (alcool, risc fizic, persoane străine, zone restricționate...) | Rămâne ascunsă și ajunge în coada adminului | Panoul se închide, cu notificarea „An admin will check your quest…” |
| `remove` (periculos, ilegal, sexual, hărțuire, spam) | Rămâne ascunsă, cu status `removed` | Mesaj în formular: „🚫 This quest can't be published…” |

Dacă AI-ul nu răspunde, provocarea merge la admin. „Șterge” înseamnă **ascunsă**, nu ștearsă din baza de date: rămâne pentru jurnal.

### Pozele trimise la provocări

| Situație | Rezultat |
|---|---|
| Prea departe de pin / poză deja folosită | Respinsă automat, fără AI |
| AI sigur (încredere ≥ 70%) | Aprobată (puncte imediat, cu confetti) sau respinsă |
| AI nesigur (< 70%) sau AI indisponibil | „⏳ Waiting for admin review”: 0 puncte până decide adminul |

Pragul se schimbă cu `REVIEW_CONFIDENCE` în `server/.env`.

---

## Jurnalul (tab-ul *Activity log*)

Fiecare acțiune se scrie în tabela `audit_log`, cu momentul, cine a acționat (`user` / `ai` / `admin` / `system`), ce a făcut, asupra cui și detalii (motivul AI, încrederea, nota adminului, IP-ul la login).

| Acțiuni | Când apar |
|---|---|
| `user.created`, `auth.login`, `auth.login_failed`, `auth.logout` | conturi noi de fan, login-uri (reușite sau nu), logout |
| `account.password_changed`, `account.password_set` | parolă schimbată de utilizator / aleasă pentru un cont vechi |
| `account.profile_updated`, `account.avatar_changed` | profil schimbat (doar numele câmpurilor, fără valori) |
| `account.social_linked`, `account.social_unlinked` | cont Facebook / Instagram legat sau dezlegat |
| `friend.requested`, `friend.accepted`, `friend.removed` | cereri de prietenie, acceptări, ștergeri |
| `crew.created`, `crew.invited`, `crew.joined`, `crew.left`, `crew.meet_set` | echipe (pozițiile de pe hartă nu se scriu niciodată în jurnal) |
| `partner.requested`, `partner.approved`, `partner.rejected` | cereri de cont de partener |
| `account.created`, `account.password_reset`, `account.disabled`, `account.enabled`, `role.changed` | acțiunile adminului pe conturi |
| `event.requested`, `event.approved`, `event.rejected`, `event.created`, `subevent.created` | festivaluri și lineup |
| `map3d.proposed`, `map3d.published`, `map3d.approved`, `map3d.rejected`, `map3d.removed` | harta 3D a unui festival |
| `subevent.updated`, `subevent.deleted` | set mutat, redenumit sau scos din program |
| `lineup.saved`, `lineup.unsaved` | un fan salvează sau scoate un set |
| `challenge.flash_started` | flash quest anunțată fanilor, când devine activă (`system`) |
| `challenge.created`, `challenge.deleted` | provocări create sau șterse de autor (cele șterse sunt doar ascunse: rezolvările și punctele participanților rămân) |
| `challenge.ai_approved`, `challenge.ai_flagged`, `challenge.ai_removed` | decizia AI |
| `challenge.approved`, `challenge.removed` | decizia adminului |
| `submission.approved`, `submission.rejected`, `submission.ai_flagged` | poze (AI, sistem sau admin) |
| `reward.claimed` | premiu predat după scanarea codului QR |
| `admin.login`, `admin.login_failed` | login-uri în consolă |

```sql
SELECT at, actor_name, action, details->>'reason' FROM audit_log ORDER BY id DESC LIMIT 20;
```

---

## Cum testezi (cu datele demo)

Rulează întâi `npm run db:reset`. Toate conturile demo au parola `questmap`.

1. **Coada adminului:** http://localhost:3001/admin → `admin` / parola ta. În *Review queue* găsești:
   - 2 cereri de partener: LunaFest Crew și SnackAttack;
   - festivalul *Winter Lights Market*;
   - provocarea *Beer Pong Legend*, semnalată pentru alcool;
   - o poză nesigură la *Sunrise Survivor*.
2. **Cerere de partener aprobată:** aprobă LunaFest Crew. Într-o fereastră incognito: `/partners` → `LunaFest Crew` / `questmap` → *Request a festival*. Aprob-o din consolă, iar festivalul apare pe `/`.
3. **Cont creat de admin:** *People* → *Create partner account* → copiază parola. Într-o altă fereastră incognito: `/partners` cu ea. Ți se cere imediat o parolă nouă.
4. **Moderare și poze:** ca fan (`ana.beats`) pe `/`, creează provocări:
   - una nevinovată, care e publicată;
   - una cu „beer”, care merge la admin;
   - una cu „steal”, care e respinsă.

   Trimite și poze. În modul mock, cam una din patru ajunge la admin.
5. **Dezactivare:** *People* → *Disable* pe un fan. Fereastra lui iese din cont la următoarea acțiune.
6. **Jurnal:** *Activity log*, cu filtrul *Accounts*, arată tot ce ai făcut mai sus.

---

## API (pentru referință)

**Conturi** (`/api/auth`):

| Metodă | Rută | Ce face |
|---|---|---|
| POST | `/register` | `{name, password}` → cont de fan + sesiune |
| POST | `/login` | `{name, password, portal: "app" \| "partners"}` |
| POST | `/partner-request` | `{name, password, role, org_name, contact, message}` → cont „pending” |
| POST | `/admin-login` | `{username, password}` |
| POST | `/password` | `{current, next}` (închide sesiunile de pe celelalte dispozitive) |
| POST | `/logout` | — |
| GET | `/me` | `{user}` sau `{user: null}` |

**Admin** (`/api/admin`, doar cu sesiunea adminului):

| Metodă | Rută | Ce face |
|---|---|---|
| GET | `/queue`, `/stats` | ce așteaptă decizie / cifre |
| POST | `/partners/:id` | `{decision: approve \| reject, note}` |
| POST | `/events/:id`, `/submissions/:id` | `{decision: approve \| reject, note}` |
| POST | `/challenges/:id` | `{decision: approve \| remove, note}` |
| GET / POST | `/events` | toate festivalurile / creează unul aprobat direct |
| GET / POST | `/users` | listă (`?q=&role=`) / creează un partener → `{user, password}` |
| POST | `/users/:id/reset-password` | → `{password}` |
| POST | `/users/:id/status` | `{status: active \| disabled}` |
| POST | `/users/:id/role` | `{role: attendee \| organizer \| sponsor}` |
| GET | `/log` | `?limit=&before=&action=&actor_type=&event_id=&q=` (`action=accounts` = toate acțiunile pe conturi) |

**Premii** (`/api/claims/:code`): `GET` verifică un cod, `POST` îl marchează ca predat (a doua oară întoarce `409`).

**Partener** (`/api/portal/me`) și restul API-ului jocului folosesc sesiunea cookie. Vechiul header `x-user-id` nu mai e acceptat.

O decizie pe un element deja decis întoarce `409`.
