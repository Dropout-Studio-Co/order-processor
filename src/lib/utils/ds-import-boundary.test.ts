import { readFileSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Guards the app -> DS import boundary.
 *
 * The vendored DS barrel also re-exports legacy style-string recipes and DS-only
 * controls that this app no longer consumes; callers must use the signature surface
 * (`#lib/ds/signature/index.js`), the DS `cn` (`#lib/ds/utils.js`), and stock
 * shadcn-svelte primitives instead. Vendored files under `src/lib/ds/` may still
 * reference each other freely.
 *
 * The allowlist is the 11-file ds-design-system@4.0.0 public surface. Everything
 * else under `#lib/ds/` — the barrel (`index.ts` / `index.js`), the legacy style
 * recipes, the `ui/` kit — is off limits to app code.
 */
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const srcDir = join(repoRoot, "src");
const vendoredDsDir = join(srcDir, "lib", "ds");
const dsImportPrefix = "#lib/ds/";

/** The only vendored DS files app code may reach. */
const dsSurfaceFiles = new Set([
    "signature/Cta.svelte",
    "signature/Eyebrow.svelte",
    "signature/Heading.svelte",
    "signature/IconButton.svelte",
    "signature/StatusBadge.svelte",
    "signature/index.ts",
    "styles/animations.css",
    "styles/brand.css",
    "styles/theme.css",
    "tv.ts",
    "utils.ts"
]);

function listFiles(dir: string, found: string[] = []): string[] {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) listFiles(path, found);
        else if (entry.isFile()) found.push(path);
    }
    return found;
}

/** Collect every module specifier pulled in by a static or dynamic `import`. */
function importedSpecifiers(contents: string): string[] {
    const specifiers: string[] = [];
    for (const match of contents.matchAll(/\bfrom\s+["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)/g)) {
        const specifier = match[1] ?? match[2];
        if (specifier) specifiers.push(specifier);
    }
    return specifiers;
}

/** Map an app import specifier to the vendored DS file it resolves to. */
function dsSurfaceFile(specifier: string): string | undefined {
    if (specifier === "#lib/ds") return "index.ts";
    if (!specifier.startsWith(dsImportPrefix)) return undefined;
    const path = specifier.slice(dsImportPrefix.length).replace(/[?#].*$/, "");
    return path.endsWith(".js") ? `${path.slice(0, -".js".length)}.ts` : path;
}

const sourceFiles = listFiles(srcDir).filter((path) => !path.startsWith(vendoredDsDir + sep));

describe("design-system import boundary", () => {
    it("scans the app sources", () => {
        expect(sourceFiles.length).toBeGreaterThan(20);
    });

    it("treats the bare vendored barrel as off-limits", () => {
        expect(dsSurfaceFile("#lib/ds")).toBe("index.ts");
        expect(dsSurfaceFiles.has("index.ts")).toBe(false);
    });

    it("imports only the 11-file DS signature surface outside src/lib/ds", () => {
        const offenders: string[] = [];
        for (const file of sourceFiles) {
            for (const specifier of importedSpecifiers(readFileSync(file, "utf8"))) {
                const target = dsSurfaceFile(specifier);
                if (target !== undefined && !dsSurfaceFiles.has(target)) {
                    offenders.push(`${file} -> ${specifier}`);
                }
            }
        }
        expect(offenders).toEqual([]);
    });

    it("defines no removed ink-ramp custom property references in app.css", () => {
        const appCss = readFileSync(join(srcDir, "app.css"), "utf8");
        expect(appCss).not.toContain("--color-ink-");
    });

    it("vendors exactly the 11-file DS surface", () => {
        const vendored = listFiles(vendoredDsDir)
            .map((path) =>
                path
                    .slice(vendoredDsDir.length + 1)
                    .split(sep)
                    .join("/")
            )
            .sort();
        expect(vendored).toEqual([...dsSurfaceFiles].sort());
    });

    it("pins the ds-design-system@4.0.0 manifest", () => {
        const manifest = readFileSync(join(repoRoot, "vendor", "ds-design-system", "manifest.json"), "utf8");
        expect(manifest).toContain('"dsVersion": "4.0.0"');
        expect(manifest).toContain('"fileCount": 11');
    });

    it("keeps the model picker submitting the cloudflareModel form field", () => {
        const settingsPage = readFileSync(join(srcDir, "routes", "settings", "+page.svelte"), "utf8");
        const fieldOccurrences = settingsPage.split('name="cloudflareModel"').length - 1;
        expect(fieldOccurrences).toBe(1);
    });
});

/**
 * Guards the app-owned half of the DS 4.0.0 stylesheet cutover: which DS sheets
 * app.css pulls in and in what order, the two 3.6.3 custom properties app markup
 * still reads, and the stock-control border/focus restorations that must survive
 * the vendored `brand.css` base layer.
 */
const appCss = readFileSync(join(srcDir, "app.css"), "utf8");
/** app.css with whitespace runs collapsed, so these assertions survive reformatting. */
const compactAppCss = appCss.replace(/\s+/g, " ");

describe("DS 4.0.0 stylesheet cutover", () => {
    it("imports exactly the DS 4.0.0 sheets, theme → brand → animations, then app layers", () => {
        expect(compactAppCss).toContain(
            '@import "tailwindcss"; @import "./lib/ds/styles/theme.css"; @import "./lib/ds/styles/brand.css"; @import "./lib/ds/styles/animations.css"; @import "tw-animate-css"; @import "./lib/styles/chat-animations.css";'
        );
        // The full DS sheet set app.css pulls in: an equality (not a contains) so a
        // reintroduced 3.6.3 sheet fails here as loudly as a missing 4.0.0 one.
        const importedDsSheets = [...appCss.matchAll(/@import\s+"\.\/lib\/ds\/styles\/([a-z-]+)\.css";/g)].map(
            (match) => match[1]
        );
        expect(importedDsSheets).toEqual(["theme", "brand", "animations"]);
    });

    it("bridges the 3.6.3 custom properties the app markup still reads", () => {
        expect(compactAppCss).toContain("--glass-blur-soft: 4px;");
        expect(compactAppCss).toContain("--ease: var(--motion-ease);");
    });

    it("keeps the blanket border reset restored on .border and stock controls", () => {
        expect(compactAppCss).toContain("@apply border-none;");
        expect(compactAppCss).toContain(
            '.border, [data-slot="input"], [data-slot="select-trigger"] { --tw-border-style: solid; }'
        );
    });

    it("keeps stock fields on the app surface when focused", () => {
        expect(compactAppCss).toContain(
            '[data-slot="input"]:focus-visible:not(.field-entry), [data-slot="select-trigger"]:focus-visible:not(.field-entry) { background-color: var(--background); color: var(--foreground); }'
        );
    });

    it("keeps the brand.css focus inversion off plain buttons and restores their ring", () => {
        expect(compactAppCss).not.toContain("revert-layer");
        expect(compactAppCss).toMatch(
            /:where\(button, \[role="button"\], \[role="checkbox"\], \[role="radio"\], \[role="switch"\]\):focus-visible:not\(\s*\.field-control,\s*\.surface-control,\s*\.primary-fill-wipe\s*\)\s*\{\s*background-color: transparent;\s*color: inherit;\s*outline: 2px solid var\(--ring\);\s*outline-offset: 2px;/
        );
        // Stock fields restate their ink AFTER the button reset: same `@layer base`,
        // same (0,2,0) specificity, so source order keeps them on --foreground
        // instead of inheriting the button reset's `inherit`.
        const buttonResetIndex = compactAppCss.indexOf(":where(button,");
        const fieldInkRule =
            '[data-slot="input"]:focus-visible, [data-slot="select-trigger"]:focus-visible { color: var(--foreground); }';
        const fieldInkIndex = compactAppCss.indexOf(fieldInkRule);
        expect(buttonResetIndex).toBeGreaterThan(-1);
        expect(fieldInkIndex).toBeGreaterThan(buttonResetIndex);
    });

    it("keeps the iOS 16px anti-zoom floor unlayered", () => {
        expect(compactAppCss).toContain("@supports (-webkit-touch-callout: none)");
    });
});
