// Accès aux données : ESPN (matchs, stats), serveur local (news, photos officielles),
// Wikipédia / Wikidata (arbitres, entraîneurs, visages des autres joueurs).

export const BARCA = '83';
export const FIRST_SEASON = 2000;
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';

const now = new Date();
export const CURRENT = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
export const seasonLabel = y => `${y}/${y + 1}`;

// ---------------------------------------------------------------- cache réseau

const cache = new Map();
export function getJSON(url, ttl = 5 * 60e3) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.t < ttl) return hit.p;
  const p = fetch(url).then(r => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  });
  cache.set(url, { t: Date.now(), p });
  p.catch(() => cache.delete(url));
  return p;
}

// ---------------------------------------------------------------- traductions

const TEAMS = {
  'Barcelona': 'FC Barcelone', 'Real Zaragoza': 'Real Saragosse', 'Sevilla': 'FC Séville', 'Valencia': 'Valence CF',
  'Athletic Club': 'Athletic Bilbao', 'Deportivo': 'Deportivo La Corogne', 'Feyenoord Rotterdam': 'Feyenoord',
  'FC Basel': 'FC Bâle', 'Bayern Munich': 'Bayern Munich', 'Internazionale': 'Inter Milan', 'Napoli': 'Naples',
  'AS Roma': 'AS Rome', 'Juventus': 'Juventus', 'Club Brugge': 'Club Bruges', 'Mallorca': 'Majorque', 'Girona': 'Gérone',
  'Copenhagen': 'FC Copenhague', 'F.C. København': 'FC Copenhague', 'Red Star Belgrade': 'Étoile rouge de Belgrade',
  'Olympiacos': 'Olympiakos', 'Newcastle United': 'Newcastle', 'Espanyol': 'Espanyol', 'Slavia Prague': 'Slavia Prague',
  'Sporting CP': 'Sporting Portugal', 'Dynamo Kyiv': 'Dynamo Kiev', 'Malaga': 'Málaga'
};
export const teamName = n => TEAMS[n] || n;

const COMPS = {
  'esp.1': 'Liga', 'uefa.champions': 'Ligue des champions', 'uefa.champions_qual': 'Ligue des champions (qualif.)',
  'esp.copa_del_rey': 'Coupe du Roi', 'esp.super_cup': "Supercoupe d'Espagne", 'uefa.super_cup': "Supercoupe d'Europe",
  'uefa.europa': 'Ligue Europa', 'uefa.uefa': 'Coupe UEFA', 'fifa.cwc': 'Coupe du monde des clubs',
  'club.friendly': 'Amical', 'esp.joan_gamper': 'Trophée Joan Gamper', 'global.champs_cup': 'International Champions Cup'
};
export const compName = (slug, fallback) => COMPS[slug] || fallback || slug;

export function roundName(s) {
  if (!s || /\d{4}/.test(s)) return '';
  const map = {
    'Final': 'Finale', 'Semifinals': 'Demi-finales', 'Quarterfinals': 'Quarts de finale', 'Round of 16': '8es de finale',
    'Round of 32': '16es de finale', 'Round of 64': '32es de finale', 'League Phase': 'Phase de ligue', 'Group Stage': 'Phase de groupes',
    'Knockout Round Playoffs': 'Barrages', 'Rd of 16 Playoffs': 'Barrages'
  };
  return map[s] || '';
}

// ---------------------------------------------------------------- matchs

const num = v => (v === undefined || v === null || v === '' ? null : Number(v));

function side(c) {
  const t = c.team;
  const sc = c.score;
  return {
    id: String(t.id),
    raw: t.displayName,
    name: teamName(t.displayName),
    logo: t.logos?.[0]?.href || t.logo || '',
    score: num(typeof sc === 'object' && sc ? sc.displayValue : sc),
    pens: num((typeof sc === 'object' && sc?.shootoutScore) ?? c.shootoutScore) || null,
    winner: !!c.winner
  };
}

export function toMatch(ev, comp, league) {
  const h = comp.competitors.find(c => c.homeAway === 'home') || comp.competitors[0];
  const a = comp.competitors.find(c => c !== h);
  const type = comp.status.type;
  const home = side(h), away = side(a);
  return {
    id: String(ev.id), slug: league.slug, league: compName(league.slug, league.name), date: new Date(ev.date || comp.date),
    timeKnown: (ev.timeValid ?? comp.timeValid) !== false, state: type.state, detail: type.name,
    clock: comp.status.displayClock || type.shortDetail, round: roundName(ev.seasonType?.name), venue: comp.venue?.fullName || '', home, away
  };
}

const isOff = m => /POSTPONED|CANCELED|ABANDONED/.test(m.detail);
export const isPlayed = m => m.state === 'post' && !isOff(m);
export const isPostponed = isOff;

export async function teamSeason(teamId, year) {
  const base = `${ESPN}/all/teams/${teamId}/schedule?season=${year}`;
  const urls = year >= CURRENT ? [base, base + '&fixture=true'] : [base];
  const parts = await Promise.all(urls.map(u => getJSON(u, 2 * 60e3)));
  const byId = new Map();
  for (const p of parts) for (const e of p.events || []) {
    const m = toMatch(e, e.competitions[0], e.league || {});
    if (!byId.has(m.id) || m.state !== 'pre') byId.set(m.id, m);
  }
  return [...byId.values()].sort((a, b) => a.date - b.date);
}

export const barca = m => (m.home.id === BARCA ? m.home : m.away);
export const isBarcaMatch = m => m.home.id === BARCA || m.away.id === BARCA;

export function result(m, teamId = BARCA) {
  const me = m.home.id === teamId ? m.home : m.away, op = me === m.home ? m.away : m.home;
  if (me.score !== op.score) return me.score > op.score ? 'V' : 'D';
  if (me.pens !== null || op.pens !== null) return (me.pens || 0) > (op.pens || 0) ? 'V' : 'D';
  return 'N';
}

// Les 5 derniers matchs joués avant une date donnée, toutes compétitions.
export async function form(teamId, date) {
  const year = date.getMonth() >= 6 ? date.getFullYear() : date.getFullYear() - 1;
  const before = list => list.filter(m => isPlayed(m) && m.date < date);
  let list = before(await teamSeason(teamId, year));
  if (list.length < 5 && year > FIRST_SEASON) list = [...before(await teamSeason(teamId, year - 1)), ...list];
  return list.slice(-5).reverse();
}

export const summary = (slug, id) => getJSON(`${ESPN}/${slug}/summary?event=${id}`, 45e3);

export async function standings(slug, year) {
  const j = await getJSON(`https://site.api.espn.com/apis/v2/sports/soccer/${slug}/standings?season=${year}`);
  const groups = (j.children || []).map(g => ({
    name: g.name,
    rows: (g.standings?.entries || []).map(e => {
      const s = Object.fromEntries(e.stats.map(x => [x.name, x]));
      const v = k => s[k]?.value ?? 0;
      return {
        id: String(e.team.id), name: teamName(e.team.displayName), logo: e.team.logos?.[0]?.href || '', rank: v('rank'),
        note: e.note?.description || '', color: e.note?.color || '', j: v('gamesPlayed'), g: v('wins'), n: v('ties'), p: v('losses'),
        bp: v('pointsFor'), bc: v('pointsAgainst'), diff: v('pointDifferential'), pts: v('points')
      };
    }).sort((a, b) => a.rank - b.rank)
  })).filter(g => g.rows.length);
  if (!groups.length) throw new Error('classement vide');
  return groups;
}

// ---------------------------------------------------------------- effectif

const plain = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').toLowerCase();
const tokens = s => plain(s).split(/[^a-z]+/).filter(t => t.length > 2);

const POS = { G: 'Gardien', D: 'Défenseur', M: 'Milieu', F: 'Attaquant' };
export const POS_ORDER = ['G', 'D', 'M', 'F'];
export const POS_PLURAL = { G: 'Gardiens', D: 'Défenseurs', M: 'Milieux', F: 'Attaquants' };

const readStats = a => Object.fromEntries((a.statistics?.splits?.categories || []).flatMap(c => c.stats).map(s => [s.name, s.value || 0]));

let squadPromise;
// Tous les joueurs connus, jeunes compris : sert aux visages des compositions.
export function everyone() {
  squadPromise ||= loadSquad().catch(e => { squadPromise = null; throw e; });
  return squadPromise;
}
// Effectif affiché : équipe première uniquement (tout le monde si le site du club ne répond pas).
export const squad = async () => {
  const all = await everyone(), pros = all.filter(p => p.official);
  return pros.length ? pros : all;
};

async function loadSquad() {
  const official = getJSON('api/squad.json').catch(() => []);
  // Une requête d'effectif par compétition officielle jouée cette saison.
  const season = await teamSeason(BARCA, CURRENT);
  const slugs = [...new Set(['esp.1', ...season.map(m => m.slug)])].filter(s => s !== 'club.friendly' && s !== 'esp.joan_gamper');
  const rosters = await Promise.all(slugs.map(async slug => {
    try {
      const j = await getJSON(`${ESPN}/${slug}/teams/${BARCA}/roster`);
      return j.season?.year === CURRENT ? { slug, list: j.athletes || [] } : null;
    } catch (e) {
      if (slug === 'esp.1') throw e;
      return null;
    }
  }));
  const photos = await official;
  const base = rosters.find(r => r?.slug === 'esp.1') || rosters.find(Boolean);
  if (!base) throw new Error('effectif indisponible');

  const players = base.list.map(a => {
    const mine = tokens(a.displayName);
    const shared = p => tokens(p.name).filter(t => mine.includes(t)).length;
    const ph = photos.find(p => plain(p.name) === plain(a.displayName))
      || photos.find(p => p.first && String(p.number) === a.jersey && shared(p) > 0)
      || photos.find(p => mine.length > 1 && shared(p) === mine.length)
      || photos.find(p => !p.first && mine.length > 1 && tokens(p.name).length && shared(p) === tokens(p.name).length);
    const comps = rosters.filter(Boolean).map(r => {
      const x = r.list.find(b => b.id === a.id);
      return { name: compName(r.slug), s: x ? readStats(x) : {} };
    }).filter(c => c.s.appearances > 0);
    const total = {};
    for (const c of comps) for (const [k, v] of Object.entries(c.s)) total[k] = (total[k] || 0) + v;
    const pos = a.position?.abbreviation || 'M';
    return {
      id: String(a.id), name: a.displayName, first: a.firstName || '', last: a.lastName || a.displayName, number: a.jersey || '',
      pos: POS[pos] ? pos : 'M', posName: POS[pos] || 'Milieu', age: a.age, born: a.dateOfBirth ? new Date(a.dateOfBirth) : null,
      cm: a.height ? Math.round(a.height * 2.54) : null, kg: a.weight ? Math.round(a.weight * 0.45359) : null,
      country: a.citizenship || '', flag: a.flag?.href || '', photo: ph ? ph.photo : '', official: !!ph?.first, comps, total
    };
  });
  players.sort((a, b) => POS_ORDER.indexOf(a.pos) - POS_ORDER.indexOf(b.pos) || b.official - a.official || (a.number || 99) - (b.number || 99));

  const missing = players.filter(p => !p.photo);
  if (missing.length) {
    const f = await faces(missing, CURRENT).catch(() => new Map());
    for (const p of missing) p.face = f.get(p.id) || '';
  }
  return players;
}

// ---------------------------------------------------------------- Wikipédia / Wikidata

const wiki = params => getJSON('https://en.wikipedia.org/w/api.php?' + new URLSearchParams({
  format: 'json', formatversion: '2', origin: '*', redirects: '1', ...params
}), 60 * 60e3);
const sparql = q => getJSON('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), 60 * 60e3)
  .then(j => j.results.bindings);
const commons = u => (u ? u.replace(/^http:/, 'https:') + '?width=250' : '');

// Visages : identifiant ESPN -> Wikidata (exact), sinon article Wikipédia du même nom,
// accepté seulement si c'est un footballeur d'un âge plausible pour la saison.
const FACE_KEY = 'fcb-faces-v1';
const readFaces = () => { try { return JSON.parse(localStorage.getItem(FACE_KEY)) || {}; } catch { return {}; } };

export async function faces(list, year) {
  const store = readFaces(), fresh = Date.now() - 30 * 864e5, out = new Map();
  let todo = [];
  for (const p of list) {
    const c = store[p.id];
    if (c && c.t > fresh) { if (c.u) out.set(p.id, c.u); } else if (/^\d+$/.test(p.id)) todo.push(p);
  }
  if (!todo.length) return out;

  let complete = true;
  try {
    const rows = await sparql(`SELECT ?e ?img WHERE { VALUES ?e { ${todo.map(p => `"${p.id}"`).join(' ')} } ?p wdt:P3681 ?e ; wdt:P18 ?img . }`);
    for (const r of rows) if (!out.has(r.e.value)) out.set(r.e.value, commons(r.img.value));
  } catch { complete = false; }

  const rest = todo.filter(p => !out.has(p.id));
  for (let i = 0; i < rest.length; i += 50) {
    const part = rest.slice(i, i + 50);
    try {
      const q = (await wiki({ action: 'query', prop: 'pageimages|description', piprop: 'thumbnail', pithumbsize: '250', pilimit: '50', titles: part.map(p => p.name).join('|') })).query;
      const follow = t => { for (const m of [...(q.normalized || []), ...(q.redirects || [])]) if (m.from === t) t = m.to; return t; };
      for (const p of part) {
        const page = q.pages.find(x => x.title === follow(p.name));
        const born = Number(page?.description?.match(/born (?:\w+ )*(\d{4})/)?.[1]);
        if (page?.thumbnail && /football|soccer/i.test(page.description || '') && born && year - born >= 15 && year - born <= 44)
          out.set(p.id, page.thumbnail.source);
      }
    } catch { complete = false; }
  }
  if (complete) {
    const s = readFaces();
    for (const p of todo) s[p.id] = { t: Date.now(), u: out.get(p.id) || '' };
    try { localStorage.setItem(FACE_KEY, JSON.stringify(s)); } catch { /* stockage plein : sans gravité */ }
  }
  return out;
}

const unlink = s => s.replace(/<ref[\s\S]*?(\/>|<\/ref>)/g, '').replace(/\{\{[^{}]*\}\}/g, '')
  .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1').replace(/\[https?:\S+ ?([^\]]*)\]/g, '$1').replace(/<[^>]+>/g, ' ')
  .replace(/'{2,}/g, '').replace(/\s+/g, ' ').trim();
const target = s => (s.match(/\[\[([^|\]#]+)/)?.[1] || '').trim();

function wikiDate(s) {
  const t = s.match(/\{\{[^|}]*date[^|}]*\|(?:[^|}]*=[^|}]*\|)*(\d{4})\|(\d{1,2})\|(\d{1,2})/i);
  if (t) return new Date(Date.UTC(+t[1], t[2] - 1, +t[3], 12));
  const m = unlink(s).match(/^(\d{1,2}) ([A-Za-z]+) (\d{4})/);
  if (!m) return null;
  const d = new Date(`${m[1]} ${m[2]} ${m[3]} 12:00 UTC`);
  return isNaN(d) ? null : d;
}

// Matchs détaillés dans l'article « Saison 20XX–XX du FC Barcelone ».
export async function wikiSeason(year) {
  const title = `${year}–${String((year + 1) % 100).padStart(2, '0')}_FC_Barcelona_season`;
  const j = await wiki({ action: 'parse', prop: 'wikitext', page: title });
  // L'encadré s'écrit {{Football box…}} ou {{#invoke:Football box…}}, avec une fin irrégulière :
  // on découpe sur les débuts et on garde la première valeur de chaque champ.
  const boxes = (j.parse?.wikitext || '').split(/\{\{(?:#invoke:)?\s*football ?box/i).slice(1);
  return boxes.map(b => {
    const f = {};
    for (const m of b.slice(0, 6000).matchAll(/^\s*\|\s*(\w+)\s*=[ \t]*(.*)$/gm)) f[m[1].toLowerCase()] ??= m[2];
    return {
      date: wikiDate(f.date || ''), t1: unlink(f.team1 || ''), t2: unlink(f.team2 || ''), l1: target(f.team1 || ''), l2: target(f.team2 || ''),
      score: unlink(f.score || '').match(/(\d+)\s*[–-]\s*(\d+)/), venue: unlink(f.stadium || ''),
      referee: unlink(f.referee || '').replace(/\s*\([^)]*\)\s*$/, '')
    };
  }).filter(b => b.date);
}

const near = (a, b) => Math.abs(a - b) < 30 * 36e5;

// Écussons d'équipes connues seulement par leur article Wikipédia.
async function logosByName(list) {
  const out = new Map(), rest = list.filter(t => t.link);
  if (rest.length) try {
    const q = (await wiki({ action: 'query', prop: 'pageprops|pageimages', ppprop: 'wikibase_item', piprop: 'thumbnail', pithumbsize: '250', pilicense: 'any', titles: rest.map(t => t.link).join('|') })).query;
    for (const t of rest) {
      let title = t.link;
      for (const m of [...(q.normalized || []), ...(q.redirects || [])]) if (m.from === title) title = m.to;
      const src = q.pages.find(p => p.title === title)?.thumbnail?.source;
      if (src) out.set(t.name, src);
    }
  } catch { /* l'écusson de secours (initiales) suffit */ }
  return out;
}

// Amicaux absents d'ESPN : affichés sans page de détail.
export async function extraFriendlies(year, known) {
  const boxes = await wikiSeason(year);
  const isB = n => /^(FC )?Barcelona$/i.test(n);
  const extra = boxes.filter(b => b.score && !known.some(m => near(m.date, b.date)));
  const logos = extra.length ? await logosByName(extra.map(b => (isB(b.t1) ? { name: b.t2, link: b.l2 } : { name: b.t1, link: b.l1 }))) : new Map();
  return extra.map((b, i) => {
    const s = (n, k) => ({ id: isB(n) ? BARCA : 'x' + i, raw: n, name: teamName(n), logo: isB(n) ? 'https://a.espncdn.com/i/teamlogos/soccer/500/83.png' : logos.get(n) || '', score: +b.score[k], pens: null });
    return { id: 'w' + i, slug: 'club.friendly', league: 'Amical', date: b.date, timeKnown: false, state: 'post', detail: '', round: '', venue: b.venue, home: s(b.t1, 1), away: s(b.t2, 2), noDetail: true };
  });
}

export async function refereeAndCoaches(m) {
  const year = m.date.getMonth() >= 6 ? m.date.getFullYear() : m.date.getFullYear() - 1;
  const box = (await wikiSeason(year)).filter(b => near(b.date, m.date)).sort((a, b) => Math.abs(a.date - m.date) - Math.abs(b.date - m.date))[0];
  const out = { referee: box?.referee || '', coaches: {} };
  const opp = m.home.id === BARCA ? m.away : m.home;
  const link = box && (/^(FC )?Barcelona$/i.test(box.t1) ? box.l2 : box.l1);
  let q = '';
  if (link) {
    const p = (await wiki({ action: 'query', prop: 'pageprops', ppprop: 'wikibase_item', titles: link })).query.pages[0];
    q = p?.pageprops?.wikibase_item || '';
  }
  const ids = ['Q7156', q].filter(x => /^Q\d+$/.test(x));
  const rows = await sparql(`SELECT ?t ?c ?cLabel ?img ?s ?e WHERE { VALUES ?t { ${ids.map(i => 'wd:' + i).join(' ')} } ?t p:P286 ?st . ?st ps:P286 ?c . OPTIONAL { ?st pq:P580 ?s } OPTIONAL { ?st pq:P582 ?e } OPTIONAL { ?c wdt:P18 ?img } SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en,es". } }`).catch(() => []);
  const pick = qid => rows.filter(r => r.t.value.endsWith('/' + qid) && r.s && new Date(r.s.value) <= m.date && (!r.e || new Date(r.e.value) >= m.date))
    .sort((a, b) => new Date(b.s.value) - new Date(a.s.value))[0];
  const toCoach = r => (r ? { name: r.cLabel.value, img: commons(r.img?.value) } : null);
  out.coaches[BARCA] = toCoach(pick('Q7156'));
  out.coaches[opp.id] = q ? toCoach(pick(q)) : null;
  // Wikidata muet et saison en cours : entraîneur actuel de l'infobox Wikipédia.
  if (!out.coaches[opp.id] && link && year === CURRENT) {
    const w = await wiki({ action: 'parse', prop: 'wikitext', section: '0', page: link }).catch(() => null);
    const raw = w?.parse?.wikitext?.match(/^\s*\|\s*(?:manager|head ?coach|coach)\s*=[ \t]*(.+)$/im)?.[1];
    const name = raw && unlink(raw).replace(/\s*\([^)]*\)\s*$/, '');
    if (name) out.coaches[opp.id] = { name, img: '' };
  }
  return out;
}

// ---------------------------------------------------------------- actualités

export const news = () => getJSON('api/news.json', 60e3);
export const playerNews = id => getJSON(`api/joueur/${id}.json`).then(j => j.articles);
