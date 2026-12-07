/**
 * Closure-based runes store (project pattern; NOT a Svelte `writable()`). The
 * exported `brandSettings` is a module singleton.
 *
 * HYDRATION: `+page.svelte` calls `hydrate()` synchronously via `untrack()`
 * during its own setup so children read canonical server values on first mount.
 * Do NOT move hydration into an `$effect` — that reintroduces the mount race
 * fixed in commit 6d9d68b (children would briefly see EMPTY).
 *
 * Each field owns an independent SaveState + retry budget so a slow/failing
 * field never blocks another; the aggregate `saveState`/`saveError` getters
 * roll them up for the beforeunload guard.
 */
import type { BrandSettingsState, BrandSettingsPatch, SaveState } from "#lib/types/index.js";
import { Courier, isInvoiceSource } from "#lib/types/index.js";
import { api, debounceSync } from "#lib/api/client.js";
import { readLocal, writeLocal, clearLocal } from "#lib/persistence/local.js";

const EMPTY: BrandSettingsState = {
    contactName: null,
    contactPhone: null,
    merchantId: null,
    selectedCourier: null,
    invoiceSource: null
};

// Versioned localStorage key holding the logged-out user's settings.
const GUEST_KEY = "order-processor:guest:v1";

type FieldKey = keyof BrandSettingsState;

const TEXT_DEBOUNCE_MS = 500;
// Selector toggles should feel immediate; text inputs need a longer idle window.
const TOGGLE_DEBOUNCE_MS = 150;
const DISCRETE_FIELDS = new Set<FieldKey>(["invoiceSource", "selectedCourier"]);
const SAVED_LINGER_MS = 2000;
const RETRY_DELAYS_MS = [1000, 2000, 4000] as const;
const ALLOWED_COURIERS = new Set<string>(Object.values(Courier));

// Retry budget is per-call; one field's failure never blocks another.
// Delays: 1s, 2s, 4s — up to 4 attempts total. The payload is built at send
// time and an `isStale` guard aborts before every attempt (and after every
// backoff) so a superseded toggle can never retry an old value over a newer one.
const persistWithRetry = async (getPatch: () => BrandSettingsPatch, isStale: () => boolean): Promise<void> => {
    let lastError: unknown;
    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
        if (isStale()) return;
        try {
            await api.patch<void>("/api/brand-settings", getPatch());
            return;
        } catch (err) {
            lastError = err;
            const delay = RETRY_DELAYS_MS[attempt];
            if (delay === undefined) break;
            await new Promise((resolve) => setTimeout(resolve, delay));
            if (isStale()) return;
        }
    }
    if (isStale()) return;
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
};

/** Narrow a reactive field value into a PATCH body (nulls are never sent). */
const toPatch = (field: FieldKey, current: BrandSettingsState[FieldKey]): BrandSettingsPatch => {
    switch (field) {
        case "contactName":
            return typeof current === "string" ? { contactName: current } : {};
        case "contactPhone":
            return typeof current === "string" ? { contactPhone: current } : {};
        case "merchantId":
            return typeof current === "string" ? { merchantId: current } : {};
        case "selectedCourier":
            return typeof current === "string" ? { selectedCourier: current } : {};
        case "invoiceSource":
            return isInvoiceSource(current) ? { invoiceSource: current } : {};
    }
};

const createBrandSettingsStore = () => {
    let value = $state<BrandSettingsState>({ ...EMPTY });
    // Set once at hydration. Authed → settings PATCH to D1 (cross-device).
    // Guest → settings persist to localStorage on this device only.
    let authed = false;
    // Per-field SaveState so each input renders independently — no cross-field bleed.
    let fieldStates = $state<Partial<Record<FieldKey, SaveState>>>({});
    let fieldErrors = $state<Partial<Record<FieldKey, string>>>({});
    // Non-reactive (plain object): timers are bookkeeping, no UI reads them.
    const fieldTimers: Partial<Record<FieldKey, ReturnType<typeof setTimeout>>> = {};
    // Monotonic per-field generation: a stale PATCH resolution/error from an
    // older toggle must never overwrite the newer toggle's SaveState.
    const fieldGenerations: Partial<Record<FieldKey, number>> = {};

    const setSavedTransient = (field: FieldKey) => {
        fieldStates[field] = "saved";
        delete fieldErrors[field];
        const existing = fieldTimers[field];
        if (existing) clearTimeout(existing);
        fieldTimers[field] = setTimeout(() => {
            if (fieldStates[field] === "saved") fieldStates[field] = "idle";
            delete fieldTimers[field];
        }, SAVED_LINGER_MS);
    };

    const onState = (field: FieldKey) => (next: SaveState, err?: Error) => {
        if (next === "saving") {
            fieldStates[field] = "saving";
            delete fieldErrors[field];
        } else if (next === "saved") {
            setSavedTransient(field);
        } else if (next === "error") {
            fieldStates[field] = "error";
            fieldErrors[field] = err?.message ?? "Save failed";
        }
    };

    const hydrate = (initial: BrandSettingsState, opts?: { authed?: boolean }) => {
        value = { ...initial };
        authed = opts?.authed ?? false;
        fieldStates = {};
        fieldErrors = {};
        for (const key of Object.keys(fieldTimers) as FieldKey[]) {
            const t = fieldTimers[key];
            if (t) clearTimeout(t);
            delete fieldTimers[key];
        }
        for (const key of Object.keys(fieldGenerations) as FieldKey[]) delete fieldGenerations[key];
    };

    // Browser-only: re-seed the guest store from localStorage after mount (SSR
    // can't read it). Called from +page.svelte's onMount when there's no session.
    // Additive over the empty server state — does not re-run server hydration, so
    // the single-untrack-site invariant for authed data stays intact.
    const loadGuest = () => {
        const guest = readLocal<BrandSettingsState>(GUEST_KEY);
        if (typeof guest === "object" && guest !== null && !Array.isArray(guest)) {
            value = {
                ...EMPTY,
                contactName: typeof guest.contactName === "string" ? guest.contactName : null,
                contactPhone: typeof guest.contactPhone === "string" ? guest.contactPhone : null,
                merchantId: typeof guest.merchantId === "string" ? guest.merchantId : null,
                selectedCourier:
                    typeof guest.selectedCourier === "string" && ALLOWED_COURIERS.has(guest.selectedCourier)
                        ? guest.selectedCourier
                        : null,
                invoiceSource: isInvoiceSource(guest.invoiceSource) ? guest.invoiceSource : null
            };
        }
    };

    // Browser-only: on first authed load, fold any guest settings into the empty
    // account, then drop the guest key so it never re-imports. Existing account
    // settings are never clobbered (import targets an empty account only).
    const migrateGuestToServer = async () => {
        const guest = readLocal<BrandSettingsState>(GUEST_KEY);
        if (typeof guest !== "object" || guest === null || Array.isArray(guest)) {
            clearLocal(GUEST_KEY);
            return;
        }
        const accountEmpty =
            value.contactName === null &&
            value.contactPhone === null &&
            value.merchantId === null &&
            value.selectedCourier === null &&
            value.invoiceSource === null;
        if (accountEmpty) {
            const patch: BrandSettingsPatch = {};
            // Validate every field before importing: corrupted localStorage must
            // never produce a PATCH the server rejects forever.
            if (typeof guest.contactName === "string" && guest.contactName.length <= 200 && guest.contactName) {
                patch.contactName = guest.contactName;
            }
            if (typeof guest.contactPhone === "string" && guest.contactPhone.length <= 60 && guest.contactPhone) {
                patch.contactPhone = guest.contactPhone;
            }
            if (
                typeof guest.merchantId === "string" &&
                guest.merchantId.trim().length > 0 &&
                guest.merchantId.length <= 120
            ) {
                patch.merchantId = guest.merchantId;
            }
            if (typeof guest.selectedCourier === "string" && ALLOWED_COURIERS.has(guest.selectedCourier)) {
                patch.selectedCourier = guest.selectedCourier;
            }
            if (isInvoiceSource(guest.invoiceSource)) patch.invoiceSource = guest.invoiceSource;
            if (Object.keys(patch).length > 0) {
                try {
                    await api.patch<void>("/api/brand-settings", patch);
                    value = { ...value, ...patch };
                } catch (err) {
                    console.error("[migrate] brand-settings", err);
                    return; // keep guest data so the next load can retry
                }
            }
        }
        clearLocal(GUEST_KEY);
    };

    const updateField = <K extends FieldKey>(field: K, next: BrandSettingsState[K]) => {
        value = { ...value, [field]: next };

        // Merchant ID is optional in Shopify order-id mode — clear any stale
        // "Merchant ID is required" server error on the switch. Kept here (not
        // in the toggle UI) so the Copilot executor clears it too.
        if (field === "invoiceSource" && next === "shopify_order_id") dismissError("merchantId");

        const generation = (fieldGenerations[field] ?? 0) + 1;
        fieldGenerations[field] = generation;

        // Same debounce + per-field SaveState pipeline either way; only the sink
        // differs — D1 PATCH when authed, localStorage when guest. Read the latest
        // value at send time so a collapsed toggle sequence persists its endpoint.
        const isStale = () => (fieldGenerations[field] ?? 0) !== generation;
        const persist = authed
            ? () => persistWithRetry(() => toPatch(field, value[field]), isStale)
            : async () => {
                  if (isStale()) return;
                  writeLocal(GUEST_KEY, value);
              };
        const delay = DISCRETE_FIELDS.has(field) ? TOGGLE_DEBOUNCE_MS : TEXT_DEBOUNCE_MS;

        debounceSync(`brand:${field}`, delay, persist, {
            onState: (state, err) => {
                if ((fieldGenerations[field] ?? 0) !== generation) return;
                onState(field)(state, err);
            }
        });
    };

    const dismissError = (field: FieldKey) => {
        if (fieldStates[field] === "error") fieldStates[field] = "idle";
        delete fieldErrors[field];
    };

    const fieldState = (field: FieldKey): SaveState => fieldStates[field] ?? "idle";
    const fieldError = (field: FieldKey): string | null => fieldErrors[field] ?? null;

    return {
        get value() {
            return value;
        },
        // Aggregate roll-up used by the beforeunload guard.
        // Precedence: saving > error > saved > idle.
        get saveState(): SaveState {
            const states = Object.values(fieldStates);
            if (states.includes("saving")) return "saving";
            if (states.includes("error")) return "error";
            if (states.includes("saved")) return "saved";
            return "idle";
        },
        get saveError(): string | null {
            for (const err of Object.values(fieldErrors)) if (err) return err;
            return null;
        },
        fieldState,
        fieldError,
        hydrate,
        loadGuest,
        migrateGuestToServer,
        updateField,
        dismissError
    };
};

export const brandSettings = createBrandSettingsStore();
