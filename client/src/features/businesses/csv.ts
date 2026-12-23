/** Minimal RFC 4180 CSV parser (quotes, escaped quotes, CRLF). */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = ''; rows.push(row); row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

const ALIASES: Record<string, string> = {
  business_name: 'name', company: 'name', company_name: 'name', business: 'name',
  url: 'website', site: 'website', website_url: 'website', web: 'website',
  phone_number: 'phone', mobile: 'phone', tel: 'phone', telephone: 'phone',
  email_address: 'email', contact: 'contact_name', contact_person: 'contact_name',
  category: 'industry', type: 'industry', sector: 'industry', town: 'city', location: 'city',
};
export const KNOWN_COLUMNS = ['name', 'industry', 'country', 'city', 'website', 'description', 'email', 'phone', 'contact_name'];

export function csvToObjects(text: string): { columns: string[]; rows: Record<string, string>[] } {
  const [head, ...body] = parseCsv(text);
  if (!head) return { columns: [], rows: [] };
  const columns = head.map((h) => {
    const k = h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    return ALIASES[k] ?? k;
  });
  const rows = body.map((r) => Object.fromEntries(columns.map((c, i) => [c, (r[i] ?? '').trim()]).filter(([c]) => KNOWN_COLUMNS.includes(c as string))));
  return { columns: columns.filter((c) => KNOWN_COLUMNS.includes(c)), rows };
}
