import { useState, type FormEvent } from 'react';
import { Loader2, LogIn, UserPlus, Database } from 'lucide-react';
import { useApp } from '../context/app';
import { Logo } from '../components/layout/Shell';
import { Field } from '../components/ui';
import { cx } from '../lib/utils';

type Mode = 'login' | 'register';

export default function Login() {
  const { login, register } = useApp();
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'admin' | 'user'>('user');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      if (mode === 'register') await register(name, email, password, role);
      else await login(email, password);
    } catch (x: any) {
      setErr(x.message || 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const switchMode = (m: Mode) => {
    setMode(m);
    setErr('');
  };

  const canSubmit = !busy && !!email.trim() && password.length >= (mode === 'register' ? 6 : 1);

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

        <div className="mb-5 grid grid-cols-2 gap-1 rounded-lg border border-line/70 bg-raised/40 p-1" role="tablist" aria-label="Đăng nhập hoặc đăng kí">
          <button type="button" role="tab" aria-selected={mode === 'login'} onClick={() => switchMode('login')}
            className={cx('rounded-md px-3 py-1.5 text-sm font-medium transition', mode === 'login' ? 'bg-accent/15 text-accent' : 'text-mute hover:text-ink')}>
            Đăng nhập
          </button>
          <button type="button" role="tab" aria-selected={mode === 'register'} onClick={() => switchMode('register')}
            className={cx('rounded-md px-3 py-1.5 text-sm font-medium transition', mode === 'register' ? 'bg-accent/15 text-accent' : 'text-mute hover:text-ink')}>
            Đăng kí
          </button>
        </div>

        <div className="mb-5 flex items-start gap-2 rounded-lg border border-info/30 bg-info/10 p-3 text-xs text-info">
          <Database size={15} className="mt-0.5 shrink-0" />
          {mode === 'login' ? (
            <span>Your data lives on the server (MongoDB) — sign in with an account you registered here, or the admin account configured in the server <code>.env</code> (<code>ADMIN_EMAIL</code> / <code>ADMIN_PASSWORD</code>). Nothing is stored in this browser.</span>
          ) : (
            <span>Tạo tài khoản mới — tài khoản được lưu trên server (MongoDB). Đăng kí xong bạn sẽ vào thẳng app, không cần chờ duyệt.</span>
          )}
        </div>

        {mode === 'register' && (
          <Field label="Họ tên">
            <input className="field" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên của bạn" maxLength={60} />
          </Field>
        )}
        <div className={mode === 'register' ? 'mt-3' : ''}>
          <Field label="Email">
            <input className="field" autoFocus={mode === 'login'} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@example.local" />
          </Field>
        </div>
        <div className="mt-3">
          <Field label={mode === 'register' ? 'Mật khẩu' : 'Password'} hint={mode === 'register' ? 'Ít nhất 6 ký tự.' : undefined}>
            <input className="field" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
        </div>

        {mode === 'register' && (
          <div className="mt-3">
            <Field label="Role">
              <select className="field" value={role} onChange={(e) => setRole(e.target.value as 'admin' | 'user')}>
                <option value="user">Người dùng</option>
                <option value="admin">Admin</option>
              </select>
            </Field>
            <p className="mt-2 rounded-md border border-warn/30 bg-warn/10 p-2.5 text-xs text-warn">
              Chọn Admin sẽ có toàn quyền quản trị ngay sau khi đăng kí.
            </p>
          </div>
        )}

        {err && <div role="alert" className="mt-3 rounded-md border border-bad/30 bg-bad/10 p-2.5 text-sm text-bad">{err}</div>}
        <button className="btn btn-primary mt-4 w-full" disabled={!canSubmit}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : mode === 'register' ? <UserPlus size={16} /> : <LogIn size={16} />}
          {mode === 'register' ? ' Đăng kí' : ' Sign in'}
        </button>

        <p className="mt-4 text-center text-xs text-mute">
          {mode === 'login' ? (
            <>Chưa có tài khoản? <button type="button" className="text-accent hover:underline" onClick={() => switchMode('register')}>Đăng kí</button></>
          ) : (
            <>Đã có tài khoản? <button type="button" className="text-accent hover:underline" onClick={() => switchMode('login')}>Đăng nhập</button></>
          )}
        </p>

        <p className="mt-5 border-t border-line/60 pt-3 text-center text-[11px] text-mute">
          The session is an HttpOnly cookie issued by the server. AI provider keys stay on the server / in the project .env file — they are never stored in the browser.
        </p>
      </form>
    </div>
  );
}
