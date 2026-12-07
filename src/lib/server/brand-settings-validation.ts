/**
 * Pure validation for the /api/brand-settings PATCH body. Extracted from the
 * route so it can be unit-tested in Node (no D1 or SvelteKit runtime).
 *
 * Trust boundary: the body is untrusted. Only the closed allowlist of keys is
 * accepted, every value must be a string, text fields are length-capped, the
 * courier and invoice source are checked against their allowlists, and an empty
 * Merchant ID is only rejected when the effective invoice source still needs it.
 */
import { Courier } from "#lib/types/courier.js";
import { DEFAULT_INVOICE_SOURCE, isInvoiceSource } from "#lib/types/brand-settings.js";
import type { BrandSettingsPatch, InvoiceSource } from "#lib/types/index.js";

const ALLOWED_KEYS = new Set<keyof BrandSettingsPatch>([
    "contactName",
    "contactPhone",
    "merchantId",
    "selectedCourier",
    "invoiceSource"
]);

const MAX_LENGTHS: Partial<Record<keyof BrandSettingsPatch, number>> = {
    contactName: 200,
    contactPhone: 60,
    merchantId: 120
};

const ALLOWED_COURIERS = new Set<string>(Object.values(Courier));

export type BrandSettingsParseResult = { ok: true; patch: BrandSettingsPatch } | { ok: false; error: string };

/**
 * Parse and validate a PATCH body. `existingInvoiceSource` is the stored value
 * (null for a new row) so a request that only clears `merchantId` is judged
 * against the source the account already has.
 */
export const parseBrandSettingsPatch = (
    rawBody: unknown,
    existingInvoiceSource: InvoiceSource | null
): BrandSettingsParseResult => {
    if (typeof rawBody !== "object" || rawBody === null || Array.isArray(rawBody)) {
        return { ok: false, error: "Invalid request body" };
    }

    const patch: BrandSettingsPatch = {};

    for (const [key, value] of Object.entries(rawBody as Record<string, unknown>)) {
        if (!ALLOWED_KEYS.has(key as keyof BrandSettingsPatch)) {
            return { ok: false, error: `Unknown field: ${key}` };
        }
        if (typeof value !== "string") {
            return { ok: false, error: `Field ${key} must be a string` };
        }

        const field = key as keyof BrandSettingsPatch;
        const maxLength = MAX_LENGTHS[field];
        if (maxLength !== undefined && value.length > maxLength) {
            return { ok: false, error: `Field ${key} must be at most ${maxLength} characters` };
        }

        switch (field) {
            case "contactName":
                patch.contactName = value;
                break;
            case "contactPhone":
                patch.contactPhone = value;
                break;
            case "merchantId":
                patch.merchantId = value;
                break;
            case "selectedCourier":
                patch.selectedCourier = value;
                break;
            case "invoiceSource":
                if (!isInvoiceSource(value)) {
                    return { ok: false, error: `Unknown invoice source: ${value}` };
                }
                patch.invoiceSource = value;
                break;
        }
    }

    if (patch.selectedCourier !== undefined && !ALLOWED_COURIERS.has(patch.selectedCourier)) {
        return { ok: false, error: `Unknown courier: ${patch.selectedCourier}` };
    }

    const effectiveInvoiceSource = patch.invoiceSource ?? existingInvoiceSource ?? DEFAULT_INVOICE_SOURCE;
    if (
        patch.merchantId !== undefined &&
        patch.merchantId.trim().length === 0 &&
        effectiveInvoiceSource === "merchant_id"
    ) {
        return { ok: false, error: "Merchant ID cannot be empty" };
    }

    return { ok: true, patch };
};
