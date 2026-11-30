/* SchoolPool product hero (real-time, loops every 22 s).
   Sequence: the parent SUV turns in place, nearby families appear and their routes draw in,
   a second parent's car joins, two children converge on one monthly cost, then the camera
   returns to the SUV, which is where the loop starts. Needs Three.js r128 loaded first. */
(function () {
  var box = document.getElementById('hero3d');
  if (!box) return;
  var fb = box.querySelector('.fallback');
  function fallback() { if (fb) fb.style.display = 'flex'; }
  if (!window.THREE) { fallback(); return; }

  var renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true }); }
  catch (e) { fallback(); return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputEncoding = THREE.sRGBEncoding;
  box.insertBefore(renderer.domElement, box.firstChild);
  if (fb) fb.style.display = 'none';

  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var speed = reduce ? 0.3 : 1, LOOP = 22;
  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe4dfd5);
  scene.fog = new THREE.Fog(0xe4dfd5, 24, 50);
  var cam = new THREE.PerspectiveCamera(28, 1, 0.1, 120);

  // Soft studio reflections from a small emissive set
  var envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0xf2efe9);
  [[0, 8, 0, 20, 0.1, 20, 1.6], [-10, 3, 0, 0.2, 6, 12, 0.9], [10, 3, 0, 0.2, 6, 12, 0.6], [0, 3, -10, 20, 6, 0.2, 0.7]].forEach(function (p) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(p[3], p[4], p[5]), new THREE.MeshBasicMaterial({ color: new THREE.Color(p[6], p[6], p[6]) }));
    m.position.set(p[0], p[1], p[2]); envScene.add(m);
  });
  var pmrem = new THREE.PMREMGenerator(renderer);
  var envTex = pmrem.fromScene(envScene, 0.04).texture;
  pmrem.dispose();

  function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
  function sm(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
  function win(t, t0, t1, f) { return sm((t - t0) / f) * (1 - sm((t - t1 + f) / f)); }
  function MP(c, o) {
    return new THREE.MeshPhysicalMaterial(Object.assign({ color: c, roughness: 0.35, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.12, envMap: envTex, envMapIntensity: 1 }, o || {}));
  }
  function add(p, m) { m.castShadow = true; m.receiveShadow = true; p.add(m); return m; }

  // Light: warm key, soft fill, shadows on the floor
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9d978b, 0.7));
  var key = new THREE.DirectionalLight(0xfff4e6, 2.0);
  key.position.set(-6, 10, 7); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, far: 40 });
  key.shadow.bias = -0.0004; key.shadow.radius = 6;
  scene.add(key);
  var rim = new THREE.DirectionalLight(0xe8f6ef, 0.6); rim.position.set(7, 5, -6); scene.add(rim);

  var floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64), new THREE.MeshStandardMaterial({ color: 0xcfc8bb, roughness: 0.5, metalness: 0 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  // The SUV. Built to the proportions of a compact family SUV; local units, scaled by CS.
  var CS = 0.85;
  function buildSUV(paintColor) {
    var g = new THREE.Group(); g.scale.setScalar(CS);
    var paint = MP(paintColor, { roughness: 0.22, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05 });
    var chrome = MP(0xdfe3e8, { roughness: 0.15, metalness: 1 });
    var dark = MP(0x161b1b, { roughness: 0.4 });
    function extrude(pts, depth, mat, bevel) {
      var s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]);
      for (var i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
      s.closePath();
      var geo = new THREE.ExtrudeGeometry(s, { depth: depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 8 });
      geo.translate(0, 0, -depth / 2);
      return new THREE.Mesh(geo, mat);
    }
    add(g, extrude([[-2.3, 0.42], [2.25, 0.42], [2.35, 0.72], [2.28, 0.98], [1.5, 1.08], [-1.7, 1.12], [-2.3, 1.02]], 1.7, paint, 0.08));
    // Glass cabin with a slightly see-through tint, so the interior reads through it
    var glass = MP(0x1b2530, { roughness: 0.05, metalness: 0.2, clearcoat: 1, transparent: true, opacity: 0.8, depthWrite: false });
    add(g, extrude([[1.2, 1.06], [0.4, 1.62], [-1.1, 1.66], [-1.6, 1.1]], 1.5, glass, 0.05));
    var seat = MP(0x2c3238, { roughness: 0.8 });
    [-0.5, 0.5].forEach(function (z) { add(g, new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.2), seat)).position.set(-0.2, 1.2, z); });
    // Front: grille, slats, badge, fog lights
    add(g, new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 1.1), dark)).position.set(2.34, 0.82, 0);
    [0.7, 0.82, 0.94].forEach(function (y) { add(g, new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 1.0), chrome)).position.set(2.36, y, 0); });
    var badge = add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 24), chrome));
    badge.rotation.z = Math.PI / 2; badge.position.set(2.4, 0.82, 0);
    [-0.7, 0.7].forEach(function (z) { add(g, new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.26), dark)).position.set(2.26, 0.52, z); });
    // LED headlights (gentle pulse) and red tail lights
    var led = new THREE.MeshStandardMaterial({ color: 0xeaf6ff, emissive: 0xbfe6ff, emissiveIntensity: 1.5 });
    [-0.6, 0.6].forEach(function (z) { add(g, new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.46), led)).position.set(2.2, 0.98, z); });
    var tail = new THREE.MeshStandardMaterial({ color: 0xd9423a, emissive: 0xd9423a, emissiveIntensity: 0.8 });
    [-0.7, 0.7].forEach(function (z) { add(g, new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.3), tail)).position.set(-2.3, 1.0, z); });
    [-0.72, 0.72].forEach(function (z) { add(g, new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.04, 0.05), chrome)).position.set(-0.3, 1.7, z); });
    // Wheels: tyre, rim and five spokes on one axle
    var tireM = MP(0x161b1b, { roughness: 0.9, clearcoat: 0 });
    var wheels = [];
    [[1.45, 0.45, 0.9], [1.45, 0.45, -0.9], [-1.45, 0.45, 0.9], [-1.45, 0.45, -0.9]].forEach(function (p) {
      var w = new THREE.Group(); w.position.set(p[0], p[1], p[2]); g.add(w);
      var sp = new THREE.Group(); w.add(sp);
      var tire = add(sp, new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.26, 40), tireM)); tire.rotation.x = Math.PI / 2;
      var rimG = add(sp, new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.27, 40), chrome)); rimG.rotation.x = Math.PI / 2;
      for (var i = 0; i < 5; i++) {
        var s = add(sp, new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.5, 0.06), chrome));
        s.position.z = p[2] > 0 ? 0.14 : -0.14; s.rotation.z = i * Math.PI * 2 / 5;
      }
      wheels.push(sp);
    });
    return { g: g, wheels: wheels, led: led };
  }

  // Parent SUV (white) at the origin, second family car (graphite) that joins later
  var main = buildSUV(0x1f5c55); scene.add(main.g);
  var second = buildSUV(0x3b4247); second.g.visible = false; scene.add(second.g);
  var ORIGIN = new THREE.Vector3(0, 0.22, 0);
  main.g.position.copy(ORIGIN);

  // Nearby homes (verified family points) and routes
  var homes = [new THREE.Vector3(-6.5, 0, 3.5), new THREE.Vector3(-5.2, 0, -4.2), new THREE.Vector3(5.6, 0, 4.6), new THREE.Vector3(-1.8, 0, 6.4), new THREE.Vector3(6.2, 0, -2.6)];
  var SCHOOL = new THREE.Vector3(7.5, 0, -6), JOIN = new THREE.Vector3(-2.5, 0, -1.5);
  var TEAL = 0x2f8f85, AMBER = 0xc4691f;

  function marker(pos, color) {
    var g = new THREE.Group();
    var dot = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 16), new THREE.MeshStandardMaterial({ color: color, emissive: color, emissiveIntensity: 0.6 }));
    dot.position.y = 0.2; g.add(dot);
    var ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.42, 40), new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; g.add(ring);
    g.position.copy(pos); g.scale.setScalar(0.001); scene.add(g);
    return { g: g, ring: ring, dot: dot };
  }
  var homeMarks = homes.map(function (h) { return marker(h, TEAL); });
  var schoolMark = marker(SCHOOL, AMBER);

  // Curved route: arcs up from a point and lands on the destination
  function arc(a, b) {
    var mid = a.clone().lerp(b, 0.5); mid.y = 1.4;
    return new THREE.CatmullRomCurve3([a.clone().setY(0.2), mid, b.clone().setY(0.2)], false, 'centripetal');
  }
  function routeLine(curve, color) {
    var geo = new THREE.TubeGeometry(curve, 120, 0.05, 8, false);
    var mat = new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
    var mesh = new THREE.Mesh(geo, mat); scene.add(mesh);
    return { mesh: mesh, mat: mat, idx: geo.index.count, geo: geo };
  }
  var homeRoutes = homes.map(function (h) { return routeLine(arc(h, new THREE.Vector3(0, 0, 0)), TEAL); });
  var schoolRoute = routeLine(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.2, 0), new THREE.Vector3(3, 0.6, -1.4), SCHOOL.clone().setY(0.2)], false, 'centripetal'), AMBER);
  var car2Path = new THREE.CatmullRomCurve3([new THREE.Vector3(-15, 0, -9), new THREE.Vector3(-8, 0, -5.2), JOIN.clone().setY(0.2)], false, 'centripetal');
  var car2Route = routeLine(car2Path, TEAL);

  // Two children who converge into one monthly cost
  function child(color) {
    var g = new THREE.Group();
    var b = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.45, 12), new THREE.MeshStandardMaterial({ color: color, roughness: 0.5 }));
    b.position.y = 0.45; g.add(b);
    var h = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 14), new THREE.MeshStandardMaterial({ color: 0xe9c8a8, roughness: 0.6 }));
    h.position.y = 0.9; g.add(h);
    scene.add(g); return g;
  }
  var kids = [child(AMBER), child(TEAL)];
  var COST = new THREE.Vector3(0, 3.1, 0);
  var costDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.06, 64), MP(0xffffff, { roughness: 0.2, clearcoat: 1 }));
  costDisk.position.copy(COST); scene.add(costDisk);
  var costRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.03, 8, 96), new THREE.MeshBasicMaterial({ color: AMBER }));
  costRing.rotation.x = Math.PI / 2; costRing.position.copy(COST); scene.add(costRing);

  // Camera keys: start and end are the same hero framing, so the loop is seamless
  var HERO_P = new THREE.Vector3(1.6, 2.0, 6.4), HERO_L = new THREE.Vector3(0, 1, 0);
  var KEYS = [
    { t: 0.00, p: HERO_P, l: HERO_L },
    { t: 0.20, p: new THREE.Vector3(0, 4.2, 11.5), l: HERO_L },
    { t: 0.36, p: new THREE.Vector3(-2.5, 3.0, 6.2), l: HERO_L },
    { t: 0.56, p: new THREE.Vector3(-1.5, 5.0, 15.5), l: new THREE.Vector3(-1, 0.8, -1) },
    { t: 0.72, p: new THREE.Vector3(0, 4.6, 9.5), l: new THREE.Vector3(0, 1.8, 0) },
    { t: 0.90, p: HERO_P, l: HERO_L },
    { t: 1.00, p: HERO_P, l: HERO_L }
  ];
  function camAt(t) {
    for (var i = 0; i < KEYS.length - 1; i++) {
      if (t <= KEYS[i + 1].t) {
        var k = sm((t - KEYS[i].t) / (KEYS[i + 1].t - KEYS[i].t));
        return { p: KEYS[i].p.clone().lerp(KEYS[i + 1].p, k), l: KEYS[i].l.clone().lerp(KEYS[i + 1].l, k) };
      }
    }
    return { p: HERO_P, l: HERO_L };
  }

  // Glass UI cards, positioned on the 3D points they describe
  var cards = [
    { text: 'Verified families', t0: 0.20, t1: 0.42, anchor: function () { return new THREE.Vector3(-2.6, 1.9, 1.8); } },
    { text: 'Pickup 07:15', t0: 0.22, t1: 0.40, anchor: function () { return homes[0].clone().setY(1.7); } },
    { text: 'Live trip', t0: 0.34, t1: 0.52, anchor: function () { return new THREE.Vector3(3.2, 1.7, -2.2); } },
    { text: '2 children', t0: 0.64, t1: 0.80, anchor: function () { return new THREE.Vector3(-2.6, 2.4, 0.4); } },
    { text: '45,000 MMK / month', t0: 0.70, t1: 0.84, anchor: function () { return COST.clone().setY(COST.y + 0.9); } }
  ];
  cards.forEach(function (c) {
    var el = document.createElement('div');
    el.className = 'glass';
    el.innerHTML = c.text;
    box.appendChild(el);
    c.el = el;
  });

  function size() {
    var w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    cam.aspect = w / h; cam.updateProjectionMatrix();
  }
  window.addEventListener('resize', size);
  size();

  var mx = 0, my = 0, smx = 0, smy = 0;
  window.addEventListener('mousemove', function (e) { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1; });

  var clock = new THREE.Clock(), prevC2 = null, BASE_YAW = 0.4;
  function tick() {
    var now = clock.elapsedTime * speed;
    var t = (now / LOOP) % 1;

    // Main SUV: one slow turn at the start, then it holds the angled hero pose
    main.g.rotation.y = BASE_YAW + Math.PI * 2 * sm(t / 0.4);
    main.led.emissiveIntensity = 1.4 + 0.25 * Math.sin(now * 2);

    // Homes appear one by one, and their routes draw toward the SUV
    homeMarks.forEach(function (m, i) {
      var s = sm((t - 0.02 - i * 0.015) / 0.12) * (1 - win(t, 0.9, 1.0, 0.04));
      m.g.scale.setScalar(Math.max(0.001, s));
      m.ring.scale.setScalar(1 + 0.25 * Math.sin(now * 2 + i));
    });
    homeRoutes.forEach(function (r, i) {
      var p = sm((t - 0.2 - i * 0.02) / 0.2);
      r.geo.setDrawRange(0, 3 * Math.floor(r.idx * p / 3));
      r.mat.opacity = 0.85 * (1 - win(t, 0.9, 1.0, 0.04)) * (p > 0 ? 1 : 0);
    });

    // Route to school, then the second family car joins the same journey
    var ps = sm((t - 0.36) / 0.14);
    schoolRoute.geo.setDrawRange(0, 3 * Math.floor(schoolRoute.idx * ps / 3));
    schoolRoute.mat.opacity = 0.85 * (1 - win(t, 0.9, 1.0, 0.04));
    schoolMark.g.scale.setScalar(Math.max(0.001, sm((t - 0.34) / 0.12) * (1 - win(t, 0.9, 1.0, 0.04))));

    var p2 = sm((t - 0.46) / 0.16);
    car2Route.geo.setDrawRange(0, 3 * Math.floor(car2Route.idx * p2 / 3));
    car2Route.mat.opacity = 0.85 * (1 - win(t, 0.9, 1.0, 0.04));
    var car2Vis = win(t, 0.44, 0.94, 0.04);
    second.g.visible = car2Vis > 0.01;
    var pos2 = car2Path.getPointAt(clamp(p2, 0, 1)), tg2 = car2Path.getTangentAt(clamp(p2, 0, 1));
    second.g.position.copy(pos2);
    second.g.rotation.y = Math.atan2(-tg2.z, tg2.x);
    second.g.scale.setScalar(Math.max(0.001, car2Vis));
    if (prevC2) { var d2 = pos2.distanceTo(prevC2); second.wheels.forEach(function (w) { w.rotation.z -= d2 / (0.45 * CS); }); }
    prevC2 = pos2.clone();
    second.led.emissiveIntensity = main.led.emissiveIntensity;

    // Two children leave their cars and converge into one monthly cost
    var kidVis = win(t, 0.62, 0.82, 0.03);
    var kidStart = [main.g.position.clone().add(new THREE.Vector3(0, 1.1, 0)), pos2.clone().add(new THREE.Vector3(0, 1.1, 0))];
    var kidEnd = [COST.clone().add(new THREE.Vector3(-0.35, -2.2, 0)), COST.clone().add(new THREE.Vector3(0.35, -2.2, 0))];
    kids.forEach(function (k, i) {
      var q = sm((t - 0.64 - i * 0.01) / 0.14);
      k.position.copy(kidStart[i].clone().lerp(kidEnd[i], q));
      k.position.y += Math.sin(q * Math.PI) * 0.6;
      k.scale.setScalar(Math.max(0.001, kidVis * (1 - 0.6 * q)));
      k.visible = kidVis > 0.01;
    });
    var costVis = win(t, 0.70, 0.84, 0.04);
    costDisk.scale.setScalar(Math.max(0.001, costVis));
    costRing.scale.setScalar(Math.max(0.001, costVis) * (1 + 0.03 * Math.sin(now * 3)));

    // Camera
    var ck = camAt(t);
    smx += (mx - smx) * 0.04; smy += (my - smy) * 0.04;
    cam.position.copy(ck.p).add(new THREE.Vector3(smx * 0.5, -smy * 0.25, 0));
    cam.lookAt(ck.l);
    cam.updateMatrixWorld();

    // Cards: fade with their window and follow their anchor
    var W = box.clientWidth, H = box.clientHeight;
    cards.forEach(function (c, i) {
      var op = win(t, c.t0, c.t1, 0.04);
      c.el.style.opacity = String(op);
      if (op < 0.01) return;
      var v = c.anchor().project(cam);
      var x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * H + Math.sin(now * 1.2 + i) * 3;
      c.el.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-50%)';
    });

    renderer.render(scene, cam);
  }

  var visible = true, running = false;
  function loop() {
    if (!visible) { running = false; return; }
    running = true;
    requestAnimationFrame(loop);
    try { tick(); }
    catch (e) {
      console.error(e);
      if (fb) { fb.textContent = '3D preview error: ' + e.message; fb.style.display = 'flex'; }
      visible = false; running = false;
    }
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      visible = es[0].isIntersecting;
      if (visible && !running) loop();
    }).observe(box);
  }
  loop();
})();