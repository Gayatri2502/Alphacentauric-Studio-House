// Themed notifications and confirmations, used instead of the browser's
// alert() and confirm() boxes so every message matches the workspace look.
//   toast('Lead saved')                         -> small note in the corner
//   toast('Could not send', { tone: 'error' })  -> error note
//   const id = toast('Sending…', { tone: 'loading' }); ... dismiss(id)
//   if (await ask('Delete this lead?', { confirmText: 'Delete', danger: true })) ...
let items = [];
let dialog = null;
const listeners = new Set();
let seq = 0;

const emit = () => listeners.forEach(fn => fn({ items, dialog }));

export function subscribe(fn) {
  listeners.add(fn);
  fn({ items, dialog });
  return () => listeners.delete(fn);
}

export function dismiss(id) {
  items = items.filter(t => t.id !== id);
  emit();
}

export function toast(message, { tone = 'success', title, duration } = {}) {
  const id = ++seq;
  items = [...items.filter(t => t.message !== message), { id, message, tone, title }].slice(-4);
  emit();
  const ms = duration ?? (tone === 'loading' ? 0 : tone === 'error' ? 6000 : 3500);
  if (ms) setTimeout(() => dismiss(id), ms);
  return id;
}

// Replaces a loading toast with its outcome.
export function settle(id, message, tone = 'success') {
  dismiss(id);
  return toast(message, { tone });
}

export function ask(message, { title = 'Please confirm', confirmText = 'Confirm', cancelText = 'Cancel', danger = false } = {}) {
  return new Promise(resolve => {
    if (dialog) dialog.resolve(false);
    dialog = { message, title, confirmText, cancelText, danger, resolve: value => { dialog = null; emit(); resolve(value); } };
    emit();
  });
}

// Shows one themed note for the first invalid form field, instead of the
// browser's own validation bubble.
export function installValidationNotes(root = document) {
  let last = 0;
  const onInvalid = event => {
    const el = event.target;
    if (!(el instanceof HTMLElement)) return;
    event.preventDefault();
    el.classList.add('field-invalid');
    const clear = () => { el.classList.remove('field-invalid'); el.removeEventListener('input', clear); };
    el.addEventListener('input', clear);
    const now = Date.now();
    if (now - last < 400) return;
    last = now;
    el.focus({ preventScroll: false });
    const label = el.closest('label')?.childNodes[0]?.textContent?.trim() || el.getAttribute('aria-label') || el.getAttribute('placeholder') || 'This field';
    toast(`${label}: ${el.validationMessage}`, { tone: 'error', title: 'Check this field' });
  };
  root.addEventListener('invalid', onInvalid, true);
  return () => root.removeEventListener('invalid', onInvalid, true);
}
