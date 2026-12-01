/* School search bar above the info box. Picking a saved school shows the family cars going there.
   Load after popup.js. */
(function () {
  let mk = null;
  const root = () => document.querySelector('.school-search');
  const res = () => document.getElementById('schoolRes');
  const isParent = () => typeof U !== 'undefined' && U && U.role !== 'admin'; // U is a top-level let in app.js, not on window
  function close() { const r = res(); if (r) r.hidden = true; }
  function fly(lat, lng, label) {
    if (mk) map.removeLayer(mk);
    map.setView([+lat, +lng], 16);
    mk = L.marker([+lat, +lng]).addTo(map).bindPopup(esc(label)).openPopup();
    close();
  }
  function pick(s) {
    if (!s) return;
    ['fs', 'ss', 'ps', 'rs'].forEach(id => { const el = document.getElementById(id); if (el) { el.value = s.id; if (el.onchange) el.onchange(); } });
    fly(s.lat, s.lng, s.name);
    if (isParent() && window.showSchoolRides) showSchoolRides(s.id);
  }
  function list(v) {
    const r = res(); if (!r) return;
    v = (v || '').trim().toLowerCase();
    const m = schools.filter(s => s.name.toLowerCase().includes(v));
    const hint = isParent() ? 'See family cars going here' : 'Saved school';
    r.innerHTML = m.map(s => `<button type="button" class="sr-item" data-id="${s.id}"><b>${esc(s.name)}</b><span class="mute">${hint}</span></button>`).join('')
      + (v ? `<button type="button" class="sr-item sr-web" data-q="${esc(v)}"><b>Search the map for “${esc(v)}”</b></button>` : '')
      || '<div class="mute sr-empty">No schools yet.</div>';
    r.hidden = false;
  }
  async function online(v) {
    v = (v || '').trim(); if (!v) return;
    const r = res(); r.hidden = false; r.innerHTML = '<div class="mute sr-empty">Searching…</div>';
    try {
      const j = await (await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=5&q=' + encodeURIComponent(v))).json();
      r.innerHTML = j.length ? j.map(p => `<button type="button" class="sr-item" data-lat="${p.lat}" data-lng="${p.lon}" data-name="${esc(p.display_name.split(',')[0])}"><b>${esc(p.display_name.split(',').slice(0, 2).join(','))}</b><span class="mute">${esc(p.display_name.split(',').slice(2, 4).join(','))}</span></button>`).join('')
        : '<div class="mute sr-empty">Nothing found on the map.</div>';
    } catch (e) { r.innerHTML = '<div class="mute sr-empty">Search needs an internet connection.</div>'; }
  }
  function build() {
    const ta = document.querySelector('.top-actions');
    if (!ta || ta.querySelector('.school-search')) return;
    const w = document.createElement('div'); w.className = 'school-search';
    w.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
      <input id="schoolQ" type="search" placeholder="Search your school…" autocomplete="off" aria-label="Search school"><div id="schoolRes" class="school-res" hidden></div>`;
    ta.insertBefore(w, ta.firstChild);
    const q = w.querySelector('input'), r = w.querySelector('#schoolRes');
    q.addEventListener('input', () => list(q.value));
    q.addEventListener('focus', () => list(q.value));
    q.addEventListener('keydown', e => { if (e.key === 'Escape') close(); if (e.key === 'Enter') online(q.value); });
    r.addEventListener('click', e => {
      const b = e.target.closest('.sr-item'); if (!b) return;
      if (b.dataset.id) pick(schools.find(s => String(s.id) === b.dataset.id));
      else if (b.dataset.q) online(b.dataset.q);
      else fly(b.dataset.lat, b.dataset.lng, b.dataset.name);
    });
  }
  document.addEventListener('click', e => { const w = root(); if (w && !w.contains(e.target)) close(); });

  const _shell = window.shell;
  window.shell = function () { _shell(); build(); };
  const _go = window.go;
  window.go = function (t) { if (mk && window.map) { map.removeLayer(mk); mk = null; } return _go(t); };
})();