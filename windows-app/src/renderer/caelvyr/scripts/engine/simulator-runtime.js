(function() {
function showFatalError(err) {
  console.error(err);
  if (document.getElementById('sim-fatal-error')) return;
  const div = document.createElement('div');
  div.id = 'sim-fatal-error';
  div.style.cssText = 'position:fixed;inset:0;background:#0a0505;color:#ff8a8a;font:13px/1.5 "Courier New",monospace;padding:28px;z-index:99999;white-space:pre-wrap;overflow:auto;';
  div.textContent = 'SKYBOUND hit an error and stopped:\n\n' + (err && err.stack ? err.stack : String(err));
  document.body.appendChild(div);
}
try {
  // Three.js r128 compatibility: InstancedMesh has no computeBoundingSphere()
  // method. Older vegetation batches may still call it, so provide the same
  // instance-aware bounds calculation used by newer Three.js releases.
  // The union math below is implemented locally for full r128 compatibility.
  if (THREE.InstancedMesh && !THREE.InstancedMesh.prototype.computeBoundingSphere) {
    THREE.InstancedMesh.prototype.computeBoundingSphere = function() {
      if (!this.geometry.boundingSphere) this.geometry.computeBoundingSphere();
      const instanceSphere = this.geometry.boundingSphere;
      const matrix = new THREE.Matrix4();
      const sphere = new THREE.Sphere();
      const bounds = new THREE.Sphere();
      let hasInstance = false;
      for (let i = 0; i < this.count; i++) {
        this.getMatrixAt(i, matrix);
        sphere.center.copy(instanceSphere.center).applyMatrix4(matrix);
        sphere.radius = instanceSphere.radius * matrix.getMaxScaleOnAxis();
        if (!hasInstance) {
          bounds.copy(sphere);
          hasInstance = true;
        } else {
          const dx = sphere.center.x - bounds.center.x;
          const dy = sphere.center.y - bounds.center.y;
          const dz = sphere.center.z - bounds.center.z;
          const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (distance + sphere.radius <= bounds.radius) continue;
          if (distance + bounds.radius <= sphere.radius) {
            bounds.copy(sphere);
            continue;
          }
          const nextRadius = (bounds.radius + distance + sphere.radius) * 0.5;
          if (distance > 0) {
            const shift = (nextRadius - bounds.radius) / distance;
            bounds.center.x += dx * shift;
            bounds.center.y += dy * shift;
            bounds.center.z += dz * shift;
          }
          bounds.radius = nextRadius;
        }
      }
      if (!hasInstance) bounds.center.set(0, 0, 0), bounds.radius = 0;
      this.boundingSphere = bounds;
      return bounds;
    };
  }

  // ================================================================
  // Graphics quality + device detection (must exist before the renderer is created)
  // ================================================================
  const IS_TOUCH = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || (window.matchMedia && matchMedia('(pointer: coarse)').matches);
  const DEVICE_MEMORY_GB = Number(navigator.deviceMemory) || 0;
  const CPU_THREADS = Number(navigator.hardwareConcurrency) || 0;
  const IS_LOW_END = IS_TOUCH || (DEVICE_MEMORY_GB > 0 && DEVICE_MEMORY_GB <= 4) || (CPU_THREADS > 0 && CPU_THREADS <= 4);
  function loadPref(k, d) { try { const v = localStorage.getItem('skybound.' + k); return v === null ? d : v; } catch (e) { return d; } }
  function savePref(k, v) { try { localStorage.setItem('skybound.' + k, v); } catch (e) { /* private mode */ } }
  const QUALITY_ORDER = ['ultralow', 'low', 'medium', 'high', 'ultra'];
  const QUALITY = {
    ultralow: { label: 'ULTRA LOW', res: 0.6,  resCap: 1,   aa: false, shadows: false, shadowMap: 0,    fogNear: 450, fogFar: 5000,  far: 6200,  trees: 1, terrainStride: 4, terrainTextureSize: 2048, anisotropy: 1, terrainDetail: 0.28, grass: 0, cityLoad: 6500,  cityDraw: 5000, cityVerts: 900000,
                city: { tinyKeep: 0,   cyl: false, pyrMin: 40, skipRes: 0.55 },
                desc: 'Lowest render resolution and lean terrain textures, with very heavy forests rendered through simplified distance levels.' },
    low:      { label: 'LOW',       res: 0.85, resCap: 1,   aa: false, shadows: false, shadowMap: 0,    fogNear: 600, fogFar: 7000,  far: 8800,  trees: 1, terrainStride: 3, terrainTextureSize: 2048, anisotropy: 2, terrainDetail: 0.42, grass: 0.18, cityLoad: 8500,  cityDraw: 6800, cityVerts: 1500000,
                city: { tinyKeep: 0,   cyl: false, pyrMin: 16, skipRes: 0.30 },
                desc: 'Chromebook-friendly resolution and texture budgets, with full forest coverage and lighter grass/shadow effects.' },
    medium:   { label: 'MEDIUM',    res: 1,    resCap: 1.5, aa: true,  shadows: true,  shadowMap: 1024, fogNear: 800, fogFar: 9000,  far: 11500, trees: 1, terrainStride: 2, terrainTextureSize: 3072, anisotropy: 3, terrainDetail: 0.64, grass: 0.38, cityLoad: 11000, cityDraw: 8800, cityVerts: 2800000,
                city: { tinyKeep: 0.5, cyl: true,  pyrMin: 0,  skipRes: 0.10 },
                desc: 'Full forest coverage, richer terrain textures, more detailed cities and balanced shadows.' },
    high:     { label: 'HIGH',      res: 1,    resCap: 2,   aa: true,  shadows: true,  shadowMap: 2048, fogNear: 900, fogFar: 10500, far: 14500, trees: 1, terrainStride: 1, terrainTextureSize: 4096, anisotropy: 4, terrainDetail: 0.84, grass: 0.72, cityLoad: 14000, cityDraw: 9800, cityVerts: 6000000,
                city: { tinyKeep: 1, cyl: true, pyrMin: 0, skipRes: 0 },
                desc: 'Detailed terrain, full forests, nearby grass clusters, richer city detail and selective shadows.' },
    ultra:    { label: 'ULTRA',     res: 1,    resCap: 2,   aa: true,  shadows: true,  shadowMap: 2048, fogNear: 1100, fogFar: 18000, far: 22000, trees: 1, terrainStride: 1, terrainTextureSize: 4096, anisotropy: 8, terrainDetail: 1, grass: 1, cityLoad: 18000, cityDraw: 12500, cityVerts: 8000000,
                city: { tinyKeep: 1, cyl: true, pyrMin: 0, skipRes: 0 },
                desc: 'Maximum texture detail, high anisotropy, full forests and grass, long view distance and full city detail.' },
  };
  let qualityKey = loadPref('quality', IS_LOW_END ? 'low' : 'high');
  if (!QUALITY[qualityKey]) qualityKey = IS_LOW_END ? 'low' : 'high';
  let Q = QUALITY[qualityKey];
  const AA_AT_LOAD = Q.aa;
  const FOREST_DENSITY_ORDER = ['balanced', 'heavy', 'extreme'];
  const FOREST_DENSITY = {
    balanced: { label: 'NATURAL', scale: 0.78 },
    heavy: { label: 'HEAVY', scale: 0.92 },
    extreme: { label: 'VERY HEAVY', scale: 1.00 }
  };
  let forestDensityKey = loadPref('forestDensity', 'extreme');
  if (!FOREST_DENSITY[forestDensityKey]) forestDensityKey = 'extreme';
  let forestDensityScale = FOREST_DENSITY[forestDensityKey].scale;
  let adaptiveResolutionEnabled = loadPref('adaptiveResolution', '1') !== '0';
  let adaptiveResolutionScale = 1;

  // ================================================================
  // Scene / renderer / lighting
  // ================================================================
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8299a8);
  scene.fog = new THREE.Fog(0x8299a8, Q.fogNear, Q.fogFar);
  const skyFogColorClear = new THREE.Color(0x8299a8);
  const skyFogColorStorm = new THREE.Color(0x607482);
  const skyAtmosphereUniforms = {
    uStorm: { value: 0 },
    uSunDirection: { value: new THREE.Vector3(600, 900, 300).normalize() }
  };
  // One low-poly, camera-following sky dome gives the world a proper zenith-to-horizon
  // gradient and a soft sun glow without cloud meshes, skybox assets or extra passes.
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(1, 32, 18),
    new THREE.ShaderMaterial({
      uniforms: skyAtmosphereUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      vertexShader: 'varying vec3 vSkyDirection; void main(){ vSkyDirection = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform float uStorm;',
        'uniform vec3 uSunDirection;',
        'varying vec3 vSkyDirection;',
        'void main(){',
        '  vec3 direction = normalize(vSkyDirection);',
        '  float height = clamp(direction.y, -0.18, 1.0);',
        '  float vertical = smoothstep(-0.12, 0.76, height);',
        '  vec3 horizon = mix(vec3(0.73,0.83,0.88), vec3(0.43,0.53,0.61), uStorm);',
        '  vec3 zenith = mix(vec3(0.17,0.34,0.52), vec3(0.19,0.29,0.38), uStorm);',
        '  vec3 colour = mix(horizon, zenith, vertical);',
        '  float haze = exp(-abs(height) * 8.0);',
        '  colour = mix(colour, mix(vec3(0.80,0.86,0.87), vec3(0.54,0.63,0.68), uStorm), haze * 0.18);',
        '  float sunDot = max(dot(direction, normalize(uSunDirection)), 0.0);',
        '  float glow = pow(sunDot, 34.0) * 0.10 + pow(sunDot, 220.0) * 0.26;',
        '  colour += vec3(1.0,0.78,0.57) * glow * (1.0 - uStorm * 0.62);',
        '  gl_FragColor = vec4(colour, 1.0);',
        '}'
      ].join('\n')
    })
  );
  skyDome.name = 'Skybound Atmospheric Sky';
  skyDome.renderOrder = -1000;
  skyDome.frustumCulled = false;
  scene.add(skyDome);

  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.5, Q.far);

  const renderer = new THREE.WebGLRenderer({ antialias: Q.aa, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.72; // Skybound balanced daylight exposure
  function applyRenderResolution() {
    const adaptiveScale = adaptiveResolutionEnabled ? adaptiveResolutionScale : 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.resCap) * Q.res * adaptiveScale);
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  applyRenderResolution();
  renderer.shadowMap.enabled = true;
  document.body.appendChild(renderer.domElement);

  // Lightweight in-simulator diagnostics. Press F3 to inspect performance without
  // opening DevTools; counters are sampled at 2 Hz to avoid adding frame-loop work.
  let webglContextLost = false;
  let diagVisible = false;
  let diagFrames = 0;
  let diagWindowStart = performance.now();
  let diagFps = 0;
  let diagRenderMs = 0;
  const diagPanel = document.createElement('section');
  diagPanel.id = 'cv-render-diagnostics';
  diagPanel.setAttribute('aria-live', 'polite');
  diagPanel.style.cssText = 'display:none;position:fixed;top:12px;right:12px;z-index:100000;min-width:230px;padding:12px 14px;border:1px solid rgba(102,210,235,.55);border-radius:10px;background:rgba(5,16,27,.88);box-shadow:0 8px 30px rgba(0,0,0,.35);color:#e9f7ff;font:11px/1.55 ui-monospace,SFMono-Regular,Consolas,monospace;pointer-events:none;backdrop-filter:blur(10px);';
  diagPanel.innerHTML = '<div style="font:700 11px/1.4 system-ui,sans-serif;letter-spacing:.13em;color:#72d9ef;margin-bottom:7px">SKYBOUND / RENDER MONITOR</div><div id="cv-diag-status">WebGL: ACTIVE</div><div id="cv-diag-fps">FPS: --</div><div id="cv-diag-render">Render CPU: -- ms</div><div id="cv-diag-calls">Draw calls: --</div><div id="cv-diag-tris">Triangles: --</div><div id="cv-diag-memory">GPU resources: --</div><div id="cv-diag-quality">Quality: --</div><div style="margin-top:7px;color:#91a9b9">F3 · Toggle diagnostics</div>';
  document.body.appendChild(diagPanel);
  const diagValue = id => diagPanel.querySelector('#cv-diag-' + id);
  function updateRenderDiagnostics() {
    diagFrames++;
    const now = performance.now();
    if (now - diagWindowStart < 500) return;
    diagFps = diagFrames * 1000 / Math.max(1, now - diagWindowStart);
    diagFrames = 0;
    diagWindowStart = now;
    if (!diagVisible && !webglContextLost) return;
    const info = renderer.info;
    const status = diagValue('status');
    if (status) status.textContent = webglContextLost ? 'WebGL: CONTEXT LOST — waiting for recovery' : 'WebGL: ACTIVE';
    const fps = diagValue('fps');
    if (fps) fps.textContent = 'FPS: ' + diagFps.toFixed(1);
    const render = diagValue('render');
    if (render) render.textContent = 'Render CPU: ' + diagRenderMs.toFixed(2) + ' ms';
    const calls = diagValue('calls');
    if (calls) calls.textContent = 'Draw calls: ' + info.render.calls;
    const tris = diagValue('tris');
    if (tris) tris.textContent = 'Triangles: ' + info.render.triangles.toLocaleString();
    const memory = diagValue('memory');
    if (memory) memory.textContent = 'GPU resources: ' + info.memory.geometries + ' geometries / ' + info.memory.textures + ' textures';
    const quality = diagValue('quality');
    if (quality) quality.textContent = 'Quality: ' + qualityKey.toUpperCase() + ' · resolution ' + (Q.res * adaptiveResolutionScale * 100).toFixed(0) + '%';
  }
  window.addEventListener('keydown', function(event) {
    if (event.code !== 'F3' || event.repeat) return;
    event.preventDefault();
    diagVisible = !diagVisible;
    diagPanel.style.display = diagVisible ? 'block' : 'none';
    if (diagVisible) { diagFrames = 0; diagWindowStart = performance.now() - 500; }
  }, true);
  renderer.domElement.addEventListener('webglcontextlost', function(event) {
    event.preventDefault();
    webglContextLost = true;
    diagPanel.style.display = 'block';
    diagVisible = true;
    const status = diagValue('status');
    if (status) status.textContent = 'WebGL: CONTEXT LOST — waiting for recovery';
  }, false);
  renderer.domElement.addEventListener('webglcontextrestored', function() {
    webglContextLost = false;
    diagFrames = 0;
    diagWindowStart = performance.now();
    const status = diagValue('status');
    if (status) status.textContent = 'WebGL: RESTORED';
  }, false);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    applyRenderResolution();
  });

  const hemi = new THREE.HemisphereLight(0xffffff, 0x35432b, 0.52);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff2dc, 0.78);
  sun.position.set(600, 900, 300);
  sun.castShadow = true;
  sun.shadow.camera.left = -800;
  sun.shadow.camera.right = 800;
  sun.shadow.camera.top = 800;
  sun.shadow.camera.bottom = -800;
  sun.shadow.camera.far = 3000;
  sun.shadow.mapSize.set(Q.shadowMap || 1024, Q.shadowMap || 1024);
  sun.castShadow = Q.shadows;
  scene.add(sun);
  scene.add(sun.target);

  // ================================================================
  // Terrain — base noise + flattened "land" zones (airports/cities/plains)
  // lifted safely above the water line so nothing sits underwater.
  // ================================================================
  const TERRAIN_SIZE = 96000;
  const TERRAIN_SEG = 840;
  const WATER_LEVEL = 2;
  const PLATEAU = 34; // flat-land height - comfortably above WATER_LEVEL

  function noise2D(x, z) {
    const continent =
      Math.sin(x * 0.00062 + 1.4) * Math.cos(z * 0.00052 - 0.8) * 145 +
      Math.sin((x - z) * 0.00038) * 120;
    const ranges =
      Math.pow(Math.abs(Math.sin(x * 0.00135 + z * 0.00072)), 1.7) * 185 +
      Math.pow(Math.abs(Math.cos(x * 0.00095 - z * 0.00122)), 2.1) * 130;
    const foothills =
      Math.sin(x * 0.0036 + 1.3) * Math.cos(z * 0.0029 + 2.1) * 48 +
      Math.sin((x + z) * 0.0068) * 34;
    const rough =
      Math.sin(x * 0.014 + z * 0.009) * 13 +
      Math.cos(x * 0.022 - z * 0.017) * 8;
    const basin = -95 * Math.max(0, Math.cos(x * 0.00034) * Math.sin(z * 0.00031));
    return continent + ranges + foothills + rough + basin - 35;
  }

  function flattenFactor(x, z, cx, cz, r, blend) {
    const d = Math.hypot(x - cx, z - cz);
    if (d > r + blend) return 0;
    if (d < r) return 1;
    return 1 - (d - r) / blend;
  }

  // Airports. Each is laid out by planAirport() in its own frame: u = lateral, v = along the
  // main runway axis (v>0 is the "36-side" end). tier decides runway length, taxiway network,
  // terminals and gate count so a regional strip no longer looks like an international hub.
  const AIRPORT_TIERS = {
    ga:       { runLen: 1500, runW: 32, taxiD: 125, taxiW: 25, gates: 6, pitch: 28, label: 'General aviation' },
    regional: { runLen: 2000, runW: 40, taxiD: 160, taxiW: 31, gates: 4, pitch: 62, label: 'Regional' },
    domestic: { runLen: 2700, runW: 48, taxiD: 190, taxiW: 38, gates: 8, pitch: 82, label: 'Domestic' },
    intl:     { runLen: 3300, runW: 60, taxiD: 215, taxiW: 42, dual: true, S: 660, piers: 3, label: 'International' },
    mega:     { runLen: 3600, runW: 60, taxiD: 215, taxiW: 45, dual: true, S: 790, piers: 4, label: 'Intercontinental' },
  };

  const AIRPORTS = [
    { id: 'alpha',   name: 'Alpha International',    field: 'KALP', x: 0,      z: 0,      rot: 0,                tier: 'intl' },
    { id: 'bravo',   name: 'Bravo Regional',         field: 'KBRV', x: -5200,  z: 3900,   rot: Math.PI / 2,      tier: 'regional' },
    { id: 'charlie', name: 'Charlie Coastal',        field: 'KCHC', x: 5600,   z: 4300,   rot: 0.35,             tier: 'domestic' },
    { id: 'delta',   name: 'Delta Highlands',        field: 'KDLT', x: -5200,  z: -5200,  rot: -0.6,             tier: 'domestic' },
    { id: 'echo',    name: 'Echo Mesa Airpark',      field: 'KEMS', x: 4700,   z: -4800,  rot: 1.08,             tier: 'ga' },
    { id: 'foxtrot', name: 'Foxtrot Valley',         field: 'KFXV', x: -400,   z: 6900,   rot: -0.18,            tier: 'regional' },
    { id: 'titan',   name: 'Titan Intercontinental', field: 'KTIT', x: 10800,  z: -9800,  rot: Math.PI / 2 + 0.08, tier: 'mega' },
    { id: 'atlas',   name: 'Atlas World Gateway',    field: 'KATW', x: -9900,  z: 8800,   rot: 0.68,             tier: 'mega', crosswind: true },
  ];

  function rwyNumber(rot) {
    const hdg = (((-rot * 180) / Math.PI) % 360 + 360) % 360;
    let n = Math.round(hdg / 10) % 36;
    if (n === 0) n = 36;
    return n;
  }
  const pad2 = (n) => (n < 10 ? '0' + n : '' + n);

  function planAirport(ap) {
    const T = AIRPORT_TIERS[ap.tier];
    const len = T.runLen, wid = T.runW, tw = T.taxiW, TD = T.taxiD;
    const rot = ap.rot || 0, cR = Math.cos(rot), sR = Math.sin(rot);
    const plan = {
      tier: ap.tier, label: T.label, len, wid, tw, TD,
      rwys: [], edges: [], piers: [], gates: [], pads: [], blds: [], roads: [], extent: 0,
    };
    plan.b = { u0: 1e9, u1: -1e9, v0: 1e9, v1: -1e9 };
    const ext = (u, v, r) => {
      r = r || 0;
      plan.extent = Math.max(plan.extent, Math.hypot(u, v) + r);
      plan.b.u0 = Math.min(plan.b.u0, u - r); plan.b.u1 = Math.max(plan.b.u1, u + r);
      plan.b.v0 = Math.min(plan.b.v0, v - r); plan.b.v1 = Math.max(plan.b.v1, v + r);
    };
    const E = (a, b, w, hold) => { plan.edges.push({ a, b, w: w || tw, hold: !!hold }); ext(a[0], a[1], 30); ext(b[0], b[1], 30); };
    const R = (a, b, w) => { plan.roads.push({ a, b, w: w || 16 }); ext(a[0], a[1], 20); ext(b[0], b[1], 20); };
    const B = (o) => { plan.blds.push(o); ext(o.u, o.v, Math.max(o.wu || 0, o.wv || 0) / 2); };
    const P = (o) => { plan.pads.push(o); ext(o.u, o.v, Math.max(o.wu, o.wv) / 2); };
    const G = (name, u, v, du, dv, size) => plan.gates.push({ name, u, v, du, dv, size: size || 'M' });

    // ---- runways ----
    function addRunway(u, v, rotOff, length, width, taxiSide) {
      const r = { u, v, len: length, wid: width, rotOff, taxiSide };
      plan.rwys.push(r);
      if (rotOff === 0) { ext(u, v - length / 2, 150); ext(u, v + length / 2, 150); }
      else { ext(u - length / 2, v, 150); ext(u + length / 2, v, 150); }
      return r;
    }
    function furnishRunway(r) {
      // parallel taxiway + exits for a runway aligned with the main axis
      const sd = r.taxiSide;
      const tu = r.u + sd * TD;
      const hl = r.len / 2;
      E([tu, r.v - hl + 160], [tu, r.v + hl - 160]);
      [-1, 1].forEach((e) => E([tu, r.v + e * (hl - 160)], [r.u + sd * (r.wid / 2 + 1), r.v + e * (hl - 160)], tw, true));
      // angled high-speed exits (landing toward -v)
      [0.27, -0.11].forEach((f) => E([tu, r.v + f * r.len], [r.u + sd * (r.wid / 2 + 1), r.v + f * r.len + 170], tw, true));
      // angled exits for the opposite direction
      [-0.27, 0.11].forEach((f) => E([tu, r.v + f * r.len], [r.u + sd * (r.wid / 2 + 1), r.v + f * r.len - 170], tw, true));
      return tu;
    }

    if (T.dual) {
      const S = T.S;
      const rl = addRunway(-S, 0, 0, len, wid, +1);
      const rr = addRunway(S, 0, 0, len, wid, -1);
      const tl = furnishRunway(rl), trr = furnishRunway(rr);
      const N = T.piers, sp = 260;
      const vT = -len / 2 + 900, vP0 = vT + 45, pierLen = 560, vP1 = vP0 + pierLen, vA = vP1 + 95;
      const half = Math.abs(tl); // |u| of the parallel taxiways
      // apron taxiway joining both parallels, plus cargo taxiway further along
      E([tl, vA], [trr, vA]);
      const vC = vA + 520;
      E([tl, vC], [trr, vC]);
      const twd = (N - 1) * sp + 120;
      B({ kind: 'terminal', u: 0, v: vT, wu: twd, wv: 90, h: 24 });
      for (let k = 0; k < N; k++) {
        const uP = (k - (N - 1) / 2) * sp;
        plan.piers.push({ u: uP, v0: vP0, v1: vP1, w: 34 });
        for (let sI = 0; sI < 2; sI++) {
          const s = sI ? 1 : -1;
          for (let j = 0; j < 6; j++) {
            const letter = String.fromCharCode(65 + k * 2 + sI);
            G(letter + (j + 1), uP + s * 53, vP0 + 50 + j * 88, -s, 0, j % 3 === 2 ? 'L' : 'M');
          }
        }
      }
      const lanes = [];
      for (let k = 0; k < N - 1; k++) lanes.push((plan.piers[k].u + plan.piers[k + 1].u) / 2);
      lanes.push(plan.piers[0].u - 135, plan.piers[N - 1].u + 135);
      lanes.forEach((lu) => E([lu, vA], [lu, vP0 + 10], 26));
      P({ u: 0, v: (vP0 + vA) / 2 - 8, wu: 2 * half - 36, wv: vA - vP0 + 70, kind: 'apron' });
      P({ u: 0, v: vC + 190, wu: 2 * half - 60, wv: 330, kind: 'apron' });
      // landside
      const gx = (N > 3 ? 370 : 300);
      [-gx, 0, gx].forEach((u, i) => {
        B({ kind: 'garage', u, v: vT - 165, wu: 210, wv: 96, h: 26 });
        P({ u, v: vT - 285, wu: 230, wv: 110, kind: 'lot' });
      });
      R([-half + 70, vT - 80], [half - 70, vT - 80], 20);
      R([-half + 70, vT - 380], [half - 70, vT - 380], 20);
      R([-half + 70, vT - 380], [-half + 70, vT - 80], 18);
      R([half - 70, vT - 380], [half - 70, vT - 80], 18);
      B({ kind: 'tower', u: twd / 2 + 70, v: vT - 40, r: 12, h: 92 });
      B({ kind: 'hotel', u: -half + 130, v: vT - 520, wu: 70, wv: 46, h: 62 });
      B({ kind: 'hotel', u: half - 130, v: vT - 520, wu: 58, wv: 58, h: 48 });
      // cargo & hangars & fuel
      for (let i = -1; i <= 1; i++) B({ kind: 'cargo', u: i * 300, v: vC + 400, wu: 220, wv: 110, h: 20 });
      [-1, 1].forEach((s) => {
        B({ kind: 'hangar', u: s * (half - 135), v: vC + 700, wu: 150, wv: 100, h: 30 });
        B({ kind: 'fuel', u: s * (half - 120), v: vC + 940, count: 4, r: 17, h: 18 });
      });
      R([-half + 40, vC + 560], [half - 40, vC + 560], 18);
      plan.vApron = vA; plan.vTerm = vT;

      if (ap.crosswind) {
        const cv = len / 2 + 520, cl = 2800;
        const rc = addRunway(0, cv, Math.PI / 2, cl, 55, 0);
        const tvw = cv - TD;
        E([tl, len / 2 - 160], [tl, tvw]);
        E([trr, len / 2 - 160], [trr, tvw]);
        E([-1250, tvw], [1250, tvw]);
        [-1150, 1150].forEach((uu) => E([uu, tvw], [uu, cv - 28], tw, true));
        [-330, 330].forEach((uu) => E([uu, tvw], [uu + 170, cv - 28], tw, true));
        [-560, 560].forEach((uu) => E([uu, tvw], [uu - 170, cv - 28], tw, true));
      }
    } else {
      const r0 = addRunway(0, 0, 0, len, wid, +1);
      furnishRunway(r0);
      const n = T.gates, pitch = T.pitch;
      const vc = -len * 0.08;
      const standU = TD + 18 + (ap.tier === 'ga' ? 12 : 36);
      for (let k = 0; k < n; k++) {
        const v = vc + (k - (n - 1) / 2) * pitch;
        G((ap.tier === 'ga' ? 'R' : 'G') + (k + 1), standU, v, 1, 0, ap.tier === 'domestic' ? 'M' : 'S');
      }
      const span = n * pitch;
      if (ap.tier === 'ga') {
        P({ u: TD + 38, v: vc, wu: 56, wv: span + 50, kind: 'apron' });
        B({ kind: 'fbo', u: TD + 90, v: vc, wu: 28, wv: 46, h: 8 });
        for (let i = 0; i < 4; i++) B({ kind: 'hangar', u: TD + 90, v: vc + 130 + i * 62, wu: 40, wv: 54, h: 12 });
        B({ kind: 'tower', u: TD + 90, v: vc - 70, r: 5, h: 26 });
        R([TD + 130, vc - 90], [TD + 130, vc + 340], 12);
        P({ u: TD + 160, v: vc - 10, wu: 50, wv: 80, kind: 'lot' });
      } else {
        const tu = standU + 18 + 24 + (ap.tier === 'domestic' ? 6 : 0);
        P({ u: TD + 52, v: vc, wu: 92 + (ap.tier === 'domestic' ? 26 : 0), wv: span + 70, kind: 'apron' });
        B({ kind: 'terminal', u: tu + 8, v: vc, wu: ap.tier === 'domestic' ? 52 : 36, wv: span + 40, h: ap.tier === 'domestic' ? 16 : 11, linear: true });
        B({ kind: 'tower', u: tu + 6, v: vc + span / 2 + 70, r: ap.tier === 'domestic' ? 9 : 6, h: ap.tier === 'domestic' ? 52 : 34 });
        const lotU = tu + 78;
        P({ u: lotU, v: vc, wu: 90, wv: span + 20, kind: 'lot' });
        R([tu + 130, vc - span / 2 - 30], [tu + 130, vc + span / 2 + 130], 16);
        R([tu + 130, vc - span / 2 - 30], [tu + 36, vc - span / 2 - 30], 14);
        if (ap.tier === 'domestic') B({ kind: 'garage', u: lotU + 70, v: vc, wu: 70, wv: 160, h: 22 });
        const hv = -len * 0.3;
        for (let i = 0; i < (ap.tier === 'domestic' ? 3 : 1); i++) B({ kind: 'hangar', u: TD + 100, v: hv - i * 90, wu: 70, wv: 62, h: 15 });
        P({ u: TD + 52, v: hv - 40, wu: 70, wv: 160, kind: 'apron' });
        B({ kind: 'fuel', u: TD + 100, v: len * 0.3, count: ap.tier === 'domestic' ? 3 : 2, r: 11, h: 12 });
      }
    }

    // ---- finalise runway objects used by the sim (spawn, minimap, city exclusion) ----
    plan.rwys.forEach((r) => {
      r.rot = rot + r.rotOff;
      r.x = r.u * cR + r.v * sR;
      r.z = -r.u * sR + r.v * cR;
    });
    const par = plan.rwys.filter((r) => r.rotOff === 0);
    plan.rwys.forEach((r) => {
      const nB = rwyNumber(r.rot), nA = ((nB + 17) % 36) + 1;
      let sB = '', sA = '';
      if (T.dual && r.rotOff === 0) { const left = r.u < 0; sB = left ? 'L' : 'R'; sA = left ? 'R' : 'L'; }
      r.numberB = pad2(nB) + sB; r.numberA = pad2(nA) + sA;
      r.id = r.numberA + '/' + r.numberB;
      r.name = 'Runway ' + r.numberA + ' / ' + r.numberB;
      r.length = r.len; r.width = r.wid;
    });
    ap.plan = plan;
    ap.runways = plan.rwys;
    ap.runLen = len;
    plan.grass = { u: (plan.b.u0 + plan.b.u1) / 2, v: (plan.b.v0 + plan.b.v1) / 2, wu: plan.b.u1 - plan.b.u0 + 120, wv: plan.b.v1 - plan.b.v0 + 120 };
    const cr = Math.hypot(Math.abs(plan.grass.u) + plan.grass.wu / 2, Math.abs(plan.grass.v) + plan.grass.wv / 2);
    ap.flatRadius = Math.ceil((cr + 80) / 50) * 50;
    return plan;
  }
  AIRPORTS.forEach(planAirport);

  const CITIES = [
    { name: 'Metro City',       x: 3700,  z: -1900, size: 1.35, downtown: 1.25 },
    { name: 'Alpha Heights',     x: -3400, z: 1300,  size: 1.0,  downtown: 1.0 },
    { name: 'Northaven',         x: -7400, z: 1700,  size: 1.15, downtown: 1.1 },
    { name: 'Bravo Junction',    x: -3900, z: 5800,  size: 0.95, downtown: 0.9 },
    { name: 'Port Selby',        x: 3500,  z: 6800,  size: 1.25, downtown: 1.1 },
    { name: 'Charlie Harbor',    x: 8400,  z: 2500,  size: 0.95, downtown: 0.95 },
    { name: 'Riverton',          x: -2300, z: -6800, size: 1.2,  downtown: 1.15 },
    { name: 'Delta Ridge',       x: -7600, z: -7700, size: 0.9,  downtown: 0.9 },
    { name: 'Mesa Verde',        x: 1800,  z: -6900, size: 1.1,  downtown: 1.0 },
    { name: 'Echo South',        x: 7700,  z: -6800, size: 0.9,  downtown: 0.85 },
    { name: 'Foxtrot Valley',    x: -2900, z: 8900,  size: 1.15, downtown: 1.05 },
    { name: 'Skyline North',     x: 2300,  z: 9300,  size: 0.9,  downtown: 0.9 },
    { name: 'East Ridge',        x: 6900,  z: -900,  size: 1.0,  downtown: 0.95 },

    { name: 'Titan Megacity',       x: 6800,  z: -11700, size: 2.45, downtown: 1.85, mega: true },
    { name: 'Titan Harbor',         x: 13300, z: -13300, size: 1.85, downtown: 1.45, mega: true },
    { name: 'Titan North Exchange', x: 10000, z: -5400,  size: 1.65, downtown: 1.35, mega: true },
    { name: 'Titan Eastworks',      x: 14000, z: -8000,  size: 1.35, downtown: 1.2 },

    { name: 'Atlas Metroplex',      x: -5800,  z: 12200, size: 2.75, downtown: 1.95, mega: true },
    { name: 'Atlas Bay City',       x: -13200, z: 5300,  size: 2.05, downtown: 1.55, mega: true },
    { name: 'Atlas Capital',        x: -13300, z: 13300, size: 1.9,  downtown: 1.55, mega: true },
    { name: 'Atlas Northgate',      x: -8700,  z: 14000, size: 1.55, downtown: 1.3 },
    { name: 'Atlas Logistics City', x: -14250, z: 8800,  size: 1.35, downtown: 1.15 },

    { name: 'Pine Creek',        x: -10150, z: -2500, size: 0.42, downtown: 0.55, village: true },
    { name: 'Lake Maris',        x: 10300,  z: 2350,  size: 0.48, downtown: 0.6,  village: true },
    { name: 'Copper Mill',       x: -2600,  z: 11750, size: 0.52, downtown: 0.62, village: true },
    { name: 'Windfall',          x: 2750,   z: 10800, size: 0.42, downtown: 0.55, village: true },
    { name: 'Silver Bend',       x: 12100,  z: 6800,  size: 0.46, downtown: 0.58, village: true },
    { name: 'Old Quarry',        x: -13200, z: -8400, size: 0.4,  downtown: 0.52, village: true },
    { name: 'Cedar Flats',       x: 7300,   z: -13200, size: 0.44, downtown: 0.55, village: true },
  ];

  // How big cities are: radius = 440 m x size x CITY_SCALE (it used to be x1, which left them as
  // tiny specks on 12-15 km islands). Raise / lower this one number to resize every city.
  const CITY_SCALE = 2.45; // Skybound Ultra Scenery: larger continuous urban regions
  CITIES.forEach(c => { c.R = 440 * (c.size || 1) * CITY_SCALE; });

  const FOREST_ZONES = [
    { name: 'North Crown Forest', x: -6600, z: -10100, r: 2450, density: 1.0 },
    { name: 'Emerald Basin',      x: 7200,  z: 9300,   r: 2300, density: 0.95 },
    { name: 'Highland Pines',     x: 1600,  z: -12300, r: 2600, density: 1.0 },
    { name: 'Atlas Greenbelt',    x: -11800,z: 5200,   r: 1850, density: 0.75 },
    { name: 'Titan Reserve',      x: 12100, z: -5600,  r: 1700, density: 0.72 },
  ];

  const PLAINS = [
    { x: -1200, z: 1300,  r: 900, blend: 420 },
    { x: 2450,  z: -4300, r: 850, blend: 380 },
    { x: 6200,  z: 800,   r: 780, blend: 360 },
    { x: -6200, z: -1300, r: 920, blend: 430 },
  ];

  // ================================================================
  // World layout — islands with open sea between them. An island is built from one or more
  // "groups" (an airport plus the cities / villages / forests / plains around it). Groups that
  // share the same `island` key are merged into ONE landmass, so e.g. Bravo Regional now sits on
  // the Atlas Intercontinental island together with its three towns. Nothing is removed; every
  // group is just moved (and spread out a little) onto its island.
  // After placing, cities are pushed apart so the much bigger cities never overlap each other or
  // an airport.
  // ================================================================
  const ISLAND_SCALE = 1.2;
  const ISLAND_DEFS = [
    { from: [500, -1500],    to: [0, 0],          airports: ['alpha'],   cities: ['Metro City', 'Alpha Heights', 'East Ridge'], forests: [], plains: [0, 1, 2, 3] },
    { from: [7800, 4575],    to: [31000, 12000],  airports: ['charlie'], cities: ['Charlie Harbor', 'Port Selby', 'Lake Maris', 'Silver Bend'], forests: [], plains: [] },
    { from: [-7750, -8875],  to: [-27000, -27000], airports: ['delta'],  cities: ['Delta Ridge', 'Riverton', 'Old Quarry'], forests: ['North Crown Forest'], plains: [] },
    { from: [3350, -9850],   to: [4000, -30000],  airports: ['echo'],    cities: ['Echo South', 'Mesa Verde', 'Cedar Flats'], forests: ['Highland Pines'], plains: [] },
    { from: [3300, 9325],    to: [2000, 29000],   airports: ['foxtrot'], cities: ['Foxtrot Valley', 'Skyline North', 'Copper Mill', 'Windfall'], forests: ['Emerald Basin'], plains: [] },
    { from: [10400, -8600],  to: [31000, -31000], airports: ['titan'],   cities: ['Titan Megacity', 'Titan Harbor', 'Titan North Exchange', 'Titan Eastworks'], forests: ['Titan Reserve'], plains: [] },
    // Atlas Intercontinental island = the Atlas group + the Bravo Regional group (shared `island` key).
    // To put Bravo somewhere else, change its `island` key / `to` position here.
    { island: 'atlas', from: [-10025, 8675], to: [-30000, 31000], airports: ['atlas'], cities: ['Atlas Metroplex', 'Atlas Bay City', 'Atlas Capital', 'Atlas Northgate', 'Atlas Logistics City'], forests: ['Atlas Greenbelt'], plains: [] },
    { island: 'atlas', from: [-7025, 1650],  to: [-21000, 27500], airports: ['bravo'],   cities: ['Northaven', 'Bravo Junction', 'Pine Creek'], forests: [], plains: [] },
  ];

  const WORLD_ISLANDS = [];
  (function buildIslands() {
    const used = new Set();

    // 1) map every group onto the world; groups with the same `island` key share one landmass
    const lands = new Map();
    ISLAND_DEFS.forEach((def, di) => {
      const key = def.island || ('island' + di);
      if (!lands.has(key)) lands.set(key, { aps: [], cities: [], forests: [], plains: [] });
      const L = lands.get(key);
      const mv = (o) => {
        o.x = def.to[0] + (o.x - def.from[0]) * ISLAND_SCALE;
        o.z = def.to[1] + (o.z - def.from[1]) * ISLAND_SCALE;
        used.add(o);
        return o;
      };
      AIRPORTS.filter(a => def.airports.includes(a.id)).forEach(a => L.aps.push(mv(a)));
      CITIES.filter(c => def.cities.includes(c.name)).forEach(c => L.cities.push(mv(c)));
      FOREST_ZONES.filter(f => def.forests.includes(f.name)).forEach(f => L.forests.push(mv(f)));
      def.plains.forEach(i => L.plains.push(mv(PLAINS[i])));
    });

    // 2) keep cities clear of each other and of airports (airports stay put, cities move)
    function relax(L) {
      const items = [];
      L.aps.forEach(a => items.push({ o: a, r: (a.flatRadius || 1000) + 260, fixed: true }));
      L.cities.forEach(c => items.push({ o: c, r: c.R * 1.3 + 120, fixed: false }));
      for (let it = 0; it < 200; it++) {
        let moved = false;
        for (let i = 0; i < items.length; i++) {
          for (let j = i + 1; j < items.length; j++) {
            const A = items[i], B = items[j];
            if (A.fixed && B.fixed) continue;
            let dx = B.o.x - A.o.x, dz = B.o.z - A.o.z, d = Math.hypot(dx, dz);
            const need = A.r + B.r;
            if (d >= need) continue;
            if (d < 1e-3) { dx = 1; dz = 0; d = 1; }
            const ux = dx / d, uz = dz / d, push = need - d + 0.5;
            if (A.fixed) { B.o.x += ux * push; B.o.z += uz * push; }
            else if (B.fixed) { A.o.x -= ux * push; A.o.z -= uz * push; }
            else { A.o.x -= ux * push / 2; A.o.z -= uz * push / 2; B.o.x += ux * push / 2; B.o.z += uz * push / 2; }
            moved = true;
          }
        }
        if (!moved) break;
      }
    }

    // 3) every landmass: nodes + minimum spanning tree link them into one island
    lands.forEach(L => {
      relax(L);
      const nodes = [];
      L.aps.forEach(a => nodes.push({ x: a.x, z: a.z, R: (a.flatRadius || 1000) * 1.1 + 3600 }));
      L.cities.forEach(c => nodes.push({ x: c.x, z: c.z, R: Math.max(4400, 2800 + 1800 * (c.size || 1), c.R * 1.35 + 2200) }));
      L.forests.forEach(f => nodes.push({ x: f.x, z: f.z, R: f.r + 2600 }));
      L.plains.forEach(p => nodes.push({ x: p.x, z: p.z, R: p.r + p.blend + 1600 }));
      const segs = [], inT = [0];
      while (inT.length < nodes.length) {
        let bi = -1, bj = -1, bd = Infinity;
        inT.forEach(i => nodes.forEach((n, j) => {
          if (inT.includes(j)) return;
          const d = Math.hypot(nodes[i].x - n.x, nodes[i].z - n.z);
          if (d < bd) { bd = d; bi = i; bj = j; }
        }));
        inT.push(bj);
        const A = nodes[bi], B = nodes[bj];
        segs.push({ ax: A.x, az: A.z, dx: B.x - A.x, dz: B.z - A.z, len2: Math.max(1, (B.x - A.x) ** 2 + (B.z - A.z) ** 2), Ra: A.R, Rb: B.R });
      }
      const isl = { nodes, segs, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
      nodes.forEach(n => {
        isl.x0 = Math.min(isl.x0, n.x - n.R * 1.4); isl.x1 = Math.max(isl.x1, n.x + n.R * 1.4);
        isl.z0 = Math.min(isl.z0, n.z - n.R * 1.4); isl.z1 = Math.max(isl.z1, n.z + n.R * 1.4);
      });
      isl.area = (isl.x1 - isl.x0) * (isl.z1 - isl.z0);
      isl.label = (L.aps[0] && (L.aps[0].name || L.aps[0].field)) || (L.cities[0] && L.cities[0].name) || ('Island ' + (WORLD_ISLANDS.length + 1));
      WORLD_ISLANDS.push(isl);
    });
    // safety: anything not claimed by an island keeps its old spot
    if (used.size !== AIRPORTS.length + CITIES.length + FOREST_ZONES.length + PLAINS.length) console.warn('Island layout: some map objects were not assigned to an island');
  })();

  // Island "land score": 1 on the spine of an island, 0 at its nominal edge, < -1 in open ocean.
  function islandT(x, z) {
    let best = -9;
    for (let k = 0; k < WORLD_ISLANDS.length; k++) {
      const isl = WORLD_ISLANDS[k];
      if (x < isl.x0 || x > isl.x1 || z < isl.z0 || z > isl.z1) continue;
      const nodes = isl.nodes, segs = isl.segs;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i], dx = x - n.x, dz = z - n.z;
        const v = 1 - Math.sqrt(dx * dx + dz * dz) / n.R;
        if (v > best) best = v;
      }
      for (let i = 0; i < segs.length; i++) {
        const sg = segs[i];
        let u = ((x - sg.ax) * sg.dx + (z - sg.az) * sg.dz) / sg.len2;
        u = u < 0 ? 0 : (u > 1 ? 1 : u);
        const px = sg.ax + sg.dx * u - x, pz = sg.az + sg.dz * u - z;
        const R = (sg.Ra + (sg.Rb - sg.Ra) * u) * 0.92;
        const v = 1 - Math.sqrt(px * px + pz * pz) / R;
        if (v > best) best = v;
      }
    }
    return best;
  }
  function coastNoise(x, z) {
    return 0.11 * Math.sin(x * 0.00042 + z * 0.00029 + 1.3) + 0.08 * Math.sin(z * 0.00061 - x * 0.00047 + 0.6) +
           0.05 * Math.sin((x + z) * 0.0011 + 2.2) + 0.035 * Math.sin(x * 0.0021 - z * 0.0017);
  }
  function seaFloor(x, z) {
    return -46 + 14 * Math.sin(x * 0.00041 + 0.7) * Math.cos(z * 0.00047) - 6 * Math.sin((x - z) * 0.0009);
  }
  // Some stretches of coast are low, sandy beaches; others rise sharply into rocky headlands.
  // This slowly varying field makes the high coasts appear in broken, natural-looking sections.
  function cliffCoastFactor(x, z) {
    const v = 0.50 + 0.27 * Math.sin(x * 0.00019 + z * 0.00013 + 0.8)
                    + 0.20 * Math.cos(z * 0.00023 - x * 0.00014 + 1.9)
                    + 0.13 * Math.sin((x + z) * 0.00031 + 0.4);
    return sstep(0.49, 0.82, v);
  }
  const DEEP_CUT = -24; // terrain below this is hidden under open ocean and not rendered
  function sstep(a, b, v) { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }

  // Unified list used only for terrain shaping (height lerp toward PLATEAU)
  const FLAT_ZONES = [];
  AIRPORTS.forEach(a => FLAT_ZONES.push({ x: a.x, z: a.z, r: a.flatRadius || 620, blend: Math.max(320, (a.flatRadius || 620) * 0.35), type: 'airport' }));
  CITIES.forEach(c => FLAT_ZONES.push({ x: c.x, z: c.z, r: c.R * 1.08, blend: 1800, type: 'city' }));
  PLAINS.forEach(p => FLAT_ZONES.push({ x: p.x, z: p.z, r: p.r, blend: p.blend, type: 'plains' }));

  function terrainHeightAt(x, z) {
    const tI = islandT(x, z);
    const floor = seaFloor(x, z);
    if (tI < -1) return floor;                 // open ocean
    const t = tI + coastNoise(x, z);
    if (t < 0) return floor;
    // Flat zones (airports / cities / plains) + how far we are from the nearest one
    let f = 0, near = 9;
    for (let i = 0; i < FLAT_ZONES.length; i++) {
      const zn = FLAT_ZONES[i];
      const d = Math.hypot(x - zn.x, z - zn.z);
      let zf = 0;
      if (d < zn.r) zf = 1; else if (d < zn.r + zn.blend) zf = 1 - (d - zn.r) / zn.blend;
      if (zf > f) f = zf;
      const q = (d - zn.r) / (zn.r * 2 + 2000);
      if (q < near) near = q;
    }
    // Inland relief: no pits (lowlands stay dry) and gentler ground around airports & cities
    let raw = noise2D(x, z);
    if (raw < 24) raw = 24 + 0.05 * (raw - 24);
    const relief = 0.12 + 0.88 * sstep(0, 1, near);
    raw = PLATEAU + (raw - PLATEAU) * relief;
    const shore = 5 + 2.5 * Math.sin(x * 0.0031 + z * 0.0027);   // low beach / coastal plain
    const cliff = cliffCoastFactor(x, z);
    const inlandRamp = cliff > 0.48 ? sstep(0.045, 0.34, t) : sstep(0.28, 0.95, t);
    let land = shore + (raw - shore) * inlandRamp;   // beaches and steep high-coast sections
    if (cliff > 0.48 && t > 0.06 && t < 0.30) land += 9 * cliff * sstep(0.06, 0.30, t);
    const shelfBlend = cliff > 0.48 ? sstep(0.0, 0.13, t) : sstep(0.0, 0.3, t);
    const base = floor + (land - floor) * shelfBlend; // cliff coasts have a narrower, steeper shelf
    const softened = f > 0 ? THREE.MathUtils.smoothstep(f, 0, 1) : 0;
    return THREE.MathUtils.lerp(base, PLATEAU, softened);
  }

  // "Hard" (buildable) factor — airports & cities only, tight radius, used to keep
  // trees off runways/streets. Plains are excluded so they can still grow trees.
  function hardZoneFactor(x, z) {
    let f = 0;
    for (let i = 0; i < FLAT_ZONES.length; i++) {
      const zn = FLAT_ZONES[i];
      if (zn.type === 'plains') continue;
      const zf = flattenFactor(x, z, zn.x, zn.z, zn.r, 25);
      if (zf > f) f = zf;
    }
    return f;
  }
  function plainsFactor(x, z) {
    let f = 0;
    for (let i = 0; i < FLAT_ZONES.length; i++) {
      const zn = FLAT_ZONES[i];
      if (zn.type !== 'plains') continue;
      const zf = flattenFactor(x, z, zn.x, zn.z, zn.r, zn.blend);
      if (zf > f) f = zf;
    }
    return f;
  }

  // Region overlays give the islands a believable climate mosaic instead of one repeated green.
  // Coordinates are world-space, so they follow the island layout and stay fixed between flights.
  const DESERT_ZONES = [
    { x: 5100, z: -29200, rx: 4700, rz: 3500, rot: -0.34 },  // Echo / Mesa Verde interior
    { x: -31100, z: -25000, rx: 2700, rz: 3300, rot: 0.28 }, // Delta's dry uplands
    { x: 33900, z: 15000, rx: 3300, rz: 2100, rot: -0.48 },  // Charlie's warm leeward coast
  ];
  const SWAMP_ZONES = [
    { x: 32600, z: 8250, rx: 2550, rz: 1600, rot: 0.30 },
    { x: -24500, z: 28600, rx: 2900, rz: 1750, rot: -0.42 },
    { x: 1300, z: 27000, rx: 2200, rz: 1450, rot: 0.18 },
    { x: -950, z: -800, rx: 1250, rz: 900, rot: -0.50 },
  ];
  function ellipseZoneFactor(x, z, zone) {
    const dx = x - zone.x, dz = z - zone.z, c = Math.cos(zone.rot || 0), sn = Math.sin(zone.rot || 0);
    const u = (dx * c - dz * sn) / zone.rx, v = (dx * sn + dz * c) / zone.rz;
    const d = Math.sqrt(u * u + v * v);
    const edge = d + 0.055 * Math.sin(x * 0.0023 + z * 0.0017) + 0.035 * Math.cos(z * 0.0031 - x * 0.0019);
    return 1 - sstep(0.78, 1.12, edge);
  }
  function desertFactorAt(x, z) {
    let f = 0;
    for (const q of DESERT_ZONES) f = Math.max(f, ellipseZoneFactor(x, z, q));
    return f;
  }
  function swampFactorAt(x, z) {
    let f = 0;
    for (const q of SWAMP_ZONES) f = Math.max(f, ellipseZoneFactor(x, z, q));
    return f;
  }
  const SCENIC_RIVERS = [
    [[-7200, 6900], [-5900, 4800], [-3500, 3500], [-1900, 900], [900, -1200], [3500, -4000], [6400, -6100]],
    [[-31900, -33300], [-30300, -30900], [-29100, -28700], [-26900, -26400], [-24900, -23800]],
    [[1900, -35000], [2500, -32600], [4200, -30300], [5600, -28100], [8100, -25800]],
    [[-5200, 34300], [-3600, 32100], [-1800, 29900], [1000, 28200], [3600, 25100]],
    [[27000, 17300], [28600, 15400], [30400, 13600], [32100, 12200], [34200, 10000], [35700, 7700]],
    [[26300, -36200], [27900, -34100], [29600, -32400], [31900, -30700], [33800, -28500]],
    [[-33500, 35500], [-31700, 33700], [-30000, 31900], [-27800, 30300], [-25600, 28800], [-22500, 27400]],
  ];

  // Procedural tiled grain texture — breaks up the flat vertex-color shading
  // with a subtle mottled grass/dirt speckle, repeated finely across the terrain.
 function makeGroundGrainTexture() {

    const size = 512;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;

    const ctx = canvas.getContext("2d");

    // Base vegetation
    ctx.fillStyle = "#5f8743";
    ctx.fillRect(0, 0, size, size);

    // Large farmland patches
    for (let i = 0; i < 4500; i++) {

        const x = Math.random() * size;
        const y = Math.random() * size;
        const r = 12 + Math.random() * 45;

        const colors = [
            "rgba(94,128,62,0.18)",
            "rgba(133,118,73,0.16)",
            "rgba(76,110,52,0.18)",
            "rgba(158,149,114,0.14)"
        ];

        ctx.fillStyle = colors[Math.floor(Math.random() * colors.length)];

        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    }

    // Medium details
    for (let i = 0; i < 18000; i++) {

        const shade = 70 + Math.random() * 80;

        ctx.fillStyle = `rgba(${shade},${shade},${shade},0.06)`;

        const s = Math.random() * 4 + 1;

        ctx.fillRect(
            Math.random() * size,
            Math.random() * size,
            s,
            s
        );
    }

    // Fine grain
    for (let i = 0; i < 70000; i++) {

        ctx.fillStyle = Math.random() > 0.5
            ? "rgba(255,255,255,0.02)"
            : "rgba(0,0,0,0.03)";

        ctx.fillRect(
            Math.random() * size,
            Math.random() * size,
            1,
            1
        );
    }

    const tex = new THREE.CanvasTexture(canvas);

    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;

    tex.repeat.set(
        TERRAIN_SIZE / 18,
        TERRAIN_SIZE / 18
    );

    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    return tex;
}

  function skyboundMakeTerrainTextureTiles(sourceCanvas, grid, gutter) {
    const size = sourceCanvas.width;
    if (sourceCanvas.height !== size || size % grid !== 0) throw new Error('Skybound terrain tile source must be a square canvas divisible by the tile grid.');
    const core = size / grid, span = core + gutter * 2, tiles = [];
    const aniso = Math.min(Q.anisotropy || 4, renderer.capabilities.getMaxAnisotropy());
    for (let ty = 0; ty < grid; ty++) {
      for (let tx = 0; tx < grid; tx++) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = core;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        // Neighbour pixels are included around all interior edges; each tile shares its borders with the same source pixels.
        ctx.drawImage(sourceCanvas, tx * core - gutter, ty * core - gutter, span, span, 0, 0, core, core);
        const texture = new THREE.CanvasTexture(canvas);
        texture.wrapS = THREE.ClampToEdgeWrapping;
        texture.wrapT = THREE.ClampToEdgeWrapping;
        texture.flipY = false;
        texture.anisotropy = aniso;
        texture.generateMipmaps = true;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.needsUpdate = true;
        tiles.push({ tx, ty, texture, core, gutter, span });
      }
    }
    tiles.grid = grid; tiles.core = core; tiles.gutter = gutter;
    return tiles;
  }

function makeSatelliteGroundTexture() {
    // One fixed, world-aligned texture. Base albedo is sampled from the actual procedural
    // height/biome model; roads, rivers, fields, cities and wetland details are painted on top.
    const size = Q.terrainTextureSize || 4096;
    const detailScale = Q.terrainDetail || 1;
    // Reuse the already-computed terrain vertex grid as the base raster. This avoids a second
    // expensive million-point height pass during startup while keeping colour perfectly aligned.
    const sampleSize = TERRAIN_SEG + 1;
    const base = document.createElement('canvas');
    base.width = base.height = sampleSize;
    const bctx = base.getContext('2d', { alpha: true });
    const img = bctx.createImageData(sampleSize, sampleSize);
    const maskImg = bctx.createImageData(sampleSize, sampleSize);
    const heights = new Float32Array(sampleSize * sampleSize);
    const landMask = new Uint8Array(sampleSize * sampleSize);
    let seed = 730201;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

    // Rasterize the full map once. This makes the texture seamless across tiles and matches
    // every island's real coastline, elevation and locally defined biome.
    for (let py = 0; py < sampleSize; py++) {
      // PlaneGeometry's rows run from south to north after rotateX(-PI/2),
      // whereas canvas rows run from top/north to bottom/south.
      const geomRow = TERRAIN_SEG - py;
      for (let px = 0; px < sampleSize; px++) {
        const i = py * sampleSize + px;
        const vi = geomRow * sampleSize + px;
        const wx = posAttr.getX(vi), wz = posAttr.getZ(vi);
        const h = posAttr.getY(vi);
        heights[i] = h;
        const land = h > DEEP_CUT ? 255 : 0;
        landMask[i] = land;
        const c = biomeColorAt(wx, wz, h);
        // Sub-pixel satellite mottling at the base scale; deterministic so the map won't reshuffle.
        const grain = 0.925 + 0.10 * rand() + 0.025 * Math.sin(wx * 0.009 + wz * 0.006) * Math.cos(wz * 0.011 - wx * 0.004);
        const o = i * 4;
        img.data[o] = Math.max(0, Math.min(255, Math.round(c.r * 255 * grain)));
        img.data[o + 1] = Math.max(0, Math.min(255, Math.round(c.g * 255 * grain)));
        img.data[o + 2] = Math.max(0, Math.min(255, Math.round(c.b * 255 * grain)));
        img.data[o + 3] = 255;
        maskImg.data[o] = maskImg.data[o + 1] = maskImg.data[o + 2] = 255;
        maskImg.data[o + 3] = land;
      }
    }
    // Add directional hill shading from neighbouring elevation samples. The actual 3D mesh
    // still supplies lighting; this subtle satellite relief gives the map readable ridgelines.
    for (let py = 1; py < sampleSize - 1; py++) {
      for (let px = 1; px < sampleSize - 1; px++) {
        const i = py * sampleSize + px;
        if (!landMask[i]) continue;
        const dx = heights[i - 1] - heights[i + 1];
        const dz = heights[i - sampleSize] - heights[i + sampleSize];
        const slope = Math.sqrt(dx * dx + dz * dz);
        // Directional relief plus a restrained rocky-face tone makes ridges and headlands
        // read clearly from altitude while keeping the satellite colours natural.
        const shade = Math.max(0.66, Math.min(1.21, 0.975 + dx * 0.00148 + dz * 0.00118));
        const rockyFace = sstep(34, 155, slope) * sstep(82, 205, heights[i]) * 0.075;
        const o = i * 4;
        img.data[o] = Math.min(255, img.data[o] * shade * (1 - rockyFace * 0.10));
        img.data[o + 1] = Math.min(255, img.data[o + 1] * shade * (1 - rockyFace * 0.035));
        img.data[o + 2] = Math.min(255, img.data[o + 2] * shade * (1 + rockyFace * 0.025));
      }
    }
    bctx.putImageData(img, 0, 0);

    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(base, 0, 0, size, size);

    // All overlays use the exact same world-to-texture transform.
    const wp = (x, z) => ({ x: (x / TERRAIN_SIZE + 0.5) * size, y: (0.5 - z / TERRAIN_SIZE) * size });
    const detail = document.createElement('canvas');
    detail.width = detail.height = size;
    const d = detail.getContext('2d');
    d.lineCap = 'round'; d.lineJoin = 'round';

    // Fine-scale satellite surface texture: scrub, tree canopy clusters, dry soil, and tiny clearings.
    for (let i = 0; i < Math.round(100000 * detailScale); i++) {
      const x = rand() * size, y = rand() * size;
      const r = 0.35 + rand() * 2.6;
      const pick = rand();
      d.fillStyle = pick < 0.32 ? `rgba(24,58,31,${0.05 + rand() * 0.09})`
        : pick < 0.56 ? `rgba(183,157,94,${0.035 + rand() * 0.07})`
        : pick < 0.80 ? `rgba(216,218,178,${0.025 + rand() * 0.06})`
        : `rgba(42,70,37,${0.04 + rand() * 0.07})`;
      d.beginPath(); d.ellipse(x, y, r * (1.2 + rand() * 2.1), r, rand() * Math.PI, 0, Math.PI * 2); d.fill();
    }
    // Natural scrub/forest mosaics inside the named reserves: irregular canopy blotches rather than circles.
    FOREST_ZONES.forEach((zone, zi) => {
      const center = wp(zone.x, zone.z), rx = zone.r / TERRAIN_SIZE * size;
      d.save(); d.translate(center.x, center.y); d.rotate((zi * 0.77) - 0.4);
      for (let i = 0; i < Math.round(1450 * detailScale); i++) {
        const a = rand() * Math.PI * 2, rr = Math.sqrt(rand());
        const x = Math.cos(a) * rx * rr, y = Math.sin(a) * rx * rr * (0.72 + 0.15 * Math.sin(zi));
        const r = 0.55 + rand() * 2.9;
        d.fillStyle = rand() > 0.5 ? 'rgba(20,63,32,0.16)' : 'rgba(66,113,52,0.13)';
        d.beginPath(); d.ellipse(x, y, r * 1.8, r, rand() * 3, 0, Math.PI * 2); d.fill();
      }
      d.restore();
    });

    // Agricultural land: rotated patchwork fields with faint furrows and hedgerows.
    PLAINS.forEach((zone, zi) => {
      const c = wp(zone.x, zone.z), rx = zone.r / TERRAIN_SIZE * size, ry = rx * (0.67 + zi * 0.04);
      d.save(); d.translate(c.x, c.y); d.rotate(zi * 0.73 - 0.5);
      d.beginPath(); d.ellipse(0, 0, rx * 1.48, ry * 1.48, 0, 0, Math.PI * 2); d.clip();
      for (let k = -30; k <= 30; k++) {
        const yy = k * 2.25;
        d.fillStyle = ((k + zi) % 3 === 0) ? 'rgba(174,164,91,0.32)' : 'rgba(118,145,65,0.27)';
        d.fillRect(-rx * 1.7, yy, rx * 3.4, 1.3 + (k % 4 === 0 ? 0.5 : 0));
      }
      d.strokeStyle = 'rgba(91,99,56,0.30)'; d.lineWidth = 0.65;
      for (let x = -rx * 1.5; x <= rx * 1.5; x += 4.5) { d.beginPath(); d.moveTo(x, -ry * 1.6); d.lineTo(x + 1.8, ry * 1.6); d.stroke(); }
      d.restore();
    });

    // Deserts: ochre dune streaks, dry washes and rockier margins.
    DESERT_ZONES.forEach((zone, zi) => {
      const c = wp(zone.x, zone.z), rx = zone.rx / TERRAIN_SIZE * size, ry = zone.rz / TERRAIN_SIZE * size;
      d.save(); d.translate(c.x, c.y); d.rotate(zone.rot || 0);
      d.beginPath(); d.ellipse(0, 0, rx * 1.16, ry * 1.16, 0, 0, Math.PI * 2); d.clip();
      for (let k = -24; k <= 24; k++) {
        const yy = k * 2.8;
        d.strokeStyle = (k + zi) % 4 === 0 ? 'rgba(118,92,53,0.30)' : 'rgba(238,211,148,0.25)';
        d.lineWidth = 0.55 + (k % 3 === 0 ? 0.25 : 0);
        d.beginPath(); d.moveTo(-rx * 1.5, yy);
        d.bezierCurveTo(-rx * 0.55, yy - 3.2 * Math.sin(k), rx * 0.35, yy + 2.8 * Math.cos(k * 0.7), rx * 1.5, yy + 1.6 * Math.sin(k * 0.8)); d.stroke();
      }
      for (let i = 0; i < 130; i++) {
        d.fillStyle = 'rgba(119,93,54,0.11)';
        d.beginPath(); d.ellipse((rand() - .5) * rx * 2, (rand() - .5) * ry * 2, 1 + rand() * 3, 0.5 + rand() * 1.8, rand() * 1.5, 0, Math.PI * 2); d.fill();
      }
      d.restore();
    });

    // Swamps: mottled dark olive marsh, peat islands, shallow pools and braided wet channels.
    SWAMP_ZONES.forEach((zone, zi) => {
      const c = wp(zone.x, zone.z), rx = zone.rx / TERRAIN_SIZE * size, ry = zone.rz / TERRAIN_SIZE * size;
      d.save(); d.translate(c.x, c.y); d.rotate(zone.rot || 0);
      d.beginPath(); d.ellipse(0, 0, rx * 1.15, ry * 1.15, 0, 0, Math.PI * 2); d.clip();
      d.fillStyle = 'rgba(38,70,48,0.22)'; d.fillRect(-rx * 1.3, -ry * 1.3, rx * 2.6, ry * 2.6);
      for (let i = 0; i < 150; i++) {
        const x = (rand() - .5) * rx * 2, y = (rand() - .5) * ry * 2;
        d.fillStyle = rand() > 0.45 ? 'rgba(24,61,44,0.24)' : 'rgba(105,119,64,0.19)';
        d.beginPath(); d.ellipse(x, y, 0.7 + rand() * 3.2, 0.5 + rand() * 1.5, rand() * 2, 0, Math.PI * 2); d.fill();
      }
      for (let i = 0; i < 9; i++) {
        const x = (rand() - .5) * rx * 1.6, y = (rand() - .5) * ry * 1.5;
        d.fillStyle = 'rgba(54,111,132,0.65)'; d.strokeStyle = 'rgba(174,190,153,0.5)'; d.lineWidth = 0.55;
        d.beginPath(); d.ellipse(x, y, 1.2 + rand() * 2.5, 0.7 + rand() * 1.4, rand() * 2, 0, Math.PI * 2); d.fill(); d.stroke();
      }
      d.restore();
    });

    // Roads use a restrained dual-stroke palette to read as real roads at flight altitude.
    function strokeWorldPath(points, edge, core, edgeW = 1.15, coreW = 0.48) {
      const pts = points.map(p => wp(p[0], p[1]));
      const trace = () => {
        d.beginPath(); d.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length - 1; i++) {
          const mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2;
          d.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
        }
        const last = pts[pts.length - 1]; d.lineTo(last.x, last.y);
      };
      d.strokeStyle = edge; d.lineWidth = edgeW; trace(); d.stroke();
      d.strokeStyle = core; d.lineWidth = coreW; trace(); d.stroke();
    }
    const settlements = AIRPORTS.map(a => ({ x: a.x, z: a.z, airport: true, name: a.name }))
      .concat(CITIES.map(c => ({ x: c.x, z: c.z, name: c.name })));
    const roads = new Set();
    settlements.forEach((a, i) => {
      let nearest = -1, bd = Infinity;
      settlements.forEach((b, j) => {
        if (i === j) return;
        const dd = Math.hypot(a.x - b.x, a.z - b.z);
        if (dd < bd) { bd = dd; nearest = j; }
      });
      if (nearest >= 0 && bd < 15500) {
        const key = [Math.min(i, nearest), Math.max(i, nearest)].join(':');
        if (!roads.has(key)) {
          roads.add(key);
          const b = settlements[nearest], dx = b.x - a.x, dz = b.z - a.z;
          const bend = (i % 2 ? 1 : -1) * Math.min(1500, bd * 0.08);
          strokeWorldPath([[a.x, a.z], [a.x + dx * 0.34 - dz / (bd || 1) * bend, a.z + dz * 0.34 + dx / (bd || 1) * bend], [a.x + dx * 0.70 - dz / (bd || 1) * bend * 0.6, a.z + dz * 0.70 + dx / (bd || 1) * bend * 0.6], [b.x, b.z]], 'rgba(61,68,57,0.42)', 'rgba(214,203,164,0.74)', a.airport || b.airport ? 1.35 : 0.95, 0.45);
        }
      }
    });

    // City footprints: irregular urban edges, ring roads, street grids, blocks and industrial yards.
    CITIES.forEach((city, ci) => {
      const c = wp(city.x, city.z), r = Math.max(7, city.R / TERRAIN_SIZE * size);
      const rot = ((ci * 37) % 95) * Math.PI / 180;
      d.save(); d.translate(c.x, c.y); d.rotate(rot);
      d.beginPath();
      for (let k = 0; k <= 64; k++) {
        const a = k / 64 * Math.PI * 2;
        const wobble = 1 + 0.08 * Math.sin(a * 5 + ci) + 0.045 * Math.cos(a * 9 - ci * 0.7);
        const x = Math.cos(a) * r * wobble, y = Math.sin(a) * r * wobble * 0.85;
        if (k === 0) d.moveTo(x, y); else d.lineTo(x, y);
      }
      d.closePath();
      // A translucent urban land-use wash feathers into the true biome colours instead of painting a grey disk.
      const urbanFade = d.createRadialGradient(0, 0, r * 0.06, 0, 0, r * 1.08);
      urbanFade.addColorStop(0, city.mega ? 'rgba(126,116,95,0.32)' : city.village ? 'rgba(117,133,88,0.22)' : 'rgba(118,123,97,0.27)');
      urbanFade.addColorStop(0.62, city.mega ? 'rgba(123,119,99,0.25)' : 'rgba(119,128,94,0.19)');
      urbanFade.addColorStop(0.88, 'rgba(106,126,83,0.11)');
      urbanFade.addColorStop(1, 'rgba(89,119,75,0)');
      d.fillStyle = urbanFade; d.fill();
      d.save(); d.clip();
      const gap = city.mega ? 3.7 : city.village ? 6.0 : 4.8;
      d.strokeStyle = 'rgba(65,70,66,0.74)'; d.lineWidth = city.mega ? 1.05 : 0.75;
      for (let x = -r; x <= r; x += gap) { d.beginPath(); d.moveTo(x, -r); d.lineTo(x + 0.8, r); d.stroke(); }
      for (let y = -r; y <= r; y += gap) { d.beginPath(); d.moveTo(-r, y); d.lineTo(r, y + 0.6); d.stroke(); }
      // Block roofs and yards, irregularly spaced so the grid isn't mechanically perfect.
      for (let y = -r; y < r; y += gap) for (let x = -r; x < r; x += gap) {
        if (rand() < (city.mega ? 0.14 : 0.23)) continue;
        d.fillStyle = rand() > 0.55 ? 'rgba(218,215,197,0.50)' : 'rgba(127,131,122,0.50)';
        d.fillRect(x + 0.75, y + 0.65, Math.max(0.55, gap * (0.38 + rand() * 0.35)), Math.max(0.45, gap * (0.32 + rand() * 0.32)));
      }
      d.restore();
      // Sparse outer-neighbourhood marks break the city edge into a gradual suburban fringe.
      for (let i = 0; i < Math.max(40, Math.round(r * 1.7)); i++) {
        const a = rand() * Math.PI * 2;
        const rr = r * (0.84 + rand() * 0.40);
        const ex = Math.cos(a) * rr, ey = Math.sin(a) * rr * 0.85;
        const fall = Math.max(0, 1 - Math.abs(rr / r - 0.98) / 0.36);
        d.fillStyle = rand() > 0.55 ? 'rgba(205,196,151,' + (0.045 * fall) + ')' : 'rgba(82,112,64,' + (0.055 * fall) + ')';
        const w = 0.28 + rand() * 0.65;
        d.fillRect(ex, ey, w, w * (0.55 + rand() * 0.6));
      }
      d.strokeStyle = 'rgba(207,195,160,0.22)'; d.lineWidth = 0.55;
      d.beginPath(); d.ellipse(0, 0, r * 1.02, r * 0.86, 0, 0, Math.PI * 2); d.stroke();
      d.restore();
    });

    // A few clearly legible water systems for every major island. These become part of the terrain
    // albedo, so riverbanks flow continuously through hills and are visible from cockpit/chase views.
    SCENIC_RIVERS.forEach((pts, i) => {
      strokeWorldPath(pts, 'rgba(80,117,109,0.72)', 'rgba(49,122,151,0.92)', i === 0 ? 2.1 : 1.8, i === 0 ? 1.1 : 0.9);
      strokeWorldPath(pts.map((p, j) => [p[0] + Math.sin(j * 1.7 + i) * 95, p[1] + Math.cos(j * 1.2 + i) * 95]), 'rgba(188,198,164,0.38)', 'rgba(81,147,158,0.30)', 0.9, 0.45);
    });

    // Lakes, coastal lagoons and marsh pools.
    const lakes = [
      { x: 33150, z: 10300, rx: 520, rz: 310, rot: -0.35 },
      { x: -23800, z: 29100, rx: 440, rz: 290, rot: 0.55 },
      { x: 1650, z: 27100, rx: 390, rz: 240, rot: -0.25 },
      { x: -900, z: -620, rx: 250, rz: 180, rot: 0.3 },
    ];
    lakes.forEach((lake, i) => {
      const c = wp(lake.x, lake.z), rx = lake.rx / TERRAIN_SIZE * size, ry = lake.rz / TERRAIN_SIZE * size;
      d.save(); d.translate(c.x, c.y); d.rotate(lake.rot);
      d.fillStyle = 'rgba(54,109,133,0.86)'; d.strokeStyle = 'rgba(187,190,157,0.78)'; d.lineWidth = 0.8;
      d.beginPath(); d.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); d.fill(); d.stroke();
      d.fillStyle = 'rgba(100,153,159,0.30)'; d.beginPath(); d.ellipse(-rx * 0.1, -ry * 0.1, rx * 0.54, ry * 0.40, 0, 0, Math.PI * 2); d.fill();
      d.restore();
    });

    // Beach sand bars, surf-side shallows and rocky cliff hatching are already aligned to the sampled
    // shoreline/elevation. These fine strokes add the visible grain that broad vertex colours cannot.
    for (let i = 0; i < 1400; i++) {
      const x = rand() * size, y = rand() * size;
      d.strokeStyle = rand() > 0.5 ? 'rgba(230,215,165,0.16)' : 'rgba(51,75,65,0.16)';
      d.lineWidth = 0.35 + rand() * 0.55;
      d.beginPath(); d.moveTo(x, y); d.lineTo(x + 0.7 + rand() * 3.8, y + (rand() - 0.5) * 0.9); d.stroke();
    }

    // Strict land mask keeps all detail overlays off open water and makes the shore transition clean.
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = maskCanvas.height = sampleSize;
    maskCanvas.getContext('2d').putImageData(maskImg, 0, 0);
    d.globalCompositeOperation = 'destination-in';
    d.drawImage(maskCanvas, 0, 0, size, size);
    ctx.drawImage(detail, 0, 0);

    // Split the same 4096×4096 world-aligned master map into 64 chunks. Each tile is cropped with a shared pixel gutter to keep mipmaps and filtering seam-safe.
    const tileTextures = skyboundMakeTerrainTextureTiles(canvas, 8, 2);
    // Release large temporary canvases after their chunk textures have been copied.
    canvas.width = canvas.height = 1;
    detail.width = detail.height = 1;
    base.width = base.height = 1;
    maskCanvas.width = maskCanvas.height = 1;
    return tileTextures;
  }

  // Build terrain mesh from the (now land-safe) height function
  const terrainGeo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEG, TERRAIN_SEG);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    posAttr.setY(i, terrainHeightAt(x, z));
  }
  {
    // Open-ocean quads sit far below the water plane - drop them (big saving on a bigger map)
    const idx = terrainGeo.index.array, keep = [];
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i], b = idx[i + 1], c = idx[i + 2];
      if (posAttr.getY(a) > DEEP_CUT || posAttr.getY(b) > DEEP_CUT || posAttr.getY(c) > DEEP_CUT) keep.push(a, b, c);
    }
    terrainGeo.setIndex(keep);
  }
  const terrainIdxFull = terrainGeo.index;   // full-resolution index (ocean already cut away)
  terrainGeo.computeVertexNormals();

  // Biome palette
  const sandColor = new THREE.Color(0xd9c48f);
  const wetSandColor = new THREE.Color(0x9f9b7a);
  const dirtColor = new THREE.Color(0x9c8563);
  const grassColor = new THREE.Color(0x6aa84f);
  const plainsColor = new THREE.Color(0x9cb84a);
  const forestColor = new THREE.Color(0x2f6b3a);
  const rockColor = new THREE.Color(0x8a8378);
  const snowColor = new THREE.Color(0xf3f4f2);

  function biomeColorAt(x, z, h) {
    const regional =
      Math.sin(x * 0.0009 + 1.7) * 0.45 +
      Math.cos(z * 0.0011 - 0.3) * 0.35 +
      Math.sin((x + z) * 0.00048) * 0.4;
    const fieldNoise = Math.sin(x * 0.006) * Math.cos(z * 0.005);
    const cropBands = Math.sin(x * 0.011 + Math.sin(z * 0.002) * 2.4);

    if (h < WATER_LEVEL + 8) {
      const t = THREE.MathUtils.clamp((h - WATER_LEVEL) / 8, 0, 1);
      const beach = sandColor.clone().lerp(grassColor, t * 0.24);
      // Darker damp sand hugs the waterline, then grades into the pale dry beach.
      const wetEdge = 1 - sstep(WATER_LEVEL + 0.8, WATER_LEVEL + 5.5, h);
      beach.lerp(wetSandColor, wetEdge * 0.19);
      beach.offsetHSL(Math.sin(x * 0.003 + z * 0.002) * 0.004, 0, Math.sin(z * 0.004 - x * 0.002) * 0.018);
      // Rocky headlands get a thin, darker shoreline instead of an endless pale beach.
      if (cliffCoastFactor(x, z) > 0.52 && islandT(x, z) > -0.08 && h > WATER_LEVEL + 2)
        beach.lerp(rockColor, 0.20 * cliffCoastFactor(x, z));
      return beach;
    }

    const desert = desertFactorAt(x, z);
    const swamp = swampFactorAt(x, z);
    const forest = forestZoneFactor(x, z);
    if (desert > 0.12) {
      const dune = Math.sin(x * 0.0016 + Math.sin(z * 0.0008) * 2.1) * 0.5 + 0.5;
      const dry = new THREE.Color(0xc7ae70).lerp(new THREE.Color(0xd8c48c), dune * 0.42);
      dry.lerp(new THREE.Color(0x92784f), Math.max(0, (h - 150) / 500) * 0.45);
      return grassColor.clone().lerp(dry, desert * 0.92);
    }
    if (swamp > 0.12 && h < 85) {
      const wet = new THREE.Color(0x526c42).lerp(new THREE.Color(0x354f3d), 0.42 + 0.25 * Math.sin(x * 0.002 + z * 0.001));
      return grassColor.clone().lerp(wet, swamp * 0.90);
    }

    // Narrow belts of fractured stone mark the high-coast stretches where the terrain rises quickly.
    if (h > WATER_LEVEL + 8 && h < 68 && cliffCoastFactor(x, z) > 0.54) {
      const shoreT = islandT(x, z);
      if (shoreT > 0.025 && shoreT < 0.24) {
        const band = 1 - sstep(0.12, 0.24, shoreT);
        return grassColor.clone().lerp(rockColor, 0.20 + band * 0.52);
      }
    }

    const hard = hardZoneFactor(x, z);
    if (hard > 0.35) {
      return dirtColor.clone().lerp(grassColor, 0.22 + fieldNoise * 0.08);
    }

    const plains = plainsFactor(x, z);
    if (plains > 0.28 || h < 44) {
      const farm = plainsColor.clone()
        .lerp(grassColor, 0.28 + fieldNoise * 0.18)
        .lerp(dirtColor, Math.max(0, cropBands) * 0.16);
      farm.offsetHSL(regional * 0.012, regional * 0.035, regional * 0.06);
      return farm;
    }

    if (h < 118) {
      const forestMix = THREE.MathUtils.clamp((h - 44) / 74, 0, 1);
      const c = grassColor.clone().lerp(forestColor, Math.max(forestMix, forest * 0.82));
      c.offsetHSL(regional * 0.014, 0, regional * 0.045);
      return c;
    }

    if (h < 245) {
      const rockMix = THREE.MathUtils.clamp((h - 118) / 127, 0, 1);
      return forestColor.clone().lerp(rockColor, rockMix).offsetHSL(0, -0.03, regional * 0.035);
    }

    return rockColor.clone().lerp(snowColor, THREE.MathUtils.smoothstep(h, 245, 380));
  }
  // Satellite albedo now carries the regional biome palette; keep the mesh geometry lean
  // and let its normals + scene lights provide the live 3D relief shading.
  const skyboundTerrainTextureTiles = makeSatelliteGroundTexture();
  const terrain = new THREE.Group();
  terrain.name = 'Skybound Seamless Terrain Tiles';
  scene.add(terrain);

  function rebuildSkyboundTerrainChunks(indexAttribute) {
    // Dispose only chunk geometry/materials; the 64 shared texture maps remain resident for the life of the world.
    terrain.children.slice().forEach((child) => {
      terrain.remove(child);
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    });
    const grid = 8, gutter = 2, core = skyboundTerrainTextureTiles[0].core, span = core + gutter * 2;
    const pAttr = terrainGeo.attributes.position, nAttr = terrainGeo.attributes.normal, uvAttr = terrainGeo.attributes.uv;
    const chunks = Array.from({ length: grid * grid }, () => ({ map: new Map(), positions: [], normals: [], uvs: [], indices: [] }));
    const sourceIndex = indexAttribute && indexAttribute.array ? indexAttribute.array : (terrainGeo.index ? terrainGeo.index.array : null);
    if (!sourceIndex || !pAttr || !nAttr || !uvAttr) throw new Error('Skybound terrain chunk builder could not read the terrain geometry attributes.');
    for (let t = 0; t + 2 < sourceIndex.length; t += 3) {
      const ia = sourceIndex[t], ib = sourceIndex[t + 1], ic = sourceIndex[t + 2];
      const um = (uvAttr.getX(ia) + uvAttr.getX(ib) + uvAttr.getX(ic)) / 3;
      const vm = (uvAttr.getY(ia) + uvAttr.getY(ib) + uvAttr.getY(ic)) / 3;
      const tx = Math.max(0, Math.min(grid - 1, Math.floor(um * grid)));
      const ty = Math.max(0, Math.min(grid - 1, Math.floor(vm * grid)));
      const chunk = chunks[ty * grid + tx];
      for (let corner = 0; corner < 3; corner++) {
        const vi = corner === 0 ? ia : corner === 1 ? ib : ic;
        let li = chunk.map.get(vi);
        if (li === undefined) {
          li = chunk.positions.length / 3;
          chunk.map.set(vi, li);
          chunk.positions.push(pAttr.getX(vi), pAttr.getY(vi), pAttr.getZ(vi));
          chunk.normals.push(nAttr.getX(vi), nAttr.getY(vi), nAttr.getZ(vi));
          const localU = uvAttr.getX(vi) * grid - tx;
          const localV = uvAttr.getY(vi) * grid - ty;
          chunk.uvs.push((gutter + localU * core) / span, (gutter + localV * core) / span);
        }
        chunk.indices.push(li);
      }
    }
    chunks.forEach((chunk, i) => {
      if (!chunk.indices.length) return;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(chunk.positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(chunk.normals, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(chunk.uvs, 2));
      geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(chunk.indices), 1));
      geometry.computeBoundingSphere();
      const tile = skyboundTerrainTextureTiles[i];
      const material = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: false, map: tile.texture });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = 'Terrain tile ' + tile.tx + '-' + tile.ty;
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.frustumCulled = true;
      terrain.add(mesh);
      chunk.map.clear();
      chunk.positions.length = chunk.normals.length = chunk.uvs.length = chunk.indices.length = 0;
    });
  }


  // ---------- Water ----------
  const waterGeo = new THREE.PlaneGeometry(TERRAIN_SIZE * 1.4, TERRAIN_SIZE * 1.4);
  waterGeo.rotateX(-Math.PI / 2);
  // A reusable tiled ocean texture supplies fine wind ripples; Phong highlights add
  // inexpensive glints without a reflection camera or another render pass.
  const waterCanvas = document.createElement('canvas');
  waterCanvas.width = waterCanvas.height = 256;
  const waterCtx = waterCanvas.getContext('2d');
  const oceanGradient = waterCtx.createLinearGradient(0, 0, 256, 256);
  oceanGradient.addColorStop(0, '#245f7c');
  oceanGradient.addColorStop(0.52, '#174e70');
  oceanGradient.addColorStop(1, '#103e60');
  waterCtx.fillStyle = oceanGradient;
  waterCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 92; i++) {
    const x = (i * 71 + 17) % 256, y = (i * 43 + 29) % 256;
    const len = 12 + ((i * 19) % 48);
    waterCtx.strokeStyle = i % 3 === 0 ? 'rgba(180,220,232,0.16)' : 'rgba(5,35,58,0.18)';
    waterCtx.lineWidth = 0.45 + (i % 4) * 0.22;
    waterCtx.beginPath();
    waterCtx.moveTo(x, y);
    waterCtx.quadraticCurveTo(x + len * 0.48, y - 2.5 + (i % 5), x + len, y + Math.sin(i) * 2.4);
    waterCtx.stroke();
  }
  for (let i = 0; i < 1250; i++) {
    const x = (i * 97) % 256, y = (i * 53) % 256;
    waterCtx.fillStyle = i % 2 ? 'rgba(190,224,235,0.055)' : 'rgba(3,28,49,0.07)';
    waterCtx.fillRect(x, y, 1 + (i % 2), 1);
  }
  const waterTexture = new THREE.CanvasTexture(waterCanvas);
  waterTexture.wrapS = waterTexture.wrapT = THREE.RepeatWrapping;
  waterTexture.repeat.set(175, 175);
  waterTexture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const waterMat = new THREE.MeshPhongMaterial({
    color: 0xc1dce3, map: waterTexture, transparent: true, opacity: 0.92,
    specular: 0xa8d6e7, shininess: 88, depthWrite: false, side: THREE.DoubleSide
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.name = 'Skybound Reflective Ocean';
  water.position.y = WATER_LEVEL;
  water.renderOrder = 1;
  scene.add(water);

  // Interpolate the terrain mesh's own triangles so river ribbons sit flush on the rendered surface,
  // not on a separately sampled height curve that could float above the terrain between vertices.
  function terrainSurfaceYAt(x, z) {
    const gx = THREE.MathUtils.clamp((x + TERRAIN_SIZE / 2) / TERRAIN_SIZE * TERRAIN_SEG, 0, TERRAIN_SEG - 1e-5);
    const gz = THREE.MathUtils.clamp((z + TERRAIN_SIZE / 2) / TERRAIN_SIZE * TERRAIN_SEG, 0, TERRAIN_SEG - 1e-5);
    const ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz;
    const row = TERRAIN_SEG + 1, a = iz * row + ix, b = (iz + 1) * row + ix, c = (iz + 1) * row + ix + 1, dd = iz * row + ix + 1;
    const ya = posAttr.getY(a), yb = posAttr.getY(b), yc = posAttr.getY(c), yd = posAttr.getY(dd);
    return fx + fz <= 1 ? ya * (1 - fx - fz) + yd * fx + yb * fz
      : yb * (1 - fx) + yc * (fx + fz - 1) + yd * (1 - fz);
  }
  const riverMaterial = new THREE.MeshLambertMaterial({
    color: 0x3b91a7, transparent: true, opacity: 0.70, depthWrite: false,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  SCENIC_RIVERS.forEach((river, ri) => {
    const curve = new THREE.CatmullRomCurve3(river.map(p => new THREE.Vector3(p[0], 0, p[1])), false, 'catmullrom', 0.45);
    const segments = Math.max(72, river.length * 34), width = ri === 0 ? 62 : (ri === 6 ? 52 : 42);
    const vertices = [], uvs = [], indices = [];
    for (let j = 0; j <= segments; j++) {
      const t = j / segments, center = curve.getPointAt(t);
      const before = curve.getPointAt(Math.max(0, t - 1 / segments));
      const after = curve.getPointAt(Math.min(1, t + 1 / segments));
      let dx = after.x - before.x, dz = after.z - before.z;
      const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len;
      const px = -dz, pz = dx;
      const bank = width * (0.36 + 0.14 * Math.sin(Math.PI * t * (2.2 + ri * 0.15)));
      const lx = center.x + px * bank, lz = center.z + pz * bank;
      const rx = center.x - px * bank, rz = center.z - pz * bank;
      const lift = 0.85;
      vertices.push(lx, terrainSurfaceYAt(lx, lz) + lift, lz, rx, terrainSurfaceYAt(rx, rz) + lift, rz);
      uvs.push(0, t, 1, t);
      if (j < segments) {
        const k = j * 2;
        indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices); geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, riverMaterial);
    mesh.renderOrder = 2; mesh.frustumCulled = true;
    scene.add(mesh);
  });

  // ================================================================
  // Label sprites (airport / city name tags)
  // ================================================================
  function makeLabelSprite(text, sub) {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 150;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(8,18,14,0.78)';
    ctx.fillRect(0, 0, 512, 150);
    ctx.strokeStyle = '#7CFC9A'; ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, 504, 142);
    ctx.fillStyle = '#7CFC9A';
    ctx.textAlign = 'center';
    ctx.font = 'bold 46px monospace';
    ctx.fillText(text, 256, 68);
    if (sub) {
      ctx.font = '28px monospace';
      ctx.globalAlpha = 0.75;
      ctx.fillText(sub, 256, 112);
      ctx.globalAlpha = 1;
    }
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, depthTest: true });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(90, 26, 1);
    return sprite;
  }

  // ================================================================
  // Airport builder — runway, markings, apron, terminal, tower, label
  // ================================================================
  function getAirportRunways(ap) {
    return ap.runways || [{
      id: '18/36', name: 'Runway 18 / 36', rot: ap.rot || 0, x: 0, z: 0,
      length: 920, width: 74, numberA: '18', numberB: '36'
    }];
  }

  function runwayPoint(rw, lateral, along) {
    const c = Math.cos(rw.rot || 0);
    const s = Math.sin(rw.rot || 0);
    return {
      x: (rw.x || 0) + lateral * c + along * s,
      z: (rw.z || 0) - lateral * s + along * c,
    };
  }

  function runwayLocalCoords(rw, x, z) {
    const dx = x - (rw.x || 0);
    const dz = z - (rw.z || 0);
    const c = Math.cos(rw.rot || 0);
    const s = Math.sin(rw.rot || 0);
    return { lateral: dx * c - dz * s, along: dx * s + dz * c };
  }

  function pointInsideRunwayLocal(rw, x, z, padding) {
    const p = runwayLocalCoords(rw, x, z);
    return Math.abs(p.lateral) < (rw.width || 74) / 2 + padding && Math.abs(p.along) < (rw.length || 920) / 2 + padding;
  }

  function pointInsideAnyRunwayWorld(x, z, padding) {
    return AIRPORTS.some(ap => getAirportRunways(ap).some(rw => pointInsideRunwayLocal(rw, x - ap.x, z - ap.z, padding || 90)));
  }

  // ================================================================
  // Airport renderer — everything is merged into a few meshes:
  //   BASE (grass / concrete / asphalt)  PAINT (markings)  BLD (buildings)  LIGHT (unlit lamps)
  // Layout comes from planAirport() (airports_data.js).
  // ================================================================
  function gateSpawnFor(ap, g) {
    const c = Math.cos(ap.rot || 0), s = Math.sin(ap.rot || 0);
    const u = g.u - g.du * 10, v = g.v - g.dv * 10;
    const fx = -g.du * c + -g.dv * s, fz = g.du * s + -g.dv * c;
    return { x: u * c + v * s, z: -u * s + v * c, yaw: Math.atan2(-fx, -fz) };
  }

  const airportParkedTemplates = {};
  function airportTemplate(key) {
    if (!airportParkedTemplates[key]) {
      const out = key === 'cessna' ? buildCessnaV2() : buildAirlinerV2(PLANES_CFG[key]);
      airportParkedTemplates[key] = out;
    }
    return airportParkedTemplates[key];
  }

  function buildAirportV2(ap) {
    const plan = ap.plan;
    const rot = ap.rot || 0, cR = Math.cos(rot), sR = Math.sin(rot);
    const g0 = terrainHeightAt(ap.x, ap.z);
    const rng = cityRng(cityHash(ap.id + 'airport'));
    const rnd = (a, b) => a + (b - a) * rng();
    const chance = (p) => rng() < p;

    const GRASS = makeCityBatch(), APRON = makeCityBatch(), ASPH = makeCityBatch(), PAINT = makeCityBatch(), BLD = makeCityBatch(), LIGHT = makeCityBatch();
    const WHITE = 0xeeeee6, YELLOW = 0xe3bf3f;
    const C = { grass: 0x628647, infield: 0x6c8f50, shoulder: 0x56595a, rwy: 0x25282a, taxi: 0x303436, apron: 0x92948f, lot: 0x5d5f60, road: 0x3b3f41 };

    const toW = (u, v) => [ap.x + u * cR + v * sR, ap.z - u * sR + v * cR];
    const rect = (B, u, v, wu, wv, y0, h, color, o) => { const p = toW(u, v); B.box(p[0], g0 + y0, p[1], wu, h, wv, rot, color, o); };
    const seg = (B, a, b, w, y0, h, color, o) => {
      const p1 = toW(a[0], a[1]), p2 = toW(b[0], b[1]);
      const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      if (L < 0.5) return;
      B.box((p1[0] + p2[0]) / 2, g0 + y0, (p1[1] + p2[1]) / 2, L, h, w, Math.atan2(-(p2[1] - p1[1]), p2[0] - p1[0]), color, o);
    };
    const disc = (B, u, v, r, y, color, n) => {
      const p = toW(u, v), pts = [];
      n = n || 14;
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push([p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r]); }
      B.flatPoly(p[0], p[1], pts, g0 + y, color);
    };
    const plain = { facade: 1 };

    // ---- ground ----
    rect(GRASS, plan.grass.u, plan.grass.v, plan.grass.wu, plan.grass.wv, 0.05, 0.12, C.grass, plain);
    // Skybound airport turf: irregular, low-contrast green patches and mow bands avoid the flat single-green slab.
    for (let i = 0; i < 190; i++) {
      const gu = plan.grass.u + rnd(-plan.grass.wu * 0.48, plan.grass.wu * 0.48);
      const gv = plan.grass.v + rnd(-plan.grass.wv * 0.48, plan.grass.wv * 0.48);
      const gw = rnd(18, 88), gh = rnd(8, 34);
      const color = i % 4 === 0 ? 0x587941 : (i % 3 === 0 ? 0x759653 : 0x68884a);
      rect(GRASS, gu, gv, gw, gh, 0.181, 0.018, color, plain);
    }

    // ---- runways ----
    const rpt = (r, lat, along) => {
      const R = r.rot;
      return [ap.x + r.x + lat * Math.cos(R) + along * Math.sin(R), ap.z + r.z - lat * Math.sin(R) + along * Math.cos(R)];
    };
    const rbox = (B, r, lat, along, wl, wa, y0, h, color) => { const p = rpt(r, lat, along); B.box(p[0], g0 + y0, p[1], wl, h, wa, r.rot, color, plain); };
    const lamp = (x, z, color, s, y) => LIGHT.box(x, g0 + (y || 0.55), z, s || 1.5, s || 1.5, s || 1.5, 0, color, plain);
    const numberMeshes = [];
    function numberTexture(num) {
      const cv = document.createElement('canvas');
      cv.width = 256; cv.height = 384;
      const x = cv.getContext('2d');
      x.fillStyle = '#f2f2ea';
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = 'bold 190px "Arial Narrow", Arial, sans-serif';
      x.fillText(num.slice(0, 2), 128, num.length > 2 ? 120 : 192);
      if (num.length > 2) { x.font = 'bold 170px Arial, sans-serif'; x.fillText(num[2], 128, 300); }
      return new THREE.CanvasTexture(cv);
    }

    plan.rwys.forEach((r) => {
      const hl = r.len / 2, wid = r.wid;
      rbox(APRON, r, 0, 0, wid + 36, r.len + 70, 0.05, 0.37, C.shoulder);
      rbox(ASPH, r, 0, 0, wid, r.len, 0.05, 0.6, C.rwy);
      // edge lines + centreline
      [-1, 1].forEach((s) => rbox(PAINT, r, s * (wid / 2 - 1.6), 0, 0.9, r.len - 24, 0.62, 0.08, WHITE));
      for (let a = -hl + 90; a < hl - 90; a += 50) rbox(PAINT, r, 0, a, 1.2, 30, 0.62, 0.08, WHITE);
      [1, -1].forEach((e) => {
        const nStripes = Math.floor((wid - 8) / 3.6);
        for (let i = 0; i < nStripes; i++) {
          const lat = (i - (nStripes - 1) / 2) * 3.6;
          if (Math.abs(lat) < 2) continue;
          rbox(PAINT, r, lat, e * (hl - 24), 1.8, 30, 0.62, 0.08, WHITE);
        }
        // touchdown zone bars and aiming point
        [150, 300, 450, 600].forEach((d, k) => [-1, 1].forEach((s) => {
          [9, 13.5].slice(0, k < 2 ? 2 : 1).forEach((lat) => rbox(PAINT, r, s * lat, e * (hl - 24 - d), 3, 22, 0.62, 0.08, WHITE));
        }));
        [-1, 1].forEach((s) => rbox(PAINT, r, s * (wid * 0.2), e * (hl - 24 - 400), 8, 45, 0.62, 0.08, WHITE));
        // approach lights + threshold / end lights
        for (let a = 0; a < 300; a += 30) lamp(...rpt(r, 0, e * (hl + 12 + a)), 0xfff6d8, 1.4);
        for (let k = -5; k <= 5; k++) { lamp(...rpt(r, k * 3, e * (hl + 12 + 150)), 0xfff6d8, 1.2); }
        for (let k = -wid / 2 + 2; k <= wid / 2 - 2; k += 4) lamp(...rpt(r, k, e * (hl - 1)), e > 0 ? 0x4cff7a : 0x4cff7a, 1.3);
        for (let k = -wid / 2 + 2; k <= wid / 2 - 2; k += 4) lamp(...rpt(r, k, e * (hl + 1.5)), 0xff4a4a, 1.3);
      });
      for (let a = -hl + 30; a <= hl - 30; a += 60) [-1, 1].forEach((s) => lamp(...rpt(r, s * (wid / 2 + 3), a), 0xfff0c8, 1.5));
      // numbers
      [[r.numberB, 1], [r.numberA, -1]].forEach(([num, e]) => {
        const p = rpt(r, 0, e * (hl - 110));
        const h = num.length > 2 ? 34 : 20;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(20, h), new THREE.MeshBasicMaterial({
          map: numberTexture(num), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -16, polygonOffsetUnits: -16,
        }));
        m.geometry.rotateX(-Math.PI / 2);
        m.rotation.y = r.rot + (e > 0 ? 0 : Math.PI);
        m.position.set(p[0], g0 + 0.72, p[1]);
        numberMeshes.push(m);
      });
    });

    // ---- taxiways ----
    plan.edges.forEach((e) => {
      seg(ASPH, e.a, e.b, e.w, 0.05, 0.55, C.taxi, plain);
      disc(ASPH, e.a[0], e.a[1], e.w / 2, 0.606, C.taxi);
      disc(ASPH, e.b[0], e.b[1], e.w / 2, 0.606, C.taxi);
      seg(PAINT, e.a, e.b, 0.8, 0.58, 0.07, YELLOW, plain);
      const L = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]);
      const du = (e.b[0] - e.a[0]) / L, dv = (e.b[1] - e.a[1]) / L;
      for (let t = 10; t < L - 6; t += 38) {
        [-1, 1].forEach((s) => {
          const p = toW(e.a[0] + du * t - dv * s * (e.w / 2 + 1.6), e.a[1] + dv * t + du * s * (e.w / 2 + 1.6));
          lamp(p[0], p[1], 0x3d9bff, 1.1, 0.5);
        });
      }
      if (e.hold) {
        // hold-short bars + red stop-bar lights near the runway end of the connector
        const hp = [e.b[0] - du * 30, e.b[1] - dv * 30];
        [0, 2].forEach((k) => seg(PAINT, [hp[0] - du * k * 1.1, hp[1] - dv * k * 1.1], [hp[0] - du * k * 1.1 + du * 0.7, hp[1] - dv * k * 1.1 + dv * 0.7], e.w * 0.9, 0.58, 0.07, YELLOW, plain));
        for (let k = -2; k <= 2; k++) {
          const p = toW(hp[0] - dv * k * (e.w / 5), hp[1] + du * k * (e.w / 5));
          lamp(p[0], p[1], 0xff3b3b, 1.2, 0.5);
        }
      }
    });

    // ---- aprons, car parks ----
    plan.pads.forEach((p) => {
      rect(APRON, p.u, p.v, p.wu, p.wv, 0.05, p.kind === 'apron' ? 0.46 : 0.42, p.kind === 'apron' ? C.apron : C.lot, plain);
      if (p.kind === 'lot') {
        const rows = Math.max(1, Math.floor(p.wv / 13)), cols = Math.max(1, Math.floor(p.wu / 6));
        for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
          if (chance(0.5)) continue;
          rect(BLD, p.u - p.wu / 2 + (j + 0.5) * (p.wu / cols), p.v - p.wv / 2 + (i + 0.5) * (p.wv / rows), 2.0, 1.3, 0.46, 1.5, pick(rng, CITY_PAL.cars), plain);
        }
      }
    });
    plan.roads.forEach((r) => {
      seg(APRON, r.a, r.b, r.w, 0.05, 0.5, C.road, plain);
      disc(APRON, r.a[0], r.a[1], r.w / 2, 0.556, C.road);
      disc(APRON, r.b[0], r.b[1], r.w / 2, 0.556, C.road);
      seg(PAINT, r.a, r.b, 0.5, 0.55, 0.06, WHITE, plain);
    });

    // ---- piers, bridges, gate markings ----
    plan.piers.forEach((p) => {
      const L = p.v1 - p.v0;
      rect(BLD, p.u, (p.v0 + p.v1) / 2, p.w, L, 0.5, 13, 0x6f95ab, { uoff: rnd(0, 1), cw: 4, ch: 4.5 });
      // Long glazed sides make each concourse pier read as a passenger bridge rather than a solid block.
      rect(BLD, p.u - p.w / 2 - 0.28, (p.v0 + p.v1) / 2, 0.52, L * 0.86, 3.8, 5.2, 0x537d91, plain);
      rect(BLD, p.u + p.w / 2 + 0.28, (p.v0 + p.v1) / 2, 0.52, L * 0.86, 3.8, 5.2, 0x537d91, plain);
      rect(BLD, p.u, (p.v0 + p.v1) / 2, p.w + 8, L + 6, 13.5, 1.2, 0xdfe3e5, plain);
    });
    plan.gates.forEach((g) => {
      // (du,dv) points from the stand toward the building face. Bridge + lead-in line + stop bar.
      if (plan.tier !== 'ga' && plan.tier !== 'regional') {
        const bx = g.u + g.du * 36 - g.du * 6, bz = g.v + g.dv * 36 - g.dv * 6;
        rect(BLD, bx, bz, Math.abs(g.du) * 12 + Math.abs(g.dv) * 3.4, Math.abs(g.dv) * 12 + Math.abs(g.du) * 3.4, 3.6, 3.2, 0xcfd4d6, plain);
        const cx2 = g.u + g.du * 36 - g.du * 12, cz2 = g.v + g.dv * 36 - g.dv * 12;
        rect(BLD, cx2, cz2, 4.5, 4.5, 0.5, 3.1, 0xe7e9ea, plain);
      }
      seg(PAINT, [g.u - g.du * 70, g.v - g.dv * 70], [g.u + g.du * 27, g.v + g.dv * 27], 0.5, 0.5, 0.07, YELLOW, plain);
      seg(PAINT, [g.u + g.du * 26 - g.dv * 6, g.v + g.dv * 26 + g.du * 6], [g.u + g.du * 26 + g.dv * 6, g.v + g.dv * 26 - g.du * 6], 0.7, 0.5, 0.07, 0xd9362f, plain);
    });

    // ---- buildings ----
    let towerTop = 60;
    plan.blds.forEach((b) => {
      switch (b.kind) {
        case 'terminal': {
          rect(BLD, b.u, b.v, b.wu, b.wv, 0.5, b.h, 0x5f8aa3, { uoff: rnd(0, 1), cw: 5, ch: 5.5, roof: 0xd5dadc });
          rect(BLD, b.u, b.v, b.wu + 14, b.wv + 16, b.h + 0.5, 1.4, 0xe3e6e7, plain);
          const facadeV = b.v - b.wv / 2 - 0.42;
          // Tall curtain glazing, structural mullions and a projecting passenger drop-off canopy.
          rect(BLD, b.u, facadeV, b.wu * 0.90, 0.55, 0.5 + b.h * 0.20, b.h * 0.56, 0x3e687f, plain);
          const bays = Math.max(4, Math.min(18, Math.round(b.wu / 32)));
          for (let i = 0; i <= bays; i++) {
            const u = b.u - b.wu * 0.43 + (b.wu * 0.86 * i / bays);
            rect(BLD, u, facadeV - 0.08, 0.62, 0.82, 0.5 + b.h * 0.18, b.h * 0.60, 0xc7d1d4, plain);
          }
          rect(BLD, b.u, facadeV - 0.12, b.wu * 0.90, 0.9, 0.5 + b.h * 0.48, 0.55, 0xd8e0e2, plain);
          rect(BLD, b.u, b.v - b.wv / 2 - 6.5, b.wu * 0.72, 12, 0.5 + b.h * 0.13, 1.1, 0xd5dcdf, plain);
          // Small rooftop plant housings add scale at close range without creating new draw calls.
          const hvac = Math.max(2, Math.min(5, Math.floor(b.wu / 125)));
          for (let i = 0; i < hvac; i++) {
            const u = b.u - b.wu * 0.30 + i * (b.wu * 0.60 / Math.max(1, hvac - 1));
            rect(BLD, u, b.v, 7, 5, b.h + 2.0, 1.5, 0x77848a, plain);
          }
          if (!b.linear) {
            for (let i = 0; i < 6; i++) rect(BLD, b.u + (i - 2.5) * (b.wu / 6), b.v - b.wv / 2 - 6, 3, 0.6, 3, b.h * 0.9, 0xd0d5d7, plain);
          }
          break;
        }
        case 'garage': {
          rect(BLD, b.u, b.v, b.wu, b.wv, 0.5, b.h, 0x9a9d9f, plain);
          for (let f = 1; f < b.h / 3.4; f++) rect(BLD, b.u, b.v, b.wu + 0.6, b.wv + 0.6, 0.5 + f * 3.4 - 0.3, 0.6, 0x75797c, { facade: 1, noTop: true });
          break;
        }
        case 'hotel': rect(BLD, b.u, b.v, b.wu, b.wv, 0.5, b.h, pick(rng, CITY_PAL.glass), { uoff: rnd(0, 1), cw: 3, ch: 3.4 }); break;
        case 'hangar': {
          rect(BLD, b.u, b.v, b.wu, b.wv, 0.5, b.h * 0.72, 0xb8c0c4, { facade: 1, noTop: true });
          BLD.gable(ap.x + (b.u * cR + b.v * sR), g0 + 0.5 + b.h * 0.72, ap.z + (-b.u * sR + b.v * cR), b.wu, b.wv, b.h * 0.28, rot, 0x8a9399, false);
          const doorV = b.v + b.wv / 2 + 0.38;
          rect(BLD, b.u, doorV, b.wu * 0.80, 0.72, 0.5, b.h * 0.59, 0x46535c, plain);
          const doorPanels = Math.max(3, Math.min(8, Math.floor(b.wu / 10)));
          for (let i = 0; i <= doorPanels; i++) {
            const u = b.u - b.wu * 0.40 + b.wu * 0.80 * i / doorPanels;
            rect(BLD, u, doorV - 0.08, 0.42, 0.9, 0.5, b.h * 0.59, 0x9da8ad, plain);
          }
          rect(BLD, b.u, doorV - 0.1, b.wu * 0.84, 0.95, 0.5 + b.h * 0.59, 0.45, 0x879198, plain);
          break;
        }
        case 'cargo': {
          rect(BLD, b.u, b.v, b.wu, b.wv, 0.5, b.h, 0xc4c9cb, { facade: 1, roof: 0x8d9296 });
          for (let i = 0; i < 9; i++) rect(BLD, b.u + (i - 4) * (b.wu / 9.5), b.v - b.wv / 2 - 0.3, 8, 0.5, 6, 0.5, 0x3e4a57, plain);
          break;
        }
        case 'fuel': {
          const n = b.count;
          for (let i = 0; i < n; i++) {
            const p = toW(b.u + (i % 2) * (b.r * 2.6), b.v + Math.floor(i / 2) * (b.r * 2.6));
            BLD.cyl(p[0], g0 + 0.5, p[1], b.r, b.h, 0xdcdedd, { facade: 1, seg: 14, roof: 0xb5b8b8 });
          }
          break;
        }
        case 'tower': {
          const p = toW(b.u, b.v);
          BLD.cyl(p[0], g0 + 0.5, p[1], b.r, b.h, 0xd7d4cb, { facade: 1, seg: 12 });
          BLD.cyl(p[0], g0 + 0.5 + b.h, p[1], b.r * 1.9, b.r * 0.9, 0x3f6475, { uoff: 0, cw: 4, ch: 4, seg: 12, roof: 0xc2c6c8 });
          BLD.pyramid(p[0], g0 + 0.5 + b.h + b.r * 0.9, p[1], b.r * 3.9, b.r * 0.8, b.r * 3.9, 0x8a3b36, 0);
          BLD.cyl(p[0], g0 + 0.5 + b.h + b.r * 1.7, p[1], 0.25, b.r * 1.6, 0x9a9da0, { facade: 1, seg: 6 });
          towerTop = Math.max(towerTop, b.h + b.r * 3.5);
          break;
        }
        case 'fbo': {
          rect(BLD, b.u, b.v, b.wu, b.wv, 0.5, b.h * 0.65, 0xe8e2d0, { noTop: true, uoff: 0.1, cw: 3.4, ch: 3 });
          BLD.gable(ap.x + (b.u * cR + b.v * sR), g0 + 0.5 + b.h * 0.65, ap.z + (-b.u * sR + b.v * cR), b.wu, b.wv, b.h * 0.35, rot, 0x8a4a3a, false);
          break;
        }
        default: break;
      }
    });

    // windsocks near each end of the main runway
    const r0 = plan.rwys[0];
    [1, -1].forEach((e) => {
      const p = rpt(r0, r0.wid / 2 + 55, e * (r0.len / 2 - 220));
      BLD.cyl(p[0], g0 + 0.3, p[1], 0.25, 9, 0xd8d8d8, { facade: 1, seg: 6 });
      BLD.pyramid(p[0] + 1.5, g0 + 7.8, p[1], 2.2, 3.2, 2.2, 0xff7a1a, 0.6);
    });

    // ---- assemble ----
    const group = new THREE.Group();
    const layerMat = (n) => { const m = cityMat.clone(); m.polygonOffset = true; m.polygonOffsetFactor = -n; m.polygonOffsetUnits = -n; return m; };
    const matGrass = layerMat(3), matApron = layerMat(6), matAsph = layerMat(9), matPaint = layerMat(12);
    const matLight = new THREE.MeshBasicMaterial({ vertexColors: true });
    const mGrass = new THREE.Mesh(GRASS.build(), matGrass);
    const mApron = new THREE.Mesh(APRON.build(), matApron);
    const mAsph = new THREE.Mesh(ASPH.build(), matAsph);
    const mPaint = new THREE.Mesh(PAINT.build(), matPaint);
    const mBld = new THREE.Mesh(BLD.build(), cityMat); mBld.castShadow = true;
    const mLight = new THREE.Mesh(LIGHT.build(), matLight);
    [mGrass, mApron, mAsph, mPaint, mBld, mLight].forEach((m) => { m.frustumCulled = true; group.add(m); });
    numberMeshes.forEach((m) => group.add(m));

    // ---- parked aircraft ----
    const parkedKeys = {
      ga: ['cessna'], regional: ['a320'], domestic: ['a320', 'a320', 'a330'],
      intl: ['a320', 'a320', 'a330', 'b787', 'b777'], mega: ['a320', 'a330', 'b787', 'b777', 'b747'],
    }[plan.tier];
    const usePct = plan.tier === 'ga' ? 0.7 : (plan.tier === 'regional' ? 0.5 : 0.5);
    let parked = 0;
    ap.parkedByGate = {};
    const maxParked = { ga: 4, regional: 2, domestic: 4, intl: 12, mega: 14 }[plan.tier];
    plan.gates.forEach((g, gi) => {
      if (parked >= maxParked || !chance(usePct)) return;
      let key = pick(rng, parkedKeys);
      if (g.size === 'L' && (plan.tier === 'intl' || plan.tier === 'mega')) key = pick(rng, ['b777', 'b747', 'b787']);
      else if (g.size === 'S') key = plan.tier === 'ga' ? 'cessna' : 'a320';
      const tpl = airportTemplate(key);
      const sc = key === 'cessna' ? 1.3 : 1.25;
      const out = tpl.group.clone(true);
      out.scale.setScalar(sc);
      const Lw = (key === 'cessna' ? 8.3 : PLANES_CFG[key].L) * sc;
      // nose stops 28 m from the stand centre toward the building; the aircraft centre sits half a length behind that
      const cu = g.u + g.du * 28 - g.du * Lw / 2, cv = g.v + g.dv * 28 - g.dv * Lw / 2;
      const w = toW(cu, cv);
      out.position.set(w[0], g0 + 0.5 + -tpl.gearBottom * sc + 0.02, w[1]);
      const fx = g.du * cR + g.dv * sR, fz = -g.du * sR + g.dv * cR;
      out.rotation.y = Math.atan2(-fx, -fz);
      group.add(out);
      ap.parkedByGate[gi] = out;
      parked++;
    });

    const termB = plan.blds.find((b) => b.kind === 'terminal');
    const label = makeLabelSprite(ap.name, ap.field + ' · ' + plan.label.toUpperCase());
    const lp = toW(termB ? termB.u : 0, termB ? termB.v : 0);
    label.position.set(lp[0], g0 + Math.max(110, towerTop + 40), lp[1]);
    group.add(label);

    scene.add(group);
  }


  // Hide the parked aircraft that sits on the chosen start gate (so the player's aircraft isn't inside it).
  function setGateOccupancy(ap, gateIdx) {
    const m = ap.parkedByGate || {};
    Object.keys(m).forEach((k) => { m[k].visible = (gateIdx === null || gateIdx === undefined || Number(k) !== gateIdx); });
  }

  // ================================================================
  // City builder — districts, varied street grids, landmarks.
  //
  // Each city is generated from a seeded RNG (so layouts are stable
  // between loads) and merged into ONE mesh with vertex colours plus a
  // shared tiled window texture. Layout idea:
  //   * an irregular (non-square) city outline
  //   * a dense downtown core on its own street grid
  //   * a ring road, then wedge-shaped outer districts, each with its own
  //     grid orientation and block size and its own land use
  //     (houses / apartments / industrial / commercial / parks)
  //   * wide boulevards where districts meet, plus an elevated expressway
  //   * roads are the gaps between raised lots, so any layout just works
  // ================================================================
  function cityRng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function cityHash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  // Shared high-detail city facade texture. One texture is reused by every
  // merged city batch, so richer windows and cladding add no draw calls.
  // The tile represents one repeating architectural bay on each building.
  const cityFacadeTex = (function () {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const x = c.getContext('2d');
    const wall = x.createLinearGradient(0, 0, 256, 256);
    wall.addColorStop(0, '#c8c9c2');
    wall.addColorStop(0.48, '#aeb7b8');
    wall.addColorStop(1, '#7f9095');
    x.fillStyle = wall;
    x.fillRect(0, 0, 256, 256);

    // Fine concrete grain and restrained panel seams.
    for (let i = 0; i < 520; i++) {
      const px = (i * 73 + 19) % 256, py = (i * 139 + 41) % 256;
      const alpha = 0.025 + ((i * 17) % 11) * 0.004;
      x.fillStyle = i % 2 ? 'rgba(255,255,255,' + alpha + ')' : 'rgba(31,47,54,' + alpha + ')';
      x.fillRect(px, py, 1 + (i % 3), 1);
    }
    x.fillStyle = 'rgba(44,59,66,0.20)';
    x.fillRect(0, 0, 256, 7);
    x.fillRect(0, 0, 7, 256);
    x.fillStyle = 'rgba(255,255,255,0.22)';
    x.fillRect(0, 7, 256, 2);
    x.fillRect(7, 0, 2, 256);

    // Deep-set glazing, layered reflections and visible metal mullions.
    x.fillStyle = '#536b7b';
    x.fillRect(29, 27, 198, 190);
    x.fillStyle = '#263b4b';
    x.fillRect(35, 33, 186, 178);
    const glass = x.createLinearGradient(35, 33, 221, 211);
    glass.addColorStop(0, '#91b8c8');
    glass.addColorStop(0.28, '#527b91');
    glass.addColorStop(0.62, '#304f66');
    glass.addColorStop(1, '#172f43');
    x.fillStyle = glass;
    x.fillRect(39, 37, 178, 170);

    // Sky reflection bands, kept subtle so windows do not look emissive.
    x.save();
    x.beginPath(); x.rect(39, 37, 178, 170); x.clip();
    x.fillStyle = 'rgba(222,241,244,0.23)';
    x.beginPath(); x.moveTo(39, 37); x.lineTo(93, 37); x.lineTo(39, 119); x.closePath(); x.fill();
    x.fillStyle = 'rgba(181,219,231,0.12)';
    x.beginPath(); x.moveTo(126, 37); x.lineTo(157, 37); x.lineTo(76, 207); x.lineTo(53, 207); x.closePath(); x.fill();
    x.fillStyle = 'rgba(12,27,40,0.18)';
    x.fillRect(39, 184, 178, 23);
    x.restore();

    // Structural mullions and horizontal floor divisions.
    x.fillStyle = '#aeb9b9';
    x.fillRect(124, 34, 7, 176);
    x.fillRect(37, 119, 184, 6);
    x.fillStyle = 'rgba(24,43,55,0.66)';
    x.fillRect(126, 37, 2, 170);
    x.fillRect(39, 121, 178, 2);

    // Bright metal frame, sill and shadowed reveal.
    x.strokeStyle = 'rgba(235,241,237,0.72)';
    x.lineWidth = 3;
    x.strokeRect(29.5, 27.5, 197, 190);
    x.fillStyle = 'rgba(255,255,255,0.48)';
    x.fillRect(28, 220, 200, 4);
    x.fillStyle = 'rgba(28,43,51,0.30)';
    x.fillRect(28, 225, 200, 5);

    // Concrete spandrel band at the bottom of each repeating floor.
    const band = x.createLinearGradient(0, 232, 0, 256);
    band.addColorStop(0, '#9eaaab');
    band.addColorStop(1, '#78898e');
    x.fillStyle = band;
    x.fillRect(0, 232, 256, 24);
    x.fillStyle = 'rgba(255,255,255,0.24)';
    x.fillRect(0, 232, 256, 2);
    x.fillStyle = 'rgba(24,39,47,0.18)';
    x.fillRect(0, 253, 256, 3);

    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    try { t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); } catch (e) {}
    return t;
  })();
  const cityMat = new THREE.MeshLambertMaterial({ map: cityFacadeTex, vertexColors: true });

  // Growable merged-geometry builder.
  function makeCityBatch() {
    let cap = 8192, n = 0, ic = 0, icap = 24576;
    let pos = new Float32Array(cap * 3);
    let nor = new Int8Array(cap * 3);
    let uv = new Float32Array(cap * 2);
    let col = new Uint8Array(cap * 3);
    let idx = new Uint32Array(icap);

    function grow() {
      cap *= 2;
      const p2 = new Float32Array(cap * 3); p2.set(pos); pos = p2;
      const n2 = new Int8Array(cap * 3); n2.set(nor); nor = n2;
      const u2 = new Float32Array(cap * 2); u2.set(uv); uv = u2;
      const c2 = new Uint8Array(cap * 3); c2.set(col); col = c2;
    }
    function growIdx() {
      icap *= 2;
      const i2 = new Uint32Array(icap); i2.set(idx); idx = i2;
    }
    function vert(x, y, z, nx, ny, nz, u, v, r, g, b) {
      if (n >= cap) grow();
      const i3 = n * 3;
      pos[i3] = x; pos[i3 + 1] = y; pos[i3 + 2] = z;
      nor[i3] = Math.round(nx * 127); nor[i3 + 1] = Math.round(ny * 127); nor[i3 + 2] = Math.round(nz * 127);
      uv[n * 2] = u; uv[n * 2 + 1] = v;
      col[i3] = r; col[i3 + 1] = g; col[i3 + 2] = b;
      return n++;
    }
    function tri(a, b, c) {
      if (ic + 3 > icap) growIdx();
      idx[ic++] = a; idx[ic++] = b; idx[ic++] = c;
    }
    function quad(a, b, c, d) { tri(a, b, c); tri(a, c, d); }

    function rgb(hex, k) {
      k = k === undefined ? 1 : k;
      k *= 0.82;
      return [
        Math.min(255, Math.round(((hex >> 16) & 255) * k)),
        Math.min(255, Math.round(((hex >> 8) & 255) * k)),
        Math.min(255, Math.round((hex & 255) * k)),
      ];
    }
    const PLAIN_U = 0.06, PLAIN_V = 0.06; // always wall-coloured spot in the tile

    // Oriented box. (cx, y0, cz) = centre of the base; yaw about Y; optional pitch about the box's own X.
    // o: { roof: hex, facade: 0 windows | 1 plain, cw, ch, uoff, pitch, noTop }
    function box(cx, y0, cz, w, h, d, yaw, color, o) {
      o = o || {};
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const pitch = o.pitch || 0;
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      function T(lx, ly, lz) { // local box coords (base centre origin) -> world
        const py = ly * cp - lz * sp;
        const pz = ly * sp + lz * cp;
        return [cx + lx * cy + pz * sy, y0 + py, cz - lx * sy + pz * cy];
      }
      function N(nx, ny, nz) {
        const py = ny * cp - nz * sp;
        const pz = ny * sp + nz * cp;
        return [nx * cy + pz * sy, py, -nx * sy + pz * cy];
      }
      const hw = w / 2, hd = d / 2;
      const win = !o.facade;
      const cw = o.cw || 3.4, ch = o.ch || 3.6;
      const uo = o.uoff || 0;
      const lo = rgb(color, 0.8), hi = rgb(color, 1.0);
      const faces = [
        // [normal local, corner A, corner B (u axis), length along u]
        { n: [0, 0, 1],  a: [-hw, hd],  b: [hw, hd],   len: w },
        { n: [1, 0, 0],  a: [hw, hd],   b: [hw, -hd],  len: d },
        { n: [0, 0, -1], a: [hw, -hd],  b: [-hw, -hd], len: w },
        { n: [-1, 0, 0], a: [-hw, -hd], b: [-hw, hd],  len: d },
      ];
      for (let f = 0; f < 4; f++) {
        const F = faces[f];
        const nn = N(F.n[0], F.n[1], F.n[2]);
        const u1 = win ? F.len / cw : PLAIN_U;
        const v1 = win ? h / ch : PLAIN_V;
        const ub = win ? uo + f * 0.37 : PLAIN_U;
        const p0 = T(F.a[0], 0, F.a[1]);
        const p1 = T(F.b[0], 0, F.b[1]);
        const p2 = T(F.b[0], h, F.b[1]);
        const p3 = T(F.a[0], h, F.a[1]);
        const i0 = vert(p0[0], p0[1], p0[2], nn[0], nn[1], nn[2], ub, win ? 0 : PLAIN_V, lo[0], lo[1], lo[2]);
        const i1 = vert(p1[0], p1[1], p1[2], nn[0], nn[1], nn[2], win ? ub + u1 : PLAIN_U, win ? 0 : PLAIN_V, lo[0], lo[1], lo[2]);
        const i2 = vert(p2[0], p2[1], p2[2], nn[0], nn[1], nn[2], win ? ub + u1 : PLAIN_U, win ? v1 : PLAIN_V, hi[0], hi[1], hi[2]);
        const i3 = vert(p3[0], p3[1], p3[2], nn[0], nn[1], nn[2], ub, win ? v1 : PLAIN_V, hi[0], hi[1], hi[2]);
        quad(i0, i1, i2, i3);
      }
      if (!o.noTop) {
        const rc = rgb(o.roof !== undefined ? o.roof : color, o.roof !== undefined ? 1 : 0.92);
        const nn = N(0, 1, 0);
        const a = T(-hw, h, hd), b = T(hw, h, hd), c = T(hw, h, -hd), e = T(-hw, h, -hd);
        const i0 = vert(a[0], a[1], a[2], nn[0], nn[1], nn[2], PLAIN_U, PLAIN_V, rc[0], rc[1], rc[2]);
        const i1 = vert(b[0], b[1], b[2], nn[0], nn[1], nn[2], PLAIN_U, PLAIN_V, rc[0], rc[1], rc[2]);
        const i2 = vert(c[0], c[1], c[2], nn[0], nn[1], nn[2], PLAIN_U, PLAIN_V, rc[0], rc[1], rc[2]);
        const i3 = vert(e[0], e[1], e[2], nn[0], nn[1], nn[2], PLAIN_U, PLAIN_V, rc[0], rc[1], rc[2]);
        quad(i0, i1, i2, i3);
      }
    }

    // Upright cylinder / low-poly drum.
    function cyl(cx, y0, cz, r, h, color, o) {
      o = o || {};
      const seg = o.seg || 12;
      const win = !o.facade;
      const ch = o.ch || 3.6;
      const lo = rgb(color, 0.8), hi = rgb(color, 1.0);
      const circ = 2 * Math.PI * r;
      const uo = o.uoff || 0;
      for (let s = 0; s < seg; s++) {
        const a0 = (s / seg) * Math.PI * 2, a1 = ((s + 1) / seg) * Math.PI * 2;
        const am = (a0 + a1) / 2;
        const nx = Math.cos(am), nz = Math.sin(am);
        const u0 = win ? uo + (circ * s / seg) / (o.cw || 3.4) : PLAIN_U;
        const u1 = win ? uo + (circ * (s + 1) / seg) / (o.cw || 3.4) : PLAIN_U;
        const v1 = win ? h / ch : PLAIN_V;
        const i0 = vert(cx + Math.cos(a0) * r, y0, cz + Math.sin(a0) * r, nx, 0, nz, u0, win ? 0 : PLAIN_V, lo[0], lo[1], lo[2]);
        const i1 = vert(cx + Math.cos(a1) * r, y0, cz + Math.sin(a1) * r, nx, 0, nz, u1, win ? 0 : PLAIN_V, lo[0], lo[1], lo[2]);
        const i2 = vert(cx + Math.cos(a1) * r, y0 + h, cz + Math.sin(a1) * r, nx, 0, nz, u1, v1, hi[0], hi[1], hi[2]);
        const i3 = vert(cx + Math.cos(a0) * r, y0 + h, cz + Math.sin(a0) * r, nx, 0, nz, u0, v1, hi[0], hi[1], hi[2]);
        quad(i1, i0, i3, i2);
      }
      if (!o.noTop) {
        const rc = rgb(o.roof !== undefined ? o.roof : color, o.roof !== undefined ? 1 : 0.92);
        const c0 = vert(cx, y0 + h, cz, 0, 1, 0, PLAIN_U, PLAIN_V, rc[0], rc[1], rc[2]);
        let prev = -1, first = -1;
        for (let s = 0; s <= seg; s++) {
          const a = (s / seg) * Math.PI * 2;
          const vi = vert(cx + Math.cos(a) * r, y0 + h, cz + Math.sin(a) * r, 0, 1, 0, PLAIN_U, PLAIN_V, rc[0], rc[1], rc[2]);
          if (prev >= 0) tri(c0, vi, prev);
          prev = vi;
        }
      }
    }

    // Four-sided pyramid (spires, low-poly conifer trees).
    function pyramid(cx, y0, cz, w, h, d, color, yaw) {
      yaw = yaw || 0;
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      function T(lx, lz) { return [cx + lx * cy + lz * sy, cz - lx * sy + lz * cy]; }
      const hw = w / 2, hd = d / 2;
      const base = [T(-hw, hd), T(hw, hd), T(hw, -hd), T(-hw, -hd)];
      const apex = [cx, y0 + h, cz];
      const lo = rgb(color, 0.78), hi = rgb(color, 1.05);
      for (let f = 0; f < 4; f++) {
        const a = base[f], b = base[(f + 1) % 4];
        const mx = (a[0] + b[0]) / 2 - cx, mz = (a[1] + b[1]) / 2 - cz;
        // outward normal: from the centre through the edge midpoint, tilted up
        const out = Math.hypot(mx, mz) || 1;
        let nx = mx / out, nz = mz / out, ny = 0.55;
        const nl = Math.hypot(nx, ny, nz);
        nx /= nl; ny /= nl; nz /= nl;
        const i0 = vert(a[0], y0, a[1], nx, ny, nz, PLAIN_U, PLAIN_V, lo[0], lo[1], lo[2]);
        const i1 = vert(b[0], y0, b[1], nx, ny, nz, PLAIN_U, PLAIN_V, lo[0], lo[1], lo[2]);
        const i2 = vert(apex[0], apex[1], apex[2], nx, ny, nz, PLAIN_U, PLAIN_V, hi[0], hi[1], hi[2]);
        tri(i0, i1, i2);
      }
    }

    // Gabled roof: ridge runs along local X when ridgeAlongX, else local Z.
    function gable(cx, y0, cz, w, d, rise, yaw, color, ridgeAlongX) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      function T(lx, lz) { return [cx + lx * cy + lz * sy, cz - lx * sy + lz * cy]; }
      function Nn(nx, nz) { return [nx * cy + nz * sy, -nx * sy + nz * cy]; }
      const hw = w / 2 + 0.5, hd = d / 2 + 0.5;
      const lo = rgb(color, 0.85), hi = rgb(color, 1.0);
      function slope(a, b, c, e, nxl, nzl, ridgeA, ridgeB) {
        // a,b = eave corners, c,e = ridge ends (all [x,z] in world, with ridge y)
        const nn = Nn(nxl, nzl);
        const nl = Math.hypot(nn[0], 0.9, nn[1]);
        const nx = nn[0] / nl, ny = 0.9 / nl, nz = nn[1] / nl;
        const i0 = vert(a[0], y0, a[1], nx, ny, nz, PLAIN_U, PLAIN_V, lo[0], lo[1], lo[2]);
        const i1 = vert(b[0], y0, b[1], nx, ny, nz, PLAIN_U, PLAIN_V, lo[0], lo[1], lo[2]);
        const i2 = vert(c[0], y0 + rise, c[1], nx, ny, nz, PLAIN_U, PLAIN_V, hi[0], hi[1], hi[2]);
        const i3 = vert(e[0], y0 + rise, e[1], nx, ny, nz, PLAIN_U, PLAIN_V, hi[0], hi[1], hi[2]);
        quad(i0, i1, i2, i3);
      }
      function gableEnd(a, b, apex, nxl, nzl) {
        const nn = Nn(nxl, nzl);
        const wl = rgb(color, 0.7);
        const i0 = vert(a[0], y0, a[1], nn[0], 0, nn[1], PLAIN_U, PLAIN_V, wl[0], wl[1], wl[2]);
        const i1 = vert(b[0], y0, b[1], nn[0], 0, nn[1], PLAIN_U, PLAIN_V, wl[0], wl[1], wl[2]);
        const i2 = vert(apex[0], y0 + rise, apex[1], nn[0], 0, nn[1], PLAIN_U, PLAIN_V, wl[0], wl[1], wl[2]);
        tri(i0, i1, i2);
      }
      if (ridgeAlongX) {
        // eaves at z = +-hd, ridge along x at z = 0
        slope(T(-hw, hd), T(hw, hd), T(hw, 0), T(-hw, 0), 0, 1);
        slope(T(hw, -hd), T(-hw, -hd), T(-hw, 0), T(hw, 0), 0, -1);
        gableEnd(T(hw, hd), T(hw, -hd), T(hw, 0), 1, 0);
        gableEnd(T(-hw, -hd), T(-hw, hd), T(-hw, 0), -1, 0);
      } else {
        slope(T(hw, hd), T(hw, -hd), T(0, -hd), T(0, hd), 1, 0);
        slope(T(-hw, -hd), T(-hw, hd), T(0, hd), T(0, -hd), -1, 0);
        gableEnd(T(-hw, hd), T(hw, hd), T(0, hd), 0, 1);
        gableEnd(T(hw, -hd), T(-hw, -hd), T(0, -hd), 0, -1);
      }
    }

    // Flat polygon on the ground (ponds, blob ground). pts = [[x,z],...]
    function flatPoly(cx, cz, pts, y, color, k) {
      const c = rgb(color, k === undefined ? 1 : k);
      const centre = vert(cx, y, cz, 0, 1, 0, PLAIN_U, PLAIN_V, c[0], c[1], c[2]);
      const ids = pts.map(p => vert(p[0], y, p[1], 0, 1, 0, PLAIN_U, PLAIN_V, c[0], c[1], c[2]));
      for (let i = 0; i < ids.length; i++) tri(centre, ids[(i + 1) % ids.length], ids[i]);
    }

    function build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos.slice(0, n * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor.slice(0, n * 3), 3, true));
      g.setAttribute('uv', new THREE.BufferAttribute(uv.slice(0, n * 2), 2));
      g.setAttribute('color', new THREE.BufferAttribute(col.slice(0, n * 3), 3, true));
      g.setIndex(new THREE.BufferAttribute(idx.slice(0, ic), 1));
      g.computeBoundingSphere();
      g.computeBoundingBox();
      return g;
    }
    return { box, cyl, pyramid, gable, flatPoly, build, count: () => n };
  }

  // Cities are now several times larger, so each city is split into ~640 m tiles (one mesh per tile).
  // That lets the GPU skip tiles that are off-screen / outside the sun-shadow box, and lets us hide
  // tiles that are beyond the fog anyway.
  let CITY_TILES = [];
  const hash01 = (x, z) => { const n = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return n - Math.floor(n); };
  function makeTiledBatch(ox, oz, tile, det) {
    det = det || { tinyKeep: 1, cyl: true, pyrMin: 0, skipRes: 0 };
    const tiles = new Map();
    const base = makeCityBatch();                       // city-wide asphalt base
    function at(x, z) {
      const key = Math.floor((x - ox) / tile) + '_' + Math.floor((z - oz) / tile);
      let b = tiles.get(key);
      if (!b) { b = makeCityBatch(); tiles.set(key, b); }
      return b;
    }
    return {
      base,
      // lower graphics presets drop the tiny props / tree cones / posts (hash based, so layouts never change)
      box: (x, y0, z, ...r) => { if (det.tinyKeep < 1 && r[0] * r[2] < 9 && hash01(x, z) >= det.tinyKeep) return; at(x, z).box(x, y0, z, ...r); },
      cyl: (x, y0, z, ...r) => { if (!det.cyl) return; at(x, z).cyl(x, y0, z, ...r); },
      pyramid: (x, y0, z, ...r) => { if (r[0] * r[2] < det.pyrMin) return; at(x, z).pyramid(x, y0, z, ...r); },
      gable: (x, y0, z, ...r) => at(x, z).gable(x, y0, z, ...r),
      flatPoly: (x, z, ...r) => at(x, z).flatPoly(x, z, ...r),
      count() { let n = base.count(); tiles.forEach(b => { n += b.count(); }); return n; },
      build() {
        const out = [];
        const add = (b) => {
          if (b.count() === 0) return;
          const g = b.build(), c = g.boundingSphere.center;
          out.push({ geo: g, x: c.x, z: c.z, r: g.boundingSphere.radius });
        };
        add(base); tiles.forEach(add);
        return out;
      },
    };
  }
  const CITY_DRAW_DIST = 9800;   // tiles further than this are fully lost in the fog
  let _cityVisClock = 0;
  function updateCityTileVisibility(dt) {
    _cityVisClock -= dt;
    if (_cityVisClock > 0) return;
    _cityVisClock = 0.25;
    const px = camera.position.x, pz = camera.position.z;
    for (let i = 0; i < CITY_TILES.length; i++) {
      const t = CITY_TILES[i];
      t.mesh.visible = Math.hypot(px - t.x, pz - t.z) - t.r < Q.cityDraw;
    }
  }

  const CITY_PAL = {
    glass:    [0x6f9bb8, 0x7fb0c4, 0x5d7f9b, 0x8fb2c6, 0x4f7a96, 0x9bbccc],
    concrete: [0xc9c2b4, 0xb8b4aa, 0xd8d3c8, 0xa9a69e, 0xc4bdae, 0xd2cabb],
    dark:     [0x555e66, 0x6a737a, 0x4d555c, 0x7a8288],
    warm:     [0xb89f84, 0xc8a98a, 0xa88f78, 0xbfa58c, 0xcdb79c],
    wall:     [0xf0ead8, 0xe6d9bd, 0xd9cfbf, 0xf3f1ea, 0xcfc4a8, 0xd9b99b, 0xc8d1c8],
    roof:     [0xa6513a, 0x8f4a35, 0x6a4a3a, 0x4c5560, 0x7a7f84, 0x9a5c40, 0x5b4636],
    lawn:     [0x6f9a4f, 0x7aa356, 0x658f48, 0x82a85c],
    tree:     [0x3f7a35, 0x4c8a3c, 0x356b2f, 0x5a9444, 0x2f6330],
    flatRoof: [0x8d8f91, 0x9c9a94, 0x7f8386, 0xa8a49a],
    cars:     [0xc0392b, 0x2e6fb5, 0xeeeeee, 0x222222, 0x8e9aa3, 0xd9a426, 0x2b8a57],
    cont:     [0xb5442f, 0x2c5f9b, 0xd98b27, 0x3a7d44, 0x8a8f93, 0xc9c24a],
    fields:   [0x8da55a, 0xb5a85a, 0x7d9a4a, 0xa8b46a, 0x9aa04c, 0x6d8f46],
  };
  function pick(rnd, arr) { return arr[Math.floor(rnd() * arr.length) % arr.length]; }

  function* buildCityGen(cx, cz, name, size, downtown, meta, det) {
    size = size || 1;
    downtown = downtown || 1;
    meta = meta || {};
    const isMega = !!meta.mega;
    const isVillage = !!meta.village;
    const rng = cityRng(cityHash(name));
    const rnd = (a, b) => (a === undefined ? rng() : a + (b - a) * rng());
    const chance = (p) => rng() < p;

    const groundH = terrainHeightAt(cx, cz);
    const B = makeTiledBatch(cx, cz, 640, det);
    const Y0 = groundH; // everything is built relative to the plateau height
    const LOT_Y = 0.5;   // top of raised lots (sidewalks / lawns)

    // ---------- irregular outline ----------
    const R0 = meta.R || (440 * size * CITY_SCALE);
    const ph1 = rnd(0, 6.28), ph2 = rnd(0, 6.28), ph3 = rnd(0, 6.28);
    // slightly elongated (area-preserving ellipse) + lobed outline so cities are not perfect discs
    const stretch = isVillage ? 1 + rnd(0, 0.15) : 1 + rnd(0.05, 0.3), stAng = rnd(0, Math.PI);
    const ellipse = (th) => { const c = Math.cos(th - stAng), s = Math.sin(th - stAng); return 1 / Math.sqrt(c * c / stretch + s * s * stretch); };
    const blobR = (th) => R0 * (0.93 + 0.06 * Math.sin(2 * th + ph1) + 0.05 * Math.sin(3 * th + ph2) + 0.035 * Math.sin(5 * th + ph3)) * ellipse(th);
    const ndist = (x, z) => Math.hypot(x, z) / blobR(Math.atan2(z, x));

    // Skybound integration: deliberately omit the giant flat city disk. The seamless terrain texture remains visible beneath streets, yards, and individual lots.

    // world helpers: the batch stores WORLD coordinates, so add (cx, Y0, cz)
    const wx = (x) => cx + x, wz = (z) => cz + z;
    const bx = (x, y, z, w, h, d, yaw, color, o) => B.box(wx(x), Y0 + y, wz(z), w, h, d, yaw, color, o);
    const bc = (x, y, z, r, h, color, o) => B.cyl(wx(x), Y0 + y, wz(z), r, h, color, o);
    const bp = (x, y, z, w, h, d, color, yaw) => B.pyramid(wx(x), Y0 + y, wz(z), w, h, d, color, yaw);
    const bg = (x, y, z, w, d, rise, yaw, color, along) => B.gable(wx(x), Y0 + y, wz(z), w, d, rise, yaw, color, along);

    const runwayPad = isMega ? 340 : 180;
    // only airports that are actually close can block city lots (cheap early-out for the big grids)
    const nearAps = AIRPORTS.filter(ap => Math.hypot(ap.x - cx, ap.z - cz) < (ap.flatRadius || 1000) + R0 * 1.35 + 600);
    const blocked = nearAps.length === 0 ? () => false
      : (x, z) => nearAps.some(ap => getAirportRunways(ap).some(rw => pointInsideRunwayLocal(rw, cx + x - ap.x, cz + z - ap.z, runwayPad)));

    // ---------- districts ----------
    // Land use follows a believable radial pattern instead of random pie slices:
    //   downtown core -> mid-rise / commercial ring -> apartment belt -> low-density residential suburbs.
    // Wedge sectors still give each part of town its own street-grid orientation, and decide what a
    // direction becomes: ordinary suburbs, an industrial / port side, a commercial corridor or a green belt.
    const coreEnd = isVillage ? 0.0 : rnd(0.27, 0.34);
    const nSect = isVillage ? 3 : (size > 1.8 ? 8 : (size > 1.2 ? 7 : 6));
    // sector boundary angles
    const secAng = [];
    {
      const widths = [];
      let tot = 0;
      for (let i = 0; i < nSect; i++) { const w = rnd(0.7, 1.4); widths.push(w); tot += w; }
      let a = rnd(0, Math.PI * 2);
      for (let i = 0; i < nSect; i++) { secAng.push(a); a += (widths[i] / tot) * Math.PI * 2; }
      secAng.push(secAng[0] + Math.PI * 2);
    }
    const sectorTypes = [];   // flavour of each wedge
    {
      for (let i = 0; i < nSect; i++) sectorTypes.push(isVillage ? 'village' : 'suburb');
      if (!isVillage) {
        const order = [];
        for (let i = 0; i < nSect; i++) order.push(i);
        for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
        let k = 0;
        const give = (flavor, n) => { for (let j = 0; j < n && k < order.length; j++) sectorTypes[order[k++]] = flavor; };
        give('industrial', size > 1.6 ? 2 : 1);
        give('commercial', size > 1.3 ? 2 : 1);
        if (size >= 0.9) give('green', 1);
      }
    }

    const RING = isVillage ? 7 : 15;   // half-width of ring road / boulevard gaps (m)
    const coreR = (th) => coreEnd * blobR(th);

    function inWedge(x, z, s, margin) {
      const a1 = secAng[s], a2 = secAng[s + 1];
      const span = a2 - a1;
      let rel = Math.atan2(z, x) - a1;
      rel = ((rel % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      if (rel > span) return false;
      const dist = Math.hypot(x, z);
      return dist * Math.sin(Math.min(rel, Math.PI / 2)) >= margin &&
             dist * Math.sin(Math.min(span - rel, Math.PI / 2)) >= margin;
    }

    // expressway (bigger cities only)
    const hasExpressway = !isVillage && size >= 1.0;
    const exAng = rnd(0, Math.PI);
    const exDX = Math.cos(exAng), exDZ = Math.sin(exAng);
    const exHalf = R0 * 0.95;
    const exOffset = rnd(-0.12, 0.12) * R0;
    function expressDist(x, z) {
      // distance to the expressway segment
      const px = x - (-exDZ * exOffset), pz = z - (exDX * exOffset);
      const t = px * exDX + pz * exDZ;
      const tc = Math.max(-exHalf, Math.min(exHalf, t));
      return Math.hypot(px - exDX * tc, pz - exDZ * tc);
    }

    // block placement test: every corner must sit fully inside the patch
    function cornersOK(x, z, w, d, yaw, test) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const hw = w / 2, hd = d / 2;
      const pts = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd], [0, 0]];
      for (let i = 0; i < pts.length; i++) {
        const lx = pts[i][0], lz = pts[i][1];
        const px = x + lx * c + lz * s, pz = z - lx * s + lz * c;
        if (!test(px, pz)) return false;
        if (blocked(px, pz)) return false;
        if (hasExpressway && expressDist(px, pz) < 24) return false;
      }
      return true;
    }

    // generates variable-width block spans along one axis
    function spans(len, bMin, bMax, street, wideEvery, wideStreet) {
      const out = [];
      let t = -len;
      let k = 0;
      while (t < len) {
        const bw = rnd(bMin, bMax);
        out.push([t, t + bw]);
        k++;
        t += bw + ((k % wideEvery === 0) ? wideStreet : street);
      }
      // centre the layout
      const mid = (out[0][0] + out[out.length - 1][1]) / 2;
      return out.map(s => [s[0] - mid, s[1] - mid]);
    }

    // ---------- small builders ----------
    function pad(x, z, w, d, yaw, color, h) {
      bx(x, 0.3, z, w, h || (LOT_Y - 0.3), d, yaw, color, { facade: 1 });
    }
    function toWorld(bxc, bzc, yaw, lx, lz) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      return [bxc + lx * c + lz * s, bzc - lx * s + lz * c];
    }
    function tree(x, z, s) {
      s = s || 1;
      const c = pick(rng, CITY_PAL.tree);
      bx(x, LOT_Y, z, 0.7 * s, 2.2 * s, 0.7 * s, 0, 0x5a4332, { facade: 1, noTop: true });
      bp(x, LOT_Y + 1.6 * s, z, 4.6 * s, 6.2 * s, 4.6 * s, c, rnd(0, 1.5));
    }
    function roofClutter(x, z, w, d, yaw, topY, n) {
      for (let i = 0; i < n; i++) {
        const [px, pz] = toWorld(x, z, yaw, rnd(-w * 0.3, w * 0.3), rnd(-d * 0.3, d * 0.3));
        if (chance(0.3)) {
          bc(px, topY, pz, rnd(1.2, 2.2), rnd(2.5, 4), 0x9a9a98, { facade: 1, seg: 8 });
        } else {
          bx(px, topY, pz, rnd(2, 5), rnd(1.4, 3.2), rnd(2, 5), yaw, 0x6e7378, { facade: 1 });
        }
      }
    }

    let tallest = 40;
    function towerBody(x, z, w, d, h, yaw, style, color, glassy) {
      const base = LOT_Y;
      const o = { uoff: rnd(0, 1), cw: glassy ? 2.8 : 3.4, ch: glassy ? 3.4 : 3.8 };
      if (style === 'round') {
        const r = Math.min(w, d) * 0.5;
        bc(x, base, z, r, h, color, { uoff: rnd(0, 1), cw: 3.2, seg: 14 });
        bc(x, base + h, z, r * 0.62, h * 0.08, 0x8a8f94, { facade: 1, seg: 14 });
        bx(x, base + h * 1.08, z, 0.5, h * 0.14, 0.5, 0, 0x777b80, { facade: 1 });
        tallest = Math.max(tallest, h * 1.22);
      } else if (style === 'stepped') {
        // wedding-cake setbacks + spire
        const t1 = h * 0.58, t2 = h * 0.26, t3 = h * 0.16;
        bx(x, base, z, w, t1, d, yaw, color, o);
        bx(x, base + t1, z, w * 0.74, t2, d * 0.74, yaw, color, o);
        bx(x, base + t1 + t2, z, w * 0.5, t3, d * 0.5, yaw, color, o);
        bx(x, base + h, z, 0.6, h * 0.16, 0.6, 0, 0x8a8d90, { facade: 1 });
        tallest = Math.max(tallest, h * 1.16);
      } else if (style === 'twin') {
        const [x1, z1] = toWorld(x, z, yaw, -w * 0.24, 0);
        const [x2, z2] = toWorld(x, z, yaw, w * 0.24, 0);
        bx(x1, base, z1, w * 0.4, h, d * 0.8, yaw, color, o);
        bx(x2, base, z2, w * 0.4, h * rnd(0.82, 1), d * 0.8, yaw, color, o);
        const [xb, zb] = toWorld(x, z, yaw, 0, 0);
        bx(xb, base + h * 0.62, zb, w * 0.2, 3.5, d * 0.5, yaw, 0x9aa2a8, { facade: 1 });
        tallest = Math.max(tallest, h);
      } else if (style === 'crown') {
        bx(x, base, z, w, h, d, yaw, color, o);
        bx(x, base + h, z, w * 0.82, h * 0.05, d * 0.82, yaw, 0x2f3439, { facade: 1 });
        bp(x, base + h * 1.05, z, w * 0.7, h * 0.14, d * 0.7, 0x8f9a9f, yaw);
        tallest = Math.max(tallest, h * 1.2);
      } else {
        bx(x, base, z, w, h, d, yaw, color, o);
        if (h > 60 && chance(0.7)) bx(x, base + h, z, 0.5, rnd(8, 22), 0.5, 0, 0x9a9da0, { facade: 1 });
        else roofClutter(x, z, w, d, yaw, base + h, 3);
        tallest = Math.max(tallest, h + 12);
      }
    }

    // ---------- block fillers ----------
    function fillTower(x, z, w, d, yaw, nd) {
      pad(x, z, w, d, yaw, 0x9d9a92);
      const core = Math.max(0, 1 - nd / Math.max(coreEnd, 0.2));
      const maxH = (isMega ? 250 : 175) * downtown;
      let h = 55 + Math.pow(rng(), 1.7) * maxH * (0.35 + 0.65 * core);
      if (chance(0.06 + core * 0.1)) h *= 1.25;
      const styles = ['plain', 'plain', 'stepped', 'round', 'crown', 'twin'];
      const style = h > 90 ? pick(rng, styles) : (chance(0.2) ? 'round' : 'plain');
      const col = chance(0.55) ? pick(rng, CITY_PAL.glass) : pick(rng, chance(0.5) ? CITY_PAL.concrete : CITY_PAL.dark);
      const tw = w * rnd(0.55, 0.78), td = d * rnd(0.55, 0.78);
      towerBody(x, z, tw, td, h, yaw, style, col, CITY_PAL.glass.includes(col));
      if (chance(0.5)) { // trees around plaza corners
        for (let i = 0; i < 4; i++) {
          const [tx, tz] = toWorld(x, z, yaw, (i % 2 ? 1 : -1) * (w * 0.43), (i < 2 ? 1 : -1) * (d * 0.43));
          tree(tx, tz, 0.8);
        }
      }
    }

    function fillPodium(x, z, w, d, yaw, nd) {
      pad(x, z, w, d, yaw, 0x9d9a92);
      const ph = rnd(10, 24);
      bx(x, LOT_Y, z, w * 0.9, ph, d * 0.9, yaw, pick(rng, CITY_PAL.concrete), { uoff: rnd(0, 1), cw: 3.8, ch: 4.2 });
      roofClutter(x, z, w * 0.9, d * 0.9, yaw, LOT_Y + ph, 2);
      const n = chance(0.4) ? 2 : 1;
      const core = Math.max(0, 1 - nd / Math.max(coreEnd, 0.2));
      for (let i = 0; i < n; i++) {
        const [tx, tz] = n === 2 ? toWorld(x, z, yaw, (i ? 1 : -1) * w * 0.22, 0) : [x, z];
        const h = 45 + Math.pow(rng(), 1.4) * (isMega ? 190 : 130) * downtown * (0.3 + 0.7 * core);
        const base = LOT_Y;
        const col = chance(0.6) ? pick(rng, CITY_PAL.glass) : pick(rng, CITY_PAL.concrete);
        // sit tower on the podium roof
        const o = { uoff: rnd(0, 1), cw: 3.0, ch: 3.6 };
        const tw = w * (n === 2 ? 0.34 : rnd(0.4, 0.55)), td = d * rnd(0.4, 0.55);
        bx(tx, base + ph, tz, tw, h, td, yaw, col, o);
        tallest = Math.max(tallest, h + ph + 8);
        if (h > 100 && chance(0.6)) bx(tx, base + ph + h, tz, 0.5, rnd(8, 20), 0.5, 0, 0x9a9da0, { facade: 1 });
      }
    }

    function fillPerimeter(x, z, w, d, yaw) {
      pad(x, z, w, d, yaw, pick(rng, CITY_PAL.lawn));
      const t = rnd(13, 17);
      const base = pick(rng, CITY_PAL.concrete);
      const hs = [rnd(14, 38), rnd(14, 38), rnd(14, 38), rnd(14, 38)];
      const o = () => ({ uoff: rnd(0, 1), cw: 3.4, ch: 3.5 });
      let p = toWorld(x, z, yaw, 0, d / 2 - t / 2);
      bx(p[0], LOT_Y, p[1], w * 0.94, hs[0], t, yaw, base, o());
      p = toWorld(x, z, yaw, 0, -d / 2 + t / 2);
      bx(p[0], LOT_Y, p[1], w * 0.94, hs[1], t, yaw, base, o());
      p = toWorld(x, z, yaw, w / 2 - t / 2, 0);
      bx(p[0], LOT_Y, p[1], t, hs[2], d - 2 * t - 1, yaw, base, o());
      p = toWorld(x, z, yaw, -w / 2 + t / 2, 0);
      bx(p[0], LOT_Y, p[1], t, hs[3], d - 2 * t - 1, yaw, base, o());
      const ncourt = 2 + Math.floor(rng() * 3);
      for (let i = 0; i < ncourt; i++) {
        const q = toWorld(x, z, yaw, rnd(-w * 0.15, w * 0.15), rnd(-d * 0.12, d * 0.12));
        tree(q[0], q[1], 1.0);
      }
    }

    function fillCluster(x, z, w, d, yaw, nd) {
      pad(x, z, w, d, yaw, 0x9d9a92);
      const cols = 1 + Math.floor(rng() * 2), rows = 1 + Math.floor(rng() * 2);
      const cwid = w / (cols + 0.3), cdep = d / (rows + 0.3);
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        if (chance(0.12)) continue;
        const [px, pz] = toWorld(x, z, yaw, (i - (cols - 1) / 2) * (cwid + 4), (j - (rows - 1) / 2) * (cdep + 4));
        const h = rnd(14, 55) * (1 + (1 - nd) * 0.6);
        const bw = cwid * rnd(0.72, 0.92), bd = cdep * rnd(0.72, 0.92);
        const col = chance(0.35) ? pick(rng, CITY_PAL.glass) : pick(rng, CITY_PAL.concrete);
        bx(px, LOT_Y, pz, bw, h, bd, yaw, col, { uoff: rnd(0, 1) });
        roofClutter(px, pz, bw, bd, yaw, LOT_Y + h, 2);
        tallest = Math.max(tallest, h);
      }
    }

    function fillSlabs(x, z, w, d, yaw) {
      pad(x, z, w, d, yaw, pick(rng, CITY_PAL.lawn));
      const n = 3 + Math.floor(rng() * 3);
      const h = rnd(14, 30);
      const col = pick(rng, CITY_PAL.wall);
      const sd = 12.5;
      const gap = (d - n * sd) / (n + 1);
      for (let i = 0; i < n; i++) {
        const lz = -d / 2 + gap * (i + 1) + sd * (i + 0.5);
        const [px, pz] = toWorld(x, z, yaw, 0, lz);
        const sw = w * rnd(0.55, 0.85);
        bx(px, LOT_Y, pz, sw, h, sd, yaw, col, { uoff: rnd(0, 1), cw: 3.2, ch: 3.2 });
        tallest = Math.max(tallest, h);
        if (chance(0.5)) {
          const [tx, tz] = toWorld(x, z, yaw, rnd(-w * 0.4, w * 0.4), lz + sd * 0.5 + gap * 0.5);
          tree(tx, tz, 0.9);
        }
      }
    }

    function fillHouses(x, z, w, d, yaw, density) {
      const lawn = pick(rng, CITY_PAL.lawn);
      pad(x, z, w, d, yaw, lawn);
      const lotW = rnd(12, 15) / Math.max(0.6, density);
      const rows = d > 70 ? 3 : 2;
      const cols = Math.max(1, Math.floor(w / lotW));
      const cdep = d / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (rng() > density) { if (chance(0.7)) { const [tx, tz] = toWorld(x, z, yaw, -w / 2 + (c + 0.5) * (w / cols), -d / 2 + (r + 0.5) * cdep); tree(tx, tz, 1.1); } continue; }
          const lx = -w / 2 + (c + 0.5) * (w / cols) + rnd(-1, 1);
          const lz = -d / 2 + (r + 0.5) * cdep + rnd(-1, 1);
          const [hx, hz] = toWorld(x, z, yaw, lx, lz);
          const hw = rnd(7.5, 10.5), hd = rnd(6.5, 9);
          const hh = rnd(3, 5.5);
          const wall = pick(rng, CITY_PAL.wall);
          const alongX = hw >= hd ? chance(0.85) : chance(0.15);
          bx(hx, LOT_Y, hz, hw, hh, hd, yaw, wall, { noTop: true, uoff: rnd(0, 1), cw: 3.2, ch: 3.0 });
          bg(hx, LOT_Y + hh, hz, hw, hd, rnd(1.8, 3), yaw, pick(rng, CITY_PAL.roof), alongX);
          if (chance(0.45)) {
            const [px, pz] = toWorld(x, z, yaw, lx + rnd(-5, 5), lz + (lz > 0 ? 1 : -1) * rnd(5, 7));
            tree(px, pz, rnd(0.8, 1.2));
          }
          if (chance(0.07)) {
            const [px, pz] = toWorld(x, z, yaw, lx + (lx > 0 ? -1 : 1) * 7, lz + (lz > 0 ? 1 : -1) * 6);
            bx(px, LOT_Y, pz, 3.2, 0.25, 6, yaw, 0x4aa8d8, { facade: 1 });
          }
        }
      }
    }

    function fillWarehouse(x, z, w, d, yaw) {
      pad(x, z, w, d, yaw, pick(rng, [0x86857f, 0x777973, 0x8d8a83]));
      const kind = rng();
      if (kind < 0.3) {
        // container yard
        const rows = Math.max(2, Math.floor(d / 14));
        const cols = Math.max(2, Math.floor(w / 15));
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          if (chance(0.15)) continue;
          const [px, pz] = toWorld(x, z, yaw, -w / 2 + (c + 0.5) * (w / cols), -d / 2 + (r + 0.5) * (d / rows));
          const stack = 1 + Math.floor(rng() * 3);
          const col = pick(rng, CITY_PAL.cont);
          for (let s = 0; s < stack; s++) bx(px, LOT_Y + s * 2.6, pz, 12, 2.5, 2.5, yaw, col, { facade: 1 });
        }
        // gantry crane
        const [gx, gz] = toWorld(x, z, yaw, 0, d / 2 - 4);
        bx(gx, LOT_Y, gz, w * 0.8, 1.2, 1.2, yaw, 0xd86a2b, { facade: 1 });
        const [g1x, g1z] = toWorld(x, z, yaw, -w * 0.4, d / 2 - 4);
        const [g2x, g2z] = toWorld(x, z, yaw, w * 0.4, d / 2 - 4);
        bx(g1x, LOT_Y, g1z, 1.5, 22, 1.5, yaw, 0xd86a2b, { facade: 1 });
        bx(g2x, LOT_Y, g2z, 1.5, 22, 1.5, yaw, 0xd86a2b, { facade: 1 });
        bx(gx, LOT_Y + 22, gz, w * 0.82, 1.6, 2.2, yaw, 0xd86a2b, { facade: 1 });
      } else {
        const n = chance(0.5) ? 2 : 1;
        for (let i = 0; i < n; i++) {
          const bw = w * (n === 2 ? 0.8 : rnd(0.55, 0.8)), bd = (d * (n === 2 ? 0.34 : rnd(0.4, 0.6)));
          const [px, pz] = toWorld(x, z, yaw, n === 2 ? 0 : -w * 0.05, n === 2 ? (i ? 1 : -1) * d * 0.26 : -d * 0.12);
          const h = rnd(8, 15);
          bx(px, LOT_Y, pz, bw, h, bd, yaw, pick(rng, [0xcfd2d4, 0xb9bfc4, 0xd8cdb4, 0xa9b3ba]), { facade: 1, roof: pick(rng, CITY_PAL.flatRoof) });
          // roof ribs
          const ribs = Math.floor(bw / 14);
          for (let k = 0; k < ribs; k++) {
            const [qx, qz] = toWorld(px, pz, yaw, -bw / 2 + (k + 0.5) * (bw / ribs), 0);
            bx(qx, LOT_Y + h, qz, 1.6, 0.6, bd * 0.9, yaw, 0x8a8f93, { facade: 1 });
          }
          tallest = Math.max(tallest, h);
        }
        if (chance(0.5)) { // silos / tanks
          const k = 2 + Math.floor(rng() * 3);
          for (let i = 0; i < k; i++) {
            const [sx, sz] = toWorld(x, z, yaw, w * 0.34 + (i % 2) * 11, d * 0.2 - Math.floor(i / 2) * 12);
            const sh = rnd(14, 28);
            bc(sx, LOT_Y, sz, rnd(4, 6), sh, pick(rng, [0xdadada, 0xc8c8c4, 0xb9c2c8]), { facade: 1, seg: 12 });
            tallest = Math.max(tallest, sh);
          }
        }
        // trucks
        for (let i = 0; i < 5; i++) {
          const [tx, tz] = toWorld(x, z, yaw, rnd(-w * 0.45, w * 0.45), d * 0.38 + rnd(-3, 3));
          bx(tx, LOT_Y, tz, 9, 3.2, 2.6, yaw, pick(rng, [0xeeeeee, 0xd9d9d9, 0x2e6fb5, 0xc0392b]), { facade: 1 });
        }
      }
    }

    function fillMall(x, z, w, d, yaw) {
      pad(x, z, w, d, yaw, 0x5b5f62);
      const bw = w * rnd(0.45, 0.6), bd = d * rnd(0.3, 0.42);
      const [px, pz] = toWorld(x, z, yaw, 0, -d * 0.28);
      bx(px, LOT_Y, pz, bw, 9, bd, yaw, pick(rng, [0xe3d9c5, 0xcfd6d9, 0xd9b99b]), { facade: 1, roof: 0x9c9a94 });
      // parking stalls + cars
      const rows = 3, cols = Math.floor(w / 6.5);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        if (chance(0.45)) continue;
        const [cxp, czp] = toWorld(x, z, yaw, -w / 2 + (c + 0.5) * (w / cols), d * 0.1 + r * 11);
        bx(cxp, LOT_Y, czp, 2, 1.4, 4.4, yaw, pick(rng, CITY_PAL.cars), { facade: 1 });
      }
    }

    function fillPark(x, z, w, d, yaw, nd) {
      const lawn = 0x4f8a3f;
      pad(x, z, w, d, yaw, lawn);
      const kind = rng();
      if (kind < 0.35 && Math.min(w, d) > 70) {
        // pond
        const pts = [];
        const rx = w * 0.26, rz = d * 0.22;
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2;
          const [qx, qz] = toWorld(x, z, yaw, Math.cos(a) * rx * rnd(0.85, 1.1), Math.sin(a) * rz * rnd(0.85, 1.1));
          pts.push([wx(qx), wz(qz)]);
        }
        B.flatPoly(wx(x), wz(z), pts, Y0 + LOT_Y + 0.08, 0x3f7fb0);
      } else if (kind < 0.6 && Math.min(w, d) > 80 && size > 0.9) {
        // sports ground with running track
        const tw = Math.min(w, d) * 0.62;
        bx(x, LOT_Y, z, tw * 1.25, 0.15, tw * 0.75, yaw, 0xb4553a, { facade: 1 });
        bx(x, LOT_Y + 0.12, z, tw * 1.05, 0.15, tw * 0.55, yaw, 0x4f9a46, { facade: 1 });
      }
      // crossing paths
      bx(x, LOT_Y, z, w * 0.95, 0.12, 3, yaw + 0.5, 0xd2c8a8, { facade: 1, noTop: false });
      bx(x, LOT_Y + 0.03, z, w * 0.95, 0.12, 3, yaw - 0.55, 0xd2c8a8, { facade: 1 });
      const nt = Math.min(70, Math.floor((w * d) / 700));
      for (let i = 0; i < nt; i++) {
        const [tx, tz] = toWorld(x, z, yaw, rnd(-w * 0.46, w * 0.46), rnd(-d * 0.46, d * 0.46));
        tree(tx, tz, rnd(0.9, 1.5));
      }
    }

    function fillPlaza(x, z, w, d, yaw) {
      pad(x, z, w, d, yaw, 0xc4c0b4);
      bc(x, LOT_Y, z, Math.min(w, d) * 0.16, 1.0, 0x9a9890, { facade: 1, seg: 16 });
      bc(x, LOT_Y + 0.9, z, Math.min(w, d) * 0.12, 0.3, 0x4aa8d8, { facade: 1, seg: 16 });
      if (chance(0.5)) bx(x, LOT_Y, z, 2.2, 28, 2.2, yaw + 0.7, 0xc9c2b4, { facade: 1 });
      for (let i = 0; i < 6; i++) {
        const [tx, tz] = toWorld(x, z, yaw, rnd(-w * 0.42, w * 0.42), rnd(-d * 0.42, d * 0.42));
        tree(tx, tz, 1.0);
      }
    }

    function fillGarage(x, z, w, d, yaw) {
      pad(x, z, w, d, yaw, 0x777a7d);
      const bw = w * 0.82, bd = d * 0.7;
      const floors = 4 + Math.floor(rng() * 4);
      const h = floors * 3.2;
      bx(x, LOT_Y, z, bw, h, bd, yaw, 0x9a9d9f, { facade: 1, roof: 0x7e8184 });
      // horizontal decks
      for (let f = 1; f < floors; f++) {
        bx(x, LOT_Y + f * 3.2 - 0.2, z, bw + 0.5, 0.5, bd + 0.5, yaw, 0x7a7d80, { facade: 1, noTop: true });
      }
      tallest = Math.max(tallest, h);
    }

    function fillField(x, z, w, d, yaw) {
      pad(x, z, w, d, yaw, pick(rng, CITY_PAL.fields));
      if (chance(0.5)) { // crop stripes
        const n = Math.floor(w / 9);
        for (let i = 0; i < n; i++) {
          const [sx, sz] = toWorld(x, z, yaw, -w / 2 + (i + 0.5) * (w / n), 0);
          bx(sx, LOT_Y, sz, 3.2, 0.12, d * 0.94, yaw, 0x000000 + pick(rng, CITY_PAL.fields), { facade: 1 });
        }
      }
      if (chance(0.3)) {
        const [bxp, bzp] = toWorld(x, z, yaw, w * 0.3, d * 0.3);
        bx(bxp, LOT_Y, bzp, 10, 5, 14, yaw, 0xa6513a, { facade: 1, noTop: true });
        bg(bxp, LOT_Y + 5, bzp, 10, 14, 3, yaw, 0x777a7d, false);
      }
      const nt = Math.floor(rnd(0, 6));
      for (let i = 0; i < nt; i++) {
        const [tx, tz] = toWorld(x, z, yaw, rnd(-w * 0.48, w * 0.48), rnd(-d * 0.48, d * 0.48));
        tree(tx, tz, rnd(1, 1.5));
      }
    }

    function fillChurch(x, z, w, d, yaw) {
      pad(x, z, w, d, yaw, 0x6f9a4f);
      bx(x, LOT_Y, z, 9, 7, 18, yaw, 0xe6d9bd, { noTop: true, facade: 1 });
      bg(x, LOT_Y + 7, z, 9, 18, 3.2, yaw, 0x6a4a3a, false);
      const [sx, sz] = toWorld(x, z, yaw, 0, 11);
      bx(sx, LOT_Y, sz, 4.5, 16, 4.5, yaw, 0xe6d9bd, { facade: 1 });
      bp(sx, LOT_Y + 16, sz, 5.2, 11, 5.2, 0x4c5560, yaw);
      tallest = Math.max(tallest, 30);
    }

    function fillStadium(x, z, w, d, yaw) {
      pad(x, z, w, d, yaw, 0x8f8f88);
      const rx = w * 0.4, rz = d * 0.36;
      const N = 26;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        const [px, pz] = toWorld(x, z, yaw, Math.cos(a) * rx, Math.sin(a) * rz);
        const segLen = Math.hypot(Math.sin(a) * rx, Math.cos(a) * rz) * (Math.PI * 2 / N) * 1.1;
        const ang = yaw - Math.atan2(Math.cos(a) * rz, -Math.sin(a) * rx);
        bx(px, LOT_Y, pz, segLen, 18, 12, ang, 0xcfd2d4, { facade: 1, roof: 0x9a9fa3 });
        const [qx, qz] = toWorld(x, z, yaw, Math.cos(a) * rx * 0.86, Math.sin(a) * rz * 0.86);
        bx(qx, LOT_Y, qz, segLen, 10, 9, ang, 0x9aa0a6, { facade: 1, roof: 0x7a7f84 });
      }
      bx(x, LOT_Y, z, rx * 1.45, 0.2, rz * 1.4, yaw, 0x4fa04a, { facade: 1 });
      for (let i = 0; i < 4; i++) {
        const [mx, mz] = toWorld(x, z, yaw, (i % 2 ? 1 : -1) * rx * 1.05, (i < 2 ? 1 : -1) * rz * 1.05);
        bx(mx, LOT_Y, mz, 1.4, 38, 1.4, 0, 0x777b80, { facade: 1 });
      }
      tallest = Math.max(tallest, 40);
    }

    // ---------- block dispatch ----------
    let stadiumPlaced = false;
    let plazaCount = 0;
    function fillBlock(blk, zone, nd) {
      // lower presets leave a share of the outer suburban lots as open fields
      if (det && det.skipRes > 0 && zone === 'residential' && nd > 0.62 && hash01(blk.x, blk.z) < det.skipRes) { fillField(blk.x, blk.z, blk.w, blk.d, blk.yaw); return; }
      const { x, z, w, d, yaw } = blk;
      switch (zone) {
        case 'core': {
          const r = rng();
          if (r < 0.46) fillTower(x, z, w, d, yaw, nd);
          else if (r < 0.74) fillPodium(x, z, w, d, yaw, nd);
          else if (r < 0.86) fillCluster(x, z, w, d, yaw, nd);
          else if (r < 0.93 && plazaCount < 3) { fillPlaza(x, z, w, d, yaw); plazaCount++; }
          else if (r < 0.97) fillGarage(x, z, w, d, yaw);
          else fillPark(x, z, w, d, yaw, nd);
          break;
        }
        case 'midtown': {
          const r = rng();
          if (r < 0.2) fillPerimeter(x, z, w, d, yaw);
          else if (r < 0.46) fillCluster(x, z, w, d, yaw, nd);
          else if (r < 0.62) fillPodium(x, z, w, d, yaw, nd + 0.1);
          else if (r < 0.72) fillTower(x, z, w, d, yaw, nd + 0.15);
          else if (r < 0.82) fillSlabs(x, z, w, d, yaw);
          else if (r < 0.9) fillGarage(x, z, w, d, yaw);
          else if (r < 0.96) fillPark(x, z, w, d, yaw, nd);
          else fillPlaza(x, z, w, d, yaw);
          break;
        }
        case 'residential':
          if (nd > 0.93 && chance(0.55)) fillField(x, z, w, d, yaw);
          else if (chance(0.06)) fillPark(x, z, w, d, yaw, nd);
          else fillHouses(x, z, w, d, yaw, nd > 0.8 ? 0.62 : 0.92);
          break;
        case 'apartments':
          if (nd > 0.88) fillHouses(x, z, w, d, yaw, 0.7);
          else if (chance(0.15)) fillPerimeter(x, z, w, d, yaw);
          else if (chance(0.1)) fillPark(x, z, w, d, yaw, nd);
          else fillSlabs(x, z, w, d, yaw);
          break;
        case 'industrial':
          if (nd > 0.94 && chance(0.4)) fillField(x, z, w, d, yaw);
          else fillWarehouse(x, z, w, d, yaw);
          break;
        case 'commercial':
          if (chance(0.45)) fillMall(x, z, w, d, yaw);
          else if (chance(0.5)) fillCluster(x, z, w, d, yaw, nd + 0.25);
          else fillGarage(x, z, w, d, yaw);
          break;
        case 'park':
          if (!stadiumPlaced && size >= 1.0 && w > 90 && d > 90) { fillStadium(x, z, w, d, yaw); stadiumPlaced = true; }
          else if (chance(0.15)) fillHouses(x, z, w, d, yaw, 0.6);
          else fillPark(x, z, w, d, yaw, nd);
          break;
        case 'village':
          if (blk.center) fillChurch(x, z, w, d, yaw);
          else if (nd > 0.85 && chance(0.6)) fillField(x, z, w, d, yaw);
          else fillHouses(x, z, w, d, yaw, 0.62);
          break;
        default:
          fillHouses(x, z, w, d, yaw, 0.8);
      }
    }

    // ---------- patch generation ----------
    function* layPatch(angle, bMin, bMax, dMin, dMax, street, wideEvery, wideStreet, test, zoneFn, rad) {
      const L = R0 * 1.25;
      const xs = spans(L, bMin, bMax, street, wideEvery, wideStreet);
      const zs = spans(L, dMin, dMax, street, wideEvery + 1, wideStreet);
      const c = Math.cos(angle), s = Math.sin(angle);
      let placed = 0;
      for (let i = 0; i < xs.length; i++) {
        yield;   // time-slice: give the frame back regularly
        for (let j = 0; j < zs.length; j++) {
          const u = (xs[i][0] + xs[i][1]) / 2, v = (zs[j][0] + zs[j][1]) / 2;
          const w = xs[i][1] - xs[i][0], d = zs[j][1] - zs[j][0];
          const px = u * c + v * s, pz = -u * s + v * c;
          if (rad) { const dd = Math.hypot(px, pz); if (dd < rad[0] || dd > rad[1]) continue; }   // outside this land-use band
          // shrink the block towards its centre until it fits the district outline
          let f = 1, fit = false;
          for (let attempt = 0; attempt < 4; attempt++) {
            if (cornersOK(px, pz, w * f, d * f, angle, test)) { fit = true; break; }
            f *= 0.8;
          }
          if (!fit || w * f < 24 || d * f < 24) continue;
          const nd = ndist(px, pz);
          const blk = { x: px, z: pz, w: w * f, d: d * f, yaw: angle };
          const zone = zoneFn(nd, px, pz);
          if (zone) { fillBlock(blk, zone, nd); placed++; }
        }
      }
      return placed;
    }

    if (!isVillage) {
      // core street grid
      const coreAng = rnd(0, Math.PI / 2);
      yield* layPatch(
        coreAng, 46, 76, 44, 66, 9, 4, 20,
        (x, z) => Math.hypot(x, z) <= coreR(Math.atan2(z, x)) - RING,
        (nd) => (nd < coreEnd * 0.5 ? 'core' : (nd < coreEnd * 0.82 ? (chance(0.55) ? 'core' : 'midtown') : 'midtown'))
      );
    }

    // block geometry per land use (metres)
    const LU = {
      residential: { bw: [50, 66],   bd: [42, 54],   street: 8,  wideEvery: 6, wideStreet: 16 },
      apartments:  { bw: [70, 96],   bd: [60, 84],   street: 10, wideEvery: 5, wideStreet: 18 },
      industrial:  { bw: [90, 130],  bd: [70, 100],  street: 12, wideEvery: 3, wideStreet: 20 },
      commercial:  { bw: [80, 115],  bd: [70, 100],  street: 11, wideEvery: 5, wideStreet: 18 },
      midtown:     { bw: [58, 84],   bd: [50, 72],   street: 10, wideEvery: 4, wideStreet: 20 },
      park:        { bw: [110, 170], bd: [100, 150], street: 9,  wideEvery: 5, wideStreet: 16 },
      village:     { bw: [60, 84],   bd: [52, 72],   street: 9,  wideEvery: 5, wideStreet: 22 },
    };
    // radial bands (as fractions of the city radius) for each wedge flavour
    const bandsFor = (flavor) => {
      const e1 = coreEnd + rnd(0.17, 0.22);        // end of the inner mixed ring
      if (flavor === 'village') return [{ t0: 0, t1: 1, lu: 'village', zone: () => 'village' }];
      if (flavor === 'industrial') return [
        { t0: coreEnd, t1: e1, lu: 'commercial', zone: () => (chance(0.35) ? 'midtown' : 'commercial') },
        { t0: e1, t1: 1.0, lu: 'industrial', zone: () => 'industrial' },
      ];
      if (flavor === 'commercial') {
        const e2 = rnd(0.58, 0.68), e3 = e2 + rnd(0.12, 0.18);
        return [
          { t0: coreEnd, t1: e2, lu: 'commercial', zone: () => (chance(0.3) ? 'midtown' : 'commercial') },
          { t0: e2, t1: e3, lu: 'apartments', zone: () => 'apartments' },
          { t0: e3, t1: 1.0, lu: 'residential', zone: () => 'residential' },
        ];
      }
      if (flavor === 'green') {
        const e3 = e1 + rnd(0.2, 0.28);
        return [
          { t0: coreEnd, t1: e1, lu: 'apartments', zone: () => 'apartments' },
          { t0: e1, t1: e3, lu: 'park', zone: () => 'park' },
          { t0: e3, t1: 1.0, lu: 'residential', zone: () => 'residential' },
        ];
      }
      const e2 = rnd(0.55, 0.64);                           // ordinary suburban wedge
      return [
        { t0: coreEnd, t1: e1, lu: 'midtown', zone: () => (chance(0.22) ? 'commercial' : 'midtown') },
        { t0: e1, t1: e2, lu: 'apartments', zone: () => 'apartments' },
        { t0: e2, t1: 1.0, lu: 'residential', zone: () => 'residential' },
      ];
    };
    // wavy ring borders + the possible radius range, for fast rejection
    const wk1 = 5 / R0, wk2 = 4.3 / R0, wk3 = 2.7 / R0;
    const warp = (x, z) => 0.035 * Math.sin(x * wk1 + ph1) + 0.03 * Math.sin(z * wk2 + ph2) + 0.025 * Math.sin((x - z) * wk3 + ph3);
    let bRmin = 1e9, bRmax = 0;
    for (let i = 0; i < 64; i++) { const r = blobR((i / 64) * Math.PI * 2); bRmin = Math.min(bRmin, r); bRmax = Math.max(bRmax, r); }

    // outer districts: every wedge gets a street grid of its own orientation, split into radial land-use bands
    for (let s = 0; s < nSect; s++) {
      const flavor = sectorTypes[s];
      const mid = (secAng[s] + secAng[s + 1]) / 2;
      const skew = chance(0.35) ? Math.PI / 4 : 0;
      const ang = mid + skew + rnd(-0.12, 0.12);
      for (const band of bandsFor(flavor)) {
        const g = LU[band.lu];
        const t0 = band.t0, t1 = band.t1;
        yield* layPatch(
          ang, g.bw[0], g.bw[1], g.bd[0], g.bd[1], g.street, g.wideEvery, g.wideStreet,
          (x, z) => {
            const dist = Math.hypot(x, z);
            const th = Math.atan2(z, x);
            const br = blobR(th);
            if (dist > br * 0.955) return false;
            if (!isVillage) {
              if (dist < coreR(th) + RING) return false;
              const nd = dist / br + warp(x, z);
              if (nd < t0 + RING * 0.5 / br || nd > t1 - RING * 0.5 / br) return false;   // keep a ring road between land uses
            } else if (dist < 48) return false;
            return inWedge(x, z, s, RING);
          },
          band.zone,
          [Math.max(0, (t0 - 0.1) * bRmin - 100), (t1 + 0.1) * bRmax + 100]
        );
      }
    }

    if (isVillage) {
      // village green + church in the middle
      fillChurch(0, 0, 40, 36, rnd(0, 3));
    }

    // ---------- village main roads ----------
    if (isVillage) {
      const va = rnd(0, Math.PI);
      bx(0, 0.32, 0, R0 * 1.8, 0.1, 7, -va, 0x45494c, { facade: 1 });
      bx(0, 0.34, 0, R0 * 1.3, 0.1, 6, -va - Math.PI / 2 + rnd(-0.3, 0.3), 0x45494c, { facade: 1 });
      bx(0, 0.4, 0, R0 * 1.7, 0.08, 0.5, -va, 0xe8c94a, { facade: 1 });
    }

    // ---------- ring road + boulevard markings ----------
    if (!isVillage) {
      // ring road centre line (dashed yellow)
      const NR = 90;
      for (let i = 0; i < NR; i += 2) {
        const a0 = (i / NR) * Math.PI * 2, a1 = ((i + 1) / NR) * Math.PI * 2;
        const r0 = coreR(a0), r1 = coreR(a1);
        const x0 = Math.cos(a0) * r0, z0 = Math.sin(a0) * r0, x1 = Math.cos(a1) * r1, z1 = Math.sin(a1) * r1;
        const am = (a0 + a1) / 2;
        if (!blocked((x0 + x1) / 2, (z0 + z1) / 2) && !(hasExpressway && expressDist((x0 + x1) / 2, (z0 + z1) / 2) < 16)) {
          bx((x0 + x1) / 2, 0.32, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) * 0.92, 0.1, 0.9, -Math.atan2(z1 - z0, x1 - x0), 0xe8c94a, { facade: 1 });
        }
      }
      // radial boulevards along sector borders (dashed centre)
      for (let s = 0; s < nSect; s++) {
        const a = secAng[s];
        const cxr = Math.cos(a), czr = Math.sin(a);
        const r0 = coreR(a) + RING, r1 = blobR(a) * 0.99;
        let ok = true;
        for (let t = r0; t < r1; t += 14) {
          const mx = cxr * (t + 4), mz = czr * (t + 4);
          if (blocked(mx, mz) || (hasExpressway && expressDist(mx, mz) < 16)) continue;
          bx(mx, 0.32, mz, 8, 0.1, 0.9, -a, 0xe8c94a, { facade: 1 });
          // street trees alongside
          if ((Math.round(t / 14) % 2) === 0) {
            const nx = -czr, nz = cxr;
            tree(mx + nx * (RING - 3), mz + nz * (RING - 3), 0.9);
            tree(mx - nx * (RING - 3), mz - nz * (RING - 3), 0.9);
          }
        }
      }
    }

    // ---------- elevated expressway ----------
    if (hasExpressway) {
      const seg = 22;
      const topY = 10;
      const rampLen = 120;
      const ox = -exDZ * exOffset, oz = exDX * exOffset;
      const yawE = Math.PI / 2 - exAng;           // box local Z runs along the road
      const slope = Math.atan((topY - 1.2) / rampLen);
      const nx = -exDZ, nz = exDX;                // sideways unit vector
      for (let t = -exHalf; t < exHalf; t += seg) {
        const tm = t + seg / 2;
        const px = ox + exDX * tm, pz = oz + exDZ * tm;
        if (blocked(px, pz)) continue;
        const edge = Math.min(tm + exHalf, exHalf - tm);
        const k = Math.max(0, Math.min(1, edge / rampLen));
        const hgt = 1.2 + (topY - 1.2) * k;
        const onRamp = edge < rampLen - seg * 0.5;
        const pitch = onRamp ? (tm < 0 ? -slope : slope) : 0;
        bx(px, hgt - 0.6, pz, 17, 1.2, seg + 0.8, yawE, 0xb2b4b6, { facade: 1, roof: 0x2f3336, pitch });
        bx(px + nx * 8.2, hgt + 0.1, pz + nz * 8.2, 0.35, 0.9, seg + 0.8, yawE, 0xa8aaac, { facade: 1, pitch });
        bx(px - nx * 8.2, hgt + 0.1, pz - nz * 8.2, 0.35, 0.9, seg + 0.8, yawE, 0xa8aaac, { facade: 1, pitch });
        if (Math.round(tm / seg) % 3 === 0 && hgt > 3.5) {
          bx(px, 0.3, pz, 2.6, hgt - 0.9, 2.6, yawE, 0x9a9c9e, { facade: 1 });
        }
        if (k >= 1 && Math.round(tm / seg) % 2 === 0) {
          bx(px, hgt + 0.62, pz, 0.5, 0.08, 7, yawE, 0xffffff, { facade: 1 });
        }
      }
    }

    // ---------- finalise ----------
    const cityGroup = new THREE.Group();
    const tiles = [];
    B.build().forEach((part) => {
      const mesh = new THREE.Mesh(part.geo, cityMat);
      mesh.castShadow = true;
      mesh.frustumCulled = true;
      cityGroup.add(mesh);
      tiles.push({ mesh, x: part.x, z: part.z, r: part.r });
    });

    const label = makeLabelSprite(name, isVillage ? 'VILLAGE' : (isMega ? 'MEGA CITY' : 'DENSE CITY'));
    label.position.set(cx, groundH + Math.max(165 * downtown * Math.min(1.8, CITY_SCALE * 0.8), tallest + 60), cz);
    cityGroup.add(label);

    return { group: cityGroup, tiles, vertices: B.count(), tallest };
  }

  // ----------------------------------------------------------------
  // City streaming: cities are built lazily (time-sliced, a few ms per frame) when the camera comes
  // within range and disposed again when far away. This keeps phones' memory and start-up time low;
  // the graphics preset decides detail, load distance and the vertex budget.
  // ----------------------------------------------------------------
  const CITY_STATS = [];
  const cityRecs = CITIES.map((c) => ({ c, state: 'idle', group: null, tiles: [], vertices: 0 }));
  let cityJob = null, cityBuiltDet = null, streamBoost = 0, _cityStreamClock = 0;

  function unloadCity(rec) {
    if (cityJob && cityJob.rec === rec) cityJob = null;
    if (rec.group) {
      scene.remove(rec.group);
      rec.group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.isSprite && o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
      });
    }
    const mine = new Set(rec.tiles);
    CITY_TILES = CITY_TILES.filter((t) => !mine.has(t));
    rec.group = null; rec.tiles = []; rec.vertices = 0; rec.state = 'idle';
  }
  function unloadAllCities() { cityRecs.forEach(unloadCity); cityJob = null; }
  function residentVerts() { let n = 0; cityRecs.forEach((r) => { n += r.vertices; }); return n; }
  function finishCityJob(out) {
    const rec = cityJob.rec;
    rec.group = out.group; rec.tiles = out.tiles; rec.vertices = out.vertices; rec.state = 'built';
    scene.add(out.group); out.tiles.forEach((t) => CITY_TILES.push(t));
    CITY_STATS[CITIES.indexOf(rec.c)] = { vertices: out.vertices, tallest: out.tallest };
    cityJob = null;
  }
  function startCityJob(rec) {
    const c = rec.c;
    rec.state = 'building';
    cityBuiltDet = Q.city;
    cityJob = { rec, gen: buildCityGen(c.x, c.z, c.name, c.size, c.downtown, c, Q.city) };
  }
  function runCityJob(budgetMs) {
    const t0 = performance.now();
    while (cityJob && performance.now() - t0 < budgetMs) {
      const r = cityJob.gen.next();
      if (r.done) finishCityJob(r.value);
    }
  }
  function updateCityStreaming(dt) {
    _cityStreamClock -= dt;
    if (streamBoost > 0) streamBoost -= dt;
    if (!cityJob && _cityStreamClock <= 0) {
      _cityStreamClock = 0.4;
      const px = camera.position.x, pz = camera.position.z;
      let best = null, bd = Infinity;
      for (const rec of cityRecs) {
        const d = Math.hypot(rec.c.x - px, rec.c.z - pz) - rec.c.R * 1.2;
        if (rec.state === 'built' && d > Q.cityLoad + 3500) unloadCity(rec);
        else if (rec.state === 'idle' && d < Q.cityLoad && d < bd) { bd = d; best = rec; }
      }
      const est = best ? Math.PI * best.c.R * best.c.R * 0.033 * (0.45 + 0.55 * Math.min(1, Q.city.skipRes < 0.2 ? 1 : 0.6)) : 0;
      if (best && residentVerts() + est < Q.cityVerts) startCityJob(best);
    }
    if (cityJob) runCityJob((gameState === 'menu' || streamBoost > 0) ? 22 : (IS_TOUCH ? 5 : 8));
  }
  // builds every city right now (used by tests / "preload" tools)
  function forceBuildAllCities() {
    cityRecs.forEach((rec) => { if (rec.state === 'idle') { startCityJob(rec); while (cityJob) runCityJob(1e9); } });
  }

  // ================================================================
  // Trees — three distinct species placed by biome, each instanced for
  // performance, with a mottled canvas texture on the foliage material
  // so the canopies read as textured rather than flat-shaded.
  // ================================================================
  function makeFoliageTexture(baseHex, speckleHex) {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 520; i++) {
      const x = Math.random() * size, y = Math.random() * size;
      const radius = 2.5 + Math.random() * 9.5, shade = Math.random();
      ctx.fillStyle = shade < 0.36 ? 'rgba(8,28,14,0.22)' : shade < 0.70 ? 'rgba(15,48,22,0.16)' : 'rgba(190,218,135,0.12)';
      ctx.beginPath();
      ctx.ellipse(x, y, radius * (0.8 + Math.random() * 0.8), radius * (0.35 + Math.random() * 0.55), Math.random() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = speckleHex;
    for (let i = 0; i < 1550; i++) {
      ctx.globalAlpha = 0.18 + Math.random() * 0.42;
      ctx.beginPath();
      ctx.arc(Math.random() * size, Math.random() * size, 0.55 + Math.random() * 1.7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(2, Q.anisotropy || 2);
    return tex;
  }

  const dummy = new THREE.Object3D();
  const treeTempColor = new THREE.Color();
  const treeWindUniforms = { time: { value: 0 }, strength: { value: 0.55 } };

  function installTreeLodShader(material, minDistance, maxDistance, fadeDistance, windFactor) {
    const wind = Number(windFactor || 0).toFixed(3);
    material.onBeforeCompile = function(shader) {
      shader.uniforms.uTreeLodMin = { value: minDistance };
      shader.uniforms.uTreeLodMax = { value: maxDistance };
      shader.uniforms.uTreeLodFade = { value: fadeDistance };
      shader.uniforms.uTreeWindTime = treeWindUniforms.time;
      shader.uniforms.uTreeWindStrength = treeWindUniforms.strength;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        '#include <common>\nuniform float uTreeLodMin;\nuniform float uTreeLodMax;\nuniform float uTreeLodFade;\nuniform float uTreeWindTime;\nuniform float uTreeWindStrength;\nvarying float vTreeLodFade;'
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n#ifdef USE_INSTANCING\nfloat treePhase = uTreeWindTime + instanceMatrix[3][0] * 0.0013 + instanceMatrix[3][2] * 0.0017;\n#else\nfloat treePhase = uTreeWindTime;\n#endif\nfloat treeWindWeight = smoothstep(-0.15, 0.72, normalize(position).y);\ntransformed.x += sin(treePhase + position.y * 0.19) * 0.22 * treeWindWeight * uTreeWindStrength * ' + wind + ';\ntransformed.z += cos(treePhase * 0.83 + position.y * 0.16) * 0.15 * treeWindWeight * uTreeWindStrength * ' + wind + ';'
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nfloat treeViewDistance = max(0.0, -mvPosition.z);\nfloat treeFadeIn = uTreeLodMin <= 0.0 ? 1.0 : smoothstep(uTreeLodMin, uTreeLodMin + uTreeLodFade, treeViewDistance);\nfloat treeFadeOut = 1.0 - smoothstep(uTreeLodMax - uTreeLodFade, uTreeLodMax, treeViewDistance);\nvTreeLodFade = clamp(treeFadeIn * treeFadeOut, 0.0, 1.0);'
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        '#include <common>\nvarying float vTreeLodFade;'
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <output_fragment>',
        'float treeDither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);\nif (treeDither > vTreeLodFade) discard;\n#include <output_fragment>'
      );
      material.userData.treeLodShader = shader;
    };
    material.customProgramCacheKey = function() {
      return 'skybound-tree-lod-' + minDistance + '-' + maxDistance + '-' + fadeDistance + '-' + wind;
    };
  }

  function makeTreeLodMaterial(baseMaterial, minDistance, maxDistance, fadeDistance, windFactor) {
    const material = new THREE.MeshLambertMaterial({
      color: baseMaterial.color.clone(),
      map: baseMaterial.map || null,
      side: baseMaterial.side,
      transparent: false
    });
    installTreeLodShader(material, minDistance, maxDistance, fadeDistance, windFactor);
    return material;
  }

  function makeInstancedPair(trunkGeo, trunkMat, canopyGeo, canopyMat, maxCount, midGeo, farGeo) {
    return {
      trunkGeo, trunkMat, canopyGeo, canopyMat, midGeo, farGeo,
      records: new Float32Array(maxCount * 9),
      islandIndices: new Uint16Array(maxCount),
      n: 0, max: maxCount, batches: []
    };
  }

  function placeTree(rec, x, h, z, s, ry, trunkY, canopyY, leanX, leanZ, islandIndex) {
    if (rec.n >= rec.max) return false;
    const i = rec.n, o = i * 9;
    rec.records[o] = x;
    rec.records[o + 1] = h;
    rec.records[o + 2] = z;
    rec.records[o + 3] = s;
    rec.records[o + 4] = ry;
    rec.records[o + 5] = trunkY;
    rec.records[o + 6] = canopyY;
    rec.records[o + 7] = leanX || 0;
    rec.records[o + 8] = leanZ || 0;
    rec.islandIndices[i] = Math.max(0, Math.min(WORLD_ISLANDS.length - 1, islandIndex || 0));
    rec.n++;
    return true;
  }

  // Three.js r128 does not expose InstancedMesh.computeBoundingSphere().
  // Give each island batch its own geometry bounds so normal frustum culling
  // remains accurate without forcing every forest batch to render every frame.
  function applyIslandInstanceBounds(mesh, geometry, data, count, yOffsetIndex, windMargin) {
    const boundedGeometry = geometry.clone();
    if (!boundedGeometry.boundingSphere) boundedGeometry.computeBoundingSphere();

    const sourceSphere = boundedGeometry.boundingSphere;
    const baseRadius = sourceSphere.radius + sourceSphere.center.length();
    const bounds = new THREE.Box3();
    const point = new THREE.Vector3();

    for (let i = 0; i < count; i++) {
      const o = i * 9;
      const x = data[o];
      const y = data[o + 1] + data[o + yOffsetIndex];
      const z = data[o + 2];
      const scale = Math.abs(data[o + 3]);
      const radius = baseRadius * scale + windMargin;

      bounds.expandByPoint(point.set(x - radius, y - radius, z - radius));
      bounds.expandByPoint(point.set(x + radius, y + radius, z + radius));
    }

    bounds.getBoundingSphere(boundedGeometry.boundingSphere);
    mesh.geometry = boundedGeometry;
    return mesh;
  }

  function applyMatrixInstanceBounds(mesh, geometry, count, windMargin) {
    const boundedGeometry = geometry.clone();
    if (!boundedGeometry.boundingSphere) boundedGeometry.computeBoundingSphere();

    const sourceSphere = boundedGeometry.boundingSphere;
    const baseRadius = sourceSphere.radius + sourceSphere.center.length();
    const bounds = new THREE.Box3();
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const point = new THREE.Vector3();

    for (let i = 0; i < count; i++) {
      mesh.getMatrixAt(i, matrix);
      position.setFromMatrixPosition(matrix);
      scale.setFromMatrixScale(matrix);
      const radius = baseRadius * Math.max(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z)) + windMargin;

      bounds.expandByPoint(point.set(position.x - radius, position.y - radius, position.z - radius));
      bounds.expandByPoint(point.set(position.x + radius, position.y + radius, position.z + radius));
    }

    bounds.getBoundingSphere(boundedGeometry.boundingSphere);
    mesh.geometry = boundedGeometry;
    return mesh;
  }

  function createIslandLodMesh(geometry, material, sourceMesh, count, name, data) {
    const mesh = new THREE.InstancedMesh(geometry, material, 0);
    mesh.instanceMatrix = sourceMesh.instanceMatrix;
    mesh.instanceColor = sourceMesh.instanceColor;
    mesh.count = count;
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = true;
    applyIslandInstanceBounds(mesh, geometry, data, count, 6, 1.5);
    return mesh;
  }

  function finalizePair(rec, speciesName) {
    const counts = new Uint32Array(WORLD_ISLANDS.length);
    for (let i = 0; i < rec.n; i++) counts[rec.islandIndices[i]]++;
    const offsets = new Uint32Array(WORLD_ISLANDS.length);
    const grouped = Array.from(counts, (count) => new Float32Array(count * 9));
    for (let i = 0; i < rec.n; i++) {
      const islandIndex = rec.islandIndices[i];
      const src = i * 9, dst = offsets[islandIndex]++ * 9;
      grouped[islandIndex].set(rec.records.subarray(src, src + 9), dst);
    }

    rec.batches = [];
    for (let islandIndex = 0; islandIndex < counts.length; islandIndex++) {
      const count = counts[islandIndex];
      if (!count) continue;
      const trunkInst = new THREE.InstancedMesh(rec.trunkGeo, rec.trunkMat, count);
      const canopyInst = new THREE.InstancedMesh(rec.canopyGeo, rec.canopyMat, count);
      trunkInst.castShadow = false;
      canopyInst.castShadow = false;
      trunkInst.frustumCulled = true;
      canopyInst.frustumCulled = true;

      const data = grouped[islandIndex];
      for (let i = 0; i < count; i++) {
        const o = i * 9;
        const x = data[o], h = data[o + 1], z = data[o + 2], scale = data[o + 3], yaw = data[o + 4];
        const trunkY = data[o + 5], canopyY = data[o + 6], leanX = data[o + 7], leanZ = data[o + 8];
        dummy.position.set(x, h + trunkY, z);
        dummy.rotation.set(leanX, yaw, leanZ);
        dummy.scale.set(scale, scale, scale);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(i, dummy.matrix);
        dummy.position.set(x, h + canopyY, z);
        dummy.rotation.set(0, yaw, 0);
        dummy.updateMatrix();
        canopyInst.setMatrixAt(i, dummy.matrix);

        const variation = ((i * 37 + islandIndex * 101) % 1000) / 1000;
        const tone = 0.84 + variation * 0.18;
        treeTempColor.setRGB(tone, Math.min(1, tone * (0.98 + variation * 0.08)), Math.min(1, tone * (0.94 + variation * 0.07)));
        canopyInst.setColorAt(i, treeTempColor);
        const barkTone = 0.90 + variation * 0.12;
        treeTempColor.setRGB(barkTone, barkTone * 0.96, barkTone * 0.91);
        trunkInst.setColorAt(i, treeTempColor);
      }
      trunkInst.instanceMatrix.needsUpdate = true;
      canopyInst.instanceMatrix.needsUpdate = true;
      if (trunkInst.instanceColor) trunkInst.instanceColor.needsUpdate = true;
      if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
      applyIslandInstanceBounds(trunkInst, rec.trunkGeo, data, count, 5, 0.75);
      applyIslandInstanceBounds(canopyInst, rec.canopyGeo, data, count, 6, 1.5);

      const midMat = makeTreeLodMaterial(rec.canopyMat, 1650, 7500, 350, 0.48);
      const farMat = makeTreeLodMaterial(rec.canopyMat, 7150, 20000, 900, 0.0);
      const midInst = createIslandLodMesh(rec.midGeo, midMat, canopyInst, count, speciesName + ' mid LOD island ' + islandIndex, data);
      const farInst = createIslandLodMesh(rec.farGeo, farMat, canopyInst, count, speciesName + ' far LOD island ' + islandIndex, data);
      trunkInst.name = speciesName + ' trunks island ' + islandIndex;
      canopyInst.name = speciesName + ' close canopy island ' + islandIndex;
      scene.add(trunkInst, canopyInst, midInst, farInst);
      rec.batches.push({ islandIndex, n: count, trunkInst, canopyInst, midInst, farInst });
      grouped[islandIndex] = null;
    }
    rec.records = null;
    rec.islandIndices = null;
  }

  const barkMat = new THREE.MeshLambertMaterial({ color: 0x5c4028 });
  const paleBarkMat = new THREE.MeshLambertMaterial({ color: 0x9c8259 });
  installTreeLodShader(barkMat, 0, 2000, 350, 0.0);
  installTreeLodShader(paleBarkMat, 0, 2000, 350, 0.0);

  // Shape foliage geometry itself instead of adding separate canopy meshes. The broadleaf
  // crowns become softly lobed and the palm crown opens into a radial fan; instance counts
  // and the existing distance LOD batches remain unchanged.
  function makeNaturalCanopyGeometry(radius, radialSegments, heightSegments, seed, profile) {
    const geometry = new THREE.SphereGeometry(radius, radialSegments, heightSegments);
    const positions = geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
      const angle = Math.atan2(z, x);
      const radial = Math.sqrt(x * x + z * z) / radius;
      if (profile === 'palm') {
        const frond = 0.78 + 0.22 * (0.5 + 0.5 * Math.cos(angle * 8 + seed));
        const irregular = 1 + 0.025 * Math.sin(angle * 5 + seed);
        positions.setXYZ(i, x * frond * irregular, y * 0.48 - radial * 0.48 + Math.cos(angle * 8 + seed) * 0.12 * radial, z * frond * irregular);
      } else {
        const lobes = 1 + 0.075 * Math.cos(angle * 5 + seed) * Math.pow(Math.max(0, radial), 0.8)
          + 0.028 * Math.sin(angle * 3 + y * 0.75 + seed);
        const crownHeight = 0.82 + 0.055 * Math.cos(angle * 4 + seed);
        positions.setXYZ(i, x * lobes, y * crownHeight, z * lobes);
      }
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }

  function makeLayeredPineGeometry(radius, height, radialSegments, heightSegments) {
    const geometry = new THREE.ConeGeometry(radius, height, radialSegments, heightSegments);
    const positions = geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
      const angle = Math.atan2(z, x);
      const lift = THREE.MathUtils.clamp((y + height * 0.5) / height, 0, 1);
      const branchWave = (1 - lift) * (0.045 * Math.sin(angle * 5 + lift * 8) + 0.035 * Math.cos(angle * 8 - lift * 11));
      positions.setXYZ(i, x * (1 + branchWave), y, z * (1 + branchWave));
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }

  const pineFoliageTex = makeFoliageTexture('#234d2b', '#183a20');
  const pineCanopyMat = new THREE.MeshLambertMaterial({ color: 0x2f6b3a, map: pineFoliageTex });
  installTreeLodShader(pineCanopyMat, 0, 2000, 350, 0.90);
  const pine = makeInstancedPair(
    new THREE.CylinderGeometry(1.2, 1.6, 8, 6), barkMat,
    makeLayeredPineGeometry(7, 16, 7, 5), pineCanopyMat, 58000,
    new THREE.ConeGeometry(7, 16, 5), new THREE.ConeGeometry(7, 16, 3)
  );

  const decidFoliageTex = makeFoliageTexture('#4f8f3f', '#3f7a32');
  const decidCanopyMat = new THREE.MeshLambertMaterial({ color: 0x5c9c4a, map: decidFoliageTex });
  installTreeLodShader(decidCanopyMat, 0, 2000, 350, 0.90);
  const decid = makeInstancedPair(
    new THREE.CylinderGeometry(0.9, 1.2, 6.5, 6), barkMat,
    makeNaturalCanopyGeometry(5, 8, 7, 0.7, 'broadleaf'), decidCanopyMat, 36000,
    new THREE.SphereGeometry(5, 6, 5), new THREE.SphereGeometry(5, 4, 3)
  );

  const autumnFoliageTex = makeFoliageTexture('#c98a3a', '#a86a28');
  const autumnCanopyMat = new THREE.MeshLambertMaterial({ color: 0xd19a4a, map: autumnFoliageTex });
  installTreeLodShader(autumnCanopyMat, 0, 2000, 350, 0.90);
  const autumn = makeInstancedPair(
    new THREE.CylinderGeometry(0.9, 1.2, 6.5, 6), barkMat,
    makeNaturalCanopyGeometry(5, 8, 7, 2.1, 'broadleaf'), autumnCanopyMat, 10000,
    new THREE.SphereGeometry(5, 6, 5), new THREE.SphereGeometry(5, 4, 3)
  );

  const palmFoliageTex = makeFoliageTexture('#2f8f4a', '#25703a');
  const palmCanopyMat = new THREE.MeshLambertMaterial({ color: 0x35a05a, map: palmFoliageTex });
  installTreeLodShader(palmCanopyMat, 0, 2000, 350, 0.72);
  const palm = makeInstancedPair(
    new THREE.CylinderGeometry(0.42, 0.6, 9, 6), paleBarkMat,
    makeNaturalCanopyGeometry(3.4, 8, 6, 0.4, 'palm'), palmCanopyMat, 8000,
    new THREE.SphereGeometry(3.4, 6, 5), new THREE.SphereGeometry(3.4, 4, 3)
  );
  function forestZoneFactor(x, z) {
    let f = 0;
    FOREST_ZONES.forEach(zone => {
      const d = Math.hypot(x - zone.x, z - zone.z);
      if (d < zone.r) f = Math.max(f, (1 - d / zone.r) * (zone.density || 1));
    });
    return THREE.MathUtils.clamp(f, 0, 1);
  }

  let attempts = 0;
  const TOTAL_TARGET = pine.max + decid.max + autumn.max + palm.max;
  const ISL_AREA = WORLD_ISLANDS.reduce((a,b)=>a+b.area,0);
  const FOREST_ZONE_ISLANDS = FOREST_ZONES.map((zone) => {
    const index = WORLD_ISLANDS.findIndex((island) =>
      zone.x >= island.x0 && zone.x <= island.x1 && zone.z >= island.z0 && zone.z <= island.z1
    );
    return Math.max(0, index);
  });

  // Individual biome-aware tree placement; no seed clusters or cluster-size targets.
  function tryPlaceSingleTree(x,z,islandIndex) {
    if (islandT(x,z)<0) return false;
    const h=terrainHeightAt(x,z);
    if (h>260 || hardZoneFactor(x,z)>0.05) return false;
    const scale=0.58+Math.random()*1.16, yaw=Math.random()*Math.PI*2;
    if (h<WATER_LEVEL+9) {
      if (h<WATER_LEVEL+2 || Math.random()>0.48) return false;
      const lean=(Math.random()-0.5)*0.35;
      return placeTree(palm,x,h,z,scale*0.92,yaw,4.5,9.2,lean,lean*0.6,islandIndex);
    }
    const plains=plainsFactor(x,z), forest=forestZoneFactor(x,z), dry=desertFactorAt(x,z), wet=swampFactorAt(x,z);
    if (dry>0.76 && Math.random()>0.14) return false;
    if (h<58) {
      let accept=(0.78+forest*0.36)*(1-plains*0.34)*(1-dry*0.82);
      accept=Math.min(0.98,accept*(1+wet*0.30));
      if (Math.random()>accept) return false;
      let rec=Math.random()<0.16?autumn:decid;
      if (rec.n>=rec.max) rec=rec===decid?autumn:decid;
      if (rec.n<rec.max) return placeTree(rec,x,h,z,scale,yaw,3.2,8.6,0,0,islandIndex);
      if (pine.n<pine.max && h>18) return placeTree(pine,x,h,z,scale*0.9,yaw,4,14,0,0,islandIndex);
      return false;
    }
    let accept=(h<210?0.94:0.62)+forest*0.24;
    accept*=(1-plains*0.32)*(1-dry*0.88);
    if (Math.random()>Math.min(0.98,accept)) return false;
    if (pine.n<pine.max) return placeTree(pine,x,h,z,scale,yaw,4,14,0,0,islandIndex);
    const fallback=decid.n<decid.max?decid:(autumn.n<autumn.max?autumn:null);
    return fallback?placeTree(fallback,x,h,z,scale*0.88,yaw,3.2,8.6,0,0,islandIndex):false;
  }

  while (pine.n+decid.n+autumn.n+palm.n<TOTAL_TARGET && attempts<TOTAL_TARGET*8) {
    attempts++;
    let x, z, islandIndex;
    if (FOREST_ZONES.length && Math.random() < 0.65) {
      // Bias most instances into named reserves to create genuinely dense forest cores,
      // while the remaining samples retain scattered trees across ordinary island terrain.
      const zi = Math.floor(Math.random() * FOREST_ZONES.length);
      const zone = FOREST_ZONES[zi];
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.sqrt(Math.random()) * zone.r;
      x = zone.x + Math.cos(angle) * radius;
      z = zone.z + Math.sin(angle) * radius;
      islandIndex = FOREST_ZONE_ISLANDS[zi];
    } else {
      let pick = Math.random() * ISL_AREA;
      islandIndex = 0;
      for (let k = 0; k < WORLD_ISLANDS.length; k++) {
        pick -= WORLD_ISLANDS[k].area;
        if (pick <= 0) { islandIndex = k; break; }
      }
      const island = WORLD_ISLANDS[islandIndex];
      x = island.x0 + Math.random() * (island.x1 - island.x0);
      z = island.z0 + Math.random() * (island.z1 - island.z0);
    }
    tryPlaceSingleTree(x, z, islandIndex);
  }
  console.info("[Caelvyr forests] independently distributed instances:",
    pine.n+decid.n+autumn.n+palm.n,"of",TOTAL_TARGET,"target");
  
  finalizePair(pine, 'pine');
  finalizePair(decid, 'deciduous');
  finalizePair(autumn, 'autumn');
  finalizePair(palm, 'palm');

  // Lightweight grass tufts are placed only in open airport shoulders and nearby plains.
  // They are instanced, never cast shadows, and fade out before they can become distant clutter.
  const grassGeo = new THREE.BufferGeometry();
  grassGeo.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.34, 0, 0,   0, 0.95, 0,   0.34, 0, 0,
    0, 0, -0.34,   0, 1.08, 0,   0, 0, 0.34,
    -0.22, 0, -0.22,  0.05, 0.82, 0.05,  0.22, 0, 0.22
  ], 3));
  grassGeo.computeVertexNormals();
  const grassMat = new THREE.MeshLambertMaterial({ color: 0x78994d, side: THREE.DoubleSide });
  installTreeLodShader(grassMat, 0, 1350, 280, 0.32);
  const GRASS_TARGET = 9000;
  const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, GRASS_TARGET);
  grassInst.name = 'Skybound near-ground grass clusters';
  grassInst.castShadow = false;
  grassInst.receiveShadow = false;
  grassInst.frustumCulled = true;
  let grassCount = 0;
  const grassAnchors = AIRPORTS.map((a) => ({
    x: a.x, z: a.z, inner: (a.flatRadius || 620) + 90, outer: (a.flatRadius || 620) + 1450
  })).concat(PLAINS.map((p) => ({
    x: p.x, z: p.z, inner: p.r * 0.35, outer: p.r + p.blend * 0.65
  })));
  const perGrassAnchor = Math.ceil(GRASS_TARGET / grassAnchors.length);
  grassAnchors.forEach((anchor) => {
    let placed = 0, attempts = 0;
    while (placed < perGrassAnchor && attempts < perGrassAnchor * 14 && grassCount < GRASS_TARGET) {
      attempts++;
      const angle = Math.random() * Math.PI * 2;
      const radius = anchor.inner + Math.sqrt(Math.random()) * (anchor.outer - anchor.inner);
      const x = anchor.x + Math.cos(angle) * radius;
      const z = anchor.z + Math.sin(angle) * radius;
      if (islandT(x, z) < 0 || hardZoneFactor(x, z) > 0.12 || desertFactorAt(x, z) > 0.58) continue;
      const h = terrainHeightAt(x, z);
      if (h < WATER_LEVEL + 8 || h > 210) continue;
      dummy.position.set(x, h + 0.12, z);
      dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      const scale = 0.62 + Math.random() * 0.78;
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      grassInst.setMatrixAt(grassCount, dummy.matrix);
      grassCount++;
      placed++;
    }
  });
  grassInst.count = grassCount;
  grassInst.instanceMatrix.needsUpdate = true;
  applyMatrixInstanceBounds(grassInst, grassGeo, grassCount, 0.75);
  scene.add(grassInst);
  console.info('[Caelvyr vegetation] trees:', pine.n + decid.n + autumn.n + palm.n, '| grass tufts:', grassCount);



  // ================================================================
  // Global lightweight storm system - no cloud meshes or particle rain.
  // ================================================================
  let simTime = 0;
  let currentTurbulence = 0;
  let stormWarned = false;
  let stormEnabled = false;
  let stormIntensity = 0.35;
  let lightningTimer = 2.5 + Math.random() * 5;

  function flashLightningOverlay(strength) {
    const el = document.getElementById('lightning-flash');
    if (!el || strength <= 0) return;
    el.style.transition = 'opacity 0.04s ease-out';
    el.style.opacity = (0.55 * strength).toFixed(2);
    setTimeout(() => { el.style.transition = 'opacity 0.65s ease-in'; el.style.opacity = '0'; }, 75);
  }

  function setStormIntensity(value) {
    stormIntensity = THREE.MathUtils.clamp(value, 0, 1);
    updateStormControls();
  }

  function updateStormControls() {
    const pct = Math.round(stormIntensity * 100);
    const fill = document.getElementById('storm-bar-fill');
    const val = document.getElementById('storm-val');
    const slider = document.getElementById('storm-slider');
    const toggle = document.getElementById('storm-toggle');
    if (fill) fill.style.width = pct + '%';
    if (val) val.textContent = String(pct);
    if (slider && Number(slider.value) !== pct) slider.value = String(pct);
    if (toggle) toggle.textContent = stormEnabled ? 'STORM ON' : 'STORM OFF';
  }

  function updateGlobalStorm(dt) {
    simTime += dt;
    const target = stormEnabled ? stormIntensity : 0;
    const pulse = 0.72 + 0.28 * (Math.sin(simTime * 0.27) * 0.5 + 0.5);
    currentTurbulence += (target * pulse - currentTurbulence) * Math.min(1, dt * 0.9);

    const wxVal = document.getElementById('wx-val');
    const wxPanel = document.getElementById('wx-panel');
    if (wxPanel && wxVal) {
      if (currentTurbulence > 0.04) {
        wxPanel.classList.add('active');
        wxVal.textContent = currentTurbulence > 0.72 ? 'SEVERE GLOBAL STORM' : (currentTurbulence > 0.38 ? 'GLOBAL STORM' : 'LIGHT STORM');
        if (!stormWarned && currentTurbulence > 0.45) { stormWarned = true; flashMessage('GLOBAL STORM ACTIVE'); }
      } else {
        wxPanel.classList.remove('active');
        stormWarned = false;
      }
    }

    const targetNear = THREE.MathUtils.lerp(Q.fogNear, 95, currentTurbulence);
    const targetFar = THREE.MathUtils.lerp(Q.fogFar, Math.min(1500, Q.fogFar), currentTurbulence);
    scene.fog.near += (targetNear - scene.fog.near) * Math.min(1, dt * 1.15);
    scene.fog.far += (targetFar - scene.fog.far) * Math.min(1, dt * 1.15);
    skyAtmosphereUniforms.uStorm.value = currentTurbulence;
    scene.fog.color.copy(skyFogColorClear).lerp(skyFogColorStorm, currentTurbulence);
    hemi.intensity = THREE.MathUtils.lerp(0.68, 0.34, currentTurbulence);
    sun.intensity = THREE.MathUtils.lerp(0.92, 0.42, currentTurbulence);

    lightningTimer -= dt * (0.45 + currentTurbulence * 1.8);
    if (lightningTimer <= 0 && currentTurbulence > 0.18) {
      flashLightningOverlay(THREE.MathUtils.clamp(currentTurbulence, 0, 1));
      lightningTimer = THREE.MathUtils.lerp(9.0, 2.6, currentTurbulence) + Math.random() * 4;
    }
  }

  // ================================================================
  // Plane models — one build function per aircraft, plus flight specs
  // ================================================================
  // ----------------------------------------------------------------
  // Shared geometry helpers for realistic tapered/swept lifting
  // surfaces and small detail parts, reused by all three models.
  // ----------------------------------------------------------------

  // A tapered, swept lifting-surface half (wing/stabilizer). Leading edge
  // is defined with the larger +y value; after rotateX(-90deg) that maps
  // to the more-negative world Z (nose direction), so `sweep` pushes the
  // tip aft exactly as expected.
  function makeSurfaceHalfGeo(rootChord, tipChord, halfSpan, sweep, thickness) {
    const shape = new THREE.Shape();
    shape.moveTo(0, rootChord / 2);
    shape.lineTo(halfSpan, rootChord / 2 - sweep);
    shape.lineTo(halfSpan, rootChord / 2 - sweep - tipChord);
    shape.lineTo(0, -rootChord / 2);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 4 });
    geo.translate(0, 0, -thickness / 2);
    geo.rotateX(-Math.PI / 2);
    return geo;
  }

  // Mirroring a geometry (scale -1) reverses its triangle winding, which makes the
  // mirrored half render inside-out. Swap two vertices per triangle to restore it.
  function flipTriangleWinding(geo) {
    if (geo.index) {
      const ix = geo.index.array;
      for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
      geo.index.needsUpdate = true;
      return;
    }
    ['position', 'normal', 'uv'].forEach((name) => {
      const a = geo.attributes[name];
      if (!a) return;
      const arr = a.array, s = a.itemSize;
      for (let i = 0; i < arr.length; i += s * 3) {
        for (let k = 0; k < s; k++) { const t = arr[i + s + k]; arr[i + s + k] = arr[i + 2 * s + k]; arr[i + 2 * s + k] = t; }
      }
      a.needsUpdate = true;
    });
  }

  // Adds a mirrored pair of surfaces (e.g. main wing, horizontal stabilizer)
  // to `group`, each with correct dihedral direction.
  function addSurfacePair(group, material, opts) {
    const { rootChord, tipChord, halfSpan, sweep, thickness, dihedral = 0, y = 0, z = 0 } = opts;
    const geo = makeSurfaceHalfGeo(rootChord, tipChord, halfSpan, sweep, thickness);
    const right = new THREE.Mesh(geo, material);
    right.position.set(0, y, z);
    right.rotation.z = dihedral;
    right.castShadow = true;
    group.add(right);

    const leftGeo = geo.clone();
    leftGeo.scale(-1, 1, 1);
    flipTriangleWinding(leftGeo);
    const left = new THREE.Mesh(leftGeo, material);
    left.position.set(0, y, z);
    left.rotation.z = -dihedral;
    left.castShadow = true;
    group.add(left);
    return { right, left };
  }

  // Single centered vertical fin (rudder). `chord` runs along world Z,
  // `height` along world Y, thin along world X.
  function makeFinGeo(rootChord, tipChord, height, sweep, thickness) {
    const shape = new THREE.Shape();
    shape.moveTo(0, rootChord / 2);
    shape.lineTo(height, rootChord / 2 - sweep);
    shape.lineTo(height, rootChord / 2 - sweep - tipChord);
    shape.lineTo(0, -rootChord / 2);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 4 });
    geo.translate(0, 0, -thickness / 2);
    geo.rotateY(Math.PI / 2);
    return geo;
  }

  // A simple rubber-tired wheel, axle along world X.
  function makeWheel(radius, width) {
    const g = new THREE.Group();
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, width, 14),
      new THREE.MeshPhongMaterial({ color: 0x18181a, shininess: 12 })
    );
    tire.rotation.z = Math.PI / 2;
    g.add(tire);
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.42, radius * 0.42, width * 1.04, 10),
      new THREE.MeshPhongMaterial({ color: 0xb8bcc2, shininess: 60 })
    );
    hub.rotation.z = Math.PI / 2;
    g.add(hub);
    return g;
  }

  // Fixed tricycle gear leg: strut + wheel, positioned at (x,z), reaching
  // from the belly (y=bellyY) down to the ground (y=0 local).
  function makeGearLeg(x, bellyY, z, wheelR, strutColor) {
    const g = new THREE.Group();
    const legLen = bellyY;
    const strut = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.09, legLen, 6),
      new THREE.MeshPhongMaterial({ color: strutColor, shininess: 40 })
    );
    strut.position.set(x, bellyY - legLen / 2, z);
    g.add(strut);
    const wheel = makeWheel(wheelR, wheelR * 0.55);
    wheel.position.set(x, wheelR, z);
    g.add(wheel);
    return g;
  }

  // Small colored navigation-light bead (wingtip/tail).
  function makeNavLight(colorHex, radius) {
    return new THREE.Mesh(
      new THREE.SphereGeometry(radius, 8, 6),
      new THREE.MeshBasicMaterial({ color: colorHex })
    );
  }

  // Cheap procedural panel-line texture so fuselage/wing paint doesn't
  // read as a flat plastic toy.
  function makePanelTexture(baseHex, lineHex, repeatX, repeatY) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = lineHex;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1;
    for (let i = 0; i <= 256; i += 32) {
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
    }
    ctx.globalAlpha = 0.08;
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? '#000000' : '#ffffff';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 1.4, 1.4);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    return tex;
  }

  // A row of small dark cabin windows along both sides of a fuselage.
  function addWindowRow(g, count, zStart, zEnd, yLocal, radiusAt, size) {
    const mat = new THREE.MeshPhongMaterial({ color: 0x0d1b26, shininess: 90, specular: 0x9fd0ff });
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const z = THREE.MathUtils.lerp(zStart, zEnd, t);
      const r = radiusAt(z);
      [-1, 1].forEach((side) => {
        const win = new THREE.Mesh(new THREE.SphereGeometry(size, 6, 6), mat);
        win.scale.set(0.5, 1, 1.15);
        win.position.set(side * r * 0.98, yLocal, z);
        g.add(win);
      });
    }
  }

  function addDoorOutlines(g, doors, radiusAt, yLocal, height, width) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x1b2a34, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
    doors.forEach((z) => {
      const r = radiusAt(z);
      [-1, 1].forEach((side) => {
        const door = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
        door.position.set(side * (r + 0.025), yLocal, z);
        door.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
        g.add(door);
      });
    });
  }

  function addWinglets(g, halfSpan, y, z, height, colorHex) {
    const mat = new THREE.MeshPhongMaterial({ color: colorHex, shininess: 70, specular: 0x777777 });
    [-1, 1].forEach((side) => {
      const geo = makeFinGeo(1.0, 0.42, height, 0.38, 0.14);
      const winglet = new THREE.Mesh(geo, mat);
      winglet.position.set(side * halfSpan, y, z);
      winglet.rotation.z = side * 0.28;
      winglet.castShadow = true;
      g.add(winglet);
    });
  }

  function addBeaconLights(g, points) {
    points.forEach((p) => {
      const light = makeNavLight(p.color, p.r || 0.08);
      light.position.set(p.x, p.y, p.z);
      g.add(light);
    });
  }

  function addAntennaSet(g, points, colorHex) {
    const mat = new THREE.MeshPhongMaterial({ color: colorHex || 0x2d3135, shininess: 30 });
    points.forEach((p) => {
      const ant = new THREE.Mesh(new THREE.ConeGeometry(p.r || 0.07, p.h || 0.45, 6), mat);
      ant.position.set(p.x, p.y, p.z);
      ant.castShadow = true;
      g.add(ant);
    });
  }

  function addEngineFan(nac, radius, z) {
    const dark = new THREE.MeshPhongMaterial({ color: 0x111214, shininess: 25 });
    const metal = new THREE.MeshPhongMaterial({ color: 0xa8adb2, shininess: 90, specular: 0xdddddd });
    const fan = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.12, 24), dark);
    fan.rotation.x = Math.PI / 2;
    fan.position.z = z;
    nac.add(fan);
    for (let i = 0; i < 10; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.12, radius * 1.45, 0.05), metal);
      blade.position.z = z - 0.08;
      blade.rotation.z = (i / 10) * Math.PI * 2;
      nac.add(blade);
    }
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.34, radius * 0.62, 16), metal);
    spinner.rotation.x = -Math.PI / 2;
    spinner.position.z = z - radius * 0.22;
    nac.add(spinner);
  }

  function addRegistration(g, text, x, y, z, w, h) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#1f2b38';
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 34);
    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide });
    [-1, 1].forEach((side) => {
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      plate.position.set(side * x, y, z);
      plate.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      g.add(plate);
    });
  }

  // Multi-segment tapered fuselage tube (nose taper -> constant cabin ->
  // tail taper) built from stacked cylinder sections, keeping the exact
  // rotation convention (rotation.x = PI/2) proven to line up with the
  // rest of the game's nose-negative-Z / tail-positive-Z coordinate use.
  function buildFuselage(sections, material) {
    const g = new THREE.Group();
    let z = sections.startZ;
    sections.parts.forEach((p) => {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(p.r1, p.r0, p.len, sections.radial, 1, false), material);
      seg.rotation.x = Math.PI / 2;
      seg.position.z = z + p.len / 2;
      seg.castShadow = true;
      g.add(seg);
      z += p.len;
    });
    return g;
  }

  // ================================================================
  // Aircraft — rebuilt so every part is physically attached:
  //   * smooth lofted fuselage (nose / barrel / upswept tail) with a painted
  //     livery texture (windows, doors, cheatline, text) instead of floating bits
  //   * cranked swept wings with dihedral; engines hang from real pylons
  //   * landing gear runs from the wing / belly down to wheels that touch the
  //     ground. Each builder reports `gearBottom` (local y of the tyres) and
  //     the sim uses it as the ground clearance for that aircraft.
  // All dimensions are in metres.
  // ================================================================
  function makeBodyGeo(o) {
    const L = o.L, R = o.R, z0 = o.z0, hs = o.heightScale || 1;
    const a = o.noseStart || 0, p = o.noseP || 2.4;
    const noseLen = o.noseLen, tailLen = o.tailLen, tailEndR = o.tailEndR;
    const tailUp = o.tailUp || 0, noseDrop = o.noseDrop || 0;
    const seg = o.seg || 28;
    const zT0 = z0 + L - tailLen;

    function profileAt(z) {
      if (z <= z0 + noseLen) {
        const s = Math.min(1, Math.max(0, (z - z0) / noseLen));
        return { r: R * (a + (1 - a) * Math.pow(1 - Math.pow(1 - s, p), 1 / p)), yc: -noseDrop * Math.pow(1 - s, 2) };
      }
      if (z >= zT0) {
        const u = Math.min(1, (z - zT0) / tailLen);
        return { r: R - (R - tailEndR) * Math.pow(u, 1.6), yc: tailUp * u * u };
      }
      return { r: R, yc: 0 };
    }

    const zs = [];
    const nN = 16, nM = 2, nT = 18;
    for (let k = 0; k <= nN; k++) { const q = k / nN; zs.push(z0 + noseLen * q * q); }
    for (let k = 1; k <= nM; k++) zs.push(z0 + noseLen + ((zT0 - z0 - noseLen) * k) / (nM + 1));
    for (let k = 0; k <= nT; k++) zs.push(zT0 + (tailLen * k) / nT);

    const pos = [], nor = [], uv = [], idx = [];
    const ringStart = [];
    for (let i = 0; i < zs.length; i++) {
      const z = zs[i];
      const pr = profileAt(z);
      const e = 0.05;
      const drdz = (profileAt(Math.min(z0 + L, z + e)).r - profileAt(Math.max(z0, z - e)).r) / (2 * e);
      ringStart.push(pos.length / 3);
      for (let j = 0; j <= seg; j++) {
        const th = (j / seg) * Math.PI * 2;
        const sn = Math.sin(th), cs = Math.cos(th);
        pos.push(pr.r * sn, pr.yc + pr.r * hs * cs, z);
        let nx = sn, ny = cs / hs, nz = -drdz;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nor.push(nx / nl, ny / nl, nz / nl);
        uv.push((z - z0) / L, j / seg);
      }
    }
    for (let i = 0; i < zs.length - 1; i++) {
      for (let j = 0; j < seg; j++) {
        const a0 = ringStart[i] + j, b0 = ringStart[i + 1] + j;
        idx.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1);
      }
    }
    // end caps
    function cap(zc, ringIdx, nz) {
      const pr = profileAt(zc);
      const c = pos.length / 3;
      pos.push(0, pr.yc, zc); nor.push(0, 0, nz); uv.push(nz > 0 ? 1 : 0, 0.5);
      for (let j = 0; j < seg; j++) {
        const r0 = ringStart[ringIdx] + j, r1 = r0 + 1;
        if (nz > 0) idx.push(c, r1, r0); else idx.push(c, r0, r1);
      }
    }
    if (a > 0) cap(z0, 0, -1);
    cap(z0 + L, zs.length - 1, 1);

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.userData.profileAt = profileAt;
    return g;
  }

  // Painted fuselage: u runs nose->tail, v runs around (0 = top, .25 = right side, .5 = belly).
  function makeFuselageTexture(c) {
    const W = 2048, H = 512;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const x = cv.getContext('2d');
    const hs = c.hs || 1;
    const circ = 2 * Math.PI * c.R * Math.sqrt((1 + hs * hs) / 2);
    const mx = W / c.L, my = H / circ;
    const TAU = Math.PI * 2;
    const vOf = (side, ang) => (side > 0 ? 0.25 - ang / TAU : 0.75 + ang / TAU);

    x.fillStyle = c.base || '#f3f5f7';
    x.fillRect(0, 0, W, H);
    if (c.belly) {
      const g = x.createLinearGradient(0, H * 0.28, 0, H * 0.72);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.18, c.belly);
      g.addColorStop(0.82, c.belly);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      x.fillRect(0, H * 0.28, W, H * 0.44);
    }
    if (c.tailBand) {
      x.fillStyle = c.tailBand.color;
      x.fillRect(c.tailBand.from * mx, 0, W - c.tailBand.from * mx, H);
    }
    // cheatline (rises toward the tail with the upswept fuselage)
    if (c.cheat) {
      const ch = c.cheat;
      [1, -1].forEach((side) => {
        x.fillStyle = ch.color;
        x.beginPath();
        const N = 40;
        const top = [], bot = [];
        for (let i = 0; i <= N; i++) {
          const um = ch.u0 + ((ch.u1 - ch.u0) * i) / N;
          const rise = um > ch.riseFrom ? Math.pow((um - ch.riseFrom) / (c.L - ch.riseFrom), 2) * ch.rise : 0;
          const vc = vOf(side, (ch.ang || 0) + rise);
          const half = (ch.width * my) / 2 / H;
          top.push([um * mx, (vc - half) * H]);
          bot.push([um * mx, (vc + half) * H]);
        }
        x.moveTo(top[0][0], top[0][1]);
        top.forEach((p) => x.lineTo(p[0], p[1]));
        for (let i = bot.length - 1; i >= 0; i--) x.lineTo(bot[i][0], bot[i][1]);
        x.closePath();
        x.fill();
      });
    }
    // windows
    (c.windows || []).forEach((wr) => {
      x.fillStyle = c.winColor || '#1d2a38';
      [1, -1].forEach((side) => {
        const cy = vOf(side, wr.ang) * H;
        for (let pos = wr.u0; pos <= wr.u1 + 1e-6; pos += wr.pitch) {
          if ((c.doors || []).some((d) => Math.abs(pos - d) < 0.95 && wr.skipDoors !== false)) continue;
          x.fillRect(pos * mx - (wr.w * mx) / 2, cy - (wr.h * my) / 2, wr.w * mx, wr.h * my);
        }
      });
    });
    // door outlines
    (c.doors || []).forEach((d) => {
      x.strokeStyle = 'rgba(80,90,100,0.75)';
      x.lineWidth = 2;
      [1, -1].forEach((side) => {
        const cy = vOf(side, 0.02) * H;
        x.strokeRect(d * mx - 0.5 * mx, cy - 0.95 * my, 1.0 * mx, 1.9 * my);
      });
    });
    // cockpit windscreen
    if (c.cockpit) {
      x.fillStyle = '#121c27';
      const k = c.cockpit;
      x.beginPath();
      x.moveTo(k.u0 * mx, 0.1 * H); x.lineTo(k.u1 * mx, 0.083 * H); x.lineTo(k.u1 * mx, 0.14 * H); x.lineTo(k.u0 * mx, 0.152 * H);
      x.closePath(); x.fill();
      x.beginPath();
      x.moveTo(k.u0 * mx, 0.9 * H); x.lineTo(k.u1 * mx, 0.917 * H); x.lineTo(k.u1 * mx, 0.86 * H); x.lineTo(k.u0 * mx, 0.848 * H);
      x.closePath(); x.fill();
      x.beginPath();
      x.moveTo(k.u0 * mx, 0.02 * H); x.lineTo(k.u1 * mx, 0.02 * H); x.lineTo(k.u1 * mx, 0.07 * H); x.lineTo(k.u0 * mx, 0.07 * H);
      x.closePath();
      x.fillRect(k.u0 * mx, 0.0 * H, (k.u1 - k.u0) * mx, 0.035 * H);
      x.fillRect(k.u0 * mx, 0.965 * H, (k.u1 - k.u0) * mx, 0.035 * H);
    }
    // lettering (mirrored per side so it reads correctly from outside)
    if (c.text) {
      [1, -1].forEach((side) => {
        x.save();
        x.translate(c.text.u * mx, vOf(side, c.text.ang) * H);
        x.scale(side > 0 ? -1 : 1, side > 0 ? 1 : -1);
        x.fillStyle = c.text.color;
        x.font = 'bold ' + Math.round(c.text.size * my) + 'px sans-serif';
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.fillText(c.text.str, 0, 0);
        x.restore();
      });
    }
    const t = new THREE.CanvasTexture(cv);
    t.flipY = false;
    try { t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); } catch (e) {}
    return t;
  }

  const fanTexture = (function () {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const x = cv.getContext('2d');
    x.fillStyle = '#16181c';
    x.fillRect(0, 0, 128, 128);
    x.translate(64, 64);
    for (let i = 0; i < 18; i++) {
      x.rotate((Math.PI * 2) / 18);
      x.fillStyle = i % 2 ? '#4b5058' : '#2a2d33';
      x.beginPath(); x.moveTo(6, -3); x.lineTo(62, -9); x.lineTo(62, 9); x.lineTo(6, 3); x.closePath(); x.fill();
    }
    x.fillStyle = '#9aa1a8';
    x.beginPath(); x.arc(0, 0, 9, 0, Math.PI * 2); x.fill();
    return new THREE.CanvasTexture(cv);
  })();

  // Turbofan nacelle (axis = z, centred on origin, intake at -z).
  function makeNacelle(re, L, color) {
    const g = new THREE.Group();
    const pts = [[0.80, 0.0], [0.93, 0.012], [0.985, 0.05], [1.0, 0.26], [0.97, 0.52], [0.88, 0.8], [0.76, 1.0]]
      .map((p) => new THREE.Vector2(p[0] * re, p[1] * L));
    const lg = new THREE.LatheGeometry(pts, 28);
    lg.translate(0, -L / 2, 0);
    lg.rotateX(Math.PI / 2);
    const cowl = new THREE.Mesh(lg, new THREE.MeshPhongMaterial({ color: color || 0xe9ecef, shininess: 70, specular: 0x888888, side: THREE.DoubleSide }));
    cowl.castShadow = true;
    g.add(cowl);
    const fan = new THREE.Mesh(new THREE.CircleGeometry(0.8 * re, 28), new THREE.MeshBasicMaterial({ map: fanTexture }));
    fan.rotation.y = Math.PI;
    fan.position.z = -L / 2 + 0.11 * L;
    g.add(fan);
    const spin = new THREE.Mesh(new THREE.ConeGeometry(0.2 * re, 0.4 * re, 12), new THREE.MeshPhongMaterial({ color: 0xc9ced4, shininess: 90 }));
    spin.rotation.x = -Math.PI / 2;
    spin.position.z = -L / 2 + 0.11 * L - 0.18 * re;
    g.add(spin);
    const coreH = 0.36 * L;
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.5 * re, coreH, 16), new THREE.MeshPhongMaterial({ color: 0x74797f, shininess: 60 }));
    core.rotation.x = Math.PI / 2;
    core.position.z = L / 2 - 0.12 * L + coreH / 2;
    g.add(core);
    return g;
  }

  function strutBetween(parent, p1, p2, r, mat) {
    const a = new THREE.Vector3(p1[0], p1[1], p1[2]);
    const b = new THREE.Vector3(p2[0], p2[1], p2[2]);
    const d = b.clone().sub(a);
    const len = d.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    m.castShadow = true;
    parent.add(m);
    return m;
  }

  // Wing half (root at x=0, extends +x). Optional crank (kink) gives the real
  // swept-then-straighter trailing edge. Leading edge = nose side (-z).
  function makeWingHalfGeo(o) {
    const rc = o.rc, tc = o.tc, hsp = o.halfSpan, sweep = o.sweep, th = o.thick;
    const s = new THREE.Shape();
    s.moveTo(0, rc / 2);
    if (o.kink) s.lineTo(o.kink.x, rc / 2 - o.kink.sweep);
    s.lineTo(hsp, rc / 2 - sweep);
    s.lineTo(hsp, rc / 2 - sweep - tc);
    if (o.kink) s.lineTo(o.kink.x, rc / 2 - o.kink.sweep - o.kink.chord);
    s.lineTo(0, -rc / 2);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: false, curveSegments: 2 });
    geo.translate(0, 0, -th / 2);
    geo.rotateX(-Math.PI / 2);
    return geo;
  }

  function addWingPair(group, mat, o, y, z) {
    const geo = makeWingHalfGeo(o);
    const dih = o.dih || 0;
    const right = new THREE.Mesh(geo, mat);
    right.position.set(0, y, z);
    right.rotation.z = dih;
    right.castShadow = true;
    group.add(right);
    const lg = geo.clone();
    lg.scale(-1, 1, 1);
    flipTriangleWinding(lg);
    const left = new THREE.Mesh(lg, mat);
    left.position.set(0, y, z);
    left.rotation.z = -dih;
    left.castShadow = true;
    group.add(left);
  }

  function addWinglet(group, mat, side, x, y, z, tc, h) {
    const geo = makeFighterFinGeo(tc * 1.25, tc * 0.45, h, tc * 0.95, 0.09);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(side * x, y - 0.05, z);
    m.rotation.z = -side * 0.14;
    m.castShadow = true;
    group.add(m);
  }

  // ---- configurable transport aircraft (airliners and the business jet) ----
  function buildAirlinerV2(c) {
    const g = new THREE.Group();
    const L = c.L, R = c.R, hs = c.hs || 1, z0 = -L / 2;
    const geo = makeBodyGeo({
      L, R, z0, heightScale: hs, noseLen: c.noseLen, tailLen: c.tailLen, tailEndR: c.tailEndR,
      tailUp: c.tailUp, noseDrop: c.noseDrop || 0,
    });
    const prof = geo.userData.profileAt;
    const fmat = new THREE.MeshPhongMaterial({
      map: makeFuselageTexture(Object.assign({ L, R, hs }, c.livery)), shininess: 55, specular: 0x666666,
    });
    const fus = new THREE.Mesh(geo, fmat);
    fus.castShadow = true;
    g.add(fus);

    const accentMat = new THREE.MeshPhongMaterial({ color: c.accent, shininess: 60, specular: 0x667788 });
    const wingMat = new THREE.MeshPhongMaterial({ color: c.wingColor || 0xdde1e6, shininess: 45, specular: 0x555555 });
    const bellyMat = new THREE.MeshPhongMaterial({ color: c.livery.belly || 0xc3c8ce, shininess: 30 });
    const darkMat = new THREE.MeshPhongMaterial({ color: 0x2c2f33, shininess: 30 });
    const gearMat = new THREE.MeshPhongMaterial({ color: 0xb9bec4, shininess: 60 });

    // optional upper deck hump (747)
    if (c.hump) {
      const h = c.hump;
      const hg = makeBodyGeo({ L: h.L, R: h.R, z0: h.z0, noseLen: h.noseLen, tailLen: h.tailLen, tailEndR: 0.25, tailUp: 0, seg: 22 });
      const tex = makeFuselageTexture({
        L: h.L, R: h.R, base: '#f3f5f7',
        windows: [{ ang: 0.2, u0: 7, u1: h.L - 8, pitch: 0.62, w: 0.34, h: 0.46 }],
      });
      const hm = new THREE.Mesh(hg, new THREE.MeshPhongMaterial({ map: tex, shininess: 55, specular: 0x666666 }));
      hm.position.y = h.y;
      hm.userData.skyboundNoseDoorPart = !!c.moveHumpWithNose;
      hm.castShadow = true;
      g.add(hm);
    }

    // ---- wing ----
    const wing = c.wing;
    const rootLEz = z0 + c.wingFrac * L;
    const wingZ = rootLEz + wing.rc / 2;
    const wingY = c.wingY * R * hs;
    const dih = wing.dih || 0;
    const wingYAt = (x) => wingY + x * Math.sin(dih);
    const leY = (x) => {
      const k = wing.kink;
      if (k && x <= k.x) return wing.rc / 2 - k.sweep * (x / k.x);
      if (k) return wing.rc / 2 - k.sweep - (wing.sweep - k.sweep) * ((x - k.x) / (wing.halfSpan - k.x));
      return wing.rc / 2 - wing.sweep * (x / wing.halfSpan);
    };
    const leZ = (x) => wingZ - leY(x);
    addWingPair(g, wingMat, wing, wingY, wingZ);

    // wing-body fairing
    const fair = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), bellyMat);
    fair.scale.set(R * 0.96, Math.abs(wingY) * 0.9 + wing.thick, wing.rc * 0.62);
    fair.position.set(0, wingY - wing.thick * 0.3, wingZ + wing.rc * 0.05);
    fair.castShadow = true;
    g.add(fair);

    // winglets
    const tipX = wing.halfSpan * Math.cos(dih);
    const tipY = wingYAt(wing.halfSpan);
    if (c.winglet) {
      const tipZ = wingZ - leY(wing.halfSpan) + wing.tc * 0.5;
      [-1, 1].forEach((s) => addWinglet(g, accentMat, s, tipX, tipY, tipZ, wing.tc, c.winglet));
    }
    const navL = makeNavLight(0xff3b3b, Math.max(0.08, R * 0.05)); navL.position.set(-tipX, tipY, wingZ - leY(wing.halfSpan) + wing.tc * 0.6); g.add(navL);
    const navR = makeNavLight(0x38ff6a, Math.max(0.08, R * 0.05)); navR.position.set(tipX, tipY, wingZ - leY(wing.halfSpan) + wing.tc * 0.6); g.add(navR);

    // ---- engines under the wing (real pylons) ----
    let nacBottom = 0;
    (c.engineX || []).forEach((ex) => {
      const re = c.engRe, Ln = c.engL;
      const wingBottom = wingYAt(ex) - wing.thick * 0.5;
      const gap = 0.32 * re;
      const ny = wingBottom - gap - re;
      const nz = leZ(ex) - 0.16 * Ln;
      nacBottom = Math.min(nacBottom, ny - re);
      [-1, 1].forEach((s) => {
        const nac = makeNacelle(re, Ln, c.engColor);
        nac.position.set(s * ex, ny, nz);
        g.add(nac);
        const pyl = new THREE.Mesh(new THREE.BoxGeometry(0.16 * re + 0.06, gap + 0.7 * re, 0.62 * Ln), wingMat);
        pyl.position.set(s * ex, wingBottom - gap / 2 - 0.05 * re, nz + 0.1 * Ln);
        pyl.castShadow = true;
        g.add(pyl);
      });
    });

    // rear fuselage-mounted engines (business jet)
    if (c.rearEngine) {
      const e = c.rearEngine;
      const nz = z0 + e.zFrac * L;
      const pr = prof(nz);
      [-1, 1].forEach((s) => {
        const nx = s * (pr.r + e.re * 0.95);
        const nac = makeNacelle(e.re, e.L, c.engColor);
        nac.position.set(nx, pr.yc + e.y, nz);
        g.add(nac);
        const pyl = new THREE.Mesh(new THREE.BoxGeometry(e.re * 1.1, 0.34, e.L * 0.62), bellyMat);
        pyl.position.set(s * (pr.r + e.re * 0.35), pr.yc + e.y - e.re * 0.35, nz + 0.1 * e.L);
        pyl.castShadow = true;
        g.add(pyl);
      });
    }

    // ---- tail ----
    const fn = c.fin;
    const zEnd = z0 + L;
    const finZ = zEnd - fn.zTEoff - fn.rc / 2;
    const zBack = finZ + fn.rc / 2;
    const pb = prof(Math.min(zBack, zEnd - 0.1));
    const finBase = pb.yc + pb.r * hs * 0.15;
    const finTotalH = Math.max(0.5, R * hs - finBase) + fn.h + (pb.yc > 0 ? pb.yc * 0.2 : 0);
    const finGeometry = makeFighterFinGeo(fn.rc, fn.tc, finTotalH, fn.sweep + (finTotalH - fn.h) * 0.45, 0.28 + R * 0.05);
    const finMaterial = skyboundTailMaterial(c, accentMat, finGeometry);
    const fin = new THREE.Mesh(finGeometry, finMaterial);
    fin.position.set(0, finBase, finZ);
    fin.castShadow = true;
    g.add(fin);
    const finTop = finBase + finTotalH;
    const tailLight = makeNavLight(0xffffff, Math.max(0.08, R * 0.05));
    tailLight.position.set(0, pb.yc + pb.r * 0.3, zEnd + 0.1);
    g.add(tailLight);

    const st = c.stab;
    const stabZ = zEnd - st.zTEoff - st.rc / 2;
    const ps = prof(stabZ);
    let stabY = ps.yc + ps.r * 0.15;
    let stabZpos = stabZ;
    if (st.tTail) {
      stabY = finTop - 0.35;
      stabZpos = finZ - fn.rc / 2 + (fn.sweep + (finTotalH - fn.h) * 0.45) + fn.tc / 2 - st.rc * 0.3;
    }
    addWingPair(g, wingMat, { rc: st.rc, tc: st.tc, halfSpan: st.halfSpan, sweep: st.sweep, thick: 0.2 + R * 0.05, dih: st.dih || 0 }, stabY, stabZpos);

    // ---- landing gear (tyres touch gearBottom) ----
    const gearGrp = new THREE.Group();
    const tiltBogies = [];
    g.add(gearGrp);
    const gearBottom = Math.min(-(R * hs + c.gearLen), nacBottom - 0.55 * R);
    function wheelAxle(x, y, z, n, wR, wW, spread, target) {
      for (let k = 0; k < n; k++) {
        const off = (k - (n - 1) / 2) * spread;
        const w = makeWheel(wR, wW);
        w.position.set(x + off, y, z);
        (target || gearGrp).add(w);
      }
    }
    // nose gear
    const ngZ = z0 + c.noseGearZ;
    const ngTop = prof(ngZ).yc - R * hs * 0.65;
    const ngY = gearBottom + c.noseWheelR;
    strutBetween(gearGrp, [0, ngTop, ngZ], [0, ngY, ngZ], 0.07 + R * 0.025, gearMat);
    wheelAxle(0, ngY, ngZ, 2, c.noseWheelR, c.noseWheelR * 0.7, c.noseWheelR * 1.05);
    const taxi = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.2), new THREE.MeshBasicMaterial({ color: 0xffffee }));
    taxi.position.set(0, ngTop + 0.1, ngZ - 0.2);
    gearGrp.add(taxi);
    // main gear
    c.mains.forEach((m) => {
      const mz = z0 + m.zFrac * L;
      const mWy = gearBottom + c.mainWheelR;
      [-1, 1].forEach((s) => {
        const onWing = m.x > R * 0.92;
        const top = onWing ? wingYAt(m.x) - wing.thick * 0.5 + 0.1 : -R * hs * 0.72;
        const sx = s * m.x;
        strutBetween(gearGrp, [sx, top, mz], [sx, mWy, mz], 0.1 + c.mainWheelR * 0.16, gearMat);
        if (c.tiltBogie && m.axles > 1) {
          const bogie = new THREE.Group();
          bogie.position.set(sx, mWy, mz);
          gearGrp.add(bogie);
          tiltBogies.push(bogie);
          const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, (m.axles - 1) * m.spacing + 0.4), darkMat);
          beam.position.set(0, 0, 0);
          bogie.add(beam);
          for (let a = 0; a < m.axles; a++) {
            const azOff = (a - (m.axles - 1) / 2) * m.spacing;
            wheelAxle(0, 0, azOff, m.per, c.mainWheelR, c.mainWheelR * 0.55, c.mainWheelR * 0.62, bogie);
          }
        } else {
          if (m.axles > 1) {
            const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, (m.axles - 1) * m.spacing + 0.4), darkMat);
            beam.position.set(sx, mWy, mz);
            gearGrp.add(beam);
          }
          for (let a = 0; a < m.axles; a++) {
            const az = mz + (a - (m.axles - 1) / 2) * m.spacing;
            wheelAxle(sx, mWy, az, m.per, c.mainWheelR, c.mainWheelR * 0.55, c.mainWheelR * 0.62);
          }
        }
        // trunnion brace on wing-mounted legs
        if (onWing) strutBetween(gearGrp, [sx, top, mz - 0.6], [sx, mWy + 0.6, mz], 0.06, gearMat);
      });
    });

    g.userData.wingYAt = wingYAt;
    function update(dt, mode) {
      const air = mode !== 'menu' && !state.onGround;
      const target = air ? 0.27 : 0;
      const rate = air ? 3.2 : 10;
      for (let i = 0; i < tiltBogies.length; i++) tiltBogies[i].rotation.x += (target - tiltBogies[i].rotation.x) * (1 - Math.exp(-dt * rate));
    }
    return {
      group: g, propGroup: null, gearBottom, gearGroup: gearGrp, update: c.tiltBogie ? update : null,
      bogies: tiltBogies, eye: [0, R * hs * 0.35, z0 + c.noseLen * 0.8],
    };
  }

  // ---- Cessna-style light aircraft (separate: prop, high wing, struts) ----
  function buildCessnaV2() {
    const g = new THREE.Group();
    const L = 8.3, R = 0.6, hs = 1.15, z0 = -L / 2;
    const geo = makeBodyGeo({ L, R, z0, heightScale: hs, noseLen: 1.5, tailLen: 3.7, tailEndR: 0.07, tailUp: 0.5, noseStart: 0.6, noseP: 3, seg: 22 });
    const prof = geo.userData.profileAt;
    const tex = makeFuselageTexture({
      L, R, hs, base: '#f4f5f6',
      cheat: { color: '#b32d2d', width: 0.34, ang: -0.1, u0: 1.0, u1: L - 0.25, riseFrom: 4.2, rise: 0.32 },
      windows: [
        { ang: 0.34, u0: 2.15, u1: 3.15, pitch: 1.0, w: 0.78, h: 0.44 },
        { ang: 0.30, u0: 4.55, u1: 4.55, pitch: 1, w: 0.34, h: 0.28 },
      ],
      doors: [],
      text: { str: 'N172SK', u: 5.9, ang: 0.28, size: 0.22, color: '#2a3340' },
    });
    const fus = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ map: tex, shininess: 60, specular: 0x777777 }));
    fus.castShadow = true;
    g.add(fus);

    const red = new THREE.MeshPhongMaterial({ color: 0xb32d2d, shininess: 70, specular: 0x777777 });
    const metal = new THREE.MeshPhongMaterial({ color: 0x9a9ea4, shininess: 90, specular: 0xcccccc });
    const wingMat = new THREE.MeshPhongMaterial({ color: 0xf1f2f3, shininess: 55, specular: 0x666666 });
    const glass = new THREE.MeshPhongMaterial({ color: 0x1c3646, transparent: true, opacity: 0.74, shininess: 120, specular: 0xbfe0ff });

    const wing = { rc: 1.65, tc: 1.1, halfSpan: 5.5, sweep: 0.12, thick: 0.17, dih: 0.03 };
    const wingY = R * hs * 0.9, wingZ = -0.2;
    addWingPair(g, wingMat, wing, wingY, wingZ);
    const windshield = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), glass);
    windshield.scale.set(R * 0.9, R * hs * 0.5, 1.55);
    windshield.position.set(0, R * hs * 0.5, -1.15);
    g.add(windshield);

    // wing struts: fuselage side -> mid wing (attached at both ends)
    [-1, 1].forEach((s) => {
      strutBetween(g, [s * 0.5, -R * hs * 0.55, -0.1], [s * 2.3, wingY + s * 0 + 2.3 * Math.sin(wing.dih) - 0.04, -0.28], 0.045, metal);
      strutBetween(g, [s * 0.5, -R * hs * 0.55, -0.1], [s * 2.3, wingY + 2.3 * Math.sin(wing.dih) - 0.04, 0.12], 0.03, metal);
    });
    const navL = makeNavLight(0xff3b3b, 0.07); navL.position.set(-5.5, wingY + 5.5 * Math.sin(0.03), wingZ + 0.8); g.add(navL);
    const navR = makeNavLight(0x38ff6a, 0.07); navR.position.set(5.5, wingY + 5.5 * Math.sin(0.03), wingZ + 0.8); g.add(navR);

    // tail
    const zEnd = z0 + L;
    const pb = prof(zEnd - 0.5);
    const finZ = zEnd - 0.5 - 0.75;
    const fin = new THREE.Mesh(makeFighterFinGeo(1.5, 0.8, 1.5 + (R * hs - (pb.yc - 0.1)) * 0.0 + 0.5, 0.95, 0.12), red);
    fin.position.set(0, pb.yc - 0.15, finZ);
    fin.castShadow = true;
    g.add(fin);
    const ps = prof(zEnd - 0.35 - 0.5);
    addWingPair(g, wingMat, { rc: 1.0, tc: 0.62, halfSpan: 1.75, sweep: 0.3, thick: 0.1 }, ps.yc + 0.02, zEnd - 0.35 - 0.5);

    // fixed gear: legs run from the fuselage to wheels that touch the ground
    const gearBottom = -(R * hs + 0.58);
    const wr = 0.21;
    const mainY = gearBottom + wr;
    [-1, 1].forEach((s) => {
      strutBetween(g, [s * 0.38, -R * hs * 0.5, 0.05], [s * 1.12, mainY + 0.05, 0.25], 0.05, metal);
      const wheel = makeWheel(wr, 0.16); wheel.position.set(s * 1.12, mainY, 0.25); g.add(wheel);
      const pant = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), wingMat);
      pant.scale.set(0.1, wr * 1.15, 0.5); pant.position.set(s * (1.12 + 0.13), mainY + 0.02, 0.25); g.add(pant);
    });
    const ngz = -1.55;
    strutBetween(g, [0, -R * hs * 0.45, ngz], [0, mainY + 0.02, ngz - 0.05], 0.05, metal);
    const nw = makeWheel(0.18, 0.13); nw.position.set(0, gearBottom + 0.18, ngz - 0.05); g.add(nw);

    // spinner + propeller
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.45, 14), metal);
    spinner.rotation.x = -Math.PI / 2;
    spinner.position.z = z0 - 0.2;
    g.add(spinner);
    const propGroup = new THREE.Group();
    const bladeMat = new THREE.MeshPhongMaterial({ color: 0x1a1a1a, shininess: 40 });
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.9, 0.04), bladeMat);
    const b2 = b1.clone(); b2.rotation.z = Math.PI / 2;
    propGroup.add(b1, b2);
    propGroup.position.z = z0 - 0.02;
    g.add(propGroup);

    return { group: g, propGroup, gearBottom, eye: [0, 0.45, -0.9] };
  }

  const AIRLINE_BLUE = '#1a4b8c';
  const PLANES_CFG = {
    a320: {
      L: 37.6, R: 1.98, noseLen: 4.3, tailLen: 11.5, tailEndR: 0.2, tailUp: 1.3, noseDrop: 0.35,
      accent: 0x0a63a8, wingFrac: 0.4, wingY: -0.52, gearLen: 1.85,
      wing: { rc: 6.3, tc: 1.45, halfSpan: 17.9, sweep: 8.2, dih: 0.1, thick: 0.5, kink: { x: 5.0, sweep: 2.3, chord: 4.7 } },
      engineX: [5.75], engRe: 1.05, engL: 4.2, winglet: 2.0,
      fin: { rc: 6.4, tc: 2.1, h: 5.4, sweep: 4.4, zTEoff: 3.4 },
      stab: { rc: 4.0, tc: 1.3, halfSpan: 6.2, sweep: 3.7, zTEoff: 3.0, dih: 0.06 },
      noseGearZ: 4.6, noseWheelR: 0.4, mainWheelR: 0.55,
      mains: [{ x: 3.8, zFrac: 0.47, axles: 1, per: 2, spacing: 0 }],
      livery: {
        belly: '#cfd4da', cockpit: { u0: 2.2, u1: 3.9 }, winColor: '#1d2a38',
        cheat: { color: '#0a63a8', width: 0.5, ang: -0.1, u0: 4.2, u1: 37.3, riseFrom: 27, rise: 0.4 },
        windows: [{ ang: 0.2, u0: 5.1, u1: 33, pitch: 0.54, w: 0.28, h: 0.38 }],
        doors: [5.0, 12.2, 26.3, 33.4],
        text: { str: 'SKYBOUND', u: 15.5, ang: 0.52, size: 0.8, color: '#0a63a8' },
      },
    },
    b787: {
      L: 62.8, R: 2.9, noseLen: 6.3, tailLen: 17, tailEndR: 0.3, tailUp: 2.0, noseDrop: 0.5,
      accent: 0x16406e, wingFrac: 0.4, wingY: -0.5, gearLen: 2.6,
      wing: { rc: 11.0, tc: 1.9, halfSpan: 30.0, sweep: 15.5, dih: 0.1, thick: 0.8, kink: { x: 8.5, sweep: 3.8, chord: 8.2 } },
      engineX: [9.9], engRe: 1.55, engL: 6.3, winglet: 0,
      fin: { rc: 10.5, tc: 3.0, h: 5.6, sweep: 6.0, zTEoff: 6.2 },
      stab: { rc: 6.2, tc: 1.8, halfSpan: 9.4, sweep: 5.0, zTEoff: 5.4, dih: 0.07 },
      noseGearZ: 7.4, noseWheelR: 0.55, mainWheelR: 0.62,
      mains: [{ x: 5.4, zFrac: 0.48, axles: 3, per: 2, spacing: 1.45 }],
      livery: {
        belly: '#c9ced4', cockpit: { u0: 2.6, u1: 5.2 }, winColor: '#18232f',
        cheat: { color: '#16406e', width: 0.7, ang: -0.1, u0: 6, u1: 62.5, riseFrom: 46, rise: 0.5 },
        windows: [{ ang: 0.22, u0: 7.6, u1: 54.5, pitch: 0.64, w: 0.38, h: 0.5 }],
        doors: [7.3, 18.5, 41.5, 55.6],
        text: { str: 'SKYBOUND  DREAMLINER', u: 28, ang: 0.62, size: 1.0, color: '#16406e' },
      },
    },
    a330: {
      L: 63.7, R: 2.82, noseLen: 6.2, tailLen: 18, tailEndR: 0.3, tailUp: 2.0, noseDrop: 0.5,
      accent: 0x0b4f9c, wingFrac: 0.4, wingY: -0.5, gearLen: 2.5,
      wing: { rc: 10.2, tc: 2.1, halfSpan: 30.0, sweep: 14.5, dih: 0.09, thick: 0.75, kink: { x: 8.0, sweep: 3.9, chord: 7.8 } },
      engineX: [10.6], engRe: 1.4, engL: 5.8, winglet: 2.6,
      fin: { rc: 9.8, tc: 3.0, h: 5.9, sweep: 6.5, zTEoff: 5.6 },
      stab: { rc: 5.8, tc: 1.8, halfSpan: 9.0, sweep: 4.8, zTEoff: 5.0, dih: 0.06 },
      noseGearZ: 7.2, noseWheelR: 0.5, mainWheelR: 0.58,
      mains: [{ x: 4.8, zFrac: 0.48, axles: 2, per: 2, spacing: 1.4 }],
      livery: {
        belly: '#c9ced6', cockpit: { u0: 2.4, u1: 5.0 }, winColor: '#1d2a38',
        tailBand: { color: '#0b4f9c', from: 55 },
        cheat: { color: '#0b4f9c', width: 0.6, ang: -0.1, u0: 6, u1: 55, riseFrom: 48, rise: 0.45 },
        windows: [{ ang: 0.2, u0: 7.4, u1: 54, pitch: 0.56, w: 0.29, h: 0.4 }],
        doors: [7.0, 15.5, 41.0, 53.6],
        text: { str: 'AIRBUS A330', u: 27, ang: 0.62, size: 0.9, color: '#0b4f9c' },
      },
    },
    a380: {
      L: 72.7, R: 3.57, hs: 1.18, noseLen: 8.0, tailLen: 20, tailEndR: 0.45, tailUp: 2.6, noseDrop: 0.7,
      accent: 0x1d4f91, wingFrac: 0.39, wingY: -0.4, gearLen: 3.0,
      wing: { rc: 16.5, tc: 3.3, halfSpan: 39.0, sweep: 21.0, dih: 0.07, thick: 1.0, kink: { x: 11.5, sweep: 7.5, chord: 11.2 } },
      engineX: [12.2, 26.0], engRe: 1.75, engL: 7.4, winglet: 3.2,
      fin: { rc: 14.0, tc: 4.0, h: 7.4, sweep: 9.0, zTEoff: 7.2 },
      stab: { rc: 8.6, tc: 2.6, halfSpan: 15.2, sweep: 7.0, zTEoff: 6.4, dih: 0.06 },
      noseGearZ: 9.2, noseWheelR: 0.62, mainWheelR: 0.72,
      mains: [{ x: 6.0, zFrac: 0.5, axles: 3, per: 2, spacing: 1.7 }, { x: 2.5, zFrac: 0.535, axles: 3, per: 2, spacing: 1.7 }],
      livery: {
        belly: '#c9ced6', cockpit: { u0: 3.0, u1: 6.4 }, winColor: '#18232f',
        cheat: { color: '#1d4f91', width: 0.7, ang: -0.35, u0: 7, u1: 72.4, riseFrom: 54, rise: 0.5 },
        windows: [
          { ang: 0.0, u0: 8.4, u1: 62.5, pitch: 0.66, w: 0.34, h: 0.46 },
          { ang: 0.5, u0: 11.5, u1: 62, pitch: 0.66, w: 0.3, h: 0.4 },
        ],
        doors: [8.0, 20.0, 42.0, 62.0],
        text: { str: 'SKYBOUND  A380', u: 32, ang: -0.62, size: 1.0, color: '#1d4f91' },
      },
    },
    b777: {
      L: 73.9, R: 3.1, noseLen: 7.6, tailLen: 20, tailEndR: 0.35, tailUp: 2.4, noseDrop: 0.55,
      accent: 0x1a5fae, wingFrac: 0.4, wingY: -0.5, gearLen: 2.7,
      wing: { rc: 12.0, tc: 2.6, halfSpan: 31.0, sweep: 15.5, dih: 0.08, thick: 0.9, kink: { x: 9.0, sweep: 4.3, chord: 8.8 } },
      engineX: [10.4], engRe: 1.95, engL: 7.4, winglet: 0,
      fin: { rc: 12.5, tc: 3.6, h: 6.4, sweep: 7.8, zTEoff: 7.0 },
      stab: { rc: 7.5, tc: 2.2, halfSpan: 10.6, sweep: 6.0, zTEoff: 6.2, dih: 0.06 },
      noseGearZ: 8.6, noseWheelR: 0.55, mainWheelR: 0.65,
      mains: [{ x: 5.2, zFrac: 0.49, axles: 3, per: 2, spacing: 1.55 }],
      livery: {
        belly: '#c9ced4', cockpit: { u0: 2.8, u1: 5.6 }, winColor: '#1d2a38',
        cheat: { color: '#1a5fae', width: 0.65, ang: -0.1, u0: 7, u1: 73.5, riseFrom: 55, rise: 0.5 },
        windows: [{ ang: 0.2, u0: 8.8, u1: 63.5, pitch: 0.6, w: 0.32, h: 0.44 }],
        doors: [8.4, 19.5, 44.5, 62.5],
        text: { str: 'SKYBOUND  777', u: 32, ang: 0.62, size: 1.0, color: '#1a5fae' },
      },
    },
    b747: {
      L: 76.3, R: 3.25, noseLen: 8.0, tailLen: 21, tailEndR: 0.35, tailUp: 2.6, noseDrop: 0.55,
      accent: 0x12345f, wingFrac: 0.4, wingY: -0.5, gearLen: 2.9,
      wing: { rc: 14.0, tc: 3.0, halfSpan: 34.5, sweep: 17.0, dih: 0.07, thick: 1.0, kink: { x: 11.0, sweep: 7.0, chord: 8.5 } },
      engineX: [12.4, 25.0], engRe: 1.55, engL: 6.4, winglet: 2.6,
      hump: { L: 36, R: 2.0, z0: -29.65, noseLen: 9.5, tailLen: 16, y: 3.15 },
      fin: { rc: 13.5, tc: 3.8, h: 7.2, sweep: 8.8, zTEoff: 7.6 },
      stab: { rc: 8.0, tc: 2.4, halfSpan: 11.5, sweep: 6.5, zTEoff: 6.8, dih: 0.06 },
      noseGearZ: 9.0, noseWheelR: 0.6, mainWheelR: 0.66,
      mains: [{ x: 5.8, zFrac: 0.5, axles: 2, per: 2, spacing: 1.55 }, { x: 2.0, zFrac: 0.535, axles: 2, per: 2, spacing: 1.55 }],
      livery: {
        belly: '#c6ccd4', cockpit: { u0: 3.0, u1: 5.8 }, winColor: '#18232f',
        cheat: { color: '#12345f', width: 0.7, ang: -0.1, u0: 7, u1: 76, riseFrom: 58, rise: 0.5 },
        windows: [{ ang: 0.2, u0: 9, u1: 66, pitch: 0.62, w: 0.32, h: 0.44 }],
        doors: [8.6, 19, 46, 66],
        text: { str: 'SKYBOUND  747-8', u: 33, ang: 0.62, size: 1.0, color: '#12345f' },
      },
    },
    g7500: {
      L: 33.9, R: 1.32, hs: 0.96, noseLen: 4.6, tailLen: 10.5, tailEndR: 0.2, tailUp: 1.1, noseDrop: 0.25,
      accent: 0x1f3f6b, wingFrac: 0.4, wingY: -0.55, gearLen: 1.5,
      wing: { rc: 5.6, tc: 1.3, halfSpan: 15.8, sweep: 9.0, dih: 0.04, thick: 0.4, kink: { x: 3.4, sweep: 2.1, chord: 3.6 } },
      engineX: [], engRe: 0.8, engL: 3.8, winglet: 1.4,
      rearEngine: { zFrac: 0.8, re: 0.8, L: 3.8, y: 0.2 },
      fin: { rc: 7.0, tc: 2.4, h: 4.6, sweep: 5.4, zTEoff: 1.5 },
      stab: { rc: 3.3, tc: 1.1, halfSpan: 4.1, sweep: 2.5, zTEoff: 0, dih: 0.0, tTail: true },
      noseGearZ: 4.6, noseWheelR: 0.3, mainWheelR: 0.38,
      mains: [{ x: 1.95, zFrac: 0.5, axles: 1, per: 2, spacing: 0 }],
      livery: {
        belly: '#d0d4da', cockpit: { u0: 2.0, u1: 3.6 }, winColor: '#18232f',
        cheat: { color: '#1f3f6b', width: 0.38, ang: -0.12, u0: 4.2, u1: 33.6, riseFrom: 24, rise: 0.4 },
        windows: [{ ang: 0.2, u0: 6.5, u1: 25.5, pitch: 0.62, w: 0.3, h: 0.36 }],
        doors: [5.5],
        text: { str: 'N7500', u: 18, ang: 0.5, size: 0.55, color: '#1f3f6b' },
      },
    },
  };

  // ---- added airliner / jet configs ----
  const CONC_LIV = {
    belly: '#d9dde3', cockpit: { u0: 10.5, u1: 13.5 }, winColor: '#1d2a38',
    cheat: { color: '#6f7782', width: 0.3, ang: -0.1, u0: 15, u1: 61, riseFrom: 50, rise: 0.2 },
    windows: [{ ang: 0.2, u0: 17, u1: 56, pitch: 0.62, w: 0.17, h: 0.25 }], doors: [16, 50],
    text: { str: 'SKYBOUND  CONCORDE', u: 35, ang: 0.62, size: 0.7, color: '#4a5058' },
  };
  PLANES_CFG.concorde = {
    L: 61.7, R: 1.35, noseLen: 16, tailLen: 8, tailEndR: 0.3, tailUp: 0.4, noseDrop: 1.2,
    accent: 0x8a8f96, wingFrac: 0.37, wingY: -0.5, gearLen: 2.9,
    wing: { rc: 28, tc: 1.6, halfSpan: 12.2, sweep: 26.4, dih: 0, thick: 0.55 },
    engineX: [3.9, 5.5], engRe: 0.62, engL: 11, winglet: 0,
    fin: { rc: 9.5, tc: 3.2, h: 6.0, sweep: 5.5, zTEoff: 0.3 },
    stab: { rc: 0.2, tc: 0.2, halfSpan: 0.05, sweep: 0, zTEoff: 1, dih: 0 },
    noseGearZ: 8, noseWheelR: 0.45, mainWheelR: 0.6,
    mains: [{ x: 4.7, zFrac: 0.72, axles: 2, per: 2, spacing: 1.5 }],
    livery: CONC_LIV,
  };
  PLANES_CFG.cmini = Object.assign({}, PLANES_CFG.concorde, {
    accent: 0xb3201f,
    livery: Object.assign({}, CONC_LIV, {
      cheat: Object.assign({}, CONC_LIV.cheat, { color: '#b3201f', width: 0.45 }),
      text: { str: 'CONCORDE MINI', u: 35, ang: 0.62, size: 0.8, color: '#b3201f' },
    }),
  });
  PLANES_CFG.lear = {
    L: 17.7, R: 0.76, noseLen: 3.4, tailLen: 5.4, tailEndR: 0.15, tailUp: 0.5, noseDrop: 0.15,
    accent: 0x9b1c1c, wingFrac: 0.42, wingY: -0.55, gearLen: 0.95,
    wing: { rc: 2.7, tc: 1.0, halfSpan: 7.2, sweep: 2.6, dih: 0.05, thick: 0.25 },
    engineX: [], engRe: 0.45, engL: 2.4, winglet: 0.9,
    rearEngine: { zFrac: 0.78, re: 0.45, L: 2.4, y: 0.1 },
    fin: { rc: 3.8, tc: 1.4, h: 2.3, sweep: 2.6, zTEoff: 0.9 },
    stab: { rc: 2.0, tc: 0.8, halfSpan: 2.6, sweep: 1.4, zTEoff: 0.2, dih: 0, tTail: true },
    noseGearZ: 2.8, noseWheelR: 0.22, mainWheelR: 0.27,
    mains: [{ x: 1.3, zFrac: 0.5, axles: 1, per: 1, spacing: 0 }],
    livery: {
      belly: '#d6dadf', cockpit: { u0: 2.0, u1: 3.3 }, winColor: '#18232f',
      cheat: { color: '#9b1c1c', width: 0.24, ang: -0.12, u0: 3.6, u1: 17.4, riseFrom: 12, rise: 0.3 },
      windows: [{ ang: 0.2, u0: 4.6, u1: 12.4, pitch: 0.7, w: 0.2, h: 0.26 }], doors: [4.2],
      text: { str: 'N75SK', u: 9, ang: 0.5, size: 0.4, color: '#9b1c1c' },
    },
  };
  PLANES_CFG.a350 = {
    L: 66.8, R: 2.95, noseLen: 6.8, tailLen: 18, tailEndR: 0.3, tailUp: 2.0, noseDrop: 0.5,
    accent: 0x0c6b7a, wingFrac: 0.4, wingY: -0.5, gearLen: 2.6,
    wing: { rc: 11.2, tc: 2.0, halfSpan: 32.4, sweep: 16, dih: 0.1, thick: 0.8, kink: { x: 8.8, sweep: 4.0, chord: 8.4 } },
    engineX: [10.3], engRe: 1.6, engL: 6.6, winglet: 3.0,
    fin: { rc: 10.8, tc: 3.2, h: 5.8, sweep: 6.2, zTEoff: 6.2 },
    stab: { rc: 6.2, tc: 1.8, halfSpan: 9.6, sweep: 5.2, zTEoff: 5.4, dih: 0.07 },
    noseGearZ: 7.6, noseWheelR: 0.56, mainWheelR: 0.63,
    mains: [{ x: 5.6, zFrac: 0.48, axles: 3, per: 2, spacing: 1.5 }],
    livery: {
      belly: '#c9ced4', cockpit: { u0: 2.6, u1: 5.4 }, winColor: '#18232f',
      cheat: { color: '#0c6b7a', width: 0.7, ang: -0.1, u0: 6.5, u1: 66.4, riseFrom: 49, rise: 0.5 },
      windows: [{ ang: 0.22, u0: 8, u1: 58, pitch: 0.62, w: 0.36, h: 0.48 }], doors: [7.6, 19.5, 44, 59],
      text: { str: 'SKYBOUND  A350', u: 31, ang: 0.62, size: 1.0, color: '#0c6b7a' },
    },
  };

  const buildPlaneFromCfg = (key) => () => {
    const c = PLANES_CFG[key];
    const out = buildAirlinerV2(c);
    return out;
  };


  // ================================================================
  // Stealth air-superiority fighter — twin canted fins, diamond wing,
  // side intakes, twin afterburning nozzles, wingtip missiles.
  // Built at FIGHTER_SCALE so the wheels land exactly on the ground
  // clamp (aircraft origin rides 3.3 m above the surface).
  // ================================================================
  const FIGHTER_SCALE = 1.75;

  // Vertical fin: shape drawn in (aft-distance, height), thickness along X.
  function makeFighterFinGeo(rootChord, tipChord, height, sweep, thickness) {
    const shape = new THREE.Shape();
    shape.moveTo(-rootChord / 2, 0);
    shape.lineTo(rootChord / 2, 0);
    shape.lineTo(-rootChord / 2 + sweep + tipChord, height);
    shape.lineTo(-rootChord / 2 + sweep, height);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
    geo.translate(0, 0, -thickness / 2);
    geo.rotateY(-Math.PI / 2);
    return geo;
  }

  function buildFighter() {
    const g = new THREE.Group();
    const bodyTex = makePanelTexture('#7f8993', '#4c535a', 4, 10);
    const body = new THREE.MeshPhongMaterial({ color: 0x80878f, map: bodyTex, shininess: 30, specular: 0x3a3f44 });
    const dark = new THREE.MeshPhongMaterial({ color: 0x2b3036, shininess: 28, specular: 0x333333 });
    const black = new THREE.MeshBasicMaterial({ color: 0x07080a, side: THREE.DoubleSide });
    const glass = new THREE.MeshPhongMaterial({ color: 0x5a4418, transparent: true, opacity: 0.88, shininess: 60, specular: 0x6a5a30 });
    const missileMat = new THREE.MeshPhongMaterial({ color: 0xe9e9ea, shininess: 60 });

    // ---- fuselage (flattened tube) ----
    const fus = new THREE.Group();
    const nose = buildFuselage({ startZ: -5.5, radial: 14, parts: [{ r0: 0.03, r1: 0.36, len: 1.9 }] }, dark);
    const rest = buildFuselage({
      startZ: -3.6, radial: 14,
      parts: [
        { r0: 0.36, r1: 0.60, len: 1.5 },
        { r0: 0.60, r1: 0.74, len: 2.0 },
        { r0: 0.74, r1: 0.74, len: 2.4 },
        { r0: 0.74, r1: 0.52, len: 2.0 },
      ],
    }, body);
    fus.add(nose, rest);
    fus.scale.set(1.22, 0.82, 1);
    g.add(fus);

    const probe = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.03, 1.3, 6), dark);
    probe.rotation.x = Math.PI / 2;
    probe.position.set(0, 0, -6.05);
    g.add(probe);

    // dorsal spine behind the canopy
    const spine = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), body);
    spine.scale.set(0.5, 0.26, 2.3);
    spine.position.set(0, 0.36, 0.6);
    g.add(spine);

    // canopy
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.8, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), glass);
    canopy.scale.set(0.52, 0.62, 1.7);
    canopy.position.set(0, 0.3, -2.4);
    g.add(canopy);

    // chine strakes along the forebody
    addSurfacePair(g, body, { rootChord: 4.0, tipChord: 0.1, halfSpan: 1.25, sweep: 3.7, thickness: 0.08, y: -0.04, z: -2.3 });

    // ---- wings: trapezoid with forward-swept trailing edge ----
    addSurfacePair(g, body, { rootChord: 5.4, tipChord: 1.5, halfSpan: 3.7, sweep: 3.0, thickness: 0.14, y: -0.12, z: 1.55 });

    // all-moving tailplanes
    addSurfacePair(g, body, { rootChord: 2.6, tipChord: 0.9, halfSpan: 2.1, sweep: 1.6, thickness: 0.09, y: -0.08, z: 3.9 });

    // canted twin fins
    [-1, 1].forEach((side) => {
      const fin = new THREE.Mesh(makeFighterFinGeo(3.0, 1.1, 1.9, 1.7, 0.1), body);
      fin.position.set(side * 0.62, 0.32, 3.5);
      fin.rotation.z = -side * 0.42;
      fin.castShadow = true;
      g.add(fin);
    });

    // ---- side intakes ----
    [-1, 1].forEach((side) => {
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.52, 2.4), body);
      intake.position.set(side * 0.98, -0.2, -0.9);
      intake.castShadow = true;
      g.add(intake);
      const mouth = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), black);
      mouth.rotation.y = Math.PI;
      mouth.position.set(side * 0.98, -0.2, -2.11);
      g.add(mouth);
    });

    // ---- twin engines: nozzle + afterburner flames ----
    const afterburners = [];
    [-1, 1].forEach((side) => {
      const x = side * 0.42;
      const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.4, 1.15, 16, 1, true), dark);
      noz.rotation.x = Math.PI / 2;
      noz.position.set(x, -0.02, 4.75);
      noz.castShadow = true;
      g.add(noz);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.33, 16), black);
      ring.position.set(x, -0.02, 5.325);
      g.add(ring);

      const outerGeo = new THREE.ConeGeometry(0.3, 3.0, 12, 1, true);
      outerGeo.translate(0, 1.5, 0);
      const outer = new THREE.Mesh(outerGeo, new THREE.MeshBasicMaterial({
        color: 0xff8a2a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }));
      outer.rotation.x = Math.PI / 2;
      outer.position.set(x, -0.02, 5.3);
      g.add(outer);

      const innerGeo = new THREE.ConeGeometry(0.16, 1.8, 10, 1, true);
      innerGeo.translate(0, 0.9, 0);
      const inner = new THREE.Mesh(innerGeo, new THREE.MeshBasicMaterial({
        color: 0xfff0b8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }));
      inner.rotation.x = Math.PI / 2;
      inner.position.set(x, -0.02, 5.3);
      g.add(inner);

      outer.visible = inner.visible = false;
      afterburners.push({ outer, inner });
    });

    // ---- wingtip missiles + nav lights ----
    [-1, 1].forEach((side) => {
      const x = side * 3.82;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 1.4), dark);
      rail.position.set(x, -0.2, 2.6);
      g.add(rail);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.3, 8), missileMat);
      m.rotation.x = Math.PI / 2;
      m.position.set(x, -0.34, 2.6);
      g.add(m);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.4, 8), dark);
      cone.rotation.x = -Math.PI / 2;
      cone.position.set(x, -0.34, 2.6 - 1.35);
      g.add(cone);
      [0, Math.PI / 2].forEach((r) => {
        const f = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.4), dark);
        f.rotation.z = r;
        f.position.set(x, -0.34, 2.6 + 0.9);
        g.add(f);
      });
    });
    const navL = makeNavLight(0xff3b3b, 0.07); navL.position.set(-3.72, -0.12, 3.35); g.add(navL);
    const navR = makeNavLight(0x38ff6a, 0.07); navR.position.set(3.72, -0.12, 3.35); g.add(navR);
    addBeaconLights(g, [
      { x: 0, y: 0.62, z: 1.6, color: 0xff3030, r: 0.06 },
      { x: 0, y: -0.5, z: 0.6, color: 0xffffff, r: 0.05 },
    ]);

    // ---- landing gear: wheel bottoms sit at local y = -3.3 / scale ----
    const groundY = -3.3 / FIGHTER_SCALE;
    const gearGrp = new THREE.Group();
    g.add(gearGrp);
    function gear(x, z, topY, wheelR, color) {
      const wy = groundY + wheelR;
      const len = topY - wy;
      const strut = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.07, len, 8),
        new THREE.MeshPhongMaterial({ color, shininess: 50 })
      );
      strut.position.set(x, wy + len / 2, z);
      gearGrp.add(strut);
      const wheel = makeWheel(wheelR, wheelR * 0.75);
      wheel.position.set(x, wy, z);
      gearGrp.add(wheel);
    }
    gear(0, -2.9, -0.3, 0.22, 0x9aa0a6);
    gear(-1.05, 1.9, -0.22, 0.3, 0x8a9096);
    gear(1.05, 1.9, -0.22, 0.3, 0x8a9096);

    return { group: g, propGroup: null, afterburners, gearBottom: groundY, gearGroup: gearGrp };
  }


  // ---- F-16: single engine, bubble canopy, belly intake, one tall fin ----
  const F16_SCALE = 1.75;
  function buildF16() {
    const g = new THREE.Group();
    const body = new THREE.MeshPhongMaterial({ color: 0x8c949c, map: makePanelTexture('#8c949c', '#555d65', 4, 10), shininess: 30, specular: 0x3a3f44 });
    const dark = new THREE.MeshPhongMaterial({ color: 0x2b3036, shininess: 28 });
    const black = new THREE.MeshBasicMaterial({ color: 0x07080a, side: THREE.DoubleSide });
    const glass = new THREE.MeshPhongMaterial({ color: 0x6b5a2a, transparent: true, opacity: 0.85, shininess: 80, specular: 0x887744 });
    const fus = buildFuselage({ startZ: -4.9, radial: 14, parts: [
      { r0: 0.03, r1: 0.34, len: 1.7 }, { r0: 0.34, r1: 0.52, len: 1.6 }, { r0: 0.52, r1: 0.6, len: 1.8 },
      { r0: 0.6, r1: 0.6, len: 2.2 }, { r0: 0.6, r1: 0.42, len: 2.0 }] }, body);
    fus.scale.set(1, 0.9, 1); g.add(fus);
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.8, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), glass);
    canopy.scale.set(0.42, 0.5, 1.5); canopy.position.set(0, 0.38, -1.9); g.add(canopy);
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 1.9), body);
    intake.position.set(0, -0.62, -0.9); intake.castShadow = true; g.add(intake);
    const mouth = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.44), black);
    mouth.rotation.y = Math.PI; mouth.position.set(0, -0.62, -1.86); g.add(mouth);
    addSurfacePair(g, body, { rootChord: 3.6, tipChord: 0.1, halfSpan: 0.95, sweep: 3.4, thickness: 0.07, y: -0.02, z: -2.0 });
    addSurfacePair(g, body, { rootChord: 3.6, tipChord: 0.95, halfSpan: 2.45, sweep: 2.1, thickness: 0.12, y: -0.1, z: 1.0 });
    addSurfacePair(g, body, { rootChord: 1.9, tipChord: 0.65, halfSpan: 1.6, sweep: 1.1, thickness: 0.08, y: -0.1, z: 3.3 });
    const fin = new THREE.Mesh(makeFighterFinGeo(2.6, 0.9, 2.0, 1.6, 0.1), body);
    fin.position.set(0, 0.4, 3.0); fin.castShadow = true; g.add(fin);
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 1.0, 16, 1, true), dark);
    noz.rotation.x = Math.PI / 2; noz.position.set(0, 0, 4.8); g.add(noz);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.36, 16), black); ring.position.set(0, 0, 5.3); g.add(ring);
    const flame = (r, len, col) => {
      const gm = new THREE.ConeGeometry(r, len, 12, 1, true); gm.translate(0, len / 2, 0);
      const m = new THREE.Mesh(gm, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.rotation.x = Math.PI / 2; m.position.set(0, 0, 5.28); m.visible = false; g.add(m); return m;
    };
    const afterburners = [{ outer: flame(0.34, 3.2, 0xff8a2a), inner: flame(0.17, 1.9, 0xfff0b8) }];
    [-1, 1].forEach((s) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.0, 8), new THREE.MeshPhongMaterial({ color: 0xe9e9ea }));
      m.rotation.x = Math.PI / 2; m.position.set(s * 2.5, -0.12, 1.9); g.add(m);
      const n = makeNavLight(s < 0 ? 0xff3b3b : 0x38ff6a, 0.06); n.position.set(s * 2.45, -0.1, 2.3); g.add(n);
    });
    const groundY = -3.3 / F16_SCALE, gearGrp = new THREE.Group(); g.add(gearGrp);
    [[0, -2.6, 0.2, 0x9aa0a6], [-0.8, 1.2, 0.26, 0x8a9096], [0.8, 1.2, 0.26, 0x8a9096]].forEach(([x, z, r, c]) => {
      const wy = groundY + r, len = -0.4 - wy;
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, len, 8), new THREE.MeshPhongMaterial({ color: c }));
      st.position.set(x, wy + len / 2, z); gearGrp.add(st);
      const w = makeWheel(r, r * 0.75); w.position.set(x, wy, z); gearGrp.add(w);
    });
    return { group: g, propGroup: null, afterburners, gearBottom: groundY, gearGroup: gearGrp };
  }

  // ---- Spitfire-style WWII piston fighter: low elliptical-ish wing, 3-blade prop, retractable gear ----
  function buildSpitfire() {
    const g = new THREE.Group();
    const L = 9.1, R = 0.55, hs = 1.1, z0 = -L / 2;
    const geo = makeBodyGeo({ L, R, z0, heightScale: hs, noseLen: 2.2, tailLen: 4.2, tailEndR: 0.06, tailUp: 0.25, noseStart: 0.5, noseP: 2.8, seg: 20 });
    const prof = geo.userData.profileAt;
    const tex = makeFuselageTexture({ L, R, hs, base: '#6a7a4e', belly: '#a9c0d0',
      text: { str: 'SK-A', u: 6.3, ang: 0.3, size: 0.34, color: '#e4e4e4' } });
    const fus = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ map: tex, shininess: 40, specular: 0x444444 }));
    fus.castShadow = true; g.add(fus);
    const green = new THREE.MeshPhongMaterial({ color: 0x5f6f45, shininess: 35 });
    const metal = new THREE.MeshPhongMaterial({ color: 0x8e9298, shininess: 80, specular: 0xbbbbbb });
    const glass = new THREE.MeshPhongMaterial({ color: 0x24404f, transparent: true, opacity: 0.7, shininess: 120, specular: 0xbfe0ff });
    const wing = { rc: 2.7, tc: 0.9, halfSpan: 5.6, sweep: 0.6, thick: 0.18, dih: 0.05 };
    const wingY = -0.3, wingZ = 0.2;
    addWingPair(g, green, wing, wingY, wingZ);
    [-1, 1].forEach((s) => {
      const r = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16), new THREE.MeshBasicMaterial({ color: 0x23468a, side: THREE.DoubleSide }));
      r.rotation.x = -Math.PI / 2; r.position.set(s * 3.3, wingY + 3.3 * Math.sin(0.05) + 0.1, wingZ + 0.1); g.add(r);
      const r2 = new THREE.Mesh(new THREE.CircleGeometry(0.2, 12), new THREE.MeshBasicMaterial({ color: 0xc8282d, side: THREE.DoubleSide }));
      r2.rotation.x = -Math.PI / 2; r2.position.set(s * 3.3, wingY + 3.3 * Math.sin(0.05) + 0.105, wingZ + 0.1); g.add(r2);
    });
    const can = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), glass);
    can.scale.set(0.42, 0.45, 1.25); can.position.set(0, 0.5, -0.1); g.add(can);
    const navL = makeNavLight(0xff3b3b, 0.07); navL.position.set(-5.6, wingY + 0.28, wingZ + 0.9); g.add(navL);
    const navR = makeNavLight(0x38ff6a, 0.07); navR.position.set(5.6, wingY + 0.28, wingZ + 0.9); g.add(navR);
    const zEnd = z0 + L, pb = prof(zEnd - 0.5);
    const fin = new THREE.Mesh(makeFighterFinGeo(1.7, 0.7, 1.5, 1.0, 0.1), green);
    fin.position.set(0, pb.yc - 0.1, zEnd - 1.3); fin.castShadow = true; g.add(fin);
    const ps = prof(zEnd - 0.9);
    addWingPair(g, green, { rc: 1.3, tc: 0.6, halfSpan: 1.8, sweep: 0.5, thick: 0.08 }, ps.yc + 0.02, zEnd - 0.9);
    // exhaust stubs
    [-1, 1].forEach((s) => { for (let i = 0; i < 3; i++) { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.28, 6), new THREE.MeshPhongMaterial({ color: 0x3a2a22 })); e.rotation.z = Math.PI / 2; e.position.set(s * 0.52, 0.12, -2.4 + i * 0.35); g.add(e); } });
    // retractable gear
    const gearBottom = -(R * hs + 0.95), wr = 0.3, mainY = gearBottom + wr;
    const gearGrp = new THREE.Group(); g.add(gearGrp);
    [-1, 1].forEach((s) => {
      strutBetween(gearGrp, [s * 1.7, wingY - 0.12, 0.35], [s * 1.7, mainY, 0.35], 0.06, metal);
      const w = makeWheel(wr, 0.2); w.position.set(s * 1.7, mainY, 0.35); gearGrp.add(w);
    });
    const tw = makeWheel(0.11, 0.08); tw.position.set(0, gearBottom + 0.11, zEnd - 0.75); gearGrp.add(tw);
    strutBetween(gearGrp, [0, 0.0, zEnd - 1.0], [0, gearBottom + 0.11, zEnd - 0.75], 0.03, metal);
    // spinner + 3-blade prop
    const sp = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.6, 14), metal);
    sp.rotation.x = -Math.PI / 2; sp.position.z = z0 - 0.28; g.add(sp);
    const propGroup = new THREE.Group();
    const bm = new THREE.MeshPhongMaterial({ color: 0x1a1a1a, shininess: 40 });
    for (let k = 0; k < 3; k++) {
      const piv = new THREE.Group(); piv.rotation.z = (k * Math.PI * 2) / 3;
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.17, 1.55, 0.04), bm); b.position.y = 0.8; piv.add(b); propGroup.add(piv);
    }
    propGroup.position.z = z0 - 0.04; g.add(propGroup);
    return { group: g, propGroup, gearBottom, gearGroup: gearGrp, eye: [0, 0.5, -0.8] };
  }

  function airlinerSpec(key, o) {
    const c = PLANES_CFG[key];
    const sc = o.scale || 1.25;
    const Lw = c.L * sc;
    return Object.assign({
      build: buildPlaneFromCfg(key), scale: sc,
      camDist: Lw * 0.62, camHeight: Lw * 0.17,
      cockpitOffset: [0, c.R * (c.hs || 1) * 0.4 * sc, (-c.L / 2 + c.noseLen * 0.8) * sc],
    }, o);
  }

  // ================================================================
  // Antonov An-225 "Mriya"  (84 m long, 88.4 m span, six Ivchenko D-18T turbofans, 32 wheels)
  //   * two liveries: Original (USSR, 1988) and Ukrainian (Antonov Airlines)
  //   * NO shuttle on the back
  //   * hinged nose visor + loading ramp (and a hollow, lit cargo hold) driven by an animated door
  //     controller: press H in flight, or use the CARGO button on the touch controls / the menu.
  // Model axes follow the rest of the game: nose = -Z, tail = +Z, +X = right wing, y up (metres).
  // ================================================================
  let an225Livery = loadPref('an225Livery', 'original');
  if (an225Livery !== 'original' && an225Livery !== 'ukrainian') an225Livery = 'original';
  const AN225_LIVERIES = [
    { key: 'original', label: 'Original · USSR 1988' },
    { key: 'ukrainian', label: 'Ukrainian · Antonov Airlines' },
  ];
  const AN_L = 84, AN_Z0 = -42, AN_R = 3.85, AN_HS = 1.12;
  const AN_ZH = AN_Z0 + 12.5;                  // nose-visor hinge station
  const AN_HOLD_LEN = 43.5, AN_FLOOR = -2.05;  // cargo hold
  const AN_TAIL_LEN = 24, AN_TAIL_END_R = 0.9, AN_TAIL_UP = 2.6, AN_NOSE_DROP = 0.9;
  const AN_GEAR_BOTTOM = -5.5;
  const anClamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const anSmoother = (t) => { t = anClamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };

  // one profile for the whole fuselage: nose taper (the visor) -> barrel -> up-swept tail
  function anProfile(z) {
    if (z <= AN_ZH) {
      const s = anClamp((z - AN_Z0) / (AN_ZH - AN_Z0), 0, 1), a = 0.22, p = 2.2;
      return { r: AN_R * (a + (1 - a) * Math.pow(1 - Math.pow(1 - s, p), 1 / p)), yc: -AN_NOSE_DROP * Math.pow(1 - s, 2) };
    }
    const zT0 = AN_Z0 + AN_L - AN_TAIL_LEN;
    if (z >= zT0) {
      const u = (z - zT0) / AN_TAIL_LEN;
      return { r: AN_R - (AN_R - AN_TAIL_END_R) * Math.pow(u, 1.6), yc: AN_TAIL_UP * u * u };
    }
    return { r: AN_R, yc: 0 };
  }
  function anLoftFus(zs, seg, capFront, capBack) {
    const pos = [], nor = [], uv = [], idx = [], rings = [];
    zs.forEach((z) => {
      const pr = anProfile(z), e = 0.05;
      const drdz = (anProfile(Math.min(AN_Z0 + AN_L, z + e)).r - anProfile(Math.max(AN_Z0, z - e)).r) / (2 * e);
      rings.push(pos.length / 3);
      for (let j = 0; j <= seg; j++) {
        const th = (j / seg) * Math.PI * 2, sn = Math.sin(th), cs = Math.cos(th);
        pos.push(pr.r * sn, pr.yc + pr.r * AN_HS * cs, z);
        const nx = sn, ny = cs / AN_HS, nz = -drdz, nl = Math.hypot(nx, ny, nz) || 1;
        nor.push(nx / nl, ny / nl, nz / nl);
        uv.push((z - AN_Z0) / AN_L, j / seg);
      }
    });
    for (let i = 0; i < zs.length - 1; i++) {
      for (let j = 0; j < seg; j++) {
        const a0 = rings[i] + j, b0 = rings[i + 1] + j;
        idx.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1);
      }
    }
    const cap = (ringI, nz) => {
      const pr = anProfile(zs[ringI]), c = pos.length / 3;
      pos.push(0, pr.yc, zs[ringI]); nor.push(0, 0, nz); uv.push(nz > 0 ? 1 : (zs[ringI] - AN_Z0) / AN_L, 0.5);
      for (let j = 0; j < seg; j++) { const r0 = rings[ringI] + j, r1 = r0 + 1; if (nz > 0) idx.push(c, r1, r0); else idx.push(c, r0, r1); }
    };
    if (capFront) cap(0, -1);
    if (capBack) cap(zs.length - 1, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }
  // flight-deck "hump" above the nose: swept ellipse sections along a smooth spline
  function anLoftDeck(seg) {
    const zA = AN_ZH - 1.4, bot = 2.2;
    const ctrl = [[0, 0.35, 4.1], [1.3, 1.0, 4.65], [3.2, 1.75, 5.2], [5.8, 2.15, 5.62], [9, 2.3, 5.82], [17, 2.3, 5.82], [21, 2.0, 5.4], [24.3, 1.35, 4.75], [26.2, 0.55, 4.3]]
      .map((p) => new THREE.Vector3(p[0] + zA, p[1], p[2]));
    const curve = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal');
    const N = 46, pos = [], uv = [], idx = [];
    const zLast = ctrl[ctrl.length - 1].x - zA;
    for (let i = 0; i <= N; i++) {
      const q = curve.getPoint(i / N), a = Math.max(0.12, q.y), top = q.z, c = (top + bot) / 2, b = (top - bot) / 2;
      for (let j = 0; j <= seg; j++) {
        const th = (j / seg) * Math.PI * 2;
        pos.push(a * Math.sin(th), c + b * Math.cos(th), q.x);
        uv.push((q.x - zA) / zLast, j / seg);
      }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < seg; j++) { const a0 = i * (seg + 1) + j, b0 = (i + 1) * (seg + 1) + j; idx.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1); }
    // end caps
    [[0, -1], [N, 1]].forEach(([ri, nz]) => {
      const c = pos.length / 3, q = curve.getPoint(ri / N), top = q.z, cy = (top + bot) / 2;
      pos.push(0, cy, q.x); uv.push(nz > 0 ? 1 : 0, 0.5);
      for (let j = 0; j < seg; j++) { const r0 = ri * (seg + 1) + j; if (nz > 0) idx.push(c, r0 + 1, r0); else idx.push(c, r0, r0 + 1); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    anFixSeam(g, seg + 1);
    g.userData.length = zLast;
    return g;
  }
  // averages the normals of the duplicated seam column so lofted tubes show no crease
  function anFixSeam(g, ringSize) {
    const n = g.attributes.normal, rings = n.count / ringSize;
    for (let r = 0; r < Math.floor(rings); r++) {
      const a = r * ringSize, b = a + ringSize - 1;
      const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1;
      n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l);
    }
  }
  // lofted lifting surface (half): sections = [{ x, zLE, chord, thick, y }], NACA-style thickness, tip cap.
  // uv.x = span fraction (0 root .. 1 tip), uv.y = 0..0.5 along the upper surface, 0.5..1 along the lower one.
  function anLoftWing(secs, N) {
    const pos = [], uv = [], idx = [], ringSize = 2 * N + 1, xTip = secs[secs.length - 1].x;
    const f = (s) => (0.2969 * Math.sqrt(s) - 0.126 * s - 0.3516 * s * s + 0.2843 * s * s * s - 0.1015 * s * s * s * s) / 0.1;
    secs.forEach((sc) => {
      const pts = [];
      for (let k = 0; k <= N; k++) { const s = 0.5 - 0.5 * Math.cos((k / N) * Math.PI); pts.push([s, 1, 0.5 * (k / N)]); }
      for (let k = N - 1; k >= 0; k--) { const s = 0.5 - 0.5 * Math.cos((k / N) * Math.PI); pts.push([s, -1, 0.5 + 0.5 * (1 - k / N)]); }
      pts.forEach((p) => {
        const s = p[0];
        pos.push(sc.x, sc.y + p[1] * 0.5 * sc.thick * f(s), sc.zLE + s * sc.chord);
        uv.push(sc.x / xTip, p[2]);
      });
    });
    for (let i = 0; i < secs.length - 1; i++) for (let j = 0; j < ringSize - 1; j++) {
      const a0 = i * ringSize + j, b0 = (i + 1) * ringSize + j;
      idx.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0);
    }
    // tip cap
    const last = (secs.length - 1) * ringSize, c = pos.length / 3, sc = secs[secs.length - 1];
    pos.push(sc.x, sc.y, sc.zLE + sc.chord * 0.5); uv.push(1, 0.25);
    for (let j = 0; j < ringSize - 1; j++) idx.push(c, last + j + 1, last + j);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    anFixSeam(g, ringSize);
    return g;
  }
  function anInterp(secs, x, key) {
    for (let i = 0; i < secs.length - 1; i++) {
      if (x <= secs[i + 1].x) { const t = (x - secs[i].x) / (secs[i + 1].x - secs[i].x); return secs[i][key] + (secs[i + 1][key] - secs[i][key]) * anClamp(t, 0, 1); }
    }
    return secs[secs.length - 1][key];
  }
  // tiny merge helper so hundreds of small parts become a handful of draw calls
  function anBucket() {
    const parts = [];
    return {
      add(geo, m) { const g = geo.clone(); if (m) g.applyMatrix4(m); parts.push(g); },
      mesh(mat) {
        if (!parts.length) return null;
        let nv = 0, ni = 0;
        parts.forEach((g) => { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; });
        const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni);
        let vo = 0, io = 0;
        parts.forEach((g) => {
          const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
          pos.set(p.array, vo * 3); if (n) nor.set(n.array, vo * 3); if (u) uv.set(u.array, vo * 2);
          if (g.index) for (let i = 0; i < g.index.count; i++) idx[io++] = g.index.array[i] + vo; else for (let i = 0; i < p.count; i++) idx[io++] = vo + i;
          vo += p.count;
        });
        const G = new THREE.BufferGeometry();
        G.setAttribute('position', new THREE.BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); G.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        G.setIndex(new THREE.BufferAttribute(idx, 1));
        parts.forEach((g) => g.dispose());
        const m = new THREE.Mesh(G, mat); m.castShadow = true;
        return m;
      },
    };
  }
  const _anQ = new THREE.Quaternion(), _anE = new THREE.Euler(), _anV = new THREE.Vector3(), _anS = new THREE.Vector3();
  function anM(px, py, pz, rx, ry, rz, sx, sy, sz) {
    _anE.set(rx || 0, ry || 0, rz || 0); _anQ.setFromEuler(_anE);
    return new THREE.Matrix4().compose(_anV.set(px || 0, py || 0, pz || 0), _anQ, _anS.set(sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz));
  }
  // cylinder between two points (for struts / hydraulic jacks)
  function anLink(mesh, a, b) {
    const d = _anV.copy(b).sub(a), len = d.length();
    mesh.position.copy(a).addScaledVector(d, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    mesh.scale.y = len;
  }

  // ------------------------------------------------------------------ textures
  const anTexCache = {};
  function anCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function anTex(cv, flipY) {
    const t = new THREE.CanvasTexture(cv); t.flipY = !!flipY;
    try { t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); } catch (e) { /* ignore */ }
    return t;
  }
  function anFlagCanvas(kind, w, h) {
    const cv = anCanvas(w, h), x = cv.getContext('2d');
    if (kind === 'ukr') {
      x.fillStyle = '#0057b7'; x.fillRect(0, 0, w, h / 2); x.fillStyle = '#ffd500'; x.fillRect(0, h / 2, w, h / 2);
    } else {
      x.fillStyle = '#cc1220'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#ffd24a';
      // star
      const sx = w * 0.17, sy = h * 0.2, R = h * 0.11;
      x.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? R * 0.4 : R, a = -Math.PI / 2 + (i * Math.PI) / 5; x.lineTo(sx + r * Math.cos(a), sy + r * Math.sin(a)); } x.closePath(); x.fill();
      // sickle + hammer (stylised)
      x.strokeStyle = '#ffd24a'; x.lineWidth = h * 0.045; x.lineCap = 'round';
      x.beginPath(); x.arc(w * 0.17, h * 0.5, h * 0.17, Math.PI * 0.15, Math.PI * 1.25); x.stroke();
      x.beginPath(); x.moveTo(w * 0.1, h * 0.7); x.lineTo(w * 0.25, h * 0.36); x.stroke();
      x.fillRect(w * 0.2, h * 0.33, w * 0.075, h * 0.05);
    }
    return cv;
  }
  function anFusTexture(variant, W, H) {
    const key = 'fus' + variant + W; if (anTexCache[key]) return anTexCache[key];
    const L = AN_L, circ = 2 * Math.PI * AN_R * Math.sqrt((1 + AN_HS * AN_HS) / 2), mx = W / L, my = H / circ, TAU = Math.PI * 2;
    const cv = anCanvas(W, H), x = cv.getContext('2d'), ukr = variant === 'ukrainian';
    const vOf = (side, ang) => (side > 0 ? 0.25 - ang / TAU : 0.75 + ang / TAU);
    const rise = (u) => (u > 56 ? Math.pow((u - 56) / (L - 56), 2) * 0.6 : 0);
    x.fillStyle = '#f2f4f6'; x.fillRect(0, 0, W, H);
    // vertical shading: darker toward the belly
    let g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,0.0)'); g.addColorStop(0.25, 'rgba(10,20,40,0.045)'); g.addColorStop(0.5, 'rgba(10,20,40,0.22)'); g.addColorStop(0.75, 'rgba(10,20,40,0.045)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    // lower colour block (everything below angLow, including the belly)
    const angLow = (u) => -0.34 + rise(u), N = 120;
    const lower = (colour) => {
      x.fillStyle = colour; x.beginPath();
      for (let i = 0; i <= N; i++) { const u = (i / N) * L; x.lineTo(u * mx, vOf(1, angLow(u)) * H); }
      for (let i = N; i >= 0; i--) { const u = (i / N) * L; x.lineTo(u * mx, vOf(-1, angLow(u)) * H); }
      x.closePath(); x.fill();
    };
    const ribbon = (angFn, widthM, colour, u0, u1) => {
      x.fillStyle = colour;
      [1, -1].forEach((side) => {
        x.beginPath(); const top = [], bot = [];
        for (let i = 0; i <= N; i++) { const u = u0 + ((u1 - u0) * i) / N, c = vOf(side, angFn(u)), h = (widthM * my) / 2 / H; top.push([u * mx, (c - h) * H]); bot.push([u * mx, (c + h) * H]); }
        top.forEach((p) => x.lineTo(p[0], p[1])); for (let i = bot.length - 1; i >= 0; i--) x.lineTo(bot[i][0], bot[i][1]);
        x.closePath(); x.fill();
      });
    };
    if (ukr) {
      lower('#0a55b5');
      ribbon((u) => angLow(u) + 0.015, 0.34, '#ffd500', 3, L);
      ribbon((u) => angLow(u) + 0.095, 0.1, '#0a55b5', 3, L);
    } else {
      lower('#b6c1cc');
      ribbon((u) => angLow(u) + 0.12, 0.95, '#1d4f9f', 2.5, L);
      ribbon((u) => angLow(u) + 0.015, 0.28, '#cf2230', 2.5, L);
    }
    // belly weathering
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    // panel lines: frames + longitudinal laps
    x.lineWidth = 1;
    for (let m = 1.2; m < L; m += 1.2) { x.strokeStyle = 'rgba(40,55,75,' + (m > 12.5 ? 0.06 : 0.04) + ')'; x.beginPath(); x.moveTo(m * mx, 0); x.lineTo(m * mx, H); x.stroke(); }
    [-1.25, -0.8, -0.35, 0.35, 0.8, 1.25].forEach((a) => [1, -1].forEach((s) => {
      x.strokeStyle = 'rgba(40,55,75,0.1)'; x.beginPath();
      for (let i = 0; i <= 60; i++) { const u = (i / 60) * L, y = vOf(s, a + (a > 0 ? rise(u) * 0.8 : rise(u))) * H; i ? x.lineTo(u * mx, y) : x.moveTo(u * mx, y); } x.stroke();
    }));
    // radome tip + visor seam
    x.fillStyle = '#8f98a2'; x.fillRect(0, 0, 1.5 * mx, H);
    x.fillStyle = 'rgba(25,30,38,0.9)'; x.fillRect((AN_ZH - AN_Z0) * mx - 1.5, 0, 3, H);
    x.fillStyle = 'rgba(25,30,38,0.35)'; x.fillRect((AN_ZH - AN_Z0) * mx - 8, 0, 4, H);
    // doors, hatches, service panels (both sides)
    const rectOut = (u, ang, w, h, col) => [1, -1].forEach((s) => { x.strokeStyle = col || 'rgba(35,45,60,0.75)'; x.lineWidth = 2; x.strokeRect((u - w / 2) * mx, vOf(s, ang) * H - (h * my) / 2, w * mx, h * my); });
    rectOut(17.2, -0.02, 1.1, 2.1); rectOut(15.4, -0.06, 0.6, 0.6); rectOut(30, 0.1, 0.95, 1.6); rectOut(52, 0.1, 0.95, 1.6); rectOut(41, -0.1, 2.4, 0.9, 'rgba(35,45,60,0.5)'); rectOut(62.5, 0.05, 1.3, 0.8, 'rgba(35,45,60,0.5)');
    x.strokeStyle = 'rgba(35,45,60,0.6)'; x.lineWidth = 2;   // rear cargo ramp outline on the belly
    x.beginPath(); x.moveTo(60 * mx, 0.435 * H); x.lineTo(79 * mx, 0.46 * H); x.lineTo(79 * mx, 0.54 * H); x.lineTo(60 * mx, 0.565 * H); x.closePath(); x.stroke();
    // lettering (mirrored per side so it reads correctly from outside)
    const text = (str, u, ang, sizeM, col, weight) => [1, -1].forEach((side) => {
      x.save(); x.translate(u * mx, vOf(side, ang + rise(u)) * H); x.scale(side > 0 ? -1 : 1, side > 0 ? 1 : -1);
      x.fillStyle = col; x.font = (weight || 'bold') + ' ' + Math.round(sizeM * my) + 'px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(str, 0, 0); x.restore();
    });
    const flagAt = (kind, u, ang, wM, hM) => [1, -1].forEach((side) => {
      x.save(); x.translate(u * mx, vOf(side, ang) * H); x.scale(side > 0 ? -1 : 1, side > 0 ? 1 : -1);
      const fc = anFlagCanvas(kind, 256, 170); x.drawImage(fc, (-wM * mx) / 2, (-hM * my) / 2, wM * mx, hM * my);
      x.strokeStyle = 'rgba(0,0,0,0.35)'; x.lineWidth = 1; x.strokeRect((-wM * mx) / 2, (-hM * my) / 2, wM * mx, hM * my); x.restore();
    });
    if (ukr) {
      text('АН-225  МРІЯ', 29, 0.19, 2.0, '#0a55b5'); text('ANTONOV AIRLINES', 53, 0.2, 0.95, '#0a55b5', '600');
      text('UR-82060', 71, 0.26, 0.8, '#0a3d85'); flagAt('ukr', 8.2, 0.12, 2.4, 1.6);
    } else {
      text('МРИЯ', 28, 0.19, 2.5, '#1d4f9f'); text('АН-225', 52, 0.2, 1.0, '#1d4f9f', '600');
      text('СССР-82060', 71, 0.26, 0.8, '#222a35'); flagAt('ussr', 8.2, 0.12, 2.4, 1.6);
    }
    return (anTexCache[key] = anTex(cv, false));
  }
  function anDeckTexture(L) {
    const key = 'deck'; if (anTexCache[key]) return anTexCache[key];
    const W = 1536, H = 384, cv = anCanvas(W, H), x = cv.getContext('2d'), circ = 12.8, mx = W / L, my = H / circ;
    x.fillStyle = '#f2f4f6'; x.fillRect(0, 0, W, H);
    for (let m = 1; m < L; m += 1) { x.strokeStyle = 'rgba(40,55,75,0.05)'; x.beginPath(); x.moveTo(m * mx, 0); x.lineTo(m * mx, H); x.stroke(); }
    const glass = (u0, u1, v0, v1) => {
      const g = x.createLinearGradient(0, v0 * H, 0, v1 * H); g.addColorStop(0, '#2b3d52'); g.addColorStop(0.5, '#0d1620'); g.addColorStop(1, '#18222e');
      x.fillStyle = '#2a2f36'; x.fillRect(u0 * mx - 2, v0 * H - 2, (u1 - u0) * mx + 4, (v1 - v0) * H + 4);
      x.fillStyle = g; x.fillRect(u0 * mx, v0 * H, (u1 - u0) * mx, (v1 - v0) * H);
    };
    // windscreen across the top-front, mirrored about v = 0
    [[0.012, 0.062], [0.07, 0.122], [0.13, 0.18]].forEach(([a, b]) => { glass(2.0, 4.6, a, b); glass(2.0, 4.6, 1 - b, 1 - a); });
    [[0.012, 0.062], [0.07, 0.122]].forEach(([a, b]) => { glass(4.7, 6.2, a, b); glass(4.7, 6.2, 1 - b, 1 - a); });
    glass(5.4, 8.0, 0.2, 0.27); glass(5.4, 8.0, 0.73, 0.8);                      // side windows
    for (let u = 11; u < L - 3; u += 1.6) { [0.205, 0.795].forEach((v) => { x.fillStyle = '#2a2f36'; x.beginPath(); x.arc(u * mx, v * H, 0.3 * my, 0, 7); x.fill(); x.fillStyle = '#111c28'; x.beginPath(); x.arc(u * mx, v * H, 0.23 * my, 0, 7); x.fill(); }); }
    x.strokeStyle = 'rgba(35,45,60,0.7)'; x.lineWidth = 2; [0.25, 0.75].forEach((v) => x.strokeRect(14.5 * mx, v * H - 0.95 * my, 1.0 * mx, 1.9 * my));
    return (anTexCache[key] = anTex(cv, false));
  }
  function anWingTexture(kind) {
    const key = 'wing' + kind; if (anTexCache[key]) return anTexCache[key];
    const W = 1024, H = 512, cv = anCanvas(W, H), x = cv.getContext('2d');
    x.fillStyle = kind === 'fin' ? '#f2f4f6' : '#e6e9ed'; x.fillRect(0, 0, W, H);
    const half = (fn) => { fn(0, 0); fn(1, 0.5); };            // draw on the upper (v 0..0.5) and lower (v .5..1, mirrored) surface
    const chordY = (s, lower) => (lower ? (0.5 + 0.5 * (1 - s)) : 0.5 * s) * H;
    const line = (u0, u1, s0, s1, a, w) => [false, true].forEach((lw) => { x.strokeStyle = 'rgba(30,42,58,' + a + ')'; x.lineWidth = w || 1.5; x.beginPath(); x.moveTo(u0 * W, chordY(s0, lw)); x.lineTo(u1 * W, chordY(s1, lw)); x.stroke(); });
    const rect = (u0, u1, s0, s1, col) => [false, true].forEach((lw) => { x.fillStyle = col; const y0 = chordY(s0, lw), y1 = chordY(s1, lw); x.fillRect(u0 * W, Math.min(y0, y1), (u1 - u0) * W, Math.abs(y1 - y0)); });
    if (kind === 'wing') {
      rect(0, 1, 0, 0.05, '#cdd3da');                                   // leading-edge de-icing strip
      line(0.0, 1, 0.06, 0.06, 0.45);                                    // slat line
      for (let u = 0.1; u < 1; u += 0.115) line(u, u, 0.0, 0.06, 0.5);   // slat joints
      line(0.1, 0.77, 0.72, 0.72, 0.5); line(0.1, 0.77, 0.9, 0.9, 0.25); // flap hinge + trailing flap edge
      [0.1, 0.33, 0.54, 0.77].forEach((u) => line(u, u, 0.72, 1.0, 0.45));
      line(0.77, 0.985, 0.78, 0.78, 0.5); [0.77, 0.985].forEach((u) => line(u, u, 0.78, 1.0, 0.45)); // aileron
      for (let u = 0.12; u < 0.76; u += 0.075) { line(u, u + 0.06, 0.52, 0.52, 0.28); line(u, u, 0.52, 0.72, 0.22); }   // spoilers
      line(0.0, 1, 0.3, 0.3, 0.12); line(0.0, 1, 0.5, 0.5, 0.1);        // spar access seams
      rect(0.4, 0.43, 0.2, 0.42, 'rgba(120,130,140,0.35)');             // fuel panel
    } else if (kind === 'stab') {
      rect(0, 1, 0, 0.05, '#cdd3da'); line(0, 1, 0.62, 0.62, 0.5); [0.33, 0.66].forEach((u) => line(u, u, 0.62, 1, 0.4));
    } else {
      rect(0, 1, 0, 0.05, '#cdd3da'); line(0, 1, 0.66, 0.66, 0.5); [0.5].forEach((u) => line(u, u, 0.66, 1, 0.35));
    }
    return (anTexCache[key] = anTex(cv, false));
  }
  function anFloorTexture() {
    const key = 'floor'; if (anTexCache[key]) return anTexCache[key];
    const cv = anCanvas(256, 256), x = cv.getContext('2d');
    x.fillStyle = '#6d766f'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 256; i += 16) for (let j = 0; j < 256; j += 16) { x.fillStyle = ((i + j) / 16) % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)'; x.fillRect(i, j, 16, 16); }
    [20, 100, 156, 236].forEach((px) => { x.fillStyle = 'rgba(30,34,32,0.55)'; x.fillRect(px - 8, 0, 16, 256); });     // roller lanes
    x.fillStyle = '#d8b53a'; x.fillRect(5, 0, 4, 256); x.fillRect(247, 0, 4, 256);                                   // edge markings
    const t = anTex(cv, true); t.wrapS = t.wrapT = THREE.RepeatWrapping; return (anTexCache[key] = t);
  }

  function buildAn225(livery) {
    const ukr = livery === 'ukrainian';
    const hiRes = QUALITY_ORDER.indexOf(qualityKey) >= 2;
    const seg = hiRes ? 48 : 30, wseg = hiRes ? 22 : 14, rseg = hiRes ? 28 : 18;
    const g = new THREE.Group(); g.userData.disposable = true;
    const z0 = AN_Z0, zh = AN_ZH, R = AN_R, hs = AN_HS, zEnd = AN_Z0 + AN_L, zT0 = zEnd - AN_TAIL_LEN;

    // ---------------- materials ----------------
    const fusMat = new THREE.MeshPhongMaterial({ map: anFusTexture(livery, hiRes ? 4096 : 2048, hiRes ? 1024 : 512), shininess: 60, specular: 0x555555 });
    const deckMat = new THREE.MeshPhongMaterial({ map: anDeckTexture(26.2), shininess: 75, specular: 0x666666 });
    const wingMat = new THREE.MeshPhongMaterial({ map: anWingTexture('wing'), shininess: 40, specular: 0x555555 });
    const stabMat = new THREE.MeshPhongMaterial({ map: anWingTexture('stab'), shininess: 40, specular: 0x555555 });
    const finMat = new THREE.MeshPhongMaterial({ map: anWingTexture('fin'), shininess: 45, specular: 0x555555 });
    const lowerCol = ukr ? 0x0a55b5 : 0xb6c1cc;
    const podMat = new THREE.MeshPhongMaterial({ color: lowerCol, shininess: 45, specular: 0x444444 });
    const filletMat = new THREE.MeshPhongMaterial({ color: 0xe4e8ec, shininess: 40, specular: 0x444444 });
    const intMat = new THREE.MeshPhongMaterial({ color: 0xa6b09f, shininess: 10, side: THREE.DoubleSide, emissive: 0x2a3026 });
    const darkMat = new THREE.MeshPhongMaterial({ color: 0x3b4148, shininess: 25 });
    const metalMat = new THREE.MeshPhongMaterial({ color: 0xc9ced4, shininess: 80, specular: 0x999999 });
    const tireMat = new THREE.MeshPhongMaterial({ color: 0x17181a, shininess: 10 });
    const hubMat = new THREE.MeshPhongMaterial({ color: 0xbcc2c8, shininess: 70, specular: 0x777777 });
    const radomeMat = new THREE.MeshPhongMaterial({ color: 0x9aa3ad, shininess: 30 });
    const lightMat = new THREE.MeshBasicMaterial({ color: 0xfff0c8 });

    // ---------------- fuselage body (fixed) ----------------
    const zsBody = [zh];
    for (let z = zh + 11; z < zT0 - 0.5; z += 11) zsBody.push(z);
    for (let k = 0; k <= 20; k++) zsBody.push(zT0 + AN_TAIL_LEN * (k / 20));
    const body = new THREE.Mesh(anLoftFus(zsBody, seg, false, true), fusMat);
    g.add(body);
    const tailDisc = new THREE.Mesh(new THREE.CircleGeometry(0.88, 20), darkMat);
    tailDisc.position.set(0, AN_TAIL_UP, zEnd + 0.02); g.add(tailDisc);

    // door frame: ring between the hull and the (smaller) cargo-hold liner at the nose station
    const holdPts = [[-3.2, AN_FLOOR], [3.2, AN_FLOOR], [3.2, 0.8], [2.9, 1.8], [2.2, 2.5], [-2.2, 2.5], [-2.9, 1.8], [-3.2, 0.8]];
    {
      const outer = new THREE.Shape(); outer.absellipse(0, 0, R * 1.001, R * hs * 1.001, 0, Math.PI * 2, false, 0);
      outer.holes.push(new THREE.Path(holdPts.map((p) => new THREE.Vector2(p[0], p[1])).reverse()));
      const rim = new THREE.Mesh(new THREE.ShapeGeometry(outer, 40), new THREE.MeshPhongMaterial({ color: 0x59616a, shininess: 30, side: THREE.DoubleSide }));
      rim.position.z = zh + 0.01; g.add(rim);
      // inner door-seal lip
      const lip = new THREE.Mesh(new THREE.ExtrudeGeometry(outer, { depth: 0.35, bevelEnabled: false, curveSegments: 40 }), new THREE.MeshPhongMaterial({ color: 0x2f353c, shininess: 20 }));
      lip.scale.set(0.992, 0.992, 1); lip.position.z = zh + 0.01; g.add(lip);
    }

    // ---------------- cargo hold interior ----------------
    {
      const zA = zh, zB = zh + AN_HOLD_LEN, n = holdPts.length, pos = [], nor = [];
      for (let i = 0; i < n; i++) {
        const p = holdPts[i], q = holdPts[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l;
        [[p, zA], [q, zA], [q, zB], [p, zA], [q, zB], [p, zB]].forEach((v) => { pos.push(v[0][0], v[0][1], v[1]); nor.push(nx, ny, 0); });
      }
      const gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.add(new THREE.Mesh(gg, intMat));
      const ft = anFloorTexture().clone(); ft.needsUpdate = true; ft.repeat.set(1, 15);
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(6.4, AN_HOLD_LEN).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ map: ft, shininess: 25 }));
      floor.position.set(0, AN_FLOOR + 0.02, zh + AN_HOLD_LEN / 2); g.add(floor);
      const bulk = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(holdPts.map((p) => new THREE.Vector2(p[0], p[1])))).rotateY(Math.PI), intMat);
      bulk.position.z = zB; g.add(bulk);
      const bdoor = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.8).rotateY(Math.PI), new THREE.MeshPhongMaterial({ color: 0x7b867a, shininess: 15 }));
      bdoor.position.set(0, 0.1, zB - 0.02); g.add(bdoor);
      // ribs, rails, lights (merged)
      const rib = anBucket();
      for (let z = zh + 1.2; z < zB - 0.3; z += 2.9) {
        for (let i = 0; i < n; i++) {
          const p = holdPts[i], q = holdPts[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy);
          if (i === 0) continue;   // the floor edge has no rib
          rib.add(new THREE.BoxGeometry(l, 0.16, 0.16), anM((p[0] + q[0]) / 2 * 0.985, (p[1] + q[1]) / 2 * 0.985, z, 0, 0, Math.atan2(dy, dx)));
        }
      }
      [-1, 1].forEach((s) => [[3.12, -1.1], [3.16, 0.2]].forEach((r) => rib.add(new THREE.BoxGeometry(0.1, 0.12, AN_HOLD_LEN - 0.4), anM(s * r[0], r[1], zh + AN_HOLD_LEN / 2))));
      const ribMesh = rib.mesh(new THREE.MeshPhongMaterial({ color: 0x7c867a, shininess: 20 })); if (ribMesh) g.add(ribMesh);
      const lamps = anBucket();
      [-1, 1].forEach((s) => lamps.add(new THREE.BoxGeometry(0.34, 0.05, AN_HOLD_LEN - 1), anM(s * 0.95, 2.46, zh + AN_HOLD_LEN / 2)));
      const lampMesh = lamps.mesh(lightMat); if (lampMesh) { lampMesh.castShadow = false; g.add(lampMesh); }
    }

    // ---------------- flight deck hump ----------------
    const deckGeo = anLoftDeck(seg);
    const deck = new THREE.Mesh(deckGeo, deckMat); g.add(deck);
    deck.updateMatrix();

    // ---------------- nose visor (hinged at the top) ----------------
    const HINGE = new THREE.Vector3(0, 3.95, zh);
    const visor = new THREE.Group(); visor.position.copy(HINGE); g.add(visor);
    {
      const zsV = []; for (let k = 0; k <= 22; k++) zsV.push(z0 + (zh - z0) * Math.pow(k / 22, 2));
      const vg = anLoftFus(zsV, seg, true, false);
      const outerV = new THREE.Mesh(vg, fusMat); outerV.position.set(0, -HINGE.y, -HINGE.z); visor.add(outerV);
      const innerV = new THREE.Mesh(vg.clone().scale(0.965, 0.965, 1), intMat); innerV.position.copy(outerV.position); visor.add(innerV);
      // visor frames (inside)
      const fr = anBucket();
      for (let k = 2; k < 22; k += 3) { const z = zsV[k], pr = anProfile(z); fr.add(new THREE.TorusGeometry(1, 0.05, 6, 28), anM(0, pr.yc, z, 0, 0, 0, pr.r * 0.955, pr.r * hs * 0.955, 1)); }
      const frm = fr.mesh(new THREE.MeshPhongMaterial({ color: 0x7c867a, shininess: 20 })); if (frm) { frm.position.set(0, -HINGE.y, -HINGE.z); visor.add(frm); }
      // radome cap
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.88, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2), radomeMat);
      dome.scale.set(1, hs, 0.55); dome.position.set(0, -AN_NOSE_DROP - HINGE.y, z0 - HINGE.z + 0.02); visor.add(dome);
      // pitot probes + nose lights ride on the visor
      [-1, 1].forEach((s) => {
        const pt = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.1, 8).rotateX(Math.PI / 2), metalMat);
        pt.position.set(s * 1.9, -0.3 - HINGE.y, z0 + 4.6 - HINGE.z); visor.add(pt);
        const lt = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfffff0 }));
        lt.position.set(s * 0.9, -1.7 - HINGE.y, z0 + 1.6 - HINGE.z); visor.add(lt);
      });
    }
    // hinge hardware (fixed)
    {
      const hb = anBucket();
      [-1, 1].forEach((s) => { hb.add(new THREE.BoxGeometry(0.7, 0.6, 1.5), anM(s * 2.35, 4.0, zh + 0.5)); hb.add(new THREE.CylinderGeometry(0.17, 0.17, 0.9, 10), anM(s * 2.35, 3.95, zh, 0, 0, Math.PI / 2)); });
      const m = hb.mesh(darkMat); if (m) g.add(m);
    }

    // ---------------- loading ramp ----------------
    const RAMP_W = 5.4, RAMP_L = 7.0, EXT_L = 5.0;
    const ramp = new THREE.Group(); ramp.position.set(0, AN_FLOOR, zh); g.add(ramp);
    const rampExt = new THREE.Group(); rampExt.position.set(0, 0, -RAMP_L); ramp.add(rampExt);
    {
      const rt = anFloorTexture().clone(); rt.needsUpdate = true; rt.repeat.set(1, 1.6);
      const topMat = new THREE.MeshPhongMaterial({ map: rt, shininess: 25 });
      const mk = (parent, len, zc) => {
        const top = new THREE.Mesh(new THREE.PlaneGeometry(RAMP_W, len).rotateX(-Math.PI / 2), topMat); top.position.set(0, 0.012, zc); parent.add(top);
        const slab = new THREE.Mesh(new THREE.BoxGeometry(RAMP_W + 0.1, 0.24, len), darkMat); slab.position.set(0, -0.12, zc); parent.add(slab);
        const rails = anBucket();
        [-1, 1].forEach((s) => rails.add(new THREE.BoxGeometry(0.12, 0.16, len), anM(s * (RAMP_W / 2 + 0.03), 0.05, zc)));
        const rm = rails.mesh(new THREE.MeshPhongMaterial({ color: 0xd8b53a, shininess: 30 })); if (rm) parent.add(rm);
      };
      mk(ramp, RAMP_L, -RAMP_L / 2); mk(rampExt, EXT_L, -EXT_L / 2);
      const toe = new THREE.Mesh(new THREE.BoxGeometry(RAMP_W + 0.1, 0.1, 0.35), new THREE.MeshPhongMaterial({ color: 0xd8b53a })); toe.position.set(0, 0.02, -EXT_L + 0.1); rampExt.add(toe);
    }

    // ---------------- hydraulic jacks (follow the doors every frame) ----------------
    const jacks = [];
    const barrelMat = new THREE.MeshPhongMaterial({ color: 0x3a4047, shininess: 40 }), rodMat = new THREE.MeshPhongMaterial({ color: 0xdde2e7, shininess: 100, specular: 0xaaaaaa });
    const addJack = (A, Pw, kind) => {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 1, 10), barrelMat), rod = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1, 8), rodMat);
      barrel.castShadow = rod.castShadow = true; g.add(barrel, rod); jacks.push({ A, P: Pw, kind, barrel, rod });
    };
    [-1, 1].forEach((s) => {
      addJack(new THREE.Vector3(s * 2.75, 3.2, zh + 1.1), new THREE.Vector3(s * 2.75, 2.2, zh - 2.6), 'visor');
      addJack(new THREE.Vector3(s * 2.95, -0.6, zh + 2.2), new THREE.Vector3(s * 2.95, -0.3, -4.2), 'ramp');
    });
    const _jb = new THREE.Vector3(), _jd = new THREE.Vector3(), _jm = new THREE.Vector3();
    function updateJacks(visorAng, rampAng) {
      jacks.forEach((j) => {
        if (j.kind === 'visor') { _jb.copy(j.P).sub(HINGE).applyAxisAngle(AXX, visorAng).add(HINGE); }
        else { _jb.copy(j.P).applyAxisAngle(AXX, rampAng).add(ramp.position); }
        _jd.copy(_jb).sub(j.A); const len = _jd.length(); _jd.normalize();
        _jm.copy(j.A).addScaledVector(_jd, len * 0.55); anLink(j.barrel, j.A, _jm);
        _jm.copy(j.A).addScaledVector(_jd, len * 0.5); anLink(j.rod, _jm, _jb);
      });
    }

    // ---------------- wings ----------------
    const ZR = -11.5, YR = 3.05, ANH = 0.052;
    const wsec = [[0, 0, 16.0, 2.3], [4.5, 2.8, 14.6, 2.0], [12, 7.8, 12.0, 1.55], [20, 13.6, 10.4, 1.25], [30, 20.8, 8.0, 0.95], [38, 26.6, 5.8, 0.62], [44.2, 31.2, 4.2, 0.38]]
      .map((a) => ({ x: a[0], zLE: ZR + a[1], chord: a[2], thick: a[3], y: YR - ANH * a[0] }));
    const wAt = (x) => ({ zLE: anInterp(wsec, x, 'zLE'), chord: anInterp(wsec, x, 'chord'), thick: anInterp(wsec, x, 'thick'), y: anInterp(wsec, x, 'y') });
    const addPair = (geo, mat) => {
      const r = new THREE.Mesh(geo, mat); g.add(r);
      const lg = geo.clone().scale(-1, 1, 1); flipTriangleWinding(lg);
      const l = new THREE.Mesh(lg, mat); g.add(l);
    };
    addPair(anLoftWing(wsec, wseg), wingMat);
    // wing-body fillets
    [-1, 1].forEach((s) => { const f = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14), filletMat); f.scale.set(1.55, 1.75, 9.4); f.position.set(s * 3.25, 1.55, ZR + 7.2); g.add(f); });
    // flap-track fairings, fences, wing-tip lights, landing lights
    {
      const det = anBucket();
      [-1, 1].forEach((s) => {
        [8.5, 15, 21.5, 27.5, 33.5].forEach((x) => { const w = wAt(x); det.add(new THREE.SphereGeometry(1, 10, 8), anM(s * x, w.y - w.thick * 0.5 - 0.1, w.zLE + w.chord * 0.86, 0, 0, 0, 0.26, 0.26, 1.9)); });
        [26, 36.5].forEach((x) => { const w = wAt(x); det.add(new THREE.BoxGeometry(0.06, 0.5, w.chord * 0.62), anM(s * x, w.y + w.thick * 0.5 + 0.2, w.zLE + w.chord * 0.38)); });
      });
      const dm = det.mesh(new THREE.MeshPhongMaterial({ color: 0xcfd5db, shininess: 40 })); if (dm) g.add(dm);
      [-1, 1].forEach((s) => {
        const w = wAt(44.2);
        const nav = makeNavLight(s < 0 ? 0xff3b3b : 0x38ff6a, 0.16); nav.position.set(s * 44.2, w.y, w.zLE + 0.6); g.add(nav);
        const st = makeNavLight(0xffffff, 0.12); st.position.set(s * 44.2, w.y, w.zLE + w.chord + 0.1); g.add(st);
        const ll = new THREE.Mesh(new THREE.CircleGeometry(0.28, 12).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffee, side: THREE.DoubleSide }));
        const w6 = wAt(7.5); ll.position.set(s * 7.5, w6.y - w6.thick * 0.5 - 0.02, w6.zLE + 0.9); g.add(ll);
      });
    }

    // ---------------- six turbofans on pylons ----------------
    const engX = [12.5, 21.5, 30.5], re = 1.5, Ln = 6.8;
    const engCol = ukr ? 0xeef1f4 : 0xd4d9de;
    let nacBottom = 0;
    {
      const py = anBucket(), rings = anBucket();
      engX.forEach((ex) => {
        const w = wAt(ex), wingBottom = w.y - w.thick * 0.5, gap = 0.4 * re, ny = wingBottom - gap - re, nz = w.zLE - 0.24 * Ln;
        nacBottom = Math.min(nacBottom, ny - re);
        [-1, 1].forEach((s) => {
          const nac = makeNacelle(re, Ln, engCol); nac.position.set(s * ex, ny, nz); g.add(nac);
          py.add(new THREE.BoxGeometry(0.34, gap + 0.8 * re, 0.95 * Ln), anM(s * ex, wingBottom - gap / 2 - 0.12 * re, nz + 0.16 * Ln));
          [0.1, 0.25].forEach((q) => rings.add(new THREE.CylinderGeometry(re * 0.99, re * 0.99, 0.12, 26, 1, true).rotateX(Math.PI / 2), anM(s * ex, ny, nz + Ln * q)));
          const nz2 = nz + Ln / 2; // exhaust nozzle
          const ex1 = new THREE.Mesh(new THREE.CylinderGeometry(re * 0.62, re * 0.52, 0.5, 22, 1, true).rotateX(Math.PI / 2), darkMat); ex1.position.set(s * ex, ny, nz2 + 0.05); g.add(ex1);
        });
      });
      const pm = py.mesh(new THREE.MeshPhongMaterial({ color: 0xdde1e6, shininess: 45 })); if (pm) g.add(pm);
      const rm = rings.mesh(new THREE.MeshPhongMaterial({ color: 0x8b939b, shininess: 40, side: THREE.DoubleSide })); if (rm) g.add(rm);
    }

    // ---------------- tail (H-tail with two end-plate fins) ----------------
    {
      const SZ = 27.5, SY = 2.9;
      const ssec = [[0, 0, 9.2, 1.25], [8, 3.6, 6.6, 0.8], [16.3, 9.0, 4.0, 0.42]].map((a) => ({ x: a[0], zLE: SZ + a[1], chord: a[2], thick: a[3], y: SY }));
      addPair(anLoftWing(ssec, wseg), stabMat);
      const fsec = [[0, 0, 9.0, 1.0], [5, 2.8, 6.8, 0.66], [10, 5.6, 4.6, 0.36]].map((a) => ({ x: a[0], zLE: 31.5 + a[1], chord: a[2], thick: a[3], y: 0 }));
      const fg = anLoftWing(fsec, wseg).rotateZ(Math.PI / 2);   // span axis -> +Y
      const finMeshes = [];
      [-1, 1].forEach((s) => {
        const geo = s > 0 ? fg.clone() : (() => { const c = fg.clone().scale(-1, 1, 1); flipTriangleWinding(c); return c; })();
        const f = new THREE.Mesh(geo, finMat); f.position.set(s * 16.0, SY - 0.55, 0); g.add(f); finMeshes.push(f);
        // flags / tail markings on both faces of each fin
        const hgt = 4.1, zl = anInterp(fsec, hgt, 'zLE'), ch = anInterp(fsec, hgt, 'chord'), th = anInterp(fsec, hgt, 'thick');
        [1, -1].forEach((face) => {
          const ft = new THREE.CanvasTexture(anFlagCanvas(ukr ? 'ukr' : 'ussr', 512, 340)); try { ft.anisotropy = 4; } catch (e) { /* ignore */ }
          const flag = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 2.7), new THREE.MeshPhongMaterial({ map: ft, shininess: 30, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
          flag.rotation.y = face * Math.PI / 2; flag.position.set(s * 16.0 + face * (th / 2 + 0.015), SY - 0.55 + hgt, zl + ch * 0.5); g.add(flag);
        });
        const tl = makeNavLight(0xffffff, 0.14); tl.position.set(s * 16.0, SY - 0.55 + 10.1, anInterp(fsec, 10, 'zLE') + 4.7); g.add(tl);
        const bc = makeNavLight(0xff2a2a, 0.12); bc.position.set(s * 16.0, SY - 0.55 + 10.05, anInterp(fsec, 10, 'zLE') + 0.5); g.add(bc);
      });
    }

    // ---------------- belly gear pods + landing gear ----------------
    const pods = anBucket();
    [-1, 1].forEach((s) => pods.add(new THREE.SphereGeometry(1, 24, 12), anM(s * 2.9, -3.45, 8.5, 0, 0, 0, 1.2, 1.08, 12.9)));
    const podMesh = pods.mesh(podMat); if (podMesh) g.add(podMesh);
    const gearGrp = new THREE.Group(); g.add(gearGrp);
    {
      const struts = anBucket(), tires = anBucket(), hubs = anBucket(), dark = anBucket();
      const wR = 0.72, wW = 0.52, axleY = AN_GEAR_BOTTOM + wR;
      const wheel = (x, z, side) => {
        tires.add(new THREE.CylinderGeometry(wR, wR, wW, rseg), anM(x, axleY, z, 0, 0, Math.PI / 2));
        hubs.add(new THREE.CylinderGeometry(wR * 0.55, wR * 0.55, wW + 0.04, 14), anM(x, axleY, z, 0, 0, Math.PI / 2));
        hubs.add(new THREE.CylinderGeometry(wR * 0.22, wR * 0.22, wW + 0.1, 8), anM(x + side * 0.02, axleY, z, 0, 0, Math.PI / 2));
        dark.add(new THREE.CylinderGeometry(wR * 0.42, wR * 0.42, wW - 0.1, 10), anM(x, axleY, z, 0, 0, Math.PI / 2));
      };
      // nose gear: two legs, two wheels each
      const ngz = z0 + 16.3;
      [-1, 1].forEach((s) => {
        const x = s * 1.3;
        struts.add(new THREE.CylinderGeometry(0.2, 0.2, 1.1, 12), anM(x, -3.55, ngz));
        struts.add(new THREE.CylinderGeometry(0.12, 0.12, 1.0, 10), anM(x, -4.35, ngz));
        dark.add(new THREE.BoxGeometry(1.5, 0.16, 0.16), anM(x, axleY, ngz));
        struts.add(new THREE.BoxGeometry(0.07, 0.6, 0.07), anM(x, -4.1, ngz - 0.28, 0.3));
        [-0.36, 0.36].forEach((o) => wheel(x + o, ngz, Math.sign(o)));
      });
      const taxi = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.2), new THREE.MeshBasicMaterial({ color: 0xffffee })); taxi.position.set(0, -3.6, ngz - 0.35); gearGrp.add(taxi);
      // 14 main legs (7 per side), two wheels each
      for (let k = 0; k < 7; k++) {
        const z = -2.0 + k * 3.4;
        [-1, 1].forEach((s) => {
          const x = s * 2.95;
          struts.add(new THREE.CylinderGeometry(0.16, 0.16, 1.0, 10), anM(x, -4.15, z));
          struts.add(new THREE.CylinderGeometry(0.1, 0.1, 0.8, 8), anM(x, -4.62, z));
          dark.add(new THREE.BoxGeometry(1.3, 0.14, 0.14), anM(x, axleY, z));
          struts.add(new THREE.BoxGeometry(0.06, 0.62, 0.06), anM(x, -4.2, z + 0.3, -0.35));
          [-0.34, 0.34].forEach((o) => wheel(x + o, z, Math.sign(o)));
        });
      }
      [[struts, metalMat], [tires, tireMat], [hubs, hubMat], [dark, darkMat]].forEach(([b, m]) => { const mm = b.mesh(m); if (mm) gearGrp.add(mm); });
    }

    // ---------------- lights / antennas / small details ----------------
    {
      const bt = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff2020 })); bt.position.set(0, 5.95, zh + 16); g.add(bt);
      const bb = bt.clone(); bb.position.set(0, -4.35, -6); g.add(bb);
      const ant = anBucket();
      [[0, 5.95, zh + 5, 0.9], [0, 5.9, zh + 20, 1.3], [0, 4.2, -10, 1.1], [0, 4.25, 12, 0.9], [0, 3.9, 20, 0.7], [0, -4.1, -14, -0.8], [0, -4.0, 6, -0.7]].forEach((a) => {
        ant.add(new THREE.CylinderGeometry(0.03, 0.045, Math.abs(a[3]), 6), anM(a[0], a[1] + a[3] / 2, a[2]));
        ant.add(new THREE.BoxGeometry(0.03, Math.abs(a[3]) * 0.35, 0.5), anM(a[0], a[1] + a[3] * 0.55, a[2]));
      });
      const am = ant.mesh(darkMat); if (am) g.add(am);
    }

    // ---------------- cargo-door controller ----------------
    const VIS_T = 3.4, RMP_T = 2.7, TOTAL = VIS_T + RMP_T, VIS_ANG = 1.12, RAMP_ANG = 0.298;
    const door = { target: 0, t: 0, status: 'closed', visor: 0, ramp: 0 };
    function apply() {
      door.visor = anSmoother(door.t / VIS_T);
      door.ramp = anSmoother((door.t - VIS_T) / RMP_T);
      const ext = anSmoother((door.t - VIS_T - 0.35) / (RMP_T - 0.35));
      visor.rotation.x = door.visor * VIS_ANG;
      ramp.rotation.x = -door.ramp * RAMP_ANG;
      rampExt.rotation.x = Math.PI * (1 - ext); rampExt.position.y = -0.24 * (1 - ext);
      updateJacks(visor.rotation.x, ramp.rotation.x);
      door.status = door.t <= 0 ? 'closed' : door.t >= TOTAL ? 'open' : (door.target ? 'opening' : 'closing');
    }
    door.update = (dt) => {
      const prev = door.t;
      door.t = anClamp(door.t + (door.target ? dt : -dt), 0, TOTAL);
      if (door.t !== prev) apply();
    };
    door.set = (open) => { door.target = open ? 1 : 0; };
    door.toggle = () => { door.target = door.target ? 0 : 1; return !!door.target; };
    door.isOpen = () => door.target === 1;
    apply();

    g.userData.door = door;
    return {
      group: g, propGroup: null, gearBottom: AN_GEAR_BOTTOM, gearGroup: gearGrp, door,
      update: door.update, eye: [0, 4.9, z0 + 13.5],
    };
  }

  // ================================================================
  // Concorde / Concorde Mini — dedicated model
  //   * ogival delta wing, box nacelles with twin intakes, single fin, tail bumper
  //   * ANIMATED DROOP SNOOT: the nose cone pivots down (5 deg take-off / taxi, 12.5 deg landing) and
  //     the visor slides back into the nose to uncover the windscreen. Fully automatic:
  //     gear down -> visor retracts, then the nose droops; gear up -> nose rises, then the visor closes.
  //   * AFTERBURNERS (reheat): four plumes with shock diamonds and nozzle glow that light above 80 % throttle
  // ================================================================
  const CC_L = 61.66, CC_Z0 = -30.83, CC_R = 1.35, CC_HS = 1.12, CC_ZH = CC_Z0 + 10.6;
  const CC_PIV_Y = -1.05, CC_GEAR_BOTTOM = -4.1;
  function ccProf(z) {
    const nl = 17;
    if (z < CC_Z0 + nl) { const t = anClamp((z - CC_Z0) / nl, 0, 1); return { r: CC_R * Math.pow(t, 0.72), yc: -0.3 * (1 - t) * (1 - t) }; }
    const zT = CC_Z0 + 51;
    if (z > zT) { const u = (z - zT) / (CC_Z0 + CC_L - zT); return { r: CC_R - (CC_R - 0.33) * Math.pow(u, 1.5), yc: 0.45 * u * u }; }
    return { r: CC_R, yc: 0 };
  }
  const ccTop = (z) => { const p = ccProf(z); return p.yc + p.r * CC_HS; };
  function ccLoft(zs, seg) {
    const pos = [], nor = [], uv = [], idx = [], rings = [];
    zs.forEach((z) => {
      const p = ccProf(z), e = 0.05, drdz = (ccProf(z + e).r - ccProf(Math.max(CC_Z0, z - e)).r) / (z + e - Math.max(CC_Z0, z - e));
      rings.push(pos.length / 3);
      for (let j = 0; j <= seg; j++) {
        const th = (j / seg) * Math.PI * 2, sn = Math.sin(th), cs = Math.cos(th);
        pos.push(p.r * sn, p.yc + p.r * CC_HS * cs, z);
        const nx = sn, ny = cs / CC_HS, nz = -drdz, nl = Math.hypot(nx, ny, nz) || 1; nor.push(nx / nl, ny / nl, nz / nl);
        uv.push((z - CC_Z0) / CC_L, j / seg);
      }
    });
    for (let i = 0; i < zs.length - 1; i++) for (let j = 0; j < seg; j++) { const a = rings[i] + j, b = rings[i + 1] + j; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); return g;
  }
  // thin curved shell (the visor): a patch of the fuselage skin, +/- thHalf around the top line
  function ccPatch(zA, zB, thHalf, off) {
    const pos = [], idx = [], nz = 12, nt = 14;
    for (let i = 0; i <= nz; i++) {
      const z = zA + (zB - zA) * (i / nz), p = ccProf(z);
      for (let j = 0; j <= nt; j++) { const th = -thHalf + (2 * thHalf * j) / nt; pos.push((p.r + off) * Math.sin(th), p.yc + (p.r + off) * CC_HS * Math.cos(th), z); }
    }
    for (let i = 0; i < nz; i++) for (let j = 0; j < nt; j++) { const a = i * (nt + 1) + j, b = (i + 1) * (nt + 1) + j; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  // rounded-rectangle (super-ellipse) nacelle loft
  function ccNacelleGeo(z0, z1, W, Hh, seg) {
    const pos = [], idx = [], N = 22, n = 3.4;
    for (let i = 0; i <= N; i++) {
      const t = i / N, z = z0 + (z1 - z0) * t;
      const taper = t > 0.72 ? 1 - 0.3 * anSmoother((t - 0.72) / 0.28) : 1, lip = t < 0.03 ? 0.93 + 0.07 * (t / 0.03) : 1;
      const w = W * 0.5 * taper * lip, h = Hh * 0.5 * (t > 0.72 ? 1 - 0.22 * anSmoother((t - 0.72) / 0.28) : 1) * lip;
      for (let j = 0; j <= seg; j++) {
        const th = (j / seg) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
        pos.push(w * Math.sign(s) * Math.pow(Math.abs(s), 2 / n), h * Math.sign(c) * Math.pow(Math.abs(c), 2 / n), z);
      }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = (i + 1) * (seg + 1) + j; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); anFixSeam(g, seg + 1); return g;
  }

  function ccFusTexture(variant, W, H, livery) {
    const key = 'ccfus' + variant + W + (livery || 'default'); if (anTexCache[key]) return anTexCache[key];
    const L = CC_L, circ = 2 * Math.PI * CC_R * Math.sqrt((1 + CC_HS * CC_HS) / 2), mx = W / L, my = H / circ, TAU = Math.PI * 2;
    const mini = variant === 'mini';
    const schemes = { british:{accent:'#012169',name:'BRITISH AIRWAYS',text:'#012169'}, airFrance:{accent:'#002157',name:'AIR FRANCE',text:'#d71954'}, braniff:{accent:'#ed1c24',name:'BRANIFF INTERNATIONAL',text:'#ed1c24'}, singapore:{accent:'#e9aa28',name:'SINGAPORE AIRLINES',text:'#123052'}, pepsi:{accent:'#0033a0',name:'PEPSI CONCORDE',text:'#0033a0'}, baLandor:{accent:'#7c1c3c',name:'BRITISH AIRWAYS',text:'#7c1c3c'}, baChatham:{accent:'#c8102e',name:'BRITISH AIRWAYS',text:'#012169'}, airFranceRetro:{accent:'#1b3f8b',name:'AIR FRANCE',text:'#1b3f8b'} };
    const scheme = schemes[livery] || (mini ? {accent:'#b3201f',name:'CONCORDE MINI',text:'#b3201f'} : schemes.british), accent = mini ? (scheme.accent || '#b3201f') : (scheme.accent || '#5b6f93');
    const cv = anCanvas(W, H), x = cv.getContext('2d');
    const vOf = (side, ang) => (side > 0 ? 0.25 - ang / TAU : 0.75 + ang / TAU), rise = (u) => (u > 50 ? Math.pow((u - 50) / (L - 50), 2) * 0.35 : 0);
    x.fillStyle = '#f4f6f8'; x.fillRect(0, 0, W, H);
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.25, 'rgba(10,20,40,0.04)'); g.addColorStop(0.5, 'rgba(10,20,40,0.2)'); g.addColorStop(0.75, 'rgba(10,20,40,0.04)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    // cheat line
    x.fillStyle = accent;
    [1, -1].forEach((side) => {
      const N = 100, top = [], bot = [];
      for (let i = 0; i <= N; i++) { const u = 4 + ((L - 4) * i) / N, c = vOf(side, -0.1 + rise(u)), h = (0.34 * my) / 2 / H; top.push([u * mx, (c - h) * H]); bot.push([u * mx, (c + h) * H]); }
      x.beginPath(); top.forEach((p) => x.lineTo(p[0], p[1])); for (let i = bot.length - 1; i >= 0; i--) x.lineTo(bot[i][0], bot[i][1]); x.closePath(); x.fill();
    });
    x.strokeStyle = 'rgba(40,55,75,0.07)'; x.lineWidth = 1; for (let m = 1.1; m < L; m += 1.1) { x.beginPath(); x.moveTo(m * mx, 0); x.lineTo(m * mx, H); x.stroke(); }
    // radome tip, droop-nose seam
    x.fillStyle = '#7d858f'; x.fillRect(0, 0, 1.6 * mx, H); x.fillStyle = 'rgba(25,30,38,0.9)'; x.fillRect((CC_ZH - CC_Z0) * mx - 1.5, 0, 3, H);
    // windscreen (top, revealed when the visor retracts) + side windows
    const glass = (u0, u1, v0, v1) => { const gg = x.createLinearGradient(0, v0 * H, 0, v1 * H); gg.addColorStop(0, '#34485e'); gg.addColorStop(0.5, '#0e1822'); gg.addColorStop(1, '#1b2733'); x.fillStyle = '#272c33'; x.fillRect(u0 * mx - 2, v0 * H - 2, (u1 - u0) * mx + 4, (v1 - v0) * H + 4); x.fillStyle = gg; x.fillRect(u0 * mx, v0 * H, (u1 - u0) * mx, (v1 - v0) * H); };
    [[0.0, 0.03], [0.034, 0.064]].forEach(([a, b]) => { glass(10.8, 13.9, a, b); glass(10.8, 13.9, 1 - b, 1 - a); });
    glass(12.1, 14.0, 0.225, 0.265); glass(12.1, 14.0, 0.735, 0.775);
    // passenger windows
    for (let u = 17; u < 56; u += 0.62) [1, -1].forEach((s) => { x.fillStyle = '#1a2430'; x.beginPath(); x.ellipse(u * mx, vOf(s, 0.2 + rise(u) * 0.5) * H, 0.13 * mx, 0.19 * my, 0, 0, 7); x.fill(); });
    const rectOut = (u, ang, w, h) => [1, -1].forEach((s) => { x.strokeStyle = 'rgba(35,45,60,0.7)'; x.lineWidth = 2; x.strokeRect((u - w / 2) * mx, vOf(s, ang) * H - (h * my) / 2, w * mx, h * my); });
    rectOut(16, 0.0, 0.9, 1.7); rectOut(50, 0.02, 0.9, 1.5); rectOut(35, -0.05, 2.4, 0.7);
    const text = (str, u, ang, sizeM, col) => [1, -1].forEach((side) => { x.save(); x.translate(u * mx, vOf(side, ang + rise(u) * 0.4) * H); x.scale(side > 0 ? -1 : 1, side > 0 ? 1 : -1); x.fillStyle = col; x.font = 'bold ' + Math.round(sizeM * my) + 'px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(str, 0, 0); x.restore(); });
    text(mini ? 'CONCORDE MINI' : (scheme.name || 'CONCORDE'), 35, 0.62, mini ? 0.62 : 0.52, mini ? '#b3201f' : (scheme.text || accent));
    x.fillStyle = accent; x.fillRect((L - 1.2) * mx, 0, 1.2 * mx, H);   // tail cone
    return (anTexCache[key] = anTex(cv, false));
  }
  function ccWingTexture() {
    const key = 'ccwing'; if (anTexCache[key]) return anTexCache[key];
    const W = 1024, H = 512, cv = anCanvas(W, H), x = cv.getContext('2d');
    x.fillStyle = '#eceff2'; x.fillRect(0, 0, W, H);
    const chordAt = (u) => { const xx = u * 12.8; return 33.5 + (4.0 - 33.5) * Math.pow(xx / 12.8, 0.85); };
    const yOf = (s, lower) => (lower ? 0.5 + 0.5 * (1 - s) : 0.5 * s) * H;
    [false, true].forEach((lw) => {
      x.strokeStyle = 'rgba(30,42,58,0.5)'; x.lineWidth = 1.6;
      // elevons (three per side): hinge line + joints
      x.beginPath(); for (let i = 0; i <= 40; i++) { const u = 0.14 + 0.84 * (i / 40), s = 1 - 4.2 / chordAt(u); i ? x.lineTo(u * W, yOf(s, lw)) : x.moveTo(u * W, yOf(s, lw)); } x.stroke();
      [0.14, 0.4, 0.68, 0.98].forEach((u) => { x.beginPath(); x.moveTo(u * W, yOf(1 - 4.2 / chordAt(u), lw)); x.lineTo(u * W, yOf(1, lw)); x.stroke(); });
      x.strokeStyle = 'rgba(30,42,58,0.18)'; for (let u = 0.1; u < 1; u += 0.12) { x.beginPath(); x.moveTo(u * W, yOf(0.18, lw)); x.lineTo(u * W, yOf(0.62, lw)); x.stroke(); }
      x.fillStyle = 'rgba(200,205,212,0.7)'; x.fillRect(0, Math.min(yOf(0, lw), yOf(0.03, lw)), W, Math.abs(yOf(0.03, lw) - yOf(0, lw)));
    });
    return (anTexCache[key] = anTex(cv, false));
  }

  function buildConcorde(mini, livery) {
    const hiRes = QUALITY_ORDER.indexOf(qualityKey) >= 2, seg = hiRes ? 40 : 26, wseg = hiRes ? 20 : 12;
    const g = new THREE.Group(); g.userData.disposable = true;
    const schemes = { british:'#012169', airFrance:'#002157', braniff:'#ed1c24', singapore:'#e9aa28', pepsi:'#0033a0', baLandor:'#7c1c3c', baChatham:'#c8102e', airFranceRetro:'#1b3f8b' };
    const selectedAccent = schemes[livery] || (mini ? '#b3201f' : schemes.british);
    const z0 = CC_Z0, zh = CC_ZH, zEnd = z0 + CC_L, accent = parseInt(selectedAccent.replace('#',''),16);
    const fusMat = new THREE.MeshPhongMaterial({ map: ccFusTexture(mini ? 'mini' : 'std', hiRes ? 3072 : 1536, hiRes ? 512 : 256, livery), shininess: 70, specular: 0x666666 });
    const white = new THREE.MeshPhongMaterial({ color: 0xf2f4f6, shininess: 70, specular: 0x666666 });
    const wingMat = new THREE.MeshPhongMaterial({ map: ccWingTexture(), shininess: 55, specular: 0x555555 });
    const finMat = new THREE.MeshPhongMaterial({ map: anWingTexture('fin'), shininess: 55, specular: 0x555555 });
    const dark = new THREE.MeshPhongMaterial({ color: 0x2c3036, shininess: 25 }), metal = new THREE.MeshPhongMaterial({ color: 0xc9ced4, shininess: 80, specular: 0x999999 });
    const nacMat = new THREE.MeshPhongMaterial({ color: mini ? 0xe4e6ea : 0xdfe3e8, shininess: 60, specular: 0x555555 });

    // ---- fuselage: fixed part + droop nose ----
    const zsFix = [zh, zh + 1.6, zh + 3.4, zh + 6]; for (let z = zh + 9; z < z0 + 51; z += 8) zsFix.push(z); for (let k = 0; k <= 14; k++) zsFix.push(z0 + 51 + (CC_L - 51) * (k / 14));
    g.add(new THREE.Mesh(ccLoft(zsFix, seg), fusMat));
    const zsNose = []; for (let k = 0; k <= 26; k++) zsNose.push(z0 + (zh - z0) * Math.pow(k / 26, 1.5));
    const droop = new THREE.Group(); droop.position.set(0, CC_PIV_Y, zh); g.add(droop);
    const noseMesh = new THREE.Mesh(ccLoft(zsNose, seg), fusMat); noseMesh.position.set(0, -CC_PIV_Y, -zh); droop.add(noseMesh);
    // bulkheads that show when the nose droops
    const pr = ccProf(zh);
    const capF = new THREE.Mesh(new THREE.CircleGeometry(1, 28), dark); capF.scale.set(pr.r, pr.r * CC_HS, 1); capF.position.set(0, pr.yc, zh + 0.01); capF.rotation.y = Math.PI; g.add(capF);
    const capN = new THREE.Mesh(new THREE.CircleGeometry(1, 28), dark); capN.scale.set(pr.r * 0.99, pr.r * CC_HS * 0.99, 1); capN.position.set(0, pr.yc - CC_PIV_Y, -0.01); droop.add(capN);
    // tail cone disc
    const tail = new THREE.Mesh(new THREE.CircleGeometry(0.33, 16), dark); tail.position.set(0, ccProf(zEnd).yc, zEnd + 0.01); g.add(tail);
    // nose probe + nose light ride on the droop nose
    const probe = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.9, 8).rotateX(Math.PI / 2), metal); probe.position.set(0, -0.28 - CC_PIV_Y, (z0 - 0.5) - zh); droop.add(probe);

    // ---- visor (slides back into the nose) ----
    const visorG = new THREE.Group(); visorG.position.set(0, -CC_PIV_Y, -zh); droop.add(visorG);
    const visor = new THREE.Mesh(ccPatch(zh - 2.1, zh + 3.9, 0.95, 0.04), new THREE.MeshPhongMaterial({ color: 0xf2f4f6, shininess: 80, specular: 0x777777, side: THREE.DoubleSide })); visorG.add(visor);
    const VIS_DZ = -3.9, VIS_DY = ccTop(zh + 1 + VIS_DZ) - ccTop(zh + 1) - 0.32;

    // ---- ogival delta wing ----
    const wx = [0, 1.35, 3, 5, 7, 9, 11, 12.8], wle = [-11.5, -9.9, -4.8, 0.5, 4.6, 7.8, 10.2, 12.4], wte = [22, 22, 22, 21, 19.9, 18.8, 17.7, 16.4], wth = [2.0, 1.9, 1.5, 1.15, 0.85, 0.6, 0.4, 0.28];
    const wsec = wx.map((x, i) => ({ x, zLE: wle[i], chord: wte[i] - wle[i], thick: wth[i], y: -0.55 - 0.012 * x }));
    const wAt = (xx) => ({ zLE: anInterp(wsec, xx, 'zLE'), chord: anInterp(wsec, xx, 'chord'), thick: anInterp(wsec, xx, 'thick'), y: anInterp(wsec, xx, 'y') });
    const wg = anLoftWing(wsec, wseg);
    g.add(new THREE.Mesh(wg, wingMat));
    const wl = wg.clone().scale(-1, 1, 1); flipTriangleWinding(wl); g.add(new THREE.Mesh(wl, wingMat));

    // ---- fin ----
    {
      const fsec = [[0, 0, 9.8, 1.1], [3.5, 2.9, 6.9, 0.7], [7.4, 5.8, 3.4, 0.34]].map((a) => ({ x: a[0], zLE: 20.0 + a[1], chord: a[2], thick: a[3], y: 0 }));
      const f = new THREE.Mesh(anLoftWing(fsec, wseg).rotateZ(Math.PI / 2), finMat); f.position.set(0, 0.5, 0); g.add(f);
      [-1, 1].forEach((s) => {
        const st = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.1), new THREE.MeshPhongMaterial({ color: accent, shininess: 40, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
        st.rotation.y = s * Math.PI / 2; st.position.set(s * 0.42, 0.5 + 4.6, 20 + 4.4); g.add(st);
      });
      const bc = makeNavLight(0xff2a2a, 0.1); bc.position.set(0, 0.5 + 7.5, 20 + 6.0 + 3.1); g.add(bc);
      const tl = makeNavLight(0xffffff, 0.1); tl.position.set(0, 0.5 + 0.6, zEnd + 0.1); g.add(tl);
    }

    // ---- nacelles (two engines each), nozzles, afterburners ----
    const afterburners = [], NX = 4.55, NY = -1.78, NZ0 = -1.8, NZ1 = 23.4;
    const nacGeo = ccNacelleGeo(NZ0, NZ1, 2.8, 1.5, 28);
    const petals = anBucket(), rings = anBucket();
    [-1, 1].forEach((s) => {
      const nac = new THREE.Mesh(nacGeo, nacMat); nac.position.set(s * NX, NY, 0); g.add(nac);
      // twin intakes: dark throats, bright lips and a splitter
      [-0.68, 0.68].forEach((ox) => {
        const th = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05).rotateY(Math.PI), new THREE.MeshBasicMaterial({ color: 0x07090c })); th.position.set(s * NX + ox, NY - 0.05, NZ0 - 0.015); g.add(th);
        rings.add(new THREE.BoxGeometry(1.2, 0.07, 0.14), anM(s * NX + ox, NY + 0.58, NZ0 - 0.04)); rings.add(new THREE.BoxGeometry(1.2, 0.07, 0.14), anM(s * NX + ox, NY - 0.68, NZ0 - 0.04));
        rings.add(new THREE.BoxGeometry(0.07, 1.25, 0.14), anM(s * NX + ox - 0.55, NY - 0.05, NZ0 - 0.04)); rings.add(new THREE.BoxGeometry(0.07, 1.25, 0.14), anM(s * NX + ox + 0.55, NY - 0.05, NZ0 - 0.04));
      });
      rings.add(new THREE.BoxGeometry(0.1, 1.3, 1.4), anM(s * NX, NY - 0.05, NZ0 + 0.55));
      // variable-ramp panel lines along the nacelle (dark seams)
      [3, 7, 11].forEach((z) => rings.add(new THREE.BoxGeometry(2.82, 0.02, 0.05), anM(s * NX, NY + 0.75, z)));
      // nozzles + flames
      [-0.72, 0.72].forEach((ox) => {
        const nx = s * NX + ox, nz = NZ1 + 0.25;
        const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.56, 1.5, 20, 1, true).rotateX(Math.PI / 2), nacMat); noz.position.set(nx, NY, nz); g.add(noz);
        const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.44, 1.5, 20, 1, true, 0, Math.PI * 2).rotateX(Math.PI / 2), new THREE.MeshPhongMaterial({ color: 0x2a2018, side: THREE.BackSide, shininess: 10 })); inner.position.copy(noz.position); inner.scale.set(0.96, 0.96, 1); g.add(inner);
        for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; petals.add(new THREE.BoxGeometry(0.1, 0.34, 0.95), anM(nx + Math.cos(a) * 0.56, NY + Math.sin(a) * 0.56, nz + 1.05, 0, 0, a + Math.PI / 2, 1, 1, 1)); }
        const flame = (r, len, col) => { const geo = new THREE.ConeGeometry(r, len, 14, 1, true); geo.translate(0, len / 2, 0); const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.rotation.x = Math.PI / 2; m.position.set(nx, NY, nz + 0.95); m.visible = false; g.add(m); return m; };
        const outer = flame(0.5, 7.5, 0xff7a22), core = flame(0.26, 4.6, 0xb7d4ff);
        const glow = new THREE.Mesh(new THREE.CircleGeometry(0.42, 18), new THREE.MeshBasicMaterial({ color: 0xff5a14, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); glow.position.set(nx, NY, nz + 0.4); g.add(glow);
        const diamonds = [0, 1, 2, 3].map((i) => { const d = new THREE.Mesh(new THREE.OctahedronGeometry(0.2 - i * 0.03, 0), new THREE.MeshBasicMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); d.scale.set(1, 1, 2.1); d.position.set(nx, NY, nz + 0.95 + (i + 1) * 1.25); d.visible = false; g.add(d); return d; });
        afterburners.push({ outer, inner: core, glow, diamonds, z0: nz + 0.95, threshold: 0.8 });
      });
    });
    { const pm = petals.mesh(new THREE.MeshPhongMaterial({ color: 0x8e949b, shininess: 40 })); if (pm) g.add(pm); const rm = rings.mesh(new THREE.MeshPhongMaterial({ color: 0x9aa1a9, shininess: 50 })); if (rm) g.add(rm); }

    // ---- landing gear ----
    const gearGrp = new THREE.Group(); g.add(gearGrp);
    {
      const st = anBucket(), tires = anBucket(), hubs = anBucket(), dk = anBucket();
      const wheel = (x, z, r, w) => { tires.add(new THREE.CylinderGeometry(r, r, w, 18), anM(x, CC_GEAR_BOTTOM + r, z, 0, 0, Math.PI / 2)); hubs.add(new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.04, 12), anM(x, CC_GEAR_BOTTOM + r, z, 0, 0, Math.PI / 2)); };
      // nose gear (twin wheels)
      const ngz = z0 + 17.4;
      st.add(new THREE.CylinderGeometry(0.11, 0.11, 1.9, 10), anM(0, -2.6, ngz)); st.add(new THREE.CylinderGeometry(0.075, 0.075, 1.1, 8), anM(0, -3.2, ngz));
      dk.add(new THREE.BoxGeometry(0.9, 0.1, 0.1), anM(0, CC_GEAR_BOTTOM + 0.45, ngz)); st.add(new THREE.BoxGeometry(0.05, 0.9, 0.05), anM(0, -2.9, ngz - 0.2, 0.25));
      [-0.32, 0.32].forEach((o) => wheel(o, ngz, 0.45, 0.3));
      const taxi = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.12), new THREE.MeshBasicMaterial({ color: 0xffffee })); taxi.position.set(0, -2.0, ngz - 0.25); gearGrp.add(taxi);
      // main bogies: 2 axles x 2 wheels
      [-1, 1].forEach((s) => {
        const x = s * NX, z = 8.2;
        st.add(new THREE.CylinderGeometry(0.15, 0.15, 1.3, 10), anM(x, -3.0, z)); st.add(new THREE.CylinderGeometry(0.1, 0.1, 0.8, 8), anM(x, -3.4, z));
        dk.add(new THREE.BoxGeometry(0.16, 0.16, 2.0), anM(x, CC_GEAR_BOTTOM + 0.78, z));
        [-0.8, 0.8].forEach((dz) => { dk.add(new THREE.BoxGeometry(1.2, 0.1, 0.1), anM(x, CC_GEAR_BOTTOM + 0.6, z + dz)); [-0.38, 0.38].forEach((ox) => wheel(x + ox, z + dz, 0.6, 0.42)); });
        st.add(new THREE.BoxGeometry(0.05, 0.9, 0.05), anM(x, -3.1, z - 0.35, 0.2));
      });
      [[st, metal], [tires, new THREE.MeshPhongMaterial({ color: 0x17181a, shininess: 10 })], [hubs, new THREE.MeshPhongMaterial({ color: 0xbcc2c8, shininess: 70 })], [dk, dark]].forEach(([b, m]) => { const mm = b.mesh(m); if (mm) gearGrp.add(mm); });
    }
    // tail bumper, nav lights, antennas
    { const tb = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 0.9), dark); tb.position.set(0, -0.6, z0 + 56.5); g.add(tb); }
    [-1, 1].forEach((s) => { const w = wAt(12.8), nav = makeNavLight(s < 0 ? 0xff3b3b : 0x38ff6a, 0.12); nav.position.set(s * 12.8, w.y, w.zLE + 1.0); g.add(nav); const sb = makeNavLight(0xffffff, 0.1); sb.position.set(s * 12.8, w.y, w.zLE + w.chord); g.add(sb); });
    { const bt = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2020 })); bt.position.set(0, ccTop(z0 + 24) + 0.1, z0 + 24); g.add(bt); const bb = bt.clone(); bb.position.set(0, -1.6, z0 + 22); g.add(bb); }

    // ---- droop-snoot controller ----
    const ctl = { nose: 0, vis: 0, state: 0, t: 0 };       // state 0 = UP / visor down, 1 = 5 deg (take-off), 2 = 12.5 deg (landing)
    const D2R = Math.PI / 180, NOSE_DEG = [0, 5, 12.5], STATE_LABEL = ['UP', '5°', '12.5°'];
    function applyDroop() {
      droop.rotation.x = -ctl.nose;                                    // negative = nose down
      const e = anSmoother(ctl.vis), sc = 1 - 0.4 * e;                 // visor slides back AND shrinks, so it sinks inside the narrowing nose
      visorG.scale.set(sc, sc, 1); visorG.position.set(0, -CC_PIV_Y, -zh + VIS_DZ * e);
    }
    function update(dt, mode) {
      ctl.t += dt;
      if (mode !== 'menu' && ctl.state > 0 && !state.onGround && state.vel.length() > 135) { ctl.state = 0; flashMessage('NOSE RAISING — AIRSPEED'); }   // interlock
      let noseT = NOSE_DEG[ctl.state], visT = ctl.state > 0 ? 1 : 0;
      // sequencing: the visor retracts BEFORE the nose droops; the nose rises BEFORE the visor closes
      if (visT === 1 && ctl.vis < 0.8) noseT = Math.min(noseT, ctl.nose / D2R);
      if (visT === 0 && ctl.nose > 0.6 * D2R) visT = 1;
      const nt = noseT * D2R, ns = 5.5 * D2R * dt;
      ctl.nose += anClamp((nt - ctl.nose) * (1 - Math.exp(-dt * 2.0)), -ns, ns);
      ctl.vis += anClamp((visT - ctl.vis) * (1 - Math.exp(-dt * 2.4)), -0.75 * dt, 0.75 * dt);
      applyDroop();
    }
    applyDroop();
    g.userData.droop = ctl;
    return {
      group: g, propGroup: null, afterburners, gearBottom: CC_GEAR_BOTTOM, gearGroup: gearGrp, update,
      droop: { deg: () => ctl.nose / D2R, visorUp: () => ctl.vis > 0.5, visor: () => ctl.vis, state: () => ctl.state, label: () => STATE_LABEL[ctl.state], nextLabel: () => STATE_LABEL[(ctl.state + 1) % 3], cycle: () => { ctl.state = (ctl.state + 1) % 3; return ctl.state; } },
    };
  }
  const concordeSpec = (mini) => {
    const sc = mini ? 0.7 : 1.25, Lw = CC_L * sc;
    return {
      build: () => buildConcorde(mini), scale: sc, droopNose: true, camDist: Lw * 0.62, camHeight: Lw * 0.17, cockpitOffset: [0, 0.62 * sc, (CC_Z0 + 13.0) * sc],
    };
  };

  // ================================================================
  // Airbus A330-300 — overhauled
  //   * lofted fuselage with painted livery textures, detailed windscreen, doors, panel lines
  //   * wing with winglets, flap-track fairings, wing-body fairing, pylons + Trent-style nacelles
  //   * the classic TILTED MAIN-GEAR BOGIES: nose-up while airborne, straightening as the wheels touch
  //   * three real-world liveries: Lufthansa, British Airways, Emirates (pick one in the aircraft menu)
  // ================================================================
  const AB3 = { L: 63.7, Z0: -31.85, R: 2.82, HS: 1.04, GB: -5.4 };
  const A330_LIVERIES = [
    { key: 'lufthansa', label: 'Lufthansa' },
    { key: 'british', label: 'British Airways' },
    { key: 'emirates', label: 'Emirates' },
  ];
  const planeLiveries = { antonov225: an225Livery, airbusA330: loadPref('a330Livery', 'lufthansa') };
  if (!A330_LIVERIES.some((l) => l.key === planeLiveries.airbusA330)) planeLiveries.airbusA330 = 'lufthansa';
  function setLivery(key, v) {
    planeLiveries[key] = v;
    if (key === 'antonov225') { an225Livery = v; savePref('an225Livery', v); } else if (key === 'airbusA330') savePref('a330Livery', v);
  }
  function ab3Prof(z) {
    const nl = 8.4;
    if (z < AB3.Z0 + nl) { const s = anClamp((z - AB3.Z0) / nl, 0, 1), a = 0.14, p = 2.2; return { r: AB3.R * (a + (1 - a) * Math.pow(1 - Math.pow(1 - s, p), 1 / p)), yc: -0.55 * Math.pow(1 - s, 2) }; }
    const zT = AB3.Z0 + AB3.L - 18;
    if (z > zT) { const u = (z - zT) / 18; return { r: AB3.R - (AB3.R - 0.3) * Math.pow(u, 1.55), yc: 2.0 * u * u }; }
    return { r: AB3.R, yc: 0 };
  }
  function ab3Loft(zs, seg) {
    const pos = [], nor = [], uv = [], idx = [], rings = [];
    zs.forEach((z) => {
      const p = ab3Prof(z), e = 0.05, za = Math.max(AB3.Z0, z - e), zb = Math.min(AB3.Z0 + AB3.L, z + e), drdz = (ab3Prof(zb).r - ab3Prof(za).r) / (zb - za);
      rings.push(pos.length / 3);
      for (let j = 0; j <= seg; j++) {
        const th = (j / seg) * Math.PI * 2, sn = Math.sin(th), cs = Math.cos(th);
        pos.push(p.r * sn, p.yc + p.r * AB3.HS * cs, z);
        const nx = sn, ny = cs / AB3.HS, nz = -drdz, l = Math.hypot(nx, ny, nz) || 1; nor.push(nx / l, ny / l, nz / l);
        uv.push((z - AB3.Z0) / AB3.L, j / seg);
      }
    });
    for (let i = 0; i < zs.length - 1; i++) for (let j = 0; j < seg; j++) { const a = rings[i] + j, b = rings[i + 1] + j; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const cap = (ri, nzc) => { const p = ab3Prof(zs[ri]), c = pos.length / 3; pos.push(0, p.yc, zs[ri]); nor.push(0, 0, nzc); uv.push(nzc > 0 ? 1 : 0, 0.5); for (let j = 0; j < seg; j++) { const r0 = rings[ri] + j; if (nzc > 0) idx.push(c, r0 + 1, r0); else idx.push(c, r0, r0 + 1); } };
    cap(0, -1); cap(zs.length - 1, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); return g;
  }

  function ab3FusTexture(liv, W, H) {
    const key = 'ab3fus' + liv + W; if (anTexCache[key]) return anTexCache[key];
    const L = AB3.L, circ = 2 * Math.PI * AB3.R * Math.sqrt((1 + AB3.HS * AB3.HS) / 2), mx = W / L, my = H / circ, TAU = Math.PI * 2;
    const cv = anCanvas(W, H), x = cv.getContext('2d');
    const vOf = (side, ang) => (side > 0 ? 0.25 - ang / TAU : 0.75 + ang / TAU), rise = (u) => (u > 45 ? Math.pow((u - 45) / (L - 45), 2) * 0.5 : 0);
    x.fillStyle = '#f5f7f9'; x.fillRect(0, 0, W, H);
    const angLow = (u) => -0.32 + rise(u), N = 100;
    const lowerBlock = (colour, extra) => {
      x.fillStyle = colour; x.beginPath();
      for (let i = 0; i <= N; i++) { const u = (i / N) * L; x.lineTo(u * mx, vOf(1, angLow(u) + (extra || 0)) * H); }
      for (let i = N; i >= 0; i--) { const u = (i / N) * L; x.lineTo(u * mx, vOf(-1, angLow(u) + (extra || 0)) * H); }
      x.closePath(); x.fill();
    };
    const ribbon = (angFn, widthM, colour, u0, u1) => {
      x.fillStyle = colour;
      [1, -1].forEach((side) => {
        const top = [], bot = [];
        for (let i = 0; i <= N; i++) { const u = u0 + ((u1 - u0) * i) / N, c = vOf(side, angFn(u)), h = (widthM * my) / 2 / H; top.push([u * mx, (c - h) * H]); bot.push([u * mx, (c + h) * H]); }
        x.beginPath(); top.forEach((p) => x.lineTo(p[0], p[1])); for (let i = bot.length - 1; i >= 0; i--) x.lineTo(bot[i][0], bot[i][1]); x.closePath(); x.fill();
      });
    };
    const styles = { lufthansa:{belly:'#b9c1cb',brand:'Lufthansa',brandColor:'#05164d'}, british:{belly:'#0c2a63',stripe:'#c8102e',stripe2:'#f5f7f9',brand:'BRITISH AIRWAYS',brandColor:'#0c2a63'}, delta:{belly:'#d6dce3',stripe:'#12305a',stripe2:'#c8102e',brand:'DELTA',brandColor:'#12305a'}, airCanada:{belly:'#cfd5dc',stripe:'#d71920',brand:'AIR CANADA',brandColor:'#d71920'}, qatar:{belly:'#d5d7db',stripe:'#5c0632',brand:'QATAR',brandColor:'#5c0632'}, turkish:{belly:'#d5dce1',stripe:'#c8102e',brand:'TURKISH AIRLINES',brandColor:'#c8102e'}, klm:{belly:'#d4dce4',stripe:'#0877b9',brand:'KLM',brandColor:'#0877b9'}, cathay:{belly:'#d5dbd8',stripe:'#006564',brand:'CATHAY PACIFIC',brandColor:'#006564'}, asiana:{belly:'#d4d7dd',stripe:'#7b1b3a',stripe2:'#d4b879',brand:'ASIANA',brandColor:'#7b1b3a'} };
    const style = styles[liv] || styles.lufthansa;
    if (style.belly) lowerBlock(style.belly);
    if (style.stripe) ribbon((u) => angLow(u) - 0.02, 0.42, style.stripe, 5, L);
    if (style.stripe2) ribbon((u) => angLow(u) + 0.045, 0.11, style.stripe2, 5, L);
    // belly shading
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.25, 'rgba(10,20,40,0.04)'); g.addColorStop(0.5, 'rgba(10,20,40,0.2)'); g.addColorStop(0.75, 'rgba(10,20,40,0.04)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    // panel lines
    x.lineWidth = 1; for (let m = 1.2; m < L; m += 1.2) { x.strokeStyle = 'rgba(40,55,75,0.06)'; x.beginPath(); x.moveTo(m * mx, 0); x.lineTo(m * mx, H); x.stroke(); }
    [-1.2, -0.75, -0.3, 0.3, 0.75, 1.2].forEach((a) => [1, -1].forEach((s) => { x.strokeStyle = 'rgba(40,55,75,0.09)'; x.beginPath(); for (let i = 0; i <= 60; i++) { const u = (i / 60) * L, y = vOf(s, a + rise(u) * 0.7) * H; i ? x.lineTo(u * mx, y) : x.moveTo(u * mx, y); } x.stroke(); }));
    // radome + nose seams
    x.fillStyle = '#9aa2ac'; x.fillRect(0, 0, 1.1 * mx, H); x.fillStyle = 'rgba(40,50,62,0.55)'; x.fillRect(8.4 * mx - 1, 0, 2, H);
    // cockpit windows (front pair across the top + two side windows each side)
    const glass = (u0, u1, v0, v1) => { const gg = x.createLinearGradient(0, v0 * H, 0, v1 * H); gg.addColorStop(0, '#31465c'); gg.addColorStop(0.5, '#0d1620'); gg.addColorStop(1, '#1b2733'); x.fillStyle = '#23282f'; x.fillRect(u0 * mx - 2, v0 * H - 2, (u1 - u0) * mx + 4, (v1 - v0) * H + 4); x.fillStyle = gg; x.fillRect(u0 * mx, v0 * H, (u1 - u0) * mx, (v1 - v0) * H); };
    [[0.004, 0.034], [0.04, 0.07]].forEach(([a, b]) => { glass(3.7, 5.0, a, b); glass(3.7, 5.0, 1 - b, 1 - a); });
    glass(5.05, 5.75, 0.205, 0.235); glass(5.05, 5.75, 0.765, 0.795); glass(5.8, 6.35, 0.215, 0.24); glass(5.8, 6.35, 0.76, 0.785);
    // passenger windows
    for (let u = 7.4; u < 54.2; u += 0.56) [1, -1].forEach((s) => { const y = vOf(s, 0.2 + rise(u) * 0.45) * H; x.fillStyle = '#2a323b'; x.beginPath(); x.ellipse(u * mx, y, 0.16 * mx, 0.22 * my, 0, 0, 7); x.fill(); x.fillStyle = '#10171f'; x.beginPath(); x.ellipse(u * mx, y, 0.12 * mx, 0.18 * my, 0, 0, 7); x.fill(); });
    // doors + cargo doors + service panels
    const rectOut = (u, ang, w, h, col) => [1, -1].forEach((s) => { x.strokeStyle = col || 'rgba(35,45,60,0.75)'; x.lineWidth = 2; x.strokeRect((u - w / 2) * mx, vOf(s, ang) * H - (h * my) / 2, w * mx, h * my); });
    [7.0, 15.5, 41.0, 53.6].forEach((u) => rectOut(u, 0.03, 1.05, 1.95)); rectOut(20, -0.24, 2.6, 1.45); rectOut(37, -0.24, 2.6, 1.45); rectOut(46, -0.2, 1.2, 0.9); rectOut(24, -0.32, 1.1, 0.6, 'rgba(35,45,60,0.5)'); rectOut(31, -0.36, 0.9, 0.5, 'rgba(35,45,60,0.5)');
    // lettering (mirrored per side so it reads correctly from outside)
    const text = (str, u, ang, sizeM, col, weight, family) => [1, -1].forEach((side) => { x.save(); x.translate(u * mx, vOf(side, ang + rise(u) * 0.4) * H); x.scale(side > 0 ? -1 : 1, side > 0 ? 1 : -1); x.fillStyle = col; x.font = (weight || 'bold') + ' ' + Math.round(sizeM * my) + 'px ' + (family || 'Arial, sans-serif'); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(str, 0, 0); x.restore(); });
    const brands = { lufthansa:['Lufthansa','#05164d'], delta:['DELTA','#12305a'], airCanada:['AIR CANADA','#d71920'], qatar:['QATAR','#5c0632'], turkish:['TURKISH AIRLINES','#c8102e'], klm:['KLM','#0877b9'], cathay:['CATHAY PACIFIC','#006564'], asiana:['ASIANA','#7b1b3a'] };
    const brand = brands[liv] || brands.lufthansa;
    text(brand[0], 24, 0.62, liv === 'emirates' ? 1.7 : 1.0, brand[1], '800');
    if (liv === 'emirates') text('طيران الإمارات', 11.8, 0.55, 0.85, '#8a6a2a', '700');
    text('AIRLINER', 50.5, 0.5, 0.28, brand[1], '600');
    x.fillStyle = '#34383e'; x.fillRect((L - 1.1) * mx, 0, 1.1 * mx, H);
    return (anTexCache[key] = anTex(cv, false));
  }
  // vertical-fin livery: painted in "natural" orientation, then mapped onto both sides of the fin
  function ab3FinTexture(liv) {
    const key = 'ab3fin' + liv; if (anTexCache[key]) return anTexCache[key];
    const Wn = 1024, Hn = 1024, nat = anCanvas(Wn, Hn), n = nat.getContext('2d');
    if (liv === 'lufthansa') {
      n.fillStyle = '#0a1b4f'; n.fillRect(0, 0, Wn, Hn);
      const cx = Wn * 0.46, cy = Hn * 0.55, ry = Hn * 0.2, rx = ry * 0.86;
      n.fillStyle = '#ffad00'; n.beginPath(); n.ellipse(cx, cy, rx, ry, 0, 0, 7); n.fill();
      n.save(); n.translate(cx, cy); n.scale(rx, ry); n.fillStyle = '#0a1b4f'; n.strokeStyle = '#0a1b4f'; n.lineWidth = 0.09;
      n.beginPath(); n.moveTo(-0.78, 0.3); n.bezierCurveTo(-0.62, -0.5, 0.12, -0.82, 0.72, -0.5); n.bezierCurveTo(0.3, -0.38, -0.12, -0.08, -0.78, 0.3); n.fill();     // wing
      n.beginPath(); n.moveTo(-0.3, 0.62); n.bezierCurveTo(0.1, 0.25, 0.3, 0.3, 0.42, 0.7); n.stroke();                                                               // neck
      n.beginPath(); n.moveTo(-0.62, 0.55); n.lineTo(-0.1, 0.1); n.stroke();                                                                                          // body line
      n.restore();
    } else if (liv === 'british') {
      n.fillStyle = '#012169'; n.fillRect(0, 0, Wn, Hn);
      n.strokeStyle = '#ffffff'; n.lineWidth = Hn * 0.2; n.beginPath(); n.moveTo(-50, -50); n.lineTo(Wn + 50, Hn + 50); n.moveTo(Wn + 50, -50); n.lineTo(-50, Hn + 50); n.stroke();
      n.strokeStyle = '#c8102e'; n.lineWidth = Hn * 0.07; n.beginPath(); n.moveTo(-50, -50); n.lineTo(Wn + 50, Hn + 50); n.moveTo(Wn + 50, -50); n.lineTo(-50, Hn + 50); n.stroke();
      n.fillStyle = '#ffffff'; n.fillRect(Wn * 0.36, 0, Wn * 0.28, Hn); n.fillRect(0, Hn * 0.34, Wn, Hn * 0.32);
      n.fillStyle = '#c8102e'; n.fillRect(Wn * 0.42, 0, Wn * 0.16, Hn); n.fillRect(0, Hn * 0.42, Wn, Hn * 0.16);
    } else if (liv === 'emirates') {
      n.fillStyle = '#d71920'; n.fillRect(0, 0, Wn, Hn);
      n.save(); n.translate(Wn * 0.5, Hn * 0.5); n.scale(-1, 1); n.rotate(-0.08);
      n.scale(-1, 1); n.fillStyle = '#ffffff'; n.strokeStyle = '#c9a24a'; n.lineWidth = 7; n.font = 'bold 330px Arial, sans-serif'; n.textAlign = 'center'; n.textBaseline = 'middle';
      n.strokeText('الإمارات', 0, 0); n.fillText('الإمارات', 0, 0); n.restore();
      n.fillStyle = '#c9a24a'; n.fillRect(0, Hn * 0.93, Wn, Hn * 0.015);
    } else {
      const fs = { delta:['#12305a','#c8102e','DL'], airCanada:['#d71920','#ffffff','AC'], qatar:['#5c0632','#ffffff','QATAR'], turkish:['#c8102e','#ffffff','THY'], klm:['#0877b9','#ffffff','KLM'], cathay:['#006564','#ffffff','CATHAY'], asiana:['#7b1b3a','#d4b879','ASIANA'] };
      const f = fs[liv] || fs.delta; n.fillStyle = f[0]; n.fillRect(0,0,Wn,Hn);
      n.fillStyle = f[1]; n.beginPath(); n.moveTo(0,Hn*0.68); n.lineTo(Wn,Hn*0.32); n.lineTo(Wn,Hn*0.52); n.lineTo(0,Hn*0.88); n.closePath(); n.fill();
      n.fillStyle = f[1]; n.font = 'bold 170px Arial,sans-serif'; n.textAlign = 'center'; n.textBaseline = 'middle'; n.fillText(f[2],Wn*0.5,Hn*0.48);
    }
    const W = 1024, H = 1024, cv = anCanvas(W, H), x = cv.getContext('2d');
    x.fillStyle = '#f5f7f9'; x.fillRect(0, 0, W, H);
    [0, H / 2].forEach((f) => { x.save(); x.setTransform(0, (H / 2) / Wn, -W / Hn, 0, W, f); x.drawImage(nat, 0, 0); x.restore(); });
    // rudder hinge line, beacon
    x.strokeStyle = 'rgba(20,28,40,0.5)'; x.lineWidth = 2; [0, H / 2].forEach((f) => { x.beginPath(); x.moveTo(0, f + (H / 2) * 0.68); x.lineTo(W, f + (H / 2) * 0.68); x.stroke(); });
    return (anTexCache[key] = anTex(cv, false));
  }

  function buildA330(liv) {
    const hiRes = QUALITY_ORDER.indexOf(qualityKey) >= 2, seg = hiRes ? 44 : 28, wseg = hiRes ? 20 : 12, rseg = hiRes ? 22 : 14;
    const g = new THREE.Group(); g.userData.disposable = true;
    const z0 = AB3.Z0, R = AB3.R, hs = AB3.HS, zEnd = z0 + AB3.L;
    const fusMat = new THREE.MeshPhongMaterial({ map: ab3FusTexture(liv, hiRes ? 4096 : 2048, hiRes ? 1024 : 512), shininess: 70, specular: 0x666666 });
    const wingMat = new THREE.MeshPhongMaterial({ map: anWingTexture('wing'), shininess: 55, specular: 0x555555 });
    const stabMat = new THREE.MeshPhongMaterial({ map: anWingTexture('stab'), shininess: 55, specular: 0x555555 });
    const finMat = new THREE.MeshPhongMaterial({ map: ab3FinTexture(liv), shininess: 60, specular: 0x555555 });
    const filletMat = new THREE.MeshPhongMaterial({ color: 0xeceff2, shininess: 55, specular: 0x555555 });
    const dark = new THREE.MeshPhongMaterial({ color: 0x2c3036, shininess: 25 }), metal = new THREE.MeshPhongMaterial({ color: 0xc9ced4, shininess: 80, specular: 0x999999 });

    // ---- fuselage ----
    const zs = [];
    for (let k = 0; k <= 14; k++) zs.push(z0 + 8.4 * Math.pow(k / 14, 1.5));
    for (let z = z0 + 8.4 + 6; z < zEnd - 18 - 0.5; z += 6) zs.push(z);
    for (let k = 0; k <= 16; k++) zs.push(zEnd - 18 + 18 * (k / 16));
    g.add(new THREE.Mesh(ab3Loft(zs, seg), fusMat));
    const apu = new THREE.Mesh(new THREE.CircleGeometry(0.3, 14), dark); apu.position.set(0, ab3Prof(zEnd).yc, zEnd + 0.01); g.add(apu);
    // nose: radome tip, pitot probes, AoA vanes, nose-wheel taxi lights
    { const dm = anBucket();
      [-1, 1].forEach((s) => { [[-0.55, 0.2], [-0.55, -0.3]].forEach((p) => dm.add(new THREE.CylinderGeometry(0.02, 0.03, 0.34, 6).rotateX(Math.PI / 2), anM(s * (R * 0.92), p[1] + p[0] * 0.2, z0 + 5.4 + p[1] * 0.4))); dm.add(new THREE.BoxGeometry(0.04, 0.16, 0.12), anM(s * 2.55, 0.1, z0 + 3.6)); });
      const dmm = dm.mesh(metal); if (dmm) g.add(dmm); }

    // ---- wings ----
    const ZR = -7.0, sec = [[0, 0, 10.4, 1.45], [3.0, 1.7, 10.0, 1.4], [8.0, 4.6, 7.8, 1.05], [20, 12.2, 4.6, 0.62], [28.5, 17.4, 2.4, 0.4], [30.15, 18.4, 2.0, 0.32]]
      .map((a) => ({ x: a[0], zLE: ZR + a[1], chord: a[2], thick: a[3], y: -1.85 + 0.092 * a[0] }));
    const wAt = (xx) => ({ zLE: anInterp(sec, xx, 'zLE'), chord: anInterp(sec, xx, 'chord'), thick: anInterp(sec, xx, 'thick'), y: anInterp(sec, xx, 'y') });
    const wg = anLoftWing(sec, wseg); g.add(new THREE.Mesh(wg, wingMat));
    const wl = wg.clone().scale(-1, 1, 1); flipTriangleWinding(wl); g.add(new THREE.Mesh(wl, wingMat));
    [-1, 1].forEach((s) => { const f = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 12), filletMat); f.scale.set(1.5, 1.15, 9.5); f.position.set(s * 3.0, -2.2, -2.4); g.add(f); });   // wing-body fairing
    // winglets (raked wingtip fences, canted outward)
    {
      const wsec = [[0, 0, 2.3, 0.2], [1.4, 0.9, 1.5, 0.12], [2.7, 1.7, 0.8, 0.07]].map((a) => ({ x: a[0], zLE: a[1], chord: a[2], thick: a[3], y: 0 }));
      const wgeo = anLoftWing(wsec, 8).rotateZ(Math.PI / 2);
      const tip = wAt(30.15);
      [-1, 1].forEach((s) => { const m = new THREE.Mesh(wgeo, wingMat.clone()); m.material.map = anWingTexture('fin'); m.position.set(s * 30.15, tip.y, tip.zLE + 0.2); m.rotation.z = -s * 0.2; g.add(m); });
    }
    // flap-track fairings, static wicks, wing-tip lights, landing lights
    {
      const det = anBucket();
      [-1, 1].forEach((s) => [5.5, 10.2, 15.0, 19.5, 24.0].forEach((x) => { const w = wAt(x); det.add(new THREE.SphereGeometry(1, 10, 8), anM(s * x, w.y - w.thick * 0.5 - 0.06, w.zLE + w.chord * 0.9, 0, 0, 0, 0.2, 0.2, 1.5)); }));
      const dm = det.mesh(new THREE.MeshPhongMaterial({ color: 0xdfe3e7, shininess: 50 })); if (dm) g.add(dm);
      [-1, 1].forEach((s) => {
        const w = wAt(30.0);
        const nav = makeNavLight(s < 0 ? 0xff3b3b : 0x38ff6a, 0.12); nav.position.set(s * 30.3, w.y + 0.9, w.zLE + 0.7); g.add(nav);
        const st = makeNavLight(0xffffff, 0.1); st.position.set(s * 30.3, w.y + 0.9, w.zLE + w.chord + 0.1); g.add(st);
        const ll = new THREE.Mesh(new THREE.CircleGeometry(0.22, 12).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffee, side: THREE.DoubleSide })); const w6 = wAt(6.0); ll.position.set(s * 6.0, w6.y - w6.thick * 0.5 - 0.02, w6.zLE + 0.8); g.add(ll);
      });
    }

    // ---- engines ----
    {
      const ex = 10.6, re = 1.45, Ln = 5.8, w = wAt(ex), wingBottom = w.y - w.thick * 0.5, gap = 0.34 * re, ny = wingBottom - gap - re, nz = w.zLE - 0.22 * Ln;
      const engCol = liv === 'emirates' ? 0xeceae6 : 0xe9ecef, pm = anBucket(), rg = anBucket();
      [-1, 1].forEach((s) => {
        const nac = makeNacelle(re, Ln, engCol); nac.position.set(s * ex, ny, nz); g.add(nac);
        pm.add(new THREE.BoxGeometry(0.4, gap + 0.8 * re, 1.0 * Ln), anM(s * ex, wingBottom - gap / 2 - 0.1 * re, nz + 0.2 * Ln));
        pm.add(new THREE.BoxGeometry(0.5, 0.3, 1.5 * Ln), anM(s * ex, wingBottom - 0.06, nz + 0.35 * Ln));
        [0.18, 0.4].forEach((q) => rg.add(new THREE.CylinderGeometry(re * 0.985, re * 0.985, 0.08, 24, 1, true).rotateX(Math.PI / 2), anM(s * ex, ny, nz + Ln * q)));
        const ch = new THREE.Mesh(new THREE.CylinderGeometry(re * 0.5, re * 0.42, 0.7, 18, 1, true).rotateX(Math.PI / 2), dark); ch.position.set(s * ex, ny, nz + Ln * 0.5 + 0.55); g.add(ch);
      });
      const m1 = pm.mesh(new THREE.MeshPhongMaterial({ color: 0xdde1e6, shininess: 45 })); if (m1) g.add(m1);
      const m2 = rg.mesh(new THREE.MeshPhongMaterial({ color: 0x8b939b, shininess: 40, side: THREE.DoubleSide })); if (m2) g.add(m2);
    }

    // ---- tail ----
    {
      const fsec = [[0, 0, 9.8, 1.0], [4.5, 3.3, 6.6, 0.62], [9.9, 7.0, 3.4, 0.3]].map((a) => ({ x: a[0], zLE: 21.5 + a[1], chord: a[2], thick: a[3], y: 0 }));
      const f = new THREE.Mesh(anLoftWing(fsec, wseg).rotateZ(Math.PI / 2), finMat); f.position.set(0, 1.9, 0); g.add(f);
      const ssec = [[0, 0, 5.6, 0.75], [9.7, 6.8, 1.7, 0.26]].map((a) => ({ x: a[0], zLE: 22.0 + a[1], chord: a[2], thick: a[3], y: 1.2 + 0.06 * a[0] }));
      const sg = anLoftWing(ssec, wseg); g.add(new THREE.Mesh(sg, stabMat));
      const sl = sg.clone().scale(-1, 1, 1); flipTriangleWinding(sl); g.add(new THREE.Mesh(sl, stabMat));
      const bc = makeNavLight(0xff2a2a, 0.1); bc.position.set(0, 1.9 + 10.0, 21.5 + 7.2); g.add(bc);
      const tl = makeNavLight(0xffffff, 0.1); tl.position.set(0, 2.0, zEnd + 0.12); g.add(tl);
      [-1, 1].forEach((s) => { const sn = makeNavLight(s < 0 ? 0xff3b3b : 0x38ff6a, 0.08); sn.position.set(s * 9.7, 1.2 + 0.06 * 9.7, 22.0 + 6.9); g.add(sn); });
    }

    // ---- landing gear (main bogies TILT in the air, straighten on touchdown) ----
    const gearGrp = new THREE.Group(); g.add(gearGrp);
    const bogies = [];
    {
      const st = anBucket(), dk = anBucket();
      const wheelsTo = (bucketT, bucketH, bucketD, wr, ww, pts) => pts.forEach((p) => { bucketT.add(new THREE.CylinderGeometry(wr, wr, ww, rseg), anM(p[0], p[1], p[2], 0, 0, Math.PI / 2)); bucketH.add(new THREE.CylinderGeometry(wr * 0.55, wr * 0.55, ww + 0.03, 12), anM(p[0], p[1], p[2], 0, 0, Math.PI / 2)); bucketD.add(new THREE.CylinderGeometry(wr * 0.4, wr * 0.4, ww - 0.1, 10), anM(p[0], p[1], p[2], 0, 0, Math.PI / 2)); });
      const tireMat = new THREE.MeshPhongMaterial({ color: 0x17181a, shininess: 10 }), hubMat = new THREE.MeshPhongMaterial({ color: 0xbcc2c8, shininess: 70 });
      // nose gear (twin wheel) behind the radome
      const ngz = z0 + 7.2, nwR = 0.5, nAx = AB3.GB + nwR;
      st.add(new THREE.CylinderGeometry(0.15, 0.15, 1.5, 12), anM(0, -3.4, ngz)); st.add(new THREE.CylinderGeometry(0.1, 0.1, 1.2, 10), anM(0, -4.25, ngz));
      dk.add(new THREE.BoxGeometry(0.95, 0.1, 0.1), anM(0, nAx, ngz)); st.add(new THREE.BoxGeometry(0.05, 0.9, 0.05), anM(0, -3.7, ngz - 0.22, 0.28)); st.add(new THREE.BoxGeometry(0.06, 0.8, 0.06), anM(0, -3.5, ngz + 0.22, -0.3));
      dk.add(new THREE.BoxGeometry(0.1, 0.6, 1.0), anM(0.78, -2.6, ngz, 0, 0, 0.35)); dk.add(new THREE.BoxGeometry(0.1, 0.6, 1.0), anM(-0.78, -2.6, ngz, 0, 0, -0.35));
      const nT = anBucket(), nH = anBucket(), nD = anBucket(); wheelsTo(nT, nH, nD, nwR, 0.34, [[-0.32, nAx, ngz], [0.32, nAx, ngz]]);
      [[nT, tireMat], [nH, hubMat], [nD, dark]].forEach(([b, m]) => { const mm = b.mesh(m); if (mm) gearGrp.add(mm); });
      const taxi = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.14), new THREE.MeshBasicMaterial({ color: 0xffffee })); taxi.position.set(0, -2.9, ngz - 0.3); gearGrp.add(taxi);
      // main gear: one leg per side + a 4-wheel bogie that pivots about its beam
      const mwR = 0.62, axleY = AB3.GB + mwR, mz = 0.2;
      [-1, 1].forEach((s) => {
        const x = s * 4.8;
        st.add(new THREE.CylinderGeometry(0.22, 0.22, 1.6, 12), anM(x, -2.95, mz)); st.add(new THREE.CylinderGeometry(0.15, 0.15, 1.4, 10), anM(x, -4.1, mz));
        st.add(new THREE.CylinderGeometry(0.07, 0.07, 2.2, 8), anM(x - s * 0.6, -3.2, mz - 0.35, 0.2, 0, s * 0.45)); st.add(new THREE.CylinderGeometry(0.06, 0.06, 1.8, 8), anM(x + s * 0.1, -3.4, mz + 0.5, -0.4, 0, 0));
        dk.add(new THREE.BoxGeometry(0.06, 1.2, 0.06), anM(x, -3.5, mz - 0.3, 0.12)); dk.add(new THREE.BoxGeometry(0.12, 0.9, 1.4), anM(x + s * 0.95, -2.6, mz, 0, 0, s * 0.5));
        const bg = new THREE.Group(); bg.position.set(x, axleY, mz); gearGrp.add(bg);
        const bT = anBucket(), bH = anBucket(), bD = anBucket(), bB = anBucket();
        bB.add(new THREE.BoxGeometry(0.22, 0.2, 1.7), anM(0, 0, 0));
        [-0.72, 0.72].forEach((dz) => bB.add(new THREE.BoxGeometry(1.15, 0.14, 0.14), anM(0, 0, dz)));
        wheelsTo(bT, bH, bD, mwR, 0.46, [[-0.36, 0, -0.72], [0.36, 0, -0.72], [-0.36, 0, 0.72], [0.36, 0, 0.72]]);
        [[bT, tireMat], [bH, hubMat], [bD, dark], [bB, metal]].forEach(([b, m]) => { const mm = b.mesh(m); if (mm) bg.add(mm); });
        bogies.push(bg);
      });
      [[st, metal], [dk, dark]].forEach(([b, m]) => { const mm = b.mesh(m); if (mm) gearGrp.add(mm); });
    }
    // beacons and antennas
    { const bt = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff2020 })); bt.position.set(0, ab3Prof(z0 + 24).yc + R * hs + 0.06, z0 + 24); g.add(bt); const bb = bt.clone(); bb.position.set(0, -R * hs - 0.04, z0 + 28); g.add(bb);
      const an = anBucket(); [[0, R * hs, z0 + 14, 0.7], [0, R * hs, z0 + 40, 0.9], [0, -R * hs, z0 + 18, -0.5], [0, -R * hs, z0 + 38, -0.55]].forEach((a) => { an.add(new THREE.CylinderGeometry(0.025, 0.04, Math.abs(a[3]), 6), anM(a[0], a[1] + a[3] / 2, a[2])); an.add(new THREE.BoxGeometry(0.03, Math.abs(a[3]) * 0.3, 0.4), anM(a[0], a[1] + a[3] * 0.55, a[2])); });
      const am = an.mesh(dark); if (am) g.add(am); }

    // ---- gear tilt controller ----
    const TILT_AIR = 0.3;
    let tilt = 0;
    function update(dt, mode) {
      const air = mode !== 'menu' && !state.onGround;
      const target = air ? TILT_AIR : 0, rate = air ? 3.2 : 10;
      tilt += (target - tilt) * (1 - Math.exp(-dt * rate));
      for (let i = 0; i < bogies.length; i++) bogies[i].rotation.x = tilt;      // +x tilts the leading axle UP
    }
    return { group: g, propGroup: null, gearBottom: AB3.GB, gearGroup: gearGrp, update, bogieTilt: () => tilt, bogies };
  }
  const a330Spec = () => ({
    build: () => buildA330(planeLiveries.airbusA330), scale: 1.25, camDist: AB3.L * 1.25 * 0.62, camHeight: AB3.L * 1.25 * 0.17,
    cockpitOffset: [0, AB3.R * AB3.HS * 0.4 * 1.25, (-AB3.L / 2 + 6.2 * 0.8) * 1.25], liveries: A330_LIVERIES,
  });

  const PLANE_TYPES = {
    cessna: {
      name: 'Cessna 172', category: 'Personal', field: 'Light single-engine prop',
      desc: 'Nimble and forgiving — great for low, slow sightseeing.',
      build: buildCessnaV2, scale: 1.3,
      maxSpeed: 115, minFlySpeed: 16,
      pitchAccel: 2.0, rollAccel: 3.0, yawAccel: 1.3,
      camDist: 15, camHeight: 4.5, cockpitOffset: [0, 0.65, -1.3],
    },
    f22: {
      name: 'F-22 Raptor', category: 'Military', field: 'Stealth air-superiority fighter',
      desc: 'Twin-engine fighter with afterburners — extremely agile, with the best thrust-to-weight of the fighters here. Short runway, hard pull-ups.',
      build: buildFighter, scale: FIGHTER_SCALE,
      maxSpeed: 340, minFlySpeed: 40,
      pitchAccel: 2.6, rollAccel: 5.4, yawAccel: 1.1,
      camDist: 27, camHeight: 7.5, cockpitOffset: [0, 0.85, -4.4],
    },
    global7500: airlinerSpec('g7500', {
      name: 'Bombardier Global 7500', category: 'Private', field: 'Long-range business jet',
      desc: 'Fast and smooth cruising — big fuel range, sharp handling for its size.',
      scale: 1.1,
      maxSpeed: 230, minFlySpeed: 36,
      pitchAccel: 1.2, rollAccel: 1.7, yawAccel: 0.75,
    }),
    airbusA320: airlinerSpec('a320', {
      name: 'Airbus A320neo', category: 'Commercial', field: 'Single-aisle short-haul airliner',
      desc: 'The everyday narrow-body workhorse — light, responsive and happy on shorter runways.',
      maxSpeed: 250, minFlySpeed: 46,
      pitchAccel: 1.0, rollAccel: 1.35, yawAccel: 0.62,
    }),
    airbusA330: Object.assign(a330Spec(), {
      name: 'Airbus A330', category: 'Commercial', field: 'Long-range twin-engine wide-body',
      desc: 'Elegant Airbus wide-body with winglets, twin turbofans and tilting main-gear bogies that straighten on touchdown. Choose Lufthansa, British Airways or Emirates colours.',
      maxSpeed: 265, minFlySpeed: 53,
      pitchAccel: 0.82, rollAccel: 1.05, yawAccel: 0.52,
    }),
    boeing787: airlinerSpec('b787', {
      name: 'Boeing 787-9 Dreamliner', category: 'Commercial', field: 'Composite long-haul twin',
      desc: 'Efficient composite wide-body with long flexing wings — smooth, stable and quiet.',
      maxSpeed: 268, minFlySpeed: 52,
      pitchAccel: 0.85, rollAccel: 1.1, yawAccel: 0.52,
    }),
    boeing777: airlinerSpec('b777', {
      name: 'Boeing 777', category: 'Commercial', field: 'Wide-body twin-engine airliner',
      desc: 'Heavy and stable — takes longer runways and gentler inputs.',
      maxSpeed: 270, minFlySpeed: 55,
      pitchAccel: 0.8, rollAccel: 1.0, yawAccel: 0.5,
    }),
    boeing747: airlinerSpec('b747', {
      name: 'Boeing 747', category: 'Commercial', field: 'Jumbo quad-engine airliner',
      desc: 'The original jumbo: four engines, the iconic upper-deck hump and a long, heavy takeoff roll.',
      maxSpeed: 260, minFlySpeed: 60,
      pitchAccel: 0.7, rollAccel: 0.9, yawAccel: 0.45,
    }),
    airbusA380: airlinerSpec('a380', {
      name: 'Airbus A380-800', category: 'Commercial', field: 'Double-deck superjumbo airliner',
      desc: 'Huge double-deck flagship with four engines, two rows of windows, and majestic weight.',
      scale: 1.25,
      maxSpeed: 250, minFlySpeed: 64,
      pitchAccel: 0.62, rollAccel: 0.78, yawAccel: 0.38,
    }),
    concorde: Object.assign(concordeSpec(false), {
      name: 'Concorde', category: 'Commercial', field: 'Supersonic delta-wing airliner',
      desc: 'Slender ogival delta wing, four Olympus engines with afterburners, and a drooping nose that lowers for take-off and landing while the visor slides back. Needs a long, fast take-off run and a high rotation speed.',
      scale: 1.25, maxSpeed: 330, minFlySpeed: 82,
      pitchAccel: 1.1, rollAccel: 1.5, yawAccel: 0.55,
    }),
    concordeMini: Object.assign(concordeSpec(true), {
      name: 'Concorde Mini', category: 'Private', field: 'Compact supersonic delta jet',
      desc: 'A pocket-sized Concorde with a monster thrust-to-weight ratio, afterburning plumes and the same animated droop snoot — quicker off the line and faster than the original at every altitude.',
      scale: 0.7, maxSpeed: 520, minFlySpeed: 62,
      pitchAccel: 2.2, rollAccel: 3.4, yawAccel: 0.9,
    }),
    f16: {
      name: 'F-16 Fighting Falcon', category: 'Military', field: 'Single-engine multirole fighter',
      desc: 'Light, nimble single-engine fighter with a bubble canopy and afterburner. Snappy in roll, short take-off, quick to accelerate.',
      build: buildF16, scale: F16_SCALE,
      maxSpeed: 360, minFlySpeed: 40,
      pitchAccel: 2.5, rollAccel: 5.8, yawAccel: 1.1,
      camDist: 25, camHeight: 7, cockpitOffset: [0, 0.95, -3.3],
    },
    spitfire: {
      name: 'Supermarine Spitfire', category: 'Military', field: 'WWII piston-engine fighter',
      desc: 'Classic prop fighter: low wing, retractable gear and a three-blade propeller. Light on the controls and tight in the turn.',
      build: buildSpitfire, scale: 1.5,
      maxSpeed: 150, minFlySpeed: 36,
      pitchAccel: 2.2, rollAccel: 4.0, yawAccel: 1.2,
      camDist: 17, camHeight: 5, cockpitOffset: [0, 0.8, -0.7],
    },
    learjet75: airlinerSpec('lear', {
      name: 'Learjet 75', category: 'Private', field: 'Light business jet',
      desc: 'Small, quick and responsive twin-jet with rear-mounted engines and a T-tail. Climbs fast and lands on short runways.',
      scale: 1.2, maxSpeed: 240, minFlySpeed: 50,
      pitchAccel: 1.6, rollAccel: 2.4, yawAccel: 0.9,
    }),
    airbusA350: airlinerSpec('a350', {
      name: 'Airbus A350-900', category: 'Commercial', field: 'Modern long-haul twin wide-body',
      desc: 'Carbon-fibre wide-body with long curved winglets and the Airbus cockpit-style glide. Efficient, smooth and stable.',
      maxSpeed: 255, minFlySpeed: 77,
      pitchAccel: 0.82, rollAccel: 1.05, yawAccel: 0.5,
    }),
  };
  PLANE_TYPES.antonov225 = {
    name: 'Antonov An-225 Mriya', category: 'Cargo', field: 'Six-engine strategic airlifter',
    desc: 'The largest aircraft ever built: six turbofans, an 88-metre wingspan, 32 wheels and a hinged nose that swings up to swallow oversize cargo. Majestic and heavy, with a very long take-off roll. Press H to work the cargo door.',
    build: () => buildAn225(an225Livery), scale: 1.2,
    maxSpeed: 235, minFlySpeed: 60,
    pitchAccel: 0.52, rollAccel: 0.66, yawAccel: 0.32,
    camDist: 68, camHeight: 20, cockpitOffset: [0, 5.9, -34.2],
    cargoDoor: true, liveries: AN225_LIVERIES,
  };

  // ================================================================
  // Game state machine: 'menu' | 'playing' | 'paused'
  // ================================================================
  AIRPORTS.forEach(buildAirportV2);

  let gameState = 'menu';
  let selectedPlaneKey = 'cessna';
  let selectedAirportIdx = 0;
  let selectedRunwayIdx = 0;

  let currentPlane = null;   // { group, propGroup, specs }
  let viewMode = 'chase';

  const state = {
    position: new THREE.Vector3(0, 20, 0),
    vel: new THREE.Vector3(),
    velocityScalar: 0,
    throttle: 0,
    pitchRate: 0, rollRate: 0, yawRate: 0,
    flaps: 1, gearDown: true, gearFrac: 1, parking: true, brakeOn: true, onGround: true, assist: true,
  };
  const quat = new THREE.Quaternion();
  const crashedFlag = { crashed: false };

  function spawnPlane(planeKey, airportIdx, runwayIdx) {
    if (typeof skyboundReplayClearHistory === 'function') skyboundReplayClearHistory();
    if (typeof clearMenuHangar === 'function') clearMenuHangar();
    if (menuPreview.group) { scene.remove(menuPreview.group); disposeGroup(menuPreview.group); menuPreview.group = null; menuPreview.update = null; menuPreview.door = null; menuPreview.droop = null; }
    if (currentPlane) { scene.remove(currentPlane.group); disposeGroup(currentPlane.group); }
    const specs = PLANE_TYPES[planeKey];
    const built = specs.build();
    built.group.scale.setScalar(specs.scale);
    built.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(built.group);
    currentPlane = { group: built.group, update: built.update || null, door: built.door || null, sideDoor: built.sideDoor || null, droop: built.droop || null, propGroup: built.propGroup, afterburners: built.afterburners || null, gearGroup: built.gearGroup || null, specs };
    currentPlane.clear = Math.max(1.2, -(built.gearBottom !== undefined ? built.gearBottom : -3.3 / specs.scale) * specs.scale);
    const P = specs.phys;

    const ap = AIRPORTS[airportIdx];
    const t = spawnTransformForAirport(ap, runwayIdx);
    state.position.set(t.x, t.landing ? Math.max(t.ground + currentPlane.clear + 50, (t.landingGround !== undefined ? t.landingGround : t.ground) + (t.approachHeight || 393) + currentPlane.clear) : t.ground + currentPlane.clear, t.z);
    quat.copy(t.quat);
    state.vel.set(0, 0, 0);
    state.velocityScalar = 0;
    state.throttle = t.landing ? 0.45 : 0;
    state.pitchRate = 0; state.rollRate = 0; state.yawRate = 0;
    state.flaps = t.landing ? 2 : P.toFlaps; state.gearDown = true; state.gearFrac = 1;
    if (t.landing) {
      const approachSpeed = Math.max(P.vsLand * 1.32, P.vr * 0.78);
      const glideAngle = 3 * Math.PI / 180;
      state.vel.set(0, -Math.sin(glideAngle) * approachSpeed, -Math.cos(glideAngle) * approachSpeed).applyQuaternion(quat);
      state.velocityScalar = approachSpeed;
    }
    state.parking = !t.landing; state.brakeOn = !t.landing; state.onGround = !t.landing; state.assist = settings.assist;
    crashedFlag.crashed = false;
    flightInfo.stalled = false; flightInfo.overspeed = false; flightInfo.reverse = false;
    if (currentPlane.gearGroup) { currentPlane.gearGroup.scale.y = 1; currentPlane.gearGroup.visible = true; }

    currentPlane.group.position.copy(state.position);
    currentPlane.group.quaternion.copy(quat);

    AIRPORTS.forEach((q) => setGateOccupancy(q, null));
    setGateOccupancy(ap, t.gate ? Math.min(selectedGateIdx, ap.plan.gates.length - 1) : null);
    document.getElementById('plane-name-val').textContent = specs.name;
    document.getElementById('airport-name-val').textContent = ap.name + (t.runway ? ' - RWY ' + t.runway.id : ' - GATE ' + t.gate.name);
  }

  // ================================================================
  // Main menu — 4 steps (aircraft, airport, start position, conditions) over a live
  // 3D preview of the chosen aircraft at the chosen airport.
  // ================================================================
  const menuScreen = document.getElementById('menu-screen');
  const pauseScreen = document.getElementById('pause-screen');
  const hud = document.getElementById('hud');
  const pauseBtn = document.getElementById('pause-btn');

  const settings = { weather: loadPref('weather', 'clear'), assist: loadPref('assist', '1') !== '0' };
  if (!['clear','light','storm','severe'].includes(settings.weather)) settings.weather = 'clear';
  const WEATHER = {
    clear:  { label: 'Clear skies',  desc: 'Calm air, full visibility.', on: false, k: 0 },
    light:  { label: 'Light storm',  desc: 'Mild turbulence, reduced visibility.', on: true, k: 0.3 },
    storm:  { label: 'Storm',        desc: 'Heavy chop, lightning, low visibility.', on: true, k: 0.6 },
    severe: { label: 'Severe storm', desc: 'Violent turbulence. Experts only.', on: true, k: 0.9 },
  };
  function applyWeather() {
    const w = WEATHER[settings.weather];
    stormEnabled = w.on;
    if (w.on) setStormIntensity(w.k);
    updateStormControls();
  }
  applyWeather();

  function runwayEntries(ap) {
    const out = [];
    ap.plan.rwys.forEach((rw, i) => {
      out.push({ rw, rwIdx: i, dir: 'B', label: rw.numberB, dirRot: rw.rot, sign: 1 });
      out.push({ rw, rwIdx: i, dir: 'A', label: rw.numberA, dirRot: rw.rot + Math.PI, sign: -1 });
    });
    return out;
  }

  let menuTab = 'aircraft';
  let menuFilter = 'All';
  let startMode = 'runway';
  let runwayOperation = 'takeoff'; // takeoff or landing approach
  let selectedGateIdx = 0;

  function estimateTakeoff(P) {
    let v = 0, x = 0, t = 0;
    const fl = P.toFlaps, dt = 0.1;
    while (v < P.vr && t < 240) {
      const q = 0.5 * 1.225 * v * v;
      const CL = P.CL0c + FLAP_CL0[fl] * P.dCL0 + 0.02;
      const CD = P.CD0 + P.k * CL * CL + FLAP_CD[fl] * P.dCDflap + P.dCDgear;
      const T = thrustAvail(P, v, 1.225, thrFracOf(P, 1));
      const N = Math.max(0, P.mass * 9.81 - q * P.S * CL);
      v += ((T - q * P.S * CD - 0.015 * N) / P.mass) * dt;
      x += v * dt; t += dt;
    }
    return x + P.vr * 3.2;
  }
  function planeStats(key) {
    const s = PLANE_TYPES[key], P = s.phys, cfg = PLANES_CFG[{ global7500: 'g7500', airbusA320: 'a320', airbusA330: 'a330', boeing787: 'b787', boeing777: 'b777', boeing747: 'b747', airbusA380: 'a380', concorde: 'concorde', concordeMini: 'cmini', learjet75: 'lear', airbusA350: 'a350', citationLatitude: 'citationLatitude', citationLongitude: 'citationLongitude', embraerE175: 'embraerE175', embraerE190: 'embraerE190', embraerE195: 'embraerE195', airbusBelugaXL: 'airbusBelugaXL', boeing747Freighter: 'b747f' }[key]];
    let length = 8.3, span = 11;
    if (cfg) { length = cfg.L; span = cfg.wing.halfSpan * 2 + (cfg.winglet ? 1.5 : 0); }
    if (key === 'f22') { length = 18.9; span = 13.6; }
    if (key === 'f16') { length = 15; span = 9.5; }
    if (key === 'spitfire') { length = 9.1; span = 11.2; }
    if (key === 'antonov225') { length = 84; span = 88.4; }
    if (key === 'concordeMini') { length = +(length * 0.56).toFixed(1); span = +(span * 0.56).toFixed(1); }
    const roll = estimateTakeoff(P);
    return {
      length, span, roll,
      mtow: P.mass / 1000, vmax: P.vmax * 1.944, vr: P.vr * 1.944, vs: P.vsLand * 1.944,
      thrust: P.prop ? Math.round(P.power / 745.7) + ' hp' : Math.round((P.T0 * (P.ab ? 1.5 : 1)) / 1000) + ' kN',
      speedN: Math.min(1, P.vmax / 400), agility: Math.min(1, (s.rollAccel + s.pitchAccel) / 8),
      shortN: Math.max(0, Math.min(1, 1 - roll / 2600)), twr: (P.T0 * (P.ab ? 1.5 : 1)) / (P.mass * 9.81),
    };
  }

  // ---------- 3D preview ----------
  const menuPreview = { group: null, az: 0.8, el: 0.2, zoom: 1, center: new THREE.Vector3(), dist: 60, auto: true, hangar: null, airportFocus: false };
  function groundAt(x, z) {
    const th = terrainHeightAt(x, z);
    return hardZoneFactor(x, z) > 0.98 ? th + 0.6 : th;
  }
  function spawnTransformForAirport(ap, entryIdx) {
    const list = runwayEntries(ap);
    let t;
    if (startMode === 'gate' && ap.plan.gates.length) {
      const g = ap.plan.gates[Math.min(selectedGateIdx, ap.plan.gates.length - 1)];
      const sp = gateSpawnFor(ap, g);
      const x = ap.x + sp.x, z = ap.z + sp.z;
      return { x, z, ground: groundAt(x, z), quat: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), sp.yaw), runway: null, gate: g };
    }
    const en = list[Math.min(entryIdx || 0, list.length - 1)];
    const rw = en.rw;
    // Takeoff starts near the threshold; landing starts airborne on final approach.
    const thresholdAlong = en.sign * (rw.len / 2 - 160);
    const approachDistance = 7500;
    const along = runwayOperation === 'landing' ? en.sign * (rw.len / 2 + approachDistance) : thresholdAlong;
    const p = runwayPoint(rw, 0, along);
    const x = ap.x + p.x, z = ap.z + p.z;
    const threshold = runwayPoint(rw, 0, en.sign * (rw.len / 2));
    const landingGround = groundAt(ap.x + threshold.x, ap.z + threshold.z);
    const approachHeight = Math.tan(3 * Math.PI / 180) * approachDistance;
    return { x, z, ground: groundAt(x, z), landingGround, approachHeight, quat: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), en.dirRot), runway: Object.assign({}, rw, { id: en.label }), gate: null, landing: runwayOperation === 'landing' };
  }

  // ---------- procedural 3D hangar preview environment ----------
  function clearMenuHangar() {
    if (!menuPreview.hangar) return;
    scene.remove(menuPreview.hangar);
    disposeGroup(menuPreview.hangar);
    menuPreview.hangar = null;
  }
  function buildMenuHangar(ap, t, specs, clearHeight) {
    clearMenuHangar();
    if (menuTab !== 'aircraft') return;
    const stats = planeStats(selectedPlaneKey);
    const scale = specs.scale || 1;
    const aircraftWidth = Math.max(8, stats.span * scale);
    const aircraftLength = Math.max(8, stats.length * scale);
    const width = Math.max(38, aircraftWidth * 1.62);
    const depth = Math.max(44, aircraftLength * 1.82);
    const height = Math.max(13, Math.min(40, aircraftWidth * 0.48));
    const g = new THREE.Group();
    const concrete = new THREE.MeshStandardMaterial({ color: 0x263844, roughness: 0.83, metalness: 0.12 });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x243746, roughness: 0.66, metalness: 0.24, side: THREE.DoubleSide });
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x78b8cb, roughness: 0.36, metalness: 0.48, emissive: 0x0c2936, emissiveIntensity: 0.55 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0xd3b56f, roughness: 0.5, metalness: 0.18, emissive: 0x433115, emissiveIntensity: 0.15 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), concrete);
    floor.rotation.x = -Math.PI / 2; floor.position.y = 0.08; floor.receiveShadow = true; g.add(floor);
    const box = (w,h,d,x,y,z,mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat); m.position.set(x,y,z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
    // Side walls are framed in large open bays so the selected aircraft remains clearly visible.
    box(0.9,height,depth,width/2,height/2,0,wallMat);
    box(0.9,height,depth,-width/2,height/2,0,wallMat);
    box(width,height,0.8,0,height/2,depth/2,wallMat);
    const frontZ = -depth/2 + 0.5;
    for (const side of [-1,1]) {
      for (let i=0;i<4;i++) {
        const z = -depth/2 + (i+0.5)*(depth/4);
        box(0.7,height,0.7,side*(width/2-0.5),height/2,z,ribMat);
      }
      box(0.18,0.18,depth,side*(width/2-1.8),height-0.6,0,ribMat);
    }
    // Open-grid roof trusses and ceiling light strips; no solid roof panel blocks the orbit camera.
    for (let i=0;i<5;i++) {
      const z = -depth/2 + 2 + i*(depth-4)/4;
      box(width,0.28,0.34,0,height-0.45,z,ribMat);
      box(0.18,0.18,depth-3,0,height-0.9,0,accentMat);
    }
    // Centerline and service boundaries make the hangar read like a working maintenance bay.
    box(0.22,0.025,depth-3,0,0.11,0,accentMat);
    for (const side of [-1,1]) box(0.14,0.024,depth-2,side*(width/2-2.5),0.11,0,accentMat);
    for (let i=0;i<8;i++) {
      const z = -depth/2 + 3.2 + i*((depth-6.4)/7);
      box(2.4,0.025,0.12,0,0.12,z,accentMat);
    }
    g.position.set(t.x, t.ground + 0.01, t.z);
    g.quaternion.copy(t.quat);
    scene.add(g);
    menuPreview.hangar = g;
  }

  function refreshMenuPreview() {
    if (menuPreview.group) { scene.remove(menuPreview.group); disposeGroup(menuPreview.group); menuPreview.group = null; menuPreview.update = null; menuPreview.door = null; menuPreview.droop = null; }
    if (currentPlane && currentPlane.group) { scene.remove(currentPlane.group); }
    const specs = PLANE_TYPES[selectedPlaneKey];
    const built = specs.build();
    built.group.scale.setScalar(specs.scale);
    const clear = Math.max(1.2, -(built.gearBottom !== undefined ? built.gearBottom : -3.3 / specs.scale) * specs.scale);
    const ap = AIRPORTS[selectedAirportIdx];
    const t = spawnTransformForAirport(ap, selectedRunwayIdx);
    const previewT = Object.assign({}, t);
    if (menuTab === 'aircraft') {
      const lateral = new THREE.Vector3(1, 0, 0).applyQuaternion(t.quat);
      previewT.x = t.x + lateral.x * 1450; previewT.z = t.z + lateral.z * 1450;
      previewT.ground = groundAt(previewT.x, previewT.z);
      previewT.landing = false; previewT.landingGround = undefined; previewT.approachHeight = undefined; previewT.gate = null;
    }
    const previewY = previewT.landing ? Math.max(previewT.ground + clear + 50, (previewT.landingGround !== undefined ? previewT.landingGround : previewT.ground) + (previewT.approachHeight || 393) + clear) : previewT.ground + clear;
    built.group.position.set(previewT.x, previewY, previewT.z);
    built.group.quaternion.copy(t.quat);
    built.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    built.group.visible = menuTab !== 'airport';
    scene.add(built.group);
    menuPreview.group = built.group; menuPreview.update = built.update || null; menuPreview.door = built.door || null; menuPreview.droop = built.droop || null;
    if (menuTab === 'airport') {
      clearMenuHangar();
      if (menuPreview.airportFocus) {
        // Selecting an airport smoothly changes the world overview into a closer 3D airport preview.
        const maxRunway = Math.max(...ap.plan.rwys.map(r => r.len));
        menuPreview.center.set(ap.x, groundAt(ap.x, ap.z) + 14, ap.z);
        menuPreview.dist = Math.max(220, maxRunway * 0.28);
        menuPreview.el = 0.84;
      } else {
        // The unselected airport stage presents all playable airports together in the 3D world overview.
        const extents = AIRPORTS.map(q => ({
          minX: q.x - (q.plan.extent || 0), maxX: q.x + (q.plan.extent || 0),
          minZ: q.z - (q.plan.extent || 0), maxZ: q.z + (q.plan.extent || 0)
        }));
        const minX = Math.min(...extents.map(e => e.minX)), maxX = Math.max(...extents.map(e => e.maxX));
        const minZ = Math.min(...extents.map(e => e.minZ)), maxZ = Math.max(...extents.map(e => e.maxZ));
        const span = Math.max(maxX - minX, maxZ - minZ);
        const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
        menuPreview.center.set(cx, groundAt(cx, cz) + Math.max(450, span * 0.11), cz);
        menuPreview.dist = Math.max(18000, span * 1.45);
        menuPreview.el = 0.72;
      }
    } else {
      menuPreview.center.set(previewT.x, previewY - clear * 0.1, previewT.z);
      const previewStats = planeStats(selectedPlaneKey);
      menuPreview.dist = Math.max(22, Math.max(previewStats.length, previewStats.span) * specs.scale * 1.25 + 10);
      if (!window.__cvHangarCameraInitialized) { menuPreview.el = 0.2; window.__cvHangarCameraInitialized = true; }
      cvBuildPremiumHangar(ap, previewT, specs, clear);
    }
    AIRPORTS.forEach((q) => setGateOccupancy(q, null));
    setGateOccupancy(ap, t.gate ? Math.min(selectedGateIdx, ap.plan.gates.length - 1) : null);
    const lightT = menuTab === 'aircraft' ? previewT : t;
    sun.position.set(lightT.x + 500, lightT.ground + 800, lightT.z + 300);
    sun.target.position.set(lightT.x, lightT.ground, lightT.z);
  }

  function updateMenuCamera(dt) {
    if (menuPreview.auto) menuPreview.az += dt * 0.12;
    const d = menuPreview.dist * menuPreview.zoom;
    const c = menuPreview.center;
    camera.position.set(c.x + Math.cos(menuPreview.az) * Math.cos(menuPreview.el) * d, c.y + Math.sin(menuPreview.el) * d + 2, c.z + Math.sin(menuPreview.az) * Math.cos(menuPreview.el) * d);
    camera.up.set(0, 1, 0);
    camera.lookAt(c.x, c.y + 1.5, c.z);
  }
  {
    let drag = false, lx = 0, ly = 0;
    renderer.domElement.addEventListener('mousedown', (e) => { if (gameState === 'menu' && e.button === 0) { drag = true; lx = e.clientX; ly = e.clientY; menuPreview.auto = false; } });
    window.addEventListener('mouseup', () => { drag = false; });
    window.addEventListener('mousemove', (e) => {
      if (!drag || gameState !== 'menu') return;
      menuPreview.az -= (e.clientX - lx) * 0.006;
      menuPreview.el = THREE.MathUtils.clamp(menuPreview.el + (e.clientY - ly) * 0.004, -0.05, 1.2);
      lx = e.clientX; ly = e.clientY;
    });
    renderer.domElement.addEventListener('wheel', (e) => {
      if (gameState !== 'menu') return;
      menuPreview.zoom = THREE.MathUtils.clamp(menuPreview.zoom + e.deltaY * 0.001, 0.4, 3);
      e.preventDefault();
    }, { passive: false });
    renderer.domElement.addEventListener('dblclick', () => { if (gameState === 'menu') menuPreview.auto = !menuPreview.auto; });
  }

  // ---------- airport schematic ----------
  function drawSchematic(canvas, ap, opts) {
    opts = opts || {};
    const plan = ap.plan;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = canvas.clientWidth || 360, ch = canvas.clientHeight || 300;
    canvas.width = cw * dpr; canvas.height = ch * dpr;
    const x = canvas.getContext('2d');
    x.scale(dpr, dpr);
    x.fillStyle = '#0a1512'; x.fillRect(0, 0, cw, ch);
    let minU = 1e9, maxU = -1e9, minV = 1e9, maxV = -1e9;
    const grow = (u, v, r) => { minU = Math.min(minU, u - r); maxU = Math.max(maxU, u + r); minV = Math.min(minV, v - r); maxV = Math.max(maxV, v + r); };
    plan.rwys.forEach((r) => { if (r.rotOff === 0) { grow(r.u, r.v - r.len / 2, 40); grow(r.u, r.v + r.len / 2, 40); } else { grow(r.u - r.len / 2, r.v, 40); grow(r.u + r.len / 2, r.v, 40); } });
    plan.edges.forEach((e) => { grow(e.a[0], e.a[1], 10); grow(e.b[0], e.b[1], 10); });
    plan.pads.forEach((p) => grow(p.u, p.v, Math.max(p.wu, p.wv) / 2));
    plan.blds.forEach((b) => grow(b.u, b.v, 30));
    const pad = 16;
    const s = Math.min((cw - pad * 2) / (maxU - minU), (ch - pad * 2) / (maxV - minV));
    const ox = cw / 2 - ((minU + maxU) / 2) * s, oy = ch / 2 + ((minV + maxV) / 2) * s;
    const X = (u) => ox + u * s, Y = (v) => oy - v * s;
    canvas._tf = { s, ox, oy };
    plan.pads.forEach((p) => { x.fillStyle = p.kind === 'apron' ? '#37433f' : '#27302d'; x.fillRect(X(p.u - p.wu / 2), Y(p.v + p.wv / 2), p.wu * s, p.wv * s); });
    plan.piers.forEach((p) => { x.fillStyle = '#6f95ab'; x.fillRect(X(p.u - p.w / 2), Y(p.v1), p.w * s, (p.v1 - p.v0) * s); });
    plan.blds.forEach((b) => {
      if (b.kind === 'tower') { x.fillStyle = '#e0cf8a'; x.beginPath(); x.arc(X(b.u), Y(b.v), 3, 0, 7); x.fill(); return; }
      if (b.kind === 'fuel') return;
      x.fillStyle = b.kind === 'terminal' ? '#8fb4c8' : (b.kind === 'hangar' || b.kind === 'cargo' ? '#58646a' : '#47524f');
      x.fillRect(X(b.u - b.wu / 2), Y(b.v + b.wv / 2), b.wu * s, b.wv * s);
    });
    x.lineCap = 'round';
    plan.edges.forEach((e) => { x.strokeStyle = '#3b4b46'; x.lineWidth = Math.max(2, e.w * s * 0.9); x.beginPath(); x.moveTo(X(e.a[0]), Y(e.a[1])); x.lineTo(X(e.b[0]), Y(e.b[1])); x.stroke(); });
    plan.edges.forEach((e) => { x.strokeStyle = '#d6b94a'; x.lineWidth = 0.8; x.beginPath(); x.moveTo(X(e.a[0]), Y(e.a[1])); x.lineTo(X(e.b[0]), Y(e.b[1])); x.stroke(); });
    plan.rwys.forEach((r, i) => {
      const a = r.rotOff === 0 ? [r.u, r.v - r.len / 2] : [r.u - r.len / 2, r.v];
      const b = r.rotOff === 0 ? [r.u, r.v + r.len / 2] : [r.u + r.len / 2, r.v];
      x.lineCap = 'butt';
      x.strokeStyle = (opts.runwayIdx === i) ? '#7CFC9A' : '#eef0ea';
      x.lineWidth = Math.max(3, r.wid * s * 1.3);
      x.beginPath(); x.moveTo(X(a[0]), Y(a[1])); x.lineTo(X(b[0]), Y(b[1])); x.stroke();
      x.strokeStyle = '#222'; x.lineWidth = 1; x.setLineDash([5, 5]);
      x.beginPath(); x.moveTo(X(a[0]), Y(a[1])); x.lineTo(X(b[0]), Y(b[1])); x.stroke(); x.setLineDash([]);
      x.fillStyle = '#b9f5cf'; x.font = '10px system-ui'; x.textAlign = 'center';
      if (r.rotOff === 0) { x.fillText(r.numberB, X(b[0]), Y(b[1]) - 6); x.fillText(r.numberA, X(a[0]), Y(a[1]) + 14); }
      else { x.textAlign = 'left'; x.fillText(r.numberA, X(a[0]) - 22, Y(a[1]) + 4); x.textAlign = 'right'; x.fillText(r.numberB, X(b[0]) + 22, Y(b[1]) + 4); }
    });
    canvas._gates = plan.gates.map((g, i) => ({ i, px: X(g.u), py: Y(g.v) }));
    plan.gates.forEach((g, i) => {
      const sel = opts.gateIdx === i;
      x.fillStyle = sel ? '#ffcf5a' : '#5be39a';
      x.beginPath(); x.arc(X(g.u), Y(g.v), sel ? 5 : 2.2, 0, 7); x.fill();
      if (sel) { x.strokeStyle = '#ffcf5a'; x.lineWidth = 1.5; x.beginPath(); x.arc(X(g.u), Y(g.v), 9, 0, 7); x.stroke(); x.fillStyle = '#ffcf5a'; x.font = 'bold 11px system-ui'; x.textAlign = 'left'; x.fillText(g.name, X(g.u) + 12, Y(g.v) - 8); }
    });
  }

  // ---------- rendering of panels ----------
  const $ = (id) => document.getElementById(id);
  const bar = (label, v) => `<div class="mm-bar"><span>${label}</span><i><b style="width:${Math.round(v * 100)}%"></b></i></div>`;
  const kt = (n) => Math.round(n);
  const catList = ['All', 'Personal', 'Private', 'Military', 'Commercial', 'Cargo'];

  function renderLeft() {
    const el = $('mm-left');
    const ap = AIRPORTS[selectedAirportIdx];
    if (menuTab === 'aircraft') {
      const keys2 = Object.keys(PLANE_TYPES).filter((k) => menuFilter === 'All' || PLANE_TYPES[k].category === menuFilter);
      el.innerHTML = `<h3>Choose your aircraft</h3>
        <div class="mm-chips">${catList.map((c) => `<button class="${c === menuFilter ? 'on' : ''}" data-f="${c}">${c}</button>`).join('')}</div>
        <div class="mm-list">${keys2.map((k) => { const s = PLANE_TYPES[k]; const st = planeStats(k);
          return `<button class="mm-item ${k === selectedPlaneKey ? 'sel' : ''}" data-plane="${k}"><div class="t">${s.name}</div><div class="g">${s.category} · ${s.field}</div><div class="m"><span>${kt(st.vmax)} kt</span><span>${Math.round(st.roll)} m takeoff</span></div></button>`; }).join('')}</div>`;
      el.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { menuFilter = b.dataset.f; renderLeft(); }));
      el.querySelectorAll('[data-plane]').forEach((b) => b.addEventListener('click', () => { selectedPlaneKey = b.dataset.plane; renderMenu(); refreshMenuPreview(); }));
    } else if (menuTab === 'airport') {
      el.innerHTML = `<h3>Choose an airport</h3><p class="mm-note">WORLD OVERVIEW · Select an airport to zoom into its 3D preview.</p><button id="mm-world-overview" class="mm-act mm-world-overview">⌖ SHOW ENTIRE WORLD</button><div class="mm-list">${AIRPORTS.map((a, i) => {
        const gl = a.plan.gates.length, lg = Math.max(...a.plan.rwys.map((r) => r.len));
        return `<button class="mm-item ${i === selectedAirportIdx ? 'sel' : ''}" data-ap="${i}"><div class="t">${a.name} <em>${a.field}</em></div><div class="g">${a.plan.label}</div><div class="m"><span>${a.plan.rwys.length} rwy</span><span>${lg} m</span><span>${gl} gates</span></div></button>`; }).join('')}</div>`;
      const worldOverviewButton = el.querySelector('#mm-world-overview');
      if (worldOverviewButton) worldOverviewButton.addEventListener('click', () => { menuPreview.airportFocus = false; menuPreview.auto = true; menuPreview.zoom = 1; refreshMenuPreview(); });
      el.querySelectorAll('[data-ap]').forEach((b) => b.addEventListener('click', () => { selectedAirportIdx = Number(b.dataset.ap); selectedRunwayIdx = 0; selectedGateIdx = 0; menuPreview.airportFocus = true; menuPreview.zoom = 1; cvAirportMapZoom = 1.65; renderMenu(); refreshMenuPreview(); }));
    } else if (menuTab === 'start') {
      const list = runwayEntries(ap);
      el.innerHTML = `<h3>Start position</h3>
        <div class="mm-seg"><button class="${startMode === 'runway' ? 'on' : ''}" data-mode="runway">Runway</button><button class="${startMode === 'gate' ? 'on' : ''}" data-mode="gate">Terminal gate</button></div>
        ${startMode === 'runway' ? `<p class="mm-note">Choose a takeoff or landing approach, then select either end of the runway.</p>
        <div class="mm-seg"><button class="${runwayOperation === 'takeoff' ? 'on' : ''}" data-operation="takeoff">✈ Take off</button><button class="${runwayOperation === 'landing' ? 'on' : ''}" data-operation="landing">↓ Land</button></div>
        <div class="mm-list">${list.map((en, i) => `<button class="mm-item ${i === selectedRunwayIdx ? 'sel' : ''}" data-rw="${i}"><div class="t">Runway ${en.label}</div><div class="g">Heading ${pad2(Math.round((((-en.dirRot * 180 / Math.PI) % 360) + 360) % 360) / 1)}° · ${en.rw.len} m × ${en.rw.wid} m</div></button>`).join('')}</div>`
        : `<p class="mm-note">Start at a stand facing the taxiway — taxi to the runway yourself. Click a gate here or on the map.</p>
        <div class="mm-gates">${ap.plan.gates.map((g, i) => `<button class="${i === selectedGateIdx ? 'on' : ''}" data-gate="${i}">${g.name}</button>`).join('')}</div>`}`;
      el.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { startMode = b.dataset.mode; renderMenu(); refreshMenuPreview(); }));
      el.querySelectorAll('[data-operation]').forEach((b) => b.addEventListener('click', () => { runwayOperation = b.dataset.operation; renderMenu(); refreshMenuPreview(); }));
      el.querySelectorAll('[data-rw]').forEach((b) => b.addEventListener('click', () => { selectedRunwayIdx = Number(b.dataset.rw); renderMenu(); refreshMenuPreview(); }));
      el.querySelectorAll('[data-gate]').forEach((b) => b.addEventListener('click', () => { selectedGateIdx = Number(b.dataset.gate); renderMenu(); refreshMenuPreview(); }));
    } else {
      el.innerHTML = `<h3>Graphics</h3>${gfxPanelHTML()}<h3 style="margin-top:20px">Conditions</h3><p class="mm-note">Weather</p>
        <div class="mm-list">${Object.keys(WEATHER).map((k) => `<button class="mm-item ${k === settings.weather ? 'sel' : ''}" data-wx="${k}"><div class="t">${WEATHER[k].label}</div><div class="g">${WEATHER[k].desc}</div></button>`).join('')}</div>
        <p class="mm-note" style="margin-top:16px">Flight model</p>
        <div class="mm-seg"><button class="${settings.assist ? 'on' : ''}" data-as="1">Assisted</button><button class="${!settings.assist ? 'on' : ''}" data-as="0">Realistic</button></div>
        <p class="mm-note">${settings.assist ? 'Holds level flight, auto-coordinates turns and softens stalls.' : 'No trim, no wing levelling. You fly the airplane.'}</p>`;
      el.querySelectorAll('[data-wx]').forEach((b) => b.addEventListener('click', () => { settings.weather = b.dataset.wx; savePref('weather', settings.weather); applyWeather(); renderMenu(); }));
      el.querySelectorAll('[data-as]').forEach((b) => b.addEventListener('click', () => { settings.assist = b.dataset.as === '1'; savePref('assist', settings.assist ? '1' : '0'); state.assist = settings.assist; renderMenu(); }));
      wireGfx(el);
    }
  }


  let cvAirportMapZoom=1;
  function cvDrawAirportSelectionMap(canvas){
    if(!canvas||!canvas.isConnected)return;
    const w=Math.max(1,canvas.clientWidth||420),h=Math.max(1,canvas.clientHeight||300),dpr=Math.min(window.devicePixelRatio||1,2);
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    const grd=ctx.createLinearGradient(0,0,w,h);grd.addColorStop(0,'#0c3a50');grd.addColorStop(1,'#071d30');ctx.fillStyle=grd;ctx.fillRect(0,0,w,h);
    const ap=AIRPORTS[selectedAirportIdx]||AIRPORTS[0],cx=cvAirportMapZoom>1?ap.x:0,cz=cvAirportMapZoom>1?ap.z:0;
    const scale=Math.min((w-20)/TERRAIN_SIZE,(h-20)/TERRAIN_SIZE)*cvAirportMapZoom;
    try{if(!minimapTerrainImg)minimapTerrainImg=buildMinimapTerrain();ctx.drawImage(minimapTerrainImg,w/2+(-TERRAIN_SIZE/2-cx)*scale,h/2+(-TERRAIN_SIZE/2-cz)*scale,TERRAIN_SIZE*scale,TERRAIN_SIZE*scale);}
    catch(_){ctx.strokeStyle='#6fbed326';for(let x=12;x<w;x+=28){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();}for(let y=12;y<h;y+=28){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();}}
    if (cvAirportSatelliteMode && cvSatelliteCanvas) { ctx.save(); ctx.globalCompositeOperation='soft-light'; ctx.globalAlpha=0.30; ctx.drawImage(cvSatelliteCanvas,w/2+(-TERRAIN_SIZE/2-cx)*scale,h/2+(-TERRAIN_SIZE/2-cz)*scale,TERRAIN_SIZE*scale,TERRAIN_SIZE*scale); ctx.restore(); }
    canvas._airportPoints=[];
    AIRPORTS.forEach(function(a,i){const x=w/2+(a.x-cx)*scale,y=h/2+(a.z-cz)*scale;if(x< -22||x>w+22||y< -22||y>h+22)return;
      const sel=i===selectedAirportIdx;canvas._airportPoints.push({index:i,x:x,y:y});ctx.beginPath();ctx.arc(x,y,sel?8:3.5,0,Math.PI*2);ctx.fillStyle=sel?'#f4cf89':'#a2e8f3';ctx.fill();ctx.strokeStyle='#092336';ctx.lineWidth=1.2;ctx.stroke();
      ctx.font=(sel?'800 10px':'700 9px')+' ui-monospace,monospace';ctx.textAlign=x>w*.72?'right':'left';ctx.textBaseline='bottom';ctx.fillStyle='#e2f5fa';ctx.fillText(a.field||a.name,x+(x>w*.72?-6:6),y-4);});
    ctx.fillStyle='#041421cc';ctx.fillRect(8,8,118,22);ctx.fillStyle='#bfebf4';ctx.font='800 9px ui-monospace,monospace';ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText(cvAirportMapZoom<=1?'WORLD OVERVIEW':'AIRPORT AREA '+cvAirportMapZoom.toFixed(1)+'×',15,19);
  }
  function cvBindAirportSelectionMap(){
    const canvas=$('mm-world-map');if(!canvas)return;const draw=function(){cvDrawAirportSelectionMap(canvas);};requestAnimationFrame(draw);
    canvas.addEventListener('click',function(e){const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;let best=null,bd=24;
      (canvas._airportPoints||[]).forEach(function(p){const d=Math.hypot(p.x-x,p.y-y);if(d<bd){bd=d;best=p;}});if(!best)return;
      selectedAirportIdx=best.index;selectedRunwayIdx=0;selectedGateIdx=0;menuPreview.airportFocus=true;menuPreview.zoom=1;cvAirportMapZoom=1.65;renderMenu();refreshMenuPreview();cvUpdateWizardUI();});
    [['mm-world-zoom-in',1.6],['mm-world-zoom-out',1/1.6]].forEach(function(p){const b=$(p[0]);if(b)b.addEventListener('click',function(){cvAirportMapZoom=THREE.MathUtils.clamp(cvAirportMapZoom*p[1],1,8);draw();});});
    const fit=$('mm-world-fit');if(fit)fit.addEventListener('click',function(){cvAirportMapZoom=1;draw();});
    const sat=$('mm-world-satellite');if(sat)sat.addEventListener('click',function(){cvAirportSatelliteMode=!cvAirportSatelliteMode;sat.textContent=cvAirportSatelliteMode?'SATELLITE ON':'SATELLITE OFF';draw();});
    if(window.ResizeObserver){const ro=new ResizeObserver(draw);ro.observe(canvas);canvas._worldMapResizeObserver=ro;}
  }

  function renderRight() {
    const previousWorldCanvas = $('mm-world-map');
    if (previousWorldCanvas && previousWorldCanvas._worldMapResizeObserver) previousWorldCanvas._worldMapResizeObserver.disconnect();
    const el = $('mm-right');
    const ap = AIRPORTS[selectedAirportIdx];
    const sp = PLANE_TYPES[selectedPlaneKey];
    const st = planeStats(selectedPlaneKey);
    if (menuTab === 'airport') {
      el.innerHTML = '<div class="mm-cat">WORLD NAVIGATION</div><h2>Select a destination</h2><p class="mm-desc">Tap any airport marker, or choose a field from the list.</p><div class="mm-worldmap-card"><div class="mm-worldmap-head"><span>CAELVYR WORLD GRID</span><span>' + AIRPORTS.length + ' AIRPORTS</span></div><canvas id="mm-world-map" class="mm-world-map" aria-label="Selectable world map of airports"></canvas><div class="mm-map-actions"><button id="mm-world-zoom-out" type="button">− ZOOM OUT</button><button id="mm-world-zoom-in" type="button">＋ ZOOM IN</button><button id="mm-world-fit" type="button">FIT WORLD</button><button id="mm-world-satellite" type="button">SATELLITE ON</button></div><div class="mm-worldmap-selected">SELECTED FIELD · <b>' + ap.field + '</b> — ' + ap.name + '</div><p class="mm-worldmap-help">Select an airport on the map or from the list. Fit World restores the overview.</p></div>';
      cvBindAirportSelectionMap(); return;
    }
    if (menuTab === 'aircraft') {
      el.innerHTML = `<div class="mm-cat">${sp.category.toUpperCase()}</div><h2>${sp.name}</h2><p class="mm-desc">${sp.desc}</p>
        <div class="mm-grid">
          <div><b>${kt(st.vmax)}</b><span>max kt</span></div><div><b>${kt(st.vr)}</b><span>rotate kt</span></div>
          <div><b>${kt(st.vs)}</b><span>stall kt</span></div><div><b>${Math.round(st.roll)}</b><span>takeoff m</span></div>
          <div><b>${st.mtow.toFixed(st.mtow < 10 ? 1 : 0)}</b><span>weight t</span></div><div><b>${st.thrust}</b><span>thrust</span></div>
          <div><b>${st.length.toFixed(1)}</b><span>length m</span></div><div><b>${st.span.toFixed(1)}</b><span>span m</span></div>
        </div>
        ${bar('Speed', st.speedN)}${bar('Agility', st.agility)}${bar('Short field', st.shortN)}${bar('Power / weight', Math.min(1, st.twr / 1.1))}
        ${sp.liveries ? `<p class="mm-note" style="margin-top:14px">Livery</p><div class="mm-seg an-lv">${sp.liveries.map((l) => `<button data-lv="${l.key}" class="${l.key === planeLiveries[selectedPlaneKey] ? 'on' : ''}">${l.label}</button>`).join('')}</div>` : ''}
                ${sp.droopNose ? `<button class="mm-act" id="mm-nose">DROOP NOSE → 5°</button><p class="mm-note">In flight: press <b>N</b> (or the NOSE button on touch screens) to cycle UP → 5° → 12.5°. The nose can only be lowered below 250 kt.</p>` : ''}

        ${sp.cargoDoor ? `<button class="mm-act" id="mm-cargo">OPEN CARGO DOOR</button><p class="mm-note">In flight: press <b>H</b> (or the CARGO button on touch screens) with the aircraft stopped.</p>` : ''}`;
      el.querySelectorAll('[data-lv]').forEach((b) => b.addEventListener('click', () => { setLivery(selectedPlaneKey, b.dataset.lv); renderMenu(); refreshMenuPreview(); }));
      const nb = el.querySelector('#mm-nose'); if (nb) nb.addEventListener('click', () => { toggleDroop(); updateNoseBtn(); });
      const cb = el.querySelector('#mm-cargo');
      if (cb) cb.addEventListener('click', () => { toggleCargoDoor(); updateCargoBtn(); });
    } else if (menuTab !== 'conditions') {
      const entries = runwayEntries(ap);
      el.innerHTML = `<div class="mm-cat">${ap.plan.label.toUpperCase()}</div><h2>${ap.name}</h2><p class="mm-desc">${ap.field} · ${ap.plan.rwys.length} runway${ap.plan.rwys.length > 1 ? 's' : ''} · ${ap.plan.gates.length} gates</p>
        <canvas id="mm-map" class="mm-map"></canvas><div id="mm-check"></div>`;
      const cv = $('mm-map');
      const rwIdx = startMode === 'runway' ? (entries[Math.min(selectedRunwayIdx, entries.length - 1)].rwIdx) : -1;
      drawSchematic(cv, ap, { runwayIdx: rwIdx, gateIdx: startMode === 'gate' ? selectedGateIdx : -1 });
      cv.addEventListener('click', (e) => {
        if (menuTab !== 'start' || startMode !== 'gate') return;
        const r = cv.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top;
        let best = -1, bd = 20;
        (cv._gates || []).forEach((g) => { const d = Math.hypot(g.px - mx, g.py - my); if (d < bd) { bd = d; best = g.i; } });
        if (best >= 0) { selectedGateIdx = best; renderMenu(); refreshMenuPreview(); }
      });
      const need = Math.round(st.roll), have = Math.max(...ap.plan.rwys.map((r) => r.len));
      const ok = need < have * 0.9;
      $('mm-check').innerHTML = `<div class="mm-check ${ok ? 'ok' : 'bad'}">${ok ? '✓' : '⚠'} ${sp.name}: takeoff ≈ ${need} m · longest runway ${have} m${ok ? '' : ' — this airport is too short for it'}</div>`;
    } else {
      el.innerHTML = `<div class="mm-cat">CONTROLS</div><h2>Quick reference</h2>
        <div class="mm-keys"><div><kbd>Shift</kbd><kbd>Ctrl</kbd> throttle</div><div><kbd>W</kbd><kbd>S</kbd> pitch</div><div><kbd>A</kbd><kbd>D</kbd> roll</div><div><kbd>Q</kbd><kbd>E</kbd> yaw / steer</div>
        <div><kbd>B</kbd> / <kbd>Space</kbd> wheel brakes</div><div><kbd>X</kbd> parking brake</div><div><kbd>Z</kbd> reverse thrust</div><div><kbd>F</kbd><kbd>V</kbd> flaps down / up</div>
        <div><kbd>G</kbd> landing gear</div><div><kbd>C</kbd> external camera</div><div><kbd>R</kbd> reset</div><div><kbd>Esc</kbd> pause</div>${PLANE_TYPES[selectedPlaneKey].cargoDoor ? '<div><kbd>H</kbd> cargo door</div>' : ''}${PLANE_TYPES[selectedPlaneKey].droopNose ? '<div><kbd>N</kbd> droop nose</div>' : ''}</div>
        <p class="mm-note">Takeoff: release the parking brake with throttle, hold full power, rotate at the V<sub>R</sub> shown on your HUD. After landing, hold <kbd>B</kbd> and use <kbd>Z</kbd> to stop.</p>`;
    }
  }

  function renderSummary() {
    const ap = AIRPORTS[selectedAirportIdx];
    const sp = PLANE_TYPES[selectedPlaneKey];
    const t = spawnTransformForAirport(ap, selectedRunwayIdx);
    const where = t.gate ? 'Gate ' + t.gate.name : (runwayOperation === 'landing' ? 'Landing · RWY ' : 'Takeoff · RWY ') + t.runway.id;
    $('mm-summary').innerHTML = `<div><span>AIRCRAFT</span><b>${sp.name}</b></div><div><span>AIRPORT</span><b>${ap.field}</b></div><div><span>START</span><b>${where}</b></div><div><span>WEATHER</span><b>${WEATHER[settings.weather].label}</b></div>`;
  }

  function renderMenu() {
    document.querySelectorAll('#mm-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === menuTab));
    renderLeft(); renderRight(); renderSummary();
  }
  document.querySelectorAll('#mm-tabs button').forEach((b) => b.addEventListener('click', () => { menuTab = b.dataset.tab; if (menuTab === 'airport') menuPreview.airportFocus = false; renderMenu(); refreshMenuPreview(); cvUpdateWizardUI(); }));

  function enterMenu() {
    if (skyboundReplay.active) skyboundReplayExit();
    document.body.classList.remove('skybound-replay-open', 'skybound-replay-flight');
    gameState = 'menu';
    document.body.classList.remove('skybound-flight-running', 'skybound-map-open');
    menuScreen.classList.remove('hidden');
    pauseScreen.classList.add('hidden');
    hud.style.display = 'none';
    pauseBtn.style.display = 'none';
    if (typeof skyboundControllerLauncher !== 'undefined') skyboundControllerLauncher.style.display = 'none';
    menuPreview.auto = true;
    renderMenu();
    refreshMenuPreview();
  }


  function beginFlight(planeKey, airportIdx, runwayIdx) {
    spawnPlane(planeKey, airportIdx, runwayIdx);
    gameState = 'playing';
    document.body.classList.add('skybound-flight-running');
    menuScreen.classList.add('hidden');
    pauseScreen.classList.add('hidden');
    hud.style.display = 'block';
    pauseBtn.style.display = 'flex';
    if (typeof skyboundControllerLauncher !== 'undefined') skyboundControllerLauncher.style.display = 'block';
    document.body.classList.remove('cv-title-locked');
    document.getElementById('cv-flight-loading').classList.add('hidden');
    flashMessage(startMode === 'gate' ? 'AT THE GATE — TAXI TO THE RUNWAY' : runwayOperation === 'landing' ? 'LANDING APPROACH — ALIGN WITH THE RUNWAY' : 'PARKING BRAKE ON — THROTTLE UP TO ROLL');
  }

  // The guided wizard's Next/Start action is bound after the settings hub is initialized.

  function togglePause(forceState) {
    if (gameState === 'menu') return;
    const wantPause = forceState !== undefined ? forceState : gameState !== 'paused';
    if (wantPause) {
      gameState = 'paused';
      pauseScreen.classList.remove('hidden');
    } else {
      gameState = 'playing';
      pauseScreen.classList.add('hidden');
    }
  }
  pauseBtn.addEventListener('click', () => togglePause());
  document.getElementById('resume-btn').addEventListener('click', () => togglePause(false));
  document.getElementById('restart-btn').addEventListener('click', () => {
    spawnPlane(selectedPlaneKey, selectedAirportIdx, selectedRunwayIdx);
    togglePause(false);
    flashMessage(startMode === 'gate' ? 'AT THE GATE — TAXI TO THE RUNWAY' : runwayOperation === 'landing' ? 'LANDING APPROACH — ALIGN WITH THE RUNWAY' : 'PARKING BRAKE ON — THROTTLE UP TO ROLL');
  });
  document.getElementById('menu-btn').addEventListener('click', () => enterMenu());

  // ================================================================
  // Input
  // ================================================================
  const keys = {};
  const touchIn = { pitch: 0, roll: 0, yaw: 0, brake: false, reverse: false };   // virtual controls (see touch UI below)
  const stormSlider = document.getElementById('storm-slider');
  const stormToggle = document.getElementById('storm-toggle');
  if (stormSlider) {
    stormSlider.addEventListener('input', () => setStormIntensity(Number(stormSlider.value) / 100));
  }
  if (stormToggle) {
    stormToggle.addEventListener('click', () => {
      stormEnabled = !stormEnabled;
      updateStormControls();
    });
  }
  updateStormControls();
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (skyboundReplay.active) {
      if (e.code === 'Escape') skyboundReplayExit();
      else if (e.code === 'Space') skyboundReplayTogglePlay();
      else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') { skyboundReplay.cursor = THREE.MathUtils.clamp(skyboundReplay.cursor + (e.code === 'ArrowLeft' ? -1000 : 1000), skyboundReplay.clipStart, skyboundReplay.clipEnd); skyboundReplay.playing = false; skyboundReplayApplyFrameAt(skyboundReplay.cursor); skyboundReplaySyncControls(); }
      e.preventDefault(); e.stopImmediatePropagation(); return;
    }
    if (gameState === 'playing' && (e.code === 'Space' || e.code.indexOf('Arrow') === 0)) e.preventDefault();
    if (gameState === 'playing') {
      if (e.code === 'KeyR') { spawnPlane(selectedPlaneKey, selectedAirportIdx, selectedRunwayIdx); flashMessage(startMode === 'gate' ? 'AT THE GATE — TAXI TO THE RUNWAY' : runwayOperation === 'landing' ? 'LANDING APPROACH — ALIGN WITH THE RUNWAY' : 'PARKING BRAKE ON — THROTTLE UP TO ROLL'); }
      if (e.code === 'KeyC') viewMode = 'chase';
      if (e.code === 'KeyH') toggleCargoDoor();   // only does anything on the An-225
      if (e.code === 'KeyN') toggleDroop();       // only does anything on the Concorde
      if (e.code === 'KeyF') { state.flaps = Math.min(3, state.flaps + 1); flashMessage('FLAPS ' + state.flaps); }
      if (e.code === 'KeyV') { state.flaps = Math.max(0, state.flaps - 1); flashMessage('FLAPS ' + state.flaps); }
      if (e.code === 'KeyX') { state.parking = !state.parking; flashMessage(state.parking ? 'PARKING BRAKE ON' : 'PARKING BRAKE OFF'); }
      if (e.code === 'KeyG' && currentPlane) {
        if (!currentPlane.specs.phys.retract) flashMessage('FIXED GEAR');
        else if (state.onGround && state.gearDown) flashMessage('GEAR LOCKED — AIRBORNE TO RETRACT');
        else { state.gearDown = !state.gearDown; flashMessage(state.gearDown ? 'GEAR DOWN' : 'GEAR UP'); }
      }
      if (e.code === 'BracketLeft') setStormIntensity(stormIntensity - 0.08);
      if (e.code === 'BracketRight') setStormIntensity(stormIntensity + 0.08);
    }
    if (e.code === 'Escape' && gameState !== 'menu') togglePause();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  // ---------- Left-mouse-drag orbit camera (chase view) ----------
  // theta = horizontal look offset from directly-behind-the-aircraft,
  // phi = vertical look offset from the default chase elevation.
  let camOrbitTheta = 0;
  let camOrbitPhi = 0;
  let camZoom = 1;
  let isDraggingCam = false;
  let lastDragX = 0, lastDragY = 0;

  renderer.domElement.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (gameState === 'playing' && viewMode === 'chase') {
      isDraggingCam = true;
      lastDragX = e.clientX; lastDragY = e.clientY;
      e.preventDefault();
    }
  });
  window.addEventListener('mouseup', (e) => { if (e.button === 0) isDraggingCam = false; });
  window.addEventListener('mouseleave', () => { isDraggingCam = false; });
  window.addEventListener('mousemove', (e) => {
    if (!isDraggingCam) return;
    const dx = e.clientX - lastDragX;
    const dy = e.clientY - lastDragY;
    lastDragX = e.clientX; lastDragY = e.clientY;
    camOrbitTheta -= dx * 0.006;
    camOrbitPhi = THREE.MathUtils.clamp(camOrbitPhi - dy * 0.005, -1.15, 1.25);
  });
  renderer.domElement.addEventListener('wheel', (e) => {
    if (gameState === 'playing' && viewMode === 'chase') {
      camZoom = THREE.MathUtils.clamp(camZoom + e.deltaY * 0.001, 0.55, 2.4);
      e.preventDefault();
    }
  }, { passive: false });

  let msgTimeout = null;
  function flashMessage(text) {
    const el = document.getElementById('msg');
    el.textContent = text;
    el.style.opacity = '0.9';
    clearTimeout(msgTimeout);
    msgTimeout = setTimeout(() => { el.style.opacity = '0'; }, 1600);
  }

  // ---------- Compass strip ----------
  const compassStrip = document.getElementById('compass-strip');
  const dirs = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
  let compassHTML = '';
  for (let i = 0; i < 64; i++) compassHTML += `<span style="display:inline-block;width:37.5px;text-align:center;">${dirs[i % 16]}</span>`;
  compassStrip.innerHTML = compassHTML;

  const speedVal = document.getElementById('speed-val');
  const altVal = document.getElementById('alt-val');
  const throttleVal = document.getElementById('throttle-val');
  const throttleFill = document.getElementById('throttle-bar-fill');
  const engineStatus = document.getElementById('engine-status');
  const horizonLine = document.getElementById('horizon-line');
  const minimapPanel = document.getElementById('minimap-panel');
  const minimapToggle = document.getElementById('minimap-toggle');
  const minimap = document.getElementById('minimap');
  const minimapCtx = minimap.getContext('2d');
  let minimapExpanded = false;

  minimapToggle.addEventListener('click', () => { updateMinimap(); });
  const mapZoomIn=document.getElementById('minimap-zoom-in');
  const mapZoomOut=document.getElementById('minimap-zoom-out');
  const mapAirportFocus=document.getElementById('minimap-airport-focus');
  const mapRecenter=document.getElementById('minimap-recenter');
  function skyboundSetZoom(factor, anchorX, anchorY, freePan) {
    const w=minimap._cssW||minimap.clientWidth, h=minimap._cssH||minimap.clientHeight;
    const oldCenter=skyboundMapCenter(), oldScale=Math.min(w,h)*skyboundMapZoom/TERRAIN_SIZE;
    const worldX=oldCenter.x+(anchorX-w/2)/oldScale, worldZ=oldCenter.z+(anchorY-h/2)/oldScale;
    skyboundMapZoom=THREE.MathUtils.clamp(skyboundMapZoom*factor,1.0,40);
    if(freePan){skyboundAirportFocus=-1;skyboundMapFollowAircraft=false;const newScale=Math.min(w,h)*skyboundMapZoom/TERRAIN_SIZE;skyboundMapManualCenter={x:worldX-(anchorX-w/2)/newScale,z:worldZ-(anchorY-h/2)/newScale};}
    updateMinimap();
  }
  mapZoomIn.addEventListener('click',()=>skyboundSetZoom(1.5,(minimap._cssW||minimap.clientWidth)/2,(minimap._cssH||minimap.clientHeight)/2,false));
  mapZoomOut.addEventListener('click',()=>skyboundSetZoom(1/1.5,(minimap._cssW||minimap.clientWidth)/2,(minimap._cssH||minimap.clientHeight)/2,false));
  mapRecenter.addEventListener('click',()=>{skyboundAirportFocus=-1;skyboundMapFollowAircraft=true;skyboundMapManualCenter=null;updateMinimap();});
  mapAirportFocus.addEventListener('click',()=>{
    if(skyboundAirportFocus<0){let nearest=0,bd=Infinity;AIRPORTS.forEach((ap,i)=>{const d=Math.hypot(ap.x-state.position.x,ap.z-state.position.z);if(d<bd){bd=d;nearest=i;}});skyboundAirportFocus=nearest;}
    else skyboundAirportFocus=skyboundAirportFocus+1>=AIRPORTS.length?-1:skyboundAirportFocus+1;
    if(skyboundAirportFocus<0){skyboundMapFollowAircraft=true;skyboundMapManualCenter=null;mapAirportFocus.textContent='APT';}
    else{skyboundMapFollowAircraft=false;skyboundMapManualCenter=null;skyboundMapZoom=Math.max(skyboundMapZoom,4.5);mapAirportFocus.textContent=AIRPORTS[skyboundAirportFocus].field;}
    updateMinimap();
  });
  minimap.addEventListener('wheel',(ev)=>{ev.preventDefault();const r=minimap.getBoundingClientRect();skyboundSetZoom(ev.deltaY<0?1.18:1/1.18,ev.clientX-r.left,ev.clientY-r.top,true);},{passive:false});
  let skyboundMapDrag=null;
  minimap.addEventListener('pointerdown',(ev)=>{if(ev.button!==0)return;const r=minimap.getBoundingClientRect();skyboundMapDrag={x:ev.clientX,y:ev.clientY,center:skyboundMapCenter()};minimap.setPointerCapture(ev.pointerId);minimap.style.cursor='grabbing';if(skyboundAirportFocus>=0){skyboundAirportFocus=-1;mapAirportFocus.textContent='APT';}skyboundMapFollowAircraft=false;skyboundMapManualCenter={x:skyboundMapDrag.center.x,z:skyboundMapDrag.center.z};});
  minimap.addEventListener('pointermove',(ev)=>{if(!skyboundMapDrag)return;const w=minimap._cssW||minimap.clientWidth,h=minimap._cssH||minimap.clientHeight,scale=Math.min(w,h)*skyboundMapZoom/TERRAIN_SIZE;const dx=ev.clientX-skyboundMapDrag.x,dy=ev.clientY-skyboundMapDrag.y;skyboundMapManualCenter={x:skyboundMapDrag.center.x-dx/scale,z:skyboundMapDrag.center.z-dy/scale};updateMinimap();});
  function skyboundEndMapDrag(){skyboundMapDrag=null;minimap.style.cursor='grab';}
  minimap.addEventListener('pointerup',skyboundEndMapDrag);minimap.addEventListener('pointercancel',skyboundEndMapDrag);minimap.addEventListener('lostpointercapture',skyboundEndMapDrag);
  const skyboundMapToggleButton=document.getElementById('skybound-map-mobile-toggle');
  function skyboundToggleMap(force){const open=typeof force==='boolean'?force:!document.body.classList.contains('skybound-map-open');document.body.classList.toggle('skybound-map-open',open);if(skyboundMapToggleButton){skyboundMapToggleButton.setAttribute('aria-pressed',String(open));skyboundMapToggleButton.textContent=open?'CLOSE MAP':'MAP';}if(open)requestAnimationFrame(()=>updateMinimap());}
  if(skyboundMapToggleButton)skyboundMapToggleButton.addEventListener('click',()=>skyboundToggleMap());
  document.addEventListener('keydown',(ev)=>{if((ev.key==='m'||ev.key==='M')&&!ev.repeat&&!ev.ctrlKey&&!ev.metaKey&&!ev.altKey){const tag=(ev.target&&ev.target.tagName||'').toLowerCase();if(tag==='input'||tag==='textarea'||tag==='select'||(ev.target&&ev.target.isContentEditable))return;skyboundToggleMap();}});
  // The map starts closed on desktop and mobile; M or the floating mobile MAP button opens it.
  document.body.classList.remove('skybound-map-open');
  document.body.classList.remove('skybound-flight-running');

  let skyboundMapZoom = 0.9;
  let skyboundAirportFocus = -1;
  let skyboundMapFollowAircraft = true;
  let skyboundMapManualCenter = null;
  let skyboundFlightPath = [];
  let skyboundLastPathSample = 0;
  function skyboundMapCenter() {
    if (skyboundAirportFocus >= 0 && AIRPORTS[skyboundAirportFocus]) return { x: AIRPORTS[skyboundAirportFocus].x, z: AIRPORTS[skyboundAirportFocus].z };
    if (skyboundMapFollowAircraft || !skyboundMapManualCenter) return { x: state.position.x, z: state.position.z };
    return { x: skyboundMapManualCenter.x, z: skyboundMapManualCenter.z };
  }
  function worldToMap(x, z, w, h) {
    const center = skyboundMapCenter();
    const scale = Math.min(w, h) * skyboundMapZoom / TERRAIN_SIZE;
    return { x: w / 2 + (x - center.x) * scale, y: h / 2 + (z - center.z) * scale };
  }
  function drawMapLabel(text, x, y, color) {
    const fontSize = skyboundMapZoom >= 10 ? 12 : skyboundMapZoom >= 3 ? 10 : 9;
    minimapCtx.save();
    minimapCtx.font = '600 ' + fontSize + 'px Arial, sans-serif';
    minimapCtx.textAlign = 'center';
    minimapCtx.textBaseline = 'alphabetic';
    minimapCtx.lineJoin = 'round';
    minimapCtx.lineWidth = 2.6;
    minimapCtx.strokeStyle = 'rgba(250,250,238,0.9)';
    minimapCtx.strokeText(String(text || ''), x, y);
    minimapCtx.fillStyle = color || '#606b5b';
    minimapCtx.fillText(String(text || ''), x, y);
    minimapCtx.restore();
  }

  let minimapTerrainImg = null;
  function buildMinimapTerrain() {
    const N = 384;
    const c = document.createElement('canvas');
    c.width = N; c.height = N;
    const cx = c.getContext('2d');
    const img = cx.createImageData(N, N);
    const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    for (let gy = 0; gy < N; gy++) {
      for (let gx = 0; gx < N; gx++) {
        const wx = -TERRAIN_SIZE / 2 + ((gx + 0.5) / N) * TERRAIN_SIZE;
        const wz = -TERRAIN_SIZE / 2 + ((gy + 0.5) / N) * TERRAIN_SIZE;
        const th = terrainHeightAt(wx, wz);
        const fz = forestZoneFactor(wx, wz);
        const dry = desertFactorAt(wx, wz);
        const wet = swampFactorAt(wx, wz);
        const cliff = cliffCoastFactor(wx, wz);
        let color = '#556344';
        if (th < -20) color = '#0f3248';
        else if (th < -6) color = '#15435b';
        else if (th < WATER_LEVEL + 3) color = '#2a7894';
        else if (th < WATER_LEVEL + 8) color = cliff > 0.55 ? '#a59b7b' : '#d7c28d';
        else if (dry > 0.20) color = dry > 0.65 ? '#c9af71' : '#9e9860';
        else if (wet > 0.20 && th < 85) color = wet > 0.55 ? '#354f3d' : '#496447';
        else if (th < 55) color = fz > 0.25 ? '#2d6136' : '#586b45';
        else if (th < 145) color = fz > 0.16 ? '#234f2f' : '#596a3d';
        else if (th < 260) color = '#77745d';
        else color = '#c9c8bb';
        const rgb = hex(color), o = (gy * N + gx) * 4;
        img.data[o] = rgb[0]; img.data[o + 1] = rgb[1]; img.data[o + 2] = rgb[2]; img.data[o + 3] = 255;
      }
    }
    cx.putImageData(img, 0, 0);
    return c;
  }

  function skyboundMapWorldPoint(ap, u, v) {
    const r = ap.rot || 0, c = Math.cos(r), s = Math.sin(r);
    return { x: ap.x + u * c + v * s, z: ap.z - u * s + v * c };
  }
  function skyboundStrokeWorldPath(points, color, width, dash) {
    if (!points || points.length < 2) return;
    minimapCtx.save();
    minimapCtx.strokeStyle = color; minimapCtx.lineWidth = width; minimapCtx.lineCap = 'round'; minimapCtx.lineJoin = 'round';
    if (dash) minimapCtx.setLineDash(dash);
    minimapCtx.beginPath();
    points.forEach((pt, i) => { const p = worldToMap(pt.x, pt.z, minimap._cssW, minimap._cssH); if (i === 0) minimapCtx.moveTo(p.x, p.y); else minimapCtx.lineTo(p.x, p.y); });
    minimapCtx.stroke(); minimapCtx.restore();
  }
  function skyboundDrawAirportMap(ap, detailed) {
    const plan = ap.plan; if (!plan) return;
    const point = (u, v) => skyboundMapWorldPoint(ap, u, v);
    const corners = [point(plan.grass.u-plan.grass.wu/2, plan.grass.v-plan.grass.wv/2), point(plan.grass.u+plan.grass.wu/2, plan.grass.v-plan.grass.wv/2), point(plan.grass.u+plan.grass.wu/2, plan.grass.v+plan.grass.wv/2), point(plan.grass.u-plan.grass.wu/2, plan.grass.v+plan.grass.wv/2)].map(p => worldToMap(p.x,p.z,minimap._cssW,minimap._cssH));
    minimapCtx.beginPath(); corners.forEach((p,i)=>i===0?minimapCtx.moveTo(p.x,p.y):minimapCtx.lineTo(p.x,p.y)); minimapCtx.closePath();
    minimapCtx.fillStyle = '#dfe7cf'; minimapCtx.fill(); minimapCtx.strokeStyle = '#b8c8aa'; minimapCtx.lineWidth = 0.75; minimapCtx.stroke();
    if (!detailed) { const c = worldToMap(ap.x, ap.z, minimap._cssW, minimap._cssH); minimapCtx.fillStyle = '#6b8f56'; minimapCtx.beginPath(); minimapCtx.arc(c.x,c.y,3,0,Math.PI*2); minimapCtx.fill(); return; }
    // Roads, taxi links and airport boundaries share the 3D simulator's generated local airport plan.
    (plan.roads || []).forEach(r => skyboundStrokeWorldPath([point(r.a[0],r.a[1]),point(r.b[0],r.b[1])], '#ddc26f', Math.max(0.8, Math.min(4, r.w * minimap._worldScale * 1.55))));
    (plan.edges || []).forEach(e => skyboundStrokeWorldPath([point(e.a[0],e.a[1]),point(e.b[0],e.b[1])], '#58625b', Math.max(1, Math.min(4.5, e.w * minimap._worldScale * 1.55))));
    (plan.pads || []).forEach(p => {
      const a = worldToMap(point(p.u-p.wu/2,p.v-p.wv/2).x,point(p.u-p.wu/2,p.v-p.wv/2).z,minimap._cssW,minimap._cssH);
      const b = worldToMap(point(p.u+p.wu/2,p.v+p.wv/2).x,point(p.u+p.wu/2,p.v+p.wv/2).z,minimap._cssW,minimap._cssH);
      minimapCtx.fillStyle = p.kind === 'apron' ? '#c1c8c1' : '#aab5a6';
      minimapCtx.fillRect(Math.min(a.x,b.x),Math.min(a.y,b.y),Math.max(1,Math.abs(b.x-a.x)),Math.max(1,Math.abs(b.y-a.y)));
    });
    (plan.rwys || []).forEach(r => {
      const a = r.rotOff === 0 ? point(r.u,r.v-r.len/2) : point(r.u-r.len/2,r.v);
      const b = r.rotOff === 0 ? point(r.u,r.v+r.len/2) : point(r.u+r.len/2,r.v);
      skyboundStrokeWorldPath([a,b], '#737c7c', Math.max(1.3, Math.min(17, r.wid * minimap._worldScale * 1.8)));
      skyboundStrokeWorldPath([a,b], '#f7f8f0', Math.max(1.2, Math.min(13, r.wid * minimap._worldScale * 1.42)));
      if (skyboundMapZoom >= 3.4) [-1,1].forEach(e => {
        const p1 = r.rotOff === 0 ? point(r.u-r.wid*0.32,r.v+e*(r.len/2-24)) : point(r.u+e*(r.len/2-24),r.v-r.wid*0.32);
        const p2 = r.rotOff === 0 ? point(r.u+r.wid*0.32,r.v+e*(r.len/2-24)) : point(r.u+e*(r.len/2-24),r.v+r.wid*0.32);
        skyboundStrokeWorldPath([p1,p2], '#fffefa', 1.1);
      });
    });
    // Terminal and service buildings are drawn as separate blocks, visible at airport-focused zoom.
    if (skyboundMapZoom >= 2) (plan.blds || []).forEach(b => {
      const q=point(b.u,b.v), p=worldToMap(q.x,q.z,minimap._cssW,minimap._cssH);
      const r=Math.max(1,Math.min(13,Math.max(b.wu||0,b.wv||0)*minimap._worldScale*0.45));
      minimapCtx.fillStyle=b.kind==='terminal'?'#87aabb':'#9ba8a3'; minimapCtx.fillRect(p.x-r,p.y-r,r*2,r*2);
      minimapCtx.strokeStyle='rgba(255,255,255,0.8)'; minimapCtx.lineWidth=0.6; minimapCtx.strokeRect(p.x-r,p.y-r,r*2,r*2);
    });
    const c=worldToMap(ap.x,ap.z,minimap._cssW,minimap._cssH);
    if (skyboundMapZoom >= 0.78) drawMapLabel(ap.field,c.x,c.y-8,'#4c5c48');
  }
  function updateMinimap() {
    if (!minimapCtx) return;
    const rect=minimap.getBoundingClientRect();
    const dpr=Math.min(window.devicePixelRatio||1,2);
    const w=Math.max(1,Math.floor(rect.width*dpr)), h=Math.max(1,Math.floor(rect.height*dpr));
    if(minimap.width!==w||minimap.height!==h){minimap.width=w;minimap.height=h;}
    minimapCtx.setTransform(dpr,0,0,dpr,0,0);
    const cssW=w/dpr, cssH=h/dpr;
    minimap._cssW=cssW; minimap._cssH=cssH;
    const center=skyboundMapCenter();
    const scale=Math.min(cssW,cssH)*skyboundMapZoom/TERRAIN_SIZE;
    minimap._worldScale=scale;
    minimapCtx.clearRect(0,0,cssW,cssH);
    // Ocean remains visible beyond the generated world. Crop coordinates are not clamped, which prevents the raster from sliding away from vector features while zooming near an edge.
    minimapCtx.fillStyle='#c5d9dc'; minimapCtx.fillRect(0,0,cssW,cssH);
    if(!minimapTerrainImg) minimapTerrainImg=buildMinimapTerrain();
    if(minimapTerrainImg){
      const N=minimapTerrainImg.width;
      const sourceW=N*cssW/(TERRAIN_SIZE*scale), sourceH=N*cssH/(TERRAIN_SIZE*scale);
      const sourceLeft=N*(0.5+center.x/TERRAIN_SIZE)-sourceW/2;
      const sourceTop=N*(0.5+center.z/TERRAIN_SIZE)-sourceH/2;
      const sx0=Math.max(0,sourceLeft), sy0=Math.max(0,sourceTop);
      const sx1=Math.min(N,sourceLeft+sourceW), sy1=Math.min(N,sourceTop+sourceH);
      if(sx1>sx0&&sy1>sy0){
        const dx=(sx0-sourceLeft)/sourceW*cssW, dy=(sy0-sourceTop)/sourceH*cssH;
        const dw=(sx1-sx0)/sourceW*cssW, dh=(sy1-sy0)/sourceH*cssH;
        minimapCtx.imageSmoothingEnabled=true;
        minimapCtx.drawImage(minimapTerrainImg,sx0,sy0,sx1-sx0,sy1-sy0,dx,dy,dw,dh);
      }
    }
    // Map roads connect nearby settlements, with casing like a printed aeronautical/topographic chart.
    const nodes=CITIES.concat(AIRPORTS).map(o=>({x:o.x,z:o.z,airport:!!o.field}));
    const drawn=new Set();
    nodes.forEach((a,i)=>{
      let nearest=-1,dist=Infinity;
      nodes.forEach((b,j)=>{if(i===j)return;const d=Math.hypot(a.x-b.x,a.z-b.z);if(d<dist){dist=d;nearest=j;}});
      if(nearest>=0&&dist<18500){const key=[Math.min(i,nearest),Math.max(i,nearest)].join(':');if(!drawn.has(key)){drawn.add(key);const b=nodes[nearest];const road=[{x:a.x,z:a.z},{x:a.x+(b.x-a.x)*0.45-(b.z-a.z)*0.045,z:a.z+(b.z-a.z)*0.45+(b.x-a.x)*0.045},{x:b.x,z:b.z}];skyboundStrokeWorldPath(road,'#f8f1d7',Math.max(0.7,Math.min(5,3*scale*12)));skyboundStrokeWorldPath(road,'#d5b65d',Math.max(0.45,Math.min(2,1.2*scale*12)));}}
    });
    CITIES.forEach((city,ci)=>{
      const c=worldToMap(city.x,city.z,cssW,cssH), r=Math.max(0,city.R*scale*0.72);
      if(c.x<-r-20||c.x>cssW+r+20||c.y<-r-20||c.y>cssH+r+20)return;
      if(r>2){
        minimapCtx.save();minimapCtx.beginPath();minimapCtx.arc(c.x,c.y,r,0,Math.PI*2);minimapCtx.clip();
        minimapCtx.strokeStyle=skyboundMapZoom>=3?'rgba(210,166,86,.75)':'rgba(225,205,152,.72)';minimapCtx.lineWidth=skyboundMapZoom>=3?0.75:0.45;
        const gap=Math.max(2.8,Math.min(15,r/5));
        for(let off=-r;off<=r;off+=gap){minimapCtx.beginPath();minimapCtx.moveTo(c.x-r,c.y+off);minimapCtx.lineTo(c.x+r,c.y+off+Math.sin(ci+off)*1.2);minimapCtx.stroke();minimapCtx.beginPath();minimapCtx.moveTo(c.x+off,c.y-r);minimapCtx.lineTo(c.x+off+Math.cos(ci+off)*1.2,c.y+r);minimapCtx.stroke();}
        minimapCtx.restore();
      }
      if(skyboundMapZoom>=0.8&&!city.village)drawMapLabel(city.name,c.x,c.y-r-5,city.mega?'#455749':'#687560');
    });
    AIRPORTS.forEach(ap=>{
      const c=worldToMap(ap.x,ap.z,cssW,cssH), range=Math.max(ap.flatRadius||620,1600)*scale+80;
      if(c.x<-range||c.x>cssW+range||c.y<-range||c.y>cssH+range)return;
      skyboundDrawAirportMap(ap,true);
      minimapCtx.fillStyle='#e8c94b';minimapCtx.strokeStyle='#ffffff';minimapCtx.lineWidth=1.1;
      minimapCtx.beginPath();minimapCtx.arc(c.x,c.y,skyboundMapZoom>=3?3.5:2.5,0,Math.PI*2);minimapCtx.fill();minimapCtx.stroke();
    });
    // Record recent aircraft positions even when trail display is switched off.
    const now=performance.now();
    if(now-skyboundLastPathSample>250){skyboundFlightPath.push({x:state.position.x,z:state.position.z,t:now});skyboundLastPathSample=now;if(skyboundFlightPath.length>1200)skyboundFlightPath.splice(0,skyboundFlightPath.length-1200);}
    const pathToggle=document.getElementById('minimap-show-path');
    if(pathToggle&&pathToggle.checked&&skyboundFlightPath.length>1){
      const pts=skyboundFlightPath.map(p=>({x:p.x,z:p.z}));
      skyboundStrokeWorldPath(pts,'rgba(255,255,255,0.9)',4.4,[5,5]);
      skyboundStrokeWorldPath(pts,'#176bc1',2.3,[5,5]);
    }
    const plane=worldToMap(state.position.x,state.position.z,cssW,cssH);
    const euler=new THREE.Euler().setFromQuaternion(quat,'YXZ');
    minimapCtx.save();minimapCtx.translate(plane.x,plane.y);minimapCtx.rotate(-euler.y);
    minimapCtx.fillStyle='#2876c8';minimapCtx.strokeStyle='#ffffff';minimapCtx.lineWidth=1.4;
    minimapCtx.beginPath();minimapCtx.moveTo(0,-9);minimapCtx.lineTo(5.7,6);minimapCtx.lineTo(0,3.5);minimapCtx.lineTo(-5.7,6);minimapCtx.closePath();minimapCtx.fill();minimapCtx.stroke();minimapCtx.restore();
    const caption=document.getElementById('minimap-caption');
    if(caption){const name=skyboundAirportFocus>=0&&AIRPORTS[skyboundAirportFocus]?AIRPORTS[skyboundAirportFocus].field:(skyboundMapFollowAircraft?'FOLLOW AIRCRAFT':'FREE MAP');caption.textContent=name+' · '+Math.round(skyboundMapZoom*100)+'%';}
  }

  // ================================================================
  // Simulation update
  // ================================================================
  // ================================================================
  // Flight model
  //   * real forces: lift / drag / thrust / weight, air density falling with altitude
  //   * lift from angle of attack with a stall; flaps raise CL and drag; gear adds drag
  //   * control surfaces command angle of attack and get weaker at low airspeed
  //   * ground model: wheel contact, rolling friction, wheel brakes (+ parking brake),
  //     reverse thrust, nose-wheel steering, tail-strike limit, touchdown checks
  // All units SI (m, s, kg, N).
  // ================================================================
  const PHYS = {
    cessna:     { mass: 1100,   S: 16.2,  AR: 7.5,  prop: true, power: 120e3, eta: 0.78, T0: 2400,   vsClean: 27, vsLand: 22.5, vmax: 68,  wb: 2.3,  mub: 0.45, maxSink: 4.0, tail: 0.26, alphaCmd: 0.20, toFlaps: 1, retract: false },
    f22:        { mass: 26000,  S: 78,    AR: 2.36, ab: true,   T0: 215e3,  vsClean: 62, vsLand: 55,   vmax: 400, wb: 8.4,  mub: 0.5,  maxSink: 5.5, tail: 0.30, alphaCmd: 0.42, toFlaps: 0, retract: true,  reverser: false },
    global7500: { mass: 40000,  S: 98,    AR: 9.5,  T0: 150e3,  vsClean: 62, vsLand: 50,   vmax: 240, wb: 14.5, mub: 0.4,  maxSink: 3.8, tail: 0.20, alphaCmd: 0.17, toFlaps: 1, retract: true,  reverser: true },
    airbusA320: { mass: 70000,  S: 122.6, AR: 9.5,  T0: 205e3,  vsClean: 70, vsLand: 54,   vmax: 230, wb: 16.4, mub: 0.4,  maxSink: 3.8, tail: 0.18, alphaCmd: 0.15, toFlaps: 1, retract: true,  reverser: true },
    airbusA330: { mass: 215000, S: 361.6, AR: 9.3,  T0: 510e3,  vsClean: 76, vsLand: 58,   vmax: 245, wb: 25,   mub: 0.38, maxSink: 3.6, tail: 0.17, alphaCmd: 0.15, toFlaps: 1, retract: true,  reverser: true },
    boeing787:  { mass: 220000, S: 377,   AR: 11,   T0: 500e3,  vsClean: 73, vsLand: 57,   vmax: 255, wb: 23,   mub: 0.38, maxSink: 3.6, tail: 0.17, alphaCmd: 0.15, toFlaps: 1, retract: true,  reverser: true },
    boeing777:  { mass: 300000, S: 427.8, AR: 9.6,  T0: 860e3,  vsClean: 80, vsLand: 62,   vmax: 250, wb: 29,   mub: 0.38, maxSink: 3.5, tail: 0.16, alphaCmd: 0.14, toFlaps: 1, retract: true,  reverser: true },
    boeing747:  { mass: 380000, S: 554,   AR: 8.0,  T0: 1020e3, vsClean: 82, vsLand: 63,   vmax: 250, wb: 32,   mub: 0.36, maxSink: 3.4, tail: 0.15, alphaCmd: 0.14, toFlaps: 1, retract: true,  reverser: true },
    airbusA380: { mass: 480000, S: 845,   AR: 7.5,  T0: 1120e3, vsClean: 82, vsLand: 64,   vmax: 245, wb: 34,   mub: 0.36, maxSink: 3.3, tail: 0.14, alphaCmd: 0.13, toFlaps: 1, retract: true,  reverser: true },
  };
  Object.assign(PHYS, {
    concorde:     { mass: 185000, S: 358, AR: 1.83, ab: true, T0: 560e3, vsClean: 82, vsLand: 70, vmax: 330, wb: 24, mub: 0.38, maxSink: 3.3, tail: 0.17, alphaCmd: 0.24, toFlaps: 1, retract: true, reverser: true },
    concordeMini: { mass: 24000,  S: 90,  AR: 1.9,  ab: true, T0: 230e3, vsClean: 62, vsLand: 52, vmax: 520, wb: 11, mub: 0.45, maxSink: 4.5, tail: 0.22, alphaCmd: 0.30, toFlaps: 1, retract: true, reverser: false },
    f16:          { mass: 12000,  S: 28,  AR: 3.2,  ab: true, T0: 85e3,  vsClean: 68, vsLand: 60, vmax: 360, wb: 5.2, mub: 0.5, maxSink: 5.5, tail: 0.28, alphaCmd: 0.40, toFlaps: 1, retract: true, reverser: false },
    spitfire:     { mass: 3000,   S: 22.5, AR: 5.6, prop: true, power: 820e3, eta: 0.8, T0: 13200, vsClean: 36, vsLand: 32, vmax: 150, wb: 6, mub: 0.45, maxSink: 4.5, tail: 0.24, alphaCmd: 0.22, toFlaps: 1, retract: true },
    learjet75:    { mass: 9000,   S: 28.8, AR: 8.6, T0: 36e3, vsClean: 58, vsLand: 50, vmax: 240, wb: 7, mub: 0.4, maxSink: 3.8, tail: 0.2, alphaCmd: 0.17, toFlaps: 1, retract: true, reverser: true },
    antonov225:   { mass: 600000, S: 905, AR: 8.6, T0: 1377e3, vsClean: 86, vsLand: 66, vmax: 235, wb: 29, mub: 0.36, maxSink: 3.2, tail: 0.13, alphaCmd: 0.12, toFlaps: 1, retract: true, reverser: true },
    airbusA350:   { mass: 270000, S: 442, AR: 9.5, T0: 640e3, vsClean: 77, vsLand: 59, vmax: 255, wb: 26, mub: 0.38, maxSink: 3.6, tail: 0.17, alphaCmd: 0.15, toFlaps: 1, retract: true, reverser: true },
  });
  const FLAP_CLMAX = [0, 0.35, 0.7, 1];
  const FLAP_CL0 = [0, 0.30, 0.55, 0.80];
  const FLAP_CD = [0, 0.12, 0.4, 1];
  const G = 9.81;

  function thrustAvail(P, V, rho, thrFrac) {
    if (P.prop) {
      const Tp = (P.eta * P.power) / Math.max(V, 8);
      return thrFrac * Math.min(P.T0, Tp) * Math.pow(rho / 1.225, 0.9);
    }
    const lapse = 1 - 0.45 * Math.min(1, V / (P.vmax * 1.25));
    return thrFrac * P.T0 * lapse * Math.pow(rho / 1.225, 0.8);
  }
  // throttle lever (0..1) -> thrust fraction (idle floor; afterburner above 80 %)
  function thrFracOf(P, thr) {
    const idle = P.prop ? 0.0 : 0.04;
    if (P.ab) return thr <= 0.8 ? idle + (thr / 0.8) * (1 - idle) : 1 + ((thr - 0.8) / 0.2) * 0.5;
    return idle + thr * (1 - idle);
  }

  function derivePhys(key) {
    const p = PHYS[key], specs = PLANE_TYPES[key];
    const k = 1 / (Math.PI * 0.8 * p.AR);
    const CLa = ((2 * Math.PI * p.AR) / (p.AR + 2)) * 0.92;
    const CLmaxClean = (2 * p.mass * G) / (1.225 * p.S * p.vsClean * p.vsClean);
    const CLmaxLand = (2 * p.mass * G) / (1.225 * p.S * p.vsLand * p.vsLand);
    const out = Object.assign({}, p, { k, CLa, CLmaxClean, CLmaxLand, CL0c: 0.2, vref: 1.3 * p.vsLand });
    out.dCL0 = Math.max(0.1, CLmaxLand - 0.9);
    // drag so that full thrust at sea level balances drag at vmax
    const q = 0.5 * 1.225 * p.vmax * p.vmax;
    const T = thrustAvail(out, p.vmax, 1.225, p.ab ? 1.5 : 1);
    const CLv = (p.mass * G) / (q * p.S);
    out.CD0 = Math.max(0.014, T / (q * p.S) - k * CLv * CLv);
    out.dCDgear = p.retract ? 0.012 : 0;
    out.dCDflap = Math.max(0.02, out.CD0 * 0.8);
    // rotation speed shown on the HUD: speed at which ~7.5 deg of alpha carries the weight with take-off flaps
    const fl = p.toFlaps;
    const CLrot = out.CL0c + FLAP_CL0[fl] * out.dCL0 + CLa * 0.13;
    out.vr = Math.sqrt((2 * p.mass * G) / (1.225 * p.S * CLrot));
    out.reverser = p.reverser !== false && !p.prop;
    specs.phys = out;
    specs.minFlySpeed = p.vsClean;
    specs.maxSpeed = p.vmax;
  }
  Object.keys(PHYS).forEach(derivePhys);

  // ---------- state ----------
  const _fwd = new THREE.Vector3(), _up = new THREE.Vector3(), _right = new THREE.Vector3();
  const _F = new THREE.Vector3(), _vh = new THREE.Vector3(), _lift = new THREE.Vector3();
  const _fh = new THREE.Vector3(), _rh = new THREE.Vector3(), _euler = new THREE.Euler();
  const _qa = new THREE.Quaternion();
  const AXX = new THREE.Vector3(1, 0, 0), AXY = new THREE.Vector3(0, 1, 0), AXZ = new THREE.Vector3(0, 0, 1);
  const flightInfo = { alpha: 0, aStall: 0.3, vs: 0, stalled: false, onGround: true, overspeed: false, gearWarn: false };

  function crashNow(msg) {
    if (crashedFlag.crashed) return;
    crashedFlag.crashed = true;
    state.vel.set(0, 0, 0);
    state.velocityScalar = 0;
    flashMessage(msg + ' — PRESS R TO RESET');
  }

  function touchdown(P, sink, speedH, onHard, groundH) {
    const euler = _euler.setFromQuaternion(quat, 'YXZ');
    const bank = Math.abs(euler.z), pitch = euler.x;
    if (groundH <= WATER_LEVEL + 0.4) return crashNow('SPLASHDOWN');
    if (state.gearFrac < 0.6) return crashNow('GEAR UP LANDING');
    if (sink > P.maxSink * 1.6) return crashNow('CRASHED — IMPACT');
    if (bank > 0.42) return crashNow('WING STRIKE');
    if (pitch < -0.16 && speedH > 20) return crashNow('NOSE GEAR COLLAPSE');
    if (!onHard && (speedH > 24 || sink > 2.5)) return crashNow('OFF-AIRPORT CRASH');
    if (sink > P.maxSink) return crashNow('HARD LANDING — GEAR COLLAPSED');
    if (speedH > 12) {
      const fpm = Math.round(sink * 196.85);
      if (sink > P.maxSink * 0.7) flashMessage('HARD LANDING  -' + fpm + ' fpm');
      else if (sink < 1.2) flashMessage('SMOOTH TOUCHDOWN  -' + fpm + ' fpm');
      else flashMessage('TOUCHDOWN  -' + fpm + ' fpm');
    }
  }

  function physicsStep(h, P, specs) {
    const pos = state.position, V = state.vel;
    _fwd.set(0, 0, -1).applyQuaternion(quat);
    _up.set(0, 1, 0).applyQuaternion(quat);
    _right.set(1, 0, 0).applyQuaternion(quat);

    const groundH = groundAt(pos.x, pos.z);
    const clear = currentPlane.clear;
    const clearance = pos.y - groundH - clear;
    const speed = V.length();
    const rho = 1.225 * Math.exp(-Math.max(0, pos.y) / 8500);
    const qd = 0.5 * rho * speed * speed;
    const u = V.dot(_fwd), w = V.dot(_up), vside = V.dot(_right);
    let alpha = 0, beta = 0;
    if (speed > 3) {
      alpha = Math.atan2(-w, Math.max(u, 0.5));
      beta = Math.atan2(vside, Math.max(Math.abs(u), 0.5));
    }
    alpha = THREE.MathUtils.clamp(alpha, -0.7, 1.0);
    beta = THREE.MathUtils.clamp(beta, -0.8, 0.8);

    const f = state.flaps;
    const CL0 = P.CL0c + FLAP_CL0[f] * P.dCL0;
    const CLmax = P.CLmaxClean + FLAP_CLMAX[f] * (P.CLmaxLand - P.CLmaxClean);
    const aStall = (CLmax - CL0) / P.CLa;
    let CL;
    if (alpha <= aStall) CL = CL0 + P.CLa * Math.max(alpha, -0.4);
    else CL = CLmax * Math.max(0.4, 1 - (alpha - aStall) * 3.2);
    const stalled = alpha > aStall && speed > 8 && clearance > 1;
    let CD = P.CD0 + P.k * CL * CL + FLAP_CD[f] * P.dCDflap + P.dCDgear * state.gearFrac;
    if (state.brakeAir) CD += 0.04;
    const overspeed = speed > P.vmax * 1.08;
    if (speed > P.vmax) { const x = speed / P.vmax - 1; CD += 0.5 * x * x * 4; }

    // ---- thrust ----
    const thrF = thrFracOf(P, state.throttle);
    let T = thrustAvail(P, speed, rho, thrF);
    const wantReverse = (keys['KeyZ'] || touchIn.reverse || skyboundControllerState.reverseThrust) && P.reverser && (state.onGround || clearance < 0.5) && speed > 4;
    if (wantReverse) T = -0.45 * thrustAvail(P, speed, rho, Math.max(0.6, state.throttle));
    if (crashedFlag.crashed) T = 0;

    // ---- forces (world frame) ----
    _F.set(0, -P.mass * G, 0);
    if (speed > 1) {
      _vh.copy(V).multiplyScalar(1 / speed);
      _lift.copy(_up).addScaledVector(_vh, -_up.dot(_vh));
      if (_lift.lengthSq() > 1e-6) {
        _lift.normalize();
        _F.addScaledVector(_lift, qd * P.S * CL);
      }
      _F.addScaledVector(_vh, -qd * P.S * CD);
      _F.addScaledVector(_right, -qd * P.S * 1.4 * beta);
    }
    _F.addScaledVector(_fwd, T);
    // gusts when a storm is active
    if (currentTurbulence > 0.02) {
      _F.y += (Math.random() - 0.5) * currentTurbulence * P.mass * 5;
      _F.x += (Math.random() - 0.5) * currentTurbulence * P.mass * 2;
      _F.z += (Math.random() - 0.5) * currentTurbulence * P.mass * 2;
    }

    // ---- angular dynamics ----
    const eff = THREE.MathUtils.clamp((speed * speed) / (P.vref * P.vref), 0, 1.6);
    const effClamped = Math.min(eff, 1.3);
    const euler = _euler.setFromQuaternion(quat, 'YXZ');
    const pitchIn = THREE.MathUtils.clamp((keys['KeyS'] ? 1 : 0) - (keys['KeyW'] ? 1 : 0) + touchIn.pitch + skyboundControllerAxes.pitch, -1, 1);
    const rollIn = THREE.MathUtils.clamp((keys['KeyD'] ? 1 : 0) - (keys['KeyA'] ? 1 : 0) + touchIn.roll + skyboundControllerAxes.roll, -1, 1);
    const yawIn = THREE.MathUtils.clamp((keys['KeyE'] ? 1 : 0) - (keys['KeyQ'] ? 1 : 0) + touchIn.yaw + skyboundControllerAxes.yaw, -1, 1);
    const assist = state.assist;

    // trimmed alpha. Assisted: hold ~1 g of lift through speed changes and banks (and drift gently back to level
    // flight when the stick is free). Realistic: fixed trim for one airspeed, so speed changes cost altitude.
    let alpha0 = 0.04;
    if (assist && speed > 20 && !state.onGround) {
      const gammaPath = Math.asin(THREE.MathUtils.clamp(V.y / Math.max(speed, 1), -1, 1));
      const nLevel = THREE.MathUtils.clamp(Math.cos(gammaPath) - (speed / G) * 0.06 * gammaPath, 0.4, 1.8);
      const cosB = Math.max(0.5, Math.cos(euler.z));
      const CLreq = ((P.mass * G * nLevel) / Math.max(1, qd * P.S)) / cosB;
      alpha0 = THREE.MathUtils.clamp((CLreq - CL0) / P.CLa, -0.05, aStall * 0.55);
    } else if (!assist && !state.onGround) {
      const qt = 0.5 * rho * Math.pow(1.7 * P.vref, 2);
      alpha0 = THREE.MathUtils.clamp((P.mass * G / (qt * P.S) - CL0) / P.CLa, -0.05, aStall * 0.6);
    }
    const gLimit = THREE.MathUtils.clamp((P.vref * P.vref) / Math.max(speed * speed, 1), 0.12, 1);
    const aCmd = Math.min(P.alphaCmd, aStall * 0.85) * (assist ? 1 : Math.max(gLimit, 0.35));
    const Kp = 4 * specs.pitchAccel + 1.5;
    let pAcc = (pitchIn * aCmd * (pitchIn > 0 ? 1 : 0.8) + alpha0 - alpha) * Kp * effClamped;
    pAcc -= state.pitchRate * (2.2 + 1.2 * Math.sqrt(Kp));

    let rAcc = rollIn * specs.rollAccel * eff - state.rollRate * 3.2 - 0.35 * beta * eff;
    if (assist && rollIn === 0) rAcc += Math.sin(euler.z) * 1.5 * Math.min(eff, 1);
    let yAcc = yawIn * specs.yawAccel * eff - state.yawRate * 3.2 + (assist ? 4.2 : 2.6) * beta * Math.min(eff, 1.2);

    if (stalled) {
      const depth = alpha - aStall;
      pAcc -= depth * (assist ? 5 : 9) * Math.max(eff, 0.3);
      rAcc += (Math.random() - 0.5) * depth * (assist ? 8 : 26);
    }
    if (assist && alpha > aStall * 0.92) pAcc -= (alpha - aStall * 0.92) * 10;
    if (currentTurbulence > 0.02) {
      pAcc += (Math.random() - 0.5) * currentTurbulence * 5.5;
      rAcc += (Math.random() - 0.5) * currentTurbulence * 6.5;
      yAcc += (Math.random() - 0.5) * currentTurbulence * 2.0;
    }

    state.pitchRate += pAcc * h;
    state.rollRate += rAcc * h;
    state.yawRate += yAcc * h;

    // ---- ground handling ----
    const onHard = hardZoneFactor(pos.x, pos.z) > 0.98;
    const contact = clearance <= 0.03 && !(_F.y > 0 && V.y > -0.2 && _F.y > 0.001 * P.mass && clearance > 0.001);
    if (contact) {
      // nose-wheel steering overrides rudder-yaw on the ground
      const vfw = V.x * _fwd.x + V.z * _fwd.z;
      const steerIn = yawIn + (rollIn * 0.5);
      const steer = steerIn * 0.85 / (1 + Math.abs(vfw) / 14);
      const targetYaw = (vfw * Math.tan(steer)) / P.wb;
      state.yawRate += (targetYaw - state.yawRate) * Math.min(1, h * 8);
      state.rollRate = 0;   // on the wheels the wings stay level: no roll rate builds up (A/D only steer)
    }

    // rotate
    _qa.setFromAxisAngle(AXX, state.pitchRate * h); quat.multiply(_qa);
    _qa.setFromAxisAngle(AXZ, -state.rollRate * h);
    const tmpYaw = new THREE.Quaternion().setFromAxisAngle(AXY, -state.yawRate * h);
    quat.multiply(tmpYaw); quat.multiply(_qa);
    quat.normalize();

    // ---- integrate translation ----
    const N0 = Math.max(0, -_F.y);
    if (contact && _F.y < 0.04 * P.mass * G) {
      // rolling on the wheels
      V.y = 0;
      _fh.set(_fwd.x, 0, _fwd.z);
      if (_fh.lengthSq() < 1e-6) _fh.set(0, 0, -1);
      _fh.normalize();
      _rh.set(-_fh.z, 0, _fh.x).multiplyScalar(-1);
      _rh.set(_fh.z, 0, -_fh.x);
      const N = Math.max(0, P.mass * G - Math.max(0, (qd * P.S * CL)) * 1.0);
      let vf = V.x * _fh.x + V.z * _fh.z;
      let vl = V.x * _rh.x + V.z * _rh.z;
      const Ff = _F.x * _fh.x + _F.z * _fh.z;
      const brakeLvl = (keys['KeyB'] || keys['Space'] || touchIn.brake || skyboundControllerState.wheelBrake) ? 1 : 0;
      const mur = onHard ? 0.015 : 0.09;
      let fr = (mur + P.mub * brakeLvl) * N;
      if (state.parking) fr = Math.max(fr, 0.6 * N);
      state.brakeOn = brakeLvl > 0 || state.parking;
      if (Math.abs(vf) < 0.06 && Math.abs(Ff) <= fr) vf = 0;
      else {
        const dir = vf !== 0 ? Math.sign(vf) : Math.sign(Ff);
        let nv = vf + ((Ff - dir * fr) / P.mass) * h;
        if (vf !== 0 && vf * nv < 0) nv = Math.abs(Ff) <= fr ? 0 : nv;
        vf = nv;
      }
      const allow = (0.7 * N) / P.mass * h;
      const dl = Math.min(Math.abs(vl), allow + Math.abs(vl) * (1 - Math.exp(-6 * h)));
      vl -= Math.sign(vl) * dl;
      V.x = _fh.x * vf + _rh.x * vl;
      V.z = _fh.z * vf + _rh.z * vl;
      pos.addScaledVector(V, h);
      const g2 = groundAt(pos.x, pos.z);
      pos.y = g2 + clear;
      if (!state.onGround) { /* continuing contact */ }
      state.onGround = true;
      if (!onHard && Math.hypot(V.x, V.z) > 24) crashNow('OFF-AIRPORT CRASH');
    } else {
      state.brakeOn = false;
      V.addScaledVector(_F, h / P.mass);
      pos.addScaledVector(V, h);
      const g2 = groundAt(pos.x, pos.z);
      if (pos.y <= g2 + clear) {
        const sink = Math.max(0, -V.y);
        const spH = Math.hypot(V.x, V.z);
        pos.y = g2 + clear;
        if (V.y < 0) V.y = 0;
        touchdown(P, sink, spH, onHard, g2);
        state.onGround = true;
      } else state.onGround = false;
    }

    // ---- ground attitude limits (nose wheel / tail strike / wings level) ----
    if (state.onGround && !crashedFlag.crashed) {
      const e2 = _euler.setFromQuaternion(quat, 'YXZ');
      let dp = 0;
      if (e2.x < 0) dp = -e2.x; else if (e2.x > P.tail) dp = P.tail - e2.x;
      if (dp !== 0) {
        _qa.setFromAxisAngle(AXX, dp); quat.multiply(_qa);
        if ((dp < 0 && state.pitchRate > 0) || (dp > 0 && state.pitchRate < 0)) state.pitchRate = 0;
      }
      const e3 = _euler.setFromQuaternion(quat, 'YXZ');
      // Wings-level hold. The old code rotated WITH the bank (+e3.z), so any tiny wobble grew
      // exponentially and flipped the aircraft as soon as it picked up speed. Rotate AGAINST it.
      _qa.setFromAxisAngle(AXZ, -e3.z * Math.min(1, h * 14)); quat.multiply(_qa);
      state.rollRate = 0;
      quat.normalize();
      // hard safety net: a rolling aircraft can never be more than a few degrees off level on its gear
      const e4 = _euler.setFromQuaternion(quat, 'YXZ');
      if (Math.abs(e4.z) > 0.06) { _qa.setFromAxisAngle(AXZ, -(e4.z - Math.sign(e4.z) * 0.06)); quat.multiply(_qa); quat.normalize(); }
    }

    flightInfo.alpha = alpha; flightInfo.aStall = aStall; flightInfo.stalled = stalled;
    flightInfo.overspeed = overspeed; flightInfo.reverse = wantReverse;
    flightInfo.vs = V.y;
  }

  function updateFlight(dt) {
    const specs = currentPlane.specs, P = specs.phys;
    if (keys['ShiftLeft'] || keys['ShiftRight'] || skyboundControllerState.throttleUp) state.throttle = Math.min(1, state.throttle + dt * 0.5);
    if (keys['ControlLeft'] || keys['ControlRight'] || skyboundControllerState.throttleDown) state.throttle = Math.max(0, state.throttle - dt * 0.5);
    if (state.parking && state.throttle > 0.12) { state.parking = false; flashMessage('PARKING BRAKE RELEASED'); }
    if (state.onGround && !state.parking && state.throttle < 0.02) { /* idle */ }

    // landing gear animation
    const gTarget = state.gearDown ? 1 : 0;
    state.gearFrac += Math.sign(gTarget - state.gearFrac) * Math.min(Math.abs(gTarget - state.gearFrac), dt * 0.22);
    if (currentPlane.gearGroup) {
      const s = 0.04 + 0.96 * state.gearFrac;
      currentPlane.gearGroup.scale.y = s;
      currentPlane.gearGroup.visible = state.gearFrac > 0.02;
    }

    const steps = Math.min(5, Math.max(1, Math.ceil(dt / 0.012)));
    const h = dt / steps;
    for (let i = 0; i < steps && !crashedFlag.crashed; i++) physicsStep(h, P, specs);
    state.velocityScalar = state.vel.length();

    // warnings
    const agl = state.position.y - groundAt(state.position.x, state.position.z) - currentPlane.clear;
    if (!state.onGround && !state.gearDown && agl < 120 && state.velocityScalar < P.vref * 1.5 && !flightInfo.gearWarn) {
      flightInfo.gearWarn = true;
      flashMessage('TOO LOW — GEAR!');
      setTimeout(() => { flightInfo.gearWarn = false; }, 4000);
    }

    currentPlane.group.position.copy(state.position);
    currentPlane.group.quaternion.copy(quat);
  }

  function updateCamera(dt) {
    const specs = currentPlane.specs;
    sun.position.set(currentPlane.group.position.x + 600, currentPlane.group.position.y + 900, currentPlane.group.position.z + 300);
    sun.target.position.copy(currentPlane.group.position);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(quat);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(quat);

    if (viewMode === 'chase') {
      // Start from directly-behind-and-above, then rotate that offset by
      // the user's mouse-drag orbit angles (theta = yaw, phi = pitch)
      // around the aircraft, so left-drag freely pans the view around it.
      let behind = forward.clone().negate();
      const yawQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), camOrbitTheta);
      behind.applyQuaternion(yawQ);
      const rightAxis = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), behind).normalize();
      const pitchQ = new THREE.Quaternion().setFromAxisAngle(rightAxis, camOrbitPhi);
      behind.applyQuaternion(pitchQ);

      const dist = specs.camDist * camZoom;
      const heightBoost = new THREE.Vector3(0, specs.camHeight * 0.55 * Math.cos(camOrbitPhi * 0.6), 0);
      const desired = currentPlane.group.position.clone()
        .add(behind.multiplyScalar(dist))
        .add(heightBoost);
      camera.position.lerp(desired, isDraggingCam ? 0.4 : 1 - Math.pow(0.001, dt));
      const lookTarget = currentPlane.group.position.clone().add(forward.clone().multiplyScalar(20));
      camera.up.set(0, 1, 0);
      camera.lookAt(lookTarget);
    } else {
      const co = specs.cockpitOffset;
      const cockpitOffset = new THREE.Vector3(co[0], co[1], co[2]).applyQuaternion(quat);
      camera.position.copy(currentPlane.group.position.clone().add(cockpitOffset));
      camera.up.copy(up);
      const lookTarget = currentPlane.group.position.clone().add(forward.clone().multiplyScalar(30));
      camera.lookAt(lookTarget);
    }
  }

  let warnedLow = false, rotateCalled = false, stallMsgT = 0, overMsgT = 0;
  const vsVal = document.getElementById('vs-val');
  const fsGear = document.getElementById('fs-gear'), fsFlaps = document.getElementById('fs-flaps'), fsBrake = document.getElementById('fs-brake');
  const fsRev = document.getElementById('fs-rev'), fsVr = document.getElementById('fs-vr'), fsStall = document.getElementById('fs-stall');
  const hdgVal = document.getElementById('hdg-val'), pitchVal = document.getElementById('pitch-val');
  let _lastMapT = 0;
  function updateHUD() {
    const P = currentPlane.specs.phys;
    const spd = state.velocityScalar;
    speedVal.textContent = Math.round(spd * 1.944);
    const gH = groundAt(state.position.x, state.position.z);
    const agl = state.position.y - gH - currentPlane.clear;
    altVal.textContent = Math.round(Math.max(0, agl) * 3.281);
    if (vsVal) vsVal.textContent = Math.round((state.vel.y * 196.85) / 10) * 10;
    throttleVal.textContent = Math.round(state.throttle * 100);
    throttleFill.style.width = (state.throttle * 100) + '%';
    engineStatus.textContent = crashedFlag.crashed ? 'OFF' : (state.throttle > 0.9 && currentPlane.specs.phys.ab ? 'AFTERBURNER' : (state.throttle > 0.05 ? 'RUNNING' : 'IDLE'));

    const euler = new THREE.Euler().setFromQuaternion(quat, 'YXZ');
    const rollDeg = THREE.MathUtils.radToDeg(euler.z);
    const pitchDeg = THREE.MathUtils.radToDeg(euler.x);
    horizonLine.style.transform = `translate(-50%, -50%) rotate(${rollDeg}deg) translateY(${pitchDeg * 1.2}px)`;
    const headingDeg = (THREE.MathUtils.radToDeg(euler.y) + 360) % 360;
    const offset = (headingDeg / 360) * (37.5 * 64) - 150;
    compassStrip.style.left = (-offset) + 'px';
    if (hdgVal) hdgVal.textContent = String(Math.round((360 - headingDeg) % 360 || 360)).padStart(3, '0');
    if (pitchVal) pitchVal.textContent = (pitchDeg >= 0 ? '+' : '') + pitchDeg.toFixed(0);
    { const nowM = performance.now(); if (nowM - _lastMapT > (IS_TOUCH ? 300 : 100)) { _lastMapT = nowM; updateMinimap(); } }

    if (fsGear) {
      fsGear.textContent = state.gearFrac > 0.98 ? 'GEAR DOWN' : (state.gearFrac < 0.02 ? 'GEAR UP' : 'GEAR ···');
      fsGear.className = state.gearFrac > 0.98 ? 'ok' : (state.gearFrac < 0.02 ? 'dim' : 'warn');
      fsFlaps.textContent = 'FLAPS ' + state.flaps;
      fsFlaps.className = state.flaps ? 'ok' : 'dim';
      fsBrake.textContent = state.parking ? 'PARK BRAKE' : 'BRAKES';
      fsBrake.className = (state.parking || state.brakeOn) ? 'bad' : 'dim';
      fsRev.className = flightInfo.reverse ? 'warn' : 'hide';
      fsVr.textContent = 'VR ' + Math.round(P.vr * 1.944);
      fsStall.className = flightInfo.stalled ? 'bad' : 'hide';
    }

    const now = performance.now();
    if (flightInfo.stalled && now - stallMsgT > 2500 && !crashedFlag.crashed) { stallMsgT = now; flashMessage('STALL — LOWER THE NOSE'); }
    if (flightInfo.overspeed && now - overMsgT > 3000 && !crashedFlag.crashed) { overMsgT = now; flashMessage('OVERSPEED'); }
    if (state.onGround && state.throttle > 0.6 && spd >= P.vr && !rotateCalled && !crashedFlag.crashed) { rotateCalled = true; flashMessage('ROTATE'); }
    if (spd < P.vr * 0.8 || !state.onGround && agl > 60) { if (spd < P.vr * 0.8) rotateCalled = false; }
  }

  // ================================================================
  // Animation loop — always renders; simulation only runs while playing
  // ================================================================
  const clock = new THREE.Clock();
  let menuOrbitT = 0;
  let simCrashed = false;

  // SKYBOUND_REPLAY_MODE_V1_RUNTIME — rolling flight-state capture and deterministic visual playback.
  const skyboundReplay = { buffer: [], sampleEvery: 50, lastSampleAt: 0, flightTime: 0, active: false, playing: false, clipStart: 0, clipEnd: 0, cursor: 0, liveSnapshot: null };
  const skyboundReplayUi = {};
  const skyboundReplayStateKeys = ['velocityScalar','throttle','pitchRate','rollRate','yawRate','flaps','gearFrac','gearDown','parking','brakeOn','onGround','assist'];
  const skyboundReplayFlightInfoKeys = ['alpha','aStall','vs','stalled','overspeed','reverse','gearWarn'];
  const skyboundReplayLauncher = document.createElement('button');
  skyboundReplayLauncher.id = 'skybound-replay-launcher';
  skyboundReplayLauncher.type = 'button';
  skyboundReplayLauncher.textContent = '↶ FLIGHT REPLAY';
  skyboundReplayLauncher.title = 'Open the last two minutes of flight replay';
  document.body.appendChild(skyboundReplayLauncher);
  const skyboundReplayPanel = document.createElement('section');
  skyboundReplayPanel.id = 'skybound-replay-panel';
  skyboundReplayPanel.setAttribute('aria-label','Flight replay controls');
  skyboundReplayPanel.innerHTML = `
    <div class="skybound-replay-head"><div class="skybound-replay-title">FLIGHT REPLAY</div><div class="skybound-replay-available" id="skybound-replay-available">BUFFER 00:00 / 02:00</div></div>
    <div class="skybound-replay-labelrow"><label for="skybound-replay-window">REPLAY WINDOW</label><strong id="skybound-replay-window-value">30 SEC</strong></div>
    <input id="skybound-replay-window" type="range" min="0" max="120" step="1" value="30" aria-label="Select seconds of flight to replay, from zero to 120 seconds">
    <div class="skybound-replay-labelrow"><label for="skybound-replay-timeline">TIMELINE · SCRUB TO ANY POINT</label><strong id="skybound-replay-time">00:00 / 00:30</strong></div>
    <input id="skybound-replay-timeline" type="range" min="0" max="1000" step="1" value="0" disabled aria-label="Scrub through replay">
    <div class="skybound-replay-actions"><button id="skybound-replay-start" class="primary" type="button" disabled>REPLAY SELECTED WINDOW</button><button id="skybound-replay-play" type="button" disabled>PAUSE REPLAY</button><button id="skybound-replay-return" type="button" disabled>RETURN TO LIVE FLIGHT</button><button id="skybound-replay-close" type="button">CLOSE</button></div>
    <div class="skybound-replay-footer"><span>SPACE: PLAY/PAUSE · ← / →: SEEK · ESC: RETURN LIVE</span><span id="skybound-replay-status">Fly for a moment to build the replay buffer.</span></div>`;
  document.body.appendChild(skyboundReplayPanel);
  skyboundReplayUi.available = document.getElementById('skybound-replay-available');
  skyboundReplayUi.window = document.getElementById('skybound-replay-window');
  skyboundReplayUi.windowValue = document.getElementById('skybound-replay-window-value');
  skyboundReplayUi.timeline = document.getElementById('skybound-replay-timeline');
  skyboundReplayUi.time = document.getElementById('skybound-replay-time');
  skyboundReplayUi.start = document.getElementById('skybound-replay-start');
  skyboundReplayUi.play = document.getElementById('skybound-replay-play');
  skyboundReplayUi.return = document.getElementById('skybound-replay-return');
  skyboundReplayUi.close = document.getElementById('skybound-replay-close');
  skyboundReplayUi.status = document.getElementById('skybound-replay-status');

  function skyboundReplayFormatTime(seconds) {
    const safe = Math.max(0, Math.floor(Number(seconds) || 0));
    return String(Math.floor(safe / 60)).padStart(2,'0') + ':' + String(safe % 60).padStart(2,'0');
  }
  function skyboundReplayAvailableSeconds() {
    const b = skyboundReplay.buffer;
    return b.length > 1 ? Math.min(120, Math.max(0, (b[b.length - 1].t - b[0].t) / 1000)) : 0;
  }
  function skyboundReplaySetStatus(message) {
    if (skyboundReplayUi.status) skyboundReplayUi.status.textContent = message;
  }
  function skyboundReplaySyncVisibility() {
    const visible = !!currentPlane && (gameState === 'playing' || skyboundReplay.active);
    document.body.classList.toggle('skybound-replay-flight', visible);
    if (!visible) document.body.classList.remove('skybound-replay-open');
  }
  function skyboundReplaySyncControls() {
    if (!skyboundReplayUi.window) return;
    const available = skyboundReplayAvailableSeconds();
    const selected = Number(skyboundReplayUi.window.value) || 0;
    skyboundReplayUi.available.textContent = 'BUFFER ' + skyboundReplayFormatTime(available) + ' / 02:00';
    skyboundReplayUi.windowValue.textContent = selected + ' SEC';
    skyboundReplayUi.window.disabled = skyboundReplay.active;
    skyboundReplayUi.start.disabled = !skyboundReplay.buffer.length;
    skyboundReplayUi.start.textContent = selected === 0 ? 'SHOW LATEST FRAME (0 SEC)' : 'REPLAY LAST ' + selected + ' SEC';
    skyboundReplayUi.play.disabled = !skyboundReplay.active || skyboundReplay.clipEnd - skyboundReplay.clipStart < 1;
    skyboundReplayUi.play.textContent = skyboundReplay.playing ? 'PAUSE REPLAY' : 'PLAY / RESUME';
    skyboundReplayUi.return.disabled = !skyboundReplay.active;
    skyboundReplayUi.timeline.disabled = !skyboundReplay.active || skyboundReplay.clipEnd - skyboundReplay.clipStart < 1;
    const span = Math.max(0, skyboundReplay.clipEnd - skyboundReplay.clipStart);
    const elapsed = Math.max(0, Math.min(span, skyboundReplay.cursor - skyboundReplay.clipStart));
    skyboundReplayUi.timeline.value = span > 0 ? String(Math.round(elapsed / span * 1000)) : '0';
    skyboundReplayUi.time.textContent = skyboundReplayFormatTime(elapsed / 1000) + ' / ' + skyboundReplayFormatTime(span / 1000);
  }
  function skyboundReplayCaptureFrame(t) {
    const p = state.position, v = state.vel;
    return {
      t, p:[p.x,p.y,p.z], q:[quat.x,quat.y,quat.z,quat.w], v:[v.x,v.y,v.z],
      scalar:state.velocityScalar, throttle:state.throttle, pitchRate:state.pitchRate, rollRate:state.rollRate, yawRate:state.yawRate,
      flaps:state.flaps, gearDown:state.gearDown, gearFrac:state.gearFrac, parking:state.parking, brakeOn:state.brakeOn, onGround:state.onGround, assist:state.assist,
      propZ:currentPlane && currentPlane.propGroup ? currentPlane.propGroup.rotation.z : 0,
      info:{alpha:flightInfo.alpha,aStall:flightInfo.aStall,vs:flightInfo.vs,stalled:flightInfo.stalled,overspeed:flightInfo.overspeed,reverse:flightInfo.reverse,gearWarn:flightInfo.gearWarn},
      crashed:crashedFlag.crashed
    };
  }
  function skyboundReplayRecord(dt) {
    if (!currentPlane || skyboundReplay.active || gameState !== 'playing') return;
    skyboundReplay.flightTime += dt * 1000;
    if (skyboundReplay.flightTime - skyboundReplay.lastSampleAt < skyboundReplay.sampleEvery && skyboundReplay.buffer.length) return;
    skyboundReplay.lastSampleAt = skyboundReplay.flightTime;
    skyboundReplay.buffer.push(skyboundReplayCaptureFrame(skyboundReplay.flightTime));
    const cutoff = skyboundReplay.flightTime - 120000;
    while (skyboundReplay.buffer.length > 1 && skyboundReplay.buffer[0].t < cutoff) skyboundReplay.buffer.shift();
    skyboundReplaySyncControls();
  }
  function skyboundReplayCaptureSnapshot() {
    const values = {};
    skyboundReplayStateKeys.forEach(k => values[k] = state[k]);
    const info = {};
    skyboundReplayFlightInfoKeys.forEach(k => info[k] = flightInfo[k]);
    return { p:[state.position.x,state.position.y,state.position.z], q:[quat.x,quat.y,quat.z,quat.w], v:[state.vel.x,state.vel.y,state.vel.z], values, info, crashed:crashedFlag.crashed, propZ:currentPlane && currentPlane.propGroup ? currentPlane.propGroup.rotation.z : 0 };
  }
  function skyboundReplayApplySnapshot(snap) {
    if (!snap || !currentPlane) return;
    state.position.set(snap.p[0],snap.p[1],snap.p[2]); state.vel.set(snap.v[0],snap.v[1],snap.v[2]);
    quat.set(snap.q[0],snap.q[1],snap.q[2],snap.q[3]);
    Object.keys(snap.values).forEach(k => state[k] = snap.values[k]);
    Object.keys(snap.info).forEach(k => flightInfo[k] = snap.info[k]);
    crashedFlag.crashed = snap.crashed;
    currentPlane.group.position.copy(state.position); currentPlane.group.quaternion.copy(quat);
    if (currentPlane.propGroup) currentPlane.propGroup.rotation.z = snap.propZ;
    if (currentPlane.gearGroup) { currentPlane.gearGroup.scale.y = 0.04 + 0.96 * state.gearFrac; currentPlane.gearGroup.visible = state.gearFrac > 0.02; }
  }
  function skyboundReplayApplyFrameAt(t) {
    const b = skyboundReplay.buffer;
    if (!b.length || !currentPlane) return;
    if (t <= b[0].t) { skyboundReplayApplyFrame(b[0]); return; }
    if (t >= b[b.length - 1].t) { skyboundReplayApplyFrame(b[b.length - 1]); return; }
    let lo = 0, hi = b.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (b[mid].t <= t) lo = mid; else hi = mid; }
    const a = b[lo], z = b[hi], f = Math.max(0,Math.min(1,(t-a.t)/(z.t-a.t || 1)));
    skyboundReplayApplyInterpolatedFrame(a,z,f);
  }
  function skyboundReplayApplyInterpolatedFrame(a,b,f) {
    const mix = (x,y) => x + (y-x)*f;
    state.position.set(mix(a.p[0],b.p[0]),mix(a.p[1],b.p[1]),mix(a.p[2],b.p[2]));
    state.vel.set(mix(a.v[0],b.v[0]),mix(a.v[1],b.v[1]),mix(a.v[2],b.v[2]));
    quat.set(a.q[0],a.q[1],a.q[2],a.q[3]).slerp(new THREE.Quaternion(b.q[0],b.q[1],b.q[2],b.q[3]),f);
    state.velocityScalar=mix(a.scalar,b.scalar); state.throttle=mix(a.throttle,b.throttle);
    state.pitchRate=mix(a.pitchRate,b.pitchRate); state.rollRate=mix(a.rollRate,b.rollRate); state.yawRate=mix(a.yawRate,b.yawRate);
    state.flaps=f<0.5?a.flaps:b.flaps; state.gearDown=f<0.5?a.gearDown:b.gearDown; state.gearFrac=mix(a.gearFrac,b.gearFrac);
    state.parking=f<0.5?a.parking:b.parking; state.brakeOn=f<0.5?a.brakeOn:b.brakeOn; state.onGround=f<0.5?a.onGround:b.onGround; state.assist=f<0.5?a.assist:b.assist;
    skyboundReplaySetFlightInfo(f<0.5?a.info:b.info); crashedFlag.crashed=f<0.5?a.crashed:b.crashed;
    if (currentPlane) {
      currentPlane.group.position.copy(state.position); currentPlane.group.quaternion.copy(quat);
      if (currentPlane.propGroup) currentPlane.propGroup.rotation.z=mix(a.propZ,b.propZ);
      if (currentPlane.gearGroup) { currentPlane.gearGroup.scale.y=0.04+0.96*state.gearFrac; currentPlane.gearGroup.visible=state.gearFrac>0.02; }
    }
  }
  function skyboundReplayApplyFrame(frame) {
    if (!frame || !currentPlane) return;
    state.position.set(frame.p[0],frame.p[1],frame.p[2]); state.vel.set(frame.v[0],frame.v[1],frame.v[2]);
    quat.set(frame.q[0],frame.q[1],frame.q[2],frame.q[3]);
    state.velocityScalar=frame.scalar; state.throttle=frame.throttle; state.pitchRate=frame.pitchRate; state.rollRate=frame.rollRate; state.yawRate=frame.yawRate;
    state.flaps=frame.flaps; state.gearDown=frame.gearDown; state.gearFrac=frame.gearFrac; state.parking=frame.parking; state.brakeOn=frame.brakeOn; state.onGround=frame.onGround; state.assist=frame.assist;
    skyboundReplaySetFlightInfo(frame.info); crashedFlag.crashed=frame.crashed;
    currentPlane.group.position.copy(state.position); currentPlane.group.quaternion.copy(quat);
    if (currentPlane.propGroup) currentPlane.propGroup.rotation.z=frame.propZ;
    if (currentPlane.gearGroup) { currentPlane.gearGroup.scale.y=0.04+0.96*state.gearFrac; currentPlane.gearGroup.visible=state.gearFrac>0.02; }
  }
  function skyboundReplaySetFlightInfo(info) { if (!info) return; skyboundReplayFlightInfoKeys.forEach(k => flightInfo[k]=info[k]); }
  function skyboundReplayStart() {
    if (!skyboundReplay.buffer.length) { skyboundReplaySetStatus('No flight data recorded yet. Start flying for a few seconds first.'); return; }
    if (skyboundReplay.active) skyboundReplayExit();
    const newest = skyboundReplay.buffer[skyboundReplay.buffer.length - 1];
    const requested = Math.max(0,Math.min(120,Number(skyboundReplayUi.window.value)||0));
    skyboundReplay.clipEnd = newest.t;
    skyboundReplay.clipStart = Math.max(skyboundReplay.buffer[0].t, newest.t - requested * 1000);
    skyboundReplay.cursor = skyboundReplay.clipStart;
    skyboundReplay.liveSnapshot = skyboundReplayCaptureSnapshot();
    skyboundReplay.active = true;
    skyboundReplay.playing = skyboundReplay.clipEnd - skyboundReplay.clipStart > 1;
    Object.keys(keys).forEach(k => keys[k] = false);
    Object.assign(touchIn,{pitch:0,roll:0,yaw:0,brake:false,reverse:false});
    document.body.classList.add('skybound-replay-open');
    skyboundReplayApplyFrameAt(skyboundReplay.cursor);
    const played = (skyboundReplay.clipEnd - skyboundReplay.clipStart) / 1000;
    if (requested === 0) skyboundReplaySetStatus('Instant snapshot of the latest recorded flight frame.');
    else if (played + 0.2 < requested) skyboundReplaySetStatus('Only ' + skyboundReplayFormatTime(played) + ' has been recorded so far; replaying all available history.');
    else skyboundReplaySetStatus('Playing the last ' + requested + ' seconds of recorded flight.');
    skyboundReplaySyncControls();
  }
  function skyboundReplayTogglePlay() {
    if (!skyboundReplay.active) { skyboundReplayStart(); return; }
    if (skyboundReplay.clipEnd - skyboundReplay.clipStart < 1) { skyboundReplaySetStatus('The 0-second selection is a single-frame snapshot; select a longer window for motion.'); return; }
    if (!skyboundReplay.playing && skyboundReplay.cursor >= skyboundReplay.clipEnd - 1) skyboundReplay.cursor = skyboundReplay.clipStart;
    skyboundReplay.playing = !skyboundReplay.playing;
    skyboundReplaySetStatus(skyboundReplay.playing ? 'Replay playing at 1× speed.' : 'Replay paused. Drag the timeline to scrub.');
    skyboundReplaySyncControls();
  }
  function skyboundReplaySeekFromSlider() {
    if (!skyboundReplay.active) return;
    const span = skyboundReplay.clipEnd - skyboundReplay.clipStart;
    skyboundReplay.cursor = skyboundReplay.clipStart + span * (Number(skyboundReplayUi.timeline.value) / 1000);
    skyboundReplay.playing = false;
    skyboundReplayApplyFrameAt(skyboundReplay.cursor);
    skyboundReplaySetStatus('Replay paused at selected timeline position.');
    skyboundReplaySyncControls();
  }
  function skyboundReplayAdvance(dt) {
    if (!skyboundReplay.active) return;
    if (skyboundReplay.playing) {
      skyboundReplay.cursor = Math.min(skyboundReplay.clipEnd, skyboundReplay.cursor + dt * 1000);
      if (skyboundReplay.cursor >= skyboundReplay.clipEnd) {
        skyboundReplay.playing = false;
        skyboundReplaySetStatus('Replay complete. Return to the live flight or replay the selected window again.');
      }
    }
    skyboundReplayApplyFrameAt(skyboundReplay.cursor);
    skyboundReplaySyncControls();
  }
  function skyboundReplayExit() {
    if (!skyboundReplay.active) { document.body.classList.remove('skybound-replay-open'); return; }
    skyboundReplay.active = false; skyboundReplay.playing = false;
    const snap = skyboundReplay.liveSnapshot;
    skyboundReplay.liveSnapshot = null;
    if (snap) skyboundReplayApplySnapshot(snap);
    Object.keys(keys).forEach(k => keys[k] = false);
    Object.assign(touchIn,{pitch:0,roll:0,yaw:0,brake:false,reverse:false});
    document.body.classList.remove('skybound-replay-open');
    skyboundReplaySetStatus('Returned to the live flight at the same position and controls.');
    skyboundReplaySyncControls();
  }
  function skyboundReplayClearHistory() {
    skyboundReplay.active = false; skyboundReplay.playing = false; skyboundReplay.liveSnapshot = null;
    skyboundReplay.buffer.length = 0; skyboundReplay.lastSampleAt = 0; skyboundReplay.flightTime = 0;
    document.body.classList.remove('skybound-replay-open');
    skyboundReplaySetStatus('New flight: recording a fresh two-minute replay buffer.');
    skyboundReplaySyncControls();
  }
  skyboundReplayLauncher.addEventListener('click', () => { document.body.classList.toggle('skybound-replay-open'); skyboundReplaySyncControls(); });
  skyboundReplayUi.window.addEventListener('input', skyboundReplaySyncControls);
  skyboundReplayUi.timeline.addEventListener('input', skyboundReplaySeekFromSlider);
  skyboundReplayUi.start.addEventListener('click', skyboundReplayStart);
  skyboundReplayUi.play.addEventListener('click', skyboundReplayTogglePlay);
  skyboundReplayUi.return.addEventListener('click', skyboundReplayExit);
  skyboundReplayUi.close.addEventListener('click', () => document.body.classList.remove('skybound-replay-open'));
  skyboundReplayPanel.addEventListener('click', ev => ev.stopPropagation());
  skyboundReplaySyncControls();

  // SKYBOUND_CONTROLLER_SUPPORT_V1_RUNTIME — editable keyboard binds + Gamepad API input.
  const skyboundControllerDefaults = {
    keyboard: { pitchUp:'KeyS', pitchDown:'KeyW', rollLeft:'KeyA', rollRight:'KeyD', yawLeft:'KeyQ', yawRight:'KeyE', throttleUp:'ShiftLeft', throttleDown:'ControlLeft', wheelBrake:'KeyB', parkingBrake:'KeyX', reverseThrust:'KeyZ', flapsUp:'KeyV', flapsDown:'KeyF', gearToggle:'KeyG', switchCamera:'KeyC', restartFlight:'KeyR', toggleMap:'KeyM', toggleReplay:'KeyP' },
    axes: { pitch:1, roll:0, yaw:2, invertPitch:true, invertRoll:false, invertYaw:false },
    buttons: { pitchUp:-1, pitchDown:-1, rollLeft:-1, rollRight:-1, yawLeft:-1, yawRight:-1, throttleUp:7, throttleDown:6, wheelBrake:0, parkingBrake:1, reverseThrust:2, flapsUp:5, flapsDown:4, gearToggle:3, switchCamera:9, restartFlight:8, toggleMap:10, toggleReplay:11 }
  };
  const skyboundControllerActionInfo = [
    ['pitchUp','Pitch up'],['pitchDown','Pitch down'],['rollLeft','Roll left'],['rollRight','Roll right'],['yawLeft','Yaw left'],['yawRight','Yaw right'],
    ['throttleUp','Increase throttle'],['throttleDown','Decrease throttle'],['wheelBrake','Wheel brakes (hold)'],['parkingBrake','Parking brake (toggle)'],['reverseThrust','Reverse thrust (hold)'],
    ['flapsUp','Flaps up / retract'],['flapsDown','Flaps down / extend'],['gearToggle','Landing gear (toggle)'],['switchCamera','Switch camera'],['restartFlight','Restart flight'],['toggleMap','Toggle navigation map'],['toggleReplay','Toggle replay panel']
  ];
  const skyboundControllerCanonicalKeys = { pitchUp:'KeyS', pitchDown:'KeyW', rollLeft:'KeyA', rollRight:'KeyD', yawLeft:'KeyQ', yawRight:'KeyE', throttleUp:'ShiftLeft', throttleDown:'ControlLeft', wheelBrake:'KeyB', parkingBrake:'KeyX', reverseThrust:'KeyZ', flapsUp:'KeyV', flapsDown:'KeyF', gearToggle:'KeyG', switchCamera:'KeyC', restartFlight:'KeyR', toggleMap:'KeyM', toggleReplay:'KeyP' };
  const skyboundControllerLegacyCodes = new Set(['KeyW','KeyS','KeyA','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','ControlLeft','ControlRight','KeyB','Space','KeyX','KeyZ','KeyF','KeyV','KeyG','KeyC','KeyR','KeyM']);
  const skyboundControllerStorageKey = 'skybound-systems-flight-controls-v1';
  function skyboundControllerCloneDefaults() {
    return { keyboard:Object.assign({},skyboundControllerDefaults.keyboard), axes:Object.assign({},skyboundControllerDefaults.axes), buttons:Object.assign({},skyboundControllerDefaults.buttons) };
  }
  function skyboundControllerLoadSettings() {
    const base = skyboundControllerCloneDefaults();
    try {
      const saved = JSON.parse(localStorage.getItem(skyboundControllerStorageKey) || 'null');
      if (saved && typeof saved === 'object') {
        Object.assign(base.keyboard, saved.keyboard || {});
        Object.assign(base.axes, saved.axes || {});
        Object.assign(base.buttons, saved.buttons || {});
      }
    } catch (_) {}
    Object.keys(base.axes).forEach(k => { if (k === 'invertPitch' || k === 'invertRoll' || k === 'invertYaw') base.axes[k] = !!base.axes[k]; else base.axes[k] = Number.isFinite(Number(base.axes[k])) ? Number(base.axes[k]) : -1; });
    Object.keys(base.buttons).forEach(k => { base.buttons[k] = Number.isFinite(Number(base.buttons[k])) ? Number(base.buttons[k]) : -1; });
    return base;
  }
  let skyboundControllerSettings = skyboundControllerLoadSettings();
  const skyboundControllerAxes = { pitch:0, roll:0, yaw:0 };
  const skyboundControllerState = { throttleUp:false, throttleDown:false, wheelBrake:false, reverseThrust:false };
  const skyboundControllerPreviousButtons = {};
  const skyboundControllerPhysicalDown = {};
  let skyboundControllerCaptureAction = null;
  let skyboundControllerLastPad = null;
  let skyboundControllerStorageAvailable = true;
  const skyboundControllerLauncher = document.createElement('button');
  skyboundControllerLauncher.id = 'skybound-controller-launcher';
  skyboundControllerLauncher.type = 'button';
  skyboundControllerLauncher.textContent = '⚙ CONTROLS';
  skyboundControllerLauncher.title = 'Configure keyboard controls and gamepad mappings';
  document.body.appendChild(skyboundControllerLauncher);
  const skyboundControllerPanel = document.createElement('section');
  skyboundControllerPanel.id = 'skybound-controller-panel';
  skyboundControllerPanel.setAttribute('aria-label','Keyboard and controller settings');
  skyboundControllerPanel.innerHTML = '<header class="skybound-controller-head"><div><div class="skybound-controller-title">FLIGHT CONTROLS</div><div class="skybound-controller-subtitle">KEYBOARD REMAPPING · GAMEPAD AXES · BUTTON MAPPING</div></div><button type="button" id="skybound-controller-close" aria-label="Close controls">✕</button></header><div class="skybound-controller-status" id="skybound-controller-pad-status">Checking for a connected gamepad…</div><div class="skybound-controller-tabs"><button type="button" class="active" data-tab="keyboard">KEYBOARD</button><button type="button" data-tab="gamepad">CONTROLLER</button></div><div class="skybound-controller-section active" id="skybound-controller-keyboard"><p class="skybound-controller-help">Choose BIND, then press the key you want. Defaults are shown until changed. Replay uses P to open/close its panel; while replay is playing, Space and the arrow keys retain replay functions.</p><div id="skybound-controller-key-list" class="skybound-controller-key-list"></div></div><div class="skybound-controller-section" id="skybound-controller-gamepad"><p class="skybound-controller-help">Connect a controller before opening this tab. Left-stick horizontal = roll, left-stick vertical = pitch, and right-stick horizontal = yaw by default. Select any available axis or button for each control.</p><div class="skybound-controller-subhead">ANALOG AXES</div><div id="skybound-controller-axis-list" class="skybound-controller-axis-list"></div><div class="skybound-controller-subhead">BUTTON BINDINGS</div><div id="skybound-controller-button-list" class="skybound-controller-button-list"></div></div><footer class="skybound-controller-footer"><span id="skybound-controller-message">Bindings apply immediately.</span><div><button type="button" id="skybound-controller-reset">RESTORE DEFAULTS</button><button type="button" id="skybound-controller-done" class="primary">DONE</button></div></footer>';
  document.body.appendChild(skyboundControllerPanel);
  const skyboundControllerPadStatus = document.getElementById('skybound-controller-pad-status');
  const skyboundControllerMessage = document.getElementById('skybound-controller-message');
  const skyboundControllerKeyList = document.getElementById('skybound-controller-key-list');
  const skyboundControllerAxisList = document.getElementById('skybound-controller-axis-list');
  const skyboundControllerButtonList = document.getElementById('skybound-controller-button-list');
  const skyboundControllerAxisLabels = ['Axis 0 · Left stick X','Axis 1 · Left stick Y','Axis 2 · Right stick X','Axis 3 · Right stick Y','Axis 4','Axis 5','Axis 6','Axis 7'];
  const skyboundControllerButtonLabels = ['Button 0 · A / Cross','Button 1 · B / Circle','Button 2 · X / Square','Button 3 · Y / Triangle','Button 4 · LB / L1','Button 5 · RB / R1','Button 6 · LT / L2','Button 7 · RT / R2','Button 8 · Back / Select','Button 9 · Start','Button 10 · L-stick click','Button 11 · R-stick click','Button 12 · D-pad up','Button 13 · D-pad down','Button 14 · D-pad left','Button 15 · D-pad right','Button 16 · Home'];
  function skyboundControllerKeyLabel(code) {
    if (!code) return 'Unassigned';
    if (code === 'ShiftLeft') return 'Left Shift'; if (code === 'ShiftRight') return 'Right Shift';
    if (code === 'ControlLeft') return 'Left Ctrl'; if (code === 'ControlRight') return 'Right Ctrl';
    if (code === 'AltLeft') return 'Left Alt'; if (code === 'AltRight') return 'Right Alt';
    if (code === 'Space') return 'Space'; if (code.indexOf('Arrow') === 0) return code.slice(5);
    if (code.indexOf('Key') === 0) return code.slice(3); if (code.indexOf('Digit') === 0) return code.slice(5);
    if (code.indexOf('Numpad') === 0) return 'Num ' + code.slice(6);
    return code;
  }
  function skyboundControllerSave() {
    try { localStorage.setItem(skyboundControllerStorageKey, JSON.stringify(skyboundControllerSettings)); skyboundControllerStorageAvailable = true; }
    catch (_) { skyboundControllerStorageAvailable = false; }
    skyboundControllerMessage.textContent = skyboundControllerStorageAvailable ? 'Bindings saved in this browser.' : 'Bindings active for this session; browser storage is unavailable.';
  }
  function skyboundControllerSetTab(name) {
    skyboundControllerPanel.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    document.getElementById('skybound-controller-keyboard').classList.toggle('active', name === 'keyboard');
    document.getElementById('skybound-controller-gamepad').classList.toggle('active', name === 'gamepad');
  }
  function skyboundControllerBuildKeyboardRows() {
    skyboundControllerKeyList.innerHTML = '';
    skyboundControllerActionInfo.forEach(item => {
      const row = document.createElement('div'); row.className = 'skybound-controller-row';
      const label = document.createElement('label'); label.textContent = item[1];
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'skybound-controller-bind'; btn.dataset.action = item[0];
      btn.textContent = skyboundControllerKeyLabel(skyboundControllerSettings.keyboard[item[0]]);
      btn.addEventListener('click', () => {
        skyboundControllerCaptureAction = item[0];
        skyboundControllerMessage.textContent = 'Press a key for “' + item[1] + '”… (Esc cancels)';
        skyboundControllerKeyList.querySelectorAll('[data-action]').forEach(b => b.classList.toggle('listening', b.dataset.action === item[0]));
        btn.textContent = 'PRESS A KEY…';
      });
      row.append(label,btn); skyboundControllerKeyList.appendChild(row);
    });
  }
  function skyboundControllerSelect(labelText, value, options, onChange) {
    const wrap = document.createElement('label'); wrap.className = 'skybound-controller-select-row';
    const text = document.createElement('span'); text.textContent = labelText;
    const select = document.createElement('select');
    options.forEach(o => { const option = document.createElement('option'); option.value = String(o.value); option.textContent = o.label; select.appendChild(option); });
    select.value = String(value); select.addEventListener('change', () => onChange(select.value)); wrap.append(text,select); return wrap;
  }
  function skyboundControllerBuildGamepadRows() {
    skyboundControllerAxisList.innerHTML = '';
    const axisOptions = [{value:-1,label:'Not assigned'}].concat(skyboundControllerAxisLabels.map((label,i)=>({value:i,label})));
    [['pitch','Pitch axis (nose)','invertPitch'],['roll','Roll axis (bank)','invertRoll'],['yaw','Yaw axis (rudder)','invertYaw']].forEach(item => {
      const row = document.createElement('div'); row.className = 'skybound-controller-axis-row';
      row.appendChild(skyboundControllerSelect(item[1],skyboundControllerSettings.axes[item[0]],axisOptions,v=>{skyboundControllerSettings.axes[item[0]]=Number(v);skyboundControllerSave();}));
      const invertLabel = document.createElement('label'); invertLabel.className = 'skybound-controller-invert';
      const checkbox = document.createElement('input'); checkbox.type='checkbox'; checkbox.checked=!!skyboundControllerSettings.axes[item[2]];
      checkbox.addEventListener('change',()=>{skyboundControllerSettings.axes[item[2]]=checkbox.checked;skyboundControllerSave();});
      invertLabel.append(checkbox,document.createTextNode('Invert')); row.appendChild(invertLabel); skyboundControllerAxisList.appendChild(row);
    });
    skyboundControllerButtonList.innerHTML = '';
    const buttonOptions = [{value:-1,label:'Not assigned'}].concat(skyboundControllerButtonLabels.map((label,i)=>({value:i,label})));
    skyboundControllerActionInfo.forEach(item => {
      const wrap = skyboundControllerSelect(item[1],skyboundControllerSettings.buttons[item[0]],buttonOptions,v=>{skyboundControllerSettings.buttons[item[0]]=Number(v);skyboundControllerSave();});
      wrap.classList.add('skybound-controller-button-row'); skyboundControllerButtonList.appendChild(wrap);
    });
  }
  function skyboundControllerRefreshBindings() { skyboundControllerBuildKeyboardRows(); skyboundControllerBuildGamepadRows(); }
  function skyboundControllerDispatch(code,type) {
    document.dispatchEvent(new KeyboardEvent(type,{code:code,bubbles:true,cancelable:true}));
  }
  function skyboundControllerTriggerAction(action) {
    if (gameState !== 'playing' || (typeof skyboundReplay !== 'undefined' && skyboundReplay.active)) return;
    const code = skyboundControllerCanonicalKeys[action];
    if (!code) return;
    skyboundControllerDispatch(code,'keydown'); skyboundControllerDispatch(code,'keyup');
  }
  function skyboundControllerInPanel(target) { return !!(target && target.closest && target.closest('#skybound-controller-panel')); }
  window.addEventListener('keydown', function(e) {
    if (!e.isTrusted) return;
    if (skyboundControllerCaptureAction) {
      if (e.code === 'Escape') {
        skyboundControllerCaptureAction = null; skyboundControllerRefreshBindings(); skyboundControllerMessage.textContent = 'Binding cancelled.'; e.preventDefault(); e.stopImmediatePropagation(); return;
      }
      if (e.repeat || !e.code) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      const action = skyboundControllerCaptureAction; skyboundControllerCaptureAction = null;
      Object.keys(skyboundControllerSettings.keyboard).forEach(k => { if (k !== action && skyboundControllerSettings.keyboard[k] === e.code) skyboundControllerSettings.keyboard[k] = ''; });
      skyboundControllerSettings.keyboard[action] = e.code; skyboundControllerSave(); skyboundControllerRefreshBindings(); e.preventDefault(); e.stopImmediatePropagation(); return;
    }
    if (typeof skyboundReplay !== 'undefined' && skyboundReplay.active && ['Escape','Space','ArrowLeft','ArrowRight'].includes(e.code)) return;
    const action = Object.keys(skyboundControllerSettings.keyboard).find(k => skyboundControllerSettings.keyboard[k] === e.code);
    const legacy = skyboundControllerLegacyCodes.has(e.code);
    if (skyboundControllerInPanel(e.target)) { if (action || legacy) { e.preventDefault(); e.stopImmediatePropagation(); } return; }
    if (!action && !legacy) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!action || e.repeat || skyboundControllerPhysicalDown[e.code]) return;
    skyboundControllerPhysicalDown[e.code] = action;
    if (gameState === 'playing' && !(typeof skyboundReplay !== 'undefined' && skyboundReplay.active)) skyboundControllerDispatch(skyboundControllerCanonicalKeys[action],'keydown');
  }, true);
  window.addEventListener('keyup', function(e) {
    if (!e.isTrusted) return;
    const wasDown = skyboundControllerPhysicalDown[e.code];
    const action = wasDown || Object.keys(skyboundControllerSettings.keyboard).find(k => skyboundControllerSettings.keyboard[k] === e.code);
    const legacy = skyboundControllerLegacyCodes.has(e.code);
    if (skyboundControllerInPanel(e.target) && !wasDown) { if (action || legacy) { e.preventDefault(); e.stopImmediatePropagation(); } return; }
    if (!action && !legacy) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!action) return;
    delete skyboundControllerPhysicalDown[e.code];
    if (skyboundControllerCanonicalKeys[action]) skyboundControllerDispatch(skyboundControllerCanonicalKeys[action],'keyup');
  }, true);
  window.addEventListener('blur', () => {
    Object.keys(skyboundControllerPhysicalDown).forEach(code => { const action=skyboundControllerPhysicalDown[code]; if(action) skyboundControllerDispatch(skyboundControllerCanonicalKeys[action],'keyup'); delete skyboundControllerPhysicalDown[code]; });
    skyboundControllerAxes.pitch=skyboundControllerAxes.roll=skyboundControllerAxes.yaw=0;
    Object.keys(skyboundControllerState).forEach(k=>skyboundControllerState[k]=false);
  });
  window.addEventListener('keydown', function(e) {
    if (e.code !== 'KeyP' || e.repeat || e.target && e.target.closest && e.target.closest('#skybound-controller-panel')) return;
    if (typeof skyboundReplay !== 'undefined' && skyboundReplay.active) return;
    document.body.classList.toggle('skybound-replay-open');
    if (typeof skyboundReplaySyncControls === 'function') skyboundReplaySyncControls();
  });
  function skyboundControllerReadAxis(pad,index,invert) {
    if (index < 0 || !pad.axes || index >= pad.axes.length) return 0;
    let v = Number(pad.axes[index]) || 0;
    const dead = 0.14; if (Math.abs(v) < dead) v = 0; else v = Math.sign(v) * Math.pow((Math.abs(v)-dead)/(1-dead),1.35);
    return v * (invert ? -1 : 1);
  }
  function skyboundControllerButtonHeld(pad,action) {
    const index = Number(skyboundControllerSettings.buttons[action]);
    if (!pad || index < 0 || !pad.buttons || !pad.buttons[index]) return false;
    const b = pad.buttons[index];
    return !!b.pressed || (Number(b.value) || 0) > ((index === 6 || index === 7) ? 0.22 : 0.55);
  }
  function skyboundControllerPoll() {
    let pad = null;
    try {
      if (navigator.getGamepads) {
        const pads = navigator.getGamepads();
        for (let i=0;i<pads.length;i++) if (pads[i] && pads[i].connected) { pad=pads[i]; break; }
      }
    } catch (_) {}
    skyboundControllerLastPad = pad;
    if (pad) skyboundControllerPadStatus.textContent = 'CONNECTED · ' + pad.id + ' · ' + (pad.buttons ? pad.buttons.length : 0) + ' buttons · ' + (pad.axes ? pad.axes.length : 0) + ' axes';
    else skyboundControllerPadStatus.textContent = 'NO GAMEPAD DETECTED · Connect a controller and press a button';
    const blocked = !pad || gameState !== 'playing' || (typeof skyboundReplay !== 'undefined' && skyboundReplay.active) || skyboundControllerPanel.classList.contains('open');
    const ax = skyboundControllerSettings.axes;
    skyboundControllerAxes.pitch = blocked ? 0 : skyboundControllerReadAxis(pad,Number(ax.pitch),!!ax.invertPitch);
    skyboundControllerAxes.roll = blocked ? 0 : skyboundControllerReadAxis(pad,Number(ax.roll),!!ax.invertRoll);
    skyboundControllerAxes.yaw = blocked ? 0 : skyboundControllerReadAxis(pad,Number(ax.yaw),!!ax.invertYaw);
    const buttonAxis = { pitchUp:1,pitchDown:-1,rollRight:1,rollLeft:-1,yawRight:1,yawLeft:-1 };
    Object.keys(buttonAxis).forEach(action => { if (!blocked && skyboundControllerButtonHeld(pad,action)) { if(action.indexOf('pitch')===0) skyboundControllerAxes.pitch += buttonAxis[action]; else if(action.indexOf('roll')===0) skyboundControllerAxes.roll += buttonAxis[action]; else skyboundControllerAxes.yaw += buttonAxis[action]; } });
    skyboundControllerAxes.pitch = Math.max(-1,Math.min(1,skyboundControllerAxes.pitch));
    skyboundControllerAxes.roll = Math.max(-1,Math.min(1,skyboundControllerAxes.roll));
    skyboundControllerAxes.yaw = Math.max(-1,Math.min(1,skyboundControllerAxes.yaw));
    skyboundControllerState.throttleUp = !blocked && skyboundControllerButtonHeld(pad,'throttleUp');
    skyboundControllerState.throttleDown = !blocked && skyboundControllerButtonHeld(pad,'throttleDown');
    skyboundControllerState.wheelBrake = !blocked && skyboundControllerButtonHeld(pad,'wheelBrake');
    skyboundControllerState.reverseThrust = !blocked && skyboundControllerButtonHeld(pad,'reverseThrust');
    const tapActions = ['parkingBrake','flapsUp','flapsDown','gearToggle','switchCamera','restartFlight','toggleMap','toggleReplay'];
    tapActions.forEach(action => {
      const held = !!pad && skyboundControllerButtonHeld(pad,action);
      if (held && !skyboundControllerPreviousButtons[action] && !blocked) skyboundControllerTriggerAction(action);
      skyboundControllerPreviousButtons[action] = held;
    });
  }
  skyboundControllerLauncher.addEventListener('click', () => { skyboundControllerPanel.classList.toggle('open'); skyboundControllerCaptureAction=null; });
  document.getElementById('skybound-controller-close').addEventListener('click',()=>skyboundControllerPanel.classList.remove('open'));
  document.getElementById('skybound-controller-done').addEventListener('click',()=>skyboundControllerPanel.classList.remove('open'));
  skyboundControllerPanel.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>skyboundControllerSetTab(b.dataset.tab)));
  document.getElementById('skybound-controller-reset').addEventListener('click',()=>{skyboundControllerSettings=skyboundControllerCloneDefaults();skyboundControllerSave();skyboundControllerRefreshBindings();skyboundControllerMessage.textContent='Default keyboard and controller bindings restored.';});
  skyboundControllerRefreshBindings();
  
  let adaptiveSampleSeconds = 0;
  let adaptiveSampleFrames = 0;
  let adaptiveSlowSamples = 0;
  let adaptiveFastSamples = 0;
  function updateAdaptiveResolution(dt) {
    if (!adaptiveResolutionEnabled) return;
    adaptiveSampleSeconds += dt;
    adaptiveSampleFrames++;
    if (adaptiveSampleSeconds < 2.0) return;
    const fps = adaptiveSampleFrames / Math.max(0.001, adaptiveSampleSeconds);
    adaptiveSampleSeconds = 0;
    adaptiveSampleFrames = 0;
    if (fps < 27) {
      adaptiveSlowSamples++;
      adaptiveFastSamples = 0;
    } else if (fps > 46) {
      adaptiveFastSamples++;
      adaptiveSlowSamples = 0;
    } else {
      adaptiveSlowSamples = 0;
      adaptiveFastSamples = 0;
    }
    let changed = false;
    if (adaptiveSlowSamples >= 2 && adaptiveResolutionScale > 0.62) {
      adaptiveResolutionScale = Math.max(0.62, adaptiveResolutionScale - 0.08);
      adaptiveSlowSamples = 0;
      changed = true;
    } else if (adaptiveFastSamples >= 3 && adaptiveResolutionScale < 1) {
      adaptiveResolutionScale = Math.min(1, adaptiveResolutionScale + 0.04);
      adaptiveFastSamples = 0;
      changed = true;
    }
    if (changed) applyRenderResolution();
  }

  function animate() {
    if (simCrashed) return;
    requestAnimationFrame(animate);
    try {
    const dt = Math.min(clock.getDelta(), 0.05);

    skyboundControllerPoll();
    skyboundReplaySyncVisibility();
    if (gameState === 'playing') {
      if (skyboundReplay.active) skyboundReplayAdvance(dt);
      else { if (!crashedFlag.crashed) updateFlight(dt); skyboundReplayRecord(dt); }
      updateCamera(dt);
      updateHUD();
      if (currentPlane && currentPlane.propGroup && !skyboundReplay.active) {
        currentPlane.propGroup.rotation.z += dt * (6 + state.throttle * 40);
      }
      if (currentPlane && currentPlane.afterburners) {
        const t = state.throttle, tNow = performance.now() * 0.001;
        currentPlane.afterburners.forEach((f) => {
          const th = f.threshold === undefined ? 0.08 : f.threshold;
          const on = t > th && !crashedFlag.crashed;
          const k = f.threshold === undefined ? t : (t - th) / (1 - th);       // 0..1 across the reheat range
          f.outer.visible = f.inner.visible = on;
          if (f.glow) { f.glow.visible = !crashedFlag.crashed; f.glow.material.opacity = Math.min(1, 0.1 + t * 0.5 + (on ? 0.3 : 0)); }
          if (f.diamonds) f.diamonds.forEach((d, i) => {
            d.visible = on;
            if (on) { d.material.opacity = (0.45 + 0.4 * Math.sin(tNow * 55 + i * 2.1)) * (0.35 + 0.65 * k); d.position.z = f.z0 + (i + 1) * 1.25 * (0.55 + 0.65 * k); }
          });
          if (!on) return;
          const flick = 0.9 + Math.random() * 0.2;
          if (f.threshold === undefined) {
            f.outer.scale.y = (0.15 + t * 0.95) * flick; f.inner.scale.y = (0.2 + t * 0.9) * flick;
            f.outer.material.opacity = 0.2 + t * 0.55; f.inner.material.opacity = 0.3 + t * 0.6;
          } else {
            f.outer.scale.y = (0.3 + 0.7 * k) * flick; f.inner.scale.y = (0.35 + 0.65 * k) * flick;
            f.outer.material.opacity = 0.28 + 0.5 * k; f.inner.material.opacity = 0.4 + 0.5 * k;
          }
        });
      }
    } else if (gameState === 'menu') {
      updateMenuCamera(dt);
    }
    // paused: leave camera/scene as-is, just keep rendering

    updateAircraftAnim(dt);
    updateGlobalStorm(dt);
    treeWindUniforms.time.value += dt * (0.65 + currentTurbulence * 1.9);
    treeWindUniforms.strength.value = 0.42 + currentTurbulence * 0.82;
    waterTexture.offset.x = (waterTexture.offset.x + dt * 0.0021) % 1;
    waterTexture.offset.y = (waterTexture.offset.y + dt * 0.0009) % 1;
    skyDome.position.copy(camera.position);
    skyDome.scale.setScalar(Math.max(1200, camera.far * 0.94));
    updateAdaptiveResolution(dt);
    updateCityStreaming(dt);
    updateCityTileVisibility(dt);
    updateTouchUI();
    if (!webglContextLost) {
      const diagRenderStart = performance.now();
      renderer.render(scene, camera);
      diagRenderMs = performance.now() - diagRenderStart;
    }
    updateRenderDiagnostics();
    } catch (err) {
      simCrashed = true;
      showFatalError(err);
    }
  }

  // ================================================================
  // Graphics quality: applying a preset (everything except anti-aliasing switches live)
  // ================================================================
  const terrainIdxCache = { 1: terrainIdxFull };
  function terrainIndexFor(stride) {
    if (terrainIdxCache[stride]) return terrainIdxCache[stride];
    const W = TERRAIN_SEG + 1, keep = [], chunkSeg = TERRAIN_SEG / 8;
    // End every coarse quad on a chunk boundary so no triangle samples a neighbouring tile's edge.
    for (let j = 0; j < TERRAIN_SEG;) {
      const j1 = Math.min(TERRAIN_SEG, j + stride, (Math.floor(j / chunkSeg) + 1) * chunkSeg);
      for (let i = 0; i < TERRAIN_SEG;) {
        const i1 = Math.min(TERRAIN_SEG, i + stride, (Math.floor(i / chunkSeg) + 1) * chunkSeg);
        const a = i + W * j, b = i + W * j1, c = i1 + W * j1, d = i1 + W * j;
        if (posAttr.getY(a) > DEEP_CUT || posAttr.getY(b) > DEEP_CUT || posAttr.getY(c) > DEEP_CUT || posAttr.getY(d) > DEEP_CUT) keep.push(a, b, d, b, c, d);
        i = i1;
      }
      j = j1;
    }
    terrainIdxCache[stride] = new THREE.BufferAttribute(new Uint32Array(keep), 1);
    return terrainIdxCache[stride];
  }
  function applyQuality(key, initial) {
    if (!QUALITY[key]) key = 'low';
    const prevDet = Q.city;
    qualityKey = key; Q = QUALITY[key];
    savePref('quality', key);
    // resolution
    adaptiveResolutionScale = 1;
    applyRenderResolution();
    // view distance
    camera.far = Q.far; camera.updateProjectionMatrix();
    scene.fog.near = Math.min(scene.fog.near, Q.fogNear); scene.fog.far = Math.min(scene.fog.far, Q.fogFar);
    // shadows
    if (sun.castShadow !== Q.shadows) { sun.castShadow = Q.shadows; }
    if (Q.shadows && sun.shadow.mapSize.x !== Q.shadowMap) {
      sun.shadow.mapSize.set(Q.shadowMap, Q.shadowMap);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    // terrain mesh detail
    terrainGeo.setIndex(terrainIndexFor(Q.terrainStride));
    rebuildSkyboundTerrainChunks(terrainGeo.index);
    // Forest density is independent of graphics quality: use distance LOD and island culling
    // to retain heavy coverage on Chromebooks instead of simply removing most trees.
    [pine, decid, autumn, palm].forEach((rec) => {
      rec.batches.forEach((batch) => {
        const k = Math.floor(batch.n * forestDensityScale);
        batch.trunkInst.count = k;
        batch.canopyInst.count = k;
        batch.midInst.count = k;
        batch.farInst.count = k;
      });
    });
    grassInst.count = Math.floor(grassCount * (Q.grass || 0));
    // cities: rebuilt (progressively) when their detail level changes
    if (initial !== true && prevDet !== Q.city) { unloadAllCities(); streamBoost = 6; }
    updateGfxButtons();
    if (initial !== true && Q.aa !== AA_AT_LOAD && gfxNoteShown !== Q.aa) { gfxNoteShown = Q.aa; flashMessage('ANTI-ALIASING CHANGE APPLIES AFTER RELOAD'); }
  }
  let gfxNoteShown = AA_AT_LOAD;

  // ================================================================
  // Settings widgets (menu "Conditions" tab + pause screen)
  // ================================================================
  let touchMode = loadPref('touchMode', 'auto');         // auto | on | off
  let invertStickY = loadPref('invertY', '0') === '1';
  let touchEnabled = false;
  function applyForestDensity() {
    [pine, decid, autumn, palm].forEach((rec) => {
      rec.batches.forEach((batch) => {
        const count = Math.floor(batch.n * forestDensityScale);
        batch.trunkInst.count = count;
        batch.canopyInst.count = count;
        batch.midInst.count = count;
        batch.farInst.count = count;
      });
    });
  }
  function setForestDensity(key) {
    if (!FOREST_DENSITY[key]) return;
    forestDensityKey = key;
    forestDensityScale = FOREST_DENSITY[key].scale;
    savePref('forestDensity', key);
    applyForestDensity();
    updateGfxButtons();
  }
  function setAdaptiveResolution(enabled) {
    adaptiveResolutionEnabled = !!enabled;
    savePref('adaptiveResolution', adaptiveResolutionEnabled ? '1' : '0');
    adaptiveResolutionScale = 1;
    applyRenderResolution();
    updateGfxButtons();
  }
  function gfxPanelHTML() {
    const seg = QUALITY_ORDER.map((k) => '<button data-q="' + k + '" class="' + (k === qualityKey ? 'on' : '') + '">' + QUALITY[k].label + '</button>').join('');
    const density = FOREST_DENSITY_ORDER.map((k) => '<button data-forest="' + k + '" class="' + (k === forestDensityKey ? 'on' : '') + '">' + FOREST_DENSITY[k].label + '</button>').join('');
    const adaptive = '<button data-adaptive="1" class="' + (adaptiveResolutionEnabled ? 'on' : '') + '">ON</button><button data-adaptive="0" class="' + (!adaptiveResolutionEnabled ? 'on' : '') + '">OFF</button>';
    const tm = ['auto', 'on', 'off'].map((k) => '<button data-tm="' + k + '" class="' + (k === touchMode ? 'on' : '') + '">' + k.toUpperCase() + '</button>').join('');
    return '<div class="mm-seg gfx-q">' + seg + '</div><p class="gfx-note" id="gfx-desc">' + Q.desc + '</p>' +
      '<p class="mm-note">Forest density · independent of graphics quality</p><div class="mm-seg gfx-forest">' + density + '</div>' +
      '<p class="mm-note">Adaptive resolution · lowers render scale when frame rate drops</p><div class="mm-seg gfx-adaptive">' + adaptive + '</div>' +
      '<p class="mm-note">On-screen touch controls</p><div class="mm-seg gfx-tm">' + tm + '</div>' +
      '<p class="mm-note">Stick pitch</p><div class="mm-seg gfx-inv"><button data-inv="0" class="' + (!invertStickY ? 'on' : '') + '">DRAG DOWN = NOSE UP</button><button data-inv="1" class="' + (invertStickY ? 'on' : '') + '">INVERTED</button></div>' +
      '<p class="gfx-note">Terrain texture resolution is selected at startup; restart after changing graphics quality to load its full texture budget.</p>';
  }
  function wireGfx(root) {
    root.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => { applyQuality(b.dataset.q); }));
    root.querySelectorAll('[data-forest]').forEach((b) => b.addEventListener('click', () => { setForestDensity(b.dataset.forest); }));
    root.querySelectorAll('[data-adaptive]').forEach((b) => b.addEventListener('click', () => { setAdaptiveResolution(b.dataset.adaptive === '1'); }));
    root.querySelectorAll('[data-tm]').forEach((b) => b.addEventListener('click', () => { setTouchMode(b.dataset.tm); }));
    root.querySelectorAll('[data-inv]').forEach((b) => b.addEventListener('click', () => { invertStickY = b.dataset.inv === '1'; savePref('invertY', invertStickY ? '1' : '0'); updateGfxButtons(); }));
  }
  function updateGfxButtons() {
    document.querySelectorAll('[data-q]').forEach((b) => b.classList.toggle('on', b.dataset.q === qualityKey));
    document.querySelectorAll('[data-forest]').forEach((b) => b.classList.toggle('on', b.dataset.forest === forestDensityKey));
    document.querySelectorAll('[data-adaptive]').forEach((b) => b.classList.toggle('on', (b.dataset.adaptive === '1') === adaptiveResolutionEnabled));
    document.querySelectorAll('[data-tm]').forEach((b) => b.classList.toggle('on', b.dataset.tm === touchMode));
    document.querySelectorAll('[data-inv]').forEach((b) => b.classList.toggle('on', (b.dataset.inv === '1') === invertStickY));
    document.querySelectorAll('#gfx-desc').forEach((n) => { n.textContent = Q.desc; });
  }
  function setTouchMode(m) {
    touchMode = m; savePref('touchMode', m);
    touchEnabled = m === 'on' || (m === 'auto' && IS_TOUCH);
    document.body.classList.toggle('touch', touchEnabled);
    document.documentElement.classList.toggle('is-touch', touchEnabled);
    updateGfxButtons();
  }
  {
    const ps = document.getElementById('pause-settings');
    ps.innerHTML = `<p class="mm-note">Graphics</p>${gfxPanelHTML().replace('<h3>', '<h3>')}
      <div class="pause-buttons" style="width:100%;margin-top:6px"><button class="menu-btn secondary" id="fs-btn" style="padding:10px">⛶ FULLSCREEN</button></div>`;
    wireGfx(ps);
    const fsb = document.getElementById('fs-btn');
    if (!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen)) fsb.style.display = 'none';
    fsb.addEventListener('click', () => {
      const d = document, el = d.documentElement;
      if (d.fullscreenElement || d.webkitFullscreenElement) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); return; }
      const p = (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
      const lock = () => { try { screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* ignore */ } };
      if (p && p.then) p.then(lock).catch(() => {}); else lock();
    });
  }

  // ================================================================
  // Touch controls
  // ================================================================
  const tui = document.getElementById('touch-ui');
  const tStick = document.getElementById('t-stick'), tKnob = document.getElementById('t-knob');
  const tRud = document.getElementById('t-rud'), tRudKnob = document.getElementById('t-rud-knob');
  const tThr = document.getElementById('t-thr'), tThrKnob = document.getElementById('t-thr-knob'), tThrFill = document.getElementById('t-thr-fill'), tThrVal = document.getElementById('t-thr-val'), tThrAB = document.getElementById('t-thr-ab');
  const tFlaps = document.getElementById('t-flaps'), tFlapsKnob = document.getElementById('t-flaps-knob');
  const rotateHint = document.getElementById('rotate-hint');
  const buzz = (ms) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) { /* ignore */ } };

  function bindDrag(el, onMove, onEnd) {
    let pid = null;
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); pid = e.pointerId; try { el.setPointerCapture(pid); } catch (er) { /* ignore */ } onMove(e); });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === pid) { e.preventDefault(); onMove(e); } });
    const end = (e) => { if (e.pointerId === pid) { pid = null; if (onEnd) onEnd(e); } };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
  }
  const curve = (v) => Math.sign(v) * Math.pow(Math.min(1, Math.abs(v)), 1.35);
  bindDrag(tStick, (e) => {
    const r = tStick.getBoundingClientRect(), R = r.width / 2;
    let dx = (e.clientX - (r.left + R)) / R, dy = (e.clientY - (r.top + R)) / R;
    const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
    tKnob.style.transform = `translate(${dx * R * 0.58}px, ${dy * R * 0.58}px)`;
    touchIn.roll = Math.abs(dx) < 0.06 ? 0 : curve(dx);
    touchIn.pitch = (Math.abs(dy) < 0.06 ? 0 : curve(dy)) * (invertStickY ? -1 : 1);
  }, () => { touchIn.roll = 0; touchIn.pitch = 0; tKnob.style.transform = 'translate(0,0)'; });
  bindDrag(tRud, (e) => {
    const r = tRud.getBoundingClientRect(), hw = r.width / 2 - 18;
    const v = THREE.MathUtils.clamp((e.clientX - (r.left + r.width / 2)) / hw, -1, 1);
    touchIn.yaw = Math.abs(v) < 0.08 ? 0 : curve(v);
    tRudKnob.style.transform = `translateX(${v * hw}px)`;
  }, () => { touchIn.yaw = 0; tRudKnob.style.transform = 'translateX(0)'; });
  bindDrag(tThr, (e) => {
    if (!currentPlane || gameState !== 'playing') return;
    const r = tThr.getBoundingClientRect(), pad = 18;
    let v = 1 - (e.clientY - r.top - pad) / (r.height - pad * 2);
    v = THREE.MathUtils.clamp(v, 0, 1); if (v < 0.04) v = 0; if (v > 0.96) v = 1;
    state.throttle = v;
  });
  bindDrag(tFlaps, (e) => {
    if (!currentPlane || gameState !== 'playing') return;
    const r = tFlaps.getBoundingClientRect(), pad = 18;
    const v = THREE.MathUtils.clamp((e.clientY - r.top - pad) / (r.height - pad * 2), 0, 1);
    const lvl = Math.round(v * 3);
    if (lvl !== state.flaps) { state.flaps = lvl; flashMessage('FLAPS ' + lvl); buzz(8); }
  });

  const tapKey = (code) => { window.dispatchEvent(new KeyboardEvent('keydown', { code })); window.dispatchEvent(new KeyboardEvent('keyup', { code })); };
  document.querySelectorAll('#t-btns button').forEach((btn) => {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault(); buzz(10);
      if (gameState !== 'playing' || !currentPlane) return;
      switch (btn.dataset.act) {
        case 'gear': tapKey('KeyG'); break;
        case 'park': tapKey('KeyX'); break;
        case 'cam': tapKey('KeyC'); break;
        case 'brake': touchIn.brake = !touchIn.brake; flashMessage(touchIn.brake ? 'WHEEL BRAKES ON' : 'WHEEL BRAKES OFF'); break;
        case 'rev':
          if (!currentPlane.specs.phys.reverser) { flashMessage('NO REVERSE THRUST ON THIS AIRCRAFT'); break; }
          touchIn.reverse = !touchIn.reverse; flashMessage(touchIn.reverse ? 'REVERSE THRUST ARMED' : 'REVERSE THRUST OFF'); break;
        case 'map': skyboundToggleMap(); break;
        case 'cargo': toggleCargoDoor(); break;
        case 'sidecargo': toggleSideCargoDoor(); break;
        case 'nose': toggleDroop(); break;
        default: break;
      }
    });
  });

  let _tuiShown = false, _tuiPortraitHint = false;
  function updateTouchUI() {
    const show = touchEnabled && gameState === 'playing';
    if (show !== _tuiShown) {
      _tuiShown = show; tui.style.display = show ? 'block' : 'none';
      if (!show) { touchIn.pitch = touchIn.roll = touchIn.yaw = 0; touchIn.brake = false; touchIn.reverse = false; }
      if (show) { touchIn.brake = false; touchIn.reverse = false; }
    }
    const portrait = window.innerHeight > window.innerWidth;
    rotateHint.style.display = (show && portrait && !_tuiPortraitHint) ? 'block' : 'none';
    if (!show || !currentPlane) return;
    const P = currentPlane.specs.phys;
    // wheel brakes release themselves once you commit to takeoff power (like the parking brake does)
    if (touchIn.brake && state.throttle > 0.5 && !state.parking) { touchIn.brake = false; flashMessage('WHEEL BRAKES RELEASED'); }
    // reverse is only meaningful on the ground
    if (touchIn.reverse && !state.onGround && state.position.y - groundAt(state.position.x, state.position.z) > 25) touchIn.reverse = false;
    const th = state.throttle;
    const pad = 18, h = tThr.clientHeight;
    tThrKnob.style.top = (pad + (1 - th) * (h - pad * 2)) + 'px';
    tThrFill.style.height = (th * 100) + '%';
    tThrVal.textContent = Math.round(th * 100);
    tThrAB.style.display = P.ab ? 'block' : 'none';
    const hf = tFlaps.clientHeight;
    tFlapsKnob.style.top = (pad + (state.flaps / 3) * (hf - pad * 2)) + 'px';
    const set = (id, on, dis) => { const b = document.getElementById(id); b.classList.toggle('on', !!on); b.classList.toggle('dis', !!dis); };
    set('tb-gear', P.retract && state.gearDown, !P.retract);
    set('tb-brake', touchIn.brake);
    set('tb-rev', touchIn.reverse, !P.reverser);
    set('tb-park', state.parking);
    set('tb-cam', viewMode === 'cockpit');
    set('tb-map', document.body.classList.contains('skybound-map-open'));
    const hasDoor = !!currentPlane.door;
    document.getElementById('t-btns').classList.toggle('has-cargo', hasDoor);
    if (hasDoor) set('tb-cargo', currentPlane.door.status !== 'closed');
    const hasSideDoor = !!currentPlane.sideDoor;
    document.getElementById('t-btns').classList.toggle('has-sidecargo', hasSideDoor);
    if (hasSideDoor) set('tb-sidecargo', currentPlane.sideDoor.status !== 'closed');
    const hasNose = !!currentPlane.droop;
    document.getElementById('t-btns').classList.toggle('has-nose', hasNose);
    if (hasNose) set('tb-nose', currentPlane.droop.state() > 0);
  }
  rotateHint.addEventListener('click', () => { _tuiPortraitHint = true; rotateHint.style.display = 'none'; });

  // ---- one-finger drag = look around (flight chase cam / menu preview), two fingers = pinch zoom ----
  {
    const cv = renderer.domElement, ptrs = new Map();
    let pinch0 = 0, zoom0 = 1;
    const spread = () => { const a = [...ptrs.values()]; return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1; };
    cv.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { cv.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
      if (gameState === 'menu') menuPreview.auto = false;
      if (ptrs.size === 2) { pinch0 = spread(); zoom0 = gameState === 'menu' ? menuPreview.zoom : camZoom; }
    });
    cv.addEventListener('pointermove', (e) => {
      const p = ptrs.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (ptrs.size === 1) {
        if (gameState === 'menu') { menuPreview.az -= dx * 0.006; menuPreview.el = THREE.MathUtils.clamp(menuPreview.el + dy * 0.004, -0.05, 1.2); }
        else if (gameState === 'playing' && viewMode === 'chase') { camOrbitTheta -= dx * 0.006; camOrbitPhi = THREE.MathUtils.clamp(camOrbitPhi - dy * 0.005, -1.15, 1.25); }
      } else if (ptrs.size === 2) {
        const k = pinch0 / spread();
        if (gameState === 'menu') menuPreview.zoom = THREE.MathUtils.clamp(zoom0 * k, 0.4, 3);
        else if (gameState === 'playing' && viewMode === 'chase') camZoom = THREE.MathUtils.clamp(zoom0 * k, 0.55, 2.4);
      }
    });
    const up = (e) => { ptrs.delete(e.pointerId); if (ptrs.size === 1) { const v = [...ptrs.values()][0]; v.x = v.x; } };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  }
  // keep the page still while flying (no scroll / pull-to-refresh / zoom gestures)
  document.addEventListener('touchmove', (e) => { if (touchEnabled && gameState === 'playing') e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', (e) => { if (touchEnabled) e.preventDefault(); });
  // auto-pause when the app / tab goes to the background
  document.addEventListener('visibilitychange', () => { if (document.hidden && gameState === 'playing') togglePause(true); });

  // ================================================================
  // Antonov An-225: cargo door control (the key, the touch button and the menu button all land here)
  // ================================================================
  function disposeGroup(g) {
    if (!g || !g.userData || !g.userData.disposable) return;
    g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && !Array.isArray(o.material)) o.material.dispose(); });
  }
  const fsCargo = document.createElement('span'); fsCargo.id = 'fs-cargo'; fsCargo.className = 'hide'; document.getElementById('fstat').appendChild(fsCargo);
  const fsNose = document.createElement('span'); fsNose.id = 'fs-nose'; fsNose.className = 'hide'; document.getElementById('fstat').appendChild(fsNose);
  const helpNose = document.createElement('div'); helpNose.style.display = 'none'; helpNose.innerHTML = 'N — droop nose (Concorde)'; document.getElementById('help-panel').appendChild(helpNose);
  function updateNoseBtn() { const b = document.getElementById('mm-nose'), d = menuPreview.droop; if (b && d) b.textContent = d.state() === 2 ? 'RAISE NOSE' : 'DROOP NOSE → ' + d.nextLabel(); }
  function toggleDroop() {
    const d = gameState === 'menu' ? menuPreview.droop : (currentPlane && currentPlane.droop);
    if (!d) return;                                   // only the Concorde has a droop nose, no other aircraft reacts to N
    if (gameState === 'playing' && d.state() === 0 && !state.onGround && state.vel.length() > 130) { flashMessage('NOSE CAN ONLY BE LOWERED BELOW 250 KT'); return; }
    const s = d.cycle();
    if (gameState === 'playing') flashMessage(s === 0 ? 'NOSE RAISING — VISOR CLOSING' : 'NOSE ' + d.label() + ' — VISOR RETRACTING');
  }
  const helpCargo = document.createElement('div'); helpCargo.style.display = 'none'; helpCargo.innerHTML = 'H — cargo door (Beluga XL / An-225 / 747F)'; document.getElementById('help-panel').appendChild(helpCargo);
  function updateCargoBtn() {
    const b = document.getElementById('mm-cargo'), d = menuPreview.door;
    if (b && d) b.textContent = d.isOpen() ? 'CLOSE CARGO DOOR' : 'OPEN CARGO DOOR';
  }
  function toggleCargoDoor() {
    const d = gameState === 'menu' ? menuPreview.door : (currentPlane && currentPlane.door);
    if (!d) return;                                   // every other aircraft: no cargo door, no key
    if (gameState === 'playing' && !d.isOpen() && (!state.onGround || state.vel.length() > 12)) { flashMessage('STOP THE AIRCRAFT TO OPEN THE CARGO DOOR'); return; }
    const open = d.toggle();
    if (gameState === 'playing') flashMessage(open ? 'CARGO DOOR OPENING' : 'CARGO DOOR CLOSING');
  }
  function updateAircraftAnim(dt) {
    if (gameState === 'menu' && menuPreview.update) { menuPreview.update(dt, 'menu'); updateCargoBtn(); updateNoseBtn(); }
    const d = currentPlane && currentPlane.door;
    if (currentPlane && currentPlane.update && gameState !== 'menu') currentPlane.update(dt);
    if (d && gameState !== 'menu') {
      if (gameState === 'playing' && d.isOpen() && (!state.onGround || state.vel.length() > 18)) { d.set(false); flashMessage('CARGO DOOR AUTO-CLOSING'); }
      const st = d.status;
      fsCargo.textContent = 'CARGO ' + st.toUpperCase();
      fsCargo.className = st === 'closed' ? 'ok' : 'warn';
      helpCargo.style.display = 'block';
    } else { fsCargo.className = 'hide'; helpCargo.style.display = 'none'; }
    const sd = currentPlane && currentPlane.sideDoor;
    if (sd && gameState !== 'menu') {
      if (gameState === 'playing' && sd.isOpen() && (!state.onGround || state.vel.length() > 18)) { sd.set(false); flashMessage('SIDE CARGO DOOR AUTO-CLOSING'); }
      fsSideCargo.textContent = 'SIDE CARGO ' + sd.status.toUpperCase();
      fsSideCargo.className = sd.status === 'closed' ? 'ok' : 'warn'; helpSideCargo.style.display = 'block';
    } else { fsSideCargo.className = 'hide'; helpSideCargo.style.display = 'none'; }
    const dr = currentPlane && currentPlane.droop;
    if (dr && gameState !== 'menu') { const dg = dr.deg(); fsNose.textContent = 'NOSE ' + (dg < 0.3 ? 'UP' : dg.toFixed(1) + '°') + ' · VISOR ' + (dr.visorUp() ? 'UP' : 'DOWN'); fsNose.className = dr.state() ? 'warn' : 'ok'; helpNose.style.display = 'block'; } else { fsNose.className = 'hide'; helpNose.style.display = 'none'; }
  }

  
  /* SKYBOUND_FLEET_DETAIL_CONVERSION_V2 · Skybound Systems · no cockpit assets */
  // This injection executes inside the simulator's existing game scope, after its model and physics functions are defined.
  const skyboundFleetSelections = {
    citationLatitude: 'citationStandard', citationLongitude: 'citationStandard',
    embraerE175: 'united', embraerE190: 'klm', embraerE195: 'azul',
    airbusBelugaXL: 'airbusBeluga', boeing747Freighter: 'ups',
    airbusA320: 'lufthansa', airbusA330: 'lufthansa', boeing787: 'united',
    boeing777: 'emirates', boeing747: 'lufthansa', airbusA380: 'emirates', airbusA350: 'lufthansa',
    concorde: 'british'
  };
  const skyboundAirlineChoices = [
    { key: 'united', label: 'United Express' }, { key: 'delta', label: 'Delta Connection' },
    { key: 'american', label: 'American Eagle' }, { key: 'alaska', label: 'Alaska / Horizon' },
    { key: 'airCanada', label: 'Air Canada Express' }, { key: 'klm', label: 'KLM Cityhopper' },
    { key: 'lot', label: 'LOT Polish Airlines' }, { key: 'skywest', label: 'SkyWest Airlines' }
  ];
  const skyboundLiveryChoicesByModel = {
    embraerE175: skyboundAirlineChoices,
    embraerE190: [
      { key: 'klm', label: 'KLM Cityhopper' }, { key: 'aerolineas', label: 'Aerolíneas Argentinas' },
      { key: 'aeromexico', label: 'Aeroméxico Connect' }, { key: 'airFranceHop', label: 'Air France HOP!' },
      { key: 'lot', label: 'LOT Polish Airlines' }, { key: 'alliance', label: 'Alliance Airlines' },
      { key: 'qantasLink', label: 'QantasLink (Alliance-operated)' }, { key: 'unitedNigeria', label: 'United Nigeria Airlines' }
    ],
    embraerE195: [
      { key: 'azul', label: 'Azul' }, { key: 'airDolomiti', label: 'Air Dolomiti' },
      { key: 'austrian', label: 'Austrian Airlines' }, { key: 'lot', label: 'LOT Polish Airlines' },
      { key: 'airPeace', label: 'Air Peace' }, { key: 'airlink', label: 'Airlink' },
      { key: 'airSerbia', label: 'Air Serbia' }, { key: 'arkia', label: 'Arkia' }
    ],
    airbusA320: [
      { key: 'lufthansa', label: 'Lufthansa' }, { key: 'british', label: 'British Airways' },
      { key: 'easyJet', label: 'easyJet' }, { key: 'jetBlue', label: 'JetBlue' },
      { key: 'spirit', label: 'Spirit Airlines' }, { key: 'delta', label: 'Delta Air Lines' },
      { key: 'united', label: 'United Airlines' }, { key: 'american', label: 'American Airlines' }
    ],
    airbusA330: [
      { key: 'lufthansa', label: 'Lufthansa' }, { key: 'delta', label: 'Delta Air Lines' },
      { key: 'airCanada', label: 'Air Canada' }, { key: 'qatar', label: 'Qatar Airways' },
      { key: 'turkish', label: 'Turkish Airlines' }, { key: 'klm', label: 'KLM' },
      { key: 'cathay', label: 'Cathay Pacific' }, { key: 'asiana', label: 'Asiana Airlines' }
    ],
    boeing787: [
      { key: 'united', label: 'United Airlines' }, { key: 'american', label: 'American Airlines' },
      { key: 'ana', label: 'All Nippon Airways' }, { key: 'jal', label: 'Japan Airlines' },
      { key: 'british', label: 'British Airways' }, { key: 'airCanada', label: 'Air Canada' },
      { key: 'qatar', label: 'Qatar Airways' }, { key: 'singapore', label: 'Singapore Airlines' }
    ],
    boeing777: [
      { key: 'emirates', label: 'Emirates' }, { key: 'qatar', label: 'Qatar Airways' },
      { key: 'singapore', label: 'Singapore Airlines' }, { key: 'british', label: 'British Airways' },
      { key: 'united', label: 'United Airlines' }, { key: 'airFrance', label: 'Air France' },
      { key: 'ana', label: 'All Nippon Airways' }, { key: 'turkish', label: 'Turkish Airlines' }
    ],
    boeing747: [
      { key: 'lufthansa', label: 'Lufthansa' }, { key: 'korean', label: 'Korean Air' },
      { key: 'airChina', label: 'Air China' }, { key: 'british', label: 'British Airways (historic)' },
      { key: 'qantas', label: 'Qantas (historic)' }, { key: 'singapore', label: 'Singapore Airlines (historic)' },
      { key: 'united', label: 'United Airlines (historic)' }, { key: 'jal', label: 'Japan Airlines (historic)' }
    ],
    airbusA380: [
      { key: 'emirates', label: 'Emirates' }, { key: 'british', label: 'British Airways' },
      { key: 'lufthansa', label: 'Lufthansa' }, { key: 'qantas', label: 'Qantas' },
      { key: 'singapore', label: 'Singapore Airlines' }, { key: 'qatar', label: 'Qatar Airways' },
      { key: 'etihad', label: 'Etihad Airways' }, { key: 'korean', label: 'Korean Air' }
    ],
    airbusA350: [
      { key: 'lufthansa', label: 'Lufthansa' }, { key: 'british', label: 'British Airways' },
      { key: 'delta', label: 'Delta Air Lines' }, { key: 'qatar', label: 'Qatar Airways' },
      { key: 'singapore', label: 'Singapore Airlines' }, { key: 'cathay', label: 'Cathay Pacific' },
      { key: 'finnair', label: 'Finnair' }, { key: 'airFrance', label: 'Air France' }
    ],
    concorde: [
      { key: 'british', label: 'British Airways' }, { key: 'airFrance', label: 'Air France' },
      { key: 'braniff', label: 'Braniff (lease-era scheme)' }, { key: 'singapore', label: 'Singapore Airlines (wet-lease scheme)' },
      { key: 'pepsi', label: 'Air France Pepsi promotion' }, { key: 'baLandor', label: 'BA Landor heritage' },
      { key: 'baChatham', label: 'BA Chatham Dockyard' }, { key: 'airFranceRetro', label: 'Air France heritage' }
    ]
  };
  const skyboundPaintProfiles = {
    american: ['#f7f7f5','#b8c6d5','#b32032','#1b3d6d','AMERICAN'],
    alaska: ['#f7f8f7','#cbd5dc','#123e35','#123e35','Alaska'],
    airCanada: ['#f8f8f6','#cfd5dc','#d71920','#d71920','AIR CANADA'],
    klm: ['#f9fafb','#d4dce4','#0877b9','#0877b9','KLM'],
    lot: ['#f9fafb','#d1d9e0','#143b70','#143b70','LOT'],
    breeze: ['#f8fbfc','#d4e2e9','#1b679b','#1b679b','breeze'],
    copa: ['#f8fafb','#d0d8e0','#0a5796','#d9272e','Copa Airlines'],
    austrian: ['#f8f8f6','#d4d9de','#d71920','#d71920','Austrian'],
    airFranceHop: ['#f8fafb','#d2dbe2','#153b70','#d71920','HOP!'],
    binter: ['#f8f9f7','#d1d9df','#168c5b','#168c5b','BINTER'],
    azul: ['#f8f9fb','#d3dbe3','#0876bb','#0876bb','AZUL'],
    helvetic: ['#f9f9f8','#d5dce2','#d71920','#d71920','helvetic'],
    alliance: ['#f8fafb','#d2d9df','#153c68','#d71920','ALLIANCE AIRLINES'],
    qantasLink: ['#fafafa','#d7dce0','#d71920','#d71920','QANTASLINK'],
    unitedNigeria: ['#f9fafb','#d4dce2','#173f6b','#379e73','UNITED NIGERIA'],
    airDolomiti: ['#f8f9f7','#cbd3da','#174b3b','#174b3b','AIR DOLOMITI'],
    lufthansa: ['#f8f8f6','#d1d7de','#05164d','#05164d','Lufthansa'],
    emirates: ['#f9f8f5','#d5d0c3','#d71920','#c8a65b','Emirates'],
    porter: ['#f7f9f9','#cbd7de','#153c58','#153c58','PORTER'],
    azores: ['#f8fafb','#d3dce3','#006b83','#006b83','AZORES'],
    ups: ['#f6f1e6','#d4c7ae','#5b351d','#5b351d','UPS'],
    atlas: ['#f8f8f6','#d0d8e0','#173c69','#173c69','ATLAS AIR'],
    cargolux: ['#f8f8f5','#d3dbe1','#d71920','#d71920','CARGOLUX'],
    cathayCargo: ['#f8faf8','#d4dce1','#08765b','#08765b','CATHAY CARGO'],
    koreanCargo: ['#f8f9fb','#d4dce2','#143b70','#d71920','KOREAN AIR CARGO'],
    airChinaCargo: ['#f9f9f7','#d5dce2','#c71920','#c71920','AIR CHINA CARGO'],
    nipponCargo: ['#fafafa','#d5dce2','#092957','#c8102e','NCA'],
    silkWayWest: ['#f8f9fb','#d3dce3','#173c6b','#bda66a','SILK WAY WEST'],
    airBridgeCargo: ['#f8fafb','#d3dbe2','#203b70','#e5b338','AIRBRIDGECARGO'],
    british: ['#f8fafb','#d4dce1','#012169','#c8102e','BRITISH AIRWAYS'],
    easyJet: ['#fffaf2','#e5e0d7','#f47721','#f47721','easyJet'],
    qatar: ['#faf9f7','#d5d7db','#5c0632','#5c0632','QATAR'],
    turkish: ['#f8f8f6','#d5dce1','#c8102e','#c8102e','TURKISH AIRLINES'],
    airFrance: ['#fafafa','#d2d8e0','#002157','#e31b54','AIR FRANCE'],
    ana: ['#f8fafb','#d5dce0','#142b64','#142b64','ANA'],
    jal: ['#fafafa','#d9dce0','#c8102e','#c8102e','JAPAN AIRLINES'],
    singapore: ['#f8f8f6','#d5d6d7','#13234b','#f2b233','SINGAPORE AIRLINES'],
    qantas: ['#f8f9f8','#d7dce0','#d71920','#d71920','QANTAS'],
    etihad: ['#f8f7f4','#d4c9b2','#a77b37','#a77b37','ETIHAD'],
    korean: ['#f9fafb','#d4dbe1','#164b9a','#c71920','KOREAN AIR'],
    airChina: ['#f9f9f7','#d4dbe1','#c71920','#c71920','AIR CHINA'],
    cathay: ['#f8faf8','#d5dbd8','#006564','#006564','CATHAY PACIFIC'],
    finnair: ['#fafafa','#d6dce1','#071d49','#071d49','FINNAIR'],
    airIndia: ['#f8f8f5','#d7d4cc','#b32025','#8b6b3c','AIR INDIA'],
    indigo: ['#f9fafb','#d4dce2','#172b85','#f2a900','IndiGo'],
    wizz: ['#fffaff','#d5d6e2','#c6007e','#c6007e','WIZZ AIR'],
    iberia: ['#faf8f3','#d9d5cb','#d71920','#f2b323','IBERIA'],
    etihadCargo: ['#f8f7f4','#d4c9b2','#a77b37','#a77b37','ETIHAD CARGO'],
    easyCargo: ['#fafafa','#d3d9e0','#e87522','#e87522','EASY CARGO'],
    skywest: ['#f7f9fb','#cbd5df','#173c69','#173c69','SKYWEST'],
    tap: ['#f8fafb','#d6dce2','#d71920','#17633a','TAP AIR PORTUGAL'],
    airPeace: ['#f8fafb','#d5dbe1','#c8102e','#c8102e','AIR PEACE'],
    aerolineas: ['#f8fafb','#d5dce3','#75aadb','#75aadb','AEROLÍNEAS ARGENTINAS'],
    aeromexico: ['#f9fafb','#d4dce2','#073c6b','#d71920','AEROMEXICO'],
    airKiribati: ['#faf8f3','#d3d7d9','#186c50','#e5b43b','AIR KIRIBATI'],
    airlink: ['#f9fafb','#d5dce2','#007f66','#007f66','AIRLINK'],
    airSerbia: ['#fafafa','#d5dce2','#c8102e','#173e7a','AIR SERBIA'],
    arkia: ['#fafafa','#d2dbe2','#1676b8','#1676b8','ARKIA'],
    national: ['#f8f8f5','#d4dbe1','#184a7d','#c8102e','NATIONAL AIRLINES'],
    kalitta: ['#f8f8f6','#d1d7de','#123b68','#c8102e','KALITTA AIR'],
    asiana: ['#f8f8f4','#d4d7dd','#7b1b3a','#d4b879','ASIANA'],
    skyboundLivery: ['#f7fafb','#b7cbd6','#123b65','#38d6c4','SKYBOUND SYSTEMS']
  };
  const skyboundNavy = '#123a68';
  function skyboundLiveryFor(cfg, modelKey) {
    const choice = skyboundFleetSelections[modelKey] || 'default';
    const L = cfg.L;
    const winPitch = L < 25 ? 0.43 : (L < 34 ? 0.48 : 0.57);
    const baseLivery = Object.assign({}, cfg.livery || {}, {
      base: '#f5f6f7', belly: '#d4d9de', winColor: '#182a3a',
      cockpit: { u0: Math.max(1.6, cfg.noseLen * 0.30), u1: Math.max(2.8, cfg.noseLen * 0.72) },
      windows: [{ ang: 0.2, u0: Math.max(cfg.noseLen + 1.5, L * 0.14), u1: L * 0.84, pitch: winPitch, w: L < 25 ? 0.22 : 0.28, h: L < 25 ? 0.26 : 0.38 }],
      doors: [L * 0.15, L * 0.38, L * 0.70, L * 0.85],
      cheat: { color: '#174d84', width: L < 25 ? 0.28 : 0.48, ang: -0.08, u0: Math.max(cfg.noseLen + 0.7, 4), u1: L - 0.5, riseFrom: L * 0.72, rise: 0.28 },
      tailBand: { color: '#173a66', from: L * 0.79 },
      text: { str: modelKey.indexOf('embraer') === 0 ? 'jetBlue' : 'SKYBOUND', u: L * 0.29, ang: 0.50, size: L < 25 ? 0.45 : 0.78, color: '#153c69' },
      skyboundScheme: 'plain'
    });
    const output = Object.assign({}, cfg, { livery: baseLivery, engColor: cfg.engColor || 0x34414d });
    const set = function(accent, livery, engColor) {
      output.accent = accent;
      output.engColor = engColor === undefined ? accent : engColor;
      output.livery = Object.assign({}, baseLivery, livery || {});
      output.livery.cheat = Object.assign({}, baseLivery.cheat, (livery && livery.cheat) || {});
      output.livery.tailBand = Object.assign({}, baseLivery.tailBand, (livery && livery.tailBand) || {});
      output.livery.text = Object.assign({}, baseLivery.text, (livery && livery.text) || {});
    };
    const genericProfile = skyboundPaintProfiles[choice];
    if (genericProfile) {
      const accentHex = parseInt(genericProfile[2].replace('#', ''), 16);
      set(accentHex, {
        base: genericProfile[0], belly: genericProfile[1],
        tailBand: { color: genericProfile[2], from: L * 0.77 },
        cheat: { color: genericProfile[3], width: L < 25 ? 0.23 : 0.46, ang: -0.11, u0: cfg.noseLen + 1, u1: L - 0.5, riseFrom: L * 0.71, rise: 0.27 },
        text: { str: genericProfile[4], u: L * 0.30, ang: 0.50, size: L < 25 ? 0.38 : 0.68, color: genericProfile[2] }, skyboundScheme: 'skybound-' + choice
      }, accentHex);
      return output;
    }
    if (choice === 'spirit') {
      set(0x17191d, { base: '#f5df00', belly: '#e8d400', tailBand: { color: '#17191d', from: L * 0.77 }, cheat: { color: '#17191d', width: 0.18, ang: -0.1, u0: cfg.noseLen + 1.1, u1: L - 0.8, riseFrom: L * 0.70, rise: 0.24 }, text: { str: 'spirit', u: L * 0.30, ang: 0.5, size: L < 25 ? 0.55 : 0.80, color: '#101214' }, skyboundScheme: 'spirit' }, 0x202124);
    } else if (choice === 'jetBlue') {
      set(0x0a3671, { base: '#0a3a78', belly: '#12386b', winColor: '#101c35', tailBand: { color: '#0b2e60', from: L * 0.75 }, cheat: { color: '#28a9d8', width: 0.22, ang: -0.16, u0: cfg.noseLen + 1.2, u1: L - 0.4, riseFrom: L * 0.72, rise: 0.22 }, text: { str: 'jetBlue', u: L * 0.30, ang: 0.50, size: L < 25 ? 0.51 : 0.78, color: '#ffffff' }, skyboundScheme: 'jetblue' }, 0x0b3d7a);
    } else if (choice === 'caribbean') {
      set(0x97156c, { base: '#fbfbfa', belly: '#e1e1e4', tailBand: { color: '#a51b75', from: L * 0.76 }, cheat: { color: '#b61a80', width: 0.34, ang: -0.16, u0: cfg.noseLen + 1.0, u1: L - 0.6, riseFrom: L * 0.72, rise: 0.28 }, text: { str: 'Caribbean Airlines', u: L * 0.33, ang: 0.50, size: L < 25 ? 0.34 : 0.62, color: '#99156d' }, skyboundScheme: 'caribbean' }, 0xa11a75);
    } else if (choice === 'delta') {
      set(0x12305a, { base: '#f9fafb', belly: '#d6dce3', tailBand: { color: '#122c53', from: L * 0.80 }, cheat: { color: '#b51f36', width: 0.32, ang: -0.10, u0: cfg.noseLen + 1, u1: L - 1, riseFrom: L * 0.72, rise: 0.22 }, text: { str: 'DELTA', u: L * 0.28, ang: 0.50, size: L < 25 ? 0.48 : 0.74, color: '#14315d' }, skyboundScheme: 'delta' }, 0x12305a);
    } else if (choice === 'united') {
      set(0x174b8e, { base: '#f9fafb', belly: '#cbd3dc', tailBand: { color: '#174783', from: L * 0.78 }, cheat: { color: '#3177ad', width: 0.54, ang: -0.13, u0: cfg.noseLen + 1, u1: L - 0.6, riseFrom: L * 0.72, rise: 0.28 }, text: { str: 'UNITED', u: L * 0.29, ang: 0.50, size: L < 25 ? 0.47 : 0.76, color: '#174783' }, skyboundScheme: 'united' }, 0x174783);
    } else if (choice === 'skybound' || choice === 'skyboundBeluga' || choice === 'skyboundCargo') {
      set(0x123b65, { base: '#f7fafb', belly: '#b7cbd6', tailBand: { color: '#123b65', from: L * 0.77 }, cheat: { color: '#38d6c4', width: 0.48, ang: -0.14, u0: cfg.noseLen + 1, u1: L - 0.5, riseFrom: L * 0.70, rise: 0.34 }, text: { str: 'SKYBOUND SYSTEMS', u: L * 0.30, ang: 0.50, size: L < 25 ? 0.32 : 0.60, color: '#123b65' }, skyboundScheme: modelKey === 'airbusBelugaXL' ? 'skyboundbeluga' : (modelKey === 'boeing747Freighter' ? 'skyboundcargo' : 'skybound') }, 0x123b65);
    } else if (choice === 'airbusBeluga') {
      set(0x126aa1, { base: '#f9faf8', belly: '#cae0ea', tailBand: { color: '#0d6aa0', from: L * 0.67 }, cheat: { color: '#1685b8', width: 0.74, ang: -0.11, u0: cfg.noseLen + 0.5, u1: L - 0.4, riseFrom: L * 0.70, rise: 0.29 }, text: { str: 'AIRBUS BELUGAXL', u: L * 0.47, ang: 0.52, size: 0.72, color: '#126aa1' }, skyboundScheme: 'belugaxl' }, 0x166b9c);
    } else if (choice === 'freighterStandard') {
      set(0x1b4577, { base: '#f8f8f5', belly: '#d2d8df', tailBand: { color: '#164678', from: L * 0.79 }, cheat: { color: '#1b518a', width: 0.5, ang: -0.10, u0: cfg.noseLen + 1.0, u1: L - 0.5, riseFrom: L * 0.71, rise: 0.28 }, text: { str: '747-8F CARGO', u: L * 0.34, ang: 0.5, size: 0.70, color: '#184a7d' }, skyboundScheme: 'freighter' }, 0x1b4577);
    } else if (choice === 'citationStandard') {
      set(0x263b55, { base: '#f8f8f6', belly: '#cbd2d8', tailBand: { color: '#263b55', from: L * 0.77 }, cheat: { color: '#5b7f9e', width: 0.3, ang: -0.10, u0: cfg.noseLen + 0.2, u1: L - 0.6, riseFrom: L * 0.72, rise: 0.23 }, text: { str: modelKey === 'citationLongitude' ? 'CITATION LONGITUDE' : 'CITATION LATITUDE', u: L * 0.35, ang: 0.5, size: 0.32, color: '#233d5b' }, skyboundScheme: 'citation' }, 0x263b55);
    }
    if (skyboundPaintProfiles[choice]) {
      const p = skyboundPaintProfiles[choice];
      set(parseInt(p[2].replace('#',''),16), {
        base:p[0], belly:p[1], tailBand:{color:p[2],from:L*0.77},
        cheat:{color:p[2],width:0.30,ang:-0.10,u0:cfg.noseLen+0.8,u1:L-0.6,riseFrom:L*0.71,rise:0.24},
        text:{str:p[4],u:L*0.30,ang:0.50,size:L<25?0.40:0.68,color:p[3]}, skyboundScheme:'plain'
      }, parseInt(p[2].replace('#',''),16));
    }
    if (choice === 'skyboundBeluga' || choice === 'skyboundCargo' || choice === 'skybound' || choice === 'airbusBeluga') {
      // Face details and aircraft-specific motifs are rendered by makeFuselageTexture below.
    }
    return output;
  }

  // Carrier-inspired fin artwork is mapped to the actual vertical-tail geometry.
  // UVs are rebuilt from the fin's chord/height bounds so the design is legible on every model scale.
  function skyboundTailMaterial(cfg, fallbackMaterial, geometry) {
    const scheme = cfg && cfg.livery && cfg.livery.skyboundScheme;
    const profileKey = scheme && scheme.indexOf('skybound-') === 0 ? scheme.slice(9) : '';
    const profile = profileKey && skyboundPaintProfiles[profileKey];
    if (!scheme || scheme === 'plain') return fallbackMaterial;
    const positions = geometry.getAttribute('position');
    if (!positions) return fallbackMaterial;
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox;
    const minZ = bounds.min.z, maxZ = bounds.max.z, minY = bounds.min.y, maxY = bounds.max.y;
    const uv = new Float32Array(positions.count * 2);
    const zSpan = Math.max(0.001, maxZ - minZ), ySpan = Math.max(0.001, maxY - minY);
    for (let i = 0; i < positions.count; i++) {
      uv[i * 2] = (positions.getZ(i) - minZ) / zSpan;
      uv[i * 2 + 1] = (positions.getY(i) - minY) / ySpan;
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 512;
    const x = canvas.getContext('2d');
    if (!x) return fallbackMaterial;
    const g = x.createLinearGradient(0, 0, 220, 512);
    if (scheme === 'spirit') { g.addColorStop(0, '#191a1d'); g.addColorStop(1, '#0a0c0e'); }
    else if (scheme === 'jetblue') { g.addColorStop(0, '#0b4f98'); g.addColorStop(1, '#06254e'); }
    else if (scheme === 'caribbean') { g.addColorStop(0, '#e13a9b'); g.addColorStop(0.45, '#a81779'); g.addColorStop(0.78, '#68206d'); g.addColorStop(1, '#32194b'); }
    else if (scheme === 'delta') { g.addColorStop(0, '#183968'); g.addColorStop(0.72, '#0b2348'); g.addColorStop(1, '#9d142c'); }
    else if (scheme === 'united') { g.addColorStop(0, '#2489c7'); g.addColorStop(0.45, '#155b9b'); g.addColorStop(1, '#09265b'); }
    else if (scheme === 'belugaxl') { g.addColorStop(0, '#258fbb'); g.addColorStop(1, '#07517f'); }
    else if (scheme === 'skyboundbeluga') { g.addColorStop(0, '#14597f'); g.addColorStop(1, '#071d39'); }
    else if (scheme === 'skyboundcargo') { g.addColorStop(0, '#287da9'); g.addColorStop(1, '#102e58'); }
    else if (scheme === 'freighter') { g.addColorStop(0, '#356c9a'); g.addColorStop(1, '#102d54'); }
    else if (scheme === 'citation') { g.addColorStop(0, '#536e88'); g.addColorStop(1, '#182a40'); }
    else if (profile) {
      const tailBase = {
        lufthansa:'#05164d', emirates:'#d71920', british:'#012169', qatar:'#5c0632', klm:'#0877b9',
        airFrance:'#002157', singapore:'#13234b', cathay:'#006564', qantas:'#d71920', jal:'#f8f8f6',
        ana:'#142b64', korean:'#164b9a', airChina:'#c71920', airCanada:'#d71920', american:'#15345b',
        finnair:'#071d49', etihad:'#4d4946', iberia:'#d71920', indigo:'#172b85', wizz:'#c6007e',
        ups:'#5b351d', atlas:'#173c69', cargolux:'#d71920', cathayCargo:'#08765b', koreanCargo:'#143b70',
        airChinaCargo:'#c71920', nipponCargo:'#092957', silkWayWest:'#173c6b', airBridgeCargo:'#203b70',
        airDolomiti:'#174b3b', austrian:'#c8102e', azul:'#0876bb', airPeace:'#c8102e', airlink:'#007f66',
        airSerbia:'#c8102e', arkia:'#1676b8', aerolineas:'#75aadb', aeromexico:'#073c6b', alliance:'#153c68',
        qantasLink:'#d71920', unitedNigeria:'#173f6b', airFranceHop:'#153b70', lot:'#143b70', skywest:'#173c69',
        binter:'#168c5b', helvetic:'#d71920', porter:'#153c58', azores:'#006b83', tap:'#d71920', breeze:'#1b679b',
        aeromexico:'#073c6b', national:'#184a7d', kalitta:'#123b68', asiana:'#7b1b3a', easyJet:'#f47721',
        airIndia:'#b32025', airKiribati:'#186c50'
      };
      const b = tailBase[profileKey] || profile[2];
      const tailEnd = { lufthansa:'#001038', emirates:'#a50e18', british:'#081b3f', qatar:'#36031e', jal:'#f8f8f6', airCanada:'#b90f1a', qantas:'#a70f1a', ups:'#3f2417' }[profileKey] || profile[3] || b;
      g.addColorStop(0, b); g.addColorStop(0.68, b); g.addColorStop(1, tailEnd);
    }
    else { g.addColorStop(0, '#155b73'); g.addColorStop(1, '#071e32'); }
    x.fillStyle = g; x.fillRect(0, 0, canvas.width, canvas.height);
    if (scheme === 'spirit') {
      x.strokeStyle = '#f5df00'; x.lineWidth = 23;
      for (let k = -3; k < 8; k++) { x.beginPath(); x.moveTo(k * 58 - 80, 0); x.lineTo(k * 58 + 155, 512); x.stroke(); }
      x.fillStyle = '#111315'; x.fillRect(0, 300, 256, 212);
      x.fillStyle = '#f5df00'; x.font = '900 33px Arial'; x.textAlign = 'center'; x.fillText('spirit', 128, 418);
    } else if (scheme === 'jetblue') {
      const colors = ['#29a9cf','#f4f7fb','#1765aa','#69c5d8','#17447d','#2a8aca'];
      for (let r = 0; r < 10; r++) for (let q = 0; q < 6; q++) {
        x.fillStyle = colors[(r * 3 + q * 5 + r * q) % colors.length];
        x.fillRect(q * 43 + (r % 2) * 8, 230 + r * 29, 35, 22);
      }
      x.fillStyle = '#ffffff'; x.font = '800 31px Arial'; x.textAlign = 'center'; x.fillText('jetBlue', 128, 170);
    } else if (scheme === 'caribbean') {
      // Tropical multicolour tail marks based on Caribbean Airlines' published aircraft livery.
      x.lineCap = 'round'; x.lineJoin = 'round';
      x.strokeStyle = '#26bfd0'; x.lineWidth = 27; x.beginPath(); x.moveTo(26, 160); x.bezierCurveTo(94, 92, 181, 128, 213, 187); x.bezierCurveTo(235, 235, 177, 262, 147, 224); x.stroke();
      x.strokeStyle = '#f3d44c'; x.lineWidth = 18; x.beginPath(); x.moveTo(76, 216); x.bezierCurveTo(28, 280, 62, 351, 120, 372); x.bezierCurveTo(176, 389, 211, 354, 231, 316); x.stroke();
      x.strokeStyle = '#73c45a'; x.lineWidth = 15; x.beginPath(); x.moveTo(134, 222); x.bezierCurveTo(177, 258, 191, 311, 232, 344); x.stroke();
      x.strokeStyle = '#ffffff'; x.lineWidth = 9; x.beginPath(); x.moveTo(154, 181); x.lineTo(244, 153); x.stroke();
      x.fillStyle = '#ffffff'; x.font = '800 22px Arial'; x.textAlign = 'center'; x.fillText('CARIBBEAN', 128, 460);
    } else if (scheme === 'delta') {
      x.fillStyle = '#e31b3d'; x.beginPath(); x.moveTo(128, 72); x.lineTo(224, 265); x.lineTo(32, 265); x.closePath(); x.fill();
      x.fillStyle = '#ffffff'; x.beginPath(); x.moveTo(128, 108); x.lineTo(194, 246); x.lineTo(62, 246); x.closePath(); x.fill();
      x.fillStyle = '#173b6c'; x.beginPath(); x.moveTo(128, 140); x.lineTo(170, 225); x.lineTo(86, 225); x.closePath(); x.fill();
      x.fillStyle = '#ffffff'; x.font = '800 29px Arial'; x.textAlign = 'center'; x.fillText('DELTA', 128, 340);
      x.fillStyle = '#cf2039'; x.fillRect(0, 438, 256, 74);
    } else if (scheme === 'united') {
      x.fillStyle = '#ffffff'; x.beginPath(); x.arc(128, 240, 86, 0, Math.PI * 2); x.fill();
      x.save(); x.beginPath(); x.arc(128, 240, 78, 0, Math.PI * 2); x.clip();
      x.strokeStyle = '#1562a6'; x.lineWidth = 13;
      [-60,-30,0,30,60].forEach(function(y) { x.beginPath(); x.moveTo(30,240+y); x.bezierCurveTo(90,220+y,165,260+y,226,240+y); x.stroke(); });
      [-48,-20,20,48].forEach(function(v) { x.beginPath(); x.ellipse(128,240,Math.max(15,68-Math.abs(v)*0.5),75,v/180,0,Math.PI*2); x.stroke(); });
      x.restore(); x.fillStyle = '#ffffff'; x.font = '800 28px Arial'; x.textAlign = 'center'; x.fillText('UNITED', 128, 390);
    } else if (scheme === 'belugaxl' || scheme === 'skyboundbeluga') {
      x.fillStyle = '#effaff'; x.beginPath(); x.ellipse(128, 220, 96, 45, -0.12, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#126d98'; x.font = '800 23px Arial'; x.textAlign = 'center'; x.fillText('AIRBUS', 128, 228);
      x.fillStyle = '#ffffff'; x.font = '800 28px Arial'; x.fillText(scheme === 'belugaxl' ? 'BELUGA XL' : 'SKYBOUND', 128, 350);
      x.strokeStyle = scheme === 'belugaxl' ? '#9bdcf1' : '#38d6c4'; x.lineWidth = 11;
      x.beginPath(); x.moveTo(25, 425); x.quadraticCurveTo(128, 492, 238, 420); x.stroke();
    } else if (scheme === 'skybound' || scheme === 'skyboundcargo') {
      x.fillStyle = '#38d6c4'; x.beginPath(); x.moveTo(128, 50); x.lineTo(220, 232); x.lineTo(36, 232); x.closePath(); x.fill();
      x.strokeStyle = '#f0fffc'; x.lineWidth = 8; x.beginPath(); x.moveTo(128, 95); x.lineTo(184, 208); x.lineTo(72, 208); x.closePath(); x.stroke();
      x.fillStyle = '#ffffff'; x.font = '800 20px Arial'; x.textAlign = 'center'; x.fillText('SKYBOUND', 128, 310);
      if (scheme === 'skyboundcargo') { x.fillStyle = '#83f5e2'; x.fillText('CARGO', 128, 350); }
    } else if (scheme === 'freighter') {
      x.fillStyle = '#e3f1fb'; x.beginPath(); x.moveTo(0, 305); x.lineTo(256, 215); x.lineTo(256, 285); x.lineTo(0, 375); x.closePath(); x.fill();
      x.fillStyle = '#ffffff'; x.font = '800 22px Arial'; x.textAlign = 'center'; x.fillText('CARGO', 128, 165);
    } else if (scheme === 'citation') {
      x.strokeStyle = '#dce7ef'; x.lineWidth = 18;
      for (let k = 0; k < 4; k++) { x.beginPath(); x.moveTo(-25, 80 + k * 62); x.lineTo(190, 25 + k * 62); x.stroke(); }
      x.fillStyle = '#ffffff'; x.font = '800 20px Arial'; x.textAlign = 'center'; x.fillText('CITATION', 128, 420);
    }
    if (profile) {
      const k = profileKey, ac = profile[2], sec = profile[3], name = profile[4];
      // Layered fin panels: varied stripe count and angle keyed to the airline, kept behind the emblem.
      let seed = 0; for (let i = 0; i < k.length; i++) seed = (seed + k.charCodeAt(i) * (i + 3)) % 997;
      x.save(); x.globalAlpha = 0.48; x.strokeStyle = sec; x.lineWidth = 19;
      const bandCount = 2 + (seed % 4), tilt = 68 + (seed % 44);
      for (let j = 0; j < bandCount; j++) {
        const xx = -100 + j * (42 + (seed % 11));
        x.beginPath(); x.moveTo(xx, 0); x.lineTo(xx + tilt, 512); x.stroke();
      }
      x.globalAlpha = 1; x.restore();
      x.save();
      // Each well-known carrier gets its signature visual element rather than a plain colour block.
      if (k === 'lufthansa') {
        x.strokeStyle = '#ffffff'; x.lineWidth = 7; x.beginPath(); x.arc(128, 205, 69, 0, Math.PI*2); x.stroke();
        x.strokeStyle = '#ffffff'; x.lineWidth = 10; x.lineCap='round'; x.beginPath(); x.moveTo(72,222); x.lineTo(172,182); x.lineTo(147,220); x.lineTo(198,205); x.moveTo(113,191); x.lineTo(145,160); x.lineTo(172,182); x.stroke();
      } else if (k === 'emirates') {
        // UAE flag colours sweep diagonally across the red fin, matching the current flowing tail flag.
        x.save(); x.globalAlpha=0.95; x.fillStyle='#ffffff'; x.beginPath(); x.moveTo(14,90); x.bezierCurveTo(80,118,160,52,250,80); x.lineTo(250,125); x.bezierCurveTo(160,95,80,160,14,135); x.closePath(); x.fill();
        x.fillStyle='#13864b'; x.beginPath(); x.moveTo(14,136); x.bezierCurveTo(83,163,163,100,250,126); x.lineTo(250,163); x.bezierCurveTo(163,136,82,200,14,174); x.closePath(); x.fill();
        x.fillStyle='#171717'; x.beginPath(); x.moveTo(14,175); x.bezierCurveTo(84,202,163,138,250,164); x.lineTo(250,194); x.bezierCurveTo(163,166,84,236,14,210); x.closePath(); x.fill(); x.restore();
        x.fillStyle='#ffffff'; x.font='800 27px Arial'; x.textAlign='center'; x.fillText('الإمارات',128,310);
      } else if (k === 'british') {
        x.strokeStyle='#ffffff'; x.lineWidth=49; x.beginPath(); x.moveTo(-30,80); x.lineTo(286,420); x.moveTo(286,80); x.lineTo(-30,420); x.stroke();
        x.strokeStyle='#c8102e'; x.lineWidth=19; x.beginPath(); x.moveTo(-30,80); x.lineTo(286,420); x.moveTo(286,80); x.lineTo(-30,420); x.stroke();
        x.strokeStyle='#ffffff'; x.lineWidth=57; x.beginPath(); x.moveTo(128,0); x.lineTo(128,512); x.moveTo(0,256); x.lineTo(256,256); x.stroke();
        x.strokeStyle='#c8102e'; x.lineWidth=28; x.beginPath(); x.moveTo(128,0); x.lineTo(128,512); x.moveTo(0,256); x.lineTo(256,256); x.stroke();
      } else if (k === 'united') {
        x.fillStyle='#ffffff'; x.beginPath(); x.arc(128,220,96,0,Math.PI*2); x.fill(); x.save(); x.beginPath(); x.arc(128,220,85,0,Math.PI*2); x.clip();
        x.strokeStyle='#2489c7'; x.lineWidth=12; [-60,-30,0,30,60].forEach(function(y){x.beginPath();x.moveTo(24,220+y);x.bezierCurveTo(80,198+y,176,242+y,232,220+y);x.stroke();});
        [0.2,0.55,0.9,1.2].forEach(function(a){x.beginPath();x.ellipse(128,220,70,84,a,0,Math.PI*2);x.stroke();}); x.restore();
      } else if (k === 'qatar') {
        x.strokeStyle='#e9d8c7'; x.lineWidth=18; x.lineCap='round'; x.beginPath(); x.moveTo(70,260); x.bezierCurveTo(28,160,64,86,116,116); x.bezierCurveTo(139,128,146,167,128,188); x.bezierCurveTo(155,139,188,112,202,145); x.bezierCurveTo(227,205,191,255,151,268); x.stroke();
      } else if (k === 'klm') {
        x.fillStyle='#ffffff'; x.beginPath(); x.moveTo(71,205);x.lineTo(81,163);x.lineTo(103,180);x.lineTo(128,133);x.lineTo(153,180);x.lineTo(175,163);x.lineTo(185,205);x.closePath();x.fill();
        x.fillStyle='#ffffff'; [86,107,128,149,170].forEach(function(xx){x.beginPath();x.arc(xx,225,5,0,Math.PI*2);x.fill();}); x.fillRect(88,236,80,17);
      } else if (k === 'airFrance') {
        x.fillStyle='#ffffff'; x.beginPath();x.moveTo(0,160);x.lineTo(256,42);x.lineTo(256,98);x.lineTo(0,218);x.closePath();x.fill();
        x.fillStyle='#e31b54'; x.beginPath();x.moveTo(0,220);x.lineTo(256,102);x.lineTo(256,129);x.lineTo(0,247);x.closePath();x.fill();
      } else if (k === 'singapore') {
        x.strokeStyle='#f2b233'; x.lineWidth=24; x.lineCap='round';x.beginPath();x.moveTo(45,250);x.bezierCurveTo(90,115,169,120,211,174);x.bezierCurveTo(172,178,130,213,110,274);x.bezierCurveTo(135,245,168,233,196,245);x.stroke();
        x.strokeStyle='#ffffff';x.lineWidth=5;x.beginPath();x.moveTo(60,276);x.quadraticCurveTo(128,310,205,265);x.stroke();
      } else if (k === 'cathay' || k === 'cathayCargo') {
        x.strokeStyle='#ffffff';x.lineWidth=18;x.lineCap='round';
        for(let j=0;j<6;j++){x.beginPath();x.moveTo(25,155+j*24);x.quadraticCurveTo(118,125+j*19,225,95+j*17);x.stroke();}
      } else if (k === 'qantas' || k === 'qantasLink') {
        x.fillStyle='#ffffff';x.beginPath();x.moveTo(38,245);x.lineTo(60,177);x.lineTo(92,192);x.lineTo(111,136);x.lineTo(143,166);x.lineTo(177,154);x.lineTo(209,112);x.lineTo(199,184);x.lineTo(177,226);x.lineTo(145,249);x.lineTo(104,242);x.lineTo(70,263);x.closePath();x.fill();
      } else if (k === 'jal' || k === 'airCanada') {
        x.fillStyle='#ffffff';x.beginPath();x.arc(128,220,100,0,Math.PI*2);x.fill();x.fillStyle=ac;x.beginPath();x.arc(128,220,72,0,Math.PI*2);x.fill();
        if(k==='jal'){x.fillStyle='#ffffff';x.beginPath();x.moveTo(62,245);x.lineTo(175,175);x.lineTo(142,229);x.lineTo(198,211);x.lineTo(154,252);x.closePath();x.fill();}
        else {x.fillStyle='#ffffff';x.beginPath();x.moveTo(128,154);x.lineTo(145,205);x.lineTo(199,205);x.lineTo(156,237);x.lineTo(174,290);x.lineTo(128,257);x.lineTo(82,290);x.lineTo(100,237);x.lineTo(57,205);x.lineTo(111,205);x.closePath();x.fill();}
      } else if (k === 'korean') {
        x.fillStyle='#ffffff';x.beginPath();x.arc(128,218,91,0,Math.PI*2);x.fill();x.fillStyle='#c71920';x.beginPath();x.arc(128,207,44,Math.PI,Math.PI*2);x.fill();x.fillStyle='#ffffff';x.beginPath();x.arc(128,229,44,0,Math.PI);x.fill();x.fillStyle='#164b9a';x.beginPath();x.arc(128,229,44,Math.PI,Math.PI*2);x.fill();
      } else if (k === 'american' || k === 'atlas' || k === 'nipponCargo' || k === 'airChinaCargo') {
        x.fillStyle='#ffffff';x.beginPath();x.arc(128,210,82,0,Math.PI*2);x.fill();x.save();x.beginPath();x.arc(128,210,73,0,Math.PI*2);x.clip();
        for(let j=0;j<7;j++){x.fillStyle=j%2?'#ffffff':'#c8102e';x.fillRect(30,150+j*17,196,10);}
        x.fillStyle='#173c69';x.fillRect(30,150,90,62);x.restore();
      } else if (k === 'ups') {
        x.fillStyle='#f6d66b';x.beginPath();x.moveTo(64,145);x.lineTo(192,145);x.lineTo(182,263);x.lineTo(128,302);x.lineTo(74,263);x.closePath();x.fill();
        x.fillStyle='#5b351d';x.beginPath();x.moveTo(78,158);x.lineTo(178,158);x.lineTo(170,250);x.lineTo(128,279);x.lineTo(86,250);x.closePath();x.fill();
        x.fillStyle='#f6d66b';x.font='900 42px Arial';x.textAlign='center';x.fillText('UPS',128,222);
      } else if (k === 'etihad') {
        x.strokeStyle='#c4a36a';x.lineWidth=13;for(let j=-2;j<7;j++){x.beginPath();x.moveTo(j*56,0);x.lineTo(j*56+160,512);x.stroke();}
        x.strokeStyle='#ffffff';x.lineWidth=3;for(let j=-2;j<7;j++){x.beginPath();x.moveTo(j*56+20,0);x.lineTo(j*56+180,512);x.stroke();}
      } else if (k === 'finnair') {
        x.fillStyle='#ffffff';x.beginPath();x.moveTo(0,280);x.lineTo(256,80);x.lineTo(256,155);x.lineTo(0,355);x.closePath();x.fill();
        x.fillStyle='#ffffff';x.font='900 105px Arial';x.textAlign='center';x.fillText('F',128,245);
      } else if (k === 'iberia') {
        x.lineCap='round';x.strokeStyle='#f2b323';x.lineWidth=28;x.beginPath();x.moveTo(15,300);x.bezierCurveTo(100,235,145,140,248,112);x.stroke();x.strokeStyle='#d71920';x.lineWidth=26;x.beginPath();x.moveTo(18,340);x.bezierCurveTo(102,280,154,185,250,160);x.stroke();
      } else if (k === 'airIndia') {
        x.strokeStyle='#d9b56b';x.lineWidth=7;for(let j=0;j<16;j++){x.beginPath();x.moveTo(128,200);x.lineTo(128+95*Math.cos(j*Math.PI/8),200+95*Math.sin(j*Math.PI/8));x.stroke();}x.fillStyle='#ffffff';x.beginPath();x.arc(128,200,43,0,Math.PI*2);x.fill();x.fillStyle=ac;x.font='900 30px Arial';x.textAlign='center';x.fillText('AI',128,211);
      } else if (k === 'easyJet' || k === 'wizz' || k === 'indigo' || k === 'azul' || k === 'austrian' || k === 'airPeace' || k === 'airlink' || k === 'airSerbia' || k === 'arkia' || k === 'binter' || k === 'lot' || k === 'aerolineas' || k === 'aeromexico' || k === 'airDolomiti' || k === 'porter' || k === 'azores' || k === 'breeze' || k === 'helvetic' || k === 'skywest' || k === 'alliance' || k === 'qantasLink' || k === 'unitedNigeria' || k === 'airFranceHop') {
        x.fillStyle='#ffffff';x.beginPath();x.arc(128,208,80,0,Math.PI*2);x.fill();x.fillStyle=ac;x.beginPath();x.arc(128,208,67,0,Math.PI*2);x.fill();
        x.fillStyle='#ffffff';x.font='900 '+(name.length>12?'22':'35')+'px Arial';x.textAlign='center';x.textBaseline='middle';x.fillText((name.replace(/[^A-Z]/g,'').slice(0,3)||name.slice(0,3).toUpperCase()),128,210);
      } else {
        // Brand monogram plus diagonal slash pattern for the remaining regional and cargo operators.
        x.fillStyle='#ffffff';x.beginPath();x.arc(128,208,76,0,Math.PI*2);x.fill();x.fillStyle=ac;x.beginPath();x.arc(128,208,65,0,Math.PI*2);x.fill();
        x.save();x.translate(128,208);x.rotate(-0.15);x.fillStyle=sec;x.fillRect(-49,-12,98,24);x.fillStyle='#ffffff';x.font='900 '+(name.length>12?'17':'25')+'px Arial';x.textAlign='center';x.textBaseline='middle';x.fillText((name.replace(/[^A-Z]/g,'').slice(0,4)||name.slice(0,4).toUpperCase()),0,0);x.restore();
      }
      // Brand name in a high-contrast footer remains readable in the exterior view.
      x.fillStyle = '#ffffff'; x.font = '800 ' + (name.length > 12 ? '16' : '21') + 'px Arial'; x.textAlign='center'; x.textBaseline='middle';
      x.fillText(name.toUpperCase(),128,462,238);
      x.strokeStyle='#ffffff'; x.globalAlpha=0.8; x.lineWidth=3; x.beginPath();x.moveTo(16,427);x.lineTo(240,427);x.stroke();x.restore();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = 2;
    const mat = new THREE.MeshPhongMaterial({ map: texture, shininess: 58, specular: 0x55636f, side: THREE.DoubleSide });
    mat.userData.skyboundTailTexture = texture;
    return mat;
  }

  // Clip an indexed or non-indexed surface exactly at the cargo-door hinge plane.
  // This gives both the fixed fuselage and moving door a clean straight cut instead of splitting whole triangles by their centroid.
  function skyboundClipGeometryAtZ(geometry, hingeZ) {
    const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal'), uv = geometry.getAttribute('uv'), idx = geometry.getIndex();
    const fixed = [], moving = [];
    function vertex(i) { return { x:p.getX(i), y:p.getY(i), z:p.getZ(i), nx:n?n.getX(i):0, ny:n?n.getY(i):1, nz:n?n.getZ(i):0, u:uv?uv.getX(i):0, v:uv?uv.getY(i):0 }; }
    function cut(a,b) {
      const t = (hingeZ - a.z) / (b.z - a.z);
      return { x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t, z:hingeZ, nx:a.nx+(b.nx-a.nx)*t, ny:a.ny+(b.ny-a.ny)*t, nz:a.nz+(b.nz-a.nz)*t, u:a.u+(b.u-a.u)*t, v:a.v+(b.v-a.v)*t };
    }
    function clip(poly, front) {
      const out = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i+1)%poly.length];
        const ia = front ? a.z <= hingeZ + 1e-7 : a.z >= hingeZ - 1e-7;
        const ib = front ? b.z <= hingeZ + 1e-7 : b.z >= hingeZ - 1e-7;
        if (ia && ib) out.push(b);
        else if (ia && !ib) { if (Math.abs(b.z-a.z)>1e-9) out.push(cut(a,b)); }
        else if (!ia && ib) { if (Math.abs(b.z-a.z)>1e-9) out.push(cut(a,b)); out.push(b); }
      }
      return out;
    }
    function emit(target, poly) {
      for (let i = 1; i < poly.length - 1; i++) [poly[0],poly[i],poly[i+1]].forEach(function(v) {
        target.push(v.x,v.y,v.z,v.nx,v.ny,v.nz,v.u,v.v);
      });
    }
    const triCount = idx ? idx.count : p.count;
    for (let i = 0; i < triCount; i += 3) {
      const tri = [vertex(idx ? idx.getX(i) : i), vertex(idx ? idx.getX(i+1) : i+1), vertex(idx ? idx.getX(i+2) : i+2)];
      emit(moving, clip(tri, true)); emit(fixed, clip(tri, false));
    }
    function build(data) {
      const pos = [], norm = [], tex = [];
      for (let i = 0; i < data.length; i += 8) { pos.push(data[i],data[i+1],data[i+2]); norm.push(data[i+3],data[i+4],data[i+5]); tex.push(data[i+6],data[i+7]); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(norm,3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(tex,2));
      g.computeBoundingBox(); g.computeBoundingSphere(); return g;
    }
    return { fixed: build(fixed), moving: build(moving) };
  }

  // Add carrier-style markings to the actual generated canvas texture (not a menu mock-up).
  const skyboundOriginalFuselageTexture = makeFuselageTexture;
  makeFuselageTexture = function(c) {
    const tex = skyboundOriginalFuselageTexture(c);
    const scheme = c.skyboundScheme;
    if (!scheme || scheme === 'plain') return tex;
    const canvas = tex.image;
    const x = canvas && canvas.getContext ? canvas.getContext('2d') : null;
    if (!x) return tex;
    const W = canvas.width, H = canvas.height, L = c.L || 1;
    const mx = W / L, TAU = Math.PI * 2;
    const vOf = function(side, ang) { return (side > 0 ? 0.25 - ang / TAU : 0.75 + ang / TAU); };
    [1, -1].forEach(function(side) {
      const cy = vOf(side, 0.20) * H;
      const cx = L * 0.865 * mx;
      x.save();
      if (scheme === 'jetblue') {
        const cols = ['#31afd3','#0b6eae','#7bc8d9','#edf5fa','#245b9b','#16427f'];
        for (let r = -3; r <= 3; r++) for (let q = -4; q <= 4; q++) {
          x.fillStyle = cols[(Math.abs(r * 3 + q * 5) + q + 20) % cols.length];
          x.fillRect(cx + q * 13 - 4, cy + r * 10 - 3, 10, 7);
        }
      } else if (scheme === 'spirit') {
        x.strokeStyle = '#f0d800'; x.lineWidth = 5;
        for (let k = -70; k < 100; k += 18) { x.beginPath(); x.moveTo(cx - 58 + k, cy + 30); x.lineTo(cx - 15 + k, cy - 30); x.stroke(); }
      } else if (scheme === 'caribbean') {
        x.lineCap = 'round';
        x.strokeStyle = '#d43b9b'; x.lineWidth = 7; x.beginPath(); x.moveTo(cx - 55, cy + 18); x.bezierCurveTo(cx - 18, cy - 28, cx + 16, cy + 31, cx + 53, cy - 16); x.stroke();
        x.strokeStyle = '#25a9c6'; x.lineWidth = 5; x.beginPath(); x.moveTo(cx - 45, cy + 27); x.bezierCurveTo(cx - 10, cy - 5, cx + 20, cy + 33, cx + 45, cy + 2); x.stroke();
        x.strokeStyle = '#9ecb52'; x.lineWidth = 4; x.beginPath(); x.moveTo(cx - 40, cy + 34); x.bezierCurveTo(cx - 1, cy + 3, cx + 20, cy + 38, cx + 40, cy + 16); x.stroke();
      } else if (scheme === 'delta') {
        x.fillStyle = '#c51f3a'; x.beginPath(); x.moveTo(cx - 15, cy + 28); x.lineTo(cx, cy - 23); x.lineTo(cx + 15, cy + 28); x.closePath(); x.fill();
        x.fillStyle = '#17345d'; x.beginPath(); x.moveTo(cx - 26, cy + 28); x.lineTo(cx - 15, cy + 1); x.lineTo(cx - 5, cy + 28); x.closePath(); x.fill();
        x.fillStyle = '#f5f5f5'; x.fillRect(cx - 12, cy + 9, 24, 5);
      } else if (scheme === 'united') {
        x.fillStyle = '#1677bb'; x.beginPath(); x.arc(cx, cy, 24, 0, TAU); x.fill();
        x.strokeStyle = '#e8f4fb'; x.lineWidth = 2.4;
        [-14, -5, 5, 14].forEach(function(offset) { x.beginPath(); x.moveTo(cx - 19, cy + offset); x.bezierCurveTo(cx - 6, cy + offset - 5, cx + 6, cy + offset + 5, cx + 19, cy + offset); x.stroke(); });
        x.beginPath(); x.ellipse(cx, cy, 10, 22, 0, 0, TAU); x.stroke();
      } else if (scheme === 'belugaxl' || scheme === 'skyboundbeluga') {
        const eyeX = 7.3 * mx, eyeY = vOf(side, 0.07) * H;
        x.fillStyle = scheme === 'belugaxl' ? '#0c6c9f' : '#123b65';
        x.beginPath(); x.arc(eyeX, eyeY, 10, 0, TAU); x.fill();
        x.fillStyle = '#ffffff'; x.beginPath(); x.arc(eyeX + 2, eyeY - 2, 3, 0, TAU); x.fill();
        x.strokeStyle = scheme === 'belugaxl' ? '#1f779c' : '#38bcae'; x.lineWidth = 6;
        x.beginPath(); x.moveTo(3.4 * mx, vOf(side, 0.58) * H); x.quadraticCurveTo(8.0 * mx, vOf(side, 0.82) * H, 15.0 * mx, vOf(side, 0.57) * H); x.stroke();
        if (scheme === 'skyboundbeluga') {
          x.strokeStyle = '#38d6c4'; x.lineWidth = 9; x.beginPath(); x.moveTo(13 * mx, cy + 34); x.quadraticCurveTo(22 * mx, cy + 65, 35 * mx, cy + 38); x.stroke();
        }
      } else if (scheme === 'freighter') {
        x.fillStyle = '#d8e9f7'; x.fillRect(cx - 34, cy - 23, 68, 46);
        x.strokeStyle = '#174a7d'; x.lineWidth = 3; x.strokeRect(cx - 34, cy - 23, 68, 46);
        for (let k = -2; k <= 2; k++) { x.beginPath(); x.moveTo(cx - 28, cy + k * 7); x.lineTo(cx + 28, cy + k * 7); x.stroke(); }
      } else if (scheme === 'citation') {
        x.fillStyle = '#b3c8d9'; x.beginPath(); x.moveTo(cx - 24, cy + 20); x.lineTo(cx, cy - 24); x.lineTo(cx + 24, cy + 20); x.closePath(); x.fill();
        x.fillStyle = '#263b55'; x.fillRect(cx - 8, cy - 2, 16, 22);
      } else if (scheme === 'skybound') {
        x.fillStyle = '#38d6c4'; x.beginPath(); x.moveTo(cx - 23, cy + 20); x.lineTo(cx, cy - 25); x.lineTo(cx + 23, cy + 20); x.closePath(); x.fill();
        x.strokeStyle = '#e5fbf4'; x.lineWidth = 3; x.beginPath(); x.moveTo(cx - 12, cy + 16); x.lineTo(cx, cy - 12); x.lineTo(cx + 12, cy + 16); x.stroke();
      }
      x.restore();
    });
    // High-detail branded finish for every profile-driven carrier: layered pinstripes,
    // rivet/inspection marks, and a carrier-specific badge baked into the fuselage map.
    if (scheme.indexOf('skybound-') === 0) {
      const brandKey = scheme.slice(9), prof = skyboundPaintProfiles[brandKey];
      if (prof) {
        const ac = prof[2], sec = prof[3], label = prof[4];
        [1, -1].forEach(function(side) {
          const winY = vOf(side, 0.20) * H;
          const stripeY = vOf(side, -0.105) * H;
          const emblemY = winY + (side > 0 ? H * 0.038 : -H * 0.038);
          // Two fine parallel stripes make the cheatline feel painted rather than a single block.
          x.save(); x.lineCap = 'round';
          x.strokeStyle = sec; x.globalAlpha = 0.9; x.lineWidth = 3;
          x.beginPath(); x.moveTo(mx * (L * 0.18), stripeY + (side > 0 ? 4 : -4));
          x.lineTo(mx * (L * 0.75), stripeY + (side > 0 ? 4 : -4)); x.stroke();
          x.globalAlpha = 0.62; x.lineWidth = 1.5;
          x.beginPath(); x.moveTo(mx * (L * 0.20), stripeY + (side > 0 ? 9 : -9));
          x.lineTo(mx * (L * 0.73), stripeY + (side > 0 ? 9 : -9)); x.stroke();
          // The little badge is kept near the forward fuselage, clear of the main airline title.
          const bx = mx * (L * 0.205), by = emblemY, r = 12;
          x.globalAlpha = 1; x.fillStyle = ac; x.beginPath(); x.arc(bx, by, r, 0, TAU); x.fill();
          x.strokeStyle = '#f7fafc'; x.lineWidth = 2; x.stroke();
          x.save(); x.beginPath(); x.arc(bx, by, r - 1, 0, TAU); x.clip();
          if (brandKey === 'lufthansa') {
            x.strokeStyle = '#ffffff'; x.lineWidth = 2.2; x.beginPath(); x.moveTo(bx - 8, by + 3); x.lineTo(bx + 7, by - 2); x.lineTo(bx + 2, by + 5); x.moveTo(bx - 3, by - 5); x.lineTo(bx + 7, by - 2); x.stroke();
          } else if (brandKey === 'emirates') {
            x.fillStyle = '#ffffff'; x.fillRect(bx - r, by - 7, 2*r, 4); x.fillStyle = '#13864b'; x.fillRect(bx - r, by - 3, 2*r, 4); x.fillStyle = '#171717'; x.fillRect(bx - r, by + 1, 2*r, 4); x.fillStyle = '#d71920'; x.fillRect(bx - r, by - r, 4, 2*r);
          } else if (brandKey === 'british') {
            x.strokeStyle = '#ffffff'; x.lineWidth = 5; x.beginPath(); x.moveTo(bx - r, by - r); x.lineTo(bx + r, by + r); x.moveTo(bx + r, by - r); x.lineTo(bx - r, by + r); x.stroke();
            x.strokeStyle = '#c8102e'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(bx - r, by); x.lineTo(bx + r, by); x.moveTo(bx, by - r); x.lineTo(bx, by + r); x.stroke();
          } else if (brandKey === 'united') {
            x.strokeStyle = '#ffffff'; x.lineWidth = 1.5; [-6,-2,3,7].forEach(function(q){x.beginPath();x.moveTo(bx-r,by+q);x.bezierCurveTo(bx-2,by+q-4,bx+1,by+q+4,bx+r,by+q);x.stroke();});
          } else if (brandKey === 'airCanada' || brandKey === 'airChina' || brandKey === 'korean' || brandKey === 'jal') {
            x.fillStyle = '#ffffff'; x.beginPath(); x.arc(bx, by, 8, 0, TAU); x.fill();
            x.fillStyle = ac; x.beginPath(); x.arc(bx, by, 5, 0, TAU); x.fill();
            if (brandKey === 'korean') { x.fillStyle = sec; x.beginPath(); x.arc(bx-2,by-1,4,Math.PI,TAU);x.fill(); }
            if (brandKey === 'jal') { x.fillStyle='#ffffff';x.beginPath();x.moveTo(bx-6,by+2);x.lineTo(bx+5,by-4);x.lineTo(bx+2,by+5);x.closePath();x.fill(); }
          } else if (brandKey === 'qatar') {
            x.strokeStyle = '#ffffff'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(bx-7,by+6); x.bezierCurveTo(bx-2,by-8,bx+1,by-9,bx+6,by-2); x.bezierCurveTo(bx+10,by+5,bx+2,by+7,bx-1,by+3); x.stroke();
          } else if (brandKey === 'klm') {
            x.fillStyle = '#ffffff'; x.fillRect(bx-7,by+2,14,5); x.fillRect(bx-5,by-2,10,3); x.beginPath();x.moveTo(bx-7,by-3);x.lineTo(bx-3,by-8);x.lineTo(bx,by-4);x.lineTo(bx+3,by-8);x.lineTo(bx+7,by-3);x.closePath();x.fill();
          } else if (brandKey === 'singapore') {
            x.strokeStyle = sec; x.lineWidth = 2.6; x.beginPath(); x.moveTo(bx-8,by+5);x.quadraticCurveTo(bx-2,by-7,bx+7,by-4);x.quadraticCurveTo(bx+1,by+1,bx-3,by+7);x.stroke();
          } else if (brandKey === 'qantas') {
            x.fillStyle = '#ffffff'; x.beginPath(); x.moveTo(bx-8,by+2);x.lineTo(bx-3,by-5);x.lineTo(bx+1,by-2);x.lineTo(bx+7,by-7);x.lineTo(bx+5,by+1);x.lineTo(bx+1,by+6);x.lineTo(bx-4,by+5);x.closePath();x.fill();
          } else {
            // Carrier-specific initials and angled ribbons for operators without a simple roundel.
            x.strokeStyle = sec; x.lineWidth = 3.2; x.beginPath(); x.moveTo(bx-10,by+7);x.lineTo(bx+7,by-8);x.stroke();
            x.strokeStyle = '#ffffff'; x.lineWidth = 1.4; x.beginPath();x.moveTo(bx-8,by+8);x.lineTo(bx+9,by-7);x.stroke();
          }
          x.restore();
          // A subtle line of fastener dots and a fine edge on the lower fuselage add scale cues.
          x.fillStyle = sec; x.globalAlpha = 0.54;
          const rivetY = vOf(side, -0.23) * H;
          for (let rx = mx * (L * 0.24); rx < mx * (L * 0.77); rx += 22) {
            x.beginPath(); x.arc(rx, rivetY, 1.15, 0, TAU); x.fill();
          }
          x.globalAlpha = 0.58; x.strokeStyle = ac; x.lineWidth = 1.2;
          x.beginPath(); x.moveTo(mx * (L * 0.18), vOf(side, -0.30) * H); x.lineTo(mx * (L * 0.74), vOf(side, -0.30) * H); x.stroke();
          x.restore();
        });
        // Cargo operators get a second, unmistakable box/arrow cue near the aft titles.
        if (brandKey === 'ups' || brandKey === 'atlas' || brandKey === 'cargolux' || brandKey === 'cathayCargo' || brandKey === 'koreanCargo' || brandKey === 'airChinaCargo' || brandKey === 'nipponCargo' || brandKey === 'silkWayWest' || brandKey === 'airBridgeCargo') {
          [1,-1].forEach(function(side){
            const cy = vOf(side, 0.12) * H, cx = mx * L * 0.69;
            x.save(); x.globalAlpha = 0.9; x.strokeStyle = sec; x.lineWidth = 4;
            x.beginPath(); x.moveTo(cx-22,cy+10); x.lineTo(cx+18,cy-10); x.lineTo(cx+9,cy-10); x.moveTo(cx+18,cy-10); x.lineTo(cx+18,cy-1); x.stroke();
            x.strokeStyle = ac; x.lineWidth = 2; x.strokeRect(cx-30,cy-15,60,30); x.restore();
          });
        }
      }
    }
    tex.needsUpdate = true;
    return tex;
  };

  // Real-looking front-opening cargo door: split the fuselage's forward shell away from the fixed body and hinge it at the crown.
  function skyboundBuildCargoNose(cfg, modelKey, openDegrees) {
    const config = skyboundLiveryFor(cfg, modelKey);
    const built = buildAirlinerV2(config);
    const root = built.group;
    const fus = root.children.find(function(o) { return o && o.isMesh && o.geometry && o.geometry.userData && o.geometry.userData.profileAt; });
    if (!fus) throw new Error('Could not locate the fuselage shell needed for the cargo-door conversion.');
    const original = fus.geometry;
    const profileAt = original.userData.profileAt;
    const hingeZ = -config.L / 2 + config.noseLen;
    const profile = profileAt(hingeZ);
    const hingeY = profile.yc + profile.r * (config.hs || 1) * 0.90;
    const profileAtHinge = profileAt(hingeZ);
    const split = skyboundClipGeometryAtZ(original, hingeZ);
    fus.geometry = split.fixed;
    original.dispose();
    const doorPivot = new THREE.Group(); doorPivot.position.set(0, hingeY, hingeZ); root.add(doorPivot);
    split.moving.translate(0, -hingeY, -hingeZ);
    const doorMesh = new THREE.Mesh(split.moving, fus.material); doorMesh.castShadow = true; doorMesh.receiveShadow = true; doorPivot.add(doorMesh);

    // On the 747F, the front section of the upper-deck/cockpit hump belongs to the moving nose too.
    root.children.slice().forEach(function(child) {
      if (!child || !child.userData || !child.userData.skyboundNoseDoorPart || !child.geometry) return;
      const humpOriginal = child.geometry;
      const humpSplit = skyboundClipGeometryAtZ(humpOriginal, hingeZ);
      child.geometry = humpSplit.fixed;
      humpOriginal.dispose();
      humpSplit.moving.translate(0, 0, 0);
      const movingHump = new THREE.Mesh(humpSplit.moving, child.material);
      movingHump.position.copy(child.position).sub(doorPivot.position);
      movingHump.rotation.copy(child.rotation); movingHump.scale.copy(child.scale);
      movingHump.castShadow = child.castShadow; movingHump.receiveShadow = child.receiveShadow;
      doorPivot.add(movingHump);
    });

    const framePoints = [];
    for (let j = 0; j < 64; j++) {
      const th = (j / 64) * Math.PI * 2;
      framePoints.push(new THREE.Vector3(profileAtHinge.r * Math.sin(th), profileAtHinge.yc + profileAtHinge.r * (config.hs || 1) * Math.cos(th), hingeZ + 0.04));
    }
    const rimCurve = new THREE.CatmullRomCurve3(framePoints, true, 'centripetal');
    const rim = new THREE.Mesh(new THREE.TubeGeometry(rimCurve, 64, 0.12, 8, true), new THREE.MeshPhongMaterial({ color: 0x8b969f, shininess: 70, metalness: 0.25 }));
    root.add(rim);
    // Cargo deck with roller rails in the main bay, seen through the raised nose.
    const aftLen = Math.max(15, Math.min(config.L - config.noseLen - 2, config.L * 0.57));
    const floorY = -config.R * (config.hs || 1) * 0.48;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(config.R * 1.18, 0.18, aftLen), new THREE.MeshPhongMaterial({ color: 0x555e65, shininess: 18 }));
    floor.position.set(0, floorY, hingeZ + aftLen / 2 + 1.2); floor.receiveShadow = true; root.add(floor);
    const railMat = new THREE.MeshPhongMaterial({ color: 0xb7c2ca, shininess: 75, metalness: 0.35 });
    [-0.30, 0, 0.30].forEach(function(f) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, aftLen * 0.93), railMat);
      rail.position.set(config.R * f, floorY + 0.13, hingeZ + aftLen / 2 + 1.1); root.add(rail);
    });
    let sideDoor = null, updateSideDoor = null;
    let sideT = 0, sideTarget = 0;
    if (modelKey === 'boeing747Freighter') {
      const z0 = -config.L / 2, sideCenterZ = z0 + config.L * 0.455; // Boeing door-location drawing: approximately 34.7 m aft of nose
      const sideWidth = 3.41, sideHeight = 3.05, sideTopY = 1.38;
      const hs = config.hs || 1;
      const surfaceX = function(y, offset) { return -Math.sqrt(Math.max(0.05, config.R * config.R - Math.pow(y / hs, 2))) - (offset || 0); };
      const makeSideSurface = function(width, height, topY, offset, localize) {
        const hSegs = 10, zSegs = 20, bottomY = topY - height, verts = [], uvs = [], indices = [];
        for (let i = 0; i <= hSegs; i++) {
          const y = bottomY + height * (i / hSegs);
          const theta = Math.acos(Math.max(-1, Math.min(1, y / (config.R * hs))));
          for (let j = 0; j <= zSegs; j++) {
            const z = sideCenterZ - width / 2 + width * (j / zSegs), x = surfaceX(y, offset);
            verts.push(localize ? x - surfaceX(topY, 0.11) : x, localize ? y - topY : y, localize ? z - sideCenterZ : z);
            uvs.push((z - z0) / config.L, 0.25 - theta / (Math.PI * 2));
          }
        }
        for (let i = 0; i < hSegs; i++) for (let j = 0; j < zSegs; j++) {
          const a = i * (zSegs + 1) + j, b = (i + 1) * (zSegs + 1) + j, c = a + 1, d = b + 1;
          indices.push(a, b, c, b, d, c);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); geo.setIndex(indices); geo.computeVertexNormals(); geo.computeBoundingSphere();
        return geo;
      };
      const hole = new THREE.Mesh(makeSideSurface(sideWidth + 0.20, sideHeight + 0.18, sideTopY + 0.09, 0.035, false), new THREE.MeshPhongMaterial({ color: 0x111a20, shininess: 15, side: THREE.DoubleSide }));
      root.add(hole);
      const frameMat = new THREE.MeshPhongMaterial({ color: 0x8d9ba5, shininess: 70, metalness: 0.25 });
      const zA = sideCenterZ - sideWidth / 2, zB = sideCenterZ + sideWidth / 2, yB = sideTopY - sideHeight;
      const edge = function(points) { const cv = new THREE.CatmullRomCurve3(points); root.add(new THREE.Mesh(new THREE.TubeGeometry(cv, 24, 0.055, 6, false), frameMat)); };
      edge(Array.from({length:17}, function(_,i){ const z=zA+(zB-zA)*i/16; return new THREE.Vector3(surfaceX(sideTopY,0.07),sideTopY,z); }));
      edge(Array.from({length:17}, function(_,i){ const z=zA+(zB-zA)*i/16; return new THREE.Vector3(surfaceX(yB,0.07),yB,z); }));
      [zA,zB].forEach(function(z){ edge(Array.from({length:13}, function(_,i){ const y=yB+(sideTopY-yB)*i/12; return new THREE.Vector3(surfaceX(y,0.07),y,z); })); });
      const sideHingeX = surfaceX(sideTopY, 0.11), sidePivot = new THREE.Group();
      sidePivot.position.set(sideHingeX, sideTopY, sideCenterZ); root.add(sidePivot);
      const sidePanelMaterial = new THREE.MeshPhongMaterial({ map: fus.material.map, shininess: 58, specular: 0x55636f, side: THREE.DoubleSide });
      const sidePanel = new THREE.Mesh(makeSideSurface(sideWidth, sideHeight, sideTopY, 0.11, true), sidePanelMaterial);
      sidePanel.castShadow = true; sidePanel.receiveShadow = true; sidePivot.add(sidePanel);
      const rollerMat = new THREE.MeshPhongMaterial({ color: 0xb7c2ca, shininess: 75, metalness: 0.35 });
      [-0.72,0,0.72].forEach(function(x){ const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07,0.06,sideWidth*0.72),rollerMat); rail.position.set(x,-1.36,sideCenterZ); root.add(rail); });
      sideDoor = { status:'closed', isOpen:function(){ return sideTarget > 0.5 || sideT > 0.5; }, set:function(v){ sideTarget = v ? 1 : 0; }, toggle:function(){ sideTarget = sideTarget ? 0 : 1; return !!sideTarget; } };
      const sideAngle = -98 * Math.PI / 180;
      updateSideDoor = function(dt){ sideT += (sideTarget-sideT) * (1-Math.exp(-Math.max(0.001,dt)*1.65)); if(Math.abs(sideTarget-sideT)<0.002)sideT=sideTarget; sidePivot.rotation.z=sideAngle*sideT; sideDoor.status=sideT<=0.002?'closed':sideT>=0.998?'open':(sideTarget?'opening':'closing'); };
    }
    let t = 0, target = 0;
    const fullAngle = (openDegrees || 95) * Math.PI / 180;
    const door = {
      status: 'closed',
      isOpen: function() { return target > 0.5 || t > 0.5; },
      set: function(v) { target = v ? 1 : 0; },
      toggle: function() { target = target ? 0 : 1; return !!target; }
    };
    const updateDoor = function(dt) {
      t += (target - t) * (1 - Math.exp(-Math.max(0.001, dt) * 1.65));
      if (Math.abs(target - t) < 0.002) t = target;
      doorPivot.rotation.x = fullAngle * t;
      if (updateSideDoor) updateSideDoor(dt);
      door.status = t <= 0.002 ? 'closed' : t >= 0.998 ? 'open' : (target ? 'opening' : 'closing');
    };
    const previousUpdate = built.update;
    return {
      group: root, propGroup: built.propGroup, gearBottom: built.gearBottom, gearGroup: built.gearGroup,
      door: door, sideDoor: sideDoor, update: function(dt, mode) { if (previousUpdate) previousUpdate(dt, mode); updateDoor(dt); }
    };
  }

  // Model specifications sized around published airframe proportions. Geometry is procedural and exterior-only.
  function skyboundCloneCfg(from, overrides) {
    const base = JSON.parse(JSON.stringify(PLANES_CFG[from]));
    Object.keys(overrides || {}).forEach(function(k) { base[k] = overrides[k]; });
    return base;
  }
  PLANES_CFG.citationLatitude = skyboundCloneCfg('g7500', {
    L: 20.0, R: 1.14, hs: 0.98, noseLen: 3.15, tailLen: 6.0, tailEndR: 0.17, tailUp: 0.65, noseDrop: 0.18,
    accent: 0x263b55, wingFrac: 0.40, wingY: -0.48, gearLen: 1.35,
    wing: { rc: 3.7, tc: 1.0, halfSpan: 10.25, sweep: 4.5, dih: 0.06, thick: 0.28, kink: { x: 3.1, sweep: 1.5, chord: 2.5 } },
    engineX: [], engRe: 0.50, engL: 2.65, winglet: 0.80, rearEngine: { zFrac: 0.78, re: 0.53, L: 2.75, y: 0.14 },
    fin: { rc: 4.2, tc: 1.5, h: 2.5, sweep: 3.2, zTEoff: 1.05 }, stab: { rc: 2.4, tc: 0.85, halfSpan: 3.1, sweep: 1.6, zTEoff: 0.2, dih: 0, tTail: true },
    noseGearZ: 3.6, noseWheelR: 0.20, mainWheelR: 0.28, mains: [{ x: 1.35, zFrac: 0.53, axles: 1, per: 2, spacing: 0 }]
  });
  PLANES_CFG.citationLongitude = skyboundCloneCfg('citationLatitude', {
    L: 23.0, R: 1.25, hs: 0.99, noseLen: 3.45, tailLen: 6.8, tailEndR: 0.18, tailUp: 0.78,
    wing: { rc: 4.2, tc: 1.05, halfSpan: 11.8, sweep: 5.2, dih: 0.06, thick: 0.30, kink: { x: 3.5, sweep: 1.7, chord: 2.8 } },
    rearEngine: { zFrac: 0.79, re: 0.59, L: 3.05, y: 0.16 }, fin: { rc: 4.5, tc: 1.55, h: 2.8, sweep: 3.45, zTEoff: 1.1 },
    stab: { rc: 2.55, tc: 0.88, halfSpan: 3.4, sweep: 1.8, zTEoff: 0.2, dih: 0, tTail: true }, noseGearZ: 3.95, noseWheelR: 0.22, mainWheelR: 0.30,
    mains: [{ x: 1.48, zFrac: 0.53, axles: 1, per: 2, spacing: 0 }]
  });
  function skyboundEJetCfg(length, radius, span, engineX, gearAxles) {
    const c = skyboundCloneCfg('a320', {
      L: length, R: radius, hs: 1.0, noseLen: length * 0.13, tailLen: length * 0.31, tailEndR: 0.18, tailUp: 1.25, noseDrop: 0.28,
      accent: 0x0b3d7a, wingFrac: 0.405, wingY: -0.48, gearLen: 1.8,
      wing: { rc: length * 0.16, tc: 1.35, halfSpan: span / 2, sweep: span * 0.25, dih: 0.075, thick: 0.45, kink: { x: 4.5, sweep: 2.0, chord: 3.4 } },
      engineX: [engineX], engRe: radius * 0.50, engL: radius * 2.45, winglet: 1.05,
      fin: { rc: 5.3, tc: 1.6, h: 4.2, sweep: 3.9, zTEoff: 2.55 },
      stab: { rc: 3.0, tc: 1.05, halfSpan: 5.1, sweep: 2.55, zTEoff: 2.0, dih: 0.045 },
      noseGearZ: length * 0.14, noseWheelR: 0.28, mainWheelR: 0.37,
      mains: [{ x: radius * 1.75, zFrac: 0.49, axles: gearAxles, per: 2, spacing: gearAxles > 1 ? 0.95 : 0 }]
    });
    return c;
  }
  PLANES_CFG.embraerE175 = skyboundEJetCfg(31.7, 1.55, 26.0, 4.25, 1);
  PLANES_CFG.embraerE190 = skyboundEJetCfg(36.2, 1.66, 28.7, 4.8, 1);
  PLANES_CFG.embraerE195 = skyboundEJetCfg(38.7, 1.70, 28.7, 5.0, 1);
  PLANES_CFG.embraerE175.engRe = 0.78; PLANES_CFG.embraerE175.engL = 3.4;
  PLANES_CFG.embraerE190.engRe = 0.84; PLANES_CFG.embraerE190.engL = 3.8;
  PLANES_CFG.embraerE195.engRe = 0.87; PLANES_CFG.embraerE195.engL = 4.0;
  PLANES_CFG.airbusBelugaXL = skyboundCloneCfg('a330', {
    L: 63.1, R: 4.25, hs: 1.22, noseLen: 14.5, tailLen: 17.5, tailEndR: 0.4, tailUp: 1.9, noseDrop: 0.70,
    accent: 0x126aa1, wingFrac: 0.41, wingY: -0.47, gearLen: 2.7,
    wing: { rc: 10.8, tc: 2.25, halfSpan: 29.5, sweep: 14.7, dih: 0.08, thick: 0.80, kink: { x: 8.0, sweep: 4.0, chord: 7.6 } },
    engineX: [10.3], engRe: 1.52, engL: 6.0, winglet: 2.1,
    fin: { rc: 10.2, tc: 3.05, h: 5.8, sweep: 6.5, zTEoff: 5.7 },
    stab: { rc: 5.8, tc: 1.8, halfSpan: 9.1, sweep: 4.7, zTEoff: 5.0, dih: 0.05 },
    noseGearZ: 10.0, noseWheelR: 0.56, mainWheelR: 0.66, mains: [{ x: 5.5, zFrac: 0.49, axles: 2, per: 2, spacing: 1.42 }, { x: 2.25, zFrac: 0.53, axles: 2, per: 2, spacing: 1.42 }]
  });
  PLANES_CFG.b747f = skyboundCloneCfg('b747', { noseLen: 10.0, tiltBogie: true, moveHumpWithNose: true, accent: 0x184a7d });
  PLANES_CFG.a330.tiltBogie = true;
  PLANES_CFG.b777.tiltBogie = true;
  PLANES_CFG.b787.tiltBogie = true;
  PLANES_CFG.b747.tiltBogie = true;

  const skyboundLiveryList = function(modelKey) { return (skyboundLiveryChoicesByModel[modelKey] || skyboundAirlineChoices).map(function(x) { return { key: x.key, label: x.label }; }); };
  PLANE_TYPES.citationLatitude = Object.assign(airlinerSpec('citationLatitude', { name: 'Citation Latitude', category: 'Private', field: 'Super-midsize business jet', maxSpeed: 245, minFlySpeed: 56, pitchAccel: 1.25, rollAccel: 1.8, yawAccel: 0.75, scale: 1.12 }), {
    build: function() { return buildAirlinerV2(skyboundLiveryFor(PLANES_CFG.citationLatitude, 'citationLatitude')); },
    liveries: [{ key: 'citationStandard', label: 'Citation Standard' }, { key: 'skybound', label: 'Skybound Systems' }]
  });
  PLANE_TYPES.citationLongitude = Object.assign(airlinerSpec('citationLongitude', { name: 'Citation Longitude', category: 'Private', field: 'Long-range business jet', maxSpeed: 260, minFlySpeed: 58, pitchAccel: 1.18, rollAccel: 1.65, yawAccel: 0.70, scale: 1.12 }), {
    build: function() { return buildAirlinerV2(skyboundLiveryFor(PLANES_CFG.citationLongitude, 'citationLongitude')); },
    liveries: [{ key: 'citationStandard', label: 'Citation Standard' }, { key: 'skybound', label: 'Skybound Systems' }]
  });
  ['embraerE175','embraerE190','embraerE195'].forEach(function(key) {
    const spec = { name: key === 'embraerE175' ? 'Embraer E175' : (key === 'embraerE190' ? 'Embraer E190' : 'Embraer E195'), category: 'Regional', field: 'Embraer E-Jet regional airliner', maxSpeed: 252, minFlySpeed: 60, pitchAccel: 0.95, rollAccel: 1.25, yawAccel: 0.55, scale: 1.08 };
    PLANE_TYPES[key] = Object.assign(airlinerSpec(key, spec), {
      build: function() { return buildAirlinerV2(skyboundLiveryFor(PLANES_CFG[key], key)); },
      liveries: skyboundLiveryList(key)
    });
  });
  PLANE_TYPES.airbusBelugaXL = Object.assign(airlinerSpec('a330', { name: 'Airbus Beluga XL', category: 'Cargo', field: 'Oversize aircraft-component transporter', maxSpeed: 230, minFlySpeed: 62, pitchAccel: 0.56, rollAccel: 0.64, yawAccel: 0.32, scale: 1.10 }), {
    build: function() { return skyboundBuildCargoNose(PLANES_CFG.airbusBelugaXL, 'airbusBelugaXL', 95); },
    cargoDoor: true, liveries: [{ key: 'airbusBeluga', label: 'Airbus Beluga XL' }, { key: 'skyboundBeluga', label: 'Skybound Systems XL' }]
  });
  PLANE_TYPES.boeing747Freighter = Object.assign(airlinerSpec('b747f', { name: 'Boeing 747-8F Freighter', category: 'Cargo', field: 'Main-deck nose-loading freighter', maxSpeed: 250, minFlySpeed: 63, pitchAccel: 0.56, rollAccel: 0.65, yawAccel: 0.33, scale: 1.12 }), {
    build: function() { return skyboundBuildCargoNose(PLANES_CFG.b747f, 'boeing747Freighter', 94); },
    cargoDoor: true, sideCargoDoor: true, liveries: [
      { key: 'ups', label: 'UPS Airlines' }, { key: 'atlas', label: 'Atlas Air' },
      { key: 'cargolux', label: 'Cargolux' }, { key: 'cathayCargo', label: 'Cathay Cargo' },
      { key: 'koreanCargo', label: 'Korean Air Cargo' }, { key: 'nipponCargo', label: 'Nippon Cargo Airlines' },
      { key: 'silkWayWest', label: 'Silk Way West Airlines' }, { key: 'airBridgeCargo', label: 'AirBridgeCargo (historic / stored)' }
    ]
  });

  Object.assign(PHYS, {
    citationLatitude: { mass: 16000, S: 49.0, AR: 9.8, T0: 52000, vsClean: 56, vsLand: 47, vmax: 245, wb: 7.3, mub: 0.42, maxSink: 3.8, tail: 0.22, alphaCmd: 0.17, toFlaps: 1, retract: true, reverser: true },
    citationLongitude: { mass: 22600, S: 50.0, AR: 10.0, T0: 66000, vsClean: 59, vsLand: 49, vmax: 260, wb: 8.0, mub: 0.42, maxSink: 3.7, tail: 0.21, alphaCmd: 0.17, toFlaps: 1, retract: true, reverser: true },
    embraerE175: { mass: 38000, S: 72.7, AR: 9.3, T0: 160000, vsClean: 67, vsLand: 53, vmax: 252, wb: 12.4, mub: 0.40, maxSink: 3.8, tail: 0.18, alphaCmd: 0.16, toFlaps: 1, retract: true, reverser: true },
    embraerE190: { mass: 51000, S: 92.0, AR: 9.4, T0: 180000, vsClean: 69, vsLand: 54, vmax: 258, wb: 13.4, mub: 0.40, maxSink: 3.7, tail: 0.18, alphaCmd: 0.16, toFlaps: 1, retract: true, reverser: true },
    embraerE195: { mass: 52500, S: 94.0, AR: 9.3, T0: 185000, vsClean: 70, vsLand: 55, vmax: 258, wb: 14.0, mub: 0.40, maxSink: 3.7, tail: 0.18, alphaCmd: 0.16, toFlaps: 1, retract: true, reverser: true },
    airbusBelugaXL: { mass: 227000, S: 361, AR: 9.3, T0: 480000, vsClean: 75, vsLand: 60, vmax: 230, wb: 25, mub: 0.38, maxSink: 3.5, tail: 0.17, alphaCmd: 0.14, toFlaps: 1, retract: true, reverser: true },
    boeing747Freighter: { mass: 448000, S: 554, AR: 8.0, T0: 1020000, vsClean: 82, vsLand: 63, vmax: 250, wb: 32, mub: 0.36, maxSink: 3.4, tail: 0.15, alphaCmd: 0.14, toFlaps: 1, retract: true, reverser: true }
  });
  ['citationLatitude','citationLongitude','embraerE175','embraerE190','embraerE195','airbusBelugaXL','boeing747Freighter'].forEach(derivePhys);

  // Apply the same visible livery picker to the original commercial fleet too.
  const skyboundConfigByAircraft = {
    airbusA320: 'a320', boeing787: 'b787', boeing777: 'b777', boeing747: 'b747',
    airbusA380: 'a380', airbusA350: 'a350'
  };
  Object.keys(skyboundConfigByAircraft).forEach(function(planeKey) {
    if (!PLANE_TYPES[planeKey] || !PLANES_CFG[skyboundConfigByAircraft[planeKey]]) return;
    PLANE_TYPES[planeKey].liveries = skyboundLiveryList(planeKey);
    PLANE_TYPES[planeKey].build = function() {
      return buildAirlinerV2(skyboundLiveryFor(PLANES_CFG[skyboundConfigByAircraft[planeKey]], planeKey));
    };
  });
  // The A330 keeps its dedicated, more detailed model and receives eight native texture themes.
  A330_LIVERIES.splice(0, A330_LIVERIES.length,
    { key: 'lufthansa', label: 'Lufthansa' }, { key: 'delta', label: 'Delta Air Lines' },
    { key: 'airCanada', label: 'Air Canada' }, { key: 'qatar', label: 'Qatar Airways' },
    { key: 'turkish', label: 'Turkish Airlines' }, { key: 'klm', label: 'KLM' },
    { key: 'cathay', label: 'Cathay Pacific' }, { key: 'asiana', label: 'Asiana Airlines' }
  );
  PLANE_TYPES.airbusA330.liveries = A330_LIVERIES;
  // Concorde is also a commercial aircraft; preserve its dedicated geometry, changing its paint texture only.
  if (PLANE_TYPES.concorde) {
    PLANE_TYPES.concorde.liveries = skyboundLiveryList('concorde');
    PLANE_TYPES.concorde.build = function() { return buildConcorde(false, skyboundFleetSelections.concorde || 'british'); };
  }

  const fsSideCargo = document.createElement('span'); fsSideCargo.id = 'fs-sidecargo'; fsSideCargo.className = 'hide'; document.getElementById('fstat').appendChild(fsSideCargo);
  const helpSideCargo = document.createElement('div'); helpSideCargo.style.display = 'none'; helpSideCargo.innerHTML = 'J — 747F side main-deck cargo door'; document.getElementById('help-panel').appendChild(helpSideCargo);
  function updateSideCargoBtn() { const b = document.getElementById('mm-sidecargo'), d = menuPreview.sideDoor; if (b && d) b.textContent = d.isOpen() ? 'CLOSE SIDE CARGO DOOR' : 'OPEN SIDE CARGO DOOR'; }
  const skyboundOriginalUpdateCargoBtn = updateCargoBtn;
  updateCargoBtn = function() { skyboundOriginalUpdateCargoBtn(); updateSideCargoBtn(); };
  function toggleSideCargoDoor() {
    const d = gameState === 'menu' ? menuPreview.sideDoor : (currentPlane && currentPlane.sideDoor);
    if (!d) return;
    if (gameState === 'playing' && !d.isOpen() && (!state.onGround || state.vel.length() > 12)) { flashMessage('STOP THE AIRCRAFT TO OPEN THE SIDE CARGO DOOR'); return; }
    const open = d.toggle();
    if (gameState === 'playing') flashMessage(open ? 'SIDE CARGO DOOR OPENING' : 'SIDE CARGO DOOR CLOSING');
    updateSideCargoBtn();
  }

  // Expose a compact livery picker in the existing aircraft information panel.
  const skyboundOriginalRenderMenu = renderMenu;
  renderMenu = function() {
    skyboundOriginalRenderMenu();
    const host = document.getElementById('mm-right');
    if (!host || menuTab !== 'aircraft') return;
    const spec = PLANE_TYPES[selectedPlaneKey];
    if (!spec) return;
    if (spec.sideCargoDoor) {
      const cargoButton = host.querySelector('#mm-cargo');
      if (cargoButton && !host.querySelector('#mm-sidecargo')) {
        const sideButton = document.createElement('button'); sideButton.type = 'button'; sideButton.id = 'mm-sidecargo'; sideButton.className = 'mm-act';
        cargoButton.insertAdjacentElement('afterend', sideButton);
        sideButton.addEventListener('click', function() { toggleSideCargoDoor(); updateSideCargoBtn(); });
      }
      const note = host.querySelector('#mm-sidecargo') && host.querySelector('#mm-sidecargo').nextElementSibling;
      if (note && note.tagName === 'P') note.innerHTML = 'In flight: <b>H</b> opens the nose cargo door; <b>J</b> opens the separate side main-deck door. Open only while stopped.';
      updateSideCargoBtn();
    }
    if (!Object.prototype.hasOwnProperty.call(skyboundFleetSelections, selectedPlaneKey)) return;
    const nativeLivery = host.querySelector('.an-lv');
    if (nativeLivery) {
      const nativeLabel = nativeLivery.previousElementSibling;
      if (nativeLabel && nativeLabel.tagName === 'P' && nativeLabel.textContent.trim() === 'Livery') nativeLabel.remove();
      nativeLivery.remove();
    }
    if (!spec.liveries || !spec.liveries.length) return;
    const panel = document.createElement('div');
    panel.className = 'skybound-livery-picker';
    panel.innerHTML = '<div class="skybound-livery-kicker">SKYBOUND SYSTEMS / EXTERIOR PAINT</div><div class="skybound-livery-title">Choose livery</div><div class="skybound-livery-options">' + spec.liveries.map(function(item) {
      const active = (skyboundFleetSelections[selectedPlaneKey] || spec.liveries[0].key) === item.key;
      const profile = skyboundPaintProfiles[item.key];
      const fallbackColors = { jetBlue:['#0a3a78','#28a9d8','#0b2e60'], spirit:['#f5df00','#17191d','#f5df00'], skybound:['#f7fafb','#123b65','#38d6c4'], skyboundBeluga:['#f7fafb','#123b65','#38d6c4'], skyboundCargo:['#f7fafb','#123b65','#38d6c4'], airbusBeluga:['#f9faf8','#126aa1','#1685b8'], citationStandard:['#f8f8f6','#263b55','#5b7f9e'], british:['#f8fafb','#012169','#c8102e'], concorde:['#f8fafb','#012169','#c8102e'], airFrance:['#fafafa','#002157','#e31b54'] };
      const sw = profile ? [profile[0],profile[2],profile[3]] : (fallbackColors[item.key] || ['#f7f9fb','#173c69','#c8102e']);
      const gradient = 'linear-gradient(125deg,' + sw[0] + ' 0 35%,' + sw[1] + ' 35% 70%,' + sw[2] + ' 70% 100%)';
      return '<button type="button" class="skybound-livery-option' + (active ? ' active' : '') + '" data-livery="' + item.key + '"><span class="skybound-livery-swatch" style="background:' + gradient + '"></span><span class="skybound-livery-label">' + item.label + (active ? ' ✓' : '') + '</span></button>';
    }).join('') + '</div><p class="skybound-livery-hint">Select an aircraft on the left, then choose one of its eight aircraft-appropriate airline paint schemes here. The 3D preview and the spawned aircraft update together; heritage tags mark retired or historic operators.</p>';
    host.insertBefore(panel, host.firstChild);
    panel.querySelectorAll('[data-livery]').forEach(function(button) {
      button.addEventListener('click', function() {
        const selectedLivery = button.getAttribute('data-livery');
        skyboundFleetSelections[selectedPlaneKey] = selectedLivery;
        if (selectedPlaneKey === 'airbusA330') setLivery('airbusA330', selectedLivery);
        renderMenu(); refreshMenuPreview();
      });
    });
  };

  // Lock all aircraft to exterior chase view; no cockpit view or interior assets are added.
  viewMode = 'chase';
  const skyboundKeyHandler = function(e) {
    if (e.code === 'KeyC') viewMode = 'chase';
    if (e.code === 'KeyJ') toggleSideCargoDoor();
  };
  window.addEventListener('keydown', skyboundKeyHandler, true);

  setTouchMode(touchMode);
  applyQuality(qualityKey, true);
  streamBoost = 10;


  // ================================================================
  // Caelvyr mobile launch shell, settings hub, wizard flow and updater.
  // ================================================================
  const CV_APP_VERSION_FALLBACK = '1.2.1';
  const CV_REPO_KEY = 'caelvyrUpdateRepository';
  const CV_LOCAL_CHANGELOG = 'V1.2.1 — THREE.JS R128 VEGETATION FIX\n• Fixed tree trunk, canopy, LOD and grass instance bounds using APIs supported by the bundled Three.js r128 renderer.\n• Kept per-island and grass frustum culling enabled with calculated instance bounds.\n• Includes the V1.2.0 forest and terrain graphics overhaul.\n• Increased the world tree-instance target to 112,000 across pine, deciduous, autumn and palm species.\n• Added island-scoped vegetation batches with close, middle and distant tree LODs.\n• Added textured foliage variation, subtle wind animation and low-cost airport grass clusters.\n• Added 2K/3K/4K terrain texture budgets, preset-based anisotropy and terrain detail.\n• Added independent Natural, Heavy and Very Heavy forest density settings.\n• Added adaptive render resolution for steadier performance on lower-end Chromebooks.\n• Preserved the existing aircraft, flight physics, airports, cities and offline simulator systems.';
  let cvCurrentUpdateAsset = null;
  let cvBootStarted = false;
  let cvPreviousSettingsContext = 'title';
  let cvLastRemoteChangelog = '';
  function cvNativeAppVersion() {
    try {
      if (window.CaelvyrApp && typeof window.CaelvyrApp.getAppVersion === 'function') {
        const v = String(window.CaelvyrApp.getAppVersion() || '').replace(/-debug$/i,'');
        const m = v.match(/\d+\.\d+\.\d+/); if (m) return m[0];
      }
    } catch (_) {}
    return CV_APP_VERSION_FALLBACK;
  }
  function cvSetReleaseVersion() {
    const node = document.getElementById('cv-release-version');
    if (node) node.textContent = 'release V' + cvNativeAppVersion();
  }
  function cvRunLoading(prefix, duration, onDone, progressId, percentId, messageId, messages) {
    const bar = document.getElementById(progressId), pct = document.getElementById(percentId), msg = document.getElementById(messageId);
    const stages = messages || ['Initializing flight systems…','Loading aircraft and airport data…','Finishing world rendering…','Ready for dispatch.'];
    const start = performance.now();
    function tick(now) {
      const p = Math.min(1, (now-start)/duration);
      const value = Math.floor(p*100);
      if (bar) bar.style.width = value + '%';
      if (pct) pct.textContent = String(value).padStart(2,'0') + '%';
      if (msg) msg.textContent = stages[Math.min(stages.length-1,Math.floor(p*stages.length))];
      if (p < 1) requestAnimationFrame(tick); else if (typeof onDone === 'function') onDone();
    }
    requestAnimationFrame(tick);
  }
  function cvGoToTitle() {
    gameState = 'menu';
    document.body.classList.remove('skybound-flight-running', 'skybound-map-open', 'skybound-replay-open', 'skybound-replay-flight');
    document.getElementById('pause-screen').classList.add('hidden');
    document.getElementById('menu-screen').classList.add('hidden');
    document.getElementById('hud').style.display = 'none';
    document.getElementById('pause-btn').style.display = 'none';
    document.getElementById('touch-ui').style.display = 'none';
    if (typeof skyboundControllerLauncher !== 'undefined') skyboundControllerLauncher.style.display = 'none';
    document.body.classList.add('cv-title-locked');
    document.getElementById('cv-title-screen').classList.remove('hidden');
    document.getElementById('cv-settings-modal').classList.add('hidden');
    document.getElementById('cv-addons-modal').classList.add('hidden');
    document.getElementById('cv-changelog-modal').classList.add('hidden');
    document.getElementById('cv-flight-loading').classList.add('hidden');
  }
  function cvInitializeAppShell() {
    if (cvBootStarted) return; cvBootStarted = true;
    document.body.classList.add('cv-title-locked');
    document.getElementById('cv-title-screen').classList.add('hidden');
    document.getElementById('cv-settings-modal').classList.add('hidden');
    document.getElementById('cv-addons-modal').classList.add('hidden');
    document.getElementById('cv-changelog-modal').classList.add('hidden');
    document.getElementById('cv-flight-loading').classList.add('hidden');
    if (typeof skyboundControllerLauncher !== 'undefined') skyboundControllerLauncher.style.display = 'none';
    const intro = document.getElementById('cv-intro-screen');
    let transitioned = false;
    const proceed = () => {
      if (transitioned) return; transitioned = true;
      intro.classList.add('hidden');
      const loader = document.getElementById('cv-boot-loading'); loader.classList.remove('hidden');
      cvRunLoading('boot', 1900, () => {
        loader.classList.add('hidden');
        document.getElementById('cv-title-screen').classList.remove('hidden');
        cvSetReleaseVersion(); cvUpdateWizardUI();
      }, 'cv-boot-progress','cv-boot-percent','cv-boot-message', ['Checking simulator modules…','Preparing terrain and aircraft…','Loading flight systems…','Flight deck ready.']);
    };
    document.getElementById('cv-intro-skip').addEventListener('click', proceed);
    window.setTimeout(proceed, 1500);
  }
  function cvUpdateWizardUI() {
    const order = ['aircraft','airport','start','conditions'];
    const captions = { aircraft:'01 / THE HANGAR · SELECT AIRCRAFT', airport:'02 / WORLD MAP · SELECT AIRPORT', start:'03 / AIRPORT PREVIEW · RUNWAY OR GATE', conditions:'04 / FLIGHT CONFIGURATION' };
    const index = Math.max(0,order.indexOf(menuTab));
    const kick = document.getElementById('cv-wizard-kicker'); if (kick) kick.textContent = captions[menuTab] || captions.aircraft;
    const btn = document.getElementById('start-btn');
    if (btn) btn.innerHTML = index === order.length-1 ? 'START FLIGHT &nbsp;▸' : 'NEXT &nbsp;→';
    document.querySelectorAll('#mm-tabs button').forEach((b,i) => {
      const n = order.indexOf(b.dataset.tab);
      b.style.opacity = n <= index ? '1' : '.72';
    });
  }
  function cvOpenSettings(section, context) {
    cvPreviousSettingsContext = context || (gameState === 'paused' ? 'pause' : (document.getElementById('cv-title-screen').classList.contains('hidden') ? 'setup' : 'title'));
    document.getElementById('cv-settings-modal').classList.remove('hidden');
    cvSetSettingsTab(section || 'graphics');
    cvUpdateFlightStyleButtons();
    cvUpdateGfxShortcutButtons();
    const field = document.getElementById('cv-update-repo');
    try { field.value = localStorage.getItem(CV_REPO_KEY) || ''; } catch (_) { field.value = ''; }
  }
  function cvCloseSettings() { document.getElementById('cv-settings-modal').classList.add('hidden'); }
  function cvSetSettingsTab(tab) {
    document.querySelectorAll('[data-cv-settings-tab]').forEach(b => b.classList.toggle('active',b.dataset.cvSettingsTab===tab));
    document.querySelectorAll('.cv-settings-page').forEach(p => p.classList.toggle('active',p.id==='cv-settings-page-'+tab));
  }
  function cvUpdateFlightStyleButtons() {
    const a=document.getElementById('cv-flight-assisted'), r=document.getElementById('cv-flight-realistic'), st=document.getElementById('cv-flight-style-status');
    const assisted=!!settings.assist;
    if(a){a.classList.toggle('primary',assisted);}
    if(r){r.classList.toggle('primary',!assisted);}
    if(st){st.textContent=assisted?'Assisted flight is active: auto-coordination, flight leveling, and softer stall behavior are enabled.':'Realistic flight is active: fewer flight assists are applied. Fly the aircraft more directly.';}
  }
  function cvSetFlightStyle(assisted) {
    settings.assist=!!assisted; state.assist=!!assisted;
    try { savePref('assist',assisted?'1':'0'); } catch (_) {}
    cvUpdateFlightStyleButtons();
  }
  function cvUpdateGfxShortcutButtons() {
    const mode=typeof touchMode!=='undefined'?touchMode:'auto';
    ['auto','on','off'].forEach(v=>{const b=document.getElementById('cv-touch-'+v);if(b)b.classList.toggle('primary',mode===v);});
  }
  function cvSetTouchPreference(mode) { if(typeof setTouchMode==='function')setTouchMode(mode); cvUpdateGfxShortcutButtons(); }
  function cvOpenChangelog(text) {
    const copy=document.getElementById('cv-changelog-copy');
    copy.textContent=text||cvLastRemoteChangelog||CV_LOCAL_CHANGELOG;
    document.getElementById('cv-changelog-modal').classList.remove('hidden');
  }
  function cvOpenAddons() { document.getElementById('cv-addons-modal').classList.remove('hidden'); }
  function cvCloseAddons() { document.getElementById('cv-addons-modal').classList.add('hidden'); }
  function cvStatus(text, kind) {
    const node=document.getElementById('cv-update-status'); if(!node)return;
    node.className='cv-status'+(kind?' '+kind:''); node.textContent=text;
  }
  function cvGetRepository() {
    const field=document.getElementById('cv-update-repo');
    const entered=(field && field.value ? field.value : '').trim();
    let saved=''; try { saved=localStorage.getItem(CV_REPO_KEY)||''; } catch (_) {}
    const v=entered||saved;
    if(!v)return null;
    const m=v.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/([^\s/#?]+)\/([^\s/#?]+)/i) || v.match(/^([^\s/]+)\/([^\s/]+)$/);
    if(!m)return {error:'Enter a repository URL like https://github.com/your-name/caelvyr-aeronautical-dynamics, or owner/repository.'};
    const owner=m[1], repo=m[2].replace(/\.git$/i,'');
    if(!owner||!repo)return {error:'That repository address is incomplete.'};
    return {owner,repo};
  }
  async function cvCheckForUpdates() {
    const row=document.getElementById('cv-update-download-row'); if(row)row.style.display='none';
    const repo=cvGetRepository();
    if(!repo) { cvStatus('Set your public GitHub repository above, then tap Save Repository and Check for Updates. The simulator continues to work offline.','warning'); document.getElementById('cv-settings-modal').classList.remove('hidden'); cvSetSettingsTab('updates'); return; }
    if(repo.error) { cvStatus(repo.error,'error'); document.getElementById('cv-settings-modal').classList.remove('hidden'); cvSetSettingsTab('updates'); return; }
    try { localStorage.setItem(CV_REPO_KEY,'https://github.com/'+repo.owner+'/'+repo.repo); } catch (_) {}
    cvStatus('Contacting the latest Caelvyr release…');
    document.getElementById('cv-settings-modal').classList.remove('hidden'); cvSetSettingsTab('updates');
    try {
      const url='https://api.github.com/repos/'+encodeURIComponent(repo.owner)+'/'+encodeURIComponent(repo.repo)+'/releases/latest';
      const response=await fetch(url,{headers:{'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});
      if(response.status===404) throw new Error('No published release found. The build workflow must publish a GitHub Release named mobile-latest first.');
      if(response.status===403) throw new Error('GitHub rate-limited this check. Try again in a little while.');
      if(!response.ok) throw new Error('GitHub returned '+response.status+'. Check that the repository is public and the address is correct.');
      const release=await response.json();
      const title=String(release.name||release.tag_name||'');
      const versionMatch=(title+' '+String(release.body||'')).match(/(?:release\s*)?[vV](\d+\.\d+\.\d+)/) || String(release.tag_name||'').match(/(\d+\.\d+\.\d+)/);
      const remoteVersion=versionMatch ? versionMatch[1] : null;
      const asset=(release.assets||[]).find(a=>/Caelvyr-Aeronautical-Dynamics\.apk$/i.test(a.name)) || (release.assets||[]).find(a=>/\.apk$/i.test(a.name));
      cvLastRemoteChangelog=String(release.body||'').trim() || ('Latest release: '+title+'\nNo release notes were provided.');
      document.getElementById('cv-release-notes-preview').textContent=cvLastRemoteChangelog;
      if(remoteVersion) document.getElementById('cv-release-version').textContent='release V'+cvNativeAppVersion();
      if(!asset) throw new Error('The release was found, but it has no APK attachment yet. Run the updated build workflow so it publishes Caelvyr-Aeronautical-Dynamics.apk.');
      cvCurrentUpdateAsset=asset.browser_download_url;
      const cmp=(a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++){if((x[i]||0)>(y[i]||0))return 1;if((x[i]||0)<(y[i]||0))return -1;}return 0;};
      const current=cvNativeAppVersion();
      if(remoteVersion && cmp(remoteVersion,current)>0) {
        cvStatus('Update available: V'+remoteVersion+' is ready. You have V'+current+'. Tap Download Update APK, then open the downloaded APK and confirm Android’s install prompt.','success');
        if(row)row.style.display='flex';
      } else if(remoteVersion && cmp(remoteVersion,current)===0) {
        cvStatus('You are up to date: release V'+current+' is the latest published version.','success');
      } else if(remoteVersion && cmp(remoteVersion,current)<0) {
        cvStatus('The configured release is V'+remoteVersion+', while this app reports V'+current+'. No newer update is available at that channel.','warning');
      } else {
        cvStatus('Found a release but could not read its semantic version. Set the release title to include V1.0.0, and update it with each build.','warning');
      }
    } catch(err) {
      cvStatus((err && err.message ? err.message : 'Could not check for updates.')+' Ensure internet is available and the GitHub repository is public.','error');
    }
  }
  function cvOpenExternal(url) {
    try {
      if(window.CaelvyrApp && typeof window.CaelvyrApp.openExternalUrl==='function') { window.CaelvyrApp.openExternalUrl(url); return; }
    } catch (_) {}
    try { window.open(url,'_blank','noopener,noreferrer'); } catch (_) { location.href=url; }
  }
  function cvOpenControllerSettings() {
    cvSetSettingsTab('controls');
    if(typeof skyboundControllerPanel!=='undefined') {
      skyboundControllerPanel.classList.add('open');
      skyboundControllerCaptureAction=null;
      if(typeof skyboundControllerRefreshBindings==='function') skyboundControllerRefreshBindings();
    }
  }
  function cvAdvanceWizard() {
    const order=['aircraft','airport','start','conditions'];
    const index=Math.max(0,order.indexOf(menuTab));
    if(index<order.length-1) {
      menuTab=order[index+1];
      if(menuTab==='airport') menuPreview.airportFocus=false;
      renderMenu(); refreshMenuPreview(); cvUpdateWizardUI();
      return;
    }
    document.getElementById('cv-flight-loading').classList.remove('hidden');
    document.getElementById('cv-flight-loading-title').textContent='Preparing your flight';
    document.getElementById('cv-flight-detail').textContent=PLANE_TYPES[selectedPlaneKey].name+' · '+AIRPORTS[selectedAirportIdx].field;
    cvRunLoading('flight',1150,()=>beginFlight(selectedPlaneKey,selectedAirportIdx,selectedRunwayIdx),'cv-flight-progress','cv-flight-percent','cv-flight-message',['Preparing aircraft systems…','Loading selected airport…','Synchronizing flight model…','Cleared for flight.']);
  }
  // Reuse existing graphics and controller systems instead of maintaining duplicate settings.
  const gfxHost=document.getElementById('cv-settings-gfx-options');
  if(gfxHost && typeof gfxPanelHTML==='function') { gfxHost.innerHTML=gfxPanelHTML(); if(typeof wireGfx==='function')wireGfx(gfxHost); }
  try { const repo=localStorage.getItem(CV_REPO_KEY)||''; document.getElementById('cv-update-repo').value=repo; } catch (_) {}
  document.getElementById('cv-play-button').addEventListener('click',()=>{
    document.body.classList.remove('cv-title-locked');
    document.getElementById('cv-title-screen').classList.add('hidden');
    document.getElementById('cv-flight-loading').classList.add('hidden');
    menuTab='aircraft'; renderMenu(); refreshMenuPreview(); cvUpdateWizardUI();
  });
  document.getElementById('cv-settings-button').addEventListener('click',()=>cvOpenSettings('graphics','title'));
  document.getElementById('cv-addons-button').addEventListener('click',cvOpenAddons);
  document.getElementById('cv-update-button').addEventListener('click',()=>cvOpenSettings('updates','title'));
  document.getElementById('cv-changelog-button').addEventListener('click',()=>cvOpenChangelog());
  document.getElementById('cv-settings-close').addEventListener('click',cvCloseSettings);
  document.getElementById('cv-settings-done').addEventListener('click',cvCloseSettings);
  document.querySelectorAll('[data-cv-settings-tab]').forEach(b=>b.addEventListener('click',()=>cvSetSettingsTab(b.dataset.cvSettingsTab)));
  document.getElementById('cv-addons-close').addEventListener('click',cvCloseAddons);
  document.getElementById('cv-addons-done').addEventListener('click',cvCloseAddons);
  document.getElementById('cv-changelog-close').addEventListener('click',()=>document.getElementById('cv-changelog-modal').classList.add('hidden'));
  document.getElementById('cv-changelog-done').addEventListener('click',()=>document.getElementById('cv-changelog-modal').classList.add('hidden'));
  document.getElementById('cv-addon-updates').addEventListener('click',()=>{cvCloseAddons();cvOpenSettings('updates','title');cvCheckForUpdates();});
  document.getElementById('cv-pause-settings-button').addEventListener('click',()=>cvOpenSettings('graphics','pause'));
  document.getElementById('cv-pause-title-button').addEventListener('click',cvGoToTitle);
  document.getElementById('mm-back-title').addEventListener('click',cvGoToTitle);
  document.getElementById('start-btn').addEventListener('click',cvAdvanceWizard);
  document.getElementById('cv-flight-assisted').addEventListener('click',()=>cvSetFlightStyle(true));
  document.getElementById('cv-flight-realistic').addEventListener('click',()=>cvSetFlightStyle(false));
  document.getElementById('cv-touch-auto').addEventListener('click',()=>cvSetTouchPreference('auto'));
  document.getElementById('cv-touch-on').addEventListener('click',()=>cvSetTouchPreference('on'));
  document.getElementById('cv-touch-off').addEventListener('click',()=>cvSetTouchPreference('off'));
  document.getElementById('cv-fullscreen-button').addEventListener('click',()=>{
    const d=document,el=d.documentElement;
    try { if(d.fullscreenElement||d.webkitFullscreenElement) { (d.exitFullscreen||d.webkitExitFullscreen).call(d); return; }
      const fn=el.requestFullscreen||el.webkitRequestFullscreen; if(fn) { const p=fn.call(el); if(p&&p.catch)p.catch(()=>{}); }
    } catch (_) {}
  });
  document.getElementById('cv-open-controller-settings').addEventListener('click',cvOpenControllerSettings);
  document.getElementById('cv-save-update-repo').addEventListener('click',()=>{
    const repo=cvGetRepository(); if(!repo){cvStatus('Enter a public GitHub repository address first.','warning');return;} if(repo.error){cvStatus(repo.error,'error');return;}
    const normalized='https://github.com/'+repo.owner+'/'+repo.repo;
    try{localStorage.setItem(CV_REPO_KEY,normalized);}catch(_){ }
    document.getElementById('cv-update-repo').value=normalized;
    cvStatus('Saved update source: '+normalized+'. Tap Check for Updates to verify its latest release.','success');
  });
  document.getElementById('cv-check-update-settings').addEventListener('click',cvCheckForUpdates);
  document.getElementById('cv-update-button').addEventListener('click',()=>{window.setTimeout(cvCheckForUpdates,0);});
  document.getElementById('cv-download-update').addEventListener('click',()=>{
    if(!cvCurrentUpdateAsset){cvStatus('Check for updates again so the download link can be refreshed.','warning');return;}
    cvOpenExternal(cvCurrentUpdateAsset);
  });
  // Clicking outside a dialog closes only that dialog; escape follows the same rule outside flight play.
  for(const id of ['cv-settings-modal','cv-addons-modal','cv-changelog-modal']) {
    const node=document.getElementById(id); node.addEventListener('click',e=>{if(e.target===node)node.classList.add('hidden');});
  }
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape') {
      const settingsOpen=!document.getElementById('cv-settings-modal').classList.contains('hidden');
      const addonsOpen=!document.getElementById('cv-addons-modal').classList.contains('hidden');
      const changelogOpen=!document.getElementById('cv-changelog-modal').classList.contains('hidden');
      if(settingsOpen){cvCloseSettings();e.stopPropagation();}
      else if(addonsOpen){cvCloseAddons();e.stopPropagation();}
      else if(changelogOpen){document.getElementById('cv-changelog-modal').classList.add('hidden');e.stopPropagation();}
    }
  },true);
  cvSetReleaseVersion(); cvUpdateWizardUI(); cvUpdateFlightStyleButtons(); cvUpdateGfxShortcutButtons();

  enterMenu();
  // The animated intro/boot sequence is initialized after the 3D scene and controls are ready.
  cvInitializeAppShell();
  animate();
} catch (err) {
  showFatalError(err);
}
})();
