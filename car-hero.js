/* Hero: a white SUV on a showroom stage, based on the reference photo.
   It drives in a slow circle, its wheels roll, and its headlights pulse.
   Needs Three.js r128 loaded first. */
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
  renderer.outputEncoding = THREE.sRGBEncoding;
  box.insertBefore(renderer.domElement, box.firstChild);
  if (fb) fb.style.display = 'none';

  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var speed = reduce ? 0.25 : 1;
  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0xeef3ee);
  var cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);

  function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
  function M(c, o) { return new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.35, metalness: 0.2 }, o || {})); }
  function add(p, m) { m.castShadow = true; m.receiveShadow = true; p.add(m); return m; }

  // Lights
  scene.add(new THREE.HemisphereLight(0xffffff, 0xa9bfb3, 1.25));
  var key = new THREE.DirectionalLight(0xffffff, 1.3);
  key.position.set(-5, 9, 6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, far: 30 });
  key.shadow.bias = -0.0005;
  scene.add(key);
  var fill = new THREE.DirectionalLight(0xdff5ea, 0.5); fill.position.set(6, 4, -3); scene.add(fill);

  // Backdrop: mint domes and floating spheres, as in the reference photo
  var domeMat = M(0xd3e6d9, { roughness: 0.9, metalness: 0 });
  [[-4, -5, 6], [5, -6, 7.5]].forEach(function (d) {
    var m = new THREE.Mesh(new THREE.SphereGeometry(d[2], 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
    m.position.set(d[0], 0, d[1]); scene.add(m);
  });
  var orbs = [];
  [[-3.6, 2.6, -2.2, 0.45], [3.9, 1.8, -1.4, 0.35], [-4.4, 1.4, 1.8, 0.3]].forEach(function (o) {
    var m = new THREE.Mesh(new THREE.SphereGeometry(o[3], 32, 24), M(0xbfd9c8, { roughness: 0.5 }));
    m.position.set(o[0], o[1], o[2]); m.castShadow = true; scene.add(m);
    orbs.push({ m: m, y: o[1] });
  });

  // Showroom pedestal with a light ring
  var pedestal = new THREE.Mesh(new THREE.CylinderGeometry(4.1, 4.2, 0.22, 96), M(0xe6efe9, { roughness: 0.25, metalness: 0.05 }));
  pedestal.position.y = 0.11; pedestal.receiveShadow = true; scene.add(pedestal);
  var ring = new THREE.Mesh(new THREE.TorusGeometry(4.12, 0.025, 8, 160), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.23; scene.add(ring);

  // The SUV, built to the photo's proportions. Local units; the whole car is scaled by CS.
  var CS = 0.75;
  var car = new THREE.Group(); car.scale.setScalar(CS); scene.add(car);
  var paint = M(0xf7f8f8, { roughness: 0.18, metalness: 0.25 });
  var chrome = M(0xdfe3e8, { roughness: 0.15, metalness: 0.9 });
  var dark = M(0x161b1b, { roughness: 0.4, metalness: 0.4 });

  function extrude(pts, depth, mat, bevel) {
    var s = new THREE.Shape();
    s.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
    s.closePath();
    var g = new THREE.ExtrudeGeometry(s, { depth: depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 6 });
    g.translate(0, 0, -depth / 2);
    return new THREE.Mesh(g, mat);
  }
  // Side profile of the lower body, then the glass cabin on top
  add(car, extrude([[-2.3, 0.42], [2.25, 0.42], [2.35, 0.72], [2.28, 0.98], [1.5, 1.08], [-1.7, 1.12], [-2.3, 1.02]], 1.7, paint, 0.08));
  add(car, extrude([[1.2, 1.06], [0.4, 1.62], [-1.1, 1.66], [-1.6, 1.1]], 1.5, M(0x1b2530, { roughness: 0.05, metalness: 0.5 }), 0.05));

  // Front: grille, chrome slats, badge, fog lights
  add(car, new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 1.1), dark)).position.set(2.34, 0.82, 0);
  [0.7, 0.82, 0.94].forEach(function (y) { add(car, new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 1.0), chrome)).position.set(2.36, y, 0); });
  var badge = add(car, new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 24), chrome));
  badge.rotation.z = Math.PI / 2; badge.position.set(2.4, 0.82, 0);
  var fogM = M(0x1f2a33, { roughness: 0.2 });
  [-0.7, 0.7].forEach(function (z) { add(car, new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.26), fogM)).position.set(2.26, 0.52, z); });

  // LED headlights (pulse) and red tail lights
  var ledM = new THREE.MeshStandardMaterial({ color: 0xeaf6ff, emissive: 0xbfe6ff, emissiveIntensity: 1.5 });
  [-0.6, 0.6].forEach(function (z) { add(car, new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.46), ledM)).position.set(2.2, 0.98, z); });
  var tailM = new THREE.MeshStandardMaterial({ color: 0xd9423a, emissive: 0xd9423a, emissiveIntensity: 0.8 });
  [-0.7, 0.7].forEach(function (z) { add(car, new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.3), tailM)).position.set(-2.3, 1.0, z); });

  // Roof rails
  [-0.72, 0.72].forEach(function (z) { add(car, new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.04, 0.05), chrome)).position.set(-0.3, 1.7, z); });

  // Wheels: tyre, silver rim and five spokes, all turning on the same axle
  var wheels = [];
  var tireM = M(0x161b1b, { roughness: 0.9, metalness: 0 });
  [[1.45, 0.45, 0.9], [1.45, 0.45, -0.9], [-1.45, 0.45, 0.9], [-1.45, 0.45, -0.9]].forEach(function (p) {
    var w = new THREE.Group(); w.position.set(p[0], p[1], p[2]); car.add(w);
    var sp = new THREE.Group(); w.add(sp);
    var tire = add(sp, new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.26, 32), tireM)); tire.rotation.x = Math.PI / 2;
    var rim = add(sp, new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.27, 32), chrome)); rim.rotation.x = Math.PI / 2;
    for (var i = 0; i < 5; i++) {
      var s = add(sp, new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.5, 0.06), chrome));
      s.position.z = p[2] > 0 ? 0.14 : -0.14;
      s.rotation.z = i * Math.PI * 2 / 5;
    }
    wheels.push(sp);
  });

  function size() {
    var w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    cam.aspect = w / h; cam.updateProjectionMatrix();
  }
  window.addEventListener('resize', size);
  size();

  // Drive in a circle on the pedestal (radius 3)
  var R = 3.0, theta = 0, clock = new THREE.Clock();
  function tick() {
    var dt = Math.min(clock.getDelta(), 0.05) * speed;
    var now = clock.elapsedTime;
    theta += dt * 0.35;
    var moved = R * dt * 0.35;

    var x = R * Math.cos(theta), z = R * Math.sin(theta);
    car.position.set(x, 0.22, z);
    car.rotation.y = Math.atan2(-Math.cos(theta), -Math.sin(theta));
    wheels.forEach(function (w) { w.rotation.z -= moved / (0.45 * CS); });

    ledM.emissiveIntensity = 1.4 + 0.3 * Math.sin(now * 2);
    orbs.forEach(function (o, i) { o.m.position.y = o.y + Math.sin(now * 1.3 + i) * 0.12; });

    var a = Math.sin(now * 0.08) * 0.12;
    cam.position.set(Math.sin(a) * 8 + 2, 4.2, Math.cos(a) * 9.5);
    cam.lookAt(0, 0.9, 0);
    renderer.render(scene, cam);
  }

  // Only animate while the hero is on screen
  var visible = true, running = false;
  function loop() {
    if (!visible) { running = false; return; }
    running = true;
    requestAnimationFrame(loop);
    tick();
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      visible = es[0].isIntersecting;
      if (visible && !running) loop();
    }).observe(box);
  }
  loop();
})();