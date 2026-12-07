import type { InvoiceSource } from "./brand-settings";

export interface UserInfo {
    name: string;
    phone: string;
    merchantId: string;
    invoiceSource?: InvoiceSource | undefined;
}

export interface CurrentUser {
    name: string;
    email: string;
}
