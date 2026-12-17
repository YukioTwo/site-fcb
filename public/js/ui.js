// Petits composants partagés par toutes les pages.
import { result, isPlayed, isPostponed, BARCA } from './api.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => (/^https?:\/\//.test(u || '') ? esc(u) : '');

const fmt = o => new Intl.DateTimeFormat('fr-FR', o);
const F = {
  short: fmt({ weekday: 'short', day: 'numeric', month: 'short' }), long: fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
  time: fmt({ hour: '2-digit', minute: '2-digit' }), month: fmt({ month: 'long', year: 'numeric' }), full: fmt({ day: 'numeric', month: 'long', year: 'numeric' }),
  num: fmt({ day: '2-digit', month: '2-digit' })
};
export const date = (d, k) => F[k].format(d);
export const hour = m => (m.timeKnown ? date(m.date, 'time').replace(':', 'h') : 'Heure à confirmer');

const initials = n => n.split(/\s+/).filter(w => /^\p{Lu}/u.test(w)).slice(0, 2).map(w => w[0]).join('') || '?';

export const crest = (t, size = 32) => (t.logo
  ? `<img class="crest" src="${safeUrl(t.logo)}" alt="" width="${size}" height="${size}" loading="lazy" data-alt="${esc(initials(t.name))}">`
  : `<span class="crest crest-txt" style="width:${size}px;height:${size}px" aria-hidden="true">${esc(initials(t.name))}</span>`);

// p.photo = portrait officiel (cadré sur le buste) ; p.face = photo Wikimedia.
export function face(p, cls = '') {
  if (p.photo) return `<span class="face club ${cls}"><img src="${safeUrl(p.photo)}?width=470&height=470" alt="" loading="lazy"></span>`;
  if (p.face) return `<span class="face ${cls}"><img src="${safeUrl(p.face)}" alt="" loading="lazy" data-alt="${esc(initials(p.name))}"></span>`;
  return `<span class="face none ${cls}" aria-hidden="true">${esc(initials(p.name))}</span>`;
}

export const portrait = p => (p.photo
  ? `<img src="${safeUrl(p.photo)}?width=940&height=940" alt="${esc(p.name)}">`
  : p.face ? `<img class="wiki" src="${safeUrl(p.face)}" alt="${esc(p.name)}">`
  : `<span class="no-photo">${esc(initials(p.name))}</span>`);

// Image distante en échec -> initiales.
document.addEventListener('error', e => {
  const i = e.target;
  if (i.tagName !== 'IMG') return;
  if (i.closest('.art-img')) { i.closest('.art-img').remove(); return; }
  if (i.dataset.alt === undefined) return;
  const s = document.createElement('span');
  s.className = i.classList.contains('crest') ? 'crest crest-txt' : 'no-img';
  if (i.width && i.classList.contains('crest')) s.style.cssText = `width:${i.width}px;height:${i.height}px`;
  s.textContent = i.dataset.alt;
  i.replaceWith(s);
}, true);

const WORD = { V: 'Victoire', N: 'Nul', D: 'Défaite' };
export const badge = r => `<span class="res res-${r}" title="${WORD[r]}">${r}</span>`;

export const matchHref = m => `#/match/${m.slug}/${m.id}`;

export function scoreText(m) {
  const pens = m.home.pens !== null || m.away.pens !== null ? ` <small>(${m.home.pens ?? 0}-${m.away.pens ?? 0} tab)</small>` : '';
  return `${m.home.score} - ${m.away.score}${pens}`;
}

export function matchRow(m) {
  const played = isPlayed(m), live = m.state === 'in';
  const mid = played || live ? `<b class="sc">${scoreText(m)}</b>`
    : `<b class="sc sc-next">${isPostponed(m) ? 'Reporté' : m.timeKnown ? hour(m) : 'À confirmer'}</b>`;
  const team = (t, k) => `<span class="mt mt-${k}${t.id === BARCA ? ' is-b' : ''}"><span class="mt-n">${esc(t.name)}</span>${crest(t, 34)}</span>`;
  const inner = `<span class="m-date">${date(m.date, 'short')}<small>${esc(m.league)}${m.round ? ' · ' + esc(m.round) : ''}</small></span>
    ${team(m.home, 'h')}${mid}${team(m.away, 'a')}
    <span class="m-res">${live ? '<span class="live">En direct</span>' : played ? badge(result(m)) : ''}</span>`;
  return m.noDetail ? `<div class="m-row nodetail" title="Pas de détail disponible pour ce match">${inner}</div>` : `<a class="m-row" href="${matchHref(m)}">${inner}</a>`;
}

export function ago(iso) {
  const min = Math.round((Date.now() - new Date(iso)) / 60e3);
  if (min < 60) return `il y a ${Math.max(1, min)} min`;
  if (min < 1440) return `il y a ${Math.round(min / 60)} h`;
  if (min < 2880) return 'hier';
  return date(new Date(iso), 'full');
}

export function articleCard(a, cls = '') {
  const img = safeUrl(a.image);
  return `<a class="art ${img ? '' : 'art-txt'} ${cls}" href="${safeUrl(a.link)}" target="_blank" rel="noopener noreferrer">
    ${img ? `<span class="art-img"><img src="${img}" alt="" loading="lazy"></span>` : ''}
    <span class="art-b"><span class="art-s">${esc(a.source)} <time>${ago(a.date)}</time></span><strong>${esc(a.title)}</strong>${a.desc ? `<span class="art-d">${esc(a.desc)}</span>` : ''}</span></a>`;
}

export const loading = t => `<div class="loading" role="status"><i></i>${esc(t || 'Chargement…')}</div>`;
export const empty = t => `<p class="empty">${esc(t)}</p>`;
export const failed = t => `<div class="empty">${esc(t)} <button class="btn" data-retry>Réessayer</button></div>`;

// Onglets accessibles : [[clé, libellé]…]
export const tabs = (list, on, label) => `<div class="tabs" role="tablist" aria-label="${esc(label)}">${list.map(([k, t]) =>
  `<button role="tab" data-tab="${k}" aria-selected="${k === on}">${esc(t)}</button>`).join('')}</div>`;
export function bindTabs(box, fn) {
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-tab]');
    if (!b || !box.contains(b)) return;
    b.parentNode.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-selected', x === b));
    fn(b.dataset.tab);
  });
}

// Remplit un bloc de façon autonome : une source en panne ne casse pas le reste de la page.
export async function fill(el, work, msg) {
  if (!el) return;
  try { const h = await work(); if (typeof h === 'string') el.innerHTML = h; }
  catch (e) {
    console.error(e);
    el.innerHTML = failed(msg);
    el.querySelector('[data-retry]').onclick = () => { el.innerHTML = loading(); fill(el, work, msg); };
  }
}
