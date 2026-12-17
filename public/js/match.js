import { summary, toMatch, form, refereeAndCoaches, standings, everyone, faces, isPlayed, isPostponed, isBarcaMatch, result, seasonLabel, CURRENT, BARCA } from './api.js';
import { esc, crest, date, hour, scoreText, badge, face, loading, empty, fill, tabs, bindTabs, matchHref } from './ui.js';

const TABS = [['apercu', "Vue d'ensemble"], ['compos', 'Compositions'], ['stats', 'Statistiques'], ['classement', 'Classement']];

export function match(root, alive, slug, id, tab) {
  let on = TABS.some(t => t[0] === tab) ? tab : 'apercu';
  root.innerHTML = `<div class="wrap sec">${loading('Chargement du match…')}</div>`;
  fill(root, async () => {
    if (!/^[\w.]+$/.test(slug || '') || !/^\d+$/.test(id || '')) return `<div class="wrap sec">${empty("Ce match n'existe pas.")}</div>`;
    const load = async () => {
      const s = await summary(slug, id);
      return { s, m: toMatch({ id, date: s.header.competitions[0].date }, s.header.competitions[0], { slug, name: s.header.league?.name }) };
    };
    let d = await load();
    const { m, s } = d;
    const extra = isBarcaMatch(m) ? refereeAndCoaches(m).catch(e => { console.error(e); return null; }) : Promise.resolve(null);
    root.innerHTML = `<section class="mh" id="mh"></section>
      <div class="wrap"><div id="mt">${tabs(TABS, on, 'Détails du match')}</div><div class="panel" id="mp"></div></div>`;
    const ctx = { year: s.header.season?.year || CURRENT, extra };
    const show = () => {
      const el = root.querySelector('#mp');
      el.innerHTML = loading();
      const box = document.createElement('div');   // un conteneur par onglet : pas de mélange si l'on clique vite
      el.replaceChildren(box);
      ({ apercu: overview, compos: lineups, stats, classement: table })[on](box, d.m, d.s, ctx);
    };
    header(root.querySelector('#mh'), d.m, d.s);
    show();
    bindTabs(root.querySelector('#mt'), k => { on = k; history.replaceState(null, '', `#/match/${slug}/${id}/${k}`); show(); });

    // Match en cours : rafraîchissement chaque minute.
    const timer = setInterval(async () => {
      if (!alive()) return clearInterval(timer);
      if (d.m.state !== 'in' && !(d.m.state === 'pre' && d.m.date - Date.now() < 36e5)) { if (d.m.state === 'post') clearInterval(timer); return; }
      try { d = await load(); if (alive()) { header(root.querySelector('#mh'), d.m, d.s); if (on === 'apercu' || on === 'stats') show(); } } catch (e) { console.error(e); }
    }, 60e3);
  }, 'Ce match ne répond pas.');
}

// ---------------------------------------------------------------- événements

const GOAL = /^(goal|penalty---scored|own-goal)/;
const who = p => p?.athlete?.displayName || '';

function events(s) {
  const raw = (s.keyEvents || []).map(k => ({
    type: k.type?.type || '', min: (k.clock?.displayValue || '').replace(/'$/, '').replace("'+", '+').replace(/'/g, ''), sec: k.clock?.value || 0,
    period: k.period?.number || 1, team: String(k.team?.id || ''), a: who(k.participants?.[0]), b: who(k.participants?.[1]), text: k.text || ''
  }));
  const out = [];
  for (const e of raw) {
    let kind = '';
    if (e.type === 'own-goal') kind = 'own';
    else if (GOAL.test(e.type)) kind = 'goal';
    else if (/^penalty---(missed|saved)$/.test(e.type)) kind = 'miss';
    else if (e.type === 'substitution') kind = 'sub';
    else if (/red-card/.test(e.type)) kind = /second yellow/i.test(e.text) || /yellow-red/.test(e.type) ? 'red2' : 'red';
    else if (e.type === 'yellow-card') kind = 'yellow';
    if (!kind) continue;
    // ESPN double parfois un penalty arrêté : une ligne pour le tireur, une pour le gardien.
    if (kind === 'miss' && out.some(o => o.kind === 'miss' && o.min === e.min && o.period === e.period && e.period < 5)) continue;
    out.push({ ...e, kind, pen: e.type === 'penalty---scored' });
  }
  return out;
}

const ICON = {
  goal: '<span class="ic ic-goal" title="But">⚽</span>', own: '<span class="ic ic-goal own" title="But contre son camp">⚽</span>', miss: '<span class="ic ic-miss" title="Penalty manqué">✕</span>',
  yellow: '<span class="ic card y" title="Carton jaune"></span>', red: '<span class="ic card r" title="Carton rouge"></span>', red2: '<span class="ic card r2" title="Second carton jaune"></span>',
  sub: '<span class="ic ic-sub" title="Changement">⇄</span>'
};

function line(e) {
  const t = {
    goal: `<b>${esc(e.a)}</b>${e.pen ? '<small>Sur penalty</small>' : e.b ? `<small>Passe décisive : ${esc(e.b)}</small>` : ''}`,
    own: `<b>${esc(e.a)}</b><small>Contre son camp</small>`, miss: `<b>${esc(e.a)}</b><small>Penalty manqué</small>`,
    yellow: `<b>${esc(e.a)}</b><small>Carton jaune</small>`, red: `<b>${esc(e.a)}</b><small>Carton rouge</small>`, red2: `<b>${esc(e.a)}</b><small>Second carton jaune, exclusion</small>`,
    sub: `<b class="in">${esc(e.a)}</b><small class="out">${e.b ? 'Remplace ' + esc(e.b) : 'Entrée en jeu'}</small>`
  };
  return t[e.kind];
}

function header(el, m, s) {
  const ev = events(s).filter(e => e.period < 5);
  const list = t => {
    const by = new Map();
    for (const e of ev.filter(x => (x.kind === 'goal' || x.kind === 'own') && x.team === t.id)) {
      const k = e.a + (e.kind === 'own' ? ' (csc)' : '');
      by.set(k, [...(by.get(k) || []), `${e.min}'${e.pen ? ' (pen)' : ''}`]);
    }
    return [...by].map(([n, mins]) => `<li>${esc(n)} ${esc(mins.join(', '))}</li>`).join('');
  };
  const live = m.state === 'in', done = isPlayed(m);
  const mid = done || live ? `<span class="mh-sc">${scoreText(m)}</span>` : `<span class="mh-sc next">${isPostponed(m) ? 'Reporté' : m.timeKnown ? hour(m) : 'À venir'}</span>`;
  const st = live ? `<span class="live">En direct ${esc(m.clock)}</span>` : done ? (/_PEN/.test(m.detail) ? 'Terminé, tirs au but' : /AET|EXTRA/.test(m.detail) ? 'Terminé après prolongation' : 'Terminé') : m.timeKnown ? '' : 'Heure à confirmer';
  el.innerHTML = `<div class="wrap"><p class="mh-c">${esc(m.league)} · ${date(m.date, 'long')}</p>
    <h1 class="mh-g"><span class="mh-t">${crest(m.home, 96)}<b>${esc(m.home.name)}</b></span><span class="mh-m">${mid}<small>${st}</small></span><span class="mh-t">${crest(m.away, 96)}<b>${esc(m.away.name)}</b></span></h1>
    <div class="mh-g mh-l"><ul>${list(m.home)}</ul><span></span><ul>${list(m.away)}</ul></div></div>`;
}

// ---------------------------------------------------------------- vue d'ensemble

function overview(el, m, s, ctx) {
  const ev = events(s), g = s.gameInfo || {};
  const blocks = [[1, '1re mi-temps'], [2, '2e mi-temps'], [3, 'Prolongation, 1re période'], [4, 'Prolongation, 2e période'], [5, 'Tirs au but']]
    .map(([p, t]) => [t, ev.filter(e => e.period === p)]).filter(b => b[1].length);
  const li = e => `<li class="ev ${e.team === m.home.id ? 'ev-h' : 'ev-a'}"><span class="ev-m">${esc(e.min)}${e.min ? "'" : ''}</span>${ICON[e.kind]}<span class="ev-t">${line(e)}</span></li>`;
  const official = (g.officials || []).find(o => o.position?.name === 'Referee' && (o.fullName || o.displayName));
  el.innerHTML = `<div class="ov"><section><h2>Temps forts</h2>${blocks.length ? blocks.map(([t, l]) => `<h3>${t}</h3><ol class="tl">${l.map(li).join('')}</ol>`).join('')
    : empty(m.state === 'pre' ? "Le match n'a pas encore commencé." : 'Aucun événement enregistré pour ce match.')}</section>
    <aside><h2>Infos du match</h2><dl class="facts">
      <div><dt>Stade</dt><dd>${esc([g.venue?.fullName, g.venue?.address?.city].filter(Boolean).join(', ') || 'Non communiqué')}</dd></div>
      <div><dt>Arbitre</dt><dd id="ref">${official ? esc(official.fullName || official.displayName) : 'Recherche…'}</dd></div>
      ${g.attendance ? `<div><dt>Affluence</dt><dd>${g.attendance.toLocaleString('fr-FR')} spectateurs</dd></div>` : ''}
      <div><dt>Compétition</dt><dd>${esc(m.league)}</dd></div></dl>
      <h2>Forme</h2><p class="muted">5 derniers matchs avant cette rencontre</p><div id="fh">${loading()}</div><div id="fa">${loading()}</div></aside></div>`;
  if (!official) ctx.extra.then(x => { el.querySelector('#ref').textContent = x?.referee || (m.state === 'pre' ? 'Pas encore désigné' : 'Non communiqué'); });
  for (const [k, t] of [['#fh', m.home], ['#fa', m.away]]) fill(el.querySelector(k), async () => formBlock(t, await form(t.id, m.date)), 'La forme ne répond pas.');
}

function formBlock(t, list) {
  const rows = list.map(x => {
    const home = x.home.id === t.id, op = home ? x.away : x.home;
    return `<li><a href="${matchHref(x)}">${badge(result(x, t.id))}<span class="f-d">${date(x.date, 'num')}</span>${crest(op, 22)}<span class="f-n">${esc(op.name)} <small>${home ? 'dom.' : 'ext.'}</small></span><b>${scoreText(x)}</b></a></li>`;
  }).join('');
  return `<div class="form"><h3>${crest(t, 26)}${esc(t.name)}<span class="f-b">${list.map(x => badge(result(x, t.id))).join('')}</span></h3>${rows ? `<ul>${rows}</ul>` : empty('Aucun match récent.')}</div>`;
}

// ---------------------------------------------------------------- compositions

// Profondeur (défense -> attaque) et côté (gauche -> droite) d'un poste ESPN.
const depth = p => (/^(D|CD|CB|LB|RB|LWB|RWB|WB|SW)/.test(p) && !/^DM/.test(p) ? 1 : /^DM/.test(p) ? 2 : /^(AM)/.test(p) ? 4 : /^(F|CF|LF|RF|ST|S|LW|RW)/.test(p) ? 5 : 3);
const lateral = p => (/-L$/.test(p) ? -1 : /-R$/.test(p) ? 1 : /^L/.test(p) ? -2 : /^R/.test(p) ? 2 : 0);

function rowsOf(team) {
  const st = team.roster.filter(p => p.starter);
  const gk = st.filter(p => p.position?.abbreviation === 'G'), out = st.filter(p => !gk.includes(p));
  const pos = p => p.position?.abbreviation || '';
  out.sort((a, b) => depth(pos(a)) - depth(pos(b)));
  let sizes = (team.formation || '').split('-').map(Number).filter(Boolean);
  if (sizes.reduce((a, b) => a + b, 0) !== out.length) sizes = [1, 2, 3, 4, 5].map(d => out.filter(p => depth(pos(p)) === d).length).filter(Boolean);
  const rows = [gk];
  for (const n of sizes) rows.push(out.splice(0, n).sort((a, b) => lateral(pos(a)) - lateral(pos(b))));
  return rows.filter(r => r.length);
}

function lineups(el, m, s, ctx) {
  const teams = [m.home, m.away].map(t => ({ t, r: (s.rosters || []).find(r => String(r.team.id) === t.id) }));
  if (!teams.some(x => x.r?.roster?.length)) {
    el.innerHTML = empty(m.state === 'pre' ? 'Les compositions sont publiées environ une heure avant le coup d\'envoi.' : "Les compositions de ce match n'ont pas été enregistrées.");
    return;
  }
  fill(el, async () => {
    const ev = events(s);
    const draw = img => {
      const P = p => ({ id: String(p.athlete.id), name: p.athlete.displayName, ...(img.get(String(p.athlete.id)) || {}) });
      const marks = p => {
        const n = p.athlete.displayName, mine = k => ev.filter(e => e.a === n && e.period < 5 && k.includes(e.kind));
        return mine(['goal']).map(() => ICON.goal).join('') + mine(['own']).map(() => ICON.own).join('') + mine(['yellow', 'red', 'red2']).map(e => ICON[e.kind]).join('');
      };
      const out = p => ev.find(e => e.kind === 'sub' && e.b === p.athlete.displayName), inn = p => ev.find(e => e.kind === 'sub' && e.a === p.athlete.displayName);
      const short = p => p.athlete.lastName || p.athlete.displayName;
      const token = p => `<div class="tk" title="${esc(p.athlete.displayName)}">${face(P(p), 'tkf')}<span class="tk-m">${marks(p)}</span><span class="tk-n"><b>${esc(p.jersey || '')}</b> ${esc(short(p))}</span>${out(p) ? `<span class="tk-o">↓ ${esc(out(p).min)}'</span>` : ''}</div>`;
      const half = (x, rev) => {
        if (!x.r?.roster?.some(p => p.starter)) return `<div class="half">${empty('Composition non communiquée.')}</div>`;
        const rows = rowsOf(x.r).map(r => `<div class="prow">${(rev ? [...r].reverse() : r).map(token).join('')}</div>`);
        return `<div class="half">${(rev ? rows : rows.reverse()).join('')}</div>`;
      };
      const bench = x => `<section class="bench"><h3>${crest(x.t, 28)}${esc(x.t.name)}</h3>
        <h4>Entraîneur</h4><div data-coach="${esc(x.t.id)}" class="bl"><span class="muted">Recherche…</span></div>
        <h4>Remplaçants</h4><ul>${(x.r?.roster || []).filter(p => !p.starter).sort((a, b) => !!inn(b) - !!inn(a)).map(p => `<li class="bl">${face(P(p), 'sm')}<b class="nb">${esc(p.jersey || '')}</b><span>${esc(p.athlete.displayName)} ${marks(p)}</span>${inn(p) ? `<span class="in">↑ ${esc(inn(p).min)}'</span>` : ''}</li>`).join('') || '<li class="muted">Non communiqués</li>'}</ul></section>`;
      el.innerHTML = `<div class="lu">${bench(teams[0])}<div class="pw"><p class="pf"><span>${esc(m.home.name)}</span><b>${esc(teams[0].r?.formation || '')}</b></p>
        <div class="pitch">${half(teams[0], true)}${half(teams[1], false)}</div>
        <p class="pf"><span>${esc(m.away.name)}</span><b>${esc(teams[1].r?.formation || '')}</b></p></div>${bench(teams[1])}</div>`;
      ctx.extra.then(x => el.querySelectorAll('[data-coach]').forEach(n => {
        const c = x?.coaches?.[n.dataset.coach];
        n.innerHTML = c ? `${face({ name: c.name, face: c.img }, 'sm')}<span>${esc(c.name)}</span>` : '<span class="muted">Non communiqué</span>';
      }));
    };
    draw(new Map());
    // Les visages arrivent ensuite : portraits officiels pour le Barça actuel, Wikimedia pour les autres.
    const all = teams.flatMap(x => (x.r?.roster || []).map(p => ({ id: String(p.athlete.id), name: p.athlete.displayName })));
    const img = new Map();
    if (ctx.year === CURRENT) for (const p of await everyone().catch(() => [])) if (p.photo) img.set(p.id, { photo: p.photo });
    const f = await faces(all.filter(p => !img.has(p.id)), ctx.year).catch(() => new Map());
    f.forEach((u, id) => img.set(id, { face: u }));
    if (img.size) draw(img);
  }, 'Les compositions ne répondent pas.');
}

// ---------------------------------------------------------------- statistiques

const MAIN = [['possessionPct', 'Possession', '%'], ['totalShots', 'Tirs'], ['shotsOnTarget', 'Tirs cadrés'], ['wonCorners', 'Corners'], ['foulsCommitted', 'Fautes'], ['offsides', 'Hors-jeu'], ['yellowCards', 'Cartons jaunes'], ['redCards', 'Cartons rouges']];
const MORE = [['totalPasses', 'Passes'], ['accuratePasses', 'Passes réussies'], ['totalCrosses', 'Centres'], ['totalTackles', 'Tacles'], ['interceptions', 'Interceptions'], ['saves', 'Arrêts du gardien']];

// Comptage par période à partir du fil minute par minute.
export function periodStats(s, team, periods) {
  const r = { totalShots: 0, shotsOnTarget: 0, wonCorners: 0, foulsCommitted: 0, offsides: 0, yellowCards: 0, redCards: 0 };
  const seen = new Set();
  for (const c of s.commentary || []) {
    const p = c.play;
    if (!p || !periods.includes(p.period?.number)) continue;
    const t = p.type?.type || '', txt = c.text || '';
    if (p.team?.displayName !== team.raw) continue;   // le fil ne donne que le nom de l'équipe
    const key = `${p.id}|${txt}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const goal = GOAL.test(t) && t !== 'own-goal';
    if (goal || /^shot-/.test(t) || /^penalty---(saved|missed)/.test(t)) r.totalShots++;
    if (goal || t === 'shot-on-target' || t === 'penalty---saved' || (/^shot-/.test(t) && /^Attempt saved/.test(txt))) r.shotsOnTarget++;
    if (t === 'corner-awarded') r.wonCorners++;
    if (t === 'offside') r.offsides++;
    // Chaque faute donne deux lignes (« Foul by… » et « … wins a free kick ») : on ne garde que l'auteur.
    if (/^(Foul|Hand ?ball|Penalty conceded|Dangerous play) by/i.test(txt)) r.foulsCommitted++;
  }
  for (const e of events(s)) {
    if (e.team !== team.id || !periods.includes(e.period)) continue;
    if (e.kind === 'yellow') r.yellowCards++;
    if (e.kind === 'red' || e.kind === 'red2') r.redCards++;
  }
  return r;
}

function stats(el, m, s) {
  const full = [m.home, m.away].map(t => Object.fromEntries(((s.boxscore?.teams || []).find(x => String(x.team.id) === t.id)?.statistics || []).map(x => [x.name, Number(x.displayValue)])));
  if (!Object.keys(full[0]).length || m.state === 'pre') { el.innerHTML = empty(m.state === 'pre' ? 'Les statistiques arriveront pendant le match.' : "Les statistiques de ce match n'ont pas été enregistrées."); return; }
  // Certains amicaux et vieux matchs n'ont qu'un fil réduit aux buts : inutilisable pour compter.
  const feed = (s.commentary || []).filter(c => /^(foul|corner|shot)/.test(c.play?.type?.type || '')).length >= 10;
  // Cartons : on compte les événements, la source oublie le 1er jaune d'un joueur exclu pour deux jaunes.
  if (feed) [m.home, m.away].forEach((t, i) => { const c = periodStats(s, t, [1, 2, 3, 4]); full[i].yellowCards = c.yellowCards; full[i].redCards = c.redCards; });
  const bar = ([k, label, unit = ''], v) => {
    const [a, b] = v.map(x => x[k]);
    if (a === undefined || b === undefined || isNaN(a) || isNaN(b)) return '';
    const sum = a + b, w = sum ? (a / sum) * 100 : 50, f = x => String(x).replace('.', ',') + unit;
    return `<div class="st"><b class="${a > b ? 'top-v' : ''}">${f(a)}</b><span>${label}</span><b class="${b > a ? 'top-v' : ''}">${f(b)}</b><i class="st-b${sum ? '' : ' zero'}"><u style="width:${w}%"></u></i></div>`;
  };
  const draw = k => {
    const v = k === 'all' ? full : [m.home, m.away].map(t => periodStats(s, t, [Number(k)]));
    if (k !== 'all' && !feed) return empty("Le détail par mi-temps n'a pas été enregistré pour ce match.");
    return `<div class="st-h"><span>${crest(m.home, 34)}${esc(m.home.name)}</span><span>${esc(m.away.name)}${crest(m.away, 34)}</span></div>
      ${k === 'all' ? '' : '<p class="muted note">Possession : la source ne la publie que pour le match entier.</p>'}
      ${[...MAIN, ...(k === 'all' ? MORE : [])].map(r => bar(r, v)).join('')}`;
  };
  el.innerHTML = `<div class="stw">${tabs([['all', 'Tout le match'], ['1', '1re mi-temps'], ['2', '2e mi-temps']], 'all', 'Période')}<div id="stp">${draw('all')}</div></div>`;
  bindTabs(el.querySelector('.tabs'), k => { el.querySelector('#stp').innerHTML = draw(k); });
}

// ---------------------------------------------------------------- classement

function table(el, m, s, ctx) {
  el.innerHTML = loading();
  fill(el, async () => {
    let groups, intro = '', name = m.league;
    try { groups = await standings(m.slug, ctx.year); }
    catch {
      groups = await standings('esp.1', ctx.year);
      intro = `<p class="muted note">${esc(m.league)} : pas de classement pour cette compétition. Voici celui de la Liga.</p>`;
      name = 'Liga';
    }
    const teams = [m.home.id, m.away.id];
    const mine = groups.filter(g => g.rows.some(r => teams.includes(r.id)));
    const shown = mine.length ? mine : groups;
    const title = `${name} ${seasonLabel(ctx.year)}`;
    return `${intro}<h2>${esc(title)}</h2><p class="muted">${ctx.year === CURRENT ? 'Classement actuel' : 'Classement final'}</p>${shown.map(g => `${shown.length > 1 ? `<h3>${esc(g.name.replace('Group', 'Groupe'))}</h3>` : ''}
      <div class="scroll"><table class="tb rank"><thead><tr><th scope="col">#</th><th scope="col">Équipe</th><th scope="col" title="Matchs joués">J</th><th scope="col" title="Gagnés">G</th><th scope="col" title="Nuls">N</th><th scope="col" title="Perdus">P</th><th scope="col" title="Buts pour">BP</th><th scope="col" title="Buts contre">BC</th><th scope="col">Diff</th><th scope="col">Pts</th></tr></thead>
      <tbody>${g.rows.map(r => `<tr class="${teams.includes(r.id) ? 'hl' : ''}"${r.note ? ` title="${esc(NOTES[r.note] || '')}"` : ''}><td>${r.rank}</td><th scope="row"><span class="r-t">${crest(r, 24)}${esc(r.name)}</span></th><td>${r.j}</td><td>${r.g}</td><td>${r.n}</td><td>${r.p}</td><td>${r.bp}</td><td>${r.bc}</td><td>${r.diff > 0 ? '+' : ''}${r.diff}</td><td><b>${r.pts}</b></td></tr>`).join('')}</tbody></table></div>`).join('')}`;
  }, 'Le classement ne répond pas.');
}
const NOTES = { 'Champions League': 'Ligue des champions', 'Europa League': 'Ligue Europa', 'Conference League qualifying': 'Barrages Ligue Conférence', Relegation: 'Relégation', 'Relegation Playoff': 'Barrage de relégation' };
