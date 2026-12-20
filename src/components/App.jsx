import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
const ReactDOM = { createRoot, flushSync };
window.React = React;
window.ReactDOM = ReactDOM;

/* =====================================================================
   STACK'D — React front-end (MERN front-end layer only; no backend or
   database yet). Same design, same CSS, same content and animation as
   the original static build — only the rendering layer changed.

   Picture loading sequence (site-wide rule):
   - The hero stack layers load first, bottom layer up, closest first.
   - As you scroll, the picture nearest the screen loads next.
   - Everything else loads strictly one-by-one in the background
     during idle time, so pictures never all load at once and the
     page never stutters.
   ===================================================================== */
if (!window.React || !window.ReactDOM) {
  document.getElementById('root').innerHTML =
    '<p style="padding:48px clamp(16px,4vw,44px);font-family:Archivo,system-ui,sans-serif;color:#f6ead9">' +
    'STACK\'D is loading… if this stays, check your connection and refresh.</p>';
} else {

var h = React.createElement;
var useState = React.useState, useEffect = React.useEffect,
    useLayoutEffect = React.useLayoutEffect, useRef = React.useRef,
    useMemo = React.useMemo;
var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function money(n) { return '$' + n.toFixed(2); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
function scrollToId(id) {
  var el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
}

/* ---------------- sequential picture loader ---------------- */
var ImageQueue = (function () {
  var PIXEL = '/assets/img-02.gif';
  var entries = [], loadedUrls = {}, inflight = 0, seq = 0;
  var idleReady = false, idleScheduled = false, scrollTick = false;

  function distance(e) {
    if (!e.el || !e.el.isConnected) return 1e9;
    var r = e.el.getBoundingClientRect(), vh = window.innerHeight || 800;
    if (r.bottom < 0) return -r.bottom;
    if (r.top > vh) return r.top - vh;
    return 0;
  }
  function urlLoading(url) {
    return entries.some(function (e) { return e.url === url && e.state === 'loading'; });
  }
  function scheduleIdle() {
    if (idleReady || idleScheduled) return;
    idleScheduled = true;
    var go = function () { idleReady = true; pump(); };
    if (window.requestIdleCallback) window.requestIdleCallback(go, { timeout: 2000 });
    else setTimeout(go, 600);
  }
  function pump() {
    var vh = window.innerHeight || 800;
    var list = entries
      .filter(function (e) { return e.state === 'pending'; })
      .sort(function (a, b) {
        return (b.boost - a.boost) || (distance(a) - distance(b)) || (a.seq - b.seq);
      });
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (loadedUrls[e.url]) { finish(e); continue; }
      if (urlLoading(e.url)) continue;               /* duplicate: wait for the one copy */
      var near = e.boost > 0 || distance(e) <= vh * 1.5;
      if (near) {
        if (inflight === 0) start(e);                /* near screen: next in line, closest first */
        break;                                       /* strictly one picture at a time */
      } else {
        if (!idleReady) { scheduleIdle(); break; }   /* far away: idle time only */
        if (inflight === 0) start(e);                /* background: strictly one-by-one */
        break;
      }
    }
  }
  function start(e) {
    e.state = 'loading';
    inflight++;
    var released = false;
    function release() { if (!released) { released = true; inflight--; } }
    /* one slow picture must never hold the whole queue hostage */
    var stall = setTimeout(function () { release(); pump(); }, 12000);
    var img = new Image();
    img.decoding = 'async';
    try { img.fetchPriority = (e.eager || e.boost > 0) ? 'high' : 'low'; } catch (err) {}
    img.onload = function () {
      clearTimeout(stall); release();
      var apply = function () { loadedUrls[e.url] = true; finishAll(e.url); pump(); };
      if (img.decode) img.decode().then(apply, apply); else apply();
    };
    img.onerror = function () {
      clearTimeout(stall); release();
      if (!e.retried) {                               /* one retry, then show it natively */
        e.retried = true; e.state = 'pending';
        setTimeout(pump, 800);
      } else { loadedUrls[e.url] = true; finishAll(e.url); }
      pump();
    };
    img.src = e.url;
  }
  function finish(e) { if (e.state !== 'done') { e.state = 'done'; e.onLoad(); } }
  function finishAll(url) {
    entries.forEach(function (e) { if (e.url === url) finish(e); });
  }
  window.addEventListener('scroll', function () {
    if (scrollTick) return;
    scrollTick = true;
    requestAnimationFrame(function () { scrollTick = false; pump(); });
  }, { passive: true });
  window.addEventListener('resize', pump);

  return {
    PIXEL: PIXEL,
    register: function (opts) {
      var e = { url: opts.url, el: opts.el, eager: !!opts.eager,
                boost: opts.boost || 0, onLoad: opts.onLoad,
                state: 'pending', seq: seq++, retried: false };
      entries.push(e);
      if (loadedUrls[e.url]) finish(e);
      else pump();                                    /* hero included: same one-by-one queue */
      return e;
    },
    setBoost: function (e, boost) { if (e && e.boost !== boost) { e.boost = boost; pump(); } },
    unregister: function (e) {
      var i = entries.indexOf(e);
      if (i >= 0) entries.splice(i, 1);
    }
  };
})();

/* <img> that only receives its real src when its turn in the queue comes.
   Every picture on this page sits in a fixed-size frame, so nothing
   shifts while it loads and the look is unchanged. */
function SeqImg(props) {
  var ref = useRef(null);
  var shownState = useState(false), shown = shownState[0], setShown = shownState[1];
  var entryRef = useRef(null);
  useEffect(function () {
    var entry = ImageQueue.register({
      url: props.src, el: ref.current, eager: props.eager, boost: props.boost || 0,
      onLoad: function () { setShown(true); }
    });
    entryRef.current = entry;
    return function () { ImageQueue.unregister(entry); };
  }, []);
  useEffect(function () {
    ImageQueue.setBoost(entryRef.current, props.boost || 0);
  }, [props.boost]);
  return h('img', {
    ref: function (el) { ref.current = el; if (props.imgRef) props.imgRef(el); },
    id: props.id, className: props.className, alt: props.alt || '',
    src: shown ? props.src : ImageQueue.PIXEL, style: props.style,
    decoding: 'async', draggable: false
  });
}

/* Background picture (feature band) on the same queue: the photo is
   only applied once its turn comes, so it never loads with the rest. */
function SeqBg(props) {
  var ref = useRef(null);
  var shownState = useState(false), shown = shownState[0], setShown = shownState[1];
  useEffect(function () {
    var entry = ImageQueue.register({
      url: props.src, el: ref.current, boost: props.boost || 0,
      onLoad: function () { setShown(true); }
    });
    return function () { ImageQueue.unregister(entry); };
  }, []);
  return h('div', {
    ref: function (el) { ref.current = el; if (props.bgRef) props.bgRef(el); },
    className: props.className, id: props.id,
    style: { backgroundImage: shown ? 'url(' + props.src + ')' : 'none' }
  });
}

/* ---------------- data (same content as the original build) ---------------- */
var LAYERS = {
  'bun-top':    { src: '/assets/img-03.webp',    ratio: .3064, adv: .252, name: 'Top bun' },
  'lettuce':    { src: '/assets/img-04.webp',    ratio: .2517, adv: .096, name: 'Lettuce' },
  'tomato':     { src: '/assets/img-05.webp',     ratio: .1562, adv: .080, name: 'Tomato' },
  'cheese':     { src: '/assets/img-06.webp',     ratio: .2170, adv: .096, name: 'Cheese' },
  'patty':      { src: '/assets/img-07.webp',      ratio: .1927, adv: .120, name: 'Patty' },
  'onion':      { src: '/assets/img-08.webp',      ratio: .1641, adv: .080, name: 'Onion & pickles' },
  'bun-bottom': { src: '/assets/img-09.webp', ratio: .1901, adv: .190, name: 'Bottom bun' }
};
var STACK_ORDER = ['bun-top', 'lettuce', 'tomato', 'cheese', 'patty', 'onion', 'bun-bottom'];
var DROP_ORDER = [6, 5, 4, 3, 2, 1, 0]; /* indices into STACK_ORDER, bottom-up */
/* hero layers jump the queue, bottom layer first, so the stack builds up */
var LAYER_BOOST = { 'bun-bottom': 70, 'onion': 60, 'patty': 50, 'cheese': 40,
                    'tomato': 30, 'lettuce': 20, 'bun-top': 10 };

function layoutTops(items, W, mode, gap) {
  var tops = [], y = 0;
  items.forEach(function (id, i) {
    tops.push(y);
    var L = LAYERS[id];
    y += (mode === 'explode' ? L.ratio + (i < items.length - 1 ? (gap || .05) : 0) : L.adv) * W;
  });
  return { tops: tops, total: y };
}

var VARIANTS = {
  ember:   { name: 'Ember Classic', price: 12.90, kcal: 780, accent: '#ff9a1f', accent2: '#ff5a1f', soft: 'rgba(255,154,31,.16)',  bun: 'brioche',  spice: 1 },
  inferno: { name: 'The Inferno',   price: 14.90, kcal: 860, accent: '#ff4d1f', accent2: '#c91804', soft: 'rgba(255,64,20,.20)',   bun: 'brioche',  spice: 3 },
  noir:    { name: 'Truffle Noir',  price: 16.90, kcal: 820, accent: '#d9b26a', accent2: '#9a7a3f', soft: 'rgba(217,178,106,.16)', bun: 'charcoal', spice: 0 }
};
var VARIANT_BUTTONS = [
  { key: 'ember',   label: 'The Ember Classic', sub: 'Smoked cheddar · house sauce',    swatch: 'radial-gradient(circle at 35% 30%,#ffc46b,#ff7a1a)' },
  { key: 'inferno', label: 'The Inferno',       sub: 'Ghost chili glaze · jalapeño',    swatch: 'radial-gradient(circle at 35% 30%,#ff8a5c,#d81f06)' },
  { key: 'noir',    label: 'The Truffle Noir',  sub: 'Charcoal bun · truffle mayo',     swatch: 'radial-gradient(circle at 35% 30%,#e8dcc0,#8a6d3b)' }
];
var EXTRAS = {
  cheese:  { name: 'Extra molten cheese',    desc: 'A second cheddar slice, melted mid-air', price: 1.50, kcal: 110, layer: 'cheese' },
  tomato:  { name: 'Double tomato',          desc: 'Two more cool, juicy slices',            price: 0.90, kcal: 15,  layer: 'tomato' },
  lettuce: { name: 'Garden crunch',          desc: 'Another ruffle of fresh lettuce',        price: 0.90, kcal: 10,  layer: 'lettuce' },
  onion:   { name: 'Pickle & onion double',  desc: 'Extra tang, extra snap',                 price: 0.90, kcal: 20,  layer: 'onion' }
};
var SIDES = {
  fries: { name: 'Loaded gravity fries',     desc: 'Cheese sauce poured from a height, jalapeños, herbs', price: 7.90 },
  shake: { name: 'Midnight chocolate shake', desc: 'Thick enough to hold the straw upright',               price: 6.50 },
  slaw:  { name: 'Ember slaw cup',           desc: 'Smoky cabbage, lime, chili crunch',                    price: 4.50 }
};
var BUNS = {
  brioche:  { name: 'Brioche bun',  price: 0,    filter: '' },
  charcoal: { name: 'Charcoal bun', price: 1.00, filter: 'grayscale(.88) brightness(.34) contrast(1.12)' },
  potato:   { name: 'Potato bun',   price: 0.50, filter: 'sepia(.35) brightness(1.14) saturate(.75)' }
};
var SPICE = [['No heat', 'All flavour, zero fire.'],
             ['Ember warmth', 'A gentle glow. Safe for everyone.'],
             ['Proper kick', 'You will feel it. You will like it.'],
             ['Inferno mode', 'Ghost chili territory. Sign here.']];
var MENU = [
  { key: 'ember', img: '/assets/img-10.webp', tag: 'The original', title: 'Ember Classic',
    alt: 'The Ember Classic cheeseburger with molten cheddar dripping down the patty',
    text: 'Double-smashed wagyu, smoked cheddar waterfall, pickles, red onion and the house ember sauce on toasted brioche.',
    price: '$12.90', heat: 1 },
  { key: 'inferno', img: '/assets/img-11.webp', tag: 'Sign a waiver', title: 'The Inferno',
    alt: 'The Inferno burger glazed in red ghost chili sauce with jalapeños',
    text: 'Ghost-chili glaze poured over the patty, charred jalapeños, chili crunch and a cooling lime crema to keep you alive.',
    price: '$14.90', heat: 3 },
  { key: 'noir', img: '/assets/img-12.webp', tag: 'After dark', title: 'Truffle Noir',
    alt: 'The Truffle Noir burger in a black charcoal bun with melted white cheese',
    text: 'Charcoal brioche, truffle mayo, wild mushrooms and aged white cheddar. The stack that wears a suit to dinner.',
    price: '$16.90', heat: 0 }
];
var CAPTIONS = [
  { num: '07', title: 'Everything is<br>in the air', desc: 'Seven layers, floating. Scroll, and gravity does the cooking — <b>one layer at a time</b>, in the only order that matters.' },
  { num: '01', title: 'The foundation', desc: 'Toasted brioche hits the board first, butter-side up, ready to catch everything the stack throws at it.' },
  { num: '02', title: 'The crunch layer', desc: 'Pickles and red onion rain down — <b>tang and snap</b> that cuts through the richness above.' },
  { num: '03', title: 'The smash', desc: 'Wagyu, smashed thin on a screaming-hot grill until the edges lace and crisp. <b>90 seconds, no more.</b>' },
  { num: '04', title: 'The melt', desc: 'Watch the cheddar. It lands firm, then <b>slides, drips and pulls</b> over the hot patty. This is the whole show.' },
  { num: '05', title: 'The cool-down', desc: 'Thick tomato slices settle in — cool and juicy against the heat of everything below.' },
  { num: '06', title: 'The garden roof', desc: 'A ruffle of lettuce for crunch, colour and the illusion that this counts as a salad.' },
  { num: '07', title: 'The crown', desc: 'Sesame brioche seals the stack. Seven layers, one landing, <b>zero survivors</b>.' },
  { num: '7/7', title: 'The stack is<br>complete', desc: 'Still steaming, cheese still falling. This is exactly how yours will arrive — <b>built by gravity</b>.' }
];
var MARQUEE_WORDS = ['Smashed to order', 'Molten cheddar', '100% wagyu', 'Seven layers',
                     'Dropped, not built', 'Cheese pull guaranteed', 'Never frozen'];
var FLAME_PATH = 'M12 0c1 6-6 9-6 16a6.5 6.5 0 0 0 13 0c0-3-1.6-5-3-7-.4 2-1.4 3.4-3 4.4C13.6 9 14.4 4.4 12 0z';

function Flame(props) {
  return h('svg', { className: props.className, viewBox: '0 0 24 32', fill: 'currentColor', 'aria-hidden': 'true' },
    h('path', { d: FLAME_PATH }));
}
function Heat(props) {
  var flames = [];
  for (var i = 0; i < 3; i++) flames.push(h(Flame, { key: i, className: i < props.level ? 'on' : '' }));
  return h('span', { className: 'heat' }, flames);
}

/* scroll-reveal wrapper, same classes and timing as the original */
function Reveal(props) {
  var ref = useRef(null);
  var inState = useState(false), inView = inState[0], setInView = inState[1];
  useEffect(function () {
    var el = ref.current;
    if (!el) return;
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { setInView(true); io.unobserve(el); } });
    }, { threshold: .14 });
    io.observe(el);
    return function () { io.disconnect(); };
  }, []);
  var Tag = props.as || 'div';
  return h(Tag, {
    ref: ref, id: props.id, style: props.style,
    className: ((props.className || '') + ' reveal' + (inView ? ' in' : '')).trim()
  }, props.children);
}

/* animated stat counter */
function Counter(props) {
  var ref = useRef(null);
  useEffect(function () {
    var el = ref.current;
    if (!el) return;
    var cio = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        cio.unobserve(el);
        var end = props.count, dec = props.dec || 0, t0 = performance.now();
        (function tick(now) {
          var t = clamp((now - t0) / 1400, 0, 1), ease = 1 - Math.pow(1 - t, 3);
          el.textContent = (end * ease).toFixed(dec);
          if (t < 1) requestAnimationFrame(tick);
        })(t0);
      });
    }, { threshold: .5 });
    cio.observe(el);
    return function () { cio.disconnect(); };
  }, []);
  return h('span', { ref: ref, 'data-count': props.count, 'data-dec': props.dec || undefined },
    props.count.toFixed(props.dec || 0));
}

/* sesame-seed burst, same physics as the original */
function Burst(props) {
  var boxRef = useRef(null);
  useEffect(function () {
    if (!props.burstKey) return;
    var box = boxRef.current;
    if (!box) return;
    var timers = [];
    for (var i = 0; i < props.count; i++) {
      var s = document.createElement('div');
      s.className = 'burst-seed';
      var sz = 4 + Math.random() * 6;
      s.style.width = sz + 'px';
      s.style.height = sz * 1.5 + 'px';
      s.style.left = props.x;
      s.style.top = props.y;
      box.appendChild(s);
      (function (el) {
        var ang = Math.random() * Math.PI * 2, sp = props.spread[0] + Math.random() * props.spread[1];
        var vx = Math.cos(ang) * sp, vy = Math.sin(ang) * sp - props.lift, t0 = performance.now();
        (function step(now) {
          var t = (now - t0) / 1000;
          if (t > props.life) { el.remove(); return; }
          el.style.transform = 'translate(' + (vx * t) + 'px,' + (vy * t + props.gravity * t * t) + 'px) rotate(' + (t * 340) + 'deg)';
          el.style.opacity = 1 - t / props.life;
          requestAnimationFrame(step);
        })(t0);
      })(s);
    }
    return function () { timers.forEach(clearTimeout); };
  }, [props.burstKey]);
  return h('div', {
    ref: boxRef, 'aria-hidden': 'true',
    style: { position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 8 }
  });
}

/* one floating burger layer */
function Layer(props) {
  return h('div', {
    className: 'layer', 'data-layer': props.id, ref: props.layerRef,
    style: Object.assign({ top: props.top + 'px', zIndex: props.zIndex }, props.style || {})
  }, h(SeqImg, {
    src: LAYERS[props.id].src, alt: '', boost: LAYER_BOOST[props.id],
    imgRef: props.imgRef, style: props.imgStyle
  }));
}

/* builder layer: drops in on mount, rises away when removed */
function BuilderLayer(props) {
  var enteredState = useState(false), entered = enteredState[0], setEntered = enteredState[1];
  useEffect(function () {
    var raf2;
    var raf1 = requestAnimationFrame(function () {
      raf2 = requestAnimationFrame(function () { setEntered(true); });
    });
    return function () { cancelAnimationFrame(raf1); if (raf2) cancelAnimationFrame(raf2); };
  }, []);
  var leaving = props.leaving;
  return h('div', {
    className: 'layer', 'data-layer': props.id,
    style: {
      top: (leaving ? props.top - 70 : props.top) + 'px',
      zIndex: props.zIndex,
      opacity: (leaving || !entered) ? 0 : 1,
      transform: leaving ? 'none' : (entered ? 'none' : 'translateY(-90px)'),
      transition: 'top .55s cubic-bezier(.34,1.3,.5,1),opacity .4s,transform .55s cubic-bezier(.34,1.3,.5,1)'
    }
  }, h(SeqImg, {
    src: LAYERS[props.id].src, alt: '', boost: LAYER_BOOST[props.id],
    style: props.imgStyle
  }));
}

function stackItems(patties, extras) {
  var items = [{ key: 'bun-top', id: 'bun-top' }, { key: 'lettuce', id: 'lettuce' }];
  if (extras.lettuce) items.push({ key: 'lettuce2', id: 'lettuce' });
  items.push({ key: 'tomato', id: 'tomato' });
  if (extras.tomato) items.push({ key: 'tomato2', id: 'tomato' });
  items.push({ key: 'cheese', id: 'cheese' });
  if (extras.cheese) items.push({ key: 'cheese2', id: 'cheese' });
  for (var i = 0; i < patties; i++) items.push({ key: 'patty' + i, id: 'patty' });
  items.push({ key: 'onion', id: 'onion' });
  if (extras.onion) items.push({ key: 'onion2', id: 'onion' });
  items.push({ key: 'bun-bottom', id: 'bun-bottom' });
  return items;
}

function buildSlots() {
  var now = new Date(), labels = [];
  [15, 30, 45, 60].forEach(function (min, i) {
    var t = new Date(now.getTime() + min * 60000);
    var hh = t.getHours(), mm = ('0' + t.getMinutes()).slice(-2);
    var ap = hh >= 12 ? 'PM' : 'AM'; hh = hh % 12 || 12;
    labels.push((i === 0 ? 'ASAP · ' : '') + hh + ':' + mm + ' ' + ap);
  });
  return labels;
}

function App() {
  /* ---------- state ---------- */
  var variantState = useState('ember'), variant = variantState[0], setVariantKey = variantState[1];
  var pattiesState = useState(1), patties = pattiesState[0], setPatties = pattiesState[1];
  var bunState = useState('brioche'), bun = bunState[0], setBun = bunState[1];
  var spiceState = useState(1), spice = spiceState[0], setSpice = spiceState[1];
  var qtyState = useState(1), qty = qtyState[0], setQty = qtyState[1];
  var extrasState = useState({ cheese: false, tomato: false, lettuce: false, onion: false });
  var extras = extrasState[0], setExtras = extrasState[1];
  var sidesState = useState({ fries: 0, shake: 0, slaw: 0 });
  var sides = sidesState[0], setSides = sidesState[1];
  var slots = useMemo(buildSlots, []);
  var slotState = useState(slots[0]), slot = slotState[0], setSlot = slotState[1];
  var nameState = useState(''), custName = nameState[0], setCustName = nameState[1];
  var noteState = useState(''), custNote = noteState[0], setCustNote = noteState[1];
  var nameErrState = useState(false), nameErr = nameErrState[0], setNameErr = nameErrState[1];
  var successState = useState(null), success = successState[0], setSuccess = successState[1];
  var toastState = useState({ msg: '', show: false }), toastBox = toastState[0], setToastBox = toastState[1];
  var capState = useState(0), capIdx = capState[0], setCapIdx = capState[1];
  var shownCapState = useState(0), shownCap = shownCapState[0], setShownCap = shownCapState[1];
  var capFadeState = useState(false), capFaded = capFadeState[0], setCapFaded = capFadeState[1];
  var heroGeomState = useState({ height: 0, tops: STACK_ORDER.map(function () { return 0; }) });
  var heroGeom = heroGeomState[0], setHeroGeom = heroGeomState[1];
  var filmGeomState = useState(null), filmGeom = filmGeomState[0], setFilmGeom = filmGeomState[1];
  var builderWidthState = useState(0), builderWidth = builderWidthState[0], setBuilderWidth = builderWidthState[1];
  var filmBurstState = useState({ key: 0, x: '50%', y: '0px' });
  var filmBurst = filmBurstState[0], setFilmBurst = filmBurstState[1];
  var orderBurstState = useState(0), orderBurst = orderBurstState[0], setOrderBurst = orderBurstState[1];

  /* ---------- refs ---------- */
  var heroStageRef = useRef(null), heroTiltRef = useRef(null), heroShadowRef = useRef(null);
  var heroLayerRefs = useRef([]);
  var filmRef = useRef(null), filmStageRef = useRef(null), filmLayerRefs = useRef([]);
  var filmCheeseImgRef = useRef(null), railRefs = useRef([]), steamRefs = useRef([]);
  var filmProgressRef = useRef(null), featureBgRef = useRef(null);
  var builderStageRef = useRef(null), nameInputRef = useRef(null);
  var mouseRef = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  var heroHopRef = useRef(0);
  var filmPRef = useRef(0), filmTargetRef = useRef(0), capIdxRef = useRef(0);
  var burstDoneRef = useRef(false), filmGeomRef = useRef(null);
  var toastTimerRef = useRef(null);
  var builderPosRef = useRef({});

  var v = VARIANTS[variant];

  function toast(msg) {
    setToastBox({ msg: msg, show: true });
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(function () {
      setToastBox(function (t) { return { msg: t.msg, show: false }; });
    }, 2600);
  }

  /* accent colours follow the chosen stack, exactly as before */
  useEffect(function () {
    var r = document.documentElement.style;
    r.setProperty('--accent', v.accent);
    r.setProperty('--accent2', v.accent2);
    r.setProperty('--accent-soft', v.soft);
  }, [variant]);

  function setVariant(key, announce) {
    setVariantKey(key);
    setBun(VARIANTS[key].bun);
    setSpice(VARIANTS[key].spice);
    heroHopRef.current = 1;
    if (announce) toast(VARIANTS[key].name + ' loaded into the builder — ' + money(VARIANTS[key].price));
  }

  /* ---------- measuring (stage geometry from the sliced photos) ---------- */
  useLayoutEffect(function () {
    function measure() {
      if (heroStageRef.current) {
        var W = heroStageRef.current.clientWidth;
        var lay = layoutTops(STACK_ORDER, W, 'explode', .030);
        setHeroGeom({ height: lay.total, tops: lay.tops });
      }
      if (filmStageRef.current) {
        var FW = filmStageRef.current.clientWidth;
        var ex = layoutTops(STACK_ORDER, FW, 'explode', .030);
        var st = layoutTops(STACK_ORDER, FW, 'stack');
        var raiseTop = .22 * FW, offset = ex.total - st.total;
        var geom = { W: FW, ex: ex, st: st, raiseTop: raiseTop, offset: offset,
                     totalH: ex.total + raiseTop };
        filmGeomRef.current = geom;
        setFilmGeom(geom);
      }
      if (builderStageRef.current) setBuilderWidth(builderStageRef.current.clientWidth);
    }
    measure();
    window.addEventListener('resize', measure);
    return function () { window.removeEventListener('resize', measure); };
  }, []);

  /* pointer parallax target */
  useEffect(function () {
    function onMove(e) {
      mouseRef.current.tx = (e.clientX / window.innerWidth - .5) * 2;
      mouseRef.current.ty = (e.clientY / window.innerHeight - .5) * 2;
    }
    window.addEventListener('pointermove', onMove, { passive: true });
    return function () { window.removeEventListener('pointermove', onMove); };
  }, []);

  /* film caption crossfade */
  useEffect(function () {
    if (capIdx === shownCap) return;
    setCapFaded(true);
    var t = setTimeout(function () {
      setShownCap(capIdx);
      setCapFaded(false);
    }, reduced ? 0 : 160);
    return function () { clearTimeout(t); };
  }, [capIdx]);

  /* ---------- main animation loop (hero bob/tilt, film drop, parallax) ---------- */
  useEffect(function () {
    var raf;
    function dropWindow(step) { return { start: .045 + step * .118, dur: .165 }; }
    function fallEase(t) {
      if (t <= 0) return 0; if (t >= 1) return 1;
      if (t < .82) { var u = t / .82; return u * u * .965; }
      var u2 = (t - .82) / .18; return .965 + .05 * Math.sin(u2 * Math.PI * .72) - .015 * u2 * u2;
    }
    function renderFilm(p, time) {
      var g = filmGeomRef.current;
      if (!g) return;
      var melt = smooth(.55, .80, p);
      DROP_ORDER.forEach(function (idx, step) {
        var w = dropWindow(step), t = clamp((p - w.start) / w.dur, 0, 1), f = fallEase(t);
        var el = filmLayerRefs.current[idx];
        if (el) {
          var fromTop = g.ex.tops[idx] + g.raiseTop * (1 - idx * .045);
          var toTop = g.st.tops[idx] + g.offset;
          var dy = (toTop - fromTop) * f;
          var rot = (idx % 2 ? 2.6 : -2.6) * (1 - f), dx = (idx % 2 ? 14 : -14) * (1 - f);
          var squash = 0;
          if (t > .84 && t < 1) squash = Math.sin((t - .84) / .16 * Math.PI) * .13;
          var sy = 1 - squash, sx = 1 + squash * .55;
          if (idx === 3) { /* cheese melts */
            sy *= 1 + .24 * melt; sx *= 1 + .025 * melt;
            if (filmCheeseImgRef.current) {
              filmCheeseImgRef.current.style.filter =
                'drop-shadow(0 22px 22px rgba(0,0,0,.55)) saturate(' + (1 + .35 * melt) +
                ') brightness(' + (1 + .07 * melt) + ')';
            }
          }
          if (idx === 0 && p > .93) { /* crown settles with a happy jiggle */
            sy *= 1 + Math.sin(time * .006) * .006 * (p - .93) * 14;
          }
          el.style.transform = 'translate(' + dx + 'px,' + dy + 'px) rotate(' + rot +
            'deg) scale(' + sx + ',' + sy + ')';
        }
        var rail = railRefs.current[step];
        if (rail) rail.classList.toggle('landed', t > .9);
      });
      if (filmProgressRef.current) filmProgressRef.current.style.width = (p * 100) + '%';
      var cap = p < .045 ? 0 : p >= .925 ? 8 : 1 + Math.min(6, Math.floor((p - .045) / .118));
      if (cap !== capIdxRef.current) { capIdxRef.current = cap; setCapIdx(cap); }
      var steamOn = smooth(.88, 1, p);
      steamRefs.current.forEach(function (d, i) {
        if (!d) return;
        var ph = ((time * .00022) + (i * .37)) % 1;
        d.style.opacity = steamOn * .55 * (1 - ph);
        d.style.transform = 'translateY(' + (-ph * 130) + 'px) scale(' + (0.7 + ph * .9) + ')';
      });
      if (p > .94 && !burstDoneRef.current) {
        burstDoneRef.current = true;
        if (!reduced) {
          setFilmBurst(function (b) {
            return { key: b.key + 1, x: (g.W / 2) + 'px',
                     y: (g.offset + LAYERS['bun-top'].ratio * g.W * .4) + 'px' };
          });
        }
      }
      if (p < .85) burstDoneRef.current = false;
    }
    function frame(now) {
      var t = now || 0, m = mouseRef.current;
      m.x = lerp(m.x, m.tx, .05); m.y = lerp(m.y, m.ty, .05);
      heroHopRef.current = Math.max(0, heroHopRef.current - .016);
      if (!reduced) {
        heroLayerRefs.current.forEach(function (el, i) {
          if (!el) return;
          var bob = Math.sin(t * .0011 + i * .85) * (5 + i * 1.1);
          var hop = Math.sin(heroHopRef.current * Math.PI) * (26 - i * 2.4);
          var px = m.x * (i - 3) * 3.2;
          el.style.transform = 'translate(' + px + 'px,' + (bob - hop) + 'px) rotate(' +
            (Math.sin(t * .0009 + i) * 1.1 + m.x * 1.4) + 'deg)';
        });
        if (heroTiltRef.current) {
          heroTiltRef.current.style.transform =
            'rotateY(' + (m.x * 7) + 'deg) rotateX(' + (-m.y * 4) + 'deg)';
        }
        if (heroShadowRef.current) {
          heroShadowRef.current.style.transform =
            'translateX(-50%) scale(' + (1 + Math.sin(t * .0011) * .03) + ')';
          heroShadowRef.current.style.opacity = .85;
        }
      }
      if (filmRef.current) {
        var r = filmRef.current.getBoundingClientRect();
        var total = filmRef.current.offsetHeight - window.innerHeight;
        filmTargetRef.current = clamp(-r.top / total, 0, 1);
      }
      filmPRef.current = lerp(filmPRef.current, filmTargetRef.current, reduced ? 1 : .14);
      if (Math.abs(filmPRef.current - filmTargetRef.current) < .0004) {
        filmPRef.current = filmTargetRef.current;
      }
      renderFilm(filmPRef.current, t);
      var fb = featureBgRef.current;
      if (fb && fb.parentElement) {
        var fr = fb.parentElement.getBoundingClientRect();
        if (fr.bottom > 0 && fr.top < window.innerHeight) {
          var prog = (window.innerHeight - fr.top) / (window.innerHeight + fr.height);
          fb.style.transform = 'translateY(' + ((prog - .5) * 70) + 'px)';
        }
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return function () { cancelAnimationFrame(raf); };
  }, []);

  /* floating seeds / chili flakes in the hero */
  var scatter = useMemo(function () {
    var out = [];
    for (var i = 0; i < 16; i++) {
      var sz = 5 + Math.random() * 7;
      out.push({
        key: i, className: i % 3 ? 'seed' : 'flake',
        style: {
          width: sz + 'px', height: sz * 1.5 + 'px',
          left: (4 + Math.random() * 92) + '%', top: (10 + Math.random() * 72) + '%',
          animationDelay: (-Math.random() * 6) + 's', opacity: .35 + Math.random() * .55
        }
      });
    }
    return out;
  }, []);

  /* ---------- builder derived values ---------- */
  var desired = stackItems(patties, extras);
  var desiredKey = desired.map(function (i) { return i.key; }).join(',');
  var displayState = useState(desired.map(function (d) {
    return { key: d.key, id: d.id, leaving: false };
  }));
  var display = displayState[0], setDisplay = displayState[1];
  var desiredRef = useRef(desired);
  desiredRef.current = desired;
  useLayoutEffect(function () {
    setDisplay(function (prev) {
      var want = desiredRef.current;
      var next = want.map(function (d) { return { key: d.key, id: d.id, leaving: false }; });
      prev.forEach(function (p) {
        var stillWanted = want.some(function (d) { return d.key === p.key; });
        if (!stillWanted) {
          if (p.leaving) next.push(p);
          else {
            var pos = builderPosRef.current[p.key] || { top: 0, z: 1 };
            next.push({ key: p.key, id: p.id, leaving: true, leaveTop: pos.top, leaveZ: pos.z });
          }
        }
      });
      return next;
    });
    var t = setTimeout(function () {
      setDisplay(function (prev) { return prev.filter(function (p) { return !p.leaving; }); });
    }, 500);
    return function () { clearTimeout(t); };
  }, [desiredKey]);

  var builderLay = layoutTops(desired.map(function (x) { return x.id; }), builderWidth, 'stack');
  var builderTopByKey = {};
  desired.forEach(function (it, i) {
    builderTopByKey[it.key] = builderLay.tops[i];
    builderPosRef.current[it.key] = { top: builderLay.tops[i], z: i + 1 };
  });
  var extraCount = Object.keys(extras).filter(function (k) { return extras[k]; }).length;
  var kcal = v.kcal + (patties - 1) * 260;
  Object.keys(extras).forEach(function (k) { if (extras[k]) kcal += EXTRAS[k].kcal; });

  function unitPrice() {
    var p = v.price + (patties - 1) * 4.50 + BUNS[bun].price;
    Object.keys(extras).forEach(function (k) { if (extras[k]) p += EXTRAS[k].price; });
    return p;
  }
  function describeStack() {
    var bits = [v.name];
    if (patties > 1) bits.push(patties + ' patties');
    if (bun !== 'brioche') bits.push(BUNS[bun].name.toLowerCase());
    Object.keys(extras).forEach(function (k) { if (extras[k]) bits.push(EXTRAS[k].name.toLowerCase()); });
    bits.push('heat ' + spice + '/3');
    return bits.join(' · ');
  }
  var unit = unitPrice(), stackTotal = unit * qty;
  var grand = stackTotal;
  Object.keys(sides).forEach(function (k) { grand += sides[k] * SIDES[k].price; });

  function toggleExtra(k) {
    var turningOn = !extras[k];
    setExtras(function (prev) {
      var next = Object.assign({}, prev);
      next[k] = turningOn;
      return next;
    });
    if (turningOn) toast(EXTRAS[k].name + ' — dropped on the stack');
  }
  function addSide(k) {
    setSides(function (prev) {
      var next = Object.assign({}, prev);
      next[k] = Math.min(9, next[k] + 1);
      return next;
    });
    toast(SIDES[k].name + ' added to your order');
  }
  function submitOrder(e) {
    e.preventDefault();
    var name = custName.trim();
    if (!name) {
      setNameErr(false);
      requestAnimationFrame(function () {
        setNameErr(true);
        if (nameInputRef.current) nameInputRef.current.focus();
      });
      toast('Tell us your name so we can shout it across the counter');
      return;
    }
    setSuccess({
      ref: 'STACK-' + Math.random().toString(36).slice(2, 6).toUpperCase(),
      name: name, desc: describeStack(), slot: slot, total: grand
    });
    if (!reduced) setOrderBurst(function (n) { return n + 1; });
  }

  /* ---------- render ---------- */
  var marqueeSpans = [];
  for (var rpt = 0; rpt < 4; rpt++) {
    MARQUEE_WORDS.forEach(function (w, i) {
      marqueeSpans.push(h('span', { key: rpt + '-' + i }, w + ' ', h('i', null, '✦')));
    });
  }

  return h(React.Fragment, null,
    h('div', { className: 'grain' }),

    /* nav */
    h('nav', null,
      h('div', { className: 'nav-in' },
        h('a', { className: 'logo', href: '#top' }, "STACK'D", h(Flame, { className: 'flame' })),
        h('div', { className: 'nav-links' },
          h('a', { href: '#film' }, 'The Drop'),
          h('a', { href: '#menu' }, 'Menu'),
          h('a', { href: '#builder' }, 'Builder'),
          h('a', { href: '#sides' }, 'Sides')),
        h('a', { className: 'btn small', href: '#order' }, 'Order now'))),

    /* hero */
    h('header', { className: 'hero', id: 'top' },
      h('div', { className: 'hero-word', 'aria-hidden': 'true' },
        'STACK', h('span', { className: 'fill' }, "'D")),
      h('div', { className: 'wrap', style: { width: '100%' } },
        h('div', { className: 'hero-top' },
          h('span', null, 'Smashed to order ', h('span', { className: 'dot' }, '●'), ' 100% wagyu'),
          h('span', { className: 'hide-m' }, 'Est. 2026 — Austin, TX'),
          h('span', null, '7 layers ', h('span', { className: 'dot' }, '●'), ' 0 shortcuts')),
        h('div', { className: 'hero-grid' },
          h('div', { className: 'hero-bottom' },
            h('div', { className: 'hero-copy' },
              h('h1', null, 'Seven layers.', h('br'),
                'One ', h('span', { className: 'acc' }, 'gravity'), h('br'), 'problem.'),
              h('p', null, "Every STACK'D burger is built in mid-air and dropped together — ",
                h('b', null, 'molten cheddar, smashed wagyu, garden crunch'),
                ' — so it lands as one perfect stack.'),
              h('div', { className: 'hero-ctas' },
                h('a', { className: 'btn', href: '#builder' }, 'Build yours — ',
                  h('span', { id: 'heroPrice' }, money(v.price))),
                h('a', { className: 'btn ghost', href: '#film' }, 'Watch the drop ↓'),
                h('span', { className: 'hand hero-note' }, 'cheese pull incoming!'))),
            h('div', { className: 'variant-box', role: 'group', 'aria-label': 'Choose your stack' },
              h('div', { className: 'vb-label' }, 'Pick your stack'),
              VARIANT_BUTTONS.map(function (b) {
                return h('button', {
                  key: b.key,
                  className: 'variant' + (variant === b.key ? ' on' : ''),
                  'data-variant': b.key,
                  onClick: function () { setVariant(b.key, false); }
                },
                  h('span', null, b.label, h('small', null, b.sub)),
                  h('span', { className: 'swatch', style: { background: b.swatch } }));
              }))),
          h('div', {
              className: 'stage hero-stage', id: 'heroStage', ref: heroStageRef,
              style: { height: heroGeom.height + 'px' }
            },
            h('div', { className: 'glow-disc' }),
            h('div', {
                className: 'tilt', id: 'heroTilt', ref: heroTiltRef,
                style: { height: heroGeom.height + 'px' }
              },
              STACK_ORDER.map(function (id, i) {
                return h(Layer, {
                  key: id, id: id, top: heroGeom.tops[i], zIndex: i + 1,
                  layerRef: function (el) { heroLayerRefs.current[i] = el; }
                });
              })),
            h('div', {
              className: 'shadow-ellipse', id: 'heroShadow', ref: heroShadowRef,
              style: { top: (heroGeom.height - 6) + 'px' }
            })))),
      h('div', { className: 'scroll-cue' }, 'Scroll', h('span', { className: 'line' })),
      scatter.map(function (s) {
        return h('div', { key: s.key, className: s.className, style: s.style });
      })),

    /* marquee */
    h('div', { className: 'marquee', 'aria-hidden': 'true' },
      h('div', { className: 'marquee-track', id: 'marqueeTrack' }, marqueeSpans)),

    /* scroll film */
    h('section', {
        className: 'film', id: 'film', ref: filmRef,
        'aria-label': 'Watch the burger assemble as you scroll'
      },
      h('div', { className: 'film-sticky' },
        h('div', { className: 'wrap film-grid' },
          h('div', {
              className: 'film-caption',
              style: {
                transition: 'opacity .16s ease,transform .16s ease',
                opacity: capFaded ? 0 : 1,
                transform: capFaded ? 'translateY(10px)' : 'none'
              }
            },
            h('div', { className: 'film-kicker', id: 'filmKicker' },
              shownCap === 0 ? 'The drop — keep scrolling'
                : shownCap === 8 ? 'Drop complete'
                : 'Layer ' + shownCap + ' of 7 — landing'),
            h('div', { className: 'film-num', id: 'filmNum' }, CAPTIONS[shownCap].num),
            h('div', {
              className: 'film-title', id: 'filmTitle',
              dangerouslySetInnerHTML: { __html: CAPTIONS[shownCap].title }
            }),
            h('p', {
              className: 'film-desc', id: 'filmDesc',
              dangerouslySetInnerHTML: { __html: CAPTIONS[shownCap].desc }
            }),
            h('div', {
                className: 'film-final' + (capIdx === 8 ? ' show' : ''), id: 'filmFinal'
              },
              h('span', { className: 'film-price', id: 'filmPrice' }, money(v.price)),
              h('a', { className: 'btn', href: '#builder' }, 'Make it yours'),
              h('span', {
                className: 'hand',
                style: { fontSize: '25px', color: 'var(--accent)', transform: 'rotate(-3deg)' }
              }, 'still steaming!'))),
          h('div', {
              className: 'stage film-stage', id: 'filmStage', ref: filmStageRef,
              style: { height: (filmGeom ? filmGeom.totalH : 0) + 'px' }
            },
            h('div', { className: 'glow-disc' }),
            h('div', {
              className: 'board', id: 'filmBoard',
              style: { top: (filmGeom ? filmGeom.totalH - filmGeom.raiseTop - 24 : 0) + 'px' }
            }),
            h('div', {
                id: 'filmLayers',
                style: { position: 'relative', height: (filmGeom ? filmGeom.totalH : 0) + 'px' }
              },
              STACK_ORDER.map(function (id, i) {
                return h(Layer, {
                  key: id, id: id, zIndex: i + 1,
                  top: filmGeom ? filmGeom.ex.tops[i] + filmGeom.raiseTop * (1 - i * .045) : 0,
                  style: { transformOrigin: i === 3 ? '50% 0%' : '50% 100%' },
                  layerRef: function (el) { filmLayerRefs.current[i] = el; },
                  imgRef: i === 3 ? function (el) { filmCheeseImgRef.current = el; } : undefined
                });
              })),
            [0, 1, 2].map(function (i) {
              return h('div', {
                key: i, className: 'steam',
                ref: function (el) { steamRefs.current[i] = el; },
                style: {
                  left: (30 + i * 20) + '%',
                  top: ((filmGeom ? filmGeom.offset : 0) - 40) + 'px',
                  zIndex: 20
                }
              });
            }),
            h(Burst, {
              burstKey: filmBurst.key, x: filmBurst.x, y: filmBurst.y,
              count: 30, spread: [90, 230], lift: 190, gravity: 520, life: 1.25
            }))),
        h('div', { className: 'film-rail', id: 'filmRail' },
          DROP_ORDER.map(function (idx, step) {
            return h('div', {
                key: idx, className: 'rail-item',
                ref: function (el) { railRefs.current[step] = el; }
              },
              h('span', null, LAYERS[STACK_ORDER[idx]].name),
              h('span', { className: 'rdot' }));
          })),
        h('div', { className: 'film-progress', id: 'filmProgress', ref: filmProgressRef }))),

    /* stats */
    h('div', { className: 'stats' },
      h('div', { className: 'wrap stats-grid' },
        h('div', { className: 'stat' },
          h('div', { className: 'num' }, h(Counter, { count: 7 })),
          h('div', { className: 'lbl' }, 'Layers per stack')),
        h('div', { className: 'stat' },
          h('div', { className: 'num' }, h(Counter, { count: 90 }), h('sup', null, 'sec')),
          h('div', { className: 'lbl' }, 'Grill to tray')),
        h('div', { className: 'stat' },
          h('div', { className: 'num' }, h(Counter, { count: 100 }), h('sup', null, '%')),
          h('div', { className: 'lbl' }, 'Wagyu, never frozen')),
        h('div', { className: 'stat' },
          h('div', { className: 'num' }, h(Counter, { count: 4.9, dec: 1 }), h('sup', null, '★')),
          h('div', { className: 'lbl' }, '12,400+ reviews')))),

    /* menu */
    h('section', { className: 'sec-pad', id: 'menu' },
      h('div', { className: 'wrap' },
        h(Reveal, { className: 'sec-head' },
          h('div', null,
            h('div', { className: 'kicker' }, 'The lineup'),
            h('h2', null, 'Three stacks.', h('br'), h('span', { className: 'acc' }, 'Zero mercy.'))),
          h('p', null, 'Same seven-layer drop, three personalities. Pick one and it loads straight into the builder — then bend it to your will.')),
        h('div', { className: 'menu-grid' },
          MENU.map(function (m) {
            return h(Reveal, { key: m.key, as: 'article', className: 'card' },
              h('div', { className: 'ph' },
                h(SeqImg, { src: m.img, alt: m.alt }),
                h('span', { className: 'tag' }, m.tag)),
              h('div', { className: 'body' },
                h('h3', null, m.title),
                h('p', null, m.text),
                h('div', { className: 'row' },
                  h('span', { className: 'price' }, m.price),
                  h('span', { style: { display: 'flex', alignItems: 'center', gap: '14px' } },
                    h(Heat, { level: m.heat }),
                    h('button', {
                      className: 'btn small', 'data-add-variant': m.key,
                      onClick: function () { setVariant(m.key, true); scrollToId('builder'); }
                    }, 'Add +')))));
          })))),

    /* builder */
    h('section', { className: 'builder sec-pad', id: 'builder' },
      h('div', { className: 'wrap' },
        h(Reveal, { className: 'sec-head' },
          h('div', null,
            h('div', { className: 'kicker' }, 'The builder'),
            h('h2', null, 'Stack it', h('br'), h('span', { className: 'acc' }, 'your way'))),
          h('p', null, 'Every choice lands on the stack in real time. Watch it grow, watch the price move — then send it to the grill.')),
        h('div', { className: 'builder-grid' },
          h(Reveal, null,
            h('div', {
                className: 'stage builder-stage', id: 'builderStage', ref: builderStageRef,
                style: {
                  height: builderLay.total + 'px',
                  transition: 'height .55s cubic-bezier(.34,1.3,.5,1)'
                }
              },
              h('div', {
                className: 'glow-disc',
                style: {
                  opacity: .55 + spice * .22,
                  transform: 'translate(-50%,-50%) scale(' + (1 + spice * .07) + ')'
                }
              }),
              h('div', {
                  id: 'builderLayers',
                  style: { position: 'relative', height: builderLay.total + 'px' }
                },
                display.map(function (it) {
                  var idx = desired.findIndex(function (d) { return d.key === it.key; });
                  return h(BuilderLayer, {
                    key: it.key, id: it.id, leaving: it.leaving,
                    top: it.leaving ? (it.leaveTop || 0) : (builderTopByKey[it.key] || 0),
                    zIndex: it.leaving ? (it.leaveZ || 1) : idx + 1,
                    imgStyle: (it.id === 'bun-top' || it.id === 'bun-bottom')
                      ? { filter: 'drop-shadow(0 22px 22px rgba(0,0,0,.55)) ' + BUNS[bun].filter }
                      : undefined
                  });
                })),
              h('div', {
                className: 'shadow-ellipse', id: 'builderShadow',
                style: { top: (builderLay.total - 4) + 'px' }
              })),
            h('div', { className: 'builder-readout' },
              h('div', null,
                h('div', { className: 'v', id: 'roLayers' }, desired.length),
                h('div', { className: 'k' }, 'Layers')),
              h('div', null,
                h('div', { className: 'v', id: 'roHeight' },
                  (11 + (patties - 1) * 2.2 + extraCount * .8).toFixed(1) + ' cm'),
                h('div', { className: 'k' }, 'Stack height')),
              h('div', null,
                h('div', { className: 'v', id: 'roKcal' }, kcal),
                h('div', { className: 'k' }, 'Calories')))),
          h(Reveal, null,
            h('div', { className: 'opt-group' },
              h('div', { className: 'opt-label' }, '01 — Patties ', h('b', null, 'smashed wagyu')),
              h('div', { className: 'seg', id: 'pattySeg' },
                [[1, 'Single'], [2, 'Double +$4.50'], [3, 'Triple +$9.00']].map(function (o) {
                  return h('button', {
                    key: o[0], 'data-patties': o[0],
                    className: patties === o[0] ? 'on' : '',
                    onClick: function () { setPatties(o[0]); }
                  }, o[1]);
                }))),
            h('div', { className: 'opt-group' },
              h('div', { className: 'opt-label' }, '02 — Bun'),
              h('div', { className: 'seg', id: 'bunSeg' },
                [['brioche', 'Brioche'], ['charcoal', 'Charcoal +$1.00'], ['potato', 'Potato +$0.50']].map(function (o) {
                  return h('button', {
                    key: o[0], 'data-bun': o[0],
                    className: bun === o[0] ? 'on' : '',
                    onClick: function () { setBun(o[0]); }
                  }, o[1]);
                }))),
            h('div', { className: 'opt-group' },
              h('div', { className: 'opt-label' }, '03 — Extra layers'),
              h('div', { id: 'extrasBox' },
                Object.keys(EXTRAS).map(function (k) {
                  var e = EXTRAS[k];
                  return h('button', {
                      key: k, 'data-extra': k,
                      className: 'extra' + (extras[k] ? ' on' : ''),
                      'aria-pressed': extras[k],
                      onClick: function () { toggleExtra(k); }
                    },
                    h('span', null,
                      h('span', { className: 'nm' }, e.name),
                      h('span', { className: 'ds', style: { display: 'block' } }, e.desc)),
                    h('span', { style: { display: 'flex', alignItems: 'center', gap: '13px' } },
                      h('span', { className: 'pr' }, '+' + money(e.price)),
                      h('span', { className: 'tick' },
                        h('svg', {
                            width: 13, height: 13, viewBox: '0 0 24 24', fill: 'none',
                            stroke: 'currentColor', strokeWidth: 3.4, strokeLinecap: 'round'
                          }, h('path', { d: 'M20 6L9 17l-5-5' })))));
                }))),
            h('div', { className: 'opt-group' },
              h('div', { className: 'opt-label' }, '04 — Heat level ',
                h('b', { id: 'spiceLabel' }, SPICE[spice][0])),
              h('div', { className: 'spice-row' },
                h('div', { className: 'spice-flames', id: 'spiceFlames' },
                  [0, 1, 2].map(function (i) {
                    return h('button', {
                        key: i, className: i < spice ? 'on' : '',
                        'aria-label': 'Heat level ' + (i + 1),
                        onClick: function () { setSpice(spice === i + 1 ? i : i + 1); }
                      }, h(Flame, null));
                  })),
                h('span', {
                  style: { color: 'var(--cream-faint)', fontSize: '13px' }, id: 'spiceHint'
                }, SPICE[spice][1]))),
            h('div', { className: 'qty-row' },
              h('div', { className: 'stepper', 'aria-label': 'Quantity' },
                h('button', {
                  id: 'qtyMinus', 'aria-label': 'One less',
                  onClick: function () { setQty(Math.max(1, qty - 1)); }
                }, '−'),
                h('span', { className: 'qv', id: 'qtyVal' }, qty),
                h('button', {
                  id: 'qtyPlus', 'aria-label': 'One more',
                  onClick: function () { setQty(Math.min(12, qty + 1)); }
                }, '+')),
              h('div', { className: 'builder-total' },
                h('div', { className: 't', id: 'builderTotal' }, money(stackTotal)),
                h('div', { className: 's', id: 'builderSub' },
                  qty + ' × ' + v.name + ' · ' + money(unit) + ' each'))),
            h('button', {
                className: 'btn', id: 'toOrder',
                style: { width: '100%', justifyContent: 'center', marginTop: '22px', padding: '17px' },
                onClick: function () {
                  scrollToId('order');
                  toast('Stack locked in — pick your pickup slot');
                }
              }, 'Send this stack to the grill →'))))),

    /* feature */
    h('section', { className: 'feature' },
      h(SeqBg, {
        className: 'bg', id: 'featureBg', src: '/assets/img-13.webp',
        bgRef: function (el) { featureBgRef.current = el; }
      }),
      h('div', { className: 'shade' }),
      h('div', { className: 'wrap' },
        h(Reveal, { className: 'in' },
          h('div', { className: 'kicker' }, 'The original drop'),
          h('h2', null, 'Cheese should', h('br'), h('span', { className: 'acc' }, 'fall,'), ' not sit.'),
          h('p', null, 'Our cheddar is melted over the patty while it is still in the air, so by the time it lands it has already started its slow, glossy slide down the sides. That drip is not an accident. It is the whole point.'),
          h('span', { className: 'hand' }, 'yes, it really drips like that →')))),

    /* sides */
    h('section', { className: 'sec-pad', id: 'sides' },
      h('div', { className: 'wrap' },
        h('div', { className: 'sides-grid' },
          h(Reveal, { className: 'sides-ph' },
            h(SeqImg, {
              src: '/assets/img-14.webp',
              alt: 'Loaded cheese fries with jalapeños beside a chocolate milkshake'
            })),
          h(Reveal, null,
            h('div', { className: 'kicker' }, 'On the side'),
            h('h2', {
                className: 'anton',
                style: {
                  fontSize: 'clamp(38px,5vw,60px)', lineHeight: .98,
                  textTransform: 'uppercase', margin: '10px 0 8px'
                }
              }, 'Gravity works', h('br'), 'on fries too'),
            h('p', {
                style: { color: 'var(--cream-dim)', lineHeight: 1.6, margin: '0 0 14px' }
              }, 'Cheese sauce poured from a height, shakes thick enough to hold the straw upright. Add them to your order.'),
            h('div', { id: 'sidesList' },
              Object.keys(SIDES).map(function (k) {
                var s = SIDES[k];
                return h('div', { key: k, className: 'side-item' },
                  h('div', null,
                    h('h4', null, s.name),
                    h('p', null, s.desc)),
                  h('div', { className: 'side-add' },
                    h('span', { className: 'side-count', id: 'sc-' + k },
                      sides[k] > 0 ? '× ' + sides[k] + ' in order' : ''),
                    h('span', { className: 'pr' }, money(s.price)),
                    h('button', {
                      className: 'btn small ghost', 'data-side': k,
                      onClick: function () { addSide(k); }
                    }, 'Add +')));
              })))))),

    /* order */
    h('section', { className: 'order sec-pad', id: 'order' },
      h('div', { className: 'wrap' },
        h(Reveal, { className: 'sec-head' },
          h('div', null,
            h('div', { className: 'kicker' }, 'Pickup order'),
            h('h2', null, 'Hot, stacked,', h('br'), h('span', { className: 'acc' }, 'waiting for you'))),
          h('p', null, 'Tell us your name and when you are coming. We fire the grill five minutes before your slot so the cheese is still falling when you arrive.')),
        h('div', { className: 'order-grid' },
          h(Reveal, { className: 'summary' },
            h('h3', null, 'Your order'),
            h('div', { id: 'summaryLines' },
              h('div', { className: 'sum-line' },
                h('div', null,
                  h('b', null, qty + ' × ' + v.name),
                  h('div', { className: 'd' }, describeStack())),
                h('span', { className: 'amt' }, money(stackTotal))),
              Object.keys(sides).filter(function (k) { return sides[k] > 0; }).map(function (k) {
                return h('div', { key: k, className: 'sum-line' },
                  h('div', null, h('b', null, sides[k] + ' × ' + SIDES[k].name)),
                  h('span', { className: 'amt' }, money(sides[k] * SIDES[k].price)));
              })),
            h('div', { className: 'sum-total' },
              h('span', {
                  style: {
                    fontWeight: 700, letterSpacing: '.14em', textTransform: 'uppercase',
                    fontSize: '12px', color: 'var(--cream-faint)'
                  }
                }, 'Total at counter'),
              h('span', { className: 't', id: 'summaryTotal' }, money(grand)))),
          h(Reveal, null,
            h('form', {
                id: 'orderForm', noValidate: true, onSubmit: submitOrder,
                style: success ? { display: 'none' } : undefined
              },
              h('div', { className: 'field' },
                h('label', { htmlFor: 'custName' }, 'Your name'),
                h('input', {
                  id: 'custName', type: 'text', placeholder: 'e.g. Raghib',
                  autoComplete: 'name', ref: nameInputRef, value: custName,
                  className: nameErr ? 'err' : undefined,
                  onChange: function (e) { setCustName(e.target.value); setNameErr(false); }
                })),
              h('div', { className: 'field' },
                h('label', null, 'Pickup slot'),
                h('div', { className: 'slots', id: 'slotBox' },
                  slots.map(function (lbl) {
                    return h('button', {
                        key: lbl, type: 'button',
                        className: 'slot' + (slot === lbl ? ' on' : ''),
                        onClick: function () { setSlot(lbl); }
                      }, lbl);
                  }))),
              h('div', { className: 'field' },
                h('label', { htmlFor: 'custNote' }, 'Note for the grill (optional)'),
                h('input', {
                  id: 'custNote', type: 'text',
                  placeholder: 'Extra napkins, please. Cheese is a contact sport.',
                  value: custNote,
                  onChange: function (e) { setCustNote(e.target.value); }
                })),
              h('button', {
                  className: 'btn', type: 'submit',
                  style: { width: '100%', justifyContent: 'center', padding: '17px' }
                }, 'Confirm pickup order'),
              h('p', {
                  style: {
                    color: 'var(--cream-faint)', fontSize: '12.5px',
                    textAlign: 'center', margin: '14px 0 0'
                  }
                }, 'Pay at the counter · Ready in your slot · No account needed')),
            h('div', {
                className: 'success' + (success ? ' show' : ''), id: 'orderSuccess',
                style: { position: 'relative' }
              },
              h('div', { className: 'ring' },
                h('svg', {
                    width: 34, height: 34, viewBox: '0 0 24 24', fill: 'none',
                    stroke: 'currentColor', strokeWidth: 2.6,
                    strokeLinecap: 'round', strokeLinejoin: 'round'
                  }, h('path', { d: 'M20 6L9 17l-5-5' }))),
              h('h3', null, 'Stack confirmed'),
              h('p', { id: 'successText' },
                success ? [
                  h('b', { key: 'n', style: { color: 'var(--cream)' } }, success.name),
                  ', your ' + success.desc + ' will be dropped fresh for ',
                  h('b', { key: 's', style: { color: 'var(--cream)' } }, success.slot),
                  '. Total at the counter: ',
                  h('b', { key: 't', style: { color: 'var(--cream)' } }, money(success.total)),
                  '.'
                ] : null),
              h('span', { className: 'ref-code', id: 'refCode' }, success ? success.ref : 'STACK-0000'),
              h('p', { style: { marginTop: '16px', fontSize: '13px' } },
                'Show this code at the counter. We will call your name when the cheese lands.'),
              h('button', {
                  className: 'btn ghost', id: 'orderAgain', style: { marginTop: '8px' },
                  onClick: function () { setSuccess(null); scrollToId('builder'); }
                }, 'Build another stack'),
              h(Burst, {
                burstKey: orderBurst, x: '50%', y: '60px',
                count: 24, spread: [80, 200], lift: 170, gravity: 500, life: 1.2
              })))))),

    /* footer */
    h('footer', null,
      h('div', { className: 'wrap foot-grid' },
        h('div', null,
          h('div', { className: 'big' }, 'STACK', h('span', { className: 'acc' }, "'D")),
          h('p', {
              style: {
                color: 'var(--cream-faint)', maxWidth: '340px',
                lineHeight: 1.6, fontSize: '14px'
              }
            }, 'Seven layers, dropped together since 2026. Come hungry, leave stacked.')),
        h('div', { className: 'foot-meta' },
          h('b', null, 'Find us'), h('br'),
          '418 Ember Street, Austin, TX', h('br'),
          'Open daily 11:00 — 23:00'),
        h('div', { className: 'foot-meta' },
          h('b', null, 'Talk to us'), h('br'),
          'hello@stackd.example', h('br'),
          '(512) 555-0184'))),

    h('div', {
      className: 'toast' + (toastBox.show ? ' show' : ''), id: 'toast', role: 'status'
    }, toastBox.msg)
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(h(App));
}
