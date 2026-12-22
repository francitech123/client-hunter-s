import { Outlet } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';

export function AppShell() {
  const { session, signOut } = useAuth();
  return (
    <div className="min-h-screen md:grid md:grid-cols-[240px_1fr]">
      <aside className="flex items-center justify-between bg-ink px-5 py-4 text-white md:flex-col md:items-stretch md:justify-start md:gap-8 md:py-7">
        <div className="font-display text-xl font-extrabold tracking-tight">
          Client<span className="text-accent">Hunter</span>
        </div>
        <nav className="hidden md:block">
          <span className="block rounded-xl bg-white/10 px-3 py-2 text-sm font-medium">Dashboard</span>
        </nav>
        <div className="md:mt-auto md:border-t md:border-white/10 md:pt-4">
          <p className="hidden truncate text-xs text-white/60 md:block">{session?.user.email}</p>
          <button
            onClick={signOut}
            className="rounded-lg bg-white/10 px-3 py-1.5 text-sm font-medium transition hover:bg-white/20 md:mt-2"
          >
            Sign out
          </button>
        </div>
      </aside>
      <main className="p-5 md:p-10">
        <Outlet />
      </main>
    </div>
  );
}
