'use strict';
/* Liquid glass for the LectureNotes site (no libraries).
   Every element with [data-glass] gets a displacement map drawn for its exact size and corner radius. In Chromium the
   element's backdrop-filter points at an SVG filter that bends what is behind it through that map: a pane only bends
   light near its rim, data-glass="lens" magnifies like a drop of water. Other browsers keep the plain blur from
   site.css. On top of that: the rim highlight turns toward the pointer (--spec), and [data-magnet] controls lean
   toward it. Pointer effects are off for touch and for reduced motion. Maps are rebuilt once a resize settles. window.LG.refresh() re-measures. */
(function glass() {
  const NS = 'http://www.w3.org/2000/svg';
  const brands = (navigator.userAgentData && navigator.userAgentData.brands) || [];
  const refract = brands.some((b) => /Chromium/.test(b.brand)) && window.CSS && CSS.supports('backdrop-filter', 'url(#a)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  document.documentElement.classList.toggle('lg-refract', refract);

  let defs = null, count = 0;
  function host() {
    if (defs) return defs;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
    defs = document.createElementNS(NS, 'defs');
    svg.appendChild(defs); document.body.appendChild(svg);
    return defs;
  }

  // R and G carry the x and y offset of the pixel to sample, 128 meaning none
  function drawMap(w, h, radius, lens, bezel) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d'); const img = ctx.createImageData(w, h); const d = img.data;
    const hw = w / 2, hh = h / 2, R = Math.min(hw, hh);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const px = x + 0.5 - hw, py = y + 0.5 - hh;
        let ox = 0, oy = 0;
        if (lens) {
          const len = Math.hypot(px, py), rho = len / R;
          if (rho > 0 && rho < 1) { const m = 0.5 * rho + 0.5 * rho ** 6; ox = (-px / len) * m; oy = (-py / len) * m; }
        } else {
          const qx = Math.abs(px) - (hw - radius), qy = Math.abs(py) - (hh - radius);
          const inside = -(Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius);
          if (inside > 0 && inside < bezel) {
            let nx, ny;
            if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy); nx = (Math.sign(px) * qx) / l; ny = (Math.sign(py) * qy) / l; }
            else if (qx > qy) { nx = Math.sign(px); ny = 0; } else { nx = 0; ny = Math.sign(py); }
            const t = 1 - inside / bezel, m = t * t;
            ox = -nx * m; oy = -ny * m;
          }
        }
        const i = (y * w + x) * 4;
        d[i] = 128 + ox * 127; d[i + 1] = 128 + oy * 127; d[i + 2] = 128; d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c.toDataURL();
  }

  const state = new WeakMap();
  function build(el) {
    if (!refract) return;
    const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
    if (!w || !h) return;
    const prev = state.get(el);
    if (prev && prev.w === w && prev.h === h) return;
    const lens = el.dataset.glass === 'lens';
    const radius = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2);
    const bezel = lens ? 0 : Math.max(6, Math.min(+el.dataset.bezel || 18, h / 2, w / 2));
    const strength = +el.dataset.strength || (lens ? Math.round(Math.min(w, h) * 0.36) : 30);
    const blur = el.dataset.blur !== undefined ? +el.dataset.blur : (lens ? 0 : 1.6);
    let f = prev && prev.f;
    if (!f) { f = document.createElementNS(NS, 'filter'); f.id = 'lg' + (++count); host().appendChild(f); }
    for (const [k, v] of Object.entries({ x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' })) f.setAttribute(k, v);
    f.innerHTML = `<feImage href="${drawMap(w, h, radius, lens, bezel)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="raw"/>`
      + `<feGaussianBlur in="raw" stdDeviation="${lens ? 2 : 1}" result="map"/>`
      + `<feDisplacementMap in="SourceGraphic" in2="map" scale="${strength}" xChannelSelector="R" yChannelSelector="G" result="bent"/>`
      + `<feGaussianBlur in="bent" stdDeviation="${blur}" result="soft"/>`
      + `<feColorMatrix in="soft" type="saturate" values="${lens ? 1.25 : 1.6}"/>`;
    el.style.backdropFilter = `url(#${f.id})`;
    el.style.webkitBackdropFilter = 'none';
    state.set(el, { f, w, h });
  }

  const timers = new WeakMap();
  const later = (el) => { clearTimeout(timers.get(el)); timers.set(el, setTimeout(() => build(el), 140)); };
  const ro = window.ResizeObserver ? new ResizeObserver((es) => es.forEach((e) => later(e.target))) : null;
  const seen = new WeakSet();
  function scan() {
    for (const el of document.querySelectorAll('[data-glass]')) {
      if (seen.has(el)) { build(el); continue; }
      seen.add(el); build(el); if (ro) ro.observe(el);
    }
  }

  // rim highlight and magnetic controls follow the pointer
  let px = -1e5, py = -1e5, raf = 0;
  const near = (b, pad) => px > b.left - pad && px < b.right + pad && py > b.top - pad && py < b.bottom + pad;
  function follow() {
    raf = 0;
    if (reduced.matches) return;
    const vh = innerHeight;
    const glass = [...document.querySelectorAll('[data-glass]')].map((el) => [el, el.getBoundingClientRect()]).filter(([, b]) => b.bottom >= 0 && b.top <= vh);
    const mags = [...document.querySelectorAll('[data-magnet]')].map((el) => {
      const b = el.getBoundingClientRect(), [ox, oy] = el._lean || [0, 0];
      return [el, { left: b.left - ox, right: b.right - ox, top: b.top - oy, bottom: b.bottom - oy }];
    });
    for (const [el, b] of glass) {
      const a = Math.atan2(py - (b.top + b.height / 2), px - (b.left + b.width / 2));
      el.style.setProperty('--spec', ((a * 180) / Math.PI + 270).toFixed(1) + 'deg');
    }
    for (const [el, b] of mags) {
      if (near(b, 36)) {
        const lean = [(px - (b.left + b.right) / 2) * 0.16, (py - (b.top + b.bottom) / 2) * 0.22];
        el._lean = lean; el.style.translate = `${lean[0].toFixed(1)}px ${lean[1].toFixed(1)}px`;
      } else if (el._lean) { el._lean = null; el.style.translate = ''; }
    }
  }
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !fine.matches) return;
    px = e.clientX; py = e.clientY;
    if (!raf) raf = requestAnimationFrame(follow);
  }, { passive: true });
  // the pointer left the window: let magnets go
  document.documentElement.addEventListener('mouseleave', () => { px = py = -1e5; if (!raf) raf = requestAnimationFrame(follow); });

  window.LG = { refresh: scan, refract };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan); else scan();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(scan);
})();
