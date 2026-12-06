import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, Loader2, X } from 'lucide-react';
import { subscribe, dismiss, installValidationNotes } from '../lib/notify.js';

const ICONS = { success: CheckCircle2, error: AlertTriangle, info: Info, loading: Loader2 };

export default function Notifications() {
  const [state, setState] = useState({ items: [], dialog: null });
  const confirmRef = useRef(null);
  useEffect(() => subscribe(setState), []);
  useEffect(() => installValidationNotes(), []);
  const { items, dialog } = state;

  useEffect(() => {
    if (!dialog) return;
    confirmRef.current?.focus();
    const onKey = e => { if (e.key === 'Escape') dialog.resolve(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog]);

  return (
    <>
      <div className="ac-toasts" role="status" aria-live="polite">
        {items.map(t => {
          const Icon = ICONS[t.tone] || Info;
          return (
            <div key={t.id} className={`ac-toast tone-${t.tone}`}>
              <Icon size={16} className={t.tone === 'loading' ? 'spin' : ''} />
              <div>{t.title && <strong>{t.title}</strong>}<span>{t.message}</span></div>
              {t.tone !== 'loading' && <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)}><X size={14} /></button>}
            </div>
          );
        })}
      </div>
      {dialog && (
        <div className="ac-dialog-backdrop" onClick={() => dialog.resolve(false)}>
          <div className="ac-dialog" role="alertdialog" aria-modal="true" aria-labelledby="ac-dialog-title" onClick={e => e.stopPropagation()}>
            <h3 id="ac-dialog-title">{dialog.title}</h3>
            <p>{dialog.message}</p>
            <div className="ac-dialog-actions">
              <button type="button" className="btn" onClick={() => dialog.resolve(false)}>{dialog.cancelText}</button>
              <button type="button" ref={confirmRef} className={`btn ${dialog.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => dialog.resolve(true)}>{dialog.confirmText}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
