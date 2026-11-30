import { mn } from "@/lib/i18n/mn";
import { LoginForm } from "./login-form";

export const metadata = { title: `${mn.login.title} | ${mn.appName}` };

// Stand-alone sign-in. When the app runs inside the host application, the host's session
// (a JWT carrying the role and company) replaces this page.
export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-nav p-6">
      <div className="card w-full max-w-sm p-7 shadow-xl">
        <header className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-gradient-to-br from-[#6080d8] to-[#4568bf] text-xl font-bold text-white">
            М
          </div>
          <div>
            <h1 className="text-lg leading-tight font-bold">{mn.brand}</h1>
            <p className="text-xs text-ink-3">{mn.brandSub}</p>
          </div>
        </header>
        <LoginForm />
      </div>
    </main>
  );
}
