import { mn } from "@/lib/i18n/mn";
import { LoginForm } from "./login-form";

export const metadata = { title: `${mn.login.title} | ${mn.appName}` };

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 p-6">
      <header>
        <h1 className="text-2xl font-semibold">{mn.appName}</h1>
        <p className="text-sm text-neutral-600">{mn.appSubtitle}</p>
      </header>
      <LoginForm />
    </main>
  );
}
