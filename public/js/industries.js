// Fills the number of published reports per sector from the library itself. Without it the links still work.
(function () {
  const grid = document.getElementById('sector-grid');
  if (!grid) return;
  fetch('/api/library-list?limit=1&product=any&status=published&locale=' + grid.dataset.locale)
    .then(r => (r.ok ? r.json() : Promise.reject(new Error('list ' + r.status))))
    .then(d => {
      const counts = (d.facets && d.facets.sectors) || {};
      grid.querySelectorAll('[data-sector]').forEach(li => {
        const n = counts[li.dataset.sector] || 0;
        const line = li.querySelector('.pg-count');
        line.querySelector('b').textContent = n.toLocaleString('en-US');
        line.hidden = !n;
        li.querySelector('[data-view]').hidden = !n;
      });
    })
    .catch(() => { /* counts stay hidden */ });
})();
