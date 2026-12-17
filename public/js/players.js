import { squad, playerNews, POS_ORDER, POS_PLURAL, CURRENT } from './api.js';
import { esc, loading, empty, fill, face, portrait, articleCard, date } from './ui.js';
import { playerCard } from './home.js';

export function squadPage(root) {
  root.innerHTML = `<div class="wrap sec"><h1>Effectif ${CURRENT}/${CURRENT + 1}</h1><div id="sq">${loading("Chargement de l'effectif…")}</div></div>`;
  fill(root.querySelector('#sq'), async () => {
    const list = await squad();
    return POS_ORDER.map(k => {
      const g = list.filter(p => p.pos === k);
      return `<section class="month"><h2>${POS_PLURAL[k]}</h2><div class="grid-p">${g.map(playerCard).join('')}</div></section>`;
    }).join('');
  }, "L'effectif ne répond pas.");
}

const n = v => v || 0;
const COLS = {
  G: [['Matchs', s => n(s.appearances)], ['Arrêts', s => n(s.saves)], ['Buts encaissés', s => n(s.goalsConceded)], ['Passes D.', s => n(s.goalAssists)], ['Jaunes', s => n(s.yellowCards)], ['Rouges', s => n(s.redCards)]],
  X: [['Matchs', s => n(s.appearances)], ['Entrées en jeu', s => n(s.subIns)], ['Buts', s => n(s.totalGoals)], ['Passes D.', s => n(s.goalAssists)], ['Tirs', s => n(s.totalShots)], ['Tirs cadrés', s => n(s.shotsOnTarget)],
    ['Fautes', s => n(s.foulsCommitted)], ['Fautes subies', s => n(s.foulsSuffered)], ['Hors-jeu', s => n(s.offsides)], ['Jaunes', s => n(s.yellowCards)], ['Rouges', s => n(s.redCards)]]
};

export function playerPage(root, alive, id) {
  root.innerHTML = `<div class="wrap sec">${loading('Chargement du joueur…')}</div>`;
  fill(root, async () => {
    const list = await squad();
    const i = list.findIndex(p => p.id === id);
    if (i < 0) return `<div class="wrap sec">${empty("Ce joueur n'est pas dans l'effectif actuel.")}<a class="btn" href="#/joueurs">Effectif</a></div>`;
    const p = list[i], prev = list[(i - 1 + list.length) % list.length], next = list[(i + 1) % list.length];
    if (alive()) document.title = `${p.name} · Site - FCB`;
    const arrow = (q, side) => `<a class="arr arr-${side}" href="#/joueur/${q.id}" aria-label="Joueur ${side === 'l' ? 'précédent' : 'suivant'} : ${esc(q.name)}">
      <span class="arr-i" aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26"><path d="${side === 'l' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
      <span class="arr-p">${face(q)}<b>${esc(q.name)}</b></span></a>`;
    const info = (t, v) => `<div><dt>${t}</dt><dd>${v}</dd></div>`;
    const none = '<span class="na">Non communiqué</span>';
    const cols = p.pos === 'G' ? COLS.G : COLS.X, ga = n(p.total.totalGoals) + n(p.total.goalAssists);
    const big = p.pos === 'G' ? [['Matchs', n(p.total.appearances)], ['Arrêts', n(p.total.saves)], ['Buts encaissés', n(p.total.goalsConceded)]]
      : [['Matchs', n(p.total.appearances)], ['Buts', n(p.total.totalGoals)], ['Passes décisives', n(p.total.goalAssists)], ['G/A', ga]];
    root.innerHTML = `
      <section class="ph"><div class="wrap ph-in">${arrow(prev, 'l')}
        <div class="ph-img">${portrait(p)}</div>
        <div class="ph-t"><a class="btn" href="#/joueurs">Effectif</a>
          <p class="ph-num" aria-label="Numéro ${esc(p.number || 'non attribué')}">${esc(p.number || '–')}</p>
          <h1>${p.first && p.first !== p.last ? `<small>${esc(p.first)}</small>` : ''}${esc(p.last)}</h1>
          <p class="ph-pos">${p.posName}${p.country ? ` · ${p.flag ? `<img src="${esc(p.flag)}" alt="" width="22" height="22"> ` : ''}${esc(country(p))}` : ''}</p>
          <dl class="info">${info('Âge', p.age ? `${p.age} ans` : none)}${info('Taille', p.cm ? `${(p.cm / 100).toFixed(2).replace('.', ' m ')}` : none)}${info('Poids', p.kg ? `${p.kg} kg` : none)}${info('Né le', p.born ? date(p.born, 'full') : none)}</dl>
        </div>${arrow(next, 'r')}</div></section>
      <section class="wrap sec"><h2>Saison ${CURRENT}/${CURRENT + 1}</h2>
        ${p.comps.length ? `<div class="bigs">${big.map(([t, v]) => `<div><b>${v}</b>${t}</div>`).join('')}</div>
        <div class="scroll"><table class="tb"><thead><tr><th scope="col">Compétition</th>${cols.map(c => `<th scope="col">${c[0]}</th>`).join('')}</tr></thead>
        <tbody>${p.comps.map(c => `<tr><th scope="row">${esc(c.name)}</th>${cols.map(f => `<td>${f[1](c.s)}</td>`).join('')}</tr>`).join('')}</tbody>
        <tfoot><tr><th scope="row">Total</th>${cols.map(f => `<td>${f[1](p.total)}</td>`).join('')}</tr></tfoot></table></div>
        <p class="muted">Matchs officiels uniquement, amicaux exclus.</p>` : empty("Ce joueur n'a pas encore joué de match officiel cette saison.")}
      </section>
      <section class="wrap sec"><h2>Actualités de ${esc(p.name)}</h2><div id="pn">${loading('Recherche des articles…')}</div></section>`;
    fill(root.querySelector('#pn'), async () => {
      const a = await playerNews(p.id);
      return a.length ? `<div class="news-grid">${a.map(x => articleCard(x)).join('')}</div>` : empty('Aucun article récent sur ce joueur.');
    }, 'Les actualités ne répondent pas.');
  }, 'La fiche du joueur ne répond pas.');
}

const COUNTRIES = { Spain: 'Espagne', Brazil: 'Brésil', Germany: 'Allemagne', Netherlands: 'Pays-Bas', Poland: 'Pologne', Croatia: 'Croatie', Denmark: 'Danemark', England: 'Angleterre', Sweden: 'Suède', Egypt: 'Égypte', Belgium: 'Belgique', Gambia: 'Gambie', 'The Gambia': 'Gambie', Israel: 'Israël', Argentina: 'Argentine', Uruguay: 'Uruguay', Morocco: 'Maroc', Italy: 'Italie' };
const country = p => COUNTRIES[p.country] || p.country;
