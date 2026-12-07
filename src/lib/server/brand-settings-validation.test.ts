import { describe, expect, it } from "vitest";
import { isInvoiceSource } from "#lib/types/index.js";
import { parseBrandSettingsPatch } from "./brand-settings-validation";

describe("isInvoiceSource", () => {
    it("accepts the allowed invoice sources", () => {
        expect(isInvoiceSource("merchant_id")).toBe(true);
        expect(isInvoiceSource("shopify_order_id")).toBe(true);
    });

    it("rejects unknown strings", () => {
        expect(isInvoiceSource("customer_email")).toBe(false);
        expect(isInvoiceSource("")).toBe(false);
        expect(isInvoiceSource("MERCHANT_ID")).toBe(false);
    });

    it("rejects non-string values", () => {
        expect(isInvoiceSource(1)).toBe(false);
        expect(isInvoiceSource({ invoiceSource: "merchant_id" })).toBe(false);
        expect(isInvoiceSource(["merchant_id"])).toBe(false);
        expect(isInvoiceSource(null)).toBe(false);
        expect(isInvoiceSource(undefined)).toBe(false);
    });
});

describe("parseBrandSettingsPatch", () => {
    it("returns static errors that never echo untrusted input", () => {
        expect(parseBrandSettingsPatch({ secretToken: "abc" }, null)).toEqual({
            ok: false,
            error: "Unknown field"
        });
        expect(parseBrandSettingsPatch({ invoiceSource: "customer_email" }, null)).toEqual({
            ok: false,
            error: "Unknown invoice source"
        });
        expect(parseBrandSettingsPatch({ selectedCourier: "Pathao" }, null)).toEqual({
            ok: false,
            error: "Unknown courier"
        });
        expect(parseBrandSettingsPatch({ merchantId: 123 }, null)).toEqual({
            ok: false,
            error: "Field must be a string"
        });
        expect(parseBrandSettingsPatch({ merchantId: "9".repeat(121) }, null)).toEqual({
            ok: false,
            error: "Field is too long"
        });
    });

    it("accepts each allowed invoice source", () => {
        expect(parseBrandSettingsPatch({ invoiceSource: "merchant_id" }, null)).toEqual({
            ok: true,
            patch: { invoiceSource: "merchant_id" }
        });
        expect(parseBrandSettingsPatch({ invoiceSource: "shopify_order_id" }, null)).toEqual({
            ok: true,
            patch: { invoiceSource: "shopify_order_id" }
        });
    });

    it("rejects an unknown invoice source", () => {
        const result = parseBrandSettingsPatch({ invoiceSource: "customer_email" }, null);
        expect(result.ok).toBe(false);
    });

    it("rejects unknown keys", () => {
        const result = parseBrandSettingsPatch({ secretToken: "abc" }, null);
        expect(result.ok).toBe(false);
    });

    it("rejects non-string values", () => {
        expect(parseBrandSettingsPatch({ merchantId: 123 }, null).ok).toBe(false);
        expect(parseBrandSettingsPatch({ invoiceSource: null }, null).ok).toBe(false);
        expect(parseBrandSettingsPatch({ contactName: ["Acme"] }, null).ok).toBe(false);
    });

    it("rejects non-object bodies", () => {
        expect(parseBrandSettingsPatch(null, null).ok).toBe(false);
        expect(parseBrandSettingsPatch("body", null).ok).toBe(false);
        expect(parseBrandSettingsPatch([], null).ok).toBe(false);
    });

    it("caps text field lengths", () => {
        expect(parseBrandSettingsPatch({ contactName: "a".repeat(201) }, null).ok).toBe(false);
        expect(parseBrandSettingsPatch({ contactPhone: "1".repeat(61) }, null).ok).toBe(false);
        expect(parseBrandSettingsPatch({ merchantId: "9".repeat(121) }, null).ok).toBe(false);
        expect(parseBrandSettingsPatch({ contactName: "a".repeat(200) }, null).ok).toBe(true);
    });

    it("rejects unknown couriers", () => {
        expect(parseBrandSettingsPatch({ selectedCourier: "Pathao" }, null).ok).toBe(false);
        expect(parseBrandSettingsPatch({ selectedCourier: "SteadFast" }, null).ok).toBe(true);
    });

    it("rejects an empty merchant id when the effective source is merchant_id", () => {
        expect(parseBrandSettingsPatch({ merchantId: "" }, null).ok).toBe(false);
        expect(parseBrandSettingsPatch({ merchantId: "   " }, null).ok).toBe(false);
        expect(parseBrandSettingsPatch({ merchantId: "" }, "merchant_id").ok).toBe(false);
        expect(parseBrandSettingsPatch({ merchantId: "", invoiceSource: "merchant_id" }, "shopify_order_id").ok).toBe(
            false
        );
    });

    it("allows an empty merchant id when the effective source is shopify_order_id", () => {
        expect(parseBrandSettingsPatch({ merchantId: "" }, "shopify_order_id")).toEqual({
            ok: true,
            patch: { merchantId: "" }
        });
        expect(parseBrandSettingsPatch({ merchantId: "", invoiceSource: "shopify_order_id" }, null)).toEqual({
            ok: true,
            patch: { merchantId: "", invoiceSource: "shopify_order_id" }
        });
    });

    it("accepts an empty body as a no-op", () => {
        expect(parseBrandSettingsPatch({}, "shopify_order_id")).toEqual({ ok: true, patch: {} });
    });
});
