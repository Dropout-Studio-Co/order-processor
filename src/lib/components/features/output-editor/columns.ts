import type { InvoiceSource } from "#lib/types/index.js";

export type CellColumn =
    | "Name"
    | "Address"
    | "Phone"
    | "Amount"
    | "Note"
    | "Invoice"
    | "Contact Name"
    | "Contact Phone"
    | "Delivery Type"
    | "Lot";

export type ColumnKind = "per-row" | "batch-constant";

export type ColumnInputMode = "text" | "tel" | "decimal";

export interface ColumnDescriptor {
    key: CellColumn;
    kind: ColumnKind;
    inputmode: ColumnInputMode;
    required: boolean;
    // FR-8: when true, EditorCell renders a `<textarea>` that auto-grows on
    // focus. Used for Address + Note; all other columns are single-line.
    multiline: boolean;
}

// Canonical render order in editor-grid when batch columns are visible.
// First 5 = per-row, last 5 = batch-constant.
export const STEADFAST_COLUMNS: readonly ColumnDescriptor[] = [
    { key: "Name", kind: "per-row", inputmode: "text", required: true, multiline: false },
    { key: "Address", kind: "per-row", inputmode: "text", required: true, multiline: true },
    { key: "Phone", kind: "per-row", inputmode: "tel", required: true, multiline: false },
    { key: "Amount", kind: "per-row", inputmode: "decimal", required: true, multiline: false },
    { key: "Note", kind: "per-row", inputmode: "text", required: false, multiline: true },
    { key: "Invoice", kind: "batch-constant", inputmode: "text", required: false, multiline: false },
    { key: "Contact Name", kind: "batch-constant", inputmode: "text", required: false, multiline: false },
    { key: "Contact Phone", kind: "batch-constant", inputmode: "tel", required: false, multiline: false },
    { key: "Delivery Type", kind: "batch-constant", inputmode: "text", required: false, multiline: false },
    { key: "Lot", kind: "batch-constant", inputmode: "text", required: false, multiline: false }
] as const;

export const PER_ROW_COLUMNS: readonly ColumnDescriptor[] = STEADFAST_COLUMNS.filter(
    (column) => column.kind === "per-row"
);

export const BATCH_CONSTANT_COLUMNS: readonly ColumnDescriptor[] = STEADFAST_COLUMNS.filter(
    (column) => column.kind === "batch-constant"
);

// Shopify order-id mode promotes Invoice to a required per-row column (each
// order carries its own Shopify number) and drops it from the batch constants.
const INVOICE_PER_ROW_COLUMN: ColumnDescriptor = {
    key: "Invoice",
    kind: "per-row",
    inputmode: "text",
    required: true,
    multiline: false
};

const SHOPIFY_ORDER_ID_PER_ROW_COLUMNS: readonly ColumnDescriptor[] = [INVOICE_PER_ROW_COLUMN, ...PER_ROW_COLUMNS];

const SHOPIFY_ORDER_ID_BATCH_COLUMNS: readonly ColumnDescriptor[] = BATCH_CONSTANT_COLUMNS.filter(
    (column) => column.key !== "Invoice"
);

/**
 * Columns the editor grid renders. `merchant_id` keeps the exact existing
 * shapes; `shopify_order_id` puts Invoice first and treats it as per-row.
 */
export const getVisibleColumns = (
    invoiceSource: InvoiceSource,
    showBatchColumns: boolean
): readonly ColumnDescriptor[] => {
    if (invoiceSource === "shopify_order_id") {
        return showBatchColumns
            ? [...SHOPIFY_ORDER_ID_PER_ROW_COLUMNS, ...SHOPIFY_ORDER_ID_BATCH_COLUMNS]
            : SHOPIFY_ORDER_ID_PER_ROW_COLUMNS;
    }
    return showBatchColumns ? STEADFAST_COLUMNS : PER_ROW_COLUMNS;
};

/**
 * Columns shown in the batch-defaults strip. Shopify order-id mode omits
 * Invoice — its value is per-row, so a batch default would mislead users and
 * flag every distinct order id as an override.
 */
export const getBatchDefaultColumns = (invoiceSource: InvoiceSource): readonly ColumnDescriptor[] =>
    invoiceSource === "shopify_order_id" ? SHOPIFY_ORDER_ID_BATCH_COLUMNS : BATCH_CONSTANT_COLUMNS;

// Plain object shape (not Map) so $state can wrap it and spread copies are cheap.
// Editor seeds rows from these at mount and on Add-row.
export interface BatchDefaults {
    Invoice: string;
    "Contact Name": string;
    "Contact Phone": string;
    "Delivery Type": string;
    Lot: string;
}
