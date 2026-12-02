import { db } from './db';
import { pickRuntime } from './ai/client';
import { executeWorkflow } from './executor';
import type { Execution, TriggerRule, Workflow } from './types';
import { uid } from './utils';

const OWNER_KEY = 'ish.scheduler.owner';
const TAB_ID = uid();
let timer: number | null = null;

function claimOwnership(): boolean {
  try {
    const raw = localStorage.getItem(OWNER_KEY);
    const now = Date.now();
    if (raw) {
      const owner = JSON.parse(raw) as { id: string; ts: number };
      if (owner.id !== TAB_ID && now - owner.ts < 45000) return false;
    }
    localStorage.setItem(OWNER_KEY, JSON.stringify({ id: TAB_ID, ts: now }));
    return true;
  } catch {
    return true;
  }
}

function heartbeat() {
  try {
    const raw = localStorage.getItem(OWNER_KEY);
    if (!raw) return;
    const owner = JSON.parse(raw) as { id: string; ts: number };
    if (owner.id === TAB_ID) localStorage.setItem(OWNER_KEY, JSON.stringify({ id: TAB_ID, ts: Date.now() }));
  } catch {
    /* ignore */
  }
}

function releaseOwnership() {
  try {
    const raw = localStorage.getItem(OWNER_KEY);
    if (!raw) return;
    const owner = JSON.parse(raw) as { id: string; ts: number };
    if (owner.id === TAB_ID) localStorage.removeItem(OWNER_KEY);
  } catch {
    /* ignore */
  }
}

function zonedParts(tz: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return { day: `${get('year')}-${get('month')}-${get('day')}`, time: `${hour}:${get('minute')}` };
}

function isDue(t: TriggerRule, tz: string): boolean {
  if (!t.enabled || t.kind !== 'schedule') return false;
  const now = Date.now();
  const last = t.lastRunAt ? new Date(t.lastRunAt).getTime() : 0;
  if (t.schedule.type === 'interval') {
    const every = Math.max(1, Number(t.schedule.everyMinutes) || 60) * 60000;
    return !last || now - last >= every;
  }
  if (t.schedule.type === 'once') {
    if (!t.schedule.at) return false;
    return !last && now >= new Date(t.schedule.at).getTime();
  }
  // daily
  if (!t.schedule.time) return false;
  const { day, time } = zonedParts(tz);
  if (time !== t.schedule.time) return false;
  if (!last) return true;
  const lastDate = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(last));
  return lastDate !== day;
}

export interface RunOptions {
  trigger: string;
  input?: any;
  liveAI?: boolean;
  liveHttp?: boolean;
  ruleId?: string;
}

export async function runWorkflow(wf: Workflow, opts: RunOptions): Promise<Execution> {
  const settings = db.settings;
  const liveAI = opts.liveAI ?? settings.liveAIInDemo;
  const liveHttp = opts.liveHttp ?? settings.liveHttpInRuns;
  let runtime = null;
  if (liveAI) {
    try {
      runtime = pickRuntime();
    } catch {
      runtime = null;
    }
  }
  let aiCalls = 0;
  const ex = await executeWorkflow(wf, {
    input: opts.input ?? null,
    runtime,
    liveHttp,
    trigger: opts.trigger,
    onAiUse: () => aiCalls++,
  });
  for (let i = 0; i < aiCalls; i++) db.trackUsage(runtime!.id, 'workflow-ai-node', ex.status === 'success');
  db.insert('executions', ex);
  db.log('workflow.run', `Ran "${wf.name}" (${ex.status}) via ${opts.trigger}`, { workflowId: wf.id, executionId: ex.id, ruleId: opts.ruleId });

  if (opts.ruleId) {
    const rule = db.get('triggers', opts.ruleId);
    if (rule) {
      db.update('triggers', rule.id, {
        lastRunAt: ex.startedAt,
        lastStatus: ex.status === 'running' ? null : ex.status,
        lastError: ex.error,
        runCount: (rule.runCount || 0) + 1,
        updatedAt: new Date().toISOString(),
      });
    }
  }

  notifyRun(wf, ex);
  return ex;
}

export async function runTrigger(rule: TriggerRule, reason = 'manual'): Promise<Execution> {
  const wf = db.get('workflows', rule.workflowId);
  if (!wf) throw new Error('The workflow linked to this trigger no longer exists.');
  return runWorkflow(wf, { trigger: reason, ruleId: rule.id });
}

function notifyRun(wf: Workflow, ex: Execution) {
  const settings = db.settings;
  if (!settings.browserNotifications) return;
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const notifStep = ex.steps.find((s) => s.type === 'notification');
  const body = notifStep?.output?.replace(/^\[DEMO\]\s*Notification\s*/, '') || ex.result || ex.error || 'Workflow finished';
  try {
    new Notification(`iPhone Smart Hub · ${wf.name}`, { body: body.slice(0, 180), icon: '/icon-192.png', tag: `ish-${ex.id}` });
  } catch {
    /* ignore */
  }
}

/** Runs a workflow when the app is opened with ?run=<id>&token=<token>. */
export async function checkUrlTrigger(): Promise<{ execution: Execution; workflow: Workflow } | null> {
  const params = new URLSearchParams(location.search);
  const id = params.get('run');
  if (!id) return null;
  const token = params.get('token') || '';
  const input = params.get('text') || params.get('input') || null;

  // Remove the secret from the address bar/history as soon as we read it.
  params.delete('run');
  params.delete('token');
  params.delete('text');
  params.delete('input');
  const qs = params.toString();
  history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);

  if (token !== db.meta.runToken) throw new Error('Invalid trigger token. Open API Configuration to copy the current trigger URL.');
  const wf = db.get('workflows', id);
  if (!wf) throw new Error('Workflow not found for this trigger URL.');
  if (wf.status === 'archived') throw new Error('This workflow is archived.');
  const execution = await runWorkflow(wf, { trigger: 'url-trigger', input });
  return { execution, workflow: wf };
}

export function startScheduler(): () => void {
  if (timer !== null) return () => undefined;
  db.patchMeta({ schedulerStartedAt: new Date().toISOString() });

  const tick = async () => {
    if (!claimOwnership()) return;
    heartbeat();
    const tz = db.settings.timezone || 'UTC';
    const rules = db.triggers.filter((t) => isDue(t, tz));
    for (const rule of rules) {
      // Mark it before running so another tick cannot double-fire.
      db.update('triggers', rule.id, { lastRunAt: new Date().toISOString() });
      try {
        await runTrigger(rule, 'schedule (in-app)');
      } catch (e: any) {
        db.update('triggers', rule.id, { lastStatus: 'failed', lastError: e?.message || 'Unknown error' });
        db.log('trigger.error', `Schedule "${rule.name}" failed: ${e?.message || 'unknown'}`, { ruleId: rule.id });
      }
    }
  };

  void tick();
  timer = window.setInterval(() => void tick(), 20000);
  window.addEventListener('pagehide', releaseOwnership);
  return () => {
    if (timer !== null) window.clearInterval(timer);
    timer = null;
    releaseOwnership();
    window.removeEventListener('pagehide', releaseOwnership);
  };
}
