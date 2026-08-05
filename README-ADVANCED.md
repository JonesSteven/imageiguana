# Image Iguana — advanced guide

Everything beyond the deploy walkthrough in [README.md](README.md): the full
configuration reference, Supabase hardening, how the app works inside, and
local development. For the threat model and hardening checklist, see
[SECURITY.md](SECURITY.md).

## Configuration reference

All settings live in `.env` — copy [`.env.example`](.env.example) and fill it
in. The full set of variables:

| Variable | Required | Default | What it does |
|---|---|---|---|
| `GEMINI_API_KEY` | **yes** | — | Your Google Gemini API key. Every generation is billed to it. |
| `DATABASE_URL` | **yes** | — | Postgres connection string — your Supabase **session pooler** URI (port 5432). The transaction pooler (port 6543) breaks `prisma migrate deploy`. |
| `APP_PASSWORD` | **in production** | — | Login password for the whole app. Production refuses to start without it. Optional under `npm run dev`. |
| `APP_USERNAME` | no | *(empty)* | Optional second secret, required alongside the password. Also keys the login lockout per-username so a stranger can't lock you out. Strongly recommended — see [below](#why-app_username-is-worth-setting). |
| `SUPABASE_URL` | **yes** | — | Supabase project URL. |
| `SUPABASE_SECRET_KEY` | **yes** | — | A Supabase Secret API key (preferred) or legacy `service_role` key — see [below](#which-supabase-key-to-use). Server-side only; never commit or expose it. |
| `SUPABASE_BUCKET` | **yes** | — | Name of the private Storage bucket. |
| `MAX_CONCURRENT_JOBS` | no | `4` | How many generations run in parallel. |
| `MAX_PENDING_JOBS` | no | `50` | Cost circuit-breaker: `/api/generate` returns 429 once this many jobs are pending or running. Bounds runaway queueing, not total spend. |

### Rarely needed

| Variable | Default | What it does |
|---|---|---|
| `NODE_ENV` | set by tooling | `production` enables the fail-closed auth check and tightens the CSP. Don't set it by hand. |
| `PORT` | `3000` | Port the server listens on. |
| `HOSTNAME` | `0.0.0.0` | Interface the server binds to inside the container. |
| `KEEP_ALIVE_TIMEOUT` | Node default | HTTP keep-alive in ms. Only relevant behind certain load balancers. |

## Supabase project settings that matter

Supabase offers to turn on a **Data API** — an auto-generated REST interface
(PostgREST) over your `public` schema. **This app never uses it.** It talks to
Supabase in exactly two ways:

- **Storage**, through `supabase-js`, for image bytes only (`client.storage.from(...)`).
- **Postgres**, through Prisma, over a direct connection using `DATABASE_URL`.

There is not a single database call through the Data API anywhere in the
codebase, so you can switch it off and lose nothing.

| Setting | Set it to | Why |
|---|---|---|
| **Enable Data API** | **Off** | Unused by this app. Turning it off removes a public HTTP interface to your database at no cost. |
| **Automatically expose new tables** | **Off** | Prisma creates `Conversation`, `Image`, `Job`, `PromptTemplate` and `Upload` in `public`. Auto-exposing them means anyone holding your project's **anon key — which is designed to be public** — could read your entire gallery, prompts and conversation history over HTTP, bypassing `APP_PASSWORD` completely. |
| **Enable automatic RLS** | **On** | Free defence in depth. If the Data API is ever switched on later, RLS-enabled tables deny by default instead of exposing everything. |

**Does RLS break Prisma?** It shouldn't. Prisma connects as the `postgres`
role, which owns the tables it created, and Postgres does not enforce RLS
against a table's owner unless someone explicitly sets
`FORCE ROW LEVEL SECURITY`. If queries ever start returning zero rows for no
apparent reason, that's the mechanism to check.

**Verify Storage still works.** Storage is a separate service (`/storage/v1/`)
with its own metadata in the `storage` schema, so disabling the Data API should
not affect it. Confirm rather than assume: generate one image and check it
appears both in the gallery and in the Supabase Storage dashboard. If uploads
fail, re-enable the Data API — the other two settings still protect your
tables.

## Which Supabase key to use

Supabase offers two kinds of privileged key, and the app accepts either —
`SUPABASE_SECRET_KEY` is passed to `supabase-js` as an opaque string, with no
JWT parsing or format check anywhere in the code. Swapping one for the other is
purely an env-var change.

**Prefer a Secret API key** (`sb_secret_…`) over the legacy `service_role` JWT.
Supabase now recommends this, and the practical difference is what happens when
a key leaks:

- A **secret key** can be revoked and replaced on its own. You can also hold
  several at once, so rotation is: create a new key → update your environment →
  restart → revoke the old one, with no downtime.
- A **`service_role` JWT** can only be invalidated by rotating the project's JWT
  secret, which invalidates *every* key in the project at the same time —
  including your anon key and any other integration.

Both bypass Row Level Security completely, so neither is safer to store
carelessly. The difference is entirely in how cheaply you can recover from a
leak, and that difference is large.

If you already have a `service_role` key in use, it keeps working. There is no
rush, but new projects should start with a secret key.

Two things matter more than any of the above:

- **Keep the bucket private.** The app proxies every image request through
  itself, so the bucket never needs public access and the secret key never
  reaches the browser.
- **Treat `SUPABASE_SECRET_KEY` like your Gemini key.** Both key types
  **bypass Row Level Security entirely by design**, so none of the protections
  above apply to anyone who obtains it. Server-side only, never committed.

## Why `APP_USERNAME` is worth setting

With a password alone, the login lockout has to be global: attempts arrive with
no identity attached, and the only other thing to key on — the client IP — is a
header the client writes, so a stranger rotating fake addresses could otherwise
guess forever. The global cap stops that, but it has a cost: **anyone who sends
enough wrong passwords locks *you* out too.**

Setting `APP_USERNAME` fixes that. Login then needs both halves, and the lockout
counter is keyed on the *submitted* username. Someone hammering the login page
with `admin` / `root` / your name fills buckets that aren't yours, and your own
login keeps working the whole time.

Two things this depends on, both worth being blunt about:

- **The username has to be secret.** It is a second password, not a display name.
  If yours is guessable, an attacker who guesses it can lock you out exactly as
  before. Don't use your name, your email, or `admin`.
- **A global cap still exists**, just far higher (500 failed attempts per 10
  minutes rather than 50). Something has to bound username guessing. A determined
  attacker willing to send 500 requests can still trigger it; an opportunistic
  scanner, which is the realistic threat, will not come close.

The login form never says which half was wrong — every failure is
"Username or password incorrect", and both halves are always compared so the
response time doesn't leak the answer either.

Changing `APP_USERNAME` invalidates all existing sessions, exactly like changing
`APP_PASSWORD` does.

## HTTPS and proxy headers

VeilStream terminates TLS for you and forwards the headers the app depends on:
`X-Forwarded-Proto` (the session cookie is marked `Secure` only when the app
can see the request arrived over HTTPS) and `X-Forwarded-For` (login rate
limiting). Nothing to configure.

One rule: the app trusts **exactly one proxy hop** when reading
`X-Forwarded-For` — the ingress directly in front of it. Don't put an
additional proxying layer (e.g. a CDN) in front of your deployment, or the
rate limiter will key on that layer's address instead of the real client's.

## How the compose file works

One compose file (`docker-compose.yml`), one env template (`.env.example`).
VeilStream discovers the compose file automatically and builds the app service
from the `Dockerfile`. At startup the container runs `prisma migrate deploy`,
so the database schema is created and upgraded automatically.

`docker-compose.yml` deliberately declares no database. If it declared one, a
platform would provision a throwaway Postgres, the app would silently use it in
preference to your Supabase database, and your conversations and prompts would
vanish on the next redeploy — while images written to the Supabase bucket
survived as orphans. Nothing would error at any point. For the same reason it
declares no volumes: image bytes live in the Supabase bucket, and nothing needs
the container's disk.

## Where your data lives

Everything lives in your Supabase project, in two separate stores — a backup
needs **both**:

- **Metadata** — conversations, jobs, prompts, tags — lives in your Supabase
  **Postgres** database.
- **Image bytes** — originals under `images/YYYY/MM/DD/`, 512px WebP thumbnails
  under `thumbs/`, reference uploads under `uploads/` — live as objects in your
  private Supabase **Storage bucket**.

Back up the database with Supabase's built-in Postgres backups (or `pg_dump`
against your `DATABASE_URL`) and the bucket contents alongside it. Nothing is
stored on the app container's disk, so redeploys are safe. "Abandoning" a
conversation in the UI only hides it — the app never deletes images.

## Model capabilities (verified against the live API)

| Model | Max size | Thinking | Grounding | Special |
|---|---|---|---|---|
| 3.1 Flash Lite | 1K | default, high | — | fastest/cheapest |
| 3.1 Flash | 4K | default, high | web + image search | YouTube video-to-image |
| 3 Pro | 4K | default, low, high | web search | interleaved text + images |
| 2.5 Flash (legacy) | 4K | — | — | 3 reference images max |

Output format is JPEG (the only format the API accepts). The capability matrix
lives in `src/lib/models.ts` and drives both the UI constraints and server-side
validation. It was built by testing against the live API rather than from the
published documentation, which the models don't always match.

## How it works

- **Next.js** (App Router) full-stack app. The API key never leaves the server.
- **Jobs**: `POST /api/generate` inserts a job row (Postgres via Prisma) and
  returns immediately; an in-process runner executes up to `MAX_CONCURRENT_JOBS`
  concurrently while the client polls. Jobs survive page refreshes, and
  interrupted jobs are reconciled at boot (`src/instrumentation.ts`).
- **Multi-turn**: each conversation chains `previous_interaction_id` server-side
  at Google. If Google's stored state expires (55 days paid, 1 day free tier),
  the conversation is marked *stale* and the UI offers "start fresh from this
  image" using your local copy.

## Development

You need **Node.js 22+**. There is no bundled database and no local storage
mode — `npm run dev` talks to Supabase just like a deployment does, so it needs
a filled-in `.env` (Supabase `DATABASE_URL`, the three `SUPABASE_*` values, and
`GEMINI_API_KEY`). Use a separate Supabase project (or at least a separate
bucket) for development so you're not pointing dev tooling at production data.

```bash
cp .env.example .env      # then fill it in
npm install
npx prisma migrate deploy # create the tables in your Supabase Postgres
npm run dev
```

`npm run dev` runs in development mode, where `APP_PASSWORD` is optional — the
app logs a warning and serves with no login gate. Setting it is still
recommended. `npm run build && npm start` runs Next.js in **production** mode,
which enforces the `APP_PASSWORD` requirement exactly as the deployed container
does.

```bash
npm test        # unit tests (src/lib) — no database or API key needed
npm run lint
npm run build
```

Tests use `node:test` via `tsx`. CI runs lint and tests on every push.

## Notes

- The gallery tag filter is case-sensitive (Postgres `LIKE`). Filters use exact
  stored tag values from the UI, so this has no practical effect.
- Every image request is proxied through the app (the bucket stays private; the
  secret key never reaches the browser). Responses carry `private, immutable`
  cache headers, so the browser re-fetches rarely while shared caches never
  store these password-gated bytes.
