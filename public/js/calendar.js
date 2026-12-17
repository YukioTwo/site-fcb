import { teamSeason, extraFriendlies, CURRENT, FIRST_SEASON, seasonLabel, isPlayed, result } from './api.js';
import { esc, date, matchRow, loading, empty, fill } from './ui.js';

export function calendar(root, alive, y) {
  const year = /^\d{4}$/.test(y || '') && +y >= FIRST_SEASON && +y <= CURRENT ? +y : CURRENT;
  const years = Array.from({ length: CURRENT - FIRST_SEASON + 1 }, (_, i) => CURRENT - i);
  root.innerHTML = `<div class="wrap sec">
    <div class="h-row"><h1>Calendrier</h1><label class="sel">Saison <select id="yr">${years.map(v => `<option value="${v}"${v === year ? ' selected' : ''}>${seasonLabel(v)}</option>`).join('')}</select></label></div>
    <div id="cal">${loading('Chargement des matchs…')}</div></div>`;
  root.querySelector('#yr').onchange = e => { location.hash = `#/calendrier/${e.target.value}`; };

  fill(root.querySelector('#cal'), async () => {
    let list = await teamSeason('83', year);
    const el = root.querySelector('#cal');
    let comp = '';
    const draw = () => {
      if (!list.length) { el.innerHTML = empty('Aucun match trouvé pour cette saison.'); return; }
      const comps = [...new Set(list.map(m => m.league))];
      const shown = list.filter(m => !comp || m.league === comp);
      const played = shown.filter(isPlayed), n = r => played.filter(m => result(m) === r).length;
      const next = shown.find(m => m.state !== 'post');
      const months = new Map();
      for (const m of shown) { const k = date(m.date, 'month'); months.set(k, [...(months.get(k) || []), m]); }
      el.innerHTML = `<div class="chips" role="group" aria-label="Compétition">${['', ...comps].map(c => `<button data-c="${esc(c)}" aria-pressed="${c === comp}">${esc(c || 'Toutes')}</button>`).join('')}</div>
        <p class="muted sum">${played.length} matchs joués : ${n('V')} victoires, ${n('N')} nuls, ${n('D')} défaites.${next ? ' <button class="linkish" id="go">Aller au prochain match</button>' : ''}</p>
        ${[...months].map(([k, ms]) => `<section class="month"><h2>${esc(k)}</h2><div class="rows">${ms.map(m => (m === next ? `<div class="is-next" id="next-m">${matchRow(m)}</div>` : matchRow(m))).join('')}</div></section>`).join('')}`;
      el.querySelectorAll('[data-c]').forEach(b => { b.onclick = () => { comp = b.dataset.c; draw(); }; });
      const go = el.querySelector('#go');
      if (go) go.onclick = () => el.querySelector('#next-m').scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    };
    draw();
    // Complément facultatif : amicaux que le flux principal ne connaît pas.
    extraFriendlies(year, list).then(x => {
      if (x.length && alive()) { list = [...list, ...x].sort((a, b) => a.date - b.date); draw(); }
    }).catch(() => {});
  }, 'Le calendrier ne répond pas.');
}
