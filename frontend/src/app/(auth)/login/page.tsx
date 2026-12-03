import Image from "next/image";
import logo from "@/app/logo_blue.png";
import { mn } from "@/lib/i18n/mn";
import { LoginForm } from "./login-form";

export const metadata = { title: `${mn.login.title} | ${mn.appName}` };

// Stand-alone sign-in. When the app runs inside the host application, the host's session
// (a JWT carrying the role and company) replaces this page.
export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[radial-gradient(ellipse_at_top,var(--color-pri-soft),var(--color-bg)_60%)] p-6">
      <div className="card w-full max-w-sm p-8 shadow-[0_12px_40px_rgb(58_69_153/0.12)]">
        <header className="mb-7 flex flex-col items-center gap-3 text-center">
          <Image src={logo} alt={mn.brand} priority unoptimized className="h-auto w-[200px]" />
          <div className="h-px w-10 bg-gold" aria-hidden />
          <h1 className="text-[15px] font-semibold text-ink-2">{mn.brandSub}</h1>
        </header>
        <LoginForm />
      </div>
    </main>
  );
}
