// Tiny rendering helpers: escaped templates, one sheet, one toast, action registry.
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = s => new Raw(s);
const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const val = v => (v == null || v === false || v === true ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(val).join('') : String(v).replace(/[&<>"']/g, c => MAP[c]));
export const html = (parts, ...vals) => raw(parts.reduce((out, p, i) => out + p + (i < vals.length ? val(vals[i]) : ''), ''));
export const icon = (id, cls = '') => raw(`<svg class="i ${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`);

export const actions = {};  // data-act="name"    -> click
export const changes = {};  // data-change="name" -> change
export const submits = {};  // data-submit="name" -> form submit

const dlg = document.getElementById('sheet');
let sheet = null;
export function openSheet(render, opts = {}) {
  sheet = { render, ...opts };
  dlg.className = `sheet ${opts.cls ?? ''}`;
  dlg.innerHTML = render();
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
  dlg.focus({ preventScroll: true });
  document.documentElement.classList.add('locked');
  opts.onMount?.(dlg);
}
export function redrawSheet() { if (sheet) { dlg.innerHTML = sheet.render(); sheet.onMount?.(dlg); } }
// Tidy up at once. The browser's own close event comes later, and must not touch a sheet opened since.
function tidy() {
  const s = sheet; if (!s) return;
  sheet = null; dlg.innerHTML = '';
  document.documentElement.classList.remove('locked');
  s.onClose?.();
}
export function closeSheet() { tidy(); if (dlg.open) dlg.close(); }
dlg.addEventListener('close', () => { if (!dlg.open) tidy(); });
dlg.addEventListener('click', e => { if (e.target === dlg) closeSheet(); });
actions['sheet-close'] = closeSheet;

let toastTimer;
export function toast(text, { act, label, ms = act ? 0 : 2600 } = {}) {
  document.getElementById('toast')?.remove();
  const el = document.createElement('div');
  el.id = 'toast'; el.setAttribute('role', 'status');
  el.innerHTML = html`<span>${text}</span>${act && html`<button data-act="${act}">${label}</button>`}`;
  (dlg.open ? dlg : document.body).append(el);
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(() => el.remove(), ms);
}
let undo = null;
export function offerUndo(text, fn) { undo = fn; toast(text, { act: 'undo', label: 'Undo', ms: 7000 }); }
actions.undo = () => { const fn = undo; undo = null; document.getElementById('toast')?.remove(); fn?.(); };
// Shows what to fix right under the field, and takes you there.
export function fail(form, name, text) {
  clearFail(form);
  const input = form.elements[name], field = input.closest('.field');
  input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', 'field-error');
  (field.parentElement === form ? field : field.parentElement).insertAdjacentHTML('afterend', html`<p class="err" id="field-error" role="alert">${icon('alert')}${text}</p>`);
  input.focus();
}
export function clearFail(form) {
  form.querySelector('#field-error')?.remove();
  for (const i of form.querySelectorAll('[aria-invalid]')) { i.removeAttribute('aria-invalid'); i.removeAttribute('aria-describedby'); }
}
export const formData = f => Object.fromEntries(new FormData(f));
export const sheetHead = (title, sub) => html`<header class="sheet-head"><div><h2>${title}</h2>${sub && html`<p>${sub}</p>`}</div>
  <button class="round" data-act="sheet-close" aria-label="Close">${icon('close')}</button></header>`;
