// N Studio hero: a pile of glossy 3D "N" marks that drift, collide and scatter from the cursor.
// Drawn into its own canvas on top of the hero frame, so it no longer depends on outside 3D files.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const hero = document.getElementById('hero3d');
if (hero) init(hero, 'n-hero3d', { avoid: ['#hero-text'] });
function logoShapes() {
  // the two strokes of the N mark, traced from /assets/logo.svg (y flipped for 3D)
  const strokes = [
    [[2.786, 103], [-12.124, 132.5, 36.62, 174, 58.786, 175], [58.786, 175, 102.2, 106, 120.786, 73.5],
     [139.371, 41, 88.12, 0.667, 65.287, 0], [65.287, 0, 17.696, 73.5, 2.786, 103]],
    [[102.482, 105], [87.572, 134.5, 136.316, 176, 158.482, 177], [158.482, 177, 201.898, 108, 220.483, 75.5],
     [239.067, 43, 187.816, 2.667, 164.983, 2], [164.983, 2, 117.393, 75.5, 102.482, 105]]
  ];
  return strokes.map(([start, ...curves]) => {
    const s = new THREE.Shape();
    s.moveTo(start[0], -start[1]);
    for (const c of curves) s.bezierCurveTo(c[0], -c[1], c[2], -c[3], c[4], -c[5]);
    return s;
  });
}

function init(host, cls, opts = {}) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wrap = document.createElement('div');
  wrap.className = cls;
  wrap.setAttribute('aria-hidden', 'true');
  host.prepend(wrap);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(opts.bg || 0x0b0c10, 1);
  wrap.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xdfe3ff, 0x0b0c14, 0.35));
  const key = new THREE.DirectionalLight(0xffffff, 1.1);
  key.position.set(-6, 8, 10);
  scene.add(key);
  // cool rim light from behind gives the edges a soft glow
  const rim = new THREE.DirectionalLight(0x6f8cff, 1.1);
  rim.position.set(6, -4, -10);
  scene.add(rim);
  if (opts.ring) scene.fog = new THREE.Fog(opts.bg || 0x0b0c12, 20, 36);
  // hero only: a light that follows the cursor, so highlights slide across the glossy letters
  const hover = opts.ring ? null : new THREE.PointLight(0xb8c6ff, 0, 0, 2);
  // hero only: the scene is drawn to a texture, then a water-ripple pass bends it around the cursor trail
  let rt = null, trailCtx = null, trailTex = null, postScene = null, postCam = null, postMat = null, lastTrail = null;
  if (!opts.ring) {
    rt = new THREE.WebGLRenderTarget(2, 2, { samples: 1 });
    const tc = document.createElement('canvas');
    tc.width = 768; tc.height = 480;
    trailCtx = tc.getContext('2d');
    trailCtx.fillStyle = 'rgb(128,128,0)'; trailCtx.fillRect(0, 0, 768, 480);
    trailTex = new THREE.CanvasTexture(tc);
    postMat = new THREE.ShaderMaterial({
      uniforms: { tScene: { value: rt.texture }, tTrail: { value: trailTex }, uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `
        uniform sampler2D tScene; uniform sampler2D tTrail; uniform float uTime; varying vec2 vUv;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p){
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float fbm(vec2 p){ float v = 0.0, amp = 0.5; for (int i = 0; i < 4; i++) { v += noise(p) * amp; p *= 2.03; amp *= 0.5; } return v; }
        void main(){
          vec3 t = texture2D(tTrail, vUv).rgb;
          vec2 vel = (t.rg - 0.5) * 2.0;                  // drag direction stored in the trail
          float a = smoothstep(0.0, 1.0, t.b);             // stroke strength, fades over time
          // the film swirls: warped noise gives oil-on-water marbling that drifts slowly
          vec2 q = vUv * 6.0 + vel * 0.8;
          vec2 warp = vec2(fbm(q + uTime * 0.12), fbm(q + 5.2 - uTime * 0.1));
          float thick = fbm(q + warp * 2.2) * 1.6 + a * 0.8;
          // smear the picture along the drag, softly
          vec2 dir = vel * a * (0.03 + 0.02 * warp.x);
          vec3 acc = vec3(0.0); float wsum = 0.0;
          for (int i = 0; i < 8; i++) {
            float k = float(i) / 7.0, w = exp(-k * k * 3.0);
            acc += texture2D(tScene, vUv - dir * k * 1.5).rgb * w; wsum += w;
          }
          vec3 col = mix(texture2D(tScene, vUv).rgb, acc / wsum, a);
          // thin-film interference: violet, teal, green, gold bands like petrol on wet asphalt
          vec3 film = 0.5 + 0.5 * cos(6.2831 * (thick * 1.4 + vec3(0.0, 0.33, 0.67)));
          film = pow(film, vec3(1.4));
          float amt = a * (0.55 + 0.45 * smoothstep(0.2, 0.8, warp.y));
          col = mix(col, col * 0.55 + film * 0.75, amt * 0.7);    // oily sheen over a darkened base
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`
    });
    postScene = new THREE.Scene();
    postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat));
    postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  if (hover) { hover.position.set(0, 0, 7); scene.add(hover); }

  const camera = new THREE.PerspectiveCamera(30, 2, 0.1, 100);
  camera.position.set(0, 0, 24);

  const geo = new THREE.ExtrudeGeometry(logoShapes(), {
    depth: 46, bevelEnabled: true, bevelThickness: 12, bevelSize: 10, bevelSegments: 8, curveSegments: 28
  });
  geo.center();
  const SC = innerWidth < 700 ? 0.0105 : 0.0125;
  geo.scale(SC, SC, SC);
  geo.computeVertexNormals();

  const blue = new THREE.MeshPhysicalMaterial({ color: 0x1428f0, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.55 });
  const white = new THREE.MeshPhysicalMaterial({ color: 0xd9dbe6, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 0.7 });
  const black = new THREE.MeshPhysicalMaterial({ color: 0x050508, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 0.9 });
  const mats = [black, blue, white, blue, white, blue];

  const COUNT = opts.count || (innerWidth < 700 ? 12 : 18), R = innerWidth < 700 ? 1.15 : 1.4;
  const bodies = [];
  for (let i = 0; i < COUNT; i++) {
    const mesh = new THREE.Mesh(geo, mats[i % mats.length]);
    mesh.position.set((Math.random() - 0.5) * 22, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 7);
    mesh.quaternion.setFromEuler(new THREE.Euler(Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3));
    scene.add(mesh);
    bodies.push({
      mesh, v: new THREE.Vector3(), w: new THREE.Vector3((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6),
      // where the letter flies in from on load: far behind the camera's view, spinning
      from: new THREE.Vector3((Math.random() - 0.5) * 50, (Math.random() - 0.5) * 30, -45 - Math.random() * 30),
      spinIn: (Math.random() - 0.5) * 8, delay: i * 0.035
    });
  }

  // cursor in world space, on the plane through the middle of the pile
  const pointer = new THREE.Vector2(9, 9), cursor = new THREE.Vector3(999, 999, 0), ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  let inside = false, burst = 0;
  // listen on the window: other page layers sit on top of the canvas and would swallow the events
  const within = (e) => {
    const r = wrap.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom ? r : null;
  };
  addEventListener('pointermove', (e) => {
    const r = within(e);
    inside = !!r;
    if (r) pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }, { passive: true });
  document.addEventListener('pointerleave', () => { inside = false; });
  let shake = 0;
  addEventListener('pointerdown', (e) => { if (within(e)) { burst = 1; shake = 1; } }, { passive: true });

  let w = 0, h = 0, spreadX = 7, enter = opts.enterEl ? 0 : 1;
  function resize() {
    const r = wrap.getBoundingClientRect();
    if (!r.width || (r.width === w && r.height === h)) return;
    w = r.width; h = r.height;
    renderer.setSize(w, h, false);
    if (rt) {
      const d = renderer.getPixelRatio(); rt.setSize(Math.round(w * d), Math.round(h * d));
      const c = trailCtx.canvas; c.width = 768; c.height = Math.max(240, Math.round(768 * h / w));
      trailCtx.fillStyle = 'rgb(128,128,0)'; trailCtx.fillRect(0, 0, c.width, c.height);
      trailTex.dispose(); trailTex = new THREE.CanvasTexture(c); postMat.uniforms.tTrail.value = trailTex;
    }
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    spreadX = Math.max(5, 6.4 * camera.aspect);
    computeAvoid();
  }
  // keep the letters out of the text, so the headline stays readable
  let av = null;
  function computeAvoid() {
    if (!opts.avoid || innerWidth < 1000) { av = null; return; }
    const r = wrap.getBoundingClientRect();
    let L = 1e9, T = 1e9, Rr = -1e9, B = -1e9;
    for (const sel of opts.avoid) for (const el of document.querySelectorAll(sel)) {
      const b = el.getBoundingClientRect(); L = Math.min(L, b.left); T = Math.min(T, b.top); Rr = Math.max(Rr, b.right); B = Math.max(B, b.bottom);
    }
    if (L > 1e8) return;
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z, halfW = halfH * camera.aspect;
    const toX = (x) => ((x - r.left) / r.width * 2 - 1) * halfW, toY = (y) => -((y - r.top) / r.height * 2 - 1) * halfH;
    const x1 = toX(L), x2 = toX(Rr), y1 = toY(T), y2 = toY(B);
    av = { cx: (x1 + x2) / 2, cy: (y1 + y2) / 2, rx: (x2 - x1) / 2 + 1.6, ry: (y1 - y2) / 2 + 1.3 };
  }
  new ResizeObserver(resize).observe(wrap);
  resize();

  const tmp = new THREE.Vector3(), dq = new THREE.Quaternion(), axis = new THREE.Vector3();
  function step(dt) {
    if (inside) {
      ray.setFromCamera(pointer, camera);
      ray.ray.intersectPlane(plane, cursor);
    } else cursor.set(999, 999, 0);

    for (const b of bodies) {
      const p = b.mesh.position;
      if (opts.ring) {
        // closing screen: shapes open out from the middle into a slowly turning ring
        // as the screen scrolls in, leaving the centre for the title
        const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
        const k = 0.25 + 0.75 * enter;
        const rx = halfH * camera.aspect * 0.97 * k, ry = halfH * 1.04 * k, a = Math.atan2(p.y / ry, p.x / rx);
        b.v.x += (Math.cos(a) * rx - p.x) * 1.8 * dt - Math.sin(a) * 0.9 * dt;
        b.v.y += (Math.sin(a) * ry - p.y) * 1.8 * dt + Math.cos(a) * 0.9 * dt;
      } else {
        // soft pull to an oval in the middle of the frame
        b.v.x += (-p.x / (spreadX * 1.6)) * 2.4 * dt;
        b.v.y += (-p.y / 6.5) * 2.4 * dt;
      }
      b.v.z += (-p.z / 2.2) * 2.4 * dt;
      if (av) {
        const ex = (p.x - av.cx) / av.rx, ey = (p.y - av.cy) / av.ry, e2 = ex * ex + ey * ey;
        if (e2 < 1) {
          const len = Math.sqrt(e2) || 0.01, f = (1 - len) * 120 * dt;
          b.v.x += (ex / len) * f * av.rx / 3; b.v.y += (ey / len) * f * av.ry / 3;
        }
      }
      // cursor pushes shapes away
      tmp.subVectors(p, cursor); tmp.z *= 0.4;
      const d = tmp.length();
      if (d < 4.6) {
        const f = (1 - d / 4.6) * 44 * dt;
        b.v.addScaledVector(tmp.normalize(), f);
        b.w.x += (Math.random() - 0.5) * f * 0.8;
        b.w.y += (Math.random() - 0.5) * f * 0.8;
      }
      if (burst) {
        // shockwave from the click point: closer letters fly harder
        tmp.subVectors(p, inside ? cursor : tmp.set(0, 0, 0));
        const dist = Math.max(1, tmp.length());
        tmp.normalize();
        b.v.addScaledVector(tmp, 9 * burst * Math.min(2.4, 9 / dist));
        b.w.addScaledVector(tmp.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5), 6);
      }
    }
    burst = 0;

    // shapes push each other apart, which keeps them in a loose pile
    for (let i = 0; i < COUNT; i++) {
      for (let j = i + 1; j < COUNT; j++) {
        const a = bodies[i], c = bodies[j];
        tmp.subVectors(a.mesh.position, c.mesh.position);
        const d = tmp.length(), min = R * 2;
        if (d < min && d > 1e-4) {
          const push = (min - d) * 0.5;
          tmp.multiplyScalar(1 / d);
          a.mesh.position.addScaledVector(tmp, push);
          c.mesh.position.addScaledVector(tmp, -push);
          a.v.addScaledVector(tmp, push * 3);
          c.v.addScaledVector(tmp, -push * 3);
          a.w.z += push * 0.6; c.w.z -= push * 0.6;
        }
      }
    }

    const damp = Math.pow(0.12, dt), spin = Math.pow(0.5, dt);
    for (const b of bodies) {
      b.v.multiplyScalar(damp);
      b.mesh.position.addScaledVector(b.v, dt);
      b.w.multiplyScalar(spin);
      b.w.x += (Math.random() - 0.5) * 0.02; b.w.y += (Math.random() - 0.5) * 0.02;
      const speed = b.w.length();
      if (speed > 1e-4) {
        dq.setFromAxisAngle(axis.copy(b.w).multiplyScalar(1 / speed), speed * dt);
        b.mesh.quaternion.premultiply(dq);
      }
    }
  }

  // settle the pile before the first frame so it opens in place
  for (let i = 0; i < 240; i++) step(1 / 60);

  let last = performance.now(), introT = 0, hoverLevel = 0, active = false;
  const camLook = new THREE.Vector2();
  const easeOut = (x) => 1 - Math.pow(1 - x, 4);

  const io = new IntersectionObserver((entries) => {
    const inView = entries[0].isIntersecting;
    if (inView && !active) {
      active = true;
      last = performance.now();
      requestAnimationFrame(frame);
    } else if (!inView) {
      active = false;
    }
  }, { rootMargin: '100px 0px' });
  io.observe(wrap);

  function frame(now) {
    if (!active || document.hidden) return;
    requestAnimationFrame(frame);
    const r = wrap.getBoundingClientRect();
    if (r.bottom < -50 || r.top > innerHeight + 50) { last = now; return; }
    resize();
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (opts.enterEl) {
      // 0 while the closing screen is below the fold, 1 once it fills the screen
      const er = opts.enterEl.getBoundingClientRect();
      const target = Math.min(1, Math.max(0, (innerHeight - er.top) / innerHeight));
      enter += (target * target * (3 - 2 * target) - enter) * Math.min(1, dt * 6);
      const sc = 0.55 + 0.45 * enter;
      for (const b of bodies) b.mesh.scale.setScalar(sc);
    }
    if (!reduce) step(dt);
    if (opts.ring) { renderer.render(scene, camera); return; }

    // hero extras, applied on top of the physics only for this frame
    introT += dt;
    const sp = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height)));      // how far the hero has scrolled away
    hoverLevel += ((inside ? 1 : 0) - hoverLevel) * Math.min(1, dt * 5);
    hover.intensity = 90 * hoverLevel;
    if (inside) hover.position.set(cursor.x, cursor.y, 6);
    camLook.x += (pointer.x * (inside ? 1.4 : 0) - camLook.x) * Math.min(1, dt * 3);
    camLook.y += (pointer.y * (inside ? 0.9 : 0) - camLook.y) * Math.min(1, dt * 3);
    shake *= Math.pow(0.02, dt);
    camera.position.set(camLook.x + (Math.random() - 0.5) * shake * 0.5, camLook.y + (Math.random() - 0.5) * shake * 0.5, 24);
    camera.lookAt(0, 0, 0);
    for (const b of bodies) {
      const e = reduce ? 1 : easeOut(Math.min(1, Math.max(0, (introT - b.delay) / 1.6)));
      b.saved = b.saved || new THREE.Vector3();
      b.saved.copy(b.mesh.position);
      b.mesh.position.lerpVectors(b.from, b.saved, e);
      // scrolling away: the pile opens up and the letters rush past the camera
      b.mesh.position.x *= 1 + sp * 0.9;
      b.mesh.position.y *= 1 + sp * 0.9;
      b.mesh.position.z += sp * sp * 14;
      b.mesh.rotation.z += (1 - e) * b.spinIn;
    }
    // cursor trail: every frame it relaxes back to neutral; strokes store the drag direction (red, green) and strength (blue)
    trailCtx.fillStyle = 'rgba(128,128,0,0.028)';
    trailCtx.fillRect(0, 0, trailCtx.canvas.width, trailCtx.canvas.height);
    if (inside) {
      const TW = trailCtx.canvas.width, TH = trailCtx.canvas.height;
      const px = (pointer.x * 0.5 + 0.5) * TW, py = (0.5 - pointer.y * 0.5) * TH;
      if (lastTrail) {
        const dx = px - lastTrail[0], dy = py - lastTrail[1], speed = Math.hypot(dx, dy);
        if (speed > 0.3) {
          const vx = Math.max(-1, Math.min(1, dx / 22)), vy = Math.max(-1, Math.min(1, -dy / 22));
          const col = `${Math.round(128 + vx * 127)},${Math.round(128 + vy * 127)},${Math.round(Math.min(255, 120 + speed * 14))}`;
          const steps = Math.max(1, Math.ceil(speed / 2));
          for (let k = 1; k <= steps; k++) {
            const x = lastTrail[0] + dx * k / steps, y = lastTrail[1] + dy * k / steps, rad = 9 + Math.min(9, speed * 0.22);
            const gr = trailCtx.createRadialGradient(x, y, 0, x, y, rad);
            gr.addColorStop(0, `rgba(${col},0.32)`);
            gr.addColorStop(0.55, `rgba(${col},0.16)`);
            gr.addColorStop(1, `rgba(${col},0)`);
            trailCtx.fillStyle = gr;
            trailCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
          }
        }
      }
      lastTrail = [px, py];
    } else lastTrail = null;
    trailTex.needsUpdate = true;
    postMat.uniforms.uTime.value = now / 1000;
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCam);
    for (const b of bodies) {
      const e = reduce ? 1 : easeOut(Math.min(1, Math.max(0, (introT - b.delay) / 1.6)));
      b.mesh.rotation.z -= (1 - e) * b.spinIn;
      b.mesh.position.copy(b.saved);
    }
  }
}
