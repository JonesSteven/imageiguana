# Image Iguana

A web studio for Google Gemini image generation (Google's "Nano Banana" image
models), exposing the full capability surface of the Gemini Interactions API:
all four image models, multi-turn conversational editing, reference images,
every aspect ratio and resolution, thinking levels, Google Search grounding,
YouTube video-to-image, and parallel generation.

You deploy it yourself — to [VeilStream](https://veilstream.com) — against your
own Google API key and your own Supabase project (Postgres + Storage).

Deployment video tutorial: https://www.loom.com/share/88f604f405b34848a6f4dcbb05c27c82

> [!IMPORTANT]
> **This app spends your money and generates content on your account.**
>
> - Every generation is billed to your Google Gemini API key.
>   **[Set a budget cap with Google](SECURITY.md#set-a-budget-cap-with-google)
>   before you start.**
> - You are solely responsible for the images you generate, and for complying
>   with [Google's Generative AI Prohibited Use Policy](https://policies.google.com/terms/generative-ai/use-policy).
>   The app adds no content filtering of its own.
> - You are responsible for your API key and everything billed to it.
> - Provided as-is under the [MIT License](LICENSE), with no warranty and no
>   liability. Running it means you accept all risk.
>
> Please read [SECURITY.md](SECURITY.md) before deploying.

## What it does

- **All four Gemini image models**, with the UI and server-side validation both
  driven by a single capability matrix (`src/lib/models.ts`).
- **Multi-turn editing** — keep refining an image in conversation, chained
  server-side at Google.
- **Reference images** — up to 14 on current models (3 on the legacy 2.5 Flash),
  with per-role budgets.
- **Parallel generation** — queue several variants of a prompt at once.
- **A prompt library**, tags, starring, and a gallery with filters.
- **Usage dashboard** with estimated spend per day, per model, and all-time.

## What you need

- **A Google Gemini API key** — Step 1 below.
- **A Supabase project** (free tier works) — provides the Postgres database and
  the private Storage bucket that holds your images. Step 2 below.
- **A GitHub account** — used to log in to VeilStream, and to fork this repo.

## Step 1: Get a Gemini API key

1. Go to [aistudio.google.com/apikey](https://aistudio.google.com/apikey) and
   sign in.
2. Create an API key and copy it.
3. **Set a budget cap before you generate anything** — see
   [SECURITY.md](SECURITY.md#set-a-budget-cap-with-google). A Google budget
   alert notifies you; it does not stop spending.

Treat the key like a password. Anyone who has it can spend your money.

## Step 2: Create your Supabase project

1. Make a free account at [supabase.com](https://supabase.com) and create a
   **New project**. Write down the database password it asks you to invent.
2. In your project, click **Storage** → **New bucket**. Name it `geminiimage`
   and keep it **private**.
3. Collect four values (you'll put them in your settings in Step 3):
   - `SUPABASE_URL` — your project's web address, on **Project Overview**
     (`https://<ref>.supabase.co`)
   - `SUPABASE_SECRET_KEY` — Project Settings → **API Keys** → *Create new
     secret key*. Keep it secret — it's a master password for your data.
   - `SUPABASE_BUCKET` — the bucket name from step 2 (e.g. `geminiimage`)
   - `DATABASE_URL` — click **Connect** (top bar) and copy the **Session
     pooler** URI (port **5432**), with your database password filled in.
     ⚠️ Don't use the transaction pooler (port 6543) — it breaks database
     setup.

A few Supabase project settings are worth changing while you're there —
[README-ADVANCED.md](README-ADVANCED.md#supabase-project-settings-that-matter)
explains which and why.

## Step 3: Fill in your settings

Copy [`.env.example`](.env.example) to a file called `.env` and fill in the
blanks:

| Setting | What to put there |
|---|---|
| `GEMINI_API_KEY` | Your key from Step 1. **Required.** |
| `APP_PASSWORD` | A strong password you invent — it's the login gate for the whole app, and the app refuses to start without one. **Required.** |
| `APP_USERNAME` | A second secret typed alongside the password. Treat it like another password — **not** your name or email. Strongly recommended. |
| `DATABASE_URL` | The Session pooler URI from Step 2. **Required.** |
| `SUPABASE_URL` | From Step 2. **Required.** |
| `SUPABASE_SECRET_KEY` | From Step 2. **Required.** |
| `SUPABASE_BUCKET` | From Step 2 (e.g. `geminiimage`). **Required.** |

The optional tuning settings are described in
[README-ADVANCED.md](README-ADVANCED.md#configuration-reference).

## Step 4: Deploy to VeilStream

1. **Fork this repo** into your own GitHub account. (You can point VeilStream
   directly at this repo instead, but a fork protects you from unexpected
   changes.)
2. Visit [console.veilstream.com](https://console.veilstream.com).
3. Log in to the **US or Canadian datacentre** using your GitHub credentials
   for authentication. Note that Google may reject requests from outside the
   US in some cases, so the US datacentre is the safer choice.
4. **Create a new project** and point it at your fork. The
   `docker-compose.yml` file is discovered automatically.
5. In the **Configure Services** stage, edit the primary service and select
   the **Environment Variables** tab. Upload your `.env` file from Step 3 and
   press the **Import** button.
6. **Provision the application.**

When the app is started for the first time, the database tables are created
automatically. Open the URL VeilStream gives you and log in with the username
and password you set. New images live in Supabase — you can see them in the
Supabase dashboard under Storage.

The VeilStream deployment only needs to be live when you are using the app.
The data on Supabase will not be lost when the app stops.

## When something goes wrong

- **"Refusing to start: APP_PASSWORD is not set"** — deliberate. Set
  `APP_PASSWORD` in your environment; there is no way to run without a login.
- **Database errors during startup** — check `DATABASE_URL` is the **Session
  pooler** URI (port 5432) with your real database password in it. The
  transaction pooler (port 6543) doesn't work here.
- **Startup error naming `SUPABASE_URL` / `SUPABASE_SECRET_KEY` /
  `SUPABASE_BUCKET`** — the environment is incomplete; fill in the missing
  values from `.env.example`.
- **Pictures won't generate** — check `GEMINI_API_KEY` is right, and that your
  Google AI Studio account has billing enabled.
- **Images 404 with "File missing from storage"** — `SUPABASE_BUCKET` doesn't
  match the bucket name in your Supabase dashboard, or the objects were
  removed from the bucket.

## Going deeper

- **[README-ADVANCED.md](README-ADVANCED.md)** — the full configuration
  reference, Supabase hardening settings, which API key type to use, why
  `APP_USERNAME` matters, HTTPS/proxy details, data layout and backups, model
  capabilities, app internals, and local development.
- **[SECURITY.md](SECURITY.md)** — the threat model, known limitations, a
  hardening checklist, and how to report a vulnerability.
- **Local deployments** — please reach out if you would like access to a
  version of this app designed to be deployed locally.

## Contributing

Issues and pull requests are welcome, though this is a spare-time project and
they may sit for a while. Please run `npm run lint && npm test` before opening a
PR.

## License

[MIT](LICENSE) — you may use, modify and distribute this freely, including
commercially, provided the copyright notice is retained.

MIT also means the software is provided **as-is, with no warranty and no
liability**. Nobody is responsible for what happens when you run it: not for
your Google bill, not for the images you generate, not for data you lose. If
you need guarantees, this isn't the project for you. See
[SECURITY.md](SECURITY.md).

Third-party dependencies carry their own licenses — all MIT or Apache-2.0,
except `sharp`'s prebuilt libvips binaries, which are LGPL-3.0-or-later and
dynamically consumed rather than vendored.
