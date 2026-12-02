import { useMemo, useState } from 'react';
import {
  AlertTriangle, Bell, CheckCircle2, Clipboard, Copy, Download, ExternalLink, Link2, MapPin, MonitorSmartphone,
  RefreshCw, Save, Share2, ShieldCheck, Smartphone, Terminal, Wifi, WifiOff, XCircle,
} from 'lucide-react';
import { useApp } from '../context/app';
import { triggerUrl } from '../lib/api';
import { db } from '../lib/db';
import { useDbVersion } from '../lib/hooks';
import { Badge, Field, PageHeader, Panel } from '../components/ui';
import { cx, fmtDateTime, timeAgo } from '../lib/utils';

type Tone = 'good' | 'warn' | 'mute';

function Capability({ label, value, tone, hint }: { label: string; value: string; tone: Tone; hint?: string }) {
  return (
    <li className="flex items-start justify-between gap-3 py-1.5 text-sm" title={hint}>
      <span className="text-mute">{label}</span>
      <span className={cx('shrink-0 text-right font-medium', tone === 'good' && 'text-good', tone === 'warn' && 'text-warn')}>{value}</span>
    </li>
  );
}

export default function Device() {
  const { toast } = useApp();
  const version = useDbVersion();
  const device = useMemo(() => { void version; return db.device; }, [version]);
  const workflows = useMemo(() => { void version; return [...db.workflows].sort((a, b) => a.name.localeCompare(b.name)); }, [version]);
  const [name, setName] = useState(device.name || 'My iPhone');
  const [notes, setNotes] = useState(device.notes || '');
  const [wfId, setWfId] = useState(workflows[0]?.id || '');
  const [shortcutName, setShortcutName] = useState('Morning Briefing');

  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
  const platform = ios ? 'iPhone / iPad (Safari or web app)' : android ? 'Android' : 'Desktop / other';
  const notif = typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
  const secure = window.isSecureContext;
  const cryptoOk = !!globalThis.crypto?.subtle;

  const saveDevice = () => {
    db.patchDevice({ name: name.trim().slice(0, 60) || 'My iPhone', notes: notes.slice(0, 1000) });
    db.log('device.update', `Updated device name to \"${name.trim() || 'My iPhone'}\"`);
    toast('Device profile saved');
  };

  const testConnection = () => {
    db.patchDevice({ lastConnectedAt: new Date().toISOString() });
    db.log('device.test', 'Ran a device connection check from this browser');
    toast('Connection check complete. This is a browser check, not a server heartbeat.');
  };

  const askNotifications = async () => {
    if (typeof Notification === 'undefined') return toast('Notifications are not available in this browser.', 'err');
    const p = await Notification.requestPermission();
    toast(p === 'granted' ? 'Notifications allowed. Enable the browser notification toggle in Settings.' : `Permission: ${p}`, p === 'granted' ? 'ok' : 'info');
  };

  const copy = (value: string, label = 'Copied') => navigator.clipboard?.writeText(value).then(() => toast(label), () => toast('Copy failed', 'err'));
  const url = triggerUrl(wfId || '<WORKFLOW_ID>');
  const shortcutUrl = `shortcuts://run-shortcut?name=${encodeURIComponent(shortcutName.trim() || 'Morning Briefing')}`;

  const caps: { label: string; value: string; tone: Tone; hint?: string }[] = [
    { label: 'Browser online', value: navigator.onLine ? 'Yes' : 'Offline', tone: navigator.onLine ? 'good' : 'warn' },
    { label: 'Secure context (HTTPS)', value: secure ? 'Yes' : 'No — crypto/PWA need HTTPS', tone: secure ? 'good' : 'warn' },
    { label: 'Installed as PWA', value: standalone ? 'Yes (Home Screen)' : 'No', tone: standalone ? 'good' : 'mute', hint: 'On iPhone: Share > Add to Home Screen.' },
    { label: 'Web Crypto (AES-GCM)', value: cryptoOk ? 'Available' : 'Unavailable', tone: cryptoOk ? 'good' : 'warn', hint: 'Required by Secret Vault.' },
    { label: 'Clipboard API', value: 'clipboard' in navigator ? 'Available (user gesture)' : 'Not available', tone: 'clipboard' in navigator ? 'good' : 'warn', hint: 'iOS only allows clipboard access after a tap.' },
    { label: 'Notifications', value: notif === 'unsupported' ? 'Unsupported' : notif, tone: notif === 'granted' ? 'good' : notif === 'denied' ? 'warn' : 'mute' },
    { label: 'Geolocation', value: 'geolocation' in navigator ? 'Available' : 'Unavailable', tone: 'geolocation' in navigator ? 'good' : 'warn', hint: 'Used by the weather widget after you allow it.' },
    { label: 'Share API', value: 'share' in navigator ? 'Available' : 'Not available', tone: 'share' in navigator ? 'good' : 'mute' },
    { label: 'Service worker', value: 'serviceWorker' in navigator ? 'Supported' : 'Unsupported', tone: 'serviceWorker' in navigator ? 'good' : 'warn', hint: 'Needed for offline app shell caching.' },
    { label: 'Storage estimate', value: navigator.storage && 'estimate' in navigator.storage ? 'Available' : 'Not available', tone: navigator.storage && 'estimate' in navigator.storage ? 'good' : 'mute' },
  ];

  return (
    <>
      <PageHeader title="Device Connection" crumbs={[{ label: 'System' }, { label: 'Device Connection' }]}
        subtitle="Facts this browser can actually see, plus the Shortcut/PWA steps that connect your iPhone. There is no server heartbeat in a client-only build."
        actions={<button className="btn btn-primary" onClick={testConnection}><RefreshCw size={15} /> Test connection</button>} />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ['Platform', platform, ios ? 'info' : 'mute'],
          ['Last connected', timeAgo(device.lastConnectedAt), device.lastConnectedAt ? 'good' : 'mute'],
          ['Viewport', `${window.innerWidth}×${window.innerHeight}`, 'mute'],
          ['Pixel ratio', `${window.devicePixelRatio || 1}×`, 'mute'],
        ].map(([label, value, tone]) => (
          <div key={String(label)} className="glass rounded-xl p-3.5">
            <div className="text-xs text-mute">{label}</div>
            <div className={cx('mt-1 truncate text-sm font-medium', tone === 'good' && 'text-good', tone === 'info' && 'text-info')} title={String(value)}>{value}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={<span className="flex items-center gap-2"><MonitorSmartphone size={15} />This browser</span>} action={<Badge tone="info">client facts only</Badge>}>
          <ul className="divide-y divide-line/40">
            {caps.map((c) => <Capability key={c.label} {...c} />)}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn btn-sm" onClick={askNotifications} disabled={notif === 'granted' || notif === 'denied'}><Bell size={13} /> {notif === 'granted' ? 'Notifications allowed' : 'Allow notifications'}</button>
            <button className="btn btn-sm" onClick={() => copy(ua, 'User agent copied')}><Copy size={13} /> Copy user agent</button>
          </div>
          <p className="mt-3 break-all rounded-md border border-line bg-raised/40 p-2 font-mono text-[10px] text-mute">{ua}</p>
        </Panel>

        <Panel title={<span className="flex items-center gap-2"><Smartphone size={15} />Device profile</span>}>
          <div className="space-y-3">
            <Field label="Device name" hint="A label stored in this browser. It is not sent anywhere.">
              <input className="field" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Notes">
              <textarea className="field min-h-24 resize-y" value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. iPhone 15 Pro, Safari, iOS 18" />
            </Field>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-primary" onClick={saveDevice}><Save size={14} /> Save profile</button>
              <button className="btn" onClick={testConnection}><Wifi size={14} /> Check connection</button>
            </div>
            <div className="rounded-lg border border-line bg-raised/40 p-3 text-xs text-mute">
              <div className="flex items-center gap-1.5 text-ink"><CheckCircle2 size={13} className="text-good" /> Connected means “this browser opened the app”.</div>
              <p className="mt-1">There is no server, so no heartbeat and no remote device list. Last connected: <b className="text-ink">{fmtDateTime(device.lastConnectedAt)}</b>.</p>
            </div>
          </div>
        </Panel>

        <Panel title={<span className="flex items-center gap-2"><Link2 size={15} />URL trigger for Shortcuts</span>} action={<Badge tone="warn">no webhook server</Badge>}>
          <p className="text-sm text-mute">A Shortcut can open a URL. When that URL points at this app, the app opens and runs the workflow locally. This is the client-only replacement for an incoming webhook.</p>
          <div className="mt-3">
            <Field label="Workflow">
              <select className="field" value={wfId} onChange={(e) => setWfId(e.target.value)}>
                {workflows.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                {workflows.length === 0 && <option value="">No workflows yet</option>}
              </select>
            </Field>
          </div>
          <div className="mt-2 flex gap-2">
            <input className="field font-mono text-[11px]" readOnly value={url} onFocus={(e) => e.target.select()} />
            <button className="btn btn-sm" onClick={() => copy(url, 'Trigger URL copied')}><Copy size={13} /></button>
            <a className="btn btn-sm" href={url} target="_blank" rel="noreferrer"><ExternalLink size={13} /></a>
          </div>
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-mute">
            <li>Open <b className="text-ink">Shortcuts</b> on the iPhone and create a new Shortcut.</li>
            <li>Add the action <b className="text-ink">Open URLs</b> and paste the URL above.</li>
            <li>For device events, use <b className="text-ink">Automation</b> (Time of Day, Battery, Wi-Fi…) and add the same action.</li>
            <li>Turn off “Ask Before Running” where iOS allows it.</li>
          </ol>
          <div className="mt-3 rounded-lg border border-warn/30 bg-warn/10 p-2.5 text-xs text-warn">
            <AlertTriangle size={13} className="mr-1 inline" /> The token is stored in this browser. Anyone with the URL can trigger the workflow. Regenerate it in API Configuration if it leaks.
          </div>
        </Panel>

        <Panel title={<span className="flex items-center gap-2"><Terminal size={15} />Test a Shortcut URL scheme</span>}>
          <p className="text-sm text-mute">The web app can ask iOS to run a Shortcut by name. iOS shows a confirmation, and this only works on a device with the Shortcut installed.</p>
          <div className="mt-3">
            <Field label="Shortcut name">
              <input className="field" value={shortcutName} maxLength={80} onChange={(e) => setShortcutName(e.target.value)} />
            </Field>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <a className="btn btn-primary" href={shortcutUrl}><Smartphone size={14} /> Open on iPhone</a>
            <button className="btn" onClick={() => copy(shortcutUrl, 'Shortcuts URL copied')}><Copy size={14} /> Copy URL</button>
          </div>
          <code className="mt-2 block break-all rounded-md border border-line bg-raised/40 p-2 font-mono text-[10px] text-mute">{shortcutUrl}</code>
          <p className="mt-2 text-xs text-mute">On a desktop browser the <code>shortcuts://</code> link does nothing. It is a handoff to iOS, not a remote-control API.</p>
        </Panel>

        <Panel className="xl:col-span-2" title={<span className="flex items-center gap-2"><Download size={15} />Install as an iPhone web app (PWA)</span>} action={<Badge tone={standalone ? 'good' : 'mute'}>{standalone ? 'installed' : 'not installed'}</Badge>}>
          <div className="grid gap-3 md:grid-cols-3">
            {[
              ['1. Use HTTPS', 'Open the app from an HTTPS URL (or localhost in development). PWA install, service workers and Web Crypto require a secure context.', secure ? 'good' : 'warn'],
              ['2. Share > Add to Home Screen', 'In Safari, tap the Share button, then “Add to Home Screen”. It opens full-screen with the app icon.', standalone ? 'good' : 'mute'],
              ['3. Open from the Home Screen', 'The web app then runs in standalone mode. Data is still per-browser; installing does not sync it to a server.', standalone ? 'good' : 'mute'],
            ].map(([t, d, tone]) => (
              <div key={String(t)} className={cx('rounded-lg border p-3', tone === 'good' ? 'border-good/30 bg-good/10' : tone === 'warn' ? 'border-warn/30 bg-warn/10' : 'border-line bg-raised/40')}>
                <div className="flex items-center gap-1.5 text-sm font-medium">{tone === 'good' ? <CheckCircle2 size={14} className="text-good" /> : tone === 'warn' ? <AlertTriangle size={14} className="text-warn" /> : <Share2 size={14} />}{t}</div>
                <p className="mt-1 text-xs text-mute">{d}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <div className="flex items-center gap-2 rounded-md border border-line bg-raised/40 p-2.5"><Wifi size={14} className="text-good" /> Online now</div>
            <div className="flex items-center gap-2 rounded-md border border-line bg-raised/40 p-2.5">{navigator.onLine ? <WifiOff size={14} className="text-mute" /> : <WifiOff size={14} className="text-warn" />} Offline cache is best-effort (service worker)</div>
            <div className="flex items-center gap-2 rounded-md border border-line bg-raised/40 p-2.5"><ShieldCheck size={14} className="text-accent" /> Local encryption available: {cryptoOk ? 'yes' : 'no'}</div>
            <div className="flex items-center gap-2 rounded-md border border-line bg-raised/40 p-2.5"><Clipboard size={14} className="text-info" /> Clipboard requires a tap every time</div>
          </div>
        </Panel>
      </div>

      <div className="mt-4 rounded-lg border border-line bg-raised/40 p-3 text-xs text-mute">
        <b className="text-ink">What this page does not claim:</b> it cannot read your battery, Wi-Fi state, installed apps, notifications or location in the background. iOS does not expose those to a website. Use a Personal Automation in Shortcuts for device events; the automation opens the trigger URL and the browser does the rest.
      </div>
    </>
  );
}
