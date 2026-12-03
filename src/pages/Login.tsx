import { useState, type FormEvent } from 'react';
import { Loader2, LogIn, Database } from 'lucide-react';
import { useApp } from '../context/app';
import { Logo } from '../components/layout/Shell';
import { Field } from '../components/ui';

export default function Login() {
  const { login } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await login(email, password);
    } catch (x: any) {
      setErr(x.message || 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-full place-items-center px-4 py-10 safe-top safe-bottom">
      <form onSubmit={submit} className="glass w-full max-w-md animate-fade-up rounded-2xl p-6 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <Logo size={42} />
          <div>
            <div className="text-lg font-semibold leading-tight">iPhone Smart Hub</div>
            <div className="text-xs text-mute">Server workspace · MongoDB</div>
          </div>
        </div>

        <div className="mb-5 flex items-start gap-2 rounded-lg border border-info/30 bg-info/10 p-3 text-xs text-info">
          <Database size={15} className="mt-0.5 shrink-0" />
          <span>Your data lives on the server (MongoDB) — sign in with the admin account configured in the server <code>.env</code> (<code>ADMIN_EMAIL</code> / <code>ADMIN_PASSWORD</code>). Nothing is stored in this browser.</span>
        </div>

        <Field label="Email">
          <input className="field" autoFocus type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@example.local" />
        </Field>
        <div className="mt-3">
          <Field label="Password">
            <input className="field" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
        </div>
        {err && <div role="alert" className="mt-3 rounded-md border border-bad/30 bg-bad/10 p-2.5 text-sm text-bad">{err}</div>}
        <button className="btn btn-primary mt-4 w-full" disabled={busy || !email.trim() || !password}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />} Sign in
        </button>

        <p className="mt-5 border-t border-line/60 pt-3 text-center text-[11px] text-mute">
          The session is an HttpOnly cookie issued by the server. AI provider keys stay on the server / in the project .env file — they are never stored in the browser.
        </p>
      </form>
    </div>
  );
}
