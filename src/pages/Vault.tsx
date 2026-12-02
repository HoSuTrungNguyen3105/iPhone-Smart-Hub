import { useEffect, useMemo, useState } from 'react';
import { toDataURL } from 'qrcode';
import {
  Copy, Download, Edit3, Eye, EyeOff, FileKey2, Import, KeyRound, Lock, LockKeyhole, Plus, QrCode,
  RefreshCw, ShieldCheck, Sparkles, Trash2, Unlock, Wand2,
} from 'lucide-react';
import { useApp } from '../context/app';
import { db } from '../lib/db';
import { useDbVersion } from '../lib/hooks';
import type { VaultEntry } from '../lib/types';
import {
  createVaultCheck, cryptoAvailable, decryptJson, decryptText, encryptJson, encryptText, generatePassword,
  parseShareCode, passwordStrength, payloadToShareCode, verifyVaultCheck, type PasswordOptions,
} from '../lib/vault';
import { Badge, Confirm, Empty, Field, Modal, PageHeader, Panel, Spinner, Switch } from '../components/ui';
import { fmtDateTime, timeAgo } from '../lib/utils';

interface Secret { title: string; body: string }

const DEFAULT_OPTS: PasswordOptions = { length: 20, upper: true, lower: true, digits: true, symbols: true, excludeAmbiguous: false };

export default function Vault() {
  const { toast } = useApp();
  const version = useDbVersion();
  const [passphrase, setPassphrase] = useState('');
  const [confirm, setConfirm] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [decrypted, setDecrypted] = useState<Record<string, Secret>>({});
  const [form, setForm] = useState<{ id?: string; title: string; body: string }>({ title: '', body: '' });
  const [del, setDel] = useState<VaultEntry | null>(null);
  const [qr, setQr] = useState<{ title: string; dataUrl: string } | null>(null);

  const [opts, setOpts] = useState<PasswordOptions>(DEFAULT_OPTS);
  const [pw, setPw] = useState('');
  const [toolText, setToolText] = useState('');
  const [toolPass, setToolPass] = useState('');
  const [toolOut, setToolOut] = useState('');
  const [toolBusy, setToolBusy] = useState('');
  const [importCode, setImportCode] = useState('');
  const [importPass, setImportPass] = useState('');
  const [imported, setImported] = useState<Secret | null>(null);

  const vaultCheck = useMemo(() => { void version; return db.data.vaultCheck; }, [version]);
  const entries = useMemo(() => { void version; return [...db.vault].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)); }, [version]);
  const hasVault = !!vaultCheck || entries.length > 0;
  const cryptoOk = cryptoAvailable();

  useEffect(() => { setPw(generatePassword(opts)); }, [opts]);

  useEffect(() => {
    if (!unlocked) return;
    let timer = window.setTimeout(() => lock(), 5 * 60 * 1000);
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => lock(), 5 * 60 * 1000);
    };
    window.addEventListener('mousedown', reset);
    window.addEventListener('keydown', reset);
    window.addEventListener('touchstart', reset);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('mousedown', reset);
      window.removeEventListener('keydown', reset);
      window.removeEventListener('touchstart', reset);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocked]);

  const lock = () => {
    setUnlocked(false);
    setPassphrase('');
    setConfirm('');
    setDecrypted({});
    setForm({ title: '', body: '' });
    setToolOut('');
  };

  const unlock = async () => {
    if (!cryptoOk) return toast('Web Crypto is not available. Open this app over HTTPS or on localhost.', 'err');
    if (!passphrase) return toast('Enter your vault passphrase', 'err');
    if (!vaultCheck) {
      if (passphrase.length < 6) return toast('Use at least 6 characters for the vault passphrase', 'err');
      if (passphrase !== confirm) return toast('The passphrases do not match', 'err');
    }
    setBusy(true);
    try {
      if (!vaultCheck) {
        const check = await createVaultCheck(passphrase);
        db.data.vaultCheck = check;
        db.save();
        db.log('vault.init', 'Initialized the encrypted Secret Vault');
      } else if (!(await verifyVaultCheck(passphrase, vaultCheck))) {
        throw new Error('Wrong passphrase');
      }
      const map: Record<string, Secret> = {};
      for (const entry of db.vault) {
        try {
          map[entry.id] = await decryptJson<Secret>(passphrase, entry.payload);
        } catch {
          map[entry.id] = { title: '⚠ Could not decrypt', body: 'This item was encrypted with a different passphrase or is corrupted.' };
        }
      }
      setDecrypted(map);
      setUnlocked(true);
      setToolPass('');
      toast(vaultCheck ? 'Vault unlocked' : 'Vault created');
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const saveSecret = async () => {
    if (!unlocked) return;
    if (!form.title.trim() && !form.body.trim()) return toast('Add a title or some content', 'err');
    setBusy(true);
    try {
      const value: Secret = { title: form.title.trim() || 'Untitled secret', body: form.body };
      const payload = await encryptJson(passphrase, value);
      const at = new Date().toISOString();
      let id = form.id;
      if (id) {
        db.update('vault', id, { payload, updatedAt: at });
        db.log('vault.update', `Updated vault item \"${value.title}\"`, { id });
      } else {
        id = db.uid();
        db.insert('vault', { id, payload, createdAt: at, updatedAt: at });
        db.log('vault.create', `Added vault item \"${value.title}\"`, { id });
      }
      setDecrypted((prev) => ({ ...prev, [id!]: value }));
      setForm({ title: '', body: '' });
      toast('Encrypted and saved');
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const editEntry = async (entry: VaultEntry) => {
    let secret = decrypted[entry.id];
    if (!secret) {
      try {
        secret = await decryptJson<Secret>(passphrase, entry.payload);
        setDecrypted((prev) => ({ ...prev, [entry.id]: secret! }));
      } catch {
        return toast('Could not decrypt this item', 'err');
      }
    }
    setForm({ id: entry.id, title: secret.title, body: secret.body });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const copy = (value: string, label = 'Copied') => navigator.clipboard?.writeText(value).then(() => toast(label), () => toast('Copy failed', 'err'));

  const shareCode = (entry: VaultEntry) => {
    try {
      copy(payloadToShareCode(entry.payload), 'Encrypted share code copied');
    } catch (e: any) {
      toast(e.message, 'err');
    }
  };

  const showQr = async (entry: VaultEntry) => {
    try {
      const code = payloadToShareCode(entry.payload);
      if (code.length > 1800) return toast('This secret is too large for a reliable QR code. Use the encrypted share code instead.', 'err');
      const dataUrl = await toDataURL(code, { margin: 1, width: 300, errorCorrectionLevel: 'M' });
      setQr({ title: decrypted[entry.id]?.title || 'Encrypted secret', dataUrl });
    } catch (e: any) {
      toast(e.message || 'Could not create the QR code', 'err');
    }
  };

  const doTool = async (mode: 'encrypt' | 'decrypt') => {
    if (!toolText.trim()) return toast('Enter some text first', 'err');
    setToolBusy(mode);
    setToolOut('');
    try {
      if (mode === 'encrypt') {
        const payload = await encryptText(toolPass || passphrase, toolText);
        setToolOut(payloadToShareCode(payload));
        toast('Encrypted. Copy the package; the passphrase is required to decrypt it.');
      } else {
        const payload = parseShareCode(toolText);
        setToolOut(await decryptText(toolPass || passphrase, payload));
        toast('Package decrypted');
      }
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setToolBusy('');
    }
  };

  const doImport = async () => {
    if (!importCode.trim()) return toast('Paste a share code or scan the QR text', 'err');
    setToolBusy('import');
    try {
      const payload = parseShareCode(importCode);
      const text = await decryptText(importPass || passphrase, payload);
      const data = JSON.parse(text) as Secret;
      if (!data || typeof data.body !== 'string') throw new Error('The package does not contain a secret');
      setImported({ title: data.title || 'Imported secret', body: data.body });
      toast('Package decrypted. Review it before saving.');
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setToolBusy('');
    }
  };

  const saveImported = async () => {
    if (!imported) return;
    setForm({ title: imported.title, body: imported.body });
    setImported(null);
    setImportCode('');
    setImportPass('');
    toast('Loaded into the editor. Press “Add secret” to save it with this vault passphrase.');
  };

  const strength = passwordStrength(pw);

  if (!cryptoOk) {
    return (
      <>
        <PageHeader title="Secret Vault" crumbs={[{ label: 'Personal tools' }, { label: 'Secret Vault' }]} />
        <Panel>
          <div className="mx-auto max-w-lg py-6 text-center">
            <LockKeyhole className="mx-auto mb-2 text-warn" />
            <h2 className="font-semibold">Web Crypto is not available</h2>
            <p className="mt-2 text-sm text-mute">AES-GCM encryption needs a secure context. Open this app over HTTPS or on <code>localhost</code>. Nothing is stored unencrypted.</p>
          </div>
        </Panel>
      </>
    );
  }

  if (!unlocked) {
    return (
      <>
        <PageHeader title="Secret Vault" crumbs={[{ label: 'Personal tools' }, { label: 'Secret Vault' }]}
          subtitle="AES-GCM encrypted notes that stay in this browser. The passphrase is never stored and cannot be recovered." />
        <div className="mx-auto max-w-md">
          <Panel>
            <div className="mb-4 flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-xl border border-accent/30 bg-accent/10 text-accent"><Lock size={20} /></span>
              <div><div className="font-semibold">{hasVault ? 'Unlock the vault' : 'Create your vault'}</div><div className="text-xs text-mute">{hasVault ? `${entries.length} encrypted item(s)` : 'One passphrase protects every secret'}</div></div>
            </div>
            <Field label="Vault passphrase" hint={hasVault ? 'There is no reset. A wrong passphrase cannot decrypt anything.' : 'At least 6 characters. Store it in your password manager.'}>
              <div className="relative">
                <input className="field pr-10" type={showPass ? 'text' : 'password'} autoFocus autoComplete={hasVault ? 'current-password' : 'new-password'} value={passphrase} onChange={(e) => setPassphrase(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && unlock()} />
                <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-mute hover:text-ink" onClick={() => setShowPass((v) => !v)} aria-label={showPass ? 'Hide passphrase' : 'Show passphrase'}>{showPass ? <EyeOff size={15} /> : <Eye size={15} />}</button>
              </div>
            </Field>
            {!hasVault && (
              <div className="mt-3"><Field label="Confirm passphrase"><input className="field" type={showPass ? 'text' : 'password'} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && unlock()} /></Field></div>
            )}
            <button className="btn btn-primary mt-4 w-full" onClick={unlock} disabled={busy}>{busy ? <Spinner /> : <Unlock size={15} />}{hasVault ? 'Unlock vault' : 'Create vault'}</button>
            <div className="mt-4 rounded-lg border border-info/30 bg-info/10 p-3 text-xs text-info">
              <b>How it works.</b> Your passphrase is stretched with PBKDF2-SHA-256 (210,000 iterations) and used for AES-256-GCM. Ciphertext, IV and salt are stored in localStorage; the passphrase is only kept in memory and auto-clears after 5 minutes.
            </div>
          </Panel>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Secret Vault" crumbs={[{ label: 'Personal tools' }, { label: 'Secret Vault' }]}
        subtitle="Unlocked for this tab only. Everything below is decrypted in memory; the stored records stay encrypted."
        actions={<><Badge tone="good"><ShieldCheck size={11} /> AES-256-GCM</Badge><button className="btn" onClick={lock}><Lock size={15} /> Lock now</button></>} />

      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-good/30 bg-good/10 px-3.5 py-2.5 text-sm text-good">
        <ShieldCheck size={15} /> Vault unlocked. Auto-locks after 5 minutes of inactivity.
        <span className="ml-auto text-xs">{entries.length} item(s)</span>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <Panel title="Encrypted items" flush action={<Badge tone="mute">{entries.length}</Badge>}>
          {entries.length === 0 ? (
            <Empty icon={<FileKey2 size={24} />} title="No secrets yet">Add a password, recovery code or private note. Only ciphertext is stored.</Empty>
          ) : (
            <ul className="divide-y divide-line/60">
              {entries.map((entry) => {
                const secret = decrypted[entry.id];
                return (
                  <li key={entry.id} className="px-4 py-3">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{secret?.title || 'Encrypted item'}</div>
                        <div className="text-[11px] text-mute">{timeAgo(entry.updatedAt)} · {fmtDateTime(entry.updatedAt)}</div>
                        {secret?.body && <div className="mt-1 line-clamp-2 break-words font-mono text-xs text-mute">{secret.body}</div>}
                      </div>
                      <button className="btn btn-ghost btn-sm" onClick={() => showQr(entry)} title="Show encrypted QR"><QrCode size={14} /></button>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      <button className="btn btn-sm" onClick={() => editEntry(entry)}><Edit3 size={12} /> Edit</button>
                      <button className="btn btn-sm" onClick={() => copy(secret?.body || '')} disabled={!secret}><Copy size={12} /> Copy</button>
                      <button className="btn btn-sm" onClick={() => shareCode(entry)}><FileKey2 size={12} /> Share code</button>
                      <button className="btn btn-sm btn-danger ml-auto" onClick={() => setDel(entry)}><Trash2 size={12} /></button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <div className="space-y-4">
          <Panel title={<span className="flex items-center gap-2"><FileKey2 size={15} />{form.id ? 'Edit secret' : 'New secret'}</span>} action={form.id ? <button className="btn btn-sm" onClick={() => setForm({ title: '', body: '' })}>Cancel edit</button> : undefined}>
            <div className="space-y-3">
              <Field label="Title"><input className="field" value={form.title} maxLength={120} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Wi-Fi password" /></Field>
              <Field label="Secret content" hint="Stored only as AES-GCM ciphertext. The title is encrypted too.">
                <textarea className="field min-h-40 resize-y font-mono text-xs" value={form.body} maxLength={20000} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="Password, recovery code, private note…" />
              </Field>
              <button className="btn btn-primary" onClick={saveSecret} disabled={busy}>{busy ? <Spinner /> : form.id ? <RefreshCw size={15} /> : <Plus size={15} />}{form.id ? 'Save changes' : 'Add secret'}</button>
            </div>
          </Panel>

          <Panel title={<span className="flex items-center gap-2"><Wand2 size={15} />Password generator</span>} action={<Badge tone={strength.tone}>{strength.label}</Badge>}>
            <div className="flex items-center gap-2">
              <input className="field font-mono text-sm" readOnly value={pw} onFocus={(e) => e.target.select()} />
              <button className="btn btn-sm" onClick={() => setPw(generatePassword(opts))} title="Generate again"><RefreshCw size={14} /></button>
              <button className="btn btn-sm" onClick={() => copy(pw, 'Password copied')}><Copy size={14} /></button>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto]">
              <label className="block">
                <span className="label">Length: {opts.length}</span>
                <input type="range" min={8} max={64} value={opts.length} onChange={(e) => setOpts({ ...opts, length: Number(e.target.value) })} className="w-full accent-[rgb(var(--accent))]" />
              </label>
              <div className="flex flex-wrap items-center gap-3 text-xs text-mute">
                {(['upper', 'lower', 'digits', 'symbols'] as const).map((k) => (
                  <label key={k} className="flex items-center gap-1"><input type="checkbox" checked={opts[k]} onChange={(e) => setOpts({ ...opts, [k]: e.target.checked })} />{k}</label>
                ))}
                <label className="flex items-center gap-1"><input type="checkbox" checked={opts.excludeAmbiguous} onChange={(e) => setOpts({ ...opts, excludeAmbiguous: e.target.checked })} />no ambiguous</label>
              </div>
            </div>
            <p className="mt-2 text-xs text-mute">Generated with <code>crypto.getRandomValues</code>. Nothing is saved until you add it to the vault.</p>
          </Panel>

          <Panel title={<span className="flex items-center gap-2"><KeyRound size={15} />Encrypt / decrypt a package</span>}>
            <Field label="Text or ISHVAULT1 package">
              <textarea className="field min-h-28 resize-y font-mono text-[11px]" value={toolText} onChange={(e) => setToolText(e.target.value)} placeholder="Text to encrypt, or paste an ISHVAULT1:… package to decrypt" />
            </Field>
            <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
              <input className="field" type="password" value={toolPass} onChange={(e) => setToolPass(e.target.value)} placeholder={`Passphrase (defaults to vault passphrase)`} />
              <button className="btn btn-sm" onClick={() => doTool('encrypt')} disabled={!!toolBusy}>{toolBusy === 'encrypt' ? <Spinner /> : <Lock size={13} />} Encrypt</button>
              <button className="btn btn-sm" onClick={() => doTool('decrypt')} disabled={!!toolBusy}>{toolBusy === 'decrypt' ? <Spinner /> : <Unlock size={13} />} Decrypt</button>
            </div>
            {toolOut && (
              <div className="mt-3">
                <textarea className="field min-h-24 resize-y font-mono text-[11px]" readOnly value={toolOut} onFocus={(e) => e.target.select()} />
                <button className="btn btn-sm mt-2" onClick={() => copy(toolOut)}><Copy size={12} /> Copy output</button>
              </div>
            )}
            <p className="mt-2 text-xs text-mute">A share package contains only ciphertext, IV, salt and iteration count. The passphrase is required to read it.</p>
          </Panel>

          <Panel title={<span className="flex items-center gap-2"><Import size={15} />Import a shared package</span>}>
            <Field label="ISHVAULT1 package">
              <textarea className="field min-h-24 resize-y font-mono text-[11px]" value={importCode} onChange={(e) => setImportCode(e.target.value)} placeholder="ISHVAULT1:…" />
            </Field>
            <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto]">
              <input className="field" type="password" value={importPass} onChange={(e) => setImportPass(e.target.value)} placeholder="Passphrase (defaults to this vault passphrase)" />
              <button className="btn btn-sm" onClick={doImport} disabled={!!toolBusy}>{toolBusy === 'import' ? <Spinner /> : <Import size={13} />} Decrypt package</button>
            </div>
            {imported && (
              <div className="mt-3 rounded-lg border border-line bg-raised/40 p-3">
                <div className="text-sm font-medium">{imported.title}</div>
                <pre className="mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap break-words font-mono text-xs text-mute">{imported.body}</pre>
                <div className="mt-2 flex gap-2">
                  <button className="btn btn-sm btn-primary" onClick={saveImported}><Plus size={12} /> Open in editor</button>
                  <button className="btn btn-sm" onClick={() => setImported(null)}>Discard</button>
                </div>
              </div>
            )}
          </Panel>
        </div>
      </div>

      <Modal open={!!qr} onClose={() => setQr(null)} title={`Encrypted QR · ${qr?.title || ''}`}
        footer={<>{qr && <a className="btn" href={qr.dataUrl} download={`ish-vault-${Date.now()}.png`}><Download size={14} /> Download PNG</a>}<button className="btn" onClick={() => setQr(null)}>Close</button></>}>
        {qr && (
          <div className="text-center">
            <img src={qr.dataUrl} alt="Encrypted vault QR code" className="mx-auto rounded-lg border border-line bg-white p-2" width={300} height={300} />
            <p className="mt-3 text-xs text-mute">This QR contains the encrypted package only. The recipient still needs the passphrase. Do not share both together over the same channel.</p>
          </div>
        )}
      </Modal>

      <Confirm open={!!del} title="Delete this secret?" message={<>“{del ? decrypted[del.id]?.title || 'Encrypted item' : ''}” will be permanently removed. This cannot be undone.</>}
        onCancel={() => setDel(null)} onConfirm={() => { if (del) { db.remove('vault', del.id); db.log('vault.delete', 'Deleted a vault item', { id: del.id }); setDel(null); toast('Secret deleted'); } }} />

      <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-raised/40 p-3 text-xs text-mute">
        <Sparkles size={14} className="text-accent" />
        <span><b className="text-ink">Security note:</b> the vault protects data at rest in localStorage. Any script running on this origin could read the ciphertext, but not decrypt it without the passphrase. XSS is still the main risk; keep the app updated and avoid untrusted browser extensions.</span>
      </div>
    </>
  );
}
