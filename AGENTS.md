# Order Processor

SvelteKit 5/Cloudflare Workers tool that converts Shopify order CSV data into courier-ready Excel output, with Better Auth, D1/Drizzle, an AI copilot, and the vendored Dropout design system. Bun is the package manager.

## Binding workflow

- Work only on `main`; use isolated worktrees for concurrent work.
- Follow workspace git gates, autonomy, deployment, frontend-design, browser verification, and mandatory Swiss Design rules.
- Pushes auto-deploy through Cloudflare Workers Builds; never run routine manual deploys.
- Vendored DS lives in `src/lib/ds/`; refresh with `dropout-ds-sync`, never hand-edit it. App code may import it only through `#lib/ds/signature/index.js` and `#lib/ds/utils.js`.
- Tailwind v4 is CSS-first; use Svelte 5 runes and strict TypeScript.

## Design system and UI

- Components come from `#lib/ds/signature/index.js` (`Cta`, `Eyebrow`, `Heading`, `IconButton`, `StatusBadge`) and the DS `cn` comes from `#lib/ds/utils.js`. Both `cn` helpers share the vendored `twMergeConfig`, so the app-local `#lib/utils` `cn` understands the custom `text-*` size scale too. The vendored barrel `#lib/ds/index.js` and its legacy style-string recipe helpers are no longer consumer entry points — inline the Tailwind utilities instead.
- Controls are stock `shadcn-svelte` (`nova` preset per `components.json`) in `src/lib/components/ui/`, including `select` and its transitive `separator`. Add more with `bunx --bun shadcn-svelte@latest add <name> --yes` and leave the generated files unmodified.
- `src/app.css` imports the DS 4.0.0 stylesheets in cascade order — `./lib/ds/styles/theme.css` (semantic palette) → `./lib/ds/styles/brand.css` (custom variants, type scale, shell vars, editorial tokens, `@layer base`) → `./lib/ds/styles/animations.css` (keyframes/motion) — plus its own tool aliases and two 3.6.3 token bridges (`--glass-blur-soft`, `--ease`); keep the unlayered iOS 16px anti-zoom rule, the stock-control border restoration, and the stock-control focus treatment (input/select-trigger surface override plus the `transparent`/`inherit` focus reset that keeps `brand.css`'s button focus inversion off plain buttons without rolling back to UA `ButtonFace`, the ring restored on that reset, and the field-ink rule after it that keeps stock controls on `--foreground`) intact.
- `src/lib/utils/ds-import-boundary.test.ts` enforces all of the above (no `#lib/ds/index.js` or `#lib/ds/styles/recipes` imports outside `src/lib/ds/`, no removed ink-ramp custom properties in `app.css`, `name="cloudflareModel"` preserved on the settings model picker).

## Architecture and safety

- Preserve the CSV parse → validate/normalize → transform → courier workbook pipeline and deterministic output.
- Validate uploaded files, headers, row values, formulas, and generated spreadsheet cells at trust boundaries.
- Keep auth, user ownership, CSRF, rate limits, and D1 access fail closed.
- Never expose uploaded order/customer data, credentials, secrets, prompts, or generated files across users.
- Database schema changes require generated migrations plus local and remote migration verification.
- Local auth bypass requires both the gitignored flag and localhost host; never deploy it.

## Verification

Use `bun run format`, `bun run lint`, `bun run check`, targeted tests (including `src/lib/utils/ds-import-boundary.test.ts` for any DS/UI import change), and a representative CSV-to-workbook check when the processing path changes.

## Conditional reference

Read the project skill `order-processor-reference` before changing processing, AI copilot, auth, database, migrations, environment, testing, or operations. It preserves the detailed architecture, commands, setup, and project warnings.
