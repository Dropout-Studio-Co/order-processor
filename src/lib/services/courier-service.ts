import { DEFAULT_INVOICE_SOURCE, type SteadFastOrder, type UserInfo } from "#lib/types/index.js";
import { normalizePhoneNumber } from "#lib/utils/index.js";
import { prepareLegacyOrders, prepareShopifyOrders, isShopifyExport } from "./data-processing";

export interface ProcessOrdersResult {
    orders: SteadFastOrder[];
    /** Normalized Shopify order number per order, in the same order as `orders`. */
    rowOrderIds: string[];
}

/**
 * CSV → SteadFast pipeline: auto-detect format → prepare rows → map to schema.
 * Shopify exports take the dedup-by-order path; everything else the legacy
 * header+trailing-trim path (see data-processing.ts). Prepared rows carry the
 * normalized order id so the Invoice column can come from either the merchant
 * id (default) or each order's Shopify number. Phone is BD-normalized here AND
 * again at download time (idempotent — NFR-14). Lot is blank; Delivery Type is
 * always "Home" (no UI to vary either yet).
 */
export const processOrdersWithOrderIds = (rawData: string[][], user: UserInfo): ProcessOrdersResult => {
    const header = rawData[0];
    const prepared = header && isShopifyExport(header) ? prepareShopifyOrders(rawData) : prepareLegacyOrders(rawData);
    const invoiceSource = user.invoiceSource ?? DEFAULT_INVOICE_SOURCE;
    const merchantId = user.merchantId;

    const orders = prepared.map((row) => ({
        Invoice: invoiceSource === "shopify_order_id" ? row.orderId : merchantId,
        Name: row.name,
        Address: row.address,
        Phone: normalizePhoneNumber(row.phone),
        Amount: row.amount,
        Note: row.note,
        Lot: "",
        "Delivery Type": "Home",
        "Contact Name": user.name,
        "Contact Phone": user.phone || ""
    }));

    return { orders, rowOrderIds: prepared.map((row) => row.orderId) };
};

export const processOrders = (rawData: string[][], user: UserInfo): SteadFastOrder[] =>
    processOrdersWithOrderIds(rawData, user).orders;
