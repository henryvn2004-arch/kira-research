// KIRA RESEARCH — public/js/admin-nav.js
// Shared admin sidebar. Each admin page holds <nav class="admin-sub-nav" id="admin-nav"></nav> followed by
// <script src="/js/admin-nav.js"></script>; this script (sync, so #admin-me exists before the page's own module runs)
// swaps the placeholder for the grouped sidebar. Styles: /css/admin.css. To add a page: add one row to GROUPS.
(function () {
  var GROUPS = [
    { title: 'Overview', items: [['/en/admin', 'Dashboard']] },
    { title: 'Customers', items: [['/en/admin/users', 'Users'], ['/en/admin/leads', 'Leads'], ['/en/admin/waitlist', 'Waitlist'], ['/en/admin/crm', 'CRM']] },
    { title: 'Revenue', items: [['/en/admin/transactions', 'Transactions'], ['/en/admin/funnel', 'Funnel']] },
    { title: 'Content', items: [['/en/admin/reports', 'Reports'], ['/en/admin/insights', 'Insights'], ['/en/admin/topics', 'Topics'], ['/en/admin/transcripts', 'Transcripts'], ['/en/admin/geo', 'GEO'], ['/en/admin/aggregators', 'Aggregators'], ['/en/admin/companies', 'Companies'], ['/en/admin/chains', 'Chains'], ['/en/admin/moves', 'Moves']] },
    { title: 'Operations', items: [['/en/admin/ops', 'Operations'], ['/en/admin/pipeline', 'Pipeline'], ['/en/admin/health', 'Health'], ['/en/admin/access', 'Admin access'], ['/en/admin/audit', 'Audit'], ['/en/admin/config', 'Settings']] }
  ];
  var ph = document.getElementById('admin-nav');
  if (!ph) return;
  var here = location.pathname.replace(/\.html$/, '').replace(/\/+$/, '') || '/';
  var html = '<button type="button" class="admin-side-toggle" aria-expanded="false" aria-controls="admin-side-menu">ADMIN ☰</button>' +
    '<div class="admin-side-menu" id="admin-side-menu"><div class="admin-side-brand">ADMIN</div>';
  GROUPS.forEach(function (g) {
    html += '<div class="admin-side-group"><div class="admin-side-title">' + g.title + '</div>';
    g.items.forEach(function (it) {
      html += '<a href="' + it[0] + '"' + (it[0] === here ? ' class="active" aria-current="page"' : '') + '>' + it[1] + '</a>';
    });
    html += '</div>';
  });
  html += '<div class="admin-side-me me" id="admin-me"></div></div>';
  var aside = document.createElement('aside');
  aside.className = 'admin-side';
  aside.innerHTML = html;
  ph.parentNode.classList.add('admin-shell');
  ph.parentNode.replaceChild(aside, ph);
  var btn = aside.querySelector('.admin-side-toggle');
  btn.addEventListener('click', function () {
    var open = aside.classList.toggle('open');
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
})();
