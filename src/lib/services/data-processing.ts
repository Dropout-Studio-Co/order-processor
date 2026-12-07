const buildFullAddress = (address1: string, address2: string, city: string): string => {
    return [address1, address2, city]
        .map((part) => part?.trim())
        .filter(Boolean)
        .join(", ");
};

/**
 * One prepared order row. Carries the courier-facing fields plus the normalized
 * order id so the invoice column can be sourced from the Shopify order number.
 */
export interface PreparedOrderRow {
    orderId: string;
    name: string;
    address: string;
    phone: string;
    amount: string;
    note: string;
}

// Shopify's real export is 79 columns wide with `Id` at index 55 (verified
// against a standard Shopify order export CSV).
const SHOPIFY_ID_FALLBACK_INDEX = 55;
const MAX_ORDER_ID_LENGTH = 120;
const LEADING_HASHES = /^#+\s*/;
// Whitespace inside the run is stripped too so `= =CMD` / `+ -1` cannot slip a
// trigger past the single-character check.
const LEADING_FORMULA_TRIGGER = /^[=+\-@\s]+/;

/** Remove ASCII control characters without a control-character regex. */
const stripControlChars = (value: string): string => {
    let cleaned = "";
    for (const char of value) {
        const code = char.codePointAt(0) ?? 0;
        if (code > 0x1f && code !== 0x7f) cleaned += char;
    }
    return cleaned;
};

/**
 * Normalize a Shopify order number into a safe courier Invoice value.
 *
 * Strips control characters, whitespace and leading `#`, then removes any
 * leading spreadsheet formula trigger (`=`, `+`, `-`, `@`) so an untrusted CSV
 * value cannot smuggle a formula into the exported cell. Custom store prefixes
 * and suffixes survive; the result is capped at 120 characters. When the name
 * normalizes to empty, the same treatment is applied to the numeric `Id`.
 */
export const normalizeShopifyOrderId = (rawName: string, fallbackId?: string): string => {
    const normalize = (raw: string): string => {
        const withoutControls = stripControlChars(raw).trim();
        const withoutHash = withoutControls.replace(LEADING_HASHES, "").trim();
        return withoutHash.replace(LEADING_FORMULA_TRIGGER, "").trim().slice(0, MAX_ORDER_ID_LENGTH);
    };

    const primary = normalize(rawName);
    if (primary) return primary;
    return fallbackId === undefined ? "" : normalize(fallbackId);
};

/** Case-insensitive header lookup; -1 when the column is absent. */
const findColumnIndex = (header: string[] | undefined, name: string): number => {
    if (!header) return -1;
    const target = name.toLowerCase();
    return header.findIndex((column) => column.trim().toLowerCase() === target);
};

const toPreparedRow = (row: string[], orderId: string): PreparedOrderRow => ({
    orderId,
    name: row[34] || "",
    address: buildFullAddress(row[36] || "", row[37] || "", row[39] || ""),
    phone: row[43] || "",
    amount: row[11] || "",
    note: row[44] || ""
});

/**
 * Legacy non-Shopify CSV path. Dedups by the first column, maps each row to the
 * prepared contract, then `.slice(1, -1)` drops the header AND a trailing summary
 * row. CLAUDE.md warning #6: keep both — the legacy format carries a header and
 * a totals row.
 */
export const prepareLegacyOrders = (rawData: string[][]): PreparedOrderRow[] => {
    if (rawData.length <= 2) return [];

    const seen = new Set<string>();
    const rows: PreparedOrderRow[] = [];
    for (const entry of rawData) {
        const key = entry[0];
        if (!key || seen.has(key)) continue;
        seen.add(key);
        rows.push(toPreparedRow(entry, normalizeShopifyOrderId(key)));
    }

    return rows.slice(1, -1);
};

/**
 * Shopify exports repeat the order header for every line item; we collapse on
 * the trimmed `Name` (col 0) keyed by the leading `#`, keeping the first line per
 * order. Column indexes are tied to Shopify's current export schema:
 *   34 ShippingName | 36/37/39 ShippingAddress1 / 2 / City | 43 Phone | 11 Total | 44 Notes
 */
export const prepareShopifyOrders = (rawData: string[][]): PreparedOrderRow[] => {
    if (rawData.length <= 1) return [];

    const header = rawData[0];
    const headerIdIndex = findColumnIndex(header, "id");
    const idIndex = headerIdIndex >= 0 ? headerIdIndex : SHOPIFY_ID_FALLBACK_INDEX;

    const orderMap = new Map<string, PreparedOrderRow>();

    for (let i = 1; i < rawData.length; i++) {
        const row = rawData[i];
        if (!row) continue;

        const orderKey = row[0]?.trim();
        if (!orderKey?.startsWith("#") || !row[34]) continue;

        if (!orderMap.has(orderKey)) {
            orderMap.set(orderKey, toPreparedRow(row, normalizeShopifyOrderId(orderKey, row[idIndex])));
        }
    }

    return Array.from(orderMap.values());
};

const toSteadFastRow = (row: PreparedOrderRow): string[] => [row.name, row.address, row.phone, row.amount, row.note];

/** Thin 5-tuple projection kept for existing callers/tests. */
export const prepareSteadFastOrderData = (rawData: string[][]): string[][] =>
    prepareLegacyOrders(rawData).map(toSteadFastRow);

/** Thin 5-tuple projection kept for existing callers/tests. */
export const prepareShopifySteadFastOrderData = (rawData: string[][]): string[][] =>
    prepareShopifyOrders(rawData).map(toSteadFastRow);

export const isShopifyExport = (headers: string[]): boolean => {
    const shopifyHeaders = ["Name", "Email", "Shipping Name", "Billing Name", "Financial Status"];
    return shopifyHeaders.every((header) => headers.some((h) => h.toLowerCase().includes(header.toLowerCase())));
};
