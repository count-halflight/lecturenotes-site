'use strict';
/* Bookie: the book who lives in the corner.
   A small cartoon rig (SVG) driven by a frame loop, plus a scheduler of tricks. Bookie answers questions with the
   assistant, steals a letter now and then (leaving its outline behind) and gives it back, twists words, cuts and
   crumples the desk paper, and talks. Rules: never while you type or record, the noisy tricks are rare, everything he
   touches is put back exactly, and Settings → Bookie can make him calm or hide him. Nothing here changes any data. */
(function bookieMain() {
  const layer = document.getElementById('bookie-layer');
  // a page other than the app (the product site) can set window.BOOKIE_CONFIG before this script:
  // { storageKey, textTargets, headings, pokeables, panes, lines: { hello: [...], idle: [...], ... } }
  const CFG = window.BOOKIE_CONFIG || {};
  const KEY = CFG.storageKey || 'lecturenotes.bookie';
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* private window */ } },
  };
  const reduced = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const now = () => performance.now();
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const ABORT = { abort: true };
  const NS = 'http://www.w3.org/2000/svg';

  // ---------------------------------------------------------------- what Bookie says
  const LINES = {
    morning: ['Morning. I have been up since the last page.', 'Coffee first. Then knowledge.', 'Morning! Fresh day, fresh margins.'],
    afternoon: ['Afternoon. Prime studying-adjacent hours.', 'Hello again. I kept your place.', 'Afternoon! I alphabetised my thoughts.'],
    evening: ['Evening. The best notes are written after dark.', 'Evening! I saved you a seat.', 'Good evening. Shall we revise a bit?'],
    late: ['Still up? Me too. I am a book, I never sleep.', 'Late-night studying. Respect.', 'The owls send their regards.'],
    streak: ['Day {n} in a row. I am not crying, you are crying.', '{n} days running. Look at you.', 'Day {n}! Habits are just lectures you repeat.'],
    idle: ['Psst. The flashcards miss you.', 'I read this lecture twice. It gets better.', 'Fun fact: I am mostly paper and opinions.',
      'Don\'t mind me. Just indexing.', 'If you need me, I will be in the corner. Being a book.', 'Is it warm in here or is it my spine?',
      'Every lecture has one sentence that is on the exam. I am looking for it.', 'I tried speed reading once. Got a paper cut.'],
    steal: ['Borrowing this "{c}". Library rules.', 'Nobody will miss one "{c}".', 'Finders keepers.', 'This "{c}" is coming with me.', 'Shh. Don\'t tell the spellchecker.'],
    give: ['Fine. Your "{c}" back. Slightly used.', 'Returned on time. No late fee.', 'Here. I was only borrowing it.', 'One "{c}", good as new.'],
    twist: ['Reading is better at an angle.', 'Just stretching the letters.', 'Those were too straight anyway.', 'Wonky. Like my handwriting.'],
    untwist: ['Okay, okay. Straight again.', 'Back in line, letters.', 'And... fixed.'],
    flip: ['Ta-da.', 'Nailed it.', 'Ten out of ten. I counted.', 'Did you see that? Do it again? No.'],
    juggle: ['Three vowels, two hands.', 'Look, no spellcheck!', 'I learned this from a textbook on circuses.'],
    plane: ['Air mail.', 'Whoosh. That was page twelve.', 'If it comes back, it was meant to be.'],
    fan: ['Ahh. Fresh pages.', 'Fwrrrrp.', 'Airing out the chapters.'],
    sneeze: ['Excuse me. Dust.', 'Bless me.', 'Sorry. Old pages.'],
    spin: ['Wheee.', 'Pirouette, page one.'],
    read: ['Ooh, "{h}". I would underline that.', '"{h}". This bit is on the exam. I can feel it in my spine.', 'Hmm, "{h}". Spicy.', '"{h}"... I see what they did there.'],
    poke: ['Boop.', 'Just checking it works. It does.', 'Click me, said the button.'],
    sit: ['Nice view from up here.', 'Mind if I sit? I already did.', 'Comfy. Very flat.'],
    peek: ['Miss me?', 'Peekaboo.', 'I was in the margins.'],
    snip: ['Snip.', 'Arts and crafts time.', 'It grows back. Probably.'],
    squish: ['Wrinkly. Like a used textbook.', 'Stress relief.', 'Squish.'],
    userCut: ['Careful, that is load-bearing paper.', 'Hey, that was my job.', 'It heals. Don\'t feel bad.', 'Very neat cut. Done this before?'],
    userCrumple: ['Crumple it. I dare you. ...Oh, you did.', 'Rough day?', 'It always smooths out. Like most exams.', 'Squish!'],
    poked: ['Hey!', 'That tickles.', 'Ticklish spine, sorry.', 'Watch the corners, they dog-ear.', 'Hello to you too.'],
    drag: ['Whoa!', 'Put me down gently.', 'I can see my house from here.', 'Wheee!'],
    drop: ['Oof. Good thing I am a hardcover.', 'Stuck the landing.', 'Again! No, wait.'],
    dance: ['Study break!', 'This is my revision dance.', 'Footnotes, but with feet.'],
    yawn: ['Yaaawn. Long lecture.', 'Excuse me. Paper cut on my sleep.', 'Is it nap o\'clock?'],
    hiccup: ['Hic!', 'Hic! Sorry. Too many commas.', 'Hic! Someone hold my breath.'],
    trip: ['I meant to do that.', 'Nobody saw that.', 'The floor moved.'],
    tap: ['Any time now…', 'I am patient. Mostly.', 'Tap tap tap. Ready when you are.'],
    jacks: ['Stretch your legs too!', 'Brain needs blood. Jump with me.', 'Twenty more. Kidding.'],
    peek: ['Boo!', 'Peekaboo! Found you.', 'Did I scare you? A little?'],
    whistle: ['Doo-dee-doo. Nothing to see here.', 'Just whistling. Innocently.'],
    bow: ['Thank you, thank you.', 'I\'ll be here all semester.'],
    dizzy: ['Okay, okay! Everything is spinning.', 'Whoa. Three of you now.', 'Stop! I can see the table of contents twice.'],
    giggle: ['Hehe. That tickles.', 'Hi!', 'Oh, hello.', 'Hehe.'],
    pet: ['Aww.', 'Thank you. I needed that.', 'Again!'],
    wake: ['I wasn\'t sleeping. I was indexing.', 'Huh? Oh. Hi.', 'I was resting my pages.'],
    think: ['Flipping to the right minute…', 'Hmm, where did they say that…', 'Checking the transcript…', 'Ah, this bit…', 'Reading the fine print…'],
    found: ['Found it. With timestamps.', 'Here is what the lecture said.', 'Got it, straight from the lecture.'],
    partly: ['The lecture only half covers that. Anything I added is marked AI.', 'Partly in the lecture. My own bits are marked.'],
    notfound: ['The lecture doesn\'t cover that, sorry. Anything I add is marked AI.', 'Not in this lecture. I checked.'],
    oops: ['That didn\'t work. Try once more?', 'Something went wrong. Not me. Probably.'],
    notes: ['Your notes are ready.', 'Fresh notes, still warm.', 'Done! That was a good lecture.'],
    quizTop: ['Top marks. I taught you well.', 'Look at you go.', 'A+. I am framing this.'],
    quizMid: ['Not bad. The flashcards will do the rest.', 'Getting there. Want to try again later?'],
    quizLow: ['Every wrong answer is a flashcard in disguise.', 'That is what practice is for.', 'Plot twist: now you know what to revise.'],
    lecture: ['Transcript on the left, notes on the right. Me in the corner.', 'Ooh, this one.', 'Ask me anything about this lecture.'],
    settings: ['Careful in here. Knobs everywhere.', 'Tweak away. I will be judging quietly.'],
    study: ['A plan! Look at you.', 'Spreading the work out. Very wise.'],
    hello: ['Hi, I\'m Bookie. I live here now.', 'I turn lectures into notes, and I answer questions about them.', 'Tip: drag across the paper. Or hold the mouse still on it.'],
    quiet: ['Fine. I will sit here. Quietly. Judging.', 'Shh. Being a regular book now.'],
    loud: ['Yay! Back to mischief.', 'Finally.'],
    askHere: ['Open a lecture and I will answer questions about it.'],
    ownNote: ['Nice note. Very you.', 'Notes in your own words stick better. Science says so.', 'Ooh, annotations. I love a margin.'],
    exported: ['Take good care of it.', 'Off it goes. Print me out sometime.', 'Exported. Your notes, your way.'],
    cleared: ['That one clicked? Lovely.', 'Understood! One less thing.', 'Crossed off. Nice.'],
    layout: ['Ooh, new layout.', 'Same notes, new outfit.'],
    pageDone: ['Whole page from memory! Look at you.', 'Every question ticked. That page is yours now.', 'Page done. On to the next one?'],
    nothing: ['Ask me once the transcript is ready. I need something to read.'],
  };
  for (const [k, v] of Object.entries(CFG.lines || {})) if (Array.isArray(v) && v.length) LINES[k] = v.slice();
  const bags = {};
  function line(kind, vars) {
    if (!bags[kind] || !bags[kind].length) bags[kind] = shuffle(LINES[kind].slice());
    let t = bags[kind].pop();
    for (const [k, v] of Object.entries(vars || {})) t = t.split('{' + k + '}').join(v);
    return t;
  }

  // ---------------------------------------------------------------- the face, for the assistant and settings
  const FACE_SVG = `<svg viewBox="-38 -90 76 76" aria-hidden="true">
    <rect class="cov ln" x="-34" y="-86" width="66" height="68" rx="8" stroke-width="3"/>
    <rect class="cov2" x="-32.5" y="-84.5" width="7.5" height="65"/>
    <g class="eye"><ellipse cx="-12" cy="-58" rx="4.8" ry="6.2" fill="#1e2028"/><circle cx="-10.6" cy="-60" r="1.5" fill="#fff"/></g>
    <g class="eye"><ellipse cx="12" cy="-58" rx="4.8" ry="6.2" fill="#1e2028"/><circle cx="13.4" cy="-60" r="1.5" fill="#fff"/></g>
    <path d="M-5 -45 q5 4.4 10 0" stroke="#1e2028" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    <ellipse cx="-21" cy="-48" rx="3.6" ry="2.2" fill="#ff8f88" opacity=".5"/><ellipse cx="21" cy="-48" rx="3.6" ry="2.2" fill="#ff8f88" opacity=".5"/>
  </svg>`;
  function face(size) {
    const s = document.createElement('span');
    s.className = 'bk-face';
    s.style.width = s.style.height = (size || 40) + 'px';
    s.innerHTML = FACE_SVG;   // constant markup, no data
    return s;
  }

  let mode = ls.get(KEY) || (reduced() ? 'calm' : 'playful');
  const api = {
    face, say() {}, think() {}, answered() {}, celebrate() {}, react() {}, onRoute() {},
    getMode: () => mode,
    setMode(m) { mode = m; ls.set(KEY, m); },
  };
  window.Bookie = api;
  if (!layer) return;

  // ---------------------------------------------------------------- the rig
  // a square little book: cover with a spine strip, a page edge, a ribbon, two oval eyes, stubby legs and mitts
  const RIG = `<svg viewBox="-60 -100 120 106" aria-hidden="true">
  <ellipse class="shadow" cx="0" cy="2" rx="28" ry="4.5"/>
  <g class="root">
    <g class="legL"><path class="limb" d="M-14 -22 L-14 -5" stroke-width="4.6" stroke-linecap="round"/><ellipse class="shoe" cx="-16" cy="-2.6" rx="6.6" ry="3.5"/></g>
    <g class="legR"><path class="limb" d="M10 -22 L10 -5" stroke-width="4.6" stroke-linecap="round"/><ellipse class="shoe" cx="12" cy="-2.6" rx="6.6" ry="3.5"/></g>
    <g class="body">
      <g class="armL"><path class="limb" d="M-34 -48 Q-42 -42 -45 -33" stroke-width="4.2" stroke-linecap="round"/><circle class="mitt" cx="-45" cy="-31" r="4.6"/><g class="holdL" transform="translate(-45 -31)"></g></g>
      <rect class="pg ln" x="29" y="-82" width="8" height="60" rx="2" stroke-width="2.4"/>
      <path d="M31 -70h4M31 -58h4M31 -46h4M31 -34h4" stroke="#c9b892" stroke-width="1.1"/>
      <path class="ribbon trim ln" d="M29.5 -23 C31 -16 28 -11 30.5 -5 L28 -1 L31 -2.6 L34 -0.4 L33 -5.5 C31 -11 34 -16 33.5 -23 Z" stroke-width="1.6" stroke-linejoin="round"/>
      <g class="inner"><rect class="pg ln" x="-32" y="-84" width="62" height="64" rx="5" stroke-width="2.2"/>
        <path d="M-24 -72h40M-24 -64h34M-24 -56h40M-24 -48h26M-24 -38h38M-24 -30h30" stroke="#bfae8a" stroke-width="1.7" stroke-linecap="round"/></g>
      <g class="cover">
        <rect class="cov ln" x="-34" y="-86" width="66" height="68" rx="8" stroke-width="3"/>
        <rect class="cov2" x="-32.5" y="-84.5" width="7.5" height="65"/>
        <ellipse cx="-21" cy="-48" rx="3.6" ry="2.2" fill="#ff8f88" opacity=".5"/><ellipse cx="21" cy="-48" rx="3.6" ry="2.2" fill="#ff8f88" opacity=".5"/>
        <g class="face">
          <g class="pupils">
            <g class="eyeL"><ellipse cx="-12" cy="-58" rx="4.8" ry="6.2" fill="#1e2028"/><circle cx="-10.6" cy="-60" r="1.5" fill="#fff"/></g>
            <g class="eyeR"><ellipse cx="12" cy="-58" rx="4.8" ry="6.2" fill="#1e2028"/><circle cx="13.4" cy="-60" r="1.5" fill="#fff"/></g>
          </g>
          <path class="browL" d="M-16.5 -69 h9" stroke="#1e2028" stroke-width="2.6" fill="none" stroke-linecap="round"/>
          <path class="browR" d="M7.5 -69 h9" stroke="#1e2028" stroke-width="2.6" fill="none" stroke-linecap="round"/>
          <path class="mouth" d="M-5 -45 q5 4.4 10 0" stroke="#1e2028" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
        </g>
      </g>
      <g class="armR"><path class="limb" d="M32 -48 Q40 -42 43 -33" stroke-width="4.2" stroke-linecap="round"/><circle class="mitt" cx="43" cy="-31" r="4.6"/><g class="holdR" transform="translate(43 -31)"></g></g>
    </g>
  </g>
</svg>`;

  const el = document.createElement('div');
  el.className = 'bk';
  el.tabIndex = 0;
  el.setAttribute('role', 'button');
  el.setAttribute('aria-label', 'Bookie, the mascot. Press for options.');
  el.innerHTML = RIG;   // constant markup, no data
  layer.append(el);
  const q = (s) => el.querySelector(s);
  const P = {
    root: q('.root'), body: q('.body'), legL: q('.legL'), legR: q('.legR'), armL: q('.armL'), armR: q('.armR'),
    cover: q('.cover'), inner: q('.inner'), pupils: q('.pupils'), eyeL: q('.eyeL'), eyeR: q('.eyeR'),
    browL: q('.browL'), browR: q('.browR'), mouth: q('.mouth'), ribbon: q('.ribbon'), shadow: q('.shadow'),
    holdR: q('.holdR'), holdL: q('.holdL'),
  };

  // mouth paths around (0, -45); brows [dy, degrees]; lid 0..1 squashes the eyes; brows show only when they move
  const EXPR = {
    neutral: { m: 'M-5 -45 q5 4.4 10 0', bl: [0, 0], br: [0, 0], lid: 0, brows: false },
    happy: { m: 'M-7 -46.5 q7 8.5 14 0 q-7 2.2 -14 0z', fill: true, bl: [-1.5, -6], br: [-1.5, 6], lid: 0, brows: false },
    grin: { m: 'M-7 -44.5 q7 4.5 13.5 -3.8', bl: [-2, 10], br: [1.5, -12], lid: 0.38, brows: true },
    smug: { m: 'M-6 -44.5 q6 3.4 11.5 -2.2', bl: [-1, 0], br: [-1, 0], lid: 0.45, brows: true },
    surprised: { m: 'M-0.5 -48.5 a3 3.8 0 1 0 0.01 0z', fill: true, bl: [-3.5, 0], br: [-3.5, 0], lid: 0, brows: true },
    sad: { m: 'M-5 -42.5 q5 -4.4 10 0', bl: [0, -12], br: [0, 12], lid: 0.12, brows: true },
    think: { m: 'M-4.5 -44 q4 -1.6 8.5 0.4', bl: [-3, -10], br: [0, 4], lid: 0.18, brows: true },
    sleepy: { m: 'M-2 -45 a2 2.4 0 1 0 0.01 0z', fill: true, bl: [1, 0], br: [1, 0], lid: 0.92, brows: false },
    effort: { m: 'M-5.5 -44 h11', bl: [1.5, 10], br: [1.5, -10], lid: 0.3, brows: true },
  };
  const TALK = 'M-6 -46.5 q6 7.6 12 0 q-6 2 -12 0z';

  // ---------------------------------------------------------------- pose state
  const S = {
    x: 0, y: 0, hop: 0, rot: 0, scale: 1, face: 1,
    bob: 0, tilt: 0, sx: 1, sy: 1,
    armL: 0, armR: 0, legL: 0, legR: 0,
    open: 0, look: [0, 0], lookT: [0, 0], lookOverride: null,
    blink: 0, expr: 'neutral', lidExtra: 0, ribbon: 0, duck: 0,
  };
  const HEAD = 90;   // feet to the top of the cover, in rig units
  let W = innerWidth, H = innerHeight, K = 104 / 120;
  const floorY = () => H - 10;
  const homeX = () => {
    const f = parseFloat(ls.get(KEY + '.home'));
    return clamp(Number.isFinite(f) ? f * W : W - 84, 60, W - 60);
  };
  S.x = homeX();
  S.y = floorY();

  // ---------------------------------------------------------------- action runner
  let tok = 0;
  let busy = false;
  let dragging = false;
  let thinking = false;
  let pendingAnswer = null;
  const tampered = new Set();   // things in the page Bookie changed: each has restore()
  const flies = new Set();      // flying DOM bits (letters, planes, z's)
  let carry = null;             // a letter in Bookie's hand

  function tween(dur, fn, ease = easeInOut) {
    const my = tok;
    return new Promise((res, rej) => {
      const t0 = now();
      const f = () => {
        if (my !== tok) { rej(ABORT); return; }
        const k = dur <= 0 ? 1 : Math.min(1, (now() - t0) / dur);
        fn(ease(k), k);
        if (k < 1) requestAnimationFrame(f); else res();
      };
      requestAnimationFrame(f);
    });
  }
  function to(props, dur, ease) {
    const from = {};
    for (const k of Object.keys(props)) from[k] = S[k];
    return tween(dur, (e) => { for (const k of Object.keys(props)) S[k] = from[k] + (props[k] - from[k]) * e; }, ease);
  }
  const wait = (ms) => { const my = tok; return new Promise((res, rej) => setTimeout(() => (my === tok ? res() : rej(ABORT)), ms)); };
  function easeInOut(k) { return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; }
  function easeOut(k) { return 1 - Math.pow(1 - k, 3); }
  function easeOutBack(k) { const c1 = 1.7, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); }
  const linear = (k) => k;

  function restPose() {
    Object.assign(S, { hop: 0, rot: 0, bob: 0, tilt: 0, sx: 1, sy: 1, armL: 0, armR: 0, legL: 0, legR: 0, open: 0, lidExtra: 0, lookOverride: null });
    S.face = S.face < 0 ? -1 : 1;
    hold(null);
    setExpr('neutral');
  }
  function restoreAll() {
    for (const t of [...tampered]) { try { t.restore(); } catch (e) { console.error(e); } }
    tampered.clear();
    if (carry) { carry.remove(); carry = null; }
    for (const f of [...flies]) if (!f.classList.contains('bk-confetti') && !f.classList.contains('dust')) f.remove();
  }
  function interrupt() {
    tok++;
    busy = false;
    restoreAll();
    restPose();
  }
  async function run(fn, force) {
    if (busy && !force) return false;
    if (force) interrupt();
    busy = true;
    const my = ++tok;
    try { await fn(); } catch (e) { if (e !== ABORT) console.error(e); }
    if (my === tok) {
      busy = false;
      restoreAll();
      restPose();
      if (!atHome() && !dragging) nextTick = Math.min(nextTick, now() + 1800);
    }
    return true;
  }

  // ---------------------------------------------------------------- moving about
  async function walkTo(x, o = {}) {
    const x0 = S.x;
    const d = x - x0;
    if (Math.abs(d) < 3) return;
    S.face = (d > 0 ? 1 : -1) * (o.backwards ? -1 : 1);
    const dur = Math.abs(d) / (o.speed || 160) * 1000;
    await tween(dur, (e, k) => {
      S.x = x0 + d * k;
      const ph = (Math.abs(d) * k) / 17;
      const sw = o.backwards ? 14 : 27;
      S.legL = Math.sin(ph) * sw;
      S.legR = -Math.sin(ph) * sw;
      S.armL = -Math.sin(ph) * 16 + 5;
      S.armR = Math.sin(ph) * 16 + 5;
      S.bob = -Math.abs(Math.sin(ph)) * 2.6;
      S.tilt = o.backwards ? -2 * S.face : 3 * S.face;
    }, linear);
    await to({ legL: 0, legR: 0, armL: 0, armR: 0, bob: 0, tilt: 0 }, 160);
  }
  async function hopTo(x, y, o = {}) {
    const x0 = S.x, y0 = S.y;
    const dist = Math.hypot(x - x0, y - y0);
    const h = o.h !== undefined ? o.h : clamp(36 + dist * 0.22 + Math.max(0, y0 - y) * 0.25, 30, 220);
    const dur = o.dur || clamp(380 + dist * 0.45, 420, 950);
    if (Math.abs(x - x0) > 2) S.face = x > x0 ? 1 : -1;
    await to({ sy: 0.84, sx: 1.12, armL: -12, armR: -12, legL: 0, legR: 0 }, 110);
    await tween(dur, (e, k) => {
      S.x = x0 + (x - x0) * k;
      S.y = y0 + (y - y0) * k;
      S.hop = 4 * h * k * (1 - k);
      const s = Math.sin(Math.PI * k);
      S.sy = 1 + 0.1 * (k < 0.5 ? s : -s * 0.3);
      S.sx = 1 - 0.05 * s;
      S.legL = -24 * s;
      S.legR = 24 * s;
      S.armL = S.armR = 75 * s;
      S.rot = (o.spin || 0) * k;
    }, linear);
    S.hop = 0;
    S.rot = 0;
    await to({ sy: 0.8, sx: 1.16, armL: 0, armR: 0, legL: 0, legR: 0 }, 85);
    await to({ sy: 1, sx: 1 }, 320, easeOutBack);
  }
  async function moveTo(x, y) {
    x = clamp(x, 50, W - 50);
    y = clamp(y, 150, floorY());
    if (reduced()) { S.x = x; S.y = y; return; }
    if (Math.abs(y - S.y) < 8 && Math.abs(S.y - floorY()) < 8) await walkTo(x);
    else await hopTo(x, y);
  }
  const atHome = () => Math.abs(S.x - homeX()) < 12 && Math.abs(S.y - floorY()) < 6;
  async function goHome() { await moveTo(homeX(), floorY()); S.face = S.x > W / 2 ? -1 : 1; }

  // hand position on screen (for carrying letters)
  function handPos(side = 1) {
    const raise = (side > 0 ? S.armR : S.armL) * Math.PI / 180;
    const sh = side > 0 ? [32, -48] : [-34, -48];
    const rest = side > 0 ? [11, 17] : [-11, 17];
    const a = side > 0 ? -raise : raise;
    const vx = rest[0] * Math.cos(a) - rest[1] * Math.sin(a);
    const vy = rest[0] * Math.sin(a) + rest[1] * Math.cos(a);
    const lx = (sh[0] + vx) * S.sx, ly = (sh[1] + vy) * S.sy + S.bob;
    return [S.x + lx * S.face * K * S.scale, S.y - S.hop + ly * K * S.scale];
  }
  // where Bookie should stand so that his raised right hand is at (x, y)
  function standFor(x, y, raise = 90) {
    const a = -raise * Math.PI / 180;
    const vx = 11 * Math.cos(a) - 17 * Math.sin(a), vy = 11 * Math.sin(a) + 17 * Math.cos(a);
    return [x - (32 + vx) * S.face * K, y - (-48 + vy) * K];
  }

  // ---------------------------------------------------------------- expressions, talk, bubbles
  let talkUntil = 0;
  function setExpr(e) { if (EXPR[e]) S.expr = e; }
  let bubble = null;
  function hideBubble(fast) {
    if (!bubble) return;
    const b = bubble.el;
    bubble = null;
    if (fast) { b.remove(); return; }
    b.classList.add('out');
    setTimeout(() => b.remove(), 230);
  }
  function say(text, o = {}) {
    if (mode === 'hidden' || !text) return;
    hideBubble(true);
    const b = document.createElement('div');
    b.className = 'bk-bubble';
    if (o.important) b.setAttribute('role', 'status');
    text.split(/(\s+)/).forEach((w, i) => {
      if (/^\s+$/.test(w)) { b.append(w); return; }
      const s = document.createElement('span');
      s.className = 'w';
      s.style.animationDelay = (i * 22) + 'ms';
      s.textContent = w;
      b.append(s);
    });
    if (o.menu) b.append(o.menu);
    layer.append(b);
    const dur = o.dur || clamp(1800 + text.length * 55, 2200, 6500);
    bubble = { el: b, until: now() + dur, w: 0, h: 0, sticky: !!o.menu };
    talkUntil = now() + clamp(text.length * 45, 500, 2600);
  }
  api.say = (t) => say(t);
  /** A line with one button (e.g. "Explain it"); the button runs fn. */
  api.offer = (text, label, fn) => {
    if (mode === 'hidden') return;
    const m = document.createElement('div');
    m.className = 'bk-menu';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'offer';
    b.textContent = label;
    b.addEventListener('click', (e) => { e.stopPropagation(); hideBubble(true); menuEl = null; fn(); });
    const no = document.createElement('button');
    no.type = 'button';
    no.textContent = 'No thanks';
    no.addEventListener('click', (e) => { e.stopPropagation(); hideBubble(); menuEl = null; });
    m.append(b, no);
    menuEl = m;
    setExpr('happy');
    say(text, { menu: m });
    setTimeout(() => { if (menuEl === m) { hideBubble(); menuEl = null; } }, 12000);
  };
  /** A short reaction to something the user did, at most now and then. */
  let lastNudge = 0;
  api.nudge = (kind) => {
    if (mode === 'hidden' || busy || now() - lastNudge < 40000 || !LINES[kind]) return;
    if (Math.random() > 0.45) return;
    lastNudge = now();
    setExpr('happy');
    setTimeout(() => setExpr('neutral'), 1600);
    say(line(kind));
  };

  // ---------------------------------------------------------------- held items (SVG in the hand)
  const HOLD = {
    scissors: '<g transform="rotate(-30)"><g class="bladeA"><path d="M0 0 L22 -4" stroke="#7d8594" stroke-width="3" stroke-linecap="round"/><circle cx="-4" cy="3" r="4" fill="none" stroke="#d4553d" stroke-width="2.4"/></g><g class="bladeB"><path d="M0 0 L22 4" stroke="#9aa2b0" stroke-width="3" stroke-linecap="round"/><circle cx="-4" cy="-3" r="4" fill="none" stroke="#d4553d" stroke-width="2.4"/></g></g>',
    page: '<rect x="-6" y="-14" width="16" height="20" rx="1.5" fill="#fffaf0" stroke="#1e2028" stroke-width="1.6"/><path d="M-3 -9h10M-3 -5h8M-3 -1h10" stroke="#bfae8a" stroke-width="1.2"/>',
    plane: '<path d="M-10 0 L16 -8 L4 6 Z M4 6 L2 -1 L16 -8" fill="#fffaf0" stroke="#1e2028" stroke-width="1.6" stroke-linejoin="round"/>',
    glasses: '',
  };
  function hold(name) { P.holdR.innerHTML = name ? HOLD[name] : ''; }

  // ---------------------------------------------------------------- render loop
  let blinkAt = now() + rnd(1500, 4000);
  let blinkT = -1;
  let lastPointer = [W / 2, H / 2];
  let lastPointerAt = 0;
  let lastInput = now();
  let napping = false;
  function render(t) {
    const tt = t / 1000;
    // blink
    if (blinkT < 0 && t > blinkAt) { blinkT = t; }
    if (blinkT >= 0) {
      const k = (t - blinkT) / 150;
      S.blink = k < 1 ? Math.sin(Math.PI * k) : 0;
      if (k >= 1) { blinkT = -1; blinkAt = t + (Math.random() < 0.2 ? 180 : rnd(2200, 6000)); }
    }
    // eyes
    let target = S.lookOverride;
    if (!target) {
      const fresh = t - lastPointerAt < 5000;
      if (fresh) {
        const ex = S.x, ey = S.y - S.hop - 58 * K;
        const dx = lastPointer[0] - ex, dy = lastPointer[1] - ey;
        const d = Math.max(1, Math.hypot(dx, dy));
        const m = clamp(d / 260, 0.15, 1);
        target = [dx / d * 2.6 * m * S.face, dy / d * 2.2 * m];
      } else {
        target = [Math.sin(tt * 0.35) * 1.2, Math.sin(tt * 0.23) * 0.6];
      }
    }
    S.look[0] += (target[0] - S.look[0]) * 0.18;
    S.look[1] += (target[1] - S.look[1]) * 0.18;
    const breath = Math.sin(tt * 2.1);
    const ex = EXPR[S.expr] || EXPR.neutral;
    const lid = clamp(Math.max(ex.lid + S.lidExtra, S.blink), 0, 1);
    // apply
    P.root.setAttribute('transform', `scale(${S.face.toFixed(3)} 1)`);
    P.body.setAttribute('transform', `translate(0 ${(S.bob + breath * 0.7).toFixed(2)}) rotate(${S.tilt.toFixed(2)} 0 -50) scale(${S.sx.toFixed(3)} ${(S.sy * (1 + breath * 0.011)).toFixed(3)})`);
    P.legL.setAttribute('transform', `rotate(${S.legL.toFixed(2)} -14 -22)`);
    P.legR.setAttribute('transform', `rotate(${S.legR.toFixed(2)} 10 -22)`);
    P.armL.setAttribute('transform', `rotate(${(S.armL + Math.sin(tt * 1.3) * 2).toFixed(2)} -34 -48)`);
    P.armR.setAttribute('transform', `rotate(${(-S.armR - Math.sin(tt * 1.3 + 1) * 2).toFixed(2)} 32 -48)`);
    const o = S.open;
    P.cover.setAttribute('transform', o > 0.001 ? `translate(-34 0) scale(${(1 - 0.82 * o).toFixed(3)} 1) skewY(${(-9 * o).toFixed(2)}) translate(34 0)` : '');
    P.inner.style.display = o > 0.001 ? '' : 'none';
    P.pupils.setAttribute('transform', `translate(${S.look[0].toFixed(2)} ${S.look[1].toFixed(2)})`);
    const sq = (1 - lid * 0.9).toFixed(3);
    P.eyeL.setAttribute('transform', `translate(0 ${(-58 * (1 - sq)).toFixed(2)}) scale(1 ${sq})`);
    P.eyeR.setAttribute('transform', `translate(0 ${(-58 * (1 - sq)).toFixed(2)}) scale(1 ${sq})`);
    P.browL.setAttribute('transform', `translate(0 ${ex.bl[0]}) rotate(${ex.bl[1]} -12 -69)`);
    P.browR.setAttribute('transform', `translate(0 ${ex.br[0]}) rotate(${ex.br[1]} 12 -69)`);
    P.browL.style.opacity = P.browR.style.opacity = ex.brows ? 1 : 0;
    const talking = t < talkUntil && Math.floor(t / 115) % 2 === 0;
    P.mouth.setAttribute('d', talking ? TALK : ex.m);
    P.mouth.setAttribute('fill', talking || ex.fill ? '#1e2028' : 'none');
    P.ribbon.setAttribute('transform', `rotate(${(Math.sin(tt * 1.8) * 6 + S.ribbon).toFixed(2)} 31.5 -23)`);
    P.shadow.setAttribute('transform', `translate(0 ${(S.hop / (K * S.scale)).toFixed(2)}) scale(${clamp(1 - S.hop / 260, 0.45, 1).toFixed(3)} 1)`);
    P.shadow.style.opacity = clamp(1 - S.hop / 300, 0.3, 1);
    // shy: at home and idle, Bookie ducks below the edge while you read near him, and pops up when you point at him
    const near = !busy && !dragging && atHome() && t - lastPointerAt < 4000 &&
      Math.hypot(lastPointer[0] - S.x, lastPointer[1] - (S.y - 50 * K)) < 170 && !el.matches(':hover') && !bubble;
    S.duck += ((near ? 1 : 0) - S.duck) * (near ? 0.12 : 0.2);
    el.style.transform = `translate(${S.x.toFixed(1)}px, ${(S.y - S.hop + S.duck * 58 * K).toFixed(1)}px) rotate(${S.rot.toFixed(2)}deg) scale(${S.scale})`;
    // a carried letter follows the hand
    if (carry) {
      const [hx, hy] = handPos(1);
      carry.style.transform = `translate(${(hx - carry._w / 2).toFixed(1)}px, ${(hy - carry._h * 0.95).toFixed(1)}px) rotate(${(Math.sin(tt * 3) * 8).toFixed(1)}deg)`;
    }
    // bubble follows Bookie
    if (bubble) {
      if (!bubble.sticky && t > bubble.until) hideBubble();
      else {
        const b = bubble.el;
        if (!bubble.w || (bubble.n = (bubble.n || 0) + 1) % 8 === 0) { bubble.w = b.offsetWidth; bubble.h = b.offsetHeight; }
        const topY = S.y - S.hop - HEAD * K * S.scale;
        let by = topY - bubble.h - 12;
        let below = false;
        if (by < 64) { by = S.y - S.hop + 14; below = true; }
        const bx = clamp(S.x - bubble.w / 2 + 10 * S.face, 8, W - bubble.w - 8);
        b.classList.toggle('below', below);
        b.style.setProperty('--tail-x', clamp(S.x - bx, 20, bubble.w - 20) + 'px');
        b.style.transform = `translate(${bx.toFixed(1)}px, ${by.toFixed(1)}px)`;
      }
    }
    requestAnimationFrame(render);
  }

  // ---------------------------------------------------------------- flying bits
  function flyEl(cls, text) {
    const f = document.createElement('div');
    f.className = 'bk-fly' + (cls ? ' ' + cls : '');
    if (text !== undefined) f.textContent = text;
    layer.append(f);
    flies.add(f);
    const rm = f.remove.bind(f);
    f.remove = () => { flies.delete(f); rm(); };
    return f;
  }
  function copyFont(f, src) {
    const cs = getComputedStyle(src);
    for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariationSettings', 'fontOpticalSizing', 'letterSpacing', 'color']) f.style[k] = cs[k];
    f.style.lineHeight = '1';
  }
  /** Fly element f from (x0,y0) to a moving target getter over dur ms on an arc; resolves at arrival. */
  function flight(f, from, toFn, dur, o = {}) {
    const lift = o.lift !== undefined ? o.lift : 70;
    const spin = o.spin || 0;
    return tween(dur, (e, k) => {
      const [tx, ty] = toFn();
      const x = from[0] + (tx - from[0]) * e;
      const y = from[1] + (ty - from[1]) * e - Math.sin(Math.PI * k) * lift;
      f.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(spin * e).toFixed(1)}deg) scale(${(o.scale ? 1 + (o.scale - 1) * Math.sin(Math.PI * k) : 1).toFixed(3)})`;
    }, o.ease || easeInOut);
  }
  function confetti(x, y, n = 22, chars) {
    const set = chars || 'ABCDEFGHIJKLMNOPQRSTUVWXYZ?!&';
    const cols = ['var(--red)', 'var(--blue)', 'var(--amber)', 'var(--green)', 'var(--violet)', 'var(--ink)'];
    const bits = [];
    for (let i = 0; i < n; i++) {
      const f = flyEl('bk-confetti', set[Math.floor(Math.random() * set.length)]);
      f.style.color = pick(cols);
      bits.push({ f, x, y, vx: rnd(-260, 260), vy: rnd(-620, -280), r: rnd(-200, 200), vr: rnd(-500, 500) });
    }
    const t0 = now();
    let last = t0;
    const step = () => {
      const t = now();
      const dt = Math.min(0.04, (t - last) / 1000);
      last = t;
      const age = (t - t0) / 1000;
      for (const b of bits) {
        b.vy += 1100 * dt;
        b.vx *= 0.99;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.r += b.vr * dt;
        b.f.style.transform = `translate(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px) rotate(${b.r.toFixed(0)}deg)`;
        b.f.style.opacity = clamp(1.8 - age, 0, 1);
      }
      if (age < 1.9) requestAnimationFrame(step); else bits.forEach((b) => b.f.remove());
    };
    requestAnimationFrame(step);
  }
  function puff(x, y, n = 8) {
    for (let i = 0; i < n; i++) {
      const f = flyEl('dust');
      const a = rnd(-Math.PI, 0), sp = rnd(20, 60);
      const t0 = now();
      const step = () => {
        const k = (now() - t0) / 700;
        f.style.transform = `translate(${(x + Math.cos(a) * sp * k).toFixed(1)}px, ${(y + Math.sin(a) * sp * k).toFixed(1)}px) scale(${(0.6 + k * 1.6).toFixed(2)})`;
        f.style.opacity = clamp(1 - k, 0, 1);
        if (k < 1) requestAnimationFrame(step); else f.remove();
      };
      requestAnimationFrame(step);
    }
  }

  // ---------------------------------------------------------------- finding things in the page
  const TEXT_TARGETS = CFG.textTargets || '.notes-doc .item .text, .notes-doc .doc-title, .notes-doc h3, .lcard-title, .page-head h1, .lh-title h1, .flip-text, .cue-text, .takeaways li';
  function visibleEl(e) {
    if (!e.isConnected) return false;
    const r = e.getBoundingClientRect();
    if (r.bottom < 120 || r.top > H - 40 || r.width < 20) return false;
    if (e.closest('textarea, input, [contenteditable], .user-note-edit, .bk-bubble')) return false;
    if (e.matches(':hover') || (document.activeElement && e.contains(document.activeElement))) return false;
    return true;
  }
  function textNodes(e) {
    const out = [];
    const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.nodeValue.trim().length > 2 && !n.parentElement.closest('.bk-stolen, .bk-word, sup, sub, .ts, .badge, .kind, .ai-note, .unclear-mark, .section-range, .sec-num')
        ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
    });
    while (w.nextNode()) out.push(w.currentNode);
    return out;
  }
  function rectOf(node, a, b) {
    const r = document.createRange();
    r.setStart(node, a);
    r.setEnd(node, b);
    const rects = r.getClientRects();
    return rects.length === 1 ? rects[0] : null;   // skip text that wraps across lines
  }
  function onScreen(r, e) {
    if (!r || r.width < 3 || r.top < 110 || r.bottom > H - 30 || r.left < 12 || r.right > W - 12) return false;
    const hit = pageAt(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && (hit === e || e.contains(hit));
  }
  /** The page element at (x, y), looking through Bookie and his bubbles. */
  function pageAt(x, y) {
    for (const h of document.elementsFromPoint(x, y)) if (!layer.contains(h)) return h;
    return null;
  }
  function findLetter() {
    const els = shuffle([...document.querySelectorAll(TEXT_TARGETS)].filter(visibleEl)).slice(0, 14);
    for (const e of els) {
      for (const n of shuffle(textNodes(e))) {
        const idx = [];
        for (let i = 0; i < n.nodeValue.length; i++) if (/[A-Za-zÀ-ÖØ-öø-ÿ]/.test(n.nodeValue[i])) idx.push(i);
        for (const i of shuffle(idx).slice(0, 6)) {
          const r = rectOf(n, i, i + 1);
          if (onScreen(r, e)) return { node: n, i, rect: r, el: e };
        }
      }
    }
    return null;
  }
  function findWord() {
    const els = shuffle([...document.querySelectorAll(TEXT_TARGETS)].filter(visibleEl)).slice(0, 14);
    for (const e of els) {
      for (const n of shuffle(textNodes(e))) {
        const words = [...n.nodeValue.matchAll(/[A-Za-zÀ-ÖØ-öø-ÿ]{4,12}/g)];
        for (const m of shuffle(words).slice(0, 5)) {
          const r = rectOf(n, m.index, m.index + m[0].length);
          if (onScreen(r, e)) return { node: n, start: m.index, end: m.index + m[0].length, rect: r, el: e };
        }
      }
    }
    return null;
  }
  function findHeading() {
    const hs = [...document.querySelectorAll(CFG.headings || '.notes-doc h3.page-title, .notes-doc h3.sec-head, .lcard-title, .flip-text')].filter(visibleEl).filter((e) => {
      const r = e.getBoundingClientRect();
      return r.top > 130 && r.bottom < H - 60;
    });
    return hs.length ? pick(hs) : null;
  }
  function findPokeable() {
    const bs = [...document.querySelectorAll(CFG.pokeables || 'button.primary, .chip, .lcard, .tab, .page-tab, .chip-btn')].filter((b) => {
      if (b.disabled || b.closest('.bk-bubble, .menu-pop')) return false;
      const r = b.getBoundingClientRect();
      const hit = pageAt(r.left + r.width / 2, r.top + r.height / 2);
      return r.width > 10 && r.top > 140 && r.bottom < H - 30 && r.left > 60 && r.right < W - 60 && !!hit && b.contains(hit);
    });
    return bs.length ? pick(bs) : null;
  }
  function findPane() {
    const ps = [...document.querySelectorAll(CFG.panes || '.pane, .box')].filter((p) => {
      const r = p.getBoundingClientRect();
      return r.top > 150 && r.top < H - 160 && r.width > 240;
    });
    return ps.length ? pick(ps) : null;
  }

  // ---------------------------------------------------------------- page tampering (always restorable)
  function wrapChar(node, i) {
    const ch = node.nodeValue[i];
    const mid = node.splitText(i);
    mid.splitText(1);
    const span = document.createElement('span');
    span.className = 'bk-stolen';
    span.dataset.ch = ch;
    mid.replaceWith(span);
    span.append(mid);
    const t = {
      span, ch,
      restore() {
        tampered.delete(t);
        if (!span.isConnected) return;
        const parent = span.parentNode;
        span.replaceWith(document.createTextNode(ch));
        parent.normalize();
      },
    };
    tampered.add(t);
    return t;
  }
  function wrapWord(node, a, b) {
    const word = node.nodeValue.slice(a, b);
    const mid = node.splitText(a);
    mid.splitText(b - a);
    const wrap = document.createElement('span');
    wrap.className = 'bk-word';
    wrap.style.whiteSpace = 'nowrap';
    const letters = [...word].map((ch) => { const s = document.createElement('span'); s.className = 'bk-twist'; s.textContent = ch; return s; });
    wrap.append(...letters);
    mid.replaceWith(wrap);
    const t = {
      wrap, letters, word,
      restore() {
        tampered.delete(t);
        if (!wrap.isConnected) return;
        const parent = wrap.parentNode;
        wrap.replaceWith(document.createTextNode(word));
        parent.normalize();
      },
    };
    tampered.add(t);
    return t;
  }
  /** Stand next to a rect without covering it: left or right of it, feet on its baseline. */
  function besideRect(r) {
    const left = r.left - 64;
    const right = r.right + 64;
    const x = left > 70 && (right > W - 70 || Math.random() < 0.5) ? left : right;
    return [x, clamp(r.bottom + 4, 160, floorY())];
  }

  // ---------------------------------------------------------------- tricks
  async function lookAround() {
    S.lookOverride = [-3.4, 0.5];
    await to({ tilt: -4 }, 300);
    await wait(rnd(500, 900));
    S.lookOverride = [3.4, 0.5];
    await to({ tilt: 4 }, 400);
    await wait(rnd(400, 800));
    S.lookOverride = [0, -2.6];
    await to({ tilt: 0 }, 300);
    await wait(500);
  }
  async function stretch() {
    setExpr('sleepy');
    await to({ armL: 165, armR: 165, sy: 1.12, sx: 0.94 }, 600);
    await wait(700);
    await to({ armL: 0, armR: 0, sy: 1, sx: 1 }, 500, easeOutBack);
    setExpr('neutral');
  }
  async function wave() {
    S.face = lastPointer[0] > S.x ? 1 : -1;
    setExpr('happy');
    await to({ armR: 150 }, 250);
    for (let i = 0; i < 3; i++) { await to({ armR: 120 }, 160); await to({ armR: 160 }, 160); }
    await to({ armR: 0 }, 300);
  }
  async function backflip(silent) {
    setExpr('grin');
    await to({ sy: 0.8, sx: 1.15, armL: -20, armR: -20 }, 160);
    const dir = S.face > 0 ? -1 : 1;
    await tween(820, (e, k) => {
      S.hop = 4 * 110 * k * (1 - k);
      S.rot = dir * 360 * easeInOut(clamp((k - 0.08) / 0.84, 0, 1));
      const s = Math.sin(Math.PI * k);
      S.sy = 1 + 0.06 * s;
      S.armL = S.armR = 150 * s;
      S.legL = -40 * s;
      S.legR = 40 * s;
    }, linear);
    S.hop = 0;
    S.rot = 0;
    await to({ sy: 0.78, sx: 1.18, armL: 0, armR: 0, legL: 0, legR: 0 }, 90);
    setExpr('happy');
    await to({ sy: 1, sx: 1 }, 350, easeOutBack);
    if (!silent) say(line('flip'));
    await wait(900);
  }
  async function spin() {
    setExpr('happy');
    const f0 = S.face;
    await tween(1100, (e) => { S.face = f0 * Math.cos(e * Math.PI * 4); S.armL = S.armR = 60 * Math.sin(e * Math.PI); }, easeInOut);
    S.face = f0;
    say(line('spin'));
    await wait(800);
  }
  async function juggle() {
    setExpr('happy');
    await to({ open: 0.55 }, 280);
    const balls = shuffle('AEIOUBK'.split('')).slice(0, 3).map((c) => {
      const f = flyEl('', c);
      f.style.font = "400 22px/1 'Young Serif', Georgia, serif";
      f.style.color = pick(['var(--red)', 'var(--blue)', 'var(--green)']);
      return f;
    });
    await to({ open: 0 }, 220);
    say(line('juggle'));
    const t0 = now();
    await tween(3200, () => {
      const t = (now() - t0) / 1000;
      const cx = S.x, top = S.y - HEAD * K;
      balls.forEach((f, i) => {
        const a = t * 5.2 + (i * Math.PI * 2) / 3;
        const x = cx + Math.cos(a) * 30 - 8;
        const y = top - 18 - Math.abs(Math.sin(a)) * 52;
        f.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(a * 60).toFixed(0)}deg)`;
      });
      S.armL = 60 + Math.sin(t * 10.4) * 25;
      S.armR = 60 - Math.sin(t * 10.4) * 25;
    }, linear);
    await to({ open: 0.6, armL: 30, armR: 30 }, 200);
    await Promise.all(balls.map((f, i) => {
      const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(f.style.transform) || [0, S.x, S.y - 150];
      return flight(f, [Number(m[1]), Number(m[2])], () => [S.x - 6, S.y - 52 * K], 300 + i * 90, { lift: 20 }).then(() => f.remove());
    }));
    await to({ open: 0, armL: 0, armR: 0 }, 260);
    await wait(400);
  }
  async function pageFan() {
    setExpr('happy');
    for (let i = 0; i < 3; i++) {
      await to({ open: 0.85, ribbon: 18 }, 140);
      await to({ open: 0.2, ribbon: -14 }, 140);
    }
    await to({ open: 0, ribbon: 0 }, 200);
    say(line('fan'));
    await wait(1200);
  }
  async function sneeze() {
    setExpr('surprised');
    say('Ah… ah…', { dur: 1500 });
    await to({ sy: 1.1, tilt: -6 * S.face, lidExtra: 0.5 }, 700);
    await wait(500);
    await to({ sy: 1.14 }, 300);
    say('ACHOO!', { dur: 1000 });
    await to({ sy: 0.82, sx: 1.12, tilt: 10 * S.face }, 90);
    puff(S.x + 26 * S.face, S.y - 45 * K, 10);
    await to({ sy: 1, sx: 1, tilt: 0, lidExtra: 0 }, 400, easeOutBack);
    setExpr('smug');
    await wait(600);
    say(line('sneeze'));
    await wait(1500);
  }
  async function moonwalk() {
    setExpr('smug');
    const d = (S.x > W / 2 ? -1 : 1) * rnd(90, 160);
    await walkTo(S.x + d, { backwards: true, speed: 95 });
    await wait(300);
    await walkTo(S.x - d, { speed: 170 });
  }
  // ---------------------------------------------------------------- more tricks (ADR-065)
  function notes(n, from) {
    for (let i = 0; i < n; i++) {
      const f = flyEl('note', pick(['♪', '♫', '♩']));
      f.style.font = "400 20px/1 'Young Serif', Georgia, serif";
      f.style.color = pick(['var(--red)', 'var(--blue)', 'var(--green)', 'var(--amber)']);
      const x0 = from[0] + rnd(-6, 6), y0 = from[1];
      const dx = rnd(-40, 40), t0 = now() + i * 260;
      const step = () => {
        const k = (now() - t0) / 1600;
        if (k < 0) { requestAnimationFrame(step); return; }
        if (k >= 1 || !f.isConnected) { f.remove(); return; }
        f.style.opacity = String(1 - k);
        f.style.transform = `translate(${(x0 + dx * k + Math.sin(k * 9) * 8).toFixed(1)}px, ${(y0 - 70 * k).toFixed(1)}px) rotate(${(Math.sin(k * 6) * 20).toFixed(0)}deg)`;
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  }
  const mouthAt = () => [S.x + 4 * S.face, S.y - S.hop - 50 * K];
  async function dance() {
    setExpr('happy');
    say(line('dance'));
    notes(5, [S.x, S.y - HEAD * K]);
    const t0 = now();
    await tween(3200, () => {
      const t = (now() - t0) / 1000;
      const beat = Math.sin(t * Math.PI * 4);
      S.hop = Math.max(0, beat) * 10;
      S.tilt = Math.sin(t * Math.PI * 2) * 10;
      S.armL = 90 + Math.sin(t * Math.PI * 4) * 60;
      S.armR = 90 - Math.sin(t * Math.PI * 4) * 60;
      S.legL = Math.max(0, beat) * 35;
      S.legR = Math.max(0, -beat) * -35;
      S.face = Math.sin(t * Math.PI) >= 0 ? 1 : -1;
    }, linear);
    await to({ hop: 0, tilt: 0, armL: 0, armR: 0, legL: 0, legR: 0 }, 300, easeOutBack);
    await wait(500);
  }
  async function yawn() {
    setExpr('surprised');
    await to({ armL: 150, armR: 150, sy: 1.1, lidExtra: 0.6 }, 700);
    say(line('yawn'), { dur: 2200 });
    await wait(900);
    setExpr('sleepy');
    await to({ armL: 0, armR: 0, sy: 1, lidExtra: 0 }, 600, easeOutBack);
    await wait(900);
    setExpr('neutral');
  }
  async function hiccup() {
    setExpr('surprised');
    for (let i = 0; i < 3; i++) {
      await to({ hop: 14, sy: 1.08 }, 90);
      if (i === 0) say(line('hiccup'), { dur: 2600 });
      await to({ hop: 0, sy: 1 }, 160, easeOutBack);
      await wait(rnd(500, 900));
    }
    setExpr('smug');
    await wait(500);
  }
  async function trip() {
    setExpr('happy');
    const dir = S.x > W / 2 ? -1 : 1;
    await walkTo(S.x + dir * rnd(50, 90), { speed: 130 });
    setExpr('surprised');
    await to({ rot: 78 * dir, hop: 4, armL: 160, armR: 160 }, 260, easeOut);
    await to({ hop: 0 }, 120);
    puff(S.x + 30 * dir, S.y - 6, 7);
    await wait(700);
    setExpr('effort');
    await to({ rot: 0, armL: 0, armR: 0 }, 450, easeOutBack);
    for (let i = 0; i < 2; i++) { await to({ armR: 50 }, 120); await to({ armR: 10 }, 120); }
    setExpr('smug');
    say(line('trip'));
    await wait(1600);
  }
  async function tapFoot() {
    setExpr('smug');
    S.lookOverride = [S.face * 3.4, -0.5];
    say(line('tap'), { dur: 2400 });
    for (let i = 0; i < 6; i++) { await to({ legR: -24 }, 110); await to({ legR: 0 }, 110); }
    S.lookOverride = null;
    await wait(400);
  }
  async function jacks() {
    setExpr('effort');
    say(line('jacks'), { dur: 2600 });
    for (let i = 0; i < 5; i++) {
      await to({ armL: 165, armR: 165, legL: 26, legR: -26, hop: 8 }, 170);
      await to({ armL: 0, armR: 0, legL: 0, legR: 0, hop: 0 }, 170);
    }
    setExpr('happy');
    await to({ sy: 0.9 }, 100);
    await to({ sy: 1 }, 300, easeOutBack);
    await wait(500);
  }
  async function peekaboo() {
    setExpr('neutral');
    await to({ armL: 175, armR: 175, lidExtra: 1 }, 300);
    await wait(1100);
    setExpr('grin');
    await to({ armL: 120, armR: 120, lidExtra: 0, hop: 10 }, 140, easeOut);
    say(line('peek'));
    await to({ hop: 0, armL: 0, armR: 0 }, 300, easeOutBack);
    await wait(1400);
  }
  async function whistle() {
    setExpr('smug');
    const look = [[-3.4, -1], [3.4, -1], [0, -2.6]];
    say(line('whistle'), { dur: 2600 });
    for (let i = 0; i < 3; i++) {
      S.lookOverride = look[i];
      notes(2, mouthAt());
      await wait(700);
    }
    S.lookOverride = null;
    await wait(300);
  }
  async function bow() {
    setExpr('happy');
    await to({ tilt: 34 * S.face, armL: -30, armR: 70 }, 420);
    say(line('bow'));
    await wait(700);
    await to({ tilt: 0, armL: 0, armR: 0 }, 420, easeOutBack);
    await wait(900);
  }
  async function dizzy() {
    setExpr('sleepy');
    const stars = [0, 1, 2].map(() => {
      const f = flyEl('star', '★');
      f.style.font = "400 16px/1 'Young Serif', Georgia, serif";
      f.style.color = 'var(--bk-trim, #f0b43c)';
      return f;
    });
    say(line('dizzy'));
    const t0 = now();
    await tween(2000, () => {
      const t = (now() - t0) / 1000;
      S.tilt = Math.sin(t * 7) * 14;
      S.rot = Math.sin(t * 3.5) * 6;
      stars.forEach((f, i) => {
        const a = t * 6 + (i * Math.PI * 2) / 3;
        const x = S.x + Math.cos(a) * 34 - 6, y = S.y - S.hop - HEAD * K - 10 + Math.sin(a) * 8;
        f.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      });
    }, linear);
    stars.forEach((f) => f.remove());
    await to({ tilt: 0, rot: 0 }, 400, easeOutBack);
    setExpr('neutral');
    await wait(800);
  }

  async function chatter() {
    setExpr('neutral');
    say(line('idle'));
    await wait(2600);
  }
  async function readHeading() {
    const hEl = findHeading();
    if (!hEl) return;
    const r = hEl.getBoundingClientRect();
    const [x, y] = besideRect({ left: r.left, right: Math.min(r.right, r.left + 340), bottom: r.bottom });
    await moveTo(x, y);
    S.face = (r.left + r.right) / 2 > S.x ? 1 : -1;
    setExpr('think');
    for (let i = 0; i < 3; i++) { S.lookOverride = [S.face * 3.4, -0.5]; await wait(380); S.lookOverride = [S.face * 1.5, 0.3]; await wait(380); }
    const text = (hEl.textContent || '').replace(/\s+/g, ' ').replace(/^\d\d\s*/, '').trim();
    const short = text.length > 34 ? text.slice(0, 32).replace(/\s\S*$/, '') + '…' : text;
    setExpr('grin');
    say(line('read', { h: short }));
    await wait(2800);
    S.lookOverride = null;
  }
  async function pokeThing() {
    const b = findPokeable();
    if (!b) return;
    const r = b.getBoundingClientRect();
    const [x, y] = besideRect(r);
    await moveTo(x, y);
    S.face = (r.left + r.right) / 2 > S.x ? 1 : -1;
    setExpr('grin');
    await to({ armR: 80 }, 220);
    await to({ armR: 95, tilt: 6 * S.face }, 120);
    b.classList.remove('bk-wiggle');
    void b.offsetWidth;
    b.classList.add('bk-wiggle');
    setTimeout(() => b.classList.remove('bk-wiggle'), 700);
    await to({ armR: 0, tilt: 0 }, 260);
    say(line('poke'));
    await wait(1600);
  }
  async function sitOnPane() {
    const p = findPane();
    if (!p) return;
    const r = p.getBoundingClientRect();
    const x = clamp(rnd(r.left + 60, r.right - 60), 70, W - 70);
    await moveTo(x, r.top + 3);
    setExpr('happy');
    await to({ sy: 0.9, legL: -78, legR: -70 }, 300);
    say(line('sit'));
    const t0 = now();
    await tween(rnd(5000, 8000), () => {
      const t = (now() - t0) / 1000;
      S.legL = -78 + Math.sin(t * 4) * 16;
      S.legR = -70 - Math.sin(t * 4) * 16;
    }, linear);
    await to({ sy: 1, legL: 0, legR: 0 }, 250);
  }
  async function peek() {
    const side = S.x > W / 2 ? 1 : -1;
    await walkTo(side > 0 ? W + 70 : -70, { speed: 200 });
    await wait(rnd(1600, 2600));
    S.face = -side;
    await walkTo(side > 0 ? W - 46 : 46, { speed: 120 });
    setExpr('grin');
    say(line('peek'));
    await wait(1800);
  }
  async function paperPlane() {
    setExpr('think');
    await to({ open: 0.7 }, 300);
    hold('page');
    await to({ armR: 30 }, 200);
    await to({ open: 0 }, 220);
    setExpr('effort');
    for (let i = 0; i < 3; i++) { await to({ armR: 60, sy: 0.96 }, 120); await to({ armR: 35, sy: 1 }, 120); }
    hold('plane');
    setExpr('grin');
    await to({ armR: -30 }, 300);
    await to({ armR: 140 }, 140);
    hold(null);
    const [hx, hy] = handPos(1);
    const f = flyEl('plane');
    f.innerHTML = '<svg viewBox="-12 -10 30 18"><path d="M-10 0 L16 -8 L4 6 Z M4 6 L2 -1 L16 -8" fill="#fffaf0" stroke="#1e2028" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    const dir = S.face;
    const dist = W + 200;
    say(line('plane'));
    S.lookOverride = [dir * 3.4, -2];
    const my = tok;
    const t0 = now();
    await new Promise((res) => {
      const step = () => {
        const k = (now() - t0) / 3200;
        if (my !== tok || k >= 1) { f.remove(); res(); return; }
        const x = hx + dir * dist * k;
        const y = hy - 120 * k + Math.sin(k * 9) * 26;
        const ang = Math.atan2(-120 + Math.cos(k * 9) * 26 * 9, dir * dist) * 180 / Math.PI;
        f.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${ang.toFixed(1)}deg) scale(${dir} 1)`;
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    S.lookOverride = null;
    await to({ armR: 0 }, 300);
  }
  async function stealLetter() {
    const tgt = findLetter();
    if (!tgt) return;
    const [x, y] = besideRect(tgt.rect);
    await moveTo(x, y);
    // the page may have moved while hopping: find the letter again
    const r0 = rectOf(tgt.node, tgt.i, tgt.i + 1);
    if (!tgt.node.isConnected || !onScreen(r0, tgt.el)) return;
    S.face = r0.left > S.x ? 1 : -1;
    setExpr('grin');
    S.lookOverride = [S.face * 3.4, 0];
    await to({ armR: 70 }, 260);
    const fly = flyEl('');
    copyFont(fly, tgt.node.parentElement);
    fly.textContent = tgt.node.nodeValue[tgt.i];
    const ghost = wrapChar(tgt.node, tgt.i);
    fly._w = r0.width;
    fly._h = r0.height;
    fly.style.transform = `translate(${r0.left}px, ${r0.top}px)`;
    await flight(fly, [r0.left, r0.top], () => { const [hx, hy] = handPos(1); return [hx - r0.width / 2, hy - r0.height * 0.95]; }, 420, { lift: 40, spin: 360 * S.face });
    carry = fly;
    await to({ armR: 25 }, 200);
    say(line('steal', { c: ghost.ch }));
    S.lookOverride = null;
    await wait(1400);
    await goHome();
    // toss it about while waiting
    const until = now() + rnd(6000, 11000);
    while (now() < until) {
      await wait(rnd(1200, 2000));
      if (!ghost.span.isConnected) break;
      setExpr('happy');
      const c = carry;
      carry = null;
      const [hx, hy] = handPos(1);
      await flight(c, [hx - c._w / 2, hy - c._h], () => { const [x2, y2] = handPos(1); return [x2 - c._w / 2, y2 - c._h]; }, 600, { lift: 70, spin: 360 });
      carry = c;
      setExpr('smug');
    }
    // give it back
    if (ghost.span.isConnected) {
      const r1 = ghost.span.getBoundingClientRect();
      if (r1.top > 90 && r1.bottom < H - 10) {
        const [x1, y1] = besideRect(r1);
        await moveTo(x1, y1);
        const r2 = ghost.span.getBoundingClientRect();
        S.face = r2.left > S.x ? 1 : -1;
        await to({ armR: 100 }, 200);
        const c = carry;
        carry = null;
        const [hx, hy] = handPos(1);
        await flight(c, [hx - c._w / 2, hy - c._h], () => { const r3 = ghost.span.getBoundingClientRect(); return [r3.left, r3.top]; }, 420, { lift: 50, spin: -360 * S.face });
        c.remove();
        ghost.restore();
        setExpr('happy');
        say(line('give', { c: ghost.ch }));
        await to({ armR: 0 }, 260);
        await wait(1800);
      }
    }
    ghost.restore();
  }
  async function twistWord() {
    const tgt = findWord();
    if (!tgt) return;
    const [x, y] = besideRect(tgt.rect);
    await moveTo(x, y);
    if (!tgt.node.isConnected) return;
    const r0 = rectOf(tgt.node, tgt.start, tgt.end);
    if (!onScreen(r0, tgt.el)) return;
    S.face = (r0.left + r0.right) / 2 > S.x ? 1 : -1;
    setExpr('grin');
    const w = wrapWord(tgt.node, tgt.start, tgt.end);
    for (let i = 0; i < 2; i++) { await to({ armR: 110, armL: 60, tilt: 5 * S.face }, 180); await to({ armR: 60, armL: 110, tilt: -5 * S.face }, 180); }
    const wild = Math.floor(Math.random() * w.letters.length);
    w.letters.forEach((s, i) => {
      s.style.transitionDelay = (i * 45) + 'ms';
      s.style.transform = i === wild ? (Math.random() < 0.5 ? 'rotate(180deg)' : 'scaleX(-1)') : `rotate(${rnd(-28, 28).toFixed(0)}deg) translateY(${rnd(-3, 3).toFixed(1)}px)`;
    });
    await to({ armR: 0, armL: 0, tilt: 0 }, 250);
    say(line('twist'));
    await wait(1600);
    await goHome();
    await wait(rnd(2500, 5000));
    if (w.wrap.isConnected) {
      setExpr('smug');
      await to({ armR: 120 }, 160);
      await to({ armR: 80 }, 90);
      w.letters.forEach((s, i) => { s.style.transitionDelay = (i * 30) + 'ms'; s.style.transform = 'none'; });
      say(line('untwist'));
      await to({ armR: 0 }, 300);
      await wait(900);
    }
    w.restore();
  }
  /** A wiggly scissor path on empty paper near Bookie, or null. */
  function cutPath() {
    const Paper = window.Paper;
    const starts = Paper.backgroundPoints({ near: [S.x, S.y - 60], clear: 12 }).slice(0, 60);
    for (const st of shuffle(starts.slice(0, 24)).concat(starts.slice(24))) {
      for (const len of [190, 150, 110, 80]) {
        for (const a of shuffle([0, Math.PI, 0.35, -0.35, Math.PI - 0.35, Math.PI + 0.35, Math.PI / 2, -Math.PI / 2])) {
          const pts = [];
          for (let i = 0; i <= 10; i++) {
            const k = i / 10;
            pts.push([st[0] + Math.cos(a) * len * k + Math.sin(k * 7) * 4 * Math.sin(a + 1), st[1] + Math.sin(a) * len * k + Math.cos(k * 5) * 5 * Math.cos(a)]);
          }
          if (pts.every(([x, y]) => x > 20 && x < W - 20 && y > 96 && y < H - 8 && Paper.isBackground(x, y))) return { pts, dir: Math.cos(a) >= 0 ? 1 : -1 };
        }
      }
    }
    return null;
  }
  async function cutPaper() {
    const Paper = window.Paper;
    if (!Paper || !Paper.enabled()) return;
    const path = cutPath();
    if (!path) return;
    const { pts, dir } = path;
    S.face = dir;
    const [sx, sy] = standFor(pts[0][0], pts[0][1], 80);
    await moveTo(sx, sy);
    S.face = dir;
    setExpr('grin');
    hold('scissors');
    await to({ armR: 80 }, 220);
    const bA = () => P.holdR.querySelector('.bladeA');
    const bB = () => P.holdR.querySelector('.bladeB');
    let snipT = 0;
    await Paper.cut(pts, {
      duration: 1500,
      onProgress: (x, y) => {
        const [tx, ty] = standFor(x, y, 80);
        S.x = tx; S.y = ty;
        snipT += 1;
        const o = Math.abs(Math.sin(snipT * 0.5)) * 18;
        if (bA()) bA().setAttribute('transform', `rotate(${-o})`);
        if (bB()) bB().setAttribute('transform', `rotate(${o})`);
        S.legL = Math.sin(snipT * 0.3) * 14;
        S.legR = -S.legL;
      },
    });
    S.legL = S.legR = 0;
    say(line('snip'));
    await to({ armR: 0 }, 300);
    hold(null);
    await wait(1600);
  }
  async function crumplePaper() {
    const Paper = window.Paper;
    if (!Paper || !Paper.enabled()) return;
    const p = Paper.backgroundPoint({ near: [S.x, S.y - 60], clear: 30 }) || Paper.backgroundPoint({ near: [S.x, S.y - 60], clear: 14 });
    if (!p) return;
    await moveTo(p[0], p[1] + 20);
    setExpr('effort');
    await to({ armL: -30, armR: -30, sy: 0.92 }, 200);
    const pr = Paper.crumple(p[0], p[1] - 10, { hold: 1500, strength: 0.75 });
    await tween(1500, (e, k) => { S.sy = 0.82 + Math.sin(k * 30) * 0.03; S.sx = 1.1; }, linear);
    await pr;
    setExpr('happy');
    await to({ sy: 1, sx: 1, armL: 0, armR: 0 }, 400, easeOutBack);
    say(line('squish'));
    await wait(1800);
  }
  async function nap() {
    napping = true;
    setExpr('sleepy');
    let nextZ = 0;
    const my = tok;
    while (napping && my === tok) {
      if (now() > nextZ) {
        nextZ = now() + 1400;
        const z = flyEl('z', pick(['z', 'Z', 'z']));
        const x0 = S.x + 22 * S.face, y0 = S.y - HEAD * K;
        const t0 = now();
        const st = () => {
          const k = (now() - t0) / 2200;
          z.style.transform = `translate(${(x0 + Math.sin(k * 6) * 10 + k * 20 * S.face).toFixed(1)}px, ${(y0 - k * 60).toFixed(1)}px) scale(${(0.6 + k).toFixed(2)})`;
          z.style.opacity = clamp(1 - k, 0, 1);
          if (k < 1) requestAnimationFrame(st); else z.remove();
        };
        requestAnimationFrame(st);
      }
      S.sy = 1 - Math.sin(now() / 700) * 0.02;
      await wait(120);
    }
  }
  async function wakeUp() {
    setExpr('surprised');
    await to({ sy: 1.12, armL: 60, armR: 60 }, 120);
    await to({ sy: 1, armL: 0, armR: 0 }, 300, easeOutBack);
    say(line('wake'));
    await wait(1500);
  }

  // ---------------------------------------------------------------- the scheduler
  const ACTIONS = [
    { n: 'look', w: 5, cd: 15, fn: lookAround },
    { n: 'stretch', w: 2, cd: 90, fn: stretch },
    { n: 'wave', w: 1.2, cd: 160, fn: wave, need: () => now() - lastPointerAt < 3000 },
    { n: 'chatter', w: 1.6, cd: 120, fn: chatter },
    { n: 'read', w: 2.2, cd: 140, fn: readHeading, need: () => !!findHeading(), annoy: 0.3 },
    { n: 'backflip', w: 1.5, cd: 160, fn: () => backflip(false), trick: true },
    { n: 'spin', w: 1.2, cd: 170, fn: spin, trick: true },
    { n: 'juggle', w: 1.3, cd: 210, fn: juggle, trick: true },
    { n: 'fan', w: 1.1, cd: 190, fn: pageFan, trick: true },
    { n: 'sneeze', w: 0.9, cd: 320, fn: sneeze, trick: true },
    { n: 'moonwalk', w: 0.9, cd: 260, fn: moonwalk, trick: true },
    { n: 'dance', w: 1.2, cd: 240, fn: dance, trick: true },
    { n: 'yawn', w: 1.1, cd: 300, fn: yawn, idle: true, need: () => now() - lastInput > 40000 },
    { n: 'hiccup', w: 0.8, cd: 360, fn: hiccup, trick: true },
    { n: 'trip', w: 0.6, cd: 420, fn: trip, trick: true },
    { n: 'tap', w: 0.8, cd: 300, fn: tapFoot, idle: true, need: () => now() - lastInput > 60000 },
    { n: 'jacks', w: 0.7, cd: 420, fn: jacks, trick: true },
    { n: 'peekaboo', w: 0.7, cd: 360, fn: peekaboo, trick: true },
    { n: 'whistle', w: 1, cd: 240, fn: whistle },
    { n: 'bow', w: 0.5, cd: 400, fn: bow },
    { n: 'poke', w: 1, cd: 240, fn: pokeThing, need: () => !!findPokeable(), annoy: 0.5 },
    { n: 'sit', w: 1, cd: 300, fn: sitOnPane, need: () => !!findPane(), annoy: 0.5 },
    { n: 'peek', w: 0.7, cd: 420, fn: peek, annoy: 0.5 },
    { n: 'steal', w: 2.4, cd: 220, fn: stealLetter, need: () => !!document.querySelector(TEXT_TARGETS), annoy: 1 },
    { n: 'twist', w: 2, cd: 220, fn: twistWord, need: () => !!document.querySelector(TEXT_TARGETS), annoy: 1 },
    { n: 'plane', w: 0.9, cd: 320, fn: paperPlane, annoy: 1 },
    { n: 'cut', w: 0.9, cd: 480, fn: cutPaper, need: () => window.Paper && window.Paper.enabled() && window.Paper.supported(), annoy: 1 },
    { n: 'crumple', w: 0.8, cd: 480, fn: crumplePaper, need: () => window.Paper && window.Paper.enabled(), annoy: 1 },
  ];
  const lastDone = {};
  /** Do one named action now (the product site's buttons, the demo recording); false if it can't run here. */
  api.perform = (n) => {
    const a = ACTIONS.find((x) => x.n === n);
    if (!a || mode === 'hidden' || dragging) return false;
    try { if (a.need && !a.idle && !a.need()) return false; } catch { return false; }   // idle-only ones may be asked for
    lastDone[a.n] = now();
    run(a.fn, true);
    return true;
  };
  api.actions = () => ACTIONS.map((a) => a.n);
  let lastAnnoy = now();
  let quietUntil = Number(ls.get(KEY + '.quiet')) || 0;
  const userBusy = () => {
    const a = document.activeElement;
    return (a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT' || a.tagName === 'SELECT' || a.isContentEditable)) || now() - lastInput < 4000;
  };
  const recording = () => { const g = document.getElementById('global-rec'); return !!(g && !g.hidden); };
  const calmNow = () => mode === 'calm' || mode === 'hidden' || reduced() || Date.now() < quietUntil;
  function canAct() {
    return !document.hidden && !busy && !dragging && !thinking && !recording() && !userBusy() && !menuOpen();
  }
  function choose() {
    const lively = mode === 'lively';
    const gap = lively ? 70 : 180;
    const t = now();
    const ok = ACTIONS.filter((a) => {
      if (calmNow() && a.n !== 'look' && a.n !== 'stretch' && a.n !== 'yawn') return false;
      if ((t - (lastDone[a.n] || -1e9)) / 1000 < a.cd) return false;
      if (a.annoy && (t - lastAnnoy) / 1000 < gap * a.annoy) return false;
      try { return !a.need || a.need(); } catch { return false; }
    });
    let sum = ok.reduce((s, a) => s + a.w, 0);
    let r = Math.random() * sum;
    for (const a of ok) { r -= a.w; if (r <= 0) return a; }
    return null;
  }
  let nextTick = now() + 16000;
  function schedule() {
    const t = now();
    if (t >= nextTick) {
      nextTick = t + rnd(mode === 'lively' ? 6000 : 9000, mode === 'lively' ? 11000 : 17000);
      if (mode !== 'hidden' && canAct()) {
        if (!atHome() && !thinking) run(goHome);
        else if (t - lastInput > 110000 && !napping && !calmQuietNap()) run(nap);
        else if (Math.random() < (mode === 'lively' ? 0.75 : calmNow() ? 0.25 : 0.45)) {
          const a = choose();
          if (a) {
            lastDone[a.n] = t;
            if (a.annoy) lastAnnoy = t - (1 - a.annoy) * 120000;
            run(a.fn);
          }
        }
      }
    }
    setTimeout(schedule, 1000);
  }
  const calmQuietNap = () => reduced();

  // ---------------------------------------------------------------- the user
  window.addEventListener('pointermove', (e) => { lastPointer = [e.clientX, e.clientY]; lastPointerAt = now(); }, { passive: true });
  const poked = () => {
    lastInput = now();
    if (napping) { napping = false; interrupt(); run(wakeUp); }
  };
  window.addEventListener('keydown', poked, { passive: true });
  window.addEventListener('pointerdown', poked, { passive: true });
  window.addEventListener('wheel', () => { lastInput = now(); }, { passive: true });

  let drag = null;
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    el.setPointerCapture(e.pointerId);
    drag = { x0: e.clientX, y0: e.clientY, dx: S.x - e.clientX, dy: S.y - S.hop - e.clientY, moved: false, lx: e.clientX, vx: 0, flips: [], sign: 0 };
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 6) {
      drag.moved = true;
      thinking = false;
      napping = false;
      interrupt();
      dragging = true;
      el.classList.add('dragging');
      hideBubble(true);
      setExpr('surprised');
      say(line('drag'), { dur: 1400 });
    }
    if (drag.moved) {
      S.x = clamp(e.clientX + drag.dx, 30, W - 30);
      S.y = clamp(e.clientY + drag.dy, 130, H + 40);
      S.hop = 0;
      drag.vx = drag.vx * 0.7 + (e.clientX - drag.lx) * 0.3;
      drag.lx = e.clientX;
      const sg = Math.abs(drag.vx) > 6 ? Math.sign(drag.vx) : 0;     // count shakes: quick changes of direction
      if (sg && sg !== drag.sign) { if (drag.sign) drag.flips.push(now()); drag.sign = sg; }
      S.tilt = clamp(-drag.vx * 1.6, -30, 30);
      S.legL = clamp(drag.vx * 3, -40, 40) + Math.sin(now() / 90) * 10;
      S.legR = clamp(drag.vx * 3, -40, 40) - Math.sin(now() / 90) * 10;
      S.armL = S.armR = 150;
    }
  });
  const endDrag = (e) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    try { el.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    if (!d.moved) { clicked(); return; }
    el.classList.remove('dragging');
    run(async () => {
      // fall to the floor
      const y0 = S.y;
      let vy = 0, y = y0;
      await new Promise((res) => {
        let last = now();
        const step = () => {
          const t = now();
          const dt = Math.min(0.04, (t - last) / 1000);
          last = t;
          vy += 2600 * dt;
          y += vy * dt;
          S.y = Math.min(y, floorY());
          S.tilt *= 0.9;
          if (y >= floorY()) { res(); return; }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
      dragging = false;
      ls.set(KEY + '.home', String(clamp(S.x / W, 0.05, 0.95)));
      await to({ sy: 0.75, sx: 1.2, armL: 0, armR: 0, legL: 0, legR: 0, tilt: 0 }, 90);
      if (d.flips.filter((t) => now() - t < 2500).length >= 4) { await to({ sy: 1, sx: 1 }, 300, easeOutBack); await dizzy(); return; }
      setExpr(vy > 900 ? 'surprised' : 'happy');
      await to({ sy: 1, sx: 1 }, 380, easeOutBack);
      say(line('drop'));
      await wait(1600);
    }, true).then(() => { dragging = false; });
  };
  el.addEventListener('pointerup', endDrag);
  let lastGiggle = 0;
  el.addEventListener('pointerenter', (e) => {     // hover: a little wiggle and a giggle now and then
    if (e.pointerType !== 'mouse' || busy || dragging || thinking || mode === 'hidden') return;
    if (now() - lastGiggle < 25000) return;
    lastGiggle = now();
    run(async () => {
      setExpr('happy');
      await to({ tilt: -8 * S.face }, 120);
      await to({ tilt: 6 * S.face }, 120);
      await to({ tilt: 0 }, 200, easeOutBack);
      if (Math.random() < 0.6) say(line('giggle'), { dur: 1400 });
      await wait(900);
    });
  });
  el.addEventListener('pointercancel', endDrag);
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clicked(); } });

  let menuEl = null;
  const menuOpen = () => !!(menuEl && menuEl.isConnected);
  const clicks = [];
  function clicked() {
    lastInput = now();
    if (napping) { napping = false; interrupt(); run(wakeUp); return; }
    clicks.push(now());
    while (clicks.length && now() - clicks[0] > 1600) clicks.shift();
    if (!thinking && clicks.length >= 4) {            // poked too often: the room spins
      clicks.length = 0;
      interrupt();
      run(dizzy, true);
      return;
    }
    if (!thinking && clicks.length === 2) {           // a second gentle tap is a pat on the head
      interrupt();
      run(async () => {
        setExpr('happy');
        await to({ hop: 12, sy: 1.06 }, 120, easeOut);
        await to({ hop: 0, sy: 1 }, 260, easeOutBack);
        say(line('pet'), { dur: 1600 });
        await wait(1800);
      });
      return;
    }
    if (!thinking) {
      interrupt();
      run(async () => {
        setExpr('happy');
        await to({ sy: 0.86, sx: 1.1 }, 90);
        await to({ sy: 1, sx: 1 }, 320, easeOutBack);
        await wait(5000);
      });
    }
    const quiet = Date.now() < quietUntil;
    const mk = (label, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('click', (e) => { e.stopPropagation(); hideBubble(true); menuEl = null; fn(); });
      return b;
    };
    menuEl = document.createElement('div');
    menuEl.className = 'bk-menu';
    menuEl.append(
      mk('Ask me something', () => {
        if (document.body.dataset.page === 'lecture') window.dispatchEvent(new CustomEvent('bookie:ask'));
        else say(line('askHere'));
      }),
      mk('Show me a trick', () => {
        lastInput = 0;
        const tricks = [() => backflip(false), spin, juggle, pageFan, sneeze, moonwalk, paperPlane];
        if (document.querySelector(TEXT_TARGETS)) tricks.push(stealLetter, twistWord);
        if (window.Paper && window.Paper.enabled()) tricks.push(cutPaper, crumplePaper);
        run(pick(tricks), true);
      }),
      quiet
        ? mk('Play again', () => { quietUntil = 0; ls.set(KEY + '.quiet', '0'); say(line('loud')); })
        : mk('Quiet for an hour', () => { quietUntil = Date.now() + 3600 * 1000; ls.set(KEY + '.quiet', String(quietUntil)); say(line('quiet')); }));
    say(line('poked'), { menu: menuEl });
  }
  document.addEventListener('pointerdown', (e) => {
    if (menuOpen() && !menuEl.contains(e.target) && !el.contains(e.target)) { hideBubble(); menuEl = null; }
  }, true);

  // ---------------------------------------------------------------- the app
  api.think = (on, anchor) => {
    if (mode === 'hidden') return;
    if (!on) { thinking = false; return; }
    if (thinking) return;
    pendingAnswer = null;
    run(async () => {
      thinking = true;
      if (anchor && anchor.getBoundingClientRect && !reduced()) {
        await wait(60);   // let the thinking row render first
        const r = anchor.getBoundingClientRect();
        if (r.height > 4 && r.bottom > 160 && r.top < H - 20) await moveTo(clamp(r.right - 64, 80, W - 70), clamp(r.bottom + 2, 160, floorY()));
      }
      S.face = -1;
      setExpr('think');
      await to({ open: 0.5 }, 300);
      let i = 0;
      while (thinking) {
        if (i % 6 === 0) say(line('think'), { dur: 2400 });
        S.lookOverride = [i % 2 ? -3.2 : 1.2, 1.2];
        S.ribbon = i % 2 ? 10 : -10;
        await to({ open: i % 2 ? 0.62 : 0.42 }, 260);
        await wait(520);
        i++;
      }
      S.lookOverride = null;
      await to({ open: 0, ribbon: 0 }, 240);
      const a = pendingAnswer;
      pendingAnswer = null;
      if (!a) return;
      if (a.error) { setExpr('sad'); say(line('oops'), { important: true }); await wait(2600); return; }
      const ans = a.answer;
      const pts = ans && Array.isArray(ans.lecture_points) ? ans.lecture_points.length : 0;
      const covered = ans && (ans.found_in_lecture !== false || ans.intent === 'find' && (ans.moments || []).length);
      if (covered && (pts || ans.intent === 'find')) {
        setExpr('happy');
        say(line('found'), { important: true });
        await to({ sy: 0.86 }, 100);
        await hopTo(S.x, S.y, { h: 26, dur: 360 });
      } else if (pts) {
        setExpr('smug');
        say(line('partly'), { important: true });
      } else {
        setExpr('sad');
        say(line('notfound'), { important: true });
      }
      await wait(3200);
    }, true).then(() => { thinking = false; });
  };
  api.answered = (answer, error) => {
    pendingAnswer = { answer, error: !!error };
    thinking = false;
  };
  api.celebrate = (what) => {
    if (mode === 'hidden') return;
    if (what === 'notes') {
      run(async () => {
        confetti(S.x, S.y - 60 * K, 24);
        if (!reduced()) await backflip(true);
        setExpr('happy');
        say(line('notes'), { important: true });
        await wait(2400);
      }, true);
    }
  };
  api.cheer = (what) => {
    if (mode === 'hidden' || busy) return;
    run(async () => {
      confetti(S.x, S.y - 60 * K, 12, '✓!');
      setExpr('happy');
      await hopTo(S.x, S.y, { h: 34, dur: 420 });
      say(line(what === 'page' ? 'pageDone' : 'notes'));
      await wait(2400);
    });
  };
  api.react = (what, d) => {
    if (mode === 'hidden' || what !== 'quiz' || !d) return;
    run(async () => {
      if (d.percent >= 80) {
        confetti(S.x, S.y - 60 * K, 16, 'A+★!');
        if (!reduced()) await backflip(true);
        setExpr('happy');
        say(line('quizTop'));
      } else if (d.percent >= 50) { setExpr('smug'); say(line('quizMid')); } else { setExpr('neutral'); say(line('quizLow')); }
      await wait(3000);
    }, true);
  };
  const TRICKS = { backflip: () => backflip(false), spin, juggle, fan: pageFan, sneeze, moonwalk, plane: paperPlane, steal: stealLetter,
    twist: twistWord, cut: cutPaper, crumple: crumplePaper, read: readHeading, poke: pokeThing, sit: sitOnPane, peek, wave, stretch, nap, look: lookAround };
  api.trick = (n) => (TRICKS[n] ? run(TRICKS[n], true) : Promise.resolve(false));
  let firstRoute = true;
  api.onRoute = (page) => {
    if (thinking) thinking = false;
    if (busy) interrupt();
    if (mode === 'hidden') return;
    if (firstRoute) { firstRoute = false; return; }
    if (Math.random() < 0.3 && LINES[page]) setTimeout(() => { if (!busy && !userBusy()) say(line(page)); }, 900);
  };

  // ---------------------------------------------------------------- paper reactions
  let lastPaperTalk = 0;
  if (window.Paper) {
    window.Paper.on('cut', (d) => {
      if (busy || mode === 'hidden') return;
      S.lookOverride = null;
      lastPointer = [d.x, d.y];
      lastPointerAt = now();
      if (now() - lastPaperTalk > 45000 && Math.random() < 0.5) { lastPaperTalk = now(); setExpr('surprised'); setTimeout(() => setExpr('neutral'), 1500); say(line('userCut')); }
    });
    window.Paper.on('crumple', () => {
      if (busy || mode === 'hidden') return;
      if (now() - lastPaperTalk > 45000 && Math.random() < 0.55) { lastPaperTalk = now(); setExpr('grin'); setTimeout(() => setExpr('neutral'), 1800); say(line('userCrumple')); }
    });
  }

  // ---------------------------------------------------------------- mode, size, start
  const applyMode = () => {
    layer.classList.toggle('hidden-bk', mode === 'hidden');
    if (mode === 'hidden') { interrupt(); hideBubble(true); }
  };
  api.setMode = (m) => {
    mode = m;
    ls.set(KEY, m);
    applyMode();
    if (m !== 'hidden') say(line(m === 'calm' ? 'quiet' : 'loud'));
  };
  window.addEventListener('resize', () => {
    W = innerWidth;
    H = innerHeight;
    K = (el.offsetWidth || 104) / 120;
    if (!dragging) { S.y = Math.min(S.y, floorY()); if (atHomeish()) { S.x = homeX(); S.y = floorY(); } }
  });
  const atHomeish = () => !busy;
  K = (el.offsetWidth || 104) / 120;
  applyMode();
  requestAnimationFrame(render);
  schedule();

  // greet: first visit gets introductions, later visits a time-of-day hello now and then (with the day streak)
  function greet() {
    if (mode === 'hidden') return;
    const today = new Date().toISOString().slice(0, 10);
    const lastDay = ls.get(KEY + '.day');
    let streak = Number(ls.get(KEY + '.streak')) || 0;
    if (lastDay !== today) {
      const y = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      streak = lastDay === y ? streak + 1 : 1;
      ls.set(KEY + '.day', today);
      ls.set(KEY + '.streak', String(streak));
    }
    if (!ls.get(KEY + '.met')) {
      ls.set(KEY + '.met', '1');
      run(async () => {
        S.x = W + 70;
        S.face = -1;
        await walkTo(homeX(), { speed: 140 });
        await wave();
        for (const k of [0, 1, 2]) { setExpr(k === 2 ? 'grin' : 'happy'); say(LINES.hello[k], { dur: 3600, important: true }); await wait(3800); }
      });
      return;
    }
    if (lastDay !== today) {
      const hr = new Date().getHours();
      const kind = hr < 5 ? 'late' : hr < 12 ? 'morning' : hr < 18 ? 'afternoon' : hr < 23 ? 'evening' : 'late';
      setTimeout(() => {
        run(async () => {
          await wave();
          say(streak >= 2 && Math.random() < 0.6 ? line('streak', { n: streak }) : line(kind));
          await wait(3000);
        });
      }, 1600);
    }
  }
  setTimeout(greet, 900);
})();
