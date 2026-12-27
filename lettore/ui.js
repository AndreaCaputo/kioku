// Icone e menu del lettore (da Tavola di Davide Cataldo, adattati a Kioku).
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const icon = {
  back: svg('<path d="m15 18-6-6 6-6"/>'),
  more: svg('<circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/>'),
  check: svg('<path d="M20 6 9 17l-5-5"/>'),
  up: svg('<path d="m18 15-6-6-6 6"/>'),
  ltr: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  rtl: svg('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
  single: svg('<rect x="7" y="3" width="10" height="18" rx="1.5"/>'),
  double: svg('<rect x="2.5" y="4" width="9" height="16" rx="1.5"/><rect x="12.5" y="4" width="9" height="16" rx="1.5"/>'),
  vertical: svg('<rect x="6" y="2" width="12" height="9" rx="1.5"/><rect x="6" y="13" width="12" height="9" rx="1.5"/>'),
};
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Menu dal basso dentro il lettore. options: [{ label, icon, checked, run }] */
export function actionSheet(title, options) {
  const scrim = document.createElement('div');
  scrim.className = 'r-scrim';
  scrim.innerHTML = `<div class="r-sheet" role="dialog" aria-label="${esc(title)}"><h3>${esc(title)}</h3>${options.map((o, i) =>
    `<button type="button" class="r-opt" data-i="${i}">${icon[o.icon] ?? ''}<span>${esc(o.label)}</span>${o.checked ? `<span class="ck">${icon.check}</span>` : ''}</button>`).join('')}</div>`;
  scrim.addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]');
    if (!b && e.target !== scrim) return;
    scrim.remove();
    if (b) options[+b.dataset.i].run();
  });
  document.getElementById('reader').appendChild(scrim);
  scrim.querySelector('button').focus();
}
