import { describe, expect, it } from "vitest";
import {
    isShopifyExport,
    normalizeShopifyOrderId,
    prepareLegacyOrders,
    prepareShopifyOrders,
    prepareShopifySteadFastOrderData,
    prepareSteadFastOrderData
} from "./data-processing";

// Shopify's export column indexes that the pipeline depends on (see warnings #5
// in the project reference): 34 Shipping Name, 36/37/39 address parts, 43 Phone,
// 11 Total, 44 Notes. Rows are padded so the positional mapping is exercised
// exactly as PapaParse hands it over.
const SHOPIFY_WIDTH = 46;

interface ShopifyRowInput {
    order: string;
    name?: string;
    address1?: string;
    address2?: string;
    city?: string;
    phone?: string;
    total?: string;
    note?: string;
}

const shopifyRow = ({
    order,
    name = "Rahim Uddin",
    address1 = "House 12, Road 5",
    address2 = "Mirpur",
    city = "Dhaka",
    phone = "01712345678",
    total = "1500.00",
    note = ""
}: ShopifyRowInput): string[] => {
    const row = Array.from({ length: SHOPIFY_WIDTH }, () => "");
    row[0] = order;
    row[11] = total;
    row[34] = name;
    row[36] = address1;
    row[37] = address2;
    row[39] = city;
    row[43] = phone;
    row[44] = note;
    return row;
};

const shopifyHeader = (): string[] => {
    const header = Array.from({ length: SHOPIFY_WIDTH }, () => "");
    header[0] = "Name";
    header[1] = "Email";
    header[2] = "Financial Status";
    header[34] = "Shipping Name";
    header[35] = "Billing Name";
    return header;
};

const SHOPIFY_HEADER = shopifyHeader();

// Mirrors the shape of a standard 79-column Shopify order export: Name at 0
// and Id at 55.
const SHOPIFY_EXPORT_WIDTH = 79;
const SHOPIFY_ID_INDEX = 55;

interface ExportRowInput extends ShopifyRowInput {
    id?: string;
}

const shopifyExportRow = ({
    order,
    id = "6294976528524",
    name = "Rahim Uddin",
    address1 = "House 12, Road 5",
    address2 = "Mirpur",
    city = "Dhaka",
    phone = "01712345678",
    total = "1500.00",
    note = ""
}: ExportRowInput): string[] => {
    const row = Array.from({ length: SHOPIFY_EXPORT_WIDTH }, () => "");
    row[0] = order;
    row[11] = total;
    row[34] = name;
    row[36] = address1;
    row[37] = address2;
    row[39] = city;
    row[43] = phone;
    row[44] = note;
    row[SHOPIFY_ID_INDEX] = id;
    return row;
};

const shopifyExportHeader = (): string[] => {
    const header = Array.from({ length: SHOPIFY_EXPORT_WIDTH }, () => "");
    header[0] = "Name";
    header[1] = "Email";
    header[2] = "Financial Status";
    header[34] = "Shipping Name";
    header[35] = "Billing Name";
    header[SHOPIFY_ID_INDEX] = "Id";
    return header;
};

describe("isShopifyExport", () => {
    it("accepts the Shopify header set", () => {
        expect(isShopifyExport(["Name", "Email", "Shipping Name", "Billing Name", "Financial Status"])).toBe(true);
        expect(isShopifyExport(["#", "Name", "email", "SHIPPING NAME", "billing name", "financial status"])).toBe(true);
    });

    it("rejects legacy and partial headers", () => {
        expect(isShopifyExport(["Order", "Customer", "Total"])).toBe(false);
        expect(isShopifyExport(["Name", "Email", "Shipping Name"])).toBe(false);
        expect(isShopifyExport([])).toBe(false);
        // Extra columns are allowed; only the fixed set must be present.
        expect(isShopifyExport(["Name", "Email", "Shipping Name", "Billing Name", "Financial Status", "Tags"])).toBe(
            true
        );
    });
});

describe("prepareShopifySteadFastOrderData", () => {
    it("maps Shopify column indexes to [Name, Address, Phone, Amount, Note]", () => {
        const rows = prepareShopifySteadFastOrderData([
            SHOPIFY_HEADER,
            shopifyRow({ order: "#1001", note: "Call before delivery" })
        ]);

        expect(rows).toEqual([
            ["Rahim Uddin", "House 12, Road 5, Mirpur, Dhaka", "01712345678", "1500.00", "Call before delivery"]
        ]);
    });

    it("collapses repeated line items into one row per order", () => {
        const rows = prepareShopifySteadFastOrderData([
            SHOPIFY_HEADER,
            shopifyRow({ order: "#1001" }),
            shopifyRow({ order: "#1001", total: "1500.00" }),
            shopifyRow({ order: "#1001", total: "1500.00" }),
            shopifyRow({ order: "#1002", name: "Karim Ahmed" })
        ]);

        expect(rows).toHaveLength(2);
        expect(rows.map((row) => row[0])).toEqual(["Rahim Uddin", "Karim Ahmed"]);
    });

    it("keeps the first line item's values and the original order", () => {
        const rows = prepareShopifySteadFastOrderData([
            SHOPIFY_HEADER,
            shopifyRow({ order: "#1002", name: "First Seen" }),
            shopifyRow({ order: "#1001", name: "Other Order" }),
            shopifyRow({ order: "#1002", name: "Later Line Item" })
        ]);

        expect(rows.map((row) => row[0])).toEqual(["First Seen", "Other Order"]);
    });

    it("joins address parts, trimming each and skipping blanks", () => {
        const withBlank = prepareShopifySteadFastOrderData([
            SHOPIFY_HEADER,
            shopifyRow({ order: "#1001", address1: "  House 12 ", address2: "", city: "  Dhaka  " })
        ]);
        const allBlank = prepareShopifySteadFastOrderData([
            SHOPIFY_HEADER,
            shopifyRow({ order: "#1001", address1: "", address2: "", city: "" })
        ]);

        expect(withBlank[0]?.[1]).toBe("House 12, Dhaka");
        expect(allBlank[0]?.[1]).toBe("");
    });

    it("skips rows without a #-prefixed order number or without a shipping name", () => {
        const rows = prepareShopifySteadFastOrderData([
            SHOPIFY_HEADER,
            shopifyRow({ order: "1001" }), // no leading #
            shopifyRow({ order: "#1002", name: "" }), // no recipient
            shopifyRow({ order: "#1003", name: "Kept" })
        ]);

        expect(rows).toHaveLength(1);
        expect(rows[0]?.[0]).toBe("Kept");
    });

    it("returns nothing for a header-only file", () => {
        expect(prepareShopifySteadFastOrderData([SHOPIFY_HEADER])).toEqual([]);
        expect(prepareShopifySteadFastOrderData([])).toEqual([]);
    });

    it("preserves unicode names and notes", () => {
        const rows = prepareShopifySteadFastOrderData([
            SHOPIFY_HEADER,
            shopifyRow({ order: "#1001", name: "মোহাম্মদ আলী", note: "দুপুরে ডেলিভারি" })
        ]);

        expect(rows[0]?.[0]).toBe("মোহাম্মদ আলী");
        expect(rows[0]?.[4]).toBe("দুপুরে ডেলিভারি");
    });
});

describe("normalizeShopifyOrderId", () => {
    it("strips the leading hash and whitespace from Shopify order names", () => {
        expect(normalizeShopifyOrderId("#16440")).toBe("16440");
        expect(normalizeShopifyOrderId("  #16440  ")).toBe("16440");
        expect(normalizeShopifyOrderId("###   16440")).toBe("16440");
    });

    it("preserves custom store prefixes and suffixes", () => {
        expect(normalizeShopifyOrderId("#ORD-1001")).toBe("ORD-1001");
        expect(normalizeShopifyOrderId("#16440-BD")).toBe("16440-BD");
    });

    it("falls back to the Id column when the name strips to empty", () => {
        expect(normalizeShopifyOrderId("#", "6294976528524")).toBe("6294976528524");
        expect(normalizeShopifyOrderId("   ", "6294976528524")).toBe("6294976528524");
        expect(normalizeShopifyOrderId("", "")).toBe("");
    });

    it("neutralizes leading spreadsheet formula triggers", () => {
        expect(normalizeShopifyOrderId("#=CMD|' /C calc'!A0")).toBe("CMD|' /C calc'!A0");
        expect(normalizeShopifyOrderId("#+1+1")).toBe("1+1");
        expect(normalizeShopifyOrderId("#-2")).toBe("2");
        expect(normalizeShopifyOrderId("#@SUM")).toBe("SUM");
    });

    it("strips whitespace-separated formula triggers", () => {
        expect(normalizeShopifyOrderId("#= =CMD|' /C calc'!A0")).toBe("CMD|' /C calc'!A0");
        expect(normalizeShopifyOrderId("#+ -1+1")).toBe("1+1");
        expect(normalizeShopifyOrderId("#=\u00a0=HYPERLINK('http://example.com')")).toBe(
            "HYPERLINK('http://example.com')"
        );
        expect(normalizeShopifyOrderId("#", " = =1+1")).toBe("1+1");
    });

    it("strips ASCII control characters", () => {
        expect(normalizeShopifyOrderId("#16\u000040")).toBe("1640");
        expect(normalizeShopifyOrderId("#16\u007f440")).toBe("16440");
    });

    it("caps the order id at 120 characters", () => {
        const result = normalizeShopifyOrderId(`#${"9".repeat(130)}`);
        expect(result).toHaveLength(120);
        expect(result).toBe("9".repeat(120));
    });

    it("returns an empty string when both sources are empty", () => {
        expect(normalizeShopifyOrderId("")).toBe("");
        expect(normalizeShopifyOrderId("#")).toBe("");
    });
});

describe("prepareShopifyOrders", () => {
    it("extracts order ids and the full mapped row from the 79-column export shape", () => {
        const rows = prepareShopifyOrders([
            shopifyExportHeader(),
            shopifyExportRow({ order: "#16440", note: "Call before delivery" })
        ]);

        expect(rows).toEqual([
            {
                orderId: "16440",
                name: "Rahim Uddin",
                address: "House 12, Road 5, Mirpur, Dhaka",
                phone: "01712345678",
                amount: "1500.00",
                note: "Call before delivery"
            }
        ]);
    });

    it("uses the Id column only when Name normalizes to empty", () => {
        const rows = prepareShopifyOrders([
            shopifyExportHeader(),
            shopifyExportRow({ order: "#", id: "6294976528524" }),
            shopifyExportRow({ order: "#16441", id: "999" })
        ]);

        expect(rows.map((row) => row.orderId)).toEqual(["6294976528524", "16441"]);
    });

    it("deduplicates multi-line-item orders by the trimmed order key, first line wins", () => {
        const rows = prepareShopifyOrders([
            shopifyExportHeader(),
            shopifyExportRow({ order: "#16440", name: "First Seen" }),
            shopifyExportRow({ order: "  #16440  ", name: "Later Line Item" }),
            shopifyExportRow({ order: "#16441", name: "Other Order" })
        ]);

        expect(rows).toHaveLength(2);
        expect(rows.map((row) => row.name)).toEqual(["First Seen", "Other Order"]);
    });

    it("keeps rows whose order name has leading whitespace", () => {
        const rows = prepareShopifyOrders([shopifyExportHeader(), shopifyExportRow({ order: "   #16440" })]);

        expect(rows).toHaveLength(1);
        expect(rows[0]?.orderId).toBe("16440");
    });

    it("still skips rows without a #-prefixed order or a shipping name", () => {
        const rows = prepareShopifyOrders([
            shopifyExportHeader(),
            shopifyExportRow({ order: "16440" }),
            shopifyExportRow({ order: "#16441", name: "" })
        ]);

        expect(rows).toEqual([]);
    });
});

describe("prepareLegacyOrders", () => {
    it("normalizes the first column into an order id", () => {
        const rows = prepareLegacyOrders([
            shopifyRow({ order: "Order" }),
            shopifyRow({ order: "#ORD-1001" }),
            shopifyRow({ order: "Total" })
        ]);

        expect(rows).toHaveLength(1);
        expect(rows[0]?.orderId).toBe("ORD-1001");
    });
});

describe("prepareSteadFastOrderData (legacy)", () => {
    const legacyRow = (order: string, amount = "1500") => shopifyRow({ order, total: amount });

    it("drops the header row and the trailing totals row", () => {
        const rows = prepareSteadFastOrderData([legacyRow("Order"), legacyRow("#1001"), legacyRow("Total: 1500")]);

        expect(rows).toHaveLength(1);
        expect(rows[0]?.[3]).toBe("1500");
    });

    it("dedups by the first column", () => {
        const rows = prepareSteadFastOrderData([
            legacyRow("Order"),
            legacyRow("#1001", "100"),
            legacyRow("#1001", "100"),
            legacyRow("#1002", "200"),
            legacyRow("Total")
        ]);

        expect(rows).toHaveLength(2);
        expect(rows.map((row) => row[3])).toEqual(["100", "200"]);
    });

    it("skips rows with an empty first column", () => {
        const rows = prepareSteadFastOrderData([
            legacyRow("Order"),
            legacyRow(""),
            legacyRow("#1001"),
            legacyRow("Total")
        ]);

        expect(rows.map((row) => row[3])).toEqual(["1500"]);
    });

    it("returns nothing when there is no room for a header and a data row", () => {
        expect(prepareSteadFastOrderData([])).toEqual([]);
        expect(prepareSteadFastOrderData([legacyRow("Order")])).toEqual([]);
        expect(prepareSteadFastOrderData([legacyRow("Order"), legacyRow("#1001")])).toEqual([]);
    });

    it("applies the same column mapping as the Shopify path", () => {
        const rows = prepareSteadFastOrderData([
            legacyRow("Order"),
            shopifyRow({ order: "#1001", address1: "Road 1", address2: "Block B", city: "Chattogram" }),
            legacyRow("Total")
        ]);

        expect(rows[0]).toEqual(["Rahim Uddin", "Road 1, Block B, Chattogram", "01712345678", "1500.00", ""]);
    });
});
