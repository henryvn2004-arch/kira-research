// Contact form: posts to /api/leads, which has the honeypot and the limits per address and per email.
(function () {
  const form = document.getElementById('contact-form');
  if (!form) return;
  const status = form.querySelector('.pg-status'), btn = form.querySelector('button');
  const say = key => { status.textContent = form.dataset[key]; };
  form.addEventListener('submit', async e => {
    e.preventDefault();
    status.textContent = '';
    btn.disabled = true;
    const body = Object.fromEntries(new FormData(form));
    Object.assign(body, { source: 'contact', locale: location.pathname.split('/')[1] || 'en' });
    try {
      const res = await fetch('/api/leads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (res.ok) { form.reset(); say('ok'); }
      else say(res.status === 429 ? 'busy' : res.status === 400 ? 'bad' : 'err');
    } catch (_e) { say('err'); }
    btn.disabled = false;
  });
})();
