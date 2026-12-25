/* Routing: #home, #c-<creature>, #directory-<trait>-<trait>, #trees-<kind>, or a plain view name. */
(function () {
  'use strict';
  const { $$ } = LC.ui; let now = null;
  function go(e) {
    const [, name, arg] = /^#?([a-z]*)-?(.*)$/i.exec(location.hash), v = LC.views[name] ? name : name === 'c' ? 'observe' : 'home';
    if (now && now !== v) LC.views[now].hide(); LC.views[v].show(v === 'observe' ? arg.replace(/^(chan|mine|found|demo)-/, '$1:') : arg);
    if (now !== v && e) scrollTo(0, 0); now = v; $$('.bar nav a').forEach((a) => { if (a.dataset.view === v) { a.setAttribute('aria-current', 'page'); const n = a.parentNode; n.scrollLeft = a.offsetLeft - n.offsetLeft - (n.clientWidth - a.offsetWidth) / 2; } else a.removeAttribute('aria-current'); });
  }
  LC.search = (q) => { LC.views.directory.query(q); if (location.hash === '#directory') scrollTo(0, 0); else location.hash = '#directory'; };
  const box = document.querySelector('.bar-search'); box.addEventListener('submit', (e) => { e.preventDefault(); LC.search(box.firstElementChild.value); box.firstElementChild.value = ''; });
  addEventListener('hashchange', go); go();
})();
