import { useState } from 'react';
import { post, errorMessage } from '../../services/api';
import { Modal, btn, btnGhost } from '../../components/ui';
import { csvToObjects } from './csv';

interface Result { inserted: number; duplicates: number; invalid: { row: number; message: string }[] }

export function ImportModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [parsed, setParsed] = useState<ReturnType<typeof csvToObjects> | null>(null);
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null); setResult(null); setFileName(file.name);
    const p = csvToObjects(await file.text());
    if (!p.columns.includes('name')) { setParsed(null); return setError('No "name" column found. Your first row must contain headers, including a name (or business_name / company) column.'); }
    if (p.rows.length === 0) { setParsed(null); return setError('The file has headers but no rows.'); }
    if (p.rows.length > 1000) { setParsed(null); return setError('Please import at most 1000 rows at a time.'); }
    setParsed(p);
  }

  async function run() {
    if (!parsed) return;
    setBusy(true); setError(null);
    try { setResult(await post<Result>('/businesses/import', { rows: parsed.rows })); onDone(); }
    catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }

  return (
    <Modal title="Import businesses from CSV" onClose={onClose} wide>
      <p className="mb-3 text-sm text-slate-500">
        Columns recognised: name (required), industry, country, city, website, description, email, phone, contact_name. Duplicates are skipped automatically.
      </p>
      <input type="file" accept=".csv,text/csv" onChange={(e) => void onFile(e.target.files?.[0])} className="mb-4 block text-sm" aria-label="CSV file" />

      {parsed && !result && (
        <>
          <p className="mb-2 text-sm font-medium">{fileName}: {parsed.rows.length} row(s). Preview of the first 5:</p>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50"><tr>{parsed.columns.map((c) => <th key={c} className="px-3 py-2 font-semibold">{c}</th>)}</tr></thead>
              <tbody>{parsed.rows.slice(0, 5).map((r, i) => <tr key={i} className="border-t">{parsed.columns.map((c) => <td key={c} className="max-w-[160px] truncate px-3 py-1.5">{r[c]}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </>
      )}

      {result && (
        <div className="space-y-2 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900" role="status">
          <p className="font-semibold">Imported {result.inserted} business(es). Skipped {result.duplicates} duplicate(s).</p>
          {result.invalid.length > 0 && (
            <div className="text-amber-900">
              <p className="font-semibold">{result.invalid.length} row(s) were not imported:</p>
              <ul className="list-disc pl-5">{result.invalid.slice(0, 10).map((r) => <li key={r.row}>Row {r.row}: {r.message}</li>)}</ul>
            </div>
          )}
        </div>
      )}

      {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button className={btnGhost} onClick={onClose}>{result ? 'Close' : 'Cancel'}</button>
        {!result && <button className={btn} disabled={!parsed || busy} onClick={run}>{busy ? 'Importing…' : `Import ${parsed?.rows.length ?? ''} rows`}</button>}
      </div>
    </Modal>
  );
}
