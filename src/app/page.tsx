import { redirect } from "next/navigation";

// proxy.ts sends signed-in users to their home page; this is the fallback for everyone else.
export default function Home() {
  redirect("/login");
}
