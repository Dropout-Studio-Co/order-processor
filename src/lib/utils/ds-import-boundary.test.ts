import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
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
 * The banned specifiers are assembled at runtime so this guard never trips on its
 * own source (a repo-wide search for them must come back empty).
 */
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const srcDir = join(repoRoot, "src");
const vendoredDsDir = join(srcDir, "lib", "ds");
const bannedImportSpecifiers = [`#lib/ds/${"index.js"}`, `#lib/ds/styles/${"recipes"}`];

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

const sourceFiles = listFiles(srcDir).filter((path) => !path.startsWith(vendoredDsDir + "/"));

describe("design-system import boundary", () => {
    it("scans the app sources", () => {
        expect(sourceFiles.length).toBeGreaterThan(20);
    });

    it("imports no legacy DS barrel or style recipes outside src/lib/ds", () => {
        const offenders: string[] = [];
        for (const file of sourceFiles) {
            for (const specifier of importedSpecifiers(readFileSync(file, "utf8"))) {
                if (bannedImportSpecifiers.some((banned) => specifier.startsWith(banned))) {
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
