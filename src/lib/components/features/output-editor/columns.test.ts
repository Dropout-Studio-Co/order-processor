import { describe, expect, it } from "vitest";
import {
    BATCH_CONSTANT_COLUMNS,
    getBatchDefaultColumns,
    getVisibleColumns,
    PER_ROW_COLUMNS,
    STEADFAST_COLUMNS
} from "./columns";

const keys = (columns: readonly { key: string }[]) => columns.map((column) => column.key);

describe("getVisibleColumns", () => {
    it("preserves the existing per-row columns in merchant id mode", () => {
        expect(getVisibleColumns("merchant_id", false)).toBe(PER_ROW_COLUMNS);
        expect(getVisibleColumns("merchant_id", true)).toBe(STEADFAST_COLUMNS);
    });

    it("places Invoice first as a required per-row column in Shopify order id mode", () => {
        const visible = getVisibleColumns("shopify_order_id", false);

        expect(keys(visible)).toEqual(["Invoice", "Name", "Address", "Phone", "Amount", "Note"]);
        expect(visible[0]).toMatchObject({ key: "Invoice", kind: "per-row", required: true });
    });

    it("expands with the remaining batch columns but never duplicates Invoice", () => {
        const visible = getVisibleColumns("shopify_order_id", true);

        expect(keys(visible)).toEqual([
            "Invoice",
            "Name",
            "Address",
            "Phone",
            "Amount",
            "Note",
            "Contact Name",
            "Contact Phone",
            "Delivery Type",
            "Lot"
        ]);
        expect(keys(visible).filter((key) => key === "Invoice")).toHaveLength(1);
    });
});

describe("getBatchDefaultColumns", () => {
    it("returns all five batch constants in merchant id mode", () => {
        expect(getBatchDefaultColumns("merchant_id")).toBe(BATCH_CONSTANT_COLUMNS);
        expect(keys(getBatchDefaultColumns("merchant_id"))).toEqual([
            "Invoice",
            "Contact Name",
            "Contact Phone",
            "Delivery Type",
            "Lot"
        ]);
    });

    it("omits Invoice in Shopify order id mode", () => {
        const columns = getBatchDefaultColumns("shopify_order_id");

        expect(keys(columns)).toEqual(["Contact Name", "Contact Phone", "Delivery Type", "Lot"]);
        expect(columns).toHaveLength(4);
    });
});
