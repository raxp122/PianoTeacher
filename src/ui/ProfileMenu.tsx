import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import {
  activeProfile, createProfile, DEFAULT_ID, deleteProfile, profiles, renameProfile, switchProfile, type Profile,
} from '../state/profile';

export function ProfileMenu() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [, force] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const me = activeProfile();
  const name = (p: Profile) => p.name || t('profileMe');

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);

  return (
    <div className="popover-wrap" ref={ref}>
      <button className="avatar-btn" onClick={() => setOpen((v) => !v)} aria-expanded={open} title={`${t('profile')}: ${name(me)}`}>
        <span className="avatar" style={{ background: me.color }}>{name(me).slice(0, 1).toUpperCase()}</span>
      </button>
      {open && (
        <div className="popover profile-pop">
          <div className="row muted small">{t('profiles')}</div>
          {profiles().map((p) => (
            <div key={p.id} className="row profile-row">
              <button className="profile-pick" onClick={() => switchProfile(p.id)} aria-current={p.id === me.id}>
                <span className="avatar" style={{ background: p.color }}>{name(p).slice(0, 1).toUpperCase()}</span>
                <span className="label">{name(p)}</span>
                {p.id === me.id && <span className="badge accent">{t('profileActive')}</span>}
              </button>
              <button className="btn ghost small" title={t('rename')} onClick={() => {
                const n = prompt(t('rename'), name(p));
                if (n?.trim()) { renameProfile(p.id, n); force((x) => x + 1); }
              }}>✎</button>
              {p.id !== DEFAULT_ID && p.id !== me.id && (
                <button className="btn ghost small" title={t('delete')} onClick={() => {
                  if (confirm(t('profileDeleteConfirm').replace('%s', name(p)))) { deleteProfile(p.id); force((x) => x + 1); }
                }}>✕</button>
              )}
            </div>
          ))}
          <div className="row">
            <button className="btn small" onClick={() => {
              const n = prompt(t('profileNewName'));
              if (n?.trim()) switchProfile(createProfile(n).id);
            }}>+ {t('profileNew')}</button>
          </div>
          <div className="row muted small">{t('profileHelp')}</div>
        </div>
      )}
    </div>
  );
}
