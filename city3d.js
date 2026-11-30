/* SchoolPool 3D city view. Exposes window.City3D. Needs Three.js r128 loaded before this file. */
(function () {
  'use strict';
  var root = null, canvas = null, renderer = null, cam = null, clock = null, els = {};
  var on = false, raf = 0, built = null, data = null, seed = 7;

  function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
  function sm(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
  function M(c, o) { return new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.55, metalness: 0.05 }, o || {})); }
  function glow(c, o) { return new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o === undefined ? 1 : o, blending: THREE.AdditiveBlending, depthWrite: false }); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function ensureRoot(container) {
    if (root) return;
    root = document.createElement('div');
    root.className = 'city3d';
    root.style.cssText = 'position:absolute;inset:0;z-index:900;display:none;overflow:hidden;background:linear-gradient(#cfe0ff,#f1e8ff)';
    root.innerHTML =
      '<div class="c3-msg" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#4b3fb0;font:600 15px system-ui;padding:20px;text-align:center"></div>' +
      '<div class="c3-verified" style="position:absolute;left:14px;top:14px;padding:8px 12px;border-radius:12px;background:rgba(255,255,255,.85);font:600 13px system-ui;box-shadow:0 6px 18px rgba(60,50,150,.15)"></div>' +
      '<div class="c3-eta" style="position:absolute;left:0;top:0;display:none;padding:10px 14px;border-radius:14px;background:rgba(255,255,255,.88);font:600 13px system-ui;color:#1b2333;box-shadow:0 8px 24px rgba(60,50,150,.18);white-space:nowrap"></div>' +
      '<div class="c3-child" style="position:absolute;left:0;top:0;display:none;padding:8px 12px;border-radius:12px;background:rgba(255,255,255,.88);font:600 12px system-ui;color:#1b2333;box-shadow:0 8px 24px rgba(60,50,150,.18);white-space:nowrap"></div>' +
      '<div class="c3-safe" style="position:absolute;left:50%;bottom:16px;transform:translate(-50%,20px);opacity:0;transition:opacity .5s,transform .5s;padding:12px 18px;border-radius:14px;background:linear-gradient(135deg,#ffd9a8,#ffb38a);color:#5a2b12;font:700 15px system-ui;box-shadow:0 10px 26px rgba(200,110,60,.3);white-space:nowrap">Child is safe — Arrived at school</div>';
    canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    root.insertBefore(canvas, root.firstChild);
    container.appendChild(root);
    els.msg = root.querySelector('.c3-msg');
    els.verified = root.querySelector('.c3-verified');
    els.eta = root.querySelector('.c3-eta');
    els.child = root.querySelector('.c3-child');
    els.safe = root.querySelector('.c3-safe');
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    cam = new THREE.PerspectiveCamera(38, 1, 0.1, 300);
    clock = new THREE.Clock();
    window.addEventListener('resize', size);
  }

  function size() {
    if (!root || !on) return;
    var w = root.clientWidth, h = root.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  }

  // Convert trip stops (lat/lng) into a local scene; 1 unit = roughly the same ratio for the whole route
  function layout(t) {
    var st = (t.stops || []).filter(function (s) { return s.lat && s.lng; });
    if (!st.length) return null;
    var o = { lat: +st[0].lat, lng: +st[0].lng };
    var kx = 111.32 * Math.cos(o.lat * Math.PI / 180), ky = 110.57;
    var raw = st.map(function (s) { return { x: (s.lng - o.lng) * kx, z: -(s.lat - o.lat) * ky }; });
    if (t.booking && t.booking.pickup_lat) raw.unshift({ x: (t.booking.pickup_lng - o.lng) * kx, z: -(t.booking.pickup_lat - o.lat) * ky });
    var ext = 0;
    raw.forEach(function (p) { ext = Math.max(ext, Math.abs(p.x), Math.abs(p.z)); });
    var s = ext > 0 ? 13 / ext : 1;
    var V = raw.map(function (p) { return new THREE.Vector3(p.x * s, 0, p.z * s); });
    var clean = [V[0]];
    for (var i = 1; i < V.length; i++) if (V[i].distanceTo(clean[clean.length - 1]) > 0.05) clean.push(V[i]);
    if (clean.length < 2) clean.push(clean[0].clone().add(new THREE.Vector3(2, 0, 0)));
    var curve = new THREE.CatmullRomCurve3(clean, false, 'centripetal');
    var samples = curve.getPoints(240);
    var center = new THREE.Vector3();
    samples.forEach(function (p) { center.add(p); });
    center.multiplyScalar(1 / samples.length);
    return {
      key: JSON.stringify(raw), st: st, curve: curve, samples: samples, center: center,
      P: function (lat, lng) { return new THREE.Vector3((lng - o.lng) * kx * s, 0, -(lat - o.lat) * ky * s); },
      ext: Math.max(clean.reduce(function (m, v) { return Math.max(m, Math.abs(v.x), Math.abs(v.z)); }, 0), 8),
      pickup: clean[0], school: clean[clean.length - 1], lengthKm: curve.getLength() / s
    };
  }

  function build(L, old) {
    var scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xe9e1ff, 45, 120);
    scene.add(new THREE.HemisphereLight(0xf4efff, 0x7b86c9, 1.1));
    var sun = new THREE.DirectionalLight(0xfff0d8, 1.2);
    sun.position.set(-10, 22, 12); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
    var sc = sun.shadow.camera; sc.left = -L.ext * 1.8; sc.right = L.ext * 1.8; sc.top = L.ext * 1.8; sc.bottom = -L.ext * 1.8; sc.far = 80;
    scene.add(sun);

    var ground = new THREE.Mesh(new THREE.CircleGeometry(L.ext * 4, 48), M(0xdcd4f6, { roughness: 0.95 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

    function clear(p) {
      for (var i = 0; i < L.samples.length; i += 4) if (Math.hypot(L.samples[i].x - p.x, L.samples[i].z - p.z) < 1.6) return false;
      return true;
    }

    // Miniature city blocks, kept off the route
    var half = L.ext * 1.6, step = 2.6;
    var palette = [0xfff4e6, 0xe9f4ff, 0xf3e8ff, 0xe6f7ef, 0xffe9ef].map(function (c) { return M(c); });
    for (var x = -half; x <= half; x += step) for (var z = -half; z <= half; z += step) {
      var p = new THREE.Vector3(x + rnd() * 0.6, 0, z + rnd() * 0.6);
      if (rnd() < 0.3 || !clear(p)) continue;
      var h = 0.6 + rnd() * 2.6;
      var b = new THREE.Mesh(new THREE.BoxGeometry(1.4 + rnd() * 0.6, h, 1.4 + rnd() * 0.6), palette[Math.floor(rnd() * palette.length)]);
      b.position.set(p.x, h / 2, p.z); b.castShadow = true; b.receiveShadow = true; scene.add(b);
    }

    // Trees
    var leaves = [0x9fd8b5, 0xa9c8f2, 0xb6e3c4].map(function (c) { return M(c, { roughness: 0.8 }); });
    var trees = [];
    for (var n = 0; n < 60; n++) {
      var tp = new THREE.Vector3((rnd() * 2 - 1) * half, 0, (rnd() * 2 - 1) * half);
      if (!clear(tp)) continue;
      var tg = new THREE.Group(); tg.position.copy(tp); tg.scale.setScalar(0.7 + rnd() * 0.5); scene.add(tg);
      var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.9, 8), M(0x9a7a6f)); trunk.position.y = 0.45; tg.add(trunk);
      var crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 1), leaves[n % 3]); crown.position.y = 1.4; crown.castShadow = true; tg.add(crown);
      trees.push(crown);
    }

    // Glowing route, drawn ahead of the car
    var routeGeo = new THREE.TubeGeometry(L.curve, 240, 0.16, 8, false);
    var route = new THREE.Mesh(routeGeo, glow(0x9d8cff, 1)); route.position.y = 0.12; scene.add(route);
    var halo = new THREE.Mesh(new THREE.TubeGeometry(L.curve, 240, 0.4, 10, false), glow(0x42d4ff, 0.2)); halo.position.y = 0.12; scene.add(halo);

    function pin(pos, color) {
      var g = new THREE.Group();
      var stem = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.9, 12), M(color, { emissive: color, emissiveIntensity: 0.2 }));
      stem.rotation.x = Math.PI; stem.position.y = 0.7; g.add(stem);
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 16), M(color, { emissive: color, emissiveIntensity: 0.5 }));
      head.position.y = 1.2; g.add(head);
      var ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 40), glow(color, 0.8));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; g.add(ring);
      g.position.copy(pos); scene.add(g);
      return { ring: ring, head: head };
    }
    var pickupPin = pin(L.pickup, 0xff9d6b);
    var schoolPin = pin(L.school, 0x4f67c9);
    L.st.slice(1, -1).forEach(function (s) {
      var d = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), M(0xffffff));
      d.position.copy(L.P(+s.lat, +s.lng)).add(new THREE.Vector3(0, 0.2, 0)); scene.add(d);
    });

    // Parent SUV
    var car = new THREE.Group(); scene.add(car);
    var body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 0.75), M(0xf6f4ff, { roughness: 0.22, metalness: 0.35 }));
    body.position.y = 0.6; body.castShadow = true; car.add(body);
    var cab = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.42, 0.66), M(0x23294a, { roughness: 0.05, transparent: true, opacity: 0.55 }));
    cab.position.set(-0.1, 1.05, 0); car.add(cab);
    var wheels = [];
    [[0.9, 0.26, 0.4], [0.9, 0.26, -0.4], [-0.9, 0.26, 0.4], [-0.9, 0.26, -0.4]].forEach(function (q) {
      var w = new THREE.Group(); w.position.set(q[0], q[1], q[2]); car.add(w);
      var tire = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.2, 16), M(0x1b1e2a, { roughness: 0.85 }));
      tire.rotation.x = Math.PI / 2; w.add(tire); wheels.push(w);
    });
    var shield = new THREE.Mesh(new THREE.SphereGeometry(1.7, 28, 20), glow(0x6fe8ff, 0)); shield.position.y = 0.8; car.add(shield);

    // Child
    var child = new THREE.Group(); scene.add(child);
    var cb = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.45, 10), M(0x7b5cff)); cb.position.y = 0.45; child.add(cb);
    var chh = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 14), M(0xf2c7a5)); chh.position.y = 0.9; child.add(chh);
    child.scale.setScalar(0.9);

    // Traffic loops around the city
    var cols = [0xffffff, 0xffd9c2, 0xc9d6ff, 0xd9f5e6, 0xf1d6ff];
    var traffic = [];
    for (var k = 0; k < 6; k++) {
      var tc = new THREE.Group();
      var tb = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.36, 0.5), M(cols[k % cols.length], { roughness: 0.3, metalness: 0.2 }));
      tb.position.y = 0.3; tb.castShadow = true; tc.add(tb); scene.add(tc);
      traffic.push({ g: tc, rx: L.ext * (1.3 + (k % 3) * 0.25), rz: L.ext * (0.9 + (k % 2) * 0.3), speed: 0.12 + k * 0.03, phase: k * 1.1 });
    }

    // Clouds
    var clouds = [];
    for (var c = 0; c < 4; c++) {
      var cg = new THREE.Group();
      [[0, 0, 0, 1.2], [1.1, 0.2, 0, 0.9], [-1, 0.1, 0.2, 0.8]].forEach(function (s) {
        var m = new THREE.Mesh(new THREE.SphereGeometry(s[3], 14, 10), M(0xffffff, { roughness: 1, transparent: true, opacity: 0.9 }));
        m.position.set(s[0], s[1], s[2]); cg.add(m);
      });
      cg.position.set(-half * 1.5 + c * half * 0.8, 11 + (c % 2) * 2, -half * 0.6);
      scene.add(cg); clouds.push(cg);
    }

    var b = {
      key: L.key, L: L, scene: scene, car: car, body: body, wheels: wheels, child: child, shield: shield,
      pickupPin: pickupPin, schoolPin: schoolPin, routeGeo: routeGeo, routeIdx: routeGeo.index.count,
      traffic: traffic, clouds: clouds, trees: trees, shown: 0, target: 0, info: null
    };
    if (old) { b.shown = old.shown; b.target = old.target; }
    return b;
  }

  function nearestFrac(L, v) {
    var best = 0, bd = Infinity;
    for (var i = 0; i < L.samples.length; i++) {
      var d = Math.hypot(L.samples[i].x - v.x, L.samples[i].z - v.z);
      if (d < bd) { bd = d; best = i; }
    }
    return best / (L.samples.length - 1);
  }

  function place(el, world, dx, dy) {
    var v = world.clone().project(cam);
    if (v.z > 1) { el.style.opacity = '0'; return; }
    el.style.opacity = '1';
    var x = (v.x + 1) / 2 * root.clientWidth + dx, y = (1 - v.y) / 2 * root.clientHeight + dy;
    el.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-50%)';
  }

  // Called every few seconds with the trip status from the server
  function update(t) {
    data = t;
    if (!root) return;
    var L = layout(t);
    if (!L) {
      els.msg.style.display = 'flex';
      els.msg.textContent = 'The 3D route appears here once a trip is booked.';
      els.eta.style.display = 'none'; els.child.style.display = 'none';
      return;
    }
    els.msg.style.display = 'none';
    if (!built || built.key !== L.key) built = build(L, built);
    var p = built.target;
    if (t.state === 'completed') p = 1;
    else {
      var sv = null;
      if (t.live && t.loc_driver) sv = L.P(+t.loc_driver.lat, +t.loc_driver.lng);
      else if (t.last_checkpoint) sv = L.P(+t.last_checkpoint.lat, +t.last_checkpoint.lng);
      if (sv) p = nearestFrac(L, sv);
      else if (t.state === 'not_started') p = 0;
    }
    built.target = p;
    built.info = t;
    var verified = !!t.verified;
    els.verified.textContent = verified ? '✔ Driver verified' : 'Driver verification pending';
    els.verified.style.color = verified ? '#23935a' : '#c2741f';
    els.eta.style.display = 'block'; els.child.style.display = 'block';
  }

  function tick() {
    var now = clock.getElapsedTime();
    var B = built;
    if (B) {
      var L = B.L, t = B.info || {};
      B.shown += (B.target - B.shown) * 0.035;
      var u = clamp(B.shown, 0, 0.999);
      var pos = L.curve.getPointAt(u), tg = L.curve.getTangentAt(u);
      var prev = B.car.position.clone();
      B.car.position.copy(pos);
      B.car.rotation.y = Math.atan2(-tg.z, tg.x);
      var dist = pos.distanceTo(prev);
      B.wheels.forEach(function (w) { w.rotation.z -= dist / 0.26; });        // wheels roll
      B.body.position.y = 0.6 + Math.sin(now * 9) * 0.01 * clamp(dist * 60, 0, 1); // suspension
      B.routeGeo.setDrawRange(0, 3 * Math.floor(B.routeIdx * clamp(B.shown + 0.12, 0, 1) / 3));

      var boarded = t.child_state === 'On board';
      var dropped = t.child_state === 'Dropped off';
      B.shield.material.opacity = boarded ? 0.16 + 0.07 * Math.sin(now * 4) : 0;
      var waiting = !boarded && !dropped;
      B.pickupPin.ring.scale.setScalar(waiting ? 1 + 0.35 * Math.sin(now * 3) : 1);
      B.schoolPin.ring.scale.setScalar(1 + 0.2 * Math.sin(now * 3));

      B.scene.updateMatrixWorld(true);
      if (boarded) B.child.position.copy(B.car.localToWorld(new THREE.Vector3(-0.35, 1.0, 0)));
      else if (dropped) B.child.position.copy(L.school).add(new THREE.Vector3(0.9, 0, 0.6));
      else B.child.position.copy(L.pickup).add(new THREE.Vector3(0.9, 0, 0.6));

      B.traffic.forEach(function (c) {
        var th = c.phase + now * c.speed;
        var dx = -c.rx * Math.sin(th), dz = c.rz * Math.cos(th);
        c.g.position.set(c.rx * Math.cos(th), 0, c.rz * Math.sin(th));
        c.g.rotation.y = Math.atan2(-dz, dx);
      });
      B.trees.forEach(function (c, i) { c.rotation.z = Math.sin(now * 1.2 + i) * 0.03; });
      B.clouds.forEach(function (c, i) { c.position.x += 0.4 * (0.016 + i * 0.003); if (c.position.x > 50) c.position.x = -50; });

      // Camera: slow orbit above the route
      var a = Math.sin(now * 0.12) * 0.22, R = L.ext * 2.1 + 8;
      cam.position.set(L.center.x + Math.sin(a) * R, L.ext * 1.1 + 6, L.center.z + Math.cos(a) * R);
      cam.lookAt(L.center.x, 0.6, L.center.z);
      cam.updateMatrixWorld();

      // Live ETA and child status
      var arrived = B.shown > 0.98 || t.state === 'completed';
      var kmLeft = (1 - B.shown) * L.lengthKm, mins = Math.max(0, Math.round(kmLeft / 25 * 60));
      var driver = t.booking ? t.booking.driver : 'Driver';
      els.eta.innerHTML = arrived ? '🚗 ' + esc(driver) + '<br><b>Arrived</b>'
        : '🚗 ' + esc(driver) + '<br>ETA ~' + mins + ' min' + (t.next_stop ? ' · ' + esc(t.next_stop.name) : '');
      var childTxt = dropped ? '✔ Dropped off' : (boarded ? '👧 On board' : '👧 Waiting for pickup');
      els.child.textContent = childTxt;
      els.safe.style.opacity = dropped ? '1' : '0';
      els.safe.style.transform = dropped ? 'translate(-50%,0)' : 'translate(-50%,20px)';

      place(els.eta, B.car.position.clone().add(new THREE.Vector3(0, 2.6, 0)), -70, -10);
      place(els.child, B.child.position.clone().add(new THREE.Vector3(0, 1.9, 0)), 70, -10);
      renderer.render(B.scene, cam);
    }
  }

  function loop() { raf = requestAnimationFrame(loop); tick(); }

  function toggle(container) {
    if (!window.THREE) return false;
    ensureRoot(container);
    on = !on;
    root.style.display = on ? 'block' : 'none';
    if (on) {
      size();
      if (!raf) loop();
      if (data) update(data);
    } else {
      cancelAnimationFrame(raf); raf = 0;
    }
    return on;
  }
  function hide() {
    if (!root) return;
    on = false; root.style.display = 'none';
    cancelAnimationFrame(raf); raf = 0;
  }
  window.City3D = { toggle: toggle, update: update, hide: hide, visible: function () { return on; } };
})();