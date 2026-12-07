/**
 * Thin facades over brandSettings for the rest of the app.
 *
 * courierService reads selectedCourier and invoiceSource reads the saved
 * invoice source, resolving to their SteadFast / Merchant ID defaults when
 * nothing has been persisted.
 */

import { Courier, DEFAULT_INVOICE_SOURCE } from "#lib/types/index.js";
import type { InvoiceSource } from "#lib/types/index.js";
import { brandSettings } from "./brand-settings.svelte";

const DEFAULT_COURIER: string = Courier.SteadFast;

export const courierService = {
    get value(): string {
        return brandSettings.value.selectedCourier ?? DEFAULT_COURIER;
    }
};

export const invoiceSource = {
    get value(): InvoiceSource {
        return brandSettings.value.invoiceSource ?? DEFAULT_INVOICE_SOURCE;
    }
};

/** True when the merchant has saved a non-empty merchantId. */
export const hasMerchantId = (): boolean => {
    const id = brandSettings.value.merchantId;
    return id !== null && id.trim().length > 0;
};
