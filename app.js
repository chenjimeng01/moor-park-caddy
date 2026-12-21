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
  if (typeof GREENS !== 'undefined') S.greens = {};

  /* per-shot inputs, reset on each hole */
  let shot = { dist: 150, lie: 'fairway', slope: 0, touched: false };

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
  const PINS = { red: { name: 'Red', where: 'front', off: -10, colour: '#b8433f' },
    yellow: { name: 'Yellow', where: 'middle', off: 0, colour: '#e3b62f' },
    blue: { name: 'Blue', where: 'back', off: 10, colour: '#2f5d9b' } };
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
  function ledger(dist, lie, slope) {
    const parts = [
      [S.wind ? `Wind ${S.wind} mph, ${windWords()}` : '', windFactor()],
      [`${S.temp}°C, ${S.temp < STOCK_TEMP ? 'colder' : 'warmer'} than stock`, tempFactor()],
      ['Raining', S.rain ? 1.02 : 1],
      [SLOPE_NAME[slope] || '', 1 + 0.04 * slope],
      [LIE_NAME[lie] || '', LIE[lie]],
      [RELEASE_NAME[S.ground] || '', RELEASE[S.ground]],
    ];
    let run = dist;
    const rows = parts.filter(p => p[1] !== 1).map(([label, f]) => { const x = run * (f - 1); run *= f; return { label, x, yd: Math.round(x) }; });
    const plays = Math.round(run), gap = plays - dist - rows.reduce((s, r) => s + r.yd, 0);
    if (gap && rows.length) rows.reduce((m, r) => Math.abs(r.x) > Math.abs(m.x) ? r : m).yd += gap;
    return { plays, rows: rows.filter(r => r.yd) };
  }
  function aim(dist) {
    const c = windParts().cross, off = Math.round(dist * Math.abs(c) * 0.005);
    return off >= 2 ? `Aim ${off} yd ${c > 0 ? 'right' : 'left'}` : '';
  }
  function windWords() {
    const w = windParts();
    const a = Math.abs(w.head) >= 2 ? (w.head > 0 ? 'into you' : 'behind you') : '';
    const c = Math.abs(w.cross) >= 2 ? (w.cross > 0 ? 'from the right' : 'from the left') : '';
    return [a, c].filter(Boolean).join(' and ') || 'light';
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

  /* pick a club for an effective carry of `need` yards */
  function recommend(need, lie) {
    let clubs = bag();
    if (lie !== 'tee') clubs = clubs.filter(c => c.group !== 'Driver');
    if (lie === 'bunker') clubs = clubs.filter(c => c.group !== 'Woods');
    if (lie === 'deep') clubs = clubs.filter(c => c.group === 'Wedges' || c.m >= 5);
    if (!clubs.length) return null;
    const longest = clubs[0], shortest = clubs[clubs.length - 1];
    if (lie === 'bunker' && need <= 40) {
      const sand = clubs.filter(c => c.group === 'Wedges').sort((a, b) => Math.abs(a.yd - 80) - Math.abs(b.yd - 80))[0] || shortest;
      return { club: sand, how: 'Splash shot', detail: 'Open the face and take the sand an inch behind the ball.' };
    }
    if (need > longest.yd + 8) {
      return { club: longest, how: 'Out of reach', short: Math.round(need - longest.yd),
        detail: lie === 'deep' ? 'Take your medicine: advance it to the fairway and play from there.'
          : `Your longest club from here leaves about ${Math.round(need - longest.yd)} yd.` };
    }
    if (need < shortest.yd - 4) {
      if (need < 30) return { club: shortest, how: 'Chip or pitch', detail: 'Inside 30 yards: pick the landing spot, and run it if there is green to work with.' };
      const pct = Math.round(need / shortest.yd * 20) * 5;
      return { club: shortest, how: `About ${pct}% swing`, detail: 'A partial wedge. Shorten the backswing and keep the tempo.' };
    }
    /* smallest club that covers the number */
    let pick = longest;
    for (const c of clubs) if (c.yd >= need - 2) pick = c;
    const idx = clubs.indexOf(pick), spare = pick.yd - need;
    const shorter = clubs[idx + 1], longer = clubs[idx - 1];
    let how = 'Full swing', detail = '';
    if (spare < -2) { how = 'Hit it hard'; detail = 'It is all of your longest club from here.'; }
    else if (spare > 7) { how = 'Smooth swing'; if (shorter) detail = `Or a hard ${shorter.name} (${shorter.yd}).`; }
    else if (spare < 3 && longer) detail = `Between clubs? A smooth ${longer.name} (${longer.yd}) takes short out of play.`;
    return { club: pick, how, detail };
  }

  /* ---------- hole plan ---------- */
  function plan(i) {
    const clubs = bag(), h = HOLES[i], Y = yards(i), slope = h.slope || 0;
    if (!clubs.length) return null;
    const steps = [];
    if (par(i) === 3) {
      const need = playsLike(toPin(Y), 'tee', slope);
      steps.push({ label: 'Tee shot', rec: recommend(need, 'tee'), dist: toPin(Y), centre: Y, need, left: 0 });
      return { steps, on: 1 };
    }
    const fairway = clubs.filter(c => c.group !== 'Driver');
    const wf = airFactor();
    const reach = fairway.length ? fairway[0].yd / (wf * (1 + 0.04 * slope) * RELEASE[S.ground]) : 0;
    const wedge = [...fairway].sort((a, b) => Math.abs(a.yd - 100) - Math.abs(b.yd - 100))[0];
    const leave = wedge ? wedge.yd : 100;

    const driver = clubs.find(c => c.group === 'Driver');
    let teeClub = h.position && fairway.length ? fairway[0] : (driver || clubs[0]);
    let left = Y;
    let d = Math.min(Math.round(total(teeClub) / wf), left);
    left -= d;
    steps.push({ label: 'Tee shot', club: teeClub, dist: d, left,
      how: h.position ? 'For position' : '' });

    let guard = 0;
    while (left > reach + 8 && fairway.length && guard++ < 4) {
      const want = left - leave;
      const longest = fairway[0], far = Math.round(total(longest) / wf);
      let club = longest, go = far;
      if (want < far) {
        club = fairway[fairway.length - 1];
        for (const c of fairway) if (total(c) / wf >= want - 3) club = c;
        go = Math.min(Math.round(total(club) / wf), Math.round(want));
        if (want < 40) { go = 0; }
      }
      if (go <= 0) break;
      left -= go;
      steps.push({ label: 'Lay up', club, dist: go, left, how: left <= reach ? `Leaves a full ${wedge.name}` : '' });
    }
    const need = playsLike(toPin(left), 'fairway', slope);
    const rec = recommend(need, 'fairway');
    steps.push({ label: left < 30 ? 'Pitch' : 'Approach', rec, dist: toPin(left), centre: left, need, left: 0 });
    const twoShot = par(i) === 5 && steps.length === 2 && rec && rec.how !== 'Out of reach';
    return { steps, on: steps.length, twoShot, leave, wedge };
  }

  /* ---------- rendering ---------- */
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const seg = (act, value, options) => `<div class="seg" role="group">${options.map(([v, label, aria]) =>
    `<button data-act="${act}" data-v="${v}" aria-pressed="${String(v) === String(value)}"${aria ? ` aria-label="${aria}"` : ''}>${label}</button>`).join('')}</div>`;
  const rel = n => n === 0 ? 'E' : n > 0 ? '+' + n : '−' + Math.abs(n);

  function scoreName(i, strokes) {
    const d = strokes - par(i);
    if (strokes === 1) return 'Hole in one';
    return ({ '-3': 'Albatross', '-2': 'Eagle', '-1': 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Double bogey', 3: 'Triple bogey' })[d] || rel(d);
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

  function header() {
    const t = tee();
    return `<header class="top">
      <div class="brand">
        <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M13 35V6l15 6-15 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/><path d="M5 35c5-3 25-3 30 0" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>
        <div><strong>Moor Park</strong><span>High Course · Virtual Caddy</span></div>
      </div>
      <button class="teechip" data-act="tab" data-v="bag" aria-label="Playing from the ${t.name} tees, handicap ${S.hcp}. Change in Bag.">
        <i style="background:${t.colour}"></i>${t.name} · ${S.hcp}${S.comp ? '<b class="compchip">Comp</b>' : ''}
      </button>
    </header>`;
  }

  function stepRow(s, n) {
    const club = s.rec ? s.rec.club : s.club;
    const how = s.rec ? s.rec.how : s.how;
    let meta;
    if (s.rec) {
      const plays = Math.round(s.need);
      meta = `${s.dist} yd${plays !== s.dist ? ` · plays ${plays}` : ''}`;
    } else meta = `${s.dist} yd · leaves ${s.left}`;
    const a = aim(s.dist);
    return `<li>
      <span class="n">${n}</span>
      <div><small>${s.label}</small><strong>${club ? esc(club.name) : '—'}</strong>
        <em>${[how, a].filter(Boolean).join(' · ')}</em></div>
      <span class="yd">${meta}</span>
    </li>`;
  }

  function planCard(i) {
    const p = plan(i);
    if (!p) return `<section class="card"><h2>Game plan</h2><p class="muted">Add some clubs in Bag to get a plan.</p></section>`;
    const Y = yards(i);
    const bar = p.steps.map((s, k) => `<span style="flex:${Math.max(s.dist, Y * 0.08)}" class="${k === p.steps.length - 1 ? 'last' : ''}"><b>${esc((s.rec ? s.rec.club : s.club).short)}</b></span>`).join('');
    const sh = shotsOn(i), target = par(i) + sh, reg = p.on + 2;
    let goal;
    if (reg <= par(i)) goal = `On in ${p.on} and two putts is a ${scoreName(i, reg).toLowerCase()}${sh ? `, net ${scoreName(i, reg - sh).toLowerCase()}` : ''}.`;
    else if (reg <= target) goal = `On in ${p.on} and two putts makes ${reg}, which is a net ${scoreName(i, reg - sh).toLowerCase()} with your ${sh === 1 ? 'shot' : sh + ' shots'}.`;
    else goal = `This plays as a ${p.on}-shot hole for you. Two putts makes ${reg}; keep the big number off the card.`;
    const extra = p.twoShot ? `<p class="callout">In range in two. The safer play is a lay-up to ${p.leave} yd for a full ${esc(p.wedge.name)}.</p>` : '';
    return `<section class="card plan">
      <h2>Game plan</h2>
      <div class="bar" aria-hidden="true"><i class="teepeg"></i>${bar}<i class="pin"></i></div>
      <ol>${p.steps.map((s, k) => stepRow(s, k + 1)).join('')}</ol>
      ${extra}<p class="goal">${goal}</p>
    </section>`;
  }

  function shotResult() {
    if (S.comp) {
      const d = toPin(shot.dist);
      return `<div class="rec comp"><div><small>${pin().name} flag · ${pin().where} pin</small><strong>${d} yd</strong><span>${pinOff() ? `${Math.abs(pinOff())} yd ${pinOff() > 0 ? 'past' : 'short of'} the middle` : 'the middle of the green'}</span></div></div>`;
    }
    const d = toPin(shot.dist), need = playsLike(d, shot.lie, shot.slope);
    const r = recommend(need, shot.lie);
    if (!r) return `<p class="muted">Add some clubs in Bag to get a recommendation.</p>`;
    const lg = ledger(d, shot.lie, shot.slope), plays = lg.plays, diff = plays - d, a = aim(d);
    return `<div class="rec">
      <div><small>${r.how}</small><strong>${esc(r.club.name)}</strong><span>stock ${r.club.yd} yd</span></div>
      <div class="plays"><small>Plays like</small><strong>${plays}</strong><span>${diff ? (diff > 0 ? '+' : '−') + Math.abs(diff) + ' yd today' : 'true yardage'}</span></div>
    </div>
    <ul class="why" aria-label="How today changes this shot from your stock numbers">
      <li><span><i style="background:${pin().colour}"></i>${pin().name} flag, ${pin().where} pin${pinOff() ? ` (${pinOff() > 0 ? '+' : '−'}${Math.abs(pinOff())})` : ''}</span><b>${d}</b></li>
      ${lg.rows.map(x => `<li class="${x.yd > 0 ? 'up' : 'down'}"><span>${x.label}</span><b>${x.yd > 0 ? '+' : '−'}${Math.abs(x.yd)}</b></li>`).join('')}
      ${lg.rows.length ? '' : `<li class="flat"><span>Stock conditions: nothing to add or take off</span></li>`}
    </ul>
    ${a ? `<p class="aim">${a} for the crosswind</p>` : ''}
    ${r.detail ? `<p class="detail">${esc(r.detail)}</p>` : ''}
    ${GROUND_TIP[S.ground] && shot.lie !== 'tee' ? `<p class="detail">${GROUND_TIP[S.ground]}</p>` : ''}`;
  }

  const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const compass = d => COMPASS[Math.round(d / 45) % 8];
  const wxAge = () => S.wx && S.wx.at ? Math.round((Date.now() - S.wx.at) / 60000) : null;
  function condCard() {
    const w = windParts(), x = S.wx, live = S.wxMode === 'live', age = wxAge();
    let dir = '';
    if (S.wind && w.auto) dir = `<p class="muted auto">${compass(S.windFrom)} wind: ${windWords()} on this hole (worked out from ${w.src === 'gps' ? 'your GPS position' : 'the hole map'}). <button class="link" data-act="windhand">Set it by hand</button></p>`;
    else if (S.wind) dir = `<div class="row"><label>Direction</label>${seg('windDir', S.windDir, [['into', 'Into'], ['down', 'Behind'], ['l2r', 'L → R', 'Left to right'], ['r2l', 'R → L', 'Right to left']])}</div>`;
    const af = airFactor(), clubs = bag();
    const today = clubs.some(c => Math.round(c.yd / af) !== c.yd) ? `<h3>Your clubs on this hole today</h3>
      <ul class="today">${clubs.map(c => { const t = Math.round(c.yd / af); return `<li><span>${esc(c.short)}</span><b>${t}</b><s>${c.yd}</s></li>`; }).join('')}</ul>
      <p class="muted auto">Carry in today’s air, with your stock number struck through. Slope and lie come on top.</p>` : '';
    return `<section class="card cond">
      <h2>Conditions</h2>
      <div class="row"><label>Weather</label>${seg('wxmode', S.wxMode, [['live', 'Live'], ['hand', 'By hand']])}</div>
      ${wxErr ? `<p class="callout" role="alert">${wxErr}</p>` : ''}
      ${x ? `<p class="wx">${x.temp}°C · ${x.wind} mph from the ${compass(x.from)}${x.gust > x.wind + 4 ? `, gusting ${x.gust}` : ''} · ${x.rain3} mm of rain in 3 days
        <span>${wxBusy ? 'Updating…' : `Moor Park at ${x.time}${age != null && age >= 60 ? `, ${Math.round(age / 60)} h old` : ''}`}${wxBusy ? '' : ` · <button class="link" data-act="weather">Refresh</button>`}</span></p>`
        : `<p class="muted auto">${wxBusy ? 'Fetching the weather at Moor Park…' : live ? 'No live weather yet.' : 'Set today’s conditions below.'}${!wxBusy && live ? ` <button class="link" data-act="weather">Try again</button>` : ''}</p>`}
      <div class="row"><label id="lw">Wind</label>
        <div class="stepper" role="group" aria-labelledby="lw"><button data-act="wind" data-v="-2" aria-label="Less wind">−</button><output>${S.wind ? S.wind + ' mph' : 'Calm'}</output><button data-act="wind" data-v="2" aria-label="More wind">+</button></div></div>
      ${dir}
      <div class="row"><label id="lt">Temperature</label>
        <div class="stepper" role="group" aria-labelledby="lt"><button data-act="temp" data-v="-1" aria-label="Colder">−</button><output>${S.temp}°C</output><button data-act="temp" data-v="1" aria-label="Warmer">+</button></div></div>
      <div class="row"><label>Rain</label>${seg('rain', S.rain, [['false', 'Dry'], ['true', 'Raining']])}</div>
      <div class="row stack"><label>Ground</label>${seg('ground', S.ground, [['muddy', 'Muddy'], ['soft', 'Soft'], ['normal', 'Normal'], ['firm', 'Firm'], ['tight', 'Tight']])}</div>
      <p class="muted auto">${condSummary()}</p>
      ${today}
    </section>`;
  }
  const pctWords = f => { const n = Math.round((f - 1) * 100); return n ? `${Math.abs(n)}% ${n > 0 ? 'longer' : 'shorter'}` : ''; };
  function condSummary() {
    const roll = GROUND[S.ground] * (S.rain ? 0.5 : 1), p = pctWords(airFactor());
    return `Against a calm, dry ${STOCK_TEMP}°C day, shots on this hole play ${p || 'the same'} through the air. Run after landing: ${roll === 0 ? 'none' : roll < 0.7 ? 'very little' : roll <= 1 ? 'normal' : roll < 2 ? 'more than usual' : 'a lot'}.`;
  }
  function gpsBox() {
    const insecure = !window.isSecureContext || !navigator.geolocation;
    if (!gps.on) return `<div class="gps"><button class="btn ghost wide" data-act="gps">Use GPS for live yardage</button>
      ${gps.err ? `<p class="callout" role="alert">${gps.err}</p>` : insecure ? `<p class="muted">GPS only works when the site is opened over https.</p>` : ''}</div>`;
    const d = toGreen(), g = green();
    const from = gps.mark && gps.pos ? yardsBetween(gps.mark, gps.pos) : null;
    let main;
    if (!gps.pos) main = `<p class="muted">Finding your position… this is quicker out in the open.</p>`;
    else if (d != null && d > 900) main = `<p class="muted">You are ${d > 3000 ? (d / 1760).toFixed(1) + ' miles' : d + ' yd'} from hole ${S.hole + 1}’s green. Live yardage starts when you are on the hole.</p>`;
    else if (d != null) {
      const m = !S.greens[S.hole] && mapped();
      main = `<div class="live"><small>Middle of green · live</small><strong>${d}</strong><span>yd${gps.acc ? ` · GPS ±${Math.round(gps.acc * YD)} yd` : ''}</span>
        ${m ? `<p class="fcb"><span>Front <b>${yardsBetween(gps.pos, m.f)}</b></span><span>Back <b>${yardsBetween(gps.pos, m.b)}</b></span><span>Green is ${m.depth} yd deep</span></p>` : ''}</div>`;
    }
    else main = `<p class="muted">Hole ${S.hole + 1}’s green has not been marked yet. Stand in the middle of the green once and mark it; after that you get live yardage on this hole.</p>`;
    return `<div class="gps on">${main}
      <div class="gpsbtns">
        ${gps.pos && !mapped() ? `<button class="mini" data-act="markgreen">${g ? 'Re-mark green here' : 'Mark green here'}</button>` : ''}
        ${gps.pos ? `<button class="mini" data-act="markball">${gps.mark ? 'Clear shot measure' : 'Measure a shot'}</button>` : ''}
        <button class="mini" data-act="gps">Turn GPS off</button>
      </div>
      ${from != null ? `<p class="aim">${from} yd from where you hit</p>` : ''}</div>`;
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
    const p = plan(S.hole); if (!p) return [];
    let cum = 0;
    return p.steps.map((s, k) => {
      cum += (s.centre != null ? s.centre : s.dist) / YD;
      return { pt: k === p.steps.length - 1 ? g.green : along(g.play, cum), club: (s.rec ? s.rec.club : s.club) };
    });
  }
  function target(g) {
    const key = g.key;
    if (tgt.key !== key) tgt = { key, pt: null, moved: false };
    if (!tgt.moved) {
      /* in competition mode the ring must not start on a club-based landing spot */
      const l = S.comp ? [] : landings(g);
      tgt.pt = l.length ? l[0].pt : par(S.hole) === 3 ? g.green : along(g.play, yards(S.hole) / YD * 0.55);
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
    const from = o.gps ? 'from you' : 'from the tee';
    let club = '';
    if (d2 <= 12) {
      const r = recommend(playsLike(toPin(d1), o.gps ? 'fairway' : 'tee', HOLES[S.hole].slope || 0), o.gps ? 'fairway' : 'tee');
      if (r) club = `<strong>${esc(r.club.name)}</strong> to the green · ${r.how.toLowerCase()}`;
    } else {
      const c = clubTo(d1, !o.gps);
      if (c) club = c.short ? `Out of reach: your ${esc(c.club.name)} goes about ${c.reach} yd`
        : c.partial ? `<strong>${esc(c.club.name)}</strong>, eased off (a full one goes ${c.reach} yd)`
        : `<strong>${esc(c.club.name)}</strong> · goes about ${c.reach} yd`;
    }
    return `<p class="nums"><span><b>${d1}</b> yd ${from}</span><span><b>${d2}</b> yd left to the middle</span></p>
      ${S.comp ? '' : `<p class="mapclub">${club}</p>`}
      ${d2 > 12 && d2 <= 300 ? `<button class="mini" data-act="usemap" data-v="${d2}">Use ${d2} yd in the shot calculator</button>` : ''}`;
  }
  function overlay(g) {
    const o = mapOrigin(g), t = target(g), l = landings(g);
    const path = [g.tee, ...l.map(x => x.pt)].map(p => p.map(n => n.toFixed(1)).join(',')).join(' ');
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
      <h2>Hole map <span class="count">drag the target</span></h2>
      <svg id="holemap" viewBox="${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}" role="img" aria-label="Map of hole ${S.hole + 1} with a draggable target">
        <rect class="m-bg" x="${x}" y="${y}" width="${w}" height="${h}"/>
        ${shapes}
        <rect class="teemark" x="${(g.tee[0] - 5).toFixed(1)}" y="${(g.tee[1] - 2.5).toFixed(1)}" width="10" height="5" rx="1.5" fill="${tc}"/>
        <g class="flagmark" transform="translate(${g.green[0].toFixed(1)},${g.green[1].toFixed(1)})"><line y2="-13"/><path d="M0-13l8 3-8 3z" fill="${pin().colour}"/></g>
        <g id="overlay">${overlay(g)}</g>
      </svg>
      <div id="mapread" aria-live="polite">${mapReadout(g)}</div>
      <p class="muted">Drag the ring, or tap the map, to measure to any spot. ${tgt.moved ? `<button class="link inline" data-act="resetmap">${S.comp ? 'Reset' : 'Back to the plan'}</button>` : S.comp ? '' : 'Numbered dots are where the game plan lands each shot.'}</p>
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
  function bookCard() {
    const g = geo();
    if (!g) return '';
    const o = mapOrigin(g), hz = hazards(g, o), m = mapped();
    const gd = p => yd(o.pt, g.toXY(p));
    return `<section class="card book">
      <h2>Yardage book <span class="count">${o.gps ? 'from where you are' : 'from the ' + tee().name + ' tee'}</span></h2>
      ${m ? `<p class="fmb"><span>Front <b>${gd(m.f)}</b></span><span>Middle <b>${gd(m.c)}</b></span><span>Back <b>${gd(m.b)}</b></span></p>` : ''}
      ${hz.length ? `<table><thead><tr><th>Hazard</th><th>Side</th><th>Reach</th><th>Carry</th></tr></thead><tbody>
        ${hz.map(h => `<tr><th>${h.what}</th><td>${h.side}</td><td>${h.reach}</td><td>${h.carry}</td></tr>`).join('')}</tbody></table>
        <p class="muted">Reach is the front edge, carry is the yardage that clears it. Straight-line yards${o.gps ? '' : ', so turn on GPS to get them from your ball'}.</p>`
        : `<p class="muted">No bunkers or water mapped between you and the green.</p>`}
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
    const strip = ALL.map(k => `<button data-act="hole" data-v="${k}" class="${S.scores[k] ? 'done' : ''}" aria-current="${k === i}" aria-label="Hole ${k + 1}">${k + 1}</button>`).join('');
    const welcome = S.welcomed ? '' : `<section class="welcome">
        <p><strong>Welcome.</strong> Advice is based on a ${S.hcp} handicap from the ${tee().name} tees. Set your own handicap, tees and club distances for personal numbers.</p>
        <div><button class="btn" data-act="setup">Set up my bag</button><button class="link" data-act="dismiss">Not now</button></div>
      </section>`;
    /* front / middle / back: live from GPS when on the hole, otherwise from the tee */
    const m = mapped(), live = toGreen() != null && toGreen() <= 900 && m && !S.greens[i];
    const half = m ? Math.round(m.depth / 2) : 14;
    const fmb = live ? [yardsBetween(gps.pos, m.f), toGreen(), yardsBetween(gps.pos, m.b)] : [yards(i) - half, yards(i), yards(i) + half];
    const g = geo(), p = plan(i);
    const planDigest = p ? p.steps.map(s => (s.rec ? s.rec.club : s.club).short).join(' → ') : '';
    const hz = g ? hazards(g, mapOrigin(g)).length : 0;
    const net = Math.round((airFactor() - 1) * 100);
    const condDigest = `${S.wind ? S.wind + ' mph' : 'Calm'} · ${S.temp}°C${S.rain ? ' · rain' : ''} · ${S.ground}${net ? ` · <b class="${net > 0 ? 'up' : 'down'}">${net > 0 ? '+' : '−'}${Math.abs(net)}%</b>` : ''}`;
    const compNote = S.comp ? `<section class="compnote"><p><strong>Competition mode.</strong> Distances only: no club advice, plays-like numbers, wind or slope.</p><button class="link" data-act="tab" data-v="bag">Change</button></section>` : '';
    return `${welcome}${compNote}
    <nav class="strip" aria-label="Holes">${strip}</nav>
    <section class="hero">
      <button class="arrow" data-act="prev" aria-label="Previous hole" ${i === 0 ? 'disabled' : ''}>‹</button>
      <div>
        <small>Hole</small><h1>${i + 1}</h1>
        <p>Par ${par(i)} <span>·</span> ${yards(i)} yd <span>·</span> SI ${si(i)}${sh ? ` <span>·</span> ${sh} ${sh === 1 ? 'shot' : 'shots'}` : ''}</p>
        <div class="fmbh" aria-label="Yards to the green ${live ? 'from you' : 'from the tee'}">
          <span><small>Front</small><b>${fmb[0]}</b></span><span class="mid"><small>Middle</small><b>${fmb[1]}</b></span><span><small>Back</small><b>${fmb[2]}</b></span>
        </div>
        <p class="src">${live ? 'Live from your position' : 'From the ' + tee().name + ' tee'}</p>
      </div>
      <button class="arrow" data-act="next" aria-label="Next hole" ${i === 17 ? 'disabled' : ''}>›</button>
    </section>

    <section class="card flag">
      <div class="seg tees" role="group" aria-label="Flag on this green">${Object.entries(PINS).map(([k, pn]) =>
        `<button data-act="pin" data-v="${k}" aria-pressed="${pin() === pn}"><i style="background:${pn.colour}"></i>${pn.name} · ${pn.where}</button>`).join('')}</div>
    </section>

    <section class="card shot">
      <h2>Your shot</h2>
      <div id="gpsbox">${gpsBox()}</div>
      <div class="dist">
        <button data-act="dist" data-v="-10" aria-label="10 yards less">−10</button><button data-act="dist" data-v="-1" aria-label="1 yard less">−1</button>
        <output id="distout"><strong>${shot.dist}</strong> yd to middle of green</output>
        <button data-act="dist" data-v="1" aria-label="1 yard more">+1</button><button data-act="dist" data-v="10" aria-label="10 yards more">+10</button>
      </div>
      <div id="shotresult" aria-live="polite">${shotResult()}</div>
      <input id="distrange" type="range" min="5" max="300" value="${shot.dist}" aria-label="Distance to the middle of the green in yards">
      ${S.comp ? '' : `<div class="row"><label>Lie</label>${seg('lie', shot.lie, [['tee', 'Tee'], ['fairway', 'Fairway'], ['rough', 'Rough'], ['deep', 'Deep'], ['bunker', 'Sand']])}</div>
      <div class="row"><label>Slope</label>${seg('slope', shot.slope, [[-2, '↓↓', 'Steeply downhill'], [-1, '↓', 'Downhill'], [0, 'Level'], [1, '↑', 'Uphill'], [2, '↑↑', 'Steeply uphill']])}</div>`}
    </section>
    ${S.comp ? '' : fold(condCard(), 'cond', condDigest)}

    <section class="card score">
      <div class="stepper big" role="group" aria-label="Strokes on hole ${i + 1}">
        <button data-act="score" data-v="-1" aria-label="One fewer stroke" ${sc ? '' : 'disabled'}>−</button>
        <output>${sc ? `<strong>${sc}</strong><span>${scoreName(i, sc)}${sh ? ` · net ${sc - sh}` : ''} · ${points(i)} pt${points(i) === 1 ? '' : 's'}</span>` : `<strong>–</strong><span>Your score · tap +</span>`}</output>
        <button data-act="score" data-v="1" aria-label="One more stroke">+</button>
      </div>
      <button class="btn wide" data-act="${i === 17 ? 'tab' : 'next'}" data-v="card">${i === 17 ? 'View scorecard' : `Hole ${i + 2} →`}</button>
    </section>

    ${fold(mapCard(), 'map', '', true)}
    ${S.comp ? '' : fold(planCard(i), 'plan', planDigest)}
    ${fold(bookCard(), 'book', hz ? hz + (hz === 1 ? ' hazard' : ' hazards') : '')}
    ${fold(`<section class="card notes">
      <h2>Caddy’s notes</h2>
      <dl><dt>${par(i) === 3 ? 'The hole' : 'Off the tee'}</dt><dd>${h.tee}</dd>
      <dt>${par(i) === 3 ? 'The green' : 'Into the green'}</dt><dd>${h.approach}</dd></dl>
      ${h.note ? `<p class="callout">${h.note}</p>` : ''}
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
      return `<tr data-act="hole" data-v="${i}" tabindex="0" role="button" aria-label="Go to hole ${i + 1}">
        <th>${i + 1}</th><td>${yards(i)}</td><td>${par(i)}</td><td>${si(i)}</td>
        <td>${'•'.repeat(shotsOn(i))}</td><td class="sc"><span class="${cls}">${sc || ''}</span></td>
        <td>${sc ? sc - shotsOn(i) : ''}</td><td>${sc ? points(i) : ''}</td></tr>`;
    };
    const sum = (label, r) => { const t = totals(r); return `<tr class="sum"><th>${label}</th><td>${t.yards}</td><td>${t.cardPar}</td><td></td><td>${t.shots}</td><td>${t.gross || ''}</td><td>${t.played ? t.net : ''}</td><td>${t.played ? t.pts : ''}</td></tr>`; };
    const t = totals(ALL);
    const head = `<tr><th>Hole</th><th>Yds</th><th>Par</th><th>SI</th><th>Shots</th><th>Score</th><th>Net</th><th>Pts</th></tr>`;
    return `<section class="summary">
      <div><small>Gross</small><strong>${t.played ? t.gross : '–'}</strong><span>${t.played ? rel(t.gross - t.par) : ''}</span></div>
      <div><small>Net</small><strong>${t.played ? t.net : '–'}</strong><span>${t.played ? rel(t.net - t.par) : ''}</span></div>
      <div><small>Stableford</small><strong>${t.played ? t.pts : '–'}</strong><span>${t.played ? 'points' : ''}</span></div>
    </section>
    <p class="muted centre">${t.played ? `${t.played} of 18 holes played` : 'No scores yet. Enter them hole by hole on the Caddy tab.'} · ${tee().name} tees · handicap ${S.hcp}</p>
    <section class="card tablewrap"><table>
      <thead>${head}</thead>
      <tbody>${ALL.slice(0, 9).map(row).join('')}${sum('Out', ALL.slice(0, 9))}
      ${ALL.slice(9).map(row).join('')}${sum('In', ALL.slice(9))}${sum('Total', ALL)}</tbody>
    </table></section>
    <button class="btn ghost wide" data-act="newround" ${t.played ? '' : 'disabled'}>Start a new round</button>`;
  }

  function bagView() {
    const groups = ['Driver', 'Woods', 'Hybrids', 'Irons', 'Wedges'];
    const full = S.bag.length >= MAX_CLUBS;
    const list = groups.map(g => `<h3>${g}</h3><ul class="clubs">${CLUBS.filter(c => c.group === g).map(c => {
      const on = S.bag.includes(c.id);
      return `<li class="${on ? 'on' : ''}">
        <label><input type="checkbox" data-club="${c.id}" ${on ? 'checked' : ''} ${!on && full ? 'disabled' : ''}><span>${c.name}</span></label>
        <input type="number" inputmode="numeric" min="10" max="400" data-carry="${c.id}" value="${S.carry[c.id] || ''}" placeholder="${estCarry(c)}" aria-label="${c.name} carry in yards" ${on ? '' : 'disabled'}>
      </li>`;
    }).join('')}</ul>`).join('');
    return `<section class="card form">
      <h2>Your golfer</h2>
      <div class="row"><label for="hcp">Playing handicap</label>
        <div class="stepper" role="group"><button data-act="hcp" data-v="-1" aria-label="Lower handicap">−</button><input id="hcp" type="number" inputmode="numeric" min="0" max="54" value="${S.hcp}"><button data-act="hcp" data-v="1" aria-label="Higher handicap">+</button></div></div>
      <div class="row"><label>Tees</label><div class="seg tees" role="group">${TEES.map(t =>
        `<button data-act="tee" data-v="${t.id}" aria-pressed="${t.id === S.tee}"><i style="background:${t.colour}"></i>${t.name}</button>`).join('')}</div></div>
      <p class="muted">${tee().name} tees: ${totals(ALL).yards} yards, par ${totals(ALL).cardPar}. Shots are given by stroke index${tee().card ? ' on the Red card' : ''}.</p>
      <div class="row"><label>Competition mode</label>${seg('comp', S.comp, [['false', 'Off'], ['true', 'On']])}</div>
      <p class="muted">${S.comp ? 'On: the caddy shows distances only. Club advice, the game plan, plays-like numbers, wind, slope and conditions are hidden.' : 'Turn on for medals and other competitions. It hides everything except distances.'} The Rules of Golf (Rule 4.3) allow distance information but not a device that recommends a club or works out wind and slope. A competition can also ban distance devices altogether, so check the local rules.</p>
    </section>
    <section class="card form">
      <h2>Your bag <span class="count">${S.bag.length + 1} / 14</span></h2>
      <p class="muted">Tick the clubs you carry and enter your stock carry in yards: a normal full swing on a calm, dry day around ${STOCK_TEMP}°C. The caddy adjusts from there for wind, temperature, rain, ground, slope and lie. Blank uses an estimate for your handicap. The putter is always in the bag.</p>
      ${list}
      <button class="btn ghost wide" data-act="resetbag">Reset to the standard set</button>
    </section>
    <section class="savebar">
      ${storageOk ? `<p id="savenote" class="muted centre">${savedAt ? 'Saved on this device ✓' : 'Changes save on this device as you make them.'}</p>`
        : `<p class="callout" role="alert">This browser is not letting the site store anything (private browsing or blocked site data), so your handicap and distances will be lost when you close the page.</p>`}
      <button class="btn wide" data-act="savebag">Save and go to the caddy</button>
    </section>`;
  }

  function render(keepScroll) {
    const y = window.scrollY;
    const views = { caddy: caddyView, card: cardView, bag: bagView };
    const tabs = [['caddy', 'Caddy', '<path d="M6 21V4l11 4.5L6 13"/><path d="M3 21h10"/>'],
      ['card', 'Scorecard', '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>'],
      ['bag', 'Bag', '<path d="M8 8h8l1 13H7z"/><path d="M10 8V3M14 8V4"/>']];
    $('#app').innerHTML = `${header()}<main class="${S.tab}">${views[S.tab]()}</main>
      <p class="foot">Unofficial guide. Yardages from the club scorecard; distances are rules of thumb, so check the card and markers on the day. Maps and green positions © OpenStreetMap contributors.</p>
      <nav class="tabs" aria-label="Sections">${tabs.map(([v, label, icon]) =>
        `<button data-act="tab" data-v="${v}" aria-current="${S.tab === v ? 'page' : 'false'}"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>${label}</button>`).join('')}</nav>`;
    window.scrollTo(0, keepScroll ? y : 0);
    save();
  }

  /* the distance the shot card opens on: the plan's approach, or in competition
     mode a number that owes nothing to club choice */
  function startDist() {
    if (S.comp) return par(S.hole) === 3 ? Math.min(300, yards(S.hole)) : 150;
    const p = plan(S.hole), last = p && p.steps[p.steps.length - 1];
    return last ? Math.max(5, Math.min(300, last.centre)) : 150;
  }
  function goHole(i) {
    S.hole = Math.max(0, Math.min(17, i)); S.tab = 'caddy';
    shot = { dist: startDist(), lie: par(S.hole) === 3 ? 'tee' : 'fairway', slope: HOLES[S.hole].slope || 0 };
    const d = toGreen();
    if (d != null && d <= 900) { shot.dist = Math.max(5, Math.min(300, d)); shot.touched = true; }
    render(false);
  }
  /* keep the calculator on the plan's approach number until the player changes it */
  function syncShot() {
    if (shot.touched || S.comp) return;
    const p = plan(S.hole), last = p && p.steps[p.steps.length - 1];
    if (last) shot.dist = Math.max(5, Math.min(300, last.centre));
  }
  function setDist(v) {
    shot.dist = Math.max(5, Math.min(300, Math.round(v))); shot.touched = true;
    $('#distout').innerHTML = `<strong>${shot.dist}</strong> yd to middle of green`;
    $('#distrange').value = shot.dist;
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
      wxErr = S.wx ? 'Could not update the weather, so these are the last numbers. Check your signal or set them by hand.'
        : 'Could not fetch the weather. Check your signal, or set the conditions by hand.';
    }
    wxBusy = false; syncShot();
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
    if (d != null && d <= 900) { shot.dist = Math.max(5, Math.min(300, d)); shot.touched = true; }
    const el = document.activeElement, busy = el && el.matches && el.matches('input');
    clearTimeout(drawTimer);
    if (S.tab !== 'caddy' || !gps.on) return;
    const wait = 2000 - (Date.now() - lastDraw);
    if (!force && (busy || dragging || wait > 0)) { drawTimer = setTimeout(() => onFix(false), Math.max(wait, 500)); return; }
    lastDraw = Date.now(); render(true);
  }
  function startGps() {
    if (!navigator.geolocation || !window.isSecureContext) { gps.err = 'GPS is not available here. Open the site over https on your phone.'; return render(true); }
    gps.on = true; gps.err = '';
    gps.watch = navigator.geolocation.watchPosition(p => {
      gps.pos = [p.coords.latitude, p.coords.longitude]; gps.acc = p.coords.accuracy; onFix(false);
    }, e => {
      /* a dropped fix is normal on the course: keep watching unless permission was refused */
      if (e.code === 1) stopGps('Location permission was refused. Allow it for this site in your browser settings.');
    }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
    render(true);
  }
  function stopGps(err) {
    if (gps.watch != null) navigator.geolocation.clearWatch(gps.watch);
    clearTimeout(drawTimer);
    gps = { on: false, pos: null, acc: null, err: err || '', mark: null, watch: null };
    shot.touched = false; syncShot(); render(true);
  }

  /* ---------- events ---------- */
  const actions = {
    tab: v => { if (v !== S.tab) history.pushState({ tab: v }, ''); S.tab = v; render(false); },
    hole: v => goHole(+v),
    prev: () => goHole(S.hole - 1),
    next: () => goHole(S.hole + 1),
    setup: () => { S.welcomed = true; history.pushState({ tab: 'bag' }, ''); S.tab = 'bag'; render(false); },
    dismiss: () => { S.welcomed = true; render(true); },
    wind: v => { S.wind = Math.max(0, Math.min(40, S.wind + +v)); S.wxMode = 'hand'; syncShot(); render(true); },
    windDir: v => { S.windDir = v; S.windFrom = null; S.wxMode = 'hand'; syncShot(); render(true); },
    windhand: () => { S.windFrom = null; S.wxMode = 'hand'; syncShot(); render(true); },
    wxmode: v => { S.wxMode = v === 'hand' ? 'hand' : 'live'; if (S.wxMode === 'live') fetchWeather(); else render(true); },
    ground: v => { S.ground = v; S.groundBy = Date.now(); syncShot(); render(true); },
    temp: v => { S.temp = Math.max(-5, Math.min(40, S.temp + +v)); S.wxMode = 'hand'; syncShot(); render(true); },
    pin: v => { S.pins[S.hole] = v; render(true); },
    rain: v => { S.rain = v === 'true'; S.wxMode = 'hand'; syncShot(); render(true); },
    weather: () => { S.wxMode = 'live'; fetchWeather(); },
    gps: () => (gps.on ? stopGps() : startGps()),
    markgreen: () => { if (gps.pos) { S.greens[S.hole] = gps.pos.map(n => +n.toFixed(6)); onFix(true); } },
    markball: () => { gps.mark = gps.mark ? null : gps.pos; render(true); },
    lie: v => { shot.lie = v; render(true); },
    slope: v => { shot.slope = +v; render(true); },
    dist: v => setDist(shot.dist + +v),
    score: v => {
      const cur = S.scores[S.hole];
      const next = cur ? cur + +v : par(S.hole);
      if (next < 1) delete S.scores[S.hole]; else S.scores[S.hole] = Math.min(15, next);
      render(true);
    },
    hcp: v => { S.hcp = Math.max(0, Math.min(54, S.hcp + +v)); S.welcomed = true; render(true); },
    tee: v => { S.tee = v; S.welcomed = true; render(true); },
    comp: v => { commitFields(); S.comp = v === 'true'; tgt.moved = false; if (toGreen() == null || toGreen() > 900) { shot.touched = false; shot.dist = startDist(); } render(true); toast(S.comp ? 'Competition mode on: distances only' : 'Competition mode off'); },
    resetbag: () => { if (confirm('Reset your clubs and distances to the standard set?')) { S.bag = [...DEFAULT_BAG]; S.carry = {}; render(true); } },
    savebag: () => { commitFields(); S.welcomed = true; save(); goHole(S.hole); toast(storageOk ? 'Saved: handicap ' + S.hcp + ', ' + (S.bag.length + 1) + ' clubs' : 'Could not save on this device'); },
    usemap: v => { shot.dist = Math.max(5, Math.min(300, +v)); shot.touched = true; shot.lie = 'fairway'; render(true); toast('Shot calculator set to ' + shot.dist + ' yd'); },
    resetmap: () => { tgt.moved = false; render(true); },
    newround: () => { if (confirm('Clear all scores and start a new round?')) { S.scores = {}; S.pins = {}; S.hole = 0; goHole(0); } },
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
      const chip = $('.teechip'); if (chip) chip.lastChild.textContent = `${tee().name} · ${S.hcp}`;
    } else if (t.dataset.carry) {
      const n = Math.round(+t.value);
      if (n >= 10 && n <= 400) S.carry[t.dataset.carry] = n; else delete S.carry[t.dataset.carry];
    } else return false;
    S.welcomed = true; save(); savedAt = Date.now();
    const note = $('#savenote'); if (note) note.textContent = 'Saved on this device ✓';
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
  window.__caddy = { hazards, mapOrigin, geo, landings, S, plan, recommend, playsLike, bag, totals, windParts, airFactor, ledger };
})();
