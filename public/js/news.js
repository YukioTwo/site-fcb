import { news } from './api.js';
import { articleCard, loading, empty, fill, ago } from './ui.js';

const STEP = 24;

export function newsPage(root) {
  root.innerHTML = `<div class="wrap sec"><h1>Actualités</h1><div id="list">${loading('Le bot rassemble les articles…')}</div></div>`;
  fill(root.querySelector('#list'), async () => {
    const { articles, updated } = await news();
    if (!articles.length) return empty("Le bot n'a pas encore trouvé d'article. Reviens dans une minute.");
    const el = root.querySelector('#list');
    let n = STEP;
    const draw = () => {
      el.innerHTML = `<p class="muted">${articles.length} articles sur le Barça et ses joueurs${updated ? `, mis à jour ${ago(updated)}` : ''}.</p>
        <div class="news-grid">${articles.slice(0, n).map(a => articleCard(a)).join('')}</div>
        ${n < articles.length ? '<button class="btn more">Afficher plus d\'articles</button>' : ''}`;
      const b = el.querySelector('.more');
      if (b) b.onclick = () => { n += STEP; draw(); };
    };
    draw();
  }, 'Les actualités ne répondent pas.');
}
