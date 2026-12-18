---
name: order-processor-reference
description: Detailed processing pipeline, auth, database, migration, environment, testing, and operational constraints. Read before changing those areas.
---

# Order Processor

## Branch Policy (Strict)

**All work must be done on `main`. Never create a new branch unless Rahi explicitly instructs you to do so.**

## Project Overview

SvelteKit application that converts Shopify order export CSVs into courier-ready Excel files for the SteadFast delivery service in Bangladesh. Upload CSV files, the app auto-detects Shopify format, extracts and normalizes order data (names, addresses, phone numbers), and produces downloadable `.xlsx` files matching SteadFast's import schema. **Auth is optional**: logged-out guests get the full CSV→Excel app (settings persist to `localStorage`); signing in (Google OAuth / One Tap / passkey biometrics) adds D1 server storage and cross-device sync. Deployed on Cloudflare Workers with D1 (SQLite) for auth sessions, brand settings, and passkeys.

**Production URL**: `https://order-processor.dropoutstudio.co` (custom domain; the `*.workers.dev` and preview URLs are disabled — `workers_dev: false`, `preview_urls: false`)

## Tech Stack

| Layer           | Technology                                                                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework       | SvelteKit 3.x (Svelte 5 with runes)                                                                                                                     |
| Language        | TypeScript 6.x (strict mode, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`)                                                                  |
| Styling         | Tailwind CSS 4.x (`@tailwindcss/vite`) + vendored design-system tokens at `src/lib/ds/`                                                                 |
| Design System   | `@dropout/ds` 4.0.0 vendored at `src/lib/ds/`; consumers import only the signature surface (`#lib/ds/signature/index.js`) and `cn` (`#lib/ds/utils.js`) |
| UI Components   | Stock shadcn-svelte (`nova`, zinc) in `src/lib/components/ui/` — alert-dialog, button, dialog, footer, heading, input, loading-spinner, table, tooltip  |
| Auth            | Better Auth (Drizzle adapter) — Google OAuth + Google One Tap + passkey/WebAuthn biometrics                                                             |
| Database        | Cloudflare D1 (SQLite) via Drizzle ORM                                                                                                                  |
| CSV Parsing     | PapaParse                                                                                                                                               |
| Excel Export    | SheetJS (`xlsx`)                                                                                                                                        |
| Deployment      | Cloudflare Workers (adapter-cloudflare)                                                                                                                 |
| Package Manager | Bun                                                                                                                                                     |
| Linting         | ESLint 10 flat config + Prettier                                                                                                                        |

## Core Architecture

### Data Processing Pipeline

```
CSV Upload --> PapaParse --> Auto-detect Shopify format --> Extract/deduplicate columns
  --> Normalize phone numbers (BD +880 format) --> processOrders() --> in-app output editor --> xlsx export
```

1. **Upload**: User uploads CSV, parsed client-side via PapaParse
2. **Detection**: `isShopifyExport()` (data-processing.ts) checks header columns
3. **Preparation**: Data cleaned, deduplicated, and columns extracted
    - `prepareSteadFastOrderData()` -- standard CSV with known column indexes
    - `prepareShopifySteadFastOrderData()` -- Shopify export with address concatenation (cols 36+37+39)
4. **Processing**: `processOrders()` maps prepared rows to the SteadFast schema
5. **Review** (optional): User edits the mapped batch in the in-app output editor grid before download
6. **Export**: SheetJS generates `.xlsx` file for download

### Service Layer

```
processOrders(rawData, user)  (#lib/services/courier-service.ts)
  --> isShopifyExport(header) ? prepareShopifySteadFastOrderData : prepareSteadFastOrderData  (data-processing.ts)
  --> map prepared [Name, Address, Phone, Amount, Note] rows --> SteadFastOrder[]
```

One courier (SteadFast), one mapping function -- no interface/registry abstraction. The `Courier` enum
survives only because it backs the `selected_courier` D1 column and its server-side validation; add a
second courier by branching inside `processOrders` (or splitting it) when one actually exists.

### Client State & API Layer

```
#lib/api/client.ts
  --> api.patch<T>()  -- typed fetch wrapper, throws on non-2xx
  --> debounceSync(key, delayMs, fn, opts)   -- per-key debounce with onState callbacks

#lib/stores/brand-settings.svelte.ts        -- closure-based runes store (NOT writable())
  --> brandSettings.value                   -- reactive BrandSettingsState
  --> brandSettings.hydrate(initial)        -- called synchronously in +page.svelte via untrack()
  --> brandSettings.updateField(key, value) -- debounces PATCH /api/brand-settings with retry
  --> brandSettings.fieldState(key) / fieldError(key) / dismissError(key) -- per-field SaveState (each field has its own retry budget; aggregate `saveState` getter rolls them up for beforeunload)

#lib/stores/app.svelte.ts                   -- thin facades over brandSettings
  --> courierService.value                  -- reads selectedCourier via brandSettings (resolves to SteadFast default)
  --> hasMerchantId()                       -- function (not a derived store)
```

- Stores use `.svelte.ts` extension and Svelte 5 `$state` runes internally — do not import from `.ts` files that don't use runes context.
- `brandSettings` is a module singleton. `hydrate()` is called synchronously via `untrack()` in `+page.svelte` so children read canonical server values during their own mount — do NOT move hydration into `$effect`, that race was fixed in `6d9d68b`.

### Design System

**HARD RULE — binding UI law: `~/Desktop/projects/ds-design-system/GUIDELINES.md`.** Applies automatically to every UI task: theme via tokens, **never recolor a component**, components before custom markup, plus the shadcn-svelte primitive layer (pinned `components.json` preset + blessed kit). Vendored at `src/lib/ds/`, refreshed with `bun run sync-ds` (never hand-edit); the `@dropout/ds` specifier survives only in vendored doc-comments.

- **Consumed surface** (the DS 4.0.0 11-file signature set): `#lib/ds/signature/index.js` — `Cta`, `Eyebrow`, `Heading`, `IconButton`, `StatusBadge` — plus `cn` from `#lib/ds/utils.js`. The vendored barrel (`src/lib/ds/index.ts`) and legacy style-string recipes are **not** consumer entry points: inline the equivalent Tailwind utilities at the call site. Enforced by `src/lib/utils/ds-import-boundary.test.ts`.
- **Platform/biometric helpers** live in `src/lib/utils/biometric.ts` (`isPlatformAuthenticatorAvailable`, `detectPlatform`, `biometricLabel`/`biometricLabelFor`, type `Platform`) and back the device-aware Face ID / Touch ID labels.
- **Stylesheets**: `app.css` imports `./lib/ds/styles/theme.css` → `brand.css` → `animations.css` in cascade order (DS 4.0.0 owns the semantic palette, type scale, shell vars, and base layer). `app.css` keeps only app-specific tool aliases and the 3.6.3 `--ease` token bridge.
- **Two `cn()` (gotcha)**: the DS `cn` (`#lib/ds/utils.js`) extends tailwind-merge to treat the custom `text-*` literals as a `font-size` group; the plain `cn` (`#lib/utils`) does not. In DS markup that mixes a custom size with a color, use the DS `cn` or the size is **silently dropped**.
- **Stock primitives**: shadcn-svelte (`nova` preset, zinc, lucide — see `components.json`) lives in `src/lib/components/ui/`. Add more with `bunx --bun shadcn-svelte@latest add <name> --yes` and leave the generated files unmodified. They coexist with the DS signature components — both valid; prefer DS tokens/primitives for new surfaces.

### Motion

GSAP is the motion engine. All motion code lives under `#lib/motion` and is the **only**
entry point — surface components import from `#lib/motion`, never from `gsap` directly.

- **SSR safety (critical)**: GSAP touches `window`/`document` at module eval, so it must
  NEVER load during SSR on Cloudflare Workers. `gsap.ts` is the only file that imports
  GSAP, and it does so exclusively via a `browser`-guarded dynamic `import()`. Never write
  a top-level `import ... from "gsap"` anywhere else.
- **Tokens** (`tokens.ts`): shared duration/ease/stagger/distance values — the cross-app
  cohesion contract. Route view transitions in `app.css` read the DS motion variables.
- **API**: `reveal` action (mount/scroll fade-rise), `stagger`/`flipList`/`motionDuration`
  helpers, `handleViewTransition` (wired via `onNavigate` in `+layout.svelte` for route
  View Transitions), `prefersReducedMotion` reactive store.
- **Reduced motion**: all motion respects `prefers-reduced-motion`. The helpers/actions
  short-circuit automatically; for any direct GSAP use, check `prefersReducedMotion.current`.
- **Cleanup**: every GSAP timeline and ScrollTrigger must be killed on component destroy
  (the `reveal` action and helpers already return cleanup; do the same for direct use).
- **Do not mix mechanisms on one element**: a single element gets either a Svelte
  `transition:` or GSAP — never both (e.g. editor rows keep their existing `transition:fade`).

### Authentication Flow

Auth is **optional** — `hooks.server.ts` always resolves `locals.user`/`session`/`currentUser`
(null when logged out) and never blocks a route. Guests use the full CSV→Excel app with settings in
`localStorage`; signing in unlocks D1 storage and cross-device sync.

```
Google OAuth / One Tap / passkey --> Better Auth --> D1 sessions --> hooks.server.ts
  --> event.locals.user / session / currentUser  (all null for guests; the app still works)
```

- Three sign-in methods, all → the same session: Google OAuth (button), Google One Tap (auto-prompt overlay, same Google client — no new provider/table), and passkey/WebAuthn (platform device biometrics only: Face ID / Touch ID / Windows Hello / Android fingerprint — no roaming security keys)
- Server plugins in `createAuth()`: `oneTap()` + `passkey({ rpID, rpName, origin, ... })`. Client plugins in `auth-client.ts`: `passkeyClient()` + `oneTapClient({ clientId })`
- One Tap needs the public `PUBLIC_GOOGLE_CLIENT_ID` (browser-exposed, non-secret, via `$app/env/public`); empty → One Tap silently off, the Google button still works (`/login` guards on `oneTapConfigured`)
- Passkey `rpID`/`origin` are derived from `BETTER_AUTH_URL` in `auth.ts` (localhost → both dev+preview origins; else the prod origin) — a mismatch breaks registration/login silently. `authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", userVerification: "required" }` restricts registration to platform biometrics (Face ID / Touch ID — no roaming security keys) and forces the biometric gesture (registration-time only; existing credentials keep working)
- Auth instance created per-request (Cloudflare Workers provide D1 binding per-request)
- `createAuth()` factory in `#lib/server/auth.ts` -- not a singleton
- Session: 7-day expiry, rolling (updated daily), cookie-cached (5 min)
- Cookie prefix: `order-processor`, secure-only
- `getCurrentUser()` maps session user to `CurrentUser { name, email }`
- Rate limiting enabled (20 req/min, D1-backed) — applies across all Cloudflare edge nodes
- `App.Locals` user/session types derived via `Auth["$Infer"]["Session"]` — don't inline them manually
- Guest persistence (`#lib/persistence/local.ts`): SSR-safe localStorage helpers; `brandSettings.loadGuest()`
  re-seeds from localStorage on guest mount, `migrateGuestToServer()` folds guest settings into an empty
  account on first authed load (never clobbers existing server values)

### Database Schema (Drizzle ORM)

Tables in `src/lib/server/schema.ts`:

- `users` -- authenticated user profiles
- `sessions` -- active sessions (indexed on `user_id`)
- `accounts` -- OAuth provider connections (composite unique on `provider_id` + `account_id`)
- `verifications` -- OAuth state/email verification tokens
- `passkeys` -- WebAuthn/passkey credentials (`@better-auth/passkey`), indexed on `user_id`, cascade-deleted with the user; the device-biometric store (Face ID / Touch ID / fingerprint register as platform authenticators). JS keys match Better Auth's field names; SQL columns stay snake_case
- `brand_settings` -- editable contact info per user (contact_name, contact_phone, merchant_id, selected_courier, invoice_source), linked via `user_id` FK
- `rate_limits` -- request counts keyed by IP+path for Better Auth's D1 limiter

All columns use `snake_case` (required by Better Auth Drizzle adapter with `usePlural: true`).

### Project Structure

```
src/
  routes/
    +layout.svelte / +layout.server.ts   -- root layout, loads user/session (null for guests)
    +page.svelte / +page.server.ts       -- main page; loads brandSettings only when authed, else empty defaults (guests hydrate from localStorage)
    +error.svelte                         -- error boundary
    settings/+page.svelte / +page.server.ts -- passkey management (register/remove biometric devices); 303 /login when signed out
    changelog/+page.svelte               -- public, customer-facing changelog (groups CHANGELOG_ENTRIES by date)
    login/                               -- login page: Google OAuth button, auto-fired Google One Tap (when PUBLIC_GOOGLE_CLIENT_ID set), and passkey/biometric sign-in (when WebAuthn available)
    api/brand-settings/+server.ts        -- brand settings CRUD (GET + PATCH)
    api/logout/+server.ts                -- logout endpoint
  lib/
    auth-client.ts                       -- Better Auth client (`authClient`) with `passkeyClient()` + `oneTapClient()` plugins; re-exports `{ signIn, signOut, useSession }` (passkey sign-in via `authClient.signIn.passkey()`, One Tap via `authClient.oneTap()`)
    assets/                              -- static assets (upload.gif, steadfast.png)
    ds/                                  -- vendored @dropout/ds 4.0.0 (never hand-edit; NOT imported via the barrel): signature/ (Cta/Eyebrow/Heading/IconButton/StatusBadge + index.ts), styles/ (theme.css, brand.css, animations.css), tv.ts, utils.ts (DS cn with extended text-* scale)
    api/
      client.ts                          -- typed api.patch wrapper + debounceSync
    persistence/local.ts                 -- SSR-safe localStorage helpers for logged-out (guest) persistence
    server/
      auth.ts                            -- createAuth() factory (+ oneTap/passkey plugins; rpID/origin derived from BETTER_AUTH_URL)
      schema.ts                          -- Drizzle ORM schema (7 tables)
      brand-settings-validation.ts       -- pure PATCH body validation for /api/brand-settings
    components/
      features/                          -- order-processor, upload, user, navbar, sign-in-button, steadfast-settings
      features/output-editor/            -- in-app editable courier-batch grid; output-editor.svelte (entry) + action-bar, batch-defaults-strip, editor-{grid,row,cell}.svelte, columns.ts
      settings/                          -- SettingsSection, SettingsActions
      ui/                                -- stock shadcn-svelte (nova) primitives: alert-dialog, button, dialog, footer, heading, input, loading-spinner, table, tooltip
    config/
      app.ts                             -- app metadata
    data/
      changelog.ts                       -- hand-curated customer-facing changelog entries (newest-first, ISO dates)
    constants/
      files.ts                           -- file-related constants (generateFileName). CSV column indexes are now inline in services/data-processing.ts
    motion/                              -- GSAP motion system (SSR-safe); tokens, gsap loader, reveal action, helpers, view-transition
    services/
      courier-service.ts                 -- processOrders(): detect format -> prepare rows -> map to SteadFast schema
      data-processing.ts                 -- CSV prep utilities
    stores/
      app.svelte.ts                      -- courierService facade + hasMerchantId() (backed by brandSettings store)
      brand-settings.svelte.ts           -- closure-based runes store; per-field SaveState + aggregate saveState; debounced sink is D1 PATCH when authed, localStorage when guest; loadGuest/migrateGuestToServer bridge the two
    hooks/use-current-user.ts            -- getCurrentUser() derives CurrentUser from the session user
    types/                               -- courier.ts, user.ts, ui.ts, brand-settings.ts (includes SaveState)
    utils/                               -- cn() (clsx + tailwind-merge), biometric.ts (platform/WebAuthn labels), csv.ts, excel.ts, phone.ts, validate.ts, types.ts, ds-import-boundary.test.ts (DS import/UI boundary guard)
  hooks.server.ts                        -- auth middleware + security headers
  hooks.client.ts                        -- client-side hooks
  app.css                                -- global Tailwind styles; @imports DS theme.css + brand.css + animations.css; 16px touch-device font floor; view-transition rules
  app.d.ts                               -- App.Locals, App.PageData, App.Error, Cloudflare.Env
  app.html                               -- HTML shell
```

### Path Aliases

```
#lib     --> src/lib (Node subpath import declared in package.json "imports")
```

All imports use `#lib/...` with explicit module extensions (e.g. `#lib/utils/index.js`) — the other aliases (`$src`, `$components`, `$config`, `$services`, `$types`) are not configured and do not exist. SvelteKit 3 removed the implicit `$lib` alias.

## Common Commands

```bash
# Development
bun run dev              # Vite dev server on :5173 (--open auto-opens a tab, --host exposes on LAN)
bun run build            # Production build
bun run preview          # Build + wrangler dev (local Cloudflare preview on :8787)

# Type Checking & Linting
bun run check            # svelte-kit sync + svelte-check
bun run check:watch      # same, in watch mode
bun run lint             # prettier --check + eslint
bun run format           # prettier --write

# Cloudflare
bun run cf-typegen       # regenerate worker-configuration.d.ts

# Design System (vendored @dropout/ds)
bun run sync-ds          # rsync ../../ds-design-system/src/lib/ -> src/lib/ds/ (local mirror of the global dropout-ds-sync)

# Database (Drizzle Kit + D1)
bun run db:generate      # generate migration SQL from schema changes
bun run db:migrate:local # apply migrations to local D1
bun run db:migrate       # apply migrations to remote/production D1
bun run db:migrate:list  # list applied migrations (local)
bun run db:push          # push schema directly (needs D1 credentials)
bun run db:studio        # Drizzle Studio GUI (needs D1 credentials)
bun run db:check         # validate migration state
bun run db:pull          # pull remote schema
bun run seed             # idempotent local D1 fixtures for e2e-test-user
```

Pushes auto-deploy through Cloudflare Workers Builds; never run the package's manual deploy escape hatch as the routine path.

### Database Migration Workflow

1. Edit schema in `src/lib/server/schema.ts`
2. `bun run db:generate` -- creates SQL in `migrations/`
3. Review the generated SQL before applying
4. `bun run db:migrate:local` -- test locally
5. `bun run dev` -- verify the app works
6. `bun run db:migrate` -- apply to production
7. Commit migration files alongside schema changes

For `db:push` and `db:studio`, set `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_DATABASE_ID`, and `CLOUDFLARE_D1_TOKEN` env vars.

## Code Style Guidelines

### Prettier

- 4-space indentation (no tabs)
- Double quotes
- No trailing commas
- 120 character print width
- Plugins: `prettier-plugin-svelte`, `prettier-plugin-tailwindcss`

### ESLint

- Flat config (`eslint.config.js`) with `@eslint/js`, `typescript-eslint`, `eslint-plugin-svelte`, `eslint-config-prettier`
- Unused vars allowed with `_` prefix: `argsIgnorePattern: "^_"`, `varsIgnorePattern: "^_"`
- `svelte/no-navigation-without-resolve` disabled (app does not use a base path)
- Ignored: `build/`, `.svelte-kit/`, `.wrangler/`, `dist/`, `node_modules/`, `scripts/`, `worker-configuration.d.ts`

### TypeScript

- Strict mode with additional flags: `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `verbatimModuleSyntax`
- Use `#lib/` alias imports, never relative paths from route files
- Barrel exports (`index.ts`) in every module directory
- Type optional properties with explicit `| undefined` for `exactOptionalPropertyTypes` compatibility (see `app.d.ts` Locals)

### Svelte 5 Patterns

```svelte
<script lang="ts">
    // State (NOT writable stores for component-local state)
    let value = $state("");
    let derived = $derived(value.length);

    // Props
    let { user, onSubmit }: Props = $props();
</script>
```

- Use runes (`$state`, `$derived`, `$props`, `$effect`) for Svelte 5 components
- Global state uses closure-based rune stores in `#lib/stores/*.svelte.ts` — not Svelte `writable()`
- Tailwind CSS for all styling -- no inline styles, no CSS modules
- Use `cn()` from `#lib/utils` for conditional/merged Tailwind classes
- JSDoc on complex business logic functions

## Testing Practices

Vitest is configured (`vitest.config.ts` `test` block, `bun run test` / `test:watch`); CI runs lint, types+tests and build on every PR.

- Place test files alongside source: `*.test.ts` (the Vitest include glob is `src/**/*.test.ts`)
- Node environment only: no network, D1, or browser. `parseCSV` accepts a raw string so the parser is testable without a `FileReader`
- Priority test targets: `data-processing.ts` (CSV parsing), `courier-service.ts` `processOrders()` (format detection, phone normalization, field mapping), `phone.ts`, `validate.ts`, `excel.ts`
- UI/DS guard: `src/lib/utils/ds-import-boundary.test.ts` asserts no app file outside `src/lib/ds/` imports the vendored barrel or its style recipes, `app.css` carries no removed ink-ramp custom properties, the DS 4.0.0 sheet imports and stock-control focus rules are preserved, and the vendored 11-file DS surface matches its manifest

## Development Environment

### Prerequisites

- **Bun** (package manager and runtime)
- **Wrangler** (Cloudflare Workers CLI, installed as devDependency)
- **Google Cloud Console** project with OAuth 2.0 credentials

### Environment Setup

1. Create `.dev.vars` (used by `wrangler dev` / `bun run preview`):
    - `BETTER_AUTH_SECRET` -- generate with `openssl rand -base64 32`
    - `BETTER_AUTH_URL` -- `http://localhost:5173` for dev
    - `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` -- from Google Cloud Console
    - `PUBLIC_GOOGLE_CLIENT_ID` (optional) -- browser-exposed Google OAuth client id enabling Google One Tap (non-secret; same value as `GOOGLE_CLIENT_ID`). Empty → One Tap off, Google button still works
2. Create `.env` for D1 CLI operations (`db:push`, `db:studio`): `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_DATABASE_ID`, `CLOUDFLARE_D1_TOKEN`
3. Run `bun install` and `bun run dev`

### Cloudflare Bindings

Configured in `wrangler.jsonc`:

- **Custom domain**: served ONLY at `order-processor.dropoutstudio.co` — `workers_dev: false`, `preview_urls: false` (single known host for OAuth + CSRF)
- **D1 Database**: binding `DB`, database `order_processor`
- **Assets**: binding `ASSETS`, directory `.svelte-kit/cloudflare`
- **Compatibility**: `nodejs_compat` flag, date `2025-05-29`
- **Observability**: enabled
- **CPU Limit**: 300,000ms
- **Vars**: `BETTER_AUTH_URL` (`https://order-processor.dropoutstudio.co`), `PUBLIC_GOOGLE_CLIENT_ID` (browser-exposed Google client id for One Tap — NOT a secret; empty → One Tap off)

Access in SvelteKit via the `env` export from `cloudflare:workers`, typed by `Cloudflare.Env` in `app.d.ts`.

### CSRF Protection

Trusted origins configured in `vite.config.ts` (the `sveltekit()` plugin's `csrf.trustedOrigins`; mirrored in `trustedOrigins` in `#lib/server/auth.ts` — keep the two in sync):

- `http://localhost:5173` (Vite dev)
- `http://localhost:8787` (Wrangler preview)
- `https://order-processor.dropoutstudio.co` (production)

## Project-Specific Warnings

1. **Auth instance is per-request** -- Cloudflare Workers provide D1 binding per-request. `createAuth()` in `#lib/server/auth.ts` is a factory, not a singleton. Never cache the auth instance at module scope.

2. **`building` guard in hooks.server.ts** -- During SvelteKit build/prerender, the `cloudflare:workers` env bindings (D1) are unavailable. The `if (building)` check is critical. Do not remove it.

3. **Better Auth column names must be snake_case** -- The Drizzle adapter with `usePlural: true` expects `snake_case` column names in the schema. Deviation causes silent auth failures.

4. **Phone number normalization is Bangladesh-specific** -- `normalizePhoneNumber()` in `#lib/utils/phone.ts` strips non-digits, the leading `+`, the `880` country code, and trunk leading zeros, leaving a bare number (1-prefixed for valid BD mobiles). It is strip-only (idempotent, NOT a validator — pair with `validatePhone()`). Correct only for Bangladesh numbers. `processOrders()` and the output editor's download path both call it.

5. **Shopify CSV column indexes are hardcoded** -- Column positions (34 for Shipping Name, 36/37/39 for address parts, 43 for phone, 44 for notes, 11 for total) are based on Shopify's current export format. If Shopify changes their export schema, these break silently.

6. **`prepareSteadFastOrderData` trims first and last rows** -- The `.slice(1, -1)` intentionally removes header and trailing rows for standard CSV format. This does NOT apply to Shopify exports (handled separately).

7. **Auth is optional, not a gate** -- Logged-out guests get the full CSV→Excel app with settings in `localStorage` (`brandSettings` sinks to localStorage instead of D1). Signing in (any Google account; no email allowlist) adds D1 storage and cross-device sync. Account-owned routes (`/settings`, `/api/brand-settings`) require a session; to restrict the app itself, a gate would need to be added in `hooks.server.ts` / `+page.server.ts`.

8. **drizzle-kit version sensitivity** -- Previously pinned to 0.30.0 due to a hang bug in early 0.31.x. Current version is `0.31.11`. If migration commands hang, check for upstream regressions before upgrading.

9. **Security headers are applied to all responses** -- `hooks.server.ts` sets a Content-Security-Policy, X-Content-Type-Options, X-Frame-Options, Referrer-Policy, and Permissions-Policy. `X-XSS-Protection` was removed (deprecated). The CSP requires `'unsafe-inline'` for SvelteKit hydration scripts and Tailwind styles. It is also widened for Google One Tap: `script-src`/`style-src`/`connect-src`/`frame-src` allow `accounts.google.com/gsi/*` (GSI script + FedCM iframe), and `Permissions-Policy` grants `identity-credentials-get=(self "https://accounts.google.com")` for the FedCM prompt. Passkey/WebAuthn needs no CSP change. Do not tighten without testing One Tap. Immutable responses (redirects) are cloned before header application.

10. **Never commit `.env` or `.dev.vars`** -- These contain auth secrets. No example file is tracked. Use `wrangler secret put <NAME>` for production secrets.

11. **Cookie cache version is a global session kill-switch** -- Bumping `cookieCache.version` in `createAuth()` instantly invalidates all cached sessions across all users/edge nodes. Use in security incidents. Current value: `"1"`.

12. **Mobile anti-zoom rule uses `@media (hover: none) and (pointer: coarse)`** -- `app.css` enforces a 16px minimum font size on touch devices to prevent iOS auto-zoom on input focus. The rule is placed outside `@layer` so it outranks Tailwind utilities. Do not move it inside a layer or lower its specificity.

13. **Svelte's `slide` transition is invalid on `<tr>`** -- table rows have no overflow clipping and ignore padding/margin, so Svelte rejects `slide` (`transition_slide_display`). The output editor's row transitions use `fade` instead.

14. **Editor/dark-background body text must be `zinc-400` or lighter** -- `text-zinc-500` is only 3.77:1 on the dark background, below WCAG 2.2 AA for normal text; `zinc-400` is 6.93:1. Applies to all informational and control text in the output editor.

15. **`E2E_BYPASS_AUTH` is a preview-only auth shortcut** -- when set to `"true"` in `.dev.vars`, `hooks.server.ts` synthesizes an `e2e-test-user` session and upserts it into the local D1, bypassing Google OAuth entirely. It exists for Wrangler preview / E2E runs. NEVER set it in `wrangler.jsonc`, GitHub Actions, or production secrets. The flag is declared optional on `Cloudflare.Env` in `app.d.ts` so it can stay absent everywhere else.

16. **Changelog is hand-curated, not generated** -- `src/lib/data/changelog.ts` (`CHANGELOG_ENTRIES`) is the single source for the public `/changelog` route, written in plain merchant-facing English (no commit hashes/jargon). Entries must stay newest-first with ISO `YYYY-MM-DD` dates; the page tags the newest group "Latest" and relies on the ordering instead of sorting. NEVER render relative dates ("x days ago") — they mismatch the SSR render and trip hydration. Prepend new entries when shipping user-visible changes.

17. **Served only at the custom domain** -- `wrangler.jsonc` sets `workers_dev: false` + `preview_urls: false`, so the app runs only at `order-processor.dropoutstudio.co`. OAuth redirect URIs, `BETTER_AUTH_URL`, and the CSRF/`trustedOrigins` lists (`vite.config.ts` + `#lib/server/auth.ts`) all assume this single host. Re-enabling `*.workers.dev` or preview URLs means adding those origins everywhere, or auth/CSRF breaks.

18. **Passkey `rpID`/`origin` are derived from `BETTER_AUTH_URL`** -- `auth.ts` computes the WebAuthn `rpID` (hostname) and allowed `origin` from `BETTER_AUTH_URL` (localhost → both `:5173`+`:8787` dev origins; else the prod origin). WebAuthn binds credentials to the exact rpID + origin, so a stale/mismatched `BETTER_AUTH_URL` makes passkey register/login fail **silently** with no useful error. Keep `BETTER_AUTH_URL` correct per environment. Passkeys are platform-bound — a device registers its own; clearing the `passkeys` table forces re-registration.

19. **Google One Tap depends on `PUBLIC_GOOGLE_CLIENT_ID`** -- the browser-public client id is read via `$app/env/public` in `auth-client.ts`; `/login` only fires the One Tap prompt when it's set (`oneTapConfigured`). It is NOT a secret (it appears in every OAuth redirect) — set it as a plain `var` in `wrangler.jsonc`/`.dev.vars`, never via `wrangler secret`. Empty → One Tap is simply off; the Google OAuth button and passkeys still work.

20. **The editor grid must own both scroll axes and the available width** -- while `editorOpen`, `+page.svelte` switches from the centered `--content-x` gutter to the viewport `--content-pad` gutter and keeps the wrapper chain `min-w-0`; preserve that or the grid collapses back to upload-flow width. `Table.Root` (`ui/table/table.svelte`) wraps its `<table>` in its own `<div data-slot="table-container" class="overflow-x-auto">`. Left alone that inner div takes the x-axis and parks its horizontal scrollbar under the LAST row — off-screen until you scroll down, leaving mouse users stuck with Shift+wheel. `editor-grid.svelte` neutralizes it (`[&>[data-slot=table-container]]:overflow-visible`) so the outer `max-h` box scrolls both axes and pins the scrollbar to its bottom edge. `Add row` sits OUTSIDE the scroll box so it can't scroll away horizontally.

21. **`scrollbar-color` silently disables `::-webkit-scrollbar`** -- the DS sets `scrollbar-color` on `html` (`ds/styles/brand.css`). That property **inherits**, and Blink/WebKit ignore every `::-webkit-scrollbar` rule on an element whose `scrollbar-color` is not `auto`, falling back to macOS **overlay** scrollbars — which reserve no layout space (`offsetHeight - clientHeight === 0`) and fade out, leaving a mouse user nothing to drag. The editor grid's scroll box therefore carries `.scrollbar-persistent` (`app.css`), which resets `scrollbar-color: auto` and sets `-webkit-appearance: none` to opt out of overlay. It is wrapped in `@media (pointer: fine)` (a mouse is the only pointer without a horizontal scroll axis) and `@supports selector(::-webkit-scrollbar)` (so Firefox keeps DS theming). Verify with the layout gutter, not by eye. The old `.no-scrollbar`/`.scrollbar-hide`/`.hide-scrollbar` utilities were deleted — do not reintroduce them here.

22. **Frozen grid columns must be opaque, never `bg-inherit`** -- the sticky first/last cells in `editor-row.svelte` are `position: sticky` + `z-index`, so they paint ABOVE the scrolled cell text. `bg-inherit` copies the row's _computed_ background, and the `<tr>` is transparent by default (its selected/hover tints are translucent `bg-ink-2/50`), so horizontally scrolled addresses bleed straight through. They use `bg-card`; the app is pinned dark (`app.html class="dark"`) where `--card` and `--ink-2` are both `ink-900`, so this matches every row state exactly. A light theme would need the opaque `color-mix` of the tint.

---

## Test auth & mock data (dev only)

**Reach the signed-in app locally without Google OAuth** — for manual, Playwright, and curl checks. (email/password is disabled, so there is no password to seed; the bypass injects a session directly.)

- **Test user:** `e2e-test-user` / `e2e@test.local` — synthesized into `event.locals.{user,session,currentUser}` by `hooks.server.ts`.
- **Activate:** already on — `.dev.vars` (gitignored) carries `E2E_BYPASS_AUTH=true`. The bypass is **double-gated (defense in depth)**: the flag **AND** a `localhost`/`127.0.0.1` request host, so it is inert on the prod domain even if the flag ever leaked. Primary safety is still flag-absence — Cloudflare never uploads `.dev.vars`. Works under `bun run dev` (5173) and `bun run preview` (8787). NOT query-param gated. The real Google OAuth / passkey path is unchanged.
- **Seed app data:** `bun run db:migrate:local` (once) → `bun run seed`. Idempotent (`seed/seed.sql`, fixed ids + `INSERT OR IGNORE` the user, `INSERT OR REPLACE` the app row). Order batches are **never persisted to D1** (CSV → xlsx is stateless / in-memory), so the seed populates the only user-owned app data the signed-in page reads: a realistic `brand_settings` merchant profile (contact, BD phone, SteadFast merchant id + courier). Timestamps are seconds (`unixepoch`), matching every `mode:"timestamp"` column.
- **⚠️ NEVER enable in production.** `E2E_BYPASS_AUTH` must never appear in `wrangler.jsonc` `[vars]` or secrets — it grants full unauthenticated access. The real Google OAuth / passkey path is byte-for-byte unchanged; the bypass is an additive, localhost-gated branch.

<!-- SWISS-DESIGN-GLOBAL -->

## Swiss Design — mandatory for all frontend/UI work

For every website and web application, **always apply Swiss International Style principles to all frontend UI and design work, without exception. This is the required structural baseline, not an optional aesthetic direction.** Before creating, editing, reviewing, or auditing UI, read and follow `/Users/beyourahi/.agents/skills/swiss-design/SKILL.md`; when the stack is not Tailwind, translate the implementation syntax while preserving the principles. Enforce its grid-first, mobile-first, typographic, whitespace, hierarchy, restrained-color, responsive, and accessibility rules. Express project and client branding inside this system; brand requirements do not waive the Swiss principles. This directive supersedes conflicting optional style defaults elsewhere.
