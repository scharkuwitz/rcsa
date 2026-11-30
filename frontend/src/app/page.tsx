import { redirect } from "next/navigation";
import { getMe } from "@/lib/api";
import { homePathFor } from "@/lib/types";

// proxy.ts sends visitors without a session cookie to /login; signed-in users go to their home.
export default async function Home() {
  redirect(homePathFor((await getMe()).role));
}
