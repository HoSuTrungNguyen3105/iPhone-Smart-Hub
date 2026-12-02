import { useState, type FormEvent } from 'react';
import { Loader2, LogIn } from 'lucide-react';
import { useApp } from '../context/app';
import { Logo } from '../components/layout/Shell';

export default function Login() {
  const { login } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await login(email, password); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="grid min-h-full place-items-center px-4 py-10 safe-top safe-bottom">
      <form onSubmit={submit} className="glass w-full max-w-sm animate-fade-up rounded-2xl p-6 shadow-2xl">
        <div className="mb-6 flex items-center gap-3"><Logo size={40} /><div><div className="text-lg font-semibold leading-tight">iPhone Smart Hub</div><div className="text-xs text-mute">Sign in to your control center</div></div></div>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" className="field mb-3" type="email" autoComplete="username" autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <label className="label" htmlFor="pw">Password</label>
        <input id="pw" className="field mb-4" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        {err && <div role="alert" className="mb-3 rounded-md border border-bad/30 bg-bad/10 p-2.5 text-sm text-bad">{err}</div>}
        <button className="btn btn-primary w-full" disabled={busy}>{busy ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />} Sign in</button>
        <p className="mt-4 text-center text-xs text-mute">Credentials are set by the server owner (ADMIN_EMAIL / ADMIN_PASSWORD in .env).</p>
      </form>
    </div>
  );
}
