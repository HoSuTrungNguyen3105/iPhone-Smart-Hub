import { useState, type FormEvent } from 'react';
import { Loader2, LogIn, ShieldCheck, HardDrive, ArrowRight } from 'lucide-react';
import { useApp } from '../context/app';
import { Logo } from '../components/layout/Shell';
import { db, hasPasscode } from '../lib/db';
import { Field } from '../components/ui';

export default function Login() {
  const { login, setupWorkspace, unlock, enterWithoutPasscode } = useApp();
  const profile = db.profile;
  const needsPasscode = !!profile && hasPasscode();
  const [displayName, setDisplayName] = useState('Admin');
  const [passcode, setPasscode] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr('');
    try { await fn(); } catch (x: any) { setErr(x.message || 'Something went wrong'); } finally { setBusy(false); }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!profile) {
      if (passcode && passcode.length < 4) return setErr('Use at least 4 characters, or leave the passcode empty.');
      if (passcode !== confirm) return setErr('The passcodes do not match.');
      return run(() => setupWorkspace(displayName, passcode));
    }
    if (needsPasscode) return run(() => unlock(passcode));
    return run(() => enterWithoutPasscode());
  };

  return (
    <div className="grid min-h-full place-items-center px-4 py-10 safe-top safe-bottom">
      <form onSubmit={submit} className="glass w-full max-w-md animate-fade-up rounded-2xl p-6 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <Logo size={42} />
          <div>
            <div className="text-lg font-semibold leading-tight">iPhone Smart Hub</div>
            <div className="text-xs text-mute">Local workspace · Phase 2</div>
          </div>
        </div>

        <div className="mb-5 flex items-start gap-2 rounded-lg border border-info/30 bg-info/10 p-3 text-xs text-info">
          <HardDrive size={15} className="mt-0.5 shrink-0" />
          <span>Everything is stored in this browser only. There is no server, no account and no cloud sync. Clearing site data removes your workspace.</span>
        </div>

        {!profile ? (
          <>
            <Field label="Display name"><input className="field" autoFocus value={displayName} maxLength={40} onChange={(e) => setDisplayName(e.target.value)} /></Field>
            <div className="mt-3">
              <Field label="Passcode (optional)" hint="A local lock for this browser. It cannot be recovered. Leave empty to enter without a passcode.">
                <input className="field" type="password" autoComplete="new-password" value={passcode} onChange={(e) => setPasscode(e.target.value)} placeholder="at least 4 characters" />
              </Field>
            </div>
            {passcode && (
              <div className="mt-3">
                <Field label="Confirm passcode"><input className="field" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
              </div>
            )}
            {err && <div role="alert" className="mt-3 rounded-md border border-bad/30 bg-bad/10 p-2.5 text-sm text-bad">{err}</div>}
            <button className="btn btn-primary mt-4 w-full" disabled={busy}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />} Create local workspace
            </button>
          </>
        ) : needsPasscode ? (
          <>
            <Field label="Passcode"><input className="field" autoFocus type="password" autoComplete="current-password" value={passcode} onChange={(e) => setPasscode(e.target.value)} /></Field>
            {err && <div role="alert" className="mt-3 rounded-md border border-bad/30 bg-bad/10 p-2.5 text-sm text-bad">{err}</div>}
            <button className="btn btn-primary mt-4 w-full" disabled={busy || !passcode}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />} Unlock
            </button>
            <p className="mt-3 text-center text-xs text-mute">Passcode lost? There is no reset. You can clear this site's data, but the local workspace will be removed too.</p>
          </>
        ) : (
          <>
            <div className="mb-4 flex items-center gap-2 text-sm"><ShieldCheck size={16} className="text-good" /> Local workspace ready for <b>{db.settings.displayName}</b></div>
            {err && <div role="alert" className="mb-3 rounded-md border border-bad/30 bg-bad/10 p-2.5 text-sm text-bad">{err}</div>}
            <button className="btn btn-primary w-full" disabled={busy}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />} Enter dashboard
            </button>
            <p className="mt-3 text-center text-xs text-mute">Tip: set a passcode later in Settings → Security.</p>
          </>
        )}

        <p className="mt-5 border-t border-line/60 pt-3 text-center text-[11px] text-mute">
          AI providers are called directly from this browser with keys from the project .env file. No key is sent to any iPhone Smart Hub server (there is none).
        </p>
      </form>
    </div>
  );
}
