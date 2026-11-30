import { redirect } from "next/navigation";
import { getMe } from "@/lib/api";
import { homePathFor } from "@/lib/types";

// A pure redirect: there is no shell to prerender, so let the route block.
export const instant = false;

// proxy.ts sends visitors without a session cookie to /login; signed-in users go to their home.
export default async function Home() {
  redirect(homePathFor((await getMe()).role));
}
