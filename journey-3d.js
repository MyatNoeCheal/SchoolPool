/* Scroll-driven journey for landing.html.
   The parent's Porsche leaves home, stops at a nearby home to pick up a classmate, then drives to school.
   Scrolling the page moves the car along the route. Needs Three.js r128 and GLTFLoader r128 loaded first.
   Files (copy into the schoolpool folder): free_porsche_911_carrera_4s.glb, home_sweet_home.glb,
   home_sweet_home__1_.glb, school.glb */
(function () {
  var section = document.getElementById('journey');
  var box = document.getElementById('journey3d');
  if (!section || !box) return;
  var fb = box.querySelector('.fallback');
  var cap = document.getElementById('journey-caption');
  function setCap(t) { if (cap && cap.textContent !== t) cap.textContent = t; }
  function fail(msg) { if (fb) { fb.textContent = msg; fb.style.display = 'flex'; } setCap(msg); }
  if (!window.THREE || !THREE.GLTFLoader) { fail('The 3D journey needs an internet connection to load.'); return; }

  var renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true }); }
  catch (e) { fail('This browser cannot show 3D.'); return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  box.insertBefore(renderer.domElement, box.firstChild);
  if (fb) fb.style.display = 'none';

  var CAR_YAW_OFFSET = 0; // set to Math.PI if the car drives backwards
  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe9e6df);
  scene.fog = new THREE.Fog(0xe9e6df, 170, 330);
  var cam = new THREE.PerspectiveCamera(38, 1, 0.1, 800);

  function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
  function sm(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }

  scene.add(new THREE.HemisphereLight(0xffffff, 0x8d877c, 0.9));
  var sun = new THREE.DirectionalLight(0xfff3e2, 1.6);
  sun.position.set(-60, 120, 60); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110, far: 400 });
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  var ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshStandardMaterial({ color: 0xcfd6c9, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  // Route: home -> pickup -> school
  var HOME_A = new THREE.Vector3(-30, 0, -8), HOME_B = new THREE.Vector3(8, 0, 30), SCHOOL = new THREE.Vector3(52, 0, -24);
  var PICKUP = new THREE.Vector3(6, 0, 12), SCHOOL_STOP = new THREE.Vector3(40, 0, -18);
  var pts = [new THREE.Vector3(-18, 0, -2), new THREE.Vector3(-6, 0, 3), new THREE.Vector3(2, 0, 8), PICKUP,
             new THREE.Vector3(14, 0, 6), new THREE.Vector3(24, 0, -4), new THREE.Vector3(32, 0, -12), SCHOOL_STOP];
  var curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  var road = new THREE.Mesh(new THREE.TubeGeometry(curve, 500, 3.2, 8, false), new THREE.MeshStandardMaterial({ color: 0x4a504f, roughness: 0.9 }));
  road.scale.y = 0.02; road.position.y = 0.03; road.receiveShadow = true; scene.add(road);
  var pickupU = 0; (function () { var best = Infinity; for (var i = 0; i <= 400; i++) { var d = curve.getPointAt(i / 400).distanceTo(PICKUP); if (d < best) { best = d; pickupU = i / 400; } } })();

  // Place a loaded model: optional trimming of stray parts, scale, then centre on the target with its base on the ground
  function place(root, target, opts) {
    opts = opts || {};
    if (opts.trim) {
      root.updateMatrixWorld(true);
      var stray = [];
      root.traverse(function (o) {
        if (!o.isMesh) return;
        o.geometry.computeBoundingSphere();
        var c = o.geometry.boundingSphere.center.clone().applyMatrix4(o.matrixWorld);
        if (c.length() > opts.trim) stray.push(o);
      });
      stray.forEach(function (o) { o.parent.remove(o); });
    }
    root.scale.setScalar(opts.scale || 1);
    var holder = new THREE.Group();
    holder.add(root);
    scene.add(holder);
    holder.updateMatrixWorld(true);
    var b = new THREE.Box3().setFromObject(holder);
    var c = b.getCenter(new THREE.Vector3());
    root.position.set(-c.x, -b.min.y, -c.z);
    root.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    holder.position.set(target.x, 0, target.z);
    return holder;
  }

  // Child figure: waits at the curb, walks to the car, then rides inside (hidden)
  var child = new THREE.Group();
  var cBody = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.7, 12), new THREE.MeshStandardMaterial({ color: 0xc4691f, roughness: 0.6 }));
  cBody.position.y = 0.7; cBody.castShadow = true; child.add(cBody);
  var cHead = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 14), new THREE.MeshStandardMaterial({ color: 0xe9c8a8, roughness: 0.6 }));
  cHead.position.y = 1.4; cHead.castShadow = true; child.add(cHead);
  scene.add(child);
  var CURB = PICKUP.clone().add(new THREE.Vector3(3.2, 0, 0));

  // Models: car first, then the houses and the school. Each is placed as soon as it arrives.
  var car = null, carRoot = null, loader = new THREE.GLTFLoader();
  var started = false, loaded = 0;
  function loadOne(url, done) {
    loader.load(url, function (g) { done(g.scene); loaded++; }, undefined, function (e) {
      console.error(url, e); fail('Could not load ' + url + '. Check the file is in the schoolpool folder.');
    });
  }
  function startLoading() {
    if (started) return; started = true;
    setCap('Loading the scene…');
    loadOne('free_porsche_911_carrera_4s.glb', function (root) { carRoot = root; car = place(root, new THREE.Vector3(0, 0, 0), { scale: 1 }); });
    loadOne('home_sweet_home.glb', function (root) { place(root, HOME_A, { scale: 1 }); });
    loadOne('home_sweet_home__1_.glb', function (root) { place(root, HOME_B, { scale: 1 }); });
    loadOne('school.glb', function (root) { place(root, SCHOOL, { scale: 0.001, trim: 5000 }); });
  }

  // Scroll progress through the journey section (0 at its top, 1 at its end)
  var target = 0, p = 0;
  function readScroll() {
    var r = section.getBoundingClientRect();
    var span = r.height - window.innerHeight;
    target = span > 0 ? clamp(-r.top / span, 0, 1) : 0;
  }
  window.addEventListener('scroll', readScroll, { passive: true });
  window.addEventListener('resize', size);

  // Car position along the route for a given journey progress
  function pathU(q) {
    if (q < 0.35) return pickupU * sm(q / 0.35);
    if (q < 0.5) return pickupU;
    if (q < 0.9) return pickupU + (1 - pickupU) * sm((q - 0.5) / 0.4);
    return 1;
  }
  function captionFor(q) {
    if (q < 0.35) return 'Leaving home at 07:00';
    if (q < 0.5) return 'Picking up a classmate from a nearby home';
    if (q < 0.9) return 'Two children on board, driving to school';
    return 'Arrived at school. Drop-off logged.';
  }

  function size() {
    var w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    cam.aspect = w / h; cam.updateProjectionMatrix();
  }
  size();

  var lastCap = '', visible = false, running = false, camPos = new THREE.Vector3(), lookAt = new THREE.Vector3();
  var prevPos = null, wheelSpin = 0;

  function tick() {
    p += (target - p) * 0.08;
    var u = pathU(p);
    var pos = curve.getPointAt(clamp(u, 0, 1)), tg = curve.getTangentAt(clamp(u, 0, 1));
    if (car) {
      if (prevPos) {
        var moved = pos.distanceTo(prevPos);
        wheelSpin += moved; // reserved for wheel animation if the model has named wheel parts
      }
      car.position.copy(pos);
      car.rotation.y = Math.atan2(tg.x, tg.z) + CAR_YAW_OFFSET;
    }
    prevPos = pos.clone();

    // child: waits at the curb, walks to the car, then is inside the car
    if (p < 0.36) { child.visible = true; child.position.copy(CURB); }
    else if (p < 0.44) { child.visible = true; child.position.copy(CURB.clone().lerp(pos.clone().add(new THREE.Vector3(2.2, 0, 0)), sm((p - 0.36) / 0.08))); }
    else child.visible = false;

    // camera follows the car from a raised side angle
    var want = pos.clone().add(new THREE.Vector3(16, 11, 16));
    camPos.lerp(want, 0.08);
    lookAt.lerp(pos.clone().add(new THREE.Vector3(0, 1.5, 0)), 0.1);
    cam.position.copy(camPos);
    cam.lookAt(lookAt);

    var c = captionFor(p);
    if (c !== lastCap) { lastCap = c; setCap(c); }
    renderer.render(scene, cam);
  }

  function loop() {
    if (!visible) { running = false; return; }
    running = true;
    requestAnimationFrame(loop);
    try { tick(); }
    catch (e) { console.error(e); fail('3D journey error: ' + e.message); visible = false; running = false; }
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      visible = es[0].isIntersecting;
      if (visible) { startLoading(); if (!running) loop(); }
    }, { rootMargin: '300px 0px' }).observe(section);
  } else { visible = true; startLoading(); loop(); }
  readScroll();
})();