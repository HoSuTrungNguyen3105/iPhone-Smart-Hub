import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { useApp } from '../context/app';

export function useFetch<T>(url: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(!!url);
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!url) return;
    const id = ++seq.current;
    setLoading(true);
    try {
      const d = await api.get<T>(url);
      if (id === seq.current) { setData(d); setError(''); }
    } catch (e: any) {
      if (id === seq.current) setError(e.message);
    } finally {
      if (id === seq.current) setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, ...deps]);
  useEffect(() => { load(); }, [load]);
  return { data, error, loading, reload: load, setData };
}

/** Resolved theme colours for SVG charts (CSS variables are not reliable inside SVG attributes). */
export function useChartColors() {
  const { settings } = useApp();
  const read = () => {
    const cs = getComputedStyle(document.documentElement);
    const c = (n: string) => `rgb(${cs.getPropertyValue(`--${n}`).trim().replace(/\s+/g, ' ')})`;
    return { accent: c('accent'), info: c('info'), good: c('good'), bad: c('bad'), warn: c('warn'), mute: c('mute'), line: c('line'), ink: c('ink'), panel: c('panel') };
  };
  const [colors, setColors] = useState(read);
  useEffect(() => { const t = setTimeout(() => setColors(read()), 0); return () => clearTimeout(t); }, [settings?.theme]);
  return colors;
}

export function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}
