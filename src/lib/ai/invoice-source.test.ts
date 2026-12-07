import { describe, expect, it } from "vitest";
import { argSchemas } from "./schemas";
import { projectBatchState } from "./context";
import { TOOLS_CATALOG } from "./tools-catalog";
import type { BrandSettingsState, SteadFastOrder } from "#lib/types/index.js";
import type { EditorController } from "./types";

const brand = (overrides: Partial<BrandSettingsState> = {}): BrandSettingsState => ({
    contactName: null,
    contactPhone: null,
    merchantId: null,
    selectedCourier: null,
    invoiceSource: null,
    ...overrides
});

const order = (invoice: string): SteadFastOrder => ({
    Invoice: invoice,
    Name: "Rahim Uddin",
    Address: "House 12, Road 5, Dhaka",
    Phone: "1712345678",
    Amount: "1500.00",
    Note: "",
    Lot: "",
    "Delivery Type": "Home",
    "Contact Name": "Merchant",
    "Contact Phone": "1711111111"
});

const editor = (rows: SteadFastOrder[]): EditorController => ({
    getRows: () => rows,
    getDefaults: () => ({
        Invoice: "",
        "Contact Name": "Merchant",
        "Contact Phone": "1711111111",
        "Delivery Type": "Home",
        Lot: ""
    }),
    getWarnings: () => [],
    getFileName: () => "orders.xlsx",
    snapshot: () => ({
        rows,
        rowIds: rows.map(() => "row-id"),
        defaults: {
            Invoice: "",
            "Contact Name": "Merchant",
            "Contact Phone": "1711111111",
            "Delivery Type": "Home",
            Lot: ""
        }
    }),
    restore: () => undefined,
    applyCellEdits: () => undefined,
    addRows: () => undefined,
    deleteRows: () => undefined,
    setDefaults: () => undefined
});

describe("getRows tool description", () => {
    it("mentions the per-row Invoice column", () => {
        const getRows = TOOLS_CATALOG.find((tool) => tool.name === "getRows");

        expect(getRows?.description).toContain("Invoice/Name/Address/Phone/Note");
    });
});

describe("updateBrandSettings schema", () => {
    it("accepts each invoice source", () => {
        expect(argSchemas.updateBrandSettings.safeParse({ patch: { invoiceSource: "merchant_id" } }).success).toBe(
            true
        );
        expect(argSchemas.updateBrandSettings.safeParse({ patch: { invoiceSource: "shopify_order_id" } }).success).toBe(
            true
        );
    });

    it("rejects an unknown invoice source", () => {
        expect(argSchemas.updateBrandSettings.safeParse({ patch: { invoiceSource: "customer_email" } }).success).toBe(
            false
        );
    });
});

describe("proposeCsvColumnMapping schema", () => {
    const base = {
        nameIndex: 0,
        addressIndexes: [1],
        phoneIndex: 2,
        amountIndex: 3,
        noteIndex: null
    };

    it("accepts an omitted invoiceIndex", () => {
        expect(argSchemas.proposeCsvColumnMapping.safeParse(base).success).toBe(true);
    });

    it("accepts a numeric or null invoiceIndex", () => {
        expect(argSchemas.proposeCsvColumnMapping.safeParse({ ...base, invoiceIndex: 0 }).success).toBe(true);
        expect(argSchemas.proposeCsvColumnMapping.safeParse({ ...base, invoiceIndex: null }).success).toBe(true);
    });

    it("rejects a non-numeric invoiceIndex", () => {
        expect(argSchemas.proposeCsvColumnMapping.safeParse({ ...base, invoiceIndex: "name" }).success).toBe(false);
    });
});

describe("projectBatchState invoice source", () => {
    it("includes the effective invoice source in the brand line", () => {
        const context = projectBatchState(null, brand({ invoiceSource: "shopify_order_id" }));

        expect(context).toContain("invoiceSource=shopify_order_id");
        expect(projectBatchState(null, brand())).toContain("invoiceSource=merchant_id");
    });

    it("adjusts Merchant ID guidance when Shopify order id mode is active", () => {
        const merchantMode = projectBatchState(null, brand({ invoiceSource: "merchant_id" }));
        const shopifyMode = projectBatchState(null, brand({ invoiceSource: "shopify_order_id" }));

        expect(merchantMode).toContain("set a Merchant ID");
        expect(shopifyMode).not.toContain("set a Merchant ID");
        expect(shopifyMode).toContain("Shopify Order ID");
    });

    it("includes per-row Invoice values when Shopify order ids are the invoice source", () => {
        const context = projectBatchState(editor([order("16440")]), brand({ invoiceSource: "shopify_order_id" }));

        expect(context).toContain("16440");
    });

    it("omits the Invoice batch default when per-row invoices are active", () => {
        const shopifyMode = projectBatchState(editor([order("16440")]), brand({ invoiceSource: "shopify_order_id" }));
        const merchantMode = projectBatchState(editor([order("merchant-1")]), brand({ invoiceSource: "merchant_id" }));

        expect(shopifyMode).toContain('Batch defaults: Contact Name="Merchant"');
        expect(shopifyMode).not.toContain("Batch defaults: Invoice=");
        expect(merchantMode).toContain('Batch defaults: Invoice=""');
    });
});
