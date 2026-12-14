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

    it("keeps the model picker submitting the cloudflareModel form field", () => {
        const settingsPage = readFileSync(join(srcDir, "routes", "settings", "+page.svelte"), "utf8");
        const fieldOccurrences = settingsPage.split('name="cloudflareModel"').length - 1;
        expect(fieldOccurrences).toBe(1);
    });
});
