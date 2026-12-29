/* Fellowship loading screen, in three.js.
   The mark's eight pieces fly in as four pairs from opposite sides, each piece from the
   compass direction it points, and meet in the middle. The finished mark then charges up like
   the Tesseract: light churns inside the pieces, crackles wrap around them, motes are drawn
   in, and it goes nova, filling the screen with white that clears to Home.

   Every frame is a pure function of t (seconds), so renderAt(t) can draw any moment. */
import * as THREE from './three.module.min.js';

const MARK_PX = 168;          // on-screen size of the finished mark
const CAM_Z = 10;
const FIRST = 0.35, FLIGHT = 0.9, GAP = FLIGHT / 2;   // each pair sets off when the one before is halfway in
const startTime = (i) => FIRST + Math.floor(i / 2) * GAP;
export const landTime = (i) => startTime(i) + FLIGHT;
const LOCKED = landTime(7);   // last piece home
const BURST = LOCKED + 2.6;   // charged: the mark goes nova
export const HANDOFF = BURST + 1.1;   // start fading to Home
export const END = HANDOFF + 0.9;

const ICE = new THREE.Color(0xf4f9ff), GLASS = new THREE.Color(0x0d3fa8);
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

const NOISE = `
  float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p){ float a = 0.5, v = 0.0; for (int i = 0; i < 4; i++){ v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.1; a *= 0.5; } return v; }
  // cloudy light folding through itself, 0..1
  float churn(vec2 p, float t){ vec2 q = vec2(fbm(p + t * 0.5), fbm(p + 4.7 - t * 0.42)); return smoothstep(0.25, 0.75, fbm(p + 2.2 * q + t * 0.3)); }`;

/* How far each point is from the mark's outline (0 inside), so light can hug its exact shape
   and the nova can grow out of it. Covers FIELD world units either side of the centre. */
const FIELD = 2;
function distanceField(d) {
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true }), k = n / (4 * 50 * FIELD / 2);
  g.setTransform(k, 0, 0, -k, n / 2 - 50 * k, n / 2 + 50 * k);         // texture rows run bottom up
  g.fill(new Path2D(d));
  const px = g.getImageData(0, 0, n, n).data, f = new Float64Array(n * n);
  for (let i = 0; i < n * n; i++) f[i] = px[i * 4 + 3] > 127 ? 0 : 1e9;
  const v = new Int32Array(n), z = new Float64Array(n + 1), row = new Float64Array(n);
  const pass = (at, step) => {                                          // exact squared distance, one line at a time
    for (let q = 0; q < n; q++) row[q] = f[at + q * step];
    let m = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < n; q++) {
      let x;
      while ((x = (row[q] + q * q - row[v[m]] - v[m] * v[m]) / (2 * q - 2 * v[m])) <= z[m]) m--;
      v[++m] = q; z[m] = x; z[m + 1] = Infinity;
    }
    for (let q = 0, j = 0; q < n; q++) { while (z[j + 1] < q) j++; f[at + q * step] = (q - v[j]) ** 2 + row[v[j]]; }
  };
  for (let i = 0; i < n; i++) pass(i, n);
  for (let i = 0; i < n; i++) pass(i * n, 1);
  const out = new Uint16Array(n * n);
  for (let i = 0; i < n * n; i++) out[i] = THREE.DataUtils.toHalfFloat(Math.sqrt(f[i]) * 2 * FIELD / n);
  const tex = new THREE.DataTexture(out, n, n, THREE.RedFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return tex;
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

  const uE = { value: 0 }, uT = { value: 0 };
  const pieces = piecesFrom(path).map((p, i) => {
    const mesh = pieceMesh(p, keep), mat = mesh.material;
    mat.onBeforeCompile = (sh) => {                           // light churning inside the piece
      sh.uniforms.uE = uE; sh.uniforms.uT = uT;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform float uE, uT;' + NOISE)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          { float c = churn(vW.xy * 2.4 + vW.z * 1.5, uT);
            float heart = exp(-1.5 * length(vW.xy));                 // hottest where the pieces meet
            float h = uE * (0.08 + 1.7 * c * c * c + 1.3 * heart * uE) + pow(uE, 6.0) * 1.8;
            totalEmissiveRadiance += vec3(0.02, 0.2, 1.0) * h * 1.3 + vec3(0.25, 0.75, 1.0) * h * h * 0.75 + vec3(1.0) * h * h * h * 0.35; }`);
    };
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

  const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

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

  /* ── motes drawn into the mark while it charges ── */
  const M = 150, mp = [], ms = [];
  for (let i = 0; i < M; i++) {
    const th = rnd() * 6.2832, d = 1.3 + rnd() * 1.9;
    mp.push(Math.cos(th) * d, Math.sin(th) * d, rnd() * 0.6);
    ms.push(LOCKED - 0.15 + rnd() * (BURST - LOCKED - 0.7), 0.8 + rnd() * 0.7, 0.5 + rnd());     // leaves at, takes, size
  }
  const mGeo = keep(new THREE.BufferGeometry());
  mGeo.setAttribute('position', new THREE.Float32BufferAttribute(mp, 3));
  mGeo.setAttribute('trip', new THREE.Float32BufferAttribute(ms, 3));
  const mMat = keep(new THREE.ShaderMaterial({
    ...additive, uniforms: { t: pMat.uniforms.t, px: pMat.uniforms.px },
    vertexShader: `attribute vec3 trip; uniform float t, px; varying float vA;
      void main(){ float u = clamp((t - trip.x) / trip.y, 0.0, 1.0), e = u * u; vA = smoothstep(0.0, 0.35, u) * (1.0 - smoothstep(0.85, 1.0, u));
        float w = e * 1.1; vec3 p = vec3(mat2(cos(w), sin(w), -sin(w), cos(w)) * position.xy * (1.0 - 0.88 * e), position.z);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); gl_PointSize = px * trip.z * 2.4; }`,
    fragmentShader: `varying float vA; void main(){ float d = 1.0 - length(gl_PointCoord * 2.0 - 1.0); if (d <= 0.0 || vA <= 0.01) discard;
      gl_FragColor = vec4(mix(vec3(0.15, 0.5, 1.0), vec3(0.85, 0.95, 1.0), d), d * vA * 0.85); }`,
  }));
  const motes = new THREE.Points(mGeo, mMat); motes.frustumCulled = false; mark.add(motes);

  /* ── the light the mark gives off: halo, lit mist, crackles, and the nova ── */
  const auraMat = keep(new THREE.ShaderMaterial({
    ...additive, depthTest: false,
    uniforms: { map: { value: keep(distanceField(path)) }, uE, uT, soft: { value: 0 }, pull: { value: 0 }, R: { value: 0 }, white: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = (modelMatrix * vec4(position, 1.0)).xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: NOISE + `
      varying vec2 vP; uniform sampler2D map; uniform float uE, uT, soft, pull, R, white;
      float filament(vec2 p, float w){ return pow(max(0.0, 1.0 - abs(2.0 * fbm(p) - 0.95) * w), 3.0); }
      void main(){
        vec2 q = clamp(vP, -${FIELD.toFixed(2)} + 0.02, ${FIELD.toFixed(2)} - 0.02);
        float d = texture2D(map, q / ${(2 * FIELD).toFixed(2)} + 0.5).r + length(vP - q), out_ = smoothstep(0.0, 0.03, d);
        float near = exp(-d * mix(9.0, 3.4, uE) * (1.0 + pull * 1.5)), far = exp(-d * (1.5 + pull * 2.5));
        float hug = mix(0.3 + 0.7 * uE * uE * uE, 1.0, out_);               // keep the pieces' own light readable
        near *= hug; far *= hug;
        float mist = churn(vP * 1.5, uT * 0.9);
        vec3 col = vec3(0.05, 0.32, 1.0) * (soft * exp(-d * 2.2) * 0.35 + uE * (near * 0.9 + far * (0.12 + 0.75 * mist * mist)))
                 + vec3(0.55, 0.85, 1.0) * uE * uE * near * near * 0.8;
        // crackles: thin arcs that cling to the outline and jump about
        float beat = floor(uT * 11.0), arc = filament(vP * 1.7 + vec2(beat * 3.7, uT * 0.7), 15.0) * step(0.35, hash(vec2(beat, 3.0)))
                   + filament(vP * 2.3 - vec2(uT * 0.8, 9.0 + floor(uT * 7.0) * 2.3), 17.0);
        col += vec3(0.5, 0.82, 1.0) * arc * out_ * exp(-d * mix(7.0, 2.6, uE)) * smoothstep(0.2, 0.9, uE) * (1.0 - pull) * 1.1;
        // nova: a white front that starts as the mark's own outline
        if (R > 0.0) {
          float f = mix(d, max(0.0, length(vP) - 0.35), smoothstep(0.05, 0.7, R));   // rounds out as it grows
          float e = (f + (fbm(vP * 1.3 + uT) - 0.5) * 0.35 * min(R, 1.2)) / R;
          col += mix(vec3(1.0), vec3(0.12, 0.5, 1.0), smoothstep(0.45, 1.0, e)) * 1.25 * (1.0 - smoothstep(0.5, 1.15, e));
          col += vec3(0.1, 0.4, 1.0) * exp(-max(0.0, d - R) * 1.1) * 0.55;
        }
        gl_FragColor = vec4(col + white, 1.0); }`,
  }));
  const aura = new THREE.Mesh(quad, auraMat); aura.frustumCulled = false; aura.renderOrder = 5; scene.add(aura);

  const full = keep(new THREE.PlaneGeometry(2, 2));
  const screen = (mat) => { const s = new THREE.Scene(), m = new THREE.Mesh(full, keep(mat)); m.frustumCulled = false; s.add(m); return s; };
  const cUni = { value: new THREE.Vector2(0.5, 0.5) }, aspect = { value: 1 };
  const bg = screen(new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: { c: cUni, aspect }, vertexShader: FULL_VERT,
    fragmentShader: `varying vec2 vUv; uniform vec2 c; uniform float aspect; void main(){
      vec2 q = (vUv - c) / vec2(1.2, 0.9); gl_FragColor = vec4(mix(vec3(0.043, 0.165, 0.361), vec3(0.027, 0.063, 0.122), smoothstep(0.0, 0.62, length(q)))
        + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0, 1.0); }`   /* dither: no banding */,
  }));
  let halfW = 2, halfH = 4;
  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
    const a = anchor(), cr = canvas.getBoundingClientRect();
    const cx = a.x - cr.left, cy = a.y - cr.top;
    halfW = w / MARK_PX; halfH = h / MARK_PX;                 // world units at the mark's depth
    aura.scale.setScalar(4.4 * Math.max(halfW, halfH));
    camera.aspect = w / h;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(halfH / CAM_Z));
    camera.setViewOffset(w, h, w / 2 - cx, h / 2 - cy, w, h); // vanishing point sits on the mark
    cUni.value.set(cx / w, 1 - cy / h); aspect.value = w / h;
    pMat.uniforms.px.value = dpr * 1.6;
  }

  function renderAt(t) {
    const square = 1 - smooth(FIRST, LOCKED, t);              // seen at an angle, squares up as it completes
    const c = clamp((t - LOCKED) / (BURST - LOCKED)), after = Math.max(0, t - BURST);
    // The charge climbs in surges that come quicker, draws in for a moment, then lets go.
    const surge = 0.13 * c * (1 - c) * 4 * Math.sin(5 * c + 13 * c * c);
    const energy = clamp(Math.pow(c, 1.35) + surge, 0, 1);
    const pull = smooth(BURST - 0.4, BURST - 0.06, t) * (1 - smooth(0, 0.16, after));
    const shake = 0.012 * smooth(0.55, 1, c) * (after ? 0 : 1);
    uE.value = energy; uT.value = t;

    mark.rotation.set(0.22 * square, -0.42 * square, 0);
    mark.position.set(shake * Math.sin(t * 71), shake * Math.sin(t * 83 + 1), 0);
    mark.scale.setScalar(1 + 0.03 * energy - 0.07 * pull + 0.25 * smooth(0, 0.6, after));
    camera.position.z = CAM_Z - 0.5 * smooth(LOCKED, BURST, t);

    // As the charge takes over, the white pieces turn to blue glass lit from within.
    const lit = smooth(0, 0.45, c);
    hemi.intensity = 1.5 * (1 - 0.75 * lit); key.intensity = 2.3 * (1 - 0.75 * lit); rim.intensity = 3 * (1 - 0.4 * lit);

    pieces.forEach((p, i) => {
      const u = clamp((t - p.start) / FLIGHT), s = t - p.land;
      const away = Math.pow(1 - u, 1.7);
      const from = p.flat ? halfW + 1.6 : halfH + 1.8;
      const off = away * from + (s > 0 ? -0.07 * Math.exp(-9 * s) * Math.sin(24 * s) : 0);
      p.mesh.visible = t >= p.start;
      p.mesh.position.set(p.c.x + p.dir.x * off, p.c.y + p.dir.y * off, away * 2.6);
      const roll = away * Math.PI * 1.5 * (i % 2 ? -1 : 1);
      p.mesh.rotation.set(p.flat ? roll : away * 0.7, p.flat ? away * 0.7 : roll, 0);
      const hit = s > 0 ? Math.exp(-4.5 * s) : 0;
      p.mat.emissiveIntensity = (s < 0 ? 0.55 : 0.55 * hit) + hit * 0.9;
      p.mat.color.lerpColors(ICE, GLASS, lit);
      const tl = 1 + away * 8;
      p.trail.visible = u > 0 && s < 0.3;
      p.trail.scale.set(tl, p.wid * 1.25, 1);
      p.trail.position.copy(p.mesh.position).addScaledVector(p.dir, tl * 0.5 - p.len * 0.2);
      p.trail.position.z -= 0.12;
      p.trailMat.uniforms.a.value = smooth(0, 0.25, u) * (s > 0 ? 1 - s / 0.3 : 1);
    });
    pMat.uniforms.t.value = t;

    const a = auraMat.uniforms;
    a.soft.value = smooth(landTime(0), LOCKED, t);
    a.pull.value = pull;
    a.R.value = after ? 0.05 + (halfH * 2.6) * Math.pow(after, 2.2) : 0;
    a.white.value = smooth(0.5, 1, after);
    aura.visible = t > landTime(0);

    renderer.clear();
    renderer.render(bg, camera);
    renderer.render(scene, camera);
  }

  resize();
  renderAt(BURST + 0.1);      // compile every shader now, not mid-flight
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
