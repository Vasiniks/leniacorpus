/* Routing: #c-<creature>, #directory-<trait>-<trait>, #trees-<kind>, or a plain view name. */
(function () {
  'use strict';
  const { $$ } = LC.ui; let now = null;
  function go(e) {
    const [, name, arg] = /^#?([a-z]*)-?(.*)$/i.exec(location.hash), v = LC.views[name] ? name : 'observe';
    if (now && now !== v) LC.views[now].hide(); LC.views[v].show(v === 'observe' ? arg.replace(/^(chan|mine)-/, '$1:') : arg);
    if (now !== v && e) scrollTo(0, 0); now = v; $$('.bar nav a').forEach((a) => { if (a.dataset.view === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  }
  addEventListener('hashchange', go); go();
})();
