import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { db } from '../lib/db';
import type { Shortcut } from '../lib/types';
import { blankStudioState, serializeWorkflowActions, type StudioWorkflow } from '../lib/studio';
import { StudioLayout } from '../components/studio/StudioLayout';

export interface StudioSaveOptions {
  /** Existing server-side shortcut id (autosave draft) to update instead of creating a new record. */
  existingId?: string | null;
  /** Main Save promotes the draft to an active shortcut; autosave keeps it inactive. */
  activate?: boolean;
}

export default function Studio() {
  const [searchParams] = useSearchParams();
  const initialState = useMemo(() => {
    // Arriving from "Generate shortcut with AI" on the My Shortcuts page
    // (/shortcuts/new?gen=1&name=…&description=…): prefill the new workflow
    // with the generated name + description instead of dropping them.
    if (searchParams.get('gen') === '1') {
      const state = blankStudioState(searchParams.get('name') || 'My Shortcut');
      const description = searchParams.get('description') || '';
      if (description) {
        state.workflow = { ...state.workflow, description };
        state.history = state.history.map((h) => ({ ...h, workflow: state.workflow }));
      }
      return state;
    }
    return blankStudioState('My Shortcut');
  }, [searchParams]);

  /**
   * Persist the workflow as a Shortcut catalogue entry (MongoDB via the API)
   * so it shows up in My Shortcuts / ShortcutEdit — including the generated
   * action steps and the trigger (prepended as a {type:'trigger'} element).
   * Returns the saved record so the layout can remember the draft id.
   */
  const handleSave = useCallback(async (workflow: StudioWorkflow, opts: StudioSaveOptions = {}): Promise<Shortcut> => {
    const payload = {
      name: workflow.name,
      category: 'Studio',
      description: workflow.description || '',
      status: opts.activate ? 'active' : 'inactive',
      favorite: false,
      inputTemplate: '',
      hotkey: '',
      actions: serializeWorkflowActions(workflow),
    };
    const saved = opts.existingId
      ? await api.put<Shortcut>(`/shortcuts/${opts.existingId}`, payload)
      : await api.post<Shortcut>('/shortcuts', payload);
    db.log(
      opts.activate ? 'studio.save' : 'studio.autosave',
      `${opts.activate ? 'Saved' : 'Autosaved'} studio workflow "${workflow.name}"`,
      { actionCount: workflow.actions?.length || 0, id: saved.id },
    );
    return saved;
  }, []);

  /** Download an export package prepared (and already validated) by the layout. */
  const handleExport = useCallback(async (payload: unknown, filename: string) => {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    db.log('studio.export', `Exported studio package "${filename}"`);
  }, []);

  return (
    <StudioLayout
      initialState={initialState}
      onSave={handleSave}
      onExport={handleExport}
    />
  );
}
