import { useState, type FormEvent } from 'react';
import type { BusinessRow } from '@clienthunter/shared';
import { patch, post, errorMessage } from '../../services/api';
import { Modal, btn, btnGhost, input } from '../../components/ui';

const FIELDS = [
  ['name', 'Business name *'], ['industry', 'Industry'], ['city', 'City'], ['country', 'Country'], ['website', 'Website'],
] as const;

export function BusinessForm({ initial, onClose, onSaved }: { initial?: BusinessRow; onClose: () => void; onSaved: () => void }) {
  const [values, setValues] = useState<Record<string, string>>({
    name: initial?.name ?? '', industry: initial?.industry ?? '', city: initial?.city ?? '',
    country: initial?.country ?? '', website: initial?.website ?? '', description: initial?.description ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      if (initial) await patch(`/businesses/${initial.id}`, values);
      else await post('/businesses', values);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={initial ? 'Edit business' : 'Add business'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        {FIELDS.map(([key, label]) => (
          <div key={key}>
            <label htmlFor={key} className="mb-1 block text-sm font-medium">{label}</label>
            <input id={key} className={input} value={values[key]} required={key === 'name'}
              onChange={(e) => setValues({ ...values, [key]: e.target.value })} />
          </div>
        ))}
        <div>
          <label htmlFor="description" className="mb-1 block text-sm font-medium">Description</label>
          <textarea id="description" rows={3} className={input} value={values.description}
            onChange={(e) => setValues({ ...values, description: e.target.value })} />
        </div>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button className={btn} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}
