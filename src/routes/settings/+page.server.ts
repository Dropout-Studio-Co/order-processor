import { redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

// Settings is auth-only: passkeys are managed per signed-in account.
export const load: PageServerLoad = async ({ locals, request }) => {
    if (!locals.user) {
        redirect(303, "/login");
    }
    const platformHint =
        request.headers.get("sec-ch-ua-platform")?.replace(/^"|"$/g, "") || request.headers.get("user-agent") || "";
    return { platformHint };
};
