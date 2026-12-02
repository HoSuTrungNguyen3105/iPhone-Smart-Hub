import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Share2, HardDrive } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { db } from '../lib/db';
import type { Shortcut } from '../lib/types';
import { blankStudioState } from '../lib/studio';
import { StudioLayout } from '../components/studio/StudioLayout';

export default function Studio() {
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const nav = useNavigate();

  const initialState = blankStudioState('My Shortcut');

  const handleSave = useCallback(async (workflow: any) => {
    setSaving(true);
    try {
      // Persist as a shortcut catalogue entry in localStorage database so it shows up in My Shortcuts
      await api.post('/shortcuts', {
        name: workflow.name,
        category: 'Studio',
        description: workflow.description || '',
        status: 'active',
        favorite: false,
        inputTemplate: '',
        hotkey: '',
      });
      db.log('studio.save', `Saved studio workflow "${workflow.name}"`, { actionCount: workflow.actions?.length || 0 });
      nav('/shortcuts', { replace: true });
    } catch (e: any) {
      // Fallback: if endpoint missing, still log the save intent
      db.log('studio.save-failed', `Failed to save "${workflow.name}"`, { error: String(e?.message || e) });
    } finally {
      setSaving(false);
    }
  }, [nav]);

  const handleExport = useCallback(async (workflow: any) => {
    setExporting(true);
    try {
      const payload = {
        format: 'iphone-smart-hub/studio@1',
        exportedAt: new Date().toISOString(),
        workflow,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `studio-${workflow.name.replace(/\s+/g, '-')}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      db.log('studio.export', `Exported studio workflow "${workflow.name}"`);
    } catch (e: any) {
      console.error('Export failed', e);
    } finally {
      setExporting(false);
    }
  }, []);

  return (
    <StudioLayout
      initialState={initialState}
      onSave={handleSave}
      onExport={handleExport}
    />
  );
}
