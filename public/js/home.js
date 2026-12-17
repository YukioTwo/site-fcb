import { teamSeason, CURRENT, isPlayed, isPostponed, squad, news } from './api.js';
import { esc, crest, date, hour, matchRow, matchHref, loading, empty, fill, articleCard, face, tabs, bindTabs } from './ui.js';

export function home(root, alive) {
  root.innerHTML = `
    <section class="hero"><div class="wrap hero-in">
      <div id="next">${loading('Recherche du prochain match…')}</div>
      <div class="hero-r"><div class="h-row"><h2>Derniers résultats</h2><a href="#/calendrier">Tout le calendrier</a></div><div id="last">${loading()}</div></div>
    </div></section>
    <section class="wrap sec"><div class="h-row"><h2>Actualités</h2><a href="#/actualites">Toutes les actualités</a></div><div id="h-news">${loading()}</div></section>
    <section class="wrap sec"><div class="h-row"><h2>Meilleurs joueurs</h2><span class="muted">Saison ${CURRENT}/${CURRENT + 1}, toutes compétitions officielles</span></div><div id="h-top">${loading()}</div></section>
    <section class="wrap sec"><div class="h-row"><h2>Joueurs</h2><a href="#/joueurs">Tout l'effectif</a></div><div id="h-sq">${loading()}</div></section>`;
  const $ = s => root.querySelector(s);

  fill($('#last'), async () => {
    let list = (await teamSeason('83', CURRENT)).filter(isPlayed);
    if (list.length < 5) list = [...(await teamSeason('83', CURRENT - 1)).filter(isPlayed), ...list];
    return `<div class="rows">${list.slice(-5).reverse().map(matchRow).join('')}</div>`;
  }, 'Les résultats ne répondent pas.');

  fill($('#next'), async () => {
    const list = await teamSeason('83', CURRENT);
    const m = list.find(x => x.state === 'in') || list.find(x => x.state === 'pre' && !isPostponed(x) && x.date > Date.now() - 3 * 36e5);
    if (!m) return `<h1>FC Barcelone</h1>${empty('Aucun match programmé pour le moment.')}`;
    const live = m.state === 'in';
    if (!live) countdown(root, m.date, alive);
    return `<p class="hero-k">${live ? 'Match en direct' : 'Prochain match'}</p>
      <h1 class="vs"><span>${crest(m.home, 108)}<b>${esc(m.home.name)}</b></span><i>${live ? `${m.home.score} - ${m.away.score}` : 'vs'}</i><span>${crest(m.away, 108)}<b>${esc(m.away.name)}</b></span></h1>
      <p class="hero-i">${esc(m.league)}<br>${date(m.date, 'long')}, ${hour(m)}${m.venue ? `<br>${esc(m.venue)}` : ''}</p>
      ${live ? '' : '<div class="cd" id="cd"></div>'}
      <a class="btn btn-gold" href="${matchHref(m)}">Voir le match</a>`;
  }, 'Le prochain match ne répond pas.');

  fill($('#h-news'), async () => {
    const { articles } = await news();
    if (!articles.length) return empty("Le bot n'a pas encore trouvé d'article. Reviens dans une minute.");
    const pics = articles.filter(a => a.image).slice(0, 5);
    const pick = [...pics, ...articles.filter(a => !pics.includes(a))].slice(0, 5);
    return `<div class="news-home">${pick.map((a, i) => articleCard(a, i ? '' : 'lead')).join('')}</div>`;
  }, 'Les actualités ne répondent pas.');

  fill($('#h-top'), async () => {
    const pl = await squad();
    const val = { b: p => p.total.totalGoals || 0, p: p => p.total.goalAssists || 0, ga: p => (p.total.totalGoals || 0) + (p.total.goalAssists || 0) };
    const unit = { b: ['but', 'buts'], p: ['passe', 'passes'], ga: ['G/A', 'G/A'] };
    const draw = k => {
      const top = pl.filter(p => val[k](p) > 0).sort((a, b) => val[k](b) - val[k](a) || (a.total.appearances || 0) - (b.total.appearances || 0)).slice(0, 5);
      if (!top.length) return empty('Aucune statistique pour le moment.');
      const max = val[k](top[0]);
      return `<ol class="top5">${top.map(p => `<li><a href="#/joueur/${p.id}">${face(p)}<span class="t-n">${esc(p.name)}<small>${p.total.appearances} matchs</small></span>
        <span class="t-bar"><i style="width:${(val[k](p) / max) * 100}%"></i></span><b>${val[k](p)} <small>${unit[k][val[k](p) > 1 ? 1 : 0]}</small></b></a></li>`).join('')}</ol>`;
    };
    const el = $('#h-top');
    el.innerHTML = tabs([['b', 'Buteurs'], ['p', 'Passeurs'], ['ga', 'G/A']], 'b', 'Classement des joueurs') + `<div class="panel">${draw('b')}</div>`;
    bindTabs(el.querySelector('.tabs'), k => { el.querySelector('.panel').innerHTML = draw(k); });
  }, 'Les statistiques ne répondent pas.');

  fill($('#h-sq'), async () => `<div class="strip">${(await squad()).map(playerCard).join('')}</div>`, "L'effectif ne répond pas.");
}

export const playerCard = p => `<a class="pc" href="#/joueur/${p.id}">
  <span class="pc-img">${p.photo ? `<img src="${esc(p.photo)}?width=470&height=470" alt="" loading="lazy">` : face(p, 'big')}</span>
  <span class="pc-b"><b>${esc(p.number || '–')}</b><span>${p.first && p.first !== p.last ? `<small>${esc(p.first)}</small>` : ''}${esc(p.last)}</span></span></a>`;

function countdown(root, when, alive) {
  const tick = () => {
    if (!alive()) return clearInterval(t);
    const el = root.querySelector('#cd');
    if (!el) return;
    const s = Math.max(0, Math.floor((when - Date.now()) / 1000));
    el.innerHTML = [[Math.floor(s / 86400), 'jours'], [Math.floor(s / 3600) % 24, 'heures'], [Math.floor(s / 60) % 60, 'min'], [s % 60, 'sec']]
      .map(([n, l]) => `<span><b>${String(n).padStart(2, '0')}</b>${l}</span>`).join('');
  };
  const t = setInterval(tick, 1000);
  setTimeout(tick);
}
