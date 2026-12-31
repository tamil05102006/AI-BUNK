/* AI BUNK — Real-Time Three.js / WebGL 3D Animation Engine
 * Provides 16 optimized, responsive, interactive 3D scenes across every page
 * with automatic IntersectionObserver pausing, DPR clamping, pointer parallax,
 * reduced-motion support, and graceful WebGL fallback.
 */
(function (window) {
  'use strict';

  var THREE_CDN = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js';
  var PREF_KEY = 'ai_bunk_3d_enabled';
  var threePromise = null;
  var activeControllers = [];

  function prefersReducedMotion() {
    if (window.localStorage && window.localStorage.getItem(PREF_KEY) === '0') return true;
    try {
      return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) {
      return false;
    }
  }

  function isMobile() {
    return window.innerWidth < 768;
  }

  function loadThree() {
    if (window.THREE) return Promise.resolve(window.THREE);
    if (threePromise) return threePromise;
    threePromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = THREE_CDN;
      s.async = true;
      s.onload = function () { resolve(window.THREE); };
      s.onerror = function () { reject(new Error('Three.js failed to load')); };
      document.head.appendChild(s);
    });
    return threePromise;
  }

  function showFallback(container, label) {
    if (!container || container.querySelector('.stage-3d-fallback')) return;
    var fb = document.createElement('div');
    fb.className = 'stage-3d-fallback';
    fb.innerHTML = '<div class="stage-3d-fallback-ring"></div><span>' + (label || 'AI BUNK 3D') + '</span>';
    container.appendChild(fb);
  }

  function createTextTexture(width, height, drawFn) {
    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext('2d');
    drawFn(ctx, width, height);
    var tex = new window.THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return { texture: tex, canvas: canvas, ctx: ctx, update: function (fn) { fn(ctx, width, height); tex.needsUpdate = true; } };
  }

  function createParticleField(THREE, count, spread, colorHex, size) {
    var geo = new THREE.BufferGeometry();
    var pos = new Float32Array(count * 3);
    var vel = new Float32Array(count);
    for (var i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * spread.x;
      pos[i * 3 + 1] = (Math.random() - 0.5) * spread.y;
      pos[i * 3 + 2] = (Math.random() - 0.5) * spread.z;
      vel[i] = 0.25 + Math.random() * 0.85;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var mat = new THREE.PointsMaterial({
      color: colorHex,
      size: size || 0.06,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var points = new THREE.Points(geo, mat);
    points.userData = { vel: vel, spread: spread };
    return points;
  }

  function buildCheckmarkMesh(THREE, colorHex) {
    var shape = new THREE.Shape();
    shape.moveTo(-0.55, 0.02);
    shape.lineTo(-0.18, -0.38);
    shape.lineTo(0.58, 0.42);
    shape.lineTo(0.42, 0.58);
    shape.lineTo(-0.18, -0.06);
    shape.lineTo(-0.39, 0.18);
    shape.closePath();
    var geo = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 3 });
    geo.center();
    var mat = new THREE.MeshStandardMaterial({
      color: colorHex || 0x00ff88,
      emissive: colorHex || 0x00aa55,
      emissiveIntensity: 0.55,
      metalness: 0.45,
      roughness: 0.2
    });
    return new THREE.Mesh(geo, mat);
  }

  function buildFuelDropGeometry(THREE, scale) {
    var pts = [];
    for (var i = 0; i <= 24; i++) {
      var t = i / 24;
      var y = (t - 0.42) * 2.2 * (scale || 1);
      var r = Math.sin(t * Math.PI) * Math.pow(1 - t * 0.45, 0.65) * 0.82 * (scale || 1);
      if (i === 0 || i === 24) r = 0.001;
      pts.push(new THREE.Vector2(Math.max(0.001, r), y));
    }
    return new THREE.LatheGeometry(pts, 36);
  }

  function buildFuelPumpGroup(THREE, screenTexObj) {
    var pump = new THREE.Group();
    var bodyMat = new THREE.MeshStandardMaterial({ color: 0x0e1a36, metalness: 0.72, roughness: 0.25 });
    var trimMat = new THREE.MeshStandardMaterial({ color: 0xe0a98f, metalness: 0.85, roughness: 0.2 });
    var neonBlue = new THREE.MeshBasicMaterial({ color: 0x00d4ff });
    var neonGreen = new THREE.MeshBasicMaterial({ color: 0x00ff88 });

    // Base plinth
    var base = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.22, 1.35), new THREE.MeshStandardMaterial({ color: 0x080f22, metalness: 0.6, roughness: 0.35 }));
    base.position.y = -1.6;
    pump.add(base);
    var baseGlow = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.04, 1.38), neonBlue);
    baseGlow.position.y = -1.48;
    pump.add(baseGlow);

    // Lower cabinet
    var lower = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.55, 0.92), bodyMat);
    lower.position.y = -0.7;
    pump.add(lower);

    // Side metallic rails
    [-0.78, 0.78].forEach(function (x) {
      var rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.05, 0.96), trimMat);
      rail.position.set(x, 0.05, 0);
      pump.add(rail);
      var strip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.85, 0.04), x < 0 ? neonBlue : neonGreen);
      strip.position.set(x, 0.05, 0.49);
      pump.add(strip);
    });

    // Upper display housing
    var head = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.35, 0.88), bodyMat);
    head.position.y = 0.82;
    pump.add(head);

    // Digital Display Screen
    var screenMat = screenTexObj
      ? new THREE.MeshBasicMaterial({ map: screenTexObj.texture })
      : new THREE.MeshStandardMaterial({ color: 0x06203a, emissive: 0x0088cc, emissiveIntensity: 0.6 });
    var screen = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.88), screenMat);
    screen.position.set(0, 0.86, 0.45);
    pump.add(screen);

    // Top crown canopy
    var cap = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.24, 1.05), trimMat);
    cap.position.y = 1.62;
    pump.add(cap);
    var topGlow = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.05, 0.2), neonGreen);
    topGlow.position.set(0, 1.76, 0.3);
    pump.add(topGlow);

    // Curved Fuel Hose + Nozzle Group
    var curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.84, 0.35, 0.05),
      new THREE.Vector3(1.38, -0.05, 0.2),
      new THREE.Vector3(1.42, -0.95, 0.15),
      new THREE.Vector3(1.12, -0.75, 0.32),
      new THREE.Vector3(0.95, 0.05, 0.25)
    ]);
    var hose = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 24, 0.055, 8, false),
      new THREE.MeshStandardMaterial({ color: 0x162238, roughness: 0.55, metalness: 0.35 })
    );
    pump.add(hose);

    var nozzle = new THREE.Group();
    nozzle.position.set(0.95, 0.12, 0.25);
    var handle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.38, 0.12), new THREE.MeshStandardMaterial({ color: 0x00d4ff, metalness: 0.5, roughness: 0.25, emissive: 0x005577, emissiveIntensity: 0.4 }));
    nozzle.add(handle);
    var spout = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.048, 0.38, 10), trimMat);
    spout.position.set(0, 0.3, 0.12);
    spout.rotation.x = 0.65;
    nozzle.add(spout);
    pump.add(nozzle);
    pump.userData.nozzle = nozzle;
    return pump;
  }

  function buildFastagCardGroup(THREE, texObj, accentColor) {
    var group = new THREE.Group();
    var cardBody = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 2.0, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x1c0b14, metalness: 0.72, roughness: 0.22 })
    );
    group.add(cardBody);
    var edge = new THREE.Mesh(
      new THREE.BoxGeometry(3.24, 2.04, 0.06),
      new THREE.MeshBasicMaterial({ color: accentColor || 0x00d4ff, wireframe: true, transparent: true, opacity: 0.45 })
    );
    group.add(edge);

    var frontMat = texObj
      ? new THREE.MeshBasicMaterial({ map: texObj.texture })
      : new THREE.MeshStandardMaterial({ color: 0x261220, emissive: 0x004466, emissiveIntensity: 0.35 });
    var front = new THREE.Mesh(new THREE.PlaneGeometry(3.08, 1.88), frontMat);
    front.position.z = 0.065;
    group.add(front);

    var back = new THREE.Mesh(
      new THREE.PlaneGeometry(3.08, 1.88),
      new THREE.MeshStandardMaterial({ color: 0x111c38, metalness: 0.6, roughness: 0.3 })
    );
    back.position.z = -0.065;
    back.rotation.y = Math.PI;
    group.add(back);

    // Metallic chip
    var chip = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.34, 0.03),
      new THREE.MeshStandardMaterial({ color: 0xf0c975, metalness: 0.92, roughness: 0.18 })
    );
    chip.position.set(-1.05, 0.06, 0.075);
    group.add(chip);
    return group;
  }

  function mountScene(container, opts, setupFn) {
    if (!container) return null;
    if (typeof container === 'string') container = document.getElementById(container);
    if (!container) return null;

    // Clean any previous scene mounted on this container
    if (container._aibunkScene && typeof container._aibunkScene.dispose === 'function') {
      container._aibunkScene.dispose();
    }

    var controller = {
      disposed: false,
      visible: true,
      updateState: null,
      triggerBurst: null,
      dispose: function () { controller.disposed = true; }
    };
    container._aibunkScene = controller;

    if (prefersReducedMotion()) {
      showFallback(container, (opts && opts.label) || '3D Reduced Motion');
      return controller;
    }

    loadThree().then(function (THREE) {
      if (controller.disposed) return;
      var renderer;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: !isMobile(), alpha: true, powerPreference: 'high-performance' });
      } catch (e) {
        showFallback(container, (opts && opts.label) || '3D View');
        return;
      }

      var w = Math.max(container.clientWidth || 320, 120);
      var h = Math.max(container.clientHeight || 220, 120);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      container.innerHTML = container.querySelector('.stage-3d-hud') ? container.querySelector('.stage-3d-hud').outerHTML : '';
      container.insertBefore(renderer.domElement, container.firstChild);

      var scene = new THREE.Scene();
      var camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
      camera.position.set(0, 0.4, (opts && opts.cameraZ) || 6.2);

      // Balanced studio neon lighting
      scene.add(new THREE.AmbientLight(0xdbeafe, 0.72));
      var key = new THREE.DirectionalLight(0xffffff, 1.35);
      key.position.set(5, 6, 6);
      scene.add(key);
      var rimA = new THREE.PointLight(0x00d4ff, 2.2, 22);
      rimA.position.set(-4.5, 2.5, 3);
      scene.add(rimA);
      var rimB = new THREE.PointLight(0x00ff88, 1.8, 22);
      rimB.position.set(4.5, -1.5, 3.5);
      scene.add(rimB);
      var warm = new THREE.PointLight(0xe0a98f, 1.4, 20);
      warm.position.set(0, 4, -3);
      scene.add(warm);

      var pointer = { x: 0, y: 0, tx: 0, ty: 0, hovered: false };
      function onMove(ev) {
        var rect = container.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        pointer.tx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.ty = -(((ev.clientY - rect.top) / rect.height) * 2 - 1);
      }
      function onEnter() { pointer.hovered = true; }
      function onLeave() { pointer.hovered = false; pointer.tx = 0; pointer.ty = 0; }
      container.addEventListener('pointermove', onMove);
      container.addEventListener('pointerenter', onEnter);
      container.addEventListener('pointerleave', onLeave);

      function onResize() {
        if (controller.disposed) return;
        var nw = Math.max(container.clientWidth || 320, 120);
        var nh = Math.max(container.clientHeight || 220, 120);
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
      }
      window.addEventListener('resize', onResize);

      var observer = null;
      if ('IntersectionObserver' in window) {
        observer = new IntersectionObserver(function (entries) {
          controller.visible = entries[0] ? entries[0].isIntersecting : true;
        }, { threshold: 0.05 });
        observer.observe(container);
      }

      var api = setupFn(THREE, scene, camera, pointer, renderer, controller) || {};
      if (api.updateState) controller.updateState = api.updateState;
      if (api.triggerBurst) controller.triggerBurst = api.triggerBurst;

      var clock = new THREE.Clock();
      var rafId = 0;
      function animate() {
        if (controller.disposed) return;
        rafId = window.requestAnimationFrame(animate);
        if (!controller.visible || document.visibilityState === 'hidden') return;
        var dt = Math.min(clock.getDelta(), 0.05);
        var t = clock.elapsedTime;
        pointer.x += (pointer.tx - pointer.x) * 0.07;
        pointer.y += (pointer.ty - pointer.y) * 0.07;
        if (api.tick) api.tick(t, dt, pointer);
        renderer.render(scene, camera);
      }
      animate();

      renderer.domElement.addEventListener('webglcontextlost', function (e) {
        e.preventDefault();
        window.cancelAnimationFrame(rafId);
        showFallback(container, '3D Context Lost');
      });

      controller.dispose = function () {
        controller.disposed = true;
        window.cancelAnimationFrame(rafId);
        window.removeEventListener('resize', onResize);
        container.removeEventListener('pointermove', onMove);
        container.removeEventListener('pointerenter', onEnter);
        container.removeEventListener('pointerleave', onLeave);
        if (observer) observer.disconnect();
        renderer.dispose();
      };
      activeControllers.push(controller);
    }).catch(function () {
      showFallback(container, (opts && opts.label) || 'AI BUNK 3D');
    });

    return controller;
  }

  /* ================== 1. SPLASH INTRO (5s Cinematic Sequence) ================== */
  function initSplash(container) {
    return mountScene(container, { cameraZ: 6.4, label: 'AI BUNK' }, function (THREE, scene, camera) {
      var pCount = isMobile() ? 220 : 480;
      var particles = createParticleField(THREE, pCount, { x: 14, y: 9, z: 10 }, 0x00d4ff, 0.065);
      scene.add(particles);

      var greenSparks = createParticleField(THREE, Math.round(pCount * 0.4), { x: 10, y: 8, z: 8 }, 0x00ff88, 0.055);
      scene.add(greenSparks);

      // 3D Petrol Drop
      var dropGeo = buildFuelDropGeometry(THREE, 1.05);
      var dropMat = new THREE.MeshPhysicalMaterial({
        color: 0x00b4ff,
        emissive: 0x004477,
        emissiveIntensity: 0.75,
        metalness: 0.15,
        roughness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        transparent: true,
        opacity: 0.94
      });
      var drop = new THREE.Mesh(dropGeo, dropMat);
      drop.scale.set(0.01, 0.01, 0.01);
      scene.add(drop);

      // Orbiting Electric-Blue Energy Rings
      var rings = [];
      for (var i = 0; i < 3; i++) {
        var ring = new THREE.Mesh(
          new THREE.TorusGeometry(1.55 + i * 0.38, 0.032, 16, 80),
          new THREE.MeshBasicMaterial({ color: i === 1 ? 0x00ff88 : 0x00d4ff, transparent: true, opacity: 0 })
        );
        ring.rotation.x = 1.15 + i * 0.4;
        ring.rotation.y = i * 0.6;
        rings.push(ring);
        scene.add(ring);
      }

      // Futuristic 3D Fuel Pump emerging from background
      var screenTex = createTextTexture(256, 180, function (ctx, w, h) {
        ctx.fillStyle = '#041226';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#00d4ff';
        ctx.font = 'bold 28px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('AI BUNK', w / 2, 65);
        ctx.fillStyle = '#00ff88';
        ctx.font = 'bold 22px monospace';
        ctx.fillText('FUEL FUTURE', w / 2, 115);
      });
      var pump = buildFuelPumpGroup(THREE, screenTex);
      pump.position.set(0, -0.35, -12);
      pump.scale.setScalar(0.85);
      scene.add(pump);

      return {
        tick: function (t, dt, ptr) {
          // Particles drift across screen
          var pos = particles.geometry.attributes.position.array;
          for (var i = 0; i < pos.length; i += 3) {
            pos[i + 1] += dt * (0.35 + (i % 7) * 0.05);
            if (pos[i + 1] > 4.6) pos[i + 1] = -4.6;
          }
          particles.geometry.attributes.position.needsUpdate = true;
          particles.rotation.y = t * 0.08;
          greenSparks.rotation.y = -t * 0.1;

          // 0.3s - 2.6s: Drop forms & rotates 360°
          var form = Math.min(1, Math.max(0, (t - 0.25) / 1.1));
          var fadeOutDrop = Math.max(0, Math.min(1, (t - 3.2) / 0.8));
          var dropScale = form * (1 - fadeOutDrop * 0.85);
          drop.scale.setScalar(Math.max(0.01, dropScale));
          drop.rotation.y = t * 2.1;
          drop.position.y = Math.sin(t * 2.2) * 0.12 + 0.1;
          dropMat.opacity = 0.94 * (1 - fadeOutDrop);

          // Rings expand & spin around drop
          rings.forEach(function (r, idx) {
            r.material.opacity = Math.min(0.85, Math.max(0, (t - 0.7 - idx * 0.18) * 1.2)) * (1 - fadeOutDrop * 0.65);
            r.rotation.z += dt * (0.8 + idx * 0.35);
            r.rotation.y += dt * (idx % 2 === 0 ? 0.55 : -0.45);
          });

          // 1.8s - 3.8s: Pump emerges smoothly from deep space
          var pProg = Math.min(1, Math.max(0, (t - 1.7) / 1.8));
          var ease = 1 - Math.pow(1 - pProg, 3);
          pump.position.z = -12 + ease * 10.6;
          pump.rotation.y = Math.sin(t * 0.9) * 0.32 + (1 - ease) * 0.8;

          // 4.3s - 5.0s: Cinematic warp zoom into dashboard
          var warp = Math.min(1, Math.max(0, (t - 4.3) / 0.7));
          camera.position.z = 6.4 - warp * 3.8;
          camera.position.x = ptr.x * 0.45;
          camera.position.y = 0.4 + ptr.y * 0.25;
          camera.lookAt(0, 0, 0);
        }
      };
    });
  }

  /* ================== 2. HOME HERO — Interactive 3D Fuel Pump ================== */
  function initHeroPump(container, initialData) {
    var data = Object.assign({ bunkName: 'AI BUNK', petrol: 102.63, diesel: 94.24 }, initialData || {});
    var screenTex = null;
    function drawScreen(ctx, w, h, t) {
      var showPetrol = Math.floor((t || 0) / 2.8) % 2 === 0;
      ctx.fillStyle = '#041225';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = showPetrol ? '#00d4ff' : '#ffc107';
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#e0a98f';
      ctx.font = 'bold 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(data.bunkName || 'AI BUNK').slice(0, 18).toUpperCase(), w / 2, 42);
      ctx.fillStyle = showPetrol ? '#00d4ff' : '#ffd54f';
      ctx.font = 'bold 28px monospace';
      ctx.fillText(showPetrol ? 'PETROL' : 'DIESEL', w / 2, 86);
      ctx.fillStyle = '#00ff88';
      ctx.font = 'bold 34px monospace';
      var val = showPetrol ? Number(data.petrol || 0).toFixed(2) : Number(data.diesel || 0).toFixed(2);
      ctx.fillText('₹' + val + '/L', w / 2, 134);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '13px monospace';
      ctx.fillText('LIVE CLOUD SYNCED', w / 2, 162);
    }

    return mountScene(container, { cameraZ: 5.8, label: '3D Fuel Pump' }, function (THREE, scene, camera) {
      screenTex = createTextTexture(280, 188, function (ctx, w, h) { drawScreen(ctx, w, h, 0); });
      var pump = buildFuelPumpGroup(THREE, screenTex);
      pump.scale.setScalar(0.95);
      scene.add(pump);

      var ring = new THREE.Mesh(
        new THREE.TorusGeometry(2.0, 0.025, 12, 80),
        new THREE.MeshBasicMaterial({ color: 0x00d4ff, transparent: true, opacity: 0.45 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -1.62;
      scene.add(ring);

      var particles = createParticleField(THREE, isMobile() ? 110 : 220, { x: 8, y: 6, z: 6 }, 0x00d4ff, 0.055);
      scene.add(particles);

      // Rising fuel droplets in background
      var drops = [];
      var dGeo = buildFuelDropGeometry(THREE, 0.14);
      for (var i = 0; i < 8; i++) {
        var dm = new THREE.Mesh(dGeo, new THREE.MeshPhysicalMaterial({ color: i % 2 ? 0x00ff88 : 0x00d4ff, roughness: 0.1, transparent: true, opacity: 0.65 }));
        dm.position.set((Math.random() - 0.5) * 6.5, (Math.random() - 0.5) * 4, -1.6 - Math.random() * 2.5);
        dm.userData.spd = 0.35 + Math.random() * 0.4;
        drops.push(dm);
        scene.add(dm);
      }

      var lastPhase = -1;
      return {
        updateState: function (next) {
          Object.assign(data, next || {});
          lastPhase = -1;
        },
        tick: function (t, dt, ptr) {
          pump.rotation.y = t * 0.35 + ptr.x * 0.55;
          pump.position.y = Math.sin(t * 1.4) * 0.08 - 0.05;
          if (pump.userData.nozzle) {
            pump.userData.nozzle.rotation.z = Math.sin(t * 2.0) * 0.12;
          }
          ring.rotation.z = t * 0.5;
          particles.rotation.y = -t * 0.08;
          drops.forEach(function (d) {
            d.position.y += dt * d.userData.spd;
            d.rotation.y += dt * 1.2;
            if (d.position.y > 3.2) d.position.y = -2.8;
          });
          var phase = Math.floor(t / 2.8);
          if (phase !== lastPhase) {
            lastPhase = phase;
            screenTex.update(function (ctx, w, h) { drawScreen(ctx, w, h, t); });
          }
          camera.position.x = ptr.x * 0.7;
          camera.position.y = 0.35 + ptr.y * 0.45;
          camera.lookAt(0, 0, 0);
        }
      };
    });
  }

  /* ================== 3. CHOOSE FUEL — 3D Petrol / Diesel Glass Container ================== */
  function initFuelContainer(container, fuelType) {
    var isDiesel = fuelType === 'diesel';
    var liquidColor = isDiesel ? 0xffb300 : 0x00d4ff;
    var emissiveColor = isDiesel ? 0x9c5500 : 0x007b55;
    var rimColor = isDiesel ? 0xffd54f : 0x00ff88;

    return mountScene(container, { cameraZ: 4.5, label: isDiesel ? 'DIESEL 3D' : 'PETROL 3D' }, function (THREE, scene, camera, ptr) {
      var group = new THREE.Group();

      // Transparent glass cylinder shell
      var glass = new THREE.Mesh(
        new THREE.CylinderGeometry(1.05, 1.05, 2.35, 36, 1, true),
        new THREE.MeshPhysicalMaterial({
          color: 0xe6f7ff,
          transparent: true,
          opacity: 0.22,
          roughness: 0.06,
          metalness: 0.1,
          clearcoat: 1.0,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      group.add(glass);

      // Metallic top & bottom caps
      var capMat = new THREE.MeshStandardMaterial({ color: 0xe0a98f, metalness: 0.85, roughness: 0.2 });
      var botCap = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.16, 0.18, 36), capMat);
      botCap.position.y = -1.24;
      group.add(botCap);
      var topRing = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.065, 14, 48), capMat);
      topRing.rotation.x = Math.PI / 2;
      topRing.position.y = 1.18;
      group.add(topRing);

      // Glowing animated liquid column
      var liqBody = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95, 0.95, 1.48, 36),
        new THREE.MeshPhysicalMaterial({
          color: liquidColor,
          emissive: emissiveColor,
          emissiveIntensity: 0.65,
          roughness: 0.12,
          transparent: true,
          opacity: 0.86
        })
      );
      liqBody.position.y = -0.38;
      group.add(liqBody);

      // Waving liquid surface disc
      var surfGeo = new THREE.CircleGeometry(0.95, 36);
      surfGeo.rotateX(-Math.PI / 2);
      var surfMesh = new THREE.Mesh(surfGeo, new THREE.MeshBasicMaterial({ color: rimColor, transparent: true, opacity: 0.9 }));
      surfMesh.position.y = 0.36;
      group.add(surfMesh);

      // Glow ring under base
      var glow = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.03, 12, 64), new THREE.MeshBasicMaterial({ color: rimColor, transparent: true, opacity: 0.6 }));
      glow.rotation.x = Math.PI / 2;
      glow.position.y = -1.32;
      group.add(glow);

      // Floating bubbles inside liquid
      var bubbles = [];
      var bGeo = new THREE.SphereGeometry(0.055, 8, 8);
      var bMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72 });
      for (var i = 0; i < 16; i++) {
        var b = new THREE.Mesh(bGeo, bMat);
        var ang = Math.random() * Math.PI * 2;
        var rad = Math.random() * 0.78;
        b.position.set(Math.cos(ang) * rad, -1.0 + Math.random() * 1.2, Math.sin(ang) * rad);
        b.userData.spd = 0.45 + Math.random() * 0.6;
        bubbles.push(b);
        group.add(b);
      }

      scene.add(group);
      var surfBase = surfGeo.attributes.position.array.slice();

      return {
        tick: function (t, dt, p) {
          var speed = p.hovered ? 1.55 : 0.45;
          group.rotation.y += dt * speed;
          var targetScale = p.hovered ? 1.1 : 1.0;
          group.scale.x += (targetScale - group.scale.x) * 0.1;
          group.scale.y = group.scale.x;
          group.scale.z = group.scale.x;
          group.position.y = Math.sin(t * 1.8) * 0.08;
          glow.material.opacity = p.hovered ? 0.95 : 0.5;

          // Liquid wave deformation
          var pos = surfMesh.geometry.attributes.position.array;
          var amp = p.hovered ? 0.08 : 0.035;
          for (var i = 0; i < pos.length; i += 3) {
            var x = surfBase[i];
            var z = surfBase[i + 2];
            pos[i + 1] = Math.sin(x * 4.2 + t * 3.8) * amp + Math.cos(z * 3.8 + t * 3.1) * amp;
          }
          surfMesh.geometry.attributes.position.needsUpdate = true;

          bubbles.forEach(function (b) {
            b.position.y += dt * b.userData.spd * (p.hovered ? 1.8 : 1);
            if (b.position.y > 0.34) b.position.y = -1.02;
          });
          camera.position.x = p.x * 0.35;
          camera.lookAt(0, -0.05, 0);
        }
      };
    });
  }

  /* ================== 4. CALCULATOR — Floating 3D Energy Ring ================== */
  function initCalcRing(container) {
    var fuelColor = 0x00d4ff;
    var fuelAccent = 0x00ff88;
    var intensity = 1;
    return mountScene(container, { cameraZ: 4.9, label: 'Energy Ring' }, function (THREE, scene, camera) {
      var ringA = new THREE.Mesh(
        new THREE.TorusGeometry(1.55, 0.08, 20, 80),
        new THREE.MeshStandardMaterial({ color: fuelColor, emissive: fuelColor, emissiveIntensity: 0.7, metalness: 0.5, roughness: 0.18 })
      );
      var ringB = new THREE.Mesh(
        new THREE.TorusGeometry(1.22, 0.04, 14, 70),
        new THREE.MeshBasicMaterial({ color: fuelAccent, transparent: true, opacity: 0.8 })
      );
      ringB.rotation.x = Math.PI / 3;
      var particles = createParticleField(THREE, isMobile() ? 80 : 160, { x: 5.5, y: 4, z: 4 }, fuelAccent, 0.055);
      scene.add(ringA);
      scene.add(ringB);
      scene.add(particles);

      return {
        updateState: function (opts) {
          var isD = opts && opts.fuelType === 'diesel';
          fuelColor = isD ? 0xffa000 : 0x00d4ff;
          fuelAccent = isD ? 0xffe082 : 0x00ff88;
          intensity = Math.min(3, 1 + (Number(opts && opts.liters) || 0) / 25);
          ringA.material.color.setHex(fuelColor);
          ringA.material.emissive.setHex(fuelColor);
          ringB.material.color.setHex(fuelAccent);
          particles.material.color.setHex(fuelAccent);
        },
        tick: function (t, dt, ptr) {
          ringA.rotation.z += dt * 0.65 * intensity;
          ringA.rotation.x = 0.25 + ptr.y * 0.25;
          ringA.rotation.y = ptr.x * 0.35;
          ringB.rotation.y -= dt * 1.1 * intensity;
          ringB.rotation.z += dt * 0.45 * intensity;
          particles.rotation.z += dt * 0.22 * intensity;
          camera.lookAt(0, 0, 0);
        }
      };
    });
  }

  /* ================== 5. LOCATION SELECTION — Interactive 3D Map ================== */
  function initLocationMap(container, locations, activeLoc) {
    var coords = [
      { x: -2.1, z: -0.6 }, // Anthiyur
      { x: 0.0, z: 0.75 },  // Bhavani
      { x: 2.15, z: -0.45 } // Erode
    ];
    var locs = Array.isArray(locations) && locations.length ? locations : ['Anthiyur', 'Bhavani', 'Erode'];
    var selectedName = activeLoc || locs[0];

    return mountScene(container, { cameraZ: 6.2, label: '3D Fuel Map' }, function (THREE, scene, camera) {
      // 3D Terrain Grid with elevation wave
      var terrainGeo = new THREE.PlaneGeometry(9.5, 5.8, 32, 20);
      terrainGeo.rotateX(-Math.PI / 2);
      var tp = terrainGeo.attributes.position.array;
      for (var i = 0; i < tp.length; i += 3) {
        tp[i + 1] = Math.sin(tp[i] * 0.65) * 0.22 + Math.cos(tp[i + 2] * 0.8) * 0.18 - 0.85;
      }
      terrainGeo.computeVertexNormals();
      var terrain = new THREE.Mesh(
        terrainGeo,
        new THREE.MeshStandardMaterial({ color: 0x0b1f3a, wireframe: false, metalness: 0.3, roughness: 0.7, transparent: true, opacity: 0.85 })
      );
      scene.add(terrain);
      var wire = new THREE.Mesh(
        terrainGeo,
        new THREE.MeshBasicMaterial({ color: 0x00d4ff, wireframe: true, transparent: true, opacity: 0.22 })
      );
      wire.position.y = 0.01;
      scene.add(wire);

      var markers = [];
      var targetCam = new THREE.Vector3(0, 2.5, 5.6);
      var targetLook = new THREE.Vector3(0, -0.3, 0);

      function buildMarkers() {
        markers.forEach(function (m) { scene.remove(m.group); });
        markers = [];
        locs.forEach(function (name, idx) {
          var p = coords[idx] || { x: (idx - 1) * 1.9, z: (idx % 2 === 0 ? -0.6 : 0.7) };
          var isSel = name === selectedName;
          var g = new THREE.Group();
          g.position.set(p.x, -0.3, p.z);

          var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.0, 8), new THREE.MeshBasicMaterial({ color: isSel ? 0x00ff88 : 0x00d4ff }));
          stem.position.y = 0.25;
          g.add(stem);

          var pin = new THREE.Mesh(
            new THREE.OctahedronGeometry(isSel ? 0.3 : 0.22, 0),
            new THREE.MeshStandardMaterial({ color: isSel ? 0x00ff88 : 0xe0a98f, emissive: isSel ? 0x00aa55 : 0x005577, emissiveIntensity: isSel ? 0.9 : 0.45 })
          );
          pin.position.y = 0.95;
          g.add(pin);

          var labelTex = createTextTexture(220, 64, function (ctx, w, h) {
            ctx.fillStyle = isSel ? 'rgba(0, 60, 40, 0.92)' : 'rgba(5, 16, 40, 0.85)';
            ctx.fillRect(0, 0, w, h);
            ctx.strokeStyle = isSel ? '#00ff88' : '#00d4ff';
            ctx.lineWidth = 4;
            ctx.strokeRect(2, 2, w - 4, h - 4);
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 26px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(String(name).slice(0, 14), w / 2, 41);
          });
          var sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex.texture, transparent: true }));
          sprite.scale.set(1.55, 0.45, 1);
          sprite.position.y = 1.55;
          g.add(sprite);

          scene.add(g);
          markers.push({ name: name, group: g, pin: pin, basePos: p });
          if (isSel) {
            targetCam.set(p.x * 0.55, 2.1, 4.4);
            targetLook.set(p.x * 0.75, 0.1, p.z * 0.5);
          }
        });
      }

      // Glowing route arcs connecting markers
      var pulseDots = [];
      for (var j = 0; j < coords.length - 1; j++) {
        var a = new THREE.Vector3(coords[j].x, -0.5, coords[j].z);
        var b = new THREE.Vector3(coords[j + 1].x, -0.5, coords[j + 1].z);
        var mid = a.clone().lerp(b, 0.5);
        mid.y = 0.65;
        var curve = new THREE.QuadraticBezierCurve3(a, mid, b);
        var lineGeo = new THREE.TubeGeometry(curve, 32, 0.028, 6, false);
        scene.add(new THREE.Mesh(lineGeo, new THREE.MeshBasicMaterial({ color: 0x00d4ff, transparent: true, opacity: 0.55 })));
        var dot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 12), new THREE.MeshBasicMaterial({ color: 0x00ff88 }));
        pulseDots.push({ curve: curve, mesh: dot, offset: j * 0.4 });
        scene.add(dot);
      }

      buildMarkers();
      return {
        updateState: function (next) {
          if (next && Array.isArray(next.locations) && next.locations.length) locs = next.locations;
          if (next && next.activeLoc) selectedName = next.activeLoc;
          buildMarkers();
        },
        tick: function (t, dt, ptr) {
          markers.forEach(function (m, i) {
            m.pin.rotation.y = t * 1.4 + i;
            m.pin.position.y = 0.95 + Math.sin(t * 2.4 + i) * 0.12;
          });
          pulseDots.forEach(function (pd) {
            var u = (t * 0.35 + pd.offset) % 1;
            pd.mesh.position.copy(pd.curve.getPoint(u));
          });
          camera.position.x += (targetCam.x + ptr.x * 0.55 - camera.position.x) * 0.05;
          camera.position.y += (targetCam.y + ptr.y * 0.35 - camera.position.y) * 0.05;
          camera.position.z += (targetCam.z - camera.position.z) * 0.05;
          camera.lookAt(targetLook);
        }
      };
    });
  }

  /* ================== 6. PETROL BUNK PAGE — Miniature 3D Petrol Station ================== */
  function initStationPreview(container, bunkName) {
    var signTex = null;
    function drawSign(ctx, w, h, name) {
      ctx.fillStyle = '#071226';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#00ff88';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#00d4ff';
      ctx.font = 'bold 28px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(String(name || 'AI BUNK').slice(0, 14).toUpperCase(), w / 2, 42);
    }

    return mountScene(container, { cameraZ: 6.8, label: '3D Station' }, function (THREE, scene, camera) {
      var st = new THREE.Group();
      // Asphalt forecourt
      var ground = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.16, 4.6), new THREE.MeshStandardMaterial({ color: 0x10182b, roughness: 0.8 }));
      ground.position.y = -1.0;
      st.add(ground);

      // Glowing canopy roof
      var roof = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.28, 3.0), new THREE.MeshStandardMaterial({ color: 0x1c0b14, metalness: 0.65, roughness: 0.25 }));
      roof.position.y = 1.0;
      st.add(roof);
      var fascia = new THREE.Mesh(new THREE.BoxGeometry(4.66, 0.08, 3.06), new THREE.MeshBasicMaterial({ color: 0x00d4ff }));
      fascia.position.y = 0.88;
      st.add(fascia);

      // Canopy sign
      signTex = createTextTexture(260, 64, function (ctx, w, h) { drawSign(ctx, w, h, bunkName); });
      var signMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.56), new THREE.MeshBasicMaterial({ map: signTex.texture }));
      signMesh.position.set(0, 1.38, 1.48);
      st.add(signMesh);

      // 4 pillars + 3 fuel dispensers
      [[-1.8, -1.0], [1.8, -1.0], [-1.8, 1.0], [1.8, 1.0]].forEach(function (xy) {
        var pil = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.9, 12), new THREE.MeshStandardMaterial({ color: 0xe0a98f, metalness: 0.75, roughness: 0.25 }));
        pil.position.set(xy[0], -0.05, xy[1]);
        st.add(pil);
      });
      [-1.0, 0, 1.0].forEach(function (x) {
        var disp = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.92, 0.34), new THREE.MeshStandardMaterial({ color: 0x0f274a, emissive: 0x004466, emissiveIntensity: 0.45 }));
        disp.position.set(x, -0.45, 0);
        st.add(disp);
        var glow = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.02), new THREE.MeshBasicMaterial({ color: 0x00ff88 }));
        glow.position.set(x, -0.25, 0.18);
        st.add(glow);
      });

      // Miniature animated 3D cars entering/exiting
      var cars = [];
      [0x00d4ff, 0xe0a98f].forEach(function (col, idx) {
        var car = new THREE.Group();
        var chassis = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.28, 0.48), new THREE.MeshStandardMaterial({ color: col, metalness: 0.6, roughness: 0.25 }));
        chassis.position.y = 0.2;
        var cabin = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.42), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.15 }));
        cabin.position.set(-0.05, 0.42, 0);
        car.add(chassis);
        car.add(cabin);
        car.position.set(-3.2 + idx * 3, -0.92, idx === 0 ? 0.85 : -0.85);
        cars.push(car);
        st.add(car);
      });

      scene.add(st);
      var zoomTarget = 6.8;
      return {
        updateState: function (next) {
          if (next && next.bunkName) {
            signTex.update(function (ctx, w, h) { drawSign(ctx, w, h, next.bunkName); });
            zoomTarget = 5.4;
          }
        },
        tick: function (t, dt, ptr) {
          st.rotation.y = Math.sin(t * 0.3) * 0.35 + ptr.x * 0.5;
          cars.forEach(function (c, i) {
            c.position.x += dt * (i === 0 ? 1.15 : -0.95);
            if (i === 0 && c.position.x > 3.5) c.position.x = -3.5;
            if (i === 1 && c.position.x < -3.5) c.position.x = 3.5;
          });
          camera.position.z += (zoomTarget - camera.position.z) * 0.06;
          camera.position.y = 1.6 + ptr.y * 0.45;
          camera.lookAt(0, -0.1, 0);
        }
      };
    });
  }

  /* ================== 7A. PAYMENT — 3D FASTag Card + Scanner ================== */
  function initPaymentFastag(container, cardData) {
    var d = Object.assign({ id: 'AIBFT-XXXX-XXXXXX', owner: 'FASTAG MEMBER', balance: 0 }, cardData || {});
    function paint(ctx, w, h) {
      var g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#1c0b14');
      g.addColorStop(0.6, '#0b1e3d');
      g.addColorStop(1, '#09344d');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#e0a98f';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('AI BUNK FASTag', 28, 48);
      ctx.fillStyle = '#00d4ff';
      ctx.font = 'bold 34px monospace';
      ctx.fillText(String(d.id || 'AIBFT-XXXX-XXXXXX').slice(0, 20), 28, 178);
      ctx.fillStyle = '#fdfbf7';
      ctx.font = '20px sans-serif';
      ctx.fillText(String(d.owner || 'CUSTOMER').slice(0, 24).toUpperCase(), 28, 224);
      ctx.fillStyle = '#00ff88';
      ctx.font = 'bold 24px monospace';
      ctx.textAlign = 'right';
      ctx.fillText('₹' + Number(d.balance || 0).toFixed(2), w - 28, 224);
      ctx.textAlign = 'left';
    }
    return mountScene(container, { cameraZ: 5.2, label: '3D FASTag' }, function (THREE, scene, camera) {
      var tex = createTextTexture(512, 300, paint);
      var card = buildFastagCardGroup(THREE, tex, 0x00d4ff);
      scene.add(card);

      var scanner = new THREE.Mesh(
        new THREE.BoxGeometry(3.38, 0.06, 0.24),
        new THREE.MeshBasicMaterial({ color: 0x00ff88, transparent: true, opacity: 0.9 })
      );
      scene.add(scanner);

      var particles = createParticleField(THREE, 90, { x: 6, y: 4, z: 4 }, 0x00d4ff, 0.06);
      scene.add(particles);

      return {
        updateState: function (next) {
          Object.assign(d, next || {});
          tex.update(paint);
        },
        tick: function (t, dt, ptr) {
          card.rotation.y = t * 0.65 + ptr.x * 0.45;
          card.rotation.x = Math.sin(t * 0.8) * 0.14 + ptr.y * 0.25;
          scanner.position.y = Math.sin(t * 2.4) * 0.9;
          scanner.rotation.copy(card.rotation);
          particles.rotation.y = -t * 0.25;
          camera.lookAt(0, 0, 0);
        }
      };
    });
  }

  /* ================== 7B. PAYMENT — 3D Smartphone + QR Laser Scan ================== */
  function initPaymentUpi(container, upiId) {
    function drawQrScreen(ctx, w, h, id) {
      ctx.fillStyle = '#071426';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(36, 70, w - 72, w - 72);
      // Stylized procedural QR pattern
      ctx.fillStyle = '#0a0f1e';
      var cell = Math.floor((w - 104) / 11);
      for (var r = 0; r < 11; r++) {
        for (var c = 0; c < 11; c++) {
          var corner = (r < 3 && c < 3) || (r < 3 && c > 7) || (r > 7 && c < 3);
          if (corner || ((r * 7 + c * 13 + (id || '').length) % 3 === 0)) {
            ctx.fillRect(52 + c * cell, 86 + r * cell, cell - 1, cell - 1);
          }
        }
      }
      ctx.fillStyle = '#00d4ff';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('UPI SCAN & PAY', w / 2, 46);
      ctx.fillStyle = '#00ff88';
      ctx.font = 'bold 16px monospace';
      ctx.fillText(String(id || 'tamil05102006@okicici').slice(0, 24), w / 2, h - 26);
    }

    return mountScene(container, { cameraZ: 5.0, label: '3D UPI QR' }, function (THREE, scene, camera) {
      var phone = new THREE.Group();
      var chassis = new THREE.Mesh(
        new THREE.BoxGeometry(1.85, 3.25, 0.16),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.85, roughness: 0.22 })
      );
      phone.add(chassis);
      var tex = createTextTexture(280, 420, function (ctx, w, h) { drawQrScreen(ctx, w, h, upiId); });
      var scr = new THREE.Mesh(new THREE.PlaneGeometry(1.66, 2.95), new THREE.MeshBasicMaterial({ map: tex.texture }));
      scr.position.z = 0.09;
      phone.add(scr);

      var laser = new THREE.Mesh(
        new THREE.BoxGeometry(1.48, 0.045, 0.05),
        new THREE.MeshBasicMaterial({ color: 0x00ff88, transparent: true, opacity: 0.92 })
      );
      laser.position.z = 0.13;
      phone.add(laser);
      scene.add(phone);

      var ring = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.025, 10, 64), new THREE.MeshBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 0.4 }));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -1.75;
      scene.add(ring);

      return {
        updateState: function (next) {
          if (next && next.upiId) tex.update(function (ctx, w, h) { drawQrScreen(ctx, w, h, next.upiId); });
        },
        tick: function (t, dt, ptr) {
          phone.rotation.y = Math.sin(t * 0.7) * 0.45 + ptr.x * 0.4;
          phone.rotation.x = ptr.y * 0.2;
          laser.position.y = 0.1 + Math.sin(t * 3.0) * 0.65;
          ring.rotation.z = t * 0.6;
          camera.lookAt(0, 0, 0);
        }
      };
    });
  }

  /* ================== 7C. PAYMENT SUMMARY — 3D Verification Orb / Checkmark ================== */
  function initPaymentStatus(container) {
    var status = 'PENDING';
    return mountScene(container, { cameraZ: 4.5, label: 'Payment Status' }, function (THREE, scene) {
      var ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.25, 0.075, 18, 64),
        new THREE.MeshStandardMaterial({ color: 0xffc107, emissive: 0xaa6600, emissiveIntensity: 0.65 })
      );
      var inner = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.62, 0),
        new THREE.MeshStandardMaterial({ color: 0xffd54f, emissive: 0xaa6600, emissiveIntensity: 0.55, wireframe: false })
      );
      var check = buildCheckmarkMesh(THREE, 0x00ff88);
      check.visible = false;
      var burst = createParticleField(THREE, 140, { x: 4.5, y: 4.5, z: 4 }, 0x00ff88, 0.07);
      burst.visible = false;

      scene.add(ring);
      scene.add(inner);
      scene.add(check);
      scene.add(burst);

      return {
        updateState: function (next) {
          status = (next && next.status) || 'PENDING';
          if (status === 'SUCCESS') {
            ring.material.color.setHex(0x00ff88);
            ring.material.emissive.setHex(0x00aa55);
            inner.visible = false;
            check.visible = true;
            burst.visible = true;
          } else if (status === 'FAILED' || status === 'CANCELLED') {
            ring.material.color.setHex(0xff5252);
            ring.material.emissive.setHex(0xaa1111);
            inner.visible = true;
            inner.material.color.setHex(0xff5252);
            inner.material.emissive.setHex(0xaa1111);
            check.visible = false;
            burst.visible = false;
          } else {
            ring.material.color.setHex(0xffc107);
            ring.material.emissive.setHex(0xaa6600);
            inner.visible = true;
            inner.material.color.setHex(0xffd54f);
            inner.material.emissive.setHex(0xaa6600);
            check.visible = false;
            burst.visible = false;
          }
        },
        tick: function (t, dt) {
          ring.rotation.z += dt * (status === 'SUCCESS' ? 1.5 : 0.8);
          ring.rotation.x = Math.sin(t * 0.9) * 0.25;
          if (status === 'SUCCESS') {
            check.rotation.y = Math.sin(t * 1.6) * 0.45;
            var s = 1.0 + Math.sin(t * 3.0) * 0.06;
            check.scale.setScalar(s);
            burst.rotation.y += dt * 0.65;
          } else {
            inner.rotation.y += dt * 1.2;
            inner.rotation.x += dt * 0.7;
          }
        }
      };
    });
  }

  /* ================== 8. OFFERS — 3D Floating Promo Coins & Cards ================== */
  function initOfferObject(container, variant) {
    return mountScene(container, { cameraZ: 4.1, label: '3D Offer' }, function (THREE, scene) {
      var group = new THREE.Group();
      if (variant === 'yearly') {
        var texY = createTextTexture(380, 220, function (ctx, w, h) {
          var g = ctx.createLinearGradient(0, 0, w, h);
          g.addColorStop(0, '#5a3a00');
          g.addColorStop(0.5, '#f5c542');
          g.addColorStop(1, '#6b4300');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = '#1c0b14';
          ctx.font = 'bold 34px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('UNLIMITED', w / 2, 92);
          ctx.font = 'bold 26px monospace';
          ctx.fillText('₹50,000 / YEAR', w / 2, 145);
        });
        var yCard = buildFastagCardGroup(THREE, texY, 0xffd54f);
        yCard.scale.setScalar(0.82);
        group.add(yCard);
        var knot = new THREE.Mesh(
          new THREE.TorusKnotGeometry(0.45, 0.08, 60, 10, 2, 3),
          new THREE.MeshBasicMaterial({ color: 0xffe082, transparent: true, opacity: 0.55 })
        );
        knot.position.z = -0.9;
        group.add(knot);
      } else {
        var isGolden = variant === 'coin4';
        var isUpi = variant === 'upi10';
        var txt = isUpi ? '10% OFF' : (isGolden ? '₹4/L' : '₹2/L');
        var bg = isUpi ? '#ff7a00' : (isGolden ? '#f5b700' : '#00b4ff');
        var cTex = createTextTexture(256, 256, function (ctx, w, h) {
          ctx.fillStyle = bg;
          ctx.beginPath();
          ctx.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 10;
          ctx.stroke();
          ctx.fillStyle = '#071226';
          ctx.font = isUpi ? 'bold 46px sans-serif' : 'bold 72px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(txt, w / 2, h / 2);
        });
        var coin = new THREE.Mesh(
          new THREE.CylinderGeometry(1.15, 1.15, 0.2, 48),
          [
            new THREE.MeshStandardMaterial({ color: isGolden ? 0xffd54f : (isUpi ? 0xffab40 : 0x7cebff), metalness: 0.9, roughness: 0.2 }),
            new THREE.MeshBasicMaterial({ map: cTex.texture }),
            new THREE.MeshBasicMaterial({ map: cTex.texture })
          ]
        );
        coin.rotation.x = Math.PI / 2;
        group.add(coin);
      }

      var halo = new THREE.Mesh(
        new THREE.TorusGeometry(1.42, 0.03, 12, 64),
        new THREE.MeshBasicMaterial({ color: variant === 'coin4' || variant === 'yearly' ? 0xffd54f : 0x00ff88, transparent: true, opacity: 0.55 })
      );
      group.add(halo);
      scene.add(group);
      return {
        tick: function (t, dt, ptr) {
          group.rotation.y += dt * 0.95;
          group.position.y = Math.sin(t * 2.0) * 0.1;
          halo.rotation.x = t * 0.7 + ptr.y * 0.3;
        }
      };
    });
  }

  /* ================== 9. FUEL FILLING — Hero 3D Dispenser + Flowing Liquid ================== */
  function initDispensing3d(container, opts) {
    var fuelType = (opts && opts.fuelType) === 'diesel' ? 'diesel' : 'petrol';
    var pct = 0;
    var liqColor = fuelType === 'diesel' ? 0xffb300 : 0x00d4ff;
    var accentColor = fuelType === 'diesel' ? 0xffe082 : 0x00ff88;

    return mountScene(container, { cameraZ: 6.2, label: '3D Fuel Filling' }, function (THREE, scene, camera) {
      // Dispenser on left
      var pump = buildFuelPumpGroup(THREE, null);
      pump.scale.setScalar(0.75);
      pump.position.set(-1.75, -0.05, 0);
      scene.add(pump);

      // Transparent tank on right
      var tankGroup = new THREE.Group();
      tankGroup.position.set(1.25, -0.2, 0);
      var glass = new THREE.Mesh(
        new THREE.CylinderGeometry(1.12, 1.12, 2.3, 36, 1, true),
        new THREE.MeshPhysicalMaterial({ color: 0xe2f5ff, transparent: true, opacity: 0.22, roughness: 0.08, side: THREE.DoubleSide, depthWrite: false })
      );
      tankGroup.add(glass);

      var fillGeo = new THREE.CylinderGeometry(1.02, 1.02, 2.1, 36);
      fillGeo.translate(0, 1.05, 0); // pivot at bottom
      var fillMesh = new THREE.Mesh(
        fillGeo,
        new THREE.MeshPhysicalMaterial({ color: liqColor, emissive: liqColor, emissiveIntensity: 0.45, transparent: true, opacity: 0.85, roughness: 0.14 })
      );
      fillMesh.position.y = -1.08;
      fillMesh.scale.y = 0.01;
      tankGroup.add(fillMesh);

      var rimCap = new THREE.Mesh(new THREE.TorusGeometry(1.14, 0.055, 12, 48), new THREE.MeshStandardMaterial({ color: 0xe0a98f, metalness: 0.8, roughness: 0.25 }));
      rimCap.rotation.x = Math.PI / 2;
      rimCap.position.y = 1.15;
      tankGroup.add(rimCap);
      scene.add(tankGroup);

      // Nozzle hovering above tank + flowing stream
      var nozzleGroup = new THREE.Group();
      nozzleGroup.position.set(0.75, 1.55, 0);
      var noz = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.18), new THREE.MeshStandardMaterial({ color: 0x00d4ff, metalness: 0.6, roughness: 0.2 }));
      var tip = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.55, 10), new THREE.MeshStandardMaterial({ color: 0xe0a98f, metalness: 0.9, roughness: 0.2 }));
      tip.position.set(0.32, -0.22, 0);
      tip.rotation.z = 0.65;
      nozzleGroup.add(noz);
      nozzleGroup.add(tip);
      scene.add(nozzleGroup);

      var stream = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.065, 2.35, 12),
        new THREE.MeshBasicMaterial({ color: liqColor, transparent: true, opacity: 0.85 })
      );
      stream.position.set(1.22, 0.18, 0);
      stream.visible = false;
      scene.add(stream);

      // 3D Progress Ring
      var ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.5, 0.045, 12, 72),
        new THREE.MeshBasicMaterial({ color: accentColor, transparent: true, opacity: 0.7 })
      );
      ring.position.set(1.25, -0.2, -0.35);
      scene.add(ring);

      // Success 3D Checkmark
      var check = buildCheckmarkMesh(THREE, 0x00ff88);
      check.position.set(1.25, 0.15, 1.3);
      check.visible = false;
      scene.add(check);

      var bubbles = createParticleField(THREE, 90, { x: 1.8, y: 2.0, z: 1.8 }, accentColor, 0.06);
      bubbles.position.set(1.25, -0.1, 0);
      scene.add(bubbles);

      return {
        updateState: function (next) {
          if (next && typeof next.percent === 'number') pct = Math.max(0, Math.min(100, next.percent));
          if (next && next.fuelType) {
            var isD = next.fuelType === 'diesel';
            liqColor = isD ? 0xffb300 : 0x00d4ff;
            accentColor = isD ? 0xffe082 : 0x00ff88;
            fillMesh.material.color.setHex(liqColor);
            fillMesh.material.emissive.setHex(liqColor);
            stream.material.color.setHex(liqColor);
          }
          var ratio = Math.max(0.01, pct / 100);
          fillMesh.scale.y = ratio;
          stream.visible = pct > 0 && pct < 100;
          check.visible = pct >= 100;
        },
        tick: function (t, dt, ptr) {
          ring.rotation.z += dt * (pct >= 100 ? 0.5 : 1.8);
          if (stream.visible) {
            stream.scale.x = 0.85 + Math.sin(t * 24) * 0.2;
            stream.scale.z = stream.scale.x;
            nozzleGroup.position.y = 1.55 + Math.sin(t * 6) * 0.03;
          }
          if (check.visible) {
            check.rotation.y = Math.sin(t * 2) * 0.45;
          }
          bubbles.rotation.y += dt * 0.8;
          camera.position.x = ptr.x * 0.55;
          camera.position.y = 0.35 + ptr.y * 0.3;
          camera.lookAt(0, -0.1, 0);
        }
      };
    });
  }

  /* ================== 10. DIGITAL BILL — 3D Virtual Printer & Stamp ================== */
  function initReceiptPrinter(container) {
    return mountScene(container, { cameraZ: 4.8, label: '3D Receipt' }, function (THREE, scene) {
      var printer = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 0.42, 0.9),
        new THREE.MeshStandardMaterial({ color: 0x1c0b14, metalness: 0.78, roughness: 0.22 })
      );
      printer.position.y = 0.95;
      scene.add(printer);
      var slot = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.08, 0.22), new THREE.MeshBasicMaterial({ color: 0x00ff88 }));
      slot.position.set(0, 0.74, 0.32);
      scene.add(slot);

      var tex = createTextTexture(256, 300, function (ctx, w, h) {
        ctx.fillStyle = '#fdfbf7';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#1c0b14';
        ctx.font = 'bold 26px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('AI BUNK', w / 2, 46);
        ctx.fillStyle = '#c87d55';
        ctx.font = '14px monospace';
        ctx.fillText('VERIFIED E-RECEIPT', w / 2, 74);
        ctx.strokeStyle = '#d1b8aa';
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(24, 96);
        ctx.lineTo(w - 24, 96);
        ctx.stroke();
        ctx.fillStyle = '#5c4b51';
        for (var i = 0; i < 6; i++) ctx.fillRect(28, 118 + i * 24, w - 56 - (i % 2) * 40, 8);
      });
      var paper = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 2.0), new THREE.MeshBasicMaterial({ map: tex.texture, side: THREE.DoubleSide }));
      paper.position.set(0, 0.8, 0.22);
      scene.add(paper);

      var stamp = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 12, 36), new THREE.MeshBasicMaterial({ color: 0x00ff88 }));
      stamp.position.set(0.65, -0.55, 0.35);
      scene.add(stamp);

      return {
        tick: function (t, dt) {
          var emerge = Math.min(1, t / 1.4);
          paper.position.y = 0.65 - emerge * 0.72;
          paper.rotation.x = -0.18 + Math.sin(t * 1.4) * 0.04;
          stamp.rotation.z += dt * 1.2;
          stamp.scale.setScalar(0.85 + Math.sin(t * 2.8) * 0.1);
        }
      };
    });
  }

  /* ================== 11. TRANSACTION & ADMIN ANALYTICS — 3D Bars + Donut ================== */
  function initAnalytics3d(container, stats) {
    var d = Object.assign({ petrol: 0, diesel: 0, bars: [10, 20, 15, 28, 22] }, stats || {});
    return mountScene(container, { cameraZ: 6.4, label: '3D Analytics' }, function (THREE, scene, camera) {
      var group = new THREE.Group();
      var barMeshes = [];
      for (var i = 0; i < 5; i++) {
        var bm = new THREE.Mesh(
          new THREE.BoxGeometry(0.55, 1, 0.55),
          new THREE.MeshStandardMaterial({
            color: i % 2 === 0 ? 0x00d4ff : 0x00ff88,
            emissive: i % 2 === 0 ? 0x004466 : 0x005533,
            emissiveIntensity: 0.45,
            metalness: 0.55,
            roughness: 0.25
          })
        );
        bm.position.set(-2.3 + i * 0.78, -0.8, 0);
        barMeshes.push(bm);
        group.add(bm);
      }

      var base = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.12, 2.2), new THREE.MeshStandardMaterial({ color: 0x0c1633, metalness: 0.6, roughness: 0.35 }));
      base.position.y = -0.86;
      group.add(base);

      // 3D Donut (Petrol vs Diesel)
      var pRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.95, 0.22, 18, 48, Math.PI * 1.15),
        new THREE.MeshStandardMaterial({ color: 0x00d4ff, emissive: 0x005588, emissiveIntensity: 0.5 })
      );
      pRing.position.set(2.15, 0.35, 0.1);
      group.add(pRing);

      var dRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.95, 0.22, 18, 48, Math.PI * 0.85),
        new THREE.MeshStandardMaterial({ color: 0xffb300, emissive: 0x995500, emissiveIntensity: 0.5 })
      );
      dRing.position.set(2.15, 0.35, 0.1);
      dRing.rotation.z = Math.PI * 1.15;
      group.add(dRing);

      var particles = createParticleField(THREE, 80, { x: 8, y: 4, z: 4 }, 0x00d4ff, 0.045);
      scene.add(particles);
      scene.add(group);

      function applyHeights() {
        var vals = Array.isArray(d.bars) && d.bars.length ? d.bars : [1, 1, 1, 1, 1];
        var maxV = Math.max.apply(null, vals.concat([1]));
        barMeshes.forEach(function (bm, idx) {
          var v = Number(vals[idx] || 0);
          var h = 0.22 + (v / maxV) * 2.15;
          bm.scale.y = h;
          bm.position.y = -0.8 + h / 2;
        });
      }
      applyHeights();

      return {
        updateState: function (next) {
          Object.assign(d, next || {});
          applyHeights();
        },
        tick: function (t, dt, ptr) {
          group.rotation.y = Math.sin(t * 0.35) * 0.22 + ptr.x * 0.4;
          pRing.rotation.y = t * 0.65;
          dRing.rotation.y = t * 0.65;
          particles.rotation.y = -t * 0.06;
          camera.position.y = 1.05 + ptr.y * 0.35;
          camera.lookAt(0, 0, 0);
        }
      };
    });
  }

  /* ================== 12. CUSTOMER PROFILE — Floating 3D Avatar + Energy Ring ================== */
  function initProfileAvatar3d(container) {
    return mountScene(container, { cameraZ: 4.5, label: '3D Avatar' }, function (THREE, scene) {
      var avatar = new THREE.Group();
      var head = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.62, 1),
        new THREE.MeshStandardMaterial({ color: 0xe0a98f, emissive: 0x5b2e3c, emissiveIntensity: 0.45, metalness: 0.65, roughness: 0.22 })
      );
      head.position.y = 0.48;
      avatar.add(head);

      var shoulders = new THREE.Mesh(
        new THREE.ConeGeometry(0.95, 1.1, 20),
        new THREE.MeshStandardMaterial({ color: 0x0e2a4d, emissive: 0x004466, emissiveIntensity: 0.4, metalness: 0.7, roughness: 0.25 })
      );
      shoulders.position.y = -0.58;
      avatar.add(shoulders);

      var ringA = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.035, 12, 64), new THREE.MeshBasicMaterial({ color: 0x00ff88 }));
      ringA.rotation.x = 1.25;
      var ringB = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.025, 12, 64), new THREE.MeshBasicMaterial({ color: 0x00d4ff }));
      ringB.rotation.y = 1.1;

      scene.add(avatar);
      scene.add(ringA);
      scene.add(ringB);
      return {
        tick: function (t, dt, ptr) {
          avatar.rotation.y += dt * 0.45;
          avatar.position.y = Math.sin(t * 1.9) * 0.09;
          ringA.rotation.z += dt * 0.8;
          ringB.rotation.x -= dt * 0.55;
          ringB.rotation.y = ptr.x * 0.4 + t * 0.35;
        }
      };
    });
  }

  /* Unique CSS 3D Page Transition Wiring */
  function initPageTransitions() {
    var path = (window.location.pathname || '').toLowerCase();
    var main = document.querySelector('main');
    if (main && !prefersReducedMotion()) {
      var enterCls = 'tx-card-float';
      if (path.indexOf('choose-fuel') !== -1) enterCls = 'tx-zoom-in';
      else if (path.indexOf('payment') !== -1) enterCls = 'tx-rotate-energy';
      else if (path.indexOf('fuel-filling') !== -1) enterCls = 'tx-particle-glow';
      else if (path.indexOf('digital-bill') !== -1) enterCls = 'tx-paper-reveal';
      main.classList.remove('animate-surface-enter');
      main.classList.add(enterCls);
    }

    document.addEventListener('click', function (ev) {
      var a = ev.target.closest('a[href]');
      if (!a || a.target === '_blank' || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
      var href = a.getAttribute('href') || '';
      if (!href || href.startsWith('#') || href.startsWith('http') || href.startsWith('mailto:') || href.startsWith('tel:')) return;
      if (prefersReducedMotion()) return;
      ev.preventDefault();
      var leaveCls = 'page-leaving-zoom';
      if (href.indexOf('payment') !== -1) leaveCls = 'page-leaving-rotate';
      else if (href.indexOf('fuel-filling') !== -1 || href.indexOf('digital-bill') !== -1) leaveCls = 'page-leaving-glow';
      document.body.classList.add(leaveCls);
      window.setTimeout(function () { window.location.href = href; }, 220);
    });
  }

  function toggle3D() {
    var nextOff = !prefersReducedMotion();
    try { window.localStorage.setItem(PREF_KEY, nextOff ? '0' : '1'); } catch (e) {}
    document.body.classList.toggle('reduce-3d', nextOff);
    return !nextOff;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPageTransitions);
  } else {
    initPageTransitions();
  }

  window.AIBunk3D = {
    loadThree: loadThree,
    initSplash: initSplash,
    initHeroPump: initHeroPump,
    initFuelContainer: initFuelContainer,
    initCalcRing: initCalcRing,
    initLocationMap: initLocationMap,
    initStationPreview: initStationPreview,
    initPaymentFastag: initPaymentFastag,
    initPaymentUpi: initPaymentUpi,
    initPaymentStatus: initPaymentStatus,
    initOfferObject: initOfferObject,
    initDispensing3d: initDispensing3d,
    initReceiptPrinter: initReceiptPrinter,
    initAnalytics3d: initAnalytics3d,
    initProfileAvatar3d: initProfileAvatar3d,
    toggle3D: toggle3D,
    prefersReducedMotion: prefersReducedMotion
  };
})(window);
