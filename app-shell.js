/* App bootstrap for index.php. The landing page's 3D scene is not used here. */
var map = null, grp = null, timer = null, onClick = null;
(function () {
  var app = document.getElementById('app');
  var currentUser = null;

  window.$ = function (selector) { return document.querySelector(selector); };
  window.P = function (html) {
    var panel = document.getElementById('panel');
    if (panel) panel.innerHTML = html;
  };
  window.esc = function (value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  window.badge = function (label, kind) { return '<span class="badge ' + (kind || '') + '">' + esc(label) + '</span>'; };
  window.val = function (id) { var el = document.getElementById(id); return el ? el.value : ''; };
  window.toast = function (message) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message; el.classList.add('on');
    clearTimeout(el._timer); el._timer = setTimeout(function () { el.classList.remove('on'); }, 3200);
  };
  window.api = async function (action, data) {
    var response = await fetch('api.php?a=' + encodeURIComponent(action), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Auth-Token': sessionStorage.getItem('tok') || '' },
      body: JSON.stringify(data || {})
    });
    var result = await response.json();
    if (!response.ok || result.error) throw new Error(result.error || 'Request failed.');
    return result;
  };

  function authView(register, message) {
    app.innerHTML = '<main class="auth"><section class="card">' +
      '<h2>SchoolPool</h2><p class="mute">Share the school run with nearby families.</p>' +
      (message ? '<p class="weak" role="alert">' + esc(message) + '</p>' : '') +
      '<form id="auth-form">' +
      (register ? '<label>Your name<input name="name" autocomplete="name" required></label><label>Phone<input name="phone" autocomplete="tel"></label>' : '') +
      '<label>Email<input name="email" type="email" autocomplete="email" required></label>' +
      '<label>Password<input name="pass" type="password" autocomplete="' + (register ? 'new-password' : 'current-password') + '" required minlength="8"></label>' +
      (register ? '<label>Account type<select name="role"><option value="rider">Parent</option><option value="driver">Driver</option></select></label>' : '') +
      '<button class="p" type="submit">' + (register ? 'Create account' : 'Log in') + '</button></form>' +
      '<button class="link" id="auth-toggle" type="button">' + (register ? 'Already have an account? Log in' : 'Create an account') + '</button>' +
      '</section></main>';
    document.getElementById('auth-form').addEventListener('submit', async function (event) {
      event.preventDefault();
      var values = Object.fromEntries(new FormData(event.currentTarget).entries());
      try {
        var result = await api(register ? 'register' : 'login', values);
        if (result.token) sessionStorage.setItem('tok', result.token);
        currentUser = result.user;
        appView();
      } catch (error) { authView(register, error.message); }
    });
    document.getElementById('auth-toggle').addEventListener('click', function () { authView(!register, ''); });
  }

  function appView() {
    app.innerHTML = '<div class="shell"><header><h1>SchoolPool</h1><p class="mute">' + esc(currentUser.name) + '</p>' +
      '<nav><button type="button" class="on">Shared rides</button></nav>' +
      '<button type="button" class="s" id="logout">Log out</button></header>' +
      '<main id="panel"><div class="card"><p class="mute">Loading your rides…</p></div></main>' +
      '<div id="map" aria-label="Map"></div></div>';
    document.getElementById('logout').addEventListener('click', function () {
      sessionStorage.removeItem('tok'); location.reload();
    });

    if (window.L) {
      map = L.map('map').setView([16.8661, 96.1951], 12);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19, attribution: '&copy; OpenStreetMap contributors'
      }).addTo(map);
      grp = L.layerGroup().addTo(map);
      map.on('click', function (event) { if (typeof onClick === 'function') onClick(event.latlng); });
      setTimeout(function () { map.invalidateSize(); }, 0);
    } else {
      document.getElementById('map').innerHTML = '<p class="empty">Map tiles need an internet connection.</p>';
    }

    if (currentUser.role === 'rider') {
      sharedView().catch(function (error) {
        console.error('SchoolPool startup:', error);
        P('<div class="card"><h2>Could not load your rides</h2><p class="mute">' + esc(error.message) + '</p><button class="p" onclick="sharedView()">Try again</button></div>');
      });
    } else {
      P('<div class="card"><h2>Welcome to SchoolPool</h2><p class="mute">Your ' + esc(currentUser.role) + ' account is signed in.</p><p class="mute">Use the verification and schedule tools to finish setting up your account.</p></div>');
    }
  }

  async function start() {
    if (!sessionStorage.getItem('tok')) { authView(false, ''); return; }
    try {
      var result = await api('me');
      if (!result.user) { sessionStorage.removeItem('tok'); authView(false, ''); return; }
      currentUser = result.user; appView();
    } catch (error) {
      sessionStorage.removeItem('tok'); authView(false, error.message);
    }
  }

  start();
})();
