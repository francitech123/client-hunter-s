import type { SupabaseClient } from '@supabase/supabase-js';
import type { BusinessInput } from '@clienthunter/shared';
import { check, chunks } from './db.js';
import { dedupeKey } from './dedupe.js';

export interface ImportItem {
  business: BusinessInput;
  contact?: { name?: string; email?: string; phone?: string; source_url?: string };
}

/** Inserts new businesses (and their public contact, if any) while skipping duplicates. */
export async function importBusinesses(
  db: SupabaseClient, userId: string, items: ImportItem[], source: string,
): Promise<{ inserted: number; duplicates: number; insertedIds: string[] }> {
  const keyed = items.map((item) => ({ item, key: dedupeKey(item.business) }));

  const existing = new Set<string>();
  for (const group of chunks([...new Set(keyed.map((k) => k.key))], 80)) {
    const { data, error } = await db.from('businesses').select('dedupe_key').in('dedupe_key', group);
    check(error);
    (data ?? []).forEach((r: { dedupe_key: string }) => existing.add(r.dedupe_key));
  }

  const seen = new Set<string>();
  const fresh = keyed.filter(({ key }) => {
    if (existing.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const insertedIds: string[] = [];
  for (const group of chunks(fresh, 100)) {
    const rows = group.map(({ item, key }) => ({
      user_id: userId,
      name: item.business.name,
      industry: item.business.industry ?? null,
      country: item.business.country ?? null,
      city: item.business.city ?? null,
      website: item.business.website ?? null,
      description: item.business.description ?? null,
      dedupe_key: key,
      source,
    }));
    const { data, error } = await db.from('businesses').insert(rows).select('id,dedupe_key');
    check(error);
    const idByKey = new Map<string, string>((data ?? []).map((r: { id: string; dedupe_key: string }) => [r.dedupe_key, r.id]));

    const contacts = group.flatMap(({ item, key }) => {
      const c = item.contact;
      const id = idByKey.get(key);
      if (!c || !id || (!c.email && !c.phone)) return [];
      return [{
        user_id: userId, business_id: id, name: c.name ?? null, email: c.email?.toLowerCase() ?? null,
        phone: c.phone ?? null, source_url: c.source_url ?? null,
      }];
    });
    if (contacts.length) check((await db.from('contacts').insert(contacts)).error);
    insertedIds.push(...idByKey.values());
  }
  return { inserted: insertedIds.length, duplicates: items.length - insertedIds.length, insertedIds };
}
