/* Fixed 3D scene beside the page content, driven by scroll.
   Hero: the parent's Porsche starts outside its home.
   "How a group forms": it stops at a classmate's home. Hovering a step pops its 3D icon out of the car.
   "Safety": it drives to school and arrives.
   Needs Three.js r128 and GLTFLoader r128 loaded first.
   Models: free_porsche_911_carrera_4s.glb, home_sweet_home.glb, home_sweet_home__1_.glb, school.glb */
(function () {
  var stage = document.getElementById('stage3d');
  if (!stage) return;
  var fb = stage.querySelector('.fallback');
  var cap = document.getElementById('journey-caption');
  function setCap(t) { if (cap && cap.textContent !== t) cap.textContent = t; }
  function fail(msg) { if (fb) { fb.textContent = msg; fb.style.display = 'flex'; } setCap(msg); }
  if (!window.THREE || !THREE.GLTFLoader) { fail('The 3D scene needs an internet connection.'); return; }

  var renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true }); }
  catch (e) { fail('This browser cannot show 3D.'); return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  stage.insertBefore(renderer.domElement, stage.firstChild);
  if (fb) fb.style.display = 'none';

  var CAR_YAW_OFFSET = 0; // set to Math.PI if the car drives backwards
  var TEAL = 0x1f5c55, AMBER = 0xc4691f;
  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf7f5f0);
  scene.fog = new THREE.Fog(0xf7f5f0, 120, 260);
  var cam = new THREE.PerspectiveCamera(38, 1, 0.1, 800);

  function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
  function sm(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
  function MS(c, o) { return new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.5, metalness: 0.05 }, o || {})); }

  scene.add(new THREE.HemisphereLight(0xffffff, 0x8d877c, 0.9));
  var sun = new THREE.DirectionalLight(0xfff3e2, 1.6);
  sun.position.set(-60, 120, 60); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110, far: 400 });
  sun.shadow.bias = -0.0005;
  scene.add(sun);
  var ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), MS(0xcfd6c9, { roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  // Positions in metres
  var HOME_A = new THREE.Vector3(-30, 0, -8), HOME_B = new THREE.Vector3(12, 0, -14), SCHOOL = new THREE.Vector3(44, 0, -20);
  var PICKUP = new THREE.Vector3(6, 0, 12), SCHOOL_STOP = new THREE.Vector3(40, 0, -18);
  var CURB = PICKUP.clone().add(new THREE.Vector3(3.2, 0, 0));
  var pts = [new THREE.Vector3(-18, 0, -2), new THREE.Vector3(-6, 0, 3), new THREE.Vector3(2, 0, 8), PICKUP,
             new THREE.Vector3(14, 0, 6), new THREE.Vector3(24, 0, -4), new THREE.Vector3(32, 0, -12), SCHOOL_STOP];
  var curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  // A flat, filled asphalt ribbon stays continuous through bends and under the car.
  function roadRibbon(route, halfWidth, segments, y) {
    var vertices = [], indices = [];
    for (var r = 0; r <= segments; r++) {
      var t = r / segments, p = route.getPointAt(t), tangent = route.getTangentAt(t);
      var len = Math.hypot(tangent.x, tangent.z) || 1;
      var sx = tangent.z / len, sz = -tangent.x / len;
      vertices.push(p.x + sx * halfWidth, y, p.z + sz * halfWidth);
      vertices.push(p.x - sx * halfWidth, y, p.z - sz * halfWidth);
      if (r < segments) {
        var a = r * 2, b = a + 1, c = a + 2, d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geo.setIndex(indices); geo.computeVertexNormals();
    return geo;
  }
  var road = new THREE.Mesh(roadRibbon(curve, 3.2, 500, 0.045), MS(0x424846, { roughness: 0.96, side: THREE.DoubleSide }));
  road.receiveShadow = true; scene.add(road);
  var roadEdgeMat = new THREE.MeshBasicMaterial({ color: 0xe8e4d9 });
  [-3.28, 3.28].forEach(function (side) {
    var edgePts = [];
    for (var e = 0; e <= 240; e++) {
      var ep = curve.getPointAt(e / 240), tangent = curve.getTangentAt(e / 240);
      var len = Math.hypot(tangent.x, tangent.z) || 1;
      edgePts.push(new THREE.Vector3(ep.x + tangent.z / len * side, 0.065, ep.z - tangent.x / len * side));
    }
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edgePts), 240, 0.035, 5, false), roadEdgeMat));
  });
  var dashMat = new THREE.MeshBasicMaterial({ color: 0xe9dfbd });
  for (var dash = 0; dash < 32; dash++) {
    var from = dash / 32, to = Math.min(1, from + 0.014);
    var dashPts = [curve.getPointAt(from), curve.getPointAt((from + to) / 2), curve.getPointAt(to)];
    dashPts.forEach(function (p) { p.y = 0.075; });
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(dashPts), 8, 0.055, 5, false), dashMat));
  }
  var uPick = 0, bestD = Infinity;
  for (var i = 0; i <= 400; i++) { var d = curve.getPointAt(i / 400).distanceTo(PICKUP); if (d < bestD) { bestD = d; uPick = i / 400; } }
  var uMid = uPick + (1 - uPick) * 0.3;

  // Place a loaded model: optionally remove stray parts, scale, and stand it on the ground at the target
  function place(root, target, opts) {
    opts = opts || {};
    if (opts.trim) {
      root.updateMatrixWorld(true);
      var stray = [];
      root.traverse(function (o) {
        if (!o.isMesh) return;
        o.geometry.computeBoundingSphere();
        if (o.geometry.boundingSphere.center.clone().applyMatrix4(o.matrixWorld).length() > opts.trim) stray.push(o);
      });
      stray.forEach(function (o) { o.parent.remove(o); });
    }
    root.scale.setScalar(opts.scale || 1);
    var holder = new THREE.Group();
    holder.add(root); scene.add(holder);
    holder.updateMatrixWorld(true);
    var b = new THREE.Box3().setFromObject(holder);
    var c = b.getCenter(new THREE.Vector3());
    root.position.set(-c.x, -b.min.y, -c.z);
    root.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    holder.position.set(target.x, 0, target.z);
    return holder;
  }

  // Child: waits at the curb, walks to the car
  var child = new THREE.Group();
  child.add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.7, 12), MS(AMBER, { roughness: 0.6 })));
  child.children[0].position.y = 0.7;
  var head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 14), MS(0xe9c8a8, { roughness: 0.6 }));
  head.position.y = 1.4; child.add(head);
  child.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
  scene.add(child);

  // 3D icons for the four steps. Each is built at scale 0 and pops out of the car when its step is hovered.
  function iconGroup(n) {
    var g = new THREE.Group();
    var teal = MS(TEAL, { roughness: 0.35, metalness: 0.1 }), amber = MS(AMBER, { roughness: 0.35 }), white = MS(0xffffff, { roughness: 0.3 });
    if (n === 1) { // shield with a check mark
      var s = new THREE.Shape();
      s.moveTo(0, -1); s.lineTo(0.85, -0.55); s.lineTo(0.85, 0.2);
      s.quadraticCurveTo(0.85, 0.85, 0, 1.1); s.quadraticCurveTo(-0.85, 0.85, -0.85, 0.2); s.lineTo(-0.85, -0.55); s.closePath();
      var geo = new THREE.ExtrudeGeometry(s, { depth: 0.18, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2, curveSegments: 16 });
      geo.translate(0, 0, -0.09);
      g.add(new THREE.Mesh(geo, teal));
      var a = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 0.06), white); a.position.set(-0.12, 0.05, 0.14); a.rotation.z = -0.7; g.add(a);
      var b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.75, 0.06), white); b.position.set(0.17, 0.12, 0.14); b.rotation.z = 0.7; g.add(b);
    } else if (n === 2) { // clock
      var face = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.12, 40), white);
      face.rotation.x = Math.PI / 2; g.add(face);
      var rim = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.08, 12, 48), teal); rim.position.z = 0.06; g.add(rim);
      var hour = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.42, 0.07), amber); hour.position.set(0, 0.21, 0.1); g.add(hour);
      var min = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.6, 0.07), amber); min.position.set(0.2, 0.15, 0.11); min.rotation.z = -1; g.add(min);
    } else if (n === 3) { // three people: a group of families
      [[-0.55, 0.9, teal], [0, 1.1, amber], [0.55, 0.8, teal]].forEach(function (f) {
        var fig = new THREE.Group(); fig.position.x = f[0]; fig.scale.setScalar(f[1]);
        var body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.6, 14), f[2]);
        body.position.y = 0.3; fig.add(body);
        var hd = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 12), MS(0xe9c8a8, { roughness: 0.6 })); hd.position.y = 0.75; fig.add(hd);
        g.add(fig);
      });
    } else { // map pin: a pickup point
      var cone = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.1, 24), amber); cone.rotation.x = Math.PI; cone.position.y = 0.7; g.add(cone);
      var ball = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), amber); ball.position.y = 1.5; g.add(ball);
      var dot = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), white); dot.position.set(0, 1.5, 0.45); g.add(dot);
    }
    g.scale.setScalar(0.001); g.userData.s = 0;
    scene.add(g);
    return g;
  }
  var icons = [1, 2, 3, 4].map(iconGroup);
  var hovered = 0;
  document.querySelectorAll('[data-step]').forEach(function (li) {
    var n = +li.getAttribute('data-step');
    li.addEventListener('mouseenter', function () { hovered = n; });
    li.addEventListener('mouseleave', function () { hovered = 0; });
    li.addEventListener('click', function () { hovered = hovered === n ? 0 : n; });
  });

  // Models. The car is placed first; the houses and school follow.
  var car = null, loader = new THREE.GLTFLoader();
  function loadOne(url, done) {
    loader.load(url, function (g) { done(g.scene); }, undefined, function (e) {
      console.error(url, e); fail('Could not load ' + url + '. Put it in the schoolpool folder.');
    });
  }
  setCap('Loading the scene…');
  loadOne('free_porsche_911_carrera_4s.glb', function (root) { car = place(root, new THREE.Vector3(0, 0, 0), { scale: 1 }); });
  // Place each house at the opposite location in the route scene.
  loadOne('home_sweet_home.glb', function (root) { place(root, HOME_A, { scale: 1 }); });
  loadOne('home_sweet_home__1_.glb', function (root) {
    var pickupHouse = place(root, HOME_B, { scale: 1 });
    pickupHouse.rotation.y = -Math.PI / 8;
  });
  // Keep the refreshed school export intact; its source coordinates are offset from zero.
  loadOne('school.glb', function (root) { place(root, SCHOOL, { scale: 0.008 }); });

  // Scroll positions: when each section reaches the middle of the screen
  var elHow = document.getElementById('how'), elSafety = document.getElementById('safety');
  function geom() {
    var vh = window.innerHeight;
    var B = elHow.getBoundingClientRect().top + window.scrollY - vh * 0.45;
    var C = elSafety.getBoundingClientRect().top + window.scrollY - vh * 0.45;
    var E = Math.max(C + 200, document.documentElement.scrollHeight - vh);
    B = Math.max(B, 1); C = Math.max(C, B + 1);
    return { B: B, C: C, E: E };
  }

  function size() {
    var w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    cam.aspect = w / h; cam.updateProjectionMatrix();
  }
  window.addEventListener('resize', size);
  size();

  var clock = new THREE.Clock();
  var camPos = new THREE.Vector3(-6, 6, 10), look = new THREE.Vector3(-18, 1.5, -2);
  var prevPos = null;
  var lastCap = '';

  function tick() {
    var dt = Math.min(clock.getDelta(), 0.05);
    var s = window.scrollY, g = geom();
    var seg, f, u, text;
    if (s < g.B) {                                   // hero -> pickup home
      seg = 1; f = s / g.B; u = uPick * sm(f);
      text = 'Leaving home at 07:00';
    } else if (s < g.C) {                            // stopped at the classmate's home
      seg = 2; f = (s - g.B) / (g.C - g.B);
      u = f < 0.6 ? uPick : uPick + (uMid - uPick) * sm((f - 0.6) / 0.4);
      text = f < 0.6 ? 'Picking up a classmate from a nearby home' : 'Two children on board, driving to school';
    } else {                                         // safety -> school
      seg = 3; f = clamp((s - g.C) / (g.E - g.C), 0, 1);
      u = uMid + (1 - uMid) * sm(clamp(f / 0.9, 0, 1));
      text = f >= 0.9 ? 'Arrived at school. Drop-off logged.' : 'Two children on board, driving to school';
    }
    if (text !== lastCap) { lastCap = text; setCap(text); }

    var pos = curve.getPointAt(clamp(u, 0, 1));
    var tg = curve.getTangentAt(clamp(u, 0, 1));
    if (car) {
      car.position.copy(pos);
      car.rotation.y = Math.atan2(tg.x, tg.z) + CAR_YAW_OFFSET;
    }

    // Child boards at the pickup home
    var kidOn = seg === 2 && f < 0.35;
    child.visible = kidOn;
    if (kidOn) {
      var k = sm(clamp((f - 0.05) / 0.3, 0, 1));
      child.position.copy(CURB.clone().lerp(pos.clone().add(new THREE.Vector3(2.2, 0, 0)), k));
    }

    // Icons: the hovered step's icon pops out of the car while the car is stopped
    var show = seg === 2 && f < 0.6;
    var t = clock.elapsedTime;
    icons.forEach(function (ic, i) {
      var want = show && hovered === i + 1 ? 1 : 0;
      ic.userData.s += (want - ic.userData.s) * Math.min(1, dt * 6);
      var sc = Math.max(0.001, ic.userData.s);
      ic.scale.setScalar(sc);
      ic.position.copy(pos).add(new THREE.Vector3(0, 1.2 + 1.4 * ic.userData.s + Math.sin(t * 1.6) * 0.08 * ic.userData.s, 0));
      ic.rotation.y += dt * 0.6;
    });

    // Camera follows the car from a raised side angle
    camPos.lerp(pos.clone().add(new THREE.Vector3(12, 8, 12)), 0.1);
    look.lerp(pos.clone().add(new THREE.Vector3(0, 1.5, 0)), 0.12);
    cam.position.copy(camPos);
    cam.lookAt(look);

    renderer.render(scene, cam);
  }

  function loop() {
    requestAnimationFrame(loop);
    try { tick(); }
    catch (e) {
      console.error(e);
      fail('3D scene error: ' + e.message);
    }
  }
  loop();
})();
