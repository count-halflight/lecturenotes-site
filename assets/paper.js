'use strict';
/* The desk paper behind the app (WebGL, no libraries).
   Drag across empty paper to cut it: the slit opens, then zips itself shut and leaves a faint stitched seam.
   Hold the mouse still on the paper to crumple it; let go and it smooths out again.
   Only empty background reacts (never text, buttons or cards). window.Paper lets Bookie do the same. */
(function paper() {
  const canvas = document.getElementById('paper');
  const KEY = 'lecturenotes.paper';
  const listeners = {};
  const emit = (ev, d) => (listeners[ev] || []).forEach((f) => { try { f(d); } catch (e) { console.error(e); } });
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };
  const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const api = {
    supported: () => false, enabled: () => false, setEnabled() {}, cut() {}, crumple() {}, isBackground: () => false,
    backgroundPoint: () => null, on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
  };
  window.Paper = api;
  if (!canvas) return;

  let gl = null;
  try { gl = canvas.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: false }); } catch { gl = null; }
  if (!gl) { canvas.remove(); return; }

  const MAXS = 64;
  const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const FS = `
precision highp float;
uniform vec2 uRes; uniform float uDpr; uniform vec3 uPaper; uniform vec4 uDot; uniform vec3 uGap; uniform float uDark;
uniform vec4 uCr[2]; uniform float uSeed[2]; uniform int uN; uniform vec4 uSeg[${MAXS}]; uniform vec4 uSegW[${MAXS}]; uniform vec4 uBox;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*noise(p);p*=2.03;a*=.5;}return v;}
vec2 hash2(vec2 p){return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453);}
float ridge(vec2 p){float v=0.,a=.55;for(int i=0;i<5;i++){float n=noise(p);n=1.-abs(n*2.-1.);v+=a*n*n*n;p=p*2.11+vec2(1.7,9.2);a*=.5;}return v;}
vec4 vor(vec2 x){vec2 n=floor(x),f=fract(x);float d1=8.,d2=8.;vec2 id=vec2(0.);
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(float(i),float(j));vec2 r=g+hash2(n+g)-f;float d=dot(r,r);
    if(d<d1){d2=d1;d1=d;id=n+g;}else if(d<d2){d2=d;}}
  return vec4(sqrt(d1),sqrt(d2)-sqrt(d1),hash2(id*1.37+3.1));}
void main(){
  vec2 p=vec2(gl_FragCoord.x,uRes.y*uDpr-gl_FragCoord.y)/uDpr;
  vec2 q=p; vec2 tilt=vec2(0.); float crease=0.; float press=0.;
  for(int i=0;i<2;i++){
    vec4 c=uCr[i];
    if(c.w>0.001){
      vec2 d=p-c.xy; float r=length(d);
      float f=1.-smoothstep(0.,c.z,r); f=f*f*(3.-2.*f);
      float s=c.w*f;
      if(s>0.001){
        q-=d*s*0.26;
        vec2 g=vec2(0.); float cl=1e4;
        for(int j=0;j<22;j++){
          float fj=float(j);
          vec2 hh=hash2(vec2(fj*7.13+uSeed[i]*31.,fj*3.7+uSeed[i]*17.));
          float ang=hh.x*6.2832;
          vec2 nrm=vec2(cos(ang),sin(ang));
          vec2 o=c.xy+(hash2(vec2(fj*1.9+uSeed[i]*5.,fj*2.3+1.))-.5)*c.z*1.2;
          float dd=dot(p-o,nrm);
          float lim=smoothstep(c.z*.9,0.,length(p-o-nrm*dd));
          g+=nrm*sign(dd)*(.08+.12*hh.y)*lim;
          cl=min(cl,abs(dd)+(1.-lim)*40.);
        }
        float micro=ridge((p+uSeed[i]*977.)/34.);
        vec2 rad=r>0.5?-d/r:vec2(0.);
        tilt+=s*(g+rad*.26*f+vec2(micro-.3)*.05);
        crease+=s*(1.-smoothstep(0.,1.6,cl));
        press=max(press,s);
      }
    }
  }
  float fib=fbm(q*vec2(.035,.012))*.6+fbm(q*.11)*.4;
  float grain=hash(floor(q*1.3));
  vec3 col=uPaper*(.972+.055*fib)+(grain-.5)*.016;
  vec2 g=mod(q,26.)-13.;
  col=mix(col,uDot.rgb,smoothstep(1.55,.7,length(g))*uDot.a);
  vec2 vc=p/max(uRes,vec2(1.))-.5; col*=1.-dot(vc,vc)*.12;
  if(press>.001){
    vec3 n=normalize(vec3(tilt*.9,1.));
    vec3 L=normalize(vec3(-.5,-.65,.85));
    float diff=dot(n,L)-L.z;
    col*=clamp(1.+diff*mix(.8,.6,uDark),.74,1.12);
    col*=1.-min(crease,1.)*.09;
    col+=vec3(max(diff,0.)*.05*(1.-uDark));
    col*=1.-press*.06;
  }
  if(uN>0 && p.x>uBox.x && p.y>uBox.y && p.x<uBox.z && p.y<uBox.w){
    float sd=1e4,sdS=1e4,scar=0.,wv=0.; vec2 so=vec2(2.4,3.2);
    for(int i=0;i<${MAXS};i++){
      if(i>=uN)break;
      vec4 s=uSeg[i]; vec4 W=uSegW[i];
      vec2 a=s.xy,ba=s.zw-s.xy; float L2=max(dot(ba,ba),1e-3); float len=sqrt(L2);
      vec2 pa=p-a; float h=clamp(dot(pa,ba)/L2,0.,1.);
      float d=length(pa-ba*h); float w=mix(W.x,W.y,h);
      float jag=(noise(vec2((h*len+W.w)*.45,W.w))-.5)*1.15*step(.05,w);
      float di=d-w+jag;
      if(di<sd){sd=di;wv=w;}
      vec2 ps=p-so-a; float hs=clamp(dot(ps,ba)/L2,0.,1.);
      sdS=min(sdS,length(ps-ba*hs)-w);
      if(W.z>0.){float st=step(.45,fract((h*len+W.w*13.)/5.));scar=max(scar,W.z*exp(-d*d/1.1)*(.5+.5*st));}
    }
    float open=smoothstep(.15,1.6,wv);
    col*=1.-(1.-smoothstep(0.,6.,sdS))*step(0.,sd)*open*.24;
    float rim=(1.-smoothstep(0.,1.5,abs(sd)))*open;
    col=mix(col,uPaper*1.07+.035,rim*.65);
    if(sd<0.){
      float depth=clamp(-sd/max(wv,.5),0.,1.);
      col=mix(col,mix(uGap*1.4,uGap*.7,depth),smoothstep(0.,1.,-sd+.3)*open);
    }
    col*=1.-scar*.15;
  }
  gl_FragColor=vec4(col,1.);
}`;

  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(sh)); return null; }
    return sh;
  }
  const vs = compile(gl.VERTEX_SHADER, VS);
  const fs = compile(gl.FRAGMENT_SHADER, FS);
  const prog = gl.createProgram();
  if (!vs || !fs) { canvas.remove(); return; }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(prog)); canvas.remove(); return; }
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aLoc = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(aLoc);
  gl.vertexAttribPointer(aLoc, 2, gl.FLOAT, false, 0, 0);
  const U = {};
  for (const n of ['uRes', 'uDpr', 'uPaper', 'uDot', 'uGap', 'uDark', 'uCr', 'uSeed', 'uN', 'uSeg', 'uSegW', 'uBox']) U[n] = gl.getUniformLocation(prog, n);

  // ---------------------------------------------------------------- colours from the CSS tokens
  const colours = { paper: [0.925, 0.894, 0.831], dot: [0.27, 0.2, 0.11, 0.15], gap: [0.23, 0.19, 0.15], dark: 0 };
  function parseColour(str) {
    const c = document.createElement('canvas').getContext('2d');
    c.fillStyle = '#000';
    c.fillStyle = str.trim() || '#000';
    const v = c.fillStyle;
    if (v.startsWith('#')) return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16) / 255).concat([1]);
    const m = v.match(/[\d.]+/g) || [0, 0, 0, 1];
    return [m[0] / 255, m[1] / 255, m[2] / 255, m[3] !== undefined ? Number(m[3]) : 1];
  }
  function readColours() {
    const cs = getComputedStyle(document.documentElement);
    const p = parseColour(cs.getPropertyValue('--paper'));
    const d = parseColour(cs.getPropertyValue('--paper-dot'));
    const lum = 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2];
    colours.paper = p.slice(0, 3);
    colours.dot = d;
    colours.dark = lum < 0.4 ? 1 : 0;
    colours.gap = colours.dark ? [0.03, 0.025, 0.02] : [0.24, 0.19, 0.145];
    kick();
  }

  // ---------------------------------------------------------------- state
  let W = 0, H = 0, dpr = 1;
  let enabled = lsGet(KEY) !== null ? lsGet(KEY) === '1' : !reduced();
  const cuts = [];            // { pts:[[x,y,t]], released:null|t, seed, user, healAt }
  const cr = [{ x: 0, y: 0, r: 0, a: 0, seed: 0.3, target: 0, hold: false }, { x: 0, y: 0, r: 0, a: 0, seed: 0.7, target: 0, hold: false }];
  let gesture = null;         // user pointer gesture
  let running = false;
  let last = performance.now();

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    kick();
  }

  const segBuf = new Float32Array(MAXS * 4);
  const segWBuf = new Float32Array(MAXS * 4);
  const HOLD = 1.5;   // seconds a released cut stays open before it starts to heal
  const HEAL = 1.9;   // zip duration
  const SCAR = 3.6;   // seam fade

  /** Fill the segment buffers; returns false when no cut is left. */
  function buildSegments(now) {
    let n = 0;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let ci = cuts.length - 1; ci >= 0; ci--) {
      const c = cuts[ci];
      const pts = c.pts;
      if (pts.length < 2) continue;
      let total = 0;
      const acc = [0];
      for (let i = 1; i < pts.length; i++) { total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); acc.push(total); }
      const base = Math.min(2.4 + total / 140, 6.2);
      const heal = c.released === null ? 0 : (now - c.released) / 1000 - HOLD;
      const scarT = heal - HEAL;
      if (scarT > SCAR) { cuts.splice(ci, 1); continue; }
      const width = (i) => {
        const born = Math.min(1, (now - pts[i][2]) / 220);          // the paper parts just behind the blade
        const head = Math.pow(Math.min(1, acc[i] / 24), 0.6);
        const openEnd = Math.pow(Math.min(1, (total - acc[i]) / 12) * 0.85 + 0.15, 0.5);
        const closedEnd = Math.pow(Math.min(1, (total - acc[i]) / 24), 0.6);
        const r = c.released === null ? 0 : Math.min(1, (now - c.released) / 250);
        let w = base * born * head * (openEnd * (1 - r) + closedEnd * r);
        if (heal > 0) {                                                // zip from the first point to the last
          const u = total > 0 ? acc[i] / total : 0;
          const k = Math.min(1, Math.max(0, (heal / HEAL) * 1.35 - u * 0.35));
          w *= 1 - k * k * (3 - 2 * k);
        }
        return Math.max(0, w);
      };
      const scar = scarT > 0 ? Math.max(0, 1 - scarT / SCAR) : heal > 0 ? Math.min(1, heal / HEAL) : 0;
      for (let i = 1; i < pts.length && n < MAXS; i++, n++) {
        const a = pts[i - 1], b = pts[i];
        segBuf.set([a[0], a[1], b[0], b[1]], n * 4);
        segWBuf.set([width(i - 1), width(i), scar, c.seed * 50 + i * 0.37], n * 4);
        x0 = Math.min(x0, a[0], b[0]); y0 = Math.min(y0, a[1], b[1]); x1 = Math.max(x1, a[0], b[0]); y1 = Math.max(y1, a[1], b[1]);
      }
    }
    return { n, box: [x0 - 14, y0 - 14, x1 + 14, y1 + 14] };
  }

  function draw(now) {
    const segs = buildSegments(now);
    gl.uniform2f(U.uRes, W, H);
    gl.uniform1f(U.uDpr, dpr);
    gl.uniform3fv(U.uPaper, colours.paper);
    gl.uniform4fv(U.uDot, colours.dot);
    gl.uniform3fv(U.uGap, colours.gap);
    gl.uniform1f(U.uDark, colours.dark);
    gl.uniform4fv(U.uCr, new Float32Array([cr[0].x, cr[0].y, cr[0].r, cr[0].a, cr[1].x, cr[1].y, cr[1].r, cr[1].a]));
    gl.uniform1fv(U.uSeed, new Float32Array([cr[0].seed, cr[1].seed]));
    gl.uniform1i(U.uN, segs.n);
    gl.uniform4fv(U.uSeg, segBuf);
    gl.uniform4fv(U.uSegW, segWBuf);
    gl.uniform4fv(U.uBox, new Float32Array(segs.box));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return segs.n > 0 || cuts.length > 0;
  }

  function step(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    let active = false;
    // a held pointer that has not moved turns into a press
    if (gesture && gesture.mode === 'pending' && now - gesture.still > 420 && Math.hypot(gesture.x - gesture.x0, gesture.y - gesture.y0) < 10) startPress(now);
    for (const c of cr) {
      if (c.hold) {
        c.a = Math.min(c.max || 1, c.a + dt * (c.rate || 0.5));
        c.r = 70 + 250 * Math.sqrt(c.a);
        active = true;
      } else if (c.a > 0.0005) {
        c.a *= Math.exp(-dt * 2.6);
        c.a = Math.max(0, c.a - dt * 0.03);
        active = true;
      } else c.a = 0;
    }
    if (gesture) active = true;
    const more = draw(now);
    if (active || more) requestAnimationFrame(step); else running = false;
  }

  function kick() {
    if (!enabled) { canvas.hidden = true; document.body.classList.remove('has-paper'); return; }
    canvas.hidden = false;
    document.body.classList.add('has-paper');
    if (running) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(step);
  }

  // ---------------------------------------------------------------- what counts as empty paper
  // empty paper = not on a card or panel (anything with its own background, border or shadow), not on a control,
  // and not on text; everything else over the desk counts, whatever layout wrapper happens to be there
  const INTERACTIVE = 'a, button, input, select, textarea, label, summary, video, audio, iframe, img, table, [role=button], [contenteditable], #topbar, .bk, .bk-bubble, .menu-pop';
  let surf = new WeakMap();
  setInterval(() => { surf = new WeakMap(); }, 4000);   // styles change (hover, theme): re-read now and then
  function isSurface(el) {
    if (surf.has(el)) return surf.get(el);
    const cs = getComputedStyle(el);
    const bg = cs.backgroundColor;
    const v = (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') || cs.backgroundImage !== 'none' || cs.boxShadow !== 'none' ||
      (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') || (parseFloat(cs.borderLeftWidth) > 0 && cs.borderLeftStyle !== 'none');
    surf.set(el, v);
    return v;
  }
  const rng = document.createRange();
  function overText(el, x, y) {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n, k = 0;
    while ((n = w.nextNode()) && k++ < 80) {
      if (!n.nodeValue.trim()) continue;
      rng.selectNodeContents(n);
      for (const b of rng.getClientRects()) if (x >= b.left - 8 && x <= b.right + 8 && y >= b.top - 5 && y <= b.bottom + 5) return true;
    }
    return false;
  }
  function paperAt(x, y, el) {
    if (!el || el.nodeType !== 1) return false;
    if (el === canvas || el === document.documentElement || el === document.body) return true;
    if (el.closest(INTERACTIVE)) return false;
    for (let e = el; e && e !== document.body && e !== document.documentElement; e = e.parentElement) if (isSurface(e)) return false;
    return !overText(el, x, y);
  }
  api.isBackground = (x, y) => {
    const layer = document.getElementById('bookie-layer');
    for (const h of document.elementsFromPoint(x, y)) if (!layer || !layer.contains(h)) return paperAt(x, y, h);
    return false;
  };
  /** Empty paper points on screen (grid scan), nearest to opts.near first; each has opts.clear px of paper around it. */
  api.backgroundPoints = (opts = {}) => {
    const c = opts.clear || 14;
    const out = [];
    for (let y = 96; y < H - 12; y += 26) {
      for (let x = 16; x < W - 16; x += 26) {
        if (api.isBackground(x, y) && api.isBackground(x - c, y) && api.isBackground(x + c, y) && api.isBackground(x, y - c) && api.isBackground(x, y + c)) out.push([x, y]);
      }
    }
    if (opts.near) out.sort((p, q) => Math.hypot(p[0] - opts.near[0], p[1] - opts.near[1]) - Math.hypot(q[0] - opts.near[0], q[1] - opts.near[1]));
    else for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  };
  api.backgroundPoint = (opts = {}) => {
    const pts = api.backgroundPoints(opts);
    if (!pts.length) return null;
    return opts.near ? pts[Math.floor(Math.random() * Math.min(pts.length, 12))] : pts[0];
  };

  // ---------------------------------------------------------------- user gestures
  const scissors = 'url("data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30"><g fill="none" stroke="#1e2028" stroke-width="2" stroke-linecap="round">' +
    '<circle cx="8" cy="22" r="4.2" fill="#fff"/><circle cx="20" cy="24" r="4.2" fill="#fff"/><path d="M10.5 18.6 25 3M17.6 20.2 6 3"/></g>' +
    '<circle cx="15" cy="15" r="1.4" fill="#d4553d"/></svg>') + '") 15 13, crosshair';
  document.body.style.setProperty('--scissors', scissors);

  function startPress(now) {
    gesture.mode = 'press';
    const c = cr[0];
    c.x = gesture.x; c.y = gesture.y; c.hold = true; c.rate = 0.42; c.max = 1;
    c.seed = Math.random();
    if (c.a < 0.01) c.a = 0.02;
    document.body.classList.add('paper-pressing');
    emit('crumple', { x: c.x, y: c.y, user: true, at: now });
  }

  function endGesture() {
    if (!gesture) return;
    if (gesture.mode === 'cut' && gesture.cut) { gesture.cut.released = performance.now(); emit('cutdone', { user: true, len: gesture.len }); }
    if (gesture.mode === 'press') { cr[0].hold = false; emit('release', { user: true, amount: cr[0].a }); }
    document.body.classList.remove('paper-cutting', 'paper-pressing');
    gesture = null;
    kick();
  }

  window.addEventListener('pointerdown', (e) => {
    if (!enabled || e.button !== 0 || e.pointerType === 'touch' || gesture) return;
    if (!paperAt(e.clientX, e.clientY, e.target)) return;
    e.preventDefault();
    const now = performance.now();
    gesture = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, len: 0, mode: 'pending', still: now, cut: null };
    kick();
  }, { passive: false });

  window.addEventListener('pointermove', (e) => {
    if (!gesture) return;
    const now = performance.now();
    const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y;
    const d = Math.hypot(dx, dy);
    if (gesture.mode === 'pending') {
      gesture.len += d;
      gesture.x = e.clientX; gesture.y = e.clientY;
      if (d > 1.5) gesture.still = now;
      if (gesture.len >= 28) {
        gesture.mode = 'cut';
        gesture.cut = { pts: [[gesture.x0, gesture.y0, now], [e.clientX, e.clientY, now]], released: null, seed: Math.random(), user: true };
        cuts.push(gesture.cut);
        if (cuts.length > 4) cuts.shift();
        document.body.classList.add('paper-cutting');
        emit('cut', { x: e.clientX, y: e.clientY, user: true });
      }
    } else if (gesture.mode === 'cut') {
      const pts = gesture.cut.pts;
      const lp = pts[pts.length - 1];
      const step = Math.hypot(e.clientX - lp[0], e.clientY - lp[1]);
      if (step >= 7) {
        if (pts.length >= MAXS - 2) {                // too long: this cut ends, a new one starts here
          gesture.cut.released = now;
          gesture.cut = { pts: [[lp[0], lp[1], now], [e.clientX, e.clientY, now]], released: null, seed: Math.random(), user: true };
          cuts.push(gesture.cut);
          if (cuts.length > 4) cuts.shift();
        } else pts.push([e.clientX, e.clientY, now]);
        gesture.len += step;
      }
      gesture.x = e.clientX; gesture.y = e.clientY;
    } else if (gesture.mode === 'press') {
      const c = cr[0];                               // the crumple follows the hand a little
      c.x += (e.clientX - c.x) * 0.15;
      c.y += (e.clientY - c.y) * 0.15;
      gesture.x = e.clientX; gesture.y = e.clientY;
    }
  });
  window.addEventListener('pointerup', endGesture);
  window.addEventListener('pointercancel', endGesture);
  window.addEventListener('blur', endGesture);
  document.addEventListener('visibilitychange', () => { if (document.hidden) endGesture(); });

  // ---------------------------------------------------------------- Bookie's hands
  api.supported = () => true;
  api.enabled = () => enabled;
  api.setEnabled = (on) => {
    enabled = !!on;
    lsSet(KEY, enabled ? '1' : '0');
    if (!enabled) { cuts.length = 0; cr.forEach((c) => { c.a = 0; c.hold = false; }); endGesture(); }
    kick();
  };
  /** Cut along `points` ([[x,y],...]) over `duration` ms, like a pair of scissors; resolves when the cut is made. */
  api.cut = (points, opts = {}) => new Promise((resolve) => {
    if (!enabled || !points || points.length < 2) { resolve(false); return; }
    const dur = opts.duration || 900;
    const t0 = performance.now();
    const c = { pts: [[points[0][0], points[0][1], t0]], released: null, seed: Math.random(), user: false };
    cuts.push(c);
    if (cuts.length > 4) cuts.shift();
    let total = 0;
    const acc = [0];
    for (let i = 1; i < points.length; i++) { total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]); acc.push(total); }
    let idx = 1;
    const tick = () => {
      const now = performance.now();
      const reach = Math.min(1, (now - t0) / dur) * total;
      while (idx < points.length && acc[idx] <= reach) { c.pts.push([points[idx][0], points[idx][1], now]); idx++; }
      if (opts.onProgress) {
        const lp = c.pts[c.pts.length - 1];
        opts.onProgress(lp[0], lp[1]);
      }
      if (idx >= points.length) { c.released = now; kick(); resolve(true); return; }
      kick();
      requestAnimationFrame(tick);
    };
    kick();
    requestAnimationFrame(tick);
  });
  /** Crumple around (x, y) for `hold` ms, then let it go. */
  api.crumple = (x, y, opts = {}) => new Promise((resolve) => {
    if (!enabled) { resolve(false); return; }
    const c = cr[1];
    c.x = x; c.y = y; c.hold = true; c.rate = opts.rate || 0.7; c.max = opts.strength || 0.75; c.seed = Math.random();
    kick();
    setTimeout(() => { c.hold = false; kick(); resolve(true); }, opts.hold || 1200);
  });

  window.addEventListener('resize', resize);
  window.addEventListener('ln:theme', () => setTimeout(readColours, 30));
  if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => setTimeout(readColours, 30));
  resize();
  readColours();
})();
