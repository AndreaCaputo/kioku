// Dal lettore di Tavola di Davide Cataldo, adattato a Kioku.
// Lettore: pagina singola, doppia (in orizzontale) e scorrimento verticale; destra→sinistra; zoom con due dita
// e doppio tocco; barre che compaiono e scompaiono con un tocco; progresso salvato a ogni cambio pagina.
import * as lib from './libreria.js';
import { openSource } from './sources.js';
import { buildSpreads, spreadIndexOf, formatNumber } from './domain.js';
import { icon, esc, actionSheet } from './ui.js';

let current = null;
export const readerVolume = () => current?.volumeId ?? null;
export function openReader(volumeId, opts) {
  const root = document.getElementById('reader');
  current?.destroy();
  root.hidden = false;
  current = new Reader(root, volumeId, opts);
  current.init().catch((e) => current?.fail(e));
}

/** Chiude e restituisce l'esito della lettura, se il capitolo è finito proprio ora. */
export async function closeReader() {
  const left = current?.leave().catch(() => null);
  current?.destroy();
  current = null;
  const root = document.getElementById('reader');
  root.hidden = true;
  root.innerHTML = '';
  root.className = 'reader';
  return left;
}

export const volLabel = (v) => {
  const n = formatNumber(v.number);
  return n == null ? v.fileName.replace(/\.[^.]+$/, '') : `${v.kind === 'vol' ? 'Volume' : 'Capitolo'} ${n}${v.to ? `-${v.to}` : ''}`;
};

class Reader {
  constructor(root, volumeId, opts) {
    // opts: { title, direction, mode, toast, onExit, onFinish, onChapter, onUndo }
    this.root = root; this.volumeId = volumeId; this.opts = opts; this.onExit = opts.onExit; this.toast = opts.toast;
    this.cache = new Map(); // pagina → { promise, url }
    this.page = 0; this.spreadIdx = 0;
    this.zoom = { s: 1, x: 0, y: 0 };
    this.cleanup = [];
    this.alive = true;
  }

  // ---------- Avvio ----------
  async init() {
    this.root.innerHTML = '<div class="stage"><div class="spread"><div class="loading"></div></div></div>';
    this.vol = await lib.getVolume(this.volumeId);
    if (!this.vol) throw new Error('Volume non trovato.');
    const prefs = await lib.getPrefs(this.vol.mediaId);
    const blob = await lib.getFile(this.volumeId);
    if (!blob) throw new Error('Copia del file non trovata: importalo di nuovo.');
    this.src = await openSource(blob, this.vol.format);
    if (!this.alive) { this.src.close(); return; }
    this.n = this.src.pageCount;
    const p = await lib.getProgress(this.volumeId);
    this.moved = !!p && !p.completed && this.n > 1 && p.page >= this.n - 1; // l'app era stata chiusa sull'ultima pagina
    // un volume completato si riapre dall'inizio
    this.page = p && !p.completed ? Math.min(p.page, this.n - 1) : 0;
    this.dir = prefs.direction ?? this.opts.direction;
    this.mode = prefs.mode ?? this.opts.mode;
    this.buildChrome();
    this.layout();
    this.listen();
    this.showChrome(true);
    this.hideTimer = setTimeout(() => this.showChrome(false), 2200);
    this.keepAwake();
  }

  // Lo schermo resta acceso mentre si legge
  async keepAwake() {
    try { this.lock = await navigator.wakeLock?.request('screen'); if (!this.alive) this.lock?.release(); } catch { /* facoltativo */ }
  }

  /** Il capitolo conta come letto quando si va oltre l'ultima pagina o si chiude stando sull'ultima. */
  finish() {
    this.finishing ??= lib.saveProgress(this.volumeId, this.n - 1, this.n, true).then(() => this.opts.onFinish(this.vol));
    return this.finishing;
  }
  async leave() {
    if (!this.n) return null;
    if (this.finishing) { await this.finishing; return null; } // il riquadro finale lo ha già detto
    if (this.page >= this.n - 1 && this.moved) return this.finish();
    await lib.saveProgress(this.volumeId, this.page, this.n);
    return null;
  }

  fail(e) {
    this.root.innerHTML = `<div class="endcard"><div class="box"><h3>Non riesco ad aprire il file</h3><p>${esc(e?.message ?? e)}</p>
      <button type="button" class="r-btn" data-exit>Torna indietro</button></div></div>`;
    this.root.querySelector('[data-exit]').onclick = () => this.onExit();
  }

  destroy() {
    this.alive = false;
    this.lock?.release?.().catch?.(() => {});
    clearTimeout(this.hideTimer); clearTimeout(this.tapTimer);
    this.cleanup.forEach((fn) => fn());
    this.io?.disconnect();
    for (const c of this.cache.values()) if (c.url) URL.revokeObjectURL(c.url);
    this.cache.clear();
    this.src?.close();
  }

  // ---------- Pagine (con cache limitata alle vicine) ----------
  maxSize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    return [Math.min(innerWidth * dpr, 2400), Math.min(innerHeight * dpr, 3200)];
  }

  load(i) {
    if (i < 0 || i >= this.n) return Promise.resolve(null);
    let c = this.cache.get(i);
    if (!c) {
      c = { url: null };
      c.promise = this.src.page(i, ...this.maxSize()).then((blob) => {
        if (!blob) throw new Error('Pagina mancante.');
        if (!this.cache.has(i) || !this.alive) return null;
        c.url = URL.createObjectURL(blob);
        return c.url;
      });
      c.promise.catch(() => {});
      this.cache.set(i, c);
    }
    return c.promise;
  }

  trimCache(center) {
    for (const [i, c] of this.cache) {
      if (i < center - 6 || i > center + 8) {
        if (c.url) URL.revokeObjectURL(c.url);
        this.cache.delete(i);
      }
    }
  }

  // ---------- Interfaccia ----------
  buildChrome() {
    const v = this.vol;
    this.root.innerHTML = `
      <div class="stage" id="r-stage"></div>
      <div class="rbar top">
        <button type="button" class="r-icon" data-r="exit" aria-label="Chiudi">${icon.back}</button>
        <div class="title">${esc(this.opts.title)}<small>${esc(volLabel(v))}</small></div>
        <button type="button" class="r-icon" data-r="more" aria-label="Altro">${icon.more}</button>
      </div>
      <div class="rbar bottom">
        <div class="slider-row"><span class="pg" id="r-pg"></span>
          <input class="pages" id="r-slider" type="range" min="1" max="${this.n}" step="1" aria-label="Pagina"></div>
        <div class="rtools">
          <button type="button" class="rtool" data-r="dir"></button>
          <button type="button" class="rtool" data-r="mode"></button>
        </div>
      </div>`;
    this.stage = this.root.querySelector('#r-stage');
    this.slider = this.root.querySelector('#r-slider');
    this.pgLabel = this.root.querySelector('#r-pg');
    this.root.querySelector('[data-r="exit"]').onclick = () => this.onExit();
    this.root.querySelector('[data-r="more"]').onclick = () => this.moreMenu();
    this.root.querySelector('[data-r="dir"]').onclick = () => this.setDirection(this.dir === 'rtl' ? 'ltr' : 'rtl');
    this.root.querySelector('[data-r="mode"]').onclick = () => this.chooseMode();
    this.slider.addEventListener('input', () => { this.pgLabel.textContent = `${this.slider.value} / ${this.n}`; });
    this.slider.addEventListener('change', () => this.goToPage(Number(this.slider.value) - 1));
    this.updateTools();
  }

  updateTools() {
    const d = this.root.querySelector('[data-r="dir"]'), m = this.root.querySelector('[data-r="mode"]');
    d.innerHTML = `${this.dir === 'rtl' ? icon.rtl : icon.ltr}<span>${this.dir === 'rtl' ? 'Da destra' : 'Da sinistra'}</span>`;
    const lab = { single: 'Singola', double: 'Doppia', vertical: 'Verticale' }[this.mode];
    m.innerHTML = `${icon[this.mode] ?? icon.single}<span>${lab}</span>`;
    this.slider.dir = this.dir === 'rtl' && this.mode !== 'vertical' ? 'rtl' : 'ltr';
  }

  showChrome(show = !this.chrome) {
    this.chrome = show;
    this.root.classList.toggle('chrome-hidden', !show);
    clearTimeout(this.hideTimer);
  }

  updateIndicator() {
    const spread = this.mode === 'vertical' ? [this.page] : this.spreads[this.spreadIdx];
    const label = spread.length > 1 ? `${spread[0] + 1}-${spread[1] + 1} / ${this.n}` : `${spread[0] + 1} / ${this.n}`;
    this.pgLabel.textContent = label;
    this.slider.value = String(spread[spread.length - 1] + 1);
  }

  async saveProgress(page) {
    if (this.page !== page) this.moved = true;
    this.page = page;
    try { if (!this.finishing) await lib.saveProgress(this.volumeId, page, this.n); } catch { /* riprova al prossimo cambio pagina */ }
  }

  // ---------- Impaginazione ----------
  layout() {
    this.io?.disconnect(); this.io = null;
    this.stage.innerHTML = '';
    this.stage.onscroll = null;
    this.resetZoom(false);
    this.stage.classList.toggle('vertical', this.mode === 'vertical');
    if (this.mode === 'vertical') return this.layoutVertical();
    const landscape = innerWidth > innerHeight;
    this.spreads = buildSpreads(this.n, this.mode === 'double' && landscape);
    this.spreadIdx = spreadIndexOf(this.spreads, this.page);
    this.stage.innerHTML = '<div class="track" style="position:absolute;inset:0"></div>';
    this.track = this.stage.firstChild;
    this.renderTrack();
  }

  /** Il pannello del volume è al centro; i vicini a ±100% (a destra il successivo se si legge da sinistra). */
  renderTrack() {
    const sign = this.dir === 'rtl' ? -1 : 1;
    this.track.style.transition = 'none';
    this.track.style.transform = 'translateX(0)';
    const make = (idx, offset) => {
      const el = document.createElement('div');
      el.className = 'spread';
      el.style.transform = `translateX(${offset * 100}%)`;
      el.style.transformOrigin = '0 0';
      if (idx < 0 || idx >= this.spreads.length) return el;
      const pages = this.spreads[idx];
      if (pages.length > 1) el.classList.add('two');
      if (this.dir === 'rtl') el.classList.add('rtl');
      for (const p of pages) {
        const img = document.createElement('img');
        img.alt = `Pagina ${p + 1}`;
        img.decoding = 'async';
        img.draggable = false;
        el.appendChild(img);
        const spinner = document.createElement('div');
        spinner.className = 'loading';
        el.appendChild(spinner);
        img.style.display = 'none';
        this.load(p).then((url) => {
          if (!url) return;
          img.src = url;
          img.style.display = '';
          spinner.remove();
        }, (e) => { spinner.outerHTML = `<div class="page-error">Pagina ${p + 1} non leggibile.<br>${esc(e?.message ?? '')}</div>`; img.remove(); });
      }
      return el;
    };
    this.track.replaceChildren(
      make(this.spreadIdx - 1, -sign),
      (this.panel = make(this.spreadIdx, 0)),
      make(this.spreadIdx + 1, sign),
    );
    this.panel.classList.add('current');
    this.updateIndicator();
    const spread = this.spreads[this.spreadIdx];
    this.saveProgress(spread[spread.length - 1]);
    // precarica la tavola dopo la successiva e libera le lontane
    (this.spreads[this.spreadIdx + 2] ?? []).forEach((p) => this.load(p));
    this.trimCache(spread[0]);
  }

  goToSpread(idx, animate = true) {
    if (idx < 0) return this.toast('Sei alla prima pagina');
    if (idx >= this.spreads.length) return this.showEnd();
    if (idx === this.spreadIdx) return;
    const forward = idx > this.spreadIdx;
    if (animate && Math.abs(idx - this.spreadIdx) === 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const sign = this.dir === 'rtl' ? -1 : 1;
      this.animateTrack(forward ? -sign * 100 : sign * 100, () => { this.spreadIdx = idx; this.renderTrack(); });
    } else {
      this.spreadIdx = idx;
      this.renderTrack();
    }
  }

  animateTrack(percent, then) {
    this.animating = true;
    this.track.style.transition = 'transform .22s cubic-bezier(.2,.7,.2,1)';
    this.track.style.transform = `translateX(${percent}%)`;
    const done = () => { this.animating = false; this.track.removeEventListener('transitionend', done); clearTimeout(t); then?.(); };
    const t = setTimeout(done, 300);
    this.track.addEventListener('transitionend', done);
  }

  next() { this.mode === 'vertical' ? this.scrollBy(1) : this.goToSpread(this.spreadIdx + 1); }
  prev() { this.mode === 'vertical' ? this.scrollBy(-1) : this.goToSpread(this.spreadIdx - 1); }

  goToPage(p) {
    p = Math.max(0, Math.min(this.n - 1, p));
    if (this.mode === 'vertical') { this.page = p; this.scrollToPage(p); return; }
    this.resetZoom(false);
    this.goToSpread(spreadIndexOf(this.spreads, p), false);
  }

  // ---------- Verticale ----------
  layoutVertical() {
    const box = document.createElement('div');
    box.className = 'vscroll';
    this.stage.appendChild(box);
    this.vbox = box;
    this.ratio = this.ratio ?? 1.5;
    this.vpages = [];
    for (let i = 0; i < this.n; i++) {
      const d = document.createElement('div');
      d.className = 'vpage';
      d.dataset.i = i;
      d.style.aspectRatio = `1 / ${this.ratio}`;
      box.appendChild(d);
      this.vpages.push(d);
    }
    const foot = document.createElement('div');
    foot.className = 'vfoot';
    foot.innerHTML = '<button type="button" class="r-btn">Ho finito, continua</button>';
    foot.firstChild.onclick = () => this.showEnd();
    box.appendChild(foot);
    this.io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) this.fillVPage(Number(e.target.dataset.i));
    }, { root: box, rootMargin: '150% 0px' });
    this.vpages.forEach((d) => this.io.observe(d));
    let ticking = false;
    box.onscroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => { ticking = false; this.onVScroll(); });
    };
    // prima la pagina salvata (per conoscere le proporzioni), poi lo scorrimento
    this.fillVPage(this.page).finally(() => this.scrollToPage(this.page));
  }

  async fillVPage(i) {
    const d = this.vpages?.[i];
    if (!d || d.firstChild) return;
    const img = document.createElement('img');
    img.alt = `Pagina ${i + 1}`;
    img.draggable = false;
    d.appendChild(img);
    try {
      const url = await this.load(i);
      if (!url || !this.alive) return;
      await new Promise((res) => { img.onload = res; img.onerror = res; img.src = url; });
      if (img.naturalWidth) {
        const r = img.naturalHeight / img.naturalWidth;
        // mantiene la posizione se la pagina sopra cambia altezza
        const before = d.offsetTop < this.vbox.scrollTop ? d.offsetHeight : null;
        d.style.aspectRatio = `${img.naturalWidth} / ${img.naturalHeight}`;
        if (before != null) this.vbox.scrollTop += d.offsetHeight - before;
        if (i === this.page && !this.ratioSet) { this.ratioSet = true; this.ratio = r; this.vpages.forEach((x) => { if (!x.firstChild) x.style.aspectRatio = `1 / ${r}`; }); }
      }
    } catch {
      d.innerHTML = `<div class="page-error" style="padding:40px;text-align:center;color:#bbb">Pagina ${i + 1} non leggibile.</div>`;
    }
  }

  scrollToPage(p) {
    const d = this.vpages?.[p];
    if (d) this.vbox.scrollTop = d.offsetTop;
    this.onVScroll();
  }

  scrollBy(dir) {
    this.vbox.scrollBy({ top: dir * this.vbox.clientHeight * 0.85, behavior: 'smooth' });
  }

  onVScroll() {
    const box = this.vbox;
    if (!box) return;
    const y = box.scrollTop + box.clientHeight * 0.3;
    let lo = 0, hi = this.vpages.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (this.vpages[mid].offsetTop <= y) lo = mid; else hi = mid - 1; }
    const atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 4;
    const page = atEnd ? this.n - 1 : lo;
    if (page !== this.page || !this.vSaved) {
      this.vSaved = true;
      this.saveProgress(page);
      this.updateIndicator();
      // libera le immagini lontane, mantenendo l'altezza dei riquadri
      for (const [i, c] of this.cache) {
        if (Math.abs(i - page) > 10) {
          const d = this.vpages[i];
          if (d) d.replaceChildren();
          if (c.url) URL.revokeObjectURL(c.url);
          this.cache.delete(i);
          if (d) { this.io.unobserve(d); this.io.observe(d); }
        }
      }
    }
  }

  // ---------- Zoom ----------
  applyZoom() {
    if (!this.panel) return;
    const { s, x, y } = this.zoom;
    this.panel.style.transform = s === 1 ? 'translateX(0)' : `translate(${x}px, ${y}px) scale(${s})`;
  }

  resetZoom(animate = true) {
    this.zoom = { s: 1, x: 0, y: 0 };
    if (this.panel) {
      this.panel.style.transition = animate ? 'transform .2s ease-out' : 'none';
      this.applyZoom();
      setTimeout(() => { if (this.panel) this.panel.style.transition = 'none'; }, 220);
    }
  }

  clampZoom() {
    const { s } = this.zoom;
    const w = this.stage.clientWidth, h = this.stage.clientHeight;
    this.zoom.x = Math.min(0, Math.max(w - w * s, this.zoom.x));
    this.zoom.y = Math.min(0, Math.max(h - h * s, this.zoom.y));
  }

  zoomAt(px, py, s) {
    const z = this.zoom;
    const k = s / z.s;
    z.x = px - (px - z.x) * k;
    z.y = py - (py - z.y) * k;
    z.s = s;
    this.clampZoom();
  }

  // ---------- Gesti ----------
  listen() {
    const on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); this.cleanup.push(() => target.removeEventListener(type, fn, opts)); };
    const pointers = new Map();
    let start = null, drag = false, pinch = null, pan = null;

    on(this.stage, 'pointerdown', (e) => {
      if (this.mode === 'vertical') { start = { x: e.clientX, y: e.clientY, t: Date.now() }; return; }
      this.stage.setPointerCapture?.(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: this.zoom.s, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, x: this.zoom.x, y: this.zoom.y };
        drag = false; start = null;
        this.track.style.transition = 'none'; this.track.style.transform = 'translateX(0)';
      } else if (pointers.size === 1) {
        start = { x: e.clientX, y: e.clientY, t: Date.now() };
        pan = this.zoom.s > 1 ? { x: this.zoom.x, y: this.zoom.y } : null;
      }
    });

    on(this.stage, 'pointermove', (e) => {
      if (this.mode === 'vertical' || !pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size >= 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const s = Math.min(5, Math.max(0.8, pinch.s * (d / pinch.d)));
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        // il punto sotto le dita resta fermo
        this.zoom.x = mx - (pinch.mx - pinch.x) * (s / pinch.s);
        this.zoom.y = my - (pinch.my - pinch.y) * (s / pinch.s);
        this.zoom.s = s;
        if (s >= 1) this.clampZoom();
        this.applyZoom();
        return;
      }
      if (!start || this.animating) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (pan) {
        this.zoom.x = pan.x + dx; this.zoom.y = pan.y + dy;
        this.clampZoom(); this.applyZoom();
        return;
      }
      if (!drag && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) drag = true;
      if (drag) {
        const w = this.stage.clientWidth;
        this.track.style.transition = 'none';
        this.track.style.transform = `translateX(${(dx / w) * 100}%)`;
      }
    });

    const end = (e) => {
      if (this.mode === 'vertical') {
        if (start && !e.target.closest('.vfoot') && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 10 && Date.now() - start.t < 400) this.showChrome();
        start = null;
        return;
      }
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      if (pinch) {
        if (pointers.size < 2) {
          pinch = null;
          if (this.zoom.s < 1.05) this.resetZoom();
          else { this.clampZoom(); this.applyZoom(); }
          // con un dito ancora appoggiato si continua a spostare
          if (pointers.size === 1) { const p = [...pointers.values()][0]; start = { x: p.x, y: p.y, t: 0 }; pan = { x: this.zoom.x, y: this.zoom.y }; }
          else start = null;
        }
        return;
      }
      if (!start) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      const quick = Date.now() - start.t < 300;
      if (drag) {
        drag = false;
        const w = this.stage.clientWidth;
        const sign = this.dir === 'rtl' ? -1 : 1;
        const threshold = quick ? 30 : w * 0.25;
        if (Math.abs(dx) > threshold) {
          const forward = dx * sign < 0;
          const target = this.spreadIdx + (forward ? 1 : -1);
          if (target >= 0 && target < this.spreads.length) {
            this.animateTrack(dx < 0 ? -100 : 100, () => { this.spreadIdx = target; this.renderTrack(); });
          } else {
            this.animateTrack(0);
            if (target >= this.spreads.length) this.showEnd();
          }
        } else this.animateTrack(0);
      } else if (Math.hypot(dx, dy) < 10 && quick) this.onTap(e.clientX, e.clientY);
      start = null; pan = null;
    };
    on(this.stage, 'pointerup', end);
    on(this.stage, 'pointercancel', (e) => { pointers.delete(e.pointerId); pinch = null; drag = false; start = null; if (this.track) this.animateTrack(0); });

    on(window, 'keydown', (e) => {
      if (this.root.inert || this.root.querySelector('.r-scrim, .endcard') || e.target.matches?.('input')) return;
      const fwd = this.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight', back = this.dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
      if (e.key === fwd || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); this.next(); }
      else if (e.key === back || e.key === 'PageUp') { e.preventDefault(); this.prev(); }
    });

    let resizeTimer = 0;
    on(window, 'resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { if (this.mode !== 'vertical') this.layout(); }, 150);
    });
    on(document, 'visibilitychange', () => { if (!document.hidden) this.keepAwake(); else if (!this.finishing) lib.saveProgress(this.volumeId, this.page, this.n).catch(() => {}); });
  }

  onTap(x, y) {
    const w = this.stage.clientWidth;
    const zone = x < w * 0.3 ? 'left' : x > w * 0.7 ? 'right' : 'center';
    const zoomed = this.zoom.s > 1;
    const now = Date.now();
    // doppio tocco: ingrandisce o torna all'intera pagina
    if (this.lastTap && now - this.lastTap.t < 280 && Math.hypot(x - this.lastTap.x, y - this.lastTap.y) < 40) {
      clearTimeout(this.tapTimer);
      this.lastTap = null;
      if (zoomed) this.resetZoom();
      else {
        this.zoomAt(x, y - this.stage.getBoundingClientRect().top, 2.5);
        this.panel.style.transition = 'transform .2s ease-out'; this.applyZoom();
        setTimeout(() => { if (this.panel) this.panel.style.transition = 'none'; }, 220);
      }
      return;
    }
    this.lastTap = { t: now, x, y };
    if (!zoomed && zone !== 'center') {
      // ai lati si gira subito pagina: il doppio tocco vale solo al centro
      this.lastTap = null;
      const forward = (zone === 'right') === (this.dir !== 'rtl');
      forward ? this.next() : this.prev();
      if (this.chrome) this.showChrome(false);
      return;
    }
    clearTimeout(this.tapTimer);
    this.tapTimer = setTimeout(() => { this.lastTap = null; this.showChrome(); }, 280);
  }

  // ---------- Fine capitolo ----------
  async showEnd() {
    if (this.root.querySelector('.endcard') || this.ending) return;
    this.ending = true;
    const res = await this.finish().catch(() => ({ text: 'Non sono riuscito a segnare il capitolo.' }));
    const vols = await lib.volumesOf(this.vol.mediaId);
    this.ending = false;
    if (!this.alive) return;
    const i = vols.findIndex((v) => v.id === this.volumeId);
    const next = vols[i + 1]?.kind === this.vol.kind ? vols[i + 1] : null;
    const card = document.createElement('div');
    card.className = 'endcard';
    card.innerHTML = `<div class="box"><h3>${esc(volLabel(this.vol))} finito</h3><p class="msg-end" role="status">${esc(res.text)}</p>
      ${res.ask ? `<form class="ask"><label for="r-chap">A che capitolo sei arrivato?</label><div><input id="r-chap" type="number" inputmode="numeric" min="0" value="${res.ask.value || ''}"><button class="r-btn soft">Segna</button></div></form>` : ''}
      ${next ? `<button type="button" class="r-btn" data-e="next">Leggi ${esc(volLabel(next).toLowerCase())}</button>` : ''}
      <button type="button" class="r-btn${next ? ' soft' : ''}" data-e="exit">Chiudi</button>
      ${res.undo ? '<button type="button" class="r-btn soft" data-e="undo">Non segnarlo</button>' : ''}</div>`;
    this.root.appendChild(card);
    const say = (t) => { card.querySelector('.msg-end').textContent = t; };
    card.querySelector('form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const n = parseInt(card.querySelector('#r-chap').value, 10);
      if (n > 0) { const out = this.opts.onChapter(this.vol, n); say(out.text); if (!out.ask) e.target.remove(); }
    });
    card.addEventListener('click', (e) => {
      const a = e.target.closest('[data-e]')?.dataset.e;
      if (a === 'next') openReader(next.id, this.opts);
      else if (a === 'exit') this.onExit();
      else if (a === 'undo') { say(res.undo()); e.target.closest('[data-e]').remove(); }
      else if (e.target === card) card.remove();
    });
    card.querySelector('[data-e]').focus();
  }

  // ---------- Opzioni ----------
  async setDirection(dir) {
    this.dir = dir;
    await lib.setPrefs(this.vol.mediaId, { direction: dir });
    this.updateTools();
    if (this.mode !== 'vertical') this.renderTrack();
    this.toast(dir === 'rtl' ? 'Lettura da destra a sinistra' : 'Lettura da sinistra a destra');
  }

  chooseMode() {
    const set = async (mode) => {
      if (this.mode === 'vertical' && this.vbox) this.onVScroll();
      this.mode = mode;
      await lib.setPrefs(this.vol.mediaId, { mode });
      this.vbox = null; this.vpages = null; this.ratioSet = false;
      this.updateTools();
      this.layout();
      if (mode === 'double' && innerWidth <= innerHeight) this.toast('La doppia pagina compare in orizzontale');
    };
    actionSheet('Modalità di lettura (per questo titolo)', [
      { label: 'Pagina singola', icon: 'single', checked: this.mode === 'single', run: () => set('single') },
      { label: 'Doppia pagina (in orizzontale)', icon: 'double', checked: this.mode === 'double', run: () => set('double') },
      { label: 'Scorrimento verticale', icon: 'vertical', checked: this.mode === 'vertical', run: () => set('vertical') },
    ]);
  }

  moreMenu() {
    actionSheet(volLabel(this.vol), [
      { label: 'Vai alla prima pagina', icon: 'up', run: () => this.goToPage(0) },
      { label: 'Segna come letto', icon: 'check', run: () => this.showEnd() },
    ]);
  }
}
