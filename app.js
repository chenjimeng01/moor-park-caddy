/* Moor Park · High Course — Virtual Caddy */
(() => {
  'use strict';

  /* ---------- state ---------- */
  const KEY = 'moorpark.caddy.v1';
  const defaults = () => ({
    tab: 'caddy', hole: 0, tee: 'yellow', hcp: 18, name: '',
    bag: [...DEFAULT_BAG], carry: {}, scores: {},
    wind: 0, windDir: 'into', ground: 'normal', cold: false,
    welcomed: false,
  });
  let S = defaults();
  try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* first visit */ }
  if (!YARDS[S.tee]) S.tee = 'yellow';
  S.bag = S.bag.filter(id => CLUBS.some(c => c.id === id));
  S.hole = Math.max(0, Math.min(17, S.hole | 0));

  /* per-shot inputs, reset on each hole */
  let shot = { dist: 150, lie: 'fairway', slope: 0, touched: false };

  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private mode */ } };

  /* ---------- course helpers ---------- */
  const tee = () => TEES.find(t => t.id === S.tee);
  const par = i => PARS[tee().card][i];
  const si = i => STROKE_INDEX[tee().card][i];
  const yards = i => YARDS[S.tee][i];
  const shotsOn = i => Math.floor(S.hcp / 18) + (si(i) <= S.hcp % 18 ? 1 : 0);
  const points = i => S.scores[i] ? Math.max(0, 2 + par(i) + shotsOn(i) - S.scores[i]) : 0;

  /* ---------- clubs ---------- */
  const estCarry = c => Math.round(c.carry * (1 + (12 - Math.min(S.hcp, 42)) / 12 * (0.082 - 0.047 * c.m / 12)));
  const carryOf = c => Number(S.carry[c.id]) || estCarry(c);
  const bag = () => CLUBS.filter(c => S.bag.includes(c.id))
    .map(c => ({ ...c, yd: carryOf(c) })).sort((a, b) => b.yd - a.yd);
  const ROLL = { Driver: 0.07, Woods: 0.05, Hybrids: 0.04, Irons: 0.03, Wedges: 0 };
  const GROUND = { soft: 0, normal: 1, firm: 2 };
  const total = c => Math.round(c.yd * (1 + ROLL[c.group] * GROUND[S.ground]));

  /* ---------- playing conditions ---------- */
  const LIE = { tee: 1, fairway: 1, rough: 1.05, deep: 1.15, bunker: 1.1 };
  function windFactor() {
    if (!S.wind) return 1;
    if (S.windDir === 'into') return 1 + 0.01 * S.wind;
    if (S.windDir === 'down') return 1 - 0.005 * S.wind;
    return 1 + 0.002 * S.wind;
  }
  /* how far a shot of `dist` yards effectively plays */
  const playsLike = (dist, lie, slope) =>
    dist * windFactor() * (1 + 0.04 * slope) * LIE[lie] * (S.cold ? 1.03 : 1);
  function aim(dist) {
    if (!S.wind || (S.windDir !== 'l2r' && S.windDir !== 'r2l')) return '';
    const off = Math.round(dist * S.wind * 0.005);
    return off >= 2 ? `Aim ${off} yd ${S.windDir === 'l2r' ? 'left' : 'right'}` : '';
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
      const need = playsLike(Y, 'tee', slope);
      steps.push({ label: 'Tee shot', rec: recommend(need, 'tee'), dist: Y, need, left: 0 });
      return { steps, on: 1 };
    }
    const fairway = clubs.filter(c => c.group !== 'Driver');
    const wf = windFactor() * (S.cold ? 1.03 : 1);
    const reach = fairway.length ? fairway[0].yd / (wf * (1 + 0.04 * slope)) : 0;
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
    const need = playsLike(left, 'fairway', slope);
    const rec = recommend(need, 'fairway');
    steps.push({ label: left < 30 ? 'Pitch' : 'Approach', rec, dist: left, need, left: 0 });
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
        <i style="background:${t.colour}"></i>${t.name} · ${S.hcp}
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
    const need = playsLike(shot.dist, shot.lie, shot.slope);
    const r = recommend(need, shot.lie);
    if (!r) return `<p class="muted">Add some clubs in Bag to get a recommendation.</p>`;
    const plays = Math.round(need), diff = plays - shot.dist, a = aim(shot.dist);
    return `<div class="rec">
      <div><small>${r.how}</small><strong>${esc(r.club.name)}</strong><span>carries ${r.club.yd} yd</span></div>
      <div class="plays"><small>Plays like</small><strong>${plays}</strong><span>${diff ? (diff > 0 ? '+' : '−') + Math.abs(diff) + ' yd' : 'true yardage'}</span></div>
    </div>
    ${a ? `<p class="aim">${a} for the crosswind</p>` : ''}
    ${r.detail ? `<p class="detail">${esc(r.detail)}</p>` : ''}`;
  }

  function caddyView() {
    const i = S.hole, h = HOLES[i], sh = shotsOn(i), sc = S.scores[i];
    const strip = ALL.map(k => `<button data-act="hole" data-v="${k}" class="${S.scores[k] ? 'done' : ''}" aria-current="${k === i}" aria-label="Hole ${k + 1}">${k + 1}</button>`).join('');
    const welcome = S.welcomed ? '' : `<section class="welcome">
        <p><strong>Welcome.</strong> Advice is based on a ${S.hcp} handicap from the ${tee().name} tees. Set your own handicap, tees and club distances for personal numbers.</p>
        <div><button class="btn" data-act="setup">Set up my bag</button><button class="link" data-act="dismiss">Not now</button></div>
      </section>`;
    return `${welcome}
    <nav class="strip" aria-label="Holes">${strip}</nav>
    <section class="hero">
      <button class="arrow" data-act="prev" aria-label="Previous hole" ${i === 0 ? 'disabled' : ''}>‹</button>
      <div>
        <small>Hole</small><h1>${i + 1}</h1>
        <p>Par ${par(i)} <span>·</span> ${yards(i)} yd <span>·</span> SI ${si(i)}</p>
        <p class="pill">${sh ? `You receive ${sh} ${sh === 1 ? 'shot' : 'shots'}` : 'No shots here'}</p>
      </div>
      <button class="arrow" data-act="next" aria-label="Next hole" ${i === 17 ? 'disabled' : ''}>›</button>
    </section>

    <section class="card notes">
      <h2>Caddy’s notes</h2>
      <dl><dt>${par(i) === 3 ? 'The hole' : 'Off the tee'}</dt><dd>${h.tee}</dd>
      <dt>${par(i) === 3 ? 'The green' : 'Into the green'}</dt><dd>${h.approach}</dd></dl>
      ${h.note ? `<p class="callout">${h.note}</p>` : ''}
    </section>

    <section class="card cond">
      <h2>Conditions</h2>
      <div class="row"><label id="lw">Wind</label>
        <div class="stepper" role="group" aria-labelledby="lw"><button data-act="wind" data-v="-2" aria-label="Less wind">−</button><output>${S.wind ? S.wind + ' mph' : 'Calm'}</output><button data-act="wind" data-v="2" aria-label="More wind">+</button></div></div>
      ${S.wind ? `<div class="row"><label>Direction</label>${seg('windDir', S.windDir, [['into', 'Into'], ['down', 'Behind'], ['l2r', 'L → R', 'Left to right'], ['r2l', 'R → L', 'Right to left']])}</div>` : ''}
      <div class="row"><label>Ground</label>${seg('ground', S.ground, [['soft', 'Soft'], ['normal', 'Normal'], ['firm', 'Firm']])}</div>
      <div class="row"><label>Cold day</label>${seg('cold', S.cold, [['false', 'No'], ['true', 'Yes']])}</div>
    </section>

    ${planCard(i)}

    <section class="card shot">
      <h2>Shot calculator</h2>
      <div class="dist">
        <button data-act="dist" data-v="-10" aria-label="10 yards less">−10</button><button data-act="dist" data-v="-1" aria-label="1 yard less">−1</button>
        <output id="distout"><strong>${shot.dist}</strong> yd to the pin</output>
        <button data-act="dist" data-v="1" aria-label="1 yard more">+1</button><button data-act="dist" data-v="10" aria-label="10 yards more">+10</button>
      </div>
      <input id="distrange" type="range" min="5" max="300" value="${shot.dist}" aria-label="Distance to the pin in yards">
      <div class="row"><label>Lie</label>${seg('lie', shot.lie, [['tee', 'Tee'], ['fairway', 'Fairway'], ['rough', 'Rough'], ['deep', 'Deep'], ['bunker', 'Sand']])}</div>
      <div class="row"><label>Slope</label>${seg('slope', shot.slope, [[-2, '↓↓', 'Steeply downhill'], [-1, '↓', 'Downhill'], [0, 'Level'], [1, '↑', 'Uphill'], [2, '↑↑', 'Steeply uphill']])}</div>
      <div id="shotresult" aria-live="polite">${shotResult()}</div>
    </section>

    <section class="card score">
      <h2>Your score</h2>
      <div class="stepper big" role="group" aria-label="Strokes on hole ${i + 1}">
        <button data-act="score" data-v="-1" aria-label="One fewer stroke" ${sc ? '' : 'disabled'}>−</button>
        <output>${sc ? `<strong>${sc}</strong><span>${scoreName(i, sc)}${sh ? ` · net ${sc - sh}` : ''} · ${points(i)} pt${points(i) === 1 ? '' : 's'}</span>` : `<strong>–</strong><span>Tap + to enter</span>`}</output>
        <button data-act="score" data-v="1" aria-label="One more stroke">+</button>
      </div>
      <button class="btn wide" data-act="${i === 17 ? 'tab' : 'next'}" data-v="card">${i === 17 ? 'View scorecard' : `Hole ${i + 2} →`}</button>
    </section>`;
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
    </section>
    <section class="card form">
      <h2>Your bag <span class="count">${S.bag.length + 1} / 14</span></h2>
      <p class="muted">Tick the clubs you carry and enter your own carry distance in yards. Blank uses an estimate for your handicap. The putter is always in the bag.</p>
      ${list}
      <button class="btn ghost wide" data-act="resetbag">Reset to the standard set</button>
    </section>`;
  }

  function render(keepScroll) {
    const y = window.scrollY;
    const views = { caddy: caddyView, card: cardView, bag: bagView };
    const tabs = [['caddy', 'Caddy', '<path d="M6 21V4l11 4.5L6 13"/><path d="M3 21h10"/>'],
      ['card', 'Scorecard', '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>'],
      ['bag', 'Bag', '<path d="M8 8h8l1 13H7z"/><path d="M10 8V3M14 8V4"/>']];
    $('#app').innerHTML = `${header()}<main class="${S.tab}">${views[S.tab]()}</main>
      <p class="foot">Unofficial guide. Yardages from the club scorecard; distances are rules of thumb, so check the card and markers on the day.</p>
      <nav class="tabs" aria-label="Sections">${tabs.map(([v, label, icon]) =>
        `<button data-act="tab" data-v="${v}" aria-current="${S.tab === v ? 'page' : 'false'}"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>${label}</button>`).join('')}</nav>`;
    window.scrollTo(0, keepScroll ? y : 0);
    save();
  }

  function goHole(i) {
    S.hole = Math.max(0, Math.min(17, i)); S.tab = 'caddy';
    const p = plan(S.hole), last = p && p.steps[p.steps.length - 1];
    shot = { dist: last ? Math.max(5, Math.min(300, last.dist)) : 150, lie: par(S.hole) === 3 ? 'tee' : 'fairway', slope: HOLES[S.hole].slope || 0 };
    render(false);
  }
  /* keep the calculator on the plan's approach number until the player changes it */
  function syncShot() {
    if (shot.touched) return;
    const p = plan(S.hole), last = p && p.steps[p.steps.length - 1];
    if (last) shot.dist = Math.max(5, Math.min(300, last.dist));
  }
  function setDist(v) {
    shot.dist = Math.max(5, Math.min(300, Math.round(v))); shot.touched = true;
    $('#distout').innerHTML = `<strong>${shot.dist}</strong> yd to the pin`;
    $('#distrange').value = shot.dist;
    $('#shotresult').innerHTML = shotResult();
  }

  /* ---------- events ---------- */
  const actions = {
    tab: v => { S.tab = v; render(false); },
    hole: v => goHole(+v),
    prev: () => goHole(S.hole - 1),
    next: () => goHole(S.hole + 1),
    setup: () => { S.welcomed = true; S.tab = 'bag'; render(false); },
    dismiss: () => { S.welcomed = true; render(true); },
    wind: v => { S.wind = Math.max(0, Math.min(40, S.wind + +v)); syncShot(); render(true); },
    windDir: v => { S.windDir = v; syncShot(); render(true); },
    ground: v => { S.ground = v; syncShot(); render(true); },
    cold: v => { S.cold = v === 'true'; syncShot(); render(true); },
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
    resetbag: () => { S.bag = [...DEFAULT_BAG]; S.carry = {}; render(true); },
    newround: () => { if (confirm('Clear all scores and start a new round?')) { S.scores = {}; S.hole = 0; goHole(0); } },
  };
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (el && !el.disabled && actions[el.dataset.act]) actions[el.dataset.act](el.dataset.v);
  });
  document.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-act]')) { e.preventDefault(); e.target.click(); }
  });
  document.addEventListener('input', e => { if (e.target.id === 'distrange') setDist(+e.target.value); });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'hcp') { S.hcp = Math.max(0, Math.min(54, Math.round(+t.value) || 0)); S.welcomed = true; render(true); }
    else if (t.dataset.club) {
      const id = t.dataset.club;
      S.bag = t.checked ? [...S.bag, id] : S.bag.filter(x => x !== id);
      S.welcomed = true; render(true);
    } else if (t.dataset.carry) {
      const n = Math.round(+t.value);
      if (n >= 10 && n <= 400) S.carry[t.dataset.carry] = n; else delete S.carry[t.dataset.carry];
      S.welcomed = true; render(true);
    }
  });

  goHole(S.hole);
  window.__caddy = { S, plan, recommend, playsLike, bag, totals };
})();
