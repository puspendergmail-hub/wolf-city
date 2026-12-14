// Wolf City - Test 1: one road, one car, driving camera.
// Engine: Babylon.js (loaded from CDN in index.html).
// Car model: put a GLB at models/car.glb. If it is missing, a car made with code is used.

(function () {
  "use strict";

  const params = new URLSearchParams(location.search);

  // ---------- Quality settings ----------
  const QUALITY = {
    low:    { scale: 1.6, shadows: 0,    fxaa: false, bloom: false, env: 0.6, glow: false, fx: false, ssao: false },
    medium: { scale: 1.2, shadows: 1024, fxaa: true,  bloom: false, env: 0.9, glow: true,  fx: false, ssao: false },
    high:   { scale: 0.9, shadows: 2048, fxaa: true,  bloom: true,  env: 1.0, glow: true,  fx: true,  ssao: false },
    ultra:  { scale: 0.75, shadows: 2048, fxaa: true, bloom: true,  env: 1.0, glow: true,  fx: true,  ssao: true }
  };
  const QNAMES = ["low", "medium", "high", "ultra"];
  let quality = params.get("q");
  if (!QUALITY[quality]) {
    try { quality = localStorage.getItem("wc_quality"); } catch (e) { quality = null; }
  }
  if (!QUALITY[quality]) quality = "medium";

  // ---------- Engine & scene ----------
  const canvas = document.getElementById("game");
  const engine = new BABYLON.Engine(canvas, true, { preserveDrawingBuffer: false, stencil: true, antialias: false });
  const scene = new BABYLON.Scene(engine);
  scene.clearColor = new BABYLON.Color4(0.62, 0.75, 0.9, 1);
  scene.fogMode = BABYLON.Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0018;
  scene.fogColor = new BABYLON.Color3(0.72, 0.8, 0.9);
  scene.skipPointerMovePicking = true;

  // Image based lighting (reflections on car paint)
  const envTex = BABYLON.CubeTexture.CreateFromPrefilteredData(
    "https://assets.babylonjs.com/environments/environmentSpecular.env", scene);
  scene.environmentTexture = envTex;

  // Sky
  const sky = BABYLON.MeshBuilder.CreateBox("sky", { size: 4000 }, scene);
  if (BABYLON.SkyMaterial) {
    const skyMat = new BABYLON.SkyMaterial("skyMat", scene);
    skyMat.backFaceCulling = false;
    skyMat.luminance = 1.0;
    skyMat.turbidity = 6;
    skyMat.rayleigh = 2;
    skyMat.inclination = 0.12;
    skyMat.azimuth = 0.3;
    skyMat.fogEnabled = false;
    sky.material = skyMat;
  }
  sky.infiniteDistance = true;
  sky.isPickable = false;

  // Sun + fill light
  const sun = new BABYLON.DirectionalLight("sun", new BABYLON.Vector3(-0.5, -1, -0.35), scene);
  sun.position = new BABYLON.Vector3(60, 120, 50);
  sun.intensity = 2.6;
  sun.diffuse = new BABYLON.Color3(1, 0.96, 0.88);
  const hemi = new BABYLON.HemisphericLight("hemi", new BABYLON.Vector3(0, 1, 0), scene);
  hemi.intensity = 0.25;

  let shadowGen = null;
  const shadowCasters = [];

  // ---------- Procedural textures ----------
  function noiseCanvasTexture(name, size, base, variance, drawExtra) {
    const t = new BABYLON.DynamicTexture(name, { width: size, height: size }, scene, true);
    const ctx = t.getContext();
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const n = (Math.random() - 0.5) * variance;
      img.data[i * 4] = Math.max(0, Math.min(255, base[0] + n));
      img.data[i * 4 + 1] = Math.max(0, Math.min(255, base[1] + n));
      img.data[i * 4 + 2] = Math.max(0, Math.min(255, base[2] + n));
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    if (drawExtra) drawExtra(ctx, size);
    t.update(true);
    t.wrapU = t.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
    t.anisotropicFilteringLevel = 8;
    return t;
  }

  // ---------- Ground ----------
  const ground = BABYLON.MeshBuilder.CreateGround("ground", { width: 3000, height: 3000 }, scene);
  const groundMat = new BABYLON.PBRMaterial("groundMat", scene);
  const grassTex = noiseCanvasTexture("grass", 256, [78, 102, 52], 40);
  grassTex.uScale = grassTex.vScale = 600;
  groundMat.albedoTexture = grassTex;
  groundMat.metallic = 0;
  groundMat.roughness = 1;
  ground.material = groundMat;
  ground.receiveShadows = true;
  ground.position.y = -0.02;

  // ---------- Road (straight, 2 km, 4 lanes) ----------
  const ROAD_LEN = 2000, ROAD_W = 16;
  const road = BABYLON.MeshBuilder.CreateGround("road", { width: ROAD_W, height: ROAD_LEN }, scene);
  const roadMat = new BABYLON.PBRMaterial("roadMat", scene);
  const roadTex = noiseCanvasTexture("asphalt", 512, [58, 58, 60], 26, function (ctx, s) {
    // edge lines (white) and centre double line (yellow), dashed lane lines
    ctx.fillStyle = "#e8e8e8";
    ctx.fillRect(s * 0.03, 0, s * 0.012, s);
    ctx.fillRect(s * 0.958, 0, s * 0.012, s);
    ctx.fillStyle = "#e0b020";
    ctx.fillRect(s * 0.488, 0, s * 0.01, s);
    ctx.fillRect(s * 0.502, 0, s * 0.01, s);
    ctx.fillStyle = "#dcdcdc";
    ctx.fillRect(s * 0.262, 0, s * 0.01, s * 0.45);
    ctx.fillRect(s * 0.728, 0, s * 0.01, s * 0.45);
  });
  roadTex.vScale = ROAD_LEN / 12;
  roadMat.albedoTexture = roadTex;
  roadMat.metallic = 0;
  roadMat.roughness = 0.82;
  road.material = roadMat;
  road.receiveShadows = true;

  // Sidewalks
  const walkMat = new BABYLON.PBRMaterial("walkMat", scene);
  const walkTex = noiseCanvasTexture("concrete", 256, [150, 148, 142], 22, function (ctx, s) {
    ctx.strokeStyle = "rgba(60,60,60,.5)";
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, s, s);
  });
  walkTex.vScale = ROAD_LEN / 3;
  walkMat.albedoTexture = walkTex;
  walkMat.metallic = 0;
  walkMat.roughness = 0.9;
  [-1, 1].forEach(function (side) {
    const w = BABYLON.MeshBuilder.CreateBox("walk", { width: 4, height: 0.18, depth: ROAD_LEN }, scene);
    w.position.set(side * (ROAD_W / 2 + 2), 0.09, 0);
    w.material = walkMat;
    w.receiveShadows = true;
  });

  // ---------- Simple buildings and street lamps (for scale and look) ----------
  const bColors = [[0.55, 0.52, 0.48], [0.42, 0.45, 0.5], [0.62, 0.58, 0.5], [0.35, 0.33, 0.32], [0.7, 0.68, 0.64]];
  const bMats = bColors.map(function (c, i) {
    const m = new BABYLON.PBRMaterial("bMat" + i, scene);
    const tex = noiseCanvasTexture("win" + i, 256, [c[0] * 255, c[1] * 255, c[2] * 255], 14, function (ctx, s) {
      // windows grid
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 4; x++) {
          ctx.fillStyle = Math.random() < 0.2 ? "#d9c58a" : "#2c3a48";
          ctx.fillRect(x * 64 + 14, y * 32 + 8, 36, 18);
        }
      }
    });
    m.albedoTexture = tex;
    m.metallic = 0.1;
    m.roughness = 0.6;
    return m;
  });
  let seed = 7;
  function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  const buildings = [];
  for (let z = -950; z < 950; z += 30 + rand() * 25) {
    [-1, 1].forEach(function (side) {
      if (rand() < 0.15) return;
      const h = 10 + rand() * 50;
      const w = 14 + rand() * 12;
      const d = 14 + rand() * 12;
      const b = BABYLON.MeshBuilder.CreateBox("b", { width: w, height: h, depth: d }, scene);
      b.position.set(side * (ROAD_W / 2 + 6 + w / 2 + rand() * 6), h / 2, z);
      const mat = bMats[Math.floor(rand() * bMats.length)];
      b.material = mat;
      mat.albedoTexture.uScale = 1;
      b.receiveShadows = true;
      b.freezeWorldMatrix();
      buildings.push(b);
    });
  }

  const poleMat = new BABYLON.PBRMaterial("poleMat", scene);
  poleMat.albedoColor = new BABYLON.Color3(0.25, 0.26, 0.28);
  poleMat.metallic = 0.8;
  poleMat.roughness = 0.4;
  const lampBase = BABYLON.MeshBuilder.CreateCylinder("lamp", { height: 8, diameter: 0.25, tessellation: 8 }, scene);
  lampBase.material = poleMat;
  lampBase.isVisible = false;
  for (let z = -980; z < 980; z += 40) {
    [-1, 1].forEach(function (side) {
      const l = lampBase.createInstance("lampI");
      l.position.set(side * (ROAD_W / 2 + 0.8), 4, z + (side > 0 ? 20 : 0));
      l.freezeWorldMatrix();
    });
  }

  // ---------- Car ----------
  const car = new BABYLON.TransformNode("car", scene);
  const carBody = new BABYLON.TransformNode("carBody", scene);
  carBody.parent = car;

  const paint = new BABYLON.PBRMaterial("paint", scene);
  paint.albedoColor = new BABYLON.Color3(0.55, 0.03, 0.03);
  paint.metallic = 0.6;
  paint.roughness = 0.3;
  paint.clearCoat.isEnabled = true;
  paint.clearCoat.intensity = 1;
  paint.clearCoat.roughness = 0.05;

  const glass = new BABYLON.PBRMaterial("glass", scene);
  glass.albedoColor = new BABYLON.Color3(0.05, 0.07, 0.09);
  glass.metallic = 0.2;
  glass.roughness = 0.05;
  glass.alpha = 0.75;

  const tireMat = new BABYLON.PBRMaterial("tire", scene);
  tireMat.albedoColor = new BABYLON.Color3(0.04, 0.04, 0.04);
  tireMat.metallic = 0;
  tireMat.roughness = 0.9;

  const rimMat = new BABYLON.PBRMaterial("rim", scene);
  rimMat.albedoColor = new BABYLON.Color3(0.75, 0.75, 0.78);
  rimMat.metallic = 1;
  rimMat.roughness = 0.25;

  const lightMat = new BABYLON.PBRMaterial("headlight", scene);
  lightMat.emissiveColor = new BABYLON.Color3(1, 0.95, 0.8);
  lightMat.albedoColor = new BABYLON.Color3(1, 1, 1);
  const tailMat = new BABYLON.PBRMaterial("taillight", scene);
  tailMat.emissiveColor = new BABYLON.Color3(0.6, 0.02, 0.02);
  tailMat.albedoColor = new BABYLON.Color3(0.3, 0, 0);

  // Car made with code (used when models/car.glb is missing)
  const codeCarParts = [];
  (function buildCodeCar() {
    const lower = BABYLON.MeshBuilder.CreateBox("lower", { width: 1.85, height: 0.6, depth: 4.5 }, scene);
    lower.position.y = 0.62;
    const cabin = BABYLON.MeshBuilder.CreateBox("cabin", { width: 1.6, height: 0.55, depth: 2.3 }, scene);
    cabin.position.set(0, 1.19, -0.25);
    const wind = BABYLON.MeshBuilder.CreateBox("wind", { width: 1.55, height: 0.5, depth: 2.36 }, scene);
    wind.position.set(0, 1.19, -0.25);
    wind.scaling.x = 1.02;
    [lower, cabin].forEach(function (m) { m.material = paint; });
    wind.material = glass;
    const hl1 = BABYLON.MeshBuilder.CreateBox("hl", { width: 0.4, height: 0.12, depth: 0.05 }, scene);
    hl1.position.set(-0.6, 0.75, 2.26);
    const hl2 = hl1.clone("hl2"); hl2.position.x = 0.6;
    hl1.material = hl2.material = lightMat;
    const tl1 = BABYLON.MeshBuilder.CreateBox("tl", { width: 0.4, height: 0.12, depth: 0.05 }, scene);
    tl1.position.set(-0.6, 0.78, -2.26);
    const tl2 = tl1.clone("tl2"); tl2.position.x = 0.6;
    tl1.material = tl2.material = tailMat;
    [lower, cabin, wind, hl1, hl2, tl1, tl2].forEach(function (m) {
      m.parent = carBody;
      codeCarParts.push(m);
      shadowCasters.push(m);
    });
  })();

  // Wheels made with code (cylinders that spin and steer)
  const WHEEL_R = 0.36;
  const wheels = [];
  function makeWheel(x, z, front) {
    const pivot = new BABYLON.TransformNode("wheelPivot", scene);
    pivot.parent = car;
    pivot.position.set(x, WHEEL_R, z);
    const spin = new BABYLON.TransformNode("wheelSpin", scene);
    spin.parent = pivot;
    const tire = BABYLON.MeshBuilder.CreateCylinder("tireM", { height: 0.26, diameter: WHEEL_R * 2, tessellation: 24 }, scene);
    tire.rotation.z = Math.PI / 2;
    tire.material = tireMat;
    tire.parent = spin;
    const rim = BABYLON.MeshBuilder.CreateCylinder("rimM", { height: 0.27, diameter: WHEEL_R * 1.25, tessellation: 10 }, scene);
    rim.rotation.z = Math.PI / 2;
    rim.material = rimMat;
    rim.parent = spin;
    shadowCasters.push(tire);
    wheels.push({ pivot: pivot, spin: spin, front: front, meshes: [tire, rim] });
  }
  makeWheel(-0.85, 1.4, true);
  makeWheel(0.85, 1.4, true);
  makeWheel(-0.85, -1.4, false);
  makeWheel(0.85, -1.4, false);

  // Try loading a GLB car from models/car.glb
  const MODEL_FILES = params.get("car") ? [params.get("car")] : ["car.glb", "bmw_e46_m3_nightryder_sports_car.glb"];
  const MODEL_ROT = parseFloat(params.get("rot") || "0") * Math.PI / 180; // turn model if it faces the wrong way
  const MODEL_WHEELS = params.get("wheels") === "1"; // show code wheels on top of the model

  function loadModelCar() {
    let chain = Promise.resolve(false);
    MODEL_FILES.forEach(function (f) {
      chain = chain.then(function (ok) { return ok ? true : loadOneModel(f); });
    });
    return chain;
  }
  function loadOneModel(MODEL_FILE) {
    if (!BABYLON.SceneLoader) return Promise.resolve(false);
    setMsg("Loading car model...");
    return BABYLON.SceneLoader.ImportMeshAsync("", "models/", MODEL_FILE, scene, function (ev) {
      if (ev.lengthComputable) setMsg("Loading car " + Math.round(ev.loaded / ev.total * 100) + "%");
    }).then(function (res) {
      const holder = new BABYLON.TransformNode("modelHolder", scene);
      const root = res.meshes[0];
      root.parent = holder;
      holder.rotation.y = MODEL_ROT;
      holder.computeWorldMatrix(true);
      // Fit the model to about 4.7 m long, centred, standing on the ground
      function fit() {
        holder.position.setAll(0);
        holder.scaling.setAll(1);
        holder.computeWorldMatrix(true);
        const bb = root.getHierarchyBoundingVectors(true);
        const size = bb.max.subtract(bb.min);
        const len = Math.max(size.x, size.z) || 1;
        holder.scaling.setAll(4.7 / len);
        holder.computeWorldMatrix(true);
        const bb2 = root.getHierarchyBoundingVectors(true);
        const center = bb2.min.add(bb2.max).scale(0.5);
        holder.position.set(-center.x, -bb2.min.y, -center.z);
        holder.computeWorldMatrix(true);
      }
      fit();
      // Make the car face forward (+z): look for the front bumper / bonnet
      if (!params.get("rot")) {
        const front = res.meshes.find(function (m) { return /bump_front|bonnet|hood|front/i.test(m.name) && m.getTotalVertices() > 0; });
        if (front) {
          const all = root.getHierarchyBoundingVectors(true);
          const c = front.getBoundingInfo().boundingBox.centerWorld;
          if (c.z < (all.min.z + all.max.z) / 2) { holder.rotation.y += Math.PI; fit(); }
        }
      }
      holder.parent = carBody;
      res.meshes.forEach(function (m) {
        if (m.getTotalVertices && m.getTotalVertices() > 0) {
          shadowCasters.push(m);
          m.receiveShadows = false;
        }
      });
      codeCarParts.forEach(function (m) { m.setEnabled(false); });
      // Use the model's own wheels if it has separate wheel parts
      car.computeWorldMatrix(true);
      carBody.computeWorldMatrix(true);
      holder.computeWorldMatrix(true);
      root.getHierarchyBoundingVectors(true);
      const inv = carBody.getWorldMatrix().clone().invert();
      const wheelNodes = res.transformNodes.filter(function (n) { return /^(roda|wheel)(\.\d+|_[lr][fr])?$/i.test(n.name); });
      wheelNodes.forEach(function (n) {
        const bb = n.getHierarchyBoundingVectors(true);
        if (!isFinite(bb.min.x)) return;
        const cw = bb.min.add(bb.max).scale(0.5);
        const cl = BABYLON.Vector3.TransformCoordinates(cw, inv);
        const pivot = new BABYLON.TransformNode("mwPivot", scene);
        pivot.parent = carBody;
        pivot.position.copyFrom(cl);
        const spin = new BABYLON.TransformNode("mwSpin", scene);
        spin.parent = pivot;
        pivot.computeWorldMatrix(true);
        spin.computeWorldMatrix(true);
        n.setParent(spin);
        modelWheels.push({ pivot: pivot, spin: spin, front: cl.z > 0, r: Math.max(0.2, (bb.max.y - bb.min.y) / 2) });
      });
      if (!MODEL_WHEELS) wheels.forEach(function (w) { w.meshes.forEach(function (m) { m.setEnabled(false); }); });
      usingModel = true;
      return true;
    }).catch(function () { return false; });
  }
  let usingModel = false;
  const modelWheels = [];

  // ---------- Driving (simple arcade physics for test 1) ----------
  const input = { gas: false, brake: false, left: false, right: false };
  const st = { x: 3.5, z: -900, heading: 0, speed: 0, steer: 0 };
  const WHEELBASE = 2.8;
  const MAX_SPEED = 55;     // m/s  (~200 km/h)
  const MAX_REVERSE = 10;
  const ACCEL = 9;
  const BRAKE = 22;
  const DRAG = 0.0022;
  const ROLL = 1.2;

  function updateCar(dt) {
    // steering
    const steerTarget = (input.left ? -1 : 0) + (input.right ? 1 : 0);
    const maxSteer = 0.55 / (1 + Math.abs(st.speed) * 0.04);
    st.steer += (steerTarget * maxSteer - st.steer) * Math.min(1, dt * 6);

    // throttle / brake / reverse
    if (input.gas) {
      st.speed += ACCEL * (1 - Math.max(0, st.speed) / MAX_SPEED) * dt;
    }
    if (input.brake) {
      if (st.speed > 0.5) st.speed -= BRAKE * dt;
      else st.speed = Math.max(-MAX_REVERSE, st.speed - 4 * dt);
    }
    // drag and rolling resistance
    const drag = DRAG * st.speed * Math.abs(st.speed) + ROLL * Math.sign(st.speed);
    if (!input.gas && !input.brake && Math.abs(st.speed) < 0.3) st.speed = 0;
    else st.speed -= drag * dt;

    // movement
    st.heading += (st.speed / WHEELBASE) * Math.tan(st.steer) * dt;
    st.x += Math.sin(st.heading) * st.speed * dt;
    st.z += Math.cos(st.heading) * st.speed * dt;
    st.x = Math.max(-1400, Math.min(1400, st.x));
    st.z = Math.max(-1400, Math.min(1400, st.z));

    car.position.set(st.x, 0, st.z);
    car.rotation.y = st.heading;

    // body lean (gives a feeling of weight)
    const lat = st.speed * st.speed / WHEELBASE * Math.tan(st.steer);
    carBody.rotation.z += (-lat * 0.0025 - carBody.rotation.z) * Math.min(1, dt * 5);
    const acc = input.gas ? -0.012 : (input.brake && st.speed > 1 ? 0.02 : 0);
    carBody.rotation.x += (acc - carBody.rotation.x) * Math.min(1, dt * 4);

    // wheels
    const spinStep = st.speed * dt / WHEEL_R;
    wheels.forEach(function (w) {
      w.spin.rotation.x += spinStep;
      if (w.front) w.pivot.rotation.y = st.steer;
    });
    modelWheels.forEach(function (w) {
      w.spin.rotation.x += st.speed * dt / w.r;
      if (w.front) w.pivot.rotation.y = st.steer;
    });
  }

  // ---------- Camera ----------
  const camera = new BABYLON.UniversalCamera("cam", new BABYLON.Vector3(0, 4, -910), scene);
  camera.fov = 1.0;
  camera.minZ = 0.1;
  camera.maxZ = 2500;
  const CAM_MODES = [{ dist: 7.5, h: 2.6, look: 1.0 }, { dist: 12, h: 4.5, look: 1.2 }, { dist: 4.6, h: 1.6, look: 1.1 }];
  let camMode = 0;
  const camPos = new BABYLON.Vector3(st.x, 3, st.z - 8);
  function updateCamera(dt) {
    const m = CAM_MODES[camMode];
    const fx = Math.sin(st.heading), fz = Math.cos(st.heading);
    const dir = st.speed < -1 ? -1 : 1;
    const target = new BABYLON.Vector3(st.x - fx * m.dist * dir, m.h, st.z - fz * m.dist * dir);
    BABYLON.Vector3.LerpToRef(camPos, target, Math.min(1, dt * 5), camPos);
    camera.position.copyFrom(camPos);
    camera.setTarget(new BABYLON.Vector3(st.x + fx * 2, m.look, st.z + fz * 2));
    // wider view at high speed
    const targetFov = 0.8 + Math.min(0.2, Math.abs(st.speed) / MAX_SPEED * 0.25);
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 3);
  }

  // ---------- Apply quality ----------
  let pipeline = null, glow = null, ssao = null;
  function applyQuality() {
    const q = QUALITY[quality];
    engine.setHardwareScalingLevel(q.scale);
    scene.environmentIntensity = q.env;

    if (shadowGen) { shadowGen.dispose(); shadowGen = null; }
    if (q.shadows) {
      shadowGen = new BABYLON.ShadowGenerator(q.shadows, sun);
      shadowGen.usePercentageCloserFiltering = true;
      shadowGen.filteringQuality = quality === "high" ? BABYLON.ShadowGenerator.QUALITY_MEDIUM : BABYLON.ShadowGenerator.QUALITY_LOW;
      shadowGen.bias = 0.002;
      shadowGen.normalBias = 0.02;
      sun.shadowMinZ = 1;
      sun.shadowMaxZ = 250;
      sun.autoUpdateExtends = false;
      sun.orthoLeft = -30; sun.orthoRight = 30; sun.orthoTop = 30; sun.orthoBottom = -30;
      shadowCasters.forEach(function (m) { shadowGen.addShadowCaster(m, false); });
      buildings.forEach(function (b) { shadowGen.addShadowCaster(b, false); });
    }

    if (pipeline) { pipeline.dispose(); pipeline = null; }
    pipeline = new BABYLON.DefaultRenderingPipeline("pipe", false, scene, [camera]);
    pipeline.fxaaEnabled = q.fxaa;
    pipeline.bloomEnabled = q.bloom;
    pipeline.bloomThreshold = 0.85;
    pipeline.bloomWeight = 0.25;
    pipeline.imageProcessingEnabled = true;
    pipeline.imageProcessing.toneMappingEnabled = true;
    pipeline.imageProcessing.toneMappingType = BABYLON.ImageProcessingConfiguration.TONEMAPPING_ACES;
    pipeline.imageProcessing.exposure = 1.05;
    pipeline.imageProcessing.contrast = 1.15;
    pipeline.imageProcessing.vignetteEnabled = q.fx;
    pipeline.imageProcessing.vignetteWeight = 1.6;
    pipeline.sharpenEnabled = q.fx;
    pipeline.sharpen.edgeAmount = 0.25;
    pipeline.grainEnabled = q.fx;
    pipeline.grain.intensity = 4;
    pipeline.grain.animated = true;

    if (glow) { glow.dispose(); glow = null; }
    if (q.glow) { glow = new BABYLON.GlowLayer("glow", scene, { mainTextureRatio: 0.25 }); glow.intensity = 0.6; }

    if (ssao) { scene.postProcessRenderPipelineManager.detachCamerasFromRenderPipeline("ssao", camera); ssao.dispose(); ssao = null; }
    if (q.ssao && BABYLON.SSAO2RenderingPipeline && BABYLON.SSAO2RenderingPipeline.IsSupported) {
      try {
        ssao = new BABYLON.SSAO2RenderingPipeline("ssao", scene, { ssaoRatio: 0.5, blurRatio: 0.5 }, [camera]);
        ssao.radius = 2; ssao.totalStrength = 1.1; ssao.samples = 8; ssao.maxZ = 150;
      } catch (e) { ssao = null; }
    }

    document.getElementById("qbtn").textContent = "Quality: " + quality;
    try { localStorage.setItem("wc_quality", quality); } catch (e) { /* ignore */ }
  }

  // keep the sun shadow box around the car
  function updateSun() {
    if (!shadowGen) return;
    const d = sun.direction;
    sun.position.set(st.x - d.x * 100, -d.y * 100, st.z - d.z * 100);
  }

  // ---------- Controls ----------
  function hold(id, key) {
    const el = document.getElementById(id);
    const on = function (e) { e.preventDefault(); input[key] = true; el.classList.add("on"); };
    const off = function (e) { e.preventDefault(); input[key] = false; el.classList.remove("on"); };
    el.addEventListener("pointerdown", on);
    el.addEventListener("pointerup", off);
    el.addEventListener("pointercancel", off);
    el.addEventListener("pointerleave", off);
  }
  hold("gas", "gas");
  hold("brake", "brake");
  hold("steerL", "left");
  hold("steerR", "right");

  const KEYS = { ArrowUp: "gas", KeyW: "gas", ArrowDown: "brake", KeyS: "brake", ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right" };
  window.addEventListener("keydown", function (e) { if (KEYS[e.code]) input[KEYS[e.code]] = true; });
  window.addEventListener("keyup", function (e) { if (KEYS[e.code]) input[KEYS[e.code]] = false; });

  document.getElementById("qbtn").addEventListener("click", function () {
    quality = QNAMES[(QNAMES.indexOf(quality) + 1) % QNAMES.length];
    applyQuality();
  });
  document.getElementById("cbtn").addEventListener("click", function () {
    camMode = (camMode + 1) % CAM_MODES.length;
  });
  document.getElementById("rbtn").addEventListener("click", function () {
    st.x = 3.5; st.z = -900; st.heading = 0; st.speed = 0; st.steer = 0;
  });

  // ---------- HUD ----------
  const speedEl = document.getElementById("speed");
  const infoEl = document.getElementById("info");
  let hudTimer = 0;
  function updateHud(dt) {
    hudTimer += dt;
    if (hudTimer < 0.2) return;
    hudTimer = 0;
    speedEl.innerHTML = Math.round(Math.abs(st.speed) * 3.6) + " <small>km/h</small>";
    infoEl.innerHTML = "FPS: " + Math.round(engine.getFps()) + "<br>Car: " + (usingModel ? "GLB model" : "code car");
  }

  function setMsg(t) { const el = document.getElementById("loadmsg"); if (el) el.textContent = t; }

  // ---------- Fullscreen + landscape ----------
  document.getElementById("playbtn").addEventListener("click", function () {
    const el = document.documentElement;
    const go = el.requestFullscreen ? el.requestFullscreen({ navigationUI: "hide" }) : Promise.resolve();
    Promise.resolve(go).then(function () {
      if (screen.orientation && screen.orientation.lock) return screen.orientation.lock("landscape");
    }).catch(function () { /* not supported: player rotates the phone */ }).then(function () {
      document.getElementById("start").remove();
      document.getElementById("rotate").classList.add("need");
      setTimeout(function () { engine.resize(); }, 300);
    });
  });

  // ---------- Start ----------
  applyQuality();
  loadModelCar().then(function () {
    applyQuality();
    scene.executeWhenReady(function () {
      const l = document.getElementById("loading");
      if (l) l.remove();
    });
  });

  engine.runRenderLoop(function () {
    const dt = Math.min(engine.getDeltaTime() / 1000, 0.05);
    updateCar(dt);
    updateSun();
    updateCamera(dt);
    updateHud(dt);
    scene.render();
  });
  window.addEventListener("resize", function () { engine.resize(); });
})();
