/* Fellowship loading screen, in three.js.
   The mark's eight pieces fly in as four pairs from opposite sides, each piece from the
   compass direction it points, and meet in the middle. Light then breaks through the cross-shaped gap between
   them and the camera goes through it into Home.

   Every frame is a pure function of t (seconds), so renderAt(t) can draw any moment. */
import * as THREE from './three.module.min.js';

const MARK_PX = 168;          // on-screen size of the finished mark
const CAM_Z = 10;
const FIRST = 0.35, GAP = 0.68, FLIGHT = 0.9;   // GAP is between pairs
const startTime = (i) => FIRST + Math.floor(i / 2) * GAP;
export const landTime = (i) => startTime(i) + FLIGHT;
const LOCKED = landTime(7);   // last piece home
const BURST = LOCKED + 0.62;  // the light breaks through
export const HANDOFF = BURST + 1.05;   // start fading to Home
export const END = HANDOFF + 0.9;

const ICE = new THREE.Color(0xf4f9ff), SKY = new THREE.Color(0x5fa8ff);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };

/* The mark's path only uses absolute M, C, L and Z. 100x100, y down -> 2x2, y up. */
function piecesFrom(d) {
  const X = (n) => (n - 50) / 50, Y = (n) => (50 - n) / 50;
  const list = d.split(/(?=M)/).map((s) => s.trim()).filter(Boolean).map((sub) => {
    const shape = new THREE.Shape();
    for (const [, cmd, args] of sub.matchAll(/([MCLZ])([^MCLZ]*)/g)) {
      const n = (args.match(/-?[\d.]+/g) || []).map(Number);
      if (cmd === 'M') shape.moveTo(X(n[0]), Y(n[1]));
      else if (cmd === 'L') for (let i = 0; i < n.length; i += 2) shape.lineTo(X(n[i]), Y(n[i + 1]));
      else if (cmd === 'C') for (let i = 0; i < n.length; i += 6)
        shape.bezierCurveTo(X(n[i]), Y(n[i + 1]), X(n[i + 2]), Y(n[i + 3]), X(n[i + 4]), Y(n[i + 5]));
    }
    const box = new THREE.Box2().setFromPoints(shape.getPoints(8));
    const c = box.getCenter(new THREE.Vector2()), s = box.getSize(new THREE.Vector2());
    const flat = s.x > s.y;                       // lies east-west, or stands north-south
    const dir = flat ? new THREE.Vector3(Math.sign(c.x), 0, 0) : new THREE.Vector3(0, Math.sign(c.y), 0);
    return { shape, c, dir, flat, len: Math.max(s.x, s.y), wid: Math.min(s.x, s.y) };
  });
  // Pairs: north + south, east + west with the long pieces, then again with the short ones.
  const rank = (p) => (p.len > 0.75 ? 0 : 4) + (p.dir.y > 0 ? 0 : p.dir.y < 0 ? 1 : p.dir.x > 0 ? 2 : 3);
  return list.sort((a, b) => rank(a) - rank(b));
}

const FULL_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

function addLights(scene) {
  const hemi = new THREE.HemisphereLight(0xdcebff, 0x0b2a5c, 1.5); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 2.3); key.position.set(-3, 5, 8); scene.add(key);
  const rim = new THREE.DirectionalLight(0x3f8cff, 3); rim.position.set(6, -4, 2); scene.add(rim);
  return { hemi, key, rim };
}

function pieceMesh(p, keep) {
  const geo = keep(new THREE.ExtrudeGeometry(p.shape, {
    depth: 0.16, curveSegments: 14, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.012, bevelOffset: -0.012, bevelSegments: 2,
  }));
  geo.translate(-p.c.x, -p.c.y, -0.08);
  return new THREE.Mesh(geo, keep(new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.38, metalness: 0.08, emissive: 0x2f7bff })));
}

/* The Home hero's mark: the same pieces on a transparent canvas, HERO_PAD times the mark's
   width so they have room to fly in. Assembles once, then turns slowly while it is on screen. */
export const HERO_PAD = 2.6;
export function createHeroMark(canvas, { path, still }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const scene = new THREE.Scene(), mark = new THREE.Group(), trash = [];
  const keep = (x) => { trash.push(x); return x; };
  const camera = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(HERO_PAD / CAM_Z)), 1, 1, 40);
  camera.position.z = CAM_Z;
  const { hemi, key, rim } = addLights(scene); scene.add(mark);
  // White faces, blue edges: light the faces head-on and keep the blue light to the sides.
  hemi.color.set(0x6fa4ff); hemi.groundColor.set(0x1452c8); hemi.intensity = 1.1;
  key.position.set(-0.6, 1.2, 8); key.intensity = 3; rim.position.set(6, -4, -1.5); rim.intensity = 1.5;
  const pieces = piecesFrom(path).map((p, i) => { const mesh = pieceMesh(p, keep); mark.add(mesh); return { ...p, mesh, start: i >> 1 }; });
  const BEAT = 0.34, FLY = 0.85, DONE = 3 * BEAT + FLY;

  function renderAt(t) {
    pieces.forEach((p, i) => {
      const at = p.start * BEAT, u = clamp((t - at) / FLY), s = t - at - FLY, away = Math.pow(1 - u, 1.9);
      const off = away * (HERO_PAD + 0.4) + (s > 0 ? -0.05 * Math.exp(-9 * s) * Math.sin(24 * s) : 0);
      const roll = away * Math.PI * 1.5 * (i % 2 ? -1 : 1);
      p.mesh.visible = t > at;
      p.mesh.position.set(p.c.x + p.dir.x * off, p.c.y + p.dir.y * off, away * 1.2);
      p.mesh.rotation.set(p.flat ? roll : away * 0.7, p.flat ? away * 0.7 : roll, 0);
      p.mesh.material.emissiveIntensity = s > 0 ? 0.8 * Math.exp(-3.5 * s) : 0.25;
    });
    const idle = Math.max(0, t - DONE), ease = smooth(0, 2.5, idle);
    mark.rotation.set(0.2 + 0.1 * ease * Math.sin(idle * 0.5), -0.5 + 0.5 * (1 - Math.cos(idle * 0.45)), 0);
    renderer.render(scene, camera);
  }

  let t = still ? DONE + 3 : 0, last = 0, raf = 0, seen = false;
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    if (t > DONE + 1 && now - last < 30) return;              // the slow turn needs only ~30 a second
    if (last) t += Math.min((now - last) / 1000, 0.1);
    last = now;
    renderAt(t);
  };
  const run = () => {                                          // draw only while someone can see it
    const on = seen && !document.hidden && !still;
    if (on && !raf) { last = 0; raf = requestAnimationFrame(frame); }
    if (!on && raf) { cancelAnimationFrame(raf); raf = 0; }
  };
  const fit = () => {
    const w = canvas.clientWidth;
    if (!w) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setSize(w, w, false);
    renderAt(t);
  };
  fit();
  return {
    renderAt,
    start() {
      new ResizeObserver(fit).observe(canvas);
      new IntersectionObserver((e) => { seen = e[e.length - 1].isIntersecting; run(); }).observe(canvas);
      document.addEventListener('visibilitychange', run);
    },
    dispose() { cancelAnimationFrame(raf); trash.forEach((x) => x.dispose()); renderer.dispose(); renderer.forceContextLoss(); },
  };
}

export function create(canvas, { path, anchor }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 120);
  const trash = [];
  const keep = (x) => { trash.push(x); return x; };
  const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

  /* ── the eight pieces ── */
  const { hemi, key, rim } = addLights(scene);
  const mark = new THREE.Group(); scene.add(mark);
  const quad = keep(new THREE.PlaneGeometry(1, 1));

  const pieces = piecesFrom(path).map((p, i) => {
    const mesh = pieceMesh(p, keep), mat = mesh.material;
    mesh.layers.enable(1);
    mark.add(mesh);
    const trailMat = keep(new THREE.ShaderMaterial({
      ...additive, uniforms: { a: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vUv; uniform float a; void main(){
        float across = pow(max(0.0, 1.0 - abs(vUv.y * 2.0 - 1.0)), 1.1), along = pow(1.0 - vUv.x, 1.6);
        gl_FragColor = vec4(mix(vec3(0.05, 0.35, 1.0), vec3(0.75, 0.88, 1.0), along * across), across * along * a); }`,
    }));
    const trail = new THREE.Mesh(quad, trailMat);
    trail.rotation.z = Math.atan2(p.dir.y, p.dir.x);
    mark.add(trail);
    return { ...p, mesh, mat, trail, trailMat, start: startTime(i), land: landTime(i) };
  });

  /* ── streaks of light, coming at the viewer from deep behind the mark ── */
  const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const N = 260;
  const sGeo = keep(new THREE.InstancedBufferGeometry());
  sGeo.index = quad.index; sGeo.setAttribute('position', quad.attributes.position); sGeo.instanceCount = N;
  const sA = new Float32Array(N * 4), sB = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    sA.set([rnd() * 6.2832, 1.7 + Math.pow(rnd(), 1.5) * 6.5, rnd(), 0.75 + rnd() * 0.6], i * 4);  // angle, radius, phase, speed
    sB.set([0.011 + Math.pow(rnd(), 3) * 0.06, rnd()], i * 2);                                      // width, tint
  }
  sGeo.setAttribute('sA', new THREE.InstancedBufferAttribute(sA, 4));
  sGeo.setAttribute('sB', new THREE.InstancedBufferAttribute(sB, 2));
  const sMat = keep(new THREE.ShaderMaterial({
    ...additive, side: THREE.DoubleSide, uniforms: { travel: { value: 0 }, len: { value: 3 }, a: { value: 0 } },
    vertexShader: `attribute vec4 sA; attribute vec2 sB; uniform float travel, len; varying vec2 vP; varying float vTint, vFade;
      void main(){
        float z = mod(sA.z * 70.0 + travel * sA.w, 70.0) - 60.0;
        vec2 r = vec2(cos(sA.x), sin(sA.x));
        vP = position.xy + 0.5; vTint = sB.y;
        vFade = smoothstep(-60.0, -34.0, z) * (1.0 - smoothstep(4.0, 9.0, z));
        vec3 p = vec3(r * sA.y + vec2(-r.y, r.x) * position.y * sB.x * 2.0, z + position.x * len * (0.6 + sB.y));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `varying vec2 vP; varying float vTint, vFade; uniform float a;
      void main(){
        float across = 1.0 - abs(vP.y * 2.0 - 1.0), along = smoothstep(0.0, 0.8, vP.x) * (1.0 - smoothstep(0.9, 1.0, vP.x));
        vec3 c = mix(vec3(0.06, 0.36, 1.0), vec3(0.8, 0.91, 1.0), vTint * vTint * 0.8 + along * 0.2);
        gl_FragColor = vec4(c, across * along * vFade * a); }`,
  }));
  const streaks = new THREE.Mesh(sGeo, sMat); streaks.frustumCulled = false; scene.add(streaks);

  /* ── sparks thrown off as each piece locks ── */
  const PER = 16, sp = [], sv = [], sb = [];
  pieces.forEach((p) => {
    for (let i = 0; i < PER; i++) {
      const inner = p.c.clone().addScaledVector(new THREE.Vector2(p.dir.x, p.dir.y), -p.len * 0.5);
      const th = rnd() * 6.2832, v = 0.5 + rnd() * 1.9;
      sp.push(inner.x, inner.y, 0.1); sv.push(Math.cos(th) * v, Math.sin(th) * v, rnd() * 2.5); sb.push(p.land + rnd() * 0.03);
    }
  });
  const pGeo = keep(new THREE.BufferGeometry());
  pGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  pGeo.setAttribute('vel', new THREE.Float32BufferAttribute(sv, 3));
  pGeo.setAttribute('born', new THREE.Float32BufferAttribute(sb, 1));
  const pMat = keep(new THREE.ShaderMaterial({
    ...additive, uniforms: { t: { value: 0 }, px: { value: 1 } },
    vertexShader: `attribute vec3 vel; attribute float born; uniform float t, px; varying float vA;
      void main(){ float s = t - born; vA = s < 0.0 ? 0.0 : exp(-4.5 * s);
        vec3 p = position + vel * (1.0 - exp(-3.5 * s)) * 0.55 * step(0.0, s);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); gl_PointSize = px * (1.0 + 4.0 * vA); }`,
    fragmentShader: `varying float vA; void main(){ float d = 1.0 - length(gl_PointCoord * 2.0 - 1.0); if (d <= 0.0 || vA <= 0.01) discard;
      gl_FragColor = vec4(mix(vec3(0.2, 0.55, 1.0), vec3(1.0), vA), d * vA); }`,
  }));
  const sparks = new THREE.Points(pGeo, pMat); sparks.frustumCulled = false; mark.add(sparks);

  /* ── the light behind the mark ── */
  const sunMat = keep(new THREE.ShaderMaterial({
    ...additive, uniforms: { a: { value: 0 }, core: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform float a, core; void main(){ float d = length(vUv); float g = pow(max(0.0, 1.0 - d), 2.4);
      vec3 c = mix(vec3(0.03, 0.28, 0.95), vec3(0.9, 0.96, 1.0), clamp(pow(g, 1.6) * core, 0.0, 1.0));
      gl_FragColor = vec4(c, clamp(g * a, 0.0, 1.0)); }`,
  }));
  const sun = new THREE.Mesh(quad, sunMat); sun.position.z = -0.6; sun.layers.enable(1); sun.renderOrder = -1; scene.add(sun);

  /* ── light shafts: the light with the mark cut out of it, smeared outward from the centre ── */
  const rt = keep(new THREE.WebGLRenderTarget(4, 4));
  const black = keep(new THREE.MeshBasicMaterial({ color: 0x000000 }));
  const full = keep(new THREE.PlaneGeometry(2, 2));
  const screen = (mat) => { const s = new THREE.Scene(), m = new THREE.Mesh(full, keep(mat)); m.frustumCulled = false; s.add(m); return s; };
  const cUni = { value: new THREE.Vector2(0.5, 0.5) }, aspect = { value: 1 };
  const raysMat = new THREE.ShaderMaterial({
    ...additive, depthTest: false, uniforms: { map: { value: rt.texture }, c: cUni, a: { value: 0 }, reach: { value: 0.7 } },
    vertexShader: FULL_VERT,
    fragmentShader: `varying vec2 vUv; uniform sampler2D map; uniform vec2 c; uniform float a, reach;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){ vec2 stp = (c - vUv) * reach / 48.0; vec2 p = vUv + stp * hash(gl_FragCoord.xy); vec3 sum = vec3(0.0); float w = 1.0;
        for (int i = 0; i < 48; i++){ sum += texture2D(map, p).rgb * w; w *= 0.972; p += stp; }
        gl_FragColor = vec4(sum / 24.0, a); }`,
  });
  const rays = screen(raysMat);
  const bg = screen(new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: { c: cUni, aspect }, vertexShader: FULL_VERT,
    fragmentShader: `varying vec2 vUv; uniform vec2 c; uniform float aspect; void main(){
      vec2 q = (vUv - c) / vec2(1.2, 0.9); gl_FragColor = vec4(mix(vec3(0.043, 0.165, 0.361), vec3(0.027, 0.063, 0.122), smoothstep(0.0, 0.62, length(q)))
        + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0, 1.0); }`   /* dither: no banding */,
  }));
  const floodMat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, uniforms: { c: cUni, aspect, f: { value: 0 } }, vertexShader: FULL_VERT,
    fragmentShader: `varying vec2 vUv; uniform vec2 c; uniform float aspect, f; void main(){
      float d = length((vUv - c) * vec2(min(aspect, 1.0) , 1.0 / max(aspect, 1.0)));
      float a = smoothstep(0.0, 0.55, f * 1.75 - d);
      vec3 col = mix(vec3(0.97, 0.99, 1.0), vec3(0.16, 0.45, 0.98), smoothstep(0.08, 0.8, d));
      gl_FragColor = vec4(col, a); }`,
  });
  const flood = screen(floodMat);

  let halfW = 2, halfH = 4;
  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
    rt.setSize(Math.ceil(w * 0.6), Math.ceil(h * 0.6));
    const a = anchor(), cr = canvas.getBoundingClientRect();
    const cx = a.x - cr.left, cy = a.y - cr.top;
    halfW = w / MARK_PX; halfH = h / MARK_PX;                 // world units at the mark's depth
    camera.aspect = w / h;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(halfH / CAM_Z));
    camera.setViewOffset(w, h, w / 2 - cx, h / 2 - cy, w, h); // vanishing point sits on the mark
    cUni.value.set(cx / w, 1 - cy / h); aspect.value = w / h;
    pMat.uniforms.px.value = dpr * 1.6;
  }

  function renderAt(t) {
    const out = clamp((t - BURST) / (HANDOFF - BURST), 0, 1.3), rush = out * out * out;
    const square = 1 - smooth(FIRST, LOCKED, t);              // seen at an angle, squares up as it completes
    mark.rotation.set(0.22 * square, -0.42 * square, 0);
    camera.position.z = CAM_Z - 9.2 * Math.min(rush, 1) - 0.25 * smooth(LOCKED, BURST, t);

    // The light is behind them now: the pieces fall to blue so the cross between them reads.
    const lit = smooth(LOCKED, BURST + 0.1, t);
    hemi.intensity = 1.5 * (1 - 0.86 * lit); key.intensity = 2.3 * (1 - 0.9 * lit); rim.intensity = 3 * (1 - 0.5 * lit);

    let travel = 9 * t, energy = 0;
    pieces.forEach((p, i) => {
      const u = clamp((t - p.start) / FLIGHT), s = t - p.land;
      const away = Math.pow(1 - u, 1.7);
      const from = p.flat ? halfW + 1.6 : halfH + 1.8;
      const jolt = s > 0 ? -0.07 * Math.exp(-9 * s) * Math.sin(24 * s) : 0;
      const off = away * from + jolt + out * out * 0.5 + rush * 0.8;
      p.mesh.visible = t >= p.start;
      p.mesh.position.set(p.c.x + p.dir.x * off, p.c.y + p.dir.y * off, away * 2.6);
      const roll = away * Math.PI * 1.5 * (i % 2 ? -1 : 1);
      p.mesh.rotation.set(p.flat ? roll : away * 0.7, p.flat ? away * 0.7 : roll, 0);
      const hit = s > 0 ? Math.exp(-4.5 * s) : 0;
      p.mat.emissiveIntensity = (s < 0 ? 0.55 : 0.55 * hit) + hit * 0.9 + lit * 0.5;
      p.mat.color.lerpColors(ICE, SKY, lit);
      const tl = 1 + away * 8;
      p.trail.visible = u > 0 && s < 0.3;
      p.trail.scale.set(tl, p.wid * 1.25, 1);
      p.trail.position.copy(p.mesh.position).addScaledVector(p.dir, tl * 0.5 - p.len * 0.2);
      p.trail.position.z -= 0.12;
      p.trailMat.uniforms.a.value = smooth(0, 0.25, u) * (s > 0 ? 1 - s / 0.3 : 1);
      if (s > 0) { travel += 5 * (1 - Math.exp(-4 * s)); energy += 1; }
    });

    const swell = smooth(LOCKED - 0.1, BURST, t);
    travel += 70 * rush + 5 * swell;
    sMat.uniforms.travel.value = travel;
    sMat.uniforms.len.value = 3 + energy * 0.35 + 16 * rush;
    sMat.uniforms.a.value = smooth(0, 0.6, t) * (0.7 + 0.3 * out);
    pMat.uniforms.t.value = t;

    const breathe = 0.05 * Math.sin(t * 3);
    sunMat.uniforms.a.value = smooth(0, 0.6, t) * (0.28 + breathe + energy * 0.035) + swell * 0.9 + rush * 2;
    sunMat.uniforms.core.value = swell * 1.3 + rush * 2;
    const size = 3.2 + swell * 1.6 + rush * 4; sun.scale.set(size, size, 1);
    raysMat.uniforms.a.value = 0.25 * smooth(0, 1, t) + swell * 1.25 + out * 1.2;
    raysMat.uniforms.reach.value = 0.55 + swell * 0.35;
    floodMat.uniforms.f.value = clamp((out - 0.5) / 0.5) ** 2;

    // light with the mark in silhouette, on layer 1 only
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 1); renderer.clear();
    camera.layers.set(1);
    pieces.forEach((p) => { p.mesh.material = black; });
    renderer.render(scene, camera);
    pieces.forEach((p) => { p.mesh.material = p.mat; });
    camera.layers.set(0);

    renderer.setRenderTarget(null); renderer.clear();
    renderer.render(bg, camera);
    renderer.render(rays, camera);     // behind the pieces, so the mark stays crisp
    renderer.render(scene, camera);
    if (floodMat.uniforms.f.value > 0) renderer.render(flood, camera);
  }

  resize();
  renderAt(BURST + 0.3);      // compile every shader now, not mid-flight
  renderAt(0);

  return {
    renderAt, resize,
    /* Plays once. A stalled main thread pauses the clock instead of skipping pieces. */
    play({ onLand, onBurst, onHandoff }) {
      let t = 0, last = 0, landed = 0, burst = false, handed = false, raf = 0;
      addEventListener('resize', resize);
      const frame = (now) => {
        if (last) t += Math.min((now - last) / 1000, 0.1);
        last = now;
        renderAt(t);
        while (landed < 8 && t >= landTime(landed)) onLand(landed++);
        if (!burst && t >= BURST) { burst = true; onBurst(); }
        if (!handed && t >= HANDOFF) { handed = true; onHandoff(); }
        if (t < END) raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      this.stop = () => { cancelAnimationFrame(raf); removeEventListener('resize', resize); };
    },
    stop() {},
    dispose() { this.stop(); trash.forEach((x) => x.dispose()); renderer.dispose(); renderer.forceContextLoss(); },
  };
}
