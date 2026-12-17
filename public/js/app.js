import { home } from './home.js';
import { calendar } from './calendar.js';
import { match } from './match.js';
import { newsPage } from './news.js';
import { squadPage, playerPage } from './players.js';
import { empty } from './ui.js';

// adresse -> [page, onglet actif du menu, titre]
const ROUTES = {
  '': [home, 'accueil', 'Accueil'], calendrier: [calendar, 'calendrier', 'Calendrier'], match: [match, 'calendrier', 'Match'],
  actualites: [newsPage, 'actualites', 'Actualités'], joueurs: [squadPage, 'joueurs', 'Joueurs'], joueur: [playerPage, 'joueurs', 'Joueur']
};
let visit = 0;

function route() {
  const id = ++visit;
  const [name, ...args] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const [page, nav, title] = ROUTES[name] || [root => { root.innerHTML = `<div class="wrap sec">${empty("Cette page n'existe pas.")}</div>`; }, '', 'Page introuvable'];
  document.title = `${title} · Site - FCB`;
  document.querySelectorAll('[data-nav]').forEach(a => (a.dataset.nav === nav ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  // Nouveau conteneur à chaque visite : une réponse tardive n'écrit jamais dans la mauvaise page.
  const root = document.createElement('div');
  document.getElementById('contenu').replaceChildren(root);
  window.scrollTo(0, 0);
  page(root, () => id === visit, ...args);
}

document.querySelector('.skip').addEventListener('click', e => { e.preventDefault(); document.getElementById('contenu').focus(); });
addEventListener('hashchange', route);
route();
