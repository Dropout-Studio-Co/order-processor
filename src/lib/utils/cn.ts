import { twMergeConfig } from "#lib/ds/utils.js";
import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// twMerge is taught the Dropout custom utility scale exactly once, in the DS
// (`#lib/ds/utils.js` → `twMergeConfig`), which tracks the DS 4.0.0 brand layer
// `@theme inline` map in `ds/styles/brand.css`: the full --text-* size scale
// (through `hero`), leading-*, radius-*, container-*, duration-* and ease-*.
// Reusing that config instead of duplicating the class list keeps a custom text-*
// SIZE and a text-* COLOR in separate groups, so a mixed class list no longer
// collapses into one group and drops the loser (the white-on-white button bug).
const twMerge = extendTailwindMerge(twMergeConfig);

export const cn = (...inputs: ClassValue[]): string => {
    return twMerge(clsx(inputs));
};
