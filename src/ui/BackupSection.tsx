import { useRef, useState } from 'react';
import { useT } from '../i18n';
import { downloadBackup, parseBackup, restoreBackup } from '../state/backup';

export function BackupSection() {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setMsg(null);
    try {
      const b = parseBackup(await f.text());
      if (!confirm(t('backupConfirm'))) return;
      setBusy(true);
      await restoreBackup(b);
      setMsg({ text: t('backupDone'), bad: false });
      setTimeout(() => location.reload(), 800);
    } catch {
      setMsg({ text: t('backupInvalid'), bad: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h2>{t('backup')}</h2>
      <p className="muted small" style={{ marginTop: 0 }}>{t('backupHelp')}</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn" disabled={busy} onClick={() => void downloadBackup()}>⬇ {t('backupExport')}</button>
        <button className="btn" disabled={busy} onClick={() => fileRef.current?.click()}>⬆ {t('backupImport')}</button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void onFile(f); }} />
      </div>
      {msg && <p className="small" style={{ color: msg.bad ? 'var(--bad)' : 'var(--ok)' }}>{msg.text}</p>}
    </>
  );
}
