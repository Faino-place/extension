// Welcome tour: eight short pages, then a closing page. Opened once after install.
// Page 2 is a real set-up gate: it reads the toolbar pin and the site-access permission live,
// and the pages after it stay closed until access is on (or the reader chooses "Not now").
// The language follows the one chosen in the panel, otherwise Chrome's interface language.
// A classic script (not a module) so the page also opens straight from disk for previewing.
(async () => {
const SITE_ACCESS = {origins: ['http://*/*', 'https://*/*']}; // what following links and the page tab need
// The discovery website (same value as DISCOVERY_ORIGIN in src/lib/site.js; this page is a classic script).
const DISCOVERY_ORIGIN = 'https://www.faino.place';
const chrome = globalThis.chrome;

// {word} draws a ring around the word; [word] draws a line under it. Use them sparingly.
const TEXT = {
  en: {
    title: 'Welcome to Faino',
    count1: '1 of 8', count2: '2 of 8', count3: '3 of 8', count4: '4 of 8', count5: '5 of 8', count6: '6 of 8', count7: '7 of 8', count8: '8 of 8', replay: 'Replay',
    h1: 'Remember how one source led to the next, and {why.}',
    sub1: 'However far a thought jumps.',
    begin: 'Scroll to begin. It takes about a minute.',
    h2: 'Two things, and you’re set.',
    s2_1: 'Pin Faino from the puzzle menu. <em>It ticks itself.</em>',
    s2_2: 'Allow it on the pages you read.',
    s2_3: 'The tour continues when both are done.',
    gPin: 'Pin Faino to the toolbar', gPinTodo: 'Click the puzzle piece at the top right of Chrome, then the pin next to Faino.', gPinDone: 'Found it. Click Faino in the toolbar any time.',
    gAccess: 'Allow Faino on the pages you read', gAccessTodo: 'So the tab can appear on the page and the line you select can be read.', gAccessDone: 'Allowed. You can change this in Chrome’s extension settings.',
    gAllow: 'Allow on all sites', gDenied: 'Access was not allowed. You can try again.',
    gGo: 'Continue', gGoWait: 'Opens once both are done.', gGoReady: 'All set.', gGoBtn: 'Continue the tour',
    gSkip: 'Not now. I’ll use the toolbar.',
    h3: 'Faino is one click away on [every page.]',
    s3_1: 'Click Faino in the toolbar. The panel opens beside the page.',
    s3_2: 'The tab on the page edge opens it too. Drag it up or down.',
    s3_3: 'Right-click selected text, a link, an image or the page to add it.',
    s3_4: 'Hover the tab and click × to hide it until your next visit, on this site, or everywhere.',
    h4: 'Keep the line, and {why} it caught you.',
    s4_1: 'Select a line on a page. <em>On a video, turn captions on: Faino keeps the line at that moment.</em>',
    s4_2: 'Click Add in the panel. Say why you came, and tick up to two concepts.',
    s4_3: 'Click Add again to save. <em>Nothing is saved before that.</em>',
    h5: 'Follow a citation. Faino follows you.',
    s5_1: 'Select a citation, such as [12] or Caro (2016).',
    s5_2: 'Click Show reference: the entry in the reference list comes up. <em>Return to reading position takes you back.</em>',
    s5_3: 'Click through to the source. With Auto-detect pages on, Faino follows you.',
    s5_4: 'The new page waits in the panel as Not added yet, after the article. <em>Click Add to keep it.</em>',
    h6: 'Text in scans and pictures can be [read.]',
    s6_1: 'Open a scanned PDF. Its text cannot be selected.',
    s6_2: 'Click Add. Faino reads the text on screen. <em>The first time, you allow it once.</em>',
    s6_3: 'Pick lines for the quote, or Use all. <em>Read on this computer; the cut-out is saved with the step.</em>',
    h7: 'From a zebra to a warship to a painting.',
    s7_1: 'Each step hangs from the step that led to it. The concepts you ticked sit on the line between them.',
    s7_2: 'Not now? Click Explore later instead of Add. <em>The step is kept and marked.</em>',
    s7_3: 'On a long path, Fit frames the selected step and its neighbours. Press it again for the whole map.',
    h8: 'Come back to any step. Take it [with you.]',
    s8_1: 'Select a step, then Continue from here. <em>An open tab is reused; a video returns to its time.</em>',
    s8_2: 'Your next step grows from there.',
    s8_3: 'In the … menu, export to Zotero, EndNote, Obsidian, Markdown or Word, or save a backup.',
    endH: 'You’re good to {go}.',
    endLead: 'Open any page you’re curious about. Faino keeps the line.',
    open: 'Open Faino', again: 'Watch the tour again',
    openFailed: 'Click Faino in the toolbar to open the panel.',
    opened: 'Faino is open on the right.',
    moreEy: 'One more thing',
    moreH: 'The %questions% you follow are being asked [out loud,] somewhere near you.',
    moreP: 'faino.place gathers a city’s talks, readings and seminars, and shelves them by the questions they ask.',
    moreWeek: 'See this week on faino.place', moreSoon: 'Opening soon.', motionPause: 'Pause the moving words', motionPlay: 'Play the moving words',
    plateLabel: 'The shape of your path in Faino, mirrored onto a city map where talks on the same ideas take place.',
    capSky: 'your path, as it is in Faino', capGround: 'the same shape, in the city around you',
    ev1a: 'A talk', ev1b: 'on patterns', ev2a: 'A reading', ev2b: 'on camouflage', ev3a: 'A seminar', ev3b: 'on art after op art',
    tour: 'Tour', go: 'Go to page {n}',
  },
};

const RING = '<svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><ellipse pathLength="1" cx="50" cy="20" rx="48" ry="17" transform="rotate(-4 50 20)"/></svg>';
const UNDER = '<svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M1 6 C 22 3, 48 8.5, 70 5 S 92 4.5, 99 6"/></svg>';
const escapeHTML = value => value.replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
// Only our own strings reach innerHTML; <em> is the one tag they may carry.
const rich = value => escapeHTML(value)
  .replace(/&lt;(\/?)em&gt;/g, '<$1em>')
  .replace(/%([^%]+)%/g, '<em class="swap">$1</em>')
  .replace(/\{([^}]+)\}/g, `<span class="mk ring">$1${RING}</span>`)
  .replace(/\[([^\]]+)\]/g, (whole, word) => /^\d+$/.test(word) ? whole : `<span class="mk under">${word}${UNDER}</span>`);

const reels = document.getElementById('reels');
const sections = [...reels.querySelectorAll('.reel')];
const gateIndex = sections.findIndex(section => section.id === 'gate');
const ticks = document.getElementById('ticks');
const railNow = document.getElementById('rail-now');
const note = document.getElementById('note');
// The tour is in English only.
const lang = 'en';
let current = 0;
const gate = {pinned: false, access: false, skipped: false, denied: false};
const unlocked = () => gate.skipped || (gate.pinned && gate.access);

function render() {
  const text = TEXT[lang];
  document.title = text.title;
  for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = text[node.dataset.i18n] ?? '';
  for (const node of document.querySelectorAll('[data-i18n-html]')) node.innerHTML = rich(text[node.dataset.i18nHtml] ?? '');
  for (const node of document.querySelectorAll('[data-i18n-label]')) node.setAttribute('aria-label', text[node.dataset.i18nLabel]);
  document.querySelector('.rail').setAttribute('aria-label', text.tour);
  ticks.querySelectorAll('button').forEach((button, index) => button.setAttribute('aria-label', text.go.replace('{n}', index + 1)));
  if (note.dataset.key) note.textContent = text[note.dataset.key];
  renderGate();
}

// ---------- Scenes: scale the 220 x 236 demo to its frame; replay on click ----------
const sizer = new ResizeObserver(entries => {
  for (const entry of entries) entry.target.style.setProperty('--k', entry.contentRect.width / 220);
});
document.querySelectorAll('.scene').forEach(scene => sizer.observe(scene));

// Staggered groups carry their delay in data-d (their style attribute already holds their position).
document.querySelectorAll('.dm [data-d]').forEach(node => node.style.setProperty('--d', `${node.dataset.d}s`));

function play(section) {
  for (const animation of section._motion || []) animation.cancel();
  section._motion = [];
  section.classList.remove('is-on');
  void section.offsetWidth;
  // Measure while nothing moves, so the pins and the cursor meet the parts they point at.
  const dm = section.querySelector('.dm');
  const geo = dm && measure(dm);
  if (geo) placePins(dm, geo);
  section.classList.add('is-on');
  if (geo) runCursor(section, dm, geo);
  if (section.classList.contains('reel-close')) flock(section);
}

// Closing page: a few engraved butterflies burst out of "Open Faino", loop up and settle around the text,
// then flutter now and then while they rest. Each one rests where its own CSS places it.
function flock(section) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const host = section.querySelector('.flock'), button = section.querySelector('#open');
  if (!host || !button) return;
  const box = host.getBoundingClientRect(), b = button.getBoundingClientRect();
  const sx = b.left + b.width / 2 - box.left, sy = b.top + b.height / 2 - box.top;
  section.querySelectorAll('.bug').forEach((bug, i) => {
    const ex = bug.offsetLeft + bug.offsetWidth / 2, ey = bug.offsetTop + bug.offsetHeight / 2;
    const dx = sx - ex, dy = sy - ey, side = i % 2 ? 1 : -1;
    const delay = 700 + i * 170, time = 2300 + i * 200;
    const wing = bug.querySelector('img');
    section._motion.push(bug.animate([
      {transform: `translate(${dx}px, ${dy}px) scale(.15) rotate(${side * 40}deg)`, opacity: 0},
      {opacity: 1, offset: .12},
      {transform: `translate(${dx * .5 + side * 90}px, ${dy * .5 - 150}px) scale(1.1) rotate(${-side * 18}deg)`, offset: .52},
      {transform: `translate(${dx * .12 - side * 26}px, -26px) scale(1) rotate(${side * 10}deg)`, offset: .84},
      {transform: 'none', opacity: 1},
    ], {duration: time, delay, easing: 'cubic-bezier(.33,.12,.3,1)', fill: 'both'}));
    section._motion.push(wing.animate([{scale: '1 1'}, {scale: '.22 1'}, {scale: '1 1'}], {duration: 220, delay, iterations: Math.round(time / 220)}));
    section._motion.push(wing.animate([
      {scale: '1 1', offset: 0}, {scale: '.3 1', offset: .035}, {scale: '1 1', offset: .07}, {scale: '.4 1', offset: .105}, {scale: '1 1', offset: .14}, {scale: '1 1', offset: 1},
    ], {duration: 3600 + i * 700, delay: delay + time + i * 350, iterations: Infinity}));
  });
}

// Positions inside a scene, in the scene's own 220 × 236 units.
function measure(dm) {
  const box = dm.getBoundingClientRect();
  const k = box.width / 220 || 1;
  return node => {
    const r = node.getBoundingClientRect();
    return {x: (r.left - box.left) / k, y: (r.top - box.top) / k, w: r.width / k, h: r.height / k};
  };
}

// Each numbered pin sits just outside the part of the scene its step explains (data-at, data-side).
const PIN = 10, GAP = 2.5;
function placePins(dm, place) {
  for (const pin of dm.querySelectorAll('.pin[data-at]')) {
    const target = dm.querySelector(pin.dataset.at);
    if (!target) continue;
    const r = place(target);
    let x, y;
    switch (pin.dataset.side) {
      case 'r': x = r.x + r.w + GAP; y = r.y + r.h / 2 - PIN / 2; break;
      case 'b': x = r.x + r.w / 2 - PIN / 2; y = r.y + r.h + GAP; break;
      case 'tl': x = r.x - PIN / 2; y = r.y - PIN / 2; break;
      default: x = r.x - PIN - GAP; y = r.y + r.h / 2 - PIN / 2;
    }
    pin.style.left = `${Math.min(Math.max(x, 1), 220 - PIN - 1)}px`;
    pin.style.top = `${Math.min(Math.max(y, 1), 236 - PIN - 1)}px`;
  }
}

// The cursor: for each step it travels to its target and clicks, right-clicks, selects, drags or hovers,
// so that the action lands at the moment the step's number lights up and its part of the scene appears.
// Between steps it rests below and to the right of the target, off the text. Paths come from data-path.
const STEP = 2.4, FIRST = 1; // seconds; the same as --step and --t0 in welcome.css
const revealAt = step => FIRST + (step - 1) * STEP;
const EASE = 'cubic-bezier(.45,.05,.25,1)';
function runCursor(section, dm, place) {
  section.querySelectorAll('.dm .ripple').forEach(node => node.remove());
  if (!dm.dataset.path || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let cursor = dm.querySelector('.cursor');
  if (!cursor) { cursor = document.createElement('span'); cursor.className = 'cursor'; dm.append(cursor); }
  const frames = [{t: 0, x: 190, y: 250, o: 0, s: 1}];
  const ripples = [];
  const key = (t, x, y, o = 1, s = 1) => frames.push({t: Math.max(t, frames[frames.length - 1].t + .05), x, y, o, s});
  const steps = JSON.parse(dm.dataset.path).map(step => ({...step, node: dm.querySelector(step.q)})).filter(step => step.node);
  steps.forEach(step => { step.r = place(step.node); });
  for (const step of steps) {
    const r = step.r, at = revealAt(step.s);
    const x = step.a === 'select' ? r.x + 1 : r.x + r.w / 2, y = r.y + r.h / 2;
    const prev = frames[frames.length - 1];
    // Select: the sweep runs together with the highlight, from `at` on. Others: the press lands just before `at`.
    // w: an extra wait before this action (a second press of the same button).
    const arrive = Math.max(step.a === 'select' ? at - .45 : step.a === 'hover' ? at - .3 : at - .65, prev.t + .35 + (step.w || 0));
    if (prev.o === 0) key(Math.max(arrive - .9, 0), x + 26, y + 30, 0);
    key(arrive, x, y);
    if (step.a === 'hover') { key(at + 1.1, x, y); }
    else if (step.a === 'select') {
      key(arrive + .25, x, y, 1, .78);
      const end = Math.max(at, arrive + .3);
      key(end, x, y, 1, .78);
      key(end + 1, r.x + r.w - 1, y, 1, .78);
      key(end + 1.2, r.x + r.w - 1, y);
    } else if (step.a === 'drag') {
      const down = at - .4;
      key(down, x, y, 1, .78);
      key(down + .75, x, y + step.dy, 1, .78);
      key(down + 1.5, x, y, 1, .78);
      key(down + 1.65, x, y);
      const span = frames[frames.length - 1].t + 3;
      section._motion.push(step.node.animate([
        {translate: '0 0', offset: 0}, {translate: '0 0', offset: down / span, easing: EASE},
        {translate: `0 ${step.dy}px`, offset: (down + .75) / span, easing: EASE}, {translate: '0 0', offset: (down + 1.5) / span}, {translate: '0 0', offset: 1},
      ], {duration: span * 1000, fill: 'none'}));
    } else {
      const press = Math.max(at - .3, arrive + .2);
      key(press, x, y, 1, .74);
      key(press + .3, x, y);
      ripples.push({t: press, x, y, right: step.a === 'right'});
    }
    // Step aside so the cursor does not cover what just appeared.
    const last = frames[frames.length - 1];
    key(last.t + .5, Math.min(last.x + 14, 210), Math.min(last.y + 16, 228));
  }
  const last = frames[frames.length - 1];
  key(last.t + .6, last.x, last.y);
  key(last.t + 1.4, last.x + 6, last.y + 8, 0);
  const total = frames[frames.length - 1].t;
  section._motion.push(cursor.animate(frames.map(f => ({offset: f.t / total, opacity: f.o, transform: `translate(${f.x}px, ${f.y}px) scale(${f.s})`, easing: EASE})),
    {duration: total * 1000, easing: 'linear', fill: 'both'}));
  for (const click of ripples) {
    const node = document.createElement('span');
    node.className = click.right ? 'ripple right' : 'ripple';
    node.style.left = `${click.x}px`; node.style.top = `${click.y}px`;
    dm.append(node);
    section._motion.push(node.animate([{opacity: 0, scale: .2}, {opacity: 1, scale: .7, offset: .2}, {opacity: 0, scale: 2.4}],
      {duration: 900, delay: click.t * 1000, fill: 'both', easing: 'ease-out'}));
  }
}

// ---------- Navigation ----------
const guideCount = sections.filter(section => section.dataset.n).length;
for (let index = 0; index < guideCount; index++) {
  const item = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.addEventListener('click', () => go(index));
  item.append(button);
  ticks.append(item);
}
sections.forEach(section => {
  section.querySelector('[data-replay]')?.addEventListener('click', () => play(section));
  section.querySelector('.replay')?.addEventListener('click', () => play(section));
});

function show(index) {
  current = index;
  const buttons = ticks.querySelectorAll('button');
  buttons.forEach((button, i) => {
    if (i === Math.min(index, guideCount - 1)) button.setAttribute('aria-current', 'step'); else button.removeAttribute('aria-current');
    button.disabled = i > gateIndex && !unlocked();
  });
  railNow.textContent = String(Math.min(index, guideCount - 1) + 1);
  document.body.classList.toggle('at-end', index >= guideCount);
}

function go(index) {
  const last = unlocked() ? sections.length - 1 : gateIndex;
  const target = sections[Math.max(0, Math.min(last, index))];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  reels.scrollTo({top: target.offsetTop, behavior: reduce ? 'auto' : 'smooth'});
}

const watcher = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (entry.isIntersecting) { play(entry.target); show(sections.indexOf(entry.target)); }
    else entry.target.classList.remove('is-on');
  }
}, {root: reels, threshold: .6});
sections.forEach(section => watcher.observe(section));

document.addEventListener('keydown', event => {
  if (event.target.closest('button, a') && (event.key === ' ' || event.key === 'Enter')) return;
  const step = {ArrowDown: 1, PageDown: 1, ' ': 1, j: 1, ArrowUp: -1, PageUp: -1, k: -1}[event.key];
  if (event.key === 'Home') { event.preventDefault(); go(0); }
  else if (event.key === 'End') { event.preventDefault(); go(sections.length - 1); }
  else if (step) { event.preventDefault(); go(current + step); }
});
// A wheel flick moves one page at a time, the way a feed does. The closing page scrolls normally on small screens.
let wheelLock = 0;
reels.addEventListener('wheel', event => {
  if (Math.abs(event.deltaY) < 12) return;
  event.preventDefault();
  const now = Date.now();
  if (now < wheelLock) return;
  wheelLock = now + 650;
  go(current + Math.sign(event.deltaY));
}, {passive: false});

// ---------- The gate on page 2 ----------
const pages = sections.slice(gateIndex + 1);
function renderGate() {
  const text = TEXT[lang];
  const set = (id, key) => { document.getElementById(id).textContent = text[key]; };
  document.getElementById('gk-pin').classList.toggle('done', gate.pinned);
  set('gk-pin-note', gate.pinned ? 'gPinDone' : 'gPinTodo');
  document.getElementById('gk-access').classList.toggle('done', gate.access);
  set('gk-access-note', gate.access ? 'gAccessDone' : gate.denied ? 'gDenied' : 'gAccessTodo');
  const ready = gate.pinned && gate.access;
  document.getElementById('gk-go').classList.toggle('dim', !ready);
  set('gk-go-note', ready ? 'gGoReady' : 'gGoWait');
  document.getElementById('gate-next').disabled = !ready;
  document.getElementById('skip').hidden = ready;
  for (const page of pages) page.hidden = !unlocked();
  show(current);
}

async function readGate() {
  try { gate.access = await chrome.permissions.contains(SITE_ACCESS); } catch { gate.access = false; }
  try {
    const settings = await chrome.action.getUserSettings();
    gate.pinned = Boolean(settings?.isOnToolbar);
  } catch { gate.pinned = true; } // Chrome without this API cannot tell; do not block the reader on it.
  renderGate();
}

document.getElementById('allow').addEventListener('click', async () => {
  let granted = false;
  try { granted = await chrome.permissions.request(SITE_ACCESS); } catch {}
  gate.denied = !granted;
  await readGate();
});
document.getElementById('gate-next').addEventListener('click', () => go(gateIndex + 1));
document.getElementById('skip').addEventListener('click', () => {
  gate.skipped = true;
  renderGate();
  go(gateIndex + 1);
});
try {
  chrome.permissions.onAdded.addListener(readGate);
  chrome.permissions.onRemoved.addListener(readGate);
} catch {}
// Pinning has no event, so it is checked while the gate is on screen and when the tab comes back into focus.
setInterval(() => { if (current === gateIndex && !document.hidden) readGate(); }, 1200);
document.addEventListener('visibilitychange', () => { if (!document.hidden) readGate(); });

// ---------- Closing page ----------

// "The questions you follow…": like the pages of the Library of Babel on faino.place, the word scrambles now and then
// and settles on another word for what a reader follows (the same effect as AskingLine on the discovery website).
const SWAPS = ['questions', 'riddles', 'puzzles', 'problems', 'dilemmas', 'paradoxes', 'mysteries', 'enigmas', 'conundrums', 'hunches',
  'theories', 'ideas', 'arguments', 'debates', 'doubts', 'hypotheses', 'stories', 'myths', 'contradictions', 'curiosities', 'quarrels',
  'wonders', 'suspicions', 'conjectures', 'uncertainties', 'secrets', 'rumours', 'unknowns', 'ambiguities', 'tensions', 'possibilities',
  'longings', 'dreams', 'threads', 'mysteries of the mind', 'what-ifs'];
const BABEL = 'abcdefghijklmnopqrstuvwxyz,. ';
// The changing word and the dots loop, so a button pauses them (WCAG 2.2.2). Screen readers hear the sentence with its
// first word only: the scrambling letters are hidden from them.
(function swapWords() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // The headline is filled in from TEXT after this runs, so the word is looked up at each change.
  let node, word, paused = false, waiting = false;
  const toggle = document.getElementById('motion-toggle'), more = toggle.closest('.more');
  toggle.hidden = false;
  toggle.addEventListener('click', () => {
    paused = !paused; more.classList.toggle('is-paused', paused);
    toggle.setAttribute('aria-pressed', String(paused)); toggle.textContent = TEXT[lang][paused ? 'motionPlay' : 'motionPause'];
    if (!paused && waiting) { waiting = false; step(); }
  });
  const scramble = next => {
    const from = word, t0 = performance.now();
    word = next;
    const id = setInterval(() => {
      const p = Math.min(1, (performance.now() - t0) / 900);
      const len = Math.round(from.length + (next.length - from.length) * p);
      let shown = '';
      for (let i = 0; i < len; i++) shown += p * len > i + .5 && next[i] ? next[i] : BABEL[Math.floor(Math.random() * BABEL.length)];
      node.textContent = p >= 1 ? next : shown;
      if (p >= 1) clearInterval(id);
    }, 45);
  };
  const step = () => {
    if (paused) { waiting = true; return; }
    node = document.querySelector('.more h3 .swap');
    if (!node) return;
    if (!node.hasAttribute('aria-hidden')) { const said = document.createElement('span'); said.className = 'sr-only'; said.textContent = node.textContent; node.before(said); node.setAttribute('aria-hidden', 'true'); }
    word = node.textContent;
    const pool = SWAPS.filter(w => w !== word);
    scramble(pool[Math.floor(Math.random() * pool.length)]);
    setTimeout(step, 900 + 2600 + Math.random() * 1800);
  };
  setTimeout(step, 3500);
})();

const siteLink = (path) => `${DISCOVERY_ORIGIN}/${path}${path.includes('?') ? '&' : '?'}from=extension`;
if (DISCOVERY_ORIGIN) {
  document.getElementById('site-week').href = siteLink('');
} else {
  document.getElementById('site-links').hidden = true;
  document.getElementById('site-soon').hidden = false;
}

document.getElementById('again').addEventListener('click', () => go(0));
// The side panel can only open from a click, so the window is looked up ahead of time.
let windowId;
try { chrome.tabs.getCurrent(tab => { windowId = tab?.windowId; }); } catch {}
document.getElementById('open').addEventListener('click', () => {
  const say = key => { note.dataset.key = key; note.textContent = TEXT[lang][key]; };
  try {
    chrome.sidePanel.open({windowId}).then(() => say('opened'), () => say('openFailed'));
  } catch { say('openFailed'); }
});

render();
await readGate();
show(0);
reels.focus({preventScroll: true});
})();
