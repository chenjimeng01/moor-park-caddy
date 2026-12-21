/* Moor Park · High Course — Virtual Caddy */
(() => {
  'use strict';

  /* ---------- state ---------- */
  const KEY = 'moorpark.caddy.v1';
  const defaults = () => ({
    tab: 'caddy', hole: 0, tee: 'yellow', hcp: 18, name: '',
    bag: [...DEFAULT_BAG], carry: {}, scores: {},
    wind: 0, windDir: 'into', windFrom: null, ground: 'normal', temp: 15, rain: false,
    wx: null, wxMode: 'live', groundBy: 0, greens: {}, pins: {}, open: {}, comp: false, welcomed: false,
  });
  let S = defaults();
  try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* first visit */ }
  if (!YARDS[S.tee]) S.tee = 'yellow';
  S.bag = S.bag.filter(id => CLUBS.some(c => c.id === id));
  S.hole = Math.max(0, Math.min(17, S.hole | 0));
  if (!(S.ground in { muddy: 1, soft: 1, normal: 1, firm: 1, tight: 1 })) S.ground = 'normal';
  S.temp = Number.isFinite(+S.temp) ? +S.temp : 15;
  S.greens = S.greens || {};
  S.pins = S.pins || {};
  S.open = S.open || {};
  if (S.wxMode !== 'hand') S.wxMode = 'live';
  if (S.lang !== 'zh' && S.lang !== 'en') S.lang = /^zh/i.test(navigator.language || '') ? 'zh' : 'en';

  /* ---------- language ---------- */
  /* every piece of wording is written once in English and once in Chinese */
  const L = (en, zh) => (S.lang === 'zh' ? zh : en);
  const TEE_ZH = { blue: '蓝T', white: '白T', yellow: '黄T', red: '红T' };
  const tn = t => L(t.name, TEE_ZH[t.id]);
  const GROUP_ZH = { Driver: '一号木', Woods: '球道木', Hybrids: '混合杆', Irons: '铁杆', Wedges: '挖起杆' };
  function cn(c) {
    if (S.lang !== 'zh') return c.name;
    const n = parseInt(c.id, 10);
    return c.id === 'd' ? '一号木' : c.id === 'pw' ? '劈起杆' : c.group === 'Woods' ? `${n}号木` : c.group === 'Hybrids' ? `${n}号混合杆`
      : c.group === 'Irons' ? `${n}号铁` : `${n}°挖起杆`;
  }
  const GROUND_ZH = { muddy: '泥泞', soft: '松软', normal: '正常', firm: '偏硬', tight: '干硬' };
  const holeText = i => (S.lang === 'zh' && typeof HOLES_ZH !== 'undefined' && HOLES_ZH[i]) || HOLES[i];
  if (typeof GREENS !== 'undefined') S.greens = {};

  /* per-shot inputs, reset on each hole */
  let shot = { dist: 150, lie: 'fairway', slope: 0, step: 0, touched: false };

  let storageOk = true, savedAt = 0;
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(S)); storageOk = localStorage.getItem(KEY) != null; }
    catch { storageOk = false; }
  };

  /* ---------- course helpers ---------- */
  const tee = () => TEES.find(t => t.id === S.tee);
  const par = i => PARS[tee().card][i];
  const si = i => STROKE_INDEX[tee().card][i];
  const yards = i => YARDS[S.tee][i];
  const shotsOn = i => Math.floor(S.hcp / 18) + (si(i) <= S.hcp % 18 ? 1 : 0);
  const points = i => S.scores[i] ? Math.max(0, 2 + par(i) + shotsOn(i) - S.scores[i]) : 0;

  /* flag colour shows where the pin is: red front, yellow middle, blue back */
  const PINS = { red: { name: 'Red', zh: '红旗', where: 'front', wzh: '前', off: -10, colour: '#b8433f' },
    yellow: { name: 'Yellow', zh: '黄旗', where: 'middle', wzh: '中', off: 0, colour: '#e3b62f' },
    blue: { name: 'Blue', zh: '蓝旗', where: 'back', wzh: '后', off: 10, colour: '#2f5d9b' } };
  const pin = () => PINS[S.pins[S.hole]] || PINS.yellow;
  /* a third of the green's mapped depth short or long of the middle; 10 yd if unmapped */
  const mapped = () => (typeof GREENS !== 'undefined' && GREENS[S.hole]) || null;
  const pinOff = () => Math.sign(pin().off) * (mapped() ? Math.round(mapped().depth / 3) : 10);
  const toPin = centre => Math.max(3, centre + pinOff());

  /* ---------- clubs ---------- */
  const estCarry = c => Math.round(c.carry * (1 + (12 - Math.min(S.hcp, 42)) / 12 * (0.082 - 0.047 * c.m / 12)));
  const carryOf = c => Number(S.carry[c.id]) || estCarry(c);
  const bag = () => CLUBS.filter(c => S.bag.includes(c.id))
    .map(c => ({ ...c, yd: carryOf(c) })).sort((a, b) => b.yd - a.yd);
  const ROLL = { Driver: 0.07, Woods: 0.05, Hybrids: 0.04, Irons: 0.03, Wedges: 0 };
  /* how much the ball runs on landing, and how much it releases on the green */
  const GROUND = { muddy: 0, soft: 0.4, normal: 1, firm: 1.7, tight: 2.4 };
  const RELEASE = { muddy: 1.02, soft: 1, normal: 1, firm: 0.98, tight: 0.96 };
  const GROUND_TIP = {
    muddy: 'Muddy: no run at all, so carry it the whole way. Use preferred lies and clean the ball where the rules of the day allow.',
    soft: 'Soft: the ball stops close to its pitch mark, so fly it to the flag.',
    firm: 'Firm: expect a bounce forward, so land it short of the flag.',
    tight: 'Tight, hard turf: the ball releases a long way, so land it well short. Around the green a bump and run is safer than a lofted pitch.',
  };
  const GROUND_TIP_ZH = {
    muddy: '泥泞：落地完全不滚，要全程飞到位。当天规则允许时，可改善球位并擦球。',
    soft: '松软：球基本停在落点附近，直接飞到旗杆。',
    firm: '偏硬：落地会向前弹跳，落点要放在旗杆前面。',
    tight: '干硬：球会滚很远，落点要明显放短。果岭周边用低滚球比高抛球更稳妥。',
  };
  const groundTip = () => L(GROUND_TIP[S.ground], GROUND_TIP_ZH[S.ground]);
  const total = c => Math.round(c.yd * (1 + ROLL[c.group] * GROUND[S.ground] * (S.rain ? 0.5 : 1)));

  /* ---------- playing conditions ---------- */
  const LIE = { tee: 1, fairway: 1, rough: 1.05, deep: 1.15, bunker: 1.1 };
  /* wind split into head (+ = against) and cross (+ = from the right) parts.
     With GPS and a compass wind the split follows the line to the green. */
  function windParts() {
    if (!S.wind) return { head: 0, cross: 0, auto: false };
    let b = bearingToGreen(), src = 'gps';
    if (b == null) { const g = geo(); b = g ? g.bearing : null; src = 'map'; }
    if (S.windFrom != null && b != null) {
      const r = (S.windFrom - b) * Math.PI / 180;
      return { head: S.wind * Math.cos(r), cross: S.wind * Math.sin(r), auto: true, src };
    }
    return { head: S.windDir === 'into' ? S.wind : S.windDir === 'down' ? -S.wind : 0,
      cross: S.windDir === 'r2l' ? S.wind : S.windDir === 'l2r' ? -S.wind : 0, auto: false };
  }
  function windFactor() {
    const w = windParts();
    return 1 + (w.head > 0 ? 0.01 : 0.005) * w.head + 0.002 * Math.abs(w.cross);
  }
  /* Club distances are "stock" numbers: a calm, dry day at STOCK_TEMP on level,
     normal ground. Everything below is an adjustment away from that day. */
  const STOCK_TEMP = 22;
  /* about 1% of distance for every 5°C away from the stock day */
  const tempFactor = () => 1 + Math.max(-0.03, Math.min(0.06, (STOCK_TEMP - S.temp) * 0.002));
  const airFactor = () => windFactor() * tempFactor() * (S.rain ? 1.02 : 1);
  /* how far a shot of `dist` yards into the green effectively plays */
  const playsLike = (dist, lie, slope) =>
    dist * airFactor() * (1 + 0.04 * slope) * LIE[lie] * RELEASE[S.ground];
  /* the same sum as playsLike, itemised in whole yards so the rows add up to
     the plays-like number exactly */
  const SLOPE_NAME = { '-2': 'Steeply downhill', '-1': 'Downhill', 1: 'Uphill', 2: 'Steeply uphill' };
  const LIE_NAME = { rough: 'Rough', deep: 'Deep rough', bunker: 'Sand' };
  const RELEASE_NAME = { muddy: 'Muddy, no release on the green', firm: 'Firm, releases on landing', tight: 'Tight, releases a long way' };
  const SLOPE_ZH = { '-2': '大下坡', '-1': '下坡', 1: '上坡', 2: '大上坡' };
  const LIE_ZH = { rough: '长草', deep: '深长草', bunker: '沙坑' };
  const RELEASE_ZH = { muddy: '泥泞，果岭上不滚', firm: '偏硬，落地前滚', tight: '干硬，落地滚很远' };
  function ledger(dist, lie, slope) {
    const parts = [
      [S.wind ? L(`Wind ${S.wind} mph, ${windWords()}`, `风 ${S.wind} mph，${windWords()}`) : '', windFactor()],
      [L(`${S.temp}°C, ${S.temp < STOCK_TEMP ? 'colder' : 'warmer'} than stock`, `${S.temp}°C，比标准日${S.temp < STOCK_TEMP ? '冷' : '暖'}`), tempFactor()],
      [L('Raining', '下雨'), S.rain ? 1.02 : 1],
      [L(SLOPE_NAME[slope], SLOPE_ZH[slope]) || '', 1 + 0.04 * slope],
      [L(LIE_NAME[lie], LIE_ZH[lie]) || '', LIE[lie]],
      [L(RELEASE_NAME[S.ground], RELEASE_ZH[S.ground]) || '', RELEASE[S.ground]],
    ];
    let run = dist;
    const rows = parts.filter(p => p[1] !== 1).map(([label, f]) => { const x = run * (f - 1); run *= f; return { label, x, yd: Math.round(x) }; });
    const plays = Math.round(run), gap = plays - dist - rows.reduce((s, r) => s + r.yd, 0);
    if (gap && rows.length) rows.reduce((m, r) => Math.abs(r.x) > Math.abs(m.x) ? r : m).yd += gap;
    return { plays, rows: rows.filter(r => r.yd) };
  }
  function aim(dist) {
    const c = windParts().cross, off = Math.round(dist * Math.abs(c) * 0.005);
    return off >= 2 ? L(`Aim ${off} yd ${c > 0 ? 'right' : 'left'}`, `瞄${c > 0 ? '右' : '左'} ${off} 码`) : '';
  }
  function windWords() {
    const w = windParts();
    const a = Math.abs(w.head) >= 2 ? (w.head > 0 ? L('into you', '逆风') : L('behind you', '顺风')) : '';
    const c = Math.abs(w.cross) >= 2 ? (w.cross > 0 ? L('from the right', '右侧风') : L('from the left', '左侧风')) : '';
    return [a, c].filter(Boolean).join(L(' and ', '、')) || L('light', '微风');
  }

  /* ---------- GPS ---------- */
  let gps = { on: false, pos: null, acc: null, err: '', mark: null, watch: null };
  const YD = 1.09361;
  function metres(a, b) {
    const R = 6371000, p = Math.PI / 180, dLat = (b[0] - a[0]) * p, dLon = (b[1] - a[1]) * p;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * p) * Math.cos(b[0] * p) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  const yardsBetween = (a, b) => Math.round(metres(a, b) * YD);
  const green = () => S.greens[S.hole] || (mapped() && mapped().c) || null;
  const toGreen = () => gps.on && gps.pos && green() ? yardsBetween(gps.pos, green()) : null;
  function bearingToGreen() {
    if (!gps.on || !gps.pos || !green()) return null;
    const p = Math.PI / 180, [la1, lo1] = gps.pos, [la2, lo2] = green();
    const y = Math.sin((lo2 - lo1) * p) * Math.cos(la2 * p);
    const x = Math.cos(la1 * p) * Math.sin(la2 * p) - Math.sin(la1 * p) * Math.cos(la2 * p) * Math.cos((lo2 - lo1) * p);
    return (Math.atan2(y, x) / p + 360) % 360;
  }

  /* no driver off the deck, no woods from sand, nothing long from deep rough */
  const usable = (clubs, lie) => clubs.filter(c => (lie === 'tee' || c.group !== 'Driver')
    && (lie !== 'bunker' || c.group !== 'Woods') && (lie !== 'deep' || c.group === 'Wedges' || c.m >= 5));
  /* pick a club for an effective carry of `need` yards */
  function recommend(need, lie) {
    const clubs = usable(bag(), lie);
    if (!clubs.length) return null;
    const longest = clubs[0], shortest = clubs[clubs.length - 1];
    if (lie === 'bunker' && need <= 40) {
      const sand = clubs.filter(c => c.group === 'Wedges').sort((a, b) => Math.abs(a.yd - 80) - Math.abs(b.yd - 80))[0] || shortest;
      return { club: sand, how: L('Splash shot', '沙坑爆炸球'), detail: L('Open the face and take the sand an inch behind the ball.', '打开杆面，从球后约一英寸处入沙。') };
    }
    if (need > longest.yd + 8) {
      return { club: longest, out: true, how: L('Out of reach', '够不到'), short: Math.round(need - longest.yd),
        detail: lie === 'deep' ? L('Take your medicine: advance it to the fairway and play from there.', '别硬来：先把球打回球道，再从那里进攻。')
          : L(`Your longest club from here leaves about ${Math.round(need - longest.yd)} yd.`, `这里用最长的杆之后，大约还剩 ${Math.round(need - longest.yd)} 码。`) };
    }
    if (need < shortest.yd - 4) {
      if (need < 30) return { club: shortest, how: L('Chip or pitch', '切杆或劈起'), detail: L('Inside 30 yards: pick the landing spot, and run it if there is green to work with.', '30 码以内：先选好落点，果岭空间够就让球滚过去。') };
      const pct = Math.round(need / shortest.yd * 20) * 5;
      return { club: shortest, how: L(`About ${pct}% swing`, `约 ${pct}% 力度`), detail: L('A partial wedge. Shorten the backswing and keep the tempo.', '半挥挖起杆。缩短上杆幅度，保持节奏。') };
    }
    /* smallest club that covers the number */
    let pick = longest;
    for (const c of clubs) if (c.yd >= need - 2) pick = c;
    const idx = clubs.indexOf(pick), spare = pick.yd - need;
    const shorter = clubs[idx + 1], longer = clubs[idx - 1];
    let how = L('Full swing', '全挥杆'), detail = '';
    if (spare < -2) { how = L('Hit it hard', '全力击球'); detail = L('It is all of your longest club from here.', '这里需要你最长的杆全力打。'); }
    else if (spare > 7) { how = L('Smooth swing', '轻松挥杆'); if (shorter) detail = L(`Or a hard ${shorter.name} (${shorter.yd}).`, `或者全力打${cn(shorter)}（${shorter.yd}）。`); }
    else if (spare < 3 && longer) detail = L(`Between clubs? A smooth ${longer.name} (${longer.yd}) takes short out of play.`, `两支杆之间？轻松打${cn(longer)}（${longer.yd}），可以避免打短。`);
    return { club: pick, how, detail };
  }

  /* ---------- hole plan ---------- */
  /* The shots from Y yards out to the hole, starting from the given lie. From the
     tee that is the whole game plan; from anywhere else it is what is left of it. */
  function route(i, Y, lie, slope0) {
    const all = bag(), h = HOLES[i];
    if (!all.length) return null;
    const steps = [], wf = airFactor();
    const fairway = usable(all, 'fairway');
    const wedge = [...fairway].sort((a, b) => Math.abs(a.yd - 100) - Math.abs(b.yd - 100))[0];
    const leave = wedge ? wedge.yd : 100;
    let left = Y;

    /* a tee shot for position or length, unless the green is in reach from the tee */
    if (lie === 'tee' && par(i) !== 3 && playsLike(toPin(Y), 'tee', slope0) > all[0].yd + 8) {
      const driver = all.find(c => c.group === 'Driver');
      const teeClub = h.position && fairway.length ? fairway[0] : (driver || all[0]);
      const full = Math.round(total(teeClub) / wf), d = Math.min(full, left);
      left -= d;
      steps.push({ label: L('Tee shot', '开球'), club: teeClub, lie: 'tee', dist: d, full, left, how: h.position ? L('For position', '以落点为主') : '' });
    }
    let guard = 0;
    for (;;) {
      const at = steps.length ? 'fairway' : lie, cl = usable(all, at), slope = steps.length ? (h.slope || 0) : slope0;
      if (at === 'tee' || !cl.length || guard++ >= 4) break;
      const reach = cl[0].yd / (wf * (1 + 0.04 * slope) * RELEASE[S.ground] * LIE[at]);
      if (left <= reach + 8) break;
      const goes = c => total(c) / (wf * LIE[at]);
      const want = left - leave, far = Math.round(goes(cl[0]));
      let club = cl[0], go = far;
      if (want < far) {
        club = cl[cl.length - 1];
        for (const c of cl) if (goes(c) >= want - 3) club = c;
        go = Math.min(Math.round(goes(club)), Math.round(want));
        if (want < 40) go = 0;
      }
      if (go <= 0) break;
      left -= go;
      steps.push({ label: L('Lay up', '过渡杆'), club, lie: at, dist: go, full: Math.round(goes(club)), left,
        how: wedge && left <= fairway[0].yd / (wf * (1 + 0.04 * (h.slope || 0)) * RELEASE[S.ground]) ? L(`Leaves a full ${wedge.name}`, `留一支全挥${cn(wedge)}`) : '' });
    }
    const at = steps.length ? 'fairway' : lie, slope = steps.length ? (h.slope || 0) : slope0;
    const need = playsLike(toPin(left), at, slope);
    const rec = recommend(need, at);
    steps.push({ label: left < 30 ? L('Pitch', '劈起') : at === 'tee' ? L('Tee shot', '开球') : L('Approach', '攻果岭'), rec, lie: at, slope, dist: toPin(left), centre: left, need, left: 0 });
    const twoShot = par(i) === 5 && lie === 'tee' && steps.length === 2 && rec && !rec.out;
    return { steps, on: steps.length, twoShot, leave, wedge };
  }
  const plan = i => route(i, yards(i), 'tee', HOLES[i].slope || 0);

  /* how far a club goes today against its stock carry, line by line */
  function clubLedger(c, lie) {
    const roll = 1 + ROLL[c.group] * GROUND[S.ground] * (S.rain ? 0.5 : 1);
    const parts = [
      [S.wind ? L(`Wind ${S.wind} mph, ${windWords()}`, `风 ${S.wind} mph，${windWords()}`) : '', 1 / windFactor()],
      [L(`${S.temp}°C, ${S.temp < STOCK_TEMP ? 'colder' : 'warmer'} than stock`, `${S.temp}°C，比标准日${S.temp < STOCK_TEMP ? '冷' : '暖'}`), 1 / tempFactor()],
      [L('Raining', '下雨'), S.rain ? 1 / 1.02 : 1],
      [L(LIE_NAME[lie], LIE_ZH[lie]) || '', 1 / LIE[lie]],
      [L(`Run on ${S.ground} ground`, `落地滚动（地面${GROUND_ZH[S.ground]}）`), roll],
    ];
    let run = c.yd;
    const rows = parts.filter(p => p[1] !== 1).map(([label, f]) => { const x = run * (f - 1); run *= f; return { label, x, yd: Math.round(x) }; });
    const goes = Math.round(total(c) / (airFactor() * LIE[lie])), gap = goes - c.yd - rows.reduce((s, r) => s + r.yd, 0);
    if (gap && rows.length) rows.reduce((m, r) => Math.abs(r.x) > Math.abs(m.x) ? r : m).yd += gap;
    return { goes, rows: rows.filter(r => r.yd) };
  }

  /* ---------- rendering ---------- */
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const seg = (act, value, options) => `<div class="seg" role="group">${options.map(([v, label, aria]) =>
    `<button data-act="${act}" data-v="${v}" aria-pressed="${String(v) === String(value)}"${aria ? ` aria-label="${aria}"` : ''}>${label}</button>`).join('')}</div>`;
  const rel = n => n === 0 ? 'E' : n > 0 ? '+' + n : '−' + Math.abs(n);

  function scoreName(i, strokes) {
    const d = strokes - par(i);
    if (strokes === 1) return L('Hole in one', '一杆进洞');
    return (S.lang === 'zh' ? { '-3': '信天翁', '-2': '老鹰', '-1': '小鸟', 0: '标准杆', 1: '柏忌', 2: '双柏忌', 3: '三柏忌' }
      : { '-3': 'Albatross', '-2': 'Eagle', '-1': 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Double bogey', 3: 'Triple bogey' })[d] || rel(d);
  }

  function totals(range) {
    const t = { gross: 0, net: 0, pts: 0, par: 0, played: 0, yards: 0, cardPar: 0, shots: 0 };
    for (const i of range) {
      t.yards += yards(i); t.cardPar += par(i); t.shots += shotsOn(i);
      if (S.scores[i]) { t.gross += S.scores[i]; t.net += S.scores[i] - shotsOn(i); t.pts += points(i); t.par += par(i); t.played++; }
    }
    return t;
  }
  const ALL = [...Array(18).keys()];

  /* A slim bar under the header that names the hole once the big hole panel has
     scrolled out of sight, so the hole on show is always visible. */
  let barShown = false;
  function holeBar() {
    if (S.tab !== 'caddy') return '';
    const i = S.hole, d = toGreen(), live = d != null && d <= 900;
    const dist = live ? L(`${d} yd to the middle`, `距果岭中心 ${d} 码`) : L(`${yards(i)} yd`, `${yards(i)} 码`);
    return `<div class="holebar${barShown ? ' show' : ''}" id="holebar">
      <button data-act="prev" aria-label="${L('Previous hole', '上一洞')}" ${i === 0 ? 'disabled' : ''}>‹</button>
      <button class="where" data-act="top" aria-label="${L(`Showing hole ${i + 1}. Back to the top.`, `当前第 ${i + 1} 洞。回到顶部。`)}">${L(`<b>Hole ${i + 1}</b> · Par ${par(i)} · ${dist}`, `<b>第 ${i + 1} 洞</b> · 标准杆 ${par(i)} · ${dist}`)}</button>
      <button data-act="next" aria-label="${L('Next hole', '下一洞')}" ${i === 17 ? 'disabled' : ''}>›</button>
    </div>`;
  }
  function syncBar() {
    const bar = $('#holebar'), hero = $('.hero'), top = $('.top');
    if (!bar || !hero || !top) { barShown = false; return; }
    barShown = hero.getBoundingClientRect().bottom < top.getBoundingClientRect().bottom + 4;
    bar.classList.toggle('show', barShown);
  }
  window.addEventListener('scroll', syncBar, { passive: true });

  function header() {
    const t = tee();
    return `<header class="top">
      <div class="brand">
        <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M13 35V6l15 6-15 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/><path d="M5 35c5-3 25-3 30 0" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>
        <div><strong>Moor Park</strong><span>${L('High Course · Virtual Caddy', 'High 球场 · 虚拟球童')}</span></div>
      </div>
      <div class="topright"><button class="langbtn" data-act="lang" lang="${L('zh', 'en')}" aria-label="${L('切换到中文', 'Switch to English')}">${L('中文', 'EN')}</button>
      <button class="teechip" data-act="tab" data-v="bag" aria-label="${L(`Playing from the ${t.name} tees, handicap ${S.hcp}. Change in Bag.`, `从${tn(t)}出发，差点 ${S.hcp}。可在“球包”中更改。`)}">
        <i style="background:${t.colour}"></i><span>${tn(t)} · ${S.hcp}</span>${S.comp ? `<b class="compchip">${L('Comp', '比赛')}</b>` : ''}
      </button></div>${holeBar()}
    </header>`;
  }

  /* The plan on show and the shot within it. The plan runs from where you are
     (shot.dist, shot.lie); shot.step picks one of its shots to look at. */
  function cur() {
    const rt = route(S.hole, shot.dist, shot.lie, shot.slope);
    if (!rt) return null;
    const k = Math.max(0, Math.min(shot.step || 0, rt.steps.length - 1)), s = rt.steps[k];
    return { rt, k, s, dist: k ? rt.steps[k - 1].left : shot.dist, lie: s.lie, slope: k ? (HOLES[S.hole].slope || 0) : shot.slope };
  }
  /* on the tee: a tee lie within 30 yd of the card yardage (GPS rarely matches it exactly) */
  const atTee = () => shot.lie === 'tee' && Math.abs(shot.dist - yards(S.hole)) <= 30;
  /* planning from a new spot: the plan restarts there */
  function rebase(dist, lie, slope) {
    shot.dist = Math.max(5, Math.min(MAXD, Math.round(dist))); shot.lie = lie; shot.slope = slope; shot.step = 0; shot.touched = true;
  }
  function goalText(i, p) {
    const sh = shotsOn(i), target = par(i) + sh, reg = p.on + 2;
    if (reg <= par(i)) return L(`On in ${p.on} and two putts is a ${scoreName(i, reg).toLowerCase()}${sh ? `, net ${scoreName(i, reg - sh).toLowerCase()}` : ''}.`,
      `${p.on} 杆上果岭加两推是${scoreName(i, reg)}${sh ? `，净杆${scoreName(i, reg - sh)}` : ''}。`);
    if (reg <= target) return L(`On in ${p.on} and two putts makes ${reg}, which is a net ${scoreName(i, reg - sh).toLowerCase()} with your ${sh === 1 ? 'shot' : sh + ' shots'}.`,
      `${p.on} 杆上果岭加两推共 ${reg} 杆，算上你的 ${sh} 杆让杆，净杆是${scoreName(i, reg - sh)}。`);
    return L(`This plays as a ${p.on}-shot hole for you. Two putts makes ${reg}; keep the big number off the card.`,
      `对你来说，这个洞要 ${p.on} 杆上果岭。加两推共 ${reg} 杆；别让大数字上记分卡。`);
  }
  /* the plan as a row of steps: tap one to see that shot */
  function planHead() {
    const c = cur();
    if (!c) return '';
    const tee = atTee(), p = c.rt;
    const steps = p.steps.map((s, k) => {
      const club = s.rec ? s.rec.club : s.club;
      return `<button data-act="step" data-v="${k}" aria-pressed="${k === c.k}"><small>${k + 1} · ${s.label}</small><strong>${club ? esc(cn(club)) : '—'}</strong><span>${s.dist} ${L('yd', '码')}</span></button>`;
    }).join('<i aria-hidden="true">›</i>');
    return `<div class="steps" role="group" aria-label="${L('Shots in the plan', '计划中的每一杆')}">${steps}</div>
      <p class="goal">${tee ? goalText(S.hole, p) : toGreen() != null && toGreen() <= 900 ? L('Planned from your GPS position.', '根据你的 GPS 位置计划。') : `${L('Planned from where you are.', '从你现在的位置重新计划。')} <button class="link inline" data-act="fromtee">${L('Back to the tee plan', '回到开球计划')}</button>`}</p>
      ${tee && p.twoShot ? `<p class="callout">${L(`In range in two. The safer play is a lay-up to ${p.leave} yd for a full ${esc(p.wedge.name)}.`, `两杆可以攻上果岭。更稳妥的打法是过渡到 ${p.leave} 码，留一支全挥${esc(cn(p.wedge))}。`)}</p>` : ''}`;
  }
  /* where the shot on show is played from, on the map */
  function shotOrigin(g, c) {
    if (c.k === 0) { const o = mapOrigin(g); if (o.gps || atTee()) return o; }
    return { pt: along(g.play, Math.max(0, (yards(S.hole) - c.dist) / YD)), gps: true };
  }
  /* what the caddy would say before this shot: the hole note, and the trouble in range */
  function caddySays(c) {
    const h = holeText(S.hole), g = geo(), out = [], last = !!c.s.rec;
    if (c.k === 0 && atTee()) out.push(h.tee);
    if (last) out.push(h.approach);
    if (g) {
      const hz = hazards(g, shotOrigin(g, c)), side = x => L(x === 'centre' ? 'in the middle' : x, HZ_ZH[x]);
      if (!last) {
        hz.filter(x => x.reach <= c.s.dist + 8 && x.carry >= c.s.dist - 8).slice(0, 2).forEach(x => out.push(
          `<b>${L(`In range: ${x.what.toLowerCase()} ${side(x.side)} at ${x.reach}–${x.carry} yd.`, `注意落点：${HZ_ZH[x.side]}侧${HZ_ZH[x.what]}，${x.reach}–${x.carry} 码。`)}</b>`));
      } else {
        const sides = ['left', 'centre', 'right'].filter(sd => hz.some(x => x.what === 'Greenside bunker' && x.side === sd));
        if (sides.length) out.push(`<b>${L(`Bunkers by the green: ${sides.map(side).join(', ')}.`, `果岭边沙坑：${sides.map(x => HZ_ZH[x]).join('、')}。`)}</b>`);
      }
    }
    return out.length ? `<div class="say">${out.map(x => `<p>${x}</p>`).join('')}</div>` : '';
  }

  function shotResult() {
    if (S.comp) {
      const d = toPin(shot.dist);
      return `<div class="rec comp"><div><small>${L(`${pin().name} flag · ${pin().where} pin`, `${pin().zh} · ${pin().wzh}旗位`)}</small><strong>${d} ${L('yd', '码')}</strong><span>${pinOff() ? L(`${Math.abs(pinOff())} yd ${pinOff() > 0 ? 'past' : 'short of'} the middle`, `比果岭中心${pinOff() > 0 ? '远' : '近'} ${Math.abs(pinOff())} 码`) : L('the middle of the green', '果岭中心')}</span></div></div>`;
    }
    const c = cur(), s = c && c.s;
    if (!s || (s.rec === null)) return `<p class="muted">${L('Add some clubs in Bag to get a recommendation.', '请先在“球包”里添加球杆，才能给出建议。')}</p>`;
    if (!s.rec) {
      /* a tee shot or lay-up: the green is not on from here */
      const lg = clubLedger(s.club, s.lie), a = aim(s.dist), eased = s.dist < lg.goes - 5;
      return `${caddySays(c)}<div class="rec">
        <div><small>${[s.label, s.how].filter(Boolean).join(' · ')}</small><strong>${esc(cn(s.club))}</strong><span>${L(`stock ${s.club.yd} yd`, `标准 ${s.club.yd} 码`)}</span></div>
        <div class="plays"><small>${L('Leaves', '剩余')}</small><strong>${s.left}</strong><span>${L('yd to the middle', '码到果岭中心')}</span></div>
      </div>
      <ul class="why" aria-label="${L('How today changes this club from your stock number', '今天的条件对这支杆标准距离的影响')}">
        <li><span>${L(`${esc(s.club.name)}, stock carry`, `${esc(cn(s.club))}，标准落点`)}</span><b>${s.club.yd}</b></li>
        ${lg.rows.map(x => `<li class="${x.yd < 0 ? 'up' : 'down'}"><span>${x.label}</span><b>${x.yd > 0 ? '+' : '−'}${Math.abs(x.yd)}</b></li>`).join('')}
        <li class="sum"><span>${L('Goes about, today', '今天大约打')}</span><b>${lg.goes}</b></li>
      </ul>
      ${eased ? `<p class="detail">${L(`Play it ${s.dist} yd, short of a full one, to leave your number.`, `收着打 ${s.dist} 码，不用全挥，留下顺手的距离。`)}</p>` : ''}
      ${a ? `<p class="aim">${L(`${a} for the crosswind`, `${a}，修正侧风`)}</p>` : ''}
      ${groundTip() && s.lie !== 'tee' ? `<p class="detail">${groundTip()}</p>` : ''}
      <button class="mini next" data-act="nextshot">${L(`Next shot: ${s.left} yd left →`, `下一杆：还剩 ${s.left} 码 →`)}</button>`;
    }
    const d = toPin(c.dist), r = s.rec;
    const lg = ledger(d, c.lie, c.slope), plays = lg.plays, diff = plays - d, a = aim(d);
    return `${caddySays(c)}<div class="rec">
      <div><small>${r.how}</small><strong>${esc(cn(r.club))}</strong><span>${L(`stock ${r.club.yd} yd`, `标准 ${r.club.yd} 码`)}</span></div>
      <div class="plays"><small>${L('Plays like', '等效距离')}</small><strong>${plays}</strong><span>${diff ? L((diff > 0 ? '+' : '−') + Math.abs(diff) + ' yd today', '今天 ' + (diff > 0 ? '+' : '−') + Math.abs(diff) + ' 码') : L('true yardage', '实际码数')}</span></div>
    </div>
    <ul class="why" aria-label="${L('How today changes this shot from your stock numbers', '今天的条件对这一杆标准距离的影响')}">
      <li><span><i style="background:${pin().colour}"></i>${L(`${pin().name} flag, ${pin().where} pin`, `${pin().zh}，${pin().wzh}旗位`)}${pinOff() ? ` (${pinOff() > 0 ? '+' : '−'}${Math.abs(pinOff())})` : ''}</span><b>${d}</b></li>
      ${lg.rows.map(x => `<li class="${x.yd > 0 ? 'up' : 'down'}"><span>${x.label}</span><b>${x.yd > 0 ? '+' : '−'}${Math.abs(x.yd)}</b></li>`).join('')}
      ${lg.rows.length ? '' : `<li class="flat"><span>${L('Stock conditions: nothing to add or take off', '标准条件：无需加减')}</span></li>`}
    </ul>
    ${a ? `<p class="aim">${L(`${a} for the crosswind`, `${a}，修正侧风`)}</p>` : ''}
    ${r.detail ? `<p class="detail">${esc(r.detail)}</p>` : ''}
    ${groundTip() && c.lie !== 'tee' ? `<p class="detail">${groundTip()}</p>` : ''}`;
  }

  const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const COMPASS_ZH = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
  const compass = d => L(COMPASS, COMPASS_ZH)[Math.round(d / 45) % 8];
  const wxAge = () => S.wx && S.wx.at ? Math.round((Date.now() - S.wx.at) / 60000) : null;
  function condCard() {
    const w = windParts(), x = S.wx, live = S.wxMode === 'live', age = wxAge();
    let dir = '';
    if (S.wind && w.auto) dir = `<p class="muted auto">${L(`${compass(S.windFrom)} wind: ${windWords()} on this hole (worked out from ${w.src === 'gps' ? 'your GPS position' : 'the hole map'}).`, `${compass(S.windFrom)}风：本洞为${windWords()}（根据${w.src === 'gps' ? '你的 GPS 位置' : '球洞地图'}推算）。`)} <button class="link" data-act="windhand">${L('Set it by hand', '手动设置')}</button></p>`;
    else if (S.wind) dir = `<div class="row"><label>${L('Direction', '风向')}</label>${seg('windDir', S.windDir, [['into', L('Into', '逆风')], ['down', L('Behind', '顺风')], ['l2r', L('L → R', '左→右'), L('Left to right', '从左向右')], ['r2l', L('R → L', '右→左'), L('Right to left', '从右向左')]])}</div>`;
    const af = airFactor(), clubs = bag();
    const today = clubs.some(c => Math.round(c.yd / af) !== c.yd) ? `<h3>${L('Your clubs on this hole today', '本洞今天各杆距离')}</h3>
      <ul class="today">${clubs.map(c => { const t = Math.round(c.yd / af); return `<li><span>${esc(c.short)}</span><b>${t}</b><s>${c.yd}</s></li>`; }).join('')}</ul>
      <p class="muted auto">${L('Carry in today’s air, with your stock number struck through. Slope and lie come on top.', '今天空气条件下的落点距离，划线数字是你的标准距离。坡度和球位另计。')}</p>` : '';
    return `<section class="card cond">
      <h2>${L('Conditions', '场地条件')}</h2>
      <div class="row"><label>${L('Weather', '天气')}</label>${seg('wxmode', S.wxMode, [['live', L('Live', '实时')], ['hand', L('By hand', '手动')]])}</div>
      ${wxErr ? `<p class="callout" role="alert">${wxErr}</p>` : ''}
      ${x ? `<p class="wx">${L(`${x.temp}°C · ${x.wind} mph from the ${compass(x.from)}${x.gust > x.wind + 4 ? `, gusting ${x.gust}` : ''} · ${x.rain3} mm of rain in 3 days`, `${x.temp}°C · ${compass(x.from)}风 ${x.wind} mph${x.gust > x.wind + 4 ? `，阵风 ${x.gust}` : ''} · 近三天降雨 ${x.rain3} 毫米`)}
        <span>${wxBusy ? L('Updating…', '更新中…') : L(`Moor Park at ${x.time}${age != null && age >= 60 ? `, ${Math.round(age / 60)} h old` : ''}`, `Moor Park ${x.time}${age != null && age >= 60 ? `，${Math.round(age / 60)} 小时前` : ''}`)}${wxBusy ? '' : ` · <button class="link" data-act="weather">${L('Refresh', '刷新')}</button>`}</span></p>`
        : `<p class="muted auto">${wxBusy ? L('Fetching the weather at Moor Park…', '正在获取 Moor Park 的天气…') : live ? L('No live weather yet.', '暂无实时天气。') : L('Set today’s conditions below.', '请在下方设置今天的条件。')}${!wxBusy && live ? ` <button class="link" data-act="weather">${L('Try again', '重试')}</button>` : ''}</p>`}
      <div class="row"><label id="lw">${L('Wind', '风速')}</label>
        <div class="stepper" role="group" aria-labelledby="lw"><button data-act="wind" data-v="-2" aria-label="${L('Less wind', '减小风速')}">−</button><output>${S.wind ? S.wind + ' mph' : L('Calm', '无风')}</output><button data-act="wind" data-v="2" aria-label="${L('More wind', '增大风速')}">+</button></div></div>
      ${dir}
      <div class="row"><label id="lt">${L('Temperature', '气温')}</label>
        <div class="stepper" role="group" aria-labelledby="lt"><button data-act="temp" data-v="-1" aria-label="${L('Colder', '更冷')}">−</button><output>${S.temp}°C</output><button data-act="temp" data-v="1" aria-label="${L('Warmer', '更暖')}">+</button></div></div>
      <div class="row"><label>${L('Rain', '降雨')}</label>${seg('rain', S.rain, [['false', L('Dry', '无雨')], ['true', L('Raining', '下雨')]])}</div>
      <div class="row stack"><label>${L('Ground', '地面')}</label>${seg('ground', S.ground, [['muddy', L('Muddy', '泥泞')], ['soft', L('Soft', '松软')], ['normal', L('Normal', '正常')], ['firm', L('Firm', '偏硬')], ['tight', L('Tight', '干硬')]])}</div>
      <p class="muted auto">${condSummary()}</p>
      ${today}
    </section>`;
  }
  const pctWords = f => { const n = Math.round((f - 1) * 100); return n ? `${Math.abs(n)}% ${n > 0 ? 'longer' : 'shorter'}` : ''; };
  function condSummary() {
    const roll = GROUND[S.ground] * (S.rain ? 0.5 : 1), p = pctWords(airFactor()), n = Math.round((airFactor() - 1) * 100);
    const k = roll === 0 ? 0 : roll < 0.7 ? 1 : roll <= 1 ? 2 : roll < 2 ? 3 : 4;
    return L(`Against a calm, dry ${STOCK_TEMP}°C day, shots on this hole play ${p || 'the same'} through the air. Run after landing: ${['none', 'very little', 'normal', 'more than usual', 'a lot'][k]}.`,
      `与无风、干燥、${STOCK_TEMP}°C 的标准日相比，本洞空中距离${n > 0 ? `要多打约 ${n}%` : n < 0 ? `可少打约 ${-n}%` : '不变'}。落地滚动：${['没有', '很少', '正常', '偏多', '很多'][k]}。`);
  }
  function gpsBox() {
    const insecure = !window.isSecureContext || !navigator.geolocation;
    if (!gps.on) return `<div class="gps"><button class="btn ghost wide" data-act="gps">${L('Use GPS for live yardage', '开启 GPS 实时码数')}</button>
      ${gps.err ? `<p class="callout" role="alert">${gps.err}</p>` : insecure ? `<p class="muted">${L('GPS only works when the site is opened over https.', 'GPS 只有在通过 https 打开网站时才能使用。')}</p>` : ''}</div>`;
    const d = toGreen(), g = green();
    const from = gps.mark && gps.pos ? yardsBetween(gps.mark, gps.pos) : null;
    let main;
    if (!gps.pos) main = `<p class="muted">${L('Finding your position… this is quicker out in the open.', '正在定位…在空旷处会更快。')}</p>`;
    else if (d != null && d > 900) main = `<p class="muted">${L(`You are ${d > 3000 ? (d / 1760).toFixed(1) + ' miles' : d + ' yd'} from hole ${S.hole + 1}’s green. Live yardage starts when you are on the hole.`, `你距第 ${S.hole + 1} 洞果岭 ${d > 3000 ? (d / 1760).toFixed(1) + ' 英里' : d + ' 码'}。到了这个洞才会显示实时码数。`)}</p>`;
    else if (d != null) {
      const m = !S.greens[S.hole] && mapped();
      main = `<div class="live"><small>${L('Middle of green · live', '果岭中心 · 实时')}</small><strong>${d}</strong><span>${L('yd', '码')}${gps.acc ? ` · GPS ±${Math.round(gps.acc * YD)} ${L('yd', '码')}` : ''}</span>
        ${m ? `<p class="fcb"><span>${L('Front', '前沿')} <b>${yardsBetween(gps.pos, m.f)}</b></span><span>${L('Back', '后沿')} <b>${yardsBetween(gps.pos, m.b)}</b></span><span>${L(`Green is ${m.depth} yd deep`, `果岭纵深 ${m.depth} 码`)}</span></p>` : ''}</div>`;
    }
    else main = `<p class="muted">${L(`Hole ${S.hole + 1}’s green has not been marked yet. Stand in the middle of the green once and mark it; after that you get live yardage on this hole.`, `第 ${S.hole + 1} 洞的果岭还没有标记。站到果岭中心标记一次，之后这个洞就有实时码数。`)}</p>`;
    return `<div class="gps on">${main}
      <div class="gpsbtns">
        ${gps.pos && !mapped() ? `<button class="mini" data-act="markgreen">${g ? L('Re-mark green here', '在此重新标记果岭') : L('Mark green here', '在此标记果岭')}</button>` : ''}
        ${gps.pos ? `<button class="mini" data-act="markball">${gps.mark ? L('Clear shot measure', '清除击球测距') : L('Measure a shot', '测量击球距离')}</button>` : ''}
        <button class="mini" data-act="gps">${L('Turn GPS off', '关闭 GPS')}</button>
      </div>
      ${from != null ? `<p class="aim">${L(`${from} yd from where you hit`, `距击球点 ${from} 码`)}</p>` : ''}</div>`;
  }

  /* ---------- hole map ---------- */
  /* Screen space is metres, rotated so the hole plays up the page. */
  let geoCache = null;
  function geo() {
    const i = S.hole, key = i + S.tee;
    if (geoCache && geoCache.key === key) return geoCache;
    const hm = typeof HOLEMAPS !== 'undefined' && HOLEMAPS[i];
    if (!hm) return null;
    const o = hm.line[0], ky = 110540, kx = 111320 * Math.cos(o[0] * Math.PI / 180);
    const raw = p => [(p[1] - o[1]) * kx, (p[0] - o[0]) * ky];
    const a = raw(o), b = raw(hm.line[hm.line.length - 1]);
    const th = Math.atan2(b[0] - a[0], b[1] - a[1]), cos = Math.cos(th), sin = Math.sin(th);
    const toXY = p => { const [x, y] = raw(p); return [x * cos - y * sin, -(x * sin + y * cos)]; };
    const pts = hm.line.map(toXY);
    if (mapped()) pts[pts.length - 1] = toXY(mapped().c);
    /* the tee marker sits the card yardage back from the green along the centre line */
    let need = yards(i) / YD, k = pts.length - 1;
    const play = [pts[k]];
    while (k > 0 && need > 0) {
      const seg = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      if (seg >= need) { const t = need / seg; play.unshift([pts[k][0] + (pts[k - 1][0] - pts[k][0]) * t, pts[k][1] + (pts[k - 1][1] - pts[k][1]) * t]); need = 0; break; }
      need -= seg; play.unshift(pts[k - 1]); k--;
    }
    if (need > 0) {
      const dx = pts[0][0] - pts[1][0], dy = pts[0][1] - pts[1][1], n = Math.hypot(dx, dy);
      play.unshift([pts[0][0] + dx / n * need, pts[0][1] + dy / n * need]);
    }
    const xs = play.map(p => p[0]), ys = play.map(p => p[1]);
    let x0 = Math.min(...xs) - 45, x1 = Math.max(...xs) + 45;
    const y0 = Math.min(...ys) - 32, y1 = Math.max(...ys) + 22, h = y1 - y0;
    const minW = h / 1.75;
    if (x1 - x0 < minW) { const m = (minW - (x1 - x0)) / 2; x0 -= m; x1 += m; }
    geoCache = { key, hm, toXY, play, bearing: (th * 180 / Math.PI + 360) % 360, box: [x0, y0, x1 - x0, h], green: play[play.length - 1], tee: play[0] };
    return geoCache;
  }
  function along(play, d) {
    for (let k = 0; k < play.length - 1; k++) {
      const seg = Math.hypot(play[k + 1][0] - play[k][0], play[k + 1][1] - play[k][1]);
      if (d <= seg || k === play.length - 2) { const t = Math.min(1, d / seg); return [play[k][0] + (play[k + 1][0] - play[k][0]) * t, play[k][1] + (play[k + 1][1] - play[k][1]) * t]; }
      d -= seg;
    }
    return play[play.length - 1];
  }
  const yd = (a, b) => Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) * YD);
  let tgt = { key: '', pt: null, moved: false }, dragging = false;
  /* where you are playing from: your GPS position when you are on the hole, else the tee */
  function mapOrigin(g) {
    if (gps.on && gps.pos) {
      const p = g.toXY(gps.pos), [x, y, w, h] = g.box;
      if (p[0] > x - 30 && p[0] < x + w + 30 && p[1] > y - 30 && p[1] < y + h + 60) return { pt: p, gps: true };
    }
    return { pt: g.tee, gps: false };
  }
  function landings(g) {
    const c = cur(); if (!c) return [];
    const Y = yards(S.hole) / YD;
    return c.rt.steps.map(s => ({ pt: s.left ? along(g.play, Math.max(0, Y - s.left / YD)) : g.green, club: (s.rec ? s.rec.club : s.club) }));
  }
  function target(g) {
    const key = g.key;
    if (tgt.key !== key) tgt = { key, pt: null, moved: false };
    if (!tgt.moved) {
      /* in competition mode the ring must not start on a club-based landing spot */
      const l = S.comp ? [] : landings(g);
      const c = l.length ? cur() : null;
      tgt.pt = l.length ? (l[c ? c.k : 0] || l[0]).pt : par(S.hole) === 3 ? g.green : along(g.play, yards(S.hole) / YD * 0.55);
    }
    return tgt.pt;
  }
  /* the club whose usual distance best fits a shot of d yards to a spot on the hole */
  function clubTo(d, fromTee) {
    const clubs = bag().filter(c => fromTee || c.group !== 'Driver');
    if (!clubs.length) return null;
    const reach = c => total(c) / airFactor();
    let pick = clubs[0];
    for (const c of clubs) if (reach(c) >= d - 4) pick = c;
    return { club: pick, reach: Math.round(reach(pick)), short: d - reach(clubs[0]) > 8, partial: reach(pick) - d > 15 };
  }
  function mapReadout(g) {
    const o = mapOrigin(g), t = target(g), d1 = yd(o.pt, t), d2 = yd(t, g.green);
    const from = o.gps ? L('from you', '距你') : L('from the tee', '距发球台');
    let club = '';
    if (d2 <= 12) {
      const r = recommend(playsLike(toPin(d1), o.gps ? 'fairway' : 'tee', HOLES[S.hole].slope || 0), o.gps ? 'fairway' : 'tee');
      if (r) club = L(`<strong>${esc(r.club.name)}</strong> to the green · ${r.how.toLowerCase()}`, `<strong>${esc(cn(r.club))}</strong> 攻果岭 · ${r.how}`);
    } else {
      const c = clubTo(d1, !o.gps);
      if (c) club = c.short ? L(`Out of reach: your ${esc(c.club.name)} goes about ${c.reach} yd`, `够不到：你的${esc(cn(c.club))}大约打 ${c.reach} 码`)
        : c.partial ? L(`<strong>${esc(c.club.name)}</strong>, eased off (a full one goes ${c.reach} yd)`, `<strong>${esc(cn(c.club))}</strong>，收着打（全挥约 ${c.reach} 码）`)
        : L(`<strong>${esc(c.club.name)}</strong> · goes about ${c.reach} yd`, `<strong>${esc(cn(c.club))}</strong> · 大约 ${c.reach} 码`);
    }
    return `<p class="nums">${L(`<span><b>${d1}</b> yd ${from}</span><span><b>${d2}</b> yd left to the middle</span>`, `<span>${from} <b>${d1}</b> 码</span><span>到果岭中心还剩 <b>${d2}</b> 码</span>`)}</p>
      ${S.comp ? '' : `<p class="mapclub">${club}</p>`}
      ${d2 > 12 && d2 <= 300 ? `<button class="mini" data-act="usemap" data-v="${d2}">${L(`Plan from this spot: ${d2} yd left`, `从这里重新计划：还剩 ${d2} 码`)}</button>` : ''}`;
  }
  function overlay(g) {
    const o = mapOrigin(g), t = target(g), l = landings(g);
    const c = cur(), path = [c ? shotOrigin(g, { ...c, k: 0, dist: shot.dist }).pt : g.tee, ...l.map(x => x.pt)].map(p => p.map(n => n.toFixed(1)).join(',')).join(' ');
    return `${S.comp ? '' : `<polyline class="planline" points="${path}"/>`}
      ${(S.comp ? [] : l.slice(0, -1)).map((x, k) => `<g class="land"><circle cx="${x.pt[0].toFixed(1)}" cy="${x.pt[1].toFixed(1)}" r="5.5"/><text x="${x.pt[0].toFixed(1)}" y="${(x.pt[1] + 2.6).toFixed(1)}">${k + 1}</text></g>`).join('')}
      <line id="aim1" class="aimline" x1="${o.pt[0].toFixed(1)}" y1="${o.pt[1].toFixed(1)}" x2="${t[0].toFixed(1)}" y2="${t[1].toFixed(1)}"/>
      <line id="aim2" class="aimline rest" x1="${t[0].toFixed(1)}" y1="${t[1].toFixed(1)}" x2="${g.green[0].toFixed(1)}" y2="${g.green[1].toFixed(1)}"/>
      ${o.gps ? `<circle class="me" cx="${o.pt[0].toFixed(1)}" cy="${o.pt[1].toFixed(1)}" r="5"/>` : ''}
      <g id="tgt" data-drag="1" transform="translate(${t[0].toFixed(1)},${t[1].toFixed(1)})"><circle class="hit" r="26"/><circle class="ring" r="9"/><circle class="dot" r="2.2"/></g>`;
  }
  function mapCard() {
    const g = geo();
    if (!g) return '';
    const poly = f => `<polygon class="m-${f.t}" points="${f.p.map(p => g.toXY(p).map(n => n.toFixed(1)).join(',')).join(' ')}"/>`;
    const order = ['wood', 'rough', 'water', 'fairway', 'tee', 'bunker', 'green'];
    const shapes = order.map(t => g.hm.f.filter(f => f.t === t).map(poly).join('')).join('');
    const [x, y, w, h] = g.box, tc = tee().colour;
    return `<section class="card mapcard">
      <h2>${L('Hole map', '球洞地图')} <span class="count">${L('drag the target', '拖动目标')}</span></h2>
      <svg id="holemap" viewBox="${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}" role="img" aria-label="${L(`Map of hole ${S.hole + 1} with a draggable target`, `第 ${S.hole + 1} 洞地图，目标可拖动`)}">
        <rect class="m-bg" x="${x}" y="${y}" width="${w}" height="${h}"/>
        ${shapes}
        <rect class="teemark" x="${(g.tee[0] - 5).toFixed(1)}" y="${(g.tee[1] - 2.5).toFixed(1)}" width="10" height="5" rx="1.5" fill="${tc}"/>
        <g class="flagmark" transform="translate(${g.green[0].toFixed(1)},${g.green[1].toFixed(1)})"><line y2="-13"/><path d="M0-13l8 3-8 3z" fill="${pin().colour}"/></g>
        <g id="overlay">${overlay(g)}</g>
      </svg>
      <div id="mapread" aria-live="polite">${mapReadout(g)}</div>
      <p class="muted">${L('Drag the ring, or tap the map, to measure to any spot.', '拖动圆环或点击地图，可测量到任意位置的距离。')} ${tgt.moved ? `<button class="link inline" data-act="resetmap">${S.comp ? L('Reset', '重置') : L('Back to the plan', '回到计划')}</button>` : S.comp ? '' : L('Numbered dots are where the game plan lands each shot.', '带数字的圆点是计划中每一杆的落点。')}</p>
    </section>`;
  }
  /* yardage-book numbers: how far to reach and to carry each bunker and water
     hazard on this hole, from the tee or from your GPS position */
  function hazards(g, o) {
    const out = [];
    for (const f of g.hm.f) {
      if (f.t !== 'bunker' && f.t !== 'water') continue;
      const pts = f.p.map(g.toXY);
      const c = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
      let best = 1e9, side = 0;
      for (let k = 0; k < g.play.length - 1; k++) {
        const a = g.play[k], b = g.play[k + 1], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
        const t = Math.max(0, Math.min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / L));
        const d = Math.hypot(c[0] - a[0] - t * dx, c[1] - a[1] - t * dy);
        if (d < best) { best = d; side = dx * (c[1] - a[1]) - dy * (c[0] - a[0]); }
      }
      if (best > (f.t === 'water' ? 55 : 42)) continue;
      const ds = pts.map(p => Math.hypot(p[0] - o.pt[0], p[1] - o.pt[1]) * YD);
      const reach = Math.round(Math.min(...ds)), carry = Math.round(Math.max(...ds));
      const toGreen = Math.hypot(c[0] - g.green[0], c[1] - g.green[1]);
      /* skip anything behind you or well past the green */
      const ahead = Math.hypot(c[0] - g.green[0], c[1] - g.green[1]) < Math.hypot(o.pt[0] - g.green[0], o.pt[1] - g.green[1]) + 5;
      /* from the tee, bunkers under 100 yd belong to neighbouring greens */
      if (!ahead || carry < (o.gps ? 15 : 100)) continue;
      out.push({ what: f.t === 'water' ? 'Water' : toGreen < 38 ? 'Greenside bunker' : 'Bunker',
        side: best < 7 ? 'centre' : side > 0 ? 'right' : 'left', reach, carry });
    }
    return out.sort((a, b) => a.reach - b.reach).slice(0, 12);
  }
  const HZ_ZH = { Water: '水障碍', 'Greenside bunker': '果岭边沙坑', Bunker: '沙坑', centre: '中间', right: '右', left: '左' };
  function bookCard() {
    const g = geo();
    if (!g) return '';
    const o = mapOrigin(g), hz = hazards(g, o), m = mapped();
    const gd = p => yd(o.pt, g.toXY(p));
    return `<section class="card book">
      <h2>${L('Yardage book', '码数本')} <span class="count">${o.gps ? L('from where you are', '从你的位置') : L('from the ' + tee().name + ' tee', '从' + tn(tee()) + '发球台')}</span></h2>
      ${m ? `<p class="fmb"><span>${L('Front', '前沿')} <b>${gd(m.f)}</b></span><span>${L('Middle', '中心')} <b>${gd(m.c)}</b></span><span>${L('Back', '后沿')} <b>${gd(m.b)}</b></span></p>` : ''}
      ${hz.length ? `<table><thead><tr><th>${L('Hazard', '障碍')}</th><th>${L('Side', '方位')}</th><th>${L('Reach', '到达')}</th><th>${L('Carry', '飞越')}</th></tr></thead><tbody>
        ${hz.map(h => `<tr><th>${L(h.what, HZ_ZH[h.what])}</th><td>${L(h.side, HZ_ZH[h.side])}</td><td>${h.reach}</td><td>${h.carry}</td></tr>`).join('')}</tbody></table>
        <p class="muted">${L(`Reach is the front edge, carry is the yardage that clears it. Straight-line yards${o.gps ? '' : ', so turn on GPS to get them from your ball'}.`, `“到达”是障碍前沿，“飞越”是完全越过所需的码数。均为直线距离${o.gps ? '' : '，开启 GPS 可从你的球位计算'}。`)}</p>`
        : `<p class="muted">${L('No bunkers or water mapped between you and the green.', '你和果岭之间没有已标注的沙坑或水障碍。')}</p>`}
    </section>`;
  }
  function svgPoint(e) {
    const svg = $('#holemap'), p = svg.createSVGPoint();
    p.x = e.clientX; p.y = e.clientY;
    const q = p.matrixTransform(svg.getScreenCTM().inverse()), [x, y, w, h] = geo().box;
    return [Math.max(x + 4, Math.min(x + w - 4, q.x)), Math.max(y + 4, Math.min(y + h - 4, q.y))];
  }
  function moveTarget(pt) {
    const g = geo();
    tgt = { key: g.key, pt, moved: true };
    /* move the existing ring and lines: replacing them mid-drag would drop the touch */
    const x = pt[0].toFixed(1), y = pt[1].toFixed(1);
    $('#tgt').setAttribute('transform', `translate(${x},${y})`);
    $('#aim1').setAttribute('x2', x); $('#aim1').setAttribute('y2', y);
    $('#aim2').setAttribute('x1', x); $('#aim2').setAttribute('y1', y);
    $('#mapread').innerHTML = mapReadout(g);
  }
  document.addEventListener('pointerdown', e => {
    if (!e.target.closest || !e.target.closest('[data-drag]')) return;
    dragging = true; e.preventDefault();
  });
  document.addEventListener('pointermove', e => { if (dragging) { e.preventDefault(); moveTarget(svgPoint(e)); } });
  const endDrag = () => { if (dragging) { dragging = false; render(true); } };
  document.addEventListener('pointerup', endDrag);
  document.addEventListener('pointercancel', endDrag);
  /* stop the page scrolling while the ring is being dragged */
  document.addEventListener('touchmove', e => { if (dragging) e.preventDefault(); }, { passive: false });
  document.addEventListener('click', e => {
    if (e.target.closest && e.target.closest('#holemap') && !e.target.closest('[data-drag]')) { moveTarget(svgPoint(e)); render(true); }
  });

  function caddyView() {
    const i = S.hole, h = HOLES[i], sh = shotsOn(i), sc = S.scores[i];
    const strip = ALL.map(k => `<button data-act="hole" data-v="${k}" class="${S.scores[k] ? 'done' : ''}" aria-current="${k === i}" aria-label="${L(`Hole ${k + 1}`, `第 ${k + 1} 洞`)}">${k + 1}</button>`).join('');
    const welcome = S.welcomed ? '' : `<section class="welcome">
        <p>${L(`<strong>Welcome.</strong> Advice is based on a ${S.hcp} handicap from the ${tee().name} tees. Set your own handicap, tees and club distances for personal numbers.`, `<strong>欢迎。</strong>目前的建议按差点 ${S.hcp}、${tn(tee())}计算。设置你自己的差点、发球台和各杆距离，可获得个人化的数字。`)}</p>
        <div><button class="btn" data-act="setup">${L('Set up my bag', '设置我的球包')}</button><button class="link" data-act="dismiss">${L('Not now', '暂不')}</button></div>
      </section>`;
    /* front / middle / back: live from GPS when on the hole, otherwise from the tee */
    const m = mapped(), live = toGreen() != null && toGreen() <= 900 && m && !S.greens[i];
    const half = m ? Math.round(m.depth / 2) : 14;
    const fmb = live ? [yardsBetween(gps.pos, m.f), toGreen(), yardsBetween(gps.pos, m.b)] : [yards(i) - half, yards(i), yards(i) + half];
    const g = geo(), now = cur() || { dist: shot.dist, lie: shot.lie, slope: shot.slope };
    const hz = g ? hazards(g, mapOrigin(g)).length : 0;
    const net = Math.round((airFactor() - 1) * 100);
    const condDigest = `${S.wind ? S.wind + ' mph' : L('Calm', '无风')} · ${S.temp}°C${S.rain ? L(' · rain', ' · 雨') : ''} · ${L(S.ground, GROUND_ZH[S.ground])}${net ? ` · <b class="${net > 0 ? 'up' : 'down'}">${net > 0 ? '+' : '−'}${Math.abs(net)}%</b>` : ''}`;
    const compNote = S.comp ? `<section class="compnote"><p>${L('<strong>Competition mode.</strong> Distances only: no club advice, plays-like numbers, wind or slope.', '<strong>比赛模式。</strong>只显示距离：不提供选杆建议、等效距离、风或坡度。')}</p><button class="link" data-act="tab" data-v="bag">${L('Change', '更改')}</button></section>` : '';
    return `${welcome}${compNote}
    <nav class="strip" aria-label="${L('Holes', '球洞')}">${strip}</nav>
    <section class="hero">
      <button class="arrow" data-act="prev" aria-label="${L('Previous hole', '上一洞')}" ${i === 0 ? 'disabled' : ''}>‹</button>
      <div>
        <small>${L('Hole', '球洞')}</small><h1>${i + 1}</h1>
        <p>${L(`Par ${par(i)} <span>·</span> ${yards(i)} yd <span>·</span> SI ${si(i)}${sh ? ` <span>·</span> ${sh} ${sh === 1 ? 'shot' : 'shots'}` : ''}`, `标准杆 ${par(i)} <span>·</span> ${yards(i)} 码 <span>·</span> 难度 ${si(i)}${sh ? ` <span>·</span> 让 ${sh} 杆` : ''}`)}</p>
        <div class="fmbh" aria-label="${L(`Yards to the green ${live ? 'from you' : 'from the tee'}`, `${live ? '从你的位置' : '从发球台'}到果岭的码数`)}">
          <span><small>${L('Front', '前沿')}</small><b>${fmb[0]}</b></span><span class="mid"><small>${L('Middle', '中心')}</small><b>${fmb[1]}</b></span><span><small>${L('Back', '后沿')}</small><b>${fmb[2]}</b></span>
        </div>
        <p class="src">${live ? L('Live from your position', '实时：从你的位置') : L('From the ' + tee().name + ' tee', '从' + tn(tee()) + '发球台')}</p>
      </div>
      <button class="arrow" data-act="next" aria-label="${L('Next hole', '下一洞')}" ${i === 17 ? 'disabled' : ''}>›</button>
    </section>

    <section class="card flag">
      <div class="seg tees" role="group" aria-label="${L('Flag on this green', '本洞旗位')}">${Object.entries(PINS).map(([k, pn]) =>
        `<button data-act="pin" data-v="${k}" aria-pressed="${pin() === pn}"><i style="background:${pn.colour}"></i>${L(`${pn.name} · ${pn.where}`, `${pn.zh} · ${pn.wzh}`)}</button>`).join('')}</div>
    </section>

    <section class="card shot">
      <h2>${S.comp ? L('Your shot', '这一杆') : L('Game plan', '打法计划')}</h2>
      ${S.comp ? '' : `<div id="planhead">${planHead()}</div>`}
      <div id="shotresult" aria-live="polite">${shotResult()}</div>
      <div id="gpsbox">${gpsBox()}</div>
      <div class="dist">
        <button data-act="dist" data-v="-10" aria-label="${L('10 yards less', '减 10 码')}">−10</button><button data-act="dist" data-v="-1" aria-label="${L('1 yard less', '减 1 码')}">−1</button>
        <output id="distout">${distText()}</output>
        <button data-act="dist" data-v="1" aria-label="${L('1 yard more', '加 1 码')}">+1</button><button data-act="dist" data-v="10" aria-label="${L('10 yards more', '加 10 码')}">+10</button>
      </div>
      <input id="distrange" type="range" min="5" max="${MAXD}" value="${now.dist}" aria-label="${L('Distance to the middle of the green in yards', '到果岭中心的距离（码）')}">
      ${S.comp ? '' : `<div class="row"><label>${L('Lie', '球位')}</label>${seg('lie', now.lie, [['tee', L('Tee', '球座')], ['fairway', L('Fairway', '球道')], ['rough', L('Rough', '长草')], ['deep', L('Deep', '深草')], ['bunker', L('Sand', '沙坑')]])}</div>
      <div class="row"><label>${L('Slope', '坡度')}</label>${seg('slope', now.slope, [[-2, '↓↓', L('Steeply downhill', '大下坡')], [-1, '↓', L('Downhill', '下坡')], [0, L('Level', '平')], [1, '↑', L('Uphill', '上坡')], [2, '↑↑', L('Steeply uphill', '大上坡')]])}</div>`}
    </section>
    ${S.comp ? '' : fold(condCard(), 'cond', condDigest)}

    <section class="card score">
      <div class="stepper big" role="group" aria-label="${L(`Strokes on hole ${i + 1}`, `第 ${i + 1} 洞杆数`)}">
        <button data-act="score" data-v="-1" aria-label="${L('One fewer stroke', '减一杆')}" ${sc ? '' : 'disabled'}>−</button>
        <output>${sc ? `<strong>${sc}</strong><span>${L(`${scoreName(i, sc)}${sh ? ` · net ${sc - sh}` : ''} · ${points(i)} pt${points(i) === 1 ? '' : 's'}`, `${scoreName(i, sc)}${sh ? ` · 净杆 ${sc - sh}` : ''} · ${points(i)} 分`)}</span>` : `<strong>–</strong><span>${L('Your score · tap +', '你的成绩 · 点 +')}</span>`}</output>
        <button data-act="score" data-v="1" aria-label="${L('One more stroke', '加一杆')}">+</button>
      </div>
      <button class="btn wide" data-act="${i === 17 ? 'tab' : 'next'}" data-v="card">${i === 17 ? L('View scorecard', '查看记分卡') : L(`Hole ${i + 2} →`, `第 ${i + 2} 洞 →`)}</button>
    </section>

    ${fold(mapCard(), 'map', '', true)}
    ${fold(bookCard(), 'book', hz ? L(hz + (hz === 1 ? ' hazard' : ' hazards'), hz + ' 处障碍') : '')}
    ${fold(`<section class="card notes">
      <h2>${L('Caddy’s notes', '球童笔记')}</h2>
      <dl><dt>${par(i) === 3 ? L('The hole', '本洞') : L('Off the tee', '开球')}</dt><dd>${holeText(i).tee}</dd>
      <dt>${par(i) === 3 ? L('The green', '果岭') : L('Into the green', '攻果岭')}</dt><dd>${holeText(i).approach}</dd></dl>
      ${h.note ? `<p class="callout">${holeText(i).note || h.note}</p>` : ''}
    </section>`, 'notes', '')}
`;
  }

  /* turn a card into a fold-away section with a one-line digest in its heading */
  function fold(html, key, digest, openByDefault) {
    if (!html) return '';
    const open = S.open[key] != null ? S.open[key] : !!openByDefault;
    return html.replace('<section class="card', `<details data-fold="${key}"${open ? ' open' : ''} class="card`)
      .replace(/<h2>([\s\S]*?)<\/h2>/, (_, t) => `<summary><h2>${t.replace(/<span class="count">[\s\S]*?<\/span>/, '').trim()}</h2><span class="digest">${digest || ''}</span></summary>`)
      .replace(/<\/section>\s*$/, '</details>');
  }

  function cardView() {
    const row = i => {
      const sc = S.scores[i], d = sc ? sc - par(i) : 0;
      const cls = !sc ? '' : d <= -2 ? 'eagle' : d === -1 ? 'birdie' : d === 1 ? 'bogey' : d >= 2 ? 'double' : '';
      return `<tr data-act="hole" data-v="${i}" tabindex="0" role="button" aria-label="${L(`Go to hole ${i + 1}`, `前往第 ${i + 1} 洞`)}">
        <th>${i + 1}</th><td>${yards(i)}</td><td>${par(i)}</td><td>${si(i)}</td>
        <td>${'•'.repeat(shotsOn(i))}</td><td class="sc"><span class="${cls}">${sc || ''}</span></td>
        <td>${sc ? sc - shotsOn(i) : ''}</td><td>${sc ? points(i) : ''}</td></tr>`;
    };
    const sum = (label, r) => { const t = totals(r); return `<tr class="sum"><th>${label}</th><td>${t.yards}</td><td>${t.cardPar}</td><td></td><td>${t.shots}</td><td>${t.gross || ''}</td><td>${t.played ? t.net : ''}</td><td>${t.played ? t.pts : ''}</td></tr>`; };
    const t = totals(ALL);
    const head = `<tr>${L(['Hole', 'Yds', 'Par', 'SI', 'Shots', 'Score', 'Net', 'Pts'], ['洞', '码', '标准', '难度', '让杆', '成绩', '净杆', '积分']).map(x => `<th>${x}</th>`).join('')}</tr>`;
    return `<section class="summary">
      <div><small>${L('Gross', '总杆')}</small><strong>${t.played ? t.gross : '–'}</strong><span>${t.played ? rel(t.gross - t.par) : ''}</span></div>
      <div><small>${L('Net', '净杆')}</small><strong>${t.played ? t.net : '–'}</strong><span>${t.played ? rel(t.net - t.par) : ''}</span></div>
      <div><small>${L('Stableford', '定分制')}</small><strong>${t.played ? t.pts : '–'}</strong><span>${t.played ? L('points', '分') : ''}</span></div>
    </section>
    <p class="muted centre">${t.played ? L(`${t.played} of 18 holes played`, `已打 ${t.played}/18 洞`) : L('No scores yet. Enter them hole by hole on the Caddy tab.', '还没有成绩。请在“球童”页逐洞输入。')} · ${L(`${tee().name} tees · handicap ${S.hcp}`, `${tn(tee())} · 差点 ${S.hcp}`)}</p>
    <section class="card tablewrap"><table>
      <thead>${head}</thead>
      <tbody>${ALL.slice(0, 9).map(row).join('')}${sum(L('Out', '前九'), ALL.slice(0, 9))}
      ${ALL.slice(9).map(row).join('')}${sum(L('In', '后九'), ALL.slice(9))}${sum(L('Total', '总计'), ALL)}</tbody>
    </table></section>
    <button class="btn ghost wide" data-act="newround" ${t.played ? '' : 'disabled'}>${L('Start a new round', '开始新一轮')}</button>`;
  }

  function bagView() {
    const groups = ['Driver', 'Woods', 'Hybrids', 'Irons', 'Wedges'];
    const full = S.bag.length >= MAX_CLUBS;
    const list = groups.map(g => `<h3>${L(g, GROUP_ZH[g])}</h3><ul class="clubs">${CLUBS.filter(c => c.group === g).map(c => {
      const on = S.bag.includes(c.id);
      return `<li class="${on ? 'on' : ''}">
        <label><input type="checkbox" data-club="${c.id}" ${on ? 'checked' : ''} ${!on && full ? 'disabled' : ''}><span>${cn(c)}</span></label>
        <input type="number" inputmode="numeric" min="10" max="400" data-carry="${c.id}" value="${S.carry[c.id] || ''}" placeholder="${estCarry(c)}" aria-label="${L(`${c.name} carry in yards`, `${cn(c)}落点距离（码）`)}" ${on ? '' : 'disabled'}>
      </li>`;
    }).join('')}</ul>`).join('');
    return `<section class="card form">
      <h2>${L('Your golfer', '球手信息')}</h2>
      <div class="row"><label>Language · 语言</label>${seg('lang', S.lang, [['en', 'English'], ['zh', '中文']])}</div>
      <div class="row"><label for="hcp">${L('Playing handicap', '打球差点')}</label>
        <div class="stepper" role="group"><button data-act="hcp" data-v="-1" aria-label="${L('Lower handicap', '降低差点')}">−</button><input id="hcp" type="number" inputmode="numeric" min="0" max="54" value="${S.hcp}"><button data-act="hcp" data-v="1" aria-label="${L('Higher handicap', '提高差点')}">+</button></div></div>
      <div class="row"><label>${L('Tees', '发球台')}</label><div class="seg tees" role="group">${TEES.map(t =>
        `<button data-act="tee" data-v="${t.id}" aria-pressed="${t.id === S.tee}"><i style="background:${t.colour}"></i>${tn(t)}</button>`).join('')}</div></div>
      <p class="muted">${L(`${tee().name} tees: ${totals(ALL).yards} yards, par ${totals(ALL).cardPar}. Shots are given by stroke index${tee().card ? ' on the Red card' : ''}.`, `${tn(tee())}：${totals(ALL).yards} 码，标准杆 ${totals(ALL).cardPar}。让杆按${tee().card ? '红T记分卡的' : ''}难度指数分配。`)}</p>
      <div class="row"><label>${L('Competition mode', '比赛模式')}</label>${seg('comp', S.comp, [['false', L('Off', '关')], ['true', L('On', '开')]])}</div>
      <p class="muted">${S.comp ? L('On: the caddy shows distances only. Club advice, the game plan, plays-like numbers, wind, slope and conditions are hidden.', '已开启：只显示距离。选杆建议、打法计划、等效距离、风、坡度和场地条件都会隐藏。') : L('Turn on for medals and other competitions. It hides everything except distances.', '比杆赛等正式比赛时请开启，只保留距离信息。')} ${L('The Rules of Golf (Rule 4.3) allow distance information but not a device that recommends a club or works out wind and slope. A competition can also ban distance devices altogether, so check the local rules.', '《高尔夫球规则》规则 4.3 允许获取距离信息，但不允许用设备推荐球杆或计算风和坡度的影响。比赛也可能完全禁止测距设备，请查看当地规则。')}</p>
    </section>
    <section class="card form">
      <h2>${L('Your bag', '你的球包')} <span class="count">${S.bag.length + 1} / 14</span></h2>
      <p class="muted">${L(`Tick the clubs you carry and enter your stock carry in yards: a normal full swing on a calm, dry day around ${STOCK_TEMP}°C. The caddy adjusts from there for wind, temperature, rain, ground, slope and lie. Blank uses an estimate for your handicap. The putter is always in the bag.`, `勾选你携带的球杆，并输入各杆的标准落点距离（码）：无风、干燥、约 ${STOCK_TEMP}°C 时正常全挥的距离。球童会在此基础上按风、气温、降雨、地面、坡度和球位调整。留空则按你的差点估算。推杆始终在包里。`)}</p>
      ${list}
      <button class="btn ghost wide" data-act="resetbag">${L('Reset to the standard set', '恢复标准配置')}</button>
    </section>
    <section class="savebar">
      ${storageOk ? `<p id="savenote" class="muted centre">${savedAt ? L('Saved on this device ✓', '已保存在本设备 ✓') : L('Changes save on this device as you make them.', '更改会自动保存在本设备。')}</p>`
        : `<p class="callout" role="alert">${L('This browser is not letting the site store anything (private browsing or blocked site data), so your handicap and distances will be lost when you close the page.', '此浏览器不允许网站保存数据（无痕模式或已禁用站点数据），关闭页面后你的差点和距离会丢失。')}</p>`}
      <button class="btn wide" data-act="savebag">${L('Save and go to the caddy', '保存并返回球童')}</button>
    </section>`;
  }

  function render(keepScroll) {
    const y = window.scrollY;
    if (!keepScroll || S.tab !== 'caddy') barShown = false;
    const views = { caddy: caddyView, card: cardView, bag: bagView };
    const tabs = [['caddy', L('Caddy', '球童'), '<path d="M6 21V4l11 4.5L6 13"/><path d="M3 21h10"/>'],
      ['card', L('Scorecard', '记分卡'), '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>'],
      ['bag', L('Bag', '球包'), '<path d="M8 8h8l1 13H7z"/><path d="M10 8V3M14 8V4"/>']];
    $('#app').innerHTML = `${header()}<main class="${S.tab}">${views[S.tab]()}</main>
      <p class="foot">${L('Unofficial guide. Yardages from the club scorecard; distances are rules of thumb, so check the card and markers on the day. Maps and green positions © OpenStreetMap contributors.', '非官方指南。码数来自球会记分卡；距离调整为经验估算，请以当天的记分卡和场地标记为准。地图和果岭位置 © OpenStreetMap 贡献者。')}</p>
      <nav class="tabs" aria-label="${L('Sections', '栏目')}">${tabs.map(([v, label, icon]) =>
        `<button data-act="tab" data-v="${v}" aria-current="${S.tab === v ? 'page' : 'false'}"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>${label}</button>`).join('')}</nav>`;
    document.documentElement.lang = L('en-GB', 'zh-Hans');
    document.title = L('Moor Park · High Course · Virtual Caddy', 'Moor Park · High 球场 · 虚拟球童');
    window.scrollTo(0, keepScroll ? y : 0);
    /* keep the current hole in the middle of the row of hole buttons */
    const cur = $('.strip [aria-current="true"]');
    if (cur) { const s = cur.parentNode; s.scrollLeft += cur.getBoundingClientRect().left - s.getBoundingClientRect().left - (s.clientWidth - cur.offsetWidth) / 2; }
    const st = $('.steps [aria-pressed="true"]');
    if (st) { const s = st.parentNode; s.scrollLeft += st.getBoundingClientRect().left - s.getBoundingClientRect().left - (s.clientWidth - st.offsetWidth) / 2; }
    syncBar();
    save();
  }

  /* every hole opens on its first shot: the card yardage, from the tee */
  const MAXD = 600;
  const startDist = () => Math.max(5, Math.min(MAXD, yards(S.hole)));
  /* with GPS on, you are on the tee until you have walked 30 yd down the hole */
  const autoLie = d => (d >= yards(S.hole) - 30 ? 'tee' : 'fairway');
  function goHole(i, dir) {
    S.hole = Math.max(0, Math.min(17, i)); S.tab = 'caddy';
    shot = { dist: startDist(), lie: 'tee', slope: HOLES[S.hole].slope || 0, step: 0 };
    const d = toGreen();
    if (d != null && d <= 900) { shot.dist = Math.max(5, Math.min(MAXD, d)); shot.touched = true; if (!shot.lieSet) shot.lie = autoLie(d); }
    render(false);
    if (dir) $('main').classList.add(dir === 'next' ? 'from-right' : 'from-left');
  }
  const nowDist = () => { const c = S.comp ? null : cur(); return c ? c.dist : shot.dist; };
  const distText = () => L(`<strong>${nowDist()}</strong> yd to middle of green`, `<strong>${nowDist()}</strong> 码 · 到果岭中心`);
  /* a new distance means a new spot: the plan restarts from there */
  function setDist(v) {
    const c = S.comp ? null : cur();
    rebase(v, c ? c.lie : shot.lie, c ? c.slope : shot.slope);
    $('#distout').innerHTML = distText();
    $('#distrange').value = shot.dist;
    const head = $('#planhead'); if (head) head.innerHTML = planHead();
    $('#shotresult').innerHTML = shotResult();
  }

  /* ---------- live weather (Open-Meteo, no key needed) ---------- */
  let wxBusy = false, wxErr = '';
  const calm = () => { const el = document.activeElement; return !dragging && !(el && el.matches && el.matches('input')); };
  async function fetchWeather(quiet) {
    if (wxBusy) return;
    wxBusy = true; wxErr = ''; if (!quiet) render(true);
    try {
      const url = 'https://api.open-meteo.com/v1/forecast?latitude=51.6295&longitude=-0.443'
        + '&current=temperature_2m,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m'
        + '&daily=precipitation_sum&past_days=3&forecast_days=1&wind_speed_unit=mph&timezone=Europe%2FLondon';
      const res = await fetch(url);
      if (!res.ok) throw Error(res.status);
      const j = await res.json(), c = j.current;
      const rain3 = Math.round((j.daily.precipitation_sum || []).reduce((a, b) => a + (b || 0), 0));
      S.wx = { at: Date.now(), time: (c.time || '').slice(11, 16), temp: Math.round(c.temperature_2m), wind: Math.round(c.wind_speed_10m),
        from: Math.round(c.wind_direction_10m), gust: Math.round(c.wind_gusts_10m), rain3 };
      S.wind = Math.min(40, S.wx.wind); S.windFrom = S.wx.from; S.temp = S.wx.temp; S.rain = c.precipitation > 0;
      /* a ground setting made by hand in the last 12 hours beats the rainfall guess */
      if (Date.now() - (S.groundBy || 0) > 12 * 3600e3) S.ground = rain3 >= 20 ? 'muddy' : rain3 >= 8 ? 'soft' : rain3 < 1 && S.temp >= 16 ? 'firm' : 'normal';
    } catch {
      wxErr = S.wx ? L('Could not update the weather, so these are the last numbers. Check your signal or set them by hand.', '无法更新天气，以下是上一次的数据。请检查信号，或手动设置。')
        : L('Could not fetch the weather. Check your signal, or set the conditions by hand.', '无法获取天气。请检查信号，或手动设置条件。');
    }
    wxBusy = false;
    if (!quiet || (S.tab === 'caddy' && calm())) render(true); else save();
  }
  /* in Live mode the weather refreshes itself when the page opens or the phone
     wakes, at most every 30 minutes */
  function autoWeather() {
    if (S.wxMode !== 'live' || S.comp || document.hidden || navigator.onLine === false) return;
    const age = wxAge();
    if (age == null || age >= 30) fetchWeather(true);
  }

  /* ---------- GPS control ---------- */
  let lastDraw = 0, drawTimer = 0;
  function onFix(force) {
    const d = toGreen();
    if (d != null && d <= 900) {
      if (Math.abs(d - (shot.stepAt == null ? d : shot.stepAt)) > 20) { shot.step = 0; shot.stepAt = d; }
      shot.dist = Math.max(5, Math.min(MAXD, d)); shot.touched = true; if (!shot.lieSet) shot.lie = autoLie(d);
    }
    const el = document.activeElement, busy = el && el.matches && el.matches('input');
    clearTimeout(drawTimer);
    if (S.tab !== 'caddy' || !gps.on) return;
    const wait = 2000 - (Date.now() - lastDraw);
    if (!force && (busy || dragging || wait > 0)) { drawTimer = setTimeout(() => onFix(false), Math.max(wait, 500)); return; }
    lastDraw = Date.now(); render(true);
  }
  function startGps() {
    if (!navigator.geolocation || !window.isSecureContext) { gps.err = L('GPS is not available here. Open the site over https on your phone.', '这里无法使用 GPS。请在手机上通过 https 打开网站。'); return render(true); }
    gps.on = true; gps.err = '';
    gps.watch = navigator.geolocation.watchPosition(p => {
      gps.pos = [p.coords.latitude, p.coords.longitude]; gps.acc = p.coords.accuracy; onFix(false);
    }, e => {
      /* a dropped fix is normal on the course: keep watching unless permission was refused */
      if (e.code === 1) stopGps(L('Location permission was refused. Allow it for this site in your browser settings.', '定位权限被拒绝。请在浏览器设置中允许本网站使用定位。'));
    }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
    render(true);
  }
  function stopGps(err) {
    if (gps.watch != null) navigator.geolocation.clearWatch(gps.watch);
    clearTimeout(drawTimer);
    gps = { on: false, pos: null, acc: null, err: err || '', mark: null, watch: null };
    shot.touched = false; shot.dist = startDist(); if (!shot.lieSet) shot.lie = 'tee'; render(true);
  }

  /* ---------- events ---------- */
  const actions = {
    tab: v => { if (v !== S.tab) history.pushState({ tab: v }, ''); S.tab = v; render(false); },
    hole: v => goHole(+v),
    lang: v => { commitFields(); S.lang = v === 'en' || v === 'zh' ? v : (S.lang === 'zh' ? 'en' : 'zh'); wxErr = ''; render(true); },
    prev: () => { if (S.hole > 0) goHole(S.hole - 1, 'prev'); },
    next: () => { if (S.hole < 17) goHole(S.hole + 1, 'next'); },
    top: () => window.scrollTo({ top: 0, behavior: 'smooth' }),
    setup: () => { S.welcomed = true; history.pushState({ tab: 'bag' }, ''); S.tab = 'bag'; render(false); },
    dismiss: () => { S.welcomed = true; render(true); },
    wind: v => { S.wind = Math.max(0, Math.min(40, S.wind + +v)); S.wxMode = 'hand'; render(true); },
    windDir: v => { S.windDir = v; S.windFrom = null; S.wxMode = 'hand'; render(true); },
    windhand: () => { S.windFrom = null; S.wxMode = 'hand'; render(true); },
    wxmode: v => { S.wxMode = v === 'hand' ? 'hand' : 'live'; if (S.wxMode === 'live') fetchWeather(); else render(true); },
    ground: v => { S.ground = v; S.groundBy = Date.now(); render(true); },
    temp: v => { S.temp = Math.max(-5, Math.min(40, S.temp + +v)); S.wxMode = 'hand'; render(true); },
    pin: v => { S.pins[S.hole] = v; render(true); },
    rain: v => { S.rain = v === 'true'; S.wxMode = 'hand'; render(true); },
    weather: () => { S.wxMode = 'live'; fetchWeather(); },
    gps: () => (gps.on ? stopGps() : startGps()),
    markgreen: () => { if (gps.pos) { S.greens[S.hole] = gps.pos.map(n => +n.toFixed(6)); onFix(true); } },
    markball: () => { gps.mark = gps.mark ? null : gps.pos; render(true); },
    lie: v => { const c = cur(); rebase(c ? c.dist : shot.dist, v, c ? c.slope : shot.slope); shot.lieSet = true; render(true); },
    slope: v => { const c = cur(); rebase(c ? c.dist : shot.dist, c ? c.lie : shot.lie, +v); render(true); },
    dist: v => setDist(nowDist() + +v),
    step: v => { shot.step = +v; shot.stepAt = toGreen(); tgt.moved = false; render(true); },
    fromtee: () => { shot = { dist: startDist(), lie: 'tee', slope: HOLES[S.hole].slope || 0, step: 0 }; tgt.moved = false; render(true); },
    score: v => {
      const cur = S.scores[S.hole];
      const next = cur ? cur + +v : par(S.hole);
      if (next < 1) delete S.scores[S.hole]; else S.scores[S.hole] = Math.min(15, next);
      render(true);
    },
    hcp: v => { S.hcp = Math.max(0, Math.min(54, S.hcp + +v)); S.welcomed = true; render(true); },
    tee: v => { S.tee = v; S.welcomed = true; render(true); },
    comp: v => { commitFields(); S.comp = v === 'true'; tgt.moved = false; shot.step = 0; render(true); toast(S.comp ? L('Competition mode on: distances only', '比赛模式已开启：只显示距离') : L('Competition mode off', '比赛模式已关闭')); },
    resetbag: () => { if (confirm(L('Reset your clubs and distances to the standard set?', '把球杆和距离恢复为标准配置？'))) { S.bag = [...DEFAULT_BAG]; S.carry = {}; render(true); } },
    savebag: () => { commitFields(); S.welcomed = true; save(); goHole(S.hole); toast(storageOk ? L('Saved: handicap ' + S.hcp + ', ' + (S.bag.length + 1) + ' clubs', '已保存：差点 ' + S.hcp + '，' + (S.bag.length + 1) + ' 支球杆') : L('Could not save on this device', '无法保存在本设备')); },
    nextshot: () => { const c = cur(); if (c) { shot.step = c.k + 1; shot.stepAt = toGreen(); tgt.moved = false; render(true); } },
    usemap: v => { rebase(+v, 'fairway', HOLES[S.hole].slope || 0); shot.lieSet = true; render(true); toast(L('Plan restarted from ' + shot.dist + ' yd out', '已从 ' + shot.dist + ' 码处重新计划')); },
    resetmap: () => { tgt.moved = false; render(true); },
    newround: () => { if (confirm(L('Clear all scores and start a new round?', '清除所有成绩并开始新一轮？'))) { S.scores = {}; S.pins = {}; S.hole = 0; goHole(0); } },
  };
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (el && !el.disabled && actions[el.dataset.act]) actions[el.dataset.act](el.dataset.v);
  });
  document.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-act]')) { e.preventDefault(); e.target.click(); }
  });
  /* Typed fields save on every keystroke and never redraw the page, so the
     field being typed in (or the one tapped next) is never thrown away. */
  function readField(t) {
    if (t.id === 'hcp') {
      if (t.value === '') return false;
      S.hcp = Math.max(0, Math.min(54, Math.round(+t.value) || 0));
      document.querySelectorAll('[data-carry]').forEach(el => { el.placeholder = estCarry(CLUBS.find(c => c.id === el.dataset.carry)); });
      const chip = $('.teechip span'); if (chip) chip.textContent = `${tn(tee())} · ${S.hcp}`;
    } else if (t.dataset.carry) {
      const n = Math.round(+t.value);
      if (n >= 10 && n <= 400) S.carry[t.dataset.carry] = n; else delete S.carry[t.dataset.carry];
    } else return false;
    S.welcomed = true; save(); savedAt = Date.now();
    const note = $('#savenote'); if (note) note.textContent = L('Saved on this device ✓', '已保存在本设备 ✓');
    return true;
  }
  const commitFields = () => document.querySelectorAll('#hcp, [data-carry]').forEach(readField);
  document.addEventListener('input', e => {
    if (e.target.id === 'distrange') setDist(+e.target.value); else readField(e.target);
  });
  document.addEventListener('change', e => {
    const t = e.target;
    /* tidy an out-of-range entry, but only after focus has settled: rewriting a
       field while focus is moving stops the next field accepting input */
    const tidy = v => { if (t.value !== String(v)) setTimeout(() => { if (document.activeElement !== t) t.value = v; }, 0); };
    if (t.id === 'hcp') { readField(t); tidy(S.hcp); }
    else if (t.dataset.carry) { readField(t); tidy(S.carry[t.dataset.carry] || ''); }
    else if (t.dataset.club) {
      commitFields();
      const id = t.dataset.club;
      S.bag = t.checked ? [...S.bag, id] : S.bag.filter(x => x !== id);
      S.welcomed = true; savedAt = Date.now(); render(true);
    }
  });
  /* tapping a filled-in number selects it, so typing replaces it */
  document.addEventListener('focusin', e => { if (e.target.matches('#hcp, [data-carry]')) setTimeout(() => { try { e.target.select(); } catch { /* not selectable */ } }, 0); });
  document.addEventListener('toggle', e => { const k = e.target.dataset && e.target.dataset.fold; if (k) { S.open[k] = e.target.open; save(); } }, true);
  window.addEventListener('pagehide', () => { commitFields(); save(); });
  window.addEventListener('popstate', e => { S.tab = (e.state && e.state.tab) || 'caddy'; render(false); });

  /* Swipe left for the next hole, right for the previous one. Left alone: the
     hole map (the ring is dragged there), anything that scrolls sideways, the
     distance slider, and the screen edges, which belong to the browser. */
  let sw = null;
  document.addEventListener('touchstart', e => {
    sw = null;
    if (S.tab !== 'caddy' || e.touches.length !== 1) return;
    const t = e.touches[0];
    if (t.clientX < 24 || t.clientX > window.innerWidth - 24) return;
    if (e.target.closest && e.target.closest('#holemap, .strip, input, table')) return;
    /* the plan steps only claim the swipe when there are enough of them to scroll */
    const st = e.target.closest && e.target.closest('.steps');
    if (st && st.scrollWidth > st.clientWidth + 2) return;
    sw = { x: t.clientX, y: t.clientY, at: Date.now() };
  }, { passive: true });
  document.addEventListener('touchend', e => {
    const s = sw; sw = null;
    if (!s || dragging || S.tab !== 'caddy') return;
    const t = e.changedTouches[0], dx = t.clientX - s.x, dy = t.clientY - s.y;
    if (Date.now() - s.at > 700 || Math.abs(dx) < 70 || Math.abs(dx) < 2.5 * Math.abs(dy)) return;
    actions[dx < 0 ? 'next' : 'prev']();
  }, { passive: true });
  document.addEventListener('touchcancel', () => { sw = null; });

  let toastTimer = 0;
  function toast(msg) {
    let el = $('#toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = msg; el.className = 'show';
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.className = ''; }, 2600);
  }

  history.replaceState({ tab: 'caddy' }, '');
  goHole(S.hole);
  autoWeather();
  document.addEventListener('visibilitychange', autoWeather);
  window.__caddy = { hazards, mapOrigin, geo, landings, S, plan, recommend, playsLike, bag, totals, windParts, airFactor, ledger, route, clubLedger, cur, shot: () => shot };
})();
