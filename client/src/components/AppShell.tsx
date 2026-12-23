import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import { SettingsProvider, useSettings } from '../features/settings/SettingsContext';

function Shell() {
  const { session, signOut } = useAuth();
  const { settings } = useSettings();
  return (
    <div className="min-h-screen md:grid md:grid-cols-[240px_1fr]">
      <aside className="flex flex-wrap items-center justify-between gap-3 bg-ink px-5 py-4 text-white md:flex-col md:flex-nowrap md:items-stretch md:justify-start md:gap-8 md:py-7">
        <div className="font-display text-xl font-extrabold tracking-tight">
          Client<span className="text-accent">Hunter</span>
        </div>
        <nav className="flex gap-1 overflow-x-auto md:flex-col">
          {[['/', 'Dashboard'], ['/businesses', 'Businesses'], ['/leads', 'Leads'], ['/discover', 'Discover'], ['/campaigns', 'Campaigns'], ['/messages', 'Messages'], ['/analytics', 'Analytics'], ['/settings', 'Settings']].map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'}
              className={({ isActive }) => `whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition ${isActive ? 'bg-white/15' : 'text-white/70 hover:bg-white/10'}`}>
              {label}
            </NavLink>
          ))}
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
        {settings?.emergency_stop && (
          <div role="alert" className="mb-6 rounded-2xl bg-red-600 px-4 py-3 text-sm font-semibold text-white">
            Emergency stop is ON. All sending is blocked. <NavLink to="/settings" className="underline">Open settings to resume</NavLink>
          </div>
        )}
        <Outlet />
      </main>
    </div>
  );
}

export function AppShell() {
  return (
    <SettingsProvider>
      <Shell />
    </SettingsProvider>
  );
}
