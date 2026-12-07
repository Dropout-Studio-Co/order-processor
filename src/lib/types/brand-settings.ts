/**
 * Subset of the brand_settings table persisted in the client store and
 * returned by the page server load. `id`, `userId`, and timestamps are
 * server-side only.
 */

/** Where the courier `Invoice` column comes from for each order. */
export const INVOICE_SOURCES = ["merchant_id", "shopify_order_id"] as const;

export type InvoiceSource = (typeof INVOICE_SOURCES)[number];

export const DEFAULT_INVOICE_SOURCE: InvoiceSource = "merchant_id";

export const isInvoiceSource = (value: unknown): value is InvoiceSource =>
    typeof value === "string" && (INVOICE_SOURCES as readonly string[]).includes(value);

export interface BrandSettingsState {
    contactName: string | null;
    contactPhone: string | null;
    merchantId: string | null;
    selectedCourier: string | null;
    invoiceSource: InvoiceSource | null;
}

/**
 * PATCH body shape for /api/brand-settings. Every field is optional; only
 * fields present in the body are updated. Empty body is accepted but a no-op.
 */
export interface BrandSettingsPatch {
    contactName?: string;
    contactPhone?: string;
    merchantId?: string;
    selectedCourier?: string;
    invoiceSource?: InvoiceSource;
}

export type SaveState = "idle" | "saving" | "saved" | "error";
