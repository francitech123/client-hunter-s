import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { SettingsRow } from '@clienthunter/shared';
import { api } from '../../services/api';

interface Integrations { email: string; ai: string; unsubscribeUrlReady: boolean; scheduler: boolean; deliveryWebhook: boolean; globalDailyCap: number }
interface Ctx { settings: SettingsRow | null; integrations: Integrations | null; reload: () => Promise<void> }
const SettingsCtx = createContext<Ctx>({ settings: null, integrations: null, reload: async () => undefined });

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ settings: SettingsRow | null; integrations: Integrations | null }>({ settings: null, integrations: null });
  const reload = useCallback(async () => {
    try { setState(await api('/settings')); } catch { /* the pages surface their own API errors */ }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return <SettingsCtx.Provider value={{ ...state, reload }}>{children}</SettingsCtx.Provider>;
}
export const useSettings = () => useContext(SettingsCtx);
