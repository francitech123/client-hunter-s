import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Static checks that guard the security rules in the project brief.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    if (['node_modules', 'dist', '.git'].includes(f)) return [];
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const read = (p: string) => readFileSync(p, 'utf8');

describe('database security', () => {
  const sql = walk(path.join(root, 'supabase/migrations')).map(read).join('\n');
  const tables = [...sql.matchAll(/create table (?:if not exists )?public\.(\w+)/g)].map((m) => m[1]!);

  it('finds the expected tables', () => {
    expect(tables).toEqual(expect.arrayContaining(['businesses', 'contacts', 'leads', 'messages', 'suppressions', 'user_settings', 'activity_logs']));
  });
  it('enables Row Level Security on every table', () => {
    for (const t of tables) {
      const explicit = new RegExp(`alter table public\\.${t} enable row level security`).test(sql);
      const inLoop = new RegExp(`'${t}'`).test(sql) && /enable row level security/.test(sql);
      expect(explicit || inLoop, `RLS missing for ${t}`).toBe(true);
    }
  });
  it('keeps the audit log append-only for users', () => {
    expect(sql).not.toMatch(/on public\.activity_logs for (all|update|delete)/);
  });
  it('restricts the public opt-out function to the token holder', () => {
    expect(sql).toMatch(/revoke all on function public\.opt_out_by_token/);
    expect(sql).toMatch(/security definer set search_path = public/);
  });
});

describe('secrets', () => {
  it('never references the service-role key in client code', () => {
    for (const f of walk(path.join(root, 'client/src'))) expect(read(f), f).not.toMatch(/service_role|SERVICE_ROLE|sb_secret/i);
  });
  it('only reads the service-role key in server config', () => {
    const users = walk(path.join(root, 'server/src')).filter((f) => !f.includes('__tests__') && /env\.SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SERVICE_ROLE_KEY: z|process\.env\.SUPABASE_SERVICE_ROLE_KEY/.test(read(f)));
    expect(users.map((f) => path.basename(f)).sort()).toEqual(['env.ts', 'supabase.ts']);
  });
  it('git-ignores env files but keeps the examples', () => {
    const ignore = read(path.join(root, '.gitignore'));
    expect(ignore).toMatch(/^\.env$/m);
    expect(ignore).toMatch(/^!\.env\.example$/m);
  });
  it('commits no real-looking keys', () => {
    for (const f of walk(root).filter((p) => /\.(ts|tsx|json|yaml|yml|md|sql)$/.test(p) && !p.includes('__tests__'))) {
      expect(read(f), f).not.toMatch(/sb_secret_[A-Za-z0-9]{10,}|eyJhbGciOi[A-Za-z0-9_-]{30,}/);
    }
  });
});

describe('sending discipline', () => {
  it('has exactly one code path that sends email', () => {
    const callers = walk(path.join(root, 'server/src')).filter((f) => !f.includes('__tests__') && /\bsendEmail\(/.test(read(f)));
    expect(callers.map((f) => path.basename(f)).sort()).toEqual(['index.ts', 'messageService.ts']); // definition + deliverEmail
  });
});
