# Underscore

AI-powered, mood-matched playlists for books being read.

See `docs/specs/2026-07-24-underscore-mvp-design.md` (MVP PRD) and
`docs/specs/2026-07-24-underscore-api-design.md` (API reference) for the full design.

## Stack

- Monorepo via bun workspaces: `/app` (Expo/React Native), `/server` (Express + TS), `/packages/shared` (zod schemas/types shared across both)
- Postgres + Prisma
- Better Auth for multi-provider login; Spotify integration is a separate connector (app-level client-credentials for catalog search, user-level OAuth for playback only)
- Claude (Anthropic) for mood/genre analysis and track suggestions
- Google Books API for book metadata
- Railway for hosting

## Getting started

### Prerequisites

- [Bun](https://bun.sh)
- Postgres 16 — either a local install or the bundled Docker service

#### Postgres

Homebrew (macOS):

```bash
brew install postgresql@16
brew services start postgresql@16

# one-time: create the role and database the app expects
createuser -s underscore
psql -d postgres -c "ALTER ROLE underscore WITH PASSWORD 'underscore';"
createdb -O underscore underscore
```

Docker (only if you'd rather not install Postgres locally — requires Docker Desktop):

```bash
docker compose up -d   # older Docker installs use: docker-compose up -d
```

Either way the app connects on `localhost:5432` with the `DATABASE_URL` in
`server/.env.example`. Check it's up with:

```bash
psql "postgresql://underscore:underscore@localhost:5432/underscore" -c '\conninfo'
```

### Setup

```bash
bun install

# server
cp server/.env.example server/.env   # fill in secrets
bun run --filter server prisma migrate dev

# app
cp app/.env.example app/.env.local
```

### Running

```bash
bun run dev          # API + Expo, opening the iOS Simulator
bun run dev:server   # Express API on :3000
bun run dev:ios      # Expo dev server, opening the iOS Simulator
bun run dev:app      # Expo dev server only
```

With `dev:app`, press `i` for iOS Simulator, `a` for Android emulator, or scan the
QR code with Expo Go.

## Scripts

- `bun run dev` — start the API and the app in the iOS Simulator concurrently
- `bun run dev:server` — start the API server
- `bun run dev:ios` — start the Expo dev server and open the iOS Simulator
- `bun run dev:app` — start the Expo dev server
- `bun run lint` — lint `app/` (the only workspace with an eslint config)
- `bun run typecheck` — typecheck all workspaces
- `bun run test:e2e` — the Playwright suite, against the Expo web build in Chromium

## Deployment

One Railway service serves both the API and the web app. `.railway/railway.ts` holds the
build, the migration step and the start command, and `railway config apply` pushes it to the
service. It replaced `railway.json`, which Railway stops reading on 2027-01-01 — and which was
the *only* place those commands lived, so the service instance itself held nulls for every
one of them until `railway config apply` wrote them in. Deploying past that date on the old
file would have meant no build command, no start command and no migration step.

The service deploys from GitHub. `.railway/railway.ts` pins `source` to this repository's
`main`, so merging a PR is what ships it. A change to the authoring file itself is the one
thing a merge does not publish — `railway config apply` does that. `railway up` stays as the
manual escape hatch, and uploads the current working directory rather than a commit, so it
ships whichever branch is checked out.

The old file also carried `watchPatterns`, which the IaC schema has no equivalent for. So
every push to `main` redeploys, not only those touching the server, app or shared packages.

### Why one service, not two

On web the session is a browser cookie sent with `withCredentials`, and Better Auth marks
it `SameSite=Lax`. Two Railway services are cross-site — `up.railway.app` is on the Public
Suffix List — so the cookie would never be sent and sign-in would fail with no visible
error. `SameSite=None` is not a fix: Safari blocks third-party cookies by default, so that
trades a broken deploy for a browser-specific one. Serving both from one origin removes the
problem instead of configuring around it, and gives every OAuth redirect URI one host.

Express serves the Expo export in `server/src/app.ts`, mounted only when `app/dist` exists
so development and the e2e stack are unaffected.

### Environment

Set on the Railway service:

| Variable | Notes |
| --- | --- |
| `DATABASE_URL` | from the Postgres plugin |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` |
| `BETTER_AUTH_URL`, `APP_ORIGIN` | both the service's own `https://` domain |
| `ANTHROPIC_API_KEY` | `env.ts` refuses to boot without it |
| `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` | |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | |
| `GOOGLE_BOOKS_API_KEY` | optional, but unset means Google rate-limits by IP — and every reader shares Railway's |
| `RESEND_API_KEY`, `EMAIL_FROM` | `env.ts` refuses to boot without the pair |
| `DEMO_USER_EMAIL`, `DEMO_USER_PASSWORD` | the shared demo account; empty disables the button |
| `EXPO_PUBLIC_API_URL` | the same public origin — **inlined at export time**, so it must be set during the build, not just at runtime |
| `EXPO_NO_DOTENV=1` | stops any `app/.env*` shadowing the above during the build |

`env.ts` refuses to boot if `BETTER_AUTH_URL` is not https, so a misconfiguration fails
loudly rather than shipping insecure cookies.

### Redirect URIs

These must match exactly what the code derives from `BETTER_AUTH_URL`:

- Spotify: `https://<domain>/api/music-connector/callback` and `https://<domain>/api/auth/callback/spotify`
- Google: `https://<domain>/api/auth/callback/google`

### Spotify's quota ceiling

A Spotify app in Development Mode allows **5 allowlisted users**, and Extended Quota Mode
requires a registered business with 250,000 MAU. So playlist *export* can never work for a
general visitor — only for accounts added by hand under Users Management. Catalog search is
unaffected: it uses app-level client credentials, not a user's token. The UI says this
plainly rather than letting Spotify's own consent screen turn people away unexplained.

### Deploying

1. `railway login`, create the project, add the Postgres plugin, set the variables above.
2. Register the redirect URIs, and allowlist your own Spotify account under Users Management.
3. **Set a hard monthly spend cap in the Anthropic console.** Signup is unverified, so this
   is the real backstop against runaway generation cost — it is not enforced in code.
4. `railway config apply` to publish the configuration and connect the repository — Railway
   builds `main` straight away. Confirm the `preDeployCommand` applied the migrations in the
   deploy log. Every later merge into `main` deploys on its own.
5. Create the demo account through the deployed app — the seed deliberately refuses to run
   with `NODE_ENV=production` — then generate a few playlists as it so the shelf isn't empty.
6. Smoke test on Safari specifically; it is the browser most likely to expose a cookie
   mistake, and the whole same-origin decision exists for it.

### Installing on a phone

There is no App Store or Play Store build. What a tester installs depends on the phone, and
the two paths are not equivalent.

**iPhone — the web app, added to the Home Screen.** Every route to a native iOS install runs
through the paid Apple Developer Program: ad hoc provisioning needs each tester's UDID
registered *before* the build and caps at 100 devices a year, and TestFlight needs the same
membership. Without it no `.ipa` exists that anyone can install. So iPhone testers open
`https://under-score.app` in Safari and pick Share → Add to Home Screen.

`app/public/manifest.json` and `app/src/app/+html.tsx` are what make that open without browser
chrome and carry the right icon — Expo Router emits no manifest of its own. `+html.tsx` wraps
every exported route, so it reproduces Expo's default root HTML exactly and only adds to it —
dropping any of what Expo emitted is how you break every e2e test at once.

One caveat worth passing on to testers: a Home Screen web app can hold its own cookie storage,
separate from Safari's, so someone already signed in may be asked to sign in again inside it.

### The demo account

`Try the demo` signs the reader into one shared account so a visitor reaches a real shelf
without signing up. `under-score.app/demo` — `underscore://demo` on native — does the same
thing without the tap, and is the link to share. It is a route of its own rather than
auto-signing-in everyone who hits the homepage, for two reasons: the homepage has to stay
reachable for people who want to sign up or use their own account, and `/api/demo-session`
is rate limited per hour across every reader behind the platform edge, so firing it on the
landing page would let crawlers and refreshes exhaust it.

The password never leaves the server — the app posts to `/api/demo-session` and is handed a
finished session, because anything in the web bundle is public.

That session reaches the two platforms differently. A browser gets Better Auth's `Set-Cookie`
and never reads it. Native has no cookie jar, so it sends `x-underscore-client: native` and
gets the same cookie back in the body, then stores it with `storeSessionCookie` in
`app/src/lib/auth-client.ts`. The body is gated on that header rather than returned to
everyone: in a browser a readable session is one that script can steal, which is the whole
point of `HttpOnly`.

`storeSessionCookie` writes the key the Better Auth Expo plugin reads. It is built only from
the plugin's exported helpers, but that key is not a documented integration point, and the
e2e suite is web-only — so a plugin upgrade could break demo sign-in on native with nothing
failing in CI.

### Known follow-ups

- Spotify tokens are stored unencrypted at rest.
- An unknown `/api` path 404s as HTML rather than the JSON error envelope, because there is
  no `NOT_FOUND` in the `ErrorCode` enum.
- Nothing pins which header the rate limiter trusts behind the platform edge. Verify with
  `curl -H 'x-real-ip: 1.2.3.4'` against the deployed service: if a client-supplied header
  passes through, the sign-in limit is bypassable by rotating it; if the edge sets one
  address for everyone, a few bad logins lock out every reader.
- The e2e suite drives `expo serve`, not the Express serving path above, so production
  static resolution has no automated coverage.
