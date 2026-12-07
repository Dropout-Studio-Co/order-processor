import { error } from "@sveltejs/kit";
import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { brandSettings } from "#lib/server/schema.js";
import { parseBrandSettingsPatch } from "#lib/server/brand-settings-validation.js";
import { isInvoiceSource } from "#lib/types/index.js";
import type { RequestHandler } from "./$types";

function requireAuth(locals: App.Locals) {
    if (!locals.user) {
        error(401, "Not authenticated");
    }
    return locals.user;
}

export const GET: RequestHandler = async ({ locals }) => {
    const user = requireAuth(locals);

    if (!env.DB) {
        error(503, "Database unavailable");
    }

    const db = drizzle(env.DB);
    const settings = await db.select().from(brandSettings).where(eq(brandSettings.userId, user.id)).get();

    return Response.json({
        success: true,
        data: settings ?? {
            userId: user.id,
            contactName: null,
            contactPhone: null,
            merchantId: null,
            selectedCourier: null,
            invoiceSource: null
        }
    });
};

export const PATCH: RequestHandler = async ({ locals, request }) => {
    const user = requireAuth(locals);

    if (!env.DB) {
        error(503, "Database unavailable");
    }

    let rawBody: unknown;
    try {
        rawBody = await request.json();
    } catch {
        error(400, "Invalid JSON body");
    }

    const db = drizzle(env.DB);

    // The stored invoice source decides whether an omitted invoiceSource still
    // requires a Merchant ID (e.g. clearing merchantId while in Shopify mode).
    const existing = await db
        .select({ invoiceSource: brandSettings.invoiceSource })
        .from(brandSettings)
        .where(eq(brandSettings.userId, user.id))
        .get();
    const existingInvoiceSource = isInvoiceSource(existing?.invoiceSource) ? existing.invoiceSource : null;

    const parsed = parseBrandSettingsPatch(rawBody, existingInvoiceSource);
    if (!parsed.ok) {
        error(400, parsed.error);
    }
    const patch = parsed.patch;

    const now = new Date();

    // Ensure row exists; insert is a no-op when one is already there.
    await db
        .insert(brandSettings)
        .values({
            id: crypto.randomUUID(),
            userId: user.id,
            createdAt: now,
            updatedAt: now
        })
        .onConflictDoNothing({ target: brandSettings.userId });

    // Build selective UPDATE — only fields present in the patch.
    const updates: Record<string, string | Date> = { updatedAt: now };
    if (patch.contactName !== undefined) updates.contactName = patch.contactName;
    if (patch.contactPhone !== undefined) updates.contactPhone = patch.contactPhone;
    if (patch.merchantId !== undefined) updates.merchantId = patch.merchantId;
    if (patch.selectedCourier !== undefined) updates.selectedCourier = patch.selectedCourier;
    if (patch.invoiceSource !== undefined) updates.invoiceSource = patch.invoiceSource;

    await db.update(brandSettings).set(updates).where(eq(brandSettings.userId, user.id));

    return new Response(null, { status: 204 });
};
