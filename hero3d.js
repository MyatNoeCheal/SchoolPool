/* Hero animation for landing.html: a parent car collects a child and drives to school.
   Needs Three.js r128 loaded first. Shows the fallback text if WebGL is unavailable. */
(function () {
  var box = document.getElementById('hero3d');
  if (!box) return;
  var fb = box.querySelector('.fallback');
  function showFallback() { if (fb) fb.style.display = 'flex'; }
  if (!window.THREE) { showFallback(); return; }

  var renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
  catch (e) { showFallback(); return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  box.insertBefore(renderer.domElement, box.firstChild);
  if (fb) fb.style.display = 'none';

  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var speed = reduce ? 0.4 : 1, LOOP = 16;
  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0xffffff);
  var cam = new THREE.PerspectiveCamera(32, 1, 0.1, 100);

  function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
  function sm(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
  function M(c, o) { return new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.6, metalness: 0.05 }, o || {})); }
  function add(p, m) { m.castShadow = true; m.receiveShadow = true; p.add(m); return m; }

  // Lights in the design colours: warm sun, soft sky
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9fb3ad, 1.2));
  var sun = new THREE.DirectionalLight(0xfff3e0, 1.1);
  sun.position.set(-6, 12, 8); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, far: 50 });
  scene.add(sun);

  var ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), M(0xeef3f1));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  // Route: home -> pickup -> school
  var curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-8, 0, 4), new THREE.Vector3(-5, 0, -1), new THREE.Vector3(-2, 0, 0.5),
    new THREE.Vector3(1, 0, -1.5), new THREE.Vector3(4, 0, 1.5), new THREE.Vector3(7, 0, -0.5),
    new THREE.Vector3(9, 0, -3)
  ], false, 'centripetal');
  var road = add(scene, new THREE.Mesh(new THREE.TubeGeometry(curve, 220, 0.7, 8, false), M(0x2c3a37, { roughness: 0.8 })));
  road.scale.y = 0.05; road.position.y = 0.02;
  var lineGeo = new THREE.TubeGeometry(curve, 220, 0.08, 6, false);
  var lineMat = new THREE.MeshBasicMaterial({ color: 0xc4691f, transparent: true, opacity: 1 });
  var line = new THREE.Mesh(lineGeo, lineMat); line.position.y = 0.08; scene.add(line);
  var lineIdx = lineGeo.index.count;

  // Pins
  function pin(pos, color) {
    var g = new THREE.Group();
    var s = add(g, new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.8, 12), M(color)));
    s.rotation.x = Math.PI; s.position.y = 0.6;
    var h = add(g, new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 16), M(color)));
    h.position.y = 1.15;
    var r = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.58, 40), new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.7, side: THREE.DoubleSide }));
    r.rotation.x = -Math.PI / 2; r.position.y = 0.05; g.add(r);
    g.position.copy(pos); scene.add(g);
    return { ring: r };
  }
  var pickupPos = curve.getPointAt(0.35).add(new THREE.Vector3(0, 0, 1.3));
  var pickupPin = pin(pickupPos, 0xc4691f);
  var schoolPin = pin(curve.getPointAt(1), 0x1f5c55);

  // Buildings and trees, kept off the road
  [[-9, -4, 2.2, 3], [-6, -6, 1.6, 2], [-2, -5, 2, 2.4], [3, -6, 1.8, 2.8], [6.5, -7, 2, 2.2], [-11, 1, 1.4, 2]].forEach(function (b) {
    add(scene, new THREE.Mesh(new THREE.BoxGeometry(b[2], b[3], b[2]), M(0xf3ece2))).position.set(b[0], b[3] / 2, b[1]);
  });
  var school = add(scene, new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.8, 2.4), M(0xf3ece2)));
  school.position.set(11.5, 0.9, -5.5);
  add(scene, new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.3, 2.8), M(0x1f5c55))).position.set(11.5, 2.0, -5.5);
  [[-7, -2.6], [2.5, -3.6], [5, 4], [-3, 4.4]].forEach(function (t) {
    var tr = add(scene, new THREE.Mesh(new THREE.SphereGeometry(0.7, 14, 12), M(0x7fa89c, { roughness: 0.9 })));
    tr.position.set(t[0], 1.3, t[1]);
  });

  // Parent car
  var car = new THREE.Group(); scene.add(car);
  var chassis = new THREE.Group(); car.add(chassis);
  add(chassis, new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.6, 0.9), M(0x1f5c55, { roughness: 0.3, metalness: 0.2 }))).position.y = 0.7;
  add(chassis, new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.5, 0.8), M(0xdfeeea, { roughness: 0.1, transparent: true, opacity: 0.7 }))).position.set(-0.15, 1.3, 0);
  var door = new THREE.Group(); door.position.set(0.1, 0.85, 0.46); chassis.add(door);
  add(door, new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.04), M(0x1f5c55, { roughness: 0.3 }))).position.x = -0.45;
  var wheels = [];
  [[0.95, 0.3, 0.48], [0.95, 0.3, -0.48], [-0.95, 0.3, 0.48], [-0.95, 0.3, -0.48]].forEach(function (p) {
    var w = new THREE.Group(); w.position.set(p[0], p[1], p[2]); car.add(w);
    var t = add(w, new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.22, 18), M(0x1d2422)));
    t.rotation.x = Math.PI / 2; wheels.push(w);
  });

  // Child
  var child = new THREE.Group(); scene.add(child);
  add(child, new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.45, 10), M(0xc4691f))).position.y = 0.45;
  add(child, new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 14), M(0xe9c8a8))).position.y = 0.9;
  child.scale.setScalar(0.9);
  var outL = new THREE.Vector3(0.1, 0.2, 1.3), seatL = new THREE.Vector3(-0.4, 0.9, 0.2);

  function carU(t) {
    if (t < 0.25) return 0.35 * sm(t / 0.25);
    if (t < 0.45) return 0.35;
    if (t < 0.92) return 0.35 + 0.65 * sm((t - 0.45) / 0.47);
    return 1;
  }

  function size() {
    var w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    cam.aspect = w / h; cam.updateProjectionMatrix();
  }
  window.addEventListener('resize', size);
  size();

  var clock = new THREE.Clock();
  function tick() {
    var now = clock.getElapsedTime() * speed;
    var t = (now / LOOP) % 1;
    var u = carU(t), uc = Math.min(u, 0.999);

    var prev = car.position.clone();
    var p = curve.getPointAt(uc), tg = curve.getTangentAt(uc);
    car.position.copy(p);
    car.rotation.y = Math.atan2(-tg.z, tg.x);
    var cs = t < 0.05 ? sm(t / 0.05) : (t > 0.92 ? 1 - sm((t - 0.92) / 0.08) : 1);
    car.scale.setScalar(Math.max(0.001, cs));
    var dist = p.distanceTo(prev);
    wheels.forEach(function (w) { w.rotation.z -= dist / 0.3; });
    chassis.position.y = Math.sin(now * 9) * 0.01 * clamp(dist * 60, 0, 1);
    door.rotation.y = 0.9 * (sm(clamp((t - 0.26) / 0.06, 0, 1)) - sm(clamp((t - 0.40) / 0.05, 0, 1)));

    lineIdx && line.geometry.setDrawRange(0, 3 * Math.floor(lineIdx * clamp(u + 0.1, 0, 1) / 3));
    lineMat.opacity = sm(t / 0.06) * (t > 0.94 ? 1 - sm((t - 0.94) / 0.06) : 1);

    scene.updateMatrixWorld(true);
    var cpos;
    if (t < 0.27) cpos = pickupPos.clone();
    else if (t < 0.36) cpos = pickupPos.clone().lerp(car.localToWorld(outL.clone()), sm((t - 0.27) / 0.09));
    else if (t < 0.41) cpos = car.localToWorld(outL.clone()).lerp(car.localToWorld(seatL.clone()), sm((t - 0.36) / 0.05));
    else cpos = car.localToWorld(seatL.clone());
    child.position.copy(cpos);
    child.visible = t > 0.02 && t < 0.92;

    var waiting = t < 0.4 ? 1 : 0;
    pickupPin.ring.scale.setScalar(1 + waiting * 0.35 * Math.sin(now * 3));
    schoolPin.ring.scale.setScalar(1 + 0.15 * Math.sin(now * 2));

    var a = Math.sin(now * 0.15) * 0.12;
    cam.position.set(Math.sin(a) * 15, 10.5, Math.cos(a) * 15);
    cam.lookAt(0, 0.5, 0);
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