// Wolf City - open world test (map v2)
// Big map with mountains, sea, roads, buildings, collisions, breakable lamps,
// car damage (dents + smoke), drift, minimap and houses to buy.
(async function () {
  "use strict";
  const W = window.WC_WORLD;
  let stageN = 0;
  const TIPS = ["Tip: Hold DRIFT in corners to slide", "Tip: Buy houses at the green circles", "Tip: Call your car anytime from the Phone",
    "Tip: Red circle = Gun Shop", "Tip: Delivery and Taxi jobs start at the yellow circles", "Tip: Drag on the screen to turn the camera"];
  function stage(msg) {
    setMsg(msg);
    stageN++;
    const pc = Math.min(80, Math.round(stageN / 15 * 80));
    const f = document.getElementById("lfill"); if (f) f.style.width = pc + "%";
    const lp = document.getElementById("lpct"); if (lp) lp.textContent = pc + "%";
    return new Promise(function (r) { setTimeout(r, 30); });
  }
  await stage("Engine start...");
  const params = new URLSearchParams(location.search);
  // ?hud=0 hides the buttons and texts (clean footage for videos)
  if (params.get("hud") === "0" && typeof document !== "undefined" && document.createElement) {
    const hs = document.createElement("style"); hs.id = "hudHide";
    hs.textContent = "#money,#gold,#dia,#info,#mini,#topbtns,#toast,#dash,#left,#right,#footpad,#cross,#ammo,#job,#zone,#stars,#combo,#phonebtn,#radiobtn,#radiotag,#skipbtn,#wpn,#jump,#fire,#actbtn,#pausebtn,#mission,#count{display:none!important}";
    if (document.head && document.head.appendChild) document.head.appendChild(hs);
  }

  // ---------- Save ----------
  const SAVE_KEY = "wc_save_v1";
  let save = { gold: 5000, dia: 20, owned: {} };
  try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s) save = Object.assign(save, s); } catch (e) { /* ignore */ }
  function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } }

  // ---------- Quality ----------
  const QUALITY = {
    low:    { res: 0.5, shadows: 0,    fxaa: true, bloom: false, glow: false, fx: false, ssao: false, view: 450 },
    medium: { res: 0.6, shadows: 0,   fxaa: true,  bloom: false, glow: false, fx: false, ssao: false, view: 650 },
    high:   { res: 1.0, shadows: 2048, fxaa: true,  bloom: true,  glow: true,  fx: true,  ssao: false, view: 1100, msaa: 2 },
    ultra:  { res: 1.0, shadows: 4096, fxaa: true,  bloom: true,  glow: true,  fx: true,  ssao: true,  view: 1300, msaa: 4 }
  };
  const QNAMES = ["low", "medium", "high", "ultra"];
  let dynScale = null;   // dynamic resolution (set by applyQuality, tuned while playing)
  const DPR = Math.min(/Android|iPhone|iPad|Mobi/i.test(navigator.userAgent || "") ? 1.5 : 3, Math.max(1, window.devicePixelRatio || 1));
  function levelFor(res) { return 1 / (DPR * res); }      // Babylon hardware scaling level
  let quality = params.get("q");
  if (!QUALITY[quality]) { try { quality = localStorage.getItem("wc_quality"); } catch (e) { quality = null; } }
  // safe start: pick the quality from the phone's memory (Ultra only by choice in Settings); phones that were forced to Ultra before are reset once
  const mem = navigator.deviceMemory || 4, mobile = /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent || "");
  const safeQ = !mobile ? "high" : mem <= 3 ? "medium" : "high";   // never start on Low (it can still be chosen in Settings)
  try { if (!localStorage.getItem("wc_qsafe")) { localStorage.setItem("wc_qsafe", "1"); if (!params.get("q")) { quality = null; localStorage.removeItem("wc_quality"); } } } catch (e) { /* no storage */ }
  if (!QUALITY[quality]) quality = safeQ;
  // the very first opening loads light (medium) so the game starts fast; the full quality switches on once you are playing
  let firstRunQ = null;
  try { if (!params.get("q") && !localStorage.getItem("wc_first") && QNAMES.indexOf(quality) > 1) { firstRunQ = quality; quality = "medium"; } } catch (e) { /* no storage */ }

  // ---------- Engine & scene ----------
  const canvas = document.getElementById("game");
  const engine = new BABYLON.Engine(canvas, true, { stencil: true, antialias: false });
  // if the phone runs out of graphics memory, restart lighter instead of hanging on a frozen screen
  engine.onContextLostObservable.add(function () {
    try { localStorage.setItem("wc_quality", "medium"); } catch (e) { /* */ }
    setTimeout(function () { location.reload(); }, 2500);
  });
  // reverse depth: far more depth precision, removes the flickering (z-fighting) of far roads and buildings
  try { if (engine.webGLVersion >= 2 && params.get("rd") !== "0") engine.useReverseDepthBuffer = true; } catch (e) { /* old phones */ }
  const scene = new BABYLON.Scene(engine);
  // shared model library (defined early so timers can spawn models while the world is still loading)
  const LIB = {
    taxi: { f: "veh/taxi.glb", len: 5.3, flip: true }, police: { f: "veh/policecar.glb", len: 5.3 }, gblack: { f: "veh/g63b.glb", len: 4.87 },
    ambulance: { f: "veh/ambulance1.glb", len: 6.7 }, fire: { f: "veh/firetruck.glb", len: 10, flip: true }, bus: { f: "veh/bus.glb", len: 11 },
    busA: { f: "veh/bus_nagoya.glb", len: 10.9 }, busB: { f: "veh/bus_osaka.glb", len: 10.9 }, busC: { f: "veh/bus_fukuoka.glb", len: 10.9 },
    cyber: { f: "veh/cyber_car.glb", len: 4.8, flip: true }, vulkan: { f: "veh/vulcan.glb", len: 4.73 },
    jet787: { f: "air/b787.glb", len: 57, flip: true }, bizjet: { f: "air/airplane.glb", len: 21, flip: true }, crj: { f: "air/crj900.glb", len: 36 },
    c17: { f: "air/c17.glb", len: 53 }, c18: { f: "air/c18.glb", len: 46.6 }, carrier: { f: "air/carrier69.glb", len: 333 },
    apache: { f: "air/apache.glb", len: 17.7, flip: true }, blackhawk: { f: "air/blackhawk.glb", len: 19.8, flip: true }, chinook: { f: "air/chinook.glb", len: 30 },
    osprey: { f: "air/osprey.glb", len: 19 }, dauphin: { f: "air/dauphin.glb", len: 13.7, flip: true }, griffon: { f: "air/griffon.glb", len: 17.1, flip: true }, huey: { f: "air/huey.glb", len: 17.4 },
    abrams: { f: "army/abrams.glb", len: 9.8 }, t90: { f: "army/t90.glb", len: 9.6 }, leopard: { f: "army/leopard.glb", len: 10, flip: true }, patriot: { f: "army/patriot.glb", len: 11, flip: true },
    // traffic / police copies use the lighter "lite" versions (fewer triangles, same look from a distance)
    m5cs: { f: "lite/m5cs.glb", len: 4.98 }, escalade: { f: "lite/escalade.glb", len: 5.38 }, ghost: { f: "lite/ghost.glb", len: 5.55 },
    rrsport: { f: "lite/rrsport.glb", len: 4.88, flip: true }, m5e34: { f: "lite/m5e34.glb", len: 4.72 }, z370: { f: "lite/z370.glb", len: 4.33 },
    tahoe: { f: "lite/tahoe_pd.glb", len: 5.35 }, charger: { f: "lite/charger_pd.glb", len: 5.1 }, mustangpd: { f: "lite/mustang_pd.glb", len: 4.9, flip: true }, harley: { f: "veh/harley_pd.glb", len: 2.5 },
    armytruck: { f: "army/armytruck.glb", len: 8.5 }, tiger: { f: "army/tiger.glb", len: 5.7 }, tunguska: { f: "army/tunguska.glb", len: 7.9 }, bmp3: { f: "army/bmp3.glb", len: 7.2 },
    jaguar: { f: "army/jaguar.glb", len: 7.8 }, type10: { f: "army/type10.glb", len: 9.4 }, radartruck: { f: "army/radartruck.glb", len: 10.5 }, md84: { f: "army/md84.glb", len: 6.4 },
    f16: { f: "air/f16.glb", len: 15.1, flip: true }, kf21: { f: "air/kf21.glb", len: 16.9 }, a320: { f: "air/a320.glb", len: 37.6 }, seahawk: { f: "air/seahawk.glb", len: 19.8 }, comanche: { f: "air/comanche.glb", len: 14.3 }, skycrane: { f: "air/skycrane.glb", len: 27 },
    metro: { f: "props/metrotrain.glb", len: 76 }, enterprise: { f: "props/enterprise.glb", len: 342 },
    // low-poly city cars (traffic, buses, police patrols)
    cvTruck: { f: "lite/civ0.glb", len: 5.3 }, cvPolice: { f: "lite/civ1.glb", len: 5.2 }, cvTaxi: { f: "lite/civ2.glb", len: 5.1 }, cvTow: { f: "lite/civ3.glb", len: 7 },
    cvVan: { f: "lite/civ4.glb", len: 5.4 }, cvAmbu: { f: "lite/civ6.glb", len: 6.9 }, cvBus: { f: "lite/civ8.glb", len: 11 },
    gPick: { f: "lite/gen0.glb", len: 5.2, flip: true }, gHatch: { f: "lite/gen1.glb", len: 4, flip: true }, gSport: { f: "lite/gen2.glb", len: 4.4, flip: true },
    gCoupe: { f: "lite/gen5.glb", len: 4.3, flip: true }, gMini: { f: "lite/gen8.glb", len: 3.4, flip: true }, gSedan: { f: "lite/gen9.glb", len: 4.6, flip: true },
    // people (standing), two of them animated
    pCop: { f: "people/cop.glb", h: 1.82 }, pExec1: { f: "people/exec1.glb", h: 1.72 }, pExec2: { f: "people/exec2.glb", h: 1.8 }, pTrek: { f: "people/trekker.glb", h: 1.78 },
    pDress: { f: "people/dress.glb", h: 1.7 }, pWarrior: { f: "people/warrior.glb", h: 1.8 }, pVarsity: { f: "people/varsity.glb", h: 1.76 }, pScifi: { f: "people/scifi.glb", h: 1.75 },
    pGirl: { f: "people/animegirl.glb", h: 1.6 }, pFire: { f: "people/fireman.glb", h: 1.8 }, pDriver: { f: "people/fdriver.glb", h: 1.0 },
    pCopF: { f: "people/copf.glb", h: 1.72 }, pSoldier: { f: "people/soldier.glb", h: 1.82 }, pCyber1: { f: "people/cyber1.glb", h: 1.85 }, pCyber2: { f: "people/cyber2.glb", h: 1.75 },
    pMale7: { f: "people/male7.glb", h: 1.78 }, pRaceDrv: { f: "people/racedrv.glb", h: 1.8 },
    pDancer: { f: "people/dancer.glb", h: 1.8, anim: true }, pBoy: { f: "people/schoolboy.glb", h: 1.72, anim: true },
    // more aircraft and props
    a340: { f: "air/a340.glb", len: 75 }, yacht: { f: "sea/yacht.glb", len: 42.4 }, speedboat: { f: "sea/speedboat.glb", len: 11.35 }, jetski: { f: "sea/jetski.glb", len: 3.83 }, submarine: { f: "sea/submarine.glb", len: 36, flip: true }, cargoship: { f: "sea/cargoship.glb", len: 157.07 }, heli1: { f: "air/heli1.glb", len: 13, anim: true }, helipadM: { f: "props/helipad.glb", len: 0, scale: 1.3 },
    bumpM: { f: "props/bump.glb", len: 0, scale: 1.22 }, milbase: { f: "army/milbase.glb", len: 0, scale: 3.5 }, busstopM: { f: "city/busstop.glb", len: 6 },
    md84b: { f: "army/md84.glb", len: 6.6 }, whBig: { f: "army/warehouse_big.glb", len: 60 }, whSmall: { f: "army/warehouse_small.glb", len: 24 },
    garageCar: { f: "army/garage_car.glb", len: 30 }, milpack: { f: "army/milpack.glb", len: 0, scale: 1.5 }, rc14: { f: "veh/rc14.glb", len: 4.6, flip: true },
    watchtower: { f: "props/watchtower.glb", len: 0, scale: 1.6 }, guardA: { f: "army/army1.glb", len: 0, scale: 0.72 }, guardB: { f: "army/army3.glb", len: 0, scale: 0.72 }, hangar: { f: "props/hangar.glb", len: 0, scale: 2.0 }
  };
  const libCont = {};
  let carReadyResolve = null;
  const carReadyP = new Promise(function (r) { carReadyResolve = r; });
  setTimeout(function () { carReadyResolve(); }, 12000);
  const libQueue = []; let libActive = 0;
  scene.clearColor = new BABYLON.Color4(0.65, 0.76, 0.9, 1);
  scene.fogMode = BABYLON.Scene.FOGMODE_EXP2;
  scene.fogColor = new BABYLON.Color3(0.7, 0.78, 0.88);
  scene.skipPointerMovePicking = true;
  scene.environmentTexture = BABYLON.CubeTexture.CreateFromPrefilteredData(
    "https://assets.babylonjs.com/environments/environmentSpecular.env", scene);

  const sky = BABYLON.MeshBuilder.CreateBox("sky", { size: 3000 }, scene);
  if (BABYLON.SkyMaterial) {
    const skyMat = new BABYLON.SkyMaterial("skyMat", scene);
    skyMat.backFaceCulling = false;
    skyMat.turbidity = 6; skyMat.rayleigh = 2; skyMat.luminance = 1;
    skyMat.inclination = 0.12; skyMat.azimuth = 0.3; skyMat.fogEnabled = false;
    sky.material = skyMat;
  }
  sky.infiniteDistance = true; sky.isPickable = false;
  // the sky you see: a sharp 8-bit photo on a box, made right away (it does not wait for the HDR, which only lights the world)
  (function () {
    try {
      const box = BABYLON.MeshBuilder.CreateBox("skyPhoto", { size: 2800 }, scene);
      const sm = new BABYLON.StandardMaterial("skyPhotoM", scene); sm.backFaceCulling = false; sm.disableLighting = true;
      const big = quality === "ultra";
      const st = new BABYLON.Texture("models/sky/" + (big ? "day4k.jpg" : "day2k.jpg"), scene, true, false, BABYLON.Texture.BILINEAR_SAMPLINGMODE);
      st.coordinatesMode = BABYLON.Texture.FIXED_EQUIRECTANGULAR_MODE; st.gammaSpace = true;
      scene.onBeforeRenderObservable.add(function () { st.uOffset = (st.uOffset + scene.getEngine().getDeltaTime() * 0.0000012) % 1; });   // clouds drift slowly with the wind
      sm.reflectionTexture = st; sm.diffuseColor = new BABYLON.Color3(0, 0, 0); sm.specularColor = new BABYLON.Color3(0, 0, 0); sm.fogEnabled = false;
      box.material = sm; box.infiniteDistance = true; box.isPickable = false;
      window.WC_SKYBOX = box; sky.setEnabled(false); window.WC_SKYTEX = { day: st, mat: sm, big: big, sunset: null, cur: "day" };
      setTimeout(function () { try { if (waterFancy) waterFancy.addToRenderList(box); } catch (e) { /* */ } }, 0);
    } catch (e) { /* keep the old sky */ }
    try {
      const hdr = new BABYLON.HDRCubeTexture("https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloofendal_48d_partly_cloudy_puresky_1k.hdr", scene, 512, false, true, false, true, function () {
        scene.environmentTexture = hdr; scene.fogColor = new BABYLON.Color3(0.74, 0.8, 0.88);
      }, function () { /* keep the default light */ });
    } catch (e) { /* */ }
  })();

  const sun = new BABYLON.DirectionalLight("sun", new BABYLON.Vector3(-0.5, -1, -0.35), scene);
  sun.intensity = 2.6;
  sun.diffuse = new BABYLON.Color3(1, 0.96, 0.88);
  const hemi = new BABYLON.HemisphericLight("hemi", new BABYLON.Vector3(0, 1, 0), scene);
  hemi.intensity = 0.45;
  hemi.groundColor = new BABYLON.Color3(0.36, 0.35, 0.32);

  // ---------- Day and night: one game day lasts 24 real minutes (Settings can fix it at day or night) ----------
  let gameHour = 10, dnT = 0, dnLast = -1, dnNight = false, sunBase = 2.6;
  // at night the street lamp nearest to you really lights the cars, people and walls around it
  const lampLight = new BABYLON.PointLight("lampLight", new BABYLON.Vector3(0, -100, 0), scene);
  lampLight.diffuse = new BABYLON.Color3(1, 0.86, 0.62); lampLight.specular = new BABYLON.Color3(0.5, 0.42, 0.3); lampLight.range = 70; lampLight.intensity = 0;
  const headLight = new BABYLON.SpotLight("headLight", new BABYLON.Vector3(0, 1, 0), new BABYLON.Vector3(0, -0.15, 1), 1.0, 2, scene);
  var LIGHTS = { mode: "auto", shown: false };
  headLight.intensity = 0; headLight.range = 70; headLight.diffuse = new BABYLON.Color3(1, 0.95, 0.85);
  function updateDayNight(dt) {
    gameHour = (gameHour + dt / 150) % 24;   // a full day takes an hour of play (daylight lasts about 25 minutes)
    dnT -= dt; if (dnT > 0) return; dnT = 0.5;
    const dnMode = save.dn || "Auto";
    const h = dnMode === "Day" ? 12 : dnMode === "Sunset" ? 17.8 : dnMode === "Night" ? 23 : gameHour;
    const el = Math.sin((h - 6) / 12 * Math.PI);                    // sun height: 1 at noon, -1 at midnight
    const d = Math.max(0, Math.min(1, el * 2.2 + 0.35));             // daylight 0..1
    if (Math.abs(d - dnLast) < 0.004 && dnMode !== "Auto") return;
    dnLast = d;
    const az = (h / 24) * Math.PI * 2;
    sun.direction.set(-Math.cos(az) * 0.6, -Math.max(0.15, Math.abs(el)), -Math.sin(az) * 0.6 - 0.2);
    const warm = 1 - Math.min(1, Math.max(0, el * 3));                // orange near sunrise / sunset
    if (d < 0.2) sun.diffuse.set(0.55, 0.65, 1); else sun.diffuse.set(1, 0.96 - warm * 0.3, 0.88 - warm * 0.5);   // moonlight at night
    sunBase = 0.6 + 2.0 * d; sun.intensity = sunBase;
    // golden hour: a real sunset sky photo (purple clouds, orange sun) replaces the day sky between about 5 and 7:30 pm (and 5:30-7 am)
    try {
      const SK = window.WC_SKYTEX, sunsetNow = dnMode === "Sunset" || (dnMode === "Auto" && ((h > 16.8 && h < 19.4) || (h > 5.4 && h < 7.2)));
      if (SK && (sunsetNow ? "sunset" : "day") !== SK.cur) {
        if (sunsetNow && !SK.sunset) { SK.sunset = new BABYLON.Texture("models/sky/sunset" + (SK.big ? "4k" : "2k") + ".jpg", scene, true, false, BABYLON.Texture.BILINEAR_SAMPLINGMODE); SK.sunset.coordinatesMode = BABYLON.Texture.FIXED_EQUIRECTANGULAR_MODE; SK.sunset.gammaSpace = true; }
        const nt = sunsetNow ? SK.sunset : SK.day; nt.level = SK.mat.reflectionTexture.level; SK.mat.reflectionTexture = nt; SK.cur = sunsetNow ? "sunset" : "day";
      }
    } catch (e) { /* */ }
    // colour grading follows the hour and the weather: golden at sunrise / sunset, cooler and greyer in rain, blue at night
    try { const cc = pipeline && pipeline.imageProcessing.colorCurves; if (cc) { const rn = typeof rainAmt === "number" ? rainAmt : 0; cc.highlightsHue = 38 - warm * 14; cc.highlightsDensity = 14 + warm * 40 * (1 - rn); cc.globalSaturation = (QUALITY[quality].fx ? 22 : 14) - rn * 28 - (d < 0.2 ? 10 : 0); cc.shadowsHue = warm > 0.3 && d >= 0.2 ? 262 : 215; cc.shadowsDensity = 8 + (d < 0.2 ? 22 : 0) + rn * 12 + (d >= 0.2 ? warm * 26 * (1 - rn) : 0); } } catch (e) { /* */ }
    hemi.intensity = 0.42 + 0.03 * d;                                // nights are moonlit, not pitch black
    hemi.diffuse.set(0.62 + 0.38 * d, 0.66 + 0.34 * d, 0.85 + 0.15 * d);
    scene.environmentIntensity = 0.42 + 0.58 * d;
    if (scene.environmentTexture) scene.environmentTexture.level = 0.15 + 0.85 * d;
    if (window.WC_SKYBOX && window.WC_SKYBOX.material && window.WC_SKYBOX.material.reflectionTexture) window.WC_SKYBOX.material.reflectionTexture.level = (0.08 + 0.92 * d) * (1 - 0.5 * (typeof rainAmt === "number" ? rainAmt : 0)); if (window.WC_SKYTEX && window.WC_SKYTEX.cur === "sunset") window.WC_SKYBOX.material.reflectionTexture.level = Math.max(window.WC_SKYBOX.material.reflectionTexture.level, 1.0 * (1 - 0.5 * (typeof rainAmt === "number" ? rainAmt : 0)));
    scene.fogColor.set(0.08 + 0.66 * d, 0.1 + 0.7 * d, 0.16 + 0.72 * d);
    scene.clearColor.set(0.04 + 0.61 * d, 0.06 + 0.7 * d, 0.12 + 0.78 * d, 1);
    const night = d < 0.35;
    bulbMat.emissiveColor.set(night ? 1.6 : 1, night ? 1.4 : 0.9, night ? 1.0 : 0.65);
    if (lampGlow) lampGlow.setEnabled(night);
    if (night !== dnNight) {
      dnNight = night;
      try { nightMats.forEach(function (m) { m.emissiveTexture = night ? m._nightEm : m._dayEm; const dv = m._glassOffice ? 0.06 : 0.14; m.emissiveColor.set(night ? 1.1 : dv, night ? 1.1 : dv, night ? 1.1 : dv); }); } catch (e) { /* */ }
    }
    const hlOn = mode !== "foot" && (LIGHTS.mode === "on" || (LIGHTS.mode === "auto" && night));
    headLight.intensity = hlOn ? (night ? 3.2 : 1.6) : 0;
    if (hlOn !== LIGHTS.shown) { LIGHTS.shown = hlOn; try { carLampGlow(hlOn); } catch (e) { /* */ } }
    if (night && W.lamps && W.lamps.length) {
      const cx = camera.position.x, cz = camera.position.z; let best = null, bd = 1e9;
      for (let i = 0; i < W.lamps.length; i++) { const l = W.lamps[i], dd = (l.x - cx) * (l.x - cx) + (l.z - cz) * (l.z - cz); if (dd < bd) { bd = dd; best = l; } }
      if (best && bd < 60 * 60) { const a2 = best.ang || 0; lampLight.position.set(best.x + Math.sin(a2) * 1.8, W.groundH(best.x, best.z) + 7.6, best.z + Math.cos(a2) * 1.8); lampLight.intensity = 55; } else lampLight.intensity = 0;
    } else lampLight.intensity = 0;
    if (!headLight.parent) { headLight.parent = carBody; headLight.position.set(0, 0.8, 2.6); headLight.direction.set(0, -0.12, 1); }
  }
  let lampGlow = null;
  // ---------- Weather: rain showers come and go (Settings: Auto / Clear / Rain) ----------
  let wetAmt = 0, wetShown = 0, wetTex = null;
  let wxT = 0, rainOn = false, rainAmt = 0, rainSys = null, wxClock = 120 + Math.random() * 240;
  // ---------- storm and rain extras: the sound of rain (muffled drumming on the roof inside a car), lightning and thunder,
  // splashes on the ground, a darker sky, rain slanting in the wind ----------
  let stormOn = false, boltT = 6, flash = 0, splashSys = null;
  const WXS = { rain: null };
  function rainSound(amt) {
    if (!audio) return;
    try {
      const ctx = audio.ctx;
      if (!WXS.rain) {
        const src = ctx.createBufferSource(); src.buffer = audio.nb; src.loop = true;
        const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 500;
        const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 7000;
        const g = ctx.createGain(); g.gain.value = 0;
        src.connect(hp); hp.connect(lp); lp.connect(g); g.connect(audio.master || ctx.destination); src.start();
        // drops drumming on the car roof (only heard inside)
        const s2 = ctx.createBufferSource(); s2.buffer = audio.nb; s2.loop = true;
        const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 900; bp.Q.value = 1.5;
        const g2 = ctx.createGain(); g2.gain.value = 0; s2.connect(bp); bp.connect(g2); g2.connect(audio.master || ctx.destination); s2.start();
        WXS.rain = { g: g, lp: lp, g2: g2 };
      }
      const inCar = mode === "car" && !tempCar, inside = (typeof inInt === "function" && inInt()) || (typeof hotelWhere === "function" && hotelWhere());
      const t = ctx.currentTime, k = inside ? 0.12 : 1;
      WXS.rain.g.gain.setTargetAtTime(amt * (inCar ? 0.1 : 0.32) * k * (stormOn ? 1.3 : 1), t, 0.4);
      WXS.rain.lp.frequency.setTargetAtTime(inCar || inside ? 1400 : 7000, t, 0.2);
      WXS.rain.g2.gain.setTargetAtTime(inCar ? amt * 0.22 * (0.8 + 0.2 * Math.sin(t * 13)) : 0, t, 0.2);
    } catch (e) { /* */ }
  }
  function thunder(dist) {
    if (!audio) return;
    try {
      const ctx = audio.ctx, t0 = ctx.currentTime + dist / 340 * 0.25;          // sound comes a moment after the flash
      const src = ctx.createBufferSource(); src.buffer = audio.nb; src.loop = true;
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.setValueAtTime(dist < 600 ? 900 : 300, t0); lp.frequency.exponentialRampToValueAtTime(90, t0 + 3.5);
      const g = ctx.createGain(); g.gain.setValueAtTime(0, ctx.currentTime); g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(dist < 600 ? 1.1 : 0.55, t0 + 0.08); g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.9); g.gain.linearRampToValueAtTime(0.4, t0 + 1.4); g.gain.exponentialRampToValueAtTime(0.001, t0 + 4.2);
      src.connect(lp); lp.connect(g); g.connect(audio.master || ctx.destination); src.start(t0); src.stop(t0 + 4.4);
    } catch (e) { /* */ }
  }
  function makeSplash() {
    const t = new BABYLON.DynamicTexture("splashT", { width: 32, height: 32 }, scene, true), c = t.getContext();
    c.clearRect(0, 0, 32, 32); c.strokeStyle = "rgba(220,230,245,0.9)"; c.lineWidth = 2; c.beginPath(); c.ellipse(16, 20, 11, 5, 0, 0, 6.283); c.stroke(); t.update(); t.hasAlpha = true;
    const ps = new BABYLON.ParticleSystem("rainSplash", 900, scene);
    ps.particleTexture = t; ps.emitter = new BABYLON.Vector3(0, 0, 0);
    ps.minEmitBox = new BABYLON.Vector3(-14, 0, -14); ps.maxEmitBox = new BABYLON.Vector3(14, 0, 14);
    ps.direction1 = ps.direction2 = new BABYLON.Vector3(0, 0.01, 0); ps.minEmitPower = ps.maxEmitPower = 0;
    ps.minSize = 0.12; ps.maxSize = 0.28; ps.minLifeTime = 0.12; ps.maxLifeTime = 0.25; ps.gravity = BABYLON.Vector3.Zero();
    ps.color1 = new BABYLON.Color4(0.85, 0.9, 1, 0.55); ps.color2 = new BABYLON.Color4(0.8, 0.85, 0.95, 0.4); ps.colorDead = new BABYLON.Color4(0.8, 0.85, 0.95, 0);
    ps.billboardMode = BABYLON.ParticleSystem.BILLBOARDMODE_Y; ps.emitRate = 0; ps.start();
    return ps;
  }
  // raindrops on the "lens" while it rains (a soft overlay that appears and fades; none inside buildings)
  let lensEl = null;
  function lensDrops(k) {
    if (!lensEl) {
      lensEl = document.createElement("canvas"); lensEl.width = 640; lensEl.height = 360; lensEl.id = "lensDrops";
      lensEl.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:3;opacity:0;transition:opacity 1.5s";
      const c = lensEl.getContext("2d");
      for (let i = 0; i < 70; i++) {
        const x = Math.random() * 640, y = Math.random() * 360, r = 2 + Math.random() * 7;
        const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
        g.addColorStop(0, "rgba(255,255,255,0.55)"); g.addColorStop(0.6, "rgba(200,215,235,0.18)"); g.addColorStop(1, "rgba(120,140,170,0.05)");
        c.fillStyle = g; c.beginPath(); c.ellipse(x, y, r * 0.85, r, 0, 0, 6.283); c.fill();
        if (Math.random() < 0.3) { c.fillStyle = "rgba(220,230,245,0.12)"; c.fillRect(x - r * 0.25, y, r * 0.5, r * (3 + Math.random() * 6)); }   // a drop running down
      }
      (document.getElementById("wrap") || document.body).appendChild(lensEl);
    }
    const o = Math.round(Math.max(0, Math.min(0.75, k)) * 50) / 50; if (o !== lensEl._o) { lensEl._o = o; lensEl.style.opacity = String(o); }
  }
  function stormTick(dt) {
    rainSound(rainAmt);
    try { const inside = (typeof inInt === "function" && inInt()) || (typeof hotelWhere === "function" && hotelWhere()); const fp = typeof CAM_MODES !== "undefined" && CAM_MODES[camMode] && CAM_MODES[camMode].fp; lensDrops(inside || fp ? 0 : rainAmt * (stormOn ? 0.75 : 0.5)); } catch (e) { /* */ }
    if (rainAmt > 0.05 && quality !== "low") {
      if (!splashSys) splashSys = makeSplash();
      const gy = W.groundH(camera.position.x, camera.position.z, camera.position.y);
      splashSys.emitter.set(camera.position.x, gy + 0.06, camera.position.z);
      splashSys.emitRate = Math.round(650 * rainAmt);
    } else if (splashSys) splashSys.emitRate = 0;
    if (rainSys) { const w = stormOn ? 9 : 3; rainSys.direction1.set(w - 2, -30, -1); rainSys.direction2.set(w + 2, -30, 1); }
    // lightning
    if (stormOn && rainAmt > 0.5) {
      boltT -= dt;
      if (boltT <= 0) { boltT = 5 + Math.random() * 14; flash = 1; thunder(200 + Math.random() * 1600); }
    }
    if (flash > 0) {
      const k = flash > 0.75 ? 1 : flash > 0.55 ? 0.15 : flash > 0.4 ? 0.8 : flash * 0.6;   // flicker: bright, dark, bright, fade
      hemi.intensity = (hemi._wxBase || (hemi._wxBase = hemi.intensity)) + k * 2.2;
      if (window.WC_SKYBOX && window.WC_SKYBOX.material && window.WC_SKYBOX.material.reflectionTexture) window.WC_SKYBOX.material.reflectionTexture.level = Math.max(window.WC_SKYBOX.material.reflectionTexture.level, k * 1.2);
      flash -= dt * 2.2;
      if (flash <= 0) { hemi.intensity = hemi._wxBase; hemi._wxBase = 0; dnLast = -1; dnT = 0; }
    }
  }
  function makeRain() {
    const t = new BABYLON.DynamicTexture("rainT", { width: 8, height: 64 }, scene, true), c = t.getContext();
    const g = c.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, "rgba(200,210,230,0)"); g.addColorStop(1, "rgba(200,215,235,0.85)");
    c.fillStyle = g; c.fillRect(3, 0, 2, 64); t.update(); t.hasAlpha = true;
    const ps = new BABYLON.ParticleSystem("rain", 2500, scene);
    ps.particleTexture = t; ps.emitter = new BABYLON.Vector3(0, 30, 0);
    ps.minEmitBox = new BABYLON.Vector3(-35, 0, -35); ps.maxEmitBox = new BABYLON.Vector3(35, 6, 35);
    ps.direction1 = new BABYLON.Vector3(-1, -30, -1); ps.direction2 = new BABYLON.Vector3(1, -30, 1);
    ps.minSize = 0.05; ps.maxSize = 0.09; ps.minScaleY = 9; ps.maxScaleY = 14;
    ps.minLifeTime = 0.9; ps.maxLifeTime = 1.2; ps.minEmitPower = 1; ps.maxEmitPower = 1.2; ps.updateSpeed = 0.02;
    ps.billboardMode = BABYLON.ParticleSystem.BILLBOARDMODE_STRETCHED; ps.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
    ps.color1 = new BABYLON.Color4(0.8, 0.85, 0.95, 0.5); ps.color2 = new BABYLON.Color4(0.7, 0.75, 0.85, 0.35); ps.colorDead = new BABYLON.Color4(0.7, 0.75, 0.85, 0);
    ps.emitRate = 0;
    ps.start();
    return ps;
  }
  // ---------- Snow: falling flakes, white ground, snowy roads and frosty trees (Settings: Snow, and Auto in winter) ----------
  let snowScanT = 5, snowOn = false, snowAmt = 0, snowSys = null, snowApplied = false, snowTex = null, snowSave = null;
  // real-looking snow: lots of tiny flakes close to you, finer ones further out, drifting softly in the wind
  function makeSnow() {
    const t = new BABYLON.DynamicTexture("snowT", { width: 16, height: 16 }, scene, true), c = t.getContext();
    const g = c.createRadialGradient(8, 8, 0, 8, 8, 8); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.35, "rgba(255,255,255,0.9)"); g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g; c.fillRect(0, 0, 16, 16); t.update(); t.hasAlpha = true;
    const lowQ = quality === "low", mk = function (name, cap, box, top, s0, s1, a) {
      const ps = new BABYLON.ParticleSystem(name, cap, scene);
      ps.particleTexture = t; ps.emitter = new BABYLON.Vector3(0, 20, 0);
      ps.minEmitBox = new BABYLON.Vector3(-box, 0, -box); ps.maxEmitBox = new BABYLON.Vector3(box, top, box);
      ps.direction1 = new BABYLON.Vector3(-0.35, -1, -0.25); ps.direction2 = new BABYLON.Vector3(0.6, -1.25, 0.35);
      ps.minSize = s0; ps.maxSize = s1; ps.minLifeTime = 7; ps.maxLifeTime = 11; ps.minEmitPower = 0.9; ps.maxEmitPower = 1.4;
      ps.gravity = new BABYLON.Vector3(0.12, -0.15, 0.05); ps.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
      ps.minAngularSpeed = -1; ps.maxAngularSpeed = 1;
      ps.color1 = new BABYLON.Color4(1, 1, 1, a); ps.color2 = new BABYLON.Color4(0.94, 0.96, 1, a * 0.75); ps.colorDead = new BABYLON.Color4(1, 1, 1, 0);
      ps.updateSpeed = 0.016; ps.emitRate = 0; ps.start(); return ps;
    };
    const near = mk("snowNear", lowQ ? 1800 : 3500, 14, 9, 0.025, 0.06, 0.95), far = mk("snowFar", lowQ ? 1200 : 2500, 45, 14, 0.06, 0.12, 0.7);
    return { near: near, far: far, set emitRate(v) { near.emitRate = Math.round(v * 0.62); far.emitRate = Math.round(v * 0.38); }, get emitRate() { return near.emitRate + far.emitRate; },
      emitter: { set: function (x, y, z) { near.emitter.set(x, y - 16, z); far.emitter.set(x, y - 12, z); } } };
  }
  function snowGround(on) {
    if (on === snowApplied) return; snowApplied = on;
    if (!snowTex) {
      snowTex = noiseTex("snowGround", 512, [232, 237, 244], 14, function (ctx, s2) {
        for (let k = 0; k < 260; k++) { ctx.fillStyle = "rgba(170,185,205," + (0.05 + Math.random() * 0.12) + ")"; ctx.beginPath(); ctx.arc(Math.random() * s2, Math.random() * s2, 6 + Math.random() * 30, 0, 7); ctx.fill(); }
        for (let k = 0; k < 900; k++) { ctx.fillStyle = "rgba(255,255,255,0.9)"; ctx.fillRect(Math.random() * s2, Math.random() * s2, 1, 1); }
      });
      const rep = W.SIZE / 14; snowTex.uScale = rep; snowTex.vScale = rep;
    }
    if (!snowSave) snowSave = { mats: [] };
    if (terrainMat && terrainMat.diffuseTexture1 !== undefined) {
      if (on) { snowSave.t1 = terrainMat.diffuseTexture1; snowSave.t3 = terrainMat.diffuseTexture3; snowSave.dc = terrainMat.diffuseColor.clone(); terrainMat.diffuseTexture1 = snowTex; terrainMat.diffuseTexture3 = snowTex; terrainMat.diffuseColor = new BABYLON.Color3(0.62, 0.63, 0.66); }
      else if (snowSave.t1) { terrainMat.diffuseTexture1 = snowSave.t1; terrainMat.diffuseTexture3 = snowSave.t3; terrainMat.diffuseColor = snowSave.dc; }
    }
    // roads, pavements, lawns and leaves take a layer of snow (a pale glow laid over their colour)
    if (on) snowRescan();
    else { snowSave.mats.forEach(function (q) { q.m.emissiveColor = q.e; q.m._snow = false; }); snowSave.mats = []; }
  }
  function snowRescan() {
      scene.materials.forEach(function (m) {
        if (m._snow) return; m._snow = true;
        const n = m.name.toLowerCase();
        let k = 0;
        if (/road|asph|street|lane|highway|hwy|fdeck|drive/.test(n)) k = 0.1;
        else if (/pave|sidewalk|kerb|curb|plaza|lot/.test(n)) k = 0.32;
        else if (/lawn|grass|hedge|leaf|leaves|tree|palm|bush|foliage|pine|crown/.test(n)) k = 0.38;
        else if (/roof|deck/.test(n)) k = 0.3;
        if (!k || !m.emissiveColor) return;
        snowSave.mats.push({ m: m, e: m.emissiveColor.clone() });
        m.emissiveColor = new BABYLON.Color3(Math.min(1, m.emissiveColor.r + k * 0.92), Math.min(1, m.emissiveColor.g + k * 0.95), Math.min(1, m.emissiveColor.b + k));
      });
  }
  function wetTexture() {
    if (wetTex) return wetTex;
    const S = 256, t = new BABYLON.DynamicTexture("wetRough", { width: S, height: S }, scene, true), c = t.getContext();
    c.fillStyle = "rgb(110,110,110)"; c.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) { const v = 85 + Math.random() * 60 | 0; c.fillStyle = "rgb(" + v + "," + v + "," + v + ")"; c.fillRect(Math.random() * S, Math.random() * S, 2, 2); }
    for (let i = 0; i < 26; i++) {           // puddles: smooth, almost mirror-like
      const x = Math.random() * S, y = Math.random() * S, r = 8 + Math.random() * 26;
      for (let ox = -S; ox <= S; ox += S) for (let oy = -S; oy <= S; oy += S) {
        const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); g.addColorStop(0, "rgba(12,12,12,1)"); g.addColorStop(0.7, "rgba(20,20,20,0.9)"); g.addColorStop(1, "rgba(110,110,110,0)");
        c.fillStyle = g; c.beginPath(); c.ellipse(x + ox, y + oy, r * 1.6, r, 0, 0, 6.283); c.fill();
      }
    }
    t.update(); t.wrapU = t.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE; t.uScale = 1; t.vScale = 1;
    wetTex = t; return t;
  }
  window.__wet = function (w) { wetAmt = wetShown = w; applyWet(w); };
  function applyWet(w) {
    const mats = [typeof cityRoadMat !== "undefined" && cityRoadMat, typeof ruralRoadMat !== "undefined" && ruralRoadMat, typeof crossMat !== "undefined" && crossMat].filter(Boolean);
    mats.forEach(function (m) {
      if (m._dry === undefined) m._dry = { t: m.metallicTexture, r: m.roughness, a: m.albedoColor.clone(), e: m.environmentIntensity, b: m.bumpTexture ? m.bumpTexture.level : 0 };
      const d = m._dry;
      if (w > 0.03) {
        if (m.metallicTexture !== wetTexture()) { m.metallicTexture = wetTexture(); m.useRoughnessFromMetallicTextureGreen = true; m.useMetallnessFromMetallicTextureBlue = false; m.useRoughnessFromMetallicTextureAlpha = false; }
        m.roughness = 1 - 0.55 * w; m.metallic = 0;
        m.albedoColor.set(d.a.r * (1 - 0.5 * w), d.a.g * (1 - 0.5 * w), d.a.b * (1 - 0.47 * w));
        m.environmentIntensity = (d.e || 1) * (1 + 0.8 * w);
        if (m.bumpTexture) m.bumpTexture.level = d.b * (1 - 0.6 * w);
      } else {
        m.metallicTexture = d.t; m.roughness = d.r; m.albedoColor.copyFrom(d.a); m.environmentIntensity = d.e; if (m.bumpTexture) m.bumpTexture.level = d.b;
      }
    });
  }
  function updateWeather(dt) {
    const set = save.wx || "Auto", mo = new Date().getMonth(), winter = mo === 11 || mo <= 1;
    if (set === "Auto") { wxClock -= dt; if (wxClock <= 0) { rainOn = !rainOn; stormOn = rainOn && Math.random() < 0.35; wxClock = rainOn ? 90 + Math.random() * 120 : 240 + Math.random() * 300; } }
    else { rainOn = set === "Rain" || set === "Storm"; stormOn = set === "Storm"; }
    snowOn = set === "Snow";   // snow only when chosen (Auto used to snow all winter: new players saw a dark, dotted screen)
    if (snowOn) rainOn = false;
    snowAmt += ((snowOn ? 1 : 0) - snowAmt) * Math.min(1, dt * 0.5);
    if (snowAmt > 0.02 && !snowSys) snowSys = makeSnow();
    if (snowSys) { snowSys.emitRate = Math.round((quality === "low" ? 600 : 1100) * snowAmt); snowSys.emitter.set(camera.position.x, camera.position.y + 14, camera.position.z); }
    snowGround(snowAmt > 0.5);
    if (snowApplied) {
      // the greener grass photo can finish loading after the snow fell: keep it for later and put the snow back
      if (terrainMat && snowTex && terrainMat.diffuseTexture1 && terrainMat.diffuseTexture1 !== snowTex) { snowSave.t1 = terrainMat.diffuseTexture1; terrainMat.diffuseTexture1 = snowTex; }
      snowScanT -= dt; if (snowScanT <= 0) { snowScanT = 5; snowRescan(); }
    }
    rainAmt += ((rainOn ? 1 : 0) - rainAmt) * Math.min(1, dt * 0.25);
    // wet roads: they get wet while it rains and dry slowly (about three minutes) after it stops; puddles shine with the sky
    wetAmt = rainOn ? Math.min(1, wetAmt + dt / 25) : Math.max(0, wetAmt - dt / 180);
    if (Math.abs(wetAmt - wetShown) > 0.02 || (wetAmt === 0 && wetShown !== 0)) { wetShown = wetAmt; try { applyWet(wetAmt); } catch (e) { wetAmt = wetShown = 0; } }
    if (rainAmt > 0.02 && !rainSys) rainSys = makeRain();
    try { stormTick(dt); } catch (e) { /* */ }
    if (rainSys) {
      rainSys.emitRate = Math.round(2400 * rainAmt);
      rainSys.emitter.set(camera.position.x, camera.position.y + 22, camera.position.z);
    }
    wxT -= dt; if (wxT > 0) return; wxT = 0.5;
    // darker, greyer light while it rains (laid over the day / night light); soft white haze while it snows
    if (snowAmt > 0.02) {
      sun.intensity = sunBase * (1 - 0.3 * snowAmt);
      scene.fogDensity = (scene._wxBaseFog || (scene._wxBaseFog = scene.fogDensity)) * (1 + 1.2 * snowAmt);
    } else if (rainAmt > 0.02) {
      sun.intensity = sunBase * (1 - 0.65 * rainAmt); dnLast = -1;
      scene.fogDensity = (scene._wxBaseFog || (scene._wxBaseFog = scene.fogDensity)) * (1 + 1.8 * rainAmt);
    } else if (scene._wxBaseFog) { scene.fogDensity = scene._wxBaseFog; scene._wxBaseFog = 0; sun.intensity = sunBase; dnLast = -1; }
  }
  // ---------- Procedural textures ----------
  function noiseTex(name, size, base, variance, extra) {
    const t = new BABYLON.DynamicTexture(name, { width: size, height: size }, scene, true);
    const ctx = t.getContext();
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const n = (Math.random() - 0.5) * variance;
      img.data[i * 4] = base[0] + n; img.data[i * 4 + 1] = base[1] + n; img.data[i * 4 + 2] = base[2] + n; img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    if (extra) extra(ctx, size);
    t.update(true);
    t.wrapU = t.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
    t.anisotropicFilteringLevel = 8;
    return t;
  }
  // real photo textures from Poly Haven (CC0, free to use)
  const PHRES = QUALITY[quality].res >= 0.85 ? "2k" : "1k";     // sharper ground, road and wall textures on High / Ultra
  function ph(id, u, v, bump) {
    const base = "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/" + PHRES + "/" + id + "/" + id;
    const t = new BABYLON.Texture(base + "_diff_" + PHRES + ".jpg", scene);
    t.uScale = u || 1; t.vScale = v || 1; t.anisotropicFilteringLevel = 8;
    if (bump) {
      const n = new BABYLON.Texture(base + "_nor_gl_" + PHRES + ".jpg", scene);
      n.uScale = t.uScale; n.vScale = t.vScale; n.level = bump;
      t._wcBump = n;
    }
    return t;
  }
  function usePh(mat, id, u, v, bump, rough) {
    const t = ph(id, u, v, bump);
    if (rough) {
      const r = new BABYLON.Texture("https://dl.polyhaven.org/file/ph-assets/Textures/jpg/" + PHRES + "/" + id + "/" + id + "_rough_" + PHRES + ".jpg", scene);
      r.uScale = t.uScale; r.vScale = t.vScale;
      mat.metallicTexture = r; mat.useRoughnessFromMetallicTextureGreen = true; mat.useMetallnessFromMetallicTextureBlue = false;
      mat.useRoughnessFromMetallicTextureAlpha = false; mat.metallic = 0; mat.roughness = 1;
      t._wcRough = r;
    }
    mat.albedoTexture = t;
    if (t._wcBump && QUALITY[quality].res >= 0.6) mat.bumpTexture = t._wcBump;
    mat.albedoColor = new BABYLON.Color3(1, 1, 1);
    return t;
  }
  function pbr(name, color, rough, metal) {
    const m = new BABYLON.PBRMaterial(name, scene);
    m.albedoColor = color; m.roughness = rough; m.metallic = metal || 0;
    return m;
  }

  // ---------- Terrain (chunks) ----------
  await stage("Building the terrain...");
  const CH = 300;                         // chunk size in metres
  const CHN = W.SIZE / CH;                // chunks per side
  const CELLS = CH / W.CELL;              // grid cells per chunk
  const chunks = [];
  let terrainMat;
  const useSplat = !!BABYLON.TerrainMaterial;
  if (useSplat) {
    terrainMat = new BABYLON.TerrainMaterial("terrain", scene);
    const MIX = 1024;
    const mix = new BABYLON.DynamicTexture("mix", { width: MIX, height: MIX }, scene, false);
    const mctx0 = mix.getContext();
    const img = mctx0.createImageData(MIX, MIX);
    for (let py = 0; py < MIX; py++) {
      for (let px = 0; px < MIX; px++) {
        const x = -W.HALF + (px + 0.5) / MIX * W.SIZE, z = W.HALF - (py + 0.5) / MIX * W.SIZE;
        const h = W.terrainH(x, z);
        const e = 4;
        const slope = Math.hypot(W.terrainH(x + e, z) - W.terrainH(x - e, z), W.terrainH(x, z + e) - W.terrainH(x, z - e)) / (2 * e);
        let sand = Math.max(W.desertF(x, z), 1 - W.sstep(W.WATER + 1, W.WATER + (z < -850 ? 5 : 2.5), h));
        let rock = Math.min(1, W.sstep(0.4, 0.8, slope) + W.sstep(160, 230, h));
        rock *= 1 - sand * 0.7;
        // natural variation: dry soil patches and stony spots in the grass (large soft noise)
        const nz = 0.5 + 0.25 * Math.sin(x * 0.0061 + Math.sin(z * 0.0043) * 2.1) + 0.25 * Math.sin(z * 0.0057 + Math.sin(x * 0.0071) * 1.7);
        const soil = Math.max(0, nz - 0.62) * 1.1 * (1 - rock) * (W.cityH(x, z) > 0 || (Math.abs(x) < 620 && Math.abs(z) < 620) ? 0 : 1);
        sand = Math.min(1, sand + soil * 0.55);
        rock = Math.min(1, rock + Math.max(0, 0.18 - Math.abs(nz - 0.35)) * 0.6);
        let grass = Math.max(0, 1 - sand - rock);
        const sum = grass + rock + sand || 1;
        const i = (py * MIX + px) * 4;
        img.data[i] = grass / sum * 255; img.data[i + 1] = rock / sum * 255; img.data[i + 2] = sand / sum * 255; img.data[i + 3] = 255;
      }
    }
    mctx0.putImageData(img, 0, 0);
    mix.update(true);
    terrainMat.mixTexture = mix;
    const rep = W.SIZE / 14;
    const t1 = ph("aerial_grass_rock", rep, rep, 1), t2 = ph("rock_06", rep / 1.5, rep / 1.5, 1), t3 = ph("coast_sand_01", rep, rep, 1);
    terrainMat.diffuseTexture1 = t1; terrainMat.diffuseTexture2 = t2; terrainMat.diffuseTexture3 = t3;
    // the photo grass is dry and yellow: make a greener copy (multiply with a fresh green) once it has loaded
    if (typeof Image !== "undefined") (function () {
      const img = new Image(); img.crossOrigin = "anonymous";
      img.onload = function () {
        try {
          const GS = PHRES === "2k" ? 1024 : 512;
          const g = new BABYLON.DynamicTexture("grassGreen", { width: GS, height: GS }, scene, true);
          const c = g.getContext(); c.drawImage(img, 0, 0, GS, GS);
          c.globalCompositeOperation = "multiply"; c.fillStyle = "rgb(140,205,105)"; c.fillRect(0, 0, GS, GS);
          c.globalCompositeOperation = "source-over"; c.fillStyle = "rgba(60,110,40,0.18)"; c.fillRect(0, 0, GS, GS);
          g.update(); g.uScale = rep; g.vScale = rep; g.wrapU = g.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
          terrainMat.diffuseTexture1 = g;
        } catch (e) { /* keep the original */ }
      };
      img.src = "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/" + PHRES + "/aerial_grass_rock/aerial_grass_rock_diff_" + PHRES + ".jpg";
    })();
    if (QUALITY[quality].res >= 0.6) { terrainMat.bumpTexture1 = t1._wcBump; terrainMat.bumpTexture2 = t2._wcBump; terrainMat.bumpTexture3 = t3._wcBump; }
    terrainMat.specularColor = new BABYLON.Color3(0.03, 0.03, 0.03);
    terrainMat.diffuseColor = new BABYLON.Color3(0.5, 0.5, 0.5);   // standard lighting is brighter than PBR
  } else {
    terrainMat = new BABYLON.PBRMaterial("terrain", scene);
    terrainMat.albedoTexture = noiseTex("detail", 256, [200, 200, 200], 60);
    terrainMat.roughness = 1; terrainMat.metallic = 0;
  }

  function terrainColor(h, slope, x, z) {
    // sand near water, grass, dry grass, rock on steep slopes, snow on peaks
    let r = 0.33, g = 0.42, b = 0.2;
    const dry = W.sstep(0.35, 0.75, (Math.sin(x * 0.01) + Math.cos(z * 0.013)) * 0.25 + 0.5);
    r += dry * 0.18; g += dry * 0.08; b += dry * 0.04;
    if (h < W.WATER + 2.5) { const t = 1 - W.sstep(W.WATER, W.WATER + 2.5, h); r += (0.76 - r) * t; g += (0.68 - g) * t; b += (0.5 - b) * t; }
    const rk = Math.min(1, W.sstep(0.45, 0.85, slope) + W.sstep(170, 230, h) * 0.6);
    r += (0.42 - r) * rk; g += (0.4 - g) * rk; b += (0.37 - b) * rk;
    const df = W.desertF(x, z);
    if (df > 0) { const v = 0.04 * Math.sin(x * 0.05 + z * 0.03); r += (0.8 + v - r) * df; g += (0.64 + v - g) * df; b += (0.42 - b) * df; }
    if (z < -850 && h < W.WATER + 5) { const t = 1 - W.sstep(W.WATER + 2, W.WATER + 5, h); r += (0.8 - r) * t; g += (0.72 - g) * t; b += (0.54 - b) * t; }
    const snow = W.sstep(270, 320, h);
    r += (0.95 - r) * snow; g += (0.96 - g) * snow; b += (0.98 - b) * snow;
    return [r, g, b];
  }

  // terrain chunk mesh; step > 1 makes a light far-away version with a skirt that hides gaps
  function chunkMesh(ci, cj, step) {
    const pos = [], col = [], uv = [], idx = [];
    const n = CELLS / step, n1 = n + 1;
    function vert(gi, gj, drop) {
      const x = -W.HALF + gi * W.CELL, z = -W.HALF + gj * W.CELL;
      const h = W.H[gj * W.NP + gi] - drop;
      pos.push(x, h, z);
      if (!useSplat) {
        const hx = W.H[gj * W.NP + Math.min(W.N, gi + 1)] - W.H[gj * W.NP + Math.max(0, gi - 1)];
        const hz = W.H[Math.min(W.N, gj + 1) * W.NP + gi] - W.H[Math.max(0, gj - 1) * W.NP + gi];
        const c = terrainColor(h, Math.hypot(hx, hz) / (2 * W.CELL), x, z);
        col.push(c[0], c[1], c[2], 1);
      }
      if (useSplat) uv.push((x + W.HALF) / W.SIZE, (z + W.HALF) / W.SIZE); else uv.push(x / 9, z / 9);
    }
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) vert(ci * CELLS + i * step, cj * CELLS + j * step, 0);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = j * n1 + i, b = a + 1, c = a + n1, d = c + 1;
      idx.push(a, b, c, d, c, b);
    }
    if (step > 1) {
      // skirt: copy the border 12 m lower and join it
      const border = [];
      for (let i = 0; i <= n; i++) border.push([i, 0]);
      for (let j = 1; j <= n; j++) border.push([n, j]);
      for (let i = n - 1; i >= 0; i--) border.push([i, n]);
      for (let j = n - 1; j >= 1; j--) border.push([0, j]);
      const base = pos.length / 3;
      border.forEach(function (b) { vert(ci * CELLS + b[0] * step, cj * CELLS + b[1] * step, 12); });
      for (let k = 0; k < border.length; k++) {
        const k2 = (k + 1) % border.length;
        const top1 = border[k][1] * n1 + border[k][0], top2 = border[k2][1] * n1 + border[k2][0];
        idx.push(top1, base + k, top2, top2, base + k, base + k2, top1, top2, base + k, top2, base + k2, base + k);
      }
    }
    const m = new BABYLON.Mesh("chunk", scene);
    const vd = new BABYLON.VertexData();
    vd.positions = pos; vd.indices = idx; vd.uvs = uv;
    if (!useSplat) vd.colors = col;
    const nrm = []; BABYLON.VertexData.ComputeNormals(pos, idx, nrm); vd.normals = nrm;
    vd.applyToMesh(m);
    m.material = terrainMat;
    m.receiveShadows = step === 1;
    m.freezeWorldMatrix();
    m.isPickable = false;
    return m;
  }
  for (let cj = 0; cj < CHN; cj++) {
    for (let ci = 0; ci < CHN; ci++) {
      const m = chunkMesh(ci, cj, 1);
      const far = chunkMesh(ci, cj, 5);
      m.addLODLevel(480, far);
      chunks.push({ cx: -W.HALF + (ci + 0.5) * CH, cz: -W.HALF + (cj + 0.5) * CH, meshes: [], terrain: m });
    }
  }
  function chunkAt(m) { const c = m.getBoundingInfo().boundingBox.centerWorld; return chunkOf(c.x, c.z); }   // merged meshes sit at 0,0: use their real centre
  function chunkOf(x, z) {
    const ci = Math.max(0, Math.min(CHN - 1, Math.floor((x + W.HALF) / CH)));
    const cj = Math.max(0, Math.min(CHN - 1, Math.floor((z + W.HALF) / CH)));
    return chunks[cj * CHN + ci];
  }

  // ---------- Water ----------
  await stage("Paani...");
  // water only where there really is water: sea, lake, river and the dock basin
  const waterMat = pbr("waterMat", new BABYLON.Color3(0.04, 0.16, 0.22), 0.06, 0.0);
  waterMat.alpha = 0.9;
  // real moving water: an ocean wave normal map (wind waves from one side) in two layers that drift in different
  // directions and speeds, so the surface never looks frozen; a clear coat gives the sharp sky / sun glints
  const waveTex = new BABYLON.Texture("models/tex/water_normal.png", scene, false, true, BABYLON.Texture.TRILINEAR_SAMPLINGMODE);
  waveTex.wrapU = waveTex.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE; waveTex.level = 0.55; waveTex.uScale = waveTex.vScale = 90; waveTex.anisotropicFilteringLevel = 8;
  const waveTex2 = new BABYLON.Texture("models/tex/water_normal.png", scene, false, true, BABYLON.Texture.TRILINEAR_SAMPLINGMODE);
  waveTex2.wrapU = waveTex2.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE; waveTex2.level = 0.4; waveTex2.uScale = waveTex2.vScale = 230; waveTex2.wAng = 1.9;
  waterMat.bumpTexture = waveTex; waterMat.albedoColor = new BABYLON.Color3(0.012, 0.07, 0.1); waterMat.metallic = 0; waterMat.roughness = 0.12; waterMat.environmentIntensity = 1.0;
  try { waterMat.clearCoat.isEnabled = true; waterMat.clearCoat.intensity = 1; waterMat.clearCoat.roughness = 0.02; waterMat.clearCoat.bumpTexture = waveTex2; } catch (e) { /* */ }
  scene.onBeforeRenderObservable.add(function () {
    const t = performance.now() / 1000;
    waveTex.uOffset = t * 0.012; waveTex.vOffset = t * 0.007;
    waveTex2.uOffset = -t * 0.02; waveTex2.vOffset = t * 0.016;
  });
  const waterParts = [];
  const sea = BABYLON.MeshBuilder.CreateGround("sea", { width: 8000, height: 3000, subdivisionsX: 200, subdivisionsY: 75 }, scene);
  sea.position.set(0, W.WATER, -880 - 1500); waterParts.push(sea);
  const lake = BABYLON.MeshBuilder.CreateDisc("lake", { radius: W.LAKE.r * 1.15, tessellation: 40 }, scene);
  lake.rotation.x = Math.PI / 2; lake.position.set(W.LAKE.x, W.WATER, W.LAKE.z); waterParts.push(lake);
  const dock = BABYLON.MeshBuilder.CreateGround("dockW", { width: W.DOCK.x1 - W.DOCK.x0 + 20, height: W.DOCK.z1 - W.DOCK.z0 + 20 }, scene);
  dock.position.set((W.DOCK.x0 + W.DOCK.x1) / 2, W.WATER, (W.DOCK.z0 + W.DOCK.z1) / 2); waterParts.push(dock);
  (function () {
    const pos = [], idx = [], uv = [];
    const rp = W.river;
    for (let i = 0; i < rp.length; i++) {
      const q0 = rp[Math.max(0, i - 1)], q1 = rp[Math.min(rp.length - 1, i + 1)];
      let dx = q1[0] - q0[0], dz = q1[1] - q0[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const RW = W.RIVER_HALF + 10;
      pos.push(rp[i][0] - dz * RW, W.WATER, rp[i][1] + dx * RW, rp[i][0] + dz * RW, W.WATER, rp[i][1] - dx * RW);
      uv.push(rp[i][0] / 40, rp[i][1] / 40, rp[i][0] / 40 + 1, rp[i][1] / 40);
      if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    }
    const m = new BABYLON.Mesh("river", scene);
    const vd = new BABYLON.VertexData(); vd.positions = pos; vd.indices = idx; vd.uvs = uv;
    const nrm = []; BABYLON.VertexData.ComputeNormals(pos, idx, nrm); vd.normals = nrm; vd.applyToMesh(m);
    waterParts.push(m);
  })();
  (W.canals || []).forEach(function (C, ci) {
    const pos = [], idx = [], uv = [], RW = (W.canalHalfs ? W.canalHalfs[ci] : W.CANAL_HALF) + 1;
    for (let i = 0; i < C.length; i++) {
      const q0 = C[Math.max(0, i - 1)], q1 = C[Math.min(C.length - 1, i + 1)];
      let dx = q1[0] - q0[0], dz = q1[1] - q0[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      pos.push(C[i][0] - dz * RW, W.WATER, C[i][1] + dx * RW, C[i][0] + dz * RW, W.WATER, C[i][1] - dx * RW);
      uv.push(C[i][0] / 40, C[i][1] / 40, C[i][0] / 40 + 0.4, C[i][1] / 40);
      if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    }
    const m = new BABYLON.Mesh("canal" + ci, scene);
    const vd = new BABYLON.VertexData(); vd.positions = pos; vd.indices = idx; vd.uvs = uv;
    const nrm = []; BABYLON.VertexData.ComputeNormals(pos, idx, nrm); vd.normals = nrm; vd.applyToMesh(m);
    waterParts.push(m);
  });
  waterParts.forEach(function (m) { m.material = waterMat; m.isPickable = false; });
  var waterFancy = null;
  function setWater(fancy) {
    if (fancy && BABYLON.WaterMaterial && !waterFancy) {
      try {
        const wm = new BABYLON.WaterMaterial("waterFancy", scene, new BABYLON.Vector2(256, 256));
        const wb = new BABYLON.Texture("models/tex/water_normal.png", scene); wb.uScale = wb.vScale = 1;
        wm.bumpTexture = wb; wm.windForce = -9; wm.windDirection = new BABYLON.Vector2(0.8, 0.6); wm.waveHeight = 0.3; wm.bumpHeight = 0.45; wm.waveLength = 0.08; wm.waveSpeed = 40;
        try { scene.meshes.forEach(function (m) { if (m.material && /^tower|lobbyGlass|towerCrown/.test(m.material.name)) wm.addToRenderList(m); }); } catch (e) { /* */ }
        wm.waterColor = new BABYLON.Color3(0.04, 0.2, 0.28); wm.colorBlendFactor = 0.35; wm.backFaceCulling = true;
        if (window.WC_SKYBOX) wm.addToRenderList(window.WC_SKYBOX);
        waterFancy = wm;
      } catch (e) { waterFancy = null; }
    }
    waterParts.forEach(function (m) { m.material = fancy && waterFancy ? waterFancy : waterMat; });
  }
  waterMat.backFaceCulling = false;

  // ---------- Roads ----------
  await stage("Sadkein...");
  function roadTex(name, centreYellow) {
    return noiseTex(name, 512, [56, 56, 58], 24, function (ctx, s) {
      ctx.fillStyle = "#e6e6e6";
      ctx.fillRect(s * 0.04, 0, s * 0.014, s);
      ctx.fillRect(s * 0.946, 0, s * 0.014, s);
      if (centreYellow) {
        ctx.fillStyle = "#d8a820";
        ctx.fillRect(s * 0.486, 0, s * 0.012, s);
        ctx.fillRect(s * 0.504, 0, s * 0.012, s);
      } else {
        ctx.fillStyle = "#dddddd";
        ctx.fillRect(s * 0.494, 0, s * 0.014, s * 0.5);
      }
    });
  }
  const cityRoadMat = pbr("cityRoad", new BABYLON.Color3(1, 1, 1), 0.85);
  usePh(cityRoadMat, "asphalt_02", 2, 1, 0.5, true);
  const ruralRoadMat = pbr("ruralRoad", new BABYLON.Color3(1, 1, 1), 0.85);
  usePh(ruralRoadMat, "asphalt_02", 2, 2, 0.5, true);
  const crossMat = pbr("cross", new BABYLON.Color3(1, 1, 1), 0.85);
  usePh(crossMat, "asphalt_02", 2, 2, 0.5);
  const dirtRoadMat = pbr("dirtRoad", new BABYLON.Color3(1, 1, 1), 0.95);
  usePh(dirtRoadMat, "coast_sand_01", 2, 2, 0.8);
  dirtRoadMat.albedoColor = new BABYLON.Color3(0.78, 0.6, 0.44);
  const mudMat = pbr("mudTrack", new BABYLON.Color3(1, 1, 1), 1);
  usePh(mudMat, "brown_mud_leaves_01", 1.6, 1.2, 0.9);
  mudMat.albedoColor = new BABYLON.Color3(0.6, 0.5, 0.43);
  [cityRoadMat, ruralRoadMat, crossMat, dirtRoadMat, mudMat].forEach(function (m) { m.zOffset = -2; });

  // shapes that follow the ground: a strip along a line, and a rectangle laid on the land
  function stripMesh(name, x0, z0, x1, z1, w, yfn, vRep) {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(len / 6));
    const dx = (x1 - x0) / len, dz = (z1 - z0) / len, nx = dz * w / 2, nz = -dx * w / 2;
    const pos = [], uv = [], idx = [];
    for (let k = 0; k <= n; k++) {
      const x = x0 + (x1 - x0) * k / n, z = z0 + (z1 - z0) * k / n, d = len * k / n;
      pos.push(x - nx, yfn(x - nx, z - nz), z - nz, x + nx, yfn(x + nx, z + nz), z + nz);
      uv.push(0, d / (vRep || 6), 1, d / (vRep || 6));
      if (k) { const o = (k - 1) * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    }
    const m = new BABYLON.Mesh(name, scene);
    const vd = new BABYLON.VertexData(); vd.positions = pos; vd.uvs = uv; vd.indices = idx;
    const nrm = []; BABYLON.VertexData.ComputeNormals(pos, idx, nrm); vd.normals = nrm; vd.applyToMesh(m);
    return m;
  }
  function drapeRect(name, cx, cz, w, d, yfn, uvTile) {
    const nx = Math.max(1, Math.ceil(w / 6)), nz = Math.max(1, Math.ceil(d / 6));
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = cx - w / 2 + w * i / nx, z = cz - d / 2 + d * j / nz;
      pos.push(x, yfn(x, z), z); uv.push((x - cx + w / 2) / (uvTile || 4), (z - cz + d / 2) / (uvTile || 4));
      if (i && j) { const a = (j - 1) * (nx + 1) + i - 1, b = a + 1, c = a + nx + 1, e = c + 1; idx.push(a, b, c, b, e, c); }
    }
    const m = new BABYLON.Mesh(name, scene);
    const vd = new BABYLON.VertexData(); vd.positions = pos; vd.uvs = uv; vd.indices = idx;
    const nrm = []; BABYLON.VertexData.ComputeNormals(pos, idx, nrm); vd.normals = nrm; vd.applyToMesh(m);
    return m;
  }
  const cityY = function (off) { return function (x, z) { return W.cityH(x, z) + off; }; };
  // city roads: strips that follow the city levels + plain crossings
  const cityRoadMeshes = [];
  const BL = W.BLVD, carC = BL.med / 2 + BL.carW / 2;
  W.cityLines.forEach(function (v) {
    if (v === BL.x) { [-1, 1].forEach(function (sd) { cityRoadMeshes.push(stripMesh("rv", v + sd * carC, -W.RING, v + sd * carC, W.RING, BL.carW, cityY(0.04))); }); }
    else cityRoadMeshes.push(stripMesh("rv", v, -W.RING, v, W.RING, W.ROAD_W, cityY(0.04)));
    cityRoadMeshes.push(stripMesh("rh", -W.RING, v, W.RING, v, W.ROAD_W, cityY(0.045)));
  });
  const cityRoads = BABYLON.Mesh.MergeMeshes(cityRoadMeshes, true, true);
  cityRoads.material = cityRoadMat; cityRoads.receiveShadows = true;
  // lane markings (separate thin strips so the asphalt texture stays real)
  const yellowMat = pbr("yellowLine", new BABYLON.Color3(0.85, 0.65, 0.12), 0.6);
  const whiteMat = pbr("whiteLine", new BABYLON.Color3(0.92, 0.92, 0.9), 0.6);
  [yellowMat, whiteMat].forEach(function (m) { m.zOffset = -6; });
  const yl = [], wl = [];
  const nearX = function (t) { return W.cityLines.some(function (l) { return Math.abs(l - t) < W.hxOf(l) + 4 || Math.abs(l - t - 4) < W.hxOf(l) + 4; }); };
  const nearZ = function (t) { return W.cityLines.some(function (l) { return Math.abs(l - t) < W.ROAD_W / 2 + 4 || Math.abs(l - t - 4) < W.ROAD_W / 2 + 4; }); };
  W.cityLines.forEach(function (v) {
    // east-west street at z = v
    [-0.18, 0.18].forEach(function (d) { yl.push(stripMesh("yl", -W.RING, v + d, W.RING, v + d, 0.14, cityY(0.07))); });
    [-W.ROAD_W / 2 + 0.5, W.ROAD_W / 2 - 0.5].forEach(function (d) { wl.push(stripMesh("wl", -W.RING, v + d, W.RING, v + d, 0.15, cityY(0.07))); });
    [-4, 4].forEach(function (d) { for (let t = -W.RING; t < W.RING; t += 10) { if (nearX(t)) continue; wl.push(stripMesh("ld", t, v + d, t + 4, v + d, 0.14, cityY(0.07), 4)); } });
    // north-south street at x = v (the boulevard has two one-way carriageways)
    if (v === BL.x) {
      [-1, 1].forEach(function (sd) {
        const c = v + sd * carC;
        [-BL.carW / 2 + 0.5, BL.carW / 2 - 0.5].forEach(function (d) { wl.push(stripMesh("wl", c + d, -W.RING, c + d, W.RING, 0.15, cityY(0.07))); });
        for (let t = -W.RING; t < W.RING; t += 10) { if (nearZ(t)) continue; wl.push(stripMesh("ld", c, t, c, t + 4, 0.14, cityY(0.07), 4)); }
      });
    } else {
      [-0.18, 0.18].forEach(function (d) { yl.push(stripMesh("yl", v + d, -W.RING, v + d, W.RING, 0.14, cityY(0.07))); });
      [-W.ROAD_W / 2 + 0.5, W.ROAD_W / 2 - 0.5].forEach(function (d) { wl.push(stripMesh("wl", v + d, -W.RING, v + d, W.RING, 0.15, cityY(0.07))); });
      [-4, 4].forEach(function (d) { for (let t = -W.RING; t < W.RING; t += 10) { if (nearZ(t)) continue; wl.push(stripMesh("ld", v + d, t, v + d, t + 4, 0.14, cityY(0.07), 4)); } });
    }
  });
  // dashed centre line on the country roads and highways
  W.roads.forEach(function (rd) {
    if (rd.kind === "city" || rd.kind === "rail" || rd.dirt || rd.track || rd.drive) return;
    for (let i = 0; i < rd.pts.length - 2; i += 3) {
      const a = rd.pts[i], b = rd.pts[i + 1];
      const ang = Math.atan2(b[0] - a[0], b[1] - a[1]);
      const m = BABYLON.MeshBuilder.CreateGround("dash", { width: 0.16, height: 3.2 }, scene);
      m.position.set(a[0], rd.h[i] + 0.16, a[1]); m.rotation.y = ang;
      (rd.highway || rd.lanes4 ? yl : wl).push(m);
      if (rd.lanes4) [-6, 6].forEach(function (o) {
        const d2 = BABYLON.MeshBuilder.CreateGround("dash", { width: 0.16, height: 3.2 }, scene);
        d2.position.set(a[0] + Math.cos(ang) * o, rd.h[i] + 0.16, a[1] - Math.sin(ang) * o); d2.rotation.y = ang; wl.push(d2);
      });
    }
  });
  const ylAll = BABYLON.Mesh.MergeMeshes(yl, true, true); ylAll.material = yellowMat; ylAll.freezeWorldMatrix();
  const wlAll = BABYLON.Mesh.MergeMeshes(wl, true, true); wlAll.material = whiteMat; wlAll.freezeWorldMatrix();
  const crossings = [];
  W.cityLines.forEach(function (x) {
    W.cityLines.forEach(function (z) {
      const c = BABYLON.MeshBuilder.CreateGround("x", { width: W.hxOf(x) * 2, height: W.ROAD_W }, scene);
      c.position.set(x, W.cityH(x, z) + 0.05, z);
      crossings.push(c);
    });
  });
  const crossAll = BABYLON.Mesh.MergeMeshes(crossings, true, true);
  crossAll.material = crossMat; crossAll.receiveShadows = true;

  // rural roads: ribbons following the terrain, split into pieces for culling
  const edgeByChunk = new Map();       // solid white edge lines, merged per chunk
  W.roads.forEach(function (rd) {
    if (rd.kind === "city" || rd.kind === "rail") return;
    const pts = rd.pts, hw = rd.w / 2, PIECE = 60;
    for (let start = 0; start < pts.length - 1; start += PIECE) {
      const end = Math.min(pts.length - 1, start + PIECE);
      if (!rd.dirt && rd.w >= 8) [-1, 1].forEach(function (sd) {
        const ep = [], ei = [], eo = hw - 0.45;
        for (let i = start; i <= end; i++) {
          const p = pts[i], q0 = pts[Math.max(0, i - 1)], q1 = pts[Math.min(pts.length - 1, i + 1)];
          let dx = q1[0] - q0[0], dz = q1[1] - q0[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
          const nx = dz, nz = -dx, h = rd.h[i] + 0.15, cx = p[0] + nx * eo * sd, cz = p[1] + nz * eo * sd;
          ep.push(cx - nx * 0.09, h, cz - nz * 0.09, cx + nx * 0.09, h, cz + nz * 0.09);
          if (i > start) { const k = (i - start) * 2; ei.push(k - 2, k - 1, k, k - 1, k + 1, k); }
        }
        const em = new BABYLON.Mesh("edge", scene), evd = new BABYLON.VertexData(); evd.positions = ep; evd.indices = ei;
        const en = []; BABYLON.VertexData.ComputeNormals(ep, ei, en); evd.normals = en; evd.applyToMesh(em);
        const mid = pts[Math.floor((start + end) / 2)], ch = chunkOf(mid[0], mid[1]);
        if (!edgeByChunk.has(ch)) edgeByChunk.set(ch, []); edgeByChunk.get(ch).push(em);
      });
      const pos = [], uv = [], idx = [];
      let dist = 0;
      for (let i = start; i <= end; i++) {
        const p = pts[i];
        const q0 = pts[Math.max(0, i - 1)], q1 = pts[Math.min(pts.length - 1, i + 1)];
        let dx = q1[0] - q0[0], dz = q1[1] - q0[1];
        const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        const nx = dz, nz = -dx;
        if (i > start) dist += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
        const h = rd.h[i] + 0.12;
        pos.push(p[0] - nx * hw, h, p[1] - nz * hw, p[0] + nx * hw, h, p[1] + nz * hw);
        uv.push(0, dist / 12, 1, dist / 12);
        if (i > start) { const k = (i - start) * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
      }
      const m = new BABYLON.Mesh("rural", scene);
      const vd = new BABYLON.VertexData();
      vd.positions = pos; vd.uvs = uv; vd.indices = idx;
      const nrm = []; BABYLON.VertexData.ComputeNormals(pos, idx, nrm); vd.normals = nrm;
      vd.applyToMesh(m);
      m.material = rd.offroad ? mudMat : rd.dirt ? dirtRoadMat : ruralRoadMat;
      m.receiveShadows = true;
      m.freezeWorldMatrix();
      const mid = pts[Math.floor((start + end) / 2)];
      chunkOf(mid[0], mid[1]).meshes.push(m);
    }
  });

  edgeByChunk.forEach(function (list, ch) { const m = BABYLON.Mesh.MergeMeshes(list, true, true); if (!m) return; m.material = whiteMat; m.freezeWorldMatrix(); ch.meshes.push(m); });

  // ---------- Sidewalks / blocks ----------
  await stage("Footpath...");
  const walkMat = pbr("walk", new BABYLON.Color3(1, 1, 1), 0.9);
  usePh(walkMat, "concrete_pavement_02", 1, 1);
  if (false) noiseTex("concrete", 256, [150, 147, 140], 20, function (ctx, s) {
    ctx.strokeStyle = "rgba(70,70,70,.45)"; ctx.lineWidth = 3; ctx.strokeRect(0, 0, s, s);
  });
  const lawnMat = pbr("lawn", new BABYLON.Color3(1, 1, 1), 1);
  usePh(lawnMat, "aerial_grass_rock", 1, 1);
  const blocks = [];
  const L = W.cityLines;
  for (let a = 0; a < L.length - 1; a++) {
    for (let b = 0; b < L.length - 1; b++) {
      const x0 = L[a] + W.hxOf(L[a]), x1 = L[a + 1] - W.hxOf(L[a + 1]);
      const z0 = L[b] + W.ROAD_W / 2, z1 = L[b + 1] - W.ROAD_W / 2;
      blocks.push(drapeRect("blk", (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, cityY(0.15), 4));
    }
  }
  const blockAll = BABYLON.Mesh.MergeMeshes(blocks, true, true);
  blockAll.material = walkMat; blockAll.receiveShadows = true;
  // concrete pads under buildings outside the city, and empty plots for sale
  const padMat = pbr("padMat", new BABYLON.Color3(0.92, 0.9, 0.86), 0.9);
  usePh(padMat, "concrete_pavement_02", 1, 1); padMat.zOffset = -2; padMat.albedoColor = new BABYLON.Color3(0.82, 0.8, 0.77);
  const padParts = [];
  (W.pads || []).forEach(function (q) { const m = drapeRect("pad", q.x, q.z, q.w, q.d, function (x, z) { return W.terrainH(x, z) + 0.1; }, 4); padParts.push(m); chunkOf(q.x, q.z).meshes.push(m); });
  if (padParts.length) padParts.forEach(function (m) { m.material = padMat; m.receiveShadows = true; m.freezeWorldMatrix(); });
  const plotMat = pbr("plotMat", new BABYLON.Color3(0.55, 0.45, 0.33), 1);
  usePh(plotMat, "coast_sand_01", 1, 1); plotMat.zOffset = -3;
  (W.plots || []).forEach(function (q) {
    const m = drapeRect("plot", q.x, q.z, q.w, q.d, cityY(0.17), 4); m.material = plotMat;
    // "for sale" board
    const bd = BABYLON.MeshBuilder.CreatePlane("sale", { width: 4, height: 2 }, scene);
    const t = new BABYLON.DynamicTexture("saleT", { width: 256, height: 128 }, scene);
    const c = t.getContext(); c.fillStyle = "#1a7a2a"; c.fillRect(0, 0, 256, 128); c.fillStyle = "#fff"; c.font = "bold 40px Arial"; c.textAlign = "center";
    c.fillText("PLOT", 128, 55); c.font = "bold 30px Arial"; c.fillText("FOR SALE", 128, 100); t.update();
    const bm = new BABYLON.StandardMaterial("saleM", scene); bm.diffuseTexture = t; bm.emissiveColor = new BABYLON.Color3(0.4, 0.4, 0.4); bm.backFaceCulling = false;
    bd.material = bm; bd.position.set(q.x, W.cityH(q.x, q.z) + 2.4, q.z - q.d / 2 + 1);
  });
  // port ground (concrete)
  const portMat = pbr("portMat", new BABYLON.Color3(1, 1, 1), 0.9);
  usePh(portMat, "concrete_pavement_02", 1, 1);
  if (false) noiseTex("portTex", 256, [120, 118, 112], 26, function (ctx, s) {
    ctx.strokeStyle = "rgba(40,40,40,.4)"; ctx.lineWidth = 2; ctx.strokeRect(0, 0, s, s);
  });
  const PW = W.PORT.x1 - W.PORT.x0, PD = W.PORT.z1 - W.PORT.z0;
  const portGround = BABYLON.MeshBuilder.CreateGround("port", { width: PW, height: PD }, scene);
  portGround.position.set((W.PORT.x0 + W.PORT.x1) / 2, 0.44, (W.PORT.z0 + W.PORT.z1) / 2);
  portMat.albedoTexture.uScale = PW / 5; portMat.albedoTexture.vScale = PD / 5;
  portMat.zOffset = -1;
  portGround.material = portMat; portGround.receiveShadows = true;
  // hilltop plaza
  const plazaMat = pbr("plazaMat", new BABYLON.Color3(1, 1, 1), 0.9);
  usePh(plazaMat, "concrete_pavement_02", 40, 40);
  plazaMat.zOffset = -1;
  const plaza = BABYLON.MeshBuilder.CreateDisc("plaza", { radius: W.HILLTOP.r * 0.75, tessellation: 48 }, scene);
  plaza.rotation.x = Math.PI / 2;
  plaza.position.set(W.HILLTOP.x, W.HILLTOP.h + 0.06, W.HILLTOP.z);
  plaza.material = plazaMat; plaza.receiveShadows = true;
  chunkOf(W.HILLTOP.x, W.HILLTOP.z).meshes.push(plaza);

  // ---------- Parking lots ----------
  const lotMat = pbr("lotMat", new BABYLON.Color3(1, 1, 1), 0.85);
  lotMat.albedoTexture = noiseTex("lotTex", 256, [62, 62, 64], 22, function (ctx, s) {
    ctx.fillStyle = "#e8e8e8";
    for (let i = 0; i < 4; i++) ctx.fillRect(i * 64, 0, 3, s * 0.45);
  });
  lotMat.zOffset = -3;
  const lotMeshes = W.lots.map(function (l) {
    const inCity = Math.abs(l.x) < 460 && Math.abs(l.z) < 460;
    return drapeRect("lot", l.x, l.z, l.w, l.d, inCity ? cityY(0.17) : function (x, z) { return W.terrainH(x, z) + 0.14; }, 10);
  });
  if (lotMeshes.length) {
    const lots = BABYLON.Mesh.MergeMeshes(lotMeshes, true, true);
    lots.material = lotMat; lots.receiveShadows = true;
    lotMat.albedoTexture.uScale = 1; lotMat.albedoTexture.vScale = 1;
  }

  const sigPoleMat = pbr("sigPole", new BABYLON.Color3(0.2, 0.21, 0.23), 0.4, 0.8);
  // ---------- Elevated train line ----------
  await stage("Train line...");
  const concreteMat = pbr("concreteMat", new BABYLON.Color3(0.62, 0.6, 0.57), 0.85);
  const stripeMat = pbr("stripeMat", new BABYLON.Color3(1, 1, 1), 0.6);
  stripeMat.albedoTexture = noiseTex("stripeTex", 128, [230, 180, 20], 6, function (ctx, s2) {
    ctx.fillStyle = "#151515"; for (let k = -4; k < 8; k++) { ctx.beginPath(); ctx.moveTo(k * 32, 0); ctx.lineTo(k * 32 + 16, 0); ctx.lineTo(k * 32 + 16 + s2, s2); ctx.lineTo(k * 32 + s2, s2); ctx.fill(); }
  });
  const rampMat = pbr("rampMat", new BABYLON.Color3(1, 1, 1), 0.7);
  rampMat.albedoTexture = noiseTex("rampTex", 256, [70, 72, 78], 18, function (ctx, s2) {
    ctx.fillStyle = "#e8b020"; ctx.fillRect(0, 0, s2 * 0.08, s2); ctx.fillRect(s2 * 0.92, 0, s2 * 0.08, s2);
    ctx.fillStyle = "rgba(255,255,255,0.5)"; for (let y = 0; y < s2; y += 32) ctx.fillRect(s2 * 0.2, y, s2 * 0.6, 4);
  });
  rampMat.backFaceCulling = false;
  usePh(concreteMat, "concrete_wall_008", 1, 1);
  const railMat = pbr("railMat", new BABYLON.Color3(0.5, 0.5, 0.52), 0.35, 0.9);
  const railPts = W.rail;
  const deckParts = [], railParts = [];
  for (let i = 0; i < railPts.length - 1; i++) {
    const a = railPts[i], b = railPts[i + 1];
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < 0.01) continue;
    const ang = Math.atan2(dx, dz);
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    const deck = BABYLON.MeshBuilder.CreateBox("deck", { width: 8, height: 1.2, depth: len + 0.3 }, scene);
    deck.position.set(mx, W.RAIL_H - 0.6, mz); deck.rotation.y = ang;
    deckParts.push(deck);
    [-0.75, 0.75].forEach(function (o) {
      const r = BABYLON.MeshBuilder.CreateBox("rail", { width: 0.12, height: 0.15, depth: len + 0.3 }, scene);
      r.position.set(mx + Math.cos(ang) * o, W.RAIL_H + 0.08, mz - Math.sin(ang) * o); r.rotation.y = ang;
      railParts.push(r);
    });
  }
  const deckMesh = BABYLON.Mesh.MergeMeshes(deckParts, true, true);
  deckMesh.material = concreteMat; deckMesh.receiveShadows = true; deckMesh.freezeWorldMatrix();
  const railMesh = BABYLON.Mesh.MergeMeshes(railParts, true, true);
  railMesh.material = railMat; railMesh.freezeWorldMatrix();
  const pillar = BABYLON.MeshBuilder.CreateCylinder("pillar", { height: W.RAIL_H - 1.2, diameter: 1.6, tessellation: 12 }, scene);
  pillar.material = concreteMat; pillar.isVisible = false;
  W.pillars.forEach(function (p, i) {
    const inst = pillar.createInstance("pil" + i);
    inst.position.set(p.x, (W.RAIL_H - 1.2) / 2, p.z);
    inst.freezeWorldMatrix();
  });
  // station: wide platform, roof and stairs
  (function () {
    const S = W.station;
    const plat = BABYLON.MeshBuilder.CreateBox("plat", { width: S.len, height: 1, depth: 18 }, scene);
    plat.position.set(S.x, W.RAIL_H - 0.5, S.z); plat.material = concreteMat;
    const roofMat = pbr("roofMat", new BABYLON.Color3(0.75, 0.78, 0.8), 0.3, 0.8);
    const roof = BABYLON.MeshBuilder.CreateBox("sroof", { width: S.len, height: 0.4, depth: 20 }, scene);
    roof.position.set(S.x, W.RAIL_H + 5, S.z); roof.material = roofMat;
    for (let k = -2; k <= 2; k++) {
      [-8, 8].forEach(function (o) {
        const c = BABYLON.MeshBuilder.CreateBox("scol", { width: 0.4, height: 5, depth: 0.4 }, scene);
        c.position.set(S.x + k * S.len / 5, W.RAIL_H + 2.5, S.z + o); c.material = roofMat;
      });
    }
    const stairs = BABYLON.MeshBuilder.CreateBox("stairs", { width: 4, height: 0.6, depth: 24 }, scene);
    stairs.position.set(S.x - S.len / 2 - 2, W.RAIL_H / 2, S.z - 14); stairs.rotation.x = -0.36; stairs.material = concreteMat;
    W.addCollider({ x: stairs.position.x, z: stairs.position.z, hw: 2.2, hd: 12, kind: "building" });
  })();
  // the train: 4 cars moving round the loop
  const railLen = [0];
  for (let i = 1; i < railPts.length; i++) railLen.push(railLen[i - 1] + Math.hypot(railPts[i][0] - railPts[i - 1][0], railPts[i][1] - railPts[i - 1][1]));
  const RAIL_TOTAL = railLen[railLen.length - 1];
  function railAt(s) {
    s = ((s % RAIL_TOTAL) + RAIL_TOTAL) % RAIL_TOTAL;
    let lo = 0, hi = railLen.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (railLen[mid] <= s) lo = mid; else hi = mid; }
    const a = railPts[lo], b = railPts[hi], t = (s - railLen[lo]) / Math.max(0.001, railLen[hi] - railLen[lo]);
    return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, ang: Math.atan2(b[0] - a[0], b[1] - a[1]) };
  }
  const trainMat = new BABYLON.PBRMaterial("trainMat", scene);
  trainMat.albedoTexture = noiseTex("trainTex", 256, [215, 218, 222], 6, function (ctx) {
    ctx.fillStyle = "#c0262b"; ctx.fillRect(0, 150, 256, 18);
    ctx.fillStyle = "#1d2732";
    for (let i = 0; i < 6; i++) ctx.fillRect(10 + i * 42, 70, 30, 60);
  });
  trainMat.metallic = 0.5; trainMat.roughness = 0.35;
  const trainCars = [];
  for (let i = 0; i < 4; i++) {
    const c = BABYLON.MeshBuilder.CreateBox("train" + i, { width: 3, height: 3.6, depth: 16 }, scene);
    c.material = trainMat;
    trainCars.push(c);
  }
  let trainS = 0;
  function updateTrain(dt) {
    trainS += dt * 16;
    trainCars.forEach(function (c, i) {
      const p = railAt(trainS - i * 17);
      c.position.set(p.x, W.RAIL_H + 2, p.z);
      c.rotation.y = p.ang;
    });
  }

  // ---------- Airport ----------
  await stage("Airport...");
  (function () {
    const R = W.runway;
    const rwMat = pbr("rwMat", new BABYLON.Color3(1, 1, 1), 0.85);
    rwMat.albedoTexture = noiseTex("rwTex", 512, [52, 52, 55], 20, function (ctx, s) {
      ctx.fillStyle = "#eeeeee";
      ctx.fillRect(s * 0.48, 0, s * 0.04, s * 0.5);                 // centre dashes
      ctx.fillRect(s * 0.03, 0, s * 0.015, s); ctx.fillRect(s * 0.955, 0, s * 0.015, s);
    });
    rwMat.albedoTexture.vScale = R.len / 60;
    rwMat.zOffset = -2;
    const rw = BABYLON.MeshBuilder.CreateGround("runway", { width: R.w, height: R.len }, scene);
    rw.position.set(R.x, 0.36, R.z); rw.material = rwMat; rw.receiveShadows = true;
    const AP = W.apron;
    const apron = BABYLON.MeshBuilder.CreateGround("apron", { width: AP.w, height: AP.d }, scene);
    apron.position.set(AP.x, 0.33, AP.z); apron.material = portMat; apron.receiveShadows = true;
    chunkOf(R.x, R.z).meshes.push(rw, apron);
    // second runway + a taxiway joining the two
    const R2 = W.runway2;
    if (R2) {
      const rw2M = pbr("rw2Mat", new BABYLON.Color3(1, 1, 1), 0.85); rw2M.zOffset = -2;
      rw2M.albedoTexture = noiseTex("rw2Tex", 512, [52, 52, 55], 20, function (ctx, s2) { ctx.fillStyle = "#eeeeee"; ctx.fillRect(s2 * 0.48, 0, s2 * 0.04, s2 * 0.5); ctx.fillRect(s2 * 0.03, 0, s2 * 0.015, s2); ctx.fillRect(s2 * 0.955, 0, s2 * 0.015, s2); });
      rw2M.albedoTexture.vScale = R2.len / 60;
      const r2 = BABYLON.MeshBuilder.CreateGround("runway2", { width: R2.w, height: R2.len }, scene);
      r2.position.set(R2.x, 0.36, R2.z); r2.material = rw2M; r2.receiveShadows = true;
      const tw = BABYLON.MeshBuilder.CreateGround("taxi2", { width: R2.x - R.x, height: 900 }, scene);
      tw.position.set((R.x + R2.x) / 2, 0.32, R2.z); tw.material = portMat; tw.receiveShadows = true;
      chunkOf(R2.x, R2.z).meshes.push(r2, tw);
    }
    // runway edge lights (white), threshold lights (green / red) and approach lights
    (function () {
      const wl = [], gl = [], rl = [];
      [R, R2].forEach(function (Q) {
        if (!Q) return;
        for (let z = Q.z - Q.len / 2; z <= Q.z + Q.len / 2; z += 30) [-1, 1].forEach(function (sd) { const b = BABYLON.MeshBuilder.CreateBox("rl", { width: 0.5, height: 0.35, depth: 0.5 }, scene); b.position.set(Q.x + sd * (Q.w / 2 + 1.5), 0.5, z); wl.push(b); });
        for (let x = -Q.w / 2; x <= Q.w / 2; x += 4) {
          const g = BABYLON.MeshBuilder.CreateBox("rlg", { width: 0.6, height: 0.35, depth: 0.6 }, scene); g.position.set(Q.x + x, 0.5, Q.z - Q.len / 2 - 1); gl.push(g);
          const r3 = BABYLON.MeshBuilder.CreateBox("rlr", { width: 0.6, height: 0.35, depth: 0.6 }, scene); r3.position.set(Q.x + x, 0.5, Q.z + Q.len / 2 + 1); rl.push(r3);
        }
      });
      const mk = function (list, c, n) { const m = BABYLON.Mesh.MergeMeshes(list, true, true); const mt = new BABYLON.StandardMaterial(n, scene); mt.emissiveColor = c; mt.disableLighting = true; m.material = mt; m.freezeWorldMatrix(); };
      mk(wl, new BABYLON.Color3(1, 0.95, 0.8), "rlW"); mk(gl, new BABYLON.Color3(0.2, 1, 0.3), "rlG"); mk(rl, new BABYLON.Color3(1, 0.15, 0.1), "rlR");
    })();
    const glassMat = pbr("glassMat", new BABYLON.Color3(0.25, 0.4, 0.5), 0.08, 0.9);
    // ----- terminal: walk-in glass hall with check-in islands, departures board, seating, shops and jet bridges -----
    W.terminals.forEach(function (T, ti) {
    const tx0 = T.x - T.w / 2, tx1 = T.x + T.w / 2, tz0 = T.z - T.d / 2, tz1 = T.z + T.d / 2, gy = W.groundH(T.x, T.z);
    const tGlass = pbr("tGlass", new BABYLON.Color3(0.55, 0.72, 0.8), 0.05, 0.6); tGlass.alpha = 0.32; tGlass.backFaceCulling = false;
    const tFrame = pbr("tFrame", new BABYLON.Color3(0.82, 0.84, 0.86), 0.3, 0.85);
    const tFloor = pbr("tFloor", new BABYLON.Color3(0.86, 0.85, 0.82), 0.18);
    tFloor.albedoTexture = noiseTex("tFloorT", 256, [222, 220, 214], 6, function (ctx, s2) { ctx.strokeStyle = "rgba(120,120,120,0.35)"; ctx.lineWidth = 2; for (let i = 0; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(i * s2 / 4, 0); ctx.lineTo(i * s2 / 4, s2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, i * s2 / 4); ctx.lineTo(s2, i * s2 / 4); ctx.stroke(); } });
    tFloor.albedoTexture.uScale = T.w / 8; tFloor.albedoTexture.vScale = T.d / 8; tFloor.albedoColor = new BABYLON.Color3(0.72, 0.71, 0.69); tFloor.roughness = 0.35;
    const tWhite = pbr("tWhite", new BABYLON.Color3(0.62, 0.64, 0.67), 0.5, 0.3);      // metal roof (was blinding white)
    const tDark = pbr("tDark", new BABYLON.Color3(0.12, 0.13, 0.15), 0.4, 0.3);
    const tBlue = pbr("tBlue", new BABYLON.Color3(0.1, 0.3, 0.6), 0.4); tBlue.emissiveColor = new BABYLON.Color3(0.03, 0.08, 0.16);
    const tWood = pbr("tWood", new BABYLON.Color3(0.55, 0.38, 0.22), 0.55);
    const lightM = new BABYLON.StandardMaterial("tLight", scene); lightM.emissiveColor = new BABYLON.Color3(1, 0.97, 0.9); lightM.disableLighting = true;
    const L = { glass: [], frame: [], white: [], dark: [], blue: [], wood: [], light: [] };
    const box = function (list, w, h, d, x, y, z) { const b = BABYLON.MeshBuilder.CreateBox("tb", { width: w, height: h, depth: d }, scene); b.position.set(x, gy + y, z); L[list].push(b); return b; };
    const floor = BABYLON.MeshBuilder.CreateGround("tFloorM", { width: T.w, height: T.d }, scene); floor.position.set(T.x, gy + 0.06, T.z); floor.material = tFloor; floor.receiveShadows = true;
    // long glass walls with door gaps (doors match the colliders in world.js)
    [[tx0, T.doorsW], [tx1, T.doorsE]].forEach(function (s2) {
      let z = tz0; const seg = function (za, zb) { if (zb - za < 0.5) return; box("glass", 0.3, T.h, zb - za, s2[0], T.h / 2, (za + zb) / 2); };
      s2[1].forEach(function (d) { seg(z, d[0]); box("glass", 0.3, T.h - 5, d[1] - d[0], s2[0], 5 + (T.h - 5) / 2, (d[0] + d[1]) / 2); box("frame", 0.6, 0.4, d[1] - d[0] + 1, s2[0], 5, (d[0] + d[1]) / 2); z = d[1]; }); seg(z, tz1);
      for (let zz = tz0; zz <= tz1 + 0.1; zz += 6) box("frame", 0.5, T.h, 0.35, s2[0], T.h / 2, zz);
      for (let yy = 5; yy < T.h; yy += 5.5) box("frame", 0.45, 0.25, T.d, s2[0], yy, T.z);
    });
    [tz0, tz1].forEach(function (zz) { box("glass", T.w, T.h, 0.3, T.x, T.h / 2, zz); for (let xx = tx0; xx <= tx1 + 0.1; xx += 7) box("frame", 0.35, T.h, 0.5, xx, T.h / 2, zz); });
    // roof with overhang, a skylight strip and ceiling light panels
    box("white", T.w + 16, 1.4, T.d + 16, T.x, T.h + 0.7, T.z);
    box("light", 6, 0.3, T.d - 20, T.x, T.h + 1.45, T.z);
    for (let zz = tz0 + 12; zz < tz1; zz += 18) for (let xx = tx0 + 10; xx < tx1 - 5; xx += 16) box("light", 5, 0.12, 2.2, xx, T.h - 0.1, zz);
    // columns
    for (let zz = tz0 + 30; zz < tz1 - 10; zz += 30) [T.x - 18, T.x + 18].forEach(function (xx) { const c = BABYLON.MeshBuilder.CreateCylinder("tcol", { height: T.h, diameter: 1.4, tessellation: 12 }, scene); c.position.set(xx, gy + T.h / 2, zz); L.frame.push(c); W.addCollider({ x: xx, z: zz, r: 0.8, kind: "pillar" }); });
    // check-in islands (west half): desks, baggage belt, backlit airline panel
    for (let k = 0; k < 4; k++) {
      const cz = tz0 + 40 + k * 70, cx = T.x - 8;
      box("white", 3, 1.15, 34, cx, 0.6, cz); box("dark", 1.4, 0.5, 34, cx + 2.4, 0.3, cz); box("blue", 1.2, 4, 34, cx - 0.9, 3.2, cz); box("light", 0.1, 1.2, 30, cx - 1.55, 3.6, cz);
      W.addCollider({ x: cx, z: cz, hw: 2.2, hd: 17, kind: "building" });
    }
    // security gates
    for (let k = 0; k < 6; k++) { const zz = T.z - 25 + k * 10; box("frame", 0.4, 2.6, 0.4, T.x + 8, 1.3, zz - 1.3); box("frame", 0.4, 2.6, 0.4, T.x + 8, 1.3, zz + 1.3); box("frame", 0.6, 0.4, 3, T.x + 8, 2.7, zz); box("dark", 1.2, 0.9, 2, T.x + 10.5, 0.45, zz + 4); }
    // gate seating (east half): rows of chairs
    [T.z - 112, T.z, T.z + 112].forEach(function (gz) {
      for (let r = 0; r < 4; r++) for (let c = 0; c < 10; c++) {
        const sx = T.x + 16 + r * 4, sz = gz - 15 + c * 3.2;
        box("dark", 0.9, 0.45, 2.6, sx, 0.5, sz); box("dark", 0.15, 0.8, 2.6, sx + 0.45, 1.1, sz);
      }
      W.addCollider({ x: T.x + 22, z: gz, hw: 7, hd: 16, kind: "building" });
      box("blue", 0.2, 2.2, 6, tx1 - 2, 4, gz - 12);
    });
    // shops along the north and south ends
    const shopNames = ["CAFE", "DUTY FREE", "BOOKS", "FOOD COURT"];
    shopNames.forEach(function (n, i) {
      const sz = i < 2 ? tz0 + 8 : tz1 - 8, sx = T.x + (i % 2 ? 15 : -15);
      box("wood", 22, 4, 12, sx, 2, sz); box("white", 23, 0.4, 13, sx, 4.2, sz);
      W.addCollider({ x: sx, z: sz, hw: 11, hd: 6, kind: "building" });
      const st = new BABYLON.DynamicTexture("shopT" + i, { width: 512, height: 96 }, scene, true), sc = st.getContext();
      sc.fillStyle = "#111"; sc.fillRect(0, 0, 512, 96); sc.fillStyle = "#ffd54f"; sc.font = "bold 52px Arial"; sc.textAlign = "center"; sc.textBaseline = "middle"; sc.fillText(n, 256, 50); st.update();
      const sm2 = new BABYLON.StandardMaterial("shopM" + i, scene); sm2.diffuseTexture = st; sm2.emissiveTexture = st; sm2.specularColor = new BABYLON.Color3(0, 0, 0);
      const sp = BABYLON.MeshBuilder.CreatePlane("shopS", { width: 10, height: 1.9 }, scene); sp.material = sm2; sp.position.set(sx, gy + 5.4, sz + (i < 2 ? 6.6 : -6.6)); sp.rotation.y = i < 2 ? Math.PI : 0;
    });
    // departures board (hangs over the hall, readable from both sides)
    const fb = new BABYLON.DynamicTexture("flightBoard", { width: 1024, height: 512 }, scene, true), fc = fb.getContext();
    fc.fillStyle = "#06121f"; fc.fillRect(0, 0, 1024, 512); fc.fillStyle = "#ffd54f"; fc.font = "bold 54px Arial"; fc.fillText("DEPARTURES", 30, 66);
    fc.font = "bold 34px Courier New";
    [["WC101", "MUMBAI", "10:40", "GATE 1", "ON TIME"], ["WC214", "DUBAI", "11:15", "GATE 2", "BOARDING"], ["WC330", "LONDON", "12:05", "GATE 3", "ON TIME"], ["WC412", "TOKYO", "13:30", "GATE 1", "DELAYED"], ["WC518", "NEW YORK", "14:50", "GATE 2", "ON TIME"], ["WC620", "SINGAPORE", "16:20", "GATE 3", "ON TIME"]].forEach(function (f, i) {
      const y2 = 140 + i * 60; fc.fillStyle = "#ffffff"; fc.fillText(f[0], 30, y2); fc.fillText(f[1], 190, y2); fc.fillText(f[2], 480, y2); fc.fillText(f[3], 620, y2);
      fc.fillStyle = f[4] === "DELAYED" ? "#ff5252" : f[4] === "BOARDING" ? "#69f0ae" : "#80d8ff"; fc.fillText(f[4], 820, y2);
    });
    fb.update();
    const fbm = new BABYLON.StandardMaterial("flightBoardM", scene); fbm.diffuseTexture = fb; fbm.emissiveTexture = fb; fbm.specularColor = new BABYLON.Color3(0, 0, 0);
    [T.z - 60, T.z + 60].forEach(function (bz) {
      [-1, 1].forEach(function (sd) { const bp = BABYLON.MeshBuilder.CreatePlane("fboard", { width: 16, height: 8 }, scene); bp.material = fbm; bp.position.set(T.x + sd * 0.36, gy + 11, bz); bp.rotation.y = sd > 0 ? -Math.PI / 2 : Math.PI / 2; });
      box("dark", 0.6, 8.6, 16.6, T.x, 11, bz);
    });
    // big sign on the kerb side
    const ts = new BABYLON.DynamicTexture("termSign", { width: 2048, height: 160 }, scene, true), tc = ts.getContext();
    tc.fillStyle = "#0d3b66"; tc.fillRect(0, 0, 2048, 160); tc.fillStyle = "#fff"; tc.font = "bold 92px Arial"; tc.textAlign = "center"; tc.textBaseline = "middle"; tc.fillText("WOLF CITY AIRPORT - " + T.name, 1024, 84); ts.update();
    const tsm = new BABYLON.StandardMaterial("termSignM", scene); tsm.diffuseTexture = ts; tsm.emissiveTexture = ts; tsm.specularColor = new BABYLON.Color3(0, 0, 0);
    const tsp = BABYLON.MeshBuilder.CreatePlane("termSignP", { width: 110, height: 8.6 }, scene); tsp.material = tsm; tsp.position.set(tx0 - 8.4, gy + T.h + 4.2, T.z); tsp.rotation.y = Math.PI / 2;
    box("dark", 0.5, 9.2, 111, tx0 - 8, T.h + 4.2, T.z);
    // kerb canopy over the entrance doors
    box("white", 10, 0.6, T.d - 40, tx0 - 5, 6, T.z);
    for (let zz = tz0 + 25; zz < tz1 - 20; zz += 25) box("frame", 0.5, 6, 0.5, tx0 - 9, 3, zz);
    // jet bridges from the gate doors out to the apron
    T.doorsE.forEach(function (d) { const zz = (d[0] + d[1]) / 2; box("frame", 34, 4, 4.2, tx1 + 17, 6.5, zz); box("dark", 1.2, 6, 1.2, tx1 + 30, 3, zz); box("glass", 34, 1.2, 4.3, tx1 + 17, 7.2, zz); });
    const matOf = { glass: tGlass, frame: tFrame, white: tWhite, dark: tDark, blue: tBlue, wood: tWood, light: lightM };
    Object.keys(L).forEach(function (k) { if (!L[k].length) return; const m = BABYLON.Mesh.MergeMeshes(L[k], true, true, undefined, false, false); m.name = "term_" + k; m.material = matOf[k]; m.receiveShadows = k !== "light" && k !== "glass"; m.freezeWorldMatrix(); chunkOf(T.x, T.z).meshes.push(m); });
    });
    const T = W.terminal, tz1 = T.z + T.d / 2;
    // control tower north of the terminal
    const tower = BABYLON.MeshBuilder.CreateCylinder("ctower", { height: 44, diameter: 6, tessellation: 20 }, scene);
    tower.position.set(T.x, 22.3, tz1 + 45); tower.material = concreteMat;
    const cab = BABYLON.MeshBuilder.CreateCylinder("cab", { height: 6, diameterTop: 15, diameterBottom: 11, tessellation: 20 }, scene);
    cab.position.set(T.x, 47, tz1 + 45); cab.material = glassMat;
    const cabRoof = BABYLON.MeshBuilder.CreateCylinder("cabRoof", { height: 1, diameter: 16, tessellation: 20 }, scene); cabRoof.position.set(T.x, 50.5, tz1 + 45); cabRoof.material = concreteMat;
    W.addCollider({ x: tower.position.x, z: tower.position.z, r: 3.1, kind: "building" });
    // heliport pads
    const hT = new BABYLON.DynamicTexture("helipadT", { width: 256, height: 256 }, scene, true), hc = hT.getContext();
    hc.fillStyle = "#333"; hc.fillRect(0, 0, 256, 256); hc.strokeStyle = "#fff"; hc.lineWidth = 12; hc.beginPath(); hc.arc(128, 128, 110, 0, 6.29); hc.stroke();
    hc.fillStyle = "#ffd54f"; hc.font = "bold 150px Arial"; hc.textAlign = "center"; hc.textBaseline = "middle"; hc.fillText("H", 128, 136); hT.update();
    const hM = pbr("helipadM", new BABYLON.Color3(1, 1, 1), 0.8); hM.albedoTexture = hT; hM.zOffset = -3;
    [1640, 1690, 1740].forEach(function (hx) { const d = BABYLON.MeshBuilder.CreateDisc("helipad", { radius: 11, tessellation: 32 }, scene); d.rotation.x = Math.PI / 2; d.position.set(hx, W.groundH(hx, -720) + 0.4, -720); d.material = hM; d.receiveShadows = true; });
    const hangMat = pbr("hangMat", new BABYLON.Color3(0.55, 0.57, 0.6), 0.5, 0.6);
    usePh(hangMat, "corrugated_iron", 8, 4); hangMat.metallic = 0.7;
    // hangars: the real hangar model is placed later (see the airport props)
  })();

  // ---------- Government centre: Government HQ (dome), City Hall, Police HQ, Courthouse, Treasury ----------
  (function () {
    if (!W.civic) return;
    const L = { wall: [], white: [], dark: [], gold: [], blue: [], roof: [] };
    W.civic.forEach(function (c) {
      // local frame: lx along the front, lz towards the front (face 0 = +z, 1 = +x, 2 = -z, 3 = -x)
      const P2 = function (lx, lz) { return [[c.x + lx, c.z + lz], [c.x + lz, c.z - lx], [c.x - lx, c.z - lz], [c.x - lz, c.z + lx]][c.face]; };
      const along = c.face % 2 ? c.d : c.w, deep = c.face % 2 ? c.w : c.d;
      const bx = function (k, lx, lz, w, h, d, y) { const q = P2(lx, lz); const b = BABYLON.MeshBuilder.CreateBox("cv", { width: c.face % 2 ? d : w, height: h, depth: c.face % 2 ? w : d }, scene); b.position.set(q[0], c.y + y, q[1]); L[k].push(b); return b; };
      bx("white", 0, 0, along + 6, 1.2, deep + 6, 0.6);                                   // podium
      bx("wall", 0, -3, along, c.h, deep - 6, 1.2 + c.h / 2);                             // main block
      bx("roof", 0, -3, along + 1.5, 0.9, deep - 4.5, 1.2 + c.h + 0.45);
      const n = Math.max(6, Math.floor(along / 7));
      for (let k = 0; k < n; k++) bx("white", -along / 2 + 4 + k * (along - 8) / (n - 1), deep / 2 - 1.5, 1.3, c.h - 1, 1.3, 1.2 + (c.h - 1) / 2);   // colonnade
      bx("white", 0, deep / 2 - 1.5, along - 2, 1.4, 2.6, 1.2 + c.h - 0.3);                // entablature
      for (let k = 0; k < 4; k++) bx("white", 0, deep / 2 + 1.5 + k * 1.2, along * 0.45, 0.3 * (4 - k), 1.2, 0.15 * (4 - k));   // steps
      for (let r = 0; r < 2; r++) for (let k = 0; k < n - 1; k++) {                         // windows on the sides and back
        bx("dark", -along / 2 + 6 + k * (along - 12) / Math.max(1, n - 2), -deep / 2 + 2.9, 2.2, 2.6, 0.2, 4 + r * (c.h / 2));
      }
      if (c.dome) {
        const q = P2(0, -3);
        const drum = BABYLON.MeshBuilder.CreateCylinder("cvDrum", { diameter: 22, height: 5, tessellation: 32 }, scene); drum.position.set(q[0], c.y + 1.2 + c.h + 3.4, q[1]); L.white.push(drum);
        const dome = BABYLON.MeshBuilder.CreateSphere("cvDome", { diameter: 21, slice: 0.5, segments: 20 }, scene); dome.position.set(q[0], c.y + 1.2 + c.h + 5.8, q[1]); L.gold.push(dome);
        const pole = BABYLON.MeshBuilder.CreateCylinder("cvPole", { diameter: 0.4, height: 9, tessellation: 8 }, scene); pole.position.set(q[0], c.y + c.h + 21, q[1]); L.white.push(pole);
      } else if (!c.police) {
        // pediment over the columns
        const q = P2(0, deep / 2 - 1.5);
        const ped = BABYLON.MeshBuilder.CreateCylinder("cvPed", { diameter: 7, height: along - 2, tessellation: 3 }, scene);
        ped.rotation.z = Math.PI / 2; ped.rotation.y = c.face % 2 ? Math.PI / 2 : 0; ped.scaling.set(1, 1, 0.5); ped.position.set(q[0], c.y + 1.2 + c.h + 1.2, q[1]); L.roof.push(ped);
      } else {
        bx("blue", 0, deep / 2 - 1.4, along - 2, 1.6, 2.8, 1.2 + c.h + 1.4);                // police blue band
      }
      // name plate over the entrance
      const t = new BABYLON.DynamicTexture("cvSign" + c.id, { width: 1024, height: 128 }, scene, true), cx = t.getContext();
      cx.fillStyle = c.police ? "#0d2b6b" : "#3b3123"; cx.fillRect(0, 0, 1024, 128); cx.fillStyle = c.police ? "#ffffff" : "#f3d98b"; cx.font = "bold 76px Georgia"; cx.textAlign = "center"; cx.textBaseline = "middle"; cx.fillText(c.name, 512, 68); t.update();
      const m = new BABYLON.StandardMaterial("cvSignM" + c.id, scene); m.diffuseTexture = t; m.emissiveTexture = t; m.specularColor = new BABYLON.Color3(0, 0, 0);
      const q = P2(0, deep / 2 + 0.2), pl = BABYLON.MeshBuilder.CreatePlane("cvSignP", { width: Math.min(along - 6, 30), height: Math.min(along - 6, 30) / 8 }, scene);
      pl.material = m; pl.position.set(q[0], c.y + 1.2 + c.h - 0.3, q[1]); pl.rotation.y = [Math.PI, -Math.PI / 2, 0, Math.PI / 2][c.face];
      c.front = P2(0, deep / 2 + 9);
    });
    const cols = { wall: null, white: pbr("cvWhite", new BABYLON.Color3(0.95, 0.94, 0.9), 0.6), dark: pbr("cvWin", new BABYLON.Color3(0.12, 0.17, 0.22), 0.15, 0.6), gold: pbr("cvGold", new BABYLON.Color3(0.86, 0.68, 0.25), 0.35, 0.8), blue: pbr("cvBlue", new BABYLON.Color3(0.1, 0.25, 0.65), 0.4), roof: pbr("cvRoof", new BABYLON.Color3(0.82, 0.78, 0.68), 0.7) };
    cols.wall = pbr("cvWall", new BABYLON.Color3(0.84, 0.74, 0.6), 0.7); usePh(cols.wall, "beige_wall_001", 6, 2); cols.white.albedoColor = new BABYLON.Color3(0.9, 0.84, 0.72); cols.roof.albedoColor = new BABYLON.Color3(0.35, 0.33, 0.32);
    Object.keys(L).forEach(function (k) { if (!L[k].length) return; const mm = BABYLON.Mesh.MergeMeshes(L[k], true, true); mm.name = "civic_" + k; mm.material = cols[k]; mm.receiveShadows = true; mm.freezeWorldMatrix(); });
    // police cars and officers at the Police HQ, staff at the courthouse and city hall
    setTimeout(function () {
      const put = function (k, x, z, h) { libSpawn(k).then(function (o) { o.node.position.set(x, W.cityH(x, z) + 0.15, z); o.node.rotation.y = h; }).catch(function () {}); };
      W.civic.forEach(function (c) {
        const f = c.front; if (!f) return;
        const side = c.face % 2 ? [0, 1] : [1, 0];
        if (c.police) { ["charger", "tahoe", "cvPolice", "mustangpd"].forEach(function (k, i) { put(k, f[0] + side[0] * (i - 1.5) * 7, f[1] + side[1] * (i - 1.5) * 7, (c.face + 2) * Math.PI / 2 + Math.PI / 2); }); put("pCop", f[0] + 3, f[1] - 3, 0); put("pCopF", f[0] - 3, f[1] - 3, 0); }
        else { put(c.id === "court" ? "pExec1" : "pExec2", f[0] + side[0] * 4, f[1] + side[1] * 4, (c.face) * Math.PI / 2); put("pDress", f[0] - side[0] * 5, f[1] - side[1] * 5, (c.face) * Math.PI / 2); }
      });
    }, 7000);
  })();

  // ---------- Wolf Central Bank: deck with the bank on top, cash-van garage underneath ----------
  (function () {
    const B = W.bankHQ; if (!B) return;
    const L = { con: [], dark: [], glass: [], light: [], yel: [], money: [] };
    const box = function (k, w, h, d, x, y, z) { const b = BABYLON.MeshBuilder.CreateBox("bk", { width: w, height: h, depth: d }, scene); b.position.set(x, y, z); L[k].push(b); return b; };
    const y0 = B.y0, H = B.H;
    // deck slab (roof of the garage, floor of the bank plaza)
    box("con", B.w + 2, 0.8, B.d + 2, B.x, B.top - 0.4, B.z);
    // outer walls of the garage with the door on the west side, a dark band of slits for air
    const d0 = B.door.z - B.door.w / 2, d1 = B.door.z + B.door.w / 2;
    box("con", B.w, H - 0.8, 0.6, B.x, y0 + (H - 0.8) / 2, B.z0); box("con", B.w, H - 0.8, 0.6, B.x, y0 + (H - 0.8) / 2, B.z1);
    box("con", 0.6, H - 0.8, B.d, B.x1, y0 + (H - 0.8) / 2, B.z);
    box("con", 0.6, H - 0.8, d0 - B.z0, B.x0, y0 + (H - 0.8) / 2, (B.z0 + d0) / 2); box("con", 0.6, H - 0.8, B.z1 - d1, B.x0, y0 + (H - 0.8) / 2, (d1 + B.z1) / 2);
    box("con", 0.6, 2.2, B.door.w, B.x0, y0 + H - 1.9, B.door.z);                        // lintel over the door
    box("yel", 0.7, 0.4, B.door.w, B.x0 - 0.05, y0 + H - 3.1, B.door.z);                 // yellow height bar
    // glass railing around the deck
    [[B.x, B.z0, B.w, 0.12], [B.x, B.z1, B.w, 0.12], [B.x0, B.z, 0.12, B.d], [B.x1, B.z, 0.12, B.d]].forEach(function (r) { box("glass", r[2], 1.1, r[3], r[0], B.top + 0.55, r[1]); });
    // garage inside: floor, pillars, lights, lane markings, cash cage, money pallets
    const fl = BABYLON.MeshBuilder.CreateGround("bkFloor", { width: B.w - 1, height: B.d - 1 }, scene); fl.position.set(B.x, y0 + 0.03, B.z);
    fl.material = pbr("bkFloorM", new BABYLON.Color3(0.3, 0.31, 0.32), 0.7);
    B.pillars.forEach(function (p) { box("con", 1.1, H - 0.8, 1.1, p[0], y0 + (H - 0.8) / 2, p[1]); box("yel", 1.15, 0.8, 1.15, p[0], y0 + 0.4, p[1]); });
    for (let i = 0; i < 5; i++) for (let k = 0; k < 3; k++) box("light", 3, 0.1, 0.5, B.x0 + 10 + i * 14, y0 + H - 0.86, B.z0 + 10 + k * 16);
    for (let i = 0; i < 9; i++) box("yel", 0.15, 0.02, 5, B.x0 + 8 + i * 7, y0 + 0.06, B.z1 - 6);
    box("dark", 14, 3, 0.15, B.x0 + 38, y0 + 1.5, B.z0 + 22);                            // cash cage wall
    B.pallets.forEach(function (p) { box("dark", 1.3, 0.2, 1.3, p[0], y0 + 0.1, p[1]); for (let k = 0; k < 6; k++) box("money", 0.5, 0.4, 0.5, p[0] - 0.3 + (k % 2) * 0.6, y0 + 0.4 + Math.floor(k / 2) * 0.42, p[1]); });
    const mats = { con: concreteMat, dark: pbr("bkDark", new BABYLON.Color3(0.1, 0.11, 0.12), 0.5, 0.3), glass: pbr("bkGlass", new BABYLON.Color3(0.5, 0.7, 0.8), 0.05, 0.5), yel: pbr("bkYel", new BABYLON.Color3(0.95, 0.75, 0.1), 0.6) };
    mats.glass.alpha = 0.4;
    mats.light = new BABYLON.StandardMaterial("bkLight", scene); mats.light.emissiveColor = new BABYLON.Color3(1, 0.97, 0.85); mats.light.disableLighting = true;
    mats.money = new BABYLON.PBRMaterial("bkMoney", scene);
    mats.money.albedoTexture = noiseTex("bkMoneyT", 64, [70, 125, 60], 18, function (ctx) { ctx.fillStyle = "#e8f0d0"; ctx.fillRect(0, 26, 64, 12); ctx.fillStyle = "#2e5a26"; ctx.font = "bold 16px Arial"; ctx.fillText("$", 26, 38); }); mats.money.roughness = 0.8;
    Object.keys(L).forEach(function (k) { if (!L[k].length) return; const m = BABYLON.Mesh.MergeMeshes(L[k], true, true); m.name = "bank_" + k; m.material = mats[k]; m.receiveShadows = k !== "light"; m.freezeWorldMatrix(); chunkOf(B.x, B.z).meshes.push(m); });
    // signs: one over the garage door, one on the deck facing the expressway
    const sign = function (text, sub, w, x, y, z, ry, col) {
      const t = new BABYLON.DynamicTexture("bkSign" + text, { width: 1024, height: 160 }, scene, true), c = t.getContext();
      c.fillStyle = col; c.fillRect(0, 0, 1024, 160); c.fillStyle = "#ffd54f"; c.font = "bold 70px Arial"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(text, 512, sub ? 60 : 82);
      if (sub) { c.fillStyle = "#fff"; c.font = "bold 36px Arial"; c.fillText(sub, 512, 128); } t.update();
      const m = new BABYLON.StandardMaterial("bkSignM" + text, scene); m.diffuseTexture = t; m.emissiveTexture = t; m.specularColor = new BABYLON.Color3(0, 0, 0);
      const pl = BABYLON.MeshBuilder.CreatePlane("bkSignP", { width: w, height: w * 0.156 }, scene); pl.material = m; pl.position.set(x, y, z); pl.rotation.y = ry;
    };
    sign("BANK PARKING", "CASH VANS ONLY - SECURITY", 12, B.x0 - 0.4, y0 + H - 0.5, B.door.z, Math.PI / 2, "#0d2b4a");
    sign("WOLF CENTRAL BANK", null, 30, B.x, B.top + 9, B.z0 - 0.5, 0, "#0d2b4a");
    // armoured cash vans with guards and staff loading money
    setTimeout(function () {
      const put = function (k, x, z, h, y) { return libSpawn(k).then(function (o) { o.node.position.set(x, y, z); o.node.rotation.y = h; return o; }).catch(function () {}); };
      B.vans.forEach(function (v) { put("md84b", v[0], v[1], v[2], y0); });
      put("pCop", B.x0 + 30, B.z0 + 15, Math.PI, y0); put("pExec1", B.x0 + 33, B.z0 + 20, -2.5, y0); put("pCop", B.x0 + 46, B.z0 + 15, Math.PI, y0);
      put("pExec2", B.x0 + 20, B.z0 + 26, 1.2, B.top); put("pDress", B.x + 4, B.z0 + 6, 0, B.top); put("pCop", B.x - 4, B.z0 + 3, 0, B.top);
    }, 5500);
  })();

  // ---------- Wolf Air Force Base (south-west): five runways, taxiway, apron, hangars, tower, fence ----------
  (function () {
    const AB = W.AIRBASE; if (!AB || !AB.runways) return;
    const y = AB.h;
    const B = function (w, h, d, x, yy, z, list, ry) { const b = BABYLON.MeshBuilder.CreateBox("afb", { width: w, height: h, depth: d }, scene); b.position.set(x, yy, z); if (ry) b.rotation.y = ry; list.push(b); return b; };
    const merge = function (list, mat, name) { if (!list.length) return null; const m = BABYLON.Mesh.MergeMeshes(list, true, true); m.name = name; m.material = mat; m.receiveShadows = true; m.freezeWorldMatrix(); chunkAt(m).meshes.push(m); return m; };
    const gnd = function (name, x0, x1, z0, z1, yy, mat) { const g = BABYLON.MeshBuilder.CreateGround(name, { width: x1 - x0, height: z1 - z0 }, scene); g.position.set((x0 + x1) / 2, yy, (z0 + z1) / 2); g.material = mat; g.receiveShadows = true; g.freezeWorldMatrix(); chunkOf(g.position.x, g.position.z).meshes.push(g); return g; };
    // runway texture: dark asphalt with a dashed centre line and edge lines; runs along x
    const rwM = pbr("afbRw", new BABYLON.Color3(1, 1, 1), 0.85);
    rwM.albedoTexture = noiseTex("afbRwTex", 512, [46, 47, 50], 16, function (ctx, s2) {
      ctx.fillStyle = "#eeeeee"; ctx.fillRect(0, s2 * 0.485, s2 * 0.5, s2 * 0.03);
      ctx.fillRect(0, s2 * 0.03, s2, s2 * 0.015); ctx.fillRect(0, s2 * 0.955, s2, s2 * 0.015);
    });
    rwM.albedoTexture.uScale = 830 / 60; rwM.zOffset = -2;
    AB.runways.forEach(function (R, i) { gnd("afbRunway" + i, R.x0, R.x1, R.z - R.w / 2, R.z + R.w / 2, y + 0.07, rwM); });
    // taxiway, links to every runway at both ends, apron in front of the hangars, gate road
    const T = AB.taxi;
    gnd("afbTaxi", T.x0, T.x1, T.z - T.w / 2, T.z + T.w / 2, y + 0.06, portMat);
    gnd("afbLinkW", -2045, -2020, -2010, T.z, y + 0.055, portMat);
    gnd("afbLinkE", -1200, -1175, -2010, T.z, y + 0.055, portMat);
    gnd("afbLinkM", -1612, -1588, -2010, T.z, y + 0.055, portMat);
    gnd("afbApron", -2040, -1170, T.z + T.w / 2, -1528, y + 0.05, portMat);
    gnd("afbGateRd", -1608, -1592, -1530, AB.z1 + 2, y + 0.05, portMat);
    // white marks: threshold bars, runway numbers boards, yellow taxi line
    const wm = [], ym = [];
    AB.runways.forEach(function (R) {
      [R.x0 + 14, R.x1 - 14].forEach(function (xx) { for (let k = 0; k < 8; k++) B(10, 0.05, 1.8, xx, y + 0.1, R.z - R.w / 2 + 4 + k * 4.6, wm); });
      for (let xx = R.x0 + 120; xx < R.x1 - 100; xx += 150) { B(22, 0.05, 2.2, xx, y + 0.1, R.z - 7, wm); B(22, 0.05, 2.2, xx, y + 0.1, R.z + 7, wm); }
    });
    B(T.x1 - T.x0, 0.05, 0.5, (T.x0 + T.x1) / 2, y + 0.09, T.z, ym);
    merge(wm, pbr("afbWhite", new BABYLON.Color3(0.92, 0.92, 0.9), 0.6), "afbMarks");
    merge(ym, pbr("afbYel", new BABYLON.Color3(0.9, 0.7, 0.1), 0.6), "afbTaxiLine");
    // runway numbers painted at the west end of each runway
    AB.runways.forEach(function (R) {
      const dt = new BABYLON.DynamicTexture("afbNum" + R.num, { width: 256, height: 128 }, scene, true);
      const c = dt.getContext(); c.clearRect(0, 0, 256, 128); c.fillStyle = "#eeeeee"; c.font = "bold 110px Arial"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("0" + R.num + (R.num % 2 ? "L" : "R"), 128, 66); dt.hasAlpha = true; dt.update();
      const m = new BABYLON.StandardMaterial("afbNumM" + R.num, scene); m.diffuseTexture = dt; m.useAlphaFromDiffuseTexture = true; m.specularColor = BABYLON.Color3.Black(); m.zOffset = -3;
      const p = BABYLON.MeshBuilder.CreateGround("afbNumP" + R.num, { width: 24, height: 12 }, scene);
      p.position.set(R.x0 + 42, y + 0.12, R.z); p.rotation.y = -Math.PI / 2; p.material = m; chunkOf(p.position.x, p.position.z).meshes.push(p);
    });
    // edge lights along every runway (one thin-instance mesh)
    const lamp = BABYLON.MeshBuilder.CreateBox("afbLamp", { width: 0.5, height: 0.4, depth: 0.5 }, scene);
    const lm = new BABYLON.StandardMaterial("afbLampM", scene); lm.emissiveColor = new BABYLON.Color3(1, 0.95, 0.75); lm.disableLighting = true; lamp.material = lm;
    const mats = [];
    AB.runways.forEach(function (R) { for (let xx = R.x0 + 5; xx <= R.x1; xx += 50) [-1, 1].forEach(function (sd) { mats.push(BABYLON.Matrix.Translation(xx, y + 0.2, R.z + sd * (R.w / 2 + 1))); }); });
    const buf = new Float32Array(mats.length * 16); mats.forEach(function (m, i) { m.copyToArray(buf, i * 16); });
    lamp.thinInstanceSetBuffer("matrix", buf, 16, true); lamp.alwaysSelectAsActiveMesh = true; lamp.freezeWorldMatrix();
    chunkOf(-1600, -1820).meshes.push(lamp);
    // control tower: concrete shaft, glass cab, roof
    const TW = AB.tower, tl = [], tg = [];
    B(TW.w, TW.h, TW.d, TW.x, y + TW.h / 2, TW.z, tl);
    B(13, 1, 13, TW.x, y + TW.h + 0.5, TW.z, tl); B(14, 0.8, 14, TW.x, y + TW.h + 5.4, TW.z, tl);
    B(12, 4, 12, TW.x, y + TW.h + 3, TW.z, tg);
    B(0.3, 6, 0.3, TW.x + 4, y + TW.h + 8.6, TW.z, tl);
    merge(tl, concreteMat, "afbTower");
    merge(tg, pbr("afbTowerGlass", new BABYLON.Color3(0.15, 0.28, 0.36), 0.05, 0.9), "afbTowerGlass");
    // guard house at the gate and the sign
    const gh = [];
    B(6, 3.2, 5, AB.gateX + 16, y + 1.6, AB.z1 - 6, gh); B(7, 0.4, 6, AB.gateX + 16, y + 3.4, AB.z1 - 6, gh);
    merge(gh, pbr("afbGuard", new BABYLON.Color3(0.62, 0.6, 0.52), 0.8), "afbGuard");
    W.addCollider({ x: AB.gateX + 16, z: AB.z1 - 6, hw: 3, hd: 2.5, kind: "building" });
    (function () {
      const dt = new BABYLON.DynamicTexture("afbSignT", { width: 1024, height: 160 }, scene, true);
      const c = dt.getContext(); c.fillStyle = "#26331f"; c.fillRect(0, 0, 1024, 160); c.fillStyle = "#f0e6c8"; c.font = "bold 76px Arial"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("WOLF AIR FORCE BASE", 512, 84); dt.update();
      const m = new BABYLON.StandardMaterial("afbSignM", scene); m.diffuseTexture = dt; m.emissiveColor = new BABYLON.Color3(0.35, 0.35, 0.35); m.specularColor = BABYLON.Color3.Black();
      const p = BABYLON.MeshBuilder.CreatePlane("afbSign", { width: 16, height: 2.5, sideOrientation: BABYLON.Mesh.DOUBLESIDE, backUVs: new BABYLON.Vector4(1, 0, 0, 1) }, scene);
      p.position.set(AB.gateX - 20, y + 4, AB.z1 + 1); p.rotation.y = Math.PI; p.material = m; chunkOf(p.position.x, p.position.z).meshes.push(p);
      const ps = []; B(0.3, 5, 0.3, AB.gateX - 27.5, y + 2.5, AB.z1 + 1, ps); B(0.3, 5, 0.3, AB.gateX - 12.5, y + 2.5, AB.z1 + 1, ps); merge(ps, concreteMat, "afbSignPosts");
    })();
    // perimeter fence: posts + see-through mesh
    const fm = new BABYLON.StandardMaterial("afbFence", scene); fm.diffuseColor = new BABYLON.Color3(0.6, 0.62, 0.64); fm.alpha = 0.35; fm.backFaceCulling = false; fm.specularColor = BABYLON.Color3.Black();
    const posts = [], g0 = AB.gateX - 9, g1 = AB.gateX + 9, FH = 3.5;
    [[AB.x0, AB.z1, g0, AB.z1], [g1, AB.z1, AB.x1, AB.z1], [AB.x1, AB.z1, AB.x1, AB.z0], [AB.x1, AB.z0, AB.x0, AB.z0], [AB.x0, AB.z0, AB.x0, AB.z1]].forEach(function (sd, i) {
      const len = Math.hypot(sd[2] - sd[0], sd[3] - sd[1]), ang = Math.atan2(sd[2] - sd[0], sd[3] - sd[1]);
      const n = Math.max(1, Math.round(len / 8));
      for (let k = 0; k <= n; k++) B(0.15, FH + 0.4, 0.15, sd[0] + (sd[2] - sd[0]) * k / n, y + (FH + 0.4) / 2, sd[1] + (sd[3] - sd[1]) * k / n, posts);
      const pl = BABYLON.MeshBuilder.CreatePlane("afbFenceP" + i, { width: len, height: FH }, scene);
      pl.position.set((sd[0] + sd[2]) / 2, y + FH / 2, (sd[1] + sd[3]) / 2); pl.rotation.y = ang + Math.PI / 2; pl.material = fm; pl.freezeWorldMatrix();
      chunkOf(pl.position.x, pl.position.z).meshes.push(pl);
    });
    merge(posts, pbr("afbPost", new BABYLON.Color3(0.4, 0.42, 0.44), 0.5, 0.6), "afbPosts");
    // windsock poles with orange socks near each runway's west end
    const ws = [], wo = [];
    AB.runways.forEach(function (R) { B(0.2, 7, 0.2, R.x0 + 60, y + 3.5, R.z + R.w / 2 + 12, ws); B(3, 0.9, 0.9, R.x0 + 61.6, y + 6.6, R.z + R.w / 2 + 12, wo); });
    merge(ws, concreteMat, "afbWsPole"); merge(wo, pbr("afbSock", new BABYLON.Color3(1, 0.45, 0.1), 0.7), "afbSock");
  })();

  // ---------- Farmland: crop fields with rows, farmhouse, red barn, silos, haystacks ----------
  (function () {
    const F = W.FARM; if (!F || !F.fields) return;
    const B = function (w, h, d, x, yy, z, list, ry) { const b = BABYLON.MeshBuilder.CreateBox("fm", { width: w, height: h, depth: d }, scene); b.position.set(x, yy, z); if (ry) b.rotation.y = ry; list.push(b); return b; };
    const merge = function (list, mat, name) { if (!list.length) return null; const m = BABYLON.Mesh.MergeMeshes(list, true, true); m.name = name; m.material = mat; m.receiveShadows = true; m.freezeWorldMatrix(); chunkAt(m).meshes.push(m); return m; };
    // 0 wheat (golden), 1 mustard (yellow flowers), 2 sugarcane (tall green), 3 vegetables (green rows), 4 ploughed soil
    const looks = [
      { base: [176, 150, 70], row: "rgba(120,96,40,0.55)", tall: 0.9, col: new BABYLON.Color3(0.78, 0.66, 0.3) },
      { base: [190, 178, 40], row: "rgba(80,110,30,0.6)", tall: 0.8, col: new BABYLON.Color3(0.86, 0.8, 0.12) },
      { base: [70, 110, 45], row: "rgba(60,45,30,0.6)", tall: 2.4, col: new BABYLON.Color3(0.28, 0.46, 0.18) },
      { base: [92, 130, 60], row: "rgba(80,60,40,0.75)", tall: 0, col: null },
      { base: [112, 84, 58], row: "rgba(70,50,32,0.8)", tall: 0, col: null }
    ];
    const gMats = looks.map(function (L, i) {
      const m = pbr("farmField" + i, new BABYLON.Color3(1, 1, 1), 0.95);
      m.albedoTexture = noiseTex("farmFieldT" + i, 256, L.base, 22, function (ctx, s2) { ctx.fillStyle = L.row; for (let k = 0; k < 16; k++) ctx.fillRect(0, k * s2 / 16, s2, s2 / 40); });
      m.albedoTexture.uScale = 3; m.albedoTexture.vScale = 4; return m;
    });
    // field ground follows the terrain (gently rolling)
    const rows = looks.map(function () { return []; });
    F.fields.forEach(function (f, i) {
      const g = BABYLON.MeshBuilder.CreateGround("farmF" + i, { width: f.w, height: f.d, subdivisions: 6, updatable: true }, scene);
      const cy = W.groundH(f.x, f.z);
      const pos = g.getVerticesData(BABYLON.VertexBuffer.PositionKind);
      for (let k = 0; k < pos.length; k += 3) pos[k + 1] = W.groundH(f.x + pos[k], f.z + pos[k + 2]) - cy + 0.08;
      g.updateVerticesData(BABYLON.VertexBuffer.PositionKind, pos); g.refreshBoundingInfo();
      g.position.set(f.x, cy, f.z); g.material = gMats[f.crop]; g.receiveShadows = true; g.freezeWorldMatrix();
      chunkOf(f.x, f.z).meshes.push(g);
      // standing crop: a dense canopy in 4 x 2 blocks that follow the ground (rows show on the top)
      const L = looks[f.crop];
      if (L.tall) for (let ix = 0; ix < 4; ix++) for (let iz = 0; iz < 2; iz++) {
        const bw = (f.w - 3) / 4, bd = (f.d - 3) / 2, cx = f.x - (f.w - 3) / 2 + bw * (ix + 0.5), cz = f.z - (f.d - 3) / 2 + bd * (iz + 0.5);
        const gl = Math.min(W.groundH(cx - bw / 2, cz - bd / 2), W.groundH(cx + bw / 2, cz - bd / 2), W.groundH(cx - bw / 2, cz + bd / 2), W.groundH(cx + bw / 2, cz + bd / 2));
        const th = L.tall + (W.groundH(cx, cz) - gl);
        rows[f.crop].push(BABYLON.Matrix.Compose(new BABYLON.Vector3(bw + 0.02, th, bd + 0.02), BABYLON.Quaternion.Identity(), new BABYLON.Vector3(cx, gl + th / 2 - 0.1, cz)));
      }
    });
    rows.forEach(function (list, i) {
      if (!list.length) return;
      const L = looks[i];
      const m = pbr("farmCrop" + i, L.col, 0.95);
      m.albedoTexture = noiseTex("farmCropT" + i, 256, [225, 225, 225], 70, function (ctx, s2) {
        for (let k = 0; k < 400; k++) { const x = Math.random() * s2, y0 = Math.random() * s2; ctx.fillStyle = Math.random() < 0.55 ? "rgba(0,0,0,0.28)" : "rgba(255,255,240,0.3)"; ctx.fillRect(x, y0, 1 + Math.random() * 2, 3 + Math.random() * 14); }
        ctx.fillStyle = "rgba(0,0,0,0.22)"; for (let k = 0; k < 8; k++) ctx.fillRect(0, k * s2 / 8, s2, s2 / 40);   // crop rows
      });
      m.albedoTexture.uScale = 3; m.albedoTexture.vScale = 2;
      const box = BABYLON.MeshBuilder.CreateBox("farmCropRow" + i, { size: 1 }, scene); box.material = m;
      const buf = new Float32Array(list.length * 16); list.forEach(function (mx, k) { mx.copyToArray(buf, k * 16); });
      box.thinInstanceSetBuffer("matrix", buf, 16, true); box.receiveShadows = true; box.freezeWorldMatrix();
      chunkOf(-1500, -1230).meshes.push(box);
    });
    // farmhouse (white walls, red-tiled gable roof), barn (red with a grey roof), silos, haystacks, wooden fence
    const H = F.house, Bn = F.barn, hy = W.groundH(H.x, H.z), by = W.groundH(Bn.x, Bn.z);
    const walls = [], red = [], roofT = [], roofG = [], wood = [], dark = [], hay = [], silo = [];
    B(H.w, 4, H.d, H.x, hy + 2, H.z, walls);
    [-1, 1].forEach(function (sd) { const r = B(H.w + 1, 0.3, H.d / 2 / Math.cos(0.55) + 0.6, H.x, hy + 4 + 1.25, H.z + sd * H.d / 4, roofT); r.rotation.x = sd * 0.55; });
    B(2, 2.6, 0.2, H.x, hy + 1.3, H.z - H.d / 2 - 0.05, dark);
    [-4, 4].forEach(function (dx) { B(1.8, 1.3, 0.2, H.x + dx, hy + 2.3, H.z - H.d / 2 - 0.05, dark); });
    B(H.w, 0.25, 3, H.x, hy + 0.12, H.z - H.d / 2 - 1.5, wood);                       // veranda
    B(Bn.w, 6, Bn.d, Bn.x, by + 3, Bn.z, red);
    [-1, 1].forEach(function (sd) { const r = B(Bn.w + 1, 0.3, Bn.d / 2 / Math.cos(0.6) + 0.6, Bn.x, by + 6 + 2.1, Bn.z + sd * Bn.d / 4, roofG); r.rotation.x = sd * 0.6; });
    B(6, 5, 0.25, Bn.x, by + 2.5, Bn.z - Bn.d / 2 - 0.1, wood);                        // big barn door
    B(0.4, 5.6, 0.3, Bn.x, by + 2.5, Bn.z - Bn.d / 2 - 0.25, walls);
    F.silos.forEach(function (q) {
      const sy = W.groundH(q[0], q[1]);
      const c = BABYLON.MeshBuilder.CreateCylinder("silo", { height: 14, diameter: 5.6, tessellation: 20 }, scene); c.position.set(q[0], sy + 7, q[1]); silo.push(c);
      const d = BABYLON.MeshBuilder.CreateSphere("siloTop", { diameter: 5.6, segments: 8, slice: 0.5 }, scene); d.position.set(q[0], sy + 14, q[1]); silo.push(d);
    });
    // haystacks around the barn and in a few fields
    const hs = [[-1760, -1235], [-1766, -1240], [-1762, -1228]];
    F.fields.forEach(function (f, i) { if (f.crop === 0 && i % 3 === 0) hs.push([f.x + f.w / 2 - 6, f.z + f.d / 2 - 6]); });
    hs.forEach(function (q) { const c = BABYLON.MeshBuilder.CreateCylinder("hay", { height: 2.4, diameterTop: 1.2, diameterBottom: 3.4, tessellation: 12 }, scene); c.position.set(q[0], W.groundH(q[0], q[1]) + 1.2, q[1]); hay.push(c); W.addCollider({ x: q[0], z: q[1], r: 1.6, kind: "pillar" }); });
    // wooden fence around the farmyard
    const yd = { x0: -1775, x1: -1685, z0: -1255, z1: -1165 };
    [[yd.x0, yd.z0, yd.x1, yd.z0], [yd.x1, yd.z0, yd.x1, yd.z1], [yd.x0, yd.z1, -1712, yd.z1], [-1698, yd.z1, yd.x1, yd.z1], [yd.x0, yd.z0, yd.x0, yd.z1]].forEach(function (sd) {
      const len = Math.hypot(sd[2] - sd[0], sd[3] - sd[1]), n = Math.round(len / 3);
      for (let k = 0; k <= n; k++) { const x = sd[0] + (sd[2] - sd[0]) * k / n, z = sd[1] + (sd[3] - sd[1]) * k / n; B(0.18, 1.3, 0.18, x, W.groundH(x, z) + 0.65, z, wood); }
      for (let k = 0; k < n; k++) {
        const xa = sd[0] + (sd[2] - sd[0]) * k / n, za = sd[1] + (sd[3] - sd[1]) * k / n, xb = sd[0] + (sd[2] - sd[0]) * (k + 1) / n, zb = sd[1] + (sd[3] - sd[1]) * (k + 1) / n;
        const gy = (W.groundH(xa, za) + W.groundH(xb, zb)) / 2;
        [0.55, 1.05].forEach(function (hh) { const r = B(len / n, 0.1, 0.08, (xa + xb) / 2, gy + hh, (za + zb) / 2, wood); r.rotation.y = Math.atan2(xb - xa, zb - za) - Math.PI / 2; });
      }
    });
    merge(walls, pbr("farmWall", new BABYLON.Color3(0.92, 0.89, 0.82), 0.9), "farmWalls");
    merge(red, pbr("farmBarn", new BABYLON.Color3(0.58, 0.14, 0.1), 0.85), "farmBarn");
    merge(roofT, pbr("farmRoofT", new BABYLON.Color3(0.62, 0.26, 0.16), 0.8), "farmRoof");
    merge(roofG, pbr("farmRoofG", new BABYLON.Color3(0.42, 0.44, 0.46), 0.5, 0.6), "farmBarnRoof");
    merge(wood, pbr("farmWood", new BABYLON.Color3(0.45, 0.32, 0.2), 0.9), "farmWood");
    merge(dark, pbr("farmDark", new BABYLON.Color3(0.12, 0.1, 0.09), 0.6), "farmDoors");
    merge(hay, pbr("farmHay", new BABYLON.Color3(0.82, 0.7, 0.36), 1), "farmHay");
    merge(silo, pbr("farmSilo", new BABYLON.Color3(0.78, 0.8, 0.82), 0.35, 0.8), "farmSilos");
  })();

  // ---------- Wolf State Prison (island): walls, guard towers with searchlights, hollow cell block with 8 cells, admin block, yard, pier ----------
  (function () {
    const P = W.PRISON; if (!P || !P.cells) return;
    const X = P.x, Z = P.z, y = P.h;
    const lists = {};
    const M = {
      wall: pbr("prWall", new BABYLON.Color3(0.72, 0.7, 0.66), 0.9), dark: pbr("prDark", new BABYLON.Color3(0.25, 0.26, 0.28), 0.6, 0.3),
      bars: pbr("prBars", new BABYLON.Color3(0.32, 0.34, 0.36), 0.35, 0.9), orange: pbr("prOrange", new BABYLON.Color3(0.85, 0.42, 0.1), 0.7),
      floor: pbr("prFloor", new BABYLON.Color3(0.5, 0.5, 0.48), 0.8), court: pbr("prCourt", new BABYLON.Color3(0.25, 0.42, 0.55), 0.8),
      wood: pbr("prWood", new BABYLON.Color3(0.42, 0.3, 0.2), 0.9), white: pbr("prWhite", new BABYLON.Color3(0.9, 0.9, 0.88), 0.5),
      glass: pbr("prGlass", new BABYLON.Color3(0.2, 0.28, 0.32), 0.1, 0.6), wire: pbr("prWire", new BABYLON.Color3(0.55, 0.57, 0.6), 0.4, 0.8)
    };
    usePh(M.wall, "concrete_wall_008", 4, 1);
    const B = function (k, w, h, d, x, yy, z) { const b = BABYLON.MeshBuilder.CreateBox("pr", { width: w, height: h, depth: d }, scene); b.position.set(X + x, y + yy, Z + z); (lists[k] = lists[k] || []).push(b); return b; };
    const C = function (k, dia, h, x, yy, z, tess) { const c = BABYLON.MeshBuilder.CreateCylinder("pr", { diameter: dia, height: h, tessellation: tess || 8 }, scene); c.position.set(X + x, y + yy, Z + z); (lists[k] = lists[k] || []).push(c); return c; };
    // outer wall 7 m with a dark coping and barbed wire on top, gate on the north side
    const WH = 7, gw = 6;
    B("wall", 160, WH, 1, 0, WH / 2, -60); B("wall", 1, WH, 120, -80, WH / 2, 0); B("wall", 1, WH, 120, 80, WH / 2, 0);
    B("wall", 80 - gw, WH, 1, (-80 - gw) / 2, WH / 2, 60); B("wall", 80 - gw, WH, 1, (80 + gw) / 2, WH / 2, 60);
    [[0, -60, 160, 1.4], [-80, 0, 1.4, 120], [80, 0, 1.4, 120], [(-80 - gw) / 2, 60, 80 - gw, 1.4], [(80 + gw) / 2, 60, 80 - gw, 1.4]].forEach(function (q) {
      B("dark", q[2], 0.4, q[3], q[0], WH + 0.2, q[1]);
      const n = Math.round(Math.max(q[2], q[3]) / 1.2);
      for (let k = 0; k < n; k++) { const f = (k + 0.5) / n - 0.5; C("wire", 0.5, q[2] > q[3] ? 0.06 : 0.06, q[0] + (q[2] > q[3] ? f * q[2] : 0), WH + 0.75, q[1] + (q[2] > q[3] ? 0 : f * q[3]), 6).rotation.z = Math.PI / 2; }
    });
    // gate: steel doors (open), gate house with a sign
    B("dark", 0.4, 6, 3.2, -gw / 2 - 0.2, 3, 61.6).rotation.y = -0.9; B("dark", 0.4, 6, 3.2, gw / 2 + 0.2, 3, 61.6).rotation.y = 0.9;
    B("wall", 3, 9, 3, -gw / 2 - 1.5, 4.5, 60); B("wall", 3, 9, 3, gw / 2 + 1.5, 4.5, 60); B("wall", gw + 6, 2, 3, 0, 9, 60);
    // guard towers at the corners: legs, cabin, roof, searchlight
    [[-80, -60], [80, -60], [-80, 60], [80, 60]].forEach(function (q) {
      B("wall", 5, 12, 5, q[0], 6, q[1]); B("glass", 6, 2.6, 6, q[0], 13.3, q[1]); B("dark", 7, 0.5, 7, q[0], 14.9, q[1]);
      C("bars", 0.8, 0.8, q[0] - Math.sign(q[0]) * 2.6, 13, q[1] - Math.sign(q[1]) * 2.6, 10);
    });
    // cell block: hollow building with a door in the middle of the north side, windows with bars
    const BL = P.block, bz = -20, bh = BL.h;
    B("floor", 64, 0.2, 22, 0, 0.1, bz);
    B("wall", 64, bh, 0.6, 0, bh / 2, bz - 11); B("wall", 0.6, bh, 22, -32, bh / 2, bz); B("wall", 0.6, bh, 22, 32, bh / 2, bz);
    B("wall", 28, bh, 0.6, -18, bh / 2, bz + 11); B("wall", 28, bh, 0.6, 18, bh / 2, bz + 11); B("wall", 8, bh - 4, 0.6, 0, 4 + (bh - 4) / 2, bz + 11);
    B("dark", 66, 0.6, 24, 0, bh + 0.3, bz);
    for (let k = 0; k < 10; k++) { const wx = -28 + k * 6.2; if (Math.abs(wx) < 5) continue; B("glass", 1.6, 1.2, 0.2, wx, 7.4, bz + 11.25); for (let b2 = 0; b2 < 4; b2++) B("bars", 0.06, 1.2, 0.06, wx - 0.6 + b2 * 0.4, 7.4, bz + 11.4); }
    // sign over the door
    (function () {
      const dt = new BABYLON.DynamicTexture("prSign", { width: 1024, height: 128 }, scene, true);
      const c = dt.getContext(); c.fillStyle = "#1c1f24"; c.fillRect(0, 0, 1024, 128); c.fillStyle = "#e8e4d8"; c.font = "bold 70px Arial"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("WOLF STATE PRISON", 512, 66); dt.update();
      const m = new BABYLON.StandardMaterial("prSignM", scene); m.diffuseTexture = dt; m.emissiveColor = new BABYLON.Color3(0.4, 0.4, 0.4); m.specularColor = BABYLON.Color3.Black();
      const p2 = BABYLON.MeshBuilder.CreatePlane("prSignP", { width: 14, height: 1.75 }, scene); p2.position.set(X, y + 5.2, Z + bz + 11.35); p2.rotation.y = Math.PI; p2.material = m;
      const p3 = p2.clone("prSignGate"); p3.position.set(X, y + 9, Z + 61.6); p3.scaling.set(0.8, 0.8, 0.8);
    })();
    // the cells: side walls, bunk, toilet, bars with a door
    P.cells.forEach(function (c, i) {
      const lx = c.x - X;
      B("wall", 0.3, 4, 4, lx - 3.75, 2, -29); if (i === 7) B("wall", 0.3, 4, 4, lx + 3.75, 2, -29);
      for (let b2 = 0; b2 < 19; b2++) C("bars", 0.07, 3.6, lx - 3.6 + b2 * 0.4, 1.8, -26.9, 6);
      B("bars", 7.4, 0.12, 0.12, lx, 3.6, -26.9); B("bars", 7.4, 0.12, 0.12, lx, 1.1, -26.9);
      B("wood", 2.2, 0.15, 0.9, lx - 2, 0.6, -30.3); B("wood", 2.2, 0.15, 0.9, lx - 2, 1.8, -30.3); B("orange", 2, 0.15, 0.8, lx - 2, 0.75, -30.3); B("orange", 2, 0.15, 0.8, lx - 2, 1.95, -30.3);
      B("bars", 0.08, 2, 0.08, lx - 3.05, 1, -29.9); B("bars", 0.08, 2, 0.08, lx - 0.95, 1, -29.9);
      B("white", 0.5, 0.45, 0.6, lx + 2.6, 0.25, -30.4); B("white", 0.6, 0.12, 0.45, lx + 1.6, 0.85, -30.6);
    });
    // upper walkway with railing over the cells
    B("dark", 62, 0.25, 2.2, 0, 4.2, -25.8); for (let k = 0; k < 32; k++) B("bars", 0.06, 1, 0.06, -31 + k * 2, 4.8, -24.8); B("bars", 62, 0.08, 0.08, 0, 5.3, -24.8);
    // admin building, yard with basketball court and hoops, benches, flagpole
    B("wall", 24, 8, 14, 45, 4, 35); B("glass", 22, 1.4, 0.2, 45, 5, 27.9); B("glass", 22, 1.4, 0.2, 45, 2, 27.9); B("dark", 25, 0.5, 15, 45, 8.2, 35);
    B("court", 28, 0.06, 15, -40, 0.06, 32); B("white", 28, 0.08, 0.15, -40, 0.08, 39.4); B("white", 28, 0.08, 0.15, -40, 0.08, 24.6); B("white", 0.15, 0.08, 15, -40, 0.08, 32);
    [-53, -27].forEach(function (hx) { C("bars", 0.15, 3.2, hx, 1.6, 32); B("white", 0.1, 1.1, 1.8, hx + Math.sign(-40 - hx) * 0.15, 3.3, 32); });
    for (let k = 0; k < 4; k++) B("wood", 3, 0.45, 0.5, -60 + k * 9, 0.25, 15);
    C("bars", 0.18, 12, 20, 6, 50); B("orange", 2.4, 1.4, 0.05, 21.3, 11, 50);
    // pier outside the gate
    B("wood", 8, 0.4, 40, 0, 0.2 - (P.h - W.WATER) + 1.6, 95);
    Object.keys(lists).forEach(function (k) { const m = BABYLON.Mesh.MergeMeshes(lists[k], true, true); if (!m) return; m.material = M[k]; m.receiveShadows = true; m.freezeWorldMatrix(); chunkAt(m).meshes.push(m); });
  })();

  // ---------- Wolf Hill Mansion: modern white villa over its own garage, pool deck, palms, cobblestone court, auto gate and garage door ----------
  const mansionFx = { gate: null, door: null, gOpen: 0, dOpen: 0 };
  (function () {
    const MS = W.MANSION; if (!MS || !MS.garage) return;
    const X = MS.x, Z = MS.z, y = W.terrainH(X, Z);
    MS.y = y;
    const lists = {};
    const M = {
      white: pbr("msWhite", new BABYLON.Color3(0.93, 0.93, 0.91), 0.55), wall: pbr("msWall", new BABYLON.Color3(0.9, 0.88, 0.84), 0.85),
      wood: pbr("msWood", new BABYLON.Color3(0.55, 0.36, 0.2), 0.55), dark: pbr("msDark", new BABYLON.Color3(0.09, 0.09, 0.1), 0.35, 0.6),
      glass: pbr("msGlass", new BABYLON.Color3(0.16, 0.22, 0.26), 0.06, 0.6), stone: pbr("msStone", new BABYLON.Color3(1, 1, 1), 0.85),
      deck: pbr("msDeck", new BABYLON.Color3(1, 1, 1), 0.7), lawn: pbr("msLawn", new BABYLON.Color3(0.45, 0.66, 0.3), 0.95),
      water: pbr("msWater", new BABYLON.Color3(0.15, 0.55, 0.7), 0.05, 0.2), light: new BABYLON.StandardMaterial("msLight", scene), steel: pbr("msSteel", new BABYLON.Color3(0.6, 0.62, 0.65), 0.3, 0.9),
      lounger: pbr("msLounger", new BABYLON.Color3(0.95, 0.95, 0.93), 0.8), gfloor: pbr("msGFloor", new BABYLON.Color3(0.55, 0.56, 0.58), 0.35, 0.1)
    };
    usePh(M.wall, "beige_wall_001", 4, 1);
    M.light.emissiveColor = new BABYLON.Color3(1, 0.94, 0.8); M.light.disableLighting = true;
    M.stone.albedoTexture = noiseTex("msCobbleT", 512, [140, 128, 112], 18, function (ctx, s2) {
      for (let r = 0; r < 16; r++) for (let k = 0; k < 16; k++) { const x = k * 32 + (r % 2) * 16, y2 = r * 32; ctx.fillStyle = "rgba(" + (110 + Math.random() * 60 | 0) + "," + (100 + Math.random() * 50 | 0) + "," + (90 + Math.random() * 40 | 0) + ",0.9)"; ctx.beginPath(); ctx.ellipse(x + 15, y2 + 15, 13, 12, 0, 0, 7); ctx.fill(); }
    });
    M.stone.albedoTexture.uScale = 20; M.stone.albedoTexture.vScale = 18;
    M.deck.albedoTexture = noiseTex("msDeckT", 256, [168, 120, 78], 10, function (ctx, s2) { for (let k = 0; k < 16; k++) { ctx.fillStyle = "rgba(60,30,10,0.35)"; ctx.fillRect(0, k * 16, s2, 2); } });
    M.deck.albedoTexture.uScale = 4; M.deck.albedoTexture.vScale = 4;
    M.water.alpha = 0.85;
    const B = function (k, w, h, d, x, yy, z) { const b = BABYLON.MeshBuilder.CreateBox("ms", { width: w, height: h, depth: d }, scene); b.position.set(X + x, y + yy, Z + z); (lists[k] = lists[k] || []).push(b); return b; };
    // ground: cobblestone court, lawns, low white walls with a wooden top rail
    B("stone", 78, 0.12, 30, 0, 0.06, -19); B("lawn", 78, 0.1, 40, 0, 0.05, 16);
    [[0, -36, 80, 0.5], [0, 36, 80, 0.5], [-40, 0, 0.5, 72], [40, -26, 0.5, 20], [40, 14, 0.5, 44]].forEach(function (q) { B("wall", q[2], 1.3, q[3], q[0], 0.65, q[1]); B("wood", q[2] + 0.1, 0.1, q[3] + 0.1, q[0], 1.35, q[1]); B("glass", q[2], 0.9, q[3] * 0.2 + 0.04, q[0], 1.85, q[1]); });
    B("wall", 1, 3.2, 1, 40, 1.6, -16.5); B("wall", 1, 3.2, 1, 40, 1.6, -7.5); B("light", 0.3, 0.3, 0.1, 40.5, 2.8, -16.5); B("light", 0.3, 0.3, 0.1, 40.5, 2.8, -7.5);
    // garage block (house podium): walls, open front for the roll-up door, lit ceiling, polished floor
    const G = MS.garage, gx = G.x - X, gz = G.z - Z, GH = G.h;
    B("gfloor", 29.4, 0.1, 17.4, gx, 0.08, gz);
    B("wall", 30, GH, 0.5, gx, GH / 2, gz + 9); B("wall", 0.5, GH, 18, gx - 15, GH / 2, gz); B("wall", 0.5, GH, 18, gx + 15, GH / 2, gz);
    B("wall", 12, GH, 0.5, gx - 9, GH / 2, gz - 9); B("wall", 6, GH, 0.5, gx + 12, GH / 2, gz - 9); B("dark", 7.4, 0.6, 0.6, gx, GH - 0.3, gz - 9);
    for (let k = 0; k < 4; k++) B("light", 0.4, 0.05, 6, gx - 10 + k * 6.6, GH - 0.05, gz);
    // the house: wide white ground floor with glass walls, wood-clad upper floor cantilevered, thin flat roofs, glass balcony
    const h0 = GH;                                       // the house sits on the garage
    B("white", 34, 0.5, 22, gx - 2, h0 + 0.25, gz - 1);                     // deck slab (overhang)
    B("glass", 26, 3.4, 0.12, gx - 2, h0 + 2.2, gz - 9.4); B("glass", 0.12, 3.4, 16, gx - 15, h0 + 2.2, gz); B("glass", 0.12, 3.4, 16, gx + 11, h0 + 2.2, gz);
    B("wall", 26, 3.4, 0.4, gx - 2, h0 + 2.2, gz + 8.2);
    for (let k = 0; k < 7; k++) B("dark", 0.12, 3.4, 0.2, gx - 15 + k * 4.33, h0 + 2.2, gz - 9.38);
    B("white", 32, 0.45, 20, gx - 2, h0 + 4.15, gz - 0.5);                  // first floor roof / upper floor slab
    B("wood", 18, 3.2, 12, gx + 3, h0 + 6, gz + 2);                         // upper floor (wood clad)
    B("glass", 16, 2.6, 0.12, gx + 3, h0 + 6, gz - 4.06); B("dark", 18.4, 0.1, 0.4, gx + 3, h0 + 4.4, gz - 4.1);
    B("white", 22, 0.4, 15, gx + 3, h0 + 7.8, gz + 1.5);                    // top roof with overhang
    B("glass", 30, 1.1, 0.06, gx - 2, h0 + 5, gz - 10.4); B("steel", 30, 0.06, 0.08, gx - 2, h0 + 5.55, gz - 10.4);   // balcony railing
    // stairs from the court to the deck (east side)
    for (let k = 0; k < 9; k++) B("white", 2.4, 0.2, 0.8, gx + 16.5, 0.25 + k * 0.5, gz - 8 + k * 0.85);
    // inner lights you see through the glass at night and day
    for (let k = 0; k < 5; k++) B("light", 2, 0.05, 2, gx - 12 + k * 5.5, h0 + 3.85, gz - 1);
    // pool with a wooden deck, loungers and an umbrella
    const P2 = MS.pool, px = P2.x - X, pz = P2.z - Z;
    B("deck", P2.w + 8, 0.18, P2.d + 6, px, 0.12, pz); B("white", P2.w + 0.6, 0.3, P2.d + 0.6, px, 0.2, pz);
    const wtr = BABYLON.MeshBuilder.CreateBox("msPool", { width: P2.w, height: 0.05, depth: P2.d }, scene); wtr.position.set(P2.x, y + 0.33, P2.z); wtr.material = M.water;
    for (let k = 0; k < 4; k++) { B("lounger", 0.8, 0.35, 2, px - 5 + k * 3.2, 0.4, pz - 5.2); B("lounger", 0.8, 0.5, 0.15, px - 5 + k * 3.2, 0.7, pz - 6.1); }
    B("steel", 0.08, 2.6, 0.08, px + 8, 1.4, pz + 2); const um = BABYLON.MeshBuilder.CreateCylinder("msUmb", { diameterTop: 0, diameterBottom: 3.2, height: 0.7, tessellation: 12 }, scene); um.position.set(P2.x + 8, y + 2.9, P2.z + 2); (lists.lounger = lists.lounger || []).push(um);
    Object.keys(lists).forEach(function (k) { const m = BABYLON.Mesh.MergeMeshes(lists[k], true, true); if (!m) return; m.material = M[k]; m.receiveShadows = true; m.freezeWorldMatrix(); (window.__lateShadow = window.__lateShadow || []).push(m); chunkAt(m).meshes.push(m); });
    chunkOf(P2.x, P2.z).meshes.push(wtr);
    // sliding gate (dark slats) and roll-up garage door: they move, so they are separate meshes
    const gl = [];
    for (let k = 0; k < 15; k++) { const s1 = BABYLON.MeshBuilder.CreateBox("msGateS", { width: 0.12, height: 2.2, depth: 0.5 }, scene); s1.position.set(0, 1.2, -3.75 + k * 0.53); gl.push(s1); }
    const r1 = BABYLON.MeshBuilder.CreateBox("msGateR", { width: 0.14, height: 0.12, depth: 8 }, scene); r1.position.set(0, 2.3, 0); gl.push(r1);
    const gate = BABYLON.Mesh.MergeMeshes(gl, true, true); gate.material = M.dark; gate.position.set(MS.gate.x, y, MS.gate.z); gate._z0 = MS.gate.z;
    const dt2 = noiseTex("msDoorT", 256, [200, 202, 205], 8, function (ctx, s2) { for (let k = 0; k < 16; k++) { ctx.fillStyle = "rgba(0,0,0,0.25)"; ctx.fillRect(0, k * 16 + 13, s2, 3); } });
    const dm = pbr("msDoorM", new BABYLON.Color3(1, 1, 1), 0.45, 0.5); dm.albedoTexture = dt2;
    const door = BABYLON.MeshBuilder.CreateBox("msDoor", { width: 7, height: GH - 0.6, depth: 0.12 }, scene); door.material = dm; door.position.set(G.door.x, y + (GH - 0.6) / 2, G.door.z - 0.05); door._y0 = door.position.y;
    [gate, door].forEach(function (m) { chunkOf(m.position.x, m.position.z).meshes.push(m); (window.__lateShadow = window.__lateShadow || []).push(m); });
    mansionFx.gate = gate; mansionFx.door = door;
    // palm trees (realistic): one detailed palm model - curved ringed trunk, arched V-folded fronds with fine leaflets,
    // dry brown fronds under the crown, coconuts - drawn many times (thin instances), each one turned, leaned and sized
    const palmTex = new BABYLON.DynamicTexture("palmFrondT", { width: 512, height: 1024 }, scene, true);
    (function () {
      const c = palmTex.getContext(); c.clearRect(0, 0, 512, 1024);
      // left half green fronds, right half dry ones; v = 0 at the stem end
      [[0, ["#2f5a1c", "#3d6e22", "#4f8529", "#5f9632", "#6fa33a"], "#6b5a2a"], [256, ["#7a5f32", "#8a6c3a", "#9b7a44", "#a7864d", "#6f5530"], "#5d4626"]].forEach(function (q) {
        const ox = q[0], cols = q[1];
        for (let k = 0; k < 92; k++) {
          const t = k / 92, y2 = 1024 - (20 + t * 990), L = 118 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.95)) + 6;
          [-1, 1].forEach(function (sd) {
            const col = cols[(k * 3 + (sd > 0 ? 1 : 0)) % cols.length];
            const g = c.createLinearGradient(ox + 128, y2, ox + 128 + sd * L, y2 - L * 0.55);
            g.addColorStop(0, col); g.addColorStop(1, cols[(k + 2) % cols.length]);
            c.fillStyle = g; c.beginPath();
            c.moveTo(ox + 128, y2); c.quadraticCurveTo(ox + 128 + sd * L * 0.55, y2 - L * 0.2 - 7, ox + 128 + sd * L, y2 - L * 0.62);
            c.quadraticCurveTo(ox + 128 + sd * L * 0.5, y2 - L * 0.12 + 3, ox + 128, y2 + 7); c.fill();
          });
        }
        c.strokeStyle = q[2]; c.lineWidth = 7; c.beginPath(); c.moveTo(ox + 128, 1024); c.lineTo(ox + 128, 10); c.stroke();
      });
      palmTex.hasAlpha = true; palmTex.update();
    })();
    const frondM = new BABYLON.StandardMaterial("palmFrondM", scene); frondM.diffuseTexture = palmTex; frondM.useAlphaFromDiffuseTexture = true;
    frondM.backFaceCulling = false; frondM.specularColor = new BABYLON.Color3(0.08, 0.1, 0.06); frondM.transparencyMode = 1; frondM.alphaCutOff = 0.45; frondM.twoSidedLighting = true;
    const barkM = pbr("palmBark", new BABYLON.Color3(1, 1, 1), 0.95);
    barkM.albedoTexture = noiseTex("palmBarkT", 128, [128, 112, 92], 22, function (ctx, s2) {
      for (let k = 0; k < 16; k++) { ctx.fillStyle = "rgba(60,48,36,0.55)"; ctx.fillRect(0, k * 8, s2, 2); ctx.fillStyle = "rgba(170,150,120,0.35)"; ctx.fillRect(0, k * 8 + 3, s2, 2); }
      for (let k = 0; k < 40; k++) { ctx.fillStyle = "rgba(70,60,45,0.3)"; ctx.fillRect(Math.random() * s2, Math.random() * s2, 1, 6); }
    });
    barkM.albedoTexture.vScale = 10; barkM.albedoTexture.uScale = 2;
    const nutM = pbr("palmNut", new BABYLON.Color3(0.35, 0.3, 0.12), 0.6);
    const palmT = (function () {
      const parts = [], H0 = 8;
      // trunk: 9 pieces along a gentle curve, wider at the base, a smooth green crown shaft at the top
      let cx = 0, cy = 0, cz = 0;
      for (let k = 0; k < 9; k++) {
        const t1 = (k + 1) / 9, nx = 0.9 * t1 * t1, ny = H0 * t1;
        const seg = BABYLON.MeshBuilder.CreateCylinder("pt", { height: Math.hypot(nx - cx, ny - cy) + 0.04, diameterTop: 0.5 - t1 * 0.16, diameterBottom: 0.56 - (k / 9) * 0.16 + (k === 0 ? 0.18 : 0), tessellation: 10 }, scene);
        seg.position.set((cx + nx) / 2, (cy + ny) / 2, 0); seg.rotation.z = -Math.atan2(nx - cx, ny - cy); seg.material = barkM; parts.push(seg);
        cx = nx; cy = ny;
      }
      const top = new BABYLON.Vector3(cx, cy, cz);
      for (let q = 0; q < 6; q++) { const nb = BABYLON.MeshBuilder.CreateSphere("pn", { diameter: 0.26, segments: 6 }, scene); const an = q * 1.05; nb.position.set(cx + Math.cos(an) * 0.28, cy - 0.35 - (q % 2) * 0.12, Math.sin(an) * 0.28); nb.material = nutM; parts.push(nb); }
      // fronds: spine bends outward and droops; three vertices across (V fold); u 0..0.5 green, 0.5..1 dry
      function frond(az, el, len, dry, droop) {
        const pos = [], uv = [], idx = [], N = 10, u0 = dry ? 0.5 : 0;
        let px = top.x, py = top.y + 0.05, pz = top.z, pitch = el;
        for (let i = 0; i <= N; i++) {
          const t = i / N, w = 1.15 * Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.95)) * (len / 4.6) + 0.05;
          const dx = Math.cos(pitch) * Math.cos(az), dy = Math.sin(pitch), dz = Math.cos(pitch) * Math.sin(az);
          const sx = -Math.sin(az), sz = Math.cos(az);                                // sideways, level
          const fold = w * 0.32;
          pos.push(px + sx * w, py - fold, pz + sz * w, px, py, pz, px - sx * w, py - fold, pz - sz * w);
          uv.push(u0, t, u0 + 0.25, t, u0 + 0.5, t);
          if (i < N) { const b = i * 3; idx.push(b, b + 3, b + 1, b + 1, b + 3, b + 4, b + 1, b + 4, b + 2, b + 2, b + 4, b + 5); }
          px += dx * len / N; py += dy * len / N; pz += dz * len / N; pitch -= droop / N;
        }
        const m = new BABYLON.Mesh("pf", scene), vd = new BABYLON.VertexData(), nrm = [];
        BABYLON.VertexData.ComputeNormals(pos, idx, nrm);
        vd.positions = pos; vd.indices = idx; vd.uvs = uv; vd.normals = nrm; vd.applyToMesh(m);
        m.material = frondM; parts.push(m);
      }
      for (let f = 0; f < 16; f++) { const az = f / 16 * Math.PI * 2 + (f % 2) * 0.15; frond(az, 0.75 - (f % 3) * 0.32, 4.2 + (f % 4) * 0.35, false, 1.5 + (f % 3) * 0.35); }
      for (let f = 0; f < 6; f++) { const az = f / 6 * Math.PI * 2 + 0.4; frond(az, -0.9, 2.8, true, 0.6); }
      for (let f = 0; f < 4; f++) { const az = f / 4 * Math.PI * 2 + 0.8; frond(az, 1.25, 2.6, false, 0.5); }     // young fronds pointing up
      const m = BABYLON.Mesh.MergeMeshes(parts, true, true, undefined, false, true);
      m.isVisible = false; return m;
    })();
    let palmBuf = [];
    function palm(px2, pz2, hgt, lean, seed, baseY) {
      const gy = baseY !== undefined ? baseY : W.groundH(px2, pz2), s = hgt / 8;
      const mat = BABYLON.Matrix.Compose(new BABYLON.Vector3(s * (0.92 + (seed * 7 % 1) * 0.16), s, s * (0.92 + (seed * 13 % 1) * 0.16)),
        BABYLON.Quaternion.RotationYawPitchRoll(seed * 2.4, 0, lean * 0.25), new BABYLON.Vector3(px2, gy, pz2));
      palmBuf.push(mat);
    }
    MS.palms.forEach(function (q, i) { palm(X + q[0], Z + q[1], 8 + (i % 3) * 1.6, 0.35 + (i % 2) * 0.3, i * 1.7); });
    [[262, 645], [278, 630], [292, 618], [255, 690], [255, 640]].forEach(function (q, i) { palm(q[0], q[1], 9, 0.4, i * 2.3 + 1); });
    for (let i = 0; i < 12; i++) palm(300 + i * 26, 708 + (i % 2) * 6, 8.5 + (i % 3), 0.35, i * 1.3);         // palm boulevard in the villa district
    function flushPalms() {
      if (!palmBuf.length) return;
      const m = palmT.clone("palms"); m.makeGeometryUnique(); m.isVisible = true;
      const buf = new Float32Array(palmBuf.length * 16); palmBuf.forEach(function (q, i) { q.copyToArray(buf, i * 16); });
      m.thinInstanceSetBuffer("matrix", buf, 16, true); m.thinInstanceRefreshBoundingInfo(false); m.receiveShadows = true;
      let sx = 0, sz = 0; palmBuf.forEach(function (q) { sx += q.m[12]; sz += q.m[14]; });
      chunkOf(sx / palmBuf.length, sz / palmBuf.length).meshes.push(m);
      (window.__lateShadow = window.__lateShadow || []).push(m);
      palmBuf = [];
    }
    flushPalms();
    W._palm = palm; W._flushPalms = flushPalms;
    // the other estates: palms on the deck and along the drive outside the gate
    (W.ESTATES || []).forEach(function (E) {
      E.palms.forEach(function (q, i) { const p = E.L(q[0], q[1]); palm(p[0], p[1], 7.5 + (i % 3) * 1.6, 0.3 + (i % 2) * 0.3, i * 1.9 + E.style, E.P + 0.6); });
      [[12, -E.A - 4], [28, -E.A - 4], [12, -E.A - 11], [28, -E.A - 11], [-20, -E.A - 6], [0, -E.A - 6]].forEach(function (q, i) { const p = E.L(q[0], q[1]); palm(p[0], p[1], 9 + (i % 2), 0.4, i * 2.1 + 3, E.P); });
      // palms both sides of the drive up to the gate
      if (E.drive) for (let i = 2; i < E.drive.length - 2; i += 4) { const q = E.drive[i], r2 = E.drive[i + 1], dx = r2[0] - q[0], dz = r2[1] - q[1], l = Math.hypot(dx, dz) || 1; [-1, 1].forEach(function (sd) { const x = q[0] + dz / l * 7.5 * sd, z = q[1] - dx / l * 7.5 * sd; palm(x, z, 8.5 + (i % 3), 0.3, i * 1.3 + sd, W.groundH(x, z, E.P + 1)); }); }
      flushPalms();
    });
  })();
  // the gate slides open and the garage door rolls up when you (or your car) come close
  function mansionTick(dt) {
    const MS = W.MANSION; if (!mansionFx.gate || !MS) return;
    const px = mode === "car" ? st.x : pl.x, pz = mode === "car" ? st.z : pl.z;
    const gWant = Math.hypot(px - MS.gate.x, pz - MS.gate.z) < 16 ? 1 : 0;
    const dWant = Math.hypot(px - MS.garage.door.x, pz - MS.garage.door.z) < 13 ? 1 : 0;
    mansionFx.gOpen += Math.max(-dt * 0.6, Math.min(dt * 0.6, gWant - mansionFx.gOpen));
    mansionFx.dOpen += Math.max(-dt * 0.5, Math.min(dt * 0.5, dWant - mansionFx.dOpen));
    mansionFx.gate.position.z = mansionFx.gate._z0 + mansionFx.gOpen * 8.3;                 // slides along the wall
    const d = mansionFx.door; d.position.y = d._y0 + mansionFx.dOpen * (MS.garage.h - 0.7); d.scaling.y = 1 - mansionFx.dOpen * 0.85;
    MS.gateCol.hd = mansionFx.gOpen > 0.85 ? 0.01 : 4; MS.gateCol.hw = mansionFx.gOpen > 0.85 ? 0.01 : 0.3;
    MS.doorCol.hw = mansionFx.dOpen > 0.85 ? 0.01 : 3.5; MS.doorCol.hd = mansionFx.dOpen > 0.85 ? 0.01 : 0.3;
  }

  // ---------- Estates: a modern house of 3-4 floors on a deck, big parking level under it, ramp, auto gate and garage door ----------
  const estateFx = [];
  (function () {
    if (!W.ESTATES || !W.ESTATES.length) return;
    const C3 = function (r, g, b) { return new BABYLON.Color3(r, g, b); };
    const M = {
      white: pbr("esWhite", C3(0.95, 0.95, 0.93), 0.45), wood: pbr("esWood", C3(0.6, 0.4, 0.24), 0.55), dark: pbr("esDark", C3(0.13, 0.13, 0.14), 0.5, 0.2),
      stone: pbr("esStone", C3(0.86, 0.8, 0.7), 0.85), steel: pbr("esSteel", C3(0.75, 0.77, 0.8), 0.25, 0.9), mull: pbr("esMull", C3(0.2, 0.21, 0.22), 0.35, 0.7),
      glass: pbr("esGlass", C3(0.86, 0.93, 0.96), 0.03, 0.12), rail: pbr("esRail", C3(0.9, 0.96, 0.98), 0.03, 0.1),
      floorIn: pbr("esFloorIn", C3(0.92, 0.89, 0.84), 0.25), sofa: pbr("esSofa", C3(0.78, 0.76, 0.72), 0.95), cush: pbr("esCush", C3(0.25, 0.35, 0.45), 0.95),
      table: pbr("esTable", C3(0.35, 0.24, 0.16), 0.4), bed: pbr("esBed", C3(0.97, 0.97, 0.96), 0.9), plant: pbr("esPlant", C3(0.2, 0.45, 0.18), 0.9),
      tile: pbr("esTile", C3(1, 1, 1), 0.6), lawn: pbr("esLawn", C3(0.38, 0.6, 0.26), 0.95), deck: pbr("esDeck", C3(1, 1, 1), 0.7),
      water: pbr("esWater", C3(0.1, 0.5, 0.68), 0.04, 0.2), concrete: pbr("esConc", C3(0.62, 0.62, 0.6), 0.85), gfloor: pbr("esGFloor", C3(0.42, 0.43, 0.45), 0.3, 0.1),
      plaster: pbr("esPlaster", C3(0.94, 0.92, 0.88), 0.9), ceilW: pbr("esCeil", C3(0.97, 0.97, 0.96), 0.95), marble: pbr("esMarble", C3(1, 1, 1), 0.15), woodF: pbr("esWoodF", C3(1, 1, 1), 0.45),
      bathT: pbr("esBathT", C3(1, 1, 1), 0.3), tileW: pbr("esTileW", C3(0.9, 0.9, 0.9), 0.2), rug: pbr("esRug", C3(0.72, 0.68, 0.62), 1), cush2: pbr("esCush2", C3(0.75, 0.55, 0.35), 0.95),
      stoneTop: pbr("esStoneTop", C3(0.95, 0.95, 0.94), 0.12), dwood: pbr("esDWood", C3(0.28, 0.18, 0.11), 0.45), tv: pbr("esTv", C3(0.02, 0.02, 0.03), 0.1, 0.3), pot: pbr("esPot", C3(0.2, 0.2, 0.21), 0.6),
      art: pbr("esArt", C3(1, 1, 1), 0.7), art2: pbr("esArt2", C3(1, 1, 1), 0.7), piano: pbr("esPiano", C3(0.02, 0.02, 0.02), 0.08, 0.1), cabinet: pbr("esCab", C3(0.9, 0.88, 0.84), 0.5),
      mirror: pbr("esMirror", C3(0.95, 0.97, 1), 0.02, 1), ceramic: pbr("esCeram", C3(0.98, 0.98, 0.98), 0.1), headb: pbr("esHeadb", C3(0.45, 0.4, 0.36), 0.95), shelf: pbr("esShelf", C3(0.35, 0.25, 0.17), 0.5),
      books: pbr("esBooks", C3(1, 1, 1), 0.8), pad: pbr("esPad", C3(1, 1, 1), 0.8), hedge: pbr("esHedge", C3(1, 1, 1), 0.95), poolT: pbr("esPoolT", C3(1, 1, 1), 0.25), wallS: pbr("esWallS", C3(1, 1, 1), 0.85),
      paint: pbr("esPaint", C3(0.95, 0.95, 0.9), 0.6), yellow: pbr("esYellow", C3(0.95, 0.75, 0.1), 0.6), light: new BABYLON.StandardMaterial("esLight", scene), gate: pbr("esGate", C3(0.08, 0.08, 0.09), 0.35, 0.6)
    };
    // every mansion has its own rich palette: warm stucco, travertine, graphite, terracotta, bronze window frames, dark woods
    const PAL = [
      { white: [0.74, 0.62, 0.46], wood: [0.36, 0.22, 0.13], mull: [0.42, 0.31, 0.19, 0.8], wallS: [0.7, 0.58, 0.44], plaster: [0.86, 0.8, 0.7], ceilW: [0.9, 0.85, 0.76], tile: [0.66, 0.6, 0.52] },
      { white: [0.82, 0.75, 0.62], wood: [0.55, 0.36, 0.2], mull: [0.68, 0.6, 0.45, 0.85], stone: [0.78, 0.7, 0.58], plaster: [0.9, 0.86, 0.78], ceilW: [0.92, 0.88, 0.8], tile: [0.76, 0.7, 0.6] },
      { white: [0.36, 0.34, 0.32], dark: [0.2, 0.2, 0.22], stone: [0.52, 0.47, 0.41], mull: [0.06, 0.06, 0.07, 0.4], wood: [0.42, 0.27, 0.16], plaster: [0.62, 0.58, 0.53], ceilW: [0.7, 0.66, 0.6], tile: [0.46, 0.45, 0.43] },
      { white: [0.66, 0.63, 0.58], wood: [0.3, 0.2, 0.13], mull: [0.05, 0.05, 0.06, 0.4], stone: [0.58, 0.54, 0.48], plaster: [0.8, 0.77, 0.72], ceilW: [0.84, 0.81, 0.76], tile: [0.56, 0.55, 0.53] },
      { white: [0.74, 0.5, 0.34], stone: [0.7, 0.53, 0.38], mull: [0.3, 0.2, 0.12, 0.8], wood: [0.45, 0.28, 0.16], wallS: [0.72, 0.5, 0.36], plaster: [0.88, 0.76, 0.62], ceilW: [0.9, 0.8, 0.68], tile: [0.7, 0.52, 0.38] },
      { white: [0.72, 0.66, 0.55], stone: [0.3, 0.3, 0.32], mull: [0.62, 0.5, 0.3, 0.9], plaster: [0.85, 0.8, 0.72], ceilW: [0.88, 0.84, 0.76], tile: [0.58, 0.55, 0.5] },
      { white: [0.8, 0.74, 0.64], stone: [0.72, 0.64, 0.52], mull: [0.42, 0.31, 0.19, 0.8], dark: [0.22, 0.21, 0.2], plaster: [0.86, 0.81, 0.73], ceilW: [0.9, 0.86, 0.78], tile: [0.6, 0.57, 0.52] }];
    const palCache = {};
    function palMat(k, style) {
      const p = PAL[style] && PAL[style][k]; if (!p) return M[k];
      const id = k + "_" + style; if (palCache[id]) return palCache[id];
      const m = M[k].clone("esPal_" + id); m.albedoTexture = M[k].albedoTexture; if (M[k].bumpTexture) m.bumpTexture = M[k].bumpTexture; m.albedoColor = C3(p[0], p[1], p[2]).toLinearSpace(); if (p[3] !== undefined) { m.metallic = p[3]; m.roughness = 0.3; }
      return (palCache[id] = m);
    }
    // clear glass: almost colourless, sharp reflections, you see the rooms inside
    [M.glass, M.rail].forEach(function (g) { g.alpha = g === M.rail ? 0.2 : 0.24; g.backFaceCulling = false; g.environmentIntensity = 1.2; });
    M.light.emissiveColor = C3(1, 0.95, 0.84); M.light.disableLighting = true;
    M.water.alpha = 0.86;
    // the parking is lit by its ceiling lights, not by the sky
    [M.gfloor, M.concrete, M.paint, M.yellow].forEach(function (m) { m.emissiveColor = C3(0.05, 0.05, 0.05); m.environmentIntensity = 0.25; });
    M.gfloor.albedoColor = C3(0.3, 0.31, 0.33); M.gfloor.roughness = 0.55; M.paint.albedoColor = C3(0.8, 0.8, 0.78);
    usePh(M.stone, "beige_wall_001", 3, 1);
    M.tile.albedoTexture = noiseTex("esTileT", 256, [214, 208, 196], 6, function (ctx, s2) { ctx.fillStyle = "rgba(120,110,100,0.5)"; for (let k = 0; k <= 4; k++) { ctx.fillRect(0, k * 64, s2, 2); ctx.fillRect(k * 64, 0, 2, s2); } });
    M.tile.albedoTexture.uScale = 18; M.tile.albedoTexture.vScale = 18;
    M.deck.albedoTexture = noiseTex("esDeckT", 256, [170, 122, 80], 10, function (ctx, s2) { for (let k = 0; k < 16; k++) { ctx.fillStyle = "rgba(60,30,10,0.35)"; ctx.fillRect(0, k * 16, s2, 2); } });
    M.deck.albedoTexture.uScale = 4; M.deck.albedoTexture.vScale = 4;
    const FH = W.HOUSE_FH;
    usePh(M.marble, "marble_01", 3, 3); M.marble.roughness = 0.12; usePh(M.woodF, "laminate_floor_02", 3, 3);
    M.bathT.albedoTexture = noiseTex("esBathTT", 256, [120, 122, 126], 5, function (ctx, s2) { ctx.fillStyle = "rgba(40,40,45,0.6)"; for (let k = 0; k <= 4; k++) { ctx.fillRect(0, k * 64, s2, 2); ctx.fillRect(k * 64, 0, 2, s2); } }); M.bathT.albedoTexture.uScale = 3; M.bathT.albedoTexture.vScale = 3;
    // abstract paintings
    [[M.art, ["#1d3557", "#e63946", "#f1faee", "#a8dadc"]], [M.art2, ["#283618", "#dda15e", "#fefae0", "#bc6c25"]]].forEach(function (q, qi) {
      const t = new BABYLON.DynamicTexture("esArtT" + qi, { width: 256, height: 256 }, scene, true), c = t.getContext();
      c.fillStyle = q[1][2]; c.fillRect(0, 0, 256, 256);
      for (let k = 0; k < 9; k++) { c.fillStyle = q[1][k % 4]; c.globalAlpha = 0.75; c.beginPath(); c.arc(40 + ((k * 97) % 200), 40 + ((k * 61) % 190), 20 + (k * 13) % 50, 0, 7); c.fill(); }
      c.globalAlpha = 1; c.strokeStyle = "#111"; c.lineWidth = 10; c.strokeRect(0, 0, 256, 256); t.update(); q[0].albedoTexture = t;
    });
    M.books.albedoTexture = noiseTex("esBooksT", 256, [120, 90, 60], 10, function (ctx, s2) { const cols = ["#7b2d26", "#1b4965", "#2d6a4f", "#e9c46a", "#3d405b", "#f4f1de"]; for (let r = 0; r < 4; r++) for (let k = 0; k < 40; k++) { ctx.fillStyle = cols[(k * 7 + r) % 6]; ctx.fillRect(k * 6.4, r * 64 + 6, 5, 54 - (k % 3) * 6); } });
    // helipad: dark pad, yellow circle, white H
    (function () { const t = new BABYLON.DynamicTexture("esPadT", { width: 256, height: 256 }, scene, true), c = t.getContext();
      c.fillStyle = "#2b2c2e"; c.fillRect(0, 0, 256, 256); c.strokeStyle = "#f2c230"; c.lineWidth = 10; c.beginPath(); c.arc(128, 128, 100, 0, 7); c.stroke();
      c.strokeStyle = "#fff"; c.lineWidth = 6; c.strokeRect(6, 6, 244, 244); c.fillStyle = "#fff"; c.fillRect(88, 70, 18, 116); c.fillRect(150, 70, 18, 116); c.fillRect(88, 119, 80, 18); t.update(); M.pad.albedoTexture = t; })();
    // hedges: dense small leaves
    M.hedge.albedoTexture = noiseTex("esHedgeT", 256, [52, 88, 38], 18, function (ctx, s2) { for (let k = 0; k < 1400; k++) { const g = 70 + Math.random() * 70; ctx.fillStyle = "rgba(" + (30 + Math.random() * 30 | 0) + "," + (g | 0) + "," + (20 + Math.random() * 25 | 0) + ",0.9)"; ctx.beginPath(); ctx.ellipse(Math.random() * s2, Math.random() * s2, 3 + Math.random() * 4, 2 + Math.random() * 2, Math.random() * 3, 0, 7); ctx.fill(); } });
    M.hedge.albedoTexture.uScale = 24; M.hedge.albedoTexture.vScale = 1.5;
    // pool: blue glass mosaic
    M.poolT.albedoTexture = noiseTex("esPoolTT", 256, [40, 140, 190], 14, function (ctx, s2) { for (let y2 = 0; y2 < 16; y2++) for (let x2 = 0; x2 < 16; x2++) { ctx.fillStyle = "rgba(" + (20 + Math.random() * 40 | 0) + "," + (120 + Math.random() * 60 | 0) + "," + (170 + Math.random() * 60 | 0) + ",1)"; ctx.fillRect(x2 * 16 + 1, y2 * 16 + 1, 14, 14); } });
    M.poolT.albedoTexture.uScale = 6; M.poolT.albedoTexture.vScale = 3; M.poolT.emissiveColor = C3(0.05, 0.12, 0.16);
    M.water.albedoColor = C3(0.25, 0.75, 0.88); M.water.alpha = 0.42; M.water.roughness = 0.02; M.water.metallic = 0.05; M.water.backFaceCulling = false;
    // boundary walls: warm sandstone blocks
    M.wallS.albedoTexture = noiseTex("esWallST", 256, [196, 178, 150], 12, function (ctx, s2) { ctx.fillStyle = "rgba(110,95,75,0.55)"; for (let r = 0; r < 4; r++) { ctx.fillRect(0, r * 64, s2, 3); for (let k = 0; k < 3; k++) ctx.fillRect(((k * 96) + (r % 2) * 48) % s2, r * 64, 3, 64); } });
    M.wallS.albedoTexture.uScale = 18; M.wallS.albedoTexture.vScale = 1;
    // lawn: real grass picture instead of a flat colour
    usePh(M.lawn, "aerial_grass_rock", 6, 6); M.lawn.albedoColor = C3(0.78, 0.9, 0.72);
    W.ESTATES.forEach(function (E) {
      const P = E.P, F = P - E.dig, A = E.A, th = E.r * Math.PI / 2, lists = {};
      const bx = function (k, w, h, d, a, y, b) { const m = BABYLON.MeshBuilder.CreateBox("es", { width: w, height: h, depth: d }, scene); const p = E.L(a, b); m.position.set(p[0], y, p[1]); m.rotation.y = -th; (lists[k] = lists[k] || []).push(m); return m; };
      if (!E.noDig) {
      // ----- deck (the roof of the parking), hole for the ramp -----
      bx("tile", 52, 0.5, 72, -10, P - 0.25, 0); bx("tile", 12, 0.5, 72, 30, P - 0.25, 0);
      bx("tile", 8, 0.5, 9, 20, P - 0.25, -31.5); bx("tile", 8, 0.5, 37, 20, P - 0.25, 17.5);
      bx("paint", 51.6, 0.02, 71.4, -10, P - 0.51, 0); bx("paint", 11.6, 0.02, 71.4, 30, P - 0.51, 0); bx("paint", 8, 0.02, 8.6, 20, P - 0.51, -31.5); bx("paint", 8, 0.02, 36.6, 20, P - 0.51, 17.5);
      bx("lawn", 10, 0.1, 30, 30, P + 0.05, 20); bx("lawn", 6, 0.1, 36, -33, P + 0.05, -6); bx("lawn", 44, 0.1, 5, -8, P + 0.05, 33.5);
      // apron outside the walls (covers the edge of the dig) and a paved entrance
      bx("lawn", 2 * A + 28, 0.3, 14, 0, P - 0.13, -A - 7); bx("lawn", 2 * A + 28, 0.3, 14, 0, P - 0.13, A + 7);
      bx("lawn", 14, 0.3, 2 * A, -A - 7, P - 0.13, 0); bx("lawn", 14, 0.3, 2 * A, A + 7, P - 0.13, 0);
      bx("tile", 12, 0.32, 14, 20, P - 0.12, -A - 7);
      // ----- walls: solid down in the parking, low wall with a glass top above the deck, gate gap -----
      bx("concrete", 2 * A, E.dig, 0.6, 0, F + E.dig / 2, -A); bx("concrete", 2 * A, E.dig, 0.6, 0, F + E.dig / 2, A);
      bx("concrete", 0.6, E.dig, 2 * A, -A, F + E.dig / 2, 0); bx("concrete", 0.6, E.dig, 2 * A, A, F + E.dig / 2, 0);
      } else {
        // ground estate: paved court, lawns, painted bays in the yard, helipad
        bx("tile", 2 * A, 0.12, 2 * A, 0, P + 0.03, 0); bx("lawn", 10, 0.1, 30, 30, P + 0.12, 20); bx("lawn", 6, 0.1, 36, -33, P + 0.12, -6); bx("lawn", 44, 0.1, 5, -8, P + 0.12, 33.5);
        bx("tile", 12, 0.12, 14, 20, P + 0.03, -A - 7);
        E.bays.forEach(function (q) { if (q[1] > 0) return; bx("paint", 0.12, 0.02, 5.2, q[0] - 2.2, P + 0.1, q[1]); bx("paint", 0.12, 0.02, 5.2, q[0] + 2.2, P + 0.1, q[1]); });
        if (E.pad) { const pd = bx("pad", E.pad.r * 2, 0.08, E.pad.r * 2, E.pad.a, P + 0.1, E.pad.b); for (let q = 0; q < 12; q++) { const an = q / 12 * Math.PI * 2; bx("light", 0.2, 0.1, 0.2, E.pad.a + Math.cos(an) * (E.pad.r - 0.4), P + 0.16, E.pad.b + Math.sin(an) * (E.pad.r - 0.4)); } }
      }
      [[-10, -A, 52, 0.5], [30, -A, 12, 0.5], [0, A, 2 * A, 0.5], [-A, 0, 0.5, 2 * A], [A, 0, 0.5, 2 * A]].forEach(function (q) {
        // sandstone wall with a dark metal coping and a glass top; a clipped hedge inside
        bx("wallS", q[2], 1.2, q[3], q[0], P + 0.6, q[1]); bx("mull", q[2] + (q[3] < 1 ? 0.1 : 0.2), 0.08, q[3] + (q[3] < 1 ? 0.2 : 0.1), q[0], P + 1.24, q[1]);
        bx("rail", q[2], 0.8, q[3] < 1 ? 0.05 : q[3], q[0], P + 1.68, q[1]);
        const inA = q[3] < 1 ? 0 : (q[0] < 0 ? 0.9 : -0.9), inB = q[3] < 1 ? (q[1] < 0 ? 0.9 : -0.9) : 0;
        if (!(q[1] === -A && q[0] > 20)) bx("hedge", q[3] < 1 ? q[2] - 2 : 1.1, 1.5, q[3] < 1 ? 1.1 : q[2] - 2, q[0] + inA, P + 0.75, q[1] + inB);
      });
      [16, 24].forEach(function (a) { bx("wallS", 1, 3.2, 1, a + (a < 20 ? -0.5 : 0.5), P + 1.6, -A); bx("light", 0.1, 0.3, 0.3, a + (a < 20 ? -0.5 : 0.5), P + 2.8, -A - 0.55); });
      if (!E.noDig) {
      // ----- ramp: sloped drive, concrete side walls, glass rails at the top -----
      const rl = Math.hypot(26, E.dig);
      const rp = bx("concrete", 7.8, 0.4, rl, 20, (P + F) / 2 - 0.2, -14); rp.rotation.x = Math.atan2(E.dig, 26);
      for (let k = 0; k < 10; k++) { const st2 = bx("yellow", 7.6, 0.03, 0.18, 20, P - (k + 0.5) / 10 * E.dig + 0.02, -27 + (k + 0.5) * 2.6); st2.rotation.x = Math.atan2(E.dig, 26); }
      [15.8, 24.2].forEach(function (a) { bx("concrete", 0.4, E.dig, 35, a, F + E.dig / 2, -18.5); bx("rail", 0.05, 1, 26, a, P + 0.5, -14); bx("steel", 0.08, 0.06, 26, a, P + 1.02, -14); });
      bx("concrete", 8, E.dig - 3.4, 0.5, 20, F + 3.4 + (E.dig - 3.4) / 2, -1);                  // beam over the garage door
      bx("light", 7, 0.08, 0.2, 20, F + 3.3, -1.4);
      // ----- parking: polished floor, white columns, bay lines, ceiling lights, a few wall lamps -----
      bx("gfloor", 2 * A - 0.6, 0.06, 2 * A - 0.6, 0, F + 0.03, 0);
      E.pillars.forEach(function (q) { bx("paint", 0.8, E.dig - 0.5, 0.8, q[0], F + (E.dig - 0.5) / 2, q[1]); bx("yellow", 0.82, 0.6, 0.82, q[0], F + 0.35, q[1]); });
      E.bays.forEach(function (q) { bx("paint", 0.12, 0.02, 5.2, q[0] - 2.2, F + 0.07, q[1]); bx("paint", 0.12, 0.02, 5.2, q[0] + 2.2, F + 0.07, q[1]); });
      for (let a = -30; a <= 30; a += 10) for (let b = -26; b <= 30; b += 8) { if (a >= 14 && a <= 26 && b < 0) continue; bx("light", 0.25, 0.05, 4, a, P - 0.53, b); }
      }
      // ----- pool on the deck: white rim, water, wooden deck, loungers -----
      // raised pool: blue mosaic basin you see through clear water, stone coping, underwater lights, steps, wooden deck with loungers
      const pq = E.pool || { a: 0, b: 0, w: 0, d: 0 }, ph2 = 0.95;
      if (E.pool) {
      bx("deck", pq.w + 7, 0.16, pq.d + 6, pq.a, P + 0.08, pq.b);
      bx("poolT", pq.w, 0.06, pq.d, pq.a, P + 0.19, pq.b);
      [[0, -1], [0, 1], [-1, 0], [1, 0]].forEach(function (q) {
        const along = q[1] !== 0, L2 = along ? pq.w + 0.8 : pq.d;
        bx("poolT", along ? pq.w : 0.08, ph2 - 0.2, along ? 0.08 : pq.d, pq.a + q[0] * (pq.w / 2 - 0.04), P + 0.2 + (ph2 - 0.2) / 2, pq.b + q[1] * (pq.d / 2 - 0.04));
        bx("wallS", along ? L2 : 0.4, ph2, along ? 0.4 : L2 + 0.8, pq.a + q[0] * (pq.w / 2 + 0.2), P + ph2 / 2, pq.b + q[1] * (pq.d / 2 + 0.2));
        bx("stoneTop", along ? L2 + 0.2 : 0.6, 0.06, along ? 0.6 : L2 + 1, pq.a + q[0] * (pq.w / 2 + 0.2), P + ph2 + 0.03, pq.b + q[1] * (pq.d / 2 + 0.2));
      });
      bx("water", pq.w - 0.1, 0.02, pq.d - 0.1, pq.a, P + ph2 - 0.12, pq.b);
      for (let k = 0; k < 4; k++) bx("light", 0.3, 0.12, 0.03, pq.a - pq.w * 0.375 + k * pq.w * 0.25, P + 0.5, pq.b + pq.d / 2 - 0.1);
      for (let k = 0; k < 3; k++) bx("stoneTop", 1.6, 0.06, 0.4, pq.a + pq.w / 2 - 1, P + 0.35 + k * 0.2, pq.b - pq.d / 2 + 0.3 + k * 0.4);
      for (let k = 0; k < 4; k++) {
        const la = pq.a - 6 + k * 3.4, lb = pq.b + pq.d / 2 + 2.2;
        bx("dwood", 0.8, 0.25, 2, la, P + 0.3, lb); bx("bed", 0.75, 0.1, 1.95, la, P + 0.47, lb); bx("bed", 0.75, 0.1, 0.7, la, P + 0.65, lb + 0.75).rotation.x = -0.5;
        if (k % 2) { bx("steel", 0.06, 2.5, 0.06, la + 1.7, P + 1.25, lb); const um = bx("bed", 2.6, 0.08, 2.6, la + 1.7, P + 2.5, lb); um.rotation.z = 0.04; }
      }
      }
      // planters for the palms on the deck
      E.palms.forEach(function (q) { bx("pot", 1.6, 0.6, 1.6, q[0], P + 0.3, q[1]); bx("hedge", 1.4, 0.1, 1.4, q[0], P + 0.62, q[1]); });
      // ----- the house: facade, rooms with real walls and doors, furniture, stairs, roof terrace and helipad -----
      const H = E.home, S = H.S, R = H.R, n = R.length, well = H.well;
      const lw = function (k) { return P + k * FH; };
      const colE = function (a, b, ha, hb, y0, h) { const p = E.L(a, b); W.addCollider({ x: p[0], z: p[1], hw: E.r % 2 ? hb : ha, hd: E.r % 2 ? ha : hb, kind: "pillar", bot: y0 - 0.3, top: y0 + (h || 1) }); };
      // walls: outer ones are glass (with thin frames) or the floor's cladding; inner ones are plaster with door openings
      H.walls.forEach(function (w2) {
        const k = w2.k, r = R[k], f = S.floors[k], y0 = lw(k), wh = FH - 0.35, horiz = w2.b0 === w2.b1;
        const len = horiz ? w2.a1 - w2.a0 : w2.b1 - w2.b0, ca = (w2.a0 + w2.a1) / 2, cb = (w2.b0 + w2.b1) / 2;
        if (w2.ext) {
          const side = horiz ? (Math.abs(w2.b0 - r.b0) < 0.01 ? "f" : "k") : (Math.abs(w2.a0 - r.a0) < 0.01 ? "l" : "r");
          if (f.g.indexOf(side) >= 0) {
            bx("glass", horiz ? len : 0.06, wh, horiz ? 0.06 : len, ca, y0 + wh / 2, cb);
            const nn = Math.max(1, Math.round(len / 3));
            for (let q = 0; q <= nn; q++) { const t = -len / 2 + len * q / nn; bx("mull", 0.09, wh, 0.09, ca + (horiz ? t : 0), y0 + wh / 2, cb + (horiz ? 0 : t)); }
            bx("mull", horiz ? len : 0.1, 0.08, horiz ? 0.1 : len, ca, y0 + 0.04, cb);
          } else bx(f.c, horiz ? len : 0.3, wh, horiz ? 0.3 : len, ca, y0 + wh / 2, cb);
        } else bx("plaster", horiz ? len : 0.14, wh, horiz ? 0.14 : len, ca, y0 + wh / 2, cb);
      });
      // doorways: frame and a wall piece above the opening
      H.doors.forEach(function (d) {
        const y0 = lw(d.k), wh = FH - 0.35, top = 2.3;
        const mat = d.ext ? "mull" : "plaster";
        if (d.ax === 0) { bx(mat, d.w, wh - top, d.ext ? 0.1 : 0.14, d.a, y0 + top + (wh - top) / 2, d.b); bx("wood", 0.06, top, 0.18, d.a - d.w / 2, y0 + top / 2, d.b); bx("wood", 0.06, top, 0.18, d.a + d.w / 2, y0 + top / 2, d.b); }
        else { bx(mat, d.ext ? 0.1 : 0.14, wh - top, d.w, d.a, y0 + top + (wh - top) / 2, d.b); bx("wood", 0.18, top, 0.06, d.a, y0 + top / 2, d.b - d.w / 2); bx("wood", 0.18, top, 0.06, d.a, y0 + top / 2, d.b + d.w / 2); }
      });
      // slabs over every floor (hole for the stairs), white ceilings inside, little overhang outside
      for (let k = 0; k < n; k++) {
        const r = R[k], y = lw(k + 1), o = 0.7, mat = S.slab;
        const A0 = r.a0 - o, A1 = r.a1 + o, B0 = r.b0 - o, B1 = r.b1 + o;
        const piece = function (a0, a1, b0, b1) { if (a1 - a0 > 0.05 && b1 - b0 > 0.05) { bx(mat, a1 - a0, 0.35, b1 - b0, (a0 + a1) / 2, y - 0.175, (b0 + b1) / 2); } };
        piece(A0, A1, B0, well.b0); piece(A0, A1, well.b1, B1); piece(A0, well.a0, well.b0, well.b1); piece(well.a1, A1, well.b0, well.b1);
        const ceil = function (a0, a1, b0, b1) { if (a1 - a0 > 0.05 && b1 - b0 > 0.05) bx("ceilW", a1 - a0, 0.02, b1 - b0, (a0 + a1) / 2, y - 0.36, (b0 + b1) / 2); };
        ceil(r.a0 + 0.2, r.a1 - 0.2, r.b0 + 0.2, well.b0); ceil(r.a0 + 0.2, r.a1 - 0.2, well.b1, r.b1 - 0.2); ceil(r.a0 + 0.2, well.a0, well.b0, well.b1); ceil(well.a1, r.a1 - 0.2, well.b0, well.b1);
        if (k > 0) { const pr = R[k - 1]; bx("rail", pr.a1 - pr.a0 + 1.4, 1.05, 0.05, (pr.a0 + pr.a1) / 2, lw(k) + 0.55, pr.b0 - 0.6); bx("steel", pr.a1 - pr.a0 + 1.4, 0.05, 0.07, (pr.a0 + pr.a1) / 2, lw(k) + 1.1, pr.b0 - 0.6); }
      }
      // stairs: floating wooden steps, a plaster wall between the two lanes
      H.flights.forEach(function (fl) {
        const y0 = lw(fl.k), dirB = fl.b1 > fl.b0 ? 1 : -1, run = Math.abs(fl.b1 - fl.b0) / 12;
        for (let s2 = 0; s2 < 12; s2++) bx("wood", 1.8, 0.12, run + 0.05, fl.a, y0 + (s2 + 1) * FH / 12 - 0.06, fl.b0 + dirB * (s2 + 0.5) * run);
        bx("steel", 0.06, 0.06, Math.abs(fl.b1 - fl.b0), fl.a + (fl.a < (well.a0 + well.a1) / 2 ? -0.95 : 0.95), y0 + FH / 2 + 0.9, (fl.b0 + fl.b1) / 2).rotation.x = -dirB * Math.atan2(FH, Math.abs(fl.b1 - fl.b0));
      });
      bx("plaster", 0.16, n * FH, well.b1 - well.b0 - 2.4, well.a0 + 2, P + n * FH / 2, (well.b0 + well.b1) / 2);
      // rooms: floors, lights and furniture
      const FLOOR = { garage: "gfloor", hall: "marble", dining: "marble", corridor: "marble", lounge: "marble", study: "woodF", kitchen: "marble", bed: "woodF", master: "woodF", closet: "woodF", bath: "bathT", stair: "marble" };
      H.rooms.forEach(function (rm) {
        const y0 = lw(rm.k), a0 = rm.a0, a1 = rm.a1, b0 = rm.b0, b1 = rm.b1, w = a1 - a0, d = b1 - b0, ca = (a0 + a1) / 2, cb = (b0 + b1) / 2;
        if (w < 1 || d < 1) return;
        bx(FLOOR[rm.type] || "marble", w - 0.1, 0.04, d - 0.1, ca, y0 + 0.02, cb);
        // ceiling down-lights
        const nl = Math.max(1, Math.round(w / 4)), nd = Math.max(1, Math.round(d / 4));
        for (let i = 0; i < nl; i++) for (let j = 0; j < nd; j++) bx("light", 0.35, 0.03, 0.35, a0 + w * (i + 0.5) / nl, y0 + FH - 0.39, b0 + d * (j + 0.5) / nd);
        const T = rm.type;
        if (T === "hall") {
          // L-shaped sofa, coffee table, rug, armchairs, TV wall, floor lamp, plants, art
          const sa = ca - w * 0.15, sb = b0 + Math.min(6, d * 0.45);
          bx("rug", 6, 0.02, 4, sa, y0 + 0.05, sb - 1.6);
          bx("sofa", 5, 0.42, 1, sa, y0 + 0.21, sb); bx("sofa", 5, 0.75, 0.25, sa, y0 + 0.5, sb + 0.5); bx("sofa", 1, 0.42, 3, sa - 3, y0 + 0.21, sb - 1); bx("sofa", 0.25, 0.75, 3, sa - 3.4, y0 + 0.5, sb - 1);
          for (let q = 0; q < 4; q++) bx(q % 2 ? "cush" : "cush2", 0.55, 0.45, 0.18, sa - 1.8 + q * 1.2, y0 + 0.62, sb + 0.32);
          colE(sa, sb, 2.5, 0.6, y0, 0.8); colE(sa - 3.2, sb - 1, 0.6, 1.5, y0, 0.8);
          bx("stoneTop", 1.8, 0.06, 1, sa, y0 + 0.42, sb - 2); bx("dwood", 1.7, 0.36, 0.9, sa, y0 + 0.2, sb - 2);
          bx("sofa", 1, 0.45, 1, sa + 2.6, y0 + 0.22, sb - 3); bx("sofa", 1, 0.45, 1, sa + 1.2, y0 + 0.22, sb - 3.6);
          bx("dwood", 4, 0.5, 0.45, sa, y0 + 0.25, b1 - 0.4); bx("tv", 2.6, 1.5, 0.06, sa, y0 + 1.55, b1 - 0.2);
          bx("steel", 0.04, 1.7, 0.04, sa + 3, y0 + 0.85, sb + 0.4); bx("light", 0.4, 0.3, 0.4, sa + 3, y0 + 1.75, sb + 0.4);
          bx("plant", 0.7, 1.7, 0.7, a0 + 0.8, y0 + 0.85, b0 + 0.8); bx("plant", 0.7, 1.7, 0.7, a1 - 0.8, y0 + 0.85, b0 + 0.8); bx("pot", 0.6, 0.5, 0.6, a0 + 0.8, y0 + 0.25, b0 + 0.8); bx("pot", 0.6, 0.5, 0.6, a1 - 0.8, y0 + 0.25, b0 + 0.8);
          bx("art", 2.4, 1.4, 0.05, ca + w * 0.25, y0 + 1.7, b1 - 0.12); bx("art2", 1.4, 1.8, 0.05, ca - w * 0.4, y0 + 1.6, b1 - 0.12);
          // grand piano: body on three legs, open lid, bench
          const pa = ca + w * 0.3, pb = cb + 0.5;
          bx("piano", 1.5, 0.35, 1.9, pa, y0 + 0.82, pb); bx("piano", 0.12, 0.65, 0.12, pa - 0.6, y0 + 0.33, pb - 0.8); bx("piano", 0.12, 0.65, 0.12, pa + 0.6, y0 + 0.33, pb - 0.8); bx("piano", 0.12, 0.65, 0.12, pa, y0 + 0.33, pb + 0.85);
          const lid = bx("piano", 1.45, 0.04, 1.8, pa + 0.35, y0 + 1.3, pb); lid.rotation.z = 0.6;
          bx("ceramic", 1.4, 0.06, 0.18, pa, y0 + 1.0, pb - 0.95); bx("piano", 0.9, 0.45, 0.4, pa, y0 + 0.23, pb - 1.5);
          colE(pa, pb, 0.75, 0.95, y0, 1);
        } else if (T === "kitchen") {
          // counter along the back wall, wall cabinets, fridge, island with stools, hood
          const L2 = w - 1.4;
          bx("cabinet", L2, 0.86, 0.62, ca, y0 + 0.43, b1 - 0.4); bx("stoneTop", L2 + 0.04, 0.05, 0.66, ca, y0 + 0.885, b1 - 0.4);
          bx("cabinet", L2, 0.75, 0.36, ca, y0 + 2.2, b1 - 0.25); bx("steel", 0.9, 0.5, 0.5, ca, y0 + 1.75, b1 - 0.35);
          bx("steel", 0.9, 0.02, 0.55, ca, y0 + 0.92, b1 - 0.4); bx("steel", 0.5, 0.02, 0.4, ca + L2 * 0.3, y0 + 0.92, b1 - 0.4);
          bx("steel", 0.9, 2.1, 0.7, a1 - 0.7, y0 + 1.05, b1 - 0.45); colE(ca, b1 - 0.4, L2 / 2 + 0.6, 0.35, y0, 1);
          bx("cabinet", Math.min(3.2, w - 3), 0.9, 1.1, ca, y0 + 0.45, cb - 0.4); bx("stoneTop", Math.min(3.4, w - 2.8), 0.05, 1.3, ca, y0 + 0.925, cb - 0.4); colE(ca, cb - 0.4, Math.min(1.7, (w - 2.8) / 2), 0.65, y0, 1);
          for (let q = 0; q < 3; q++) { bx("dwood", 0.42, 0.06, 0.42, ca - 1 + q, y0 + 0.75, cb - 1.4); bx("steel", 0.05, 0.72, 0.05, ca - 1 + q, y0 + 0.36, cb - 1.4); }
          for (let q = 0; q < 3; q++) bx("light", 0.25, 0.25, 0.25, ca - 1 + q, y0 + 2.4, cb - 0.4);
        } else if (T === "dining") {
          const tw = Math.min(3.4, w - 1.6);
          bx("dwood", tw, 0.06, 1.2, ca, y0 + 0.76, cb); bx("dwood", 0.1, 0.72, 1, ca - tw / 2 + 0.3, y0 + 0.37, cb); bx("dwood", 0.1, 0.72, 1, ca + tw / 2 - 0.3, y0 + 0.37, cb);
          colE(ca, cb, tw / 2, 0.6, y0, 0.8);
          const nc = Math.max(2, Math.floor(tw / 0.85));
          for (let q = 0; q < nc; q++) { const qa = ca - tw / 2 + tw * (q + 0.5) / nc; [-1, 1].forEach(function (sd) { bx("sofa", 0.48, 0.08, 0.48, qa, y0 + 0.46, cb + sd * 0.85); bx("sofa", 0.48, 0.55, 0.07, qa, y0 + 0.75, cb + sd * 1.08); bx("steel", 0.04, 0.44, 0.04, qa, y0 + 0.22, cb + sd * 0.85); }); }
          for (let q = 0; q < 3; q++) bx("light", 0.5, 0.18, 0.5, ca - tw / 3 + q * tw / 3, y0 + 2.2, cb);
          bx("art", 2, 1.2, 0.05, ca, y0 + 1.7, b1 - 0.12);
        } else if (T === "bath") {
          // vanity with mirror, toilet, glass shower (a bathtub where there is room)
          const along = w >= d;
          bx("stoneTop", along ? Math.min(2, w - 1) : 0.55, 0.08, along ? 0.55 : Math.min(2, d - 1), along ? ca - 0.3 : a0 + 0.35, y0 + 0.86, along ? b0 + 0.35 : cb);
          bx("cabinet", along ? Math.min(2, w - 1) : 0.5, 0.5, along ? 0.5 : Math.min(2, d - 1), along ? ca - 0.3 : a0 + 0.35, y0 + 0.57, along ? b0 + 0.35 : cb);
          bx("mirror", along ? Math.min(1.8, w - 1.2) : 0.03, 1, along ? 0.03 : Math.min(1.8, d - 1.2), along ? ca - 0.3 : a0 + 0.08, y0 + 1.6, along ? b0 + 0.08 : cb);
          bx("ceramic", 0.4, 0.42, 0.6, a1 - 0.45, y0 + 0.21, b1 - 0.5); bx("ceramic", 0.4, 0.6, 0.18, a1 - 0.45, y0 + 0.55, b1 - 0.18);
          bx("tileW", 1.3, 0.05, 1.3, a0 + 0.75, y0 + 0.04, b1 - 0.75); bx("glass", 1.3, 2.1, 0.04, a0 + 0.75, y0 + 1.05, b1 - 1.45); bx("steel", 0.05, 0.05, 0.4, a0 + 0.75, y0 + 2.05, b1 - 0.25);
        } else if (T === "bed" || T === "master") {
          // bed with headboard against the back wall, nightstands with lamps, rug, armchair and desk by the window
          const big = T === "master", bw = big ? 2.2 : 1.8, bl = 2.2, hb = b1 - 0.15, bc = hb - bl / 2 - 0.1;
          bx("rug", bw + 1.8, 0.02, 2.8, ca, y0 + 0.05, bc - 0.4);
          bx("dwood", bw + 0.1, 0.3, bl, ca, y0 + 0.2, bc); bx("bed", bw, 0.28, bl - 0.1, ca, y0 + 0.48, bc); bx("cush2", bw, 0.06, 0.9, ca, y0 + 0.63, bc - 0.5);
          bx("headb", bw + 0.4, 1.2, 0.12, ca, y0 + 0.6, hb); bx("bed", 0.65, 0.18, 0.4, ca - bw / 4, y0 + 0.7, hb - 0.35); bx("bed", 0.65, 0.18, 0.4, ca + bw / 4, y0 + 0.7, hb - 0.35);
          colE(ca, bc, bw / 2 + 0.05, bl / 2, y0, 0.7);
          [-1, 1].forEach(function (sd) { bx("dwood", 0.5, 0.5, 0.45, ca + sd * (bw / 2 + 0.4), y0 + 0.25, hb - 0.3); bx("light", 0.25, 0.3, 0.25, ca + sd * (bw / 2 + 0.4), y0 + 0.68, hb - 0.3); });
          bx("dwood", 1.4, 0.05, 0.6, a0 + 1.1, y0 + 0.75, b0 + 0.8); bx("dwood", 0.05, 0.72, 0.5, a0 + 0.45, y0 + 0.37, b0 + 0.8); bx("dwood", 0.05, 0.72, 0.5, a0 + 1.75, y0 + 0.37, b0 + 0.8);
          bx("sofa", 0.5, 0.45, 0.5, a0 + 1.1, y0 + 0.23, b0 + 1.4); bx("sofa", 0.9, 0.45, 0.9, a1 - 1, y0 + 0.22, b0 + 1.1); bx("cush", 0.9, 0.5, 0.2, a1 - 1, y0 + 0.6, b0 + 1.5);
          bx("plant", 0.5, 1.2, 0.5, a1 - 0.5, y0 + 0.6, b1 - 0.5); bx("art2", 1.6, 0.9, 0.05, ca, y0 + 1.75, hb - 0.08);
          if (big) bx("tv", 1.8, 1, 0.05, ca, y0 + 1.4, b0 + 0.2 + (d > 8 ? d - 6.5 : 0));
        } else if (T === "closet") {
          if (w > 1.5) { bx("cabinet", w - 0.4, 2.3, 0.6, ca, y0 + 1.15, b1 - 0.35); colE(ca, b1 - 0.35, (w - 0.4) / 2, 0.3, y0, 2); }
        } else if (T === "lounge") {
          bx("dwood", Math.min(3, w - 1), 1.05, 0.6, ca, y0 + 0.52, cb); bx("stoneTop", Math.min(3.1, w - 0.9), 0.05, 0.7, ca, y0 + 1.07, cb); colE(ca, cb, Math.min(1.5, (w - 1) / 2), 0.3, y0, 1.1);
          for (let q = 0; q < 3; q++) { bx("sofa", 0.4, 0.06, 0.4, ca - 0.9 + q * 0.9, y0 + 0.75, cb - 0.8); bx("steel", 0.05, 0.72, 0.05, ca - 0.9 + q * 0.9, y0 + 0.36, cb - 0.8); }
          bx("sofa", Math.min(3, w - 1), 0.42, 0.9, ca, y0 + 0.21, b0 + 1.2); bx("plant", 0.6, 1.5, 0.6, a1 - 0.6, y0 + 0.75, b1 - 0.6);
        } else if (T === "study") {
          bx("dwood", Math.min(2, w - 1), 0.05, 0.8, ca, y0 + 0.75, cb); bx("sofa", 0.55, 0.9, 0.55, ca, y0 + 0.45, cb + 0.8); bx("tv", 0.7, 0.45, 0.03, ca, y0 + 1.05, cb - 0.25);
          bx("shelf", 0.4, 2.4, Math.min(4, d - 1), a1 - 0.3, y0 + 1.2, cb); bx("books", 0.32, 1.8, Math.min(3.8, d - 1.2), a1 - 0.35, y0 + 1.2, cb);
        } else if (T === "corridor") {
          bx("dwood", 1.4, 0.8, 0.4, a0 + 1.2, y0 + 0.4, cb); bx("plant", 0.45, 1.2, 0.45, a0 + 2.3, y0 + 0.6, cb); bx("art", 1.2, 0.8, 0.04, a0 + 1.2, y0 + 1.6, b1 - 0.1);
        }
      });
      // glass lift beside the stairs (to every floor and the roof)
      if (H.lift) {
        const lh = n * FH + 2.6;
        [[0.9, 0], [-0.9, 0], [0, 0.9]].forEach(function (q) { bx("glass", q[1] ? 1.8 : 0.05, lh, q[1] ? 0.05 : 1.8, H.lift.a + q[0], P + lh / 2, H.lift.b + q[1]); });
        for (let k = 0; k <= n; k++) { bx("steel", 1.9, 0.08, 1.9, H.lift.a, P + k * FH + 0.04, H.lift.b); bx("light", 0.3, 0.05, 0.3, H.lift.a, P + k * FH + 2.4, H.lift.b); }
        [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]].forEach(function (q) { bx("mull", 0.08, lh, 0.08, H.lift.a + q[0], P + lh / 2, H.lift.b + q[1]); });
      }
      // roof: terrace with loungers and plants, helipad with lights
      const top = R[n - 1], ry = lw(n);
      const hpA = top.a0 + 6.2, hpB = top.b0 + 6.2;
      bx("pad", 11.5, 0.06, 11.5, hpA, ry + 0.03, hpB);
      for (let q = 0; q < 12; q++) { const an = q / 12 * Math.PI * 2; bx("light", 0.2, 0.1, 0.2, hpA + Math.cos(an) * 5.4, ry + 0.1, hpB + Math.sin(an) * 5.4); }
      if (top.a1 - well.a1 > 2.5 || well.a0 - (top.a0 + 12.5) > 2.5) {
        const la = well.a0 - (top.a0 + 12.5) > 2.5 ? (top.a0 + 12.5 + well.a0) / 2 : (well.a1 + top.a1) / 2;
        for (let q = 0; q < 2; q++) { bx("bed", 0.8, 0.3, 2, la - 0.6 + q * 1.2, ry + 0.3, top.b0 + 2); }
        bx("plant", 0.7, 1.4, 0.7, la, ry + 0.7, top.b0 + 4);
      }
      bx("steel", 1.2, 0.9, 1.2, (well.a0 + well.a1) / 2, ry + 0.45, top.b1 - 0.9 > well.b1 + 0.8 ? top.b1 - 0.9 : well.b0 - 1.2);
      E.helipad = { a: hpA, b: hpB, y: ry };
      // merge per material
      Object.keys(lists).forEach(function (k) {
        const m = BABYLON.Mesh.MergeMeshes(lists[k], true, true); if (!m) return;
        m.material = palMat(k, E.style); m.receiveShadows = true; m.freezeWorldMatrix(); chunkAt(m).meshes.push(m);
        if (k !== "light" && k !== "glass" && k !== "rail" && k !== "water") (window.__lateShadow = window.__lateShadow || []).push(m);
      });
      // ----- moving parts: sliding gate and roll-up garage door -----
      const gl = [];
      for (let k = 0; k < 15; k++) { const s1 = BABYLON.MeshBuilder.CreateBox("esGateS", { width: 0.5, height: 2.2, depth: 0.12 }, scene); s1.position.set(-3.75 + k * 0.53, 1.2, 0); gl.push(s1); }
      const r1 = BABYLON.MeshBuilder.CreateBox("esGateR", { width: 8, height: 0.12, depth: 0.14 }, scene); r1.position.set(0, 2.3, 0); gl.push(r1);
      const gate = BABYLON.Mesh.MergeMeshes(gl, true, true); gate.material = M.gate;
      const gp = E.L(E.gate.a, E.gate.b); gate.position.set(gp[0], P, gp[1]); gate.rotation.y = -th; gate._p0 = [gp[0], gp[1]];
      const dT = noiseTex("esDoorT" + E.id, 256, [200, 202, 205], 8, function (ctx, s2) { for (let k = 0; k < 16; k++) { ctx.fillStyle = "rgba(0,0,0,0.25)"; ctx.fillRect(0, k * 16 + 13, s2, 3); } });
      const dm = pbr("esDoorM" + E.id, C3(1, 1, 1), 0.45, 0.5); dm.albedoTexture = dT; dm.emissiveColor = C3(0.08, 0.08, 0.08);
      let door = null;
      if (E.door) { door = BABYLON.MeshBuilder.CreateBox("esDoor", { width: 7.6, height: 3.4, depth: 0.12 }, scene); door.material = dm;
        const dp = E.L(E.door.a, E.door.b - 0.3); door.position.set(dp[0], F + 1.7, dp[1]); door.rotation.y = -th; door._y0 = door.position.y; }
      [gate, door].filter(Boolean).forEach(function (m) { chunkOf(m.position.x, m.position.z).meshes.push(m); (window.__lateShadow = window.__lateShadow || []).push(m); });
      estateFx.push({ E: E, gate: gate, door: door, g: 0, d: 0, cars: false });
    });
  })();
  // gates slide open and garage doors roll up when you come close; parked cars appear when you get near
  const ESTATE_CARS = ["ghost", "rrsport", "escalade", "m5cs", "gSport", "cyber", "gCoupe", "vulkan", "gblack"];
  function estateTick(dt) {
    if (!estateFx.length) return;
    const px = mode === "car" ? st.x : pl.x, pz = mode === "car" ? st.z : pl.z, py = mode === "car" ? st.y : pl.y;
    for (let i = 0; i < estateFx.length; i++) {
      const X = estateFx[i], E = X.E;
      const far = Math.abs(px - E.x) > 160 || Math.abs(pz - E.z) > 160;
      if (far && X.g === 0 && X.d === 0 && !(X.carNodes && X.carsOn)) continue;
      const g = E.L(E.gate.a, E.gate.b), d = E.door ? E.L(E.door.a, E.door.b) : g;
      const gW = Math.hypot(px - g[0], pz - g[1]) < 16 ? 1 : 0;
      const dW = Math.hypot(px - d[0], pz - d[1]) < 14 && py < E.P - 0.5 ? 1 : 0;
      X.g += Math.max(-dt * 0.6, Math.min(dt * 0.6, gW - X.g));
      X.d += Math.max(-dt * 0.5, Math.min(dt * 0.5, dW - X.d));
      X.gate.position.x = X.gate._p0[0] + E.c * X.g * 8.3; X.gate.position.z = X.gate._p0[1] + E.s * X.g * 8.3;     // slides along the wall
      if (X.door) { X.door.position.y = X.door._y0 + X.d * 2.75; X.door.scaling.y = 1 - X.d * 0.85; }
      const gOpen = X.g > 0.85, dOpen = X.d > 0.85;
      E.gateCol.hw = gOpen ? 0.01 : (E.r % 2 ? 0.35 : 4); E.gateCol.hd = gOpen ? 0.01 : (E.r % 2 ? 4 : 0.35);
      if (E.doorCol) { E.doorCol.hw = dOpen ? 0.01 : (E.r % 2 ? 0.25 : 3.8); E.doorCol.hd = dOpen ? 0.01 : (E.r % 2 ? 3.8 : 0.25); }
      // parked cars in the garage, loaded the first time you come close
      if (X.carNodes) { const on = !far; if (X.carsOn !== on) { X.carsOn = on; X.carNodes.forEach(function (n) { n.setEnabled(on); }); } }
      if (!X.cars && !far && E.pad) {
        // a helicopter waits on the pad in the yard: walk up and FLY
        const hp = E.L(E.pad.a, E.pad.b), spot = { key: "dauphin", x: hp[0], z: hp[1], h: -E.r * Math.PI / 2, y: E.P + 0.15, o: null };
        borrowSpots.push(spot);
        libSpawn("dauphin").then(function (o) { o.node.position.set(hp[0], E.P + 0.15, hp[1]); o.node.rotation.y = spot.h; spot.o = o; if (spot === tempSpot) o.node.setEnabled(false); }).catch(function () {});
      }
      if (!X.cars && !far) {
        X.cars = true; X.carNodes = []; X.carsOn = true;
        let n = 0;
        E.bays.forEach(function (q, k) {
          if (k % 2 || n >= 7) return; n++;
          const key = ESTATE_CARS[(k + E.style * 3) % ESTATE_CARS.length], p = E.L(q[0], q[1]);
          W.addCollider({ x: p[0], z: p[1], hw: E.r % 2 ? 2.3 : 1, hd: E.r % 2 ? 1 : 2.3, kind: "pillar", top: E.P - E.dig + 1.6 });
          setTimeout(function () { libSpawn(key).then(function (o) { o.node.position.set(p[0], E.P - E.dig + 0.06, p[1]); o.node.rotation.y = -E.r * Math.PI / 2 + q[2]; X.carNodes.push(o.node); o.node.setEnabled(X.carsOn); }).catch(function () {}); }, 300 * k);
        });
      }
    }
  }
  // under the deck the camera stays below the ceiling and inside the walls
  function nearLift() {
    if (mode !== "foot" || !W.ESTATES) return null;
    for (let i = 0; i < W.ESTATES.length; i++) {
      const E = W.ESTATES[i]; if (!E.home || !E.home.lift || Math.abs(pl.x - E.x) > 60 || Math.abs(pl.z - E.z) > 60) continue;
      const p = E.L(E.home.lift.a, E.home.lift.b);
      if (Math.hypot(pl.x - p[0], pl.z - p[1]) < 1.6 && pl.y > E.P - 0.5) return E;
    }
    return null;
  }
  function openLift(E) {
    const n = E.home.R.length; let h = "";
    for (let k = n; k >= 0; k--) h += "<button data-fl='" + k + "' style='margin:3px;min-width:70px'>" + (k === n ? "ROOF 🚁" : k === 0 ? "GROUND" : "FLOOR " + k) + "</button>";
    info("🛗 Lift", "<div style='text-align:center'>" + h + "</div>");
    document.getElementById("minfoB").querySelectorAll("[data-fl]").forEach(function (b) {
      b.onclick = function () {
        const k = +b.dataset.fl; document.getElementById("menuinfo").style.display = "none";
        const fade = document.getElementById("fade"); fade.textContent = "🛗"; fade.style.opacity = 1;
        setTimeout(function () { const p = E.L(E.home.lift.a, E.home.lift.b - 1.6); pl.x = p[0]; pl.z = p[1]; pl.y = E.P + k * W.HOUSE_FH; pl.vy = 0; pl.air = false; person.position.set(pl.x, pl.y, pl.z); fade.style.opacity = 0; }, 600);
      };
    });
  }
  function estateCam(py, T) {
    const MP = W.mall && W.mall.park;
    if (MP && py < MP.G - 2 && pl.x > MP.R.x0 && pl.x < MP.R.x1 && pl.z > MP.R.z0 && pl.z < MP.R.z1) {
      T.y = Math.min(T.y, MP.G - 0.8); T.x = Math.max(MP.R.x0 + 1, Math.min(MP.R.x1 - 1, T.x)); T.z = Math.max(MP.R.z0 + 1, Math.min(W.mall.z + W.mall.d / 2 - 1, T.z)); camera.minZ = 0.1; return;
    }
    if (typeof yachtCam === "function" && yachtCam(py, T)) return;
    if (W.CASINO && inCasino()) { const C = W.CASINO; T.y = Math.min(T.y, C.ceil - 0.8); T.x = Math.max(C.bx0 + 0.8, Math.min(C.bx1 - 0.8, T.x)); T.z = Math.max(C.bz0 + 0.8, Math.min(C.bz1 - 0.8, T.z)); camera.minZ = 0.1; }
    if (!estateFx.length) return;
    for (let i = 0; i < estateFx.length; i++) {
      const E = estateFx[i].E;
      // inside the house: the camera stays under the ceiling of the floor you are on
      if (E.home && mode === "foot") {
        const dx = pl.x - E.x, dz = pl.z - E.z, la = dx * E.c + dz * E.s, lb = -dx * E.s + dz * E.c, k = Math.round((py - E.P) / W.HOUSE_FH);
        const r = E.home.R[k];
        if (r && k >= 0 && Math.abs(py - E.P - k * W.HOUSE_FH) < 0.6 && la > r.a0 && la < r.a1 && lb > r.b0 && lb < r.b1) {
          const y0 = E.P + k * W.HOUSE_FH; T.y = Math.max(y0 + 0.6, Math.min(y0 + W.HOUSE_FH - 0.7, T.y));
          const tx = T.x - E.x, tz = T.z - E.z; let ta = tx * E.c + tz * E.s, tb = -tx * E.s + tz * E.c;
          ta = Math.max(r.a0 + 0.3, Math.min(r.a1 - 0.3, ta)); tb = Math.max(r.b0 + 0.3, Math.min(r.b1 - 0.3, tb));
          T.x = E.x + ta * E.c - tb * E.s; T.z = E.z + ta * E.s + tb * E.c;
          camera.minZ = 0.05;
          continue;
        }
      }
      if (py > E.P - 1.2 || Math.abs(T.x - E.x) > E.A + 20 || Math.abs(T.z - E.z) > E.A + 20) continue;
      T.y = Math.min(T.y, E.P - 0.8);
      T.x = Math.max(E.x - E.A + 0.6, Math.min(E.x + E.A - 0.6, T.x)); T.z = Math.max(E.z - E.A + 0.6, Math.min(E.z + E.A - 0.6, T.z));
    }
  }

  // ---------- Wolf Casino: cream stone and gold building, glass front, giant sign, hotel tower; inside a gaming hall ----------
  (function () {
    const C = W.CASINO; if (!C) return;
    const C3 = function (r, g, b) { return new BABYLON.Color3(r, g, b); };
    const Y = C.y, FY = C.floorY, H = C.H, lists = {};
    const em = function (name, col) { const m = new BABYLON.StandardMaterial(name, scene); m.emissiveColor = col; m.disableLighting = true; return m; };
    const M = {
      stone: pbr("caStone", C3(0.93, 0.89, 0.8), 0.6), gold: pbr("caGold", C3(1, 0.78, 0.36), 0.25, 1), dark: pbr("caDark", C3(0.06, 0.06, 0.07), 0.3, 0.4),
      glass: pbr("caGlass", C3(0.55, 0.62, 0.7), 0.05, 0.5), carpet: pbr("caCarpet", C3(1, 1, 1), 0.95), felt: pbr("caFelt", C3(0.05, 0.38, 0.2), 0.95),
      wood: pbr("caWood", C3(0.3, 0.12, 0.06), 0.35), leather: pbr("caLeather", C3(0.42, 0.06, 0.08), 0.55), marble: pbr("caMarble", C3(1, 1, 1), 0.12),
      ceil: pbr("caCeil", C3(0.16, 0.1, 0.08), 0.6), screen: em("caScreen", C3(0.3, 0.6, 1)), screen2: em("caScreen2", C3(1, 0.35, 0.7)), glow: em("caGlow", C3(1, 0.8, 0.45)),
      neon: em("caNeon", C3(0.6, 0.35, 1)), white: em("caWhite", C3(1, 1, 1)), crystal: em("caCrystal", C3(1, 0.95, 0.85)), water: pbr("caWater", C3(0.3, 0.75, 0.9), 0.02, 0.1),
      bottles: em("caBottles", C3(0.9, 0.55, 0.2)), tile: pbr("caTile", C3(0.85, 0.82, 0.76), 0.3)
    };
    M.glass.alpha = 0.45; M.glass.backFaceCulling = false; M.water.alpha = 0.6;
    usePh(M.marble, "marble_01", 6, 6); M.marble.roughness = 0.1; usePh(M.tile, "rectangular_paving", 10, 10);
    usePh(M.stone, "beige_wall_001", 8, 2); M.stone.albedoColor = C3(1.25, 1.2, 1.1);
    // hotel tower: reflective curtain wall with offices behind the glass
    M.tglass = pbr("caTGlass", C3(1, 1, 1), 0.12, 0.55); M.tglass.albedoTexture = glassOfficeTex("caTowerGlass", false);
    M.tglass.albedoTexture.wrapU = M.tglass.albedoTexture.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE; M.tglass.albedoTexture.uScale = 2.7; M.tglass.albedoTexture.vScale = 11;
    M.tglass.emissiveTexture = M.tglass.albedoTexture; M.tglass.emissiveColor = C3(0.08, 0.08, 0.08);
    // carpet: deep purple with a gold diamond pattern
    M.carpet.albedoTexture = noiseTex("caCarpetT", 256, [58, 20, 52], 6, function (ctx, s2) {
      ctx.strokeStyle = "rgba(214,170,80,0.9)"; ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const cx = i * 64 + 32, cy = j * 64 + 32; ctx.beginPath(); ctx.moveTo(cx, cy - 22); ctx.lineTo(cx + 22, cy); ctx.lineTo(cx, cy + 22); ctx.lineTo(cx - 22, cy); ctx.closePath(); ctx.stroke(); ctx.fillStyle = "rgba(150,40,70,0.8)"; ctx.fillRect(cx - 4, cy - 4, 8, 8); }
    });
    M.carpet.albedoTexture.uScale = 40; M.carpet.albedoTexture.vScale = 28;
    // felt with roulette / card markings
    M.felt.albedoTexture = noiseTex("caFeltT", 256, [16, 100, 52], 6, function (ctx, s2) { ctx.strokeStyle = "rgba(240,230,200,0.8)"; ctx.lineWidth = 2; ctx.strokeRect(10, 10, 236, 236); for (let k = 0; k < 12; k++) { ctx.fillStyle = k % 2 ? "rgba(170,20,20,0.85)" : "rgba(20,20,20,0.85)"; ctx.fillRect(130 + (k % 3) * 36, 30 + Math.floor(k / 3) * 40, 34, 38); } ctx.beginPath(); ctx.arc(70, 128, 50, 0, 7); ctx.stroke(); });
    const bx = function (k, w, h, d, x, y, z, ry) { const m = BABYLON.MeshBuilder.CreateBox("ca", { width: w, height: h, depth: d }, scene); m.position.set(x, y, z); if (ry) m.rotation.y = ry; (lists[k] = lists[k] || []).push(m); return m; };
    const cyl = function (k, d, h, x, y, z, t) { const m = BABYLON.MeshBuilder.CreateCylinder("cac", { diameter: d, height: h, tessellation: t || 20 }, scene); m.position.set(x, y, z); (lists[k] = lists[k] || []).push(m); return m; };
    const x0 = C.bx0, x1 = C.bx1, z0 = C.bz0, z1 = C.bz1, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, W2 = x1 - x0, D2 = z1 - z0;
    // ----- outside -----
    bx("tile", C.x1 - C.x0, 0.2, C.z1 - C.z0, (C.x0 + C.x1) / 2, Y - 0.02, (C.z0 + C.z1) / 2);
    // walls (stone), gold bands, a glass front between stone towers on the corners
    bx("stone", W2, H, 0.8, cx, Y + H / 2, z0); bx("stone", W2, H, 0.8, cx, Y + H / 2, z1); bx("stone", 0.8, H, D2, x1, Y + H / 2, cz);
    bx("stone", 0.8, H, -382.6 - z0, x0, Y + H / 2, (z0 + -382.6) / 2); bx("stone", 0.8, H, z1 - -363.4, x0, Y + H / 2, (z1 + -363.4) / 2);
    bx("stone", 0.8, H - 4.2, 19.2, x0, Y + 4.2 + (H - 4.2) / 2, -373);                      // over the doors
    bx("glass", 0.1, 4, 6.4, x0 - 0.2, Y + 2.2, -373);
    [[x0, z0], [x0, z1], [x1, z0], [x1, z1]].forEach(function (q) { bx("stone", 8, H + 4, 8, q[0], Y + (H + 4) / 2, q[1]); bx("gold", 8.3, 0.5, 8.3, q[0], Y + H + 4, q[1]); });
    [0.35, 0.68, 1].forEach(function (f) { bx("gold", W2 + 1, 0.35, 0.3, cx, Y + H * f, z0 - 0.45); bx("gold", W2 + 1, 0.35, 0.3, cx, Y + H * f, z1 + 0.45); bx("gold", 0.3, 0.35, D2 + 1, x0 - 0.45, Y + H * f, cz); bx("gold", 0.3, 0.35, D2 + 1, x1 + 0.45, Y + H * f, cz); });
    // tall glass panels with gold fins on the front (west) wall
    for (let z = z0 + 8; z <= z1 - 8; z += 6) { if (Math.abs(z - -373) < 12) continue; bx("glass", 0.12, H - 5, 4.8, x0 - 0.5, Y + 5 + (H - 5) / 2 - 0.5, z); bx("gold", 0.4, H - 4, 0.25, x0 - 0.6, Y + 4 + (H - 4) / 2, z + 3); }
    // roof
    bx("dark", W2, 0.6, D2, cx, Y + H + 0.3, cz);
    // grand canopy over the drop-off with gold columns and a lit edge
    bx("stone", 26, 1.2, 34, x0 - 13, Y + 7.5, -373); bx("glow", 26.4, 0.2, 34.4, x0 - 13, Y + 6.85, -373);
    [[-386], [-360]].forEach(function (q) { [x0 - 24, x0 - 12].forEach(function (x) { cyl("gold", 1.1, 7, x, Y + 3.5, q[0]); }); });
    bx("gold", 0.6, 0.6, 34.4, x0 - 26, Y + 8.2, -373);
    // giant sign "WOLF CASINO" on the canopy and on the roof, glowing diamond on top
    const sign = new BABYLON.DynamicTexture("caSignT", { width: 1024, height: 256 }, scene, true), sc = sign.getContext();
    sc.fillStyle = "#120a14"; sc.fillRect(0, 0, 1024, 256); sc.font = "bold 150px Georgia, serif"; sc.textAlign = "center"; sc.textBaseline = "middle";
    sc.shadowColor = "#ffcf6b"; sc.shadowBlur = 30; sc.fillStyle = "#ffd37a"; sc.fillText("WOLF CASINO", 512, 120); sc.shadowBlur = 0;
    sc.strokeStyle = "#ffd37a"; sc.lineWidth = 8; sc.strokeRect(12, 12, 1000, 232); sign.update();
    const signM = new BABYLON.StandardMaterial("caSignM", scene); signM.emissiveTexture = sign; signM.diffuseColor = C3(0, 0, 0); signM.disableLighting = true;
    [[x0 - 26.5, Y + 10.5, -373, 30, 7.5, -Math.PI / 2], [x0 + 6, Y + H + 5, -373, 48, 12, -Math.PI / 2]].forEach(function (q) {
      const p = BABYLON.MeshBuilder.CreatePlane("caSign", { width: q[3], height: q[4], sideOrientation: BABYLON.Mesh.DOUBLESIDE, backUVs: new BABYLON.Vector4(1, 0, 0, 1) }, scene);
      p.position.set(q[0], q[1], q[2]); p.rotation.y = -q[5]; p.material = signM; chunkOf(q[0], q[2]).meshes.push(p);
    });
    bx("gold", 1, 9, 50, x0 + 6, Y + H + 4.5 - 6, -373);
    const dia = BABYLON.MeshBuilder.CreatePolyhedron("caDiamond", { type: 1, size: 4 }, scene); dia.scaling.y = 1.4; dia.position.set(x1 - 4, Y + H + 12, z1 - 4); dia.material = M.neon; chunkOf(dia.position.x, dia.position.z).meshes.push(dia);
    C.diamond = dia;
    // hotel tower at the back: glass with gold fins, lit crown
    const tx = x1 - 20, tz = z0 + 18, th2 = 78;
    bx("tglass", 32, th2, 28, tx, Y + H + th2 / 2, tz); bx("stone", 33, 1, 29, tx, Y + H + th2, tz); bx("glow", 33.2, 0.4, 29.2, tx, Y + H + th2 + 0.7, tz);
    for (let k = 0; k < 9; k++) { bx("gold", 0.35, th2, 0.6, tx - 16 + k * 4, Y + H + th2 / 2, tz - 14.2); bx("gold", 0.35, th2, 0.6, tx - 16 + k * 4, Y + H + th2 / 2, tz + 14.2); }
    // gold light lines up the tower corners and round the casino roof, warm uplights on the stone walls
    [[-16, -14], [16, -14], [-16, 14], [16, 14]].forEach(function (q) { bx("glow", 0.25, th2, 0.25, tx + q[0], Y + H + th2 / 2, tz + q[1]); });
    bx("glow", W2 + 1.2, 0.2, 0.2, cx, Y + H + 0.6, z0 - 0.6); bx("glow", W2 + 1.2, 0.2, 0.2, cx, Y + H + 0.6, z1 + 0.6); bx("glow", 0.2, 0.2, D2 + 1.2, x0 - 0.6, Y + H + 0.6, cz); bx("glow", 0.2, 0.2, D2 + 1.2, x1 + 0.6, Y + H + 0.6, cz);
    for (let z = z0 + 8; z <= z1 - 8; z += 6) if (Math.abs(z - -373) >= 12) bx("glow", 0.3, 0.3, 1.2, x0 - 0.9, Y + 0.3, z + 3);
    // fountain with jets and a diamond on a plinth
    const Fo = C.fountain;
    cyl("stone", Fo.r * 2 + 1, 0.9, Fo.x, Y + 0.45, Fo.z, 40); cyl("water", Fo.r * 2 - 0.4, 0.1, Fo.x, Y + 0.85, Fo.z, 40);
    cyl("stone", 3, 1.8, Fo.x, Y + 1.2, Fo.z); cyl("gold", 2, 0.4, Fo.x, Y + 2.3, Fo.z);
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; cyl("water", 0.18, 2.8, Fo.x + Math.cos(a) * (Fo.r - 1.5), Y + 2.2, Fo.z + Math.sin(a) * (Fo.r - 1.5), 6); }
    const dia2 = BABYLON.MeshBuilder.CreatePolyhedron("caDia2", { type: 1, size: 1.4 }, scene); dia2.scaling.y = 1.5; dia2.position.set(Fo.x, Y + 4.3, Fo.z); dia2.material = M.crystal; chunkOf(Fo.x, Fo.z).meshes.push(dia2); C.diamond2 = dia2;
    // red carpet to the doors and gold rope posts
    bx("leather", 14, 0.03, 6, x0 - 7, Y + 0.12, -373);
    for (let k = 0; k < 6; k++) [-376.5, -369.5].forEach(function (z) { cyl("gold", 0.18, 1, x0 - 13 + k * 2.4, Y + 0.6, z, 8); });
    // ----- inside: marble entrance, carpet, coffered ceiling with chandeliers, gold columns -----
    bx("marble", 22, 0.06, D2 - 2, x0 + 11.5, FY - 0.03, cz); bx("carpet", W2 - 24, 0.06, D2 - 2, cx + 11, FY - 0.03, cz);
    bx("stone", W2 - 1, 0.3, D2 - 1, cx, Y + 0.15, cz);
    bx("ceil", W2 - 1, 0.2, D2 - 1, cx, C.ceil + 0.1, cz);
    for (let x = x0 + 12; x < x1 - 6; x += 12) bx("gold", 0.3, 0.5, D2 - 2, x, C.ceil - 0.25, cz);
    for (let z = z0 + 12; z < z1 - 6; z += 12) bx("gold", W2 - 2, 0.5, 0.3, cx, C.ceil - 0.25, z);
    // chandeliers: gold ring with crystal drops
    for (let x = x0 + 30; x < x1 - 10; x += 30) [-395, -351].forEach(function (z) {
      cyl("gold", 4, 0.25, x, C.ceil - 1.6, z, 24); cyl("crystal", 3.6, 0.15, x, C.ceil - 1.75, z, 24);
      for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; bx("crystal", 0.08, 0.9 + (k % 3) * 0.3, 0.08, x + Math.cos(a) * 1.8, C.ceil - 2.3, z + Math.sin(a) * 1.8); }
      bx("gold", 0.05, 1.4, 0.05, x, C.ceil - 0.8, z);
    });
    C.cols.forEach(function (q) { cyl("gold", 1.4, 8, q[0], FY + 4, q[1], 16); cyl("dark", 1.8, 0.5, q[0], FY + 0.25, q[1], 16); });
    // slot machines: cabinet, glowing screen, stool
    C.slots.forEach(function (q, i) {
      const fz = Math.cos(q[2]);                               // +1 faces +z, -1 faces -z
      bx("dark", 1.6, 1.9, 0.9, q[0], FY + 0.95, q[1]); bx(i % 3 ? "screen" : "screen2", 1.3, 0.9, 0.05, q[0], FY + 1.4, q[1] + fz * 0.46);
      bx("gold", 1.6, 0.12, 0.92, q[0], FY + 1.95, q[1]); bx("glow", 1.2, 0.25, 0.05, q[0], FY + 2.15, q[1] + fz * 0.3);
      cyl("leather", 0.5, 0.08, q[0], FY + 0.7, q[1] + fz * 1.1, 12); cyl("gold", 0.08, 0.66, q[0], FY + 0.35, q[1] + fz * 1.1, 6);
    });
    // roulette and blackjack tables with chairs, the dealer side has a small gold lamp
    C.roulette.concat(C.blackjack).forEach(function (q, i) {
      const rou = i < C.roulette.length;
      bx("wood", 4.6, 0.85, 2.4, q[0], FY + 0.43, q[1]); bx("felt", 4.3, 0.04, 2.1, q[0], FY + 0.87, q[1]);
      if (rou) { cyl("wood", 1.2, 0.18, q[0] - 1.4, FY + 0.95, q[1], 24); cyl("gold", 0.3, 0.25, q[0] - 1.4, FY + 1.05, q[1], 8); }
      for (let k = 0; k < 5; k++) { const sx = q[0] - 1.8 + k * 0.9; cyl("leather", 0.5, 0.5, sx, FY + 0.45, q[1] + 1.6, 12); bx("leather", 0.5, 0.6, 0.1, sx, FY + 0.95, q[1] + 1.85); }
      bx("glow", 4.6, 0.1, 0.4, q[0], C.ceil - 3, q[1]);
    });
    // bar: marble counter, gold foot rail, lit back shelves with bottles, stools
    const Bq = C.bar;
    bx("wood", Bq.w, 1.1, Bq.d, Bq.x, FY + 0.55, Bq.z); bx("marble", Bq.w + 0.4, 0.06, Bq.d + 0.4, Bq.x, FY + 1.13, Bq.z);
    bx("bottles", 0.5, 2.2, Bq.d - 4, Bq.x, FY + 2.3, Bq.z); bx("neon", Bq.w + 0.6, 0.12, Bq.d + 0.6, Bq.x, FY + 0.05, Bq.z);
    for (let k = 0; k < 8; k++) [-1, 1].forEach(function (sd) { cyl("leather", 0.45, 0.08, Bq.x + sd * (Bq.w / 2 + 0.8), FY + 0.8, Bq.z - Bq.d / 2 + 1.5 + k * 2.6, 12); cyl("gold", 0.07, 0.78, Bq.x + sd * (Bq.w / 2 + 0.8), FY + 0.39, Bq.z - Bq.d / 2 + 1.5 + k * 2.6, 6); });
    // cashier cage with gold bars, VIP room behind glass with sofas and a poker table
    const Cq = C.cashier;
    bx("wood", 0.5, 1.2, Cq.d, Cq.x - 3.6, FY + 0.6, Cq.z); for (let k = 0; k < 16; k++) bx("gold", 0.06, 1.8, 0.06, Cq.x - 3.6, FY + 2.1, Cq.z - Cq.d / 2 + 0.5 + k);
    bx("glow", 0.1, 0.6, Cq.d, Cq.x - 3.7, FY + 3.3, Cq.z);
    const V = C.vip;
    bx("glass", 0.1, 7.6, -402 - V.z0, V.x0, FY + 3.8, (V.z0 + -402) / 2); bx("glass", V.x1 - V.x0 - 2, 7.6, 0.1, (V.x0 + V.x1) / 2 + 1, FY + 3.8, V.z1);
    bx("wood", 5, 0.85, 2.6, (V.x0 + V.x1) / 2, FY + 0.43, (V.z0 + V.z1) / 2); bx("felt", 4.7, 0.04, 2.3, (V.x0 + V.x1) / 2, FY + 0.87, (V.z0 + V.z1) / 2);
    bx("leather", 8, 0.5, 1.2, (V.x0 + V.x1) / 2, FY + 0.25, V.z0 + 2); bx("leather", 8, 0.9, 0.3, (V.x0 + V.x1) / 2, FY + 0.6, V.z0 + 1.5);
    // neon lines along the walls inside
    bx("neon", W2 - 2, 0.12, 0.1, cx, FY + 5.5, z0 + 0.5); bx("neon", W2 - 2, 0.12, 0.1, cx, FY + 5.5, z1 - 0.5); bx("neon", 0.1, 0.12, D2 - 2, x1 - 0.5, FY + 5.5, cz);
    // merge per material
    Object.keys(lists).forEach(function (k) {
      const m = BABYLON.Mesh.MergeMeshes(lists[k], true, true); if (!m) return;
      m.material = M[k]; m.receiveShadows = true; m.freezeWorldMatrix(); chunkAt(m).meshes.push(m);
      if (["stone", "dark", "wood", "gold"].indexOf(k) >= 0) (window.__lateShadow = window.__lateShadow || []).push(m);
    });
    if (W._palm) { C.palms.forEach(function (q, i) { W._palm(q[0], q[1], 9 + (i % 3), 0.3, i * 1.7 + 0.5, Y + 0.1); }); W._flushPalms(); }
  })();
  // the casino: diamonds turn, slots and roulette (you play with gold you earned in the game)
  function casinoTick(dt) {
    const C = W.CASINO; if (!C || !C.diamond) return;
    if (Math.abs(me().x - 330) > 400 || Math.abs(me().z + 373) > 400) return;
    C.diamond.rotation.y += dt * 0.6; C.diamond2.rotation.y -= dt * 0.9;
  }
  function inCasino() { const C = W.CASINO; if (!C || mode !== "foot") return false; return pl.x > C.bx0 && pl.x < C.bx1 && pl.z > C.bz0 && pl.z < C.bz1 && pl.y < C.floorY + 2; }
  function nearCasinoGame() {
    const C = W.CASINO; if (!inCasino()) return null;
    for (let i = 0; i < C.slots.length; i++) { const q = C.slots[i], fz = Math.cos(q[2]); if (Math.hypot(pl.x - q[0], pl.z - (q[1] + fz * 1.2)) < 1.2) return { kind: "slots" }; }
    for (let i = 0; i < C.roulette.length; i++) { const q = C.roulette[i]; if (Math.abs(pl.x - q[0]) < 3 && Math.abs(pl.z - q[1]) < 2.8) return { kind: "roulette" }; }
    for (let i = 0; i < C.blackjack.length; i++) { const q = C.blackjack[i]; if (Math.abs(pl.x - q[0]) < 3 && Math.abs(pl.z - q[1]) < 2.8) return { kind: "cards" }; }
    return null;
  }
  function openCasinoGame(g) {
    const draw = function (msg) {
      const bets = [100, 1000, 5000];
      const title = g.kind === "slots" ? "🎰 Wolf Slots" : g.kind === "roulette" ? "🎡 Roulette" : "🃏 High Card";
      let body = "<div class='row'><span><b>Cash</b></span><span>" + money(save.gold) + "</span></div>";
      if (msg) body += "<div class='row'><span>" + msg + "</span></div>";
      if (g.kind === "roulette") body += "<div class='row'><span>Bet on</span><span>" + bets.map(function (b) { return "<button data-b='" + b + "' data-c='red'>🔴 " + b + "</button> <button data-b='" + b + "' data-c='black'>⚫ " + b + "</button>"; }).join("<br>") + "</span></div>";
      else body += "<div class='row'><span>Bet</span><span>" + bets.map(function (b) { return "<button data-b='" + b + "'>" + b + "</button>"; }).join(" ") + "</span></div>";
      body += "<div class='row'><span><small>Play money only: gold you earn in the game. It can't be bought or cashed out.</small></span></div>";
      info(title, body);
      document.getElementById("minfoB").querySelectorAll("[data-b]").forEach(function (b) {
        b.onclick = function () {
          const bet = +b.dataset.b; if (save.gold < bet) { draw("Not enough cash"); return; }
          save.gold -= bet; let win = 0, txt = "";
          if (g.kind === "slots") {
            const sym = ["🍒", "🍋", "🔔", "💎", "🐺", "7️⃣"], r = [0, 1, 2].map(function () { return sym[(Math.random() * sym.length) | 0]; });
            if (r[0] === r[1] && r[1] === r[2]) win = bet * (r[0] === "🐺" ? 20 : r[0] === "💎" ? 12 : 8); else if (r[0] === r[1] || r[1] === r[2]) win = bet * 1.5;
            txt = "<span style='font-size:28px'>" + r.join(" ") + "</span>";
          } else if (g.kind === "roulette") {
            const n = (Math.random() * 37) | 0, col = n === 0 ? "green" : (n % 2 ? "red" : "black");
            if (col === b.dataset.c) win = bet * 2;
            txt = "Ball on <b>" + n + "</b> " + (col === "red" ? "🔴" : col === "black" ? "⚫" : "🟢");
          } else {
            const you = 2 + ((Math.random() * 13) | 0), dealer = 2 + ((Math.random() * 13) | 0), nm = function (v) { return ["", "", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"][v]; };
            if (you > dealer) win = bet * 2; else if (you === dealer) win = bet;
            txt = "You " + nm(you) + " · Dealer " + nm(dealer);
          }
          win = Math.round(win); save.gold += win; writeSave(); updateHud();
          draw(txt + (win > bet ? " — <b>You win " + money(win) + "!</b>" : win === bet ? " — money back" : " — no luck"));
        };
      });
    };
    draw("");
  }
  // ---------- Wolf Army Base (GTA 5 Fort Zancudo style) ----------
  (function () {
    const A = W.ARMY; if (!A) return;
    const y = A.h;
    const B = function (w, h, d, x, yy, z, list, ry) { const b = BABYLON.MeshBuilder.CreateBox("ab", { width: w, height: h, depth: d }, scene); b.position.set(x, yy, z); if (ry) b.rotation.y = ry; list.push(b); return b; };
    const merge = function (list, mat, name) { if (!list.length) return null; const m = BABYLON.Mesh.MergeMeshes(list, true, true); m.name = name || "army"; m.material = mat; m.receiveShadows = true; m.freezeWorldMatrix(); chunkOf(m.position.x || A.x0 + 300, m.position.z || A.z0 + 200).meshes.push(m); return m; };
    const armyGreen = pbr("armyGreen", new BABYLON.Color3(0.24, 0.29, 0.2), 0.75, 0.15);
    const armyTan = pbr("armyTan", new BABYLON.Color3(0.62, 0.56, 0.42), 0.85);
    const metal = pbr("armyMetal", new BABYLON.Color3(0.5, 0.53, 0.55), 0.45, 0.75);
    usePh(metal, "corrugated_iron", 6, 3);
    const dark = pbr("armyDark", new BABYLON.Color3(0.08, 0.09, 0.1), 0.6, 0.4);
    const glass = pbr("armyGlass", new BABYLON.Color3(0.2, 0.32, 0.4), 0.05, 0.9);
    const white = pbr("armyWhite", new BABYLON.Color3(0.9, 0.9, 0.88), 0.6);
    const yel = pbr("armyYel", new BABYLON.Color3(0.9, 0.7, 0.1), 0.6);
    // runway (along z, by the east fence), taxiway and apron
    const R = A.runway, T = A.taxi;
    const rwM = pbr("armyRw", new BABYLON.Color3(1, 1, 1), 0.85);
    rwM.albedoTexture = noiseTex("armyRwTex", 512, [48, 49, 52], 18, function (ctx, s2) {
      ctx.fillStyle = "#eeeeee"; ctx.fillRect(s2 * 0.48, 0, s2 * 0.04, s2 * 0.5);
      ctx.fillRect(s2 * 0.03, 0, s2 * 0.015, s2); ctx.fillRect(s2 * 0.955, 0, s2 * 0.015, s2);
    });
    rwM.albedoTexture.vScale = R.len / 60; rwM.zOffset = -2;
    const rw = BABYLON.MeshBuilder.CreateGround("armyRunway", { width: R.w, height: R.len }, scene);
    rw.position.set(R.x, y + 0.07, R.z); rw.material = rwM; rw.receiveShadows = true;
    const tx = BABYLON.MeshBuilder.CreateGround("armyTaxi", { width: T.w, height: T.len }, scene);
    tx.position.set(T.x, y + 0.06, T.z); tx.material = portMat; tx.receiveShadows = true;
    const ap = BABYLON.MeshBuilder.CreateGround("armyApron", { width: 120, height: 260 }, scene);
    ap.position.set(A.x1 - 150, y + 0.055, A.z0 + 385); ap.material = portMat; ap.receiveShadows = true;
    const ap2 = BABYLON.MeshBuilder.CreateGround("armyApron2", { width: 60, height: 150 }, scene);
    ap2.position.set(A.x1 - 75, y + 0.055, A.z0 + 160); ap2.material = portMat; ap2.receiveShadows = true;
    chunkOf(R.x, R.z).meshes.push(rw, tx, ap, ap2);
    [[A.x0 + 75, A.z0 + 457, 150, 150], [A.gateX + 95, A.z0 + 50, 160, 44], [A.x0 + 60, A.z0 + 290, 110, 110], [A.gateX + 100, A.z0 + 195, 170, 75]].forEach(function (yd, i) {
      const g2 = BABYLON.MeshBuilder.CreateGround("armyYard" + i, { width: yd[2], height: yd[3] }, scene); g2.position.set(yd[0], y + 0.045, yd[1]); g2.material = portMat; g2.receiveShadows = true;
    });
    const thr = [];
    [-1, 1].forEach(function (sd) {
      for (let k = 0; k < 7; k++) B(1.6, 0.05, 10, R.x - R.w / 2 + 4 + k * 6, y + 0.1, R.z + sd * (R.len / 2 - 12), thr);
      B(R.x - T.x, 0.05, 18, (R.x + T.x) / 2, y + 0.07, T.z + sd * (T.len / 2 - 10), thr);
    });
    merge(thr, white, "armyMarks");
    // walkways (pale concrete) along the main avenue, kerb lines
    const wk = [];
    A.walks.forEach(function (w) { B(3, 0.18, w[3] - w[1], w[0], y + 0.09, (w[1] + w[3]) / 2, wk); });
    merge(wk, pbr("armyWalk", new BABYLON.Color3(0.78, 0.76, 0.7), 0.9), "armyWalks");
    // headquarters, barracks, garages, stores (low army buildings with windows, flat roofs)
    const bw = [], br = [], bg = [], gd = [];
    const bld = function (o, wallList, doors) {
      B(o.w, o.h, o.d, o.x, y + o.h / 2, o.z, wallList);
      B(o.w + 1.2, 0.5, o.d + 1.2, o.x, y + o.h + 0.25, o.z, br);
      const n = Math.max(2, Math.floor(o.w / 7));
      for (let k = 0; k < n; k++) { const xx = o.x - o.w / 2 + (k + 0.5) * o.w / n; B(2.6, 1.4, 0.2, xx, y + o.h * 0.62, o.z - o.d / 2 - 0.05, bg); B(2.6, 1.4, 0.2, xx, y + o.h * 0.62, o.z + o.d / 2 + 0.05, bg); }
      if (doors) for (let k = 0; k < doors; k++) B(o.w / doors - 3, o.h * 0.65, 0.25, o.x - o.w / 2 + (k + 0.5) * o.w / doors, y + o.h * 0.33, o.z - o.d / 2 - 0.1, gd);
      else B(2.4, 3, 0.25, o.x, y + 1.5, o.z - o.d / 2 - 0.1, gd);
    };
    bld(A.hq, bw); A.barracks.forEach(function (o) { bld(o, bw); }); A.stores.forEach(function (o) { bld(o, bw, 2); });
    const gw = []; A.garages.forEach(function (o) { bld(o, gw, 1); });
    merge(bw, armyTan, "armyBuildings"); merge(gw, metal, "armyGarages"); merge(br, armyGreen, "armyRoofs"); merge(bg, glass, "armyWin"); merge(gd, dark, "armyDoors");
    // HQ portico, flag pole and sign
    const hq = A.hq, hp0 = [];
    for (let k = 0; k < 6; k++) B(0.8, hq.h - 1, 0.8, hq.x - 15 + k * 6, y + (hq.h - 1) / 2, hq.z - hq.d / 2 - 4, hp0);
    B(36, 0.8, 6, hq.x, y + hq.h - 0.4, hq.z - hq.d / 2 - 3.5, hp0);
    B(0.3, 16, 0.3, hq.x - 26, y + 8, hq.z - hq.d / 2 - 10, hp0);
    merge(hp0, white, "armyHQ");
    const flag = BABYLON.MeshBuilder.CreatePlane("armyFlag", { width: 5, height: 3, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
    flag.position.set(hq.x - 23.4, y + 14.3, hq.z - hq.d / 2 - 10); flag.material = pbr("flagM", new BABYLON.Color3(0.22, 0.33, 0.16), 0.8);
    // helipads
    const hp = [];
    A.helipads.forEach(function (p) { const d = BABYLON.MeshBuilder.CreateCylinder("pad", { height: 0.2, diameter: 26, tessellation: 32 }, scene); d.position.set(p[0], y + 0.1, p[1]); hp.push(d); });
    merge(hp, concreteMat, "armyPads");
    const hpl = [];
    A.helipads.forEach(function (p) {
      B(1.4, 0.05, 9, p[0] - 3, y + 0.23, p[1], hpl); B(1.4, 0.05, 9, p[0] + 3, y + 0.23, p[1], hpl); B(4.6, 0.05, 1.4, p[0], y + 0.23, p[1], hpl);
      const ring = BABYLON.MeshBuilder.CreateTorus("hring", { diameter: 20, thickness: 0.8, tessellation: 40 }, scene); ring.scaling.y = 0.05; ring.position.set(p[0], y + 0.22, p[1]); hpl.push(ring);
    });
    merge(hpl, yel, "armyPadMarks");
    // perimeter fence: posts, chain-link and barbed wire (gate on the south side, z0)
    const posts = [], wires = [];
    const linkTex = new BABYLON.DynamicTexture("chainTex", { width: 128, height: 128 }, scene, true);
    (function () { const c = linkTex.getContext(); c.clearRect(0, 0, 128, 128); c.strokeStyle = "rgba(190,195,200,0.95)"; c.lineWidth = 3;
      for (let k = -128; k < 256; k += 16) { c.beginPath(); c.moveTo(k, 0); c.lineTo(k + 128, 128); c.stroke(); c.beginPath(); c.moveTo(k, 128); c.lineTo(k + 128, 0); c.stroke(); }
      linkTex.hasAlpha = true; linkTex.update(); })();
    const linkMat = new BABYLON.StandardMaterial("chainMat", scene);
    linkMat.diffuseTexture = linkTex; linkMat.useAlphaFromDiffuseTexture = true; linkMat.backFaceCulling = false; linkMat.specularColor = new BABYLON.Color3(0.2, 0.2, 0.2);
    const g0 = A.gateX - 12, g1 = A.gateX + 12, FH = 4, GZ = A.z0;
    const sides = [[A.x0, GZ, g0, GZ], [g1, GZ, A.x1, GZ], [A.x1, GZ, A.x1, A.z1], [A.x1, A.z1, A.x0, A.z1], [A.x0, A.z1, A.x0, GZ]];
    sides.forEach(function (sd, i) {
      const len = Math.hypot(sd[2] - sd[0], sd[3] - sd[1]), ang = Math.atan2(sd[2] - sd[0], sd[3] - sd[1]);
      const n = Math.max(1, Math.round(len / 4));
      for (let k = 0; k <= n; k++) B(0.15, FH + 0.6, 0.15, sd[0] + (sd[2] - sd[0]) * k / n, y + (FH + 0.6) / 2, sd[1] + (sd[3] - sd[1]) * k / n, posts);
      const pl2 = BABYLON.MeshBuilder.CreatePlane("chain" + i, { width: len, height: FH }, scene);
      pl2.position.set((sd[0] + sd[2]) / 2, y + FH / 2, (sd[1] + sd[3]) / 2); pl2.rotation.y = ang + Math.PI / 2; pl2.material = linkMat;
      pl2.freezeWorldMatrix();
      chunkOf(pl2.position.x, pl2.position.z).meshes.push(pl2);
      const uv = pl2.getVerticesData(BABYLON.VertexBuffer.UVKind); if (uv) { for (let q = 0; q < uv.length; q += 2) { uv[q] *= len / 2; uv[q + 1] *= FH / 2; } pl2.setVerticesData(BABYLON.VertexBuffer.UVKind, uv); }
      [0.2, 0.55].forEach(function (o) { const wv = B(0.06, 0.06, len, (sd[0] + sd[2]) / 2, y + FH + o, (sd[1] + sd[3]) / 2, wires); wv.rotation.y = ang; });
    });
    merge(posts, metal, "armyPosts"); merge(wires, dark, "armyWire");
    // big entrance gate: two concrete towers with a beam over the road, guard booth, boom barrier, sign
    const gb = [], gs = [];
    [-1, 1].forEach(function (sd) { B(5, 11, 5, A.gateX + sd * 15, y + 5.5, GZ - 2, gb); B(6, 0.6, 6, A.gateX + sd * 15, y + 11.3, GZ - 2, gs); });
    B(36, 2.4, 3, A.gateX, y + 10, GZ - 2, gb);
    B(4, 3, 4, A.gateX + 16, y + 1.5, GZ - 8, gb); B(5, 0.4, 5, A.gateX + 16, y + 3.2, GZ - 8, gs);
    const boom = BABYLON.MeshBuilder.CreateBox("boom", { width: 17, height: 0.25, depth: 0.25 }, scene);
    boom.position.set(A.gateX - 0.5, y + 1.15, GZ - 4);
    const boomM = pbr("boomM", new BABYLON.Color3(0.85, 0.1, 0.1), 0.6); boom.material = boomM;
    merge(gb, armyTan, "armyGate"); merge(gs, armyGreen, "armyGateRoof");
    const tex = new BABYLON.DynamicTexture("armySignTex", { width: 1024, height: 192 }, scene, true);
    const cx = tex.getContext(); cx.fillStyle = "#2d3a24"; cx.fillRect(0, 0, 1024, 192); cx.fillStyle = "#e8d9a0"; cx.font = "bold 84px Arial"; cx.textAlign = "center"; cx.textBaseline = "middle";
    cx.fillText("WOLF ARMY BASE", 512, 72); cx.font = "bold 40px Arial"; cx.fillStyle = "#ff5040"; cx.fillText("RESTRICTED AREA - NO ENTRY", 512, 148); tex.update();
    const sm = new BABYLON.StandardMaterial("armySign", scene); sm.diffuseTexture = tex; sm.emissiveTexture = tex; sm.emissiveColor = new BABYLON.Color3(0.4, 0.4, 0.4); sm.specularColor = new BABYLON.Color3(0, 0, 0);
    const sp = BABYLON.MeshBuilder.CreatePlane("armySign", { width: 22, height: 2.2 }, scene);
    sp.material = sm; sp.position.set(A.gateX, y + 10, GZ - 3.6); sp.rotation.y = 0;
    // visitor car park outside the gate and vehicle park inside: asphalt with white bays
    [A.parking, A.lotIn].forEach(function (PK, n) {
      const gy2 = n ? y : W.groundH(PK.x, PK.z);
      const pk = BABYLON.MeshBuilder.CreateGround("armyParking" + n, { width: PK.w, height: PK.d }, scene); pk.position.set(PK.x, gy2 + 0.06, PK.z); pk.material = portMat; pk.receiveShadows = true;
      const bays = []; for (let k = 0; k <= Math.floor((PK.w - 8) / 4); k++) { B(0.15, 0.03, 6, PK.x - PK.w / 2 + 4 + k * 4, gy2 + 0.09, PK.z - PK.d / 2 + 4, bays); B(0.15, 0.03, 6, PK.x - PK.w / 2 + 4 + k * 4, gy2 + 0.09, PK.z + PK.d / 2 - 4, bays); }
      merge(bays, white, "armyBays" + n);
    });
    // roundabouts / junction islands on the Army Highway and big direction signs
    (W.armyJunctions || []).forEach(function (j, i) {
      const jy = W.groundH(j[0], j[1]);
      const d = BABYLON.MeshBuilder.CreateCylinder("rbA", { height: 0.2, diameter: 44, tessellation: 40 }, scene); d.position.set(j[0], jy + 0.05, j[1]); d.material = portMat;
      const isl = BABYLON.MeshBuilder.CreateCylinder("rbI", { height: 0.5, diameter: 16, tessellation: 32 }, scene); isl.position.set(j[0], jy + 0.25, j[1]); isl.material = pbr("rbGrass", new BABYLON.Color3(0.3, 0.55, 0.22), 0.9);
      const kerb = BABYLON.MeshBuilder.CreateTorus("rbK", { diameter: 16, thickness: 0.5, tessellation: 32 }, scene); kerb.position.set(j[0], jy + 0.35, j[1]); kerb.material = white;
      W.addCollider({ x: j[0], z: j[1], r: 8, kind: "pillar" });
    });
    const hs = function (text, sub, x, z, ry) {
      const t = new BABYLON.DynamicTexture("hwySign" + text + x, { width: 512, height: 192 }, scene, true), c = t.getContext();
      c.fillStyle = "#0b6b3a"; c.fillRect(0, 0, 512, 192); c.strokeStyle = "#ffffff"; c.lineWidth = 8; c.strokeRect(8, 8, 496, 176);
      c.fillStyle = "#fff"; c.font = "bold 54px Arial"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(text, 256, 72); c.font = "bold 34px Arial"; c.fillText(sub, 256, 140); t.update();
      const m = new BABYLON.StandardMaterial("hwySignM" + text + x, scene); m.diffuseTexture = t; m.emissiveTexture = t; m.specularColor = new BABYLON.Color3(0, 0, 0); m.backFaceCulling = false;
      const gy3 = W.groundH(x, z), pl = BABYLON.MeshBuilder.CreatePlane("hwySign", { width: 8, height: 3 }, scene); pl.material = m; pl.position.set(x, gy3 + 6.5, z); pl.rotation.y = ry;
      const pp = []; B(0.35, 6.5, 0.35, x - Math.cos(ry) * 3.6, gy3 + 3.25, z + Math.sin(ry) * 3.6, pp); B(0.35, 6.5, 0.35, x + Math.cos(ry) * 3.6, gy3 + 3.25, z - Math.sin(ry) * 3.6, pp); merge(pp, metal, "hwyPosts");
    };
    hs("ARMY BASE", "ARMY HIGHWAY  >>", 600, 345, Math.PI / 2);
    hs("ARMY BASE", "2 KM  ^", 880, 385, 0.6);
    hs("CITY CENTRE", "<<  RING ROAD", 1080, 575, Math.PI / 2 - 0.6);
    W.armyBoom = boom;
  })();

  // ---------- Bridges over the river ----------
  (function () {
    const parts = [], pil = [];
    W.bridges.forEach(function (br) {
      for (let i = 0; i < br.pts.length - 1; i++) {
        const a = br.pts[i], b = br.pts[i + 1];
        const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), ang = Math.atan2(dx, dz);
        const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, h = (br.h[i] + br.h[i + 1]) / 2;
        const slab = BABYLON.MeshBuilder.CreateBox("bslab", { width: br.w + 1, height: 0.8, depth: len + 0.2 }, scene);
        slab.position.set(mx, h - 0.3, mz); slab.rotation.y = ang; parts.push(slab);
        [-1, 1].forEach(function (sd) {
          const o = br.w / 2 + 0.3;
          const rl = BABYLON.MeshBuilder.CreateBox("brail", { width: 0.3, height: 1.1, depth: len + 0.2 }, scene);
          rl.position.set(mx + Math.cos(ang) * o * sd, h + 0.6, mz - Math.sin(ang) * o * sd); rl.rotation.y = ang; parts.push(rl);
        });
        if (i % 4 === 0) {
          const c = BABYLON.MeshBuilder.CreateBox("bpil", { width: br.w * 0.6, height: h + 8, depth: 1.5 }, scene);
          c.position.set(a[0], (h - 8) / 2 - 0.6, a[1]); c.rotation.y = ang; pil.push(c);
        }
      }
    });
    if (parts.length) { const m = BABYLON.Mesh.MergeMeshes(parts.concat(pil), true, true); m.material = concreteMat; m.receiveShadows = true; m.freezeWorldMatrix(); }
    // the bridge railings stop the car
    W.bridges.forEach(function (br) {
      br.pts.forEach(function (p, i) {
        const q = br.pts[Math.min(br.pts.length - 1, i + 1)], q0 = br.pts[Math.max(0, i - 1)];
        let dx = q[0] - q0[0], dz = q[1] - q0[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        [-1, 1].forEach(function (sd) { W.addCollider({ x: p[0] + dz * (br.w / 2 + 0.6) * sd, z: p[1] - dx * (br.w / 2 + 0.6) * sd, r: 0.5, kind: "pillar" }); });
      });
    });
  })();

  // ---------- Wolf Mall: big glass-and-stone mall with a car park on the roof and a garage underneath ----------
  const mallFx = { cars: false, nodes: [], on: true };
  (function () {
    const M = W.mall, P = M.park, G = P.G, y0 = P.y0, Gr = P.roof, Gm = P.mid;
    const x0 = M.x - M.w / 2, x1 = M.x + M.w / 2, z0 = M.z - M.d / 2, z1 = M.z + M.d / 2, Ln = P.lane, Wd = P.west, R = P.R;
    const C3 = BABYLON.Color3, L = {};
    const mats = {
      stone: pbr("mlStone", new C3(0.86, 0.8, 0.7), 0.55), glass: pbr("mlGlass", new C3(0.1, 0.2, 0.24), 0.06, 0.85), fin: pbr("mlFin", new C3(0.75, 0.62, 0.4), 0.3, 0.9),
      dark: pbr("mlDark", new C3(0.16, 0.16, 0.18), 0.5, 0.3), conc: pbr("mlConc", new C3(0.62, 0.62, 0.6), 0.85), asph: pbr("mlAsph", new C3(0.17, 0.17, 0.18), 0.9),
      paint: pbr("mlPaint", new C3(0.95, 0.95, 0.92), 0.6), yel: pbr("mlYel", new C3(0.95, 0.72, 0.05), 0.5), rail: pbr("mlRail", new C3(0.55, 0.7, 0.75), 0.05, 0.3),
      light: new BABYLON.StandardMaterial("mlLight", scene), shop: pbr("mlShop", new C3(1, 0.95, 0.85), 0.4)
    };
    usePh(mats.stone, "beige_wall_001", 8, 2); usePh(mats.conc, "concrete_pavement_02", 8, 8); mats.asph.metallic = 0; mats.asph.roughness = 1; mats.asph.environmentIntensity = 0.25;
    mats.rail.alpha = 0.45; mats.light.emissiveColor = new C3(1, 0.97, 0.9); mats.light.disableLighting = true;
    mats.shop.emissiveColor = new C3(0.55, 0.48, 0.36);
    const bx = function (m, cx, cy, cz, w, h, d, rx, ry) { const b = BABYLON.MeshBuilder.CreateBox("ml", { width: w, height: h, depth: d }, scene); b.position.set(cx, cy, cz); if (rx) b.rotation.x = rx; if (ry) b.rotation.y = ry; (L[m] = L[m] || []).push(b); return b; };
    const H1 = 7, ww = x1 - x0, dd = z1 - z0;
    // ground floor: stone piers with lit glass shop fronts; first floor: glass curtain wall with bronze fins
    bx("stone", M.x, G + H1 / 2, M.z, ww, H1, dd);
    [[z1 + 0.3, 0], [z0 - 0.3, 0]].forEach(function (f) { for (let x = x0 + 4; x < x1 - 4; x += 12) bx("shop", x + 4, G + 3.0, f[0], 8.6, 4.6, 0.2); });
    [[x0 - 0.3], [x1 + 0.3]].forEach(function (f) { for (let z = z0 + 4; z < z1 - 4; z += 12) bx("shop", f[0], G + 3.0, z + 4, 0.2, 4.6, 8.6); });
    bx("glass", M.x, G + H1 + (M.h - H1 - 0.6) / 2, M.z, ww - 1, M.h - H1 - 0.6, dd - 1);
    for (let x = x0 + 1; x <= x1 - 1; x += 3) { bx("fin", x, G + H1 + (M.h - H1) / 2, z1 - 0.2, 0.18, M.h - H1, 0.9); bx("fin", x, G + H1 + (M.h - H1) / 2, z0 + 0.2, 0.18, M.h - H1, 0.9); }
    for (let z = z0 + 1; z <= z1 - 1; z += 3) { bx("fin", x0 + 0.2, G + H1 + (M.h - H1) / 2, z, 0.9, M.h - H1, 0.18); bx("fin", x1 - 0.2, G + H1 + (M.h - H1) / 2, z, 0.9, M.h - H1, 0.18); }
    bx("stone", M.x, G + H1, M.z, ww + 1.2, 0.6, dd + 1.2);
    // grand entrance on the road side: tall glass atrium and canopy
    bx("glass", M.x, G + 9, z1 + 3, 34, 18, 6); bx("fin", M.x, G + 18.2, z1 + 3, 35, 0.5, 6.6); bx("stone", M.x, G + 5.2, z1 + 9, 40, 0.5, 8);
    [-16, 16].forEach(function (dx) { bx("stone", M.x + dx, G + 9, z1 + 6, 2, 18, 2); });
    // roof: car park deck with lines, glass parapet and lamp posts
    bx("asph", M.x, Gr - 0.25, M.z, ww, 0.5, dd);
    bx("asph", (Wd.xb + x0) / 2, Gr - 0.25, z1 - 6, x0 - Wd.xb, 0.5, 12);
    [[M.x, z0, ww, 0.1], [M.x, z1, ww, 0.1]].forEach(function (q) { bx("rail", q[0], Gr + 0.6, q[1], q[2], 1.2, q[3]); });
    bx("rail", x1, Gr + 0.6, M.z, 0.1, 1.2, dd); bx("rail", x0, Gr + 0.6, M.z - 6, 0.1, 1.2, dd - 12);
    P.roofBays.forEach(function (b) { bx("paint", b[0] - 1.6, Gr + 0.02, b[2], 0.12, 0.02, 5.2); });
    [z0 + 10.2, z1 - 10.2, M.z].forEach(function (z) { bx("paint", M.x, Gr + 0.02, z, ww - 12, 0.02, 0.15); });
    for (let x = x0 + 10; x < x1; x += 30) [M.z - 15, M.z + 15].forEach(function (z) { bx("dark", x, Gr + 3, z, 0.25, 6, 0.25); bx("light", x, Gr + 6, z, 1.6, 0.15, 0.5); });
    // west ramps up to the roof: two decks, a U-turn landing, parapets and columns
    const ramp = function (xa, za, xb, zb, ha, hb, w) {
      const len = Math.hypot(xb - xa, zb - za, hb - ha), m = bx("conc", (xa + xb) / 2, (ha + hb) / 2 - 0.2, (za + zb) / 2, w, 0.4, len);
      m.rotation.x = -Math.atan2((hb - ha) * Math.sign(zb - za), Math.abs(zb - za)); return m;
    };
    const xA = (Wd.xa + Wd.xb) / 2, xB = Wd.xb + 4;
    ramp(xA, Wd.zTop, xA, Wd.zBot, G + 0.05, Gm, 8); ramp(xB, Wd.zBot, xB, z1 - 2, Gm, Gr, 8);
    bx("conc", (Wd.xa + Wd.xb + 8) / 2, Gm - 0.2, (Wd.land0 + Wd.zBot + 2) / 2, 16, 0.4, Wd.zBot + 2 - Wd.land0);
    for (let z = Wd.zBot; z < Wd.zTop; z += 8) {
      const a = G + (Gm - G) * (Wd.zTop - z) / (Wd.zTop - Wd.zBot), b = Gm + (Gr - Gm) * (z - Wd.zBot) / (z1 - 2 - Wd.zBot);
      bx("stone", Wd.xa, a + 0.55, z + 4, 0.3, 1.1, 8); if (z < z1 - 14) bx("stone", Wd.xb + 8, b + 0.55, z + 4, 0.3, 1.1, 8);
      if (z > Wd.zBot + 6) bx("stone", Wd.xb, (a + b) / 2 + 0.55, z + 4, 0.3, Math.abs(b - a) + 1.1, 8);
      bx("conc", xB, (G + b) / 2 - 0.3, z + 4, 0.6, b - G - 0.4, 0.6);
    }
    bx("stone", (Wd.xa + Wd.xb + 8) / 2, Gm + 0.55, Wd.land0, 16, 1.1, 0.3);
    [[Wd.xa + 1, Wd.land0 + 1], [Wd.xb + 7, Wd.land0 + 1]].forEach(function (q) { bx("conc", q[0], (G + Gm) / 2, q[1], 0.6, Gm - G, 0.6); });
    // the garage: floor, ceiling, walls, columns, lights, bay lines
    bx("asph", M.x, y0 - 0.1, M.z, ww, 0.2, dd); bx("conc", M.x, G - 0.4, M.z, ww, 0.3, dd);
    bx("conc", M.x, (y0 + G) / 2, z1, ww, G - y0, 0.4); bx("conc", x0, (y0 + G) / 2, M.z, 0.4, G - y0, dd); bx("conc", x1, (y0 + G) / 2, M.z, 0.4, G - y0, dd);
    bx("conc", (x0 + Ln.ramp1 + 2) / 2, (y0 + G) / 2, z0, Ln.ramp1 + 2 - x0, G - y0, 0.4); bx("conc", (Ln.ramp1 + 30 + x1) / 2, (y0 + G) / 2, z0, x1 - Ln.ramp1 - 30, G - y0, 0.4);
    for (let x = x0 + 14; x < x1 - 6; x += 18) for (let z = z0 + 12; z < z1 - 6; z += 16) { bx("conc", x, (y0 + G) / 2, z, 0.9, G - y0, 0.9); bx("yel", x, y0 + 0.5, z, 0.95, 1.0, 0.95); }
    for (let x = x0 + 8; x < x1 - 4; x += 12) for (let z = z0 + 6; z < z1 - 3; z += 9) bx("light", x, G - 0.6, z, 2.4, 0.06, 0.25);
    P.bays.forEach(function (b) { bx("paint", b[0] - 1.6, y0 + 0.01, b[2] + (b[3] ? 2.6 : -2.6), 0.12, 0.02, 5.2); });
    // the ramp down (near the casino), its walls and a lit PARKING portal; pavement over the edges of the pit
    const zl = (Ln.z0 + Ln.z1) / 2, rl = Math.hypot(Ln.ramp1 - Ln.x0, G - y0);
    const rm = bx("conc", (Ln.x0 + Ln.ramp1) / 2, (G + y0) / 2 - 0.2, zl, rl, 0.4, Ln.z1 - Ln.z0); rm.rotation.z = Math.atan2(G - y0, Ln.ramp1 - Ln.x0) * -1;
    bx("asph", (Ln.ramp1 + Ln.ramp1 + 30) / 2, y0 - 0.1, zl, 30, 0.2, Ln.z1 - Ln.z0);
    [Ln.z0, Ln.z1].forEach(function (z) { bx("stone", (Ln.x0 + Ln.ramp1 + 30) / 2, (y0 + G + 1.1) / 2, z, Ln.ramp1 + 30 - Ln.x0, G + 1.1 - y0, 0.4); });
    bx("stone", Ln.ramp1 + 30, (y0 + G + 1.1) / 2, zl, 0.4, G + 1.1 - y0, Ln.z1 - Ln.z0);
    bx("conc", R.x0 + (R.x1 - R.x0) / 2, G - 0.15, (R.z0 + Ln.z0) / 2, R.x1 - R.x0, 0.3, Ln.z0 - R.z0);
    bx("conc", R.x0 + (R.x1 - R.x0) / 2, G - 0.15, (Ln.z1 + z0) / 2, R.x1 - R.x0, 0.3, z0 - Ln.z1);
    bx("conc", (Ln.ramp1 + 30 + R.x1) / 2, G - 0.15, zl, R.x1 - Ln.ramp1 - 30, 0.3, Ln.z1 - Ln.z0);
    bx("conc", (R.x0 + Ln.x0) / 2, G - 0.15, zl, Ln.x0 - R.x0, 0.3, Ln.z1 - Ln.z0);
    bx("conc", (R.x0 + x0) / 2, G - 0.15, M.z, x0 - R.x0, 0.3, dd); bx("conc", (x1 + R.x1) / 2, G - 0.15, M.z, R.x1 - x1, 0.3, dd);
    Object.keys(L).forEach(function (k) {
      const m = BABYLON.Mesh.MergeMeshes(L[k], true, true); if (!m) return;
      m.material = mats[k]; m.receiveShadows = k !== "light"; m.freezeWorldMatrix(); chunkAt(m).meshes.push(m);
      if (k === "stone" || k === "glass") (window.__lateShadow = window.__lateShadow || []).push(m);
    });
    // signs
    const sign = function (text, w, h, bg, fg, x, y, z, ry) {
      const t = new BABYLON.DynamicTexture("mlSignT" + text, { width: 1024, height: Math.round(1024 * h / w) }, scene, true), c = t.getContext(), H = Math.round(1024 * h / w);
      c.fillStyle = bg; c.fillRect(0, 0, 1024, H); c.fillStyle = fg; c.font = "bold " + Math.round(H * 0.62) + "px Arial"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(text, 512, H * 0.54); t.update();
      const m = new BABYLON.StandardMaterial("mlSignM" + text, scene); m.diffuseTexture = t; m.emissiveTexture = t; m.emissiveColor = new C3(0.7, 0.7, 0.7);
      const p = BABYLON.MeshBuilder.CreatePlane("mlSign", { width: w, height: h, sideOrientation: BABYLON.Mesh.DOUBLESIDE, backUVs: new BABYLON.Vector4(1, 0, 0, 1) }, scene); p.position.set(x, y, z); p.rotation.y = ry || 0; p.material = m; chunkAt(p).meshes.push(p); return p;
    };
    sign("WOLF MALL", 30, 5, "#0d1117", "#e8c47a", M.x, G + 21, z1 + 0.6, Math.PI);
    sign("WOLF MALL", 30, 5, "#0d1117", "#e8c47a", M.x, Gr - 3.5, z0 - 0.7, 0);
    sign("P  MALL & CASINO PARKING", 10, 1.4, "#1546a0", "#ffffff", Ln.x0 + 1, G + 3.2, zl, Math.PI / 2);
    sign("P  ROOF PARKING", 8, 1.4, "#1546a0", "#ffffff", xA, G + 4.2, Wd.zTop + 1, Math.PI);
  })();
  // parked cars in the garage and on the roof, loaded when you come close
  function mallTick() {
    const M = W.mall, P = M.park; if (!P) return;
    const far = Math.abs(pl.x - M.x) > 260 || Math.abs(pl.z - M.z) > 220;
    if (mallFx.cars && mallFx.on === far) { mallFx.on = !far; mallFx.nodes.forEach(function (n) { n.setEnabled(!far); }); }
    if (mallFx.cars || far) return;
    mallFx.cars = true;
    const pick = ESTATE_CARS.concat(["ghost", "m5cs", "rrsport"]);
    const put = function (b, i, y) {
      const key = pick[i % pick.length];
      W.addCollider({ x: b[0], z: b[2], hw: 1, hd: 2.3, kind: "pillar", bot: y - 1, top: y + 1.6 });
      setTimeout(function () { libSpawn(key).then(function (o) { o.node.position.set(b[0], y + 0.05, b[2]); o.node.rotation.y = b[3]; mallFx.nodes.push(o.node); o.node.setEnabled(mallFx.on); }).catch(function () {}); }, 400 * i);
    };
    P.bays.forEach(function (b, i) { if (i % 5 === 3 && i < 80) put(b, i, P.y0); });
    P.roofBays.forEach(function (b, i) { if (i % 9 === 6) put(b, i + 3, P.roof); });
  }

  // ---------- Car dealerships: glass buildings with 1-4 floors, a car lift in the middle, turntables, big parking with SALE bays ----------
  const dealerFx = [];
  (function () {
    const C3 = BABYLON.Color3;
    const TH = {
      hyper: { acc: new C3(0.85, 0.08, 0.06), frame: new C3(0.05, 0.05, 0.06), bg: "#0b0b0d", fg: "#ffffff", sub: "#ff3b2a", tag: "SUPERCARS · HYPERCARS · RACE" },
      autohaus: { acc: new C3(0.1, 0.42, 0.95), frame: new C3(0.82, 0.84, 0.87), bg: "#ffffff", fg: "#0b2a55", sub: "#1c6fe0", tag: "M-PERFORMANCE · SEDANS · COUPES · EV" },
      bharat: { acc: new C3(0.98, 0.48, 0.06), frame: new C3(0.9, 0.9, 0.88), bg: "#13213a", fg: "#ffb347", sub: "#ffffff", tag: "SUV · HATCH · SEDAN · 4x4" },
      suv: { acc: new C3(0.3, 0.62, 0.18), frame: new C3(0.13, 0.14, 0.13), bg: "#101410", fg: "#a6ec78", sub: "#ffffff", tag: "LUXURY SUV · OFF-ROAD · PICKUP" },
      trucks: { acc: new C3(0.98, 0.72, 0.04), frame: new C3(0.32, 0.34, 0.37), bg: "#161616", fg: "#ffc21a", sub: "#ffffff", tag: "BUSES · TRUCKS · SERVICE VEHICLES" }
    };
    const glass = new BABYLON.PBRMaterial("dlGlass", scene); glass.albedoColor = new C3(0.45, 0.58, 0.66); glass.metallic = 0.2; glass.roughness = 0.03; glass.alpha = 0.26; glass.backFaceCulling = false;
    const floorM = pbr("dlFloor", new C3(0.95, 0.95, 0.94), 0.1); usePh(floorM, "marble_01", 10, 7); floorM.roughness = 0.06; floorM.environmentIntensity = 1.1;   // polished marble showroom floor
    const slabM = pbr("dlSlab", new C3(0.94, 0.94, 0.93), 0.45);
    const upM = pbr("dlUpFloor", new C3(0.2, 0.2, 0.22), 0.12, 0.1);
    const podM = pbr("dlPod", new C3(0.05, 0.05, 0.06), 0.22, 0.4);
    const steel = pbr("dlSteel", new C3(0.62, 0.64, 0.67), 0.28, 0.9);
    const lightM = new BABYLON.StandardMaterial("dlLight", scene); lightM.emissiveColor = new C3(1, 0.97, 0.9); lightM.disableLighting = true;
    const potM = pbr("dlPot", new C3(0.12, 0.12, 0.13), 0.5), bushM = pbr("dlBush", new C3(0.13, 0.3, 0.1), 0.85); try { usePh(bushM, "aerial_grass_rock", 3, 3, 0.8); bushM.albedoColor = new C3(0.5, 0.85, 0.42); } catch (e) { /* */ }
    const conc = pbr("dlKerb", new C3(0.7, 0.7, 0.68), 0.85);
    const hazT = new BABYLON.DynamicTexture("dlHazT", { width: 256, height: 32 }, scene, true); (function () { const c = hazT.getContext(); c.fillStyle = "#111"; c.fillRect(0, 0, 256, 32); c.fillStyle = "#ffc400"; for (let x = -32; x < 288; x += 32) { c.beginPath(); c.moveTo(x, 32); c.lineTo(x + 16, 0); c.lineTo(x + 32, 0); c.lineTo(x + 16, 32); c.fill(); } hazT.update(); })();
    const hazM = new BABYLON.StandardMaterial("dlHaz", scene); hazM.diffuseTexture = hazT; hazM.emissiveColor = new C3(0.35, 0.35, 0.35);
    const liftM = pbr("dlLiftDeck", new C3(0.35, 0.36, 0.38), 0.35, 0.85);
    const signMat = function (id, lines, w, h, th) {
      const H = Math.round(1024 * h / w), t = new BABYLON.DynamicTexture("dlSignT" + id, { width: 1024, height: H }, scene, true), c = t.getContext();
      c.fillStyle = th.bg; c.fillRect(0, 0, 1024, H); c.textAlign = "center"; c.textBaseline = "middle";
      c.fillStyle = th.sub; c.fillRect(0, H - Math.max(6, H * 0.06), 1024, Math.max(6, H * 0.06));
      lines.forEach(function (L, i) { c.fillStyle = i ? th.sub : th.fg; let fs = Math.round(H * (lines.length > 1 ? (i ? 0.18 : 0.42) : 0.6)); c.font = "900 " + fs + "px Arial"; while (c.measureText(L).width > 980 && fs > 8) { fs -= 2; c.font = "900 " + fs + "px Arial"; } c.fillText(L, 512, lines.length > 1 ? (i ? H * 0.76 : H * 0.4) : H * 0.52); });
      t.update(); const m = new BABYLON.StandardMaterial("dlSignM" + id, scene); m.diffuseTexture = t; m.emissiveTexture = t; m.emissiveColor = new C3(0.8, 0.8, 0.8); m.backFaceCulling = false; return m;
    };
    W.dealers.forEach(function (d) {
      const th = TH[d.theme], G = d.G, hw = d.Wd / 2, hd = d.Dp / 2, FH = d.FH, NF = d.floors, top = G + NF * FH;
      const frame = pbr("dlFrame_" + d.id, th.frame, 0.32, 0.6), acc = pbr("dlAcc_" + d.id, th.acc, 0.3, 0.4); acc.emissiveColor = th.acc.scale(0.35);
      const ring = new BABYLON.StandardMaterial("dlRing_" + d.id, scene); ring.emissiveColor = th.acc.scale(1.1); ring.disableLighting = true;
      const L = {}, M = { glass: glass, slab: slabM, up: upM, pod: podM, steel: steel, light: lightM, pot: potM, bush: bushM, frame: frame, acc: acc, ring: ring, kerb: conc };
      const add = function (k, m) { (L[k] = L[k] || []).push(m); return m; };
      // box from a local rect (u0..u1 across, v0..v1 deep) and heights y0..y1
      const bx = function (k, u0, u1, v0, v1, y0, y1) { const r = d.rect(u0, u1, v0, v1); const b = BABYLON.MeshBuilder.CreateBox("dl", { width: Math.max(0.02, r.x1 - r.x0), height: Math.max(0.02, y1 - y0), depth: Math.max(0.02, r.z1 - r.z0) }, scene); b.position.set((r.x0 + r.x1) / 2, (y0 + y1) / 2, (r.z0 + r.z1) / 2); return add(k, b); };
      const lw = 6, lv0 = -7, lv1 = 7, hasLift = !!d.lift;
      // ground floor (polished stone) and upper floors (dark gloss), slabs leave the lift shaft open
      const fr = d.rect(-hw, hw, -hd, hd), fl = BABYLON.MeshBuilder.CreateGround("dlFloorG", { width: fr.x1 - fr.x0, height: fr.z1 - fr.z0 }, scene);
      fl.position.set((fr.x0 + fr.x1) / 2, G + 0.03, (fr.z0 + fr.z1) / 2); fl.material = floorM; fl.receiveShadows = true; chunkAt(fl).meshes.push(fl);
      for (let k = 1; k < NF; k++) {
        const y = G + k * FH;
        [[-hw, hw, lv1, hd], [-hw, hw, -hd, lv0], [-hw, -lw, lv0, lv1], [lw, hw, lv0, lv1]].forEach(function (q) { bx("slab", q[0], q[1], q[2], q[3], y - 0.45, y - 0.02); bx("up", q[0], q[1], q[2], q[3], y - 0.02, y + 0.01); });
        bx("frame", -hw - 0.3, hw + 0.3, hd - 0.3, hd + 0.3, y - 0.6, y + 0.05); bx("frame", -hw - 0.3, hw + 0.3, -hd - 0.3, -hd + 0.3, y - 0.6, y + 0.05);
        bx("frame", -hw - 0.3, -hw + 0.3, -hd, hd, y - 0.6, y + 0.05); bx("frame", hw - 0.3, hw + 0.3, -hd, hd, y - 0.6, y + 0.05);
        // glass balustrade around the shaft (open at the front, where the lift gate is)
        bx("glass", -lw - 0.3, -lw - 0.1, lv0, lv1, y, y + 1.1); bx("glass", lw + 0.1, lw + 0.3, lv0, lv1, y, y + 1.1); bx("glass", -lw, lw, lv0 - 0.3, lv0 - 0.1, y, y + 1.1);
      }
      // roof with overhang and a lit fascia; ceiling light strips under every slab
      bx("slab", -hw - 1.5, hw + 1.5, -hd - 1.5, hd + 2.5, top, top + 0.8); bx("frame", -hw - 1.6, hw + 1.6, hd + 2.3, hd + 2.7, top - 0.6, top + 1.8);
      bx("acc", -hw - 1.6, hw + 1.6, hd + 2.72, hd + 2.78, top - 0.4, top - 0.25);
      for (let k = 1; k <= NF; k++) { const y = G + k * FH - (k === NF ? 0.05 : 0.5); for (let u = -hw + 6; u <= hw - 6; u += 10) for (let v = -hd + 5; v <= hd - 5; v += 7) { if (hasLift && Math.abs(u) < lw + 1 && v > lv0 - 1 && v < lv1 + 1) continue; bx("light", u - 2.5, u + 2.5, v - 0.35, v + 0.35, y - 0.06, y - 0.02); } }
      // glass curtain walls with mullions; the front has a tall portal around the drive-in door
      const dh = d.id === "trucks" ? 7 : 5;
      bx("glass", -hw, hw, -hd - 0.1, -hd + 0.1, G, top); bx("glass", -hw - 0.1, -hw + 0.1, -hd, hd, G, top); bx("glass", hw - 0.1, hw + 0.1, -hd, hd, G, top);
      bx("glass", -hw, -d.door / 2, hd - 0.1, hd + 0.1, G, top); bx("glass", d.door / 2, hw, hd - 0.1, hd + 0.1, G, top); bx("glass", -d.door / 2, d.door / 2, hd - 0.1, hd + 0.1, G + dh + 1.2, top);
      for (let u = -hw; u <= hw + 0.01; u += 6) { if (Math.abs(u) < d.door / 2 + 1) continue; bx("frame", u - 0.15, u + 0.15, hd - 0.15, hd + 0.25, G, top); bx("frame", u - 0.15, u + 0.15, -hd - 0.25, -hd + 0.15, G, top); }
      for (let v = -hd; v <= hd + 0.01; v += 6) { bx("frame", -hw - 0.25, -hw + 0.15, v - 0.15, v + 0.15, G, top); bx("frame", hw - 0.15, hw + 0.25, v - 0.15, v + 0.15, G, top); }
      bx("frame", -hw - 0.2, hw + 0.2, -hd - 0.2, hd + 0.2, G, G + 0.35);
      bx("acc", -d.door / 2 - 2.2, -d.door / 2 - 0.6, hd - 0.2, hd + 1.4, G, G + dh + 2.2); bx("acc", d.door / 2 + 0.6, d.door / 2 + 2.2, hd - 0.2, hd + 1.4, G, G + dh + 2.2);
      bx("acc", -d.door / 2 - 2.2, d.door / 2 + 2.2, hd - 0.2, hd + 1.4, G + dh + 0.2, G + dh + 2.2);
      bx("light", -d.door / 2 - 2.21, d.door / 2 + 2.21, hd + 1.41, hd + 1.45, G + dh + 0.5, G + dh + 0.7);
      // canopy over the entrance
      bx("frame", -d.door / 2 - 4, d.door / 2 + 4, hd, hd + 7, G + dh + 2.2, G + dh + 2.6);
      // the car lift: glass shaft with steel posts, LIFT signs, a platform that moves and gates on every floor
      if (hasLift) {
        [[-lw, lv0], [lw, lv0], [-lw, lv1], [lw, lv1]].forEach(function (q) { bx("steel", q[0] - 0.3, q[0] + 0.3, q[1] - 0.3, q[1] + 0.3, G, top); });
        bx("glass", -lw - 0.25, -lw + 0.05, lv0, lv1, G, G + FH - 0.5); bx("glass", lw - 0.05, lw + 0.25, lv0, lv1, G, G + FH - 0.5); bx("glass", -lw, lw, lv0 - 0.25, lv0 + 0.05, G, top);
        bx("steel", -lw, lw, lv0 - 0.4, lv1 + 0.4, top - 0.4, top + 0.05);
        const r = d.lift.r, deck = BABYLON.MeshBuilder.CreateBox("dlLift_" + d.id, { width: r.x1 - r.x0 - 0.3, height: 0.3, depth: r.z1 - r.z0 - 0.3 }, scene);
        deck.position.set((r.x0 + r.x1) / 2, G - 0.12, (r.z0 + r.z1) / 2); deck.material = liftM; deck.receiveShadows = true;
        const edge = []; [[-lw + 0.4, lw - 0.4, lv1 - 0.6, lv1 - 0.2], [-lw + 0.4, lw - 0.4, lv0 + 0.2, lv0 + 0.6]].forEach(function (q) { const e = d.rect(q[0], q[1], q[2], q[3]); const m = BABYLON.MeshBuilder.CreateBox("dlLiftE", { width: e.x1 - e.x0, height: 0.04, depth: e.z1 - e.z0 }, scene); m.position.set((e.x0 + e.x1) / 2, G + 0.05, (e.z0 + e.z1) / 2); m.material = hazM; m.parent = deck; m.position.subtractInPlace(deck.position); edge.push(m); });
        d.lift.deck = deck; d.lift.gm = [];
        d.lift.ys.forEach(function (y, k) {
          const g = d.rect(-lw, lw, lv1 + 0.05, lv1 + 0.25), m = BABYLON.MeshBuilder.CreateBox("dlGate", { width: g.x1 - g.x0, height: 0.22, depth: g.z1 - g.z0 }, scene);
          m.position.set((g.x0 + g.x1) / 2, y + 1.0, (g.z0 + g.z1) / 2); m.material = hazM; d.lift.gm.push(m); m.setEnabled(k !== 0);
          const s = BABYLON.MeshBuilder.CreatePlane("dlLiftSign", { width: 6, height: 1.1, sideOrientation: BABYLON.Mesh.DOUBLESIDE, backUVs: new BABYLON.Vector4(1, 0, 0, 1) }, scene);
          const p = d.L(0, lv1 + 0.2); s.position.set(p[0], y + FH - 1.4, p[1]); s.rotation.y = Math.atan2(-d.F[0], -d.F[1]); s.material = signMat("lift" + d.id + k, ["⬍ CAR LIFT  ·  " + (k ? "FLOOR " + k : "GROUND")], 6, 1.1, th);
        });
      }
      // turntables with a lit ring
      d.pods.forEach(function (p) {
        if (d.id === "trucks") { const r2 = BABYLON.MeshBuilder.CreateBox("dlPad", { width: (d.F[0] ? 15 : 4.4), height: 0.12, depth: (d.F[0] ? 4.4 : 15) }, scene); r2.position.set(p.x, p.y + 0.08, p.z); add("pod", r2); return; }
        const c = BABYLON.MeshBuilder.CreateCylinder("dlPodC", { diameter: 7.2, height: 0.28, tessellation: 40 }, scene); c.position.set(p.x, p.y + 0.15, p.z); add("pod", c);
        const t = BABYLON.MeshBuilder.CreateTorus("dlPodR", { diameter: 7.25, thickness: 0.1, tessellation: 40 }, scene); t.position.set(p.x, p.y + 0.3, p.z); add("ring", t);
      });
      // plants inside the corners, sales counter by the door
      [[-hw + 2, hd - 2], [hw - 2, hd - 2], [-hw + 2, -hd + 2], [hw - 2, -hd + 2]].forEach(function (q) { for (let k = 0; k < NF; k++) { const p = d.L(q[0], q[1]), y = G + k * FH; const pot = BABYLON.MeshBuilder.CreateCylinder("dlPotM", { diameter: 1.3, height: 1, tessellation: 12 }, scene); pot.position.set(p[0], y + 0.5, p[1]); add("pot", pot); const b = BABYLON.MeshBuilder.CreateIcoSphere("dlBushM", { radius: 1.1, subdivisions: 2 }, scene); b.position.set(p[0], y + 1.7, p[1]); add("bush", b); } });
      bx("frame", -d.door / 2 - 6, -d.door / 2 - 1.5, hd - 8.2, hd - 7.4, G, G + 1.1); bx("acc", -d.door / 2 - 6.1, -d.door / 2 - 1.4, hd - 8.3, hd - 7.3, G + 1.1, G + 1.2);
      // parking: asphalt with white bays, yellow SALE bays on the left, kerb along the building, planters and lamps
      const pr = d.rect(-d.parkW / 2, d.parkW / 2, hd + 0.5, hd + d.Pk + 5), pw = pr.x1 - pr.x0, pdp = pr.z1 - pr.z0;
      const TW = 1024, THt = Math.max(64, Math.round(1024 * pdp / pw)), tx = new BABYLON.DynamicTexture("dlParkT_" + d.id, { width: TW, height: THt }, scene, true), cx = tx.getContext();
      const C = function (u, v) { const p = d.L(u, v); return [(p[0] - pr.x0) / pw * TW, (pr.z1 - p[1]) / pdp * THt]; };
      const ppm = TW / pw;
      cx.fillStyle = "#3a3b3d"; cx.fillRect(0, 0, TW, THt);
      for (let i = 0; i < 2500; i++) { const g = 40 + Math.random() * 30 | 0; cx.fillStyle = "rgba(" + g + "," + g + "," + (g + 2) + ",0.5)"; cx.fillRect(Math.random() * TW, Math.random() * THt, 2, 2); }
      const line = function (u0, v0, u1, v1, col, wd) { const a = C(u0, v0), b = C(u1, v1); cx.strokeStyle = col; cx.lineWidth = Math.max(1.5, wd * ppm); cx.beginPath(); cx.moveTo(a[0], a[1]); cx.lineTo(b[0], b[1]); cx.stroke(); };
      // bay rows (5.4 m deep, 2.8 m wide), keep a 16 m lane to the door clear, the left 12 m is for SALE bays
      const rows = [[hd + 4, hd + 9.4]]; if (d.Pk >= 30) rows.push([hd + 16, hd + 21.4], [hd + 21.4, hd + 26.8]);
      rows.forEach(function (rw) { for (let u = -d.parkW / 2 + 13; u <= d.parkW / 2 - 2; u += (d.id === "trucks" ? 4.2 : 2.8)) { if (Math.abs(u) < 8) continue; line(u, rw[0], u, rw[1], "#e8e8e8", 0.12); } line(-d.parkW / 2 + 13, rw[0], -8, rw[0], "#e8e8e8", 0.12); line(8, rw[0], d.parkW / 2 - 2, rw[0], "#e8e8e8", 0.12); });
      line(-7.5, hd + 1, -7.5, hd + d.Pk + 4, "#f2c200", 0.15); line(7.5, hd + 1, 7.5, hd + d.Pk + 4, "#f2c200", 0.15);
      for (let v = hd + 3; v < hd + d.Pk + 3; v += 6) { const a = C(-1.2, v), b = C(1.2, v + 2.5); cx.fillStyle = "#e8e8e8"; cx.beginPath(); cx.moveTo((a[0] + b[0]) / 2, b[1]); cx.lineTo(a[0], a[1]); cx.lineTo(b[0], a[1]); cx.fill(); }
      d.sale.forEach(function (s, i) {
        const u0 = -d.parkW / 2 + 1.5, u1 = -d.parkW / 2 + 11, v0 = hd + 5.2 + i * 7, v1 = v0 + 5.6;
        const a = C(u0, v0), b = C(u1, v1); cx.strokeStyle = "#ffd21a"; cx.lineWidth = 0.22 * ppm; cx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
        cx.fillStyle = "rgba(255,210,26,0.13)"; cx.fillRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
        const m = C((u0 + u1) / 2, (v0 + v1) / 2); cx.fillStyle = "#ffd21a"; cx.font = "900 " + Math.round(2.2 * ppm) + "px Arial"; cx.textAlign = "center"; cx.textBaseline = "middle"; cx.fillText("SALE", m[0], m[1]);
      });
      tx.update(); tx.anisotropicFilteringLevel = 8;
      const pm = pbr("dlPark_" + d.id, new C3(1, 1, 1), 0.88); pm.albedoTexture = tx; pm.environmentIntensity = 0.3;
      const park = BABYLON.MeshBuilder.CreateGround("dlParkM", { width: pw, height: pdp }, scene); park.position.set((pr.x0 + pr.x1) / 2, G + 0.05, (pr.z0 + pr.z1) / 2); park.material = pm; park.receiveShadows = true; chunkAt(park).meshes.push(park);
      bx("kerb", -hw - 4, hw + 4, hd + 0.2, hd + 1.6, G, G + 0.16); bx("kerb", -hw - 4, -hw - 2, -hd - 2, hd + 1.6, G, G + 0.16); bx("kerb", hw + 2, hw + 4, -hd - 2, hd + 1.6, G, G + 0.16);
      [-d.parkW / 2 + 1, -10, 10, d.parkW / 2 - 1].forEach(function (u) { const p = d.L(u, hd + d.Pk + 3); const pot = BABYLON.MeshBuilder.CreateBox("dlPl", { width: 2.2, height: 0.8, depth: 2.2 }, scene); pot.position.set(p[0], G + 0.4, p[1]); add("kerb", pot); const b = BABYLON.MeshBuilder.CreateIcoSphere("dlPlB", { radius: 1.2, subdivisions: 2 }, scene); b.position.set(p[0], G + 1.5, p[1]); add("bush", b); W.addCollider({ x: p[0], z: p[1], r: 1.2, kind: "pillar" }); });
      [[-d.parkW / 2 + 12, hd + 13], [d.parkW / 2 - 12, hd + 13], [-d.parkW / 2 + 12, hd + d.Pk - 2], [d.parkW / 2 - 12, hd + d.Pk - 2]].forEach(function (q) { const p = d.L(q[0], q[1]); bx("frame", q[0] - 0.15, q[0] + 0.15, q[1] - 0.15, q[1] + 0.15, G, G + 8); bx("light", q[0] - 0.8, q[0] + 0.8, q[1] - 0.3, q[1] + 0.3, G + 7.9, G + 8.05); W.addCollider({ x: p[0], z: p[1], r: 0.3, kind: "pillar" }); });
      // merge everything per material
      Object.keys(L).forEach(function (k) {
        const m = BABYLON.Mesh.MergeMeshes(L[k], true, true); if (!m) return;
        m.material = M[k]; m.receiveShadows = k !== "light" && k !== "ring"; m.freezeWorldMatrix(); chunkAt(m).meshes.push(m);
        if (k === "frame" || k === "slab" || k === "acc") (window.__lateShadow = window.__lateShadow || []).push(m);
      });
      // big name over the entrance, a pylon by the road
      const ry = Math.atan2(-d.F[0], -d.F[1]);
      const sw = Math.min(d.Wd - 6, d.name.length * 2.3), s1 = BABYLON.MeshBuilder.CreatePlane("dlSign", { width: sw, height: 3.4, sideOrientation: BABYLON.Mesh.DOUBLESIDE, backUVs: new BABYLON.Vector4(1, 0, 0, 1) }, scene);
      const sp = d.L(0, hd + 2.8); s1.position.set(sp[0], top + 0.6, sp[1]); s1.rotation.y = ry; s1.material = signMat("n" + d.id, [d.name], sw, 3.4, th); chunkAt(s1).meshes.push(s1);
      const py = d.L(d.parkW / 2 - 4, hd + d.Pk + 2.5), pole = BABYLON.MeshBuilder.CreateBox("dlPylon", { width: 1.2, height: 13, depth: 1.2 }, scene); pole.position.set(py[0], G + 6.5, py[1]); pole.material = frame; chunkAt(pole).meshes.push(pole);
      W.addCollider({ x: py[0], z: py[1], r: 0.9, kind: "pillar" });
      const s2 = BABYLON.MeshBuilder.CreatePlane("dlPylonS", { width: 7, height: 4.6, sideOrientation: BABYLON.Mesh.DOUBLESIDE, backUVs: new BABYLON.Vector4(1, 0, 0, 1) }, scene);
      s2.position.set(py[0], G + 10, py[1]); s2.rotation.y = ry + Math.PI / 2; s2.material = signMat("p" + d.id, [d.name.replace("WOLF ", ""), th.tag], 7, 4.6, th); chunkAt(s2).meshes.push(s2);
      dealerFx.push({ d: d, cars: null, on: false, sale: null });
    });
  })();
  // display cars load when you come close (fewer on slower phones); turntables turn slowly; the lift carries your car between floors
  let liftUI = null, liftNow = null, saleBtn = null, saleNow = null;
  function dealerPos() { return mode === "car" ? { x: st.x, y: st.y, z: st.z } : { x: pl.x, y: pl.y, z: pl.z }; }
  function carDefById(id) { return CARS.find(function (x) { return x.id === id; }); }
  function libKeyFor(c) { const k = "car_" + c.id; if (!LIB[k]) LIB[k] = { f: c.file, len: c.len || 4.6, maxLen: true }; return k; }
  function showLiftUI(X) {
    if (!liftUI) {
      liftUI = document.createElement("div"); liftUI.id = "liftUI";
      liftUI.style.cssText = "position:absolute;right:14px;top:34%;z-index:6;display:none;flex-direction:column;gap:6px;background:rgba(10,12,16,.82);border:2px solid #ffc400;border-radius:14px;padding:8px;color:#fff;font:800 12px sans-serif;text-align:center;touch-action:manipulation";
      (document.getElementById("wrap") || document.body).appendChild(liftUI);
    }
    if (!X) { liftUI.style.display = "none"; liftUI._k = null; return; }
    const key = X.d.id + ":" + X.mode + ":" + X.lift.k + ":" + X.floor;
    liftUI.style.display = "flex";
    if (liftUI._k === key) return; liftUI._k = key;
    let h = "<div>⬍ CAR LIFT</div>";
    if (X.mode === "in") X.lift.ys.forEach(function (y, k) { const i = X.lift.ys.length - 1 - k; h += "<button data-fl='" + i + "' style='min-width:64px;padding:9px 6px;border-radius:10px;border:0;font:900 14px sans-serif;" + (i === X.lift.k ? "background:#ffc400;color:#111" : "background:#2a2f38;color:#fff") + "'>" + (i ? "FLOOR " + i : "GROUND") + "</button>"; });
    else h += "<button data-fl='" + X.floor + "' style='min-width:64px;padding:10px 8px;border-radius:10px;border:0;background:#ffc400;color:#111;font:900 13px sans-serif'>CALL LIFT</button>";
    liftUI.innerHTML = h;
    liftUI.querySelectorAll("[data-fl]").forEach(function (b) {
      const go = function (e) { if (e) { e.preventDefault(); e.stopPropagation(); } const L = X.lift, k = +b.dataset.fl; if (L.moving || k === L.k) return; L.target = k; L.moving = true; L.gates.forEach(function (g) { g.off = false; }); L.gm.forEach(function (m) { m.setEnabled(true); }); liftUI._k = null; };
      b.addEventListener("touchend", go, { passive: false }); b.addEventListener("click", go);
    });
  }
  function showSaleBtn(S) {
    if (!saleBtn) {
      saleBtn = document.createElement("div"); saleBtn.id = "saleBtn";
      saleBtn.style.cssText = "position:absolute;left:50%;bottom:210px;transform:translateX(-50%);z-index:6;display:none;padding:13px 26px;border-radius:26px;background:linear-gradient(#ffd84a,#e8a400);color:#111;font:900 16px sans-serif;box-shadow:0 0 18px rgba(255,200,40,.7);user-select:none;touch-action:manipulation";
      const go = function (e) { if (e) { e.preventDefault(); e.stopPropagation(); } saleAction(); };
      saleBtn.addEventListener("touchend", go, { passive: false }); saleBtn.addEventListener("click", go);
      (document.getElementById("wrap") || document.body).appendChild(saleBtn);
    }
    if (!S) { saleBtn.style.display = "none"; return; }
    saleBtn.textContent = S.state === "covered" ? "✨ UNVEIL YOUR NEW CAR" : "🚗 GET IN";
    saleBtn.style.display = S.state === "covered" || S.state === "open" ? "block" : "none";
  }
  // a new car waits on a SALE bay under a silky cover
  function makeCover(len, wid, hgt, col) {
    const L2 = len + 1.0, W2 = wid + 1.0, g = BABYLON.MeshBuilder.CreateGround("dlCover", { width: W2, height: L2, subdivisions: 28, updatable: true }, scene);
    const pos = g.getVerticesData(BABYLON.VertexBuffer.PositionKind);
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i], z = pos[i + 2], ax = Math.abs(x) / (wid / 2), az = Math.abs(z) / (len / 2);
      const inside = Math.max(ax, az);
      const roof = Math.abs(z) < len * 0.22 ? 1 : (z > 0 ? 0.72 - 0.25 * Math.min(1, (z - len * 0.22) / (len * 0.28)) : 0.82 - 0.2 * Math.min(1, (-z - len * 0.22) / (len * 0.28)));
      const shoulder = 1 - Math.pow(Math.min(1, ax), 6) * 0.35;
      let y = hgt * roof * shoulder;
      if (inside > 1) y = Math.max(0.03, y * (1 - Math.min(1, (inside - 1) * 4.5)));
      y += Math.sin(x * 5.1 + z * 2.3) * 0.025 + Math.sin(z * 7.7) * 0.015;
      pos[i + 1] = y;
    }
    g.updateVerticesData(BABYLON.VertexBuffer.PositionKind, pos); g.createNormals(false);
    const m = pbr("dlCoverM", col, 0.38, 0.05); m.backFaceCulling = false; m.sheen && (m.sheen.isEnabled = true, m.sheen.intensity = 0.6);
    g.material = m; return g;
  }
  function deliverCar(d, c) {
    const fx = dealerFx.find(function (q) { return q.d === d; });
    if (fx.sale) { try { if (fx.sale.node) dispFree(fx.sale.c, fx.sale.node); if (fx.sale.cover) fx.sale.cover.dispose(); } catch (e) { /* */ } }
    const s = d.sale[0], S = fx.sale = { d: d, c: c, s: s, state: "loading", node: null, cover: null, t: 0 };
    const cover = makeCover(c.len || 4.6, (c.len || 4.6) * 0.42, 1.45, d.theme === "hyper" ? new BABYLON.Color3(0.6, 0.04, 0.04) : new BABYLON.Color3(0.75, 0.76, 0.8));
    cover.position.set(s.x, d.G + 0.05, s.z); cover.rotation.y = s.h; S.cover = cover; S.state = "covered";
    dispSpawn(c).then(function (o) { if (fx.sale !== S) { dispFree(c, o.node); return; } S.node = o.node; o.node.position.set(s.x, d.G + 0.05, s.z); o.node.rotation.y = s.h; o.node.setEnabled(S.state !== "covered"); }).catch(function () {});
    saleNow = S;
  }
  function saleAction() {
    const S = saleNow; if (!S) return;
    if (S.state === "covered") { S.state = "unveil"; S.t = 0; if (S.node) S.node.setEnabled(true); camShake = Math.max(camShake, 0.15); toast("✨ " + S.c.name); return; }
    if (S.state === "open") {
      S.state = "done"; showSaleBtn(null);
      if (S.node) dispFree(S.c, S.node); S.node = null;
      if (mode === "car") { save.car = S.c.id; save.mod = modsFor(S.c); writeSave(); respawn({ x: S.s.x, z: S.s.z, heading: S.s.h }); applyCar(); }
      else { save.car = S.c.id; save.mod = modsFor(S.c); writeSave(); respawn({ x: S.s.x, z: S.s.z, heading: S.s.h }); applyCar(); setTimeout(function () { try { startEnter("driver"); } catch (e) { /* */ } }, 350); }
      const fx = dealerFx.find(function (q) { return q.sale === S; }); if (fx) fx.sale = null; saleNow = null;
    }
  }
  const dispRef = {};
  function dispSpawn(c, now) { const k = libKeyFor(c); dispRef[k] = (dispRef[k] || 0) + 1; return libSpawn(k, null, now ? "now" : true); }
  function dispFree(c, node) {
    const k = libKeyFor(c); try { if (node && !node.isDisposed()) node.dispose(); } catch (e) { /* */ }
    dispRef[k] = Math.max(0, (dispRef[k] || 1) - 1);
    if (!dispRef[k] && libCont[k]) { const pr = libCont[k]; setTimeout(function () { if (dispRef[k] || libCont[k] !== pr) return; delete libCont[k]; pr.then(function (ct) { try { ct.dispose(); } catch (e) { /* */ } }).catch(function () { /* */ }); }, 60000); if (false) pr.then(function (ct) { setTimeout(function () { if (!libCont[k]) try { ct.dispose(); } catch (e) { /* */ } }, 50); }).catch(function () {}); }
  }
  function loadFloor(X, k) {
    const d = X.d, list = X.fl[k], cap = quality === "low" ? 4 : quality === "medium" ? 6 : 8;
    let n = 0;
    d.pods.forEach(function (p, j) {
      if (p.k !== k || n >= cap) return; const c = carDefById(p.car); if (!c) return; n++;
      const slot = { c: c, node: null, gone: false }; list.push(slot);
      setTimeout(function () {
        if (slot.gone) return;
        dispSpawn(c).then(function (o) {
          if (slot.gone) { dispFree(c, o.node); return; }
          slot.node = o.node; o.node.position.set(p.x, p.y + (d.id === "trucks" ? 0.15 : 0.3), p.z); o.node.rotation.y = p.rot + (d.id === "trucks" ? 0 : j * 0.7); o.node._pod = d.id !== "trucks"; X.cars.push(o.node);
        }).catch(function () {});
      }, 300 + 1200 * n);
    });
  }
  function freeFloor(X, k) {
    (X.fl[k] || []).forEach(function (slot) { slot.gone = true; if (slot.node) { const i = X.cars.indexOf(slot.node); if (i >= 0) X.cars.splice(i, 1); dispFree(slot.c, slot.node); slot.node = null; } else if (slot.c) { /* still loading: freed when it arrives */ } });
    X.fl[k] = null;
  }
  function dealerTick(dt) {
    if (!dealerFx.length) return;
    const P = dealerPos(); let lift = null;
    for (let i = 0; i < dealerFx.length; i++) {
      const X = dealerFx[i], d = X.d, A = d.all;
      const dx = Math.max(A.x0 - P.x, 0, P.x - A.x1), dz = Math.max(A.z0 - P.z, 0, P.z - A.z1), far = dx + dz > 160;
      // display cars are loaded floor by floor: the ground floor when you are near, an upper floor when you are on it; floors you left are freed after a while
      X.cars = X.cars || []; X.fl = X.fl || {}; X.flT = X.flT || {};
      const dist = dx + dz, inB = P.x > d.bb.x0 && P.x < d.bb.x1 && P.z > d.bb.z0 && P.z < d.bb.z1, fk = inB ? Math.max(0, Math.min(d.floors - 1, Math.round((P.y - d.G) / d.FH))) : 0;
      for (let k = 0; k < d.floors; k++) {
        const want = (k === 0 && (dist < 45 || inB)) || (k === fk && inB);   // load the display cars only when you walk up to / into the building (they made the game freeze near it)
        if (want) { X.flT[k] = 0; if (!X.fl[k]) { X.fl[k] = []; loadFloor(X, k); } }
        else if (X.fl[k]) { X.flT[k] = (X.flT[k] || 0) + dt; if (X.flT[k] > (k === 0 ? 4 : 10) && (k > 0 || dist > 320)) { freeFloor(X, k); } }
      }
      X.on = !far;
      X.cars.forEach(function (n) { if (n._pod && !n.isDisposed()) n.rotation.y += dt * 0.25; });
      // the lift
      const L = d.lift; if (!L) continue;
      if (L.moving) {
        const ty = L.ys[L.target], dy = ty - L.y, sp = 1.8 * dt;
        const r = L.r, onIt = P.x > r.x0 && P.x < r.x1 && P.z > r.z0 && P.z < r.z1 && Math.abs(P.y - L.y) < 1.2;
        L.y += Math.abs(dy) < sp ? dy : Math.sign(dy) * sp; L.lv.y = L.y;
        if (onIt) { if (mode === "car") { st.vx = st.vz = 0; st.vy = 0; st.y = L.y; } else if (mode === "foot") pl.y = L.y; }
        if (Math.abs(ty - L.y) < 0.001) { L.y = ty; L.lv.y = ty; L.k = L.target; L.moving = false; L.gates[L.k].off = true; L.gm[L.k].setEnabled(false); }
      }
      if (L.deck) L.deck.position.y = L.y - 0.12;
      if (!far && !L.moving) {
        const r = L.r, inShaft = P.x > r.x0 && P.x < r.x1 && P.z > r.z0 && P.z < r.z1 && Math.abs(P.y - L.y) < 1.2;
        if (inShaft) lift = { d: d, lift: L, mode: "in", floor: L.k };
        else {
          const fr = d.rect(-9, 9, 7, 20);
          if (P.x > fr.x0 && P.x < fr.x1 && P.z > fr.z0 && P.z < fr.z1) for (let k = 0; k < L.ys.length; k++) if (Math.abs(P.y - L.ys[k]) < 1.2 && k !== L.k) lift = { d: d, lift: L, mode: "call", floor: k };
        }
      }
    }
    if (inMenu) lift = null;
    showLiftUI(lift);
    // the SALE bay: unveil, then get in
    const S = saleNow;
    if (S) {
      if (S.state === "unveil" && S.cover) {
        S.t += dt; const k = Math.min(1, S.t / 2.2);
        S.cover.position.y = S.d.G + 0.05 + k * k * 3.2; S.cover.scaling.set(1 + k * 0.25, 1 - k * 0.6, 1 + k * 0.1);
        S.cover.position.x = S.s.x + Math.sin(S.s.h) * -k * 2.5; S.cover.position.z = S.s.z + Math.cos(S.s.h) * -k * 2.5; S.cover.material.alpha = 1 - k;
        if (k >= 1) { S.cover.dispose(); S.cover = null; S.state = "open"; toast("🚗 Your " + S.c.name + " is ready — GET IN"); }
      }
      const near = Math.hypot(P.x - S.s.x, P.z - S.s.z) < 9 && !inMenu;
      showSaleBtn(near ? S : null);
    }
  }
  // ---------- Petrol pumps (WOLF FUEL): canopy with lights, pump islands, price totem, 24/7 store ----------
  (function () {
    const parts = {};
    const P = function (mat, mesh) { (parts[mat.name] || (parts[mat.name] = { m: mat, a: [] })).a.push(mesh); return mesh; };
    const white = pbr("gasWhite", new BABYLON.Color3(0.94, 0.94, 0.95), 0.35, 0.2);
    const red = pbr("gasRed", new BABYLON.Color3(0.78, 0.08, 0.08), 0.35, 0.2);
    const yellow = pbr("gasYellow", new BABYLON.Color3(0.98, 0.72, 0.08), 0.4);
    const dark = pbr("gasDark", new BABYLON.Color3(0.1, 0.1, 0.11), 0.4, 0.6);
    const steel = pbr("gasSteel", new BABYLON.Color3(0.7, 0.72, 0.75), 0.25, 0.9);
    const glass = pbr("gasGlass", new BABYLON.Color3(0.2, 0.32, 0.38), 0.04, 0.8); glass.emissiveColor = new BABYLON.Color3(0.15, 0.14, 0.1);
    const lightMat = pbr("gasLight", new BABYLON.Color3(1, 1, 1), 0.3); lightMat.emissiveColor = new BABYLON.Color3(1, 1, 0.95);
    const shopMat = pbr("gasShop", new BABYLON.Color3(0.88, 0.86, 0.8), 0.6); usePh(shopMat, "beige_wall_001", 3, 1);
    const kerb = pbr("gasKerb", new BABYLON.Color3(0.52, 0.52, 0.5), 0.85); usePh(kerb, "concrete_pavement_02", 4, 5); kerb.albedoColor = new BABYLON.Color3(0.8, 0.8, 0.78);
    // fascia texture "WOLF FUEL" (front and back of the canopy)
    const fT = new BABYLON.DynamicTexture("fuelFascia", { width: 1024, height: 128 }, scene, true);
    const fc = fT.getContext(); fc.fillStyle = "#c01414"; fc.fillRect(0, 0, 1024, 128); fc.fillStyle = "#f6b512"; fc.fillRect(0, 96, 1024, 18);
    fc.fillStyle = "#fff"; fc.font = "bold 78px Arial"; fc.textAlign = "center"; fc.textBaseline = "middle"; fc.fillText("WOLF FUEL", 512, 52); fT.update();
    const fasM = new BABYLON.StandardMaterial("fuelFasciaM", scene); fasM.diffuseTexture = fT; fasM.emissiveColor = new BABYLON.Color3(0.5, 0.5, 0.5);
    const pT = new BABYLON.DynamicTexture("fuelPrice", { width: 256, height: 512 }, scene, true);
    const pc = pT.getContext(); pc.fillStyle = "#c01414"; pc.fillRect(0, 0, 256, 512); pc.fillStyle = "#fff"; pc.font = "bold 52px Arial"; pc.textAlign = "center"; pc.fillText("WOLF", 128, 70); pc.fillText("FUEL", 128, 125);
    pc.fillStyle = "#111"; pc.fillRect(16, 160, 224, 330); pc.fillStyle = "#ffcc22"; pc.font = "bold 34px Arial"; pc.fillText("PETROL", 128, 215); pc.fillStyle = "#ff3b30"; pc.font = "bold 56px monospace"; pc.fillText("96.70", 128, 275);
    pc.fillStyle = "#ffcc22"; pc.font = "bold 34px Arial"; pc.fillText("DIESEL", 128, 345); pc.fillStyle = "#ff3b30"; pc.font = "bold 56px monospace"; pc.fillText("89.60", 128, 405); pc.fillStyle = "#7fd0ff"; pc.font = "bold 28px Arial"; pc.fillText("24 x 7", 128, 465); pT.update();
    const priceM = new BABYLON.StandardMaterial("fuelPriceM", scene); priceM.diffuseTexture = pT; priceM.emissiveColor = new BABYLON.Color3(0.7, 0.7, 0.7);
    const sT = new BABYLON.DynamicTexture("martSign", { width: 512, height: 96 }, scene, true);
    const sc = sT.getContext(); sc.fillStyle = "#1a1a1a"; sc.fillRect(0, 0, 512, 96); sc.fillStyle = "#f6b512"; sc.font = "bold 56px Arial"; sc.textAlign = "center"; sc.textBaseline = "middle"; sc.fillText("24/7 WOLF MART", 256, 50); sT.update();
    const martM = new BABYLON.StandardMaterial("martSignM", scene); martM.diffuseTexture = sT; martM.emissiveColor = new BABYLON.Color3(0.7, 0.7, 0.7);
    const screenM = pbr("pumpScreen", new BABYLON.Color3(0.1, 0.3, 0.4), 0.2); screenM.emissiveColor = new BABYLON.Color3(0.25, 0.65, 0.85);
    W.gas.forEach(function (g, gi) {
      const y0 = W.terrainH(g.x, g.z) + 0.05, th = g.rot ? Math.PI / 2 : 0;
      const L = function (lx, lz) { return g.rot ? [g.x + lz, g.z - lx] : [g.x + lx, g.z + lz]; };
      const B = function (mat, w, h, d, lx, y, lz) { const q = L(lx, lz); const m = BABYLON.MeshBuilder.CreateBox("g", { width: w, height: h, depth: d }, scene); m.position.set(q[0], y0 + y, q[1]); m.rotation.y = th; return P(mat, m); };
      B(kerb, 34, 0.2, 44, 0, 0.16, 6);                                                  // forecourt slab
      // canopy: thick roof, red fascia band, lit underside, slim white columns
      B(white, 24, 1.2, 15, 0, 6.2, 0); B(red, 24.3, 0.5, 15.3, 0, 5.55, 0); B(lightMat, 20, 0.05, 11, 0, 5.28, 0);
      [-1, 1].forEach(function (sd) { const q = L(0, sd * 7.66); const f = BABYLON.MeshBuilder.CreatePlane("fas", { width: 24, height: 1.1 }, scene); f.position.set(q[0], y0 + 6.2, q[1]); f.rotation.y = th + (sd > 0 ? Math.PI : 0); P(fasM, f); });
      [[-7, 0], [7, 0]].forEach(function (o) { const q = L(o[0], o[1]); const c = BABYLON.MeshBuilder.CreateCylinder("gcol", { diameter: 0.6, height: 5.2, tessellation: 12 }, scene); c.position.set(q[0], y0 + 2.7, q[1]); P(white, c); });
      // two pump islands with pumps, screens, hoses and yellow bollards
      [-3.5, 3.5].forEach(function (lx) {
        B(kerb, 1.6, 0.25, 9, lx, 0.22, 0);
        [-2.4, 2.4].forEach(function (lz) {
          B(white, 0.9, 1.9, 0.6, lx, 1.3, lz); B(red, 0.95, 0.35, 0.65, lx, 2.1, lz); B(screenM, 0.5, 0.35, 0.62, lx, 1.6, lz);
          [-1, 1].forEach(function (sd) { const q = L(lx + sd * 0.5, lz); const h = BABYLON.MeshBuilder.CreateCylinder("hose", { diameter: 0.06, height: 1.4, tessellation: 6 }, scene); h.position.set(q[0], y0 + 1.1, q[1]); P(dark, h); });
        });
        [-4.6, 4.6].forEach(function (lz) { const q = L(lx, lz); const b = BABYLON.MeshBuilder.CreateCylinder("bol", { diameter: 0.25, height: 1.0, tessellation: 8 }, scene); b.position.set(q[0], y0 + 0.75, q[1]); P(yellow, b); });
      });
      // 24/7 store with glass front, sign and roof units
      B(shopMat, 16, 4.6, 12, 0, 2.4, 16); B(white, 16.6, 0.5, 12.6, 0, 4.9, 16); B(glass, 12, 2.8, 0.15, 0, 1.7, 9.95); B(dark, 1.8, 2.6, 0.2, 4.6, 1.5, 9.9);
      { const q = L(0, 9.88); const sg = BABYLON.MeshBuilder.CreatePlane("mart", { width: 9, height: 1.5 }, scene); sg.position.set(q[0], y0 + 3.9, q[1]); sg.rotation.y = th; P(martM, sg); }
      B(steel, 2.2, 1.1, 1.5, -4, 5.7, 18); B(steel, 1.4, 0.8, 1.4, 4, 5.55, 17);
      // tall price totem by the road, air/water tower, gas cage
      B(dark, 0.5, 6.5, 0.5, 15, 3.3, -9); { const q = L(15, -9); [0, Math.PI].forEach(function (r) { const tp = BABYLON.MeshBuilder.CreatePlane("totem", { width: 2.6, height: 5.2 }, scene); tp.position.set(q[0], y0 + 8.4, q[1]); tp.rotation.y = th + r; P(priceM, tp); }); }
      B(red, 2.7, 5.3, 0.4, 15, 8.4, -9.25);
      B(steel, 0.6, 1.4, 0.6, -14, 0.9, 10); B(red, 2.4, 1.6, 1.4, -14, 1.0, 14);
    });
    Object.keys(parts).forEach(function (k) { const B2 = parts[k]; const m = BABYLON.Mesh.MergeMeshes(B2.a, true, true); if (m) { m.material = B2.m; m.receiveShadows = true; m.freezeWorldMatrix(); } });
  })();

  // ---------- Wolf Repair & Customs garages: drive in, get repaired, modify the car ----------
  (function () {
    if (!W.repairShops) return;
    const wallM = pbr("rsWall", new BABYLON.Color3(0.82, 0.8, 0.76), 0.8); usePh(wallM, "concrete_wall_008", 2, 1);
    const blue = pbr("rsBlue", new BABYLON.Color3(0.08, 0.22, 0.5), 0.5, 0.2);
    const yel = pbr("rsYel", new BABYLON.Color3(0.95, 0.75, 0.1), 0.6);
    const metal = pbr("rsMetal", new BABYLON.Color3(0.5, 0.52, 0.55), 0.4, 0.8);
    const red = pbr("rsRed", new BABYLON.Color3(0.7, 0.08, 0.06), 0.5, 0.3);
    const dark = pbr("rsDark", new BABYLON.Color3(0.06, 0.06, 0.07), 0.7);
    const floorM = pbr("rsFloor", new BABYLON.Color3(0.35, 0.36, 0.38), 0.5, 0.1);
    const lit = new BABYLON.StandardMaterial("rsLit", scene); lit.emissiveColor = new BABYLON.Color3(1, 0.98, 0.9); lit.disableLighting = true;
    const sT = new BABYLON.DynamicTexture("rsSignT", { width: 1024, height: 192 }, scene, true);
    (function () { const c = sT.getContext(); c.fillStyle = "#0d2a5c"; c.fillRect(0, 0, 1024, 192); c.fillStyle = "#ffcc22"; c.fillRect(0, 160, 1024, 32);
      c.fillStyle = "#fff"; c.font = "bold 84px Arial"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("🔧 REPAIR & CUSTOMS", 512, 84); sT.update(); })();
    const signM = new BABYLON.StandardMaterial("rsSignM", scene); signM.diffuseTexture = sT; signM.emissiveColor = new BABYLON.Color3(0.6, 0.6, 0.6); signM.specularColor = BABYLON.Color3.Black();
    const lists = {}; const P = function (m, mesh) { (lists[m.name] = lists[m.name] || { m: m, a: [] }).a.push(mesh); };
    W.repairShops.forEach(function (R) {
      const y0 = W.terrainH(R.x, R.z) + 0.05, th = R.rot ? Math.PI / 2 : 0;
      const L = function (lx, lz) { return R.rot ? [R.gx + lz, R.gz - lx] : [R.gx + lx, R.gz + lz]; };
      const B = function (mat, w, h, d, lx, y, lz) { const q = L(lx, lz); const m = BABYLON.MeshBuilder.CreateBox("rs", { width: w, height: h, depth: d }, scene); m.position.set(q[0], y0 + y, q[1]); m.rotation.y = th; P(mat, m); return m; };
      const x0 = R.lx;
      R.y = y0;
      B(floorM, 14.4, 0.2, 18, x0, 0.0, 4);                                              // floor and apron
      B(wallM, 14.8, 6, 0.4, x0, 3, 13); B(wallM, 0.4, 6, 14.8, x0 - 7.2, 3, 6); B(wallM, 0.4, 6, 14.8, x0 + 7.2, 3, 6);
      B(wallM, 14.8, 1.4, 0.4, x0, 5.3, -1.2);                                           // beam over the open door
      B(blue, 15.4, 0.5, 15.4, x0, 6.25, 6);                                             // roof
      B(yel, 0.3, 4.6, 0.3, x0 - 6.8, 2.3, -1.1); B(yel, 0.3, 4.6, 0.3, x0 + 6.8, 2.3, -1.1);   // striped door posts
      for (let k = 0; k < 6; k++) B(k % 2 ? dark : yel, 13.6, 0.02, 0.6, x0, 0.12, -0.6 - k * 0.0);
      // two-post car lift, tool cabinets, tyre stacks, workbench, compressor
      B(metal, 0.4, 3.6, 0.4, x0 - 2.4, 1.8, 7); B(metal, 0.4, 3.6, 0.4, x0 + 2.4, 1.8, 7); B(red, 5.2, 0.25, 0.5, x0, 3.5, 7);
      B(red, 3.2, 1.1, 0.6, x0 - 4.8, 0.65, 12.4); B(red, 3.2, 0.7, 0.55, x0 - 4.8, 1.6, 12.45); B(metal, 3.3, 0.05, 0.7, x0 - 4.8, 1.22, 12.35);
      B(metal, 2.4, 0.1, 1.0, x0 + 4.6, 1.0, 12.2); B(dark, 0.1, 0.9, 0.9, x0 + 3.5, 0.5, 12.2); B(dark, 0.1, 0.9, 0.9, x0 + 5.7, 0.5, 12.2);
      B(blue, 0.8, 0.9, 0.6, x0 + 6.3, 0.5, 9.5);
      [[-6.3, 9], [-6.3, 7.8]].forEach(function (o) { for (let k = 0; k < 4; k++) { const q = L(x0 + o[0], o[1]); const t = BABYLON.MeshBuilder.CreateTorus("tyre", { diameter: 0.62, thickness: 0.22, tessellation: 16 }, scene); t.position.set(q[0], y0 + 0.12 + k * 0.22, q[1]); P(dark, t); } });
      B(lit, 10, 0.05, 0.3, x0, 5.95, 3); B(lit, 10, 0.05, 0.3, x0, 5.95, 9);
      const q = L(x0, -1.45); const sg = BABYLON.MeshBuilder.CreatePlane("rsSign", { width: 11, height: 2 }, scene); sg.position.set(q[0], y0 + 5.3, q[1]); sg.rotation.y = th; sg.material = signM;
    });
    Object.keys(lists).forEach(function (k) { const B2 = lists[k]; const m = BABYLON.Mesh.MergeMeshes(B2.a, true, true); if (m) { m.material = B2.m; m.receiveShadows = true; m.freezeWorldMatrix(); } });
  })();

  // ---------- Traffic signals (two groups that switch red / green) ----------
  const sigGreen = new BABYLON.Color3(0.1, 1, 0.3), sigRed = new BABYLON.Color3(1, 0.08, 0.05), sigAmber = new BABYLON.Color3(1, 0.6, 0);
  const sigMats = [0, 1].map(function (i) { const m = pbr("sig" + i, new BABYLON.Color3(0.1, 0.1, 0.1), 0.3); m.emissiveColor = sigRed; return m; });
  (function () {
    const pole = BABYLON.MeshBuilder.CreateCylinder("spole", { height: 5, diameter: 0.18, tessellation: 8 }, scene);
    pole.position.y = 2.5; pole.material = poleMatS();
    const head = BABYLON.MeshBuilder.CreateBox("shead", { width: 0.45, height: 1.2, depth: 0.35 }, scene);
    head.position.y = 4.6; head.material = poleMatS();
    const base = BABYLON.Mesh.MergeMeshes([pole, head], true, true);
    base.isVisible = false;
    const lamp0 = BABYLON.MeshBuilder.CreateSphere("slamp0", { diameter: 0.32, segments: 6 }, scene); lamp0.material = sigMats[0]; lamp0.isVisible = false;
    const lamp1 = BABYLON.MeshBuilder.CreateSphere("slamp1", { diameter: 0.32, segments: 6 }, scene); lamp1.material = sigMats[1]; lamp1.isVisible = false;
    W.signals.forEach(function (sg, i) {
      const b = base.createInstance("sig" + i); b.position.set(sg.x, W.cityH(sg.x, sg.z) + 0.15, sg.z);
      const l = (sg.dir ? lamp1 : lamp0).createInstance("sl" + i);
      const facing = sg.dir ? [0.3, 0] : [0, -0.3];
      l.position.set(sg.x + (sg.dir ? -0.2 : 0), 4.75, sg.z + (sg.dir ? 0 : -0.2));
      chunkOf(sg.x, sg.z).meshes.push(b, l);
    });
    function poleMatS() { return sigPoleMat; }
  })();
  let sigT = 0;
  function updateSignals(dt) {
    sigT = (sigT + dt) % 20;
    // group 0 green for 8 s, amber 2 s, then group 1 green 8 s, amber 2 s
    sigMats[0].emissiveColor = sigT < 8 ? sigGreen : (sigT < 10 ? sigAmber : sigRed);
    sigMats[1].emissiveColor = sigT < 10 ? sigRed : (sigT < 18 ? sigGreen : sigAmber);
  }

  // ---------- Port: cargo ship and cranes ----------
  (function () {
    const D = W.DOCK;
    const hullMat = pbr("hull", new BABYLON.Color3(0.12, 0.18, 0.3), 0.6, 0.3);
    const deckMat = pbr("shipDeck", new BABYLON.Color3(0.45, 0.2, 0.15), 0.8);
    const bridgeMat = pbr("shipBridge", new BABYLON.Color3(0.92, 0.92, 0.9), 0.5);
    const cx = (D.x0 + D.x1) / 2, cz = (D.z0 + D.z1) / 2 - 10;
    const hull = BABYLON.MeshBuilder.CreateBox("hullB", { width: 200, height: 14, depth: 32 }, scene);
    hull.position.set(cx, W.WATER + 4, cz); hull.material = hullMat;
    const bow = BABYLON.MeshBuilder.CreateCylinder("bow", { height: 14, diameter: 32, tessellation: 3 }, scene);
    bow.rotation.y = Math.PI / 6; bow.position.set(cx + 100 + 4, W.WATER + 4, cz); bow.scaling.set(0.6, 1, 1); bow.material = hullMat;
    const deck = BABYLON.MeshBuilder.CreateBox("deckS", { width: 200, height: 0.4, depth: 32 }, scene);
    deck.position.set(cx, W.WATER + 11.2, cz); deck.material = deckMat;
    const br = BABYLON.MeshBuilder.CreateBox("shipBr", { width: 14, height: 16, depth: 28 }, scene);
    br.position.set(cx - 85, W.WATER + 19, cz); br.material = bridgeMat;
    // containers stacked on deck
    const cols = [[0.75, 0.15, 0.1], [0.1, 0.35, 0.6], [0.2, 0.5, 0.25], [0.85, 0.55, 0.1], [0.55, 0.55, 0.58]].map(function (c, i) { return pbr("cont" + i, new BABYLON.Color3(c[0], c[1], c[2]), 0.6, 0.3); });
    const stacks = [[], [], [], [], []];
    for (let i = 0; i < 12; i++) for (let k = 0; k < 4; k++) for (let lv = 0; lv < 1 + ((i * 7 + k * 3) % 3); lv++) {
      const c = BABYLON.MeshBuilder.CreateBox("ct", { width: 12.2, height: 2.6, depth: 2.5 }, scene);
      c.position.set(cx - 65 + i * 13, W.WATER + 12.7 + lv * 2.65, cz - 10 + k * 6.5);
      stacks[(i + k + lv) % 5].push(c);
    }
    stacks.forEach(function (g, i) { if (g.length) { const m = BABYLON.Mesh.MergeMeshes(g, true, true); m.material = cols[i]; m.freezeWorldMatrix(); } });
    // two gantry cranes on the quay
    const craneMat = pbr("crane", new BABYLON.Color3(0.85, 0.65, 0.1), 0.5, 0.5);
    [cx - 40, cx + 40].forEach(function (x) {
      const parts = [];
      [[-8, -6], [8, -6], [-8, 6], [8, 6]].forEach(function (o) {
        const leg = BABYLON.MeshBuilder.CreateBox("leg", { width: 1.2, height: 34, depth: 1.2 }, scene);
        leg.position.set(x + o[0], 17.4, D.z1 + 10 + o[1]); parts.push(leg);
        W.addCollider({ x: x + o[0], z: D.z1 + 10 + o[1], r: 0.9, kind: "pillar" });
      });
      const beam = BABYLON.MeshBuilder.CreateBox("boom", { width: 3, height: 3, depth: 80 }, scene);
      beam.position.set(x, 35, D.z1 - 15); parts.push(beam);
      const cab = BABYLON.MeshBuilder.CreateBox("ccab", { width: 18, height: 6, depth: 14 }, scene);
      cab.position.set(x, 37, D.z1 + 10); parts.push(cab);
      const m = BABYLON.Mesh.MergeMeshes(parts, true, true); m.material = craneMat; m.freezeWorldMatrix();
    });
    // quay edge stops cars falling into the dock basin
    for (let x = D.x0; x <= D.x1; x += 2) W.addCollider({ x: x, z: D.z1 + 0.5, r: 0.6, kind: "pillar" });
  })();

  // ---------- Flyover structure: deck, parapets, pillars ----------
  (function () {
    const deck = [], walls = [];
    W.elevList.forEach(function (E) {
    for (let i = 0; i < E.pts.length - 1; i++) {
      const a = E.pts[i], b = E.pts[i + 1];
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), ang = Math.atan2(dx, dz);
      const h = (E.h[i] + E.h[i + 1]) / 2, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      const pitch = -Math.atan2(E.h[i + 1] - E.h[i], len);
      if (h - W.terrainH(mx, mz) > 1.2) {
        const sl = BABYLON.MeshBuilder.CreateBox("fdeck", { width: E.w + 1.6, height: 1.4, depth: len + 0.3 }, scene);
        sl.position.set(mx, h - 0.62, mz); sl.rotation.set(pitch, ang, 0); deck.push(sl);
        [-1, 1].forEach(function (sd) {
          const o = E.w / 2 + 0.5;
          const w = BABYLON.MeshBuilder.CreateBox("fwall", { width: 0.35, height: 1.05, depth: len + 0.3 }, scene);
          w.position.set(mx + Math.cos(ang) * o * sd, h + 0.62, mz - Math.sin(ang) * o * sd); w.rotation.set(pitch, ang, 0); walls.push(w);
        });
      }
    }
    });
    W.flyPillars.forEach(function (p) {
      const E = p.E || W.elevated, gh = W.terrainH(p.x, p.z), ph = p.h - gh;
      const c = BABYLON.MeshBuilder.CreateCylinder("fpil", { height: ph - 1.3, diameter: 2.2, tessellation: 14 }, scene);
      c.position.set(p.x, gh + (ph - 1.3) / 2 - 0.5, p.z); deck.push(c);
      const cap = BABYLON.MeshBuilder.CreateBox("fcap", { width: 9, height: 1.2, depth: 2.6 }, scene);
      cap.position.set(p.x, p.h - 1.9, p.z);
      const i = E.pts.findIndex(function (q) { return q[0] === p.x && q[1] === p.z; });
      const q = E.pts[Math.min(E.pts.length - 1, i + 1)];
      cap.rotation.y = Math.atan2(q[0] - p.x, q[1] - p.z) + Math.PI / 2;
      deck.push(cap);
    });
    if (deck.length) { const m = BABYLON.Mesh.MergeMeshes(deck, true, true); m.material = concreteMat; m.receiveShadows = true; m.freezeWorldMatrix(); }
    if (walls.length) { const m = BABYLON.Mesh.MergeMeshes(walls, true, true); m.material = concreteMat; m.receiveShadows = true; m.freezeWorldMatrix(); }
  })();

  // ---------- Wolf Raceway: entry road, gate, and the circuit model (loaded when the player comes near) ----------
  const raceway = { loading: false, root: null };
  (function () {
    const E = W.raceEntry; if (!W.MOTEGI || !E) return;
    const segs = [];
    for (let i = 0; i < E.pts.length - 1; i++) { const a = E.pts[i], b = E.pts[i + 1]; segs.push(stripMesh("rwEntry", a[0], a[1], b[0], b[1], E.w, function (x, z) { return W.groundH(x, z) + 0.14; }, 6)); }
    const em = BABYLON.Mesh.MergeMeshes(segs, true, true); em.material = ruralRoadMat; em.receiveShadows = true; em.freezeWorldMatrix();
    const g = E.gate, ang = E.ang, y = W.groundH(g[0], g[1]), c = Math.cos(ang), s2 = Math.sin(ang), o = E.w / 2 + 1.6;
    const parts = [];
    [-1, 1].forEach(function (sd) {
      const p = BABYLON.MeshBuilder.CreateBox("rwPost", { width: 1.3, height: 10, depth: 1.3 }, scene);
      p.position.set(g[0] + c * o * sd, y + 5, g[1] - s2 * o * sd); parts.push(p);
      W.addCollider({ x: p.position.x, z: p.position.z, r: 0.8, kind: "pillar" });
    });
    const beam = BABYLON.MeshBuilder.CreateBox("rwBeam", { width: o * 2 + 1.3, height: 0.6, depth: 1.0 }, scene);
    beam.position.set(g[0], y + 10.2, g[1]); beam.rotation.y = ang; parts.push(beam);
    const pm = BABYLON.Mesh.MergeMeshes(parts, true, true); pm.material = pbr("rwGate", new BABYLON.Color3(0.12, 0.12, 0.14), 0.4, 0.7); pm.freezeWorldMatrix();
    const tex = new BABYLON.DynamicTexture("rwSignTex", { width: 1024, height: 160 }, scene, true);
    const ctx = tex.getContext();
    ctx.fillStyle = "#b5121b"; ctx.fillRect(0, 0, 1024, 160);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, 1024, 10); ctx.fillRect(0, 150, 1024, 10);
    ctx.font = "bold 92px Arial"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("WOLF RACEWAY", 512, 84);
    tex.update();
    const sm = new BABYLON.StandardMaterial("rwSign", scene); sm.diffuseTexture = tex; sm.emissiveTexture = tex; sm.specularColor = new BABYLON.Color3(0, 0, 0);
    [[-1, 0], [1, Math.PI]].forEach(function (q) {
      const pl2 = BABYLON.MeshBuilder.CreatePlane("rwSign", { width: o * 2 - 1, height: (o * 2 - 1) * 160 / 1024 * 1.6 }, scene);
      pl2.material = sm; pl2.rotation.y = ang + q[1];
      pl2.position.set(g[0] + s2 * 0.55 * q[0], y + 8.6, g[1] + c * 0.55 * q[0]);
    });
  })();
  // army base: radar turns, the gate opens for you, and staying inside brings the army (wanted stars)
  let armyT = 0, armyWarned = false;
  function updateArmy(dt) {
    const A = W.ARMY; if (!A) return;
    const x = mode === "foot" ? pl.x : st.x, z = mode === "foot" ? pl.z : st.z;
    if (W.armyBoom) { const near = Math.hypot(x - A.gateX, z - A.z0) < 25; const r = W.armyBoom.rotation.z; W.armyBoom.rotation.z = r + ((near ? 1.4 : 0) - r) * Math.min(1, dt * 3); W.armyBoom.position.x = A.gateX - 0.5 - 8.5 * (1 - Math.cos(W.armyBoom.rotation.z)); W.armyBoom.position.y = A.h + 1.15 + 8.5 * Math.sin(W.armyBoom.rotation.z); }
    const inside = x > A.x0 && x < A.x1 && z > A.z0 && z < A.z1;
    if (!inside) { armyT = 0; armyWarned = false; return; }
    armyT += dt;
    if (!armyWarned) { armyWarned = true; toast("⚠ Army Base! Restricted area - leave now"); }
    if (armyT > 10 && wanted < 3) { addWanted(3 - wanted, "army"); armyT = 0; }
  }
  function updateRaceway() {
    const M = W.MOTEGI; if (!M || raceway.loading) return;
    const x = mode === "foot" ? pl.x : st.x, z = mode === "foot" ? pl.z : st.z;
    if (W.rectDist(x, z, M.rect) > 1500) return;
    raceway.loading = true;
    toast("Loading Wolf Raceway...");
    BABYLON.SceneLoader.ImportMeshAsync("", "models/track/", "motegi.glb", scene).then(function (res) {
      const root = res.meshes[0], k = M.S / 1000;
      root.rotationQuaternion = BABYLON.Quaternion.Identity(); root.rotation.set(0, 0, 0);
      root.scaling.set(k, k, -k); root.position.set(M.ox, M.B, M.oz);
      root.computeWorldMatrix(true);
      res.meshes.forEach(function (m) {
        m.isPickable = false;
        if (m.getTotalVertices && m.getTotalVertices() > 0) { m.receiveShadows = true; m.computeWorldMatrix(true); m.freezeWorldMatrix(); }
        const mt = m.material;
        if (mt && mt.getClassName && mt.getClassName() === "PBRMaterial") { mt.environmentIntensity = 0.7; if (mt.metallic === undefined || mt.metallic === null) mt.metallic = 0; }
      });
      raceway.root = root;
    }).catch(function (e) { console.warn("raceway failed", e); });
  }

  // ---------- Broken bridge pieces in the river under the jump gap ----------
  (function () {
    const G = W.jumpGap; if (!G) return;
    const parts = [];
    const ang = Math.atan2(G.b[0] - G.a[0], G.b[1] - G.a[1]);
    [[0.25, -3, 0.5], [0.55, 4, -0.4], [0.8, -1, 0.3]].forEach(function (o) {
      const x = G.a[0] + (G.b[0] - G.a[0]) * o[0], z = G.a[1] + (G.b[1] - G.a[1]) * o[0];
      const b = BABYLON.MeshBuilder.CreateBox("chunk", { width: 7, height: 1.4, depth: 6 }, scene);
      b.position.set(x + Math.cos(ang) * o[1], W.WATER + 0.2, z - Math.sin(ang) * o[1]);
      b.rotation.set(o[2], ang + o[2], o[2] * 0.6); b.material = concreteMat; parts.push(b);
    });
    // warning boards before the broken end
    const E = W.elevList.find(function (e) { return e.broken === "A"; });
    if (E) {
      const n = E.pts.length;
      [n - 12, n - 30].forEach(function (i) {
        const p = E.pts[i]; if (!p) return;
        const sign = BABYLON.MeshBuilder.CreateBox("jsign", { width: 3.4, height: 1.6, depth: 0.15 }, scene);
        const q = E.pts[i + 1], a2 = Math.atan2(q[0] - p[0], q[1] - p[1]);
        sign.position.set(p[0] + Math.cos(a2) * (E.w / 2 + 1.5), E.h[i] + 3, p[1] - Math.sin(a2) * (E.w / 2 + 1.5));
        sign.rotation.y = a2; sign.material = stripeMat; parts.push(sign);
      });
    }
    if (parts.length) { const m = BABYLON.Mesh.MergeMeshes(parts, true, true, undefined, false, true); m.freezeWorldMatrix(); }
  })();

  // ---------- City centre: roundabout island, fountain, waterfall wall with the WOLF CITY sign ----------
  let fallTex = null;
  (function () {
    const P = W.PLAZA, parts = [];
    const stone = pbr("plazaStone", new BABYLON.Color3(0.75, 0.72, 0.66), 0.8);
    usePh(stone, "brick_wall_02", 20, 2);
    // island with lawn and fountain
    const isl = BABYLON.MeshBuilder.CreateCylinder("island", { diameter: (P.R - 6.5) * 2, height: 0.5, tessellation: 64 }, scene);
    isl.position.set(P.cx, 0.25, P.cz); isl.material = concreteMat;
    const lawn = BABYLON.MeshBuilder.CreateDisc("islLawn", { radius: P.R - 8, tessellation: 64 }, scene);
    lawn.rotation.x = Math.PI / 2; lawn.position.set(P.cx, 0.52, P.cz); lawn.material = lawnMat;
    const basin = BABYLON.MeshBuilder.CreateTorus("basin", { diameter: 20, thickness: 1.2, tessellation: 48 }, scene);
    basin.position.set(P.cx, 1.0, P.cz); basin.material = stone;
    const bw = BABYLON.MeshBuilder.CreateDisc("basinW", { radius: 9.6, tessellation: 48 }, scene);
    bw.rotation.x = Math.PI / 2; bw.position.set(P.cx, 1.1, P.cz); bw.material = waterMat;
    const ped = BABYLON.MeshBuilder.CreateCylinder("ped", { diameterTop: 2.2, diameterBottom: 3.4, height: 5, tessellation: 24 }, scene);
    ped.position.set(P.cx, 3.4, P.cz); ped.material = stone;
    // wolf emblem on top of the fountain (both sides)
    const et = new BABYLON.DynamicTexture("emblemT", { width: 256, height: 256 }, scene, true);
    const ec = et.getContext(); ec.clearRect(0, 0, 256, 256);
    ec.fillStyle = "#d9a520"; ec.beginPath(); ec.arc(128, 128, 120, 0, Math.PI * 2); ec.fill();
    ec.fillStyle = "#151515"; ec.font = "bold 150px Arial"; ec.textAlign = "center"; ec.textBaseline = "middle"; ec.fillText("W", 128, 136); et.update(); et.hasAlpha = true;
    const em = new BABYLON.StandardMaterial("emblemM", scene); em.diffuseTexture = et; em.emissiveColor = new BABYLON.Color3(0.35, 0.3, 0.2); em.backFaceCulling = false; em.useAlphaFromDiffuseTexture = true;
    const emb = BABYLON.MeshBuilder.CreatePlane("emblem", { size: 5.5 }, scene);
    emb.position.set(P.cx, 8.6, P.cz); emb.material = em; emb.billboardMode = BABYLON.Mesh.BILLBOARDMODE_Y;
    // waterfall wall and terrace walls
    const wall = BABYLON.MeshBuilder.CreateBox("fallWall", { width: P.wallX * 2, height: W.CITY_LIFT + 0.8, depth: 2.4 }, scene);
    wall.position.set(0, (W.CITY_LIFT + 0.8) / 2, P.wallZ); wall.material = stone; parts.push(wall);
    [-1, 1].forEach(function (sd) {
      const sw = BABYLON.MeshBuilder.CreateBox("terraceWall", { width: 2.4, height: W.CITY_LIFT + 0.8, depth: 168 - P.wallZ }, scene);
      sw.position.set(sd * P.wallX, (W.CITY_LIFT + 0.8) / 2, (P.wallZ + 168) / 2); sw.material = stone; parts.push(sw);
    });
    // falling water sheet (texture scrolls down)
    fallTex = noiseTex("fallTex", 256, [200, 225, 235], 60, function (ctx, sz) {
      for (let k = 0; k < 140; k++) { ctx.fillStyle = "rgba(255,255,255," + (0.2 + Math.random() * 0.5) + ")"; ctx.fillRect(Math.random() * sz, Math.random() * sz, 2 + Math.random() * 3, 20 + Math.random() * 60); }
    });
    fallTex.uScale = 8; fallTex.vScale = 1.5;
    const fm = new BABYLON.StandardMaterial("fallM", scene); fm.diffuseTexture = fallTex; fm.alpha = 0.82;
    fm.emissiveColor = new BABYLON.Color3(0.35, 0.42, 0.45); fm.specularColor = new BABYLON.Color3(0.6, 0.6, 0.6); fm.backFaceCulling = false;
    const fall = BABYLON.MeshBuilder.CreatePlane("fall", { width: 120, height: W.CITY_LIFT + 0.4 }, scene);
    fall.position.set(0, (W.CITY_LIFT + 0.4) / 2, P.wallZ - 1.35); fall.material = fm;
    const pool = BABYLON.MeshBuilder.CreateGround("fallPool", { width: 130, height: 13 }, scene);
    pool.position.set(0, 0.35, P.wallZ - 8); pool.material = waterMat;
    const rim = BABYLON.MeshBuilder.CreateBox("poolRim", { width: 132, height: 0.7, depth: 0.8 }, scene);
    rim.position.set(0, 0.35, P.wallZ - 14.8); rim.material = stone; parts.push(rim);
    W.addCollider({ x: 0, z: P.wallZ - 8, hw: 66, hd: 7, kind: "building" });
    // WOLF CITY sign standing on top of the waterfall
    const st2 = new BABYLON.DynamicTexture("signT", { width: 1024, height: 256 }, scene, true);
    const c = st2.getContext(); c.clearRect(0, 0, 1024, 256);
    c.font = "bold 190px Arial Black, Arial"; c.textAlign = "center"; c.textBaseline = "middle";
    c.lineWidth = 14; c.strokeStyle = "#111"; c.strokeText("WOLF CITY", 512, 136);
    const gr = c.createLinearGradient(0, 40, 0, 220); gr.addColorStop(0, "#ffe38a"); gr.addColorStop(0.5, "#e0a51e"); gr.addColorStop(1, "#9a6a0c");
    c.fillStyle = gr; c.fillText("WOLF CITY", 512, 136); st2.update(); st2.hasAlpha = true;
    const sm2 = new BABYLON.StandardMaterial("signM", scene); sm2.diffuseTexture = st2; sm2.useAlphaFromDiffuseTexture = true;
    sm2.emissiveColor = new BABYLON.Color3(0.55, 0.45, 0.25); sm2.backFaceCulling = false;
    const sign = BABYLON.MeshBuilder.CreatePlane("wolfSign", { width: 72, height: 18 }, scene);
    sign.position.set(0, W.CITY_LIFT + 9.5, P.wallZ + 3); sign.material = sm2;
    const frame = BABYLON.MeshBuilder.CreateBox("signBase", { width: 76, height: 1, depth: 3 }, scene);
    frame.position.set(0, W.CITY_LIFT + 0.6, P.wallZ + 3); frame.material = stone; parts.push(frame);
    [-30, -10, 10, 30].forEach(function (x) { const po = BABYLON.MeshBuilder.CreateBox("signPost", { width: 0.6, height: 9, depth: 0.6 }, scene); po.position.set(x, W.CITY_LIFT + 5, P.wallZ + 3.4); po.material = sigPoleMat; parts.push(po); });
    const m = BABYLON.Mesh.MergeMeshes(parts, true, true, undefined, false, true); m.receiveShadows = true; m.freezeWorldMatrix();
  })();

  // ---------- Driveways (one lane) to every building ----------
  (function () {
    const parts = [];
    (W.drives || []).forEach(function (d) {
      if (d.path) {
        const a = d.path[0], b = d.path[1];
        parts.push(stripMesh("drv", a[0], a[1], b[0], b[1], d.w, function (x, z) { return W.groundH(x, z) + 0.13; }, 4));
      } else parts.push(drapeRect("drv", d.x, d.z, Math.abs(d.w), Math.abs(d.d), cityY(0.18), 4));
    });
    if (parts.length) { const m = BABYLON.Mesh.MergeMeshes(parts, true, true); m.material = crossMat; m.receiveShadows = true; m.freezeWorldMatrix(); }
  })();

  // ---------- Detailed small buildings (shops, temples, churches, graveyard) ----------
  // all parts are collected per material and merged at the end, so there are few draw calls
  const bucketsD = {};
  function put(mat, mesh) { (bucketsD[mat.name] || (bucketsD[mat.name] = { m: mat, a: [] })).a.push(mesh); return mesh; }
  function bx(mat, w, h, d, x, y, z, ry) { const m = BABYLON.MeshBuilder.CreateBox("d", { width: w, height: h, depth: d }, scene); m.position.set(x, y, z); if (ry) m.rotation.y = ry; return put(mat, m); }
  function flushD() { Object.keys(bucketsD).forEach(function (k) { const B = bucketsD[k]; if (!B.a.length) return; const m = BABYLON.Mesh.MergeMeshes(B.a, true, true); if (m) { m.material = B.m; m.receiveShadows = true; m.freezeWorldMatrix(); } B.a = []; }); }
  const facadeMats = [
    (function () { const m = pbr("fBrick", new BABYLON.Color3(1, 1, 1), 0.85); usePh(m, "brick_wall_02", 2, 1); return m; })(),
    (function () { const m = pbr("fPlaster", new BABYLON.Color3(0.95, 0.9, 0.82), 0.8); usePh(m, "beige_wall_001", 2, 1); return m; })(),
    (function () { const m = pbr("fTile", new BABYLON.Color3(1, 1, 1), 0.6); usePh(m, "concrete_tile_facade", 2, 1); return m; })(),
    (function () { const m = pbr("fConc", new BABYLON.Color3(0.85, 0.85, 0.83), 0.85); usePh(m, "concrete_wall_008", 2, 1); return m; })()
  ];
  const trimM = pbr("trimWhite", new BABYLON.Color3(0.93, 0.92, 0.9), 0.5);
  const darkM = pbr("trimDark", new BABYLON.Color3(0.12, 0.12, 0.13), 0.4, 0.6);
  const shopGlassM = pbr("shopGlass2", new BABYLON.Color3(0.25, 0.38, 0.45), 0.04, 0.8); shopGlassM.emissiveColor = new BABYLON.Color3(0.12, 0.11, 0.08);
  const acM = pbr("acUnit", new BABYLON.Color3(0.7, 0.72, 0.74), 0.5, 0.5);
  const plantM = pbr("planter", new BABYLON.Color3(0.25, 0.42, 0.18), 0.9);
  // striped awnings, one texture per colour
  const awnCache = {};
  function awnMat(col) {
    if (awnCache[col]) return awnCache[col];
    const m = pbr("awn_" + col, new BABYLON.Color3(1, 1, 1), 0.7);
    m.albedoTexture = noiseTex("awnT_" + col, 128, [240, 240, 236], 4, function (ctx, s2) { ctx.fillStyle = col; for (let x = 0; x < s2; x += 32) ctx.fillRect(x, 0, 16, s2); ctx.fillStyle = "rgba(0,0,0,.25)"; ctx.fillRect(0, s2 - 10, s2, 10); });
    m.albedoTexture.uScale = 3; m.backFaceCulling = false;
    return (awnCache[col] = m);
  }
  (W.shops || []).forEach(function (sh, i) {
    const f = sh.rot === 2 ? -1 : 1, y = sh.y, fz = sh.z + f * sh.d / 2, fac = facadeMats[i % facadeMats.length];
    bx(darkM, sh.w + 0.4, 0.5, sh.d + 0.4, sh.x, y + 0.25, sh.z);                              // plinth
    bx(fac, sh.w, sh.h, sh.d, sh.x, y + sh.h / 2, sh.z);                                        // walls
    bx(trimM, sh.w + 0.6, 0.5, sh.d + 0.6, sh.x, y + sh.h + 0.1, sh.z);                       // cornice
    bx(fac, sh.w, 0.9, 0.3, sh.x, y + sh.h + 0.8, fz - f * 0.15);                              // front parapet
    [-1, 1].forEach(function (sd) { bx(trimM, 0.7, sh.h, 0.5, sh.x + sd * (sh.w / 2 - 0.35), y + sh.h / 2, fz + f * 0.1); });   // pilasters
    bx(shopGlassM, sh.w - 2.2, 3.0, 0.15, sh.x, y + 2.0, fz + f * 0.08);                       // shop window
    for (let k = -2; k <= 2; k++) bx(darkM, 0.12, 3.0, 0.2, sh.x + k * (sh.w - 2.2) / 4, y + 2.0, fz + f * 0.12);   // mullions
    bx(darkM, 1.6, 2.6, 0.2, sh.x + (sh.w / 2 - 2.4), y + 1.8, fz + f * 0.14);                // door
    const aw = bx(awnMat(sh.col), sh.w - 1.2, 0.12, 2.6, sh.x, y + 3.75, fz + f * 1.2); aw.rotation.x = f * 0.28;
    // light box sign above the awning
    const t = new BABYLON.DynamicTexture("shopT" + i, { width: 512, height: 96 }, scene, true);
    const c = t.getContext(); c.fillStyle = "#151515"; c.fillRect(0, 0, 512, 96); c.fillStyle = sh.col; c.fillRect(6, 6, 500, 84);
    c.fillStyle = "#fff"; c.font = "bold 54px Arial"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(sh.name, 256, 50); t.update();
    const smat = new BABYLON.StandardMaterial("shopS" + i, scene); smat.diffuseTexture = t; smat.emissiveColor = new BABYLON.Color3(0.75, 0.75, 0.75);
    const sign = BABYLON.MeshBuilder.CreatePlane("shopSign", { width: sh.w - 3, height: 1.4 }, scene);
    sign.position.set(sh.x, y + 5.0, fz + f * 0.3); sign.rotation.y = f > 0 ? Math.PI : 0; sign.material = smat; chunkOf(sh.x, sh.z).meshes.push(sign);
    // roof units and a planter by the door
    bx(acM, 2.2, 1.2, 1.6, sh.x - sh.w / 4, y + sh.h + 0.95, sh.z - f * 2); bx(acM, 1.4, 0.9, 1.4, sh.x + sh.w / 4, y + sh.h + 0.8, sh.z);
    bx(darkM, 1.2, 0.6, 1.2, sh.x - sh.w / 2 + 1.4, y + 0.6, fz + f * 1.2); bx(plantM, 1.0, 0.6, 1.0, sh.x - sh.w / 2 + 1.4, y + 1.1, fz + f * 1.2);
  });

  // temples: platform with steps, pillared hall (mandapa), tall carved shikhara with small spires, kalash and saffron flag
  (function () {
    const sand = pbr("templeStone", new BABYLON.Color3(0.9, 0.76, 0.56), 0.8); usePh(sand, "beige_wall_001", 3, 3); sand.albedoColor = new BABYLON.Color3(1, 0.85, 0.65);
    const red = pbr("templeRed", new BABYLON.Color3(0.78, 0.3, 0.14), 0.7);
    const gold = pbr("templeGold", new BABYLON.Color3(0.95, 0.7, 0.2), 0.3, 0.9);
    const saffron = pbr("saffron", new BABYLON.Color3(1, 0.5, 0.05), 0.6); saffron.backFaceCulling = false;
    const whiteT = pbr("templeWhite", new BABYLON.Color3(0.96, 0.94, 0.9), 0.6);
    (W.temples || []).forEach(function (T) {
      const y = T.y, x = T.x, z = T.z, f = T.rot === 2 ? 1 : -1;   // f: side the entrance faces
      bx(sand, 28, 1.2, 28, x, y + 0.6, z); bx(sand, 24, 1.0, 24, x, y + 1.7, z);
      for (let k = 0; k < 4; k++) bx(sand, 8, 0.45, 1.2, x, y + 0.25 + k * 0.5, z + f * (14.5 + (3 - k) * 1.1));          // steps
      // boundary wall with a gate
      [-1, 1].forEach(function (sd) { bx(whiteT, 1, 2.4, 28, x + sd * 14, y + 2.4, z); bx(whiteT, 10, 2.4, 1, x + sd * 9, y + 2.4, z + f * 14); bx(whiteT, 28, 2.4, 1, x, y + 2.4, z - f * 14); });
      bx(red, 1, 5, 1, x - 4.5, y + 4.7, z + f * 14); bx(red, 1, 5, 1, x + 4.5, y + 4.7, z + f * 14); bx(red, 10, 1.2, 1.2, x, y + 7.4, z + f * 14);   // gate arch
      // mandapa: open hall with columns in front of the sanctum
      for (let a2 = -1; a2 <= 1; a2 += 2) for (let b2 = 0; b2 < 3; b2++) { const col = BABYLON.MeshBuilder.CreateCylinder("tcol", { diameter: 0.8, height: 5, tessellation: 10 }, scene); col.position.set(x + a2 * 4, y + 4.7, z + f * (3 + b2 * 3)); put(whiteT, col); }
      bx(sand, 10, 1.0, 11, x, y + 7.6, z + f * 6); const dome = BABYLON.MeshBuilder.CreateSphere("tdome", { diameter: 7, segments: 12, slice: 0.5 }, scene); dome.position.set(x, y + 8.1, z + f * 6); put(sand, dome);
      // sanctum and shikhara
      bx(sand, 10, 7, 10, x, y + 5.7, z - f * 4);
      for (let k = 0; k < 7; k++) { const w = 10 - k * 1.25; bx(k % 2 ? red : sand, w, 2.0, w, x, y + 10.2 + k * 1.95, z - f * 4); }
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (o) { const mini = BABYLON.MeshBuilder.CreateCylinder("tmini", { diameterTop: 0, diameterBottom: 2.4, height: 4, tessellation: 8 }, scene); mini.position.set(x + o[0] * 4.2, y + 11.5, z - f * 4 + o[1] * 4.2); put(sand, mini); });
      const top = BABYLON.MeshBuilder.CreateCylinder("tTop", { diameterTop: 0.6, diameterBottom: 3, height: 3, tessellation: 12 }, scene); top.position.set(x, y + 25.4, z - f * 4); put(gold, top);
      const kal = BABYLON.MeshBuilder.CreateSphere("kalash", { diameter: 1.4, segments: 8 }, scene); kal.position.set(x, y + 27.4, z - f * 4); put(gold, kal);
      const pole = BABYLON.MeshBuilder.CreateCylinder("fpole", { diameter: 0.12, height: 5 }, scene); pole.position.set(x + 0.8, y + 29.6, z - f * 4); put(darkM, pole);
      const flag = BABYLON.MeshBuilder.CreatePlane("flag", { width: 2.4, height: 1.3 }, scene); flag.position.set(x + 2.0, y + 31.3, z - f * 4); put(saffron, flag);
    });
  })();

  // churches: nave with buttresses and tall stained-glass windows, bell tower with clock and spire, rose window
  (function () {
    const stone = pbr("churchStone", new BABYLON.Color3(0.92, 0.9, 0.85), 0.75); usePh(stone, "concrete_wall_008", 3, 2); stone.albedoColor = new BABYLON.Color3(1, 0.98, 0.93);
    const roofM = pbr("churchRoof", new BABYLON.Color3(0.32, 0.18, 0.15), 0.7);
    const stained = new BABYLON.StandardMaterial("stained", scene);
    stained.diffuseTexture = noiseTex("stainedT", 128, [40, 60, 120], 10, function (ctx, s2) { const cs = ["#1e5fbf", "#c0262b", "#e0b020", "#2a9a4a", "#7a2aa0"]; for (let y = 0; y < s2; y += 16) for (let x = 0; x < s2; x += 16) { ctx.fillStyle = cs[(x / 16 + y / 16 * 3) % 5]; ctx.fillRect(x + 1, y + 1, 14, 14); } });
    stained.emissiveColor = new BABYLON.Color3(0.55, 0.55, 0.55);
    const clockM = new BABYLON.StandardMaterial("clockM", scene);
    clockM.diffuseTexture = noiseTex("clockT", 128, [240, 236, 220], 2, function (ctx, s2) { ctx.strokeStyle = "#222"; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(64, 64, 58, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(64, 64); ctx.lineTo(64, 20); ctx.moveTo(64, 64); ctx.lineTo(95, 64); ctx.stroke(); }); clockM.emissiveColor = new BABYLON.Color3(0.4, 0.4, 0.4);
    const gold = pbr("crossGold", new BABYLON.Color3(0.95, 0.75, 0.25), 0.3, 0.9);
    (W.churches || []).forEach(function (C) {
      const y = C.y, x = C.x, z = C.z, f = C.rot === 2 ? -1 : 1;
      bx(stone, 18, 0.8, 40, x, y + 0.4, z);
      bx(stone, 16, 11, 36, x, y + 6.3, z);
      const roof = BABYLON.MeshBuilder.CreateCylinder("croof", { diameter: 19, height: 37, tessellation: 3 }, scene);
      roof.rotation.x = Math.PI / 2; roof.rotation.z = Math.PI / 2; roof.scaling.set(1, 1, 0.62); roof.position.set(x, y + 14, z); put(roofM, roof);
      for (let k = -2; k <= 2; k++) [-1, 1].forEach(function (sd) {
        bx(stone, 1.4, 8, 1.6, x + sd * 8.6, y + 4.6, z + k * 7.2);                       // buttresses
        if (k < 2) bx(stained, 0.2, 6, 2.2, x + sd * 8.05, y + 6.5, z + k * 7.2 + 3.6);   // tall windows
      });
      // tower at the front with clock, belfry and spire
      bx(stone, 8, 24, 8, x, y + 12.4, z + f * 21);
      [-1, 1].forEach(function (sd) { bx(stained, 2, 4, 0.2, x + sd * 2, y + 18, z + f * 25.05); });
      const ck = BABYLON.MeshBuilder.CreatePlane("clock", { size: 3.4 }, scene); ck.position.set(x, y + 21.5, z + f * 25.06); ck.rotation.y = f > 0 ? Math.PI : 0; ck.material = clockM;
      bx(stone, 9, 1, 9, x, y + 24.9, z + f * 21);
      const spire = BABYLON.MeshBuilder.CreateCylinder("spire", { diameterTop: 0, diameterBottom: 8.5, height: 12, tessellation: 4 }, scene); spire.rotation.y = Math.PI / 4; spire.position.set(x, y + 31.4, z + f * 21); put(roofM, spire);
      bx(gold, 0.35, 3.2, 0.35, x, y + 39, z + f * 21); bx(gold, 1.8, 0.35, 0.35, x, y + 39.6, z + f * 21);
      const rose = BABYLON.MeshBuilder.CreateDisc("rose", { radius: 2.2, tessellation: 24 }, scene); rose.position.set(x, y + 9, z + f * 18.06); rose.rotation.y = f > 0 ? Math.PI : 0; rose.material = stained;
      bx(roofM, 3.2, 5, 0.4, x, y + 3.3, z + f * 25.1);                                    // door
      for (let k = 0; k < 3; k++) bx(stone, 9, 0.4, 1.2, x, y + 0.2 + k * 0.4, z + f * (26 + (2 - k) * 1.1));
    });
  })();

  // graveyard: grass, rows of headstones and crosses, iron fence with a gate, a few trees
  (function () {
    const stoneG = pbr("grave", new BABYLON.Color3(0.6, 0.6, 0.6), 0.85); usePh(stoneG, "concrete_wall_008", 1, 1);
    const iron = pbr("iron", new BABYLON.Color3(0.08, 0.08, 0.09), 0.5, 0.8);
    (W.graveyards || []).forEach(function (G) {
      const y = G.y;
      const g = drapeRect("gyard", G.x, G.z, G.w, G.d, function (x, z) { return W.terrainH(x, z) + 0.12; }, 4); g.material = lawnMat;
      for (let i = 0; i < 7; i++) for (let k = 0; k < 8; k++) {
        const x = G.x - G.w / 2 + 6 + i * (G.w - 12) / 6, z = G.z - G.d / 2 + 6 + k * (G.d - 12) / 7, kind = (i * 7 + k * 3) % 5;
        if (kind === 0) { bx(stoneG, 0.25, 1.7, 0.2, x, y + 0.85, z); bx(stoneG, 1.0, 0.22, 0.2, x, y + 1.3, z); }
        else { bx(stoneG, 0.9, 0.9 + (kind % 2) * 0.3, 0.22, x, y + 0.5, z); const r = BABYLON.MeshBuilder.CreateCylinder("gtop", { diameter: 0.9, height: 0.22, tessellation: 12, arc: 0.5 }, scene); r.rotation.x = Math.PI / 2; r.rotation.z = Math.PI / 2; r.position.set(x, y + 0.95 + (kind % 2) * 0.3, z); put(stoneG, r); bx(stoneG, 1.0, 0.1, 1.8, x, y + 0.08, z + 1.0); }
      }
      [[0, -1], [0, 1], [-1, 0], [1, 0]].forEach(function (o) {
        const len = o[0] ? G.d : G.w;
        bx(iron, o[0] ? 0.1 : len, 0.1, o[0] ? len : 0.1, G.x + o[0] * G.w / 2, y + 1.5, G.z + o[1] * G.d / 2);
        for (let t = -len / 2; t <= len / 2; t += 1.2) { if (o[1] === -1 && Math.abs(t) < 3) continue; bx(iron, 0.06, 1.6, 0.06, G.x + (o[0] ? o[0] * G.w / 2 : t), y + 0.8, G.z + (o[0] ? t : o[1] * G.d / 2)); }
      });
      W.addCollider({ x: G.x, z: G.z, hw: G.w / 2, hd: G.d / 2, kind: "building" });
    });
  })();
  const bedSpots = [];   // beds you can sleep in (houses, hotel room)
  // ---------- Walk-in houses (3 styles): Indian modern, European brick cottage (MadOut style), American suburban ----------
  (function () {
    const tex = function (name, base, draw, u, v) { const m = pbr(name, new BABYLON.Color3(1, 1, 1), 0.8); m.albedoTexture = noiseTex(name + "T", 256, base, 10, draw); m.albedoTexture.uScale = u || 1; m.albedoTexture.vScale = v || 1; return m; };
    const woodFloor = tex("hWoodFloor", [150, 105, 70], function (c, s2) { for (let y = 0; y < s2; y += 16) { c.fillStyle = "rgba(0,0,0," + (0.05 + Math.random() * 0.12) + ")"; c.fillRect(0, y, s2, 15); c.fillStyle = "rgba(0,0,0,.35)"; c.fillRect(0, y + 15, s2, 1); c.fillRect(Math.random() * s2, y, 1, 16); } }, 3, 3);
    const tiles = tex("hRoofTile", [150, 55, 35], function (c, s2) { for (let y = 0; y < s2; y += 16) for (let x = (y / 16) % 2 ? 0 : 8; x < s2; x += 16) { c.fillStyle = "rgba(0,0,0," + (0.15 + Math.random() * 0.15) + ")"; c.beginPath(); c.arc(x + 8, y + 16, 8, Math.PI, 0); c.fill(); } }, 6, 4);
    const shingle = tex("hShingle", [70, 72, 78], function (c, s2) { for (let y = 0; y < s2; y += 12) for (let x = (y / 12) % 2 ? 0 : 10; x < s2; x += 20) { c.fillStyle = "rgba(0,0,0," + (0.1 + Math.random() * 0.2) + ")"; c.fillRect(x, y, 19, 11); } }, 6, 4);
    const siding = tex("hSiding", [214, 206, 188], function (c, s2) { for (let y = 0; y < s2; y += 12) { c.fillStyle = "rgba(0,0,0,.18)"; c.fillRect(0, y + 10, s2, 2); } }, 4, 3);
    const brickH = facadeMats[0], plaster = facadeMats[1];
    const paintA = ["#e9dcc4", "#d8e4e8", "#f0d9b8", "#e3e3e3", "#e8cfc8"].map(function (c2, i) { const m = pbr("hPaint" + i, BABYLON.Color3.FromHexString(c2), 0.75); usePh(m, "beige_wall_001", 3, 2); m.albedoColor = BABYLON.Color3.FromHexString(c2); return m; });
    const innerWall = pbr("hInner", new BABYLON.Color3(0.93, 0.9, 0.84), 0.9);
    const sofaM = pbr("hSofa", new BABYLON.Color3(0.28, 0.33, 0.45), 0.95);
    const bedM = pbr("hBed", new BABYLON.Color3(0.92, 0.9, 0.88), 0.95);
    const woodM = pbr("hWood", new BABYLON.Color3(0.42, 0.27, 0.16), 0.6);
    const kitchenM = pbr("hKitchen", new BABYLON.Color3(0.9, 0.9, 0.9), 0.35);
    const rugM = pbr("hRug", new BABYLON.Color3(0.6, 0.2, 0.18), 1);
    const lightM = pbr("hLamp", new BABYLON.Color3(1, 1, 1), 0.5); lightM.emissiveColor = new BABYLON.Color3(1, 0.95, 0.85);
    const tvM = pbr("hTv", new BABYLON.Color3(0.02, 0.02, 0.03), 0.2, 0.3); tvM.emissiveColor = new BABYLON.Color3(0.08, 0.14, 0.22);
    const lawnH = pbr("hLawn", new BABYLON.Color3(1, 1, 1), 0.95); usePh(lawnH, "aerial_grass_rock", 4, 4); lawnH.albedoColor = new BABYLON.Color3(0.6, 0.85, 0.45);
    const fenceW = pbr("hFence", new BABYLON.Color3(0.95, 0.95, 0.93), 0.6);
    const garageDoorM = tex("hGarageDoor", [235, 235, 230], function (c, s2) { for (let y = 0; y < s2; y += 32) { c.fillStyle = "rgba(0,0,0,.2)"; c.fillRect(0, y + 29, s2, 3); } });
    (W.houses || []).forEach(function (H, hi) {
      const dir = H.dir, y0 = H.y, hw = H.w / 2, hd = H.d / 2, WH = 3.2;
      const L = function (lx, lz) { return [[H.x + lx, H.z + lz], [H.x + lz, H.z - lx], [H.x - lx, H.z - lz], [H.x - lz, H.z + lx]][dir]; };
      const B = function (mat, w, h, d, lx, y, lz) { const q = L(lx, lz); const m = BABYLON.MeshBuilder.CreateBox("h", { width: dir % 2 ? d : w, height: h, depth: dir % 2 ? w : d }, scene); m.position.set(q[0], y0 + y, q[1]); return put(mat, m); };
      const wallM = H.style === 1 ? brickH : H.style === 2 ? siding : paintA[hi % paintA.length];
      const door = 0.9;
      // floor slab, ground floor walls with a door opening, windows
      B(trimM, H.w + 0.4, 0.2, H.d + 0.4, 0, 0.0, 0);
      B(woodFloor, H.w - 0.3, 0.05, H.d - 0.3, 0, 0.13, 0);
      B(wallM, H.w, WH, 0.3, 0, WH / 2, -hd);
      B(wallM, 0.3, WH, H.d, -hw, WH / 2, 0); B(wallM, 0.3, WH, H.d, hw, WH / 2, 0);
      B(wallM, hw - door, WH, 0.3, -(hw + door) / 2, WH / 2, hd); B(wallM, hw - door, WH, 0.3, (hw + door) / 2, WH / 2, hd);
      B(wallM, door * 2, WH - 2.4, 0.3, 0, 2.4 + (WH - 2.4) / 2, hd);                           // above the door
      B(woodM, door * 2 + 0.3, 0.15, 0.35, 0, 2.45, hd); [-1, 1].forEach(function (sd) { B(woodM, 0.15, 2.4, 0.35, sd * (door + 0.08), 1.2, hd); });
      [-1, 1].forEach(function (sd) {
        B(shopGlassM, 2.0, 1.3, 0.08, sd * hw * 0.6, 1.7, hd + 0.17); B(trimM, 2.3, 0.15, 0.25, sd * hw * 0.6, 0.98, hd + 0.2);
        B(shopGlassM, 0.08, 1.3, 2.0, sd * (hw + 0.17), 1.7, -hd * 0.35); B(shopGlassM, 1.8, 1.3, 0.08, sd * hw * 0.5, 1.7, -hd - 0.17);
      });
      // interior: partition, living room (sofa, table, TV, rug), kitchen, bedroom, ceiling with lights
      B(innerWall, H.w - 0.6, WH - 0.1, 0.12, -1.2, WH / 2, -hd * 0.15);
      B(innerWall, 0.06, WH - 0.4, H.d - 0.6, -hw + 0.2, WH / 2, 0); B(innerWall, 0.06, WH - 0.4, H.d - 0.6, hw - 0.2, WH / 2, 0);
      B(rugM, 3.2, 0.03, 2.2, -hw * 0.35, 0.17, hd * 0.4);
      B(sofaM, 2.6, 0.45, 0.9, -hw * 0.35, 0.4, hd * 0.4 - 1.6); B(sofaM, 2.6, 0.5, 0.25, -hw * 0.35, 0.85, hd * 0.4 - 2.0);
      [-1, 1].forEach(function (sd) { B(sofaM, 0.25, 0.65, 0.9, -hw * 0.35 + sd * 1.3, 0.5, hd * 0.4 - 1.6); });
      B(woodM, 1.2, 0.4, 0.7, -hw * 0.35, 0.35, hd * 0.4); B(woodM, 1.8, 0.5, 0.4, -hw * 0.35, 0.4, hd - 0.5); B(tvM, 1.6, 0.9, 0.06, -hw * 0.35, 1.25, hd - 0.55);
      B(kitchenM, 0.6, 0.9, 3.2, hw - 0.6, 0.6, hd * 0.25); B(woodM, 0.62, 0.05, 3.2, hw - 0.6, 1.08, hd * 0.25); B(kitchenM, 0.7, 1.8, 0.7, hw - 0.6, 1.05, hd * 0.25 - 2.1);
      B(woodM, 1.4, 0.06, 0.9, hw * 0.35, 0.95, hd * 0.35); [-1, 1].forEach(function (sd) { B(woodM, 0.4, 0.5, 0.4, hw * 0.35 + sd * 0.9, 0.4, hd * 0.35); });
      B(woodM, 1.8, 0.35, 2.1, -hw * 0.45, 0.35, -hd + 1.4); B(bedM, 1.7, 0.25, 2.0, -hw * 0.45, 0.62, -hd + 1.4); B(woodM, 1.8, 0.9, 0.1, -hw * 0.45, 0.75, -hd + 0.35);
      B(woodM, 0.5, 2.0, 1.2, hw * 0.55, 1.1, -hd + 0.6);
      // more home: bedside table and lamp, pillows, bookshelf, plant, painting, bathroom corner (basin, toilet, shower)
      B(woodM, 0.5, 0.5, 0.5, -hw * 0.45 + 1.25, 0.35, -hd + 0.7); B(lightM, 0.25, 0.3, 0.25, -hw * 0.45 + 1.25, 0.75, -hd + 0.7);
      B(sofaM, 1.4, 0.15, 0.45, -hw * 0.45, 0.82, -hd + 0.7);
      B(woodM, 1.2, 1.9, 0.35, -hw + 0.5, 1.05, hd * 0.1); for (let k = 0; k < 4; k++) B(rugM, 1.0, 0.25, 0.25, -hw + 0.5, 0.45 + k * 0.45, hd * 0.1);
      B(darkM, 0.45, 0.45, 0.45, hw - 1.2, 0.35, hd - 0.6); B(lawnH, 0.7, 0.9, 0.7, hw - 1.2, 1.0, hd - 0.6);
      B(tvM, 1.3, 0.8, 0.04, -hw * 0.45, 1.8, -hd * 0.15 - 0.1);
      B(kitchenM, 0.6, 0.85, 0.45, hw * 0.2, 0.55, -hd + 0.45); B(kitchenM, 0.45, 0.45, 0.65, hw * 0.2 + 0.9, 0.35, -hd + 0.5); B(shopGlassM, 0.9, 2.0, 0.9, hw * 0.2 - 1.0, 1.1, -hd + 0.6);
      bedSpots.push({ x: L(-hw * 0.45, -hd + 1.4)[0], z: L(-hw * 0.45, -hd + 1.4)[1], y: y0 + 0.75 });
      B(innerWall, H.w - 0.3, 0.12, H.d - 0.3, 0, WH - 0.05, 0);
      [[-hw * 0.35, hd * 0.3], [hw * 0.35, hd * 0.3], [-hw * 0.4, -hd * 0.6]].forEach(function (o) { B(lightM, 0.8, 0.04, 0.8, o[0], WH - 0.13, o[1]); });
      // upper part by style
      if (H.style === 0) {
        // Indian modern: second floor, flat roof with parapet, front balcony with glass rail, boundary wall and gate
        B(wallM, H.w, WH, H.d, 0, WH + WH / 2 + 0.1, 0);
        [-1, 1].forEach(function (sd) { B(shopGlassM, 2.2, 1.5, 0.08, sd * hw * 0.55, WH + 1.9, hd + 0.05); });
        B(trimM, H.w + 0.5, 0.25, H.d + 0.5, 0, WH + 0.1, 0); B(trimM, H.w + 0.3, 0.8, H.d + 0.3, 0, 2 * WH + 0.5, 0);
        B(trimM, H.w * 0.7, 0.18, 1.6, 0, WH + 0.1, hd + 0.8); B(shopGlassM, H.w * 0.7, 1.0, 0.06, 0, WH + 0.7, hd + 1.6);
        B(acM, 1.4, 1.0, 1.0, hw * 0.5, 2 * WH + 1.4, -hd * 0.4); B(kitchenM, 1.2, 1.0, 1.2, -hw * 0.5, 2 * WH + 1.4, -hd * 0.5);   // water tank and AC
        [[0, -1], [-1, 0], [1, 0]].forEach(function (o) { B(paintA[(hi + 2) % 5], o[0] ? 0.25 : H.w + 6, 1.5, o[0] ? H.d + 6 : 0.25, o[0] * (hw + 3), 0.75, o[1] * (hd + 3)); });
        B(paintA[(hi + 2) % 5], hw + 3 - 2.5, 1.5, 0.25, -(hw + 3 + 2.5) / 2, 0.75, hd + 3); B(paintA[(hi + 2) % 5], hw + 3 - 2.5, 1.5, 0.25, (hw + 3 + 2.5) / 2, 0.75, hd + 3);
        B(darkM, 4.8, 1.4, 0.1, 0, 0.8, hd + 3.1);                                                            // gate
      } else if (H.style === 1) {
        // European cottage: steep gable roof with clay tiles, chimney, wooden fence, small porch roof
        // ridge runs along the depth (front to back); slopes face left and right
        const th = 0.62, halfW = hw + 0.7, slab = halfW / Math.cos(th), rise = Math.tan(th) * halfW;
        [-1, 1].forEach(function (sd) {
          const q = L(sd * halfW / 2, 0);
          const r = BABYLON.MeshBuilder.CreateBox("hroof", { width: dir % 2 ? H.d + 1.0 : slab, height: 0.25, depth: dir % 2 ? slab : H.d + 1.0 }, scene);
          r.position.set(q[0], y0 + WH + rise / 2 + 0.1, q[1]);
          if (dir % 2) r.rotation.x = (dir === 1 ? 1 : -1) * sd * th; else r.rotation.z = -(dir === 0 ? 1 : -1) * sd * th;
          put(tiles, r);
        });
        [-1, 1].forEach(function (fb) {   // triangular gable ends as stacked steps
          for (let k = 0; k < 5; k++) { const ww = H.w * (1 - k / 5); B(wallM, ww, rise / 5, 0.25, 0, WH + (k + 0.5) * rise / 5, fb * (hd - 0.12)); }
        });
        B(brickH, 1.0, 3.0, 1.0, hw * 0.5, WH + 2.6, -hd * 0.3);
        B(tiles, 3.2, 0.12, 1.6, 0, 2.7, hd + 0.8); [-1, 1].forEach(function (sd) { B(woodM, 0.14, 2.6, 0.14, sd * 1.4, 1.3, hd + 1.5); });
        for (let k = -hw - 3; k <= hw + 3; k += 0.6) { if (Math.abs(k) < 1.3) continue; B(woodM, 0.12, 1.0, 0.06, k, 0.5, hd + 3.5); }
        B(woodM, H.w + 6, 0.1, 0.06, 0, 0.8, hd + 3.5);
      } else {
        // American suburban: hip roof with shingles, attached garage with roll-up door, porch with columns, lawn
        const q = L(0, 0);
        const roof = BABYLON.MeshBuilder.CreateCylinder("hhip", { diameterTop: 0.0, diameterBottom: 1, height: 1, tessellation: 4 }, scene);
        roof.rotation.y = Math.PI / 4; roof.scaling.set((dir % 2 ? H.d : H.w) * 1.5, 2.6, (dir % 2 ? H.w : H.d) * 1.5); roof.position.set(q[0], y0 + WH + 1.3, q[1]);
        put(shingle, roof);
        B(siding, 6, WH - 0.2, H.d * 0.8, hw + 3, (WH - 0.2) / 2, hd * 0.1); B(garageDoorM, 4.6, 2.5, 0.08, hw + 3, 1.25, hd * 0.1 + H.d * 0.4 + 0.05);
        B(shingle, 6.6, 0.3, H.d * 0.85, hw + 3, WH, hd * 0.1);
        B(trimM, H.w * 0.6, 0.18, 2.2, 0, 2.9, hd + 1.1); [-1, 1].forEach(function (sd) { B(trimM, 0.25, 2.8, 0.25, sd * H.w * 0.28, 1.4, hd + 2.0); });
        const lq = L(0, hd + 5); const lawn = drapeRect("hlawn", lq[0], lq[1], dir % 2 ? 6 : H.w + 8, dir % 2 ? H.w + 8 : 6, function (x, z) { return W.terrainH(x, z) + 0.14; }, 4); lawn.material = lawnH;
      }
    });
  })();

  // Wolf Nagar: panel apartment blocks with balconies, entrances, roof units; garages and kiosks
  (function () {
    const panelCache = {};
    function panelMat(col) {
      if (panelCache[col]) return panelCache[col];
      const m = new BABYLON.PBRMaterial("panel_" + col, scene);
      const t = new BABYLON.DynamicTexture("panelT_" + col, { width: 256, height: 256 }, scene, true);
      const c = t.getContext(); c.fillStyle = col; c.fillRect(0, 0, 256, 256);
      for (let f = 0; f < 4; f++) {
        c.fillStyle = "rgba(0,0,0,0.10)"; c.fillRect(0, f * 64 + 60, 256, 4);                        // panel joints
        for (let k = 0; k < 4; k++) {
          c.fillStyle = "rgba(0,0,0,0.08)"; c.fillRect(k * 64 + 62, f * 64, 2, 64);
          const lit = Math.random() < 0.15;
          c.fillStyle = lit ? "#f0d890" : (Math.random() < 0.5 ? "#2f3d48" : "#3b4a55"); c.fillRect(k * 64 + 14, f * 64 + 16, 34, 30);
          c.fillStyle = "#f4f1ea"; c.fillRect(k * 64 + 30, f * 64 + 16, 2, 30); c.fillRect(k * 64 + 12, f * 64 + 46, 38, 3);
        }
      }
      t.update(); t.wrapU = t.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE; m.albedoTexture = t; m.roughness = 0.85; m.metallic = 0;
      return (panelCache[col] = m);
    }
    const balM = pbr("balcony", new BABYLON.Color3(0.82, 0.8, 0.76), 0.8);
    const roofP = pbr("panelRoof", new BABYLON.Color3(0.35, 0.35, 0.37), 0.9);
    const doorP = pbr("podDoor", new BABYLON.Color3(0.32, 0.18, 0.1), 0.6);
    (W.panels || []).forEach(function (P2) {
      const along = P2.w > P2.d, L2 = along ? P2.w : P2.d, D2 = along ? P2.d : P2.w, y = P2.y;
      const b = BABYLON.MeshBuilder.CreateBox("panel", { width: P2.w, height: P2.h, depth: P2.d,
        faceUV: [new BABYLON.Vector4(0, 0, P2.w / 12, P2.floors / 4), new BABYLON.Vector4(0, 0, P2.w / 12, P2.floors / 4), new BABYLON.Vector4(0, 0, P2.d / 12, P2.floors / 4), new BABYLON.Vector4(0, 0, P2.d / 12, P2.floors / 4), new BABYLON.Vector4(0, 0, 0.1, 0.1), new BABYLON.Vector4(0, 0, 0.1, 0.1)] }, scene);
      b.position.set(P2.x, y + P2.h / 2, P2.z); put(panelMat(P2.col), b);
      bx(roofP, P2.w + 0.4, 0.9, P2.d + 0.4, P2.x, y + P2.h + 0.45, P2.z);
      bx(roofP, 4, 2.6, 4, P2.x + (along ? L2 / 4 : 0), y + P2.h + 1.3, P2.z + (along ? 0 : L2 / 4));
      bx(balM, P2.w + 0.6, 1.0, P2.d + 0.6, P2.x, y + 0.5, P2.z);                                  // base band
      // balconies on both long sides, every other window bay, from the 2nd floor
      for (let f = 1; f < P2.floors; f++) for (let k = -L2 / 2 + 4.5; k < L2 / 2 - 3; k += 6) {
        if (((k + L2) / 6 + f) % 2 < 1) continue;
        [-1, 1].forEach(function (sd) {
          const bxp = along ? P2.x + k : P2.x + sd * (D2 / 2 + 0.55), bzp = along ? P2.z + sd * (D2 / 2 + 0.55) : P2.z + k;
          bx(balM, along ? 2.8 : 1.1, 1.0, along ? 1.1 : 2.8, bxp, y + f * 3 + 0.5, bzp);
        });
      }
      // entrances (podezd) with a small canopy and door on one long side
      for (let k = -L2 / 2 + 9; k < L2 / 2 - 4; k += 18) {
        const ex = along ? P2.x + k : P2.x - (D2 / 2 + 0.05), ez = along ? P2.z - (D2 / 2 + 0.05) : P2.z + k;
        bx(doorP, along ? 1.6 : 0.1, 2.3, along ? 0.1 : 1.6, ex, y + 1.15, ez);
        bx(balM, along ? 3 : 1.6, 0.2, along ? 1.6 : 3, along ? ex : ex - 0.75, y + 2.7, along ? ez - 0.75 : ez);
      }
    });
    const garM = pbr("garage", new BABYLON.Color3(0.55, 0.53, 0.5), 0.85); usePh(garM, "concrete_wall_008", 1, 1);
    const garDoors = ["#4a6b3a", "#6b4a3a", "#3a4a6b", "#7a7a7a", "#8a6a2a"].map(function (c2, i) { return pbr("garDoor" + i, BABYLON.Color3.FromHexString(c2), 0.6, 0.4); });
    (W.garages || []).forEach(function (G) {
      bx(garM, 60, 2.8, 7, G.x, G.y + 1.4, G.z); bx(roofP, 60.6, 0.25, 7.6, G.x, G.y + 2.9, G.z);
      for (let k = 0; k < G.n; k++) bx(garDoors[k % garDoors.length], 4.6, 2.3, 0.1, G.x - 27 + k * 6, G.y + 1.15, G.z - 3.55);
    });
    (W.kiosks || []).forEach(function (K, i) {
      bx(pbr("kiosk" + i, BABYLON.Color3.FromHexString(["#2a7a4a", "#b03030", "#2a4a9a", "#c08020"][i % 4]), 0.5), 4, 2.6, 3.2, K.x, K.y + 1.3, K.z);
      bx(shopGlassM, 3.4, 1.1, 0.1, K.x, K.y + 1.5, K.z - 1.62); bx(trimM, 4.4, 0.25, 3.6, K.x, K.y + 2.7, K.z);
      const t = new BABYLON.DynamicTexture("kioskT" + i, { width: 256, height: 64 }, scene, true);
      const c = t.getContext(); c.fillStyle = "#111"; c.fillRect(0, 0, 256, 64); c.fillStyle = "#ffd23a"; c.font = "bold 40px Arial"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(K.name, 128, 34); t.update();
      const sm = new BABYLON.StandardMaterial("kioskS" + i, scene); sm.diffuseTexture = t; sm.emissiveColor = new BABYLON.Color3(0.7, 0.7, 0.7);
      const sg = BABYLON.MeshBuilder.CreatePlane("kioskSign", { width: 3.6, height: 0.8 }, scene); sg.position.set(K.x, K.y + 3.2, K.z - 1.65); sg.material = sm;
    });
  })();
  flushD();

  // ---------- Dock yard: stacks of colourful containers ----------
  (function () {
    const cols = [[0.7, 0.15, 0.1], [0.1, 0.35, 0.65], [0.15, 0.5, 0.25], [0.85, 0.55, 0.1], [0.5, 0.5, 0.52]];
    const mats = cols.map(function (c, i) { const m = pbr("cont" + i, new BABYLON.Color3(c[0], c[1], c[2]), 0.6, 0.4); usePh(m, "corrugated_iron", 1, 3); m.albedoColor = new BABYLON.Color3(c[0] * 1.4, c[1] * 1.4, c[2] * 1.4); return m; });
    const groups = mats.map(function () { return []; });
    (W.stacks || []).forEach(function (S, si) {
      const y0 = W.terrainH(S.x, S.z);
      for (let k = 0; k < S.n; k++) {
        const b = BABYLON.MeshBuilder.CreateBox("cont", { width: 2.5, height: 2.6, depth: 12 }, scene);
        b.position.set(S.x + (k % 2 ? 0.2 : 0) - 2.6, y0 + 1.3 + k * 2.6, S.z); groups[(si + k) % mats.length].push(b);
        const b2 = BABYLON.MeshBuilder.CreateBox("cont", { width: 2.5, height: 2.6, depth: 12 }, scene);
        b2.position.set(S.x + 2.6, y0 + 1.3 + k * 2.6, S.z); groups[(si + k + 2) % mats.length].push(b2);
      }
    });
    groups.forEach(function (g, i) { if (g.length) { const m = BABYLON.Mesh.MergeMeshes(g, true, true); m.material = mats[i]; m.receiveShadows = true; m.freezeWorldMatrix(); } });
  })();

  // ---------- Metro line 2: at ground level in the middle of the boulevard ----------
  const metroCars = [];
  (function () {
    const BL = W.BLVD, X = BL.x, med = [], rails = [], fence = [], glassP = [];
    const ballast2 = pbr("mBallast", new BABYLON.Color3(1, 1, 1), 0.95);
    ballast2.albedoTexture = noiseTex("mBallastT", 256, [110, 104, 96], 36, function (ctx, s2) { ctx.fillStyle = "#3e2e22"; for (let y = 0; y < s2; y += 32) ctx.fillRect(s2 * 0.2, y, s2 * 0.6, 9); });
    ballast2.albedoTexture.vScale = 1; ballast2.zOffset = -3;
    // median: concrete kerbs, gravel bed, two rails; crossings stay open for traffic
    const segs = []; let z0 = -540;
    for (let z = -540; z <= 540; z += 2) {
      const cross = W.cityLines.some(function (l) { return Math.abs(z - l) < W.ROAD_W / 2 + 1; });
      if (cross || z >= 540) { if (z - z0 > 4) segs.push([z0, z]); z0 = z + 2; }
    }
    segs.forEach(function (sg) {
      med.push(stripMesh("mbed", X, sg[0], X, sg[1], BL.med - 1.2, cityY(0.2), 3));
      [-1, 1].forEach(function (sd) {
        const k = stripMesh("mkerb", X + sd * (BL.med / 2 - 0.3), sg[0], X + sd * (BL.med / 2 - 0.3), sg[1], 0.6, cityY(0.35), 3); fence.push(k);
        for (let z = sg[0] + 1; z < sg[1]; z += 3) { const post = BABYLON.MeshBuilder.CreateBox("mpost", { width: 0.1, height: 1.1, depth: 0.1 }, scene); post.position.set(X + sd * (BL.med / 2 - 0.3), W.cityH(X, z) + 0.9, z); fence.push(post); }
        const railTop = BABYLON.MeshBuilder.CreateBox("mrailtop", { width: 0.08, height: 0.08, depth: sg[1] - sg[0] }, scene);
        railTop.position.set(X + sd * (BL.med / 2 - 0.3), W.cityH(X, (sg[0] + sg[1]) / 2) + 1.45, (sg[0] + sg[1]) / 2); fence.push(railTop);
      });
    });
    [-0.75, 0.75].forEach(function (o) { rails.push(stripMesh("mrail", X + o, -540, X + o, 540, 0.12, cityY(0.42), 6)); });
    const bed = BABYLON.Mesh.MergeMeshes(med, true, true); bed.material = ballast2; bed.receiveShadows = true; bed.freezeWorldMatrix();
    const rm = BABYLON.Mesh.MergeMeshes(rails, true, true); rm.material = railMat; rm.freezeWorldMatrix();
    const fm = BABYLON.Mesh.MergeMeshes(fence, true, true); fm.material = sigPoleMat; fm.freezeWorldMatrix();
    // stations: two side platforms with a glass canopy and METRO signs
    const platM = pbr("mPlat", new BABYLON.Color3(0.82, 0.8, 0.76), 0.6); usePh(platM, "concrete_pavement_02", 2, 10);
    const roofG = pbr("mRoof", new BABYLON.Color3(0.55, 0.75, 0.85), 0.05, 0.3); roofG.alpha = 0.55; roofG.backFaceCulling = false;
    const st = new BABYLON.DynamicTexture("metroSign", { width: 256, height: 64 }, scene, true);
    const c = st.getContext(); c.fillStyle = "#c0262b"; c.fillRect(0, 0, 256, 64); c.fillStyle = "#fff"; c.font = "bold 40px Arial"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("Ⓜ METRO", 128, 34); st.update();
    const sm = new BABYLON.StandardMaterial("metroSignM", scene); sm.diffuseTexture = st; sm.emissiveColor = new BABYLON.Color3(0.6, 0.6, 0.6);
    const plats = [], cols = [];
    W.metroStations.forEach(function (S) {
      const y = W.cityH(S.x, S.z);
      [-1, 1].forEach(function (sd) {
        const p2 = BABYLON.MeshBuilder.CreateBox("mplat", { width: 3.2, height: 0.9, depth: 60 }, scene); p2.position.set(S.x + sd * 3.6, y + 0.45, S.z); plats.push(p2);
        W.addCollider({ x: S.x + sd * 3.6, z: S.z, hw: 1.6, hd: 30, kind: "building" });
        for (let k = -2; k <= 2; k++) { const col = BABYLON.MeshBuilder.CreateBox("mcol", { width: 0.25, height: 3.6, depth: 0.25 }, scene); col.position.set(S.x + sd * 4.8, y + 2.7, S.z + k * 13); cols.push(col); }
        const sign = BABYLON.MeshBuilder.CreatePlane("msign", { width: 4, height: 1 }, scene); sign.position.set(S.x + sd * 4.9, y + 3.6, S.z - 30.3); sign.material = sm;
      });
      const roof = BABYLON.MeshBuilder.CreateBox("mroof", { width: BL.med, height: 0.15, depth: 62 }, scene); roof.position.set(S.x, y + 4.6, S.z); roof.material = roofG;
    });
    if (plats.length) { const pm = BABYLON.Mesh.MergeMeshes(plats, true, true); pm.material = platM; pm.freezeWorldMatrix(); }
    if (cols.length) { const cm = BABYLON.Mesh.MergeMeshes(cols, true, true); cm.material = sigPoleMat; cm.freezeWorldMatrix(); }
    for (let i = 0; i < 3; i++) { const car2 = BABYLON.MeshBuilder.CreateBox("metro" + i, { width: 2.9, height: 3.4, depth: 16 }, scene); car2.material = trainMat; metroCars.push(car2); }
  })();

  // ---------- Railway (ground level): track, station and a long train ----------
  const railTrain = [];
  const railRd = W.roads.find(function (r) { return r.kind === "rail" && !r.airMetro; });
  (function () {
    if (!railRd) return;
    const ballast = pbr("ballast", new BABYLON.Color3(1, 1, 1), 0.95);
    ballast.albedoTexture = noiseTex("ballastT", 256, [120, 112, 100], 40, function (ctx, s2) {
      ctx.fillStyle = "#4a3626"; for (let y = 0; y < s2; y += 32) ctx.fillRect(s2 * 0.12, y, s2 * 0.76, 10);
    });
    ballast.zOffset = -2;
    const P = railRd.pts, H = railRd.h, parts = [], rails = [];
    for (let s0 = 0; s0 < P.length - 1; s0 += 60) {
      const e0 = Math.min(P.length - 1, s0 + 60), pos = [], uv = [], idx = [];
      let dist = 0;
      for (let i = s0; i <= e0; i++) {
        const q0 = P[Math.max(0, i - 1)], q1 = P[Math.min(P.length - 1, i + 1)];
        let dx = q1[0] - q0[0], dz = q1[1] - q0[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        if (i > s0) dist += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
        pos.push(P[i][0] - dz * 3.2, H[i] + 0.15, P[i][1] + dx * 3.2, P[i][0] + dz * 3.2, H[i] + 0.15, P[i][1] - dx * 3.2);
        uv.push(0, dist / 3, 1, dist / 3);
        if (i > s0) { const k = (i - s0) * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
      }
      const m = new BABYLON.Mesh("ballast", scene); const vd = new BABYLON.VertexData(); vd.positions = pos; vd.uvs = uv; vd.indices = idx;
      const nrm = []; BABYLON.VertexData.ComputeNormals(pos, idx, nrm); vd.normals = nrm; vd.applyToMesh(m); m.material = ballast; m.freezeWorldMatrix();
      chunkOf(P[s0][0], P[s0][1]).meshes.push(m);
    }
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[0] - a[0], b[1] - a[1]), h = (H[i] + H[i + 1]) / 2;
      [-0.75, 0.75].forEach(function (o) { const r = BABYLON.MeshBuilder.CreateBox("rrail", { width: 0.12, height: 0.18, depth: len + 0.05 }, scene); r.position.set((a[0] + b[0]) / 2 + Math.cos(ang) * o, h + 0.3, (a[1] + b[1]) / 2 - Math.sin(ang) * o); r.rotation.y = ang; r.rotation.x = -Math.atan2(H[i + 1] - H[i], len); rails.push(r); });
    }
    const rm = BABYLON.Mesh.MergeMeshes(rails, true, true); rm.material = railMat; rm.freezeWorldMatrix();
    // station: brick hall with arched windows, white trim, columned entrance, clock tower, long platform canopy
    const S = W.stationB, y = S.y;
    const brick = new BABYLON.PBRMaterial("stationM", scene);
    const bt = new BABYLON.DynamicTexture("stationTex", { width: 512, height: 256 }, scene, true);
    const bc = bt.getContext(); bc.fillStyle = "#a4543a"; bc.fillRect(0, 0, 512, 256);
    for (let yy = 0; yy < 256; yy += 8) for (let xx = (yy / 8) % 2 ? 0 : 12; xx < 512; xx += 24) { bc.fillStyle = "rgba(0,0,0," + (0.08 + Math.random() * 0.1) + ")"; bc.fillRect(xx, yy, 22, 6); }
    for (let k = 0; k < 6; k++) { const wx = 20 + k * 82; bc.fillStyle = "#f0e9dc"; bc.fillRect(wx - 6, 60, 60, 150); bc.beginPath(); bc.arc(wx + 24, 66, 30, Math.PI, 0); bc.fill();
      bc.fillStyle = "#2a3844"; bc.fillRect(wx, 66, 48, 138); bc.beginPath(); bc.arc(wx + 24, 68, 24, Math.PI, 0); bc.fill(); bc.fillStyle = "#e8d48a"; bc.fillRect(wx + 22, 50, 4, 154); bc.fillRect(wx, 130, 48, 4); }
    bt.update(); bt.wrapU = bt.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE; brick.albedoTexture = bt; brick.roughness = 0.8; brick.albedoTexture.uScale = S.w / 40;
    const trim = pbr("stTrim", new BABYLON.Color3(0.95, 0.93, 0.88), 0.6);
    const roofS = pbr("stRoof", new BABYLON.Color3(0.25, 0.27, 0.3), 0.5, 0.5);
    const sb = BABYLON.MeshBuilder.CreateBox("stationB", { width: S.w, height: S.h, depth: S.d }, scene); sb.position.set(S.x, y + S.h / 2, S.z); sb.material = brick;
    const cor = BABYLON.MeshBuilder.CreateBox("stCornice", { width: S.w + 1.4, height: 1.0, depth: S.d + 1.4 }, scene); cor.position.set(S.x, y + S.h + 0.3, S.z); cor.material = trim;
    [-1, 1].forEach(function (sd) {   // pitched roof: two sloping slabs
      const half2 = (S.d + 2) / 2, th = 0.42, len = half2 / Math.cos(th);
      const r = BABYLON.MeshBuilder.CreateBox("stRoofP", { width: S.w + 1.4, height: 0.35, depth: len }, scene);
      r.rotation.x = sd * th; r.position.set(S.x, y + S.h + 0.8 + Math.tan(th) * half2 / 2, S.z + sd * half2 / 2); r.material = roofS;
    });
    const plinth = BABYLON.MeshBuilder.CreateBox("stPlinth", { width: S.w + 0.8, height: 1.2, depth: S.d + 0.8 }, scene); plinth.position.set(S.x, y + 0.6, S.z); plinth.material = trim;
    // entrance portico on the town side (south)
    const por = [];
    for (let k = -3; k <= 3; k++) { const c = BABYLON.MeshBuilder.CreateCylinder("stPor", { diameter: 1.2, height: 9, tessellation: 12 }, scene); c.position.set(S.x + k * 4, y + 4.5, S.z + S.d / 2 + 5); por.push(c); }
    const pb = BABYLON.MeshBuilder.CreateBox("stPorTop", { width: 30, height: 1.4, depth: 7 }, scene); pb.position.set(S.x, y + 9.7, S.z + S.d / 2 + 4); por.push(pb);
    const ped = BABYLON.MeshBuilder.CreateCylinder("stPed", { diameter: 7.2, height: 30, tessellation: 3 }, scene); ped.rotation.z = Math.PI / 2; ped.rotation.y = 0; ped.scaling.set(1, 1, 0.5); ped.position.set(S.x, y + 11.6, S.z + S.d / 2 + 4); por.push(ped);
    for (let k = 0; k < 3; k++) { const st2 = BABYLON.MeshBuilder.CreateBox("stStep", { width: 30, height: 0.4, depth: 1.2 }, scene); st2.position.set(S.x, y + 0.2 + k * 0.4, S.z + S.d / 2 + 9.2 - k * 1.1); por.push(st2); }
    const porM = BABYLON.Mesh.MergeMeshes(por, true, true); porM.material = trim; porM.freezeWorldMatrix();
    W.addCollider({ x: S.x, z: S.z + S.d / 2 + 5, hw: 13, hd: 1, kind: "pillar" });
    // clock tower
    const tower = BABYLON.MeshBuilder.CreateBox("stTower", { width: 10, height: 30, depth: 10 }, scene); tower.position.set(S.x, y + 15, S.z + 2); tower.material = brick;
    const tcap = BABYLON.MeshBuilder.CreateBox("stTcap", { width: 11.4, height: 1.2, depth: 11.4 }, scene); tcap.position.set(S.x, y + 30.4, S.z + 2); tcap.material = trim;
    const tro = BABYLON.MeshBuilder.CreateCylinder("stTroof", { diameterTop: 0, diameterBottom: 11, height: 8, tessellation: 4 }, scene); tro.rotation.y = Math.PI / 4; tro.position.set(S.x, y + 35, S.z + 2); tro.material = roofS;
    const clk = new BABYLON.StandardMaterial("stClock", scene);
    clk.diffuseTexture = noiseTex("stClockT", 128, [244, 240, 228], 2, function (ctx) { ctx.strokeStyle = "#1a1a1a"; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(64, 64, 57, 0, 7); ctx.stroke(); ctx.lineWidth = 4; for (let k = 0; k < 12; k++) { const a3 = k / 12 * Math.PI * 2; ctx.beginPath(); ctx.moveTo(64 + Math.sin(a3) * 46, 64 - Math.cos(a3) * 46); ctx.lineTo(64 + Math.sin(a3) * 54, 64 - Math.cos(a3) * 54); ctx.stroke(); } ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(64, 64); ctx.lineTo(64, 24); ctx.moveTo(64, 64); ctx.lineTo(92, 72); ctx.stroke(); });
    clk.emissiveColor = new BABYLON.Color3(0.5, 0.5, 0.5);
    [[0, -1, 0], [0, 1, Math.PI], [-1, 0, Math.PI / 2], [1, 0, -Math.PI / 2]].forEach(function (o) { const cp = BABYLON.MeshBuilder.CreatePlane("stClockP", { size: 5 }, scene); cp.position.set(S.x + o[0] * 5.06, y + 25.5, S.z + 2 + o[1] * 5.06); cp.rotation.y = o[2]; cp.material = clk; });
    // platform with a long canopy on columns
    const plat = BABYLON.MeshBuilder.CreateBox("stPlat", { width: 140, height: 1, depth: 8 }, scene); plat.position.set(S.x, y + 0.5, 491); plat.material = concreteMat;
    const edge = BABYLON.MeshBuilder.CreateBox("stEdge", { width: 140, height: 0.05, depth: 0.5 }, scene); edge.position.set(S.x, y + 1.03, 487.3); edge.material = stripeMat;
    const can = BABYLON.MeshBuilder.CreateBox("stCanopy", { width: 140, height: 0.4, depth: 9 }, scene); can.position.set(S.x, y + 6, 491.5); can.material = roofS;
    for (let k = -3; k <= 3; k++) { const c = BABYLON.MeshBuilder.CreateCylinder("stCol", { diameter: 0.45, height: 5, tessellation: 10 }, scene); c.position.set(S.x + k * 20, y + 3.5, 492); c.material = sigPoleMat; }
    const t = new BABYLON.DynamicTexture("stSign", { width: 1024, height: 128 }, scene, true);
    const c = t.getContext(); c.fillStyle = "#f4c430"; c.fillRect(0, 0, 1024, 128); c.fillStyle = "#111"; c.font = "bold 64px Arial"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("WOLF CITY JUNCTION", 512, 68); t.update();
    const sm = new BABYLON.StandardMaterial("stSignM", scene); sm.diffuseTexture = t; sm.emissiveColor = new BABYLON.Color3(0.5, 0.5, 0.5);
    const sign = BABYLON.MeshBuilder.CreatePlane("stSignP", { width: 26, height: 3.2 }, scene); sign.position.set(S.x, y + 12.9, S.z + S.d / 2 + 7.6); sign.rotation.y = Math.PI; sign.material = sm;
    const sign2 = BABYLON.MeshBuilder.CreatePlane("stSignP2", { width: 14, height: 1.8 }, scene); sign2.position.set(S.x, y + 5, 487.0); sign2.rotation.y = 0; sign2.material = sm;
    // long train: engine + 7 coaches
    const engM = pbr("engine", new BABYLON.Color3(0.15, 0.25, 0.55), 0.4, 0.4);
    const coachM = new BABYLON.PBRMaterial("coachM", scene);
    coachM.albedoTexture = noiseTex("coachT", 256, [150, 30, 30], 6, function (ctx) { ctx.fillStyle = "#f0e0c0"; for (let i = 0; i < 8; i++) ctx.fillRect(8 + i * 31, 60, 20, 40); ctx.fillStyle = "#222"; ctx.fillRect(0, 200, 256, 20); });
    coachM.metallic = 0.3; coachM.roughness = 0.5;
    for (let i = 0; i < 8; i++) { const c2 = BABYLON.MeshBuilder.CreateBox("coach" + i, { width: 3.1, height: 4, depth: i ? 20 : 16 }, scene); c2.material = i ? coachM : engM; railTrain.push(c2); }
  })();
  // ---------- Airport Metro: track in the expressway median, three stations, a 4-car train ----------
  const airRd = W.roads.find(function (r) { return r.airMetro; });
  const airCars = [], airTrain = { o: null };
  (function () {
    if (!airRd) return;
    const P = airRd.pts, H = airRd.h, bal = [], rails = [], sleepers = [];
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.01) continue;
      const ang = Math.atan2(b[0] - a[0], b[1] - a[1]), h = (H[i] + H[i + 1]) / 2, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      const bb = BABYLON.MeshBuilder.CreateBox("amb", { width: 5.2, height: 0.3, depth: len + 0.05 }, scene); bb.position.set(mx, h + 0.05, mz); bb.rotation.y = ang; bal.push(bb);
      [-0.75, 0.75].forEach(function (o) { const r = BABYLON.MeshBuilder.CreateBox("amr", { width: 0.12, height: 0.18, depth: len + 0.05 }, scene); r.position.set(mx + Math.cos(ang) * o, h + 0.3, mz - Math.sin(ang) * o); r.rotation.y = ang; rails.push(r); });
      [-2.6, 2.6].forEach(function (o) { const f = BABYLON.MeshBuilder.CreateBox("amf", { width: 0.08, height: 1.2, depth: len + 0.05 }, scene); f.position.set(mx + Math.cos(ang) * o, h + 0.8, mz - Math.sin(ang) * o); f.rotation.y = ang; sleepers.push(f); });
    }
    const m1 = BABYLON.Mesh.MergeMeshes(bal, true, true); m1.material = pbr("amBal", new BABYLON.Color3(0.42, 0.4, 0.37), 0.95); m1.freezeWorldMatrix();
    const m2 = BABYLON.Mesh.MergeMeshes(rails, true, true); m2.material = pbr("amRail", new BABYLON.Color3(0.55, 0.56, 0.58), 0.35, 0.9); m2.freezeWorldMatrix();
    const m3 = BABYLON.Mesh.MergeMeshes(sleepers, true, true); m3.material = pbr("amFence", new BABYLON.Color3(0.7, 0.72, 0.75), 0.4, 0.8); m3.freezeWorldMatrix();
    // stations: platform, glass canopy, name board
    const plat = [], roof = [], post = [];
    (W.airMetroStations || []).forEach(function (S2) {
      const y = W.groundH(S2.x, S2.z);
      [-1, 1].forEach(function (sd) { const p2 = BABYLON.MeshBuilder.CreateBox("amp", { width: 60, height: 1.1, depth: 3.2 }, scene); p2.position.set(S2.x, y + 0.55, S2.z + sd * 4.4); plat.push(p2); });
      const r2 = BABYLON.MeshBuilder.CreateBox("amroof", { width: 62, height: 0.3, depth: 12 }, scene); r2.position.set(S2.x, y + 5.2, S2.z); roof.push(r2);
      for (let k = -3; k <= 3; k++) [-1, 1].forEach(function (sd) { const c = BABYLON.MeshBuilder.CreateBox("amc", { width: 0.4, height: 4.1, depth: 0.4 }, scene); c.position.set(S2.x + k * 9, y + 3.1, S2.z + sd * 5.6); post.push(c); });
      const tex = new BABYLON.DynamicTexture("amSign" + S2.name, { width: 512, height: 96 }, scene, true);
      const cx = tex.getContext(); cx.fillStyle = "#0d3b66"; cx.fillRect(0, 0, 512, 96); cx.fillStyle = "#fff"; cx.font = "bold 46px Arial"; cx.textAlign = "center"; cx.textBaseline = "middle"; cx.fillText("Ⓜ " + S2.name, 256, 50); tex.update();
      const sm = new BABYLON.StandardMaterial("amSignM" + S2.name, scene); sm.diffuseTexture = tex; sm.emissiveTexture = tex; sm.specularColor = new BABYLON.Color3(0, 0, 0);
      [0, Math.PI].forEach(function (ry, k) { const pl2 = BABYLON.MeshBuilder.CreatePlane("amsp", { width: 9, height: 1.7 }, scene); pl2.material = sm; pl2.rotation.y = ry + Math.PI / 2; pl2.position.set(S2.x + (k ? 1 : -1) * 31.2, y + 4.2, S2.z); });
      W.addCollider({ x: S2.x, z: S2.z + 4.4, hw: 30, hd: 1.6, kind: "building" }); W.addCollider({ x: S2.x, z: S2.z - 4.4, hw: 30, hd: 1.6, kind: "building" });
    });
    const p1 = BABYLON.Mesh.MergeMeshes(plat, true, true); p1.material = concreteMat; p1.freezeWorldMatrix();
    const p2 = BABYLON.Mesh.MergeMeshes(roof, true, true); p2.material = pbr("amRoof", new BABYLON.Color3(0.55, 0.75, 0.85), 0.1, 0.6); p2.material.alpha = 0.75; p2.freezeWorldMatrix();
    const p3 = BABYLON.Mesh.MergeMeshes(post, true, true); p3.material = pbr("amPost", new BABYLON.Color3(0.85, 0.86, 0.88), 0.3, 0.8); p3.freezeWorldMatrix();
    // train: white body, blue stripe, windows
    const tm = new BABYLON.PBRMaterial("amTrain", scene);
    tm.albedoTexture = noiseTex("amTrainT", 256, [235, 238, 240], 4, function (ctx) { ctx.fillStyle = "#1565c0"; ctx.fillRect(0, 170, 256, 22); ctx.fillStyle = "#1b2430"; for (let i = 0; i < 6; i++) ctx.fillRect(10 + i * 41, 70, 30, 70); });
    tm.metallic = 0.3; tm.roughness = 0.35;
    for (let i = 0; i < 4; i++) { const c = BABYLON.MeshBuilder.CreateBox("amcar" + i, { width: 2.9, height: 3.5, depth: 18.5 }, scene); c.material = tm; airCars.push(c); }
    setTimeout(function () { libSpawn("metro").then(function (o) { airTrain.o = o; airCars.forEach(function (c) { c.isVisible = false; }); }).catch(function () {}); }, 4000);
  })();
  // ---------- Ring Metro: ground-level loop around the city with 8 stations, two trains that stop at every station ----------
  const ringRd = W.roads.find(function (r) { return r.ringMetro; });
  const ringTrains = [];
  const PEOPLE = ["pTrek", "pDress", "pVarsity", "pWarrior", "pGirl", "pExec1", "pCyber2", "pMale7", "pExec2", "pBoy", "pCyber1", "pScifi"];
  (function () {
    if (!ringRd) return;
    const P = ringRd.pts, H = ringRd.h, n = P.length;
    // ribbon helper: a flat strip along the path at lateral offsets a..b, height dy above the track bed
    const strip = function (a, b, dy, name) {
      const pos = [], idx = [], uv = []; let dist = 0;
      for (let i = 0; i < n; i++) {
        const q0 = P[Math.max(0, i - 1)], q1 = P[Math.min(n - 1, i + 1)];
        let dx = q1[0] - q0[0], dz = q1[1] - q0[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        if (i) dist += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
        const y = H[i] + dy;
        pos.push(P[i][0] + dz * a, y, P[i][1] - dx * a, P[i][0] + dz * b, y, P[i][1] - dx * b);
        uv.push(0, dist / 3, 1, dist / 3);
        if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
      }
      const m = new BABYLON.Mesh(name, scene), vd = new BABYLON.VertexData(), nrm = [];
      vd.positions = pos; vd.indices = idx; vd.uvs = uv; BABYLON.VertexData.ComputeNormals(pos, idx, nrm); vd.normals = nrm; vd.applyToMesh(m);
      m.freezeWorldMatrix(); m.receiveShadows = true; return m;
    };
    const bal = strip(-2.6, 2.6, 0.12, "ringBallast"); bal.material = pbr("ringBal", new BABYLON.Color3(0.42, 0.4, 0.37), 0.95); bal.material.zOffset = -2;
    const slp = new BABYLON.PBRMaterial("ringSleeper", scene); slp.albedoTexture = noiseTex("ringSlT", 128, [92, 70, 52], 10, function (ctx, s2) { ctx.fillStyle = "rgba(0,0,0,0)"; }); slp.roughness = 0.9;
    const rm = pbr("ringRail", new BABYLON.Color3(0.6, 0.61, 0.63), 0.3, 0.9);
    [-0.75, 0.75].forEach(function (o, k) { const r = strip(o - 0.07, o + 0.07, 0.32, "ringRail" + k); r.material = rm; });
    // stations: platform, canopy, name board, benches
    const plat = [], roof = [], post = [];
    W.ringStations.forEach(function (S2, si) {
      const y = H[S2.i], ca = Math.cos(S2.ang), sa = Math.sin(S2.ang);
      // platform on both sides along the track direction
      [-1, 1].forEach(function (sd) {
        const p2 = BABYLON.MeshBuilder.CreateBox("rmp", { width: 3.4, height: 1.1, depth: 70 }, scene);
        p2.position.set(S2.x + ca * sd * 4.5, y + 0.55, S2.z - sa * sd * 4.5); p2.rotation.y = S2.ang; plat.push(p2);
        W.addCollider({ x: p2.position.x, z: p2.position.z, r: 1.7, kind: "pillar" });
      });
      const r2 = BABYLON.MeshBuilder.CreateBox("rmroof", { width: 13, height: 0.3, depth: 66 }, scene); r2.position.set(S2.x, y + 5.3, S2.z); r2.rotation.y = S2.ang; roof.push(r2);
      for (let k = -3; k <= 3; k++) [-1, 1].forEach(function (sd) {
        const c = BABYLON.MeshBuilder.CreateBox("rmc", { width: 0.35, height: 4.2, depth: 0.35 }, scene);
        c.position.set(S2.x + ca * sd * 5.8 + sa * k * 9.5, y + 3.2, S2.z - sa * sd * 5.8 + ca * k * 9.5); post.push(c);
      });
      const tex = new BABYLON.DynamicTexture("rmSign" + si, { width: 512, height: 96 }, scene, true), cx = tex.getContext();
      cx.fillStyle = "#b71c1c"; cx.fillRect(0, 0, 512, 96); cx.fillStyle = "#fff"; cx.font = "bold 44px Arial"; cx.textAlign = "center"; cx.textBaseline = "middle"; cx.fillText("Ⓜ " + S2.name, 256, 50); tex.update();
      const sm = new BABYLON.StandardMaterial("rmSignM" + si, scene); sm.diffuseTexture = tex; sm.emissiveTexture = tex; sm.specularColor = new BABYLON.Color3(0, 0, 0);
      [-1, 1].forEach(function (sd) { const pl2 = BABYLON.MeshBuilder.CreatePlane("rmsp", { width: 9, height: 1.7 }, scene); pl2.material = sm; pl2.position.set(S2.x + ca * sd * 6.4, y + 4.3, S2.z - sa * sd * 6.4); pl2.rotation.y = S2.ang + (sd > 0 ? Math.PI / 2 : -Math.PI / 2); });
      // people waiting on the platforms
      S2.people = [];
      for (let k = 0; k < 4; k++) {
        const sd = k % 2 ? 1 : -1, along = -18 + k * 11;
        const px = S2.x + ca * sd * 4.6 + sa * along, pz = S2.z - sa * sd * 4.6 + ca * along;
        setTimeout(function () { libSpawn(PEOPLE[(si * 4 + k) % PEOPLE.length]).then(function (o) { o.node.position.set(px, y + 1.1, pz); o.node.rotation.y = S2.ang + (sd > 0 ? -Math.PI / 2 : Math.PI / 2); S2.people.push(o); }).catch(function () {}); }, 6000 + si * 300);
      }
    });
    const m1 = BABYLON.Mesh.MergeMeshes(plat, true, true); m1.material = concreteMat; m1.freezeWorldMatrix();
    const m2 = BABYLON.Mesh.MergeMeshes(roof, true, true); m2.material = pbr("rmRoof", new BABYLON.Color3(0.75, 0.2, 0.18), 0.4, 0.3); m2.freezeWorldMatrix();
    const m3 = BABYLON.Mesh.MergeMeshes(post, true, true); m3.material = pbr("rmPost", new BABYLON.Color3(0.85, 0.86, 0.88), 0.3, 0.8); m3.freezeWorldMatrix();
    // two trains, each 4 cars, red stripe
    const tmR = new BABYLON.PBRMaterial("rmTrain", scene);
    tmR.albedoTexture = noiseTex("rmTrainT", 256, [238, 238, 240], 4, function (ctx) { ctx.fillStyle = "#c62828"; ctx.fillRect(0, 170, 256, 22); ctx.fillStyle = "#1b2430"; for (let i = 0; i < 6; i++) ctx.fillRect(10 + i * 41, 70, 30, 70); });
    tmR.metallic = 0.3; tmR.roughness = 0.35;
    const cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const total = cum[n - 1];
    const stopS = W.ringStations.map(function (S2) { return cum[S2.i]; }).sort(function (a, b) { return a - b; });
    for (let t = 0; t < 2; t++) {
      const cars = [];
      for (let i = 0; i < 4; i++) { const c = BABYLON.MeshBuilder.CreateBox("rmcar", { width: 2.9, height: 3.5, depth: 18.5 }, scene); c.material = tmR; cars.push(c); }
      ringTrains.push({ cars: cars, s: stopS[t * 4] + 1, v: 0, wait: 3 + t * 4, total: total, cum: cum, stops: stopS, at: -1 });
    }
  })();
  function updateRingTrains(dt) {
    if (!ringRd) return;
    const P = ringRd.pts, H = ringRd.h;
    ringTrains.forEach(function (T) {
      if (T.wait > 0) {
        T.wait -= dt;
        // passengers board: people at this station disappear while the doors are open, new ones come later
        if (T.at >= 0) { const S2 = W.ringStations.find(function (q) { return Math.abs(T.cum[q.i] - T.at) < 1; }); if (S2 && S2.people) S2.people.forEach(function (o, k) { if (k % 2 === 0) o.node.setEnabled(T.wait > 6); }); }
        if (T.wait <= 0 && T.at >= 0) { const at = T.at; setTimeout(function () { W.ringStations.forEach(function (q) { if (Math.abs(T.cum[q.i] - at) < 1 && q.people) q.people.forEach(function (o) { o.node.setEnabled(true); }); }); }, 25000); }
      } else {
        // distance to the next stop ahead
        let ds = 1e9;
        T.stops.forEach(function (sp) { const d = ((sp - T.s) % T.total + T.total) % T.total; if (d > 0.5 && d < ds) ds = d; });
        const target = Math.min(19, Math.sqrt(2 * 1.1 * Math.max(0, ds - 0.5)) + 0.6);
        T.v += Math.max(-3 * dt, Math.min(1.4 * dt, target - T.v));
        T.s = (T.s + T.v * dt) % T.total;
        if (ds < 1.2) { T.s = (T.s + ds) % T.total; T.v = 0; T.wait = 9; T.at = T.s; }
      }
      T.cars.forEach(function (c, i) {
        const ss = ((T.s - i * 19) % T.total + T.total) % T.total;
        const p = pathAt(P, T.cum, ss); c.position.set(p.x, H[p.i] + 2.15, p.z); c.rotation.y = p.ang;
      });
    });
  }
  // ---------- Riding the ring metro: a real coach interior inside the second car ----------
  const METRO_SEAT = new BABYLON.Vector3(-0.95, -1.2, 2.2);   // on the left bench, facing across the coach
  let coachMats = null;
  function coachInterior(car) {
    if (car.interior) return car.interior;
    if (!coachMats) {
      const mk = function (n, c, r, m) { return pbr(n, c, r, m); };
      coachMats = { floor: mk("coFloor", new BABYLON.Color3(0.32, 0.33, 0.35), 0.8, 0), wall: mk("coWall", new BABYLON.Color3(0.86, 0.87, 0.88), 0.5, 0.1),
        seat: mk("coSeat", new BABYLON.Color3(0.12, 0.32, 0.62), 0.7, 0), pole: mk("coPole", new BABYLON.Color3(0.85, 0.86, 0.88), 0.2, 1),
        glass: mk("coGlass", new BABYLON.Color3(0.55, 0.7, 0.8), 0.05, 0.3), light: new BABYLON.StandardMaterial("coLight", scene),
        red: mk("coRed", new BABYLON.Color3(0.78, 0.16, 0.16), 0.5, 0.1), door: mk("coDoor", new BABYLON.Color3(0.6, 0.62, 0.65), 0.4, 0.5) };
      coachMats.glass.alpha = 0.18; coachMats.light.emissiveColor = new BABYLON.Color3(1, 0.98, 0.9); coachMats.light.disableLighting = true;
    }
    const M = coachMats, root = new BABYLON.TransformNode("coach", scene); root.parent = car;
    const L = { floor: [], wall: [], seat: [], pole: [], glass: [], light: [], red: [], door: [] };
    const box = function (k, w, h, d, x, y, z) { const b = BABYLON.MeshBuilder.CreateBox("co", { width: w, height: h, depth: d }, scene); b.position.set(x, y, z); L[k].push(b); return b; };
    const cyl = function (k, h, x, y, z, rx) { const b = BABYLON.MeshBuilder.CreateCylinder("co", { height: h, diameter: 0.05, tessellation: 8 }, scene); b.position.set(x, y, z); if (rx) b.rotation.x = Math.PI / 2; L[k].push(b); return b; };
    const y0 = -1.65, len = 18.2, hw = 1.36;
    box("floor", 2.75, 0.08, len, 0, y0, 0);
    box("wall", 2.75, 0.08, len, 0, y0 + 2.45, 0);                        // ceiling
    [-1, 1].forEach(function (sd) {
      box("wall", 0.06, 0.95, len, sd * hw, y0 + 0.5, 0);                 // under the windows
      box("red", 0.065, 0.12, len, sd * hw, y0 + 1.0, 0);                  // red stripe
      box("glass", 0.04, 0.95, len, sd * hw, y0 + 1.55, 0);                // windows
      box("wall", 0.06, 0.45, len, sd * hw, y0 + 2.25, 0);                 // above the windows
      for (let z = -8; z <= 8; z += 2.7) box("wall", 0.08, 0.95, 0.18, sd * (hw - 0.01), y0 + 1.55, z);  // window posts
      [-4.6, 4.6].forEach(function (dz) { box("door", 0.07, 2.0, 1.3, sd * (hw - 0.02), y0 + 1.04, dz); });
      // benches along the walls between the doors
      [[-8.6, -5.4], [-3.8, 3.8], [5.4, 8.6]].forEach(function (r) { const zc = (r[0] + r[1]) / 2, ln = r[1] - r[0];
        box("seat", 0.5, 0.12, ln, sd * (hw - 0.3), y0 + 0.45, zc); box("seat", 0.1, 0.5, ln, sd * (hw - 0.08), y0 + 0.75, zc); box("pole", 0.45, 0.38, ln, sd * (hw - 0.3), y0 + 0.2, zc); });
      cyl("pole", len - 0.4, sd * 0.75, y0 + 2.05, 0, true);              // hand rails
      box("light", 0.25, 0.03, len - 1, sd * 0.45, y0 + 2.4, 0);           // light strips
    });
    for (let z = -6; z <= 6; z += 3) cyl("pole", 2.4, 0, y0 + 1.2, z);    // poles in the middle
    [-1, 1].forEach(function (e) { box("wall", 2.75, 2.45, 0.08, 0, y0 + 1.22, e * len / 2); box("door", 0.9, 2.0, 0.1, 0, y0 + 1.04, e * (len / 2 - 0.05)); });
    Object.keys(L).forEach(function (k) { if (!L[k].length) return; const m = BABYLON.Mesh.MergeMeshes(L[k], true, true); m.material = M[k]; m.parent = root; m.receiveShadows = true; });
    car.interior = root;
    return root;
  }
  // ---------- Airliner cabin: board a parked airliner, walk the aisle, take a seat, visit the cockpit ----------
  // The cabin is built once, high above the airport (the windows show the real sky and the city far below).
  const CABIN = { x: 1200, y: 420, z: -1950 };      // far out over the sea, where nothing else drives
  let cabinBuilt = false;
  function buildCabin() {
    if (cabinBuilt) return; cabinBuilt = true;
    const C = CABIN, L = { shell: [], floor: [], seatA: [], seatB: [], bin: [], light: [], win: [], wall: [], dash: [], screen: [], red: [] };
    const box = function (k, w, h, d, x, y, z) { const b = BABYLON.MeshBuilder.CreateBox("cb", { width: w, height: h, depth: d }, scene); b.position.set(C.x + x, C.y + y, C.z + z); L[k].push(b); return b; };
    // fuselage: a tube seen from inside, floor cuts it
    const tube = BABYLON.MeshBuilder.CreateCylinder("cbTube", { diameter: 6, height: 44, tessellation: 36, sideOrientation: BABYLON.Mesh.BACKSIDE, cap: BABYLON.Mesh.NO_CAP }, scene);
    tube.rotation.x = Math.PI / 2; tube.position.set(C.x, C.y + 1.6, C.z + 2); L.shell.push(tube);
    box("floor", 5.2, 0.1, 44, 0, -0.05, 2);
    box("red", 0.7, 0.02, 34, 0, 0.01, 0);                                  // aisle carpet
    // windows on both sides (glass: the real sky outside)
    for (let z = -16; z <= 17; z += 0.86) [-1, 1].forEach(function (sd) { const w = BABYLON.MeshBuilder.CreatePlane("cbw", { width: 0.28, height: 0.42 }, scene); w.position.set(C.x + sd * 2.62, C.y + 1.25, C.z + z); w.rotation.y = sd * Math.PI / 2; w.rotation.z = sd * 0.25; L.win.push(w); });
    // 3-3 seat rows
    for (let r = 0; r < 36; r++) {
      const z = -15.5 + r * 0.86, prem = r < 4;
      [-1, 1].forEach(function (sd) {
        [0.62, 1.14, 1.66].forEach(function (xo) {
          const k = prem ? "seatB" : "seatA", x = sd * xo;
          box(k, 0.46, 0.12, 0.46, x, 0.45, z);                             // cushion
          box(k, 0.46, 0.62, 0.1, x, 0.82, z - 0.24);                        // back
          box("wall", 0.46, 0.18, 0.12, x, 1.18, z - 0.25);                  // head rest
          box("dash", 0.36, 0.4, 0.04, x, 0.2, z);                           // leg
        });
        box("wall", 0.06, 0.25, 0.46, sd * 1.9, 0.62, z);                    // arm rest
      });
    }
    // overhead bins and light strips
    [-1, 1].forEach(function (sd) { box("bin", 0.85, 0.45, 34, sd * 1.75, 2.35, 0.5); box("light", 0.08, 0.03, 34, sd * 1.25, 2.6, 0.5); });
    box("light", 0.6, 0.03, 34, 0, 2.95, 0.5);
    // rear wall with lavatories, front galley wall with the cockpit door
    box("wall", 5.2, 3.2, 0.1, 0, 1.55, -17.6); box("red", 0.8, 2.0, 0.12, -1.0, 1.0, -17.5); box("red", 0.8, 2.0, 0.12, 1.0, 1.0, -17.5);
    box("wall", 1.9, 3.2, 0.1, -1.6, 1.55, 17.6); box("wall", 1.9, 3.2, 0.1, 1.6, 1.55, 17.6); box("wall", 0.8, 0.9, 0.1, 0, 2.6, 17.6);
    box("bin", 1.2, 1.0, 0.6, -1.9, 0.5, 16.9); box("bin", 1.2, 1.0, 0.6, 1.9, 0.5, 16.9);   // galley units
    // cockpit
    box("dash", 2.6, 0.6, 1.0, 0, 0.95, 22.3); box("screen", 0.5, 0.35, 0.05, -0.75, 1.3, 21.75); box("screen", 0.5, 0.35, 0.05, -0.2, 1.3, 21.75);
    box("screen", 0.5, 0.35, 0.05, 0.35, 1.3, 21.75); box("screen", 0.5, 0.35, 0.05, 0.9, 1.3, 21.75); box("dash", 0.4, 0.5, 0.9, 0, 0.55, 21.2);
    [-0.6, 0.6].forEach(function (x) { box("seatB", 0.55, 0.15, 0.55, x, 0.5, 20.2); box("seatB", 0.55, 0.85, 0.12, x, 0.95, 19.9); box("dash", 0.07, 0.35, 0.07, x, 1.05, 20.9); });
    for (let i = -2; i <= 2; i++) { const w = BABYLON.MeshBuilder.CreatePlane("cbw", { width: 0.7, height: 0.55 }, scene); w.position.set(C.x + i * 0.62, C.y + 1.85, C.z + 23.0 - Math.abs(i) * 0.25); w.rotation.y = Math.PI + i * 0.32; w.rotation.x = -0.35; L.win.push(w); }
    box("wall", 3.2, 0.1, 4.6, 0, 2.55, 20.3);                              // cockpit ceiling
    [-1, 1].forEach(function (sd) { box("wall", 0.1, 2.6, 4.6, sd * 1.45, 1.3, 20.3); });
    const mats = {
      shell: pbr("cbShell", new BABYLON.Color3(0.93, 0.93, 0.92), 0.6, 0), floor: pbr("cbFloor", new BABYLON.Color3(0.25, 0.28, 0.36), 0.95, 0),
      seatA: pbr("cbSeatA", new BABYLON.Color3(0.14, 0.2, 0.42), 0.8, 0), seatB: pbr("cbSeatB", new BABYLON.Color3(0.35, 0.22, 0.14), 0.5, 0.1),
      bin: pbr("cbBin", new BABYLON.Color3(0.88, 0.89, 0.9), 0.4, 0.05), wall: pbr("cbWall", new BABYLON.Color3(0.8, 0.8, 0.82), 0.6, 0),
      dash: pbr("cbDash", new BABYLON.Color3(0.12, 0.12, 0.13), 0.6, 0.2), red: pbr("cbRed", new BABYLON.Color3(0.55, 0.12, 0.16), 0.9, 0),
      light: new BABYLON.StandardMaterial("cbLight", scene), screen: new BABYLON.StandardMaterial("cbScreen", scene), win: pbr("cbWin", new BABYLON.Color3(0.6, 0.75, 0.9), 0.05, 0.2)
    };
    mats.light.emissiveColor = new BABYLON.Color3(1, 0.97, 0.88); mats.light.disableLighting = true;
    mats.screen.emissiveColor = new BABYLON.Color3(0.15, 0.55, 0.9); mats.screen.disableLighting = true;
    mats.win.alpha = 0.25; mats.win.backFaceCulling = false;
    const made = [];
    Object.keys(L).forEach(function (k) { if (!L[k].length) return; const m = L[k].length > 1 ? BABYLON.Mesh.MergeMeshes(L[k], true, true) : L[k][0]; m.material = mats[k]; m.freezeWorldMatrix(); m.receiveShadows = true; made.push(m); });
    // a cabin light so it is never dark inside (lights only the cabin and the player)
    const lt = new BABYLON.PointLight("cbLamp", new BABYLON.Vector3(C.x, C.y + 2.6, C.z + 2), scene); lt.intensity = 1.2; lt.range = 40;
    lt.includedOnlyMeshes = made.concat(person.getChildMeshes(false));
    (W.basements = W.basements || []).push({ x0: C.x - 2.6, x1: C.x + 2.6, z0: C.z - 17.6, z1: C.z + 22.6, y0: C.y, top: C.y });
  }
  let cabinFrom = null;
  function planeSpots() {
    const out = [];
    (W.terminals || []).forEach(function (TT, ti) { [[0, ti ? 78 : 70], [2, 70], [1, 50]].forEach(function (g) { if (TT.doorsE && TT.doorsE[g[0]]) out.push({ x: TT.x + TT.w / 2 + g[1], z: TT.doorsE[g[0]][0] + 4 }); }); });
    out.push({ x: 1730, z: 330 }, { x: 1740, z: 1060 }, { x: 1700, z: -620 });
    return out;
  }
  let planeList = null;
  function nearPlane() {
    if (!planeList) planeList = planeSpots();
    if (pl.y > W.groundH(pl.x, pl.z, pl.y) + 3) return null;
    let best = null, bd = 26;
    planeList.forEach(function (q) { const d = Math.hypot(q.x - pl.x, q.z - pl.z); if (d < bd) { bd = d; best = q; } });
    return best;
  }
  function inCabin() { return cabinBuilt && Math.abs(pl.x - CABIN.x) < 3 && pl.z > CABIN.z - 18 && pl.z < CABIN.z + 23 && Math.abs(pl.y - CABIN.y) < 4; }
  function nearCabinDoor() { return pl.z > CABIN.z + 15.5 && pl.z < CABIN.z + 18; }
  function cabinClamp() {
    const dz = pl.z - CABIN.z;
    let half = 0.32;                                       // the aisle between the seats
    if (dz > 15.2) half = dz > 17.4 ? 0.5 : 2.2;           // galley at the front; narrow cockpit door
    if (dz > 18.6) half = 1.2;                             // cockpit
    if (dz < -15.6) half = 2.2;                            // rear galley
    pl.x = Math.max(CABIN.x - half, Math.min(CABIN.x + half, pl.x));
    pl.z = Math.max(CABIN.z - 17.2, Math.min(CABIN.z + 21.0, pl.z));
    pl.y = CABIN.y; person.position.set(pl.x, pl.y, pl.z);
  }
  function cabinBoard(q) {
    buildCabin(); cabinFrom = q;
    pl.x = CABIN.x; pl.z = CABIN.z + 16.5; pl.y = CABIN.y; pl.vy = 0; pl.heading = Math.PI; footYaw = Math.PI; camYaw = 0;
    person.position.set(pl.x, pl.y, pl.z);
    toast("Welcome on board ✈ Find a seat or visit the cockpit");
  }
  function cabinLeave() {
    const q = cabinFrom || { x: 1730, z: 330 };
    pl.x = q.x; pl.z = q.z + 9; pl.y = W.groundH(pl.x, pl.z); pl.vy = 0; footYaw = pl.heading = 0;
    person.position.set(pl.x, pl.y, pl.z);
  }
  function cabinSit() {
    const dz = pl.z - CABIN.z;
    if (dz < -15.8 || dz > 15.2) { toast("Walk to a seat row"); return; }
    if (dz > 18.6) return;
    const r = Math.max(0, Math.min(35, Math.round((dz + 15.5) / 0.86)));
    const side = pl.x >= CABIN.x ? 1 : -1;
    ride = { cabin: true, hp: 1, v: 0, x: pl.x, z: pl.z, h: 0, seat: new BABYLON.Vector3(CABIN.x + side * 0.62, CABIN.y + 0.62, CABIN.z - 15.5 + r * 0.86 - 0.02) };
    pl.seat = "pass"; camMode = 3; camYaw = 0; camPitch = 0; setMode("ride");
    if (W.AIRBASE) { showSkip(cabinFly); toast("✈️ Press SKIP to fly to Wolf Air Force Base"); }
  }
  function cabinFly() {
    const fade = document.getElementById("fade"); fade.textContent = "✈️ Flying to Wolf Air Force Base..."; fade.style.opacity = 1;
    showSkip(null);
    setTimeout(function () {
      ride = null; pl.seat = null; camMode = 0;
      pl.x = W.AIRBASE.gateX + 30; pl.z = W.AIRBASE.taxi.z + 25; pl.y = W.AIRBASE.h; pl.heading = footYaw = Math.PI; camYaw = 0;
      setMode("foot"); person.position.set(pl.x, pl.y, pl.z); lastStream = -10;
      setTimeout(function () { fade.style.opacity = 0; toast("Landed at Wolf Air Force Base ✈️ Walk into a hangar to fly a jet"); }, 1200);
    }, 900);
  }
  function cabinStand() {
    pl.x = CABIN.x; pl.z = ride.seat.z + 0.4; pl.y = CABIN.y; ride = null; pl.seat = null; camMode = 0; setMode("foot");
    person.position.set(pl.x, pl.y, pl.z);
  }
  // ---------- Inside the shopping mall (a hall with shops, food court and a fountain) ----------
  const MALLIN = { x: 400, y: 470, z: -1950, w: 72, d: 42 };   // over the open sea: no other ground or walls there
  let mallBuilt = false;
  function buildMallInside() {
    if (mallBuilt) return; mallBuilt = true;
    const C = MALLIN, hw = C.w / 2, hd = C.d / 2, H = 11;
    const L = { floor: [], wall: [], glass: [], light: [], wood: [], green: [], water: [], metal: [], sign: [] };
    const box = function (k, w, h, d, x, y, z, ry) { const b = BABYLON.MeshBuilder.CreateBox("ml", { width: w, height: h, depth: d }, scene); b.position.set(C.x + x, C.y + y, C.z + z); if (ry) b.rotation.y = ry; L[k].push(b); return b; };
    box("floor", C.w, 0.2, C.d, 0, -0.1, 0); box("wall", C.w, 0.3, C.d, 0, H, 0);
    box("wall", C.w, H, 0.3, 0, H / 2, hd); box("wall", 0.3, H, C.d, -hw, H / 2, 0); box("wall", 0.3, H, C.d, hw, H / 2, 0);
    box("wall", hw - 3, H, 0.3, -(hw + 3) / 2, H / 2, -hd); box("wall", hw - 3, H, 0.3, (hw + 3) / 2, H / 2, -hd); box("wall", 6, H - 4, 0.3, 0, 4 + (H - 4) / 2, -hd);
    box("glass", 6, 4, 0.1, 0, 2, -hd);                                               // entrance doors
    box("light", C.w - 8, 0.1, 4, 0, H - 0.2, 0);                                     // skylight
    // shops along both long walls: storefront glass, sign board, shelves inside
    const shops = [["WOLF FASHION", "#c2185b"], ["GADGET HUB", "#1565c0"], ["CAFE 24", "#6d4c41"], ["SPORTS ZONE", "#2e7d32"], ["TOY LAND", "#f9a825"], ["BOOK NOOK", "#5e35b1"], ["SHOE STOP", "#00838f"], ["SWEET TOOTH", "#e65100"]];
    const signs = [];
    shops.forEach(function (sh, i) {
      const side = i < 4 ? 1 : -1, k = i % 4, x = -hw + 9 + k * 18;
      const zf = side * (hd - 7);
      box("glass", 14, 3.6, 0.1, x, 1.8, zf);
      box("metal", 14.4, 0.3, 0.3, x, 3.75, zf); box("metal", 0.3, 3.6, 0.3, x - 7.1, 1.8, zf); box("metal", 0.3, 3.6, 0.3, x + 7.1, 1.8, zf);
      box("wall", 0.3, H, 7, x - 9, H / 2, side * (hd - 3.5)); box("wall", 0.3, H, 7, x + 9, H / 2, side * (hd - 3.5));
      for (let j = 0; j < 3; j++) box("wood", 3, 1.4, 0.8, x - 4.5 + j * 4.5, 0.7, side * (hd - 3.5));
      const t = new BABYLON.DynamicTexture("shopSign" + i, { width: 512, height: 96 }, scene, true), c = t.getContext();
      c.fillStyle = sh[1]; c.fillRect(0, 0, 512, 96); c.fillStyle = "#fff"; c.font = "bold 52px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(sh[0], 256, 50); t.update();
      const sg = BABYLON.MeshBuilder.CreatePlane("shopSignP", { width: 12, height: 2.2 }, scene);
      const m = new BABYLON.StandardMaterial("shopSignM" + i, scene); m.diffuseTexture = t; m.emissiveTexture = t; m.disableLighting = true; sg.material = m;
      sg.position.set(C.x + x, C.y + 5.2, C.z + zf - side * 0.2); sg.rotation.y = side > 0 ? 0 : Math.PI; signs.push(sg);
    });
    // fountain, benches, plants, food court
    const fo = BABYLON.MeshBuilder.CreateCylinder("ml", { height: 0.7, diameter: 7, tessellation: 32 }, scene); fo.position.set(C.x, C.y + 0.35, C.z); L.metal.push(fo);
    const fw = BABYLON.MeshBuilder.CreateCylinder("ml", { height: 0.1, diameter: 6.4, tessellation: 32 }, scene); fw.position.set(C.x, C.y + 0.72, C.z); L.water.push(fw);
    const fc = BABYLON.MeshBuilder.CreateCylinder("ml", { height: 2.4, diameterTop: 0.3, diameterBottom: 0.8, tessellation: 16 }, scene); fc.position.set(C.x, C.y + 1.2, C.z); L.metal.push(fc);
    [-12, 12].forEach(function (x) { [-3, 3].forEach(function (z) { box("wood", 3, 0.45, 0.8, x, 0.45, z); box("green", 1.2, 1.6, 1.2, x + 3, 0.8, z); }); });
    for (let i = 0; i < 6; i++) { const x = hw - 14 + (i % 3) * 4, z = -4 + Math.floor(i / 3) * 6; box("wood", 1.6, 0.1, 1.6, x, 0.8, z); box("metal", 0.12, 0.8, 0.12, x, 0.4, z); }
    const mats = {
      floor: pbr("mlFloor", new BABYLON.Color3(0.62, 0.6, 0.57), 0.25, 0.05), wall: pbr("mlWall", new BABYLON.Color3(0.93, 0.92, 0.9), 0.7, 0),
      glass: pbr("mlGlass", new BABYLON.Color3(0.6, 0.75, 0.85), 0.05, 0.3), light: new BABYLON.StandardMaterial("mlLight", scene),
      wood: pbr("mlWood", new BABYLON.Color3(0.55, 0.38, 0.24), 0.6, 0), green: pbr("mlGreen", new BABYLON.Color3(0.2, 0.5, 0.22), 0.8, 0),
      water: pbr("mlWater", new BABYLON.Color3(0.25, 0.55, 0.75), 0.05, 0.2), metal: pbr("mlMetal", new BABYLON.Color3(0.75, 0.76, 0.78), 0.3, 0.8), sign: null
    };
    mats.glass.alpha = 0.3; mats.light.emissiveColor = new BABYLON.Color3(1, 1, 0.95); mats.light.disableLighting = true;
    const made = [];
    Object.keys(L).forEach(function (k) { if (!L[k].length) return; const m = L[k].length > 1 ? BABYLON.Mesh.MergeMeshes(L[k], true, true) : L[k][0]; m.material = mats[k]; m.freezeWorldMatrix(); made.push(m); });
    const lt = new BABYLON.PointLight("mlLamp", new BABYLON.Vector3(C.x, C.y + H - 1, C.z), scene); lt.intensity = 0.7; lt.range = 70;
    lt.includedOnlyMeshes = made.concat(person.getChildMeshes(false));
    (W.basements = W.basements || []).push({ x0: C.x - hw, x1: C.x + hw, z0: C.z - hd, z1: C.z + hd, y0: C.y, top: C.y });
  }
  function inMall() { return mallBuilt && Math.abs(pl.x - MALLIN.x) < MALLIN.w / 2 + 1 && Math.abs(pl.z - MALLIN.z) < MALLIN.d / 2 + 1 && Math.abs(pl.y - MALLIN.y) < 4; }
  function nearMallDoor() {
    const M = W.mall, dx = pl.x - M.x, dz = pl.z - (M.z + M.d / 2 + 2);
    return Math.abs(dx) < 10 && Math.abs(dz) < 6 && pl.y < W.groundH(pl.x, pl.z) + 3;
  }
  function mallEnter() { doorFade(true); setTimeout(function () { buildMallInside(); pl.x = MALLIN.x; pl.z = MALLIN.z - MALLIN.d / 2 + 2.5; pl.y = MALLIN.y; pl.vy = 0; pl.heading = footYaw = 0; camYaw = 0; person.position.set(pl.x, pl.y, pl.z); toast("Welcome to Wolf Mall 🛍"); setTimeout(function () { doorFade(false); }, 120); }, 150); }
  function mallLeave() { doorFade(true); setTimeout(function () { const M = W.mall; pl.x = M.x; pl.z = M.z + M.d / 2 + 4; pl.y = W.groundH(pl.x, pl.z, M.G + 1); pl.vy = 0; pl.heading = footYaw = 0; person.position.set(pl.x, pl.y, pl.z); setTimeout(function () { doorFade(false); }, 120); }, 150); }
  function mallClamp() {
    const hw = MALLIN.w / 2 - 0.6, hd = MALLIN.d / 2 - 0.6;
    pl.x = Math.max(MALLIN.x - hw, Math.min(MALLIN.x + hw, pl.x)); pl.z = Math.max(MALLIN.z - hd, Math.min(MALLIN.z + hd, pl.z));
    if (Math.hypot(pl.x - MALLIN.x, pl.z - MALLIN.z) < 3.8) { const a = Math.atan2(pl.x - MALLIN.x, pl.z - MALLIN.z); pl.x = MALLIN.x + Math.sin(a) * 3.8; pl.z = MALLIN.z + Math.cos(a) * 3.8; }   // fountain
    pl.y = MALLIN.y; person.position.set(pl.x, pl.y, pl.z);
  }
  // ---------- Hotel: lobby, a rooms floor (sleep in the bed) and the roof with a helipad, joined by the lift ----------
  const HOTEL = W.placements.find(function (q) { return q.model === "hotel"; });
  const HLOB = { x: 800, y: 440, z: -1950, w: 40, d: 28 }, HROOM = { x: -250, y: 460, z: -1950, w: 34, d: 18 };
  let hotelBuilt = false, hotelRoof = null, hotelFrom = null;
  function hotelBox(C, w, h, d, x, y, z, L, k) { const b = BABYLON.MeshBuilder.CreateBox("ht", { width: w, height: h, depth: d }, scene); b.position.set(C.x + x, C.y + y, C.z + z); L[k].push(b); return b; }
  function hotelMerge(L, M, lampAt, range) {
    const made = [];
    Object.keys(L).forEach(function (k) { if (!L[k].length) return; const m = L[k].length > 1 ? BABYLON.Mesh.MergeMeshes(L[k], true, true) : L[k][0]; m.material = M[k]; m.freezeWorldMatrix(); made.push(m); });
    if (lampAt) { const lt = new BABYLON.PointLight("htLamp", lampAt, scene); lt.intensity = 0.5; lt.range = range || 50; lt.includedOnlyMeshes = made.concat(person.getChildMeshes(false)); }
    return made;
  }
  function buildHotel() {
    if (hotelBuilt || !HOTEL) return; hotelBuilt = true;
    const M = {
      floor: pbr("htFloor", new BABYLON.Color3(1, 1, 1), 0.45, 0.05), deck: pbr("htDeck", new BABYLON.Color3(1, 1, 1), 0.9, 0), wall: pbr("htWall", new BABYLON.Color3(0.92, 0.89, 0.84), 0.7, 0),
      gold: pbr("htGold", new BABYLON.Color3(0.8, 0.62, 0.25), 0.3, 0.9), wood: pbr("htWood", new BABYLON.Color3(0.38, 0.22, 0.12), 0.5, 0),
      sofa: pbr("htSofa", new BABYLON.Color3(0.45, 0.12, 0.16), 0.9, 0), green: pbr("htGreen", new BABYLON.Color3(0.18, 0.45, 0.2), 0.8, 0),
      carpet: pbr("htCarpet", new BABYLON.Color3(0.35, 0.08, 0.1), 0.95, 0), bed: pbr("htBed", new BABYLON.Color3(0.95, 0.95, 0.93), 0.9, 0),
      glass: pbr("htGlass", new BABYLON.Color3(0.55, 0.7, 0.85), 0.05, 0.3), light: new BABYLON.StandardMaterial("htLight", scene),
      dark: pbr("htDark", new BABYLON.Color3(0.08, 0.08, 0.09), 0.4, 0.3), water: pbr("htWater", new BABYLON.Color3(0.2, 0.6, 0.85), 0.05, 0.1),
      pad: pbr("htPad", new BABYLON.Color3(0.25, 0.27, 0.3), 0.8, 0), yellow: pbr("htYel", new BABYLON.Color3(0.95, 0.78, 0.1), 0.6, 0)
    };
    M.floor.albedoTexture = noiseTex("htFloorT", 256, [196, 188, 172], 10, function (ctx, s2) { ctx.fillStyle = "rgba(90,80,70,0.35)"; for (let k = 0; k <= 4; k++) { ctx.fillRect(k * s2 / 4, 0, 2, s2); ctx.fillRect(0, k * s2 / 4, s2, 2); } });
    M.floor.albedoTexture.uScale = M.floor.albedoTexture.vScale = 6;
    M.deck.albedoTexture = noiseTex("htDeckT", 256, [150, 146, 140], 14, function (ctx, s2) { ctx.fillStyle = "rgba(60,60,60,0.4)"; for (let k = 0; k <= 8; k++) { ctx.fillRect(k * s2 / 8, 0, 2, s2); ctx.fillRect(0, k * s2 / 8, s2, 2); } });
    M.deck.albedoTexture.uScale = M.deck.albedoTexture.vScale = 6;
    M.glass.alpha = 0.35; M.light.emissiveColor = new BABYLON.Color3(1, 0.95, 0.85); M.light.disableLighting = true; M.water.alpha = 0.85;
    const nl = function () { return { floor: [], wall: [], gold: [], wood: [], sofa: [], green: [], carpet: [], bed: [], glass: [], light: [], dark: [], water: [], pad: [], yellow: [], deck: [] }; };
    // --- lobby: marble floor, reception, sofas, chandelier, lifts on the back wall, glass front doors
    (function () {
      const C = HLOB, L = nl(), hw = C.w / 2, hd = C.d / 2, H = 7;
      const b = function (k, w, h, d, x, y, z) { return hotelBox(C, w, h, d, x, y, z, L, k); };
      b("floor", C.w, 0.2, C.d, 0, -0.1, 0); b("wall", C.w, 0.3, C.d, 0, H, 0);
      b("wall", C.w, H, 0.3, 0, H / 2, hd); b("wall", 0.3, H, C.d, -hw, H / 2, 0); b("wall", 0.3, H, C.d, hw, H / 2, 0);
      b("wall", hw - 4, H, 0.3, -(hw + 4) / 2, H / 2, -hd); b("wall", hw - 4, H, 0.3, (hw + 4) / 2, H / 2, -hd); b("glass", 8, 4, 0.1, 0, 2, -hd); b("wall", 8, H - 4, 0.3, 0, 4 + (H - 4) / 2, -hd);
      b("carpet", 12, 0.02, 18, 0, 0.01, 0);
      b("wood", 10, 1.1, 1.2, -8, 0.55, 6); b("gold", 10.2, 0.08, 1.3, -8, 1.12, 6); b("wall", 10, 2.6, 0.2, -8, 3.5, 9);       // reception and the board behind it
      [[8, 2], [8, -3]].forEach(function (o) { b("sofa", 4, 0.5, 1.2, o[0], 0.45, o[1]); b("sofa", 4, 0.8, 0.3, o[0], 0.8, o[1] + 0.6); b("wood", 1.6, 0.45, 0.9, o[0], 0.25, o[1] - 1.6); });
      [[-hw + 1.5, -hd + 1.5], [hw - 1.5, -hd + 1.5], [hw - 1.5, hd - 1.5], [-hw + 1.5, hd - 1.5]].forEach(function (o) { b("dark", 0.8, 0.6, 0.8, o[0], 0.3, o[1]); b("green", 1.1, 1.6, 1.1, o[0], 1.4, o[1]); });
      b("gold", 0.1, 1.2, 0.1, 0, H - 0.7, 0); b("light", 2.6, 0.6, 2.6, 0, H - 1.5, 0);               // chandelier
      [-3, 3].forEach(function (x) { b("gold", 2.4, 3.2, 0.2, x, 1.6, hd - 0.2); b("dark", 2.0, 2.8, 0.22, x, 1.45, hd - 0.2); });   // lifts
      b("light", 1.4, 0.3, 0.05, 0, 3.6, hd - 0.3);
      hotelMerge(L, M, new BABYLON.Vector3(C.x, C.y + H - 1, C.z), 45);
      (W.basements = W.basements || []).push({ x0: C.x - hw, x1: C.x + hw, z0: C.z - hd, z1: C.z + hd, y0: C.y, top: C.y });
    })();
    // --- rooms floor: corridor with room doors and one open suite (bed, TV, sofa, bathroom, city window)
    (function () {
      const C = HROOM, L = nl(), hw = C.w / 2, hd = C.d / 2, H = 3.2;
      const b = function (k, w, h, d, x, y, z) { return hotelBox(C, w, h, d, x, y, z, L, k); };
      b("carpet", C.w, 0.2, C.d, 0, -0.1, 0); b("wall", C.w, 0.2, C.d, 0, H, 0);
      b("wall", C.w, H, 0.3, 0, H / 2, -hd); b("wall", C.w, H, 0.3, 0, H / 2, hd); b("wall", 0.3, H, C.d, -hw, H / 2, 0); b("wall", 0.3, H, C.d, hw, H / 2, 0);
      // corridor along z = -hd .. -hd+3, room doors on the corridor wall
      b("wall", C.w - 10, H, 0.2, -5, H / 2, -hd + 3);
      for (let x = -hw + 2; x < hw - 12; x += 4) { b("wood", 1.0, 2.2, 0.1, x, 1.1, -hd + 3.05); b("gold", 0.2, 0.2, 0.12, x + 0.35, 1.2, -hd + 3.1); }
      [-hw + 3, 0].forEach(function (x) { b("light", 1.2, 0.04, 0.6, x, H - 0.05, -hd + 1.5); });
      b("gold", 2.4, 2.8, 0.2, -hw + 0.4, 1.4, -hd + 1.5); b("dark", 0.22, 2.6, 2.0, -hw + 0.25, 1.3, -hd + 1.5);   // lift door at the corridor end
      // the open suite (x from hw-10 to hw)
      const sx = hw - 5;
      b("bed", 2.0, 0.5, 2.2, sx, 0.45, 3.5); b("wood", 2.2, 1.1, 0.15, sx, 0.75, 4.7); b("sofa", 1.9, 0.15, 0.5, sx, 0.76, 4.3);
      b("wood", 0.5, 0.5, 0.5, sx - 1.5, 0.3, 4.3); b("wood", 0.5, 0.5, 0.5, sx + 1.5, 0.3, 4.3); b("light", 0.25, 0.3, 0.25, sx - 1.5, 0.7, 4.3); b("light", 0.25, 0.3, 0.25, sx + 1.5, 0.7, 4.3);
      b("dark", 1.6, 0.9, 0.06, sx, 1.4, -hd + 3.25); b("wood", 1.8, 0.5, 0.4, sx, 0.25, -hd + 3.5);                // TV
      b("sofa", 2.2, 0.45, 0.9, sx - 2.5, 0.35, -1); b("wood", 1.0, 0.4, 0.6, sx - 2.5, 0.2, 0.2);
      b("glass", 9.4, 2.2, 0.1, sx, 1.5, hd - 0.2);                                                                    // big window
      b("wall", 0.15, H, 5, hw - 9.9, H / 2, hd - 2.5); b("bed", 0.6, 0.85, 0.45, hw - 9, 0.45, hd - 0.6); b("glass", 1.2, 2.1, 1.2, hw - 9.2, 1.05, 1.5);   // bathroom
      b("light", 1.4, 0.04, 1.4, sx, H - 0.05, 2); b("light", 1.0, 0.04, 1.0, sx - 3, H - 0.05, -2);
      hotelMerge(L, M, new BABYLON.Vector3(C.x + sx, C.y + H - 0.3, C.z + 1), 25);
      bedSpots.push({ x: C.x + sx, z: C.z + 3.5, y: C.y + 0.7, hotel: true });
      (W.basements = W.basements || []).push({ x0: C.x - hw, x1: C.x + hw, z0: C.z - hd, z1: C.z + hd, y0: C.y, top: C.y });
    })();
    // --- the real roof of the hotel: deck, railing, helipad, pool, lift room
    (function () {
      const fp = HOTEL, ry = HOTEL.y + W.footprint("hotel", HOTEL.rot).h + 0.3;
      const C = { x: HOTEL.x, y: ry, z: HOTEL.z }, L = nl();
      const hw = fp.hw - 1.5, hd = fp.hd - 1.5;
      const b = function (k, w, h, d, x, y, z) { return hotelBox(C, w, h, d, x, y, z, L, k); };
      b("deck", hw * 2, 0.3, hd * 2, 0, -0.15, 0);
      [[0, -hd, hw * 2, 0.1], [0, hd, hw * 2, 0.1], [-hw, 0, 0.1, hd * 2], [hw, 0, 0.1, hd * 2]].forEach(function (r) { b("glass", r[2] || 0.1, 1.1, r[3] || 0.1, r[0], 0.55, r[1]); });
      const pz = hd - Math.min(hw, 14) - 2, pr = Math.min(hw, 13);
      const pad = BABYLON.MeshBuilder.CreateCylinder("ht", { height: 0.2, diameter: pr * 2, tessellation: 40 }, scene); pad.position.set(C.x, C.y + 0.1, C.z + pz); L.pad.push(pad);
      b("yellow", pr * 0.9, 0.05, 1.2, 0, 0.23, pz); b("yellow", 1.2, 0.05, pr * 0.9, -pr * 0.35, 0.23, pz); b("yellow", 1.2, 0.05, pr * 0.9, pr * 0.35, 0.23, pz);   // H
      b("water", Math.min(hw * 1.2, 16), 0.3, 8, 0, 0.05, -hd + 7); b("wood", Math.min(hw * 1.2, 16) + 2, 0.2, 10, 0, -0.02, -hd + 7);   // pool
      b("wall", 4, 3, 4, -hw + 3, 1.5, -hd + 3); b("dark", 2, 2.6, 0.1, -hw + 3, 1.3, -hd + 5.05);          // lift room
      hotelMerge(L, M, null);
      hotelRoof = { x0: C.x - hw, x1: C.x + hw, z0: C.z - hd, z1: C.z + hd, y: ry, lift: { x: C.x - hw + 3, z: C.z - hd + 6 } };
      (W.basements = W.basements || []).push({ x0: C.x - fp.hw, x1: C.x + fp.hw, z0: C.z - fp.hd, z1: C.z + fp.hd, y0: ry, top: ry });
      if (HOTEL.col) HOTEL.col.top = ry - 0.5;          // no wall to push you off the roof
    })();
  }
  // ---------- Police station interior (front desk, offices, 3 jail cells) and the jail / prison sentence ----------
  const POL = { x: -700, y: 480, z: -1950, w: 36, d: 26 };
  let polBuilt = false, polFrom = null;
  function buildPolice() {
    if (polBuilt) return; polBuilt = true;
    const M = {
      floor: pbr("poFloor", new BABYLON.Color3(1, 1, 1), 0.5), wall: pbr("poWall", new BABYLON.Color3(0.86, 0.88, 0.9), 0.8),
      blue: pbr("poBlue", new BABYLON.Color3(0.08, 0.2, 0.45), 0.5, 0.1), wood: pbr("poWood", new BABYLON.Color3(0.4, 0.27, 0.16), 0.6),
      dark: pbr("poDark", new BABYLON.Color3(0.08, 0.08, 0.09), 0.5, 0.3), bars: pbr("poBars", new BABYLON.Color3(0.35, 0.37, 0.4), 0.3, 0.9),
      chair: pbr("poChair", new BABYLON.Color3(0.15, 0.17, 0.2), 0.7), screen: new BABYLON.StandardMaterial("poScreen", scene), light: new BABYLON.StandardMaterial("poLight", scene),
      white: pbr("poWhite", new BABYLON.Color3(0.92, 0.92, 0.9), 0.5), green: pbr("poGreen", new BABYLON.Color3(0.2, 0.45, 0.22), 0.8), board: pbr("poBoard", new BABYLON.Color3(0.55, 0.42, 0.3), 0.9)
    };
    M.floor.albedoTexture = noiseTex("poFloorT", 256, [150, 156, 162], 8, function (ctx, s2) { ctx.fillStyle = "rgba(60,64,70,0.4)"; for (let k = 0; k <= 4; k++) { ctx.fillRect(k * s2 / 4, 0, 2, s2); ctx.fillRect(0, k * s2 / 4, s2, 2); } });
    M.floor.albedoTexture.uScale = M.floor.albedoTexture.vScale = 5;
    M.screen.emissiveColor = new BABYLON.Color3(0.3, 0.55, 0.9); M.screen.disableLighting = true;
    M.light.emissiveColor = new BABYLON.Color3(1, 1, 0.95); M.light.disableLighting = true;
    const L = {}; Object.keys(M).forEach(function (k) { L[k] = []; });
    const b = function (k, w, h, d, x, y, z) { return hotelBox(POL, w, h, d, x, y, z, L, k); };
    const hw = POL.w / 2, hd = POL.d / 2, H = 4.2;
    b("floor", POL.w, 0.3, POL.d, 0, -0.15, 0); b("white", POL.w, 0.2, POL.d, 0, H, 0);
    b("wall", POL.w, H, 0.3, 0, H / 2, -hd); b("wall", POL.w, H, 0.3, 0, H / 2, hd); b("wall", 0.3, H, POL.d, -hw, H / 2, 0); b("wall", 0.3, H, POL.d, hw, H / 2, 0);
    b("blue", POL.w, 1, 0.32, 0, 0.5, -hd + 0.01); b("blue", 0.32, 1, POL.d, -hw + 0.01, 0.5, 0); b("blue", 0.32, 1, POL.d, hw - 0.01, 0.5, 0);
    b("dark", 3, 2.8, 0.1, 0, 1.4, -hd + 0.2);                                                      // entrance doors
    for (let x = -12; x <= 12; x += 6) for (let z = -8; z <= 8; z += 8) b("light", 3, 0.05, 0.6, x, H - 0.12, z);
    // front desk with POLICE sign, waiting chairs, flag, plant
    b("wood", 10, 1.1, 1.2, -6, 0.55, -5); b("dark", 10.4, 0.08, 1.5, -6, 1.14, -5); b("screen", 0.7, 0.45, 0.05, -8, 1.45, -4.6); b("screen", 0.7, 0.45, 0.05, -4, 1.45, -4.6);
    b("blue", 8, 1.2, 0.1, -6, 3.2, -1.8);
    for (let k = 0; k < 5; k++) { b("chair", 0.6, 0.5, 0.6, 6 + k * 1.2, 0.25, -11.5); b("chair", 0.6, 0.6, 0.12, 6 + k * 1.2, 0.8, -11.8); }
    b("wood", 0.08, 2.6, 0.08, 15, 1.3, -11); b("blue", 1.2, 0.8, 0.02, 15.6, 2.3, -11); b("green", 0.7, 1.4, 0.7, -16, 0.7, -11.5);
    // WANTED board
    (function () {
      const dt = new BABYLON.DynamicTexture("poWanted", { width: 512, height: 256 }, scene, true), c = dt.getContext();
      c.fillStyle = "#b89a74"; c.fillRect(0, 0, 512, 256);
      for (let k = 0; k < 4; k++) { const x = 14 + k * 124; c.fillStyle = "#f4ecd8"; c.fillRect(x, 20, 110, 216); c.fillStyle = "#222"; c.font = "bold 22px Arial"; c.textAlign = "center"; c.fillText("WANTED", x + 55, 48);
        c.fillStyle = "#777"; c.beginPath(); c.arc(x + 55, 110, 34, 0, 7); c.fill(); c.fillRect(x + 20, 140, 70, 50); c.fillStyle = "#a22"; c.font = "bold 18px Arial"; c.fillText("$" + (5 + k * 5) + ",000", x + 55, 220); }
      dt.update();
      const m = new BABYLON.StandardMaterial("poWantedM", scene); m.diffuseTexture = dt; m.specularColor = BABYLON.Color3.Black(); m.emissiveColor = new BABYLON.Color3(0.25, 0.25, 0.25);
      const p = BABYLON.MeshBuilder.CreatePlane("poWantedP", { width: 4, height: 2 }, scene); p.position.set(POL.x + hw - 0.2, POL.y + 2.2, POL.z - 6); p.rotation.y = Math.PI / 2; p.material = m;
      const s2 = new BABYLON.DynamicTexture("poSign", { width: 512, height: 96 }, scene, true), c2 = s2.getContext();
      c2.fillStyle = "#0d2a5c"; c2.fillRect(0, 0, 512, 96); c2.fillStyle = "#fff"; c2.font = "bold 60px Arial"; c2.textAlign = "center"; c2.textBaseline = "middle"; c2.fillText("👮 POLICE", 256, 50); s2.update();
      const m2 = new BABYLON.StandardMaterial("poSignM", scene); m2.diffuseTexture = s2; m2.emissiveColor = new BABYLON.Color3(0.6, 0.6, 0.6);
      const p2 = BABYLON.MeshBuilder.CreatePlane("poSignP", { width: 7.6, height: 1.1 }, scene); p2.position.set(POL.x - 6, POL.y + 3.2, POL.z - 1.9); p2.rotation.y = Math.PI; p2.material = m2;
    })();
    // offices: desks with computers and chairs on the right side
    for (let r = 0; r < 2; r++) for (let k = 0; k < 3; k++) {
      const x = 4 + k * 4.2, z = -2 + r * 4;
      b("wood", 2.2, 0.08, 1.1, x, 0.78, z); b("dark", 0.08, 0.75, 1, x - 1, 0.38, z); b("dark", 0.08, 0.75, 1, x + 1, 0.38, z);
      b("dark", 0.6, 0.4, 0.04, x, 1.1, z + 0.35); b("screen", 0.54, 0.34, 0.02, x, 1.1, z + 0.32); b("chair", 0.55, 0.5, 0.55, x, 0.3, z - 0.8);
    }
    // jail: three cells along the back wall, bars with doors, bench and bunk in each
    for (let k = 0; k < 3; k++) {
      const cx = -12 + k * 6;
      b("wall", 0.25, H, 5, cx - 3, H / 2, hd - 2.5); if (k === 2) b("wall", 0.25, H, 5, cx + 3, H / 2, hd - 2.5);
      for (let i = 0; i < 15; i++) b("bars", 0.07, H - 0.2, 0.07, cx - 2.8 + i * 0.4, (H - 0.2) / 2, hd - 5);
      b("bars", 6, 0.12, 0.1, cx, 1.2, hd - 5); b("bars", 6, 0.12, 0.1, cx, H - 0.3, hd - 5);
      b("wood", 2.2, 0.12, 0.8, cx - 1.6, 0.5, hd - 0.6); b("white", 2, 0.12, 0.7, cx - 1.6, 0.62, hd - 0.6); b("white", 0.5, 0.45, 0.55, cx + 2.2, 0.23, hd - 0.5);
    }
    hotelMerge(L, M, new BABYLON.Vector3(POL.x, POL.y + 3.5, POL.z), 40);
    (W.basements = W.basements || []).push({ x0: POL.x - hw, x1: POL.x + hw, z0: POL.z - hd, z1: POL.z + hd, y0: POL.y, top: POL.y });
  }
  const POL_CELLS = [0, 1, 2].map(function (k) { const cx = POL.x - 12 + k * 6; return { x: cx, z: POL.z + POL.d / 2 - 2.5, x0: cx - 2.6, x1: cx + 2.6, z0: POL.z + POL.d / 2 - 4.7, z1: POL.z + POL.d / 2 - 0.4, y: POL.y }; });
  function inPolice() { return polBuilt && Math.abs(pl.x - POL.x) < POL.w / 2 + 1 && Math.abs(pl.z - POL.z) < POL.d / 2 + 1 && Math.abs(pl.y - POL.y) < 4; }
  function nearPoliceDoor() {
    if (pl.y > W.groundH(pl.x, pl.z) + 3) return false;
    if (W.policeHQ && Math.hypot(pl.x - W.policeHQ.x, pl.z - W.policeHQ.z) < 9) return true;
    const P2 = (W.civic || []).find(function (c) { return c.police; });           // the big Police HQ on the plaza too
    if (P2) { const m = Math.max(Math.abs(pl.x - P2.x) - P2.w / 2, Math.abs(pl.z - P2.z) - P2.d / 2); if (m < 6 && m > -1) return true; }
    return false;
  }
  function policeGo(inside) {
    buildPolice();
    const fade = doorFade(true);
    setTimeout(function () {
      if (inside) { pl.x = POL.x; pl.z = POL.z - POL.d / 2 + 2; pl.y = POL.y; pl.heading = footYaw = 0; }
      else { const q = polFrom || W.policeHQ; pl.x = q.x; pl.z = q.z; pl.y = W.groundH(q.x, q.z); }
      pl.vy = 0; camYaw = 0; person.position.set(pl.x, pl.y, pl.z); lastStream = -10;
      setTimeout(function () { doorFade(false); }, 140);
    }, 160);
  }
  function policeClamp() {
    const hw = POL.w / 2 - 0.5, hd = POL.d / 2 - 0.5;
    pl.x = Math.max(POL.x - hw, Math.min(POL.x + hw, pl.x)); pl.z = Math.max(POL.z - hd, Math.min(POL.z + hd, pl.z));
    if (!jail && pl.z > POL.z + POL.d / 2 - 5.2) pl.z = POL.z + POL.d / 2 - 5.2;      // the cells are locked
    pl.y = POL.y; person.position.set(pl.x, pl.y, pl.z);
  }
  // sentence: you wait in a cell (or pay bail), then you are let out
  let jail = null, jailHud = null;
  function goToJail(stars) {
    const prison = stars >= 3, secs = prison ? 25 : 12, bail = Math.max(100, Math.round(save.gold * (prison ? 0.08 : 0.04)));
    if (mode === "car") { st.vx = st.vz = 0; }
    mode = "foot"; setMode("foot");
    let cell;
    if (prison) { const c = W.PRISON.cells[Math.floor(Math.random() * W.PRISON.cells.length)]; cell = { x: c.x, z: c.z, x0: c.x0, x1: c.x1, z0: c.z0, z1: c.z1, y: W.PRISON.h }; }
    else { buildPolice(); cell = POL_CELLS[Math.floor(Math.random() * 3)]; }
    jail = { t: secs, bail: bail, cell: cell, prison: prison };
    pl.x = cell.x; pl.z = cell.z; pl.y = cell.y; pl.vy = 0; pl.heading = footYaw = prison ? 0 : Math.PI; camYaw = 0; person.position.set(pl.x, pl.y, pl.z); lastStream = -10;
    toast(prison ? "⛓ Wolf State Prison: " + secs + " seconds (or pay bail)" : "🔒 Police jail: " + secs + " seconds (or pay bail)");
  }
  function jailTick(dt) {
    if (!jail) { if (jailHud) jailHud.style.display = "none"; return; }
    jail.t -= dt;
    const c = jail.cell;
    pl.x = Math.max(c.x0, Math.min(c.x1, pl.x)); pl.z = Math.max(c.z0, Math.min(c.z1, pl.z)); pl.y = c.y; person.position.set(pl.x, pl.y, pl.z);
    if (!jailHud) { jailHud = document.createElement("div"); jailHud.style.cssText = "position:fixed;top:54px;left:50%;transform:translateX(-50%);background:rgba(30,10,10,.7);color:#fdd;font:700 14px/1.3 system-ui,sans-serif;padding:6px 14px;border-radius:12px;z-index:6;pointer-events:none"; document.body.appendChild(jailHud); }
    jailHud.style.display = "block"; jailHud.textContent = (jail.prison ? "⛓ Prison " : "🔒 Jail ") + Math.ceil(Math.max(0, jail.t)) + "s";
    if (jail.t <= 0) releaseJail();
  }
  function releaseJail() {
    if (!jail) return;
    const prison = jail.prison; jail = null;
    const fade = document.getElementById("fade"); fade.textContent = prison ? "⛴ Released... the ferry takes you to the city" : "🚪 Released"; fade.style.opacity = 1;
    setTimeout(function () {
      const q = prison ? ferryLanding() : W.policeHQ;
      respawn({ x: q.x + 6, z: q.z, heading: 0 });                 // your car waits outside
      setMode("foot"); pl.x = q.x; pl.z = q.z; pl.y = W.groundH(q.x, q.z); person.position.set(pl.x, pl.y, pl.z); lastStream = -10;
      setTimeout(function () { fade.style.opacity = 0; toast("You are free. Stay out of trouble!"); }, 900);
    }, 700);
  }
  function ferryLanding() {
    let best = null, bd = 1e9;
    W.roads.forEach(function (r) { if (r.kind === "rail" || r.dirt) return; r.pts.forEach(function (p) { const d = Math.hypot(p[0] - W.PRISON.x, p[1] - (W.PRISON.z + 600)); if (d < bd && W.terrainH(p[0], p[1]) > 0) { bd = d; best = { x: p[0], z: p[1] }; } }); });
    return best || W.policeHQ;
  }
  // ---------- Walk-in interiors for every other building: apartments (living room, kitchen, bedroom) and shops ----------
  const INTS = {
    apt: { x: -1200, y: 500, z: -1950, w: 16, d: 12, h: 3.1, built: false, name: "🏠 Apartment" },
    shop: { x: 1700, y: 500, z: -1950, w: 16, d: 11, h: 3.6, built: false, name: "🛒 Shop" },
    bank: { x: 1700, y: 500, z: -1700, w: 20, d: 16, h: 5.2, built: false, name: "🏦 Wolf National Bank" },
    gunstore: { x: 1700, y: 500, z: -1450, w: 14, d: 10, h: 3.6, built: false, name: "🔫 Corner Gun Store" },
    office: { x: 1700, y: 500, z: -1180, w: 26, d: 18, h: 5, built: false, name: "🏢 Office Lobby" }
  };
  let intFrom = null;
  function intCol(I, x, z, w, d) { W.addCollider({ x: I.x + x, z: I.z + z, hw: w / 2, hd: d / 2, bot: I.y - 1, top: I.y + 3.5, kind: "building" }); }
  function plankTex(name, base) {
    const t = noiseTex(name, 512, base, 10, function (ctx, s2) {
      for (let r = 0; r < 8; r++) { const y = r * s2 / 8; ctx.fillStyle = "rgba(0,0,0," + (0.05 + Math.random() * 0.08) + ")"; ctx.fillRect(0, y, s2, s2 / 8); ctx.fillStyle = "rgba(40,20,5,0.35)"; ctx.fillRect(0, y, s2, 2);
        for (let k = 0; k < 3; k++) ctx.fillRect(Math.random() * s2, y, 2, s2 / 8);
        for (let k = 0; k < 14; k++) { ctx.fillStyle = "rgba(60,30,10," + (Math.random() * 0.12) + ")"; ctx.fillRect(0, y + Math.random() * s2 / 8, s2, 1); } }
    });
    return t;
  }
  function paintingTex(name, seed) {
    const t = new BABYLON.DynamicTexture(name, { width: 256, height: 192 }, scene, true), c = t.getContext();
    const g = c.createLinearGradient(0, 0, 0, 192); g.addColorStop(0, ["#f4b26b", "#8fc3e6", "#e7d9b8"][seed % 3]); g.addColorStop(1, ["#7b3f6e", "#2f6b8f", "#6f8c4a"][seed % 3]); c.fillStyle = g; c.fillRect(0, 0, 256, 192);
    c.fillStyle = "rgba(20,30,40,0.55)"; c.beginPath(); c.moveTo(0, 150); for (let x = 0; x <= 256; x += 32) c.lineTo(x, 110 + Math.sin(x * 0.05 + seed) * 25); c.lineTo(256, 192); c.lineTo(0, 192); c.fill();
    c.fillStyle = "#fff6"; c.beginPath(); c.arc(190, 50, 18, 0, 7); c.fill(); t.update(); return t;
  }
  function buildApt() {
    const I = INTS.apt; if (I.built) return; I.built = true;
    const M = {
      floor: pbr("apFloor", new BABYLON.Color3(1, 1, 1), 0.55), wall: pbr("apWall", new BABYLON.Color3(0.93, 0.91, 0.87), 0.9), accent: pbr("apAccent", new BABYLON.Color3(0.32, 0.42, 0.4), 0.9),
      ceil: pbr("apCeil", new BABYLON.Color3(0.97, 0.97, 0.96), 0.9), fabric: pbr("apFabric", new BABYLON.Color3(0.45, 0.47, 0.5), 1), cushion: pbr("apCush", new BABYLON.Color3(0.82, 0.6, 0.35), 1),
      wood: pbr("apWood", new BABYLON.Color3(0.45, 0.3, 0.18), 0.5), dark: pbr("apDark", new BABYLON.Color3(0.07, 0.07, 0.08), 0.3, 0.4), white: pbr("apWhite", new BABYLON.Color3(0.95, 0.95, 0.94), 0.35),
      steel: pbr("apSteel", new BABYLON.Color3(0.75, 0.76, 0.78), 0.25, 0.9), stone: pbr("apStone", new BABYLON.Color3(0.18, 0.19, 0.2), 0.25), rug: pbr("apRug", new BABYLON.Color3(0.62, 0.55, 0.48), 1),
      bed: pbr("apBed", new BABYLON.Color3(0.92, 0.92, 0.9), 0.9), blanket: pbr("apBlanket", new BABYLON.Color3(0.2, 0.3, 0.45), 1), green: pbr("apGreen", new BABYLON.Color3(0.18, 0.42, 0.2), 0.9),
      curtain: pbr("apCurtain", new BABYLON.Color3(0.85, 0.82, 0.74), 1), light: new BABYLON.StandardMaterial("apLight", scene), sky: new BABYLON.StandardMaterial("apSky", scene), tv: new BABYLON.StandardMaterial("apTv", scene),
      book: pbr("apBook", new BABYLON.Color3(1, 1, 1), 0.8), art: new BABYLON.StandardMaterial("apArt", scene)
    };
    M.floor.albedoTexture = plankTex("apFloorT", [150, 104, 66]); M.floor.albedoTexture.uScale = 3; M.floor.albedoTexture.vScale = 6;
    // real materials: oak parquet, marble worktop, plaster walls (photo textures, Poly Haven CC0)
    try { usePh(M.floor, "herringbone_parquet", 4, 3, 0.4, true); M.floor.environmentIntensity = 0.6; usePh(M.stone, "marble_01", 2, 0.4); M.stone.roughness = 0.12; usePh(M.wall, "beige_wall_001", 4, 1); M.wall.albedoColor = new BABYLON.Color3(1.08, 1.06, 1.03); } catch (e) { /* drawn fallback */ }
    M.rug.albedoTexture = noiseTex("apRugT", 128, [170, 150, 128], 25, function (ctx, s2) { ctx.strokeStyle = "rgba(90,60,40,0.5)"; ctx.lineWidth = 6; ctx.strokeRect(10, 10, s2 - 20, s2 - 20); ctx.strokeRect(24, 24, s2 - 48, s2 - 48); });
    M.light.emissiveColor = new BABYLON.Color3(1, 0.95, 0.85); M.light.disableLighting = true;
    const skyT = new BABYLON.DynamicTexture("apSkyT", { width: 256, height: 256 }, scene, true); (function () { const c = skyT.getContext(); const g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, "#7fb2e0"); g.addColorStop(0.7, "#cfe3f2"); g.addColorStop(1, "#9aa8a0"); c.fillStyle = g; c.fillRect(0, 0, 256, 256);
      c.fillStyle = "#8a96a6"; for (let k = 0; k < 9; k++) { const w = 20 + Math.random() * 25, h = 60 + Math.random() * 120; c.fillRect(k * 30, 256 - h, w, h); } c.fillStyle = "#ffffff"; for (let k = 0; k < 4; k++) { c.beginPath(); c.arc(40 + k * 60, 50 + (k % 2) * 20, 22, 0, 7); c.fill(); } skyT.update(); })();
    M.sky.emissiveTexture = skyT; M.sky.diffuseColor = BABYLON.Color3.Black(); M.sky.disableLighting = true;
    const tvT = paintingTex("apTvT", 1); M.tv.emissiveTexture = tvT; M.tv.disableLighting = true;
    M.art.diffuseTexture = paintingTex("apArtT", 0); M.art.emissiveColor = new BABYLON.Color3(0.3, 0.3, 0.3);
    const L = {}; Object.keys(M).forEach(function (k) { L[k] = []; });
    const b = function (k, w, h, d, x, y, z) { return hotelBox(I, w, h, d, x, y, z, L, k); };
    const hw = I.w / 2, hd = I.d / 2, H = I.h;
    b("floor", I.w, 0.2, I.d, 0, -0.1, 0); b("ceil", I.w, 0.15, I.d, 0, H, 0);
    b("wall", I.w, H, 0.2, 0, H / 2, -hd); b("wall", I.w, H, 0.2, 0, H / 2, hd); b("wall", 0.2, H, I.d, -hw, H / 2, 0); b("accent", 0.2, H, I.d, hw, H / 2, 0);
    b("wood", I.w, 0.1, 0.03, 0, 0.05, -hd + 0.11); b("wood", I.w, 0.1, 0.03, 0, 0.05, hd - 0.11);
    b("dark", 1.0, 2.15, 0.06, -hw + 2, 1.07, -hd + 0.12);                                       // front door
    // big window with a city view and curtains (living room, back wall)
    b("sky", 4.2, 1.8, 0.05, -4, 1.55, hd - 0.12); b("white", 4.4, 0.08, 0.12, -4, 2.47, hd - 0.15); b("white", 4.4, 0.08, 0.12, -4, 0.63, hd - 0.15); b("white", 0.06, 1.8, 0.1, -4, 1.55, hd - 0.15);
    b("curtain", 0.7, 2.5, 0.08, -6.5, 1.35, hd - 0.25); b("curtain", 0.7, 2.5, 0.08, -1.5, 1.35, hd - 0.25);
    // living room: L-sofa, cushions, coffee table, rug, TV wall, shelf with books, floor lamp, plant, painting
    b("rug", 4, 0.02, 3, -4, 0.02, 1);
    b("fabric", 3.2, 0.45, 0.95, -4, 0.23, 3.2); b("fabric", 3.2, 0.75, 0.25, -4, 0.55, 3.62); b("fabric", 0.95, 0.45, 2.2, -6.1, 0.23, 2.1); b("fabric", 0.25, 0.75, 2.2, -6.5, 0.55, 2.1);
    b("cushion", 0.5, 0.4, 0.15, -3, 0.65, 3.45); b("cushion", 0.5, 0.4, 0.15, -5, 0.65, 3.45);
    b("wood", 1.4, 0.06, 0.8, -4, 0.42, 1.1); b("wood", 0.06, 0.4, 0.06, -4.6, 0.2, 0.8); b("wood", 0.06, 0.4, 0.06, -3.4, 0.2, 0.8); b("wood", 0.06, 0.4, 0.06, -4.6, 0.2, 1.4); b("wood", 0.06, 0.4, 0.06, -3.4, 0.2, 1.4);
    b("wood", 2.6, 0.5, 0.45, -3.2, 0.25, -hd + 0.35); b("dark", 2.0, 1.15, 0.06, -3.2, 1.45, -hd + 0.16); b("tv", 1.92, 1.07, 0.02, -3.2, 1.45, -hd + 0.2);   // TV on the front wall, facing the sofa
    b("wood", 0.35, 2.2, 1.6, -hw + 0.3, 1.1, -0.3); for (let s3 = 0; s3 < 4; s3++) { b("wood", 0.36, 0.04, 1.6, -hw + 0.3, 0.3 + s3 * 0.55, -0.3); for (let k = 0; k < 7; k++) { const bk = b("book", 0.25, 0.3 + Math.random() * 0.12, 0.08, -hw + 0.32, 0.5 + s3 * 0.55, -0.95 + k * 0.17); bk.scaling.y = 1; } }
    b("steel", 0.04, 1.6, 0.04, -7.2, 0.8, 3.6); b("light", 0.4, 0.3, 0.4, -7.2, 1.7, 3.6);
    b("dark", 0.4, 0.45, 0.4, -1.6, 0.22, 3.6); b("green", 0.6, 0.8, 0.6, -1.6, 0.85, 3.6);
    b("art", 1.4, 0.9, 0.03, -hw + 0.12, 1.7, 2.4).rotation.y = Math.PI / 2;
    // kitchen (front right): counters with stone top, cabinets, sink, stove, fridge, upper cabinets, dining table
    b("white", 4.6, 0.88, 0.62, 4.6, 0.44, -hd + 0.42); b("stone", 4.7, 0.05, 0.66, 4.6, 0.9, -hd + 0.42);
    for (let k = 0; k < 6; k++) b("dark", 0.02, 0.7, 0.02, 2.55 + k * 0.78, 0.5, -hd + 0.74);
    b("steel", 0.6, 0.04, 0.4, 3.4, 0.93, -hd + 0.45); b("dark", 0.6, 0.02, 0.5, 5.4, 0.94, -hd + 0.45);
    b("white", 4.6, 0.7, 0.35, 4.6, 2.1, -hd + 0.28); b("steel", 0.85, 1.9, 0.7, 7.4, 0.95, -hd + 0.45); b("dark", 0.02, 0.5, 0.02, 7.05, 1.2, -hd + 0.82);
    b("wood", 1.6, 0.05, 0.9, 4.6, 0.75, -2.2); [[-0.7, -0.35], [0.7, -0.35], [-0.7, 0.35], [0.7, 0.35]].forEach(function (q) { b("wood", 0.05, 0.73, 0.05, 4.6 + q[0], 0.37, -2.2 + q[1]); });
    [[-0.5, -0.75], [0.5, -0.75], [-0.5, 0.75], [0.5, 0.75]].forEach(function (q) { b("dark", 0.42, 0.05, 0.42, 4.6 + q[0], 0.46, -2.2 + q[1]); b("dark", 0.42, 0.45, 0.04, 4.6 + q[0], 0.7, -2.2 + q[1] + Math.sign(q[1]) * 0.2); });
    b("light", 0.5, 0.12, 0.5, 4.6, 2.3, -2.2); b("dark", 0.01, 0.7, 0.01, 4.6, 2.7, -2.2);
    // bedroom (back right) behind a partition with a doorway: double bed, pillows, blanket, nightstands with lamps, wardrobe
    b("wall", 0.15, H, 4.4, 1.4, H / 2, 3.8); b("wall", 2.2, H, 0.15, 2.5, H / 2, 0.5); b("wall", 3.5, H, 0.15, 6.25, H / 2, 0.5);
    b("wood", 2.0, 0.35, 2.3, 5, 0.18, 4.6); b("bed", 1.9, 0.25, 2.1, 5, 0.47, 4.55); b("blanket", 1.95, 0.08, 1.4, 5, 0.62, 4.15); b("wood", 2.1, 1.1, 0.1, 5, 0.55, hd - 0.12);
    b("white", 0.7, 0.14, 0.4, 4.55, 0.65, 5.4); b("white", 0.7, 0.14, 0.4, 5.45, 0.65, 5.4);
    [3.55, 6.45].forEach(function (x) { b("wood", 0.5, 0.5, 0.45, x, 0.25, 5.5); b("light", 0.25, 0.3, 0.25, x, 0.7, 5.5); });
    b("wood", 0.6, 2.2, 2, hw - 0.4, 1.1, 2.2); b("dark", 0.02, 0.6, 0.02, hw - 0.71, 1.1, 2.1); b("dark", 0.02, 0.6, 0.02, hw - 0.71, 1.1, 2.3);
    b("art", 1.0, 0.7, 0.03, 5, 2.1, hd - 0.18);
    // ceiling lights
    [[-4, 1], [4.6, -2.2], [5, 3.5], [-1, -3]].forEach(function (q) { b("light", 0.9, 0.04, 0.9, q[0], H - 0.05, q[1]); });
    hotelMerge(L, M, new BABYLON.Vector3(I.x, I.y + 2.6, I.z), 25);
    (W.basements = W.basements || []).push({ x0: I.x - hw, x1: I.x + hw, z0: I.z - hd, z1: I.z + hd, y0: I.y, top: I.y });
    intCol(I, -4, 3.3, 3.3, 1.1); intCol(I, -6.2, 2.1, 1.1, 2.2); intCol(I, -3.2, -hd + 0.35, 2.6, 0.5); intCol(I, -hw + 0.3, -0.3, 0.4, 1.6);
    intCol(I, 4.6, -hd + 0.42, 4.7, 0.7); intCol(I, 7.4, -hd + 0.45, 0.85, 0.7); intCol(I, 4.6, -2.2, 1.6, 0.9);
    intCol(I, 1.4, 3.8, 0.2, 4.4); intCol(I, 2.5, 0.5, 2.2, 0.2); intCol(I, 6.25, 0.5, 3.5, 0.2); intCol(I, 5, 4.6, 2.0, 2.3); intCol(I, hw - 0.4, 2.2, 0.6, 2);
    bedSpots.push({ x: I.x + 5, z: I.z + 3.2, y: I.y + 0.5 });
  }
  function buildShop() {
    const I = INTS.shop; if (I.built) return; I.built = true;
    const M = {
      floor: pbr("spFloor", new BABYLON.Color3(1, 1, 1), 0.3), wall: pbr("spWall", new BABYLON.Color3(0.94, 0.94, 0.92), 0.8), ceil: pbr("spCeil", new BABYLON.Color3(0.95, 0.95, 0.95), 0.9),
      shelf: pbr("spShelf", new BABYLON.Color3(0.82, 0.83, 0.85), 0.4, 0.6), red: pbr("spRed", new BABYLON.Color3(0.78, 0.16, 0.12), 0.5), yellow: pbr("spYel", new BABYLON.Color3(0.95, 0.76, 0.15), 0.5),
      blue: pbr("spBlue", new BABYLON.Color3(0.12, 0.35, 0.72), 0.5), green: pbr("spGreen", new BABYLON.Color3(0.2, 0.6, 0.28), 0.5), orange: pbr("spOrange", new BABYLON.Color3(0.95, 0.5, 0.12), 0.5),
      white: pbr("spWhite", new BABYLON.Color3(0.96, 0.96, 0.96), 0.5), dark: pbr("spDark", new BABYLON.Color3(0.08, 0.08, 0.09), 0.4, 0.3), wood: pbr("spWood", new BABYLON.Color3(0.5, 0.34, 0.2), 0.6),
      fridge: new BABYLON.StandardMaterial("spFridge", scene), light: new BABYLON.StandardMaterial("spLight", scene), sign: new BABYLON.StandardMaterial("spSign", scene)
    };
    M.floor.albedoTexture = noiseTex("spFloorT", 256, [218, 216, 210], 6, function (ctx, s2) { ctx.fillStyle = "rgba(90,90,90,0.35)"; for (let k = 0; k <= 4; k++) { ctx.fillRect(k * s2 / 4, 0, 2, s2); ctx.fillRect(0, k * s2 / 4, s2, 2); } });
    M.floor.albedoTexture.uScale = M.floor.albedoTexture.vScale = 6;
    M.light.emissiveColor = new BABYLON.Color3(1, 1, 0.97); M.light.disableLighting = true;
    try { usePh(M.floor, "marble_01", 5, 4, 0.3); M.floor.roughness = 0.15; M.floor.environmentIntensity = 0.9; } catch (e) { /* drawn fallback */ }
    const fT = new BABYLON.DynamicTexture("spFridgeT", { width: 256, height: 256 }, scene, true); (function () { const c = fT.getContext(); c.fillStyle = "#cfe8f5"; c.fillRect(0, 0, 256, 256);
      for (let r = 0; r < 5; r++) { c.fillStyle = "#9aa"; c.fillRect(0, r * 51 + 48, 256, 3); for (let k = 0; k < 14; k++) { c.fillStyle = ["#d22", "#2a5", "#f90", "#14c", "#eee", "#a2d"][(r * 3 + k) % 6]; c.fillRect(6 + k * 18, r * 51 + 14, 12, 34); c.fillStyle = "#fff8"; c.fillRect(8 + k * 18, r * 51 + 18, 3, 22); } } fT.update(); })();
    M.fridge.emissiveTexture = fT; M.fridge.diffuseColor = BABYLON.Color3.Black();
    const sT = new BABYLON.DynamicTexture("spSignT", { width: 512, height: 96 }, scene, true); (function () { const c = sT.getContext(); c.fillStyle = "#c0392b"; c.fillRect(0, 0, 512, 96); c.fillStyle = "#fff"; c.font = "bold 58px Arial"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("WOLF MART", 256, 50); sT.update(); })();
    M.sign.emissiveTexture = sT; M.sign.disableLighting = true;
    const L = {}; Object.keys(M).forEach(function (k) { L[k] = []; });
    const b = function (k, w, h, d, x, y, z) { return hotelBox(I, w, h, d, x, y, z, L, k); };
    const hw = I.w / 2, hd = I.d / 2, H = I.h, cols = ["red", "yellow", "blue", "green", "orange", "white"];
    b("floor", I.w, 0.2, I.d, 0, -0.1, 0); b("ceil", I.w, 0.15, I.d, 0, H, 0);
    b("wall", I.w, H, 0.2, 0, H / 2, -hd); b("wall", I.w, H, 0.2, 0, H / 2, hd); b("wall", 0.2, H, I.d, -hw, H / 2, 0); b("wall", 0.2, H, I.d, hw, H / 2, 0);
    b("dark", 2.2, 2.4, 0.06, -hw + 2.5, 1.2, -hd + 0.12); b("sign", 4, 0.75, 0.04, 0, H - 0.6, hd - 0.13);
    // three double-sided shelf aisles full of products
    for (let a = 0; a < 3; a++) {
      const sx = -3 + a * 3.4;
      b("shelf", 0.9, 1.9, 6, sx, 0.95, 0.6);
      for (let lv = 0; lv < 4; lv++) {
        b("shelf", 1.1, 0.04, 6, sx, 0.15 + lv * 0.5, 0.6);
        [-1, 1].forEach(function (sd) { for (let k = 0; k < 12; k++) { const h2 = 0.18 + ((a * 7 + lv * 3 + k) % 4) * 0.06; b(cols[(a + lv * 2 + k) % cols.length], 0.25, h2, 0.42, sx + sd * 0.38, 0.17 + lv * 0.5 + h2 / 2, -2.1 + k * 0.45); } });
      }
      intCol(I, sx, 0.6, 1.1, 6);
    }
    // drinks fridges along the right wall, checkout counter with a register near the door
    for (let k = 0; k < 4; k++) { b("dark", 1.2, 2.2, 0.75, hw - 0.45, 1.1, -2.6 + k * 1.3); b("fridge", 0.04, 1.9, 1.05, hw - 0.84, 1.1, -2.6 + k * 1.3); }
    intCol(I, hw - 0.45, -0.65, 0.8, 5.2);
    b("wood", 3, 1, 0.8, -hw + 2.6, 0.5, -1.6); b("dark", 3.1, 0.06, 0.9, -hw + 2.6, 1.02, -1.6); b("dark", 0.45, 0.3, 0.4, -hw + 2, 1.2, -1.6); b("blue", 0.4, 0.25, 0.05, -hw + 2, 1.45, -1.75);
    intCol(I, -hw + 2.6, -1.6, 3, 0.8);
    for (let x = -6; x <= 6; x += 3) for (let z = -3; z <= 4; z += 3.5) b("light", 1.8, 0.04, 0.35, x, H - 0.05, z);
    hotelMerge(L, M, new BABYLON.Vector3(I.x, I.y + 3, I.z), 25);
    (W.basements = W.basements || []).push({ x0: I.x - hw, x1: I.x + hw, z0: I.z - hd, z1: I.z + hd, y0: I.y, top: I.y });
  }
  // walk-in bank hall: marble floor and columns, teller windows behind glass, queue posts, waiting sofas, the vault door
  function buildBank() {
    const I = INTS.bank; if (I.built) return; I.built = true;
    const M = {
      floor: pbr("bkFloor", new BABYLON.Color3(1, 1, 1), 0.08), wall: pbr("bkWall", new BABYLON.Color3(0.92, 0.9, 0.85), 0.7), ceil: pbr("bkCeil", new BABYLON.Color3(0.96, 0.96, 0.95), 0.9),
      wood: pbr("bkWood", new BABYLON.Color3(0.32, 0.2, 0.12), 0.35), gold: pbr("bkGold", new BABYLON.Color3(0.85, 0.68, 0.32), 0.25, 1), glass: pbr("bkGlass", new BABYLON.Color3(0.6, 0.72, 0.75), 0.03, 0.2),
      dark: pbr("bkDark", new BABYLON.Color3(0.06, 0.06, 0.07), 0.3, 0.3), steel: pbr("bkSteel", new BABYLON.Color3(0.7, 0.72, 0.74), 0.22, 1), leather: pbr("bkLeather", new BABYLON.Color3(0.18, 0.1, 0.07), 0.45),
      green: pbr("bkGreen", new BABYLON.Color3(0.16, 0.38, 0.18), 0.9), light: new BABYLON.StandardMaterial("bkLight", scene), sign: new BABYLON.StandardMaterial("bkSign", scene), red: pbr("bkRope", new BABYLON.Color3(0.55, 0.05, 0.08), 0.8)
    };
    try { usePh(M.floor, "marble_01", 5, 4); M.floor.roughness = 0.06; M.floor.environmentIntensity = 1.1; usePh(M.wall, "beige_wall_001", 5, 1.5); } catch (e) { /* */ }
    M.glass.alpha = 0.3; M.light.emissiveColor = new BABYLON.Color3(1, 0.96, 0.88); M.light.disableLighting = true;
    const sT = new BABYLON.DynamicTexture("bkSignT", { width: 1024, height: 128 }, scene, true); (function () { const c = sT.getContext(); c.fillStyle = "#0e2a1f"; c.fillRect(0, 0, 1024, 128); c.fillStyle = "#e8c66a"; c.font = "bold 66px serif"; c.textAlign = "center"; c.fillText("WOLF NATIONAL BANK", 512, 88); sT.update(); })();
    M.sign.emissiveTexture = sT; M.sign.disableLighting = true;
    const L = {}; Object.keys(M).forEach(function (k) { L[k] = []; });
    const b = function (k, w, h, d, x, y, z) { return hotelBox(I, w, h, d, x, y, z, L, k); };
    const hw = I.w / 2, hd = I.d / 2, H = I.h;
    b("floor", I.w, 0.2, I.d, 0, -0.1, 0); b("ceil", I.w, 0.2, I.d, 0, H, 0);
    b("wall", I.w, H, 0.2, 0, H / 2, -hd); b("wall", I.w, H, 0.2, 0, H / 2, hd); b("wall", 0.2, H, I.d, -hw, H / 2, 0); b("wall", 0.2, H, I.d, hw, H / 2, 0);
    b("wood", I.w, 0.9, 0.05, 0, 0.45, -hd + 0.13); b("wood", I.w, 0.9, 0.05, 0, 0.45, hd - 0.13);                      // wood panelling
    b("glass", 2.4, 2.6, 0.05, -hw + 2.5, 1.3, -hd + 0.12); b("gold", 2.6, 0.1, 0.12, -hw + 2.5, 2.65, -hd + 0.14);       // glass entrance
    // marble columns with gold caps
    [-6, -2, 2, 6].forEach(function (x) { [-2.5].forEach(function (z) { b("wall", 0.7, H, 0.7, x, H / 2, z); b("gold", 0.85, 0.15, 0.85, x, H - 0.3, z); b("gold", 0.85, 0.15, 0.85, x, 0.08, z); }); });
    // teller counter along the back: wood front, stone top, glass screens, six windows with brass number plates
    b("wood", I.w - 3, 1.15, 0.8, 0, 0.58, hd - 3.2); b("dark", I.w - 2.8, 0.06, 0.95, 0, 1.18, hd - 3.2);
    for (let k = 0; k < 6; k++) { const x = -7 + k * 2.8; b("glass", 2.5, 1.2, 0.03, x, 1.82, hd - 3.45); b("gold", 0.05, 1.25, 0.06, x + 1.27, 1.82, hd - 3.45); b("gold", 0.4, 0.14, 0.03, x, 2.52, hd - 3.48); b("dark", 0.5, 0.35, 0.05, x, 1.42, hd - 2.95); b("leather", 0.5, 0.5, 0.5, x, 0.5, hd - 2.2); }
    b("gold", I.w - 2.8, 0.06, 0.06, 0, 2.46, hd - 3.45);
    b("sign", 7, 0.85, 0.05, 0, 3.7, hd - 0.14);
    // vault door in the back-right corner (big round steel door with a wheel)
    const vd = b("steel", 2.4, 2.4, 0.4, hw - 2.2, 1.35, hd - 0.35); vd.scaling.set(1, 1, 1);
    b("dark", 2.8, 2.8, 0.2, hw - 2.2, 1.35, hd - 0.15); b("gold", 0.9, 0.12, 0.12, hw - 2.2, 1.35, hd - 0.6); b("gold", 0.12, 0.9, 0.12, hw - 2.2, 1.35, hd - 0.6);
    // queue posts with red ropes, waiting area with leather sofas, plants, a desk for loans
    for (let k = 0; k < 5; k++) { b("gold", 0.08, 0.95, 0.08, -4 + k * 2, 0.48, 1.2); b("gold", 0.3, 0.04, 0.3, -4 + k * 2, 0.02, 1.2); if (k < 4) b("red", 1.9, 0.06, 0.06, -3 + k * 2, 0.85, 1.2); }
    [-1, 1].forEach(function (sd) { const x = sd * (hw - 2.2); b("leather", 2.4, 0.45, 0.9, x, 0.25, -hd + 3); b("leather", 2.4, 0.6, 0.25, x, 0.7, -hd + 2.55); b("leather", 0.25, 0.55, 0.9, x - 1.2, 0.45, -hd + 3); b("leather", 0.25, 0.55, 0.9, x + 1.2, 0.45, -hd + 3); b("dark", 0.5, 0.5, 0.5, x + sd * -1.8, 0.25, -hd + 1.2); b("green", 0.7, 1.1, 0.7, x + sd * -1.8, 1.05, -hd + 1.2); });
    b("wood", 1.8, 0.75, 0.9, -hw + 2.2, 0.38, 2); b("leather", 0.55, 0.9, 0.55, -hw + 2.2, 0.45, 2.9); b("dark", 0.5, 0.35, 0.04, -hw + 2.2, 0.95, 1.8);
    // chandeliers and light coves
    [-5, 0, 5].forEach(function (x) { b("gold", 0.08, 1, 0.08, x, H - 0.5, 0); b("light", 1.2, 0.25, 1.2, x, H - 1.1, 0); b("gold", 1.4, 0.06, 1.4, x, H - 0.95, 0); });
    b("light", I.w - 1, 0.05, 0.3, 0, H - 0.06, -hd + 0.4); b("light", I.w - 1, 0.05, 0.3, 0, H - 0.06, hd - 0.4);
    hotelMerge(L, M, new BABYLON.Vector3(I.x, I.y + 3.6, I.z), 30);
    (W.basements = W.basements || []).push({ x0: I.x - hw, x1: I.x + hw, z0: I.z - hd, z1: I.z + hd, y0: I.y, top: I.y });
    intCol(I, 0, hd - 3.2, I.w - 3, 0.8); [-6, -2, 2, 6].forEach(function (x) { intCol(I, x, -2.5, 0.7, 0.7); });
    [-1, 1].forEach(function (sd) { intCol(I, sd * (hw - 2.2), -hd + 2.9, 2.6, 1.1); }); intCol(I, -hw + 2.2, 2, 1.8, 0.9); intCol(I, 0, 1.2, 9, 0.2);
  }
  // small gun store: brick walls, pegboard racks with the real guns on show, glass display counter, target posters
  function buildGunStore() {
    const I = INTS.gunstore; if (I.built) return; I.built = true;
    const M = { floor: pbr("gsFloor2", new BABYLON.Color3(0.42, 0.4, 0.38), 0.55), wall: pbr("gsWall2", new BABYLON.Color3(0.55, 0.32, 0.24), 0.85), ceil: pbr("gsCeil2", new BABYLON.Color3(0.2, 0.2, 0.21), 0.9),
      peg: pbr("gsPeg", new BABYLON.Color3(0.62, 0.5, 0.36), 0.8), dark: pbr("gsDark2", new BABYLON.Color3(0.07, 0.07, 0.08), 0.35, 0.4), glass: pbr("gsGlass2", new BABYLON.Color3(0.6, 0.7, 0.72), 0.03, 0.2),
      steel: pbr("gsSteel2", new BABYLON.Color3(0.6, 0.62, 0.64), 0.3, 1), light: new BABYLON.StandardMaterial("gsLight2", scene), sign: new BABYLON.StandardMaterial("gsSign2", scene), poster: new BABYLON.StandardMaterial("gsPoster", scene), red: pbr("gsRed2", new BABYLON.Color3(0.5, 0.06, 0.05), 0.6) };
    try { usePh(M.wall, "brick_wall_02", 4, 1.2, 0.6); usePh(M.floor, "concrete_floor_02", 4, 3); } catch (e) { /* */ }
    M.glass.alpha = 0.28; M.light.emissiveColor = new BABYLON.Color3(1, 0.97, 0.9); M.light.disableLighting = true;
    const sT = new BABYLON.DynamicTexture("gsSignT2", { width: 1024, height: 128 }, scene, true); (function () { const c = sT.getContext(); c.fillStyle = "#151515"; c.fillRect(0, 0, 1024, 128); c.fillStyle = "#e33a2c"; c.font = "bold 70px Arial"; c.textAlign = "center"; c.fillText("CORNER GUN STORE", 512, 90); sT.update(); })();
    M.sign.emissiveTexture = sT; M.sign.disableLighting = true;
    const pT = new BABYLON.DynamicTexture("gsPosterT", { width: 256, height: 256 }, scene, true); (function () { const c = pT.getContext(); c.fillStyle = "#f2efe6"; c.fillRect(0, 0, 256, 256); [110, 85, 60, 35, 12].forEach(function (r, i) { c.fillStyle = i % 2 ? "#f2efe6" : "#202020"; c.beginPath(); c.arc(128, 128, r, 0, 7); c.fill(); }); c.fillStyle = "#c22"; c.beginPath(); c.arc(140, 118, 6, 0, 7); c.fill(); c.beginPath(); c.arc(120, 140, 6, 0, 7); c.fill(); pT.update(); })();
    M.poster.diffuseTexture = pT; M.poster.emissiveColor = new BABYLON.Color3(0.35, 0.35, 0.35);
    const L = {}; Object.keys(M).forEach(function (k) { L[k] = []; });
    const b = function (k, w, h, d, x, y, z) { return hotelBox(I, w, h, d, x, y, z, L, k); };
    const hw = I.w / 2, hd = I.d / 2, H = I.h;
    b("floor", I.w, 0.2, I.d, 0, -0.1, 0); b("ceil", I.w, 0.2, I.d, 0, H, 0);
    b("wall", I.w, H, 0.2, 0, H / 2, -hd); b("wall", I.w, H, 0.2, 0, H / 2, hd); b("wall", 0.2, H, I.d, -hw, H / 2, 0); b("wall", 0.2, H, I.d, hw, H / 2, 0);
    b("peg", I.w - 2, 2.2, 0.06, 0, 1.75, hd - 0.14); b("peg", 0.06, 2.2, I.d - 3, hw - 0.14, 1.75, 0.5);        // pegboards
    b("dark", I.w - 4, 0.95, 0.7, 0, 0.48, hd - 2.6); b("glass", I.w - 4, 0.3, 0.7, 0, 1.1, hd - 2.6); b("steel", I.w - 4, 0.04, 0.72, 0, 1.27, hd - 2.6);   // glass counter
    b("dark", 0.6, 0.4, 0.4, -2, 1.47, hd - 2.6);                                                                          // till
    b("sign", 6, 0.75, 0.05, 0, 3.15, hd - 0.17);
    [-4.5, -1.5, 1.5, 4.5].forEach(function (x) { b("light", 2, 0.06, 0.4, x, H - 0.06, 0); });
    b("poster", 0.05, 1, 1, -hw + 0.14, 1.9, 1); b("poster", 0.05, 1, 1, -hw + 0.14, 1.9, -1.4);
    b("red", 2, 0.02, 1.2, -hw + 2.2, 0.01, -hd + 1.6);                                                                   // door mat
    for (let k = 0; k < 3; k++) b("dark", 1.2, 0.9, 0.5, -hw + 1.2 + k * 1.4, 0.45, -hd + 0.5);                          // ammo boxes
    hotelMerge(L, M, new BABYLON.Vector3(I.x, I.y + 3, I.z), 20);
    (W.basements = W.basements || []).push({ x0: I.x - hw, x1: I.x + hw, z0: I.z - hd, z1: I.z + hd, y0: I.y, top: I.y });
    intCol(I, 0, hd - 2.6, I.w - 4, 0.7);
    // the real gun models hang on the pegboard
    // the wall is full: three rows of long guns, a row of SMGs and pistols, pistols under the glass, ammo on the side shelves
    const show = [];
    ["rifle.glb", "shotgun.glb", "marksman.glb", "rifle.glb", "shotgun.glb"].forEach(function (f, k) { show.push([f, -4.6 + k * 2.3, 2.62, 0]); });
    ["marksman.glb", "rifle.glb", "shotgun.glb", "rifle.glb", "marksman.glb"].forEach(function (f, k) { show.push([f, -4.6 + k * 2.3, 2.05, 0]); });
    for (let k = 0; k < 8; k++) show.push([k % 2 ? "pistol.glb" : "smg.glb", -5.2 + k * 1.45, 1.42, 0]);
    for (let k = 0; k < 6; k++) show.push(["pistol.glb", -4 + k * 1.6, 0.98, 1]);                     // inside the glass counter, lying down
    const cont = {};
    function gunInst(f) { return cont[f] || (cont[f] = BABYLON.SceneLoader.LoadAssetContainerAsync("models/guns/", f, scene)); }
    show.forEach(function (g) {
      gunInst(g[0]).then(function (c) {
        const r = c.instantiateModelsToScene(function (n) { return n; }, false);
        const hold = new BABYLON.TransformNode("gunShow", scene);
        if (g[3]) { hold.position.set(I.x + g[1], I.y + g[2], I.z + hd - 2.6); hold.rotation.set(0, Math.PI / 2, Math.PI / 2); }
        else { hold.position.set(I.x + g[1], I.y + g[2], I.z + hd - 0.24); hold.rotation.y = Math.PI / 2; }
        r.rootNodes.forEach(function (n) { n.parent = hold; n.getChildMeshes && n.getChildMeshes().forEach(function (m) { m.isPickable = false; }); });
      }).catch(function () { /* */ });
    });
    // side shelves with ammo boxes in many colours
    const SL = {}; ["shelf", "a0", "a1", "a2", "a3"].forEach(function (k) { SL[k] = []; });
    const SM = { shelf: pbr("gsShelf", new BABYLON.Color3(0.25, 0.25, 0.27), 0.5, 0.6), a0: pbr("gsAm0", new BABYLON.Color3(0.55, 0.12, 0.08), 0.6), a1: pbr("gsAm1", new BABYLON.Color3(0.12, 0.3, 0.14), 0.6), a2: pbr("gsAm2", new BABYLON.Color3(0.75, 0.6, 0.15), 0.5), a3: pbr("gsAm3", new BABYLON.Color3(0.1, 0.18, 0.4), 0.6) };
    const sb = function (k, w, h, d, x, y, z) { return hotelBox(I, w, h, d, x, y, z, SL, k); };
    for (let lv = 0; lv < 4; lv++) {
      sb("shelf", 0.5, 0.05, I.d - 4, -hw + 0.4, 0.4 + lv * 0.55, 0.8); sb("shelf", 0.5, 0.05, I.d - 5, hw - 0.4, 0.4 + lv * 0.55, -0.6);
      for (let k = 0; k < 10; k++) { sb("a" + ((k + lv) % 4), 0.3, 0.22, 0.4, -hw + 0.4, 0.54 + lv * 0.55, -2.6 + k * 0.62); if (k < 8) sb("a" + ((k + lv + 2) % 4), 0.3, 0.22, 0.4, hw - 0.4, 0.54 + lv * 0.55, -3.4 + k * 0.62); }
    }
    hotelMerge(SL, SM, null, 0);
    intCol(I, -hw + 0.4, 0.8, 0.6, I.d - 4); intCol(I, hw - 0.4, -0.6, 0.6, I.d - 5);
    // the shop keeper stands behind the counter (idle animation), like the gun shop man in GTA
    BABYLON.SceneLoader.ImportMeshAsync("", "models/people/mx/", "boy1.glb", scene).then(function (res) {
      res.animationGroups.forEach(function (ag) { ag.dispose(); });
      const top = res.meshes[0], fit = new BABYLON.TransformNode("clerk", scene); top.parent = fit;
      fit.computeWorldMatrix(true); const bb = top.getHierarchyBoundingVectors(true), k = 1.8 / Math.max(0.1, bb.max.y - bb.min.y);
      fit.scaling.setAll(k); fit.position.set(I.x + 1.5, I.y - bb.min.y * k, I.z + hd - 1.4); fit.rotation.y = Math.PI;
      res.meshes.forEach(function (m) { m.isPickable = false; const mt = m.material; if (mt && mt.getClassName && mt.getClassName() === "PBRMaterial") { mt.metallic = 0; if (mt.roughness < 0.45) mt.roughness = 0.7; } });
      // a dark cap and a different shirt colour so he does not look like the player Aarav
      res.meshes.forEach(function (m) { if (/Tops/.test(m.name) && m.material) { m.material = m.material.clone("clerkTop"); m.material.albedoColor = new BABYLON.Color3(0.25, 0.32, 0.2); } });
      const byName = {}; res.transformNodes.forEach(function (n) { byName[n.name.replace(/^mixamorig\d*:/, "")] = n; });
      BABYLON.SceneLoader.LoadAssetContainerAsync("models/anims/", "Idle.glb", scene).then(function (c) {
        const src = c.animationGroups[0]; if (!src) return;
        const g = new BABYLON.AnimationGroup("clerkIdle", scene);
        src.targetedAnimations.forEach(function (ta) { if (ta.animation.targetProperty !== "rotationQuaternion") return; const b = byName[String(ta.target.name).replace(/^mixamorig\d*:/, "")]; if (b) g.addTargetedAnimation(ta.animation, b); });
        g.normalize(src.from, src.to); g.start(true, 0.8);
      }).catch(function () { /* */ });
      INTS.gunstore.clerk = fit;
    }).catch(function (e) { console.warn("clerk", e); });
  }
  // office tower lobby: marble floor, reception desk, lifts, sofas, plants, glass meeting room, big screen
  function buildOffice() {
    const I = INTS.office; if (I.built) return; I.built = true;
    const M = { floor: pbr("ofFloor", new BABYLON.Color3(1, 1, 1), 0.08), wall: pbr("ofWall", new BABYLON.Color3(0.9, 0.9, 0.88), 0.7), ceil: pbr("ofCeil", new BABYLON.Color3(0.95, 0.95, 0.95), 0.9),
      wood: pbr("ofWood", new BABYLON.Color3(0.42, 0.28, 0.16), 0.4), steel: pbr("ofSteel", new BABYLON.Color3(0.72, 0.74, 0.76), 0.18, 1), glass: pbr("ofGlass", new BABYLON.Color3(0.6, 0.72, 0.76), 0.03, 0.2),
      dark: pbr("ofDark", new BABYLON.Color3(0.05, 0.05, 0.06), 0.3, 0.3), sofa: pbr("ofSofa", new BABYLON.Color3(0.16, 0.2, 0.26), 0.8), green: pbr("ofGreen", new BABYLON.Color3(0.15, 0.36, 0.16), 0.9),
      light: new BABYLON.StandardMaterial("ofLight", scene), sign: new BABYLON.StandardMaterial("ofSign", scene), screen: new BABYLON.StandardMaterial("ofScreen", scene) };
    try { usePh(M.floor, "marble_01", 6, 4); M.floor.roughness = 0.06; usePh(M.wall, "beige_wall_001", 6, 1.5); usePh(M.wood, "herringbone_parquet", 2, 1); } catch (e) { /* */ }
    M.glass.alpha = 0.25; M.light.emissiveColor = new BABYLON.Color3(1, 0.97, 0.92); M.light.disableLighting = true;
    const sT = new BABYLON.DynamicTexture("ofSignT", { width: 1024, height: 160 }, scene, true); (function () { const c = sT.getContext(); c.fillStyle = "#1b1f24"; c.fillRect(0, 0, 1024, 160); c.fillStyle = "#e7e9ec"; c.font = "bold 76px Arial"; c.textAlign = "center"; c.fillText("WOLF TOWER", 512, 105); sT.update(); })();
    M.sign.emissiveTexture = sT; M.sign.disableLighting = true;
    const scT = new BABYLON.DynamicTexture("ofScreenT", { width: 512, height: 288 }, scene, true); (function () { const c = scT.getContext(); const g = c.createLinearGradient(0, 0, 512, 288); g.addColorStop(0, "#0b3d62"); g.addColorStop(1, "#1d7a8c"); c.fillStyle = g; c.fillRect(0, 0, 512, 288); c.fillStyle = "#fff"; c.font = "bold 40px Arial"; c.fillText("WELCOME", 40, 90); c.font = "26px Arial"; c.fillText("Wolf City Business Centre", 40, 140); c.fillStyle = "#7fe3ff"; for (let k = 0; k < 8; k++) c.fillRect(40 + k * 52, 250 - (30 + (k * 37) % 70), 34, 30 + (k * 37) % 70); scT.update(); })();
    M.screen.emissiveTexture = scT; M.screen.disableLighting = true;
    const L = {}; Object.keys(M).forEach(function (k) { L[k] = []; });
    const b = function (k, w, h, d, x, y, z) { return hotelBox(I, w, h, d, x, y, z, L, k); };
    const hw = I.w / 2, hd = I.d / 2, H = I.h;
    b("floor", I.w, 0.2, I.d, 0, -0.1, 0); b("ceil", I.w, 0.2, I.d, 0, H, 0);
    b("wall", I.w, H, 0.2, 0, H / 2, hd); b("wall", 0.2, H, I.d, -hw, H / 2, 0); b("wall", 0.2, H, I.d, hw, H / 2, 0);
    b("glass", I.w, H, 0.06, 0, H / 2, -hd); for (let x = -hw; x <= hw; x += 3.25) b("steel", 0.1, H, 0.12, x, H / 2, -hd);   // glass front with steel mullions
    // reception desk with the name behind it
    b("wood", 6, 1.1, 1, 0, 0.55, hd - 4); b("steel", 6.1, 0.05, 1.05, 0, 1.12, hd - 4); b("dark", 0.55, 0.38, 0.04, -1.2, 1.35, hd - 4.2); b("dark", 0.55, 0.38, 0.04, 1.2, 1.35, hd - 4.2);
    b("wood", 10, 3.2, 0.1, 0, 1.8, hd - 0.16); b("sign", 6, 0.95, 0.05, 0, 2.6, hd - 0.23);
    // four lifts on the right wall
    for (let k = 0; k < 4; k++) { const z = -hd + 4 + k * 3; b("steel", 0.06, 2.5, 1.6, hw - 0.14, 1.25, z); b("dark", 0.05, 0.25, 0.6, hw - 0.14, 2.75, z); b("light", 0.04, 0.12, 0.12, hw - 0.17, 1.2, z + 1.05); }
    // waiting area: sofas, low tables, big plants; glass meeting room on the left with a table and the screen
    [-1, 1].forEach(function (sd) { const z = -2 + sd * 3.2; b("sofa", 3, 0.45, 0.9, 3, 0.25, z); b("sofa", 3, 0.6, 0.22, 3, 0.7, z + sd * 0.4); b("dark", 1.4, 0.4, 0.7, 3, 0.2, z - sd * 1.3); });
    [[-hw + 1, -hd + 1], [hw - 1.2, -hd + 1], [-1.5, hd - 4], [1.5 + 3, hd - 4]].forEach(function (q) { b("dark", 0.7, 0.6, 0.7, q[0], 0.3, q[1]); b("green", 0.9, 1.5, 0.9, q[0], 1.35, q[1]); });
    b("glass", 0.06, H - 0.6, 8, -hw + 7, (H - 0.6) / 2, -0.5); b("glass", 7, H - 0.6, 0.06, -hw + 3.5, (H - 0.6) / 2, 3.5);
    b("wood", 3.6, 0.08, 1.6, -hw + 3.5, 0.78, 0); b("steel", 0.1, 0.75, 0.1, -hw + 3.5, 0.38, 0);
    for (let k = 0; k < 3; k++) { b("sofa", 0.5, 0.5, 0.5, -hw + 2.2 + k * 1.3, 0.25, -1.2); b("sofa", 0.5, 0.5, 0.5, -hw + 2.2 + k * 1.3, 0.25, 1.2); }
    b("screen", 0.05, 1.5, 2.6, -hw + 0.14, 1.9, 0);
    for (let x = -9; x <= 9; x += 4.5) for (let z = -6; z <= 6; z += 6) b("light", 2.4, 0.06, 0.6, x, H - 0.06, z);
    hotelMerge(L, M, new BABYLON.Vector3(I.x, I.y + 4, I.z), 30);
    (W.basements = W.basements || []).push({ x0: I.x - hw, x1: I.x + hw, z0: I.z - hd, z1: I.z + hd, y0: I.y, top: I.y });
    intCol(I, 0, hd - 4, 6, 1); intCol(I, -hw + 7, -0.5, 0.2, 8); intCol(I, -hw + 3.5, 3.5, 7, 0.2);
  }
  function inInt() { for (const k in INTS) { const I = INTS[k]; if (I.built && Math.abs(pl.x - I.x) < I.w / 2 + 1 && Math.abs(pl.z - I.z) < I.d / 2 + 1 && Math.abs(pl.y - I.y) < 4) return I; } return null; }
  // any other building you stand right next to (not towers, hotel, police, bank or houses: they have their own)
  const intNear = [];
  function intKindFor(c) {
    const m = c.model || "";
    if (m === "gunshop2") return "gunstore";
    if (/^office_|^apt_hirise/.test(m)) return "office";
    if (/^apt_|^house_/.test(m)) return "apt";
    if (m === "shop_brick") return "shop";
    return Math.max(c.hw, c.hd) < 11 ? "shop" : "apt";
  }
  function nearBuildingDoor() {
    if (pl.y > W.groundH(pl.x, pl.z) + 3) return null;
    W.nearColliders(pl.x, pl.z, intNear);
    let best = null;
    for (let i = 0; i < intNear.length; i++) {
      const c = intNear[i];
      if (c.kind !== "building" || c.hw === undefined || Math.min(c.hw, c.hd) < 3.5 || Math.max(c.hw, c.hd) > 70 || (c.bot !== undefined && !c.enter)) continue;
      const m = Math.max(Math.abs(pl.x - c.x) - c.hw, Math.abs(pl.z - c.z) - c.hd);
      if (m < 2.5 && m > -0.5) { best = c; break; }
    }
    return best;
  }
  // ---------- automatic glass doors: walk up to a shop, office or tower front and the doors slide open for you ----------
  const AD = { door: null, t: 0, last: { x: 0, z: 0 }, push: 0, cool: 0 };
  const adGlass = (function () { const m = new BABYLON.PBRMaterial("autoDoorGlass", scene); m.albedoColor = new BABYLON.Color3(0.55, 0.68, 0.72); m.alpha = 0.35; m.metallic = 0.2; m.roughness = 0.05; m.environmentIntensity = 1.3; return m; })();
  const adFrame = (function () { const m = new BABYLON.PBRMaterial("autoDoorFrame", scene); m.albedoColor = new BABYLON.Color3(0.22, 0.23, 0.25); m.metallic = 0.9; m.roughness = 0.3; return m; })();
  function buildAutoDoor(p, nx, nz) {
    const root = new BABYLON.TransformNode("autoDoor", scene); root.position.copyFrom(p); root.rotation.y = Math.atan2(nx, nz);
    const mk = function (w, h, d, x, y, z, m) { const b = BABYLON.MeshBuilder.CreateBox("ad", { width: w, height: h, depth: d }, scene); b.position.set(x, y, z); b.material = m; b.parent = root; b.isPickable = false; return b; };
    mk(2.5, 0.18, 0.2, 0, 2.5, 0, adFrame); mk(0.1, 2.6, 0.2, -1.22, 1.3, 0, adFrame); mk(0.1, 2.6, 0.2, 1.22, 1.3, 0, adFrame);
    const sensor = mk(0.3, 0.06, 0.08, 0, 2.62, 0.12, adFrame); const sm = new BABYLON.StandardMaterial("adSensor", scene); sm.emissiveColor = new BABYLON.Color3(0.1, 1, 0.3); sm.disableLighting = true; sensor.material = sm;
    const L = mk(1.18, 2.38, 0.04, -0.6, 1.2, 0, adGlass), R = mk(1.18, 2.38, 0.04, 0.6, 1.2, 0, adGlass);
    [L, R].forEach(function (g) { mk(1.18, 0.06, 0.06, 0, -1.16, 0, adFrame).parent = g; mk(0.05, 2.38, 0.06, g === L ? 0.57 : -0.57, 0, 0, adFrame).parent = g; });
    return { root: root, L: L, R: R };
  }
  function doorChime() {
    if (!audio) return;
    try { const ctx = audio.ctx, t0 = ctx.currentTime;
      const src = ctx.createBufferSource(); src.buffer = audio.nb; const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 500; const g = ctx.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.18, t0 + 0.1); g.gain.linearRampToValueAtTime(0, t0 + 0.6); src.connect(f); f.connect(g); g.connect(audio.master || ctx.destination); src.start(t0); src.stop(t0 + 0.65);   // the motor hum
    } catch (e) { /* */ }
  }
  function autoDoorTick(dt) {
    AD.cool = Math.max(0, AD.cool - dt);
    if (AD.door) {
      AD.t += dt; const k = Math.min(1, AD.t / 0.55), e = k * k * (3 - 2 * k);
      AD.door.L.position.x = -0.6 - e * 1.15; AD.door.R.position.x = 0.6 + e * 1.15;
      if (AD.t > 0.75 && !AD.go) { AD.go = true; try { AD.enter(); } catch (er) { /* */ } }
      if (AD.t > 2.6) { AD.door.root.dispose(); AD.door = null; AD.go = false; AD.cool = 3; }
      return;
    }
    const sp = Math.hypot(pl.x - AD.last.x, pl.z - AD.last.z) / Math.max(dt, 0.001); AD.last.x = pl.x; AD.last.z = pl.z;
    if (mode !== "foot" || seq || inMenu || AD.cool > 0 || hotelWhere() || inInt() || inPolice() || inMall() || jail || sp < 0.6) { AD.push = 0; return; }
    let rect = null, enter = null;
    const tw = nearTowerDoor();
    if (tw) { rect = { x: tw.x, z: tw.z, hw: tw.w / 2, hd: tw.d / 2, y: (tw.y || 0) }; enter = function () { hotelFrom = { x: pl.x, z: pl.z }; curB = tw; useTowerRoof(tw); hotelGo("lobby"); }; }
    else { const c = nearBuildingDoor(); if (c) { rect = { x: c.x, z: c.z, hw: c.hw, hd: c.hd }; enter = function () { intFrom = { x: pl.x, z: pl.z }; intGo(intKindFor(c)); }; } }
    if (!rect) { AD.push = 0; return; }
    // nearest wall face and how far the player is from it
    const dx = pl.x - rect.x, dz = pl.z - rect.z, ox = Math.abs(dx) - rect.hw, oz = Math.abs(dz) - rect.hd;
    let nx = 0, nz = 0, px, pz;
    if (ox > oz) { nx = Math.sign(dx); px = rect.x + nx * rect.hw; pz = Math.max(rect.z - rect.hd + 1.3, Math.min(rect.z + rect.hd - 1.3, pl.z)); }
    else { nz = Math.sign(dz); pz = rect.z + nz * rect.hd; px = Math.max(rect.x - rect.hw + 1.3, Math.min(rect.x + rect.hw - 1.3, pl.x)); }
    const dist = Math.max(ox, oz), fwd = Math.sin(pl.heading) * -nx + Math.cos(pl.heading) * -nz;
    if (dist < 1.6 && fwd > 0.6) AD.push += dt; else AD.push = 0;
    if (AD.push > 0.25) {
      AD.push = 0; AD.t = 0; AD.go = false; AD.enter = enter;
      AD.door = buildAutoDoor(new BABYLON.Vector3(px + nx * 0.05, W.groundH(px + nx * 0.6, pz + nz * 0.6, pl.y), pz + nz * 0.05), nx, nz);
      doorChime(); heroAnim("Walk", 0.8);
    }
  }
  // signs: text is never seen mirrored from behind; the back of a one-sided sign gets a plain dark panel instead
  setTimeout(function fixSigns() {
    try {
      const backM = pbr("signBack", new BABYLON.Color3(0.12, 0.12, 0.13), 0.6, 0.4); let n = 0;
      scene.meshes.slice().forEach(function (m) {
        if (!m || m._signFixed || m.rotationQuaternion || !/sign|board/i.test(m.name) || !m.getTotalVertices || m.getTotalVertices() !== 4 || !m.material) return;
        const mt = m.material, tex = mt.diffuseTexture || mt.emissiveTexture || mt.albedoTexture; if (!tex) return;
        m._signFixed = true;
        if (mt.backFaceCulling === false && !mt._sharedTwoSided) { mt.backFaceCulling = true; }
        const b = m.clone(m.name + "_back"); b.material = backM; b._signFixed = true; b.rotation.y += Math.PI; if (b.rotationQuaternion) b.rotationQuaternion = null;
        b.isPickable = false; n++;
      });
      window.__signsFixed = n;
    } catch (e) { /* */ }
  }, 12000);
  scene.onBeforeRenderObservable.add(function () { try { autoDoorTick(Math.min(0.1, engine.getDeltaTime() / 1000)); } catch (e) { /* */ } });
  // going through a door: no black screen, just a quick soft flash of light (like stepping from the street into a lit room)
  function doorFade(on) { const f = document.getElementById("fade"); if (on) { f.classList.add("door"); f.textContent = ""; f.style.opacity = 0.9; } else { f.style.opacity = 0; setTimeout(function () { if (f.style.opacity === "0") f.classList.remove("door"); }, 400); } return f; }
  function intGo(kind) {
    const fade = doorFade(true);
    setTimeout(function () {
      if (kind) { const I = INTS[kind]; if (kind === "apt") buildApt(); else if (kind === "bank") buildBank(); else if (kind === "gunstore") buildGunStore(); else if (kind === "office") buildOffice(); else buildShop(); pl.x = I.x - I.w / 2 + 2; pl.z = I.z - I.d / 2 + 1.2; pl.y = I.y; pl.heading = footYaw = 0; }
      else { const q = intFrom; pl.x = q.x; pl.z = q.z; pl.y = W.groundH(q.x, q.z); }
      pl.vy = 0; camYaw = 0; person.position.set(pl.x, pl.y, pl.z); lastStream = -10;
      setTimeout(function () { doorFade(false); }, 120);
    }, 150);
  }
  function intClamp(I) { pl.x = Math.max(I.x - I.w / 2 + 0.4, Math.min(I.x + I.w / 2 - 0.4, pl.x)); pl.z = Math.max(I.z - I.d / 2 + 0.4, Math.min(I.z + I.d / 2 - 0.4, pl.z)); pl.y = I.y; person.position.set(pl.x, pl.y, pl.z); }
  // every tall building works like the hotel: ground-floor lobby, a middle floor and its real roof (shared interior sets)
  let curB = null;                    // the building we went into (null = the hotel)
  const towerRoofB = { x0: 0, x1: 0, z0: 0, z1: 0, y0: -999, top: -999 };
  let towerRoof = null;
  function roofOf() { return curB ? towerRoof : hotelRoof; }
  function useTowerRoof(t) {
    const hw = t.rw / 2, hd = t.rd / 2;
    Object.assign(towerRoofB, { x0: t.x - hw, x1: t.x + hw, z0: t.z - hd, z1: t.z + hd, y0: t.roofY, top: t.roofY });
    if ((W.basements = W.basements || []).indexOf(towerRoofB) < 0) W.basements.push(towerRoofB);
    if (t.col) t.col.top = t.roofY - 0.5;
    towerRoof = { x0: t.x - hw, x1: t.x + hw, z0: t.z - hd, z1: t.z + hd, y: t.roofY, lift: { x: t.x - t.rw * 0.15, z: t.z + t.rd * 0.1 - t.rd * 0.15 - 2 } };
  }
  function nearTowerDoor() {
    if (pl.y > W.groundH(pl.x, pl.z) + 3) return null;
    let best = null;
    (W.towers || []).forEach(function (t) {
      const dx = Math.abs(pl.x - t.x) - t.w / 2, dz = Math.abs(pl.z - t.z) - t.d / 2, m = Math.max(dx, dz);
      if (m < 6 && m > -1) best = t;
    });
    return best;
  }
  function hotelWhere() {
    if (!hotelBuilt) return null;
    if (Math.abs(pl.x - HLOB.x) < HLOB.w / 2 + 1 && Math.abs(pl.z - HLOB.z) < HLOB.d / 2 + 1 && Math.abs(pl.y - HLOB.y) < 4) return "lobby";
    if (Math.abs(pl.x - HROOM.x) < HROOM.w / 2 + 1 && Math.abs(pl.z - HROOM.z) < HROOM.d / 2 + 1 && Math.abs(pl.y - HROOM.y) < 4) return "rooms";
    const RF = roofOf();
    if (RF && pl.x > RF.x0 - 1 && pl.x < RF.x1 + 1 && pl.z > RF.z0 - 1 && pl.z < RF.z1 + 1 && Math.abs(pl.y - RF.y) < 4) return "roof";
    return null;
  }
  function nearHotelDoor() {
    if (!HOTEL) return false;
    const dx = Math.abs(pl.x - HOTEL.x) - HOTEL.hw, dz = Math.abs(pl.z - HOTEL.z) - HOTEL.hd;
    return Math.max(dx, dz) < 7 && Math.max(dx, dz) > -1 && pl.y < W.groundH(pl.x, pl.z) + 3;
  }
  function hotelGo(where) {
    buildHotel();
    const fade = doorFade(true);
    setTimeout(function () {
      if (where === "lobby") { pl.x = HLOB.x; pl.z = HLOB.z - HLOB.d / 2 + 2.5; pl.y = HLOB.y; pl.heading = footYaw = 0; }
      else if (where === "rooms") { pl.x = HROOM.x - HROOM.w / 2 + 2; pl.z = HROOM.z - HROOM.d / 2 + 1.5; pl.y = HROOM.y; pl.heading = footYaw = Math.PI / 2; }
      else if (where === "roof") { const RF = roofOf(); pl.x = curB ? RF.lift.x : RF.lift.x + 2; pl.z = curB ? RF.lift.z - 4.5 : RF.lift.z + 7; pl.y = RF.y; pl.heading = footYaw = 0; }
      else { const q = hotelFrom || { x: HOTEL.x, z: HOTEL.z - HOTEL.hd - 5 }; pl.x = q.x; pl.z = q.z; pl.y = W.groundH(q.x, q.z); curB = null; }
      pl.vy = 0; camYaw = 0; person.position.set(pl.x, pl.y, pl.z); lastStream = -10;
      setTimeout(function () { doorFade(false); }, 140);
    }, 160);
  }
  function openLift() {
    info("🛗 Lift", "<div class='row'><span>" + (curB ? "Roof (top floor)" : "Roof · helipad") + "</span><button data-f='roof'>GO</button></div>" +
      "<div class='row'><span>" + (curB ? "Middle floor" : "Rooms floor") + "</span><button data-f='rooms'>GO</button></div>" +
      "<div class='row'><span>Lobby</span><button data-f='lobby'>GO</button></div>");
    document.getElementById("minfoB").querySelectorAll("[data-f]").forEach(function (b) { b.onclick = function () { document.getElementById("menuinfo").style.display = "none"; hotelGo(b.dataset.f); }; });
  }
  function hotelClamp(where) {
    const C = where === "lobby" ? HLOB : HROOM;
    pl.x = Math.max(C.x - C.w / 2 + 0.5, Math.min(C.x + C.w / 2 - 0.5, pl.x)); pl.z = Math.max(C.z - C.d / 2 + 0.5, Math.min(C.z + C.d / 2 - 0.5, pl.z));
    if (where === "rooms" && pl.x < C.x + C.w / 2 - 10.2) pl.z = Math.min(pl.z, C.z - C.d / 2 + 2.7);   // only the corridor and the open suite
    pl.y = C.y; person.position.set(pl.x, pl.y, pl.z);
  }
  // ---------- Sleep: lie down in a bed, the night passes (and you are healed) ----------
  function nearBed() { let b = null; bedSpots.forEach(function (q) { if (Math.hypot(q.x - pl.x, q.z - pl.z) < 2.2 && Math.abs(q.y - pl.y) < 2) b = q; }); return b; }
  function sleepNow() {
    const fade = document.getElementById("fade"); fade.textContent = "😴 Sleeping..."; fade.style.opacity = 1;
    setTimeout(function () {
      gameHour = 7; dnT = 0; dnLast = -1;
      if (typeof pl.hp === "number") pl.hp = 100;
      fade.textContent = "☀️ Good morning!";
      setTimeout(function () { fade.style.opacity = 0; }, 1200);
    }, 1600);
  }
  function nearMetro() {
    let best = null, bd = 7;
    ringTrains.forEach(function (T) {
      if (!(T.wait > 1.5 && T.at >= 0)) return;
      const c = T.cars[1]; const fy = c.position.y - 2.15 + 1.1;
      if (Math.abs(pl.y - fy) > 2.5) return;
      const d = Math.hypot(c.position.x - pl.x, c.position.z - pl.z); if (d < bd) { bd = d; best = T; }
    });
    return best;
  }
  function metroBoard(T) {
    const c = T.cars[1]; coachInterior(c); c.interior.setEnabled(true);
    ride = { metro: T, m: c, x: c.position.x, z: c.position.z, h: c.rotation.y, hp: 1, v: 0 };
    pl.seat = "pass"; camMode = 3; camYaw = 0; camPitch = 0; setMode("ride");
    toast("Metro: wait for the next station to get out");
  }
  // skip the ride to the next station (shown as a small SKIP button)
  function metroSkip() {
    const T = ride && ride.metro; if (!T) return;
    let ds = 1e9;
    T.stops.forEach(function (sp) { const d = ((sp - T.s) % T.total + T.total) % T.total; if (d > 2 && d < ds) ds = d; });
    const fade = document.getElementById("fade"); fade.textContent = "🚇 Next station..."; fade.style.opacity = 1;
    setTimeout(function () { T.wait = 0; T.s = (T.s + ds - 1) % T.total; T.v = 1; lastStream = -10; setTimeout(function () { fade.style.opacity = 0; }, 700); }, 500);
  }
  let skipFn = null;
  const skipBtn = document.getElementById("skipbtn");
  if (skipBtn) skipBtn.addEventListener("click", function () { if (skipFn) skipFn(); });
  function showSkip(fn) { skipFn = fn; if (skipBtn) skipBtn.style.display = fn ? "block" : "none"; }
  function metroExit() {
    const T = ride.metro, c = ride.m;
    if (!(T.wait > 0 && T.at >= 0)) { toast("Wait for the next station"); return; }
    const S2 = W.ringStations.find(function (q) { return Math.abs(T.cum[q.i] - T.at) < 30; }) || W.ringStations[0];
    const ca = Math.cos(c.rotation.y), sa = Math.sin(c.rotation.y);
    const side = -1;   // the bench is on the left: step out to the left platform
    pl.x = c.position.x + ca * side * 4.4; pl.z = c.position.z - sa * side * 4.4; pl.y = c.position.y - 2.15 + 1.1;
    ride = null; pl.seat = null; camMode = 0; setMode("foot");
    person.position.set(pl.x, pl.y, pl.z);
  }
  function pathAt(P, cum, s) {
    let lo = 0, hi = cum.length - 1;
    s = Math.max(0, Math.min(cum[hi], s));
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= s) lo = mid; else hi = mid; }
    const t = (s - cum[lo]) / Math.max(0.001, cum[hi] - cum[lo]);
    return { x: P[lo][0] + (P[hi][0] - P[lo][0]) * t, z: P[lo][1] + (P[hi][1] - P[lo][1]) * t, i: lo, t: t, ang: Math.atan2(P[hi][0] - P[lo][0], P[hi][1] - P[lo][1]) };
  }
  const cumOf = function (P) { const c = [0]; for (let i = 1; i < P.length; i++) c.push(c[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return c; };
  const metroCum = cumOf(W.metro), railCum = railRd ? cumOf(railRd.pts) : [0];
  const shuttle = { metro: { s: 60, dir: 1, wait: 0 }, rail: { s: 200, dir: 1, wait: 0 }, air: { s: 100, dir: 1, wait: 0 } };
  const airCum = airRd ? cumOf(airRd.pts) : [0];
  function moveShuttle(o, total, speed, dt, len) {
    if (o.wait > 0) { o.wait -= dt; return; }
    o.s += o.dir * speed * dt;
    if (o.s > total - 5) { o.s = total - 5; o.dir = -1; o.wait = 6; }
    if (o.s < len + 5) { o.s = len + 5; o.dir = 1; o.wait = 6; }
  }
  function updateTrains2(dt) {
    updateRingTrains(dt);
    if (airRd && airCars.length) {
      moveShuttle(shuttle.air, airCum[airCum.length - 1], 20, dt, 4 * 19);
      airCars.forEach(function (c, i) { const p = pathAt(airRd.pts, airCum, shuttle.air.s - i * 19); const h = airRd.h[p.i] + (airRd.h[Math.min(airRd.h.length - 1, p.i + 1)] - airRd.h[p.i]) * p.t; c.position.set(p.x, h + 2.2, p.z); c.rotation.y = p.ang; });
      if (airTrain.o) { const p = pathAt(airRd.pts, airCum, shuttle.air.s - 28.5); const h = airRd.h[p.i]; airTrain.o.node.position.set(p.x, h + 0.35, p.z); airTrain.o.node.rotation.y = p.ang; }
    }
    moveShuttle(shuttle.metro, metroCum[metroCum.length - 1], 14, dt, 3 * 17);
    metroCars.forEach(function (c, i) { const p = pathAt(W.metro, metroCum, shuttle.metro.s - i * 17); c.position.set(p.x, W.cityH(p.x, p.z) + 2.15, p.z); c.rotation.y = p.ang; });
    if (railRd) {
      moveShuttle(shuttle.rail, railCum[railCum.length - 1], 18, dt, 8 * 21);
      railTrain.forEach(function (c, i) { const p = pathAt(railRd.pts, railCum, shuttle.rail.s - i * 21); const h = railRd.h[p.i] + (railRd.h[Math.min(railRd.h.length - 1, p.i + 1)] - railRd.h[p.i]) * p.t; c.position.set(p.x, h + 2.4, p.z); c.rotation.y = p.ang; });
    }
  }

  // ---------- Race track kerbs, start line and gantry ----------
  (function () {
    const T = W.track; if (!T || T.motegi) return;
    const rd = W.roads.find(function (r) { return r.track; });
    const red = [], white = [];
    for (let i = 0; i < T.pts.length - 1; i++) {
      const a = T.pts[i], b = T.pts[i + 1];
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), ang = Math.atan2(dx, dz);
      const h = (rd.h[i] + rd.h[i + 1]) / 2;
      [-1, 1].forEach(function (sd) {
        const o = T.w / 2 + 0.5;
        const k = BABYLON.MeshBuilder.CreateBox("kerb", { width: 1.0, height: 0.14, depth: len + 0.05 }, scene);
        k.position.set((a[0] + b[0]) / 2 + Math.cos(ang) * o * sd, h + 0.13, (a[1] + b[1]) / 2 - Math.sin(ang) * o * sd);
        k.rotation.y = ang; (i % 2 ? red : white).push(k);
      });
    }
    const kr = BABYLON.Mesh.MergeMeshes(red, true, true); kr.material = pbr("kerbR", new BABYLON.Color3(0.75, 0.08, 0.06), 0.6); kr.freezeWorldMatrix();
    const kw = BABYLON.Mesh.MergeMeshes(white, true, true); kw.material = pbr("kerbW", new BABYLON.Color3(0.92, 0.92, 0.9), 0.6); kw.freezeWorldMatrix();
    // start / finish line and gantry
    const a = T.pts[0], b = T.pts[1], ang = Math.atan2(b[0] - a[0], b[1] - a[1]), h0 = rd.h[0];
    const line = BABYLON.MeshBuilder.CreateGround("startLine", { width: T.w, height: 2.4 }, scene);
    line.position.set(a[0], h0 + 0.17, a[1]); line.rotation.y = ang;
    line.material = pbr("chk", new BABYLON.Color3(1, 1, 1), 0.7);
    line.material.albedoTexture = noiseTex("chkTex", 128, [240, 240, 240], 0, function (ctx, s2) {
      ctx.fillStyle = "#111"; for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) if ((x + y) % 2) ctx.fillRect(x * s2 / 16, y * s2 / 4, s2 / 16, s2 / 4);
    });
    line.material.zOffset = -6;
    const g = [];
    [-1, 1].forEach(function (sd) {
      const p = BABYLON.MeshBuilder.CreateBox("gp", { width: 0.8, height: 8, depth: 0.8 }, scene);
      p.position.set(a[0] + Math.cos(ang) * (T.w / 2 + 2) * sd, h0 + 4, a[1] - Math.sin(ang) * (T.w / 2 + 2) * sd); g.push(p);
      W.addCollider({ x: p.position.x, z: p.position.z, r: 0.6, kind: "pillar" });
    });
    const beam = BABYLON.MeshBuilder.CreateBox("gb", { width: T.w + 5, height: 1.6, depth: 1 }, scene);
    beam.position.set(a[0], h0 + 8, a[1]); beam.rotation.y = ang; g.push(beam);
    const gm = BABYLON.Mesh.MergeMeshes(g, true, true); gm.material = stripeMat; gm.freezeWorldMatrix();
  })();

  // ---------- Stunt ramps ----------
  (function () {
    const parts = [];
    W.ramps.forEach(function (R) {
      const sa = Math.sin(R.ang), ca = Math.cos(R.ang), hw = R.w / 2;
      const P = function (along, across, y) { return [R.x + sa * along + ca * across, y, R.z + ca * along - sa * across]; };
      const N = R.curve ? 8 : 1, pos = [], idx = [], uv = [];
      for (let k = 0; k <= N; k++) {
        const t = k / N, y = R.y + R.h * (R.curve ? t * t * 0.6 + t * 0.4 : t);
        pos.push.apply(pos, P(t * R.len, -hw, y)); pos.push.apply(pos, P(t * R.len, hw, y));
        uv.push(0, t * R.len / 4, 1, t * R.len / 4);
        if (k) { const o = (k - 1) * 2; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
      }
      // back wall and sides
      const top = (N) * 2, b0 = pos.length / 3;
      pos.push.apply(pos, P(R.len, -hw, R.y - 0.3)); pos.push.apply(pos, P(R.len, hw, R.y - 0.3)); uv.push(0, 0, 1, 0);
      idx.push(top, b0, top + 1, top + 1, b0, b0 + 1);
      for (let k = 0; k < N; k++) {
        [-1, 1].forEach(function (sd) {
          const a1 = k * 2 + (sd > 0 ? 1 : 0), a2 = (k + 1) * 2 + (sd > 0 ? 1 : 0);
          const base = pos.length / 3;
          const t1 = k / N * R.len, t2 = (k + 1) / N * R.len;
          pos.push.apply(pos, P(t1, hw * sd, R.y - 0.3)); pos.push.apply(pos, P(t2, hw * sd, R.y - 0.3)); uv.push(0, 0, 0, 0);
          if (sd > 0) idx.push(a1, a2, base, a2, base + 1, base); else idx.push(a1, base, a2, a2, base, base + 1);
        });
      }
      const m = new BABYLON.Mesh("ramp", scene);
      const vd = new BABYLON.VertexData(); vd.positions = pos; vd.indices = idx; vd.uvs = uv;
      const nrm = []; BABYLON.VertexData.ComputeNormals(pos, idx, nrm); vd.normals = nrm; vd.applyToMesh(m);
      parts.push(m);
    });
    if (parts.length) { const m = BABYLON.Mesh.MergeMeshes(parts, true, true); m.material = rampMat; m.receiveShadows = true; m.freezeWorldMatrix(); }
  })();

  // ---------- Marina piers and boats ----------
  const boatMeshes = [];
  (function () {
    const wood = pbr("pierWood", new BABYLON.Color3(0.45, 0.32, 0.2), 0.85);
    const piers = [];
    (W.piers || []).forEach(function (pr) {
      const p = BABYLON.MeshBuilder.CreateBox("pier", { width: pr.w, height: 0.5, depth: pr.len }, scene);
      p.rotation.y = pr.ang;
      p.position.set(pr.x + Math.sin(pr.ang) * pr.len / 2 + 20, W.WATER + 1.1, pr.z + Math.cos(pr.ang) * pr.len / 2);
      piers.push(p);
      for (let k = 0; k < 5; k++) {
        const post = BABYLON.MeshBuilder.CreateCylinder("post", { height: 4, diameter: 0.4, tessellation: 6 }, scene);
        post.position.set(p.position.x + Math.sin(pr.ang) * (k / 4 - 0.5) * pr.len, W.WATER - 0.5, pr.z + (k % 2 ? 1.8 : -1.8)); piers.push(post);
      }
    });
    if (piers.length) { const m = BABYLON.Mesh.MergeMeshes(piers, true, true); m.material = wood; m.freezeWorldMatrix(); }
    const hullW = pbr("hullW", new BABYLON.Color3(0.93, 0.93, 0.92), 0.25, 0.1);
    const hullR = pbr("hullR", new BABYLON.Color3(0.7, 0.08, 0.08), 0.3, 0.1);
    const glassB = pbr("boatGlass", new BABYLON.Color3(0.1, 0.16, 0.2), 0.05, 0.6);
    function boatTemplate(kind) {
      const parts = [];
      const hull = BABYLON.MeshBuilder.CreateCylinder("hull", { height: 1, diameterTop: 1, diameterBottom: 0.55, tessellation: 12 }, scene);
      hull.scaling.set(0.34, 1, 1); hull.rotation.x = 0; hull.position.y = 0.2;   // oval tub, stretched later
      const nose = BABYLON.MeshBuilder.CreateCylinder("nose", { height: 0.5, diameterTop: 0.0, diameterBottom: 0.34, tessellation: 12 }, scene);
      nose.rotation.x = Math.PI / 2; nose.position.set(0, 0.45, 0.62); nose.scaling.set(1, 1, 0.6);
      const stripe = BABYLON.MeshBuilder.CreateBox("stripe", { width: 0.35, height: 0.06, depth: 0.9 }, scene);
      stripe.position.set(0, 0.55, 0); stripe.material = hullR;
      hull.material = hullW; nose.material = hullW;
      parts.push(hull, nose, stripe);
      const cab = BABYLON.MeshBuilder.CreateBox("cab", { width: 0.26, height: kind === "yacht" ? 0.35 : 0.18, depth: kind === "yacht" ? 0.5 : 0.22 }, scene);
      cab.position.set(0, 0.85, kind === "yacht" ? -0.1 : 0.05); cab.material = kind === "yacht" ? hullW : glassB;
      parts.push(cab);
      if (kind === "yacht") { const win = BABYLON.MeshBuilder.CreateBox("win", { width: 0.27, height: 0.1, depth: 0.42 }, scene); win.position.set(0, 0.9, -0.1); win.material = glassB; parts.push(win); }
      const m = BABYLON.Mesh.MergeMeshes(parts, true, true, undefined, false, true);
      m.setEnabled(false);
      return m;
    }
    const tpl = { speed: boatTemplate("speed"), yacht: boatTemplate("yacht") };
    W.boats.forEach(function (b, i) {
      const m = tpl[b.kind].clone("boat" + i);
      m.setEnabled(true);
      m.scaling.set(b.len, b.len * 0.9, b.len);
      m.position.set(b.x || 0, W.WATER - 0.35 * b.len * 0.9 + 0.1, b.z || 0);
      m.rotation.y = b.ang || 0;
      boatMeshes.push({ m: m, b: b, ph: i * 1.3 });
      if (b.x !== undefined) W.addCollider({ x: b.x, z: b.z, r: b.len * 0.3, kind: "pillar" });
    });
  })();
  let boatT = 0;
  function updateBoats(dt) {
    boatT += dt;
    updateSeaMovers(dt);
    if (fallTex) fallTex.vOffset += dt * 0.9;
    updateTrains2(dt);
    const R = W.river, n = R.length;
    boatMeshes.forEach(function (o) {
      const b = o.b, m = o.m;
      const bob = Math.sin(boatT * 1.6 + o.ph) * 0.06;
      if (b.path === "river") {
        b.t = (b.t + dt * 0.004) % 1;
        const f = b.t * (n - 2), i = Math.floor(f), u = f - i, p = R[i], q = R[i + 1];
        const side = (o.ph % 2 > 1 ? 1 : -1) * 22;
        let dx = q[0] - p[0], dz = q[1] - p[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        m.position.x = p[0] + (q[0] - p[0]) * u + dz * side; m.position.z = p[1] + (q[1] - p[1]) * u - dx * side;
        m.rotation.y = Math.atan2(dx, dz) + (side > 0 ? 0 : Math.PI);
        if (side < 0) { /* boats on this side travel upstream */ }
      } else if (b.path === "lake") {
        b.t = (b.t + dt * 0.012) % 1;
        const a = b.t * Math.PI * 2, r = W.LAKE.r * 0.6;
        m.position.x = W.LAKE.x + Math.cos(a) * r; m.position.z = W.LAKE.z + Math.sin(a) * r;
        m.rotation.y = -a;
      }
      m.position.y = W.WATER - 0.32 * b.len * 0.9 + 0.1 + bob;
      m.rotation.z = Math.sin(boatT * 1.1 + o.ph) * 0.03;
    });
  }

  // ---------- Wolf Marina pier, office and boats; ships and yachts sailing at sea ----------
  const SEA_DRAFT = { yacht: 2.2, speedboat: 0.55, jetski: 0.3, cargoship: 8, submarine: 5.2 };
  const SEA_LEN = { yacht: 38, speedboat: 9.6, jetski: 3.3, cargoship: 150, submarine: 34 };
  // white foam churned up behind a moving boat (and a bow wave on big ships)
  function makeWake(sz, cap) {
    const ps = new BABYLON.ParticleSystem("wake", cap, scene);
    ps.particleTexture = sTex; ps.emitter = new BABYLON.Vector3(0, -50, 0);
    ps.minEmitBox = new BABYLON.Vector3(-sz * 0.35, 0, -sz * 0.35); ps.maxEmitBox = new BABYLON.Vector3(sz * 0.35, 0.1, sz * 0.35);
    ps.color1 = new BABYLON.Color4(1, 1, 1, 0.7); ps.color2 = new BABYLON.Color4(0.9, 0.95, 1, 0.5); ps.colorDead = new BABYLON.Color4(0.85, 0.92, 1, 0);
    ps.minSize = sz; ps.maxSize = sz * 1.9; ps.minScaleY = 0.5; ps.maxScaleY = 0.7;
    ps.minLifeTime = 2.2; ps.maxLifeTime = 4.5; ps.emitRate = 0; ps.gravity = new BABYLON.Vector3(0, -0.15, 0);
    ps.direction1 = new BABYLON.Vector3(-0.6, 0.1, -0.6); ps.direction2 = new BABYLON.Vector3(0.6, 0.35, 0.6);
    ps.minEmitPower = 0.2; ps.maxEmitPower = 1.0; ps.addSizeGradient(0, 0.6); ps.addSizeGradient(1, 1.8);
    ps.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD; ps.start(); return ps;
  }
  function wakeAt(ps, bow, x, z, h, len, rate, side) {
    const camP = camera.position; const far = Math.hypot(camP.x - x, camP.z - z) > 650;
    ps.emitRate = far ? 0 : rate;
    const d = bow ? len * 0.46 : -len * 0.5;
    ps.emitter.set(x + Math.sin(h) * d, W.WATER + 0.15, z + Math.cos(h) * d);
  }
  const seaMovers = []; window.__seaM = seaMovers;
  (function () {
    const M = W.MARINA2; if (!M) return;
    const wood = pbr("marWood", new BABYLON.Color3(1, 1, 1), 0.8); wood.albedoTexture = noiseTex("marWoodT", 256, [150, 110, 72], 12, function (ctx, s2) { for (let k = 0; k < 16; k++) { ctx.fillStyle = "rgba(60,35,15,0.45)"; ctx.fillRect(0, k * 16, s2, 2); } });
    wood.albedoTexture.uScale = 1; wood.albedoTexture.vScale = 12;
    const post = pbr("marPost", new BABYLON.Color3(0.32, 0.24, 0.17), 0.9), white = pbr("marWhite", new BABYLON.Color3(0.95, 0.95, 0.94), 0.5), glass = pbr("marGlass", new BABYLON.Color3(0.3, 0.42, 0.5), 0.05, 0.6);
    const L = { wood: [], post: [], white: [], glass: [] };
    const bx = function (k, w, h, d, x, y, z) { const m = BABYLON.MeshBuilder.CreateBox("mar", { width: w, height: h, depth: d }, scene); m.position.set(x, y, z); L[k].push(m); return m; };
    M.lv.forEach(function (r) {
      bx("wood", r.x1 - r.x0, 0.3, r.z1 - r.z0, (r.x0 + r.x1) / 2, M.deck - 0.15, (r.z0 + r.z1) / 2);
      for (let x = r.x0 + 1; x < r.x1; x += 6) [r.z0 + 0.3, r.z1 - 0.3].forEach(function (z) { bx("post", 0.35, 5, 0.35, x, M.deck - 2.4, z); });
      for (let z = r.z0 + 1; z < r.z1; z += 6) [r.x0 + 0.3, r.x1 - 0.3].forEach(function (x) { bx("post", 0.35, 5, 0.35, x, M.deck - 2.4, z); });
    });
    // marina office with a glass front and a sign on the shore
    const oy = W.groundH(M.x + 24, M.z0 + 14);
    bx("white", 14, 4, 8, M.x + 24, oy + 2, M.z0 + 14); bx("glass", 12, 2.4, 0.1, M.x + 24, oy + 1.8, M.z0 + 9.95); bx("white", 15, 0.3, 9, M.x + 24, oy + 4.1, M.z0 + 14);
    Object.keys(L).forEach(function (k) { if (!L[k].length) return; const m = BABYLON.Mesh.MergeMeshes(L[k], true, true); m.material = { wood: wood, post: post, white: white, glass: glass }[k]; m.receiveShadows = true; m.freezeWorldMatrix(); chunkAt(m).meshes.push(m); });
    const st2 = new BABYLON.DynamicTexture("marSignT", { width: 512, height: 128 }, scene, true), c = st2.getContext();
    c.fillStyle = "#0d3b66"; c.fillRect(0, 0, 512, 128); c.fillStyle = "#fff"; c.font = "bold 64px Arial"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("WOLF MARINA", 256, 66); st2.update();
    const sm = new BABYLON.StandardMaterial("marSignM", scene); sm.diffuseTexture = st2; sm.emissiveTexture = st2; sm.emissiveColor = new BABYLON.Color3(0.4, 0.4, 0.4);
    const sp = BABYLON.MeshBuilder.CreatePlane("marSign", { width: 10, height: 2.5, sideOrientation: BABYLON.Mesh.DOUBLESIDE, backUVs: new BABYLON.Vector4(1, 0, 0, 1) }, scene); sp.position.set(M.x + 24, oy + 5.6, M.z0 + 9.9); sp.material = sm; chunkAt(sp).meshes.push(sp);
  })();
  // ---------- inside a moored super yacht: saloon, dining, bar, master bed, sky lounge, stairs and the passerelle ----------
  let yachtMats = null;
  function yachtInterior(node, deck) {
    if (!yachtMats) {
      const C = BABYLON.Color3;
      yachtMats = { carpet: pbr("yCarpet", new C(0.82, 0.78, 0.7), 0.95), wood: pbr("yWood", new C(1, 1, 1), 0.45), sofa: pbr("ySofa", new C(0.9, 0.88, 0.83), 0.9),
        sofaD: pbr("ySofaD", new C(0.22, 0.24, 0.28), 0.85), black: pbr("yBlack", new C(0.03, 0.03, 0.035), 0.15, 0.3), chrome: pbr("yChrome", new C(0.9, 0.9, 0.92), 0.08, 1),
        marble: pbr("yMarble", new C(1, 1, 1), 0.2), teak: pbr("yTeak", new C(0.55, 0.38, 0.22), 0.6), glow: new BABYLON.StandardMaterial("yGlow", scene),
        screen: new BABYLON.StandardMaterial("yScreen", scene), bed: pbr("yBed", new C(0.95, 0.95, 0.93), 0.9), gold: pbr("yGold", new C(0.85, 0.66, 0.3), 0.25, 1) };
      usePh(yachtMats.wood, "laminate_floor_02", 1, 1); usePh(yachtMats.marble, "marble_01", 1, 1);
      yachtMats.glow.emissiveColor = new BABYLON.Color3(1, 0.93, 0.8); yachtMats.glow.disableLighting = true;
      yachtMats.screen.emissiveColor = new BABYLON.Color3(0.12, 0.25, 0.4); yachtMats.screen.diffuseColor = new BABYLON.Color3(0, 0, 0);
    }
    const Y = yachtMats, OY = 2.2, lists = {};    // node space = model space lifted by the draft
    const bx = function (m, x, y, z, w, h, d) { const b = BABYLON.MeshBuilder.CreateBox("yi", { width: w, height: h, depth: d }, scene); b.position.set(x, y + OY, z); (lists[m] = lists[m] || []).push(b); return b; };
    const cy = function (m, x, y, z, r, h) { const b = BABYLON.MeshBuilder.CreateCylinder("yi", { diameter: r * 2, height: h, tessellation: 18 }, scene); b.position.set(x, y + OY, z); (lists[m] = lists[m] || []).push(b); return b; };
    const yM = 2.86, yU = 5.79, yS = 8.34;
    // floors
    bx("carpet", 0, yM, -4, 6.4, 0.04, 15.8); bx("wood", 0, yM + 0.005, 7, 4.6, 0.04, 6.2);
    bx("wood", 0, yU, -1.5, 5.8, 0.04, 13.4);
    // saloon: L sofa, coffee table, rug, TV wall
    bx("sofa", 2.75, yM + 0.22, -7.5, 0.9, 0.44, 5.2); bx("sofa", 3.1, yM + 0.6, -7.5, 0.2, 0.75, 5.2); bx("sofa", 1.8, yM + 0.22, -10.0, 2.0, 0.44, 0.9);
    for (let z = -9.5; z <= -5.5; z += 1.3) bx("sofaD", 2.98, yM + 0.62, z, 0.12, 0.42, 0.42);
    bx("marble", 1.0, yM + 0.38, -7.5, 1.1, 0.06, 2.0); bx("chrome", 1.0, yM + 0.18, -7.5, 0.9, 0.34, 1.8);
    bx("sofaD", 1.0, yM + 0.01, -7.5, 3.2, 0.02, 4.2);
    bx("black", -3.15, yM + 1.4, -7.5, 0.06, 1.2, 2.1); bx("screen", -3.11, yM + 1.4, -7.5, 0.01, 1.1, 2.0); bx("wood", -3.0, yM + 0.3, -7.5, 0.45, 0.5, 3.0);
    // dining for eight and the bar
    bx("wood", 0.6, yM + 0.75, -0.8, 1.2, 0.06, 2.8); cy("chrome", 0.6, yM + 0.37, -0.8, 0.1, 0.72);
    for (let k = 0; k < 4; k++) [-0.15, 1.35].forEach(function (x) { bx("sofaD", x, yM + 0.45, -1.9 + k * 0.75, 0.45, 0.08, 0.45); bx("sofaD", x + (x < 0.6 ? -0.2 : 0.2), yM + 0.75, -1.9 + k * 0.75, 0.06, 0.6, 0.45); });
    bx("marble", -2.75, yM + 1.05, -3.2, 0.6, 0.06, 2.6); bx("wood", -2.75, yM + 0.52, -3.2, 0.55, 1.02, 2.5);
    for (let k = 0; k < 3; k++) { cy("black", -2.15, yM + 0.75, -4.0 + k * 0.8, 0.2, 0.06); cy("chrome", -2.15, yM + 0.38, -4.0 + k * 0.8, 0.03, 0.74); }
    bx("glow", -3.25, yM + 1.8, -3.2, 0.05, 0.05, 2.4);
    // master suite in the bow
    bx("wood", 1.4, yM + 0.25, 7.2, 1.9, 0.5, 2.2); bx("bed", 1.4, yM + 0.6, 7.2, 1.8, 0.22, 2.1); bx("sofaD", 1.4, yM + 0.72, 6.5, 1.8, 0.04, 0.6);
    bx("bed", 0.95, yM + 0.82, 8.05, 0.6, 0.18, 0.3); bx("bed", 1.85, yM + 0.82, 8.05, 0.6, 0.18, 0.3); bx("wood", 1.4, yM + 1.0, 8.4, 2.1, 1.4, 0.1);
    // ceiling light strips on both decks
    [[yM + 2.55, -11, 3.5, 3.0], [yU + 2.2, -8, 4.5, 2.6]].forEach(function (q) { for (let z = q[1]; z <= q[2]; z += 2.5) bx("glow", 0, q[0], z, q[3], 0.03, 0.12); });
    // sky lounge: U sofa, bar, screen
    bx("sofa", 0, yU + 0.22, -7.6, 4.6, 0.44, 0.9); bx("sofa", 0, yU + 0.6, -8.1, 4.6, 0.75, 0.2);
    bx("sofa", -2.2, yU + 0.22, -5.8, 0.9, 0.44, 2.8); bx("sofa", 2.2, yU + 0.22, -5.8, 0.9, 0.44, 2.8);
    bx("marble", 0, yU + 0.36, -5.6, 1.6, 0.06, 1.4); bx("gold", 0, yU + 0.17, -5.6, 1.2, 0.3, 1.0);
    bx("black", 0, yU + 1.3, 1.0, 2.0, 1.1, 0.06); bx("screen", 0, yU + 1.3, 0.96, 1.9, 1.0, 0.01);
    bx("marble", 2.3, yU + 1.05, -2.3, 0.6, 0.06, 2.0); bx("wood", 2.3, yU + 0.52, -2.3, 0.55, 1.02, 1.9);
    // stairs (steps follow the walkable slopes) and the passerelle to the pier
    const steps = function (x, z0, z1, y0, y1, w) { const n = Math.round((y1 - y0) / 0.19); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; bx("teak", x, y0 + (y1 - y0) * (i + 1) / n - 0.03, z0 + (z1 - z0) * t, w, 0.06, Math.abs(z1 - z0) / n + 0.04); } bx("chrome", x - w / 2, (y0 + y1) / 2 + 0.85, (z0 + z1) / 2, 0.04, 0.04, Math.hypot(z1 - z0, y1 - y0)).rotation.x = Math.atan2(y1 - y0, z1 - z0) * (z1 > z0 ? -1 : 1); };
    steps(-1.9, 7.0, 2.2, yM, yU, 1.0); steps(1.0, 3.2, -1.2, yU, yS, 0.9);
    const pierY = W.MARINA2.deck - W.WATER, pz0 = -21.6, pz1 = -17.2;
    const plank = bx("teak", 0, (pierY + yM) / 2, (pz0 + pz1) / 2, 1.2, 0.08, Math.hypot(pz1 - pz0, yM - pierY)); plank.rotation.x = -Math.atan2(yM - pierY, pz1 - pz0);
    [-0.6, 0.6].forEach(function (x) { const r = bx("chrome", x, (pierY + yM) / 2 + 0.9, (pz0 + pz1) / 2, 0.04, 0.04, 4.8); r.rotation.x = plank.rotation.x; });
    Object.keys(lists).forEach(function (k) {
      const m = BABYLON.Mesh.MergeMeshes(lists[k], true, true); if (!m) return;
      m.material = Y[k]; m.parent = node; m.receiveShadows = k !== "glow";
    });
  }
  function setDeck(D, on) { if (!D) return; D.floorsets.forEach(function (f) { f.off = !on; }); D.slopes.forEach(function (f) { f.off = !on; }); D.cols.forEach(function (f) { f.off = !on; }); }
  function yachtCam(py, T) {
    const M = W.MARINA2; if (!M || mode !== "foot" || Math.abs(pl.z - (M.z1 - 16)) > 40) return false;
    for (let i = 0; i < M.berths.length; i++) {
      const D = M.berths[i].deck; if (!D || D.cols[0].off) continue;
      for (let k = 0; k < D.cams.length; k++) {
        const c = D.cams[k];
        if (pl.x > c.x0 && pl.x < c.x1 && pl.z > c.z0 && pl.z < c.z1 && py > c.y0 - 0.5 && py < c.y1 - 0.5) {
          T.y = Math.max(c.y0 + 0.6, Math.min(c.y1 - 0.35, T.y)); T.x = Math.max(c.x0 + 0.25, Math.min(c.x1 - 0.25, T.x)); T.z = Math.max(c.z0 + 0.25, Math.min(c.z1 - 0.25, T.z));
          camera.minZ = 0.05; return true;
        }
      }
    }
    return false;
  }
  function seaSpawnAll() {
    const M = W.MARINA2; if (!M) return;
    M.berths.forEach(function (b) {
      const y = W.WATER - SEA_DRAFT[b.key];
      const spot = { key: b.key, x: b.x, z: b.z, h: b.h, y: y, o: null, r: b.key === "yacht" ? 22 : b.key === "submarine" ? 20 : b.key === "speedboat" ? 8 : 5, deck: b.deck };
      borrowSpots.push(spot);
      libSpawn(b.key).then(function (o) { o.node.position.set(b.x, y, b.z); o.node.rotation.y = b.h; spot.o = o; if (b.deck) yachtInterior(o.node, b.deck); if (spot === tempSpot) o.node.setEnabled(false); }).catch(function (e) { console.warn("sea", e); });
    });
    (W.seaRoutes || []).forEach(function (r) {
      libSpawn(r.kind).then(function (o) { seaMovers.push({ r: r, o: o, t: r.t }); }).catch(function () {});
    });
  }
  function updateSeaMovers(dt) {
    for (let i = 0; i < seaMovers.length; i++) {
      const S = seaMovers[i], r = S.r, per = 2 * Math.PI * Math.sqrt((r.rx * r.rx + r.rz * r.rz) / 2);
      S.t = (S.t + dt * r.speed / per) % 1;
      const a = S.t * Math.PI * 2, x = r.cx + Math.cos(a) * r.rx, z = r.cz + Math.sin(a) * r.rz;
      const dx = -Math.sin(a) * r.rx, dz = Math.cos(a) * r.rz;
      S.o.node.position.set(x, W.WATER - SEA_DRAFT[r.kind] + Math.sin(boatT * 1.3 + i) * (r.kind === "cargoship" ? 0.15 : 0.12), z);
      S.o.node.rotation.y = Math.atan2(dx, dz); S.o.node.rotation.z = Math.sin(boatT * 0.9 + i) * (r.kind === "cargoship" ? 0.01 : 0.04);
      const big = r.kind === "cargoship", Ln = SEA_LEN[r.kind];
      if (!S.wake) { S.wake = makeWake(big ? 7 : r.kind === "yacht" ? 3.5 : 1.6, big ? 500 : 260); if (big || r.kind === "yacht") S.bow = makeWake(big ? 4 : 2, big ? 200 : 120); }
      wakeAt(S.wake, false, x, z, S.o.node.rotation.y, Ln, big ? 60 : r.kind === "yacht" ? 40 : 45);
      if (S.bow) wakeAt(S.bow, true, x, z, S.o.node.rotation.y, Ln, big ? 30 : 18);
    }
  }
  // driving a boat: throttle and steering on the water, it leans in turns, lifts its bow at speed, stops in shallow water
  const BOAT_MAX = { yacht: 15, speedboat: 30, jetski: 26, submarine: 13 };
  function updateBoat(dt) {
    const key = tempSpot ? tempSpot.key : "speedboat", vmax = BOAT_MAX[key] || 20, draft = SEA_DRAFT[key] || 0.6, F = flight;
    const big = key === "yacht" || key === "submarine";
    if (mode !== "car") { planeHud(null); if (F.wake) F.wake.emitRate = 0; return; }
    const turn = input.axisOn ? input.axis : (input.left ? -1 : 0) + (input.right ? 1 : 0);
    if (input.gas) F.spd = Math.min(vmax, F.spd + dt * vmax * (big ? 0.12 : 0.35));
    else if (input.brake || input.rev) F.spd = Math.max(-vmax * 0.3, F.spd - dt * vmax * 0.4);
    else F.spd *= Math.exp(-dt * 0.35);
    st.heading += turn * dt * (big ? 0.35 : 0.9) * Math.min(1, Math.abs(F.spd) / 4 + 0.15) * Math.sign(F.spd || 1);
    const nx = st.x + Math.sin(st.heading) * F.spd * dt, nz = st.z + Math.cos(st.heading) * F.spd * dt;
    if (W.terrainH(nx, nz) < W.WATER - Math.min(draft, 2.2) * 0.7 - 0.3) { st.x = nx; st.z = nz; }
    else { F.spd = -F.spd * 0.2; camShake = Math.max(camShake, 0.3); if (!F.shallowT || clock - F.shallowT > 3) { F.shallowT = clock; toast("⚠ Too shallow - turn back to open water"); } }
    const lim = W.HALF - 30; st.x = Math.max(-lim, Math.min(lim, st.x)); st.z = Math.max(-lim, Math.min(lim, st.z));
    st.vx = Math.sin(st.heading) * F.spd; st.vz = Math.cos(st.heading) * F.spd; st.vF = F.spd;
    const k = F.spd / vmax;
    st.y = W.WATER - draft + Math.sin(clock * 1.7) * 0.08 + k * (big ? 0.1 : 0.35);
    st.pitch = -Math.max(0, k) * (big ? 0.03 : 0.1) + Math.sin(clock * 1.3) * 0.012;
    st.roll = turn * k * (key === "jetski" ? 0.35 : 0.14) + Math.sin(clock * 1.1) * 0.02;
    st.air = false;
    car.position.set(st.x, st.y, st.z); car.rotation.set(st.pitch, st.heading, st.roll);
    blob.visibility = 0;
    if (!F.wake) F.wake = makeWake(key === "yacht" || key === "submarine" ? 3.5 : key === "jetski" ? 1.1 : 1.8, 300);
    wakeAt(F.wake, false, st.x, st.z, st.heading, SEA_LEN[key] || 8, Math.min(1, Math.abs(F.spd) / 6) * (key === "yacht" ? 45 : 55));
    planeHud("🚤 " + Math.round(Math.abs(F.spd) * 3.6) + " km/h   GAS = go, BRAKE = back, steer to turn" + (Math.hypot(st.x - W.MARINA2.x, st.z - (W.MARINA2.z0 - 50)) < 60 ? "   · EXIT at the pier" : ""));
  }
  // getting off a boat: onto the nearest pier deck (boats can only be left at the marina)
  function boatExitPoint() {
    const M = W.MARINA2; if (!M) return null; let best = null, bd = 1e9;
    M.lv.forEach(function (r) { const x = Math.max(r.x0 + 0.6, Math.min(r.x1 - 0.6, st.x)), z = Math.max(r.z0 + 0.6, Math.min(r.z1 - 0.6, st.z)), d = Math.hypot(x - st.x, z - st.z); if (d < bd) { bd = d; best = { x: x, z: z }; } });
    return bd < 28 ? best : null;
  }
  // ---------- EV fast chargers: a pair in every mansion garage, three at the edge of every car park, and a canopy hub with eight ----------
  const evSpots = [];
  (function () {
    const C3 = BABYLON.Color3, spots = [];
    const add = function (x, y, z, h) { spots.push({ x: x, y: y, z: z, h: h }); };
    // mansions: next to two of the free bays (cars stand in the even ones)
    (W.ESTATES || []).forEach(function (E) {
      if (!E.bays || !E.L) return;
      const floorY = E.noDig ? E.P : E.P - E.dig;
      [1, 3].forEach(function (k) {
        const q = E.bays[k]; if (!q) return;
        const sg = q[1] >= 0 ? 1 : -1, p = E.L(q[0], q[1] + sg * 2.9);
        add(p[0], floorY + 0.05, p[1], -E.r * Math.PI / 2 + (sg > 0 ? Math.PI : 0));
      });
    });
    // mall garage and roof: three chargers each at the back of the first bays
    const MP = W.mall && W.mall.park;
    if (MP) [1, 2, 3].forEach(function (k) { const b = MP.bays[k * 2], r = MP.roofBays[k * 4]; if (b) add(b[0], MP.y0, W.mall.z + W.mall.d / 2 - 1.0, Math.PI); if (r) add(r[0], MP.roof, W.mall.z + W.mall.d / 2 - 1.6, Math.PI); });
    // car parks: three stalls on the near edge; the first big car park is a charging hub under a solar canopy
    let hub = null;
    W.lots.forEach(function (l, i) {
      const y = l.y !== undefined ? l.y : W.groundH(l.x, l.z);
      const n = (!hub && l.w >= 60) ? 8 : 3;
      if (n === 8) hub = { l: l, y: y };
      for (let k = 0; k < n; k++) add(l.x - l.w / 2 + 4 + k * 3.4, y + 0.02, l.z - l.d / 2 + 0.9, 0);
    });
    spots.forEach(function (s) { evSpots.push(s); });
    // one charger, built from a few parts and drawn as thin instances
    const mk = function (name, col, rough, metal, emis) {
      const m = new BABYLON.PBRMaterial(name, scene); m.albedoColor = col; m.roughness = rough; m.metallic = metal || 0;
      if (emis) { m.emissiveColor = emis; m.emissiveIntensity = 1.4; }
      return m;
    };
    const mats = { body: mk("evBody", new C3(0.92, 0.93, 0.94), 0.25, 0.6), glass: mk("evGlass", new C3(0.02, 0.02, 0.025), 0.05, 0.4), led: mk("evLed", new C3(0.1, 1, 0.45), 0.5, 0, new C3(0.1, 1, 0.45)),
      scr: mk("evScr", new C3(0.1, 0.4, 0.9), 0.3, 0, new C3(0.15, 0.45, 1)), dark: mk("evDark", new C3(0.06, 0.06, 0.07), 0.6, 0.2), cable: mk("evCable", new C3(0.03, 0.03, 0.03), 0.7) };
    const parts = [];
    const P = function (mesh, mat) { mesh.material = mats[mat]; mesh.isPickable = false; parts.push(mesh); return mesh; };
    const pillar = BABYLON.MeshBuilder.CreateCapsule("evPil", { radius: 0.17, height: 1.75, tessellation: 14, subdivisions: 1 }, scene);
    pillar.scaling.z = 0.62; pillar.bakeCurrentTransformIntoVertices(); pillar.position.y = 0.88; pillar.bakeCurrentTransformIntoVertices(); P(pillar, "body");
    const face = BABYLON.MeshBuilder.CreateBox("evFace", { width: 0.24, height: 1.2, depth: 0.04 }, scene); face.position.set(0, 0.95, 0.095); face.bakeCurrentTransformIntoVertices(); P(face, "glass");
    const led = BABYLON.MeshBuilder.CreateBox("evLed", { width: 0.035, height: 1.05, depth: 0.02 }, scene); led.position.set(0.105, 0.95, 0.11); led.bakeCurrentTransformIntoVertices(); P(led, "led");
    const scr = BABYLON.MeshBuilder.CreateBox("evScr", { width: 0.16, height: 0.12, depth: 0.02 }, scene); scr.position.set(-0.01, 1.32, 0.118); scr.bakeCurrentTransformIntoVertices(); P(scr, "scr");
    const base = BABYLON.MeshBuilder.CreateBox("evBase", { width: 0.5, height: 0.1, depth: 0.36 }, scene); base.position.y = 0.05; base.bakeCurrentTransformIntoVertices(); P(base, "dark");
    const hol = BABYLON.MeshBuilder.CreateBox("evHol", { width: 0.09, height: 0.22, depth: 0.12 }, scene); hol.position.set(0.2, 1.0, 0.02); hol.bakeCurrentTransformIntoVertices(); P(hol, "dark");
    const path = []; for (let i = 0; i <= 14; i++) { const t = i / 14; path.push(new BABYLON.Vector3(0.21 + Math.sin(t * Math.PI) * 0.22, 0.9 - Math.sin(t * Math.PI) * 0.75 + t * 0.0, 0.02 + Math.sin(t * Math.PI) * 0.12)); }
    path.push(new BABYLON.Vector3(0.2, 0.92, 0.02));
    P(BABYLON.MeshBuilder.CreateTube("evCab", { path: path, radius: 0.022, tessellation: 6 }, scene), "cable");
    const bollard = BABYLON.MeshBuilder.CreateCylinder("evBol", { diameter: 0.14, height: 0.8, tessellation: 10 }, scene); bollard.position.set(-0.45, 0.4, 0.35); bollard.bakeCurrentTransformIntoVertices(); P(bollard, "body");
    // green bay with a white lightning bolt and the words EV CHARGING
    const bt = new BABYLON.DynamicTexture("evBayT", { width: 256, height: 512 }, scene, true), c = bt.getContext();
    c.fillStyle = "#1f8f52"; c.fillRect(0, 0, 256, 512); c.strokeStyle = "#fff"; c.lineWidth = 10; c.strokeRect(6, 6, 244, 500);
    c.fillStyle = "#fff"; c.beginPath(); c.moveTo(150, 90); c.lineTo(80, 260); c.lineTo(130, 260); c.lineTo(100, 400); c.lineTo(180, 210); c.lineTo(128, 210); c.closePath(); c.fill();
    c.font = "bold 44px Arial"; c.textAlign = "center"; c.fillText("EV", 128, 470); bt.update();
    const bm = new BABYLON.StandardMaterial("evBayM", scene); bm.diffuseTexture = bt; bm.specularColor = new C3(0.05, 0.05, 0.05);
    const bay = BABYLON.MeshBuilder.CreateGround("evBay", { width: 2.7, height: 5.0 }, scene); bay.position.set(0, 0.03, 2.75); bay.bakeCurrentTransformIntoVertices(); bay.material = bm; parts.push(bay);
    const mats4 = []; const tmp = BABYLON.Matrix.Identity();
    spots.forEach(function (s) { mats4.push(BABYLON.Matrix.RotationY(s.h).multiply(BABYLON.Matrix.Translation(s.x, s.y, s.z))); });
    const buf = new Float32Array(mats4.length * 16); mats4.forEach(function (m, i) { m.copyToArray(buf, i * 16); });
    parts.forEach(function (m) { m.thinInstanceSetBuffer("matrix", buf, 16, true); m.thinInstanceRefreshBoundingInfo(); m.receiveShadows = true; m.alwaysSelectAsActiveMesh = true; });
    spots.forEach(function (s) { W.addCollider({ x: s.x, z: s.z, r: 0.35, kind: "pillar" }); });
    // the hub: solar canopy on steel columns, lit underneath, with a sign
    if (hub) {
      const l = hub.l, x0 = l.x - l.w / 2 + 4, x1 = x0 + 7 * 3.4, zc = l.z - l.d / 2 + 3.6, y = hub.y, H = 4.6;
      const roof = BABYLON.MeshBuilder.CreateBox("evRoof", { width: x1 - x0 + 4, height: 0.35, depth: 7.5 }, scene); roof.position.set((x0 + x1) / 2, y + H, zc); roof.material = mats.body;
      const sol = BABYLON.MeshBuilder.CreateBox("evSolar", { width: x1 - x0 + 3.6, height: 0.06, depth: 7.1 }, scene); sol.position.set((x0 + x1) / 2, y + H + 0.2, zc);
      const sm = new BABYLON.PBRMaterial("evSolarM", scene); sm.albedoColor = new C3(0.05, 0.09, 0.2); sm.metallic = 0.6; sm.roughness = 0.15; sol.material = sm;
      const strip = BABYLON.MeshBuilder.CreateBox("evStrip", { width: x1 - x0 + 3, height: 0.05, depth: 0.25 }, scene); strip.position.set((x0 + x1) / 2, y + H - 0.2, zc); strip.material = mats.led;
      for (let k = 0; k < 4; k++) { const col = BABYLON.MeshBuilder.CreateCylinder("evCol", { diameter: 0.3, height: H, tessellation: 10 }, scene); col.position.set(x0 - 1 + k * (x1 - x0 + 2) / 3, y + H / 2, zc + 3); col.material = mats.body; chunkAt(col).meshes.push(col); W.addCollider({ x: col.position.x, z: col.position.z, r: 0.3, kind: "pillar" }); }
      const st2 = new BABYLON.DynamicTexture("evSignT", { width: 1024, height: 128 }, scene, true), g = st2.getContext();
      g.fillStyle = "#0d1117"; g.fillRect(0, 0, 1024, 128); g.fillStyle = "#2ee06f"; g.font = "bold 78px Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("⚡ WOLF EV SUPERCHARGER", 512, 68); st2.update();
      const sgm = new BABYLON.StandardMaterial("evSignM", scene); sgm.diffuseTexture = st2; sgm.emissiveTexture = st2; sgm.emissiveColor = new C3(0.6, 0.6, 0.6);
      const sign = BABYLON.MeshBuilder.CreatePlane("evSign", { width: 12, height: 1.5, sideOrientation: BABYLON.Mesh.DOUBLESIDE, backUVs: new BABYLON.Vector4(1, 0, 0, 1) }, scene); sign.position.set((x0 + x1) / 2, y + H + 1.1, zc + 3.6); sign.rotation.y = Math.PI; sign.material = sgm;
      [roof, sol, strip, sign].forEach(function (m) { m.freezeWorldMatrix(); chunkAt(m).meshes.push(m); });
      W.EV_HUB = { x: (x0 + x1) / 2, z: zc };
    }
  })();
  // stop an electric car next to a charger: battery tops up, nitro refills
  // fuel and battery: petrol cars fill up at WOLF FUEL pumps, electric cars charge at EV chargers
  let evLast = 0, fuelMsgT = 0, lowWarned = false;
  function fuelKey() { const d = curCarDef(); return d ? d.id : "car"; }
  function isEV() { const d = curCarDef(); return !!(d && d.ev); }
  function fuelNow() { if (tempCar) return 100; save.fuel = save.fuel || {}; const v = save.fuel[fuelKey()]; return v === undefined ? 100 : v; }
  function setFuel(v) { save.fuel = save.fuel || {}; save.fuel[fuelKey()] = Math.max(0, Math.min(100, v)); }
  function useFuel(m) {
    if (tempCar) return;
    const f = fuelNow(), nf = f - m * 100 / 14000;
    setFuel(nf);
    if (nf < 15 && !lowWarned) { lowWarned = true; toast(isEV() ? "🔋 Battery low - find an EV charger ⚡" : "⛽ Low fuel - find a WOLF FUEL pump"); }
    if (nf <= 0 && f > 0) toast(isEV() ? "🔋 Battery empty! Crawl to a charger" : "⛽ Out of fuel! Crawl to a petrol pump");
  }
  function nearPump() {
    for (let i = 0; i < (W.gas || []).length; i++) { const g = W.gas[i]; if (Math.abs(g.x - st.x) < 11 && Math.abs(g.z - st.z) < 11) return g; }
    return null;
  }
  function nearCharger() {
    for (let i = 0; i < evSpots.length; i++) { const s = evSpots[i]; if (Math.abs(s.x - st.x) < 5 && Math.abs(s.z - st.z) < 5 && Math.abs(s.y - st.y) < 3) return s; }
    return null;
  }
  function evTick(dt) {
    const fb = document.getElementById("fuelbar"), fi = document.getElementById("fuelic");
    if (fb) { const f = fuelNow(); fb.style.width = f + "%"; fb.style.background = isEV() ? (f < 15 ? "#e33" : "#2ee06f") : (f < 15 ? "#e33" : "#f0a020"); if (fi) fi.textContent = isEV() ? "🔋" : "⛽"; }
    if (mode !== "car" || tempCar || Math.abs(st.vF || 0) > 1.5) return;
    const ev = isEV(), pump = nearPump(), chg = pump ? null : nearCharger();
    if (!pump && !chg) return;
    const msg = function (t) { if (clock - fuelMsgT > 6) { fuelMsgT = clock; toast(t); } };
    if ((pump && ev) || (chg && !ev)) { msg(ev ? "⚡ Electric car - charge it at an EV charger" : "⛽ Petrol car - fill up at a WOLF FUEL pump"); return; }
    const f = fuelNow();
    if (f >= 99.9) { if (chg && ev && clock - evLast > 8) { evLast = clock; st.n2o = 100; msg("⚡ Battery full · NITRO full"); } else msg(ev ? "🔋 Battery full" : "⛽ Tank full"); return; }
    const price = ev ? 0.5 : 1, add = Math.min(100 - f, dt * (ev ? 18 : 25));
    if (save.gold < add * price) { msg("Not enough gold to " + (ev ? "charge" : "fill up")); return; }
    save.gold -= add * price; setFuel(f + add); lowWarned = false;
    if (ev) st.n2o = Math.min(100, (st.n2o || 0) + add);
    msg(ev ? "⚡ Charging… (0.5 gold per %)" : "⛽ Filling up… (1 gold per %)");
    if (f + add >= 99.9) { save.gold = Math.floor(save.gold); writeSave(); fuelMsgT = 0; msg(ev ? "🔋 Battery 100% · NITRO full" : "⛽ Tank full - drive safe!"); }
  }
  // ---------- Toll plazas and car-park barriers: striped booms that lift by themselves when a vehicle comes ----------
  const booms = [];
  (function () {
    const C3 = BABYLON.Color3;
    const mats = { yellow: pbr("tlYel", new C3(0.95, 0.72, 0.05).toLinearSpace(), 0.45), dark: pbr("tlDark", new C3(0.12, 0.12, 0.13), 0.5, 0.3), white: pbr("tlWhite", new C3(0.92, 0.92, 0.9), 0.4),
      glass: pbr("tlGlass", new C3(0.4, 0.55, 0.6), 0.03, 0.3), uniform: pbr("tlUni", new C3(0.1, 0.14, 0.28).toLinearSpace(), 0.8), skinT: pbr("tlSkin", new C3(0.55, 0.38, 0.27).toLinearSpace(), 0.6),
      wood: pbr("tlWood", new C3(0.45, 0.3, 0.18).toLinearSpace(), 0.5), screen: new BABYLON.StandardMaterial("tlScreen", scene), steel: pbr("tlSteel", new C3(0.65, 0.67, 0.7), 0.3, 0.9), red: pbr("tlRed", new C3(0.75, 0.06, 0.06), 0.4),
      light: new BABYLON.StandardMaterial("tlLight", scene) };
    mats.light.emissiveColor = new C3(1, 0.97, 0.88); mats.light.disableLighting = true; mats.glass.alpha = 0.3; mats.glass.backFaceCulling = false;
    mats.screen.emissiveColor = new C3(0.2, 0.45, 0.8); mats.screen.disableLighting = true;
    const armT = new BABYLON.DynamicTexture("tlArmT", { width: 256, height: 16 }, scene, true), ac = armT.getContext();
    for (let k = 0; k < 8; k++) { ac.fillStyle = k % 2 ? "#ffffff" : "#d01010"; ac.fillRect(k * 32, 0, 32, 16); } armT.update();
    const armM = new BABYLON.StandardMaterial("tlArmM", scene); armM.diffuseTexture = armT; armM.specularColor = new C3(0.2, 0.2, 0.2);
    // one boom: a post with a motor box and a striped arm hinged at the post; dir = which way the arm reaches along local x
    function boom(par, px, pz, y0, len, dir, detect) {
      const post = BABYLON.MeshBuilder.CreateBox("tlPost", { width: 0.45, height: 1.1, depth: 0.45 }, scene); post.parent = par; post.position.set(px, y0 + 0.55, pz); post.material = mats.yellow;
      const piv = new BABYLON.TransformNode("tlPiv", scene); piv.parent = par; piv.position.set(px, y0 + 1.0, pz);
      const arm = BABYLON.MeshBuilder.CreateBox("tlArm", { width: len, height: 0.12, depth: 0.1, faceUV: [new BABYLON.Vector4(0, 0, len / 3, 1), new BABYLON.Vector4(0, 0, len / 3, 1), new BABYLON.Vector4(0, 0, 0.05, 1), new BABYLON.Vector4(0, 0, 0.05, 1), new BABYLON.Vector4(0, 0, len / 3, 1), new BABYLON.Vector4(0, 0, len / 3, 1)] }, scene);
      arm.parent = piv; arm.position.x = dir * len / 2; arm.material = armM;
      const tip = BABYLON.MeshBuilder.CreateBox("tlTip", { width: 0.12, height: 0.12, depth: 0.12 }, scene); tip.parent = piv; tip.position.x = dir * (len - 0.1); tip.material = mats.red;
      const b = { piv: piv, dir: dir, a: 0, detect: detect }; booms.push(b); return b;
    }
    // ----- toll plazas -----
    (W.tolls || []).forEach(function (T, ti) {
      const root = new BABYLON.TransformNode("toll" + ti, scene); root.position.set(T.x, T.y, T.z); root.rotation.y = T.h;
      const L = {}, bx = function (m, x, y, z, w, h, d) { const b = BABYLON.MeshBuilder.CreateBox("tl", { width: w, height: h, depth: d }, scene); b.position.set(x, y, z); b.parent = root; (L[m] = L[m] || []).push(b); return b; };
      const hw = T.w / 2, H = 6.2;
      bx("yellow", 0, 0.12, 0, 2.6, 0.24, 11); bx("dark", 0, 0.13, 0, 2.7, 0.2, 10.6);            // island with a yellow kerb
      // the booth: a small guard room with windows all round, a desk, a screen and a guard on a chair
      const yb = 0.26, bw = 2.2, bd = 3.6, bh = 2.6;
      bx("white", 0, yb + 0.5, 0, bw, 1.0, bd);                                                  // lower walls
      [-1, 1].forEach(function (f) { bx("white", 0, yb + 2.35, f * (bd / 2 - 0.05), bw, 0.5, 0.1); bx("white", f * (bw / 2 - 0.05), yb + 2.35, 0, 0.1, 0.5, bd); });
      [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(function (q) { bx("white", q[0] * (bw / 2 - 0.08), yb + 1.55, q[1] * (bd / 2 - 0.08), 0.16, 1.1, 0.16); });
      bx("glass", 0, yb + 1.55, -bd / 2 + 0.02, bw - 0.3, 1.1, 0.03); bx("glass", 0, yb + 1.55, bd / 2 - 0.02, bw - 0.3, 1.1, 0.03);
      bx("glass", -bw / 2 + 0.02, yb + 1.55, 0, 0.03, 1.1, bd - 0.3); bx("glass", bw / 2 - 0.02, yb + 1.55, 0, 0.03, 1.1, bd - 0.3);
      bx("dark", 0, yb + 2.7, 0, 2.8, 0.2, 4.4); bx("light", 0, yb + 2.58, 0, 0.6, 0.03, 1.2);     // roof and ceiling light
      bx("wood", 0.55, yb + 0.95, 0, 0.6, 0.06, 2.4); bx("dark", 0.75, yb + 1.25, 0.4, 0.06, 0.4, 0.6); bx("screen", 0.71, yb + 1.25, 0.4, 0.01, 0.34, 0.54);   // desk, monitor
      bx("dark", -0.35, yb + 0.5, -0.2, 0.5, 0.08, 0.5); bx("dark", -0.6, yb + 0.85, -0.2, 0.08, 0.7, 0.5); bx("steel", -0.35, yb + 0.25, -0.2, 0.06, 0.5, 0.06);   // chair
      // the guard: dark-blue uniform, cap, sitting facing the road window
      bx("uniform", -0.32, yb + 0.85, -0.2, 0.32, 0.6, 0.42); bx("uniform", -0.05, yb + 0.6, -0.33, 0.45, 0.16, 0.14); bx("uniform", -0.05, yb + 0.6, -0.07, 0.45, 0.16, 0.14);
      bx("uniform", 0.17, yb + 0.33, -0.33, 0.12, 0.5, 0.12); bx("uniform", 0.17, yb + 0.33, -0.07, 0.12, 0.5, 0.12);
      bx("uniform", -0.15, yb + 0.95, -0.47, 0.4, 0.1, 0.1); bx("uniform", -0.15, yb + 0.95, 0.07, 0.4, 0.1, 0.1);
      bx("skinT", 0.08, yb + 0.95, -0.45, 0.1, 0.08, 0.08); bx("skinT", 0.08, yb + 0.95, 0.05, 0.1, 0.08, 0.08);
      bx("skinT", -0.3, yb + 1.33, -0.2, 0.22, 0.26, 0.2); bx("uniform", -0.3, yb + 1.49, -0.2, 0.26, 0.08, 0.24); bx("dark", -0.15, yb + 1.46, -0.2, 0.12, 0.03, 0.2);   // head, cap and peak
      bx("yellow", -0.15, yb + 1.0, -0.2, 0.02, 0.06, 0.3);                                        // reflective stripe
      bx("white", 0, H, 0, T.w + 4.5, 0.7, 11); bx("light", 0, H - 0.38, 0, T.w + 3, 0.05, 0.3);  // canopy and its light
      for (let z = -4; z <= 4; z += 4) bx("light", 0, H - 0.38, z, T.w + 3, 0.05, 0.3);
      [-1, 1].forEach(function (sd) { bx("steel", sd * (hw + 1.2), H / 2, 0, 0.5, H, 0.5); });
      bx("steel", 0, H / 2 + 1.5, 0, 0.5, H - 3, 0.5);
      Object.keys(L).forEach(function (k) { root.computeWorldMatrix(true); L[k].forEach(function (b) { b.computeWorldMatrix(true); }); const m = BABYLON.Mesh.MergeMeshes(L[k], true, true); if (!m) return; m.material = mats[k]; m.receiveShadows = true; chunkAt(m).meshes.push(m); });
      // sign on both faces of the canopy
      const st2 = new BABYLON.DynamicTexture("tlSignT" + ti, { width: 1024, height: 128 }, scene, true), g = st2.getContext();
      g.fillStyle = "#0b4d2c"; g.fillRect(0, 0, 1024, 128); g.fillStyle = "#fff"; g.font = "bold 70px Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("TOLL PLAZA - " + T.name, 512, 66); st2.update();
      const sm = new BABYLON.StandardMaterial("tlSignM" + ti, scene); sm.diffuseTexture = st2; sm.emissiveTexture = st2; sm.emissiveColor = new C3(0.6, 0.6, 0.6);
      [-1, 1].forEach(function (f) { const sg = BABYLON.MeshBuilder.CreatePlane("tlSign", { width: Math.min(T.w + 2, 16), height: 2 }, scene); sg.parent = root; sg.position.set(0, H + 1.4, f * 5.52); sg.rotation.y = f > 0 ? Math.PI : 0; sg.material = sm; });
      // a boom on each side of the booth, one for each direction
      [-1, 1].forEach(function (sd) { boom(root, sd * 1.45, sd * 3.2, 0, hw - 1.7, sd, { x: T.x, z: T.z, h: T.h, side: sd, r: 22, toll: T }); });
    });
    // ----- car-park barriers at the mall garage ramp and the roof ramp -----
    const MP = W.mall && W.mall.park;
    if (MP) {
      const zl = (MP.lane.z0 + MP.lane.z1) / 2, xA = (MP.west.xa + MP.west.xb) / 2;
      [[MP.lane.x0 - 1, zl, Math.PI / 2], [xA, MP.west.zTop - 1, Math.PI]].forEach(function (q, qi) {
        const root = new BABYLON.TransformNode("pkGate" + qi, scene); root.position.set(q[0], MP.G, q[1]); root.rotation.y = q[2];
        boom(root, 4.3, 0, 0, 7.8, -1, { x: q[0], z: q[1], h: q[2], side: 0, r: 13 });
      });
    }
  })();
  let tollMsgT = 0;
  function boomTick(dt) {
    for (let i = 0; i < booms.length; i++) {
      const b = booms[i], d = b.detect;
      if (Math.abs(st.x - d.x) > 300 || Math.abs(st.z - d.z) > 300) continue;
      let want = false;
      const test = function (x, z) {
        const dx = x - d.x, dz = z - d.z; if (dx * dx + dz * dz > d.r * d.r) return false;
        if (!d.side) return true;
        const lat = dx * Math.cos(d.h) - dz * Math.sin(d.h);     // + is to the right of the road direction
        return lat * d.side > 0.5;
      };
      if ((mode === "car" || mode === "ride") && test(st.x, st.z)) want = true;
      if (!want) for (let k = 0; k < traffic.length && !want; k++) { const t = traffic[k]; if (t && t.x !== undefined && test(t.x, t.z)) want = true; }
      if (!want && mode === "foot" && test(pl.x, pl.z) && !d.side) want = false;
      const target = want ? 1.35 : 0;
      b.a += (target - b.a) * Math.min(1, dt * (want ? 3 : 1.5));
      b.piv.rotation.z = b.dir * b.a;
      if (want && d.toll && mode === "car" && clock - tollMsgT > 20 && Math.hypot(st.x - d.x, st.z - d.z) < 9) { tollMsgT = clock; toast("🛣 " + d.toll.name + " TOLL PLAZA - auto pass (FASTag coming soon)"); }
    }
  }
  // ---------- Luxury car showroom (glass, steel, interior) ----------
  await stage("Showroom...");
  (function () {
    const S = W.showroom;
    const x0 = S.x - S.w / 2, x1 = S.x + S.w / 2, z0 = S.z - S.d / 2, z1 = S.z + S.d / 2;
    const glass = new BABYLON.PBRMaterial("srGlass", scene);
    glass.albedoColor = new BABYLON.Color3(0.55, 0.68, 0.75); glass.metallic = 0.1; glass.roughness = 0.02;
    glass.alpha = 0.28; glass.backFaceCulling = false;
    const steel = pbr("srSteel", new BABYLON.Color3(0.18, 0.19, 0.21), 0.3, 0.9);
    const floorMat = pbr("srFloor", new BABYLON.Color3(0.92, 0.92, 0.9), 0.08, 0.0);   // polished stone, shows reflections
    usePh(floorMat, "marble_01", 6, 4.5);
    floorMat.roughness = 0.07; floorMat.environmentIntensity = 1.1;
    const white = pbr("srWhite", new BABYLON.Color3(0.95, 0.95, 0.95), 0.4);
    const dark = pbr("srDark", new BABYLON.Color3(0.07, 0.07, 0.08), 0.3, 0.2);
    const lightM = pbr("srLight", new BABYLON.Color3(1, 1, 1), 0.3); lightM.emissiveColor = new BABYLON.Color3(1, 0.97, 0.9);
    const H = S.h;
    const floor = BABYLON.MeshBuilder.CreateGround("srFloorM", { width: S.w, height: S.d }, scene);
    floor.position.set(S.x, 0.2, S.z); floor.material = floorMat; floor.receiveShadows = true;
    const roof = BABYLON.MeshBuilder.CreateBox("srRoof", { width: S.w + 6, height: 1.2, depth: S.d + 6 }, scene);
    roof.position.set(S.x, H + 0.6, S.z); roof.material = white;
    const ceil = BABYLON.MeshBuilder.CreatePlane("srCeil", { width: S.w, height: S.d }, scene);
    ceil.rotation.x = -Math.PI / 2; ceil.position.set(S.x, H - 0.05, S.z); ceil.material = white;
    // glass walls (east side has a wide drive-in door)
    const walls = [];
    function wall(x, z, w, d) { const g = BABYLON.MeshBuilder.CreateBox("srWall", { width: w, height: H, depth: d }, scene); g.position.set(x, H / 2 + 0.2, z); walls.push(g); }
    wall(S.x, z0, S.w, 0.15); wall(S.x, z1, S.w, 0.15); wall(x0, S.z, 0.15, S.d);
    const seg = (S.d - S.door) / 2;
    wall(x1, z0 + seg / 2, 0.15, seg); wall(x1, z1 - seg / 2, 0.15, seg);
    const glassAll = BABYLON.Mesh.MergeMeshes(walls, true, true); glassAll.material = glass;
    // steel frame (mullions)
    const frame = [];
    for (let x = x0; x <= x1 + 0.1; x += 8) [z0, z1].forEach(function (z) { const b = BABYLON.MeshBuilder.CreateBox("mul", { width: 0.35, height: H, depth: 0.35 }, scene); b.position.set(x, H / 2 + 0.2, z); frame.push(b); });
    for (let z = z0; z <= z1 + 0.1; z += 8) [x0, x1].forEach(function (x) {
      if (x === x1 && Math.abs(z - S.z) < S.door / 2) return;
      const b = BABYLON.MeshBuilder.CreateBox("mul", { width: 0.35, height: H, depth: 0.35 }, scene); b.position.set(x, H / 2 + 0.2, z); frame.push(b);
    });
    const door = BABYLON.MeshBuilder.CreateBox("doorTop", { width: 0.6, height: 2.5, depth: S.door + 1 }, scene); door.position.set(x1, H - 1, S.z); frame.push(door);
    const frameAll = BABYLON.Mesh.MergeMeshes(frame, true, true); frameAll.material = steel;
    // ceiling light panels
    const lights = [];
    for (let i = 0; i < 6; i++) for (let k = 0; k < 4; k++) { const l = BABYLON.MeshBuilder.CreateBox("srL", { width: 6, height: 0.1, depth: 1.2 }, scene); l.position.set(x0 + 10 + i * 15, H - 0.15, z0 + 9 + k * 15); lights.push(l); }
    const lightAll = BABYLON.Mesh.MergeMeshes(lights, true, true); lightAll.material = lightM;
    // display turntables with a glowing ring
    const ringM = pbr("srRing", new BABYLON.Color3(1, 1, 1), 0.3); ringM.emissiveColor = new BABYLON.Color3(0.9, 0.75, 0.35);
    W.showroomPods.forEach(function (p) {
      const pod = BABYLON.MeshBuilder.CreateCylinder("pod", { diameter: 8, height: 0.35, tessellation: 40 }, scene); pod.position.set(p.x, 0.37, p.z); pod.material = dark;
      const ring = BABYLON.MeshBuilder.CreateTorus("podRing", { diameter: 8, thickness: 0.12, tessellation: 40 }, scene); ring.position.set(p.x, 0.55, p.z); ring.material = ringM;
    });
    // reception desk, sofas and plants
    const desk = BABYLON.MeshBuilder.CreateBox("desk", { width: 3, height: 1.1, depth: 9 }, scene); desk.position.set(x0 + 8, 0.75, S.z); desk.material = white;
    const deskTop = BABYLON.MeshBuilder.CreateBox("deskTop", { width: 3.4, height: 0.1, depth: 9.4 }, scene); deskTop.position.set(x0 + 8, 1.35, S.z); deskTop.material = dark;
    const sofaM = pbr("sofa", new BABYLON.Color3(0.35, 0.22, 0.14), 0.7);
    [[x0 + 6, z0 + 6], [x0 + 6, z1 - 6]].forEach(function (p) {
      const so = BABYLON.MeshBuilder.CreateBox("sofa", { width: 2, height: 0.9, depth: 5 }, scene); so.position.set(p[0], 0.65, p[1]); so.material = sofaM;
    });
    const potM = pbr("pot", new BABYLON.Color3(0.15, 0.15, 0.16), 0.5);
    const bushM = pbr("bushM", new BABYLON.Color3(0.15, 0.32, 0.12), 0.8); try { usePh(bushM, "aerial_grass_rock", 3, 3, 0.8); bushM.albedoColor = new BABYLON.Color3(0.5, 0.85, 0.42); } catch (e) { /* */ }
    [[x0 + 2, z0 + 2], [x0 + 2, z1 - 2], [x1 - 2, z0 + 2], [x1 - 2, z1 - 2]].forEach(function (p) {
      const pot = BABYLON.MeshBuilder.CreateCylinder("pot", { diameter: 1.2, height: 1, tessellation: 12 }, scene); pot.position.set(p[0], 0.7, p[1]); pot.material = potM;
      const bush = BABYLON.MeshBuilder.CreateIcoSphere("bush", { radius: 1.1, subdivisions: 4 }, scene); bush.position.set(p[0], 1.9, p[1]); bush.material = bushM;
    });
    // sign on the roof edge
    const signTex = new BABYLON.DynamicTexture("srSign", { width: 1024, height: 160 }, scene, true);
    signTex.drawText("WOLF MOTORS", null, 120, "bold 110px sans-serif", "#ffffff", "#0d0f12", true);
    const signM = new BABYLON.StandardMaterial("srSignM", scene); signM.diffuseTexture = signTex; signM.emissiveColor = new BABYLON.Color3(0.8, 0.8, 0.8);
    const sign = BABYLON.MeshBuilder.CreatePlane("srSignP", { width: 34, height: 5.3 }, scene);
    sign.position.set(x1 + 3.2, H + 3.2, S.z); sign.rotation.y = -Math.PI / 2; sign.material = signM;
    // driveway from the door to the street
    const drive = BABYLON.MeshBuilder.CreateGround("drive", { width: 16, height: S.door }, scene);
    drive.position.set(x1 + 8, 0.19, S.z); drive.material = crossMat;
  })();

  // ---------- Gun shop building ----------
  (function () {
    const G = W.gunshop, H = G.h;
    const x0 = G.x - G.w / 2, x1 = G.x + G.w / 2, z0 = G.z - G.d / 2, z1 = G.z + G.d / 2;
    const brick = pbr("gsBrick", new BABYLON.Color3(0.45, 0.4, 0.36), 0.85);
    usePh(brick, "brick_wall_02", 6, 1.5, 0.6);
    const darkG = pbr("gsDark", new BABYLON.Color3(0.08, 0.08, 0.09), 0.4, 0.3);
    const glassG = new BABYLON.PBRMaterial("gsGlass", scene); glassG.albedoColor = new BABYLON.Color3(0.3, 0.4, 0.45); glassG.alpha = 0.3; glassG.roughness = 0.05; glassG.metallic = 0.2;
    const walls = [];
    function wall(x, z, w, d) { const b = BABYLON.MeshBuilder.CreateBox("gsw", { width: w, height: H, depth: d }, scene); b.position.set(x, H / 2 + 0.15, z); walls.push(b); }
    wall(G.x, z0, G.w, 0.5); wall(x0, G.z, 0.5, G.d); wall(x1, G.z, 0.5, G.d);
    const sw = (G.w - 5) / 2;
    const top = BABYLON.MeshBuilder.CreateBox("gstop", { width: G.w, height: H - 4, depth: 0.5 }, scene); top.position.set(G.x, 4 + (H - 4) / 2 + 0.15, z1); walls.push(top);
    const wm = BABYLON.Mesh.MergeMeshes(walls, true, true); wm.material = brick; wm.receiveShadows = true;
    [x0 + sw / 2, x1 - sw / 2].forEach(function (x) { const g = BABYLON.MeshBuilder.CreateBox("gsgl", { width: sw, height: 4, depth: 0.12 }, scene); g.position.set(x, 2.15, z1); g.material = glassG; });
    const roof = BABYLON.MeshBuilder.CreateBox("gsroof", { width: G.w + 1, height: 0.5, depth: G.d + 1 }, scene); roof.position.set(G.x, H + 0.4, G.z); roof.material = darkG;
    const floor = BABYLON.MeshBuilder.CreateGround("gsfloor", { width: G.w, height: G.d }, scene); floor.position.set(G.x, 0.17, G.z); floor.material = darkG;
    const counter = BABYLON.MeshBuilder.CreateBox("gscounter", { width: 20, height: 1.1, depth: 2 }, scene); counter.position.set(G.x, 0.7, G.z - 5); counter.material = darkG;
    const lampM = pbr("gsLamp", new BABYLON.Color3(1, 1, 1), 0.3); lampM.emissiveColor = new BABYLON.Color3(1, 0.95, 0.85);
    for (let i = 0; i < 3; i++) { const l = BABYLON.MeshBuilder.CreateBox("gsl", { width: 6, height: 0.1, depth: 1 }, scene); l.position.set(x0 + 6 + i * 12, H - 0.1, G.z); l.material = lampM; }
    // gun racks on the back wall
    const rackM = pbr("gsRack", new BABYLON.Color3(0.3, 0.2, 0.12), 0.7);
    for (let i = 0; i < 6; i++) {
      const r = BABYLON.MeshBuilder.CreateBox("rack", { width: 4, height: 2.4, depth: 0.2 }, scene); r.position.set(x0 + 4 + i * 5.6, 2.6, z0 + 0.4); r.material = rackM;
      for (let k = 0; k < 3; k++) { const g = BABYLON.MeshBuilder.CreateBox("rg", { width: 3, height: 0.12, depth: 0.1 }, scene); g.position.set(x0 + 4 + i * 5.6, 1.8 + k * 0.7, z0 + 0.55); g.material = darkG; }
    }
    const st2 = new BABYLON.DynamicTexture("gsSign", { width: 512, height: 128 }, scene, true);
    st2.drawText("WOLF ARMS", null, 96, "bold 88px sans-serif", "#ffdd55", "#1a1a1a", true);
    const sm = new BABYLON.StandardMaterial("gsSignM", scene); sm.diffuseTexture = st2; sm.emissiveColor = new BABYLON.Color3(0.7, 0.7, 0.7);
    const sign = BABYLON.MeshBuilder.CreatePlane("gsSignP", { width: 16, height: 4 }, scene);
    sign.position.set(G.x, H + 2.6, z1 + 0.3); sign.rotation.y = Math.PI; sign.material = sm;
  })();

  // ---------- Villa pools ----------
  W.pools.forEach(function (p) {
    const rim = BABYLON.MeshBuilder.CreateBox("poolRim", { width: p.w + 1.6, height: 0.3, depth: p.d + 1.6 }, scene);
    rim.position.set(p.x, W.VILLA.h + 0.15, p.z); rim.material = walkMat;
    const wtr = BABYLON.MeshBuilder.CreateGround("pool", { width: p.w, height: p.d }, scene);
    wtr.position.set(p.x, W.VILLA.h + 0.32, p.z);
    const pm = pbr("poolW", new BABYLON.Color3(0.1, 0.55, 0.75), 0.05); pm.emissiveColor = new BABYLON.Color3(0.02, 0.12, 0.16);
    wtr.material = pm;
    W.addCollider({ x: p.x, z: p.z, hw: p.w / 2 + 0.8, hd: p.d / 2 + 0.8, kind: "building" });
  });

  // ---------- Speed bumps (yellow and black) ----------
  (function () {
    const t = noiseTex("bumpTex", 128, [30, 30, 30], 10, function (ctx) { ctx.fillStyle = "#e0b000"; for (let i = 0; i < 4; i++) ctx.fillRect(i * 32, 0, 16, 128); });
    const m = new BABYLON.PBRMaterial("bumpMat", scene); m.albedoTexture = t; m.roughness = 0.7; m.metallic = 0;
    W.bumps.forEach(function (b) {
      const c = BABYLON.MeshBuilder.CreateBox("bump", { width: b.len, height: 0.13, depth: 1.5 }, scene);
      c.rotation.y = b.axis === 0 ? 0 : Math.PI / 2;
      c.position.set(b.x, W.cityH(b.x, b.z) + 0.07, b.z);
      t.uScale = 3;
      c.material = m;
    });
  })();

  // ---------- Breakable props ----------
  const propMeshes = {};
  (function () {
    const orange = pbr("cone", new BABYLON.Color3(0.95, 0.35, 0.05), 0.6);
    const whiteB = pbr("coneW", new BABYLON.Color3(0.95, 0.95, 0.95), 0.6);
    const binM = pbr("bin", new BABYLON.Color3(0.15, 0.3, 0.2), 0.5, 0.4);
    const woodM = pbr("wood", new BABYLON.Color3(0.45, 0.3, 0.18), 0.8);
    const barM = new BABYLON.PBRMaterial("barrierM", scene);
    barM.albedoTexture = noiseTex("barTex", 128, [230, 230, 230], 8, function (ctx) { ctx.fillStyle = "#d02020"; for (let i = 0; i < 4; i++) ctx.fillRect(i * 32, 0, 16, 128); });
    barM.roughness = 0.6;
    function merged(parts) { const m = BABYLON.Mesh.MergeMeshes(parts, true, true, undefined, false, true); m.isVisible = false; return m; }
    const c1 = BABYLON.MeshBuilder.CreateCylinder("c", { height: 0.75, diameterTop: 0.06, diameterBottom: 0.38, tessellation: 10 }, scene); c1.position.y = 0.4; c1.material = orange;
    const c2 = BABYLON.MeshBuilder.CreateCylinder("c2", { height: 0.12, diameterTop: 0.24, diameterBottom: 0.27, tessellation: 10 }, scene); c2.position.y = 0.45; c2.material = whiteB;
    const c3 = BABYLON.MeshBuilder.CreateBox("cb", { width: 0.5, height: 0.04, depth: 0.5 }, scene); c3.position.y = 0.02; c3.material = orange;
    propMeshes.cone = merged([c1, c2, c3]);
    const b1 = BABYLON.MeshBuilder.CreateCylinder("bin", { height: 1, diameterTop: 0.6, diameterBottom: 0.5, tessellation: 12 }, scene); b1.position.y = 0.5; b1.material = binM;
    propMeshes.bin = merged([b1]);
    const s1 = BABYLON.MeshBuilder.CreateBox("seat", { width: 1.8, height: 0.08, depth: 0.5 }, scene); s1.position.y = 0.45; s1.material = woodM;
    const s2 = BABYLON.MeshBuilder.CreateBox("back", { width: 1.8, height: 0.45, depth: 0.06 }, scene); s2.position.set(0, 0.75, -0.22); s2.material = woodM;
    const s3 = BABYLON.MeshBuilder.CreateBox("legs", { width: 1.6, height: 0.42, depth: 0.4 }, scene); s3.position.y = 0.21; s3.scaling.set(1, 1, 0.2); s3.material = binM;
    propMeshes.bench = merged([s1, s2, s3]);
    const r1 = BABYLON.MeshBuilder.CreateBox("bar", { width: 2.2, height: 0.35, depth: 0.12 }, scene); r1.position.y = 0.85; r1.material = barM;
    const r2 = BABYLON.MeshBuilder.CreateBox("barL", { width: 0.1, height: 0.9, depth: 0.5 }, scene); r2.position.set(-0.9, 0.45, 0); r2.material = binM;
    const r3 = r2.clone("barR"); r3.position.x = 0.9;
    propMeshes.barrier = merged([r1, r2, r3]);
  })();
  W.props.forEach(function (pr, i) {
    const inst = propMeshes[pr.type].createInstance("prop" + i);
    inst.position.set(pr.x, W.groundH(pr.x, pr.z), pr.z);
    inst.rotation.y = pr.rot * Math.PI / 2;
    pr.inst = inst; pr.broken = false;
    chunkOf(pr.x, pr.z).meshes.push(inst);
  });
  const flying = [];
  function knock(pr, vx, vz, sp) {
    if (pr.broken) return;
    pr.broken = true;
    const m = pr.inst;
    m.rotationQuaternion = BABYLON.Quaternion.FromEulerAngles(m.rotation.x, m.rotation.y, m.rotation.z);
    flying.push({ m: m, vx: vx * 0.9 + (Math.random() - 0.5) * 2, vz: vz * 0.9 + (Math.random() - 0.5) * 2, vy: 2 + sp * 0.15,
      ax: new BABYLON.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), w: 4 + sp * 0.3, t: 0 });
    crashSound(Math.min(1, sp / 30) * 0.5);
  }
  function updateFlying(dt) {
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i];
      f.t += dt;
      f.vy -= 14 * dt;
      f.m.position.x += f.vx * dt; f.m.position.z += f.vz * dt; f.m.position.y += f.vy * dt;
      f.m.rotationQuaternion = BABYLON.Quaternion.RotationAxis(f.ax, f.w * dt).multiply(f.m.rotationQuaternion);
      const gy = W.groundH(f.m.position.x, f.m.position.z) + 0.15;
      if (f.m.position.y < gy) {
        f.m.position.y = gy; f.vy = -f.vy * 0.3; f.vx *= 0.6; f.vz *= 0.6; f.w *= 0.6;
        if (Math.abs(f.vy) < 0.5 && Math.hypot(f.vx, f.vz) < 0.3) flying.splice(i, 1);
      }
      if (f.t > 6) flying.splice(i, 1);
    }
  }

  // ---------- Code-made towers ----------
  await stage("Imaaratein...");
  // facade styles: glass curtain wall, stone with punched windows, dark glass with fins, brick
  const towerStyles = [
    { base: "#4d6f8c", win: "#9fc6df", frame: "#d8e2ea", band: "#3d5a73", lit: 0.12, metal: 0.65, rough: 0.12, kind: "curtain" },
    { base: "#cfc6b4", win: "#2b3644", frame: "#efe9dd", band: "#b8ae9a", lit: 0.16, metal: 0.05, rough: 0.6, kind: "punched" },
    { base: "#46566a", win: "#86a6c4", frame: "#26303a", band: "#36414d", lit: 0.14, metal: 0.12, rough: 0.35, kind: "fins" },
    { base: "#8f4a36", win: "#26303a", frame: "#e6dccb", band: "#7a3d2c", lit: 0.2, metal: 0.05, rough: 0.7, kind: "punched" }
  ];
  const nightMats = [];
  // curtain-wall towers: real-looking reflective glass in aluminium frames, spandrel bands between floors,
  // blinds at different heights and faint office lights behind the glass (4 panels x 2 floors per picture)
  function glassOfficeTex(name, night) {
    const S = 1024, tex = new BABYLON.DynamicTexture(name, { width: S, height: S }, scene, true), c = tex.getContext();
    const cw = S / 4, ch = S / 2, sp = ch * 0.18;                       // spandrel (opaque band at the floor slab)
    for (let fy = 0; fy < 2; fy++) for (let wx = 0; wx < 4; wx++) {
      const x0 = wx * cw, y0 = fy * ch, gh = ch - sp;
      // glass: sky reflection, lighter at the top, slightly different tint per pane
      const t = Math.random() * 14;
      const g = c.createLinearGradient(x0, y0, x0 + cw * 0.3, y0 + gh);
      if (night) { g.addColorStop(0, "#1c2632"); g.addColorStop(1, "#0d131b"); }
      else { g.addColorStop(0, "rgb(" + (150 + t) + "," + (176 + t) + "," + (198 + t) + ")"); g.addColorStop(0.55, "rgb(" + (92 + t) + "," + (116 + t) + "," + (138 + t) + ")"); g.addColorStop(1, "rgb(" + (70 + t) + "," + (88 + t) + "," + (106 + t) + ")"); }
      c.fillStyle = g; c.fillRect(x0, y0, cw, gh);
      const lit = night ? Math.random() < 0.45 : Math.random() < 0.6;
      if (lit) {
        // the office behind: a soft warm/cool glow, ceiling light rows seen through the glass
        c.fillStyle = night ? "rgba(255,226,170,0.75)" : "rgba(235,240,245,0.16)"; c.fillRect(x0 + 6, y0 + gh * 0.12, cw - 12, gh * 0.88);
        c.fillStyle = night ? "rgba(255,250,230,0.9)" : "rgba(255,255,255,0.28)";
        for (let l = 0; l < 3; l++) c.fillRect(x0 + cw * (0.08 + l * 0.32), y0 + gh * 0.06, cw * 0.22, 4);
        if (Math.random() < 0.5) { c.fillStyle = night ? "rgba(40,30,20,0.55)" : "rgba(40,50,60,0.18)"; c.fillRect(x0 + cw * (0.15 + Math.random() * 0.4), y0 + gh * 0.62, cw * 0.3, gh * 0.12); }   // desk / furniture shadow
      }
      // blinds pulled down to a random height
      const bl = Math.random() < 0.55 ? gh * (0.1 + Math.random() * 0.6) : 0;
      if (bl) { c.fillStyle = night ? (lit ? "rgba(230,210,170,0.9)" : "rgba(60,64,70,0.9)") : "rgba(214,218,220,0.82)"; c.fillRect(x0 + 4, y0, cw - 8, bl); c.fillStyle = "rgba(0,0,0,0.06)"; for (let k = 0; k < bl; k += 6) c.fillRect(x0 + 4, y0 + k, cw - 8, 1); }
      // diagonal reflection streak
      if (!night) { c.fillStyle = "rgba(255,255,255,0.07)"; c.beginPath(); c.moveTo(x0 + cw * 0.55, y0); c.lineTo(x0 + cw * 0.8, y0); c.lineTo(x0 + cw * 0.35, y0 + gh); c.lineTo(x0 + cw * 0.1, y0 + gh); c.fill(); }
      // spandrel panel and aluminium mullions / transoms
      c.fillStyle = night ? "#171b20" : "#3e4852"; c.fillRect(x0, y0 + gh, cw, sp);
      c.fillStyle = night ? "#2a3038" : "#b9c0c6"; c.fillRect(x0, y0, 6, ch); c.fillRect(x0, y0 + gh - 3, cw, 6); c.fillRect(x0, y0 + ch - 3, cw, 3);
      c.fillStyle = night ? "#22272e" : "#9ea6ad"; c.fillRect(x0 + cw / 2 - 2, y0, 4, gh);
    }
    tex.update(); return tex;
  }
  const towerMats = towerStyles.map(function (st, i) {
    const m = new BABYLON.PBRMaterial("tower" + i, scene);
    if (st.kind === "curtain") {
      const dayT = glassOfficeTex("towerGlassDay", false), nightT = glassOfficeTex("towerGlassNight", true);
      [dayT, nightT].forEach(function (t) { t.wrapU = t.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE; });
      m.albedoTexture = dayT; m.metallic = 0.55; m.roughness = 0.14; m.environmentIntensity = 0.9;     // reflective glass
      m.emissiveTexture = dayT; m.emissiveColor = new BABYLON.Color3(0.06, 0.06, 0.06);
      m._dayEm = dayT; m._nightEm = nightT; m._glassOffice = true;
      nightMats.push(m);
      return m;
    }
    const tex = new BABYLON.DynamicTexture("towerTex" + i, { width: 256, height: 256 }, scene, true);
    const ctx = tex.getContext();
    ctx.fillStyle = st.base; ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 8; y++) {
      ctx.fillStyle = st.band; ctx.fillRect(0, y * 32, 256, st.kind === "curtain" ? 4 : 7);       // floor slab band
      for (let x = 0; x < 4; x++) {
        const lit = Math.random() < st.lit;
        const wx = x * 64 + (st.kind === "punched" ? 10 : 3), ww = st.kind === "punched" ? 44 : 58, wy = y * 32 + (st.kind === "punched" ? 9 : 5), wh = st.kind === "punched" ? 19 : 26;
        const gr = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh); gr.addColorStop(0, lit ? "#f2e2a8" : st.win); gr.addColorStop(1, lit ? "#d9c07a" : "#1d2733");
        ctx.fillStyle = gr; ctx.fillRect(wx, wy, ww, wh);
        ctx.fillStyle = st.frame; ctx.fillRect(wx + ww / 2 - 1, wy, 2, wh);                    // mullion
        if (st.kind === "punched") { ctx.fillRect(wx - 2, wy + wh, ww + 4, 3); }                  // sill
        if (st.kind === "fins") { ctx.fillStyle = "#0d1014"; ctx.fillRect(x * 64, y * 32, 5, 32); }
      }
    }
    tex.update();
    m.albedoTexture = tex; m.metallic = st.metal; m.roughness = st.rough;
    m.emissiveTexture = tex; m.emissiveColor = new BABYLON.Color3(0.14, 0.14, 0.14);     // shaded sides never turn pitch black
    // night: a second picture with only the lit windows (offices and flats with the lights on)
    const nt = new BABYLON.DynamicTexture("towerNight" + i, { width: 256, height: 256 }, scene, true), nc = nt.getContext();
    nc.fillStyle = "#000"; nc.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) {
      if (Math.random() > 0.45) continue;
      const wx = x * 64 + (st.kind === "punched" ? 10 : 3), ww = st.kind === "punched" ? 44 : 58, wy = y * 32 + (st.kind === "punched" ? 9 : 5), wh = st.kind === "punched" ? 19 : 26;
      nc.fillStyle = ["#ffd98a", "#fff1c8", "#cfe6ff", "#ffc46b"][Math.floor(Math.random() * 4)]; nc.fillRect(wx, wy, ww, wh);
    }
    nt.update();
    [tex, nt].forEach(function (t) { t.wrapU = t.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 8; });   // windows repeat over the whole tower (they were stretched before)
    m._dayEm = tex; m._nightEm = nt;
    nightMats.push(m);
    return m;
  });
  // photo facades (ambientCG, CC0): real glass curtain walls and office fronts instead of drawn windows.
  // Each picture covers about 18-24 m x 28-31 m of building; the tower faces repeat it (12 m x 6-7 m per UV unit).
  (function () {
    if (params.get("photofac") === "0") return;
    const FAC = [
      { c: "facade006", n: "facade006", mr: "facade006", night: "facade009", u: 12 / 18, v: 7 / 28 },   // curtain: green glass, white floor bands
      { c: "facade002", n: "facade001", mr: "facade001", night: "facade010", u: 12 / 24, v: 6 / 31 },   // dark glass with stone panels
      { c: "facade001", n: "facade001", mr: "facade001", night: "facade007", u: 12 / 22, v: 6 / 31 },   // dark glass grid
      { c: "facade003", n: "facade001", mr: "facade001", night: "facade008", u: 12 / 24, v: 6 / 31 }    // glass with warm panels
    ];
    const T = function (f, u, v) { const t = new BABYLON.Texture("models/tex/" + f + ".jpg", scene, false, true, BABYLON.Texture.TRILINEAR_SAMPLINGMODE); t.uScale = u; t.vScale = v; t.wrapU = t.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 8; return t; };
    towerMats.forEach(function (m, i) {
      const F = FAC[i]; if (!F) return;
      try {
        const col = T(F.c + "_color", F.u, F.v), nit = T(F.night + "_color", F.u, F.v);
        m.albedoTexture = col; m.albedoColor = new BABYLON.Color3(1, 1, 1);
        if (QUALITY[quality].res >= 0.6) { const nb = T(F.n + "_normalgl", F.u, F.v); m.bumpTexture = nb; m.invertNormalMapY = false; m.bumpTexture.level = 0.8; }
        const mr = T(F.mr + "_mr", F.u, F.v); m.metallicTexture = mr; m.useRoughnessFromMetallicTextureGreen = true; m.useMetallnessFromMetallicTextureBlue = true; m.useRoughnessFromMetallicTextureAlpha = false;
        m.metallic = 1; m.roughness = 1; m.environmentIntensity = 1.0;
        m.emissiveTexture = col; m._dayEm = col; m._nightEm = nit; m._glassOffice = true; m.emissiveColor = new BABYLON.Color3(0.06, 0.06, 0.06);
      } catch (e) { /* keep the drawn facade */ }
    });
  })();
  const lobbyM = pbr("lobbyGlass", new BABYLON.Color3(0.05, 0.065, 0.07), 0.04, 0.35); lobbyM.emissiveColor = new BABYLON.Color3(0.2, 0.16, 0.1); lobbyM.environmentIntensity = 0.7;   // dark tinted lobby glass with warm light inside (no pale blue band)
  const crownM = pbr("towerCrown", new BABYLON.Color3(0.82, 0.82, 0.8), 0.6); usePh(crownM, "concrete_wall_008", 2, 1);
  const roofBoxM = pbr("roofBox", new BABYLON.Color3(0.6, 0.62, 0.64), 0.5, 0.5);
  const beaconM = pbr("beacon", new BABYLON.Color3(1, 0.1, 0.1), 0.3); beaconM.emissiveColor = new BABYLON.Color3(1, 0.15, 0.1);
  const towerGroups = [[], [], [], []], extras = { lobby: [], crown: [], roofbox: [], beacon: [], dark: [], mull: [], core: [], slab: [], desk: [], doorLit: [] };
  const glassTowers = params.get("glasstw") !== "0", TINTS = [[0.08, 0.16, 0.22], [0.07, 0.17, 0.13], [0.2, 0.14, 0.08], [0.16, 0.17, 0.19], [0.05, 0.15, 0.18], [0.12, 0.12, 0.14]];
  const glassGroups = TINTS.map(function () { return []; }); let shaftTint = 0;
  const fu = function (a, b) { return new BABYLON.Vector4(0, 0, a / 12, b / 6); };
  const roofUV = new BABYLON.Vector4(0, 0, 0.05, 0.05);
  const fu0 = function (a, b) { return new BABYLON.Vector4(0, 0, a / 12, b / 7); };
  function shaft(style, w, h, d, x, y, z) {
    const F0 = towerStyles[style].kind === "curtain" ? fu0 : fu;
    // each face starts at a different place in the facade photo, so neighbouring towers never look copy-pasted
    const F = function (a2, b2) { const v = F0(a2, b2), ou = Math.floor(Math.random() * 7) * 0.37, ov = Math.floor(Math.random() * 5) * 0.29; return new BABYLON.Vector4(v.x + ou, v.y + ov, v.z + ou, v.w + ov); };
    const b = BABYLON.MeshBuilder.CreateBox("tw", { width: w, height: h, depth: d, faceUV: [F(w, h), F(w, h), F(d, h), F(d, h), roofUV, roofUV] }, scene);
    b.position.set(x, y + h / 2, z);
    // real glass towers: tinted see-through glass, and behind it the offices (lit ceilings, floors, desks, lift core)
    if (glassTowers) {
      glassGroups[shaftTint].push(b);
      plainBox(extras.core, w * 0.34, h, d * 0.34, x, y, z);
      for (let yy = y; yy < y + h - 1; yy += 3.6) {
        plainBox(extras.slab, w - 0.5, 0.32, d - 0.5, x, yy + 3.25, z);                             // ceiling with light panels
      }
    } else towerGroups[style].push(b);
    // light facade relief: a ledge every second storey on stone towers (glass towers show their floors through the glass)
    if (!glassTowers && towerStyles[style].kind === "punched") for (let yy = y + 7.2; yy < y + h - 1; yy += 7.2) {
      const lb = BABYLON.MeshBuilder.CreateBox("ledge", { width: w + 0.5, height: 0.28, depth: d + 0.5 }, scene); lb.position.set(x, yy, z); extras.crown.push(lb);
    }
  }
  function plainBox(list, w, h, d, x, y, z) { const b = BABYLON.MeshBuilder.CreateBox("tx", { width: w, height: h, depth: d }, scene); b.position.set(x, y + h / 2, z); list.push(b); return b; }
  W.towers.forEach(function (t, ti) {
    const g = (t.y || 0) + 0.15, LOB = 6;
    shaftTint = (ti * 7 + t.style) % TINTS.length;
    plainBox(extras.crown, t.w + 0.6, 3.2, t.d + 0.6, t.x, g - 3, t.z);                       // base plinth (hides slopes)
    plainBox(extras.lobby, t.w - 1.6, LOB, t.d - 1.6, t.x, g, t.z);                            // glass lobby, set back
    plainBox(extras.crown, t.w + 0.4, 0.8, t.d + 0.4, t.x, g + LOB, t.z);                      // podium band
    const tall = t.h > 60, h1 = tall ? (t.h - LOB) * 0.68 : t.h - LOB;
    shaft(t.style, t.w, h1, t.d, t.x, g + LOB + 0.8, t.z);
    let top = g + LOB + 0.8 + h1, tw = t.w, td = t.d;
    if (tall) {                                                                                  // setback upper tower
      plainBox(extras.crown, tw + 0.3, 0.8, td + 0.3, t.x, top, t.z); top += 0.8;
      tw = t.w * 0.72; td = t.d * 0.72;
      const h2 = t.h - LOB - h1 - 0.8; shaft(t.style, tw, h2, td, t.x, top, t.z); top += h2;
    }
    if (t.style === 2) [-1, 1].forEach(function (sx) { [-1, 1].forEach(function (sz) { plainBox(extras.dark, 0.6, top - g - LOB, 0.6, t.x + sx * (t.w / 2 + 0.1), g + LOB, t.z + sz * (t.d / 2 + 0.1)); }); });
    plainBox(extras.crown, tw + 0.4, 1.6, td + 0.4, t.x, top, t.z);                            // parapet / crown
    plainBox(extras.roofbox, tw * 0.35, 2.4, td * 0.3, t.x - tw * 0.15, top + 1.6, t.z + td * 0.1);   // lift room
    plainBox(extras.roofbox, 3, 1.4, 2.2, t.x + tw * 0.25, top + 1.6, t.z - td * 0.2);
    if (t.h >= 76) { const ant = BABYLON.MeshBuilder.CreateCylinder("ant", { diameter: 0.4, height: 14, tessellation: 6 }, scene); ant.position.set(t.x, top + 8.6, t.z); extras.roofbox.push(ant);
      const bc = BABYLON.MeshBuilder.CreateSphere("bcn", { diameter: 0.9, segments: 6 }, scene); bc.position.set(t.x, top + 15.8, t.z); extras.beacon.push(bc); }
    // entrance canopy on the side that faces the nearest street
    const fx = Math.abs(t.x - W.cityLines.reduce(function (a2, b2) { return Math.abs(b2 - t.x) < Math.abs(a2 - t.x) ? b2 : a2; })), fz = Math.abs(t.z - W.cityLines.reduce(function (a2, b2) { return Math.abs(b2 - t.z) < Math.abs(a2 - t.z) ? b2 : a2; }));
    if (fx < fz) { const sx = Math.sign(W.cityLines.reduce(function (a2, b2) { return Math.abs(b2 - t.x) < Math.abs(a2 - t.x) ? b2 : a2; }) - t.x); plainBox(extras.dark, 3, 0.35, 8, t.x + sx * (t.w / 2 + 1.4), g + 3.6, t.z);
      const fxp = t.x + sx * (t.w / 2 - 0.75);                                                     // glass entrance doors with a steel frame and a lit strip
      plainBox(extras.mull, 0.3, 3.1, 0.2, fxp, g, t.z - 2.6); plainBox(extras.mull, 0.3, 3.1, 0.2, fxp, g, t.z + 2.6); plainBox(extras.mull, 0.3, 0.25, 5.4, fxp, g + 3.0, t.z); plainBox(extras.mull, 0.32, 3.0, 0.1, fxp, g, t.z);
      plainBox(extras.doorLit, 0.1, 0.12, 6.5, t.x + sx * (t.w / 2 + 2.9), g + 3.5, t.z); }
    else { const sz = Math.sign(W.cityLines.reduce(function (a2, b2) { return Math.abs(b2 - t.z) < Math.abs(a2 - t.z) ? b2 : a2; }) - t.z); plainBox(extras.dark, 8, 0.35, 3, t.x, g + 3.6, t.z + sz * (t.d / 2 + 1.4));
      const fzp = t.z + sz * (t.d / 2 - 0.75);
      plainBox(extras.mull, 0.2, 3.1, 0.3, t.x - 2.6, g, fzp); plainBox(extras.mull, 0.2, 3.1, 0.3, t.x + 2.6, g, fzp); plainBox(extras.mull, 5.4, 0.25, 0.3, t.x, g + 3.0, fzp); plainBox(extras.mull, 0.1, 3.0, 0.32, t.x, g, fzp);
      plainBox(extras.doorLit, 6.5, 0.12, 0.1, t.x, g + 3.5, t.z + sz * (t.d / 2 + 2.9)); }
  });
  const towerMeshes = [];
  towerGroups.forEach(function (g, i) {
    if (!g.length) return;
    const m = BABYLON.Mesh.MergeMeshes(g, true, true);
    m.material = towerMats[i]; m.receiveShadows = true; m.freezeWorldMatrix();
    towerMeshes.push(m);
  });
  if (glassTowers) {
    const slabT = new BABYLON.DynamicTexture("slabT", { width: 256, height: 64 }, scene, true); (function () { const c = slabT.getContext(); c.fillStyle = "#cfcac0"; c.fillRect(0, 0, 256, 64); c.fillStyle = "#fffbef"; for (let k = 0; k < 8; k++) c.fillRect(6 + k * 32, 22, 22, 20); slabT.update(); })();
    slabT.wrapU = slabT.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE; slabT.uScale = 6;
    const slabM = pbr("towerSlab", new BABYLON.Color3(1, 1, 1), 0.8); slabM.albedoTexture = slabT; slabM.emissiveTexture = slabT; slabM.emissiveColor = new BABYLON.Color3(0.35, 0.35, 0.35); slabM._dayEm = slabT; slabM._nightEm = slabT; nightMats.push(slabM);
    const deskM = pbr("towerDesk", new BABYLON.Color3(0.32, 0.3, 0.28), 0.7), coreM = pbr("towerCore", new BABYLON.Color3(0.2, 0.2, 0.22), 0.8);
    const litM = new BABYLON.StandardMaterial("doorLitM", scene); litM.emissiveColor = new BABYLON.Color3(1, 0.85, 0.55); litM.disableLighting = true;
    [[extras.slab, slabM], [extras.desk, deskM], [extras.core, coreM], [extras.doorLit, litM]].forEach(function (o) {
      if (!o[0].length) return; const m = BABYLON.Mesh.MergeMeshes(o[0], true, true); m.material = o[1]; m.receiveShadows = true; m.freezeWorldMatrix(); m.isPickable = false; towerMeshes.push(m);
    });
    glassGroups.forEach(function (g, i) {
      if (!g.length) return;
      const m = BABYLON.Mesh.MergeMeshes(g, true, true), c = TINTS[i];
      const gm = new BABYLON.PBRMaterial("towerGlass" + i, scene); gm.albedoColor = new BABYLON.Color3(1, 1, 1); gm.metallic = 0.9; gm.roughness = 0.05; gm.environmentIntensity = 1.15;
      // glass panes in steel frames drawn in one picture (no thousands of frame pieces): 4 panes wide, 2 floors high per repeat
      const gt = new BABYLON.DynamicTexture("glassGrid" + i, { width: 256, height: 256 }, scene, true), gc = gt.getContext();
      gc.clearRect(0, 0, 256, 256); gc.fillStyle = "rgba(" + Math.round(c[0] * 255) + "," + Math.round(c[1] * 255) + "," + Math.round(c[2] * 255) + ",0.6)"; gc.fillRect(0, 0, 256, 256);
      gc.fillStyle = "rgba(150,156,162,1)"; for (let k = 0; k < 4; k++) gc.fillRect(k * 64, 0, 5, 256); gc.fillRect(0, 0, 256, 7); gc.fillRect(0, 128, 256, 7);
      gc.fillStyle = "rgba(40,44,50,0.92)"; gc.fillRect(0, 7, 256, 16); gc.fillRect(0, 135, 256, 16);       // dark band at each floor slab
      gt.hasAlpha = true; gt.update(); gt.wrapU = gt.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
      gm.albedoTexture = gt; gm.useAlphaFromAlbedoTexture = true;
      gm.transparencyMode = BABYLON.PBRMaterial.PBRMATERIAL_ALPHABLEND; gm.backFaceCulling = true;
      m.material = gm; m.receiveShadows = true; m.freezeWorldMatrix(); m.isPickable = false; m.alphaIndex = 10; towerMeshes.push(m);
    });
  }
  [[extras.lobby, lobbyM], [extras.crown, crownM], [extras.roofbox, roofBoxM], [extras.beacon, beaconM], [extras.dark, pbr("towerDark", new BABYLON.Color3(0.1, 0.1, 0.12), 0.4, 0.6)], [extras.mull, pbr("towerMull", new BABYLON.Color3(0.55, 0.57, 0.6), 0.28, 0.9)]].forEach(function (o) {
    if (!o[0].length) return; const m = BABYLON.Mesh.MergeMeshes(o[0], true, true); m.material = o[1]; m.receiveShadows = true; m.freezeWorldMatrix(); towerMeshes.push(m);
  });

  // ---------- Trees (thin instances per chunk) ----------
  await stage("Ped...");
  const barkMat = pbr("bark", new BABYLON.Color3(0.3, 0.22, 0.15), 0.95);
  const leafMat = pbr("leaf", new BABYLON.Color3(1, 1, 1), 0.9);
  usePh(leafMat, "aerial_grass_rock", 3, 3); leafMat.albedoColor = new BABYLON.Color3(0.75, 1.0, 0.6);
  const pineMat = pbr("pine", new BABYLON.Color3(1, 1, 1), 0.9);
  usePh(pineMat, "aerial_grass_rock", 3, 3); pineMat.albedoColor = new BABYLON.Color3(0.45, 0.7, 0.45);
  // realistic trees: tapered trunk with branches and many alpha-tested leaf cards (crossed planes)
  function leafTexture(name, pine) {
    const t = new BABYLON.DynamicTexture(name, { width: 256, height: 256 }, scene, true);
    const c = t.getContext(); c.clearRect(0, 0, 256, 256);
    if (pine) {
      for (let k = 0; k < 26; k++) {           // drooping needle sprays
        const y = 20 + k * 8.5, wdt = 12 + k * 4.2;
        for (let n = 0; n < 40; n++) { const x = 128 + (Math.random() - 0.5) * wdt * 2; c.strokeStyle = "rgba(" + (30 + Math.random() * 25 | 0) + "," + (70 + Math.random() * 40 | 0) + "," + (35 + Math.random() * 20 | 0) + ",1)"; c.lineWidth = 2; c.beginPath(); c.moveTo(128, y); c.lineTo(x, y + 10 + Math.random() * 8); c.stroke(); }
      }
    } else {
      // leaf clusters: each cluster darker at its heart and lit on top, with single leaves round the edge
      const S = 512 / 256; c.save(); c.scale(1 / S, 1 / S);
      for (let k = 0; k < 46; k++) {
        const r0 = Math.sqrt(Math.random()) * 190, a0 = Math.random() * 6.283, cx = 256 + Math.cos(a0) * r0, cy = 256 + Math.sin(a0) * r0 * 0.9, cr = 34 + Math.random() * 30;
        for (let n = 0; n < 38; n++) {
          const rr = Math.sqrt(Math.random()) * cr, aa = Math.random() * 6.283, x = cx + Math.cos(aa) * rr, y = cy + Math.sin(aa) * rr;
          const lit = Math.max(0, Math.min(1, 0.5 - (y - cy) / (cr * 2) + (Math.random() - 0.5) * 0.3)), core = 1 - rr / cr;
          const g = 70 + lit * 95 - core * 25 | 0, r = 28 + lit * 45 + Math.random() * 18 | 0, bl = 18 + lit * 30 | 0;
          c.fillStyle = "rgba(" + r + "," + g + "," + bl + ",1)";
          c.beginPath(); c.ellipse(x, y, 7 + Math.random() * 6, 3.5 + Math.random() * 3, Math.random() * 3.14, 0, 6.283); c.fill();
        }
      }
      c.restore();
    }
    t.update(); t.hasAlpha = true;
    return t;
  }
  const leafCard = new BABYLON.PBRMaterial("leafCard", scene);
  leafCard.albedoTexture = leafTexture("leafTex", false); leafCard.useAlphaFromAlbedoTexture = true;
  leafCard.transparencyMode = BABYLON.PBRMaterial.PBRMATERIAL_ALPHATEST; leafCard.alphaCutOff = 0.45;
  leafCard.backFaceCulling = false; leafCard.metallic = 0; leafCard.roughness = 0.85; leafCard.twoSidedLighting = true;
  const pineCard = leafCard.clone("pineCard"); pineCard.albedoTexture = leafTexture("pineTex", true);
  function treeTemplate(type) {
    const parts = [];
    const trunk = BABYLON.MeshBuilder.CreateCylinder("trunk", { height: type === 0 ? 9 : 5.2, diameterTop: 0.14, diameterBottom: 0.5, tessellation: 7 }, scene);
    trunk.position.y = type === 0 ? 4.5 : 2.6; trunk.material = barkMat; parts.push(trunk);
    const rnd2 = function (i) { const v = Math.sin(i * 12.9898 + type * 78.233) * 43758.5453; return v - Math.floor(v); };
    if (type === 0) {
      // pine: layers of crossed needle cards getting smaller towards the top
      for (let k = 0; k < 7; k++) {
        const sz = 5.2 - k * 0.62, y = 2.4 + k * 1.05;
        for (let j = 0; j < 3; j++) {
          const q = BABYLON.MeshBuilder.CreatePlane("pc", { width: sz, height: sz * 0.85, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
          q.position.y = y + sz * 0.3; q.rotation.y = j * Math.PI / 3 + k * 0.4; q.material = pineCard; parts.push(q);
        }
      }
    } else {
      // broadleaf: a few branches and a round crown of leaf cards
      for (let b = 0; b < 4; b++) {
        const br = BABYLON.MeshBuilder.CreateCylinder("br", { height: 2.4, diameterTop: 0.06, diameterBottom: 0.16, tessellation: 5 }, scene);
        br.position.set(Math.cos(b * 1.6) * 0.5, 4.2 + b * 0.25, Math.sin(b * 1.6) * 0.5); br.rotation.set(Math.sin(b * 1.6) * 0.9, 0, -Math.cos(b * 1.6) * 0.9); br.material = barkMat; parts.push(br);
      }
      for (let k = 0; k < 26; k++) {
        const a = rnd2(k) * 6.283, r = 0.5 + rnd2(k + 40) * 1.9, y = 4.1 + rnd2(k + 80) * 3.0;
        const q = BABYLON.MeshBuilder.CreatePlane("lc", { size: 2.6 + rnd2(k + 9) * 1.2, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
        q.position.set(Math.cos(a) * r, y, Math.sin(a) * r); q.rotation.set(rnd2(k + 3) * 1.2 - 0.6, a, rnd2(k + 5) * 1.2 - 0.6); q.material = leafCard; parts.push(q);
      }
    }
    const m = BABYLON.Mesh.MergeMeshes(parts, true, true, undefined, false, true);
    m.isVisible = false;
    return m;
  }
  // big spreading forest tree (type 2) and a low fern / bush clump (type 3) for the off-road woods
  const leafDark = leafCard.clone("leafDark"); leafDark.albedoColor = new BABYLON.Color3(0.78, 0.86, 0.7);
  function forestTemplate(type) {
    const parts = [], rnd2 = function (i) { const v = Math.sin(i * 12.9898 + type * 78.233) * 43758.5453; return v - Math.floor(v); };
    if (type === 2) {
      const trunk = BABYLON.MeshBuilder.CreateCylinder("trunk", { height: 7.5, diameterTop: 0.35, diameterBottom: 0.95, tessellation: 8 }, scene);
      trunk.position.y = 3.75; trunk.material = barkMat; parts.push(trunk);
      for (let b = 0; b < 6; b++) {
        const a = b * 1.05 + 0.3, br = BABYLON.MeshBuilder.CreateCylinder("br", { height: 4.2, diameterTop: 0.08, diameterBottom: 0.3, tessellation: 5 }, scene);
        br.position.set(Math.cos(a) * 1.3, 6.2 + (b % 3) * 0.5, Math.sin(a) * 1.3); br.rotation.set(Math.sin(a) * 1.0, 0, -Math.cos(a) * 1.0); br.material = barkMat; parts.push(br);
      }
      for (let k = 0; k < 48; k++) {
        const a = rnd2(k) * 6.283, r = 0.8 + rnd2(k + 40) * 4.2, y = 7.2 + rnd2(k + 80) * 3.4 - r * 0.25;
        const q = BABYLON.MeshBuilder.CreatePlane("lc", { size: 3.2 + rnd2(k + 9) * 1.8, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
        q.position.set(Math.cos(a) * r, y, Math.sin(a) * r); q.rotation.set(rnd2(k + 3) * 1.4 - 0.7, a, rnd2(k + 5) * 1.4 - 0.7); q.material = k % 3 ? leafCard : leafDark; parts.push(q);
      }
    } else {
      for (let k = 0; k < 7; k++) {
        const a = k * 0.9, q = BABYLON.MeshBuilder.CreatePlane("bc", { width: 1.9, height: 1.3, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
        q.position.set(Math.cos(a) * 0.35, 0.55, Math.sin(a) * 0.35); q.rotation.set(-0.35, a, 0); q.material = k % 2 ? leafCard : leafDark; parts.push(q);
      }
    }
    const m = BABYLON.Mesh.MergeMeshes(parts, true, true, undefined, false, true);
    m.isVisible = false;
    return m;
  }
  const treeT = [treeTemplate(0), treeTemplate(1), forestTemplate(2), forestTemplate(3)];
  const treeBuckets = new Map();
  W.trees.forEach(function (t) {
    const ch = chunkOf(t.x, t.z);
    const key = chunks.indexOf(ch) * 4 + t.type;
    if (!treeBuckets.has(key)) treeBuckets.set(key, { ch: ch, type: t.type, list: [] });
    treeBuckets.get(key).list.push(t);
  });
  treeBuckets.forEach(function (bk) {
    const m = treeT[bk.type].clone("trees");
    m.makeGeometryUnique();
    m.isVisible = true;
    const buf = new Float32Array(bk.list.length * 16);
    bk.list.forEach(function (t, i) {
      const y = W.groundH(t.x, t.z);
      const mat = BABYLON.Matrix.Compose(new BABYLON.Vector3(t.s, t.s * (0.9 + (i % 5) * 0.06), t.s),
        BABYLON.Quaternion.RotationAxis(BABYLON.Axis.Y, (i * 2.4) % 6.28), new BABYLON.Vector3(t.x, y, t.z));
      mat.copyToArray(buf, i * 16);
    });
    m.thinInstanceSetBuffer("matrix", buf, 16, true);
    m.thinInstanceRefreshBoundingInfo(false);
    m.receiveShadows = true;
    bk.ch.meshes.push(m);
    bk.mesh = m;
    bk.buf = buf;
  });
  // real scanned-style trees (maple, fir, lilac) take over from the simple ones once they have loaded:
  // a full 3D tree near you and its flat picture ("billboard") far away, all drawn as thin instances
  (function () {
    if (quality === "low" || quality === "medium" || params.get("realtrees") === "0") return;
    const files = { 0: ["maple.glb", /Acer_medium/, 10.5], 1: ["fir.glb", /Christmas_tree(_[236])?$/, 10], 2: ["maple.glb", /Acer_large/, 15], 3: ["lilac.glb", /Lilac_bush/, 2.2] };
    const cache = {};
    function load(f) { return cache[f] || (cache[f] = BABYLON.SceneLoader.LoadAssetContainerAsync("models/trees/", f, scene)); }
    let idx = 0;
    setTimeout(function () { treeBuckets.forEach(function (bk) {
      const F = files[bk.type]; if (!F) return;
      const myIdx = idx++;
      load(F[0]).then(function (c) {
        const vars = c.transformNodes.filter(function (n) { return /^T_/.test(n.name) && F[1].test(n.name); });
        if (!vars.length) return;
        const v = vars[myIdx % vars.length];
        const make = function (lod) {
          const parts = v.getChildMeshes(false).filter(function (m) { let q = m; while (q && q.parent !== v) q = q.parent; return q && q.name.indexOf(lod) === 0 && m.getTotalVertices() > 0; });
          if (!parts.length) return null;
          const clones = parts.map(function (m) {
            const wm = m.computeWorldMatrix(true).clone(), k = m.clone("tp", null, true, false);
            k.position.setAll(0); k.rotationQuaternion = null; k.rotation.setAll(0); k.scaling.setAll(1);
            k.makeGeometryUnique(); k.bakeTransformIntoVertices(wm); return k;
          });
          // put the variant at the origin and scale it to the wanted height
          // merging needs the same vertex data in every part: keep only what all parts have
          const kinds = clones.map(function (k) { return k.getVerticesDataKinds(); });
          const common = kinds[0].filter(function (q) { return kinds.every(function (l) { return l.indexOf(q) >= 0; }); });
          clones.forEach(function (k, i) { kinds[i].forEach(function (q) { if (common.indexOf(q) < 0) k.removeVerticesData(q); }); k.computeWorldMatrix(true); });
          return BABYLON.Mesh.MergeMeshes(clones, true, true, undefined, false, true);
        };
        const near = make("near"), far = make("far");
        if (!near) return;
        const bb = near.getBoundingInfo().boundingBox, hgt = Math.max(0.5, bb.maximumWorld.y - bb.minimumWorld.y), k = F[2] / hgt;
        [near, far].forEach(function (m) {
          if (!m) return;
          m.bakeTransformIntoVertices(BABYLON.Matrix.Translation(-(bb.minimumWorld.x + bb.maximumWorld.x) / 2, -bb.minimumWorld.y, -(bb.minimumWorld.z + bb.maximumWorld.z) / 2).multiply(BABYLON.Matrix.Scaling(k, k, k)));
          m.thinInstanceSetBuffer("matrix", bk.buf, 16, false); m.thinInstanceRefreshBoundingInfo(false);
          m.receiveShadows = true; m.isPickable = false; m.alwaysSelectAsActiveMesh = false;
          (m.material && m.material.subMaterials ? m.material.subMaterials : [m.material]).forEach(function (mt) { if (mt) { mt.backFaceCulling = false; if (mt.transparencyMode !== undefined && mt.opacityTexture === null) { /* */ } } });
        });
        if (far) { far.setEnabled(false); near.addLODLevel(QUALITY[quality].treeNear || 140, far); }
        near.setEnabled(bk.ch.on !== false);
        bk.ch.meshes.push(near);
        const old = bk.mesh, i0 = bk.ch.meshes.indexOf(old); if (i0 >= 0) bk.ch.meshes.splice(i0, 1); old.dispose();
        bk.mesh = near;
        if (shadowGen && QUALITY[quality].shadows >= 2048 && bk.type !== 3) shadowGen.addShadowCaster(near, false);
      }).catch(function (e) { console.warn("trees", e); });
    }); }, 6000);
  })();

  // ---------- Street lamps (breakable) ----------
  await stage("Khambe...");
  const poleMat = pbr("pole", new BABYLON.Color3(0.22, 0.23, 0.25), 0.4, 0.8);
  const bulbMat = pbr("bulb", new BABYLON.Color3(1, 1, 1), 0.3);
  bulbMat.emissiveColor = new BABYLON.Color3(1, 0.9, 0.65);
  const lampParts = [];
  (function () {
    const p = BABYLON.MeshBuilder.CreateCylinder("p", { height: 8, diameterTop: 0.14, diameterBottom: 0.24, tessellation: 8 }, scene);
    p.position.y = 4; p.material = poleMat; lampParts.push(p);
    const arm = BABYLON.MeshBuilder.CreateBox("arm", { width: 0.1, height: 0.1, depth: 2 }, scene);
    arm.position.set(0, 7.9, 0.9); arm.material = poleMat; lampParts.push(arm);
    const head = BABYLON.MeshBuilder.CreateBox("head", { width: 0.4, height: 0.15, depth: 0.7 }, scene);
    head.position.set(0, 7.8, 1.8); head.material = bulbMat; lampParts.push(head);
  })();
  const lampMesh = BABYLON.Mesh.MergeMeshes(lampParts, true, true, undefined, false, true);
  lampMesh.isVisible = false;
  // light pools under the street lamps (shown at night)
  (function () {
    const t = new BABYLON.DynamicTexture("glowT", { width: 128, height: 128 }, scene, true), c = t.getContext();
    const g = c.createRadialGradient(64, 64, 4, 64, 64, 64); g.addColorStop(0, "rgba(255,226,170,0.95)"); g.addColorStop(0.45, "rgba(255,212,150,0.55)"); g.addColorStop(1, "rgba(255,200,120,0)");
    c.fillStyle = g; c.fillRect(0, 0, 128, 128); t.update(); t.hasAlpha = true;
    const m = new BABYLON.StandardMaterial("glowM", scene); m.diffuseTexture = t; m.emissiveTexture = t; m.useAlphaFromDiffuseTexture = true; m.disableLighting = true; m.backFaceCulling = false;
    m.alphaMode = BABYLON.Engine.ALPHA_ADD;
    const disc = BABYLON.MeshBuilder.CreateGround("lampGlow", { width: 26, height: 26 }, scene); disc.material = m; disc.isPickable = false;
    const mats = [];
    W.lamps.forEach(function (l) {
      const onX = W.cityLines.some(function (v) { return Math.abs(l.x - (v + W.ROAD_W / 2 + 1.2)) < 0.5; });
      const a = l.ang !== undefined ? l.ang : (onX ? -Math.PI / 2 : 0), x = l.x + Math.sin(a) * 3.5, z = l.z + Math.cos(a) * 3.5;
      const gy = Math.abs(x) < 640 && Math.abs(z) < 640 ? Math.max(W.groundH(x, z), W.cityH(x, z) + 0.25) : W.groundH(x, z);
      mats.push(BABYLON.Matrix.Translation(x, gy + 0.12, z));
    });
    const buf = new Float32Array(mats.length * 16); mats.forEach(function (M, i) { M.copyToArray(buf, i * 16); });
    disc.thinInstanceSetBuffer("matrix", buf, 16, true); disc.thinInstanceRefreshBoundingInfo(false); disc.alwaysSelectAsActiveMesh = true;
    disc.setEnabled(false); lampGlow = disc;
  })();
  const lamps = W.lamps.map(function (l, i) {
    const inst = lampMesh.createInstance("lamp" + i);
    inst.position.set(l.x, W.groundH(l.x, l.z), l.z);
    // arm (local +z) points to the nearest road
    const onX = W.cityLines.some(function (v) { return Math.abs(l.x - (v + W.ROAD_W / 2 + 1.2)) < 0.5; });
    inst.rotation.y = l.ang !== undefined ? l.ang : (onX ? -Math.PI / 2 : 0);
    const lamp = { inst: inst, x: l.x, z: l.z, broken: false, fall: 0, axis: null, r: 0.25, kind: "lamp" };
    W.addCollider(lamp);
    chunkOf(l.x, l.z).meshes.push(inst);
    return lamp;
  });
  const falling = [];
  // ---------- Overhead sign gantries: two steel posts, a truss over the road, green direction boards lit at night ----------
  (function () {
    if (!W.gantries || !W.gantries.length) return;
    const DEST = [["AIRPORT", "↗"], ["WOLF CASINO", "→"], ["DOWNTOWN", "↑"], ["BEACH", "↓"], ["STATION", "↗"], ["ARMY BASE", "↑"], ["MANSIONS", "←"], ["PORT", "→"], ["MOUNTAINS", "↑"], ["RACE TRACK", "←"], ["FARMS", "↙"], ["EAST TOWN", "→"]];
    const signMats = [];
    for (let k = 0; k < 6; k++) {
      const t = new BABYLON.DynamicTexture("gSignT" + k, { width: 512, height: 160 }, scene, true), c = t.getContext();
      c.fillStyle = "#0b6b3a"; c.fillRect(0, 0, 512, 160); c.strokeStyle = "#ffffff"; c.lineWidth = 6; c.strokeRect(8, 8, 496, 144);
      const a = DEST[(k * 2) % DEST.length], b = DEST[(k * 2 + 1) % DEST.length];
      c.fillStyle = "#ffffff"; c.font = "bold 44px Arial"; c.textBaseline = "middle";
      c.fillText(a[0], 28, 52); c.fillText(b[0], 28, 112);
      c.font = "bold 54px Arial"; c.textAlign = "right"; c.fillText(a[1], 486, 52); c.fillText(b[1], 486, 112);
      t.update();
      const m = new BABYLON.StandardMaterial("gSignM" + k, scene); m.diffuseTexture = t; m.emissiveTexture = t; m.emissiveColor = new BABYLON.Color3(0.25, 0.25, 0.25); m.specularColor = new BABYLON.Color3(0.1, 0.1, 0.1);
      signMats.push(m);
    }
    const steel = pbr("gSteel", new BABYLON.Color3(0.62, 0.64, 0.66), 0.4, 0.85);
    const byChunk = new Map();
    W.gantries.forEach(function (g) {
      const ang = g.ang !== undefined ? g.ang : (g.along === "z" ? 0 : Math.PI / 2);      // direction the road runs
      const y = g.y !== undefined ? g.y : W.groundH(g.x, g.z), half = g.w / 2 + 1.2, H = 6.4;
      const rx = Math.cos(ang), rz = -Math.sin(ang);                                     // across the road
      const ch = chunkOf(g.x, g.z); if (!byChunk.has(ch)) byChunk.set(ch, { steel: [], signs: {} }); const B = byChunk.get(ch);
      const box = function (w, h, d, ox, oy, list) { const m = BABYLON.MeshBuilder.CreateBox("gt", { width: w, height: h, depth: d }, scene); m.position.set(g.x + rx * ox, y + oy, g.z + rz * ox); m.rotation.y = ang; list.push(m); return m; };
      [-1, 1].forEach(function (sd) {
        box(0.45, H + 0.6, 0.45, sd * half, (H + 0.6) / 2, B.steel); box(1.2, 0.3, 1.2, sd * half, 0.15, B.steel);
        W.addCollider({ x: g.x + rx * sd * half, z: g.z + rz * sd * half, r: 0.35, kind: "pillar" });
      });
      box(half * 2 + 0.6, 0.25, 0.25, 0, H, B.steel); box(half * 2 + 0.6, 0.25, 0.25, 0, H + 0.9, B.steel);
      for (let k = -half; k <= half; k += 1.5) box(0.08, 0.9, 0.08, k, H + 0.45, B.steel);
      // two boards each way, lights over them
      const n = g.n || 0;
      [[-half * 0.45, n % 6], [half * 0.45, (n + 3) % 6]].forEach(function (q) {
        [1, -1].forEach(function (face) {
          const p = BABYLON.MeshBuilder.CreatePlane("gs", { width: Math.min(7.5, half * 0.85), height: 2.3 }, scene);
          p.position.set(g.x + rx * q[0] - Math.sin(ang) * 0 + Math.sin(ang) * 0.2 * face, y + H + 0.45, g.z + rz * q[0] + Math.cos(ang) * 0.2 * face);
          p.rotation.y = ang + (face > 0 ? Math.PI : 0);
          (B.signs[q[1]] = B.signs[q[1]] || []).push(p);
        });
      });
    });
    byChunk.forEach(function (B, ch) {
      const m = BABYLON.Mesh.MergeMeshes(B.steel, true, true); if (m) { m.material = steel; m.freezeWorldMatrix(); ch.meshes.push(m); (window.__lateShadow = window.__lateShadow || []).push(m); }
      Object.keys(B.signs).forEach(function (k) { const sm = BABYLON.Mesh.MergeMeshes(B.signs[k], true, true); if (sm) { sm.material = signMats[k]; sm.freezeWorldMatrix(); ch.meshes.push(sm); } });
    });
  })();

  // ---------- Buildings from GLB models (streamed by distance) ----------
  const LOAD_DIST = mobile ? 420 : 520, UNLOAD_DIST = mobile ? 600 : 720;
  const containers = {};
  W.placements.forEach(function (p) { p.inst = null; });
  // load building models one at a time (nearest first) so the phone is not overloaded
  const loadQueue = [];
  let loadingNow = false, streamingOn = false;
  function getContainer(name) {
    let c = containers[name];
    if (c) return c;
    c = containers[name] = { state: "queued", container: null, fit: null, name: name };
    loadQueue.push(c);
    pumpQueue();
    return c;
  }
  function pumpQueue() {
    if (loadingNow || !loadQueue.length) return;
    const c = loadQueue.shift();
    loadingNow = true;
    c.state = "loading";
    BABYLON.SceneLoader.LoadAssetContainerAsync("models/city/", W.MODELS[c.name].file, scene).then(function (cont) {
      c.container = cont;
      c.state = "ready";
    }).catch(function (e) { c.state = "error"; console.warn("model failed", c.name, e); })
      .then(function () { loadingNow = false; lastStream = -10; pumpQueue(); });
  }
  function spawnPlacement(p) {
    const c = getContainer(p.model);
    if (c.state !== "ready") return;
    const res = c.container.instantiateModelsToScene(function (n) { return n; }, false);
    const root = res.rootNodes[0];
    const holder = new BABYLON.TransformNode("bld", scene);
    const fitNode = new BABYLON.TransformNode("fit", scene);
    fitNode.parent = holder;
    root.parent = fitNode;
    if (!c.fit) {
      holder.computeWorldMatrix(true); fitNode.computeWorldMatrix(true);
      const bb = root.getHierarchyBoundingVectors(true);
      const size = bb.max.subtract(bb.min);
      const s = W.MODELS[p.model].F / Math.max(size.x, size.z, 0.001);
      const center = bb.min.add(bb.max).scale(0.5);
      c.fit = { s: s, ox: -center.x * s, oy: -bb.min.y * s, oz: -center.z * s };
    }
    fitNode.scaling.setAll(c.fit.s);
    fitNode.position.set(c.fit.ox, c.fit.oy, c.fit.oz);
    holder.position.set(p.x, p.y, p.z);
    holder.rotation.y = p.rot * Math.PI / 2;
    const meshes = holder.getChildMeshes(false);
    const hideRe = W.MODELS[p.model].hide;
    meshes.forEach(function (m) { m.receiveShadows = true; m.isPickable = false; if (hideRe && (hideRe.test(m.name) || (m.material && hideRe.test(m.material.name)))) m.setEnabled(false); });
    p.inst = { holder: holder, meshes: meshes };
    if (shadowGen && QUALITY[quality].shadows >= 2048) meshes.forEach(function (m) { shadowGen.addShadowCaster(m, false); });
  }
  function despawnPlacement(p) {
    if (!p.inst) return;
    if (shadowGen) p.inst.meshes.forEach(function (m) { shadowGen.removeShadowCaster(m, false); });
    p.inst.holder.dispose(false, false);
    p.inst = null;
  }

  // ---------- Markers (green circles) ----------
  await stage("Markers...");
  const markerMat = pbr("markerMat", new BABYLON.Color3(0.1, 1, 0.2), 0.5);
  markerMat.emissiveColor = new BABYLON.Color3(0.1, 0.9, 0.2);
  markerMat.alpha = 0.55;
  const ownedMat = pbr("ownedMat", new BABYLON.Color3(0.2, 0.5, 1), 0.5);
  ownedMat.emissiveColor = new BABYLON.Color3(0.15, 0.45, 1);
  ownedMat.alpha = 0.55;
  function glowMat(name, c) { const m = pbr(name, c, 0.5); m.emissiveColor = c.scale(0.9); m.alpha = 0.55; return m; }
  const kindMat = { clothes: glowMat("mkClo", new BABYLON.Color3(0.9, 0.3, 0.9)), carshop: glowMat("mkCar", new BABYLON.Color3(1, 0.75, 0.2)), garage: glowMat("mkGar", new BABYLON.Color3(0.2, 0.6, 1)), repair: glowMat("mkRep", new BABYLON.Color3(1, 0.8, 0.1)), gunshop: glowMat("mkGun", new BABYLON.Color3(1, 0.2, 0.15)), delivery: glowMat("mkDel", new BABYLON.Color3(1, 0.8, 0.1)), taxi: glowMat("mkTaxi", new BABYLON.Color3(1, 0.85, 0.1)), job: glowMat("mkJob", new BABYLON.Color3(1, 0.85, 0.1)) };
  function makeMarker(x, y, z, kind) {
    const ring = BABYLON.MeshBuilder.CreateTorus("ring", { diameter: 4, thickness: 0.25, tessellation: 32 }, scene);
    const disc = BABYLON.MeshBuilder.CreateCylinder("disc", { diameter: 4, height: 0.05, tessellation: 32 }, scene);
    const beam = BABYLON.MeshBuilder.CreateCylinder("beam", { diameter: 3.6, height: 3, tessellation: 24, cap: BABYLON.Mesh.NO_CAP }, scene);
    beam.position.y = 1.5;
    const g = new BABYLON.TransformNode("marker", scene);
    [ring, disc, beam].forEach(function (m) { m.parent = g; m.isPickable = false; m.material = kindMat[kind] || markerMat; });
    ring.position.y = 0.15; disc.position.y = 0.08;
    g.position.set(x, y + 0.1, z);
    return { node: g, parts: [ring, disc, beam], beam: beam };
  }
  const markers = W.markers.map(function (mk) {
    const ring = BABYLON.MeshBuilder.CreateTorus("ring", { diameter: 4, thickness: 0.25, tessellation: 32 }, scene);
    const disc = BABYLON.MeshBuilder.CreateCylinder("disc", { diameter: 4, height: 0.05, tessellation: 32 }, scene);
    const beam = BABYLON.MeshBuilder.CreateCylinder("beam", { diameter: 3.6, height: 3, tessellation: 24, cap: BABYLON.Mesh.NO_CAP }, scene);
    beam.position.y = 1.5;
    const g = new BABYLON.TransformNode("marker", scene);
    [ring, disc, beam].forEach(function (m) { m.parent = g; m.isPickable = false; });
    ring.position.y = 0.15; disc.position.y = 0.08;
    g.position.set(mk.x, mk.y + 0.1, mk.z);
    const o = { data: mk, node: g, parts: [ring, disc, beam], beam: beam };
    setMarkerLook(o);
    return o;
  });
  function setMarkerLook(o) {
    if (o.data.kind !== "house") { o.parts.forEach(function (m) { m.material = kindMat[o.data.kind]; }); return; }
    const own = !!save.owned[o.data.id];
    o.parts.forEach(function (m) { m.material = own ? ownedMat : markerMat; });
  }

  // ---------- Car ----------
  await stage("Car...");
  const car = new BABYLON.TransformNode("car", scene);
  const carBody = new BABYLON.TransformNode("carBody", scene);
  carBody.parent = car;
  const shadowCasters = [];
  const carMeshes = [];            // meshes that can be dented
  const modelWheels = [];
  const parts = [], looseParts = [];
  const carMats = {};
  let usingModel = false;

  // ---- live reflections on the player's car: a small cube camera rides with the car and sees the sky, roads and
  // buildings around it, so the paint, glass and chrome mirror the real street (like a showroom car), not just the sky.
  const CARREF = { probe: null, mats: new Set() };
  (function () {
    if (params.get("cref") === "0" || quality === "low" || quality === "medium" || (/HeadlessChrome/i.test(navigator.userAgent) && params.get("cref") !== "1")) return;
    try {
      const size = quality === "ultra" ? 256 : quality === "high" ? 128 : 64;
      const pr = new BABYLON.ReflectionProbe("carProbe", size, scene, true, true);
      pr.refreshRate = quality === "ultra" ? 3 : quality === "high" ? 5 : 8;
      CARREF.probe = pr;
      const isCar = function (m) { let n = m; while (n) { if (n === car) return true; n = n.parent; } return false; };
      const pick = function () {
        const rl = pr.renderList; rl.length = 0;
        if (window.WC_SKYBOX) rl.push(window.WC_SKYBOX);
        const cp = car.getAbsolutePosition(), R = quality === "ultra" ? 180 : 120;
        const ms = scene.meshes;
        for (let i = 0; i < ms.length && rl.length < 70; i++) {
          const m = ms[i];
          if (!m.isEnabled() || !m.isVisible || m === window.WC_SKYBOX || !m.getTotalVertices || m.getTotalVertices() < 4) continue;
          if (m.material && (m.material.alpha < 0.98 || m.material.needAlphaBlending && m.material.needAlphaBlending())) continue;
          const bi = m.getBoundingInfo && m.getBoundingInfo(); if (!bi) continue;
          const bs = bi.boundingSphere, r = bs.radiusWorld;
          if (r < 4) continue;                         // small props: not worth a reflection
          const d = BABYLON.Vector3.Distance(bs.centerWorld, cp) - r;
          if (d > R || isCar(m)) continue;
          rl.push(m);
        }
      };
      let t = 0;
      scene.onBeforeRenderObservable.add(function () {
        const cp = car.getAbsolutePosition();
        pr.position.set(cp.x, cp.y + 1.1, cp.z);
        t -= engine.getDeltaTime(); if (t <= 0) { t = 2000; try { pick(); } catch (e) { /* */ } }
      });
    } catch (e) { CARREF.probe = null; }
  })();
  // brand badges, logos and number plates come off every vehicle model (Play policy: no real brands)
  function hideBadges(meshes) {
    const BADGE_RX = /logo|badge|emblem|marque|insignia|lettering|brand|licen[cs]e.?plate|numberplate|manufacturerplate|\bnplate\b|remap_plate/i;
    let n = 0;
    (meshes || []).forEach(function (m) {
      try {
        if (!m || !m.getTotalVertices || !m.getTotalVertices()) return;
        const mn = (m.material && m.material.name) || "";
        let hit = BADGE_RX.test(mn) && !/etc|atlas/i.test(mn);
        for (let q = m; !hit && q; q = q.parent) { if (q.name && BADGE_RX.test(q.name) && !/etc|atlas/i.test(q.name)) hit = true; }
        if (hit) { m.isVisible = false; m.setEnabled(false); n++; }
      } catch (e) { /* */ }
    });
    return n;
  }
  // ---------- dirt: the car gets dusty and muddy off-road and in the rain; it dulls the shine; the car wash cleans it ----------
  const DIRT = { mats: new Set(), tex: null, t: 0, shown: -1 };
  function dirtTex() {
    if (DIRT.tex) return DIRT.tex;
    // detail map channels: R = colour (0.5 = no change, lower = grime), G/A = normal (neutral), B = roughness (higher = duller)
    const S = 512, t = new BABYLON.DynamicTexture("carDirt", { width: S, height: S }, scene, true), c = t.getContext();
    const img = c.createImageData(S, S), D = img.data;
    const field = new Float32Array(S * S);
    for (let k = 0; k < 260; k++) {                     // splashes and dust blotches of many sizes
      const x0 = Math.random() * S, y0 = Math.random() * S, r = 6 + Math.pow(Math.random(), 2.2) * 70, a = 0.25 + Math.random() * 0.6;
      const r2 = r * r, xa = Math.max(0, x0 - r | 0), xb = Math.min(S - 1, x0 + r | 0), ya = Math.max(0, y0 - r | 0), yb = Math.min(S - 1, y0 + r | 0);
      for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) { const d = ((x - x0) * (x - x0) + (y - y0) * (y - y0)) / r2; if (d < 1) field[y * S + x] += a * (1 - d) * (1 - d); }
    }
    for (let x = 0; x < S; x += 2 + (Math.random() * 6 | 0)) {   // drip streaks running down
      const len = Math.random() * S * 0.5, y0 = Math.random() * S, a = 0.2 + Math.random() * 0.4;
      for (let y = 0; y < len; y++) { const yy = (y0 + y | 0) % S; field[yy * S + x] += a * (1 - y / len); }
    }
    for (let i = 0; i < S * S; i++) {
      const f = Math.min(1, field[i] * 0.8 + Math.random() * 0.12);
      D[i * 4] = Math.round(255 * (0.5 - 0.32 * f)); D[i * 4 + 1] = 128; D[i * 4 + 2] = Math.round(255 * (0.5 + 0.45 * f)); D[i * 4 + 3] = 128;
    }
    c.putImageData(img, 0, 0); t.update(); t.uScale = t.vScale = 3; t.wrapU = t.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
    DIRT.tex = t; return t;
  }
  function dirtMat(mt) {
    if (!mt || DIRT.mats.has(mt) || !(mt instanceof BABYLON.PBRMaterial) || !mt.detailMap) return;
    DIRT.mats.add(mt); mt._ccBase = mt.clearCoat ? mt.clearCoat.intensity : 1; mt._rBase = mt.roughness; DIRT.shown = -1;
  }
  function dirtTick(dt, surfName, speed) {
    const M = save.mod; if (!M || tempCar) return;
    let d = M.dirt || 0;
    if (mode === "car" && speed > 3) {
      if (/dirt|sand|grass|water|snow/.test(surfName || "")) d += dt * 0.012 * Math.min(2, speed / 10);
      else if (/wet/.test(surfName || "")) d += dt * 0.0035;
      else d += dt * 0.00015;
    }
    M.dirt = Math.min(1, d);
    DIRT.t -= dt; if (DIRT.t > 0) return; DIRT.t = 1;
    if (Math.abs(M.dirt - DIRT.shown) < 0.02) return;
    DIRT.shown = M.dirt; const k = M.dirt;
    DIRT.mats.forEach(function (mt) {
      try {
        if (k > 0.02) { mt.detailMap.isEnabled = true; mt.detailMap.texture = dirtTex(); mt.detailMap.diffuseBlendLevel = Math.min(1, k * 1.1); mt.detailMap.roughnessBlendLevel = Math.min(1, k * 1.2); mt.detailMap.bumpLevel = 0; }
        else mt.detailMap.isEnabled = false;
        if (mt.clearCoat) mt.clearCoat.intensity = (mt._ccBase || 1) * (1 - 0.85 * k);
      } catch (e) { /* */ }
    });
    if (Math.random() < 0.02) writeSave();
  }
  // give one car material the live reflection (paint, glass, chrome)
  const carRefl = function (mt) {
    if (!CARREF.probe || !mt || CARREF.mats.has(mt) || !(mt instanceof BABYLON.PBRMaterial)) return;
    CARREF.mats.add(mt);
    try {
      mt.reflectionTexture = CARREF.probe.cubeTexture;
    } catch (e) { /* */ }
  };
  const paint = pbr("paint", new BABYLON.Color3(0.55, 0.03, 0.03), 0.3, 0.6);
  paint.clearCoat.isEnabled = true; paint.clearCoat.roughness = 0.05;
  const codeCar = [];
  (function () {
    // while the real car model downloads: a car shape under a silver showroom cover (not red boxes)
    const coverM = pbr("carCoverWait", new BABYLON.Color3(0.2, 0.21, 0.23), 0.55, 0.05);
    try { coverM.sheen.isEnabled = true; coverM.sheen.intensity = 0.35; coverM.sheen.color = new BABYLON.Color3(0.6, 0.62, 0.7); } catch (e) { /* */ }
    const lower = BABYLON.MeshBuilder.CreateSphere("lower", { segments: 24 }, scene);
    lower.scaling.set(1.95, 0.95, 4.6); lower.position.y = 0.52;
    const cabin = BABYLON.MeshBuilder.CreateSphere("cabin", { segments: 20 }, scene);
    cabin.scaling.set(1.55, 0.7, 2.5); cabin.position.set(0, 0.92, -0.3);
    [lower, cabin].forEach(function (m) { m.material = coverM; m.parent = carBody; codeCar.push(m); shadowCasters.push(m); });
    [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(function (q) { const t = BABYLON.MeshBuilder.CreateCylinder("waitTyre", { diameter: 0.66, height: 0.24, tessellation: 20 }, scene); t.rotation.z = Math.PI / 2; t.position.set(q[0] * 0.72, 0.31, q[1] * 1.42); t.material = pbr("waitTyreM", new BABYLON.Color3(0.03, 0.03, 0.03), 0.9); t.parent = carBody; codeCar.push(t); });
  })();

  codeCar.forEach(function (m) { m.isVisible = false; });   // no grey stand-in car: the real car simply appears when it has loaded
  let carModel = null, loadingCarFile = null;
  let tempCar = null, tempSpot = null;          // a borrowed army vehicle (tank, truck, helicopter)
  let carDims = { W: 1.9, H: 1.45, L: 4.6 };
  const RHD_FILES = ["cars/ciaz.glb", "cars/baleno.glb", "cars/safari.glb", "veh/bus_nagoya.glb"];   // steering wheel on the right      // size of the player's car (seats, interior camera)
  // ---------- City bus cabin: floor, seat rows, poles, hand rails, driver's place (the model is only a shell) ----------
  const BUS_FLOOR = 0.62;
  function buildBusInterior(D) {
    const root = new BABYLON.TransformNode("busCabin", scene); root.parent = carBody;
    const L = { floor: [], seat: [], frame: [], pole: [], light: [], dash: [], wall: [], screen: [], yellow: [] };
    const box = function (k, w, h, d, x, y, z, ry) { const b = BABYLON.MeshBuilder.CreateBox("bc", { width: w, height: h, depth: d }, scene); b.position.set(x, y, z); if (ry) b.rotation.y = ry; L[k].push(b); return b; };
    const cyl = function (k, h, dia, x, y, z, rx, rz) { const b = BABYLON.MeshBuilder.CreateCylinder("bc", { height: h, diameter: dia, tessellation: 10 }, scene); b.position.set(x, y, z); if (rx) b.rotation.x = rx; if (rz) b.rotation.z = rz; L[k].push(b); return b; };
    const y0 = BUS_FLOOR, hw = D.W / 2 - 0.12, hl = D.L / 2 - 0.35, top = D.H - 0.28;
    const drv = D.rhd ? 1 : -1;                     // driver's side
    box("floor", hw * 2, 0.06, hl * 2, 0, y0 - 0.03, 0);
    box("yellow", 0.08, 0.005, hl * 2 - 1, 0, y0 + 0.002, 0);                 // aisle line
    box("wall", hw * 2, 0.04, hl * 2, 0, top, 0);                             // ceiling panel
    [-0.55, 0.55].forEach(function (x) { box("light", 0.16, 0.02, hl * 2 - 1.2, x, top - 0.03, 0); cyl("pole", hl * 2 - 0.6, 0.035, x * 1.35, top - 0.22, 0, Math.PI / 2); });
    // seat rows facing forward; the door side keeps room at the doors
    const zFront = hl - 2.3, zBack = -hl + 0.9;
    for (let z = zFront; z >= zBack; z -= 0.82) {
      [-1, 1].forEach(function (sd) {
        if (sd === -drv && Math.abs(z - 0.2) < 0.9) return;                  // middle door
        [hw - 0.28, hw - 0.74].forEach(function (xo) {
          const x = sd * xo;
          box("seat", 0.44, 0.1, 0.44, x, y0 + 0.45, z); box("seat", 0.44, 0.52, 0.08, x, y0 + 0.78, z - 0.22);
          box("frame", 0.05, 0.42, 0.05, x, y0 + 0.21, z);
        });
        if ((Math.round((zFront - z) / 0.82)) % 2 === 0) cyl("pole", top - y0, 0.04, sd * (hw - 1.02), (top + y0) / 2, z - 0.25);
      });
    }
    box("seat", hw * 2 - 0.1, 0.1, 0.5, 0, y0 + 0.5, -hl + 0.3); box("seat", hw * 2 - 0.1, 0.55, 0.1, 0, y0 + 0.82, -hl + 0.06);   // back bench
    // driver's place
    const dz = hl - 0.75, dx = drv * (hw - 0.55);
    box("seat", 0.5, 0.12, 0.5, dx, y0 + 0.5, dz - 0.35); box("seat", 0.5, 0.65, 0.1, dx, y0 + 0.88, dz - 0.6);
    box("dash", hw * 2, 0.55, 0.45, 0, y0 + 0.75, hl - 0.05);
    const wheel = BABYLON.MeshBuilder.CreateTorus("bc", { diameter: 0.5, thickness: 0.04, tessellation: 24 }, scene);
    wheel.position.set(dx, y0 + 1.02, dz + 0.12); wheel.rotation.x = Math.PI / 2 - 0.55; L.dash.push(wheel);
    cyl("dash", 0.35, 0.06, dx, y0 + 0.92, dz + 0.22, -0.55);
    box("screen", 0.3, 0.09, 0.02, dx, y0 + 0.86, hl - 0.24, 0); box("screen", 0.22, 0.14, 0.02, -dx * 0.6, y0 + 0.9, hl - 0.24);
    box("wall", 0.05, 1.2, 0.9, dx - drv * 0.38, y0 + 0.6, dz - 0.75);       // driver's partition
    box("yellow", 0.25, 0.9, 0.25, -drv * 0.2, y0 + 0.45, hl - 0.7);         // fare box
    const M = {
      floor: pbr("bcFloor", new BABYLON.Color3(0.22, 0.24, 0.26), 0.9, 0), seat: pbr("bcSeat", new BABYLON.Color3(0.1, 0.25, 0.55), 0.8, 0),
      frame: pbr("bcFrame", new BABYLON.Color3(0.6, 0.62, 0.64), 0.4, 0.8), pole: pbr("bcPole", new BABYLON.Color3(0.95, 0.75, 0.1), 0.35, 0.3),
      dash: pbr("bcDash", new BABYLON.Color3(0.1, 0.1, 0.11), 0.6, 0.1), wall: pbr("bcWall", new BABYLON.Color3(0.86, 0.87, 0.86), 0.6, 0),
      yellow: pbr("bcYel", new BABYLON.Color3(0.95, 0.78, 0.1), 0.6, 0), light: new BABYLON.StandardMaterial("bcLight", scene), screen: new BABYLON.StandardMaterial("bcScreen", scene)
    };
    M.light.emissiveColor = new BABYLON.Color3(1, 0.98, 0.9); M.light.disableLighting = true;
    M.screen.emissiveColor = new BABYLON.Color3(0.08, 0.35, 0.18); M.screen.disableLighting = true;
    Object.keys(L).forEach(function (k) { if (!L[k].length) return; const m = BABYLON.Mesh.MergeMeshes(L[k], true, true); m.material = M[k]; m.parent = root; m.receiveShadows = true; m.isPickable = false; });
    return root;
  }
  function isBike() { const c = curCarDef(); return !!(c && c.bike); }
  function curCarDef() { if (tempCar) return tempCar; return (typeof CARS !== "undefined" && CARS.find(function (x) { return x.id === save.car; })) || { file: "car.glb", len: 4.8 }; }
  function unloadCarModel() {
    if (!carModel) return;
    repairCar();
    carModel.holder.dispose(false, false);
    modelWheels.forEach(function (w) { w.pivot.dispose(false, false); });
    modelWheels.length = 0;
    carModel.meshes.forEach(function (m) { const i = shadowCasters.indexOf(m); if (i >= 0) shadowCasters.splice(i, 1); if (shadowGen) shadowGen.removeShadowCaster(m, false); });
    if (carModel.interior) carModel.interior.dispose(false, true);
    if (carModel.cockpit) { carModel.cockpit.hands.forEach(function (H) { H.fore.dispose(); H.upper.dispose(); }); carModel.cockpit.root.dispose(false, false); }
    carMeshes.length = 0; parts.length = 0; looseParts.length = 0; originals.clear();
    Object.keys(carMats).forEach(function (k) { delete carMats[k]; });
    carModel = null;
  }
  // the car's own steering wheel turns with the steering (axis found from the shape of the wheel)
  function findSteeringWheels(meshes) {
    const out = [];
    meshes.forEach(function (m) {
      if (!m.getTotalVertices || m.getTotalVertices() < 20 || !/steer|volant|stuur|lenkrad/i.test(m.name + " " + (m.parent ? m.parent.name : ""))) return;
      const bb = m.getBoundingInfo().boundingBox, sz = bb.extendSizeWorld.scale(2);
      const big = Math.max(sz.x, sz.y, sz.z);
      if (big < 0.2 || big > 0.65) return;
      const pos = m.getVerticesData(BABYLON.VertexBuffer.PositionKind); if (!pos) return;
      const n = pos.length / 3; let cx = 0, cy = 0, cz = 0;
      for (let i = 0; i < pos.length; i += 3) { cx += pos[i]; cy += pos[i + 1]; cz += pos[i + 2]; }
      cx /= n; cy /= n; cz /= n;
      // covariance -> the axis with the least spread is the steering column
      let xx = 0, yy = 0, zz = 0, xy = 0, xz = 0, yz = 0;
      for (let i = 0; i < pos.length; i += 3) { const a = pos[i] - cx, b = pos[i + 1] - cy, c = pos[i + 2] - cz; xx += a * a; yy += b * b; zz += c * c; xy += a * b; xz += a * c; yz += b * c; }
      // eigen-decomposition (Jacobi); the wheel's axis has the eigenvalue that stands apart from the other two (a ring has two equal ones)
      const A = [[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]], V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      for (let it = 0; it < 30; it++) {
        let p = 0, q = 1; if (Math.abs(A[0][2]) > Math.abs(A[p][q])) { p = 0; q = 2; } if (Math.abs(A[1][2]) > Math.abs(A[p][q])) { p = 1; q = 2; }
        if (Math.abs(A[p][q]) < 1e-12) break;
        const th = 0.5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]), c = Math.cos(th), sn = Math.sin(th);
        for (let k = 0; k < 3; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - sn * akq; A[k][q] = sn * akp + c * akq; }
        for (let k = 0; k < 3; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - sn * aqk; A[q][k] = sn * apk + c * aqk; }
        for (let k = 0; k < 3; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - sn * vkq; V[k][q] = sn * vkp + c * vkq; }
      }
      const ev = [A[0][0], A[1][1], A[2][2]];
      let best = 0, bestGap = -1;
      for (let k = 0; k < 3; k++) { const o = ev.filter(function (_, j) { return j !== k; }); const gap = Math.abs(ev[k] - (o[0] + o[1]) / 2) - Math.abs(o[0] - o[1]); if (gap > bestGap) { bestGap = gap; best = k; } }
      const v = new BABYLON.Vector3(V[0][best], V[1][best], V[2][best]).normalize();
      m.setPivotPoint(new BABYLON.Vector3(cx, cy, cz));
      out.push({ m: m, axis: v, q0: (m.rotationQuaternion || BABYLON.Quaternion.FromEulerVector(m.rotation)).clone() });
    });
    return out.length > 3 ? [] : out;
  }
  function loadCar(file, len) {
    const def = curCarDef();
    file = file || params.get("car") || def.file; len = len || def.len || 4.8;
    loadingCarFile = file;
    setMsg("Loading car...");
    return BABYLON.SceneLoader.ImportMeshAsync("", (window.WC_REMOTE && window.WC_REMOTE[file]) ? "https://puspendergmail-hub.github.io/wolf-city/models/" : "models/", file, scene, function (ev) {
      setMsg(ev.lengthComputable ? "Car " + Math.round(ev.loaded / ev.total * 100) + "%" : "Car " + (ev.loaded / 1048576).toFixed(1) + " MB");
    }).then(function (res) {
      if (loadingCarFile !== file) { res.meshes.forEach(function (m) { m.dispose(); }); return; }   // a newer car was chosen meanwhile
      unloadCarModel();
      const holder = new BABYLON.TransformNode("modelHolder", scene);
      carModel = { holder: holder, meshes: res.meshes, file: file };
      const root = res.meshes[0];
      root.parent = holder;
      function fit() {
        holder.position.setAll(0); holder.scaling.setAll(1); holder.computeWorldMatrix(true);
        const bb = root.getHierarchyBoundingVectors(true);
        const size = bb.max.subtract(bb.min);
        holder.scaling.setAll(len / (Math.max(size.x, size.z) || 1));
        const hDef = curCarDef().h; if (hDef && size.y > 0) holder.scaling.y = hDef / size.y;      // real roof height for models that come out too tall
        holder.computeWorldMatrix(true);
        const bb2 = root.getHierarchyBoundingVectors(true);
        const c = bb2.min.add(bb2.max).scale(0.5);
        holder.position.set(-c.x, -bb2.min.y, -c.z);
        holder.computeWorldMatrix(true);
        const sz2 = bb2.max.subtract(bb2.min);
        carDims = { W: Math.min(sz2.x, sz2.z) || 1.9, H: sz2.y || 1.45, L: Math.max(sz2.x, sz2.z) || len, rhd: RHD_FILES.indexOf(file) >= 0 };
        try { WIP.dirty = true; LIGHTS.shown = null; } catch (e) { /* */ }
      }
      fit();
      // merged models: front direction checked by hand (1 = front at +z, -1 = front at -z)
      const FRONT = { "cars/baleno.glb": -1, "cars/ciaz.glb": -1, "cars/fortuner.glb": -1, "cars/safari.glb": -1, "veh/taxi.glb": -1, "veh/cyber_car.glb": -1, "veh/firetruck.glb": -1 };
      ["polestar", "raptor", "raptor_pd", "rrsport", "mustang_pd", "rc10", "rc14"].forEach(function (n) { FRONT["veh/" + n + ".glb"] = -1; });
      FRONT["cars/p911t.glb"] = -1; FRONT["cars/rrs18.glb"] = -1;
      ["policecar", "g63b", "ambulance1", "bus", "bus_nagoya", "racecar12", "vulcan", "m5cs", "m8", "gt500", "escalade", "ghost", "supramk4", "maybach", "z370", "diablo", "m5e34", "tahoe_pd", "charger_pd", "brabus", "rr23", "e46"].forEach(function (n) { FRONT["veh/" + n + ".glb"] = 1; });
      ["thar", "supralb", "f1gt", "f1gtr", "g63", "s450", "sclass", "roma", "p1", "tuatara", "mgt3", "sian", "tourbillon", "bolide", "m4", "m3gtr", "p911", "fenomeno"].forEach(function (n) { FRONT["cars/" + n + ".glb"] = 1; });
      const front = FRONT[file] !== undefined ? null : res.meshes.find(function (m) { return /bump_front|bonnet|hood|front/i.test(m.name) && m.getTotalVertices() > 0; });
      if (FRONT[file] === -1) { holder.rotation.y += Math.PI; fit(); }
      if (tempCar && tempCar.flip && tempCar.file === file) { holder.rotation.y += Math.PI; fit(); }   // army models that face backwards
      if (front) {
        const all = root.getHierarchyBoundingVectors(true);
        const c = front.getBoundingInfo().boundingBox.centerWorld;
        if (c.z < (all.min.z + all.max.z) / 2) { holder.rotation.y += Math.PI; fit(); }
      }
      holder.parent = carBody;
      if (file === "veh/bus_nagoya.glb") carModel.interior = buildBusInterior(carDims);
      try { carModel.steerWheels = findSteeringWheels(res.meshes); } catch (e) { carModel.steerWheels = []; }
      try { hideBadges(res.meshes); } catch (e) { /* */ }
      // showroom finish: clear-coated paint, glossy glass, rubber tyres, bright chrome (applied once per material)
      try {
        const done = new Set();
        // one-piece models with a single baked material: give the whole shell a light clear coat so it shines like paint
        const mset = new Set(); res.meshes.forEach(function (m) { if (m.material && m.getTotalVertices && m.getTotalVertices()) mset.add(m.material); });
        if (mset.size <= 2) mset.forEach(function (mt) { if (mt instanceof BABYLON.PBRMaterial && !mt._wcFinish) { mt.clearCoat.isEnabled = true; mt.clearCoat.intensity = 0.8; mt.clearCoat.roughness = 0.03; mt.environmentIntensity = Math.max(mt.environmentIntensity || 1, 1.2); carRefl(mt); dirtMat(mt); } });
        res.meshes.forEach(function (m) {
          const mt = m.material; if (!mt || done.has(mt) || !(mt instanceof BABYLON.PBRMaterial) || mt._wcFinish) return; done.add(mt); mt._wcFinish = true;
          const nm = (mt.name + " " + m.name).toLowerCase();
          if (/glass|window|windscreen|windshield/.test(nm) && !/light|lamp/.test(nm)) { mt.roughness = Math.min(mt.roughness === undefined ? 0.05 : mt.roughness, 0.05); mt.environmentIntensity = 1.4; carRefl(mt); return; }
          if (/tyre|tire|rubber/.test(nm)) { mt.roughness = Math.max(mt.roughness || 0, 0.85); mt.metallic = 0; mt.environmentIntensity = 0.5; return; }
          if (/chrome|chrom|crome|mirror|rim/.test(nm)) { mt.metallic = Math.max(mt.metallic || 0, 0.9); mt.roughness = Math.min(mt.roughness === undefined ? 0.1 : mt.roughness, 0.18); mt.environmentIntensity = 1.3; carRefl(mt); return; }
          if (/paint|body|colou?r|pintura|exterior|carpaint|car_paint|primary|coloured|bodyl/.test(nm) && !/interior|int_|cabin|seat|leather/.test(nm)) {
            // real car paint: glossy base under a mirror-like clear coat that catches the street
            mt.clearCoat.isEnabled = true; mt.clearCoat.intensity = 1; mt.clearCoat.roughness = 0.015;
            mt.environmentIntensity = Math.max(mt.environmentIntensity || 1, 1.25);
            if (mt.roughness === undefined || mt.roughness > 0.3) mt.roughness = 0.24;
            carRefl(mt); dirtMat(mt);
          }
        });
      } catch (e) { }
      // brake lights: materials of the rear lamps glow red when braking
      try {
        const seen = new Set(); carModel.brakeMats = [];
        res.meshes.forEach(function (m) {
          const mt = m.material; if (!mt || seen.has(mt)) return; seen.add(mt);
          if (/tail|rear.?l(i|a)|brake|stop.?l|backlight|lamp_?r|light_?r(ea)?r|rearlamp|taillamp|_rl_|rlight/i.test(mt.name + " " + m.name) && !/glass_?clear|reverse|indicator|turn|signal/i.test(mt.name)) {
            carModel.brakeMats.push({ m: mt, e0: (mt.emissiveColor || BABYLON.Color3.Black()).clone() });
          }
        });
        if (carModel.brakeMats.length > 12) carModel.brakeMats = [];
      } catch (e) { carModel.brakeMats = []; }
      car.computeWorldMatrix(true); carBody.computeWorldMatrix(true); holder.computeWorldMatrix(true);
      root.getHierarchyBoundingVectors(true);
      const inv = carBody.getWorldMatrix().clone().invert();
      const wDummy = res.transformNodes.find(function (n) { return /^wheel_[lr][fr]_dummy$/i.test(n.name); });
      const wDums = res.transformNodes.filter(function (n) { return /^wheel_[lr][fr]_dummy$/i.test(n.name); });
      const wheelNodes = (wDummy && wDummy.getChildren().length >= 2) ? [].concat.apply([], wDums.map(function (d) { return d.getChildren().filter(function (n) { return n.getChildMeshes; }); }))
        : res.transformNodes.filter(function (n) { return /^(roda|wheel)(_[lr][fr])?(\.\d+)?$/i.test(n.name); });
      const wheelMeshSet = new Set();
      // wheels split into several parts (wheel_lf, wheel_lf.001 ...) turn together around one centre
      const wGroups = [];
      wheelNodes.forEach(function (n) {
        const mm = /^(wheel_[lr][fr])(\.\d+)?$/i.exec(n.name);
        // parts of one wheel share a name and sit together; some models name all four wheels alike, so group by place too
        const bb0 = n.getHierarchyBoundingVectors(true), c0 = isFinite(bb0.min.x) ? bb0.min.add(bb0.max).scale(0.5) : null;
        const g = mm ? wGroups.find(function (q) { return q.key === mm[1].toLowerCase() && (!c0 || !q.c || BABYLON.Vector3.Distance(q.c, c0) < 0.5 * (len / 4.6) * (carDims ? 1 : 1)); }) : null;
        if (g) g.nodes.push(n); else wGroups.push({ key: mm ? mm[1].toLowerCase() : null, nodes: [n], c: c0 });
      });
      wGroups.forEach(function (g) {
        let mn = null, mx = null;
        g.nodes.forEach(function (n) { const bb = n.getHierarchyBoundingVectors(true); if (!isFinite(bb.min.x)) return; mn = mn ? BABYLON.Vector3.Minimize(mn, bb.min) : bb.min.clone(); mx = mx ? BABYLON.Vector3.Maximize(mx, bb.max) : bb.max.clone(); });
        if (!mn) return;
        const cw = mn.add(mx).scale(0.5);
        const cl = BABYLON.Vector3.TransformCoordinates(cw, inv);
        const pivot = new BABYLON.TransformNode("mwPivot", scene);
        pivot.parent = carBody; pivot.position.copyFrom(cl);
        const spin = new BABYLON.TransformNode("mwSpin", scene);
        spin.parent = pivot;
        pivot.computeWorldMatrix(true); spin.computeWorldMatrix(true);
        g.nodes.forEach(function (n) { n.setParent(spin); n.getChildMeshes(false).forEach(function (m) { wheelMeshSet.add(m); }); });
        modelWheels.push({ pivot: pivot, spin: spin, front: cl.z > 0, r: Math.max(0.2, (mx.y - mn.y) / 2) });
      });
      res.meshes.forEach(function (m) {
        if (m.getTotalVertices() > 0) {
          shadowCasters.push(m);
          if (!wheelMeshSet.has(m)) carMeshes.push(m);
          const mats = m.material ? (m.material.subMaterials || [m.material]) : [];
          mats.forEach(function (mt) { if (mt) carMats[mt.name] = mt; });
        }
      });
      codeCar.forEach(function (m) { m.setEnabled(false); });
      // body parts that can break off (GTA style): bumpers, bonnet, boot, doors
      res.transformNodes.forEach(function (n) {
        const nm = n.name.toLowerCase();
        if (!/^(bump_front|bump_rear|bonnet|boot|door_lf|door_rf|door_lr|door_rr)_(ok|dummy)$/.test(nm)) return;
        const bb = n.getHierarchyBoundingVectors(true);
        if (!isFinite(bb.min.x)) return;
        const c = BABYLON.Vector3.TransformCoordinates(bb.min.add(bb.max).scale(0.5), inv);
        parts.push({ node: n, name: nm, local: c, hp: nm.indexOf("door") === 0 ? 70 : 45, off: false,
          parent: n.parent, pos: n.position.clone(), rot: n.rotationQuaternion ? n.rotationQuaternion.clone() : null, rotE: n.rotation.clone(), scl: n.scaling.clone() });
      });
      usingModel = true;
      applyCar(true);
      if (carReadyResolve) carReadyResolve();
      if (shadowGen) res.meshes.forEach(function (m) { if (m.getTotalVertices && m.getTotalVertices() > 0) shadowGen.addShadowCaster(m, false); });
    }).catch(function (e) { console.warn("car model failed", e); });
  }

  // cheap soft shadow under the car
  const blob = BABYLON.MeshBuilder.CreateGround("blob", { width: 2.6, height: 5.4 }, scene);
  (function () {
    const t = new BABYLON.DynamicTexture("blobTex", { width: 64, height: 128 }, scene, false);
    const ctx = t.getContext();
    const g = ctx.createRadialGradient(32, 64, 4, 32, 64, 60);
    g.addColorStop(0, "rgba(0,0,0,0.75)"); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 128); t.hasAlpha = true; t.update();
    const m = new BABYLON.StandardMaterial("blobMat", scene);
    m.diffuseTexture = t; m.useAlphaFromDiffuseTexture = true; m.disableLighting = true;
    m.emissiveColor = new BABYLON.Color3(0, 0, 0); m.zOffset = -4;
    blob.material = m; blob.isPickable = false;
  })();

  // ---------- Car physics ----------
  const input = { wheelie: false, cruise: false, gas: false, brake: false, rev: false, left: false, right: false, hand: false, axis: 0, axisOn: false };
  const st = { sink: 0, x: W.spawn.x, z: W.spawn.z, y: 0.2, heading: W.spawn.heading, vx: 0, vz: 0, vy: 0, steer: 0, air: false, hp: 100, pitch: 0, roll: 0, vF: 0, vR: 0 };
  const WB = 2.8, BRAKE = 24;
  const GEAR_TOP = [0.2, 0.35, 0.5, 0.66, 0.83, 1.0], GEAR_PULL = [1.5, 1.25, 1.05, 0.9, 0.78, 0.68];
  let MAX_SPEED = 58, ACCEL = 10, GRIP = 1;
  const CIRCLES = [-1.55, 0, 1.55], CR = 1.05;
  const near = [];
  let lastSafe = { x: st.x, z: st.z, heading: st.heading };
  let camShake = 0, landSquash = 0;
  const susp = { r: 0, vr: 0, p: 0, vp: 0, hy: 0, hv: 0 };

  const heliUpB = document.getElementById("heliUp"), heliDnB = document.getElementById("heliDn");
  let heliWired = false;
  function wireHeli() { heliWired = true; [[heliUpB, "up"], [heliDnB, "down"]].forEach(function (q) {
    if (!q[0]) return;
    const on = function (e) { e.preventDefault(); flight[q[1]] = 1; }, off = function (e) { e.preventDefault(); flight[q[1]] = 0; };
    q[0].addEventListener("touchstart", on, { passive: false }); q[0].addEventListener("touchend", off, { passive: false }); q[0].addEventListener("touchcancel", off);
    q[0].addEventListener("mousedown", on); q[0].addEventListener("mouseup", off); q[0].addEventListener("mouseleave", off);
  }); }
  let heliUI = false;
  function showHeliUI(v) { if (v === heliUI) return; heliUI = v; if (v && !heliWired) wireHeli(); if (heliUpB) heliUpB.style.display = heliDnB.style.display = v ? "block" : "none"; if (!v) { flight.up = flight.down = 0; } }
  function surfaceGrip() {
    const gy = W.terrainH(st.x, st.z), onT = Math.abs(st.y - gy) < 1.2;
    let mu = 1, name = "asphalt";
    const gk = onT && W.ground ? W.ground(st.x, st.z) : 1;
    if (onT && gk !== 1) {
      if (snowApplied) { mu = 0.5; name = "snow"; }
      else if (gk === 2) { mu = 0.72; name = "dirt"; }
      else if (W.desertF && W.desertF(st.x, st.z) > 0.5) { mu = 0.58; name = "sand"; }
      else { mu = 0.64; name = "grass"; }
    } else if (snowApplied) { mu = 0.62; name = "snowy road"; }
    // rain: a wet road holds about 70 % of the dry grip; very wet and fast: the tyres start to aquaplane
    const sp = Math.hypot(st.vx, st.vz);
    if (wetAmt > 0.05 && name !== "snow") { mu *= 1 - 0.3 * wetAmt; if (wetAmt > 0.6 && sp > 26) mu *= 1 - Math.min(0.3, (sp - 26) * 0.02) * wetAmt; name = "wet " + name; }
    // flooded ground next to the water (shallow edge): it slides a lot
    if (onT && gy < W.WATER + 0.25 && gy > W.WATER - 0.9) { mu = Math.min(mu, 0.38); name = "water"; }
    return { mu: mu, name: name };
  }
  // drift points: sliding sideways at speed scores, longer drifts build a combo; points turn into gold when the drift ends
  const DR = { on: false, pts: 0, t: 0, idle: 0, el: null };
  function driftTick(dt, vF, vR) {
    if (!DR.el) {
      DR.el = document.createElement("div"); DR.el.id = "driftHud";
      DR.el.style.cssText = "position:absolute;top:64px;left:50%;transform:translateX(-50%) skewX(-10deg);z-index:7;display:none;pointer-events:none;text-align:center;font:900 italic 30px/1 system-ui,sans-serif;color:#fff;text-shadow:0 0 12px #ff3d7f,0 2px 0 #000;letter-spacing:1px";
      (document.getElementById("wrap") || document.body).appendChild(DR.el);
    }
    const ang = Math.atan2(Math.abs(vR), Math.abs(vF) + 0.01);
    const sliding = mode === "car" && pl.seat !== "pass" && !st.air && Math.abs(vF) > 8 && ang > 0.2 && ang < 1.35 && !isBike() && !tempCar;
    if (sliding) {
      if (!DR.on) { DR.on = true; DR.pts = 0; DR.t = 0; }
      DR.t += dt; DR.idle = 0;
      const combo = 1 + Math.floor(DR.t / 2);
      DR.pts += Math.abs(vF) * ang * dt * 22 * combo;
      DR.el.style.display = "block";
      DR.el.innerHTML = "DRIFT<br><span style='font-size:40px;color:#ffd54a'>" + Math.round(DR.pts).toLocaleString() + "</span>" + (combo > 1 ? " <span style='font-size:22px;color:#7cf'>x" + combo + "</span>" : "");
    } else if (DR.on) {
      DR.idle += dt;
      if (DR.idle > 1.2 || st.hp <= 0) {
        DR.on = false; DR.el.style.display = "none";
        const p = Math.round(DR.pts), g = Math.floor(p / 40);
        if (p > 150) { save.gold += g; writeSave(); try { updateMoneyUI(); } catch (e) { /* */ } toast("🔥 Drift " + p.toLocaleString() + " pts  →  🪙 +" + g); }
      }
    }
  }
  const phys2 = { u: 0, v: 0, r: 0 };
  let phys2P = null, phys2Key = "";
  function usePhys2() { return !!window.WCPhys && !isBike() && !tempCar; }
  function phys2Params() {
    const c = curCarDef() || {}, k = (carDims ? carDims.L + "|" + carDims.H : "") + "|" + GRIP + "|" + (c.id || "");
    if (k !== phys2Key || !phys2P) {
      phys2Key = k;
      const kind = carDims && carDims.H > 1.62 ? "suv" : (c.speed || 1) >= 1.35 ? "super" : "car";
      phys2P = window.WCPhys.params(carDims, GRIP, kind);
      phys2P.drive = kind === "super" ? 0.62 : kind === "suv" ? 0.5 : 1;     // supercars: AWD with a rear bias; SUVs: 4x4; others: rear-wheel drive
    }
    return phys2P;
  }
  function updateCar(dt) {
    try { ignitionTick(dt); } catch (e) { ign = null; }
    const isHeli = !!(tempCar && tempCar.kind === "heli"), isPlane = !!(tempCar && tempCar.kind === "plane");
    showHeliUI((isHeli || isPlane) && mode === "car" && pl.seat !== "pass");
    if (isHeli) { updateHeli(dt); return; }
    if (tempCar && tempCar.kind === "boat") { updateBoat(dt); return; }
    if (isPlane) { if (mode === "car") updatePlane(dt); else planeHud(null); return; }
    const fx = Math.sin(st.heading), fz = Math.cos(st.heading);
    const rx = fz, rz = -fx;
    let vF = st.vx * fx + st.vz * fz;
    let vR = st.vx * rx + st.vz * rz;
    const dead = st.hp <= 0;

    const target = input.axisOn ? input.axis : (input.left ? -1 : 0) + (input.right ? 1 : 0);
    const maxSteer = 0.6 / (1 + Math.abs(vF) * 0.04);
    const sWant = target * maxSteer, centring = Math.abs(sWant) < Math.abs(st.steer) - 0.01;
    const sRate = centring ? 6.5 : 4.2 / (1 + Math.abs(vF) * 0.012);
    st.steer += (sWant - st.steer) * Math.min(1, dt * sRate);

    if (!st.air) {
      const vF0 = vF;
      // what the tyres are on: dry asphalt, wet road (rain), grass, dirt, sand, snow, flooded ground
      const SG = surfaceGrip(); st.surfMu = SG.mu; st.surfName = SG.name;
      // 6-speed gearbox: strong pull in low gears, a short torque cut on each upshift (with an exhaust pop)
      const vAbs = Math.max(0, vF), GT = GEAR_TOP;
      if (!st.gear) st.gear = 1;
      if (st.gear < 6 && vAbs > GT[st.gear - 1] * MAX_SPEED * 0.97 && input.gas) { st.gear++; st.shiftT = 0.16; backfire(isBike() ? 0.35 : 0.3 + Math.random() * 0.2); }
      else if (st.gear > 1 && vAbs < GT[st.gear - 2] * MAX_SPEED * 0.78) st.gear--;
      const glo = st.gear > 1 ? GT[st.gear - 2] * MAX_SPEED * 0.6 : 0, ghi = GT[st.gear - 1] * MAX_SPEED;
      st.rpm = Math.max(0.12, Math.min(1, (vAbs - glo) / Math.max(1, ghi - glo)));
      st.shiftT = Math.max(0, (st.shiftT || 0) - dt);
      if (input.gas && !dead && !engineOn && clock - (st.startHint || 0) > 3) { st.startHint = clock; toast("🔑 Press ENGINE START first"); }
      // standing rev: hold GAS and BRAKE together when stopped: the engine screams, flames and bangs from the exhaust
      // speed lock (cruise): keeps the speed it was locked at; brake switches it off
      if (input.cruise) {
        if (input.brake || !engineOn || dead) { input.cruise = false; cruiseUI(); }
        else if (!input.gas) { const want = st.cruiseV || 0; if (vF < want - 0.3) { st.cruiseGas = true; } else st.cruiseGas = false; }
      } else st.cruiseGas = false;
      const revIn = input.gas && input.brake && Math.abs(vF) < 1.5 && engineOn && !dead;
      st.revIn = revIn; st.revRpm = st.revRpm || 0;
      if (revIn) { st.revRpm = Math.min(1, st.revRpm + dt * 1.8); if (st.revRpm > 0.96 && clock - (st.popT || 0) > 0.12) { st.popT = clock; backfire(0.55); } }
      else {
        if (st.revRpm > 0.55 && !input.gas) st.crackle = 0.5 + st.revRpm * 0.5;
        st.revRpm = Math.max(0, st.revRpm - dt * 2.4);
        if (st.lastGas && !input.gas && vAbs > 14 && st.rpm > 0.6) st.crackle = isBike() ? 0.8 : 0.45;   // lift off the throttle at high revs: crackle and pop
      }
      st.lastGas = input.gas;
      if (st.crackle > 0) { st.crackle -= dt; if (clock - (st.popT || 0) > 0.07 + Math.random() * 0.12) { st.popT = clock; backfire(0.3 + Math.random() * 0.4); } }
      if ((input.gas || st.cruiseGas) && !dead && engineOn && !revIn) {
        const tq = 0.78 + 0.42 * Math.sin(st.rpm * Math.PI * 0.85);
        const fOk = fuelNow() > 0 ? 1 : (vAbs < 4 ? 0.3 : 0);
        let dvE = ACCEL * GEAR_PULL[st.gear - 1] * tq * (st.shiftT > 0 ? 0.15 : 1) * Math.pow(Math.max(0, 1 - vAbs / MAX_SPEED), 0.5) * dt * (st.hp < 30 ? 0.5 : 1) * fOk;
        // traction: the driven tyres can only push as hard as their grip allows; the rest is wheelspin and smoke
        const trac = 9.81 * 1.15 * GRIP * SG.mu * (isBike() ? 0.7 : 0.62) * dt;
        st.spinX = Math.max(0, dvE - trac) / Math.max(dt, 0.001); if (dvE > trac) dvE = trac + (dvE - trac) * 0.25;
        vF += dvE;
        useFuel(Math.max(2, vAbs) * dt);
      }
      // nitro: a strong push and a higher top speed while the tank lasts
      st.n2o = st.n2o === undefined ? 100 : st.n2o;
      st.boost = !!(input.nitro && st.n2o > 0 && !dead && vF > -1);
      if (st.boost) { st.n2o = Math.max(0, st.n2o - dt * 22); vF += 11 * dt * Math.max(0, 1 - vAbs / (MAX_SPEED * 1.35)); }
      else st.n2o = Math.min(100, st.n2o + dt * 5);
      // brake: stops the car. reverse: brakes when going forward, then drives backwards
      if (input.brake) { const bMax = Math.min(BRAKE * 1.15, 9.81 * 1.15 * GRIP * SG.mu); st.absOn = BRAKE * 1.15 > bMax * 1.05 && Math.abs(vF) > 4; vF -= Math.sign(vF) * Math.min(Math.abs(vF), bMax * dt); } else st.absOn = false;
      if (input.rev) {
        if (vF > 0.5) vF -= BRAKE * dt;
        else if (!dead) vF = Math.max(-14, vF - 6 * dt);
      }
      if (input.hand) vF -= Math.sign(vF) * Math.min(Math.abs(vF), 6 * dt);
      vF -= (0.0011 * vF * Math.abs(vF) + (Math.abs(vF) > 0.5 ? 0.3 : 0.9) * Math.sign(vF)) * dt;   // air drag + tyre rolling resistance
      // engine braking: lifting off in gear slows the car like a real one (more in low gears)
      if (!input.gas && !st.cruiseGas && engineOn && vF > 3 && !input.brake) vF -= (0.35 + 1.0 * (1 - (st.gear || 1) / 6)) * dt;
      if (!input.gas && !input.rev && Math.abs(vF) < 0.3) vF = 0;
      if (usePhys2()) {
        // real tyre physics (src/carphys.js): slip angles, weight transfer, friction circle, turning inertia
        const P2 = phys2Params(), ax = (vF - vF0) / Math.max(dt, 0.001);
        phys2.u = vF; phys2.v = vR; phys2.r = st.yawR || 0;
        P2.snow = !!snowApplied; P2.surf = SG.mu;
        window.WCPhys.step(phys2, { steer: st.steer, ax: Math.max(-12, Math.min(8, ax)), hand: !!input.hand, driveRear: P2.drive, throttle: input.gas ? 1 : 0 }, P2, dt);
        vF = phys2.u; vR = phys2.v; st.yawR = phys2.r;
        st.heading += st.yawR * dt;
      } else {
      // turning with weight: the tyres can only push so hard sideways (fast = wider line, like a real car),
      // and the car's mass makes it take a moment to start and stop rotating
      let yaw = (vF / WB) * Math.tan(st.steer);
      const sliding = Math.abs(vR) > 3.2;
      const aMax = 9.81 * 1.1 * GRIP * (snowApplied ? 0.7 : 1);
      // weight transfer: braking loads the front tyres (sharper turn-in), full throttle unloads them (a little understeer)
      const wt = 1 + (input.brake && vF > 5 ? 0.18 : 0) - (input.gas && !sliding ? 0.06 : 0);
      const yawLim = aMax / Math.max(2, Math.abs(vF)) * (input.hand ? 2.6 : sliding ? 2.0 : 1.6) * wt;   // ~2g: forgiving like an action game, but you feel the speed in corners
      yaw = Math.max(-yawLim, Math.min(yawLim, yaw));
      if (input.hand && Math.abs(vF) > 6) yaw *= 1.7;
      // power oversteer: flooring it while already sliding swings the tail out a bit more (drift with the throttle)
      // (only while steering into the slide; counter-steer catches it, so holding GAS on a phone never spins you round)
      if (sliding && input.gas && !input.hand && !isBike() && Math.abs(vF) > 8 && Math.abs(st.steer) > 0.08 && Math.sign(st.steer) === -Math.sign(vR || 0)) yaw += Math.sign(vR || 0) * -0.15 * Math.min(1, Math.abs(vR) / 8);
      st.yawR = (st.yawR || 0) + (yaw - (st.yawR || 0)) * Math.min(1, dt * (sliding ? 4.5 : 8.5));
      st.heading += st.yawR * dt;
      // tyres: full grip until they slide, then less grip (a slide carries on, like a real drift)
      const grip = (input.hand ? 1.4 : Math.abs(vR) > 3.2 ? (input.gas ? 2.6 : 3.6) : (Math.abs(vF) > 25 && Math.abs(st.steer) > 0.1 ? 5 : 9)) * GRIP * (snowApplied ? 0.72 : 1) * (0.35 + 0.65 * SG.mu);
      const cs = Math.abs(vR) > 3.2 && Math.abs(st.steer) > 0.06 && Math.sign(st.steer) === Math.sign(vR) && !input.hand ? 1.6 : 1;   // counter-steer catches a slide
      vR *= Math.exp(-grip * cs * dt);
      }
      st.heading += (st.yawV || 0) * dt; st.yawV = (st.yawV || 0) * Math.exp(-dt * 2.5);      // spin from crashes
      const nfx = Math.sin(st.heading), nfz = Math.cos(st.heading);
      st.vx = nfx * vF + nfz * vR; st.vz = nfz * vF - nfx * vR;
      try { driftTick(dt, vF, vR); } catch (e) { /* */ }
      try { dirtTick(dt, SG.name, Math.abs(vF)); } catch (e) { /* */ }
    }

    st.x += st.vx * dt;
    st.z += st.vz * dt;
    const lim = W.HALF - 20;
    if (Math.abs(st.x) > lim || Math.abs(st.z) > lim) {
      st.x = Math.max(-lim, Math.min(lim, st.x)); st.z = Math.max(-lim, Math.min(lim, st.z));
      st.vx *= -0.3; st.vz *= -0.3;
    }

    collide();

    // ground / air
    const cf = Math.sin(st.heading), cz2 = Math.cos(st.heading);
    const hf = W.groundH(st.x + cf * 1.4, st.z + cz2 * 1.4, st.y);
    const hb = W.groundH(st.x - cf * 1.4, st.z - cz2 * 1.4, st.y);
    const hl = W.groundH(st.x - cz2 * 0.8, st.z + cf * 0.8, st.y);
    const hr = W.groundH(st.x + cz2 * 0.8, st.z - cf * 0.8, st.y);
    const g = (hf + hb + hl + hr) / 4;
    if (st.air) {
      st.vy -= 9.81 * 1.5 * dt;
      st.y += st.vy * dt;
      // in the air the nose follows the flight path, like a real car
      const hs = Math.max(4, Math.hypot(st.vx, st.vz));
      st.pitch += (-Math.atan2(st.vy, hs) * 0.7 - st.pitch) * Math.min(1, dt * 1.5);
      st.roll *= Math.exp(-dt * 1.2);
      if (st.y <= g) {
        if (st.vy < -10) hit(Math.abs(st.vy) * 0.6, new BABYLON.Vector3(0, 1, 0), new BABYLON.Vector3(st.x, st.y + 0.2, st.z));
        landSquash = Math.min(0.22, Math.abs(st.vy) * 0.02);            // suspension squashes on landing, then springs back
        if (Math.abs(st.vy) > 4) { camShake = Math.max(camShake || 0, Math.min(0.6, Math.abs(st.vy) * 0.05)); try { crashSound(Math.min(0.5, Math.abs(st.vy) * 0.03)); } catch (e) { /* */ } }
        st.y = g; st.vy = 0; st.air = false;
      }
    } else {
      const prevY = st.y;
      // real jumps: when the ground falls away faster than gravity can pull the car down, it flies
      // (over bumps, crests, ramps and kerbs), keeping the upward speed it had on the slope
      const vyPred = st.vy - 9.81 * 1.5 * dt, yPred = prevY + vyPred * dt;
      if (yPred > g + 0.018 && Math.hypot(st.vx, st.vz) > 9) {
        st.air = true; st.vy = vyPred; st.y = yPred;
      } else {
        st.vy = Math.max(-25, Math.min(25, (g - prevY) / Math.max(dt, 0.001)));
        st.y = g;
      }
      const tp = Math.atan2(hb - hf, 2.8), tr = Math.atan2(hl - hr, 1.6);
      st.pitch += (tp - st.pitch) * Math.min(1, dt * 10);
      st.roll += (tr - st.roll) * Math.min(1, dt * 10);
    }

    if (st.sink > 0 || (g < W.WATER - 0.9 && st.y < W.WATER + 0.6)) {
      // car drives into deep water: it floats a moment, then sinks, then we go back to the road
      if (!st.sink) { st.sink = 0.001; toast("Your car is sinking! 🌊"); splash(); }
      st.sink += dt;
      st.vx *= Math.exp(-dt * 2.5); st.vz *= Math.exp(-dt * 2.5);
      st.air = false; st.vy = 0;
      st.y = Math.max(g, W.WATER - 0.4 - st.sink * 0.9);
      st.pitch += (0.25 - st.pitch) * dt;
      if (st.sink > 3.5) { st.sink = 0; toast("Car back on the road 🚗"); repairCar(); respawn(lastSafe); }
    } else if (!st.air && Math.random() < 0.02 && g > W.WATER + 1) {
      lastSafe = { x: st.x, z: st.z, heading: st.heading };
    }

    car.position.set(st.x, st.y, st.z);
    car.rotation.set(st.pitch, st.heading, st.roll);
    blob.position.set(st.x, W.groundH(st.x, st.z, st.y) + 0.06, st.z);
    blob.rotation.set(st.pitch, st.heading, st.roll);
    blob.visibility = st.air ? 0.4 : 1;

    // suspension: the body rolls out in turns, squats when you accelerate, dives when you brake, rocks back and settles, and feels the road
    const lat = (usePhys2() && st.yawR !== undefined ? vF * st.yawR : vF * vF / WB * Math.tan(st.steer)), dts = Math.min(dt, 0.05);
    const aLong = (vF - (susp.pv === undefined ? vF : susp.pv)) / Math.max(dts, 0.001); susp.pv = vF;
    const tRoll = Math.max(-0.07, Math.min(0.07, -lat * 0.0065)), tPitch = Math.max(-0.045, Math.min(0.055, -aLong * 0.005));
    susp.vr += ((tRoll - susp.r) * 55 - susp.vr * 7.5) * dts; susp.r += susp.vr * dts;
    susp.vp += ((tPitch - susp.p) * 65 - susp.vp * 8) * dts; susp.p += susp.vp * dts;
    const spd = Math.abs(vF), rough = st.air ? 0 : Math.min(1, spd / 25) * (0.004 + (Math.abs(g - (susp.lastG === undefined ? g : susp.lastG)) > 0.03 ? 0.02 : 0));
    susp.lastG = g; susp.hv += ((Math.sin(clock * 17.3) * Math.sin(clock * 5.1) * rough - susp.hy) * 160 - susp.hv * 10) * dts; susp.hy += susp.hv * dts;
    carBody.rotation.z = susp.r; carBody.rotation.x = susp.p;
    if (!(landSquash > 0.0005)) carBody.position.y = modBaseY() + susp.hy;
    if (isBike() && !tempCar) {
      // motorbike: leans into the corner (more with speed), pops a wheelie on a hard launch, front wheel steers less
      const leanT = Math.max(-0.5, Math.min(0.5, Math.atan(lat / 9.8) * 0.85)) * Math.min(1, Math.max(0, spd - 2) / 8);
      susp.lean = (susp.lean || 0) + (leanT - (susp.lean || 0)) * Math.min(1, dts * 5);
      const wTarget = input.wheelie && engineOn && !st.air && vF > 0.8 && !input.brake ? Math.min(0.62, 0.42 + Math.max(0, 20 - vF) * 0.01) + (st.boost ? 0.06 : 0)
        : (input.gas && engineOn && !st.revIn && !st.air && vF > 1 && vF < 16 && st.gear <= 2 && !input.brake) ? 0.32 + (st.boost ? 0.12 : 0) : 0;
      susp.wh = (susp.wh || 0) + (wTarget - (susp.wh || 0)) * Math.min(1, dts * (wTarget > (susp.wh || 0) ? 2.2 : 4));
      carBody.rotation.z = -susp.lean; carBody.rotation.x = susp.p * 0.5 - susp.wh;
      carBody.position.y = modBaseY() + susp.hy + Math.sin(susp.wh) * (carDims.L || 2) * 0.42 + Math.abs(Math.sin(susp.lean)) * -0.05;
    }
    // landing: the body drops onto the springs and bounces back
    if (landSquash > 0.0005) {
      landSquash *= Math.exp(-dt * 5);
      carBody.position.y = modBaseY() - landSquash * Math.cos(clock * 22);
      carBody.rotation.x += landSquash * 0.25 * Math.sin(clock * 18);
    } else if (landSquash) { landSquash = 0; carBody.position.y = modBaseY(); }

    if (carModel && carModel.brakeMats && carModel.brakeMats.length) {
      const br = (input.brake || (input.rev && vF > 0.5) || input.hand) && !dead;
      const tl = !!LIGHTS.shown, key = (br ? 2 : 0) + (tl ? 1 : 0);
      if (key !== carModel.braking) {
        carModel.braking = key;
        carModel.brakeMats.forEach(function (b) { if (b.m.emissiveColor) b.m.emissiveColor = br ? new BABYLON.Color3(1, 0.05, 0.03) : tl ? new BABYLON.Color3(0.45, 0.02, 0.015) : b.e0.clone(); if (b.m.emissiveIntensity !== undefined) b.m.emissiveIntensity = br ? 2.2 : tl ? 1.3 : 1; });
      }
    }
    if (carModel && carModel.steerWheels) carModel.steerWheels.forEach(function (s1) { s1.m.rotationQuaternion = s1.q0.multiply(BABYLON.Quaternion.RotationAxis(s1.axis, -st.steer * 3.8)); });
    cockpitTick(!!CAM_MODES[camMode].fp);
    // burnout (hold BRAKE + GAS while stopped): the back tyres spin flat out and smoke; steer to swing the tail round in a donut
    const burnNow = !!st.revIn && !st.air;
    if (burnNow && Math.abs(st.steer || 0) > 0.15 && !isBike()) { st.heading += st.steer * dt * 1.6; }
    // independent suspension: each wheel follows the ground under it (twisted ground, kerbs, ramps), the body stays level-ish
    try {
      if (modelWheels.length === 4 && !st.air && !isBike()) {
        const H = {};
        modelWheels.forEach(function (w) { const p = w.pivot.getAbsolutePosition(); H[(w.front ? "f" : "r") + (w.pivot.position.x > 0 ? "l" : "r")] = W.groundH(p.x, p.z, st.y + 1); });
        if (H.fl !== undefined && H.fr !== undefined && H.rl !== undefined && H.rr !== undefined) {
          const e = Math.max(-0.12, Math.min(0.12, (H.fl - H.fr - H.rl + H.rr) / 4));
          const bump = Math.min(1, Math.abs(vF) / 20) * 0.006;
          modelWheels.forEach(function (w, i) {
            const k = (w.front ? 1 : -1) * (w.pivot.position.x > 0 ? 1 : -1);
            const want = e * k + Math.sin(clock * (19 + i * 3.7) + i) * bump;
            const prev = w._sus || 0, now = prev + (want - prev) * Math.min(1, dt * 14);
            w.pivot.position.y += now - prev; w._sus = now;
          });
        }
      } else modelWheels.forEach(function (w) { if (w._sus) { w.pivot.position.y -= w._sus; w._sus = 0; } });
    } catch (e) { /* */ }
    modelWheels.forEach(function (w) {
      const ws = (burnNow && !w.front ? 38 * (0.4 + (st.revRpm || 0)) : vF + (!w.front ? Math.min(30, (st.spinX || 0) * 0.7) : 0)) * (st.absOn && (st.surfMu || 1) < 0.8 ? 0.55 + 0.45 * Math.sin(clock * 38) : 1);   // launch wheelspin, ABS pulsing on slippery roads
      w.spin.rotation.x += ws * dt / w.r;
      if (w.front) w.pivot.rotation.y = st.steer * (isBike() ? 0.45 : 1);
    });

    const burnout = !st.air && st.hp > 0 && ((input.gas && vF > -0.5 && vF < 7 && st.gear === 1) || !!st.revIn);
    // tyre squeal on asphalt: sliding sideways, hard braking at speed, burnouts
    try {
      if (audio && !isBike() && !tempCar) {
        if (!audio.squeal) {
          const ctx = audio.ctx, src = ctx.createBufferSource(); src.buffer = audio.nb; src.loop = true;
          const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1500; bp.Q.value = 9;
          const bp2 = ctx.createBiquadFilter(); bp2.type = "peaking"; bp2.frequency.value = 2600; bp2.gain.value = 8; bp2.Q.value = 6;
          const g = ctx.createGain(); g.gain.value = 0; src.connect(bp); bp.connect(bp2); bp2.connect(g); g.connect(audio.master || ctx.destination); src.start();
          audio.squeal = { g: g, bp: bp };
        }
        const paved = !st.air && (!W.ground || W.ground(st.x, st.z) === 1);
        const sl = Math.abs(vR), hardBrake = (input.brake || input.hand) && Math.abs(vF) > 12;
        const dryish = (st.surfMu || 1) > 0.85;   // wet roads hiss instead of squealing
        let want = paved ? (Math.min(1, Math.max(0, (sl - 2.8) / 6)) * 0.32 + (hardBrake && !st.absOn ? 0.16 : hardBrake ? 0.08 : 0)) * (dryish ? 1 : 0.35) + (st.revIn ? 0.22 : 0) + Math.min(0.2, (st.spinX || 0) * 0.02) : 0;
        if (mode !== "car" || !engineOn) want = 0;
        const t = audio.ctx.currentTime; audio.squeal.g.gain.setTargetAtTime(want, t, 0.06);
        audio.squeal.bp.frequency.setTargetAtTime(1300 + Math.min(900, sl * 60) + Math.sin(clock * 9) * 80, t, 0.05);
      } else if (audio && audio.squeal) audio.squeal.g.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.05);
    } catch (e) { /* */ }
    // dirt track: brown dust and mud; grass: a little dust and green bits; desert: sand; snow: white spray. Paved road: tyre smoke only.
    const onGround = !st.air && !tempCar && Math.abs(st.y - W.terrainH(st.x, st.z)) < 1.2;
    const gk = W.ground ? W.ground(st.x, st.z) : 1;
    const surf = !onGround || gk === 1 ? 0 : snowApplied ? 4 : gk === 2 ? 2 : W.desertF(st.x, st.z) > 0.5 ? 3 : 1;
    const spdA = Math.abs(vF), slide = Math.abs(vR), fpv = CAM_MODES[camMode].fp;
    const dk = carDims.W + "|" + carDims.L + "|" + isBike();
    if (dk !== dustDimKey) { dustDimKey = dk; dustE.forEach(function (e, k) { e.position.set(isBike() ? 0 : (k ? 1 : -1) * (carDims.W / 2 - 0.25), 0.08, -carDims.L / 2 + (isBike() ? 0.35 : 0.85)); }); }
    if (surf) {
      const C = surf === 2 ? [0.56, 0.45, 0.33, 0.45] : surf === 3 ? [0.78, 0.66, 0.48, 0.3] : surf === 4 ? [0.95, 0.96, 1, 0.5] : [0.55, 0.47, 0.34, 0.16];
      const B = surf === 1 ? [0.2, 0.32, 0.12] : surf === 4 ? [0.92, 0.94, 0.98] : surf === 3 ? [0.7, 0.58, 0.4] : [0.3, 0.22, 0.14];
      const k = surf === 1 ? 0.35 : 1, base = Math.max(0, spdA - 2) * 4.5 + slide * 22 + (burnout ? 50 : 0);
      dustFx.forEach(function (ps) { ps.color1.set(C[0], C[1], C[2], C[3]); ps.color2.set(C[0] * 0.9, C[1] * 0.9, C[2] * 0.9, C[3] * 0.6); ps.emitRate = Math.min(140, base * k); });
      debrisFx.forEach(function (ps) { ps.color1.set(B[0], B[1], B[2], 1); ps.color2.set(B[0] * 1.3, B[1] * 1.3, B[2] * 1.3, 1); ps.emitRate = spdA > 4 || slide > 2 || burnout ? Math.min(70, (spdA * 1.2 + slide * 10 + (burnout ? 30 : 0)) * (surf === 3 ? 0.4 : 1)) : 0; });
      driftSmoke.emitRate = 0;
    } else {
      dustFx.forEach(function (ps) { ps.emitRate = 0; }); debrisFx.forEach(function (ps) { ps.emitRate = 0; });
      driftSmoke.emitRate = (!st.air && Math.abs(vR) > 4) ? 160 * ((st.surfMu || 1) < 0.85 ? 0.35 : 1) : st.revIn ? 260 * (0.3 + (st.revRpm || 0)) : burnout ? 70 : (st.spinX || 0) > 2 && Math.abs(vF) < 14 ? Math.min(140, st.spinX * 12) : 0;
      if (fpv && !st.revIn) driftSmoke.emitRate = 0;
    }
    st.vF = vF; st.vR = vR;
    if (!st.air && (Math.abs(vR) > 3.5 || (input.brake && vF > 12) || (input.hand && vF > 6) || burnout)) addSkid();
    else skidLast = null;
  }

  // ---------- Nitro flame from the exhaust ----------
  const n2oFx = new BABYLON.ParticleSystem("n2o", 120, scene);
  n2oFx.particleTexture = new BABYLON.Texture("data:image/svg+xml;base64," + btoa("<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32'><radialGradient id='g'><stop offset='0' stop-color='#fff'/><stop offset='0.4' stop-color='#6cf'/><stop offset='1' stop-color='#06f' stop-opacity='0'/></radialGradient><circle cx='16' cy='16' r='16' fill='url(#g)'/></svg>"), scene);
  n2oFx.emitter = new BABYLON.Vector3(0, -100, 0); n2oFx.minSize = 0.15; n2oFx.maxSize = 0.45; n2oFx.minLifeTime = 0.05; n2oFx.maxLifeTime = 0.14;
  n2oFx.emitRate = 0; n2oFx.blendMode = BABYLON.ParticleSystem.BLENDMODE_ADD; n2oFx.minEmitPower = 4; n2oFx.maxEmitPower = 7; n2oFx.updateSpeed = 0.02;
  n2oFx.color1 = new BABYLON.Color4(0.6, 0.85, 1, 1); n2oFx.color2 = new BABYLON.Color4(0.2, 0.5, 1, 1); n2oFx.colorDead = new BABYLON.Color4(0, 0.1, 0.6, 0);
  n2oFx.start();
  function n2oTick() {
    if (mode !== "car" || !st.boost) { n2oFx.emitRate = 0; return; }
    const fx = Math.sin(st.heading), fz = Math.cos(st.heading), back = (carDims.L || 4.6) * 0.5;
    n2oFx.emitter = new BABYLON.Vector3(st.x - fx * back, st.y + 0.35, st.z - fz * back);
    n2oFx.direction1 = new BABYLON.Vector3(-fx - 0.1, 0.05, -fz - 0.1); n2oFx.direction2 = new BABYLON.Vector3(-fx + 0.1, 0.15, -fz + 0.1);
    n2oFx.emitRate = 400;
  }
  // ---------- Skid marks on the road ----------
  const SKID_N = 700;
  const skidMesh = BABYLON.MeshBuilder.CreateGround("skid", { width: 0.26, height: 0.5 }, scene);
  const skidM = new BABYLON.StandardMaterial("skidM", scene); skidM.diffuseColor = new BABYLON.Color3(0.03, 0.03, 0.03); skidM.specularColor = BABYLON.Color3.Black(); skidM.alpha = 0.55; skidM.zOffset = -4;
  skidMesh.material = skidM; skidMesh.isPickable = false; skidMesh.alwaysSelectAsActiveMesh = true;
  const skidBuf = new Float32Array(SKID_N * 16);
  skidMesh.thinInstanceSetBuffer("matrix", skidBuf, 16, false);
  let skidI = 0, skidLast = null;
  const skidQ = new BABYLON.Quaternion(), skidS = new BABYLON.Vector3(1, 1, 1), skidP = new BABYLON.Vector3(), skidMat = new BABYLON.Matrix();
  function addSkid() {
    if (skidLast && Math.hypot(st.x - skidLast.x, st.z - skidLast.z) < 0.45) return;
    skidLast = { x: st.x, z: st.z };
    const fx = Math.sin(st.heading), fz = Math.cos(st.heading), rx = fz, rz = -fx;
    const bk = isBike(), hw = bk ? 0 : (carDims.W || 1.9) * 0.4, back = -(carDims.L || 4.6) * (bk ? 0.4 : 0.32);
    BABYLON.Quaternion.RotationYawPitchRollToRef(st.heading, 0, 0, skidQ);
    (bk ? [1] : [-1, 1]).forEach(function (sd) {
      const x = st.x + rx * hw * sd + fx * back, z = st.z + rz * hw * sd + fz * back;
      skidP.set(x, W.groundH(x, z, st.y) + 0.035, z);
      BABYLON.Matrix.ComposeToRef(skidS, skidQ, skidP, skidMat);
      skidMat.copyToArray(skidBuf, skidI * 16);
      skidI = (skidI + 1) % SKID_N;
    });
    skidMesh.thinInstanceBufferUpdated("matrix");
  }
  // exhaust backfire: a flash of flame and a loud bang (standing revs, lifting off at high revs)
  const fireFx = new BABYLON.ParticleSystem("exFire", 160, scene);
  fireFx.particleTexture = new BABYLON.Texture("data:image/svg+xml;base64," + btoa("<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32'><radialGradient id='g'><stop offset='0' stop-color='#fff'/><stop offset='0.35' stop-color='#ffd060'/><stop offset='0.7' stop-color='#ff5a10' stop-opacity='0.7'/><stop offset='1' stop-color='#ff2000' stop-opacity='0'/></radialGradient><circle cx='16' cy='16' r='16' fill='url(#g)'/></svg>"), scene);
  fireFx.emitter = new BABYLON.Vector3(0, -100, 0); fireFx.minSize = 0.12; fireFx.maxSize = 0.42; fireFx.minLifeTime = 0.04; fireFx.maxLifeTime = 0.12;
  fireFx.emitRate = 0; fireFx.blendMode = BABYLON.ParticleSystem.BLENDMODE_ADD; fireFx.minEmitPower = 3; fireFx.maxEmitPower = 7; fireFx.updateSpeed = 0.02;
  fireFx.color1 = new BABYLON.Color4(1, 0.85, 0.4, 1); fireFx.color2 = new BABYLON.Color4(1, 0.4, 0.08, 1); fireFx.colorDead = new BABYLON.Color4(0.3, 0.05, 0, 0); fireFx.start();
  function backfire(k) {
    try {
      const fx = Math.sin(st.heading), fz = Math.cos(st.heading), bike = isBike(), back = (carDims.L || 4.6) * (bike ? 0.47 : 0.5), side = bike ? 0.14 : 0.45;
      const rx = fz, rz = -fx, y = st.y + (bike ? 0.55 : 0.38);
      fireFx.emitter = new BABYLON.Vector3(st.x - fx * back + rx * side, y, st.z - fz * back + rz * side);
      fireFx.direction1 = new BABYLON.Vector3(-fx - 0.12, 0.02 + (bike ? 0.15 : 0), -fz - 0.12); fireFx.direction2 = new BABYLON.Vector3(-fx + 0.12, 0.12 + (bike ? 0.25 : 0), -fz + 0.12);
      fireFx.manualEmitCount = Math.round(10 + 22 * k);
      if (!bike) { const e2 = fireFx.emitter.clone(); e2.x -= rx * side * 2; e2.z -= rz * side * 2; setTimeout(function () { fireFx.emitter = e2; fireFx.manualEmitCount = Math.round(8 + 18 * k); }, 16); }
    } catch (e) { /* */ }
    exhaustPop(0.35 + k * 0.65);
  }
  // exhaust pop on upshifts (short noise burst)
  function exhaustPop(vol) {
    if (window.WC_REC) sndPops.push(vol || 0);
    if (!audio) return;
    try {
      const ctx = audio.ctx, src = ctx.createBufferSource(); src.buffer = audio.nb;
      const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = vol ? 900 + vol * 900 : 500;
      const pk = (voiceCache && voiceCache.pop) || 1;
      const g = ctx.createGain(); g.gain.setValueAtTime((vol ? 0.3 + vol * 0.9 : 0.25) * pk, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (vol ? 0.09 + vol * 0.08 : 0.12));
      src.connect(f); f.connect(g); g.connect(audio.master || ctx.destination); src.start(); src.stop(ctx.currentTime + 0.13);
    } catch (e) { /* sound not ready */ }
  }

  const tmpN = new BABYLON.Vector3();
  function collide() {
    W.nearColliders(st.x, st.z, near);
    const fx = Math.sin(st.heading), fz = Math.cos(st.heading);
    for (let ci = 0; ci < CIRCLES.length; ci++) {
      const px = st.x + fx * CIRCLES[ci], pz = st.z + fz * CIRCLES[ci];
      for (let k = 0; k < near.length; k++) {
        const c = near[k];
        if ((c.top !== undefined && st.y > c.top) || (c.bot !== undefined && st.y < c.bot)) continue;   // flyover: pillars below, railings above
        let nx, nz, pen;
        if (c.hw !== undefined) {
          const qx = Math.max(c.x - c.hw, Math.min(c.x + c.hw, px));
          const qz = Math.max(c.z - c.hd, Math.min(c.z + c.hd, pz));
          const dx = px - qx, dz = pz - qz;
          const d = Math.hypot(dx, dz);
          if (d >= CR) continue;
          if (d < 1e-4) {
            const ex = c.hw - Math.abs(px - c.x), ez = c.hd - Math.abs(pz - c.z);
            if (ex < ez) { nx = Math.sign(px - c.x) || 1; nz = 0; pen = ex + CR; } else { nx = 0; nz = Math.sign(pz - c.z) || 1; pen = ez + CR; }
          } else { nx = dx / d; nz = dz / d; pen = CR - d; }
        } else {
          if (c.broken) continue;
          const dx = px - c.x, dz = pz - c.z;
          const d = Math.hypot(dx, dz);
          const rr = CR + c.r;
          if (d >= rr || d < 1e-4) continue;
          nx = dx / d; nz = dz / d; pen = rr - d;
        }
        if (c.kind === "prop") {
          const sp = Math.hypot(st.vx, st.vz);
          if (sp > 1.5) { knock(c, st.vx, st.vz, sp); st.vx *= 0.96; st.vz *= 0.96; continue; }
        }
        if (c.kind === "lamp" && Math.hypot(st.vx, st.vz) > 3) {
          breakLamp(c, -nx, -nz); st.vx *= 0.85; st.vz *= 0.85; damage(2);
          continue;
        }
        const vn = st.vx * nx + st.vz * nz;
        st.x += nx * pen; st.z += nz * pen;
        if (vn < 0) {
          // a hit on the nose or the tail also spins the car (like a real crash)
          const lev = CIRCLES[ci];
          if (lev) st.yawV = (st.yawV || 0) + lev * (-1.25 * vn) * (nx * fz - nz * fx) * 0.22;
          const tang = Math.abs(st.vx * -nz + st.vz * nx);
          if (tang > 6 || -vn > 5) { try { sparks.emitter = new BABYLON.Vector3(px - nx * CR, st.y + 0.4, pz - nz * CR); sparks.manualEmitCount = 10; } catch (e) { /* */ } }
          st.vx -= 1.25 * vn * nx; st.vz -= 1.25 * vn * nz;
          st.vx *= 0.8; st.vz *= 0.8;
          if (-vn > 4) {
            tmpN.set(nx, 0, nz);
            hit(-vn, tmpN, new BABYLON.Vector3(px - nx * CR, st.y + 0.7, pz - nz * CR));
          }
        }
      }
    }
  }

  function damage(v) { st.hp = 100; }        // cars do not break in Wolf City
  let lastHit = 0;
  function hit(impact, normal, point) {
    const now = performance.now();
    if (now - lastHit < 150) return;
    lastHit = now;
    damage(impact * 1.6);
    dent(point, normal, Math.min(0.5, impact * 0.018));
    crashSound(Math.min(1, impact / 20));
    // which side was hit? (in car space)
    carBody.computeWorldMatrix(true);
    const lp = BABYLON.Vector3.TransformCoordinates(point, carBody.getWorldMatrix().clone().invert());
    parts.forEach(function (pt) {
      if (pt.off) return;
      const d = BABYLON.Vector3.Distance(lp, pt.local);
      if (d > 2.2) return;
      pt.hp -= impact * (2.2 - d) * 1.4;
      if (pt.hp <= 0) breakPart(pt, normal);
    });
    camShake = Math.min(1, impact / 25);
  }

  // ---------- Dents (real mesh deformation) ----------
  const originals = new Map();
  const unitX = new BABYLON.Vector3(1, 0, 0);
  function dent(worldPoint, normal, depth) {
    if (!carMeshes.length || depth < 0.02) return;
    const radius = 0.9;
    carMeshes.forEach(function (m) {
      if (!m.isEnabled()) return;
      const bs = m.getBoundingInfo().boundingSphere;
      if (BABYLON.Vector3.Distance(bs.centerWorld, worldPoint) > bs.radiusWorld + radius) return;
      const pos = m.getVerticesData(BABYLON.VertexBuffer.PositionKind);
      if (!pos) return;
      if (!originals.has(m)) {
        originals.set(m, pos.slice());
        m.setVerticesData(BABYLON.VertexBuffer.PositionKind, pos, true);
      }
      const wm = m.getWorldMatrix();
      const inv = wm.clone().invert();
      const lp = BABYLON.Vector3.TransformCoordinates(worldPoint, inv);
      const ln = BABYLON.Vector3.TransformNormal(normal, inv).normalize();
      const scale = BABYLON.Vector3.TransformNormal(unitX, wm).length() || 1;
      const r = radius / scale, dd = depth / scale;
      let changed = false;
      for (let i = 0; i < pos.length; i += 3) {
        const dx = pos[i] - lp.x, dy = pos[i + 1] - lp.y, dz = pos[i + 2] - lp.z;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d >= r) continue;
        const f = 1 - d / r, k = f * f * dd;
        pos[i] += ln.x * k; pos[i + 1] += ln.y * k; pos[i + 2] += ln.z * k;
        changed = true;
      }
      if (changed) m.updateVerticesData(BABYLON.VertexBuffer.PositionKind, pos);
    });
  }
  function breakPart(pt, normal) {
    pt.off = true;
    const n = pt.node;
    n.computeWorldMatrix(true);
    n.setParent(null);
    if (!n.rotationQuaternion) n.rotationQuaternion = BABYLON.Quaternion.FromEulerAngles(n.rotation.x, n.rotation.y, n.rotation.z);
    looseParts.push({ n: n, vx: st.vx * 0.6 - normal.x * 3, vz: st.vz * 0.6 - normal.z * 3, vy: 3, w: 3 + Math.random() * 3,
      ax: new BABYLON.Vector3(Math.random() - 0.5, Math.random(), Math.random() - 0.5).normalize(), rest: false });
    toast(pt.name.indexOf("door") === 0 ? "A door broke off!" : (pt.name.indexOf("bump") === 0 ? "Bumper fell off!" : "A car part broke off!"));
  }
  function updateParts(dt) {
    looseParts.forEach(function (lp) {
      if (lp.rest) return;
      const n = lp.n;
      lp.vy -= 14 * dt;
      n.position.x += lp.vx * dt; n.position.y += lp.vy * dt; n.position.z += lp.vz * dt;
      n.rotationQuaternion = BABYLON.Quaternion.RotationAxis(lp.ax, lp.w * dt).multiply(n.rotationQuaternion);
      const gy = W.groundH(n.position.x, n.position.z) + 0.1;
      if (n.position.y < gy) {
        n.position.y = gy; lp.vy = -lp.vy * 0.25; lp.vx *= 0.5; lp.vz *= 0.5; lp.w *= 0.5;
        if (Math.abs(lp.vy) < 0.4 && Math.hypot(lp.vx, lp.vz) < 0.2) lp.rest = true;
      }
    });
  }
  function repairCar() {
    // put broken parts back on the car
    parts.forEach(function (pt) {
      if (pt.off) {
        const n = pt.node;
        n.parent = pt.parent;
        n.position.copyFrom(pt.pos); n.scaling.copyFrom(pt.scl);
        if (pt.rot) n.rotationQuaternion = pt.rot.clone(); else { n.rotationQuaternion = null; n.rotation.copyFrom(pt.rotE); }
      }
      pt.off = false; pt.hp = pt.name.indexOf("door") === 0 ? 70 : 45;
    });
    looseParts.length = 0;
    originals.forEach(function (orig, m) { m.updateVerticesData(BABYLON.VertexBuffer.PositionKind, orig.slice()); });
    st.hp = 100;
  }

  // ---------- Lamps falling ----------
  function breakLamp(l, dx, dz) {
    if (l.broken) return;
    l.broken = true;
    l.fall = 0;
    l.axis = new BABYLON.Vector3(dz, 0, -dx).normalize();
    l.baseRot = l.inst.rotation.y;
    l.inst.rotation.set(0, 0, 0);
    l.inst.rotationQuaternion = BABYLON.Quaternion.RotationAxis(BABYLON.Axis.Y, l.baseRot);
    falling.push(l);
  }
  function updateFalling(dt) {
    for (let i = falling.length - 1; i >= 0; i--) {
      const l = falling[i];
      l.fall = Math.min(Math.PI / 2 - 0.05, l.fall + dt * (1.5 + l.fall * 3));
      l.inst.rotationQuaternion = BABYLON.Quaternion.RotationAxis(l.axis, l.fall).multiply(BABYLON.Quaternion.RotationAxis(BABYLON.Axis.Y, l.baseRot));
      if (l.fall >= Math.PI / 2 - 0.06) falling.splice(i, 1);
    }
  }

  // ---------- Particles ----------
  const sTex = (function () {
    const t = new BABYLON.DynamicTexture("smokeTex", { width: 64, height: 64 }, scene, false);
    const ctx = t.getContext();
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, "rgba(255,255,255,0.9)"); g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64); t.hasAlpha = true; t.update();
    return t;
  })();
  function makeSmoke(emitter, c1, c2, size) {
    const ps = new BABYLON.ParticleSystem("smoke", 300, scene);
    ps.particleTexture = sTex;
    ps.emitter = emitter;
    ps.minEmitBox = new BABYLON.Vector3(-0.5, 0, -0.3); ps.maxEmitBox = new BABYLON.Vector3(0.5, 0.2, 0.3);
    ps.color1 = c1; ps.color2 = c2; ps.colorDead = new BABYLON.Color4(c2.r, c2.g, c2.b, 0);
    ps.minSize = size * 0.6; ps.maxSize = size * 1.4;
    ps.minLifeTime = 0.6; ps.maxLifeTime = 1.6;
    ps.emitRate = 0;
    ps.gravity = new BABYLON.Vector3(0, 1.2, 0);
    ps.direction1 = new BABYLON.Vector3(-0.5, 1, -0.5); ps.direction2 = new BABYLON.Vector3(0.5, 2, 0.5);
    ps.minEmitPower = 0.3; ps.maxEmitPower = 1.2;
    ps.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
    ps.start();
    return ps;
  }
  const rearEmitter = new BABYLON.Mesh("rearE", scene); rearEmitter.parent = car; rearEmitter.position.set(0, 0.2, -1.6);
  const frontEmitter = new BABYLON.Mesh("frontE", scene); frontEmitter.parent = car; frontEmitter.position.set(0, 1.0, 1.7);
  const driftSmoke = makeSmoke(rearEmitter, new BABYLON.Color4(0.9, 0.9, 0.9, 0.5), new BABYLON.Color4(0.8, 0.8, 0.8, 0.3), 1.6);
  // dirt kicked up by the rear tyres: a low cloud that grows and drifts behind each wheel, plus clumps of mud and grass thrown back
  const dustE = [-1, 1].map(function (sd) { const e = new BABYLON.Mesh("dustE", scene); e.parent = car; e.position.set(sd * 0.8, 0.08, -1.3); return e; });
  const dustFx = dustE.map(function (e) {
    const ps = makeSmoke(e, new BABYLON.Color4(0.55, 0.43, 0.3, 0.32), new BABYLON.Color4(0.48, 0.38, 0.27, 0.2), 1);
    ps.minEmitBox = new BABYLON.Vector3(-0.15, 0, -0.2); ps.maxEmitBox = new BABYLON.Vector3(0.15, 0.1, 0.2);
    ps.minSize = 0.5; ps.maxSize = 1.0; ps.addSizeGradient(0, 0.5, 0.8); ps.addSizeGradient(1, 2.2, 3.2);
    ps.minLifeTime = 0.7; ps.maxLifeTime = 1.6; ps.gravity = new BABYLON.Vector3(0, 0.15, 0);
    ps.direction1 = new BABYLON.Vector3(-0.5, 0.15, -1.6); ps.direction2 = new BABYLON.Vector3(0.5, 0.7, -0.5);
    ps.minEmitPower = 0.6; ps.maxEmitPower = 1.8;
    return ps;
  });
  const debrisFx = dustE.map(function (e, k) {
    const ps = new BABYLON.ParticleSystem("debris", 200, scene);
    ps.particleTexture = sTex; ps.emitter = e;
    ps.minEmitBox = new BABYLON.Vector3(-0.15, 0, -0.1); ps.maxEmitBox = new BABYLON.Vector3(0.15, 0.15, 0.1);
    ps.color1 = new BABYLON.Color4(0.3, 0.22, 0.14, 1); ps.color2 = new BABYLON.Color4(0.42, 0.32, 0.2, 1); ps.colorDead = new BABYLON.Color4(0.35, 0.27, 0.17, 0);
    ps.minSize = 0.06; ps.maxSize = 0.2; ps.minLifeTime = 0.35; ps.maxLifeTime = 0.8;
    ps.gravity = new BABYLON.Vector3(0, -9.8, 0);
    const sd = k ? 1 : -1;
    ps.direction1 = new BABYLON.Vector3(sd * 0.1, 1.2, -2.2); ps.direction2 = new BABYLON.Vector3(sd * 0.9, 2.6, -1.0);
    ps.minEmitPower = 2; ps.maxEmitPower = 4.5; ps.emitRate = 0;
    ps.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD; ps.start();
    return ps;
  });
  let dustDimKey = "";
  const engineSmoke = makeSmoke(frontEmitter, new BABYLON.Color4(0.5, 0.5, 0.5, 0.5), new BABYLON.Color4(0.3, 0.3, 0.3, 0.4), 1.0);
  const fire = makeSmoke(frontEmitter, new BABYLON.Color4(1, 0.6, 0.1, 0.9), new BABYLON.Color4(1, 0.2, 0, 0.6), 0.6);
  fire.blendMode = BABYLON.ParticleSystem.BLENDMODE_ADD;
  fire.minLifeTime = 0.2; fire.maxLifeTime = 0.5;

  // ---------- Camera ----------
  const camera = new BABYLON.UniversalCamera("cam", new BABYLON.Vector3(st.x, 4, st.z - 8), scene);
  camera.minZ = 0.3; camera.maxZ = 3000; camera.fov = 0.85;
  const CAM_MODES = [{ dist: 7.5, h: 2.6, look: 1.0 }, { dist: 12, h: 4.5, look: 1.2 }, { dist: 4.6, h: 1.6, look: 1.1 }, { fp: true }];
  let camMode = 0;
  const camPos = new BABYLON.Vector3(st.x, 3, st.z - 8);
  const camTarget = new BABYLON.Vector3();
  // touch-drag on the screen (not on buttons) turns the camera around the car
  let camYaw = 0, camPitch = 0, dragId = null, dragX = 0, dragY = 0, lastDrag = -10;
  canvas.addEventListener("pointerdown", function (e) { dragId = e.pointerId; dragX = e.clientX; dragY = e.clientY; });
  window.addEventListener("pointermove", function (e) {
    if (e.pointerId !== dragId) return;
    let dx = e.clientX - dragX, dy = e.clientY - dragY;
    dragX = e.clientX; dragY = e.clientY;
    const wrap = document.getElementById("wrap");
    if (wrap && wrap.style.transform && wrap.style.transform !== "none") { const t = dx; dx = dy; dy = -t; }
    camYaw += dx * 0.008;
    camPitch = Math.max(-0.35, Math.min(0.9, camPitch + dy * 0.005));
    lastDrag = clock;
  });
  function endDrag(e) { if (e.pointerId === dragId) dragId = null; }
  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);
  // where the eye sits inside the player's car: start at the head of the seat and, if a panel is right
  // in front of the eye (bus walls, cabin parts), move back until the view ahead is clear
  const eyeCache = {};
  function eyeLocal(seat, wm) {
    const key = (carModel ? carModel.file : "box") + "|" + seat + "|" + (carDims.rhd ? 1 : 0);
    if (eyeCache[key]) return eyeCache[key];
    const sl = seatLocal(carDims, seat);
    const e = new BABYLON.Vector3(sl.x, Math.min(sl.y + 0.68, carDims.H * 0.8), sl.z + 0.12);
    // buses and trucks: the cab sits right at the front, high up
    // the bus model's windows are painted (not glass), so its "inside" view sits just in front of the windscreen
    if (carDims.L > 8 && carDims.H > 2.6) { e.set(sl.x, sl.y + 0.78, sl.z + 0.15); eyeCache[key] = e; return e; }   // bus: real glass now, eye at the head
    if (carDims.L > 8) { e.set(sl.x * 0.5, carDims.H * 0.62, carDims.L / 2 + 0.35); eyeCache[key] = e; return e; }
    eyeCache[key] = e;
    return e;
  }
  // ---------- Cockpit: a leather steering wheel that turns with the steering, the driver's hands on it, arms to the shoulders ----------
  let cockpitMats = null;
  function buildCockpit() {
    if (!carModel || carModel.cockpit !== undefined || tempCar) return carModel && carModel.cockpit;
    carModel.cockpit = null;
    if (carDims.L > 8 || carDims.H > 2.6) return null;                  // trucks and buses keep their own wheel
    carBody.computeWorldMatrix(true);
    const wm = carBody.getWorldMatrix(), inv = BABYLON.Matrix.Invert(wm);
    const sl = seatLocal(carDims, "driver"), eL = eyeLocal("driver", wm), eW = BABYLON.Vector3.TransformCoordinates(eL, wm);
    const carMs = carBody.getChildMeshes(false).filter(function (m) { return m.getTotalVertices && m.getTotalVertices() > 0 && m.isEnabled(); }), mine = new Set(carMs);
    // find the wheel: the closest thing straight ahead and below the driver's eye
    const hits = [];
    for (let p = -12; p >= -48; p -= 3) for (let yw = -9; yw <= 9; yw += 4.5) {
      const pr = p * Math.PI / 180, yr = yw * Math.PI / 180;
      const dL = new BABYLON.Vector3(Math.sin(yr) * Math.cos(pr), Math.sin(pr), Math.cos(yr) * Math.cos(pr));
      const dW = BABYLON.Vector3.TransformNormal(dL, wm).normalize();
      // the eye can sit inside the head-rest: take the first surface more than 30 cm away
      const all = scene.multiPickWithRay(new BABYLON.Ray(eW, dW, 1.1), function (m) { return mine.has(m) && m.isVisible && !(m.material && m.material.alpha < 0.6); }) || [];
      let h = null; all.forEach(function (q) { if (q.hit && q.distance > 0.3 && (!h || q.distance < h.distance)) h = q; });
      if (h) hits.push({ d: h.distance, p: BABYLON.Vector3.TransformCoordinates(h.pickedPoint, inv) });
    }
    let c = null;
    window.__ckDbg = { n: carMs.length, hits: hits.length, eye: [eW.x, eW.y, eW.z].map(function (v) { return +v.toFixed(2); }) };
    if (hits.length) {
      const dmin = Math.min.apply(null, hits.map(function (q) { return q.d; }));
      const near = hits.filter(function (q) { return q.d < dmin + 0.12; });
      c = new BABYLON.Vector3(0, 0, 0); near.forEach(function (q) { c.addInPlace(q.p); }); c.scaleInPlace(1 / near.length);
      const dv = c.subtract(eL), ok = dv.y < -0.12 && dv.y > -0.65 && dv.z > 0.25 && dv.z < 0.95 && Math.abs(dv.x) < 0.3;
      window.__ckDbg = { hits: hits.length, dmin: +dmin.toFixed(2), c: [c.x, c.y, c.z].map(function (v) { return +v.toFixed(2); }), eL: [eL.x, eL.y, eL.z].map(function (v) { return +v.toFixed(2); }), sl: [sl.x, sl.y, sl.z].map(function (v) { return +v.toFixed(2); }), ok: ok };
      if (!ok) c = null;
    }
    const cut = !!c;
    if (!c) c = new BABYLON.Vector3(sl.x, eL.y - 0.36, eL.z + 0.52);
    const axis = eL.subtract(c); axis.y *= 0.6; axis.normalize();      // the wheel faces the driver, tilted back
    // take the model's own wheel out (triangles in a flat disc around the column) so ours is the one you see
    if (cut) carMs.forEach(function (m) {
      if (!m.getIndices || !m.getTotalVertices || m.getTotalVertices() < 3) return;
      const idx = m.getIndices(), pos = m.getVerticesData(BABYLON.VertexBuffer.PositionKind); if (!idx || !pos) return;
      m.computeWorldMatrix(true);
      const toCar = m.getWorldMatrix().multiply(inv), keep = [], v = BABYLON.Vector3.Zero(), t = new BABYLON.Vector3();
      let removed = 0;
      for (let i = 0; i < idx.length; i += 3) {
        v.set(0, 0, 0);
        for (let k = 0; k < 3; k++) { const j = idx[i + k] * 3; BABYLON.Vector3.TransformCoordinatesFromFloatsToRef(pos[j], pos[j + 1], pos[j + 2], toCar, t); v.addInPlace(t); }
        v.scaleInPlace(1 / 3).subtractInPlace(c);
        const ax = BABYLON.Vector3.Dot(v, axis), rad = v.subtract(axis.scale(ax)).length();
        if (Math.abs(ax) < 0.07 && rad < 0.215) { removed++; continue; }
        keep.push(idx[i], idx[i + 1], idx[i + 2]);
      }
      if (removed) m.setIndices(keep);
    });
    if (!cockpitMats) {
      const C3 = BABYLON.Color3;
      cockpitMats = { leather: pbr("ckLeather", new C3(0.05, 0.045, 0.045), 0.55), metal: pbr("ckMetal", new C3(0.6, 0.62, 0.65), 0.25, 0.9),
        hub: pbr("ckHub", new C3(0.08, 0.08, 0.09), 0.4, 0.3), skin: pbr("ckSkin", new C3(0.6, 0.42, 0.31).toLinearSpace(), 0.55), sleeve: pbr("ckSleeve", new C3(0.1, 0.12, 0.17).toLinearSpace(), 0.85), watch: pbr("ckWatch", new C3(0.75, 0.7, 0.6), 0.2, 1) };
    }
    const M = cockpitMats;
    const root = new BABYLON.TransformNode("ckRoot", scene); root.parent = carBody; root.position.copyFrom(c);
    root.rotationQuaternion = BABYLON.Quaternion.FromLookDirectionLH(axis.scale(-1), BABYLON.Vector3.Up());
    const spin = new BABYLON.TransformNode("ckSpin", scene); spin.parent = root;
    const add = function (mesh, mat, par) { mesh.material = M[mat]; mesh.parent = par || spin; mesh.isPickable = false; return mesh; };
    const rim = add(BABYLON.MeshBuilder.CreateTorus("ckRim", { diameter: 0.37, thickness: 0.032, tessellation: 40 }, scene), "leather"); rim.rotation.x = Math.PI / 2;
    add(BABYLON.MeshBuilder.CreateCylinder("ckHubM", { diameter: 0.13, height: 0.06, tessellation: 24 }, scene), "hub").rotation.x = Math.PI / 2;
    [[0, -1], [-1, 0.15], [1, 0.15]].forEach(function (d) { const s = add(BABYLON.MeshBuilder.CreateBox("ckSpoke", { width: 0.14, height: 0.028, depth: 0.018 }, scene), "metal"); s.position.set(d[0] * 0.11, d[1] * 0.1, 0.01); s.rotation.z = Math.atan2(d[1], d[0]); });
    add(BABYLON.MeshBuilder.CreateCylinder("ckCol", { diameter: 0.06, height: 0.22, tessellation: 12 }, scene), "hub", root).rotation.x = Math.PI / 2;
    root.getChildMeshes(false)[root.getChildMeshes(false).length - 1].position.z = 0.12;
    // hands gripping the rim at a quarter to three; they turn with the wheel
    const hands = [];
    [-1, 1].forEach(function (sd) {
      const h = new BABYLON.TransformNode("ckHand", scene); h.parent = spin; h.position.set(sd * 0.185, 0.02, 0);
      // back of the hand on the driver's side, four fingers curled round the rim, thumb along the top
      const palm = add(BABYLON.MeshBuilder.CreateSphere("ckPalm", { diameter: 1, segments: 12 }, scene), "skin", h); palm.scaling.set(0.062, 0.09, 0.034); palm.position.set(sd * 0.012, -0.005, -0.03);
      const fingers = [];
      for (let k = 0; k < 4; k++) { const fg = add(BABYLON.MeshBuilder.CreateCapsule("ckFing", { radius: 0.0095, height: 0.055, tessellation: 8 }, scene), "skin", h); fg.rotation.z = Math.PI / 2; fg.rotation.y = sd * 0.35; fg.position.set(-sd * 0.004, -0.032 + k * 0.021, -0.006); fingers.push(fg); }
      const fing = fingers[0];
      const thumb = add(BABYLON.MeshBuilder.CreateCapsule("ckThumb", { radius: 0.011, height: 0.055, tessellation: 8 }, scene), "skin", h); thumb.position.set(-sd * 0.012, 0.045, -0.022); thumb.rotation.z = sd * 0.5;
      const watch = sd < 0 ? add(BABYLON.MeshBuilder.CreateCylinder("ckWatchM", { diameter: 0.07, height: 0.035, tessellation: 16 }, scene), "watch", h) : null;
      if (watch) { watch.position.set(sd * 0.02, -0.03, -0.075); watch.rotation.x = Math.PI / 2; }
      const fore = add(BABYLON.MeshBuilder.CreateCylinder("ckFore", { diameterTop: 0.065, diameterBottom: 0.085, height: 1, tessellation: 12 }, scene), "skin", carBody);
      const upper = add(BABYLON.MeshBuilder.CreateCylinder("ckUpper", { diameter: 0.11, height: 1, tessellation: 12 }, scene), "sleeve", carBody);
      hands.push({ h: h, fore: fore, upper: upper, sd: sd, parts: [palm, thumb, fore, upper].concat(fingers, watch ? [watch] : []) });
    });
    carModel.cockpit = { root: root, spin: spin, hands: hands, eL: eL, sl: sl };
    return carModel.cockpit;
  }
  const _ckA = new BABYLON.Vector3(), _ckB = new BABYLON.Vector3(), _ckInv = new BABYLON.Matrix();
  function placeLimb(mesh, a, b) {          // a cylinder of height 1 stretched between two points in carBody space
    const d = b.subtract(a), len = d.length(); if (len < 1e-4) return;
    mesh.position.copyFrom(a.add(b).scale(0.5)); mesh.scaling.set(1, len, 1);
    const up = BABYLON.Vector3.Up(), ax = BABYLON.Vector3.Cross(up, d.normalize()), an = Math.acos(Math.max(-1, Math.min(1, BABYLON.Vector3.Dot(up, d.normalize()))));
    mesh.rotationQuaternion = ax.length() < 1e-5 ? BABYLON.Quaternion.Identity() : BABYLON.Quaternion.RotationAxis(ax.normalize(), an);
  }
  function cockpitTick(fp) {
    const ck = carModel && carModel.cockpit; if (!ck) return;
    ck.spin.rotation.z = -(st.steer || 0) * 3.8 * (carDims.rhd ? 1 : 1);
    const show = fp && mode === "car" && pl.seat !== "pass";
    ck.hands.forEach(function (H) {
      H.parts.forEach(function (p) { if (p.isEnabled() !== show) p.setEnabled(show); });
      if (!show) return;
      H.h.computeWorldMatrix(true); carBody.computeWorldMatrix(true);
      carBody.getWorldMatrix().invertToRef(_ckInv);
      const wrist = BABYLON.Vector3.TransformCoordinates(BABYLON.Vector3.TransformCoordinates(new BABYLON.Vector3(H.sd * 0.01, -0.02, -0.07), H.h.getWorldMatrix()), _ckInv);
      const sh = new BABYLON.Vector3(ck.sl.x + H.sd * 0.2, ck.eL.y - 0.28, ck.eL.z - 0.12);
      const elbow = new BABYLON.Vector3(ck.sl.x + H.sd * 0.27, (sh.y + wrist.y) / 2 - 0.12, (sh.z + wrist.z) / 2 - 0.02);
      placeLimb(H.fore, elbow, wrist); placeLimb(H.upper, sh, elbow);
    });
  }
  // from the inside, tinted car glass is made lighter so the road can be seen
  let glassOn = false, glassModel = null;
  function carGlassView(on) {
    if (carModel !== glassModel) { glassOn = false; glassModel = carModel; }
    if (!carModel || on === glassOn) return;
    glassOn = on;
    carModel.meshes.forEach(function (m) {
      const mt = m.material; if (!mt) return;
      const isGlass = /glass|window|windscreen|windshield|cristal|vidrio/i.test(mt.name + " " + m.name) || (mt.alpha !== undefined && mt.alpha < 0.95);
      if (!isGlass) return;
      if (mt._wcA === undefined) mt._wcA = mt.alpha;
      mt.alpha = on ? Math.min(mt._wcA, 0.18) : mt._wcA;
      if (on && mt.transparencyMode !== undefined && mt.transparencyMode === 0) { mt._wcT = 0; mt.transparencyMode = 2; }
      else if (!on && mt._wcT === 0) mt.transparencyMode = 0;
    });
  }
  // power windows: the side windows slide down into the doors (and back up), with the motor sound
  const WIN = { down: false, model: null, list: [], t: 1, dir: 0 };
  function sideWindows() {
    if (WIN.model === carModel) return WIN.list;
    WIN.model = carModel; WIN.list = []; WIN.down = false; WIN.t = 1; WIN.dir = 0;
    if (!carModel) return WIN.list;
    const R = new BABYLON.Vector3(Math.cos(st.heading), 0, -Math.sin(st.heading)), F = new BABYLON.Vector3(Math.sin(st.heading), 0, Math.cos(st.heading));
    carModel.meshes.forEach(function (m) {
      const mt = m.material; if (!mt || !m.getVerticesData) return;
      if (!(/glass|window|cristal|vidrio|kaca/i.test(mt.name + " " + m.name) || (mt.alpha !== undefined && mt.alpha < 0.95)) || /light|lamp|head|tail|mirror/i.test(mt.name + " " + m.name)) return;
      const nr = m.getVerticesData(BABYLON.VertexBuffer.NormalKind); if (!nr || nr.length < 9) return;
      const wm = m.computeWorldMatrix(true); let side = 0, front = 0, n = 0;
      for (let i = 0; i < nr.length; i += 3 * Math.max(1, Math.floor(nr.length / 600))) {
        const v = BABYLON.Vector3.TransformNormal(new BABYLON.Vector3(nr[i], nr[i + 1], nr[i + 2]), wm).normalize();
        side += Math.abs(BABYLON.Vector3.Dot(v, R)); front += Math.abs(BABYLON.Vector3.Dot(v, F)); n++;
      }
      if (n && side / n > 0.6 && side > front * 1.6) WIN.list.push({ m: m, p0: m.position.clone() });
    });
    return WIN.list;
  }
  function toggleWindows() {
    const L = sideWindows();
    if (!L.length) { toast("This car's windows are fixed"); return; }
    WIN.down = !WIN.down; WIN.dir = WIN.down ? -1 : 1;
    try { const a = audio.ctx, o = a.createOscillator(), g = a.createGain(); o.type = "sawtooth"; o.frequency.value = 95; g.gain.setValueAtTime(0.0001, a.currentTime); g.gain.linearRampToValueAtTime(0.05, a.currentTime + 0.1); g.gain.linearRampToValueAtTime(0.0001, a.currentTime + 1.1); const f = a.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 400; o.connect(f); f.connect(g); g.connect(audio.master); o.start(); o.stop(a.currentTime + 1.2); } catch (e) { /* */ }
  }
  function windowsTick(dt) {
    if (!WIN.dir || WIN.model !== carModel) return;
    WIN.t = Math.max(0, Math.min(1, WIN.t + WIN.dir * dt / 1.1));
    WIN.list.forEach(function (w) {
      const m = w.m; if (m.isDisposed()) return;
      const par = m.parent, inv = par ? par.getWorldMatrix().clone().invert() : BABYLON.Matrix.Identity();
      const down = BABYLON.Vector3.TransformNormal(new BABYLON.Vector3(0, -0.42 * (1 - WIN.t), 0), inv);
      m.position.copyFrom(w.p0.add(down));
      m.visibility = 0.15 + 0.85 * WIN.t; m.setEnabled(WIN.t > 0.03);
    });
    if (WIN.t <= 0 || WIN.t >= 1) WIN.dir = 0;
  }
  scene.onBeforeRenderObservable.add(function () { try { windowsTick(Math.min(0.1, engine.getDeltaTime() / 1000)); } catch (e) { /* */ } });
  (function () {
    const b = document.createElement("div"); b.id = "winBtn"; b.className = "btn mini"; b.textContent = "🪟";
    b.style.cssText = "position:absolute;right:182px;bottom:190px;width:46px;height:46px;border-radius:50%;font-size:20px;display:flex;align-items:center;justify-content:center;touch-action:none";
    const r = document.getElementById("right"); if (r) r.appendChild(b);
    b.addEventListener("pointerdown", function (e) { e.preventDefault(); e.stopPropagation(); toggleWindows(); });
    window.addEventListener("keydown", function (e) { if ((e.key === "o" || e.key === "O") && mode === "car") toggleWindows(); });
  })();
  // ---------- speed blur (motion blur feel): the road and the sides streak when you go fast ----------
  let speedBlur = null, speedBlurAmt = 0;
  function setupSpeedBlur() {
    if (speedBlur) { try { speedBlur.dispose(camera); } catch (e) { /* */ } speedBlur = null; }
    if (!QUALITY[quality].fx) return;
    BABYLON.Effect.ShadersStore.wcSpeedBlurFragmentShader = [
      "precision mediump float; varying vec2 vUV; uniform sampler2D textureSampler; uniform float amt;",
      "void main(){ vec2 c=vec2(0.5,0.55); vec2 d=vUV-c; float r=length(d); float k=amt*smoothstep(0.12,0.75,r);",
      " vec4 col=texture2D(textureSampler,vUV); if(k<0.001){gl_FragColor=col;return;}",
      " vec4 acc=col; for(int i=1;i<8;i++){ acc+=texture2D(textureSampler,vUV-d*k*float(i)*0.018); } gl_FragColor=acc/8.0; }"].join("\n");
    speedBlur = new BABYLON.PostProcess("speedBlur", "wcSpeedBlur", ["amt"], null, 1.0, camera);
    speedBlur.onApply = function (e) { e.setFloat("amt", speedBlurAmt); };
  }
  scene.onBeforeRenderObservable.add(function () {
    if (!speedBlur) return;
    const kmh = mode === "car" ? Math.abs(st.vF || 0) * 3.6 : 0;
    const want = Math.max(0, Math.min(1, (kmh - 70) / 150)) * (input.nitro ? 1.4 : 1);
    speedBlurAmt += (want - speedBlurAmt) * 0.08;
    speedBlur.enabled = speedBlurAmt > 0.01;
  });
  // ---------- headlights (AUTO / ON / OFF) and windscreen wipers (OFF / ON / FAST) ----------
  function carLampGlow(on) {
    const ms = carBody.getChildMeshes(false);
    ms.forEach(function (m) {
      const mt = m.material; if (!mt || !/head|front.?l|lamp|light_f|hl_|drl|beam/i.test((mt.name || "") + " " + (m.name || ""))) return;
      if (/tail|rear|brake|back|interior|inside/i.test((mt.name || "") + " " + (m.name || ""))) return;
      if (mt._hlEm === undefined) mt._hlEm = mt.emissiveColor ? mt.emissiveColor.clone() : null;
      if (mt.emissiveColor) { if (on) mt.emissiveColor.set(1.4, 1.35, 1.2); else if (mt._hlEm) mt.emissiveColor.copyFrom(mt._hlEm); }
    });
  }
  function lightsBtnText() { return LIGHTS.mode === "on" ? "💡" : LIGHTS.mode === "off" ? "🌑" : "🅰"; }
  function toggleLights() {
    LIGHTS.mode = LIGHTS.mode === "auto" ? "on" : LIGHTS.mode === "on" ? "off" : "auto";
    const b = document.getElementById("litBtn"); if (b) { b.textContent = lightsBtnText(); b.style.boxShadow = LIGHTS.mode === "on" ? "0 0 12px #ffe58a" : ""; }
    toast(LIGHTS.mode === "on" ? "💡 Headlights ON" : LIGHTS.mode === "off" ? "Headlights OFF" : "Headlights AUTO (on at night)");
    try { clickSound && clickSound(); } catch (e) { /* */ }
  }
  const WIP = { mode: 0, ph: 0, car: null, root: null, arms: [] };
  function wiperMount() {
    // find where the bonnet meets the windscreen: drop rays down the middle of the car from the nose backwards
    carBody.computeWorldMatrix(true);
    const M = carBody.getWorldMatrix(), set = new Set(carBody.getChildMeshes(false).filter(function (m) { return m.isEnabled() && m.isVisible && m.getTotalVertices() > 0; }));
    const L = carDims.L || 4.6, H = carDims.H || 1.45; let prev = null, found = null, hood = null;
    for (let z = L * 0.5; z > -L * 0.15; z -= 0.05) {
      const o = BABYLON.Vector3.TransformCoordinates(new BABYLON.Vector3(0, H + 1.5, z), M);
      const r = new BABYLON.Ray(o, new BABYLON.Vector3(0, -1, 0), H + 3);
      const hit = scene.pickWithRay(r, function (m) { return set.has(m); });
      if (!hit || !hit.hit) { prev = null; continue; }
      const inv = M.clone().invert(), lp = BABYLON.Vector3.TransformCoordinates(hit.pickedPoint, inv);
      if (prev) {
        const slope = (lp.y - prev.y) / 0.05;
        if (hood === null && slope < 0.35) hood = prev.y;
        if (hood !== null && slope > 0.6 && lp.y > hood + 0.03) { found = { z: prev.z - 0.02, y: prev.y + 0.015, a: Math.atan(Math.min(2.5, slope)) }; break; }
      }
      prev = { y: lp.y, z: z };
    }
    if (!found || found.y < H * 0.4 || found.y > H * 0.95) found = { z: L * 0.17, y: H * 0.66, a: 0.55 };
    const a = Math.max(0.35, Math.min(1.1, found.a));
    const root = new BABYLON.TransformNode("wipers", scene); root.parent = carBody; root.position.set(0, found.y, found.z); root.rotation.x = a;
    const mat = new BABYLON.PBRMaterial("wiperM", scene); mat.albedoColor = new BABYLON.Color3(0.03, 0.03, 0.035); mat.metallic = 0.2; mat.roughness = 0.6;
    const W = carDims.W || 1.9, len = Math.min(0.72, W * 0.37), rhd = !!carDims.rhd;
    const piv = rhd ? [-W * 0.3, W * 0.06] : [-W * 0.06, W * 0.3];   // the blades rest along the bottom and sweep up across the glass
    WIP.arms = piv.map(function (x, i) {
      const pv = new BABYLON.TransformNode("wpPiv" + i, scene); pv.parent = root; pv.position.set(x, 0.01, 0);
      const dir = rhd ? 1 : -1;   // rest pointing towards the middle of the car
      const arm = BABYLON.MeshBuilder.CreateBox("wpArm" + i, { width: len, height: 0.012, depth: 0.014 }, scene); arm.parent = pv; arm.position.x = dir * len / 2; arm.material = mat;
      const blade = BABYLON.MeshBuilder.CreateBox("wpBlade" + i, { width: len * 0.92, height: 0.022, depth: 0.018 }, scene); blade.parent = pv; blade.position.set(dir * len * 0.52, 0.014, 0); blade.material = mat;
      [arm, blade].forEach(function (m) { m.isPickable = false; });
      return { pv: pv, dir: dir };
    });
    WIP.root = root; WIP.car = carBody.getChildMeshes(false).length + "|" + L;
  }
  function wipersTick(dt) {
    const inCar = mode === "car" && !isBike() && !(tempCar && tempCar.kind);
    if (WIP.dirty && inCar) { WIP.dirty = false; if (WIP.root) { try { WIP.root.dispose(false, true); } catch (e) { /* */ } WIP.root = null; WIP.arms = []; } if (WIP.mode) { try { wiperMount(); } catch (e) { /* */ } } }
    if (!inCar || !WIP.mode) { WIP.ph = WIP.ph > 0 && WIP.ph < Math.PI * 2 && WIP.root ? WIP.ph + dt * 5 : 0; if (WIP.ph >= Math.PI * 2) WIP.ph = 0; }
    else WIP.ph = (WIP.ph + dt * (WIP.mode === 2 ? 8 : 4.6)) % (Math.PI * 2);
    if (!WIP.root) return;
    if (WIP.hold !== undefined) WIP.ph = WIP.hold;
    const sweep = (1 - Math.cos(WIP.ph)) / 2 * 1.75;   // 0 at rest, ~100 degrees at the top of the stroke
    WIP.arms.forEach(function (A) { A.pv.rotation.y = -A.dir * sweep; });
  }
  function toggleWipers() {
    if (mode !== "car" || isBike()) return;
    WIP.mode = (WIP.mode + 1) % 3;
    if (WIP.mode && !WIP.root) { try { wiperMount(); } catch (e) { console.warn("wipers", e); } }
    const b = document.getElementById("wipBtn"); if (b) b.style.boxShadow = WIP.mode ? "0 0 12px #8fd3ff" : "";
    toast(WIP.mode === 1 ? "Wipers ON" : WIP.mode === 2 ? "Wipers FAST" : "Wipers OFF");
  }
  scene.onBeforeRenderObservable.add(function () { try { wipersTick(Math.min(0.1, engine.getDeltaTime() / 1000)); } catch (e) { /* */ } });
  (function () {
    const r = document.getElementById("right");
    function mk(id, txt, right, fn) {
      const b = document.createElement("div"); b.id = id; b.className = "btn mini"; b.textContent = txt;
      b.style.cssText = "position:absolute;right:" + right + "px;bottom:190px;width:46px;height:46px;border-radius:50%;font-size:20px;display:flex;align-items:center;justify-content:center;touch-action:none";
      if (r) r.appendChild(b);
      b.addEventListener("pointerdown", function (e) { e.preventDefault(); e.stopPropagation(); fn(); });
      return b;
    }
    mk("litBtn", lightsBtnText(), 234, toggleLights);
    const w = mk("wipBtn", "", 286, toggleWipers);
    w.innerHTML = "<svg width='26' height='22' viewBox='0 0 26 22'><path d='M2 20 A12 12 0 0 1 24 20' fill='none' stroke='#fff' stroke-width='2'/><line x1='13' y1='20' x2='5' y2='7' stroke='#fff' stroke-width='2.4' stroke-linecap='round'/><circle cx='13' cy='20' r='2' fill='#fff'/></svg>";
    window.addEventListener("keydown", function (e) { if (mode !== "car") return; if (e.key === "l" || e.key === "L") toggleLights(); if (e.key === "k" || e.key === "K") toggleWipers(); });
  })();
  const head = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, roll: 0, pv: 0 };
  function headMotion(dt) {
    dt = Math.min(dt, 0.05);
    const v = st.vF || 0, a = (v - head.pv) / Math.max(dt, 0.001); head.pv = v;
    const lat = v * Math.abs(v) / 2.8 * Math.tan(st.steer || 0);
    const tx = Math.max(-0.07, Math.min(0.07, lat * 0.0016)), tz = Math.max(-0.005, Math.min(0.06, -a * 0.006));
    const bump = (susp.hy || 0) * 1.4;
    // spring-damper so the head sways and settles
    head.vx += ((tx - head.x) * 70 - head.vx * 11) * dt; head.x += head.vx * dt;
    head.vz += ((tz - head.z) * 60 - head.vz * 10) * dt; head.z += head.vz * dt;
    head.vy += ((bump - head.y) * 90 - head.vy * 12) * dt; head.y += head.vy * dt;
    head.roll += (-tx * 0.35 - head.roll) * Math.min(1, dt * 6);
    return head;
  }
  function updateCamera(dt) {
    if (mode !== "car") carGlassView(false);
    if (window.WC_CAM) { const c = window.WC_CAM; camera.position.set(c[0], c[1], c[2]); camera.setTarget(new BABYLON.Vector3(c[3], c[4], c[5])); return; }
    if (intro) { introCamera(dt); return; }
    if (inMenu) { menuCamera(dt); return; }
    if (ign && mode === "car" && (!tempCar || tempCar.stolen) && !isBike() && carDims) {
      const f = carFrame(), D = carDims, ps = seatLocal(D, "pass"), dr = seatLocal(D, "driver");
      // from the back seat, over the driver's shoulder: the hand going to the key, the dash and the windscreen
      const eye = toWorld(f, new BABYLON.Vector3(ps.x * 0.25, ps.y + 0.62, ps.z - D.L * 0.16));
      const look = toWorld(f, new BABYLON.Vector3(dr.x * 0.45, dr.y + 0.22, dr.z + D.L * 0.2));
      camera.minZ = 0.05; camera.fov += (0.95 - camera.fov) * Math.min(1, dt * 6);
      camera.position.copyFrom(eye); camera.setTarget(look); camPos.copyFrom(eye);
      try { carGlassView(true); } catch (e) { /* */ }
      return;
    }
    if (mode === "foot" || (seq && (seq.kind === "in" ? seq.phase === "walk" : seq.kind === "rideIn"))) { footCamera(dt); return; }
    if (mode === "ride" && ride && ride.cabin) {
      const m2 = CAM_MODES[camMode], sp = ride.seat;
      camera.minZ = 0.05;
      if (m2.fp) {
        camera.position.set(sp.x, sp.y + 0.72, sp.z + 0.1); camPos.copyFrom(camera.position);
        camera.setTarget(new BABYLON.Vector3(sp.x + Math.sin(camYaw) * 10, sp.y + 0.6 - camPitch * 4, sp.z + Math.cos(camYaw) * 10));
      } else {
        camera.position.set(CABIN.x, sp.y + 1.5, sp.z - 2.4); camPos.copyFrom(camera.position);
        camera.setTarget(new BABYLON.Vector3(sp.x, sp.y + 0.5, sp.z + 1));
      }
      return;
    }
    if (mode === "ride" && ride && ride.metro) {
      const m2 = CAM_MODES[camMode], c = ride.m;
      const f = { x: c.position.x, y: c.position.y, z: c.position.z, h: c.rotation.y };
      if (m2.fp) {
        const eye = toWorld(f, new BABYLON.Vector3(METRO_SEAT.x + 0.15, METRO_SEAT.y + 0.72, METRO_SEAT.z));
        const ya = camYaw;
        const ahead = toWorld(f, new BABYLON.Vector3(METRO_SEAT.x + 0.15 + Math.cos(ya) * 10, METRO_SEAT.y + 0.6 - camPitch * 4, METRO_SEAT.z - Math.sin(ya) * 10));
        camera.position.copyFrom(eye); camPos.copyFrom(eye); camera.setTarget(ahead); camera.minZ = 0.05;
        return;
      }
      camera.minZ = 0.3;
      // from the side of the train (behind would be inside the next car)
      const hh = c.rotation.y + camYaw, dist = (m2.dist || 7.5) + 6, rx2 = Math.cos(hh), rz2 = -Math.sin(hh);
      camTarget.set(c.position.x - rx2 * dist, c.position.y + 3 + camPitch * 6, c.position.z - rz2 * dist);
      if (BABYLON.Vector3.Distance(camPos, camTarget) > 25) camPos.copyFrom(camTarget);
      BABYLON.Vector3.LerpToRef(camPos, camTarget, Math.min(1, dt * 6), camPos);
      camera.position.copyFrom(camPos); camera.setTarget(new BABYLON.Vector3(c.position.x, c.position.y, c.position.z));
      return;
    }
    if (mode === "ride" && ride) {
      const m2 = CAM_MODES[camMode];
      ride.m.computeWorldMatrix(true);
      const wm = ride.m.getWorldMatrix(), D = rideDims(ride), sl = seatLocal(D, "pass");
      if (m2.fp) {
        const rf = rideFrame(ride);
        const eye = toWorld(rf, new BABYLON.Vector3(sl.x, Math.min(sl.y + 0.68, D.H * 0.8), sl.z + 0.12));
        const ahead = toWorld(rf, new BABYLON.Vector3(sl.x + Math.sin(camYaw) * 10, sl.y + 0.55 - camPitch * 4, sl.z + Math.cos(camYaw) * 10));
        camera.position.copyFrom(eye); camPos.copyFrom(eye); camera.setTarget(ahead); camera.minZ = 0.05;
        return;
      }
      camera.minZ = 0.3;
      const hh = ride.h + camYaw, dist = (m2.dist || 7.5) + D.L * 0.4, fx = Math.sin(hh), fz = Math.cos(hh);
      camTarget.set(ride.x - fx * dist, Math.max(W.groundH(ride.x, ride.z) + (m2.h || 2.6) + D.H * 0.5 + camPitch * 6, W.groundH(ride.x - fx * dist, ride.z - fz * dist) + 1.2), ride.z - fz * dist);
      if (BABYLON.Vector3.Distance(camPos, camTarget) > 25) camPos.copyFrom(camTarget);
      BABYLON.Vector3.LerpToRef(camPos, camTarget, Math.min(1, dt * 6), camPos);
      camera.position.copyFrom(camPos);
      camera.setTarget(new BABYLON.Vector3(ride.x, W.groundH(ride.x, ride.z) + D.H * 0.6, ride.z));
      return;
    }
    if (drone) { droneCamera(dt); return; }
    const m = CAM_MODES[camMode];
    carGlassView(!!m.fp && mode === "car");
    if (m.fp) {
      // inside the car, driver's seat
      carBody.computeWorldMatrix(true);
      const wm = carBody.getWorldMatrix();
      const sl = seatLocal(carDims, pl.seat || "driver");
      const isJet = tempCar && tempCar.kind === "plane";
      const el = isJet ? new BABYLON.Vector3(0, carDims.H * 0.64, carDims.L * 0.2) : eyeLocal(pl.seat || "driver", wm);   // jet: pilot's view just over the canopy
      const eye = BABYLON.Vector3.TransformCoordinates(el, wm);
      if (isJet) {
        camera.position.copyFrom(eye); camPos.copyFrom(eye);
        camera.setTarget(BABYLON.Vector3.TransformCoordinates(new BABYLON.Vector3(Math.sin(camYaw) * 30, carDims.H * 0.6 - camPitch * 12, carDims.L * 0.2 + Math.cos(camYaw) * 30), wm));
        camera.minZ = 0.1; camera.fov = 1.0; return;
      }
      if (pl.seat !== "pass") buildCockpit();
      // the head moves like a real driver's: pushed back when accelerating, forward when braking, sideways in turns, bumps from the road
      const hm = headMotion(dt), el2 = el.add(new BABYLON.Vector3(hm.x, hm.y, hm.z)), eye2 = BABYLON.Vector3.TransformCoordinates(el2, wm);
      const ahead = BABYLON.Vector3.TransformCoordinates(new BABYLON.Vector3(el2.x + Math.sin(camYaw) * 10, sl.y - 0.15 - camPitch * 4 + hm.y, sl.z + Math.cos(camYaw) * 10), wm);
      camera.position.copyFrom(eye2); camPos.copyFrom(eye2);
      camera.setTarget(ahead); camera.rotation.z += hm.roll;
      camera.minZ = 0.05; camera.fov = 0.95;
      if (dragId === null && clock - lastDrag > 1.5) { camYaw *= Math.exp(-dt * 2); camPitch *= Math.exp(-dt * 2); }
      return;
    }
    camera.minZ = 0.3;
    if (tempCar && tempCar.kind === "plane") {
      // chase camera behind and above the jet, following its pitch
      const P = -st.pitch, hh = st.heading + camYaw, d = (st.air ? 16 : 9) + carDims.L * (st.air ? 0.9 : 0.55) + Math.min(10, flight.spd * 0.08);
      const fx = Math.sin(hh) * Math.cos(P), fy = Math.sin(P), fz = Math.cos(hh) * Math.cos(P);
      camTarget.set(st.x - fx * d, Math.max(st.y - fy * d + 4.5 + camPitch * 8, W.groundH(st.x - fx * d, st.z - fz * d) + 1.5), st.z - fz * d);
      if (BABYLON.Vector3.Distance(camPos, camTarget) > 80) camPos.copyFrom(camTarget);
      BABYLON.Vector3.LerpToRef(camPos, camTarget, Math.min(1, dt * 9), camPos);
      camera.position.copyFrom(camPos);
      if (camShake > 0) { camera.position.x += (Math.random() - 0.5) * camShake * 0.6; camera.position.y += (Math.random() - 0.5) * camShake * 0.6; camShake = Math.max(0, camShake - dt * 2); }
      camera.setTarget(new BABYLON.Vector3(st.x + fx * 20, st.y + fy * 20 + 2, st.z + fz * 20));
      if (dragId === null && clock - lastDrag > 1.5) { camYaw *= Math.exp(-dt * 2); camPitch *= Math.exp(-dt * 2); }
      camera.fov += (0.9 + Math.min(0.2, flight.spd / 180 * 0.2) - camera.fov) * Math.min(1, dt * 3);
      return;
    }
    const sp = Math.hypot(st.vx, st.vz);
    let dirH = st.heading;
    if (st.vF < -2) dirH += Math.PI;
    // after the finger is lifted, slowly swing back behind the car when driving
    if (dragId === null && clock - lastDrag > 1.5 && sp > 3) {
      camYaw *= Math.exp(-dt * 2); camPitch *= Math.exp(-dt * 2);
    }
    dirH += camYaw;
    const fx = Math.sin(dirH), fz = Math.cos(dirH);
    const cp = Math.cos(camPitch);
    const dd = m.dist + Math.min(2.4, sp * 0.04);                 // pulls back a little at speed
    const tx = st.x - fx * dd * cp, tz = st.z - fz * dd * cp;
    const ty = Math.max(st.y + m.h + Math.sin(camPitch) * dd, W.groundH(tx, tz, st.y) + 1.2);
    camTarget.set(tx, ty, tz);
    camBlock(st.x, st.y + 1.4, st.z, camTarget); estateCam(st.y, camTarget);
    BABYLON.Vector3.LerpToRef(camPos, camTarget, Math.min(1, dt * (dragId !== null ? 14 : 5)), camPos);
    if (camTarget._hit) camPos.copyFrom(camTarget);              // a wall is in the way: no lag, never inside the wall
    camera.position.copyFrom(camPos);
    if (camShake > 0) {
      camera.position.x += (Math.random() - 0.5) * camShake * 0.4;
      camera.position.y += (Math.random() - 0.5) * camShake * 0.4;
      camShake = Math.max(0, camShake - dt * 2.5);
    }
    const lk = (st.steer || 0) * Math.min(1, sp / 15) * 2.2;     // looks a little into the corner
    camera.setTarget(new BABYLON.Vector3(st.x + Math.sin(st.heading) * 2 + Math.cos(st.heading) * lk, st.y + m.look, st.z + Math.cos(st.heading) * 2 - Math.sin(st.heading) * lk));
    const tf = 0.82 + Math.min(0.22, sp / MAX_SPEED * 0.22) + (st.boost ? 0.12 : 0);
    camera.fov += (tf - camera.fov) * Math.min(1, dt * 3);
    if (st.boost) { camera.position.x += (Math.random() - 0.5) * 0.05; camera.position.y += (Math.random() - 0.5) * 0.05; }
    else if (sp > 33 && !st.air) { const k = Math.min(1, (sp - 33) / 30) * 0.018; camera.position.y += Math.sin(clock * 47) * k; camera.position.x += Math.sin(clock * 31) * k * 0.6; }   // fast: the road buzzes through the car
    const nb = document.getElementById("nitroBar"); if (nb) nb.style.width = Math.round(st.n2o === undefined ? 100 : st.n2o) + "%";
  }

  // camera collision: if a building/wall stands between the player and the camera, the camera comes in front of it
  const cbList = [];
  function camBlock(px, py, pz, T) {
    T._hit = false;
    const dx = T.x - px, dz = T.z - pz, len = Math.hypot(dx, dz); if (len < 0.3) return;
    W.nearColliders(px, pz, cbList);
    let tMin = 1;
    for (let i = 0; i < cbList.length; i++) {
      const c = cbList[i];
      if (c.top !== undefined && Math.min(py, T.y) > c.top) continue;
      if (c.bot !== undefined && Math.max(py, T.y) < c.bot) continue;
      let t0 = 0, t1 = 1;
      if (c.r !== undefined) {                       // round pillar: treat as a box
        if (!slab(px, dx, c.x - c.r, c.x + c.r) || !slab(pz, dz, c.z - c.r, c.z + c.r)) continue;
      } else if (!slab(px, dx, c.x - c.hw, c.x + c.hw) || !slab(pz, dz, c.z - c.hd, c.z + c.hd)) continue;
      if (t0 < tMin && t1 > t0 && t0 > 0.02) tMin = t0;
      function slab(o, d, lo, hi) {
        if (Math.abs(d) < 1e-6) return o > lo && o < hi;
        let a = (lo - o) / d, b = (hi - o) / d; if (a > b) { const q = a; a = b; b = q; }
        t0 = Math.max(t0, a); t1 = Math.min(t1, b); return t0 <= t1;
      }
    }
    if (tMin < 1) {
      const k = Math.max(0.08, tMin - 0.35 / len);
      T.x = px + dx * k; T.z = pz + dz * k; T.y = py + (T.y - py) * Math.max(k, 0.4); T._hit = true;
    }
  }
  function footCamera(dt) {
    const yaw = footYaw + camYaw;
    const dist = weapon && firing ? 2.6 : 3.6;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const cp = Math.cos(camPitch);
    // over the right shoulder
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const tx = pl.x - fx * dist * cp + rx * 0.6, tz = pl.z - fz * dist * cp + rz * 0.6;
    const ty = Math.max(pl.y + 1.7 + Math.sin(camPitch) * dist, W.groundH(tx, tz) + 0.5);
    camTarget.set(tx, ty, tz);
    camBlock(pl.x, pl.y + 1.6, pl.z, camTarget);
    camera.minZ = 0.3; estateCam(pl.y, camTarget);
    const hwc = hotelWhere();
    if (hwc === "lobby" || hwc === "rooms") {
      const C = hwc === "lobby" ? HLOB : HROOM, top = hwc === "lobby" ? 6 : 2.7;
      camTarget.set(Math.max(C.x - C.w / 2 + 0.6, Math.min(C.x + C.w / 2 - 0.6, camTarget.x)), Math.min(C.y + top, Math.max(C.y + 1, camTarget.y)), Math.max(C.z - C.d / 2 + 0.6, Math.min(C.z + C.d / 2 - 0.6, camTarget.z)));
      if (BABYLON.Vector3.Distance(camPos, camTarget) > 8) camPos.copyFrom(camTarget);
      camera.minZ = 0.05;
    }
    // police station and jail cells: the camera stays inside (in a cell it comes close over the shoulder)
    const II = inInt();
    if (II) {
      camTarget.set(Math.max(II.x - II.w / 2 + 0.35, Math.min(II.x + II.w / 2 - 0.35, camTarget.x)), Math.min(II.y + II.h - 0.35, Math.max(II.y + 1, camTarget.y)), Math.max(II.z - II.d / 2 + 0.35, Math.min(II.z + II.d / 2 - 0.35, camTarget.z)));
      if (BABYLON.Vector3.Distance(camPos, camTarget) > 8) camPos.copyFrom(camTarget);
      camera.minZ = 0.05;
    }
    if (jail || inPolice()) {
      let bx0, bx1, bz0, bz1, by0, by1;
      if (jail) {   // look in through the bars from the corridor
        const c = jail.cell, z = jail.prison ? c.z1 + 2.8 : c.z0 - 2.8;
        bx0 = bx1 = Math.max(c.x0, Math.min(c.x1, pl.x)); bz0 = bz1 = z; by0 = by1 = c.y + 2.3;
      }
      else { bx0 = POL.x - POL.w / 2 + 0.6; bx1 = POL.x + POL.w / 2 - 0.6; bz0 = POL.z - POL.d / 2 + 0.6; bz1 = POL.z + POL.d / 2 - 0.6; by0 = POL.y + 1; by1 = POL.y + 3.8; }
      camTarget.set(Math.max(bx0, Math.min(bx1, camTarget.x)), Math.min(by1, Math.max(by0, camTarget.y)), Math.max(bz0, Math.min(bz1, camTarget.z)));
      if (BABYLON.Vector3.Distance(camPos, camTarget) > 8) camPos.copyFrom(camTarget);
      camera.minZ = 0.05;
    }
    if (inMall()) {
      camTarget.set(Math.max(MALLIN.x - MALLIN.w / 2 + 1, Math.min(MALLIN.x + MALLIN.w / 2 - 1, camTarget.x)), Math.min(MALLIN.y + 8, Math.max(MALLIN.y + 1, camTarget.y)), Math.max(MALLIN.z - MALLIN.d / 2 + 1, Math.min(MALLIN.z + MALLIN.d / 2 - 1, camTarget.z)));
      if (BABYLON.Vector3.Distance(camPos, camTarget) > 10) camPos.copyFrom(camTarget);
    }
    if (inCabin()) {   // stay inside the plane: close behind the player, never through the walls
      camTarget.set(Math.max(CABIN.x - 1.3, Math.min(CABIN.x + 1.3, pl.x - fx * 2.0)), CABIN.y + 1.75, Math.max(CABIN.z - 17.5, Math.min(CABIN.z + 21.5, pl.z - fz * 2.0)));
      camera.minZ = 0.05;
      if (BABYLON.Vector3.Distance(camPos, camTarget) > 3) camPos.copyFrom(camTarget);
    }
    BABYLON.Vector3.LerpToRef(camPos, camTarget, Math.min(1, dt * 12), camPos);
    camera.position.copyFrom(camPos);
    if (camShake > 0) { camera.position.y += (Math.random() - 0.5) * camShake * 0.2; camShake = Math.max(0, camShake - dt * 3); }
    camera.setTarget(new BABYLON.Vector3(pl.x + fx * 8 + rx * 0.6, pl.y + 1.5 + Math.sin(-camPitch) * 4, pl.z + fz * 8 + rz * 0.6));
    if (jail) camera.setTarget(new BABYLON.Vector3(pl.x, pl.y + 1.1, pl.z));
    const wantFov = scoped && weapon && WEAPONS[weapon].scope ? (weapon === "sniper" ? 0.28 : 0.42) : 0.9;
    camera.fov += (wantFov - camera.fov) * Math.min(1, dt * (scoped ? 10 : 3));
    if (scopeBtn) scopeBtn.style.display = weapon && WEAPONS[weapon].scope && mode === "foot" ? "block" : "none";
    if (scopeEl) scopeEl.style.display = scoped && weapon && WEAPONS[weapon].scope && mode === "foot" ? "block" : "none";
  }
  // sniper scope button and overlay
  let scopeBtn = null, scopeEl = null;
  (function () {
    if (typeof document === "undefined" || !document.body || !document.createElement) return;
    scopeBtn = document.createElement("div");
    scopeBtn.textContent = "🔭";
    scopeBtn.setAttribute("style", "display:none;position:fixed;right:150px;bottom:235px;width:56px;height:56px;border-radius:50%;background:rgba(0,0,0,.45);border:2px solid #fff;color:#fff;font-size:28px;line-height:54px;text-align:center;z-index:30;user-select:none");
    const tog = function (e) { if (e && e.preventDefault) e.preventDefault(); scoped = !scoped; };
    scopeBtn.addEventListener("touchstart", tog); scopeBtn.addEventListener("mousedown", tog);
    document.body.appendChild(scopeBtn);
    scopeEl = document.createElement("div");
    scopeEl.setAttribute("style", "display:none;position:fixed;inset:0;pointer-events:none;z-index:20;background:radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 0 34vmin, rgba(0,0,0,.92) 34.5vmin)");
    scopeEl.innerHTML = "<div style='position:absolute;left:50%;top:15%;bottom:15%;width:1px;background:#000'></div><div style='position:absolute;top:50%;left:20%;right:20%;height:1px;background:#000'></div><div style='position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px;border-radius:50%;background:#e01010'></div>";
    document.body.appendChild(scopeEl);
  })();

  // ---------- Quality / effects ----------
  let shadowGen = null, pipeline = null, glow = null, ssao = null, flare = null, godRays = null, ssr = null;
  const flareEmitter = new BABYLON.Mesh("flareE", scene);
  (function () {
    if (!BABYLON.LensFlareSystem) return;
    function img(r, g, b, a, ring) {
      const c = document.createElement("canvas"); c.width = c.height = 128;
      const x = c.getContext("2d"); const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      if (ring) { gr.addColorStop(0.6, "rgba(0,0,0,0)"); gr.addColorStop(0.8, "rgba(" + r + "," + g + "," + b + "," + a + ")"); gr.addColorStop(1, "rgba(0,0,0,0)"); }
      else { gr.addColorStop(0, "rgba(" + r + "," + g + "," + b + "," + a + ")"); gr.addColorStop(1, "rgba(0,0,0,0)"); }
      x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
      return c.toDataURL();
    }
    try {
      flare = new BABYLON.LensFlareSystem("flare", flareEmitter, scene);
      new BABYLON.LensFlare(0.5, 0, new BABYLON.Color3(1, 0.95, 0.85), img(255, 250, 230, 0.9), flare);
      new BABYLON.LensFlare(0.08, 0.35, new BABYLON.Color3(1, 0.8, 0.5), img(255, 200, 120, 0.5), flare);
      new BABYLON.LensFlare(0.14, 0.6, new BABYLON.Color3(0.6, 0.8, 1), img(150, 200, 255, 0.35, true), flare);
      new BABYLON.LensFlare(0.05, 0.85, new BABYLON.Color3(1, 1, 1), img(255, 255, 255, 0.4), flare);
    } catch (e) { flare = null; }
  })();
  let lastStream = -10, clock = 0;
  function applyQuality() {
    const q = QUALITY[quality];
    engine.setHardwareScalingLevel(levelFor(q.res));
    dynScale = levelFor(q.res);
    scene.fogDensity = q.view > 800 ? 0.00045 : 0.0006;
    if (shadowGen) { shadowGen.dispose(); shadowGen = null; }
    scene.autoClear = false;
    if (q.shadows) {
      shadowGen = new BABYLON.ShadowGenerator(q.shadows, sun);
      shadowGen.usePercentageCloserFiltering = true;
      shadowGen.filteringQuality = BABYLON.ShadowGenerator.QUALITY_HIGH;
      shadowGen.bias = 0.002; shadowGen.normalBias = 0.03;
      sun.autoUpdateExtends = false;
      sun.orthoLeft = -14; sun.orthoRight = 14; sun.orthoTop = 14; sun.orthoBottom = -14;
      sun.shadowMinZ = 1; sun.shadowMaxZ = 400;
      shadowCasters.forEach(function (m) { shadowGen.addShadowCaster(m, false); });
      (window.__lateShadow || []).forEach(function (m) { shadowGen.addShadowCaster(m, false); });
      if (q.shadows >= 2048) {
        towerMeshes.forEach(function (m) { shadowGen.addShadowCaster(m, false); });
        W.placements.forEach(function (p) { if (p.inst) p.inst.meshes.forEach(function (m) { shadowGen.addShadowCaster(m, false); }); });
        sun.orthoLeft = -70; sun.orthoRight = 70; sun.orthoTop = 70; sun.orthoBottom = -70;
      }
    }
    if (speedBlur) { try { speedBlur.dispose(camera); } catch (e) { /* */ } speedBlur = null; }
    if (pipeline) { pipeline.dispose(); pipeline = null; }
    pipeline = new BABYLON.DefaultRenderingPipeline("pipe", false, scene, [camera]);
    try { setupSpeedBlur(); } catch (e) { console.warn("speed blur", e); }
    pipeline.fxaaEnabled = q.fxaa;
    if (q.msaa && !mobile && engine.webGLVersion >= 2) { try { pipeline.samples = q.msaa; pipeline.fxaaEnabled = false; } catch (e) { /* no MSAA */ } }
    pipeline.bloomEnabled = q.bloom; pipeline.bloomThreshold = 0.8; pipeline.bloomWeight = 0.3; pipeline.bloomKernel = 64;
    pipeline.imageProcessingEnabled = true;
    pipeline.imageProcessing.toneMappingEnabled = true;
    pipeline.imageProcessing.toneMappingType = BABYLON.ImageProcessingConfiguration.TONEMAPPING_ACES;
    pipeline.imageProcessing.exposure = 0.95; pipeline.imageProcessing.contrast = 1.3;
    {
      const curves = new BABYLON.ColorCurves();
      curves.globalSaturation = q.fx ? 22 : 14; curves.highlightsHue = 38; curves.highlightsDensity = q.fx ? 22 : 14; curves.shadowsHue = 215; curves.shadowsDensity = q.fx ? 14 : 8;
      pipeline.imageProcessing.colorCurvesEnabled = true; pipeline.imageProcessing.colorCurves = curves;
    }
    pipeline.imageProcessing.vignetteEnabled = q.fx; pipeline.imageProcessing.vignetteWeight = 1.6;
    pipeline.sharpenEnabled = q.fx; pipeline.sharpen.edgeAmount = mobile ? 0.28 : 0.15;
    setWater(!!q.fx);
    if (flare) flare.isEnabled = !!q.fx;
    if (glow) { glow.dispose(); glow = null; }
    blob.setEnabled(!q.shadows);
    if (q.glow) { glow = new BABYLON.GlowLayer("glow", scene, { mainTextureRatio: 0.25 }); glow.intensity = 0.5; }
    if (ssao) { ssao.dispose(); ssao = null; }
    if (q.ssao && BABYLON.SSAO2RenderingPipeline && BABYLON.SSAO2RenderingPipeline.IsSupported) {
      try {
        ssao = new BABYLON.SSAO2RenderingPipeline("ssao", scene, { ssaoRatio: 0.5, blurRatio: 0.5 }, [camera]);
        ssao.radius = 2; ssao.totalStrength = 1.1; ssao.samples = 8; ssao.maxZ = 150;
      } catch (e) { ssao = null; }
    }
    // volumetric light: sun rays through the air and between the towers (High and Ultra)
    if (godRays) { try { godRays.dispose(camera); } catch (e) { /* */ } godRays = null; }
    if (quality === "ultra" && BABYLON.VolumetricLightScatteringPostProcess) {
      try {
        godRays = new BABYLON.VolumetricLightScatteringPostProcess("godRays", quality === "ultra" ? 0.5 : 0.3, camera, null, quality === "ultra" ? 90 : 55, BABYLON.Texture.BILINEAR_SAMPLINGMODE, engine, false, scene);
        godRays.mesh.scaling.setAll(140); godRays.mesh.material.diffuseTexture = null;
        godRays.exposure = 0.12; godRays.decay = 0.965; godRays.weight = 0.55; godRays.density = 0.92;
      } catch (e) { godRays = null; }
    }
    // screen-space reflections (Ultra): shiny cars, glass and wet roads reflect the street like a mirror
    if (ssr) { try { ssr.dispose(); } catch (e) { /* */ } ssr = null; }
    if (quality === "ultra" && BABYLON.SSRRenderingPipeline) {
      try {
        ssr = new BABYLON.SSRRenderingPipeline("ssr", scene, [camera], false, BABYLON.Constants.TEXTURETYPE_UNSIGNED_BYTE);
        ssr.strength = 0.7; ssr.reflectionSpecularFalloffExponent = 2; ssr.maxDistance = 220; ssr.step = 6; ssr.thickness = 0.6; ssr.blurDispersionStrength = 0.03; ssr.ssrDownsample = 1; ssr.blurDownsample = 1; ssr.roughnessFactor = 0.2;
      } catch (e) { ssr = null; }
    }
    document.getElementById("qbtn").textContent = "Quality: " + quality;
    try { localStorage.setItem("wc_quality", quality); } catch (e) { /* ignore */ }
    lastStream = -10;
  }
  function updateSun() {
    const d = sun.direction;
    flareEmitter.position.set(camera.position.x - d.x * 1500, camera.position.y - d.y * 1500, camera.position.z - d.z * 1500);
    if (godRays) { godRays.mesh.position.set(camera.position.x - d.x * 900, camera.position.y - d.y * 900, camera.position.z - d.z * 900); const day = sun.intensity > 1.3 && (typeof rainAmt !== "number" || rainAmt < 0.4); godRays.mesh.setEnabled(day); godRays.exposure = day ? 0.12 : 0; }
    // keep the shadow map steady: move the light only in whole shadow texels (no shimmering edges)
    const dl = Math.hypot(d.x, d.y, d.z) || 1, dx = d.x / dl, dy = d.y / dl, dz = d.z / dl;
    let rx = dz, rz = -dx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;          // right = up x dir
    const ux = dy * rz, uy = dz * rx - dx * rz, uz = -dy * rx;                                // up2 = dir x right
    const cx = st.x - dx * 200, cy = st.y - dy * 200, cz = st.z - dz * 200;
    const tx = ((sun.orthoRight || 140) - (sun.orthoLeft || 0)) / 2048;
    const a = Math.round((cx * rx + cz * rz) / tx) * tx, b = Math.round((cx * ux + cy * uy + cz * uz) / tx) * tx, w = cx * dx + cy * dy + cz * dz;
    sun.position.set(rx * a + ux * b + dx * w, uy * b + dy * w, rz * a + uz * b + dz * w);
    // sharp textures at grazing angles (roads, ground) - set once for every new texture
    if (clock - anisoT > 3) { anisoT = clock; scene.textures.forEach(function (t) { if (t.anisotropicFilteringLevel !== undefined && t.anisotropicFilteringLevel < 8) t.anisotropicFilteringLevel = 8; }); }
  }
  let anisoT = -10;

  // ---------- Streaming (chunks + buildings) ----------
  function stream() {
    const view = QUALITY[quality].view;
    const rp = mode === "ride" && ride && ride.m && ride.m.position ? ride.m.position : null;
    const sx = mode === "car" ? st.x : rp ? rp.x : pl.x, sz = mode === "car" ? st.z : rp ? rp.z : pl.z;      // follow whoever you are (on foot the car may be far away)
    chunks.forEach(function (c) {
      const d = Math.max(Math.abs(c.cx - sx), Math.abs(c.cz - sz)) - CH / 2;
      const on = d < view;
      if (c.on !== on) { c.on = on; c.meshes.forEach(function (m) { m.setEnabled(on); }); }
    });
    if (!streamingOn) return;
    const list = W.placements.map(function (p) { return { p: p, d: Math.hypot(p.x - sx, p.z - sz) }; });
    list.sort(function (a, b) { return a.d - b.d; });
    let spawned = 0;
    list.forEach(function (o) {
      const p = o.p;
      if (p.proc) return;                     // houses are built with code
      if (!p.inst && o.d < LOAD_DIST) {
        const c = getContainer(p.model);
        if (c.state === "ready" && spawned < (o.d < 120 ? 4 : mobile ? 1 : 3)) { spawnPlacement(p); spawned++; }   // a few at a time (nearest first) so the phone never freezes
      } else if (p.inst && o.d > UNLOAD_DIST) despawnPlacement(p);
    });
  }

  // ---------- Minimap ----------
  await stage("Map...");
  const MAP_PX = 1500, MPP = W.SIZE / MAP_PX;
  const mapCanvas = document.createElement("canvas");
  mapCanvas.width = mapCanvas.height = MAP_PX;
  (function drawMap() {
    const ctx = mapCanvas.getContext("2d");
    const img = ctx.createImageData(MAP_PX, MAP_PX);
    for (let py = 0; py < MAP_PX; py++) {
      for (let px = 0; px < MAP_PX; px++) {
        const x = -W.HALF + px * MPP, z = W.HALF - py * MPP;
        const h = W.terrainH(x, z);
        let r, g, b;
        if (h < W.WATER) { r = 40; g = 90; b = 130; }
        else if (h < W.WATER + 2.5) { r = 200; g = 185; b = 140; }
        else if (h > 200) { r = 150; g = 145; b = 135; }
        else if (W.desertF(x, z) > 0.5) { r = 205; g = 175; b = 120; }
        else { const t = Math.min(1, h / 200); r = 95 + t * 50; g = 125 + t * 15; b = 70 + t * 40; }
        const i = (py * MAP_PX + px) * 4;
        img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    function tp(x, z) { return [(x + W.HALF) / MPP, (W.HALF - z) / MPP]; }
    ctx.fillStyle = "#c9c4b8";
    const c0 = tp(-606, 606), c1 = tp(606, -606);
    ctx.fillRect(c0[0], c0[1], c1[0] - c0[0], c1[1] - c0[1]);
    ctx.fillStyle = "#8a877f";
    W.towers.forEach(function (t) { const a = tp(t.x - t.w / 2, t.z + t.d / 2); ctx.fillRect(a[0], a[1], t.w / MPP, t.d / MPP); });
    W.placements.forEach(function (p) { const a = tp(p.x - p.hw, p.z + p.hd); ctx.fillRect(a[0], a[1], p.hw * 2 / MPP, p.hd * 2 / MPP); });
    (W.panels || []).forEach(function (p) { const a = tp(p.x - p.w / 2, p.z + p.d / 2); ctx.fillRect(a[0], a[1], p.w / MPP, p.d / MPP); });
    (W.shops || []).forEach(function (p) { const a = tp(p.x - p.w / 2, p.z + p.d / 2); ctx.fillRect(a[0], a[1], p.w / MPP, p.d / MPP); });
    const M = W.mall, ma = tp(M.x - M.w / 2, M.z + M.d / 2);
    ctx.fillStyle = "#8a877f"; ctx.fillRect(ma[0], ma[1], M.w / MPP, M.d / MPP);
    const R = W.runway, ra = tp(R.x - R.w / 2, R.z + R.len / 2);
    ctx.fillStyle = "#55575c"; ctx.fillRect(ra[0], ra[1], R.w / MPP, R.len / MPP);
    if (W.FARM && W.FARM.fields) {
      const fc = ["#c9b24a", "#d8c820", "#5f8f3a", "#6f9a44", "#8a6a48"];
      W.FARM.fields.forEach(function (f) { const a = tp(f.x - f.w / 2, f.z + f.d / 2); ctx.fillStyle = fc[f.crop]; ctx.fillRect(a[0], a[1], f.w / MPP, f.d / MPP); });
    }
    if (W.AIRBASE && W.AIRBASE.runways) {
      ctx.fillStyle = "#55575c";
      W.AIRBASE.runways.concat([W.AIRBASE.taxi]).forEach(function (r) { const a = tp(r.x0, r.z + r.w / 2); ctx.fillRect(a[0], a[1], (r.x1 - r.x0) / MPP, r.w / MPP); });
      ctx.fillStyle = "#7d8087";
      W.AIRBASE.hangars.forEach(function (h) { const a = tp(h.x - h.w / 2, h.z + h.d / 2); ctx.fillRect(a[0], a[1], h.w / MPP, h.d / MPP); });
    }
    const T = W.terminal, ta = tp(T.x - T.w / 2, T.z + T.d / 2);
    ctx.fillStyle = "#7c8a94"; ctx.fillRect(ta[0], ta[1], T.w / MPP, T.d / MPP);
    ctx.strokeStyle = "#f4f1ea"; ctx.lineCap = "round"; ctx.lineJoin = "round";
    W.roads.forEach(function (rd) {
      ctx.lineWidth = rd.w / MPP + 1;
      ctx.strokeStyle = rd.kind === "rail" ? "#5a4a3a" : rd.dirt ? "#b8956a" : rd.track ? "#e04040" : "#f4f1ea";
      ctx.beginPath();
      rd.pts.forEach(function (p, i) { const q = tp(p[0], p[1]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
      ctx.stroke();
    });
  })();
  (function () {
    const ctx = mapCanvas.getContext("2d");
    const tp = function (p) { return [(p[0] + W.HALF) / MPP, (W.HALF - p[1]) / MPP]; };
    [[W.track && W.track.motegi ? W.track.pts : null, "#e04040", 11], [W.raceEntry ? W.raceEntry.pts : null, "#f4f1ea", 10]].forEach(function (o) {
      if (!o[0]) return;
      ctx.strokeStyle = o[1]; ctx.lineWidth = o[2] / MPP + 1.5; ctx.lineJoin = "round"; ctx.beginPath();
      o[0].forEach(function (p, i) { const q = tp(p); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
      ctx.stroke();
    });
  })();
  (function () {
    const ctx = mapCanvas.getContext("2d");
    ctx.strokeStyle = "#b03030"; ctx.lineWidth = 2; ctx.setLineDash([4, 3]);
    ctx.beginPath();
    W.rail.forEach(function (p, i) { const x = (p[0] + W.HALF) / MPP, y = (W.HALF - p[1]) / MPP; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.stroke(); ctx.setLineDash([]);
  })();
  const mini = document.getElementById("mini");
  const mctx = mini.getContext("2d");
  function drawMarkerIcons(ctx, toScreen, size) {
    markers.forEach(function (o) {
      const p = toScreen(o.data.x, o.data.z);
      ctx.fillStyle = o.data.kind === "clothes" ? "#e040e0" : o.data.kind === "garage" ? "#3399ff" : o.data.kind === "carshop" ? "#ffb020" : o.data.kind === "gunshop" ? "#ff4030" : o.data.kind === "repair" ? "#ffcc22" : (o.data.kind === "house" ? (save.owned[o.data.id] ? "#3a7bff" : "#2ad84a") : "#ffd400");
      ctx.beginPath(); ctx.arc(p[0], p[1], size, 0, 6.283); ctx.fill();
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke();
    });
  }
  function drawMini() {
    const S = mini.width, zoom = 2.2;
    mctx.save();
    mctx.clearRect(0, 0, S, S);
    mctx.translate(S / 2, S / 2);
    const P0 = me(), rot = mode === "foot" ? footYaw + camYaw : st.heading;
    mctx.rotate(rot);
    mctx.scale(zoom, zoom);
    mctx.drawImage(mapCanvas, -(P0.x + W.HALF) / MPP, -(W.HALF - P0.z) / MPP);
    mctx.restore();
    drawMarkerIcons(mctx, function (x, z) {
      const dx = (x - P0.x) / MPP * zoom, dy = -(z - P0.z) / MPP * zoom;
      const sx = dx * Math.cos(rot) - dy * Math.sin(rot), sy = dx * Math.sin(rot) + dy * Math.cos(rot);
      const r = S / 2 - 10, d = Math.hypot(sx, sy);
      const k = d > r ? r / d : 1;
      return [S / 2 + sx * k, S / 2 + sy * k];
    }, 7);
    if (job) {
      const tg = job.type === "taxi" && job.stage === 0 ? job.from : job.to;
      const dx = (tg.x - me().x) / MPP * zoom, dy = -(tg.z - me().z) / MPP * zoom;
      let sx = dx * Math.cos(rot) - dy * Math.sin(rot), sy = dx * Math.sin(rot) + dy * Math.cos(rot);
      const r = S / 2 - 10, d = Math.hypot(sx, sy); if (d > r) { sx *= r / d; sy *= r / d; }
      mctx.fillStyle = "#ffd400"; mctx.beginPath(); mctx.arc(S / 2 + sx, S / 2 + sy, 9, 0, 6.283); mctx.fill(); mctx.strokeStyle = "#000"; mctx.stroke();
    }
    mctx.fillStyle = "#ffcc00"; mctx.strokeStyle = "#000"; mctx.lineWidth = 2;
    mctx.beginPath(); mctx.moveTo(S / 2, S / 2 - 14); mctx.lineTo(S / 2 + 9, S / 2 + 10); mctx.lineTo(S / 2, S / 2 + 5); mctx.lineTo(S / 2 - 9, S / 2 + 10); mctx.closePath();
    mctx.fill(); mctx.stroke();
  }
  const bigmap = document.getElementById("bigmap"), bigc = document.getElementById("bigc");
  function openBigMap() {
    const ctx = bigc.getContext("2d");
    const S = bigc.width, k = S / MAP_PX;
    ctx.drawImage(mapCanvas, 0, 0, S, S);
    function ts(x, z) { return [(x + W.HALF) / MPP * k, (W.HALF - z) / MPP * k]; }
    drawMarkerIcons(ctx, ts, 10);
    ctx.font = "bold 22px system-ui"; ctx.fillStyle = "#fff"; ctx.strokeStyle = "#000"; ctx.lineWidth = 4;
    [["MAIN CITY", 0, -500], ["DESERT", -1150, -800], ["LAKE", 700, 760], ["RIVER", -1000, 100], ["AIRPORT", 1730, 620], ["STATION", 1100, 560], ["MOUNTAINS", 150, 1320], ["SEA", 0, -1350], ["RESIDENTIAL", -300, 360], ["APARTMENTS", -390, 140], ["GOVERNMENT", 0, 165], ["POLICE HQ", 98, 60], ["COURTHOUSE", 92, -150], ["COMMERCIAL", -310, -300], ["OFFICES", 310, 320], ["SHOWROOM", -70, -350], ["INDUSTRIAL", 1100, -250], ["DOCKYARD", 980, -900], ["BEACH", 0, -1120], ["ARMY BASE", (W.ARMY.x0 + W.ARMY.x1) / 2, (W.ARMY.z0 + W.ARMY.z1) / 2], ["CENTRAL BANK", W.bankHQ.x, W.bankHQ.z + 40], ["AIR FORCE BASE", -1600, -1800], ["FARMS", -1450, -1150], ["STATE PRISON", W.PRISON.x, W.PRISON.z - 80], [save.home ? "HOME" : "MANSION", W.MANSION.x, W.MANSION.z + 45], ["WOLF CASINO", 330, -373], ["WOLF MARINA", 460, -1190]].concat((W.ESTATES || []).map(function (E) { return [E.name.toUpperCase(), E.x, E.z + 50]; })).forEach(function (t) {
      const p = ts(t[1], t[2]); ctx.strokeText(t[0], p[0] - 30, p[1]); ctx.fillText(t[0], p[0] - 30, p[1]);
    });
    const p = ts(st.x, st.z);
    ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(st.heading);
    ctx.fillStyle = "#ffcc00"; ctx.strokeStyle = "#000"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(11, 12); ctx.lineTo(0, 6); ctx.lineTo(-11, 12); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    bigmap.style.display = "flex";
  }
  mini.addEventListener("click", openBigMap);
  document.getElementById("mapclose").addEventListener("click", function () { bigmap.style.display = "none"; });

  // ---------- Markers: buy houses, gun shop, jobs ----------
  const buyBox = document.getElementById("buy");
  let nearMarker = null, shownMarker = undefined;
  function me() { return mode === "foot" ? { x: pl.x, z: pl.z, car: false } : { x: st.x, z: st.z, car: true }; }
  function updateMarkers(t) {
    nearMarker = null;
    const p = me();
    markers.forEach(function (o) {
      o.beam.scaling.y = 0.8 + Math.sin(t * 3) * 0.2;
      const d = Math.hypot(o.data.x - p.x, o.data.z - p.z);
      if (d < (p.car ? 3.5 : 2.4) && (!p.car || Math.abs(st.vF) < 3)) nearMarker = o;
    });
    if (nearMarker === shownMarker) return;
    shownMarker = nearMarker;
    refreshBuy();
  }
  function refreshBuy() {
    if (!nearMarker) { buyBox.style.display = "none"; return; }
    const m = nearMarker.data;
    const btn = document.getElementById("buybtn");
    btn.disabled = false; btn.style.display = "inline-block";
    document.getElementById("buyname").textContent = m.name;
    const txt = document.getElementById("buytext");
    if (m.kind === "house") {
      const own = !!save.owned[m.id];
      txt.textContent = own ? "You own this house ✓" : ("Keemat: 🪙 " + m.price.toLocaleString());
      btn.style.display = own ? "none" : "inline-block";
      btn.disabled = save.gold < m.price;
      btn.textContent = save.gold < m.price ? "Not enough gold" : "BUY";
    } else if (m.kind === "gunshop") {
      txt.textContent = "Guns and ammo are sold here";
      btn.textContent = "SHOP";
    } else if (m.kind === "clothes") {
      txt.textContent = "New clothes, male or female look";
      btn.textContent = "CLOTHES";
    } else if (m.kind === "carshop") {
      txt.textContent = "Buy new cars";
      btn.textContent = "CARS";
    } else if (m.kind === "garage") {
      txt.textContent = "Change, modify and repair your car";
      btn.textContent = "GARAGE";
    } else if (m.kind === "repair") {
      txt.textContent = mode === "car" ? "Repair, modify or wash your car" : "Come back in your car";
      btn.textContent = "REPAIR 🔧"; btn.disabled = mode !== "car";
    } else {
      const busy = !!job;
      txt.textContent = busy ? "Finish your current job first" : (mode === "foot" ? "Come back in a car" : (m.kind === "taxi" ? "Drive passengers, earn fares" : "Deliver goods, earn Gold"));
      btn.textContent = "START";
      btn.disabled = busy || mode === "foot";
    }
    buyBox.style.display = "block";
  }
  document.getElementById("buybtn").addEventListener("click", function () {
    if (!nearMarker) return;
    const m = nearMarker.data;
    if (m.kind === "house") {
      if (save.owned[m.id] || save.gold < m.price) return;
      save.gold -= m.price; save.owned[m.id] = true; writeSave();
      setMarkerLook(nearMarker);
      toast("Congratulations! " + m.name + " is now yours 🏠");
    } else if (m.kind === "gunshop") {
      openShop();
    } else if (m.kind === "clothes") {
      openWardrobe();
    } else if (m.kind === "carshop") {
      openCarShop(m.dealer);
    } else if (m.kind === "garage") {
      openGarage();
    } else if (m.kind === "repair") {
      openRepairShop();
    } else if (m.kind === "delivery") startDelivery(m);
    else if (m.kind === "taxi") startTaxi();
    refreshBuy();
  });

  // ---------- Panels ----------
  document.querySelectorAll && document.querySelectorAll("[data-close]").forEach(function (b) {
    b.addEventListener("click", function () { document.getElementById(b.dataset.close).style.display = "none"; });
  });
  function money(n) { return "🪙 " + n.toLocaleString(); }

  // ---------- Weapons ----------
  const WEAPONS = {
    pistol:  { name: "Pistol",  price: 500,  ammoPrice: 40,  mag: 12, rate: 0.28, dmg: 22, range: 120, spread: 0.01, pellets: 1, reload: 1.3, kick: 0.035, muz: [0.033, 0.15] , grip: [0, -0.05, 0.0] },
    smg:     { name: "SMG", price: 1500, ammoPrice: 80,  mag: 25, rate: 0.085, dmg: 14, range: 110, spread: 0.026, pellets: 1, reload: 1.9, kick: 0.014, muz: [0.031, 0.36] , grip: [0, -0.03, 0.17] },
    shotgun: { name: "Pump Shotgun", price: 2000, ammoPrice: 90,  mag: 6,  rate: 0.85,  dmg: 15, range: 45,  spread: 0.08, pellets: 8, reload: 2.4, kick: 0.09, muz: [0.017, 0.67] , grip: [0, -0.035, 0.3] },
    rifle:   { name: "Assault Rifle",   price: 3500, ammoPrice: 120, mag: 30, rate: 0.11, dmg: 26, range: 250, spread: 0.008, pellets: 1, reload: 2.1, kick: 0.025, muz: [0.0, 0.54] , grip: [0, -0.035, 0.24] },
    marksman: { name: "Bolt Rifle", price: 4500, ammoPrice: 130, mag: 5, rate: 1.15, dmg: 95, range: 400, spread: 0.002, pellets: 1, reload: 2.6, kick: 0.09, muz: [-0.02, 0.77], scope: true , grip: [0, -0.035, 0.3] },
    sniper:  { name: "Sniper", price: 6000, ammoPrice: 150, mag: 5, rate: 1.4, dmg: 140, range: 500, spread: 0.0015, pellets: 1, reload: 2.8, kick: 0.1, muz: [0.1, 0.9], scope: true , grip: [0, -0.05, 0.3] }
  };
  save.guns = save.guns || {};          // name -> spare ammo
  let weapon = null, clip = 0, nextShot = 0, reloading = 0;
  function ownedGuns() { return Object.keys(WEAPONS).filter(function (k) { return save.guns[k] !== undefined; }); }
  function openShop() {
    const body = document.getElementById("shopbody");
    body.innerHTML = "";
    Object.keys(WEAPONS).forEach(function (k) {
      const w = WEAPONS[k], own = save.guns[k] !== undefined;
      const row = document.createElement("div"); row.className = "row";
      const lv = (save.gunLv || {})[k] || 0;
      const statBar = function (label, v) { return "<small>" + label + "</small><div class='bar'><i style='width:" + Math.round(Math.min(1, v) * 100) + "%'></i></div>"; };
      row.innerHTML = "<span style='flex:1'><b>" + w.name + (own ? " · Lv " + lv : "") + "</b><br><small>" + (own ? "Ammo: " + save.guns[k] : money(w.price)) + "</small>" +
        statBar("Damage", w.dmg * w.pellets * (1 + 0.15 * lv) / 100) + statBar("Speed", 0.08 / w.rate * 1.2) + statBar("Range", w.range / 250) + "</span>";
      if (own && lv < 5) {
        const up = document.createElement("button"); const cost = Math.round(w.price * 0.4 * (lv + 1));
        up.textContent = "⬆ " + money(cost); up.style.marginRight = "6px";
        if (save.gold < cost) { up.disabled = true; up.className = "gray"; }
        up.addEventListener("click", function () { save.gold -= cost; save.gunLv = save.gunLv || {}; save.gunLv[k] = lv + 1; writeSave(); toast(w.name + " upgrade: Lv " + (lv + 1)); openShop(); });
        row.appendChild(up);
      }
      const b = document.createElement("button");
      if (!own) { b.textContent = "BUY"; b.disabled = save.gold < w.price; if (b.disabled) b.className = "gray"; }
      else { b.textContent = "+" + w.mag * 2 + " ammo " + money(w.ammoPrice); if (save.gold < w.ammoPrice) { b.disabled = true; b.className = "gray"; } }
      b.addEventListener("click", function () {
        if (!own) { if (save.gold < w.price) return; save.gold -= w.price; save.guns[k] = w.mag * 3; equip(k); toast(w.name + " purchased! 🔫"); }
        else { if (save.gold < w.ammoPrice) return; save.gold -= w.ammoPrice; save.guns[k] += w.mag * 2; }
        writeSave(); openShop();
      });
      row.appendChild(b); body.appendChild(row);
    });
    document.getElementById("shop").style.display = "block";
  }
  function equip(k) {
    weapon = k; reloading = 0;
    scoped = false;
    if (limbs.flash) { const mz = (k && WEAPONS[k] && WEAPONS[k].muz) || [0.06, 0.6]; limbs.flash.position.set(0, mz[0], mz[1]); }
    if (k) { const w = WEAPONS[k]; const take = Math.min(w.mag, save.guns[k]); save.guns[k] -= take; clip = take; }
    updateGunModel();
  }
  function switchWeapon() {
    const list = ownedGuns();
    if (!list.length) { toast("No gun. Go to the Gun Shop (red circle on the map)"); return; }
    if (weapon) save.guns[weapon] += clip;
    clip = 0;
    const i = weapon ? list.indexOf(weapon) : -1;
    const nk = i + 1 < list.length ? list[i + 1] : null;
    equip(nk);
    toast(nk ? WEAPONS[nk].name : "Unarmed");
  }

  // ---------- Player on foot (character made with code) ----------
  let mode = "car";
  const pl = { x: 0, z: 0, y: 0, vy: 0, heading: 0, phase: 0, speed: 0, air: false };
  const person = new BABYLON.TransformNode("person", scene);
  const limbs = {};
  (function () {
    const skin = pbr("skin", new BABYLON.Color3(0.72, 0.52, 0.4), 0.7);
    const shirt = pbr("shirt", new BABYLON.Color3(0.08, 0.28, 0.34), 0.8);
    const jeans = pbr("jeans", new BABYLON.Color3(0.12, 0.16, 0.3), 0.85);
    const shoe = pbr("shoe", new BABYLON.Color3(0.08, 0.08, 0.08), 0.6);
    const hair = pbr("hair", new BABYLON.Color3(0.06, 0.05, 0.04), 0.8);
    function part(name, w, h, d, mat, x, y, z, parent) {
      const m = BABYLON.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
      m.material = mat; m.position.set(x, y, z); m.parent = parent || person; shadowCasters.push(m); return m;
    }
    part("torso", 0.46, 0.62, 0.26, shirt, 0, 1.33, 0);
    part("hips", 0.42, 0.2, 0.24, jeans, 0, 0.96, 0);
    const neck = part("neck", 0.12, 0.1, 0.12, skin, 0, 1.68, 0);
    const head = BABYLON.MeshBuilder.CreateSphere("head", { diameter: 0.27, segments: 10 }, scene);
    head.material = skin; head.position.set(0, 1.84, 0); head.scaling.y = 1.12; head.parent = person;
    const hr = BABYLON.MeshBuilder.CreateSphere("hairM", { diameter: 0.285, segments: 10, slice: 0.55 }, scene);
    hr.material = hair; hr.position.set(0, 1.86, -0.01); hr.parent = person;
    const longHair = BABYLON.MeshBuilder.CreateBox("longHair", { width: 0.3, height: 0.42, depth: 0.1 }, scene);
    longHair.material = hair; longHair.position.set(0, 1.66, -0.13); longHair.parent = person;
    limbs.mats = { skin: skin, shirt: shirt, jeans: jeans, hair: hair };
    limbs.longHair = longHair;
    ["L", "R"].forEach(function (side, i) {
      const sx = i ? 0.31 : -0.31;
      const sh = new BABYLON.TransformNode("sh" + side, scene); sh.parent = person; sh.position.set(sx, 1.6, 0);
      part("upper" + side, 0.13, 0.32, 0.13, shirt, 0, -0.16, 0, sh);
      part("lower" + side, 0.11, 0.3, 0.11, skin, 0, -0.45, 0, sh);
      limbs["arm" + side] = sh;
      const hp = new BABYLON.TransformNode("hip" + side, scene); hp.parent = person; hp.position.set(i ? 0.11 : -0.11, 0.9, 0);
      part("thigh" + side, 0.17, 0.45, 0.18, jeans, 0, -0.22, 0, hp);
      part("shin" + side, 0.15, 0.42, 0.16, jeans, 0, -0.64, 0, hp);
      part("foot" + side, 0.15, 0.08, 0.27, shoe, 0, -0.86, 0.05, hp);
      limbs["leg" + side] = hp;
    });
    // gun in the right hand
    const gunMat = pbr("gun", new BABYLON.Color3(0.08, 0.08, 0.09), 0.35, 0.8);
    const gun = new BABYLON.TransformNode("gunNode", scene); gun.parent = limbs.armR; gun.position.set(0, -0.6, 0.05);
    limbs.gun = gun;
    limbs.gunParts = {};
    // detailed guns built from many small parts, merged per material (steel, polymer, wood)
    const steel = pbr("gunSteel", new BABYLON.Color3(0.11, 0.115, 0.12), 0.32, 0.9);
    const poly = pbr("gunPoly", new BABYLON.Color3(0.05, 0.05, 0.055), 0.65, 0.05);
    const wood = pbr("gunWood", new BABYLON.Color3(0.36, 0.2, 0.1), 0.55, 0);
    wood.albedoColor = new BABYLON.Color3(1, 1, 1);
    wood.albedoTexture = noiseTex("gunWoodT", 128, [120, 66, 34], 12, function (ctx, s2) { for (let k = 0; k < 30; k++) { ctx.fillStyle = "rgba(50,22,8," + (0.15 + Math.random() * 0.3) + ")"; ctx.fillRect(0, Math.random() * s2, s2, 1 + Math.random() * 2); } });
    const tan = pbr("gunTan", new BABYLON.Color3(0.42, 0.36, 0.26), 0.7, 0.05);
    const glassG = pbr("gunGlass", new BABYLON.Color3(0.25, 0.05, 0.05), 0.05, 0.6);
    function gunBuild(list) {
      const by = {}, out = [];
      list.forEach(function (q) {
        let m;
        if (q[0] === "box") m = BABYLON.MeshBuilder.CreateBox("gpart", { width: q[2], height: q[3], depth: q[4] }, scene);
        else if (q[0] === "cyl") { m = BABYLON.MeshBuilder.CreateCylinder("gpart", { diameter: q[2], height: q[4], tessellation: q[3] || 14 }, scene); m.rotation.x = Math.PI / 2; }
        else if (q[0] === "ring") { m = BABYLON.MeshBuilder.CreateTorus("gpart", { diameter: q[2], thickness: q[3], tessellation: 16 }, scene); m.rotation.z = Math.PI / 2; }
        m.position.set(q[5], q[6], q[7]);
        if (q[8]) m.rotation.x += q[8];
        (by[q[1].name] = by[q[1].name] || { mat: q[1], list: [] }).list.push(m);
      });
      Object.keys(by).forEach(function (k) {
        const m = BABYLON.Mesh.MergeMeshes(by[k].list, true, true); m.name = "gunPart"; m.material = by[k].mat; m.parent = gun; m.isPickable = false; shadowCasters.push(m); out.push(m);
      });
      return out;
    }
    // pistol (polymer frame, steel slide, angled grip)
    const pis = [["box", steel, 0.03, 0.03, 0.19, 0, 0.056, 0.085], ["box", poly, 0.028, 0.02, 0.16, 0, 0.032, 0.075],
      ["box", poly, 0.029, 0.11, 0.048, 0, -0.03, 0.002, -0.28], ["box", poly, 0.031, 0.012, 0.05, 0, -0.087, -0.014, -0.28],
      ["ring", poly, 0.042, 0.006, 0, 0, 0.004, 0.05], ["box", steel, 0.006, 0.02, 0.006, 0, 0.012, 0.042, 0.25],
      ["cyl", steel, 0.012, 12, 0.012, 0, 0.056, 0.18], ["box", steel, 0.006, 0.008, 0.006, 0, 0.075, 0.17], ["box", steel, 0.022, 0.008, 0.008, 0, 0.075, -0.004]];
    for (let k = 0; k < 6; k++) pis.push(["box", poly, 0.032, 0.026, 0.003, 0, 0.056, 0.005 + k * 0.007]);   // slide grip cuts
    limbs.gunParts.pistol = gunBuild(pis);
    // pump shotgun (wooden stock and pump, steel barrel and tube)
    limbs.gunParts.shotgun = gunBuild([["box", steel, 0.042, 0.065, 0.22, 0, 0.045, 0.05], ["cyl", steel, 0.022, 14, 0.5, 0, 0.068, 0.43], ["cyl", steel, 0.022, 14, 0.42, 0, 0.038, 0.38],
      ["cyl", wood, 0.042, 14, 0.17, 0, 0.04, 0.3], ["box", wood, 0.038, 0.06, 0.3, 0, 0.012, -0.2, 0.16], ["box", wood, 0.036, 0.1, 0.06, 0, -0.03, -0.03, -0.35],
      ["box", poly, 0.042, 0.13, 0.02, 0, -0.02, -0.355, 0.16], ["ring", steel, 0.045, 0.006, 0, 0, 0.0, 0.04], ["box", steel, 0.006, 0.022, 0.006, 0, 0.006, 0.035, 0.25],
      ["cyl", steel, 0.008, 8, 0.008, 0, 0.083, 0.675], ["box", steel, 0.01, 0.012, 0.04, 0.022, 0.05, 0.06]]);
    // assault rifle (black polymer and steel, rail, red-dot sight, curved magazine, folding stock)
    const rif = [["box", poly, 0.038, 0.05, 0.22, 0, 0.022, 0.05], ["box", steel, 0.042, 0.045, 0.26, 0, 0.066, 0.08], ["cyl", poly, 0.054, 8, 0.3, 0, 0.064, 0.35],
      ["cyl", steel, 0.016, 10, 0.2, 0, 0.066, 0.6], ["cyl", steel, 0.026, 10, 0.06, 0, 0.066, 0.73], ["box", steel, 0.008, 0.075, 0.012, 0, 0.1, 0.48],
      ["box", steel, 0.024, 0.01, 0.52, 0, 0.093, 0.24], ["cyl", poly, 0.036, 16, 0.07, 0, 0.122, 0.08], ["cyl", glassG, 0.03, 16, 0.072, 0, 0.122, 0.08], ["box", poly, 0.02, 0.022, 0.04, 0, 0.104, 0.08],
      ["box", poly, 0.026, 0.09, 0.055, 0, -0.035, 0.11, 0.18], ["box", poly, 0.026, 0.08, 0.05, 0, -0.105, 0.135, 0.42],
      ["box", poly, 0.03, 0.1, 0.04, 0, -0.03, -0.04, -0.38], ["ring", poly, 0.042, 0.006, 0, 0, -0.005, 0.03], ["box", steel, 0.006, 0.02, 0.006, 0, 0.0, 0.025, 0.25],
      ["cyl", poly, 0.03, 12, 0.16, 0, 0.055, -0.14], ["box", poly, 0.04, 0.085, 0.16, 0, 0.035, -0.25], ["box", tan, 0.042, 0.1, 0.02, 0, 0.03, -0.335], ["box", steel, 0.012, 0.012, 0.05, 0.026, 0.07, 0.1]];
    for (let k = 0; k < 6; k++) rif.push(["box", steel, 0.06, 0.006, 0.012, 0, 0.064, 0.23 + k * 0.045]);    // vent rings on the handguard
    limbs.gunParts.rifle = gunBuild(rif);
    // placeholder SMG / sniper until their real models load
    limbs.gunParts.smg = gunBuild([["box", poly, 0.04, 0.12, 0.06, 0, -0.02, 0, -0.2], ["box", steel, 0.045, 0.07, 0.36, 0, 0.05, 0.12]]);
    limbs.gunParts.sniper = gunBuild([["box", poly, 0.05, 0.1, 0.4, 0, 0.02, -0.1], ["cyl", steel, 0.02, 10, 1.0, 0, 0.07, 0.5], ["cyl", poly, 0.04, 14, 0.3, 0, 0.13, 0.1]]);
    const flash = BABYLON.MeshBuilder.CreateSphere("flash", { diameter: 0.12, segments: 6 }, scene);
    const ft = new BABYLON.DynamicTexture("flashT", { width: 128, height: 128 }, scene, true);
    (function () { const c = ft.getContext(); c.clearRect(0, 0, 128, 128);
      const g = c.createRadialGradient(64, 64, 2, 64, 64, 62); g.addColorStop(0, "rgba(255,255,230,1)"); g.addColorStop(0.25, "rgba(255,200,80,0.95)"); g.addColorStop(1, "rgba(255,120,20,0)");
      c.fillStyle = g; c.beginPath(); for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, r = k % 2 ? 22 : 62; c.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } c.closePath(); c.fill(); ft.hasAlpha = true; ft.update(); })();
    const fm = new BABYLON.StandardMaterial("flashM", scene); fm.diffuseTexture = ft; fm.opacityTexture = ft; fm.emissiveColor = new BABYLON.Color3(1, 0.85, 0.5); fm.disableLighting = true; fm.backFaceCulling = false;
    [0, Math.PI / 2].forEach(function (r) { const pl2 = BABYLON.MeshBuilder.CreatePlane("flashP", { width: 0.16, height: 0.42 }, scene); pl2.rotation.set(Math.PI / 2, 0, r); pl2.position.z = 0.12; pl2.material = fm; pl2.parent = flash; pl2.isPickable = false; });
    const front = BABYLON.MeshBuilder.CreatePlane("flashF", { size: 0.26 }, scene); front.material = fm; front.parent = flash; front.isPickable = false;
    flash.material = fm; flash.parent = gun; flash.position.set(0, 0.06, 0.6); flash.isVisible = false; flash.getChildMeshes().forEach(function (m) { m.isVisible = false; });
    limbs.flash = flash;
  })();
  person.setEnabled(false);
  // ---------- Real gun models (they replace the simple box guns) ----------
  // the new models are already turned (barrel +z), scaled to real size and have the hand at their origin
  limbs.gunParts.marksman = limbs.gunParts.marksman || [];
  [["pistol", "pistol.glb", [0, 0, 0], 0], ["smg", "smg.glb", [0, 0, 0], 0], ["shotgun", "shotgun.glb", [0, 0, 0], 0], ["rifle", "rifle.glb", [0, 0, 0], 0], ["marksman", "marksman.glb", [0, 0, 0], 0],
    ["sniper", "ballista.glb", [0.08, -0.15, 0], -Math.PI / 2]].forEach(function (g, gi) { setTimeout(function () {
    BABYLON.SceneLoader.ImportMeshAsync("", "models/guns/", g[1], scene).then(function (res) {
      const fix = new BABYLON.TransformNode("gunFix_" + g[0], scene);
      fix.parent = limbs.gun; fix.rotation.y = g[3];
      const root = res.meshes[0]; root.parent = fix; root.position.set(g[2][0], g[2][1], g[2][2]);
      const ms = res.meshes.filter(function (m) { return m.getTotalVertices && m.getTotalVertices() > 0; });
      ms.forEach(function (m) { m.isPickable = false; m.isVisible = weapon === g[0]; });
      (limbs.gunParts[g[0]] || []).forEach(function (m) { m.isVisible = false; m.setEnabled(false); });
      limbs.gunParts[g[0]] = ms;
    }).catch(function (e) { console.warn("gun model failed", e); });
  }, 4000 + gi * 1200); });
  let gunKick = 0, scoped = false, pumpT = 0;
  // drive slowly into a Repair & Customs garage: the repair menu opens
  let rsCool = 0;
  function repairShopTick(dt) {
    rsCool -= dt;
    if (mode !== "car" || tempCar || !W.repairShops || rsCool > 0 || inMenu) return;
    const R = W.repairShops.find(function (q) { return Math.hypot(st.x - q.bay.x, st.z - q.bay.z) < 5; });
    if (!R || Math.hypot(st.vx, st.vz) > 3) return;
    rsCool = 12; openRepairShop();
  }
  function openRepairShop() {
    const dmg = Math.round(100 - st.hp), broken = parts.filter(function (p) { return p.off; }).length, dented = originals.size > 0;
    const cost = dmg <= 0 && !broken && !dented ? 0 : Math.max(60, dmg * 8 + broken * 120);
    info("🔧 Wolf Repair & Customs",
      "<div class='row'><span><b>Car health</b><br><small>" + (100 - dmg) + "%" + (broken ? " · " + broken + " broken parts" : "") + (dented ? " · dents" : "") + "</small></span>" +
      (cost ? "<button id='rsFix'>🛠 REPAIR " + money(cost) + "</button>" : "<span>✅ Like new</span>") + "</div>" +
      "<div class='row'><span><b>🎨 Modify</b><br><small>Paint, rims, tint, suspension, upgrades</small></span><button id='rsMod'>MODIFY</button></div>" +
      "<div class='row'><span><b>🧽 Car wash</b><br><small>Shiny again</small></span><button id='rsWash'>" + money(30) + "</button></div>");
    const fix = document.getElementById("rsFix");
    if (fix) fix.onclick = function () {
      if (save.gold < cost) { toast("Not enough gold"); return; }
      save.gold -= cost; writeSave(); document.getElementById("menuinfo").style.display = "none";
      const fade = document.getElementById("fade"); fade.textContent = "🔧 Repairing..."; fade.style.opacity = 1;
      setTimeout(function () { repairCar(); fade.style.opacity = 0; toast("✅ Car repaired like new!"); }, 1300);
    };
    document.getElementById("rsMod").onclick = function () { document.getElementById("menuinfo").style.display = "none"; openModify(); };
    document.getElementById("rsWash").onclick = function () {
      if (save.gold < 30) { toast("Not enough gold"); return; }
      save.gold -= 30; writeSave(); document.getElementById("menuinfo").style.display = "none";
      const fade = document.getElementById("fade"); fade.textContent = "🧽 Washing..."; fade.style.opacity = 1;
      if (save.mod) { save.mod.dirt = 0; DIRT.t = 0; writeSave(); }
      setTimeout(function () { fade.style.opacity = 0; toast("✨ Clean and shiny!"); }, 1000);
    };
  }
  // brass shell casings fly out to the right and bounce on the ground
  const shells = [];
  let shellMesh = null;
  let shellRed = null;
  function ejectShell(red) {
    if (!limbs.gun || !weapon) return;
    if (!shellMesh) { shellMesh = BABYLON.MeshBuilder.CreateCylinder("shell", { diameter: 0.013, height: 0.04, tessellation: 8 }, scene); shellMesh.material = pbr("brass", new BABYLON.Color3(0.85, 0.62, 0.25), 0.3, 1); shellMesh.isPickable = false; shellMesh.setEnabled(false); }
    if (!shellRed) { shellRed = BABYLON.MeshBuilder.CreateCylinder("shellR", { diameter: 0.022, height: 0.065, tessellation: 10, faceColors: [new BABYLON.Color4(0.8, 0.65, 0.3, 1), new BABYLON.Color4(0.6, 0.06, 0.05, 1), new BABYLON.Color4(0.6, 0.06, 0.05, 1)] }, scene); shellRed.material = pbr("shellRm", new BABYLON.Color3(1, 1, 1), 0.45, 0.2); shellRed.isPickable = false; shellRed.setEnabled(false); }
    let s0 = shells.length > 30 ? shells.shift() : null;
    if (s0) s0.m.dispose();
    limbs.gun.computeWorldMatrix(true);
    const p = BABYLON.Vector3.TransformCoordinates(new BABYLON.Vector3(0.03, 0.07, 0.05), limbs.gun.getWorldMatrix());
    const m = (red ? shellRed : shellMesh).createInstance("sh"); m.position.copyFrom(p);
    if (Math.random() < 0.5) setTimeout(function () { try { shellTink(); } catch (e) { /* */ } }, 450 + Math.random() * 250);
    const rx = Math.cos(pl.heading), rz = -Math.sin(pl.heading);
    shells.push({ m: m, vx: rx * (1.6 + Math.random()) , vy: 2 + Math.random(), vz: rz * (1.6 + Math.random()), t: 0, spin: 10 + Math.random() * 10 });
  }
  function shellTink() { const a = audio.ctx; if (!a) return; const o = a.createOscillator(), g = a.createGain(); o.type = "sine"; o.frequency.value = 3200 + Math.random() * 1500; g.gain.setValueAtTime(0.04, a.currentTime); g.gain.exponentialRampToValueAtTime(0.0005, a.currentTime + 0.18); o.connect(g); g.connect(audio.master || a.destination); o.start(); o.stop(a.currentTime + 0.2); }
  function updateShells(dt) {
    for (let i = shells.length - 1; i >= 0; i--) {
      const s1 = shells[i]; s1.t += dt;
      if (s1.t > 6) { s1.m.dispose(); shells.splice(i, 1); continue; }
      const g = W.groundH(s1.m.position.x, s1.m.position.z, s1.m.position.y) + 0.006;
      if (s1.m.position.y > g || s1.vy > 0) {
        s1.vy -= 9.8 * dt; s1.m.position.x += s1.vx * dt; s1.m.position.y += s1.vy * dt; s1.m.position.z += s1.vz * dt;
        s1.m.rotation.x += s1.spin * dt; s1.m.rotation.z += s1.spin * 0.7 * dt;
        if (s1.m.position.y < g) { s1.m.position.y = g; s1.vy = Math.abs(s1.vy) > 1 ? -s1.vy * 0.35 : 0; s1.vx *= 0.5; s1.vz *= 0.5; s1.spin *= 0.4; if (!s1.vy) s1.m.rotation.x = Math.PI / 2; }
      }
    }
  }
  // ---------- Real 3D character (rigged, with idle / walk / run animations) ----------
  const hero = { ready: false, groups: {}, cur: null, hand: null };
  (function () {
    const oldParts = person.getChildMeshes(false).filter(function (m) { return !/^g[pshr]\d|flash/.test(m.name); });
    BABYLON.SceneLoader.ImportMeshAsync("", "models/char/", "soldier.glb", scene).then(function (res) {
      const fit = new BABYLON.TransformNode("heroFit", scene);
      fit.parent = person; fit.position.set(0, 0, 0);
      const top = res.meshes[0];
      top.parent = fit;
      person.computeWorldMatrix(true); fit.computeWorldMatrix(true);
      res.animationGroups.forEach(function (g) { g.stop(); hero.groups[g.name] = g;
        // smooth changes between idle, walk and run (no popping from one pose to the next)
        try { g.targetedAnimations.forEach(function (ta) { ta.animation.enableBlending = true; ta.animation.blendingSpeed = 0.07; }); } catch (e) { /* */ } });
      // remember the rest pose (T-pose) of every bone, used to match the boy's body to this skeleton
      hero.rest = res.transformNodes.map(function (n) { return { n: n, q: n.rotationQuaternion ? n.rotationQuaternion.clone() : BABYLON.Quaternion.FromEulerVector(n.rotation), p: n.position.clone() }; });
      if (hero.groups.Idle) hero.groups.Idle.start(true);
      const bb = top.getHierarchyBoundingVectors(true);
      const hgt = Math.max(0.1, bb.max.y - bb.min.y), k = 1.78 / hgt;
      fit.scaling.setAll(k);
      fit.position.y = -(bb.min.y - person.getAbsolutePosition().y) * k;
      // turn the model so it looks along the character's forward (+z)
      const toe = res.transformNodes.find(function (n) { return /LeftToeBase$/.test(n.name); });
      const foot = res.transformNodes.find(function (n) { return /LeftFoot$/.test(n.name); });
      if (toe && foot) {
        fit.computeWorldMatrix(true); toe.computeWorldMatrix(true); foot.computeWorldMatrix(true);
        const a = toe.getAbsolutePosition(), b = foot.getAbsolutePosition();
        const ang = Math.atan2(a.x - b.x, a.z - b.z) - person.rotation.y;
        fit.rotation.y = -ang;
      }
      hero.hand = res.transformNodes.find(function (n) { return /RightHand$/.test(n.name); }) || null;
      hero.bones = {};
      res.transformNodes.forEach(function (n) { const m = /mixamorig:(\w+)$/.exec(n.name); if (m) hero.bones[m[1]] = n; });
      if (hero.bones.Hips) { person.computeWorldMatrix(true); hero.bones.Hips.computeWorldMatrix(true); hero.hipH = hero.bones.Hips.getAbsolutePosition().y - person.getAbsolutePosition().y; }
      res.meshes.forEach(function (m) { if (m.getTotalVertices && m.getTotalVertices() > 0) { shadowCasters.push(m); m.receiveShadows = true; } });
      oldParts.forEach(function (m) { m.isVisible = false; });
      // the gun follows the hand but always points where the player looks
      limbs.gun.parent = null;
      hero.ready = true;
      hero.soldierMeshes = res.meshes;
      if (BODIES[save.look.hero]) { res.meshes.forEach(function (m) { if (m.getTotalVertices && m.getTotalVertices() > 0) m.isVisible = false; }); loadBoy(save.look.hero); }   // never show the armoured soldier while your character loads
      loadExtraAnims();
    }).catch(function (e) { console.warn("character failed", e); });
  })();
  scene.onAfterAnimationsObservable.add(function () {
    if (boy.copy) { try { boy.copy(); } catch (e) { boy.err = (boy.err || 0) + 1; if (boy.err < 4) console.warn("boy copy", e); } }   // one bad frame must not freeze the body for good
    try { applySit(); } catch (e) { console.warn("sit", e); }
    try { applyAim(); } catch (e) { console.warn("aim", e); }
  });
  // aiming pose: both arms forward, the gun sits in the right hand, the left hand holds the front
  function applyAim() {
    const req = hero.aimReq; hero.aimReq = null;
    if (!req || mode !== "foot" || !weapon) return;
    const B = (boy.on && boy.bones) ? boy.bones : hero.bones; if (!B || !B.RightArm) return;
    const h = req.h, F = new BABYLON.Vector3(Math.sin(h), 0, Math.cos(h)), U = new BABYLON.Vector3(0, 1, 0), R = new BABYLON.Vector3(Math.cos(h), 0, -Math.sin(h));
    const mix = function (a, ka, b, kb, c, kc) { return a.scale(ka).add(b.scale(kb)).add(c.scale(kc)).normalize(); };
    const up = -Math.max(-0.5, Math.min(0.5, req.p || 0)) * 0.6 - (req.low ? 0.4 : 0);
    aimBone(B.RightArm, B.RightForeArm, mix(F, 0.75, R, 0.1, U, -0.45 + up));
    aimBone(B.RightForeArm, B.RightHand, mix(F, 1, R, -0.3, U, 0.05 + up));
    const hand = (boy.on && boy.bones && boy.bones.RightHand) || hero.hand;
    if (hand && limbs.gun) {
      const hp = nodeWorld(hand);
      limbs.gun.position.set(hp.x + F.x * 0.07, hp.y - 0.03, hp.z + F.z * 0.07);
      limbs.gun.position.x -= F.x * gunKick; limbs.gun.position.z -= F.z * gunKick;
      // reload: tip the gun down and in; pump/bolt: a small pull back
      const rk = reloading > 0 && reloadT0 > 0 ? Math.sin(Math.min(1, 1 - reloading / reloadT0) * Math.PI) : 0;
      const pk = pumpT > 0 ? Math.sin((1 - pumpT / 0.45) * Math.PI) : 0;
      limbs.gun.position.y -= rk * 0.1; limbs.gun.position.x -= F.x * pk * 0.05; limbs.gun.position.z -= F.z * pk * 0.05;
      limbs.gun.rotation.set(-gunKick * 2.5 - up * 0.8 + rk * 0.7, h + rk * 0.5, rk * 0.6);
      // left hand: reach the front grip of the gun (two-bone IK, elbow down and out) like GTA, fingers wrap round it
      limbs.gun.computeWorldMatrix(true);
      const gw = limbs.gun.getWorldMatrix(), gp = WEAPONS[weapon].grip || [0, -0.03, 0.22];
      const T = BABYLON.Vector3.TransformCoordinates(new BABYLON.Vector3(gp[0], gp[1], gp[2]), gw);
      if (rk < 0.3) twoBoneIK(B.LeftArm, B.LeftForeArm, B.LeftHand, T, U.scale(-0.8).add(R.scale(-0.5)));
      else aimBone(B.LeftArm, B.LeftForeArm, mix(F, 0.5, R, 0.4, U, -0.7));
      const axisC = BABYLON.Vector3.TransformCoordinates(new BABYLON.Vector3(0, 0.01, gp[2] * 0.6), gw);
      curlFingers("Left", T); curlFingers("Right", axisC);
    }
  }
  function twoBoneIK(A, Bn, C, T, pole) {
    if (!A || !Bn || !C) return;
    const S = nodeWorld(A), E0 = nodeWorld(Bn), H0 = nodeWorld(C);
    const a = BABYLON.Vector3.Distance(S, E0), b = BABYLON.Vector3.Distance(E0, H0);
    const ST = T.subtract(S), d = Math.max(0.05, Math.min(a + b - 0.002, ST.length())), u = ST.normalize();
    const x = (a * a - b * b + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, a * a - x * x));
    let pn = pole.subtract(u.scale(BABYLON.Vector3.Dot(pole, u))); if (pn.lengthSquared() < 1e-6) pn = new BABYLON.Vector3(0, -1, 0); pn.normalize();
    const E = S.add(u.scale(x)).add(pn.scale(hh));
    aimBone(A, Bn, E.subtract(S).normalize());
    const E1 = nodeWorld(Bn);
    aimBone(Bn, C, T.subtract(E1).normalize());
  }
  // close the fingers round a point (the gun), segment by segment
  const CURL = [0.9, 1.1, 0.7];
  function curlFingers(side, P) {
    const src = (boy.on && boy.fing) ? boy.fing : hero.bones; if (!src) return;
    ["Index", "Middle", "Ring", "Pinky"].forEach(function (f) {
      for (let k = 1; k <= 3; k++) {
        const b = src[side + "Hand" + f + k], c = src[side + "Hand" + f + (k + 1)];
        if (!b || !c) break;
        const bp = nodeWorld(b), cp = nodeWorld(c), d = cp.subtract(bp); if (d.lengthSquared() < 1e-10) break; d.normalize();
        const toP = P.subtract(bp), side2 = toP.subtract(d.scale(BABYLON.Vector3.Dot(toP, d)));
        if (side2.lengthSquared() < 1e-8) break; side2.normalize();
        const ang = CURL[k - 1], nd = d.scale(Math.cos(ang)).add(side2.scale(Math.sin(ang)));
        aimBone(b, c, nd);
      }
    });
  }
  // ---------- The boy: a second body that copies the soldier skeleton every frame ----------
  // The soldier rig (mixamo) keeps playing the walk / run / sit poses but is hidden; the boy's own
  // rig (rigify DEF bones) is turned to match it bone by bone, so every animation works for both.
  const BOY_MAP = { Hips: "DEF-spine", Spine: "DEF-spine.001", Spine1: "DEF-spine.002", Spine2: "DEF-spine.003", Neck: "DEF-spine.004", Head: "DEF-spine.006",
    LeftShoulder: "DEF-shoulder.L", LeftArm: "DEF-upper_arm.L", LeftForeArm: "DEF-forearm.L", LeftHand: "DEF-hand.L",
    RightShoulder: "DEF-shoulder.R", RightArm: "DEF-upper_arm.R", RightForeArm: "DEF-forearm.R", RightHand: "DEF-hand.R",
    LeftUpLeg: "DEF-thigh.L", LeftLeg: "DEF-shin.L", LeftFoot: "DEF-foot.L", LeftToeBase: "DEF-toe.L",
    RightUpLeg: "DEF-thigh.R", RightLeg: "DEF-shin.R", RightFoot: "DEF-foot.R", RightToeBase: "DEF-toe.R" };
  const BOY_ORDER = ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head", "LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand", "RightShoulder", "RightArm", "RightForeArm", "RightHand",
    "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase", "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase"];
  const BOY_AIM = [["LeftShoulder", "LeftArm"], ["LeftArm", "LeftForeArm"], ["LeftForeArm", "LeftHand"], ["RightShoulder", "RightArm"], ["RightArm", "RightForeArm"], ["RightForeArm", "RightHand"],
    ["LeftUpLeg", "LeftLeg"], ["LeftLeg", "LeftFoot"], ["RightUpLeg", "RightLeg"], ["RightLeg", "RightFoot"]];
  const boy = { ready: false, pairs: [], meshes: [], obs: null };
  function rotM(n) { const m = n.getWorldMatrix().clone(); m.setTranslationFromFloats(0, 0, 0); return m; }
  function quatOfM(m) {
    const a = m.m;   // normalise the three rows (row-vector matrices), then read the rotation
    const r = [0, 4, 8].map(function (o) { const l = Math.hypot(a[o], a[o + 1], a[o + 2]) || 1; return [a[o] / l, a[o + 1] / l, a[o + 2] / l]; });
    const q = new BABYLON.Matrix();
    BABYLON.Matrix.FromValuesToRef(r[0][0], r[0][1], r[0][2], 0, r[1][0], r[1][1], r[1][2], 0, r[2][0], r[2][1], r[2][2], 0, 0, 0, 0, 1, q);
    return BABYLON.Quaternion.FromRotationMatrix(q);
  }
  function setHeroBody(useBoy) {
    boy.on = !!useBoy && boy.ready;
    if (hero.soldierMeshes) hero.soldierMeshes.forEach(function (m) { if (m.getTotalVertices && m.getTotalVertices() > 0) m.isVisible = !(useBoy && boy.ready); });
    boy.meshes.forEach(function (m) { if (m.getTotalVertices && m.getTotalVertices() > 0) m.isVisible = !!useBoy; });
  }
  // player bodies the audience can choose in the Wardrobe (never walking on the roads as NPCs)
  const BODIES = {
    boy: { dir: "models/people/", file: "schoolboy.glb", h: 1.74, name: "Boy" },
    aarav: { dir: "models/people/mx/", file: "boy1.glb", h: 1.78, mx: true, name: "Aarav" },
    kabir: { dir: "models/people/mx/", file: "boy2.glb", h: 1.8, mx: true, name: "Kabir" },
    ananya: { dir: "models/people/mx/", file: "girl1.glb", h: 1.66, mx: true, name: "Ananya", girl: true }
  };
  function loadBoy(key) {
    key = BODIES[key] ? key : (BODIES[save.look.hero] ? save.look.hero : "boy");
    if ((boy.loading || boy.ready) && boy.key === key) { setHeroBody(true); return; }
    if (boy.key && boy.key !== key) {          // drop the old body first
      boy.ready = false; boy.on = false; boy.copy = null;
      try { boy.meshes.forEach(function (m) { const i = shadowCasters.indexOf(m); if (i >= 0) shadowCasters.splice(i, 1); }); if (boy.fit) boy.fit.dispose(false, true); } catch (e) { /* */ }
      boy.meshes = []; boy.bones = null;
    }
    boy.loading = true; boy.key = key;
    const BD = BODIES[key];
    BABYLON.SceneLoader.ImportMeshAsync("", BD.dir, BD.file, scene).then(function (res) {
      if (boy.key !== key) { res.meshes[0].dispose(false, true); return; }
      res.animationGroups.forEach(function (g) { g.stop(); g.dispose(); });
      const fit = new BABYLON.TransformNode("boyFit", scene);
      fit.parent = person; boy.fit = fit;
      const top = res.meshes[0]; top.parent = fit;
      person.computeWorldMatrix(true); fit.computeWorldMatrix(true);
      const bb = top.getHierarchyBoundingVectors(true);
      const hgt = Math.max(0.1, bb.max.y - bb.min.y), k = BD.h / hgt;
      fit.scaling.setAll(k);
      fit.position.y = -(bb.min.y - person.getAbsolutePosition().y) * k;
      const byName = {};
      res.transformNodes.forEach(function (n) { byName[BD.mx ? n.name.replace(/^mixamorig\d*:/, "") : n.name.replace(/_\d+$/, "")] = n; });
      if (BD.mx) res.meshes.forEach(function (m) { const mt = m.material; if (mt && mt.getClassName && mt.getClassName() === "PBRMaterial") { mt.metallic = 0; if (mt.roughness === undefined || mt.roughness < 0.45) mt.roughness = 0.7; } });
      const MAP = BD.mx ? null : BOY_MAP, nm = function (k2) { return MAP ? MAP[k2] : k2; };
      // face the same way as the soldier: compare the toe direction
      const st0 = byName[nm("LeftToeBase")], ft0 = byName[nm("LeftFoot")];
      if (st0 && ft0) {
        fit.computeWorldMatrix(true); st0.computeWorldMatrix(true); ft0.computeWorldMatrix(true);
        const a = st0.getAbsolutePosition(), b = ft0.getAbsolutePosition();
        fit.rotation.y = -(Math.atan2(a.x - b.x, a.z - b.z) - person.rotation.y);
      }
      const src = hero.bones || {};
      const nodes = {};
      BOY_ORDER.forEach(function (k2) { if (src[k2] && byName[nm(k2)]) nodes[k2] = byName[nm(k2)]; });
      if (!nodes.Hips || !nodes.LeftUpLeg || !nodes.LeftArm) { console.warn("body rig not found", key); boy.loading = false; return; }
      // soldier in its rest (T) pose for the calibration
      Object.keys(hero.groups).forEach(function (g) { hero.groups[g].stop(); });
      const saved = (hero.rest || []).map(function (r) { return { n: r.n, q: r.n.rotationQuaternion ? r.n.rotationQuaternion.clone() : null, p: r.n.position.clone() }; });
      const savedPerson = { p: person.position.clone(), r: person.rotation.clone() };
      (hero.rest || []).forEach(function (r) { if (r.n.rotationQuaternion) r.n.rotationQuaternion.copyFrom(r.q); else r.n.rotationQuaternion = r.q.clone(); r.n.position.copyFrom(r.p); });
      const wq = function (n) { const c = []; let q = n; while (q) { c.unshift(q); q = q.parent; } c.forEach(function (x) { x.computeWorldMatrix(true); }); return n.absoluteRotationQuaternion.clone(); };
      // bend the boy's limbs into the same pose as the soldier
      BOY_AIM.forEach(function (pq) {
        const a = src[pq[0]], b = src[pq[1]]; if (!a || !b || !nodes[pq[0]] || !nodes[pq[1]]) return;
        wq(a); wq(b);
        aimBone(nodes[pq[0]], nodes[pq[1]], b.getAbsolutePosition().subtract(a.getAbsolutePosition()).normalize());
      });
      boy.pairs = [];
      BOY_ORDER.forEach(function (k2) {
        const t = nodes[k2]; if (!t) return;
        wq(src[k2]); wq(t);
        if (!t.rotationQuaternion) t.rotationQuaternion = BABYLON.Quaternion.FromEulerVector(t.rotation);
        // matrices, not quaternions: the glTF roots are mirrored (scale z = -1) and that must cancel out
        const off = rotM(t).multiply(rotM(src[k2]).invert());
        boy.pairs.push({ s: src[k2], t: t, off: off, hips: k2 === "Hips" });
      });
      saved.forEach(function (r) { if (r.q) r.n.rotationQuaternion.copyFrom(r.q); r.n.position.copyFrom(r.p); });
      person.position.copyFrom(savedPerson.p); person.rotation.copyFrom(savedPerson.r);
      boy.meshes = res.meshes;
      boy.bones = {}; Object.keys(nodes).forEach(function (k2) { nodes[k2]._wcOwn = true; boy.bones[k2] = nodes[k2]; });
      boy.fing = null;
      if (BD.mx) { boy.fing = {}; Object.keys(byName).forEach(function (k2) { if (/^(Left|Right)Hand(Index|Middle|Ring|Pinky)\d$/.test(k2)) boy.fing[k2] = byName[k2]; }); }
      res.meshes.forEach(function (m) { if (m.getTotalVertices && m.getTotalVertices() > 0) { shadowCasters.push(m); m.receiveShadows = true; if (shadowGen) shadowGen.addShadowCaster(m, false); } });
      const tmpM = new BABYLON.Matrix();
      boy.copy = function () {
        if (!boy.ready || !boy.meshes.length || !boy.meshes[1] || !boy.on) return;
        person.computeWorldMatrix(true);
        for (let i = 0; i < boy.pairs.length; i++) {
          const p = boy.pairs[i];
          wq(p.s);
          const par = p.t.parent; par.computeWorldMatrix(true);
          const lt = p.off.multiply(rotM(p.s)).multiply(rotM(par).invert());
          p.t.rotationQuaternion.copyFrom(quatOfM(lt));
          if (p.hips) {
            par.getWorldMatrix().invertToRef(tmpM);
            p.t.position.copyFrom(BABYLON.Vector3.TransformCoordinates(p.s.getAbsolutePosition(), tmpM));
          }
          p.t.computeWorldMatrix(true);
        }
      };
      boy.obs = true;
      boy.ready = true; boy.on = true;
      if (hero.groups.Idle) { hero.cur = null; heroAnim("Idle", 1); }
      boy.loading = false;
      setHeroBody(!!BODIES[save.look.hero]);
    }).catch(function (e) { boy.loading = false; console.warn("body failed", e); });
  }
  // extra Mixamo moves (jump, punch, driving, getting in and out) put onto the player skeleton;
  // only bone turns are used so every body size works
  function loadExtraAnims() {
    ["Jump", "Punch", "Drive", "CarIn", "CarOut"].forEach(function (nm) {
      BABYLON.SceneLoader.LoadAssetContainerAsync("models/anims/", nm + ".glb", scene).then(function (c) {
        const src = c.animationGroups[0]; if (!src || !hero.bones) return;
        const g = new BABYLON.AnimationGroup(nm, scene);
        src.targetedAnimations.forEach(function (ta) {
          if (ta.animation.targetProperty !== "rotationQuaternion") return;
          const b = hero.bones[String(ta.target.name).replace(/^mixamorig\d*:/, "")]; if (!b) return;
          ta.animation.enableBlending = true; ta.animation.blendingSpeed = 0.1;
          g.addTargetedAnimation(ta.animation, b);
        });
        g.normalize(src.from, src.to);
        hero.groups[nm] = g;
      }).catch(function (e) { console.warn("anim " + nm, e); });
    });
  }
  const ONCE = { Jump: 1, Punch: 1, CarIn: 1, CarOut: 1 };
  function heroAnim(name, ratio) {
    if (!hero.ready || !hero.groups[name]) return;
    const g = hero.groups[name];
    if (hero.cur === name && !g.isPlaying && !ONCE[name]) hero.cur = null;   // something stopped it: start it again (otherwise the body freezes with its arms straight out)
    if (!g._wcBlend) { g._wcBlend = 1; try { g.enableBlending = true; g.blendingSpeed = ONCE[name] ? 0.15 : 0.08; } catch (e) { /* */ } }
    if (hero.cur !== name) { Object.keys(hero.groups).forEach(function (k) { if (k !== name) hero.groups[k].stop(); }); g.start(!ONCE[name], ratio || 1); hero.cur = name; }
    else g.speedRatio = ratio || 1;
  }
  // ---------- Wardrobe (character look) ----------
  save.look = save.look || { hero: "aarav", girl: false, shirt: "#14474f", jeans: "#1f294d", hair: "#100c0a", skin: "#b8856a" };
  if (!save.look.heroV) { save.look.heroV = 1; if (!save.look.hero || save.look.hero === "soldier") save.look.hero = "aarav"; }
  if (params.get("hero")) save.look.hero = params.get("hero");
  function hex(c) { return BABYLON.Color3.FromHexString(c); }
  function applyLook() {
    const L = save.look;
    limbs.mats.shirt.albedoColor = hex(L.shirt); limbs.mats.jeans.albedoColor = hex(L.jeans);
    limbs.mats.hair.albedoColor = hex(L.hair); limbs.mats.skin.albedoColor = hex(L.skin);
    limbs.longHair.setEnabled(!!L.girl);
    person.scaling.set(L.girl ? 0.92 : 1, L.girl ? 0.96 : 1, L.girl ? 0.92 : 1);
  }
  applyLook();
  function updateGunModel() {
    Object.keys(limbs.gunParts).forEach(function (k) { limbs.gunParts[k].forEach(function (m) { m.isVisible = k === weapon; }); });
  }
  updateGunModel();

  // joystick
  const joy = document.getElementById("joy"), knob = document.getElementById("knob");
  const stick = { x: 0, y: 0, id: null, cx: 0, cy: 0 };
  joy.addEventListener("pointerdown", function (e) {
    e.preventDefault(); e.stopPropagation();
    stick.id = e.pointerId; const r = joy.getBoundingClientRect(); stick.cx = r.left + r.width / 2; stick.cy = r.top + r.height / 2;
    moveStick(e);
  });
  function moveStick(e) {
    let dx = e.clientX - stick.cx, dy = e.clientY - stick.cy;
    const wrap = document.getElementById("wrap");
    if (wrap && wrap.style.transform && wrap.style.transform !== "none") { const t = dx; dx = dy; dy = -t; }
    const l = Math.hypot(dx, dy), max = 56, ko = knobOff();
    if (l > max) { dx = dx / l * max; dy = dy / l * max; }
    stick.x = dx / max; stick.y = -dy / max;
    knob.style.left = (ko + dx) + "px"; knob.style.top = (ko + dy) + "px";
  }
  window.addEventListener("pointermove", function (e) { if (e.pointerId === stick.id) moveStick(e); });
  function knobOff() { return joy.clientWidth ? Math.max(0, (joy.clientWidth - knob.offsetWidth) / 2) : 52; }
  function stickUp(e) { if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; knob.style.left = knobOff() + "px"; knob.style.top = knobOff() + "px"; } }
  setTimeout(function () { knob.style.left = knobOff() + "px"; knob.style.top = knobOff() + "px"; }, 500);
  // RUN button (tap to switch running on or off) beside the joystick
  (function () {
    const b = document.createElement("div"); b.id = "runBtn"; b.className = "btn"; b.innerHTML = "<span style='font-size:24px;line-height:1'>🏃</span><b>RUN</b>";
    document.body.appendChild(b);
    b.addEventListener("pointerdown", function (e) { e.preventDefault(); input.run = !input.run; b.classList.toggle("on", input.run); });
  })();
  window.addEventListener("pointerup", stickUp); window.addEventListener("pointercancel", stickUp);

  let firing = false;
  (function () { const f = document.getElementById("fire"), w = document.getElementById("wpn"), j = document.getElementById("jump");
    if (f) f.innerHTML = "<span style='font-size:40px;line-height:1'>👊</span>"; if (w) w.innerHTML = "<span style='font-size:26px;line-height:1'>🔫</span><b>GUN</b>"; if (j) j.innerHTML = "<span style='font-size:24px;line-height:1'>🤸</span><b>JUMP</b>"; })();
  hold2("fire", function (v) { firing = v; });
  document.getElementById("jump").addEventListener("pointerdown", function (e) { e.preventDefault(); if (!pl.air && mode === "foot") { pl.vy = 5.2; pl.air = true; } });
  document.getElementById("wpn").addEventListener("pointerdown", function (e) { e.preventDefault(); openWheel(); });
  document.getElementById("reloadBtn").addEventListener("pointerdown", function (e) { e.preventDefault(); e.stopPropagation(); startReload(); });
  window.addEventListener("keydown", function (e) { if (e.key === "r" || e.key === "R") startReload(); });
  function openWheel() {
    const wh = document.getElementById("wheel");
    wh.innerHTML = "";
    const list = [null].concat(ownedGuns());
    const cx = wh.clientWidth / 2 || window.innerWidth / 2, cy = wh.clientHeight / 2 || window.innerHeight / 2;
    const R = 130;
    list.forEach(function (k, i) {
      const a = -Math.PI / 2 + i / list.length * Math.PI * 2;
      const b = document.createElement("div");
      b.className = "wb" + (k === weapon ? " sel" : "");
      b.innerHTML = (k ? "🔫<br>" + WEAPONS[k].name + "<br><small>" + (save.guns[k] + (k === weapon ? clip : 0)) + "</small>" : "✊<br>Unarmed");
      b.style.left = "calc(50% + " + Math.round(Math.cos(a) * R) + "px)"; b.style.top = "calc(50% + " + Math.round(Math.sin(a) * R) + "px)";
      b.addEventListener("click", function (e) { e.stopPropagation(); if (weapon) save.guns[weapon] += clip; clip = 0; equip(k); wh.style.display = "none"; });
      wh.appendChild(b);
    });
    if (list.length === 1) { const t = document.createElement("div"); t.className = "wb"; t.style.left = "50%"; t.style.top = "50%"; t.style.width = "220px"; t.style.marginLeft = "-110px"; t.style.borderRadius = "14px"; t.innerHTML = "No gun<br><small>Buy one at the Gun Shop (red circle)</small>"; wh.appendChild(t); }
    wh.onclick = function () { wh.style.display = "none"; };
    wh.style.display = "block";
  }
  function hold2(id, fn) {
    const el = document.getElementById(id);
    el.addEventListener("pointerdown", function (e) { e.preventDefault(); fn(true); el.classList.add("on"); });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) { el.addEventListener(ev, function () { fn(false); el.classList.remove("on"); }); });
  }

  const actBtn = document.getElementById("actbtn");
  const actBtn2 = document.getElementById("actbtn2");
  actBtn.addEventListener("click", function () { if (mode === "foot" && !seq && /^STEAL/.test(actBtn.textContent) && stealCand) { startSteal(stealCand); return; } if (mode === "foot" && !seq && /^DRIVE (R-Five|M-Four)/.test(actBtn.textContent) && nearSpare()) { takeSpare(); return; } if (jail) { if (save.gold < jail.bail) { toast("Not enough gold for bail. Wait it out."); return; } save.gold -= jail.bail; writeSave(); releaseJail(); return; } if (inPolice()) { policeGo(false); return; } if (inInt() && /^BANK/.test(actBtn.textContent)) { openBank(); return; } if (inInt() && /^BUY/.test(actBtn.textContent)) { openShop(); return; } if (inInt() && !nearBed()) { intGo(null); return; } if (mode === "car" || mode === "ride") startExit(); else if (nearBed()) { sleepNow(); } else if (hotelWhere()) { const t = actBtn.textContent; if (/LIFT|लिफ़्ट/.test(t)) openLift(); else hotelGo("street"); } else if (inMall()) { mallLeave(); } else if (inCabin()) { if (nearCabinDoor()) cabinLeave(); else cabinSit(); } else startEnter("driver"); });
  actBtn2.addEventListener("click", function () {
    if (mode === "car") { if (Math.hypot(st.vx, st.vz) > 3) { toast("Stop the car first"); return; } const nw = pl.seat === "pass" ? "driver" : "pass"; pl.seat = nw; setMode("car"); toast(nw === "pass" ? "Passenger seat: driving is off" : "Driver seat: you can drive"); return; }
    if (mode !== "foot" || seq) return;
    if (Math.hypot(pl.x - st.x, pl.z - st.z) < 5) { startEnter("pass"); return; }
    const t = nearTraffic(); if (t) { seq = { kind: "rideIn", car: t, t: 0 }; return; }
    const mt = nearMetro(); if (mt) { metroBoard(mt); return; }
    const nb = nearBorrow(); if (nb) { if (!airOwned(nb.key)) { buyAircraft(nb); return; } takeVehicle(nb); return; }
    if (nearMallDoor()) { mallEnter(); return; }
    if (!hotelWhere() && nearHotelDoor()) { hotelFrom = { x: pl.x, z: pl.z }; curB = null; hotelGo("lobby"); return; }
    if (nearBank()) { if (inInt() === INTS.bank) { openBank(); return; } intFrom = { x: pl.x, z: pl.z }; intGo("bank"); return; }
    const cg = nearCasinoGame(); if (cg) { openCasinoGame(cg); return; }
    const lf = nearLift(); if (lf) { openLift(lf); return; }
    if (nearPoliceDoor() && !inPolice()) { polFrom = { x: pl.x, z: pl.z }; policeGo(true); return; }
    if (!hotelWhere()) { const tw = nearTowerDoor(); if (tw) { hotelFrom = { x: pl.x, z: pl.z }; curB = tw; useTowerRoof(tw); hotelGo("lobby"); return; } }
    if (!hotelWhere() && !inInt()) { const c = nearBuildingDoor(); if (c) { intFrom = { x: pl.x, z: pl.z }; intGo(intKindFor(c)); return; } }
    const np = nearPlane(); if (np) cabinBoard(np);
  });
  // engine start button: every time you get in behind the wheel, press START to fire the engine up
  var engineOn = true, startBtn = null;
  // ignition: the driver reaches for the key / start button, the starter cranks, the dash wakes up, then the engine catches
  let ign = null, ignReach = 0;
  function starterSound(len) {
    if (!audio) return;
    try {
      const ctx = audio.ctx, t0 = ctx.currentTime;
      const src = ctx.createBufferSource(); src.buffer = audio.nb; src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 420; bp.Q.value = 2.2;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t0);
      // the starter motor turns the engine over: chug-chug-chug, a little faster each turn
      let t = t0 + 0.05, per = 0.13;
      while (t < t0 + len) { g.gain.linearRampToValueAtTime(0.55, t + per * 0.25); g.gain.linearRampToValueAtTime(0.12, t + per * 0.9); t += per; per = Math.max(0.08, per * 0.94); }
      g.gain.linearRampToValueAtTime(0, t + 0.05);
      const wh = ctx.createOscillator(); wh.type = "sawtooth"; wh.frequency.setValueAtTime(95, t0); wh.frequency.linearRampToValueAtTime(150, t0 + len);
      const wg = ctx.createGain(); wg.gain.setValueAtTime(0.05, t0); wg.gain.linearRampToValueAtTime(0, t0 + len + 0.05);
      src.connect(bp); bp.connect(g); g.connect(audio.master || ctx.destination);
      wh.connect(wg); wg.connect(audio.master || ctx.destination);
      src.start(t0); src.stop(t0 + len + 0.1); wh.start(t0); wh.stop(t0 + len + 0.1);
      // key click first
      const c = ctx.createBufferSource(); c.buffer = audio.nb; const cf = ctx.createBiquadFilter(); cf.type = "highpass"; cf.frequency.value = 3000;
      const cg = ctx.createGain(); cg.gain.setValueAtTime(0.4, t0); cg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.04);
      c.connect(cf); cf.connect(cg); cg.connect(audio.master || ctx.destination); c.start(t0); c.stop(t0 + 0.05);
    } catch (e) { /* no sound */ }
  }
  const IGN_SWEEP = 1.0;   // seconds of dash wake-up + needle sweep before the starter turns
  function startIgnition() {
    ign = { t: 0, caught: false, crank: 0.6 + Math.random() * 0.3 };
    dashPower(true);
    setTimeout(function () { starterSound(ign ? ign.crank : 0.8); }, (0.38 + IGN_SWEEP) * 1000);
    toast(tempCar && tempCar.stolen ? "🔧 Hot-wiring..." : "🔑 Turning the key...");
  }
  function ignitionTick(dt) {
    if (!ign) { ignReach = Math.max(0, ignReach - dt * 3); return; }
    ign.t += dt; const T = ign.t, catchT = 0.38 + IGN_SWEEP + ign.crank;
    ignReach = T < 0.35 ? T / 0.35 : T < catchT + 0.15 ? 1 : Math.max(0, 1 - (T - catchT - 0.15) / 0.35);
    // dash self-test: the needles sweep all the way up and come back down, like a real car when you switch on
    if (T > 0.38 && T < 0.38 + IGN_SWEEP) { const u = (T - 0.38) / IGN_SWEEP; gaugeSweep(u < 0.5 ? Math.sin(u * Math.PI) : Math.sin(u * Math.PI)); }
    else if (T >= 0.38 + IGN_SWEEP && !ign.caught) { gaugeSweep(-1); st.rpm = 0.12 + 0.08 * Math.abs(Math.sin(T * 24)); }   // needle twitches while cranking
    if (!ign.caught && T > catchT) {
      ign.caught = true; engineOn = true; camShake = Math.max(camShake, 0.3);
      try { exhaustPop(0.7); setTimeout(function () { exhaustPop(0.4); }, 90); } catch (er) { /* */ }
      st.revRpm = 1;                                                                                     // the revs flare right up as it fires, then drop to idle
      toast("🔥 Engine started");
    }
    if (T > catchT + 0.6) ign = null;
  }
  // dashboard power: dark and off until you switch on; then it lights up
  function dashPower(on) { const d = document.getElementById("dash"); if (d) { d.classList.toggle("off", !on); d.classList.toggle("lit", !!on); } }
  let sweepV = -1;
  function gaugeSweep(v) { sweepV = v; const g = document.getElementById("gauge"); if (v >= 0 && g) { g.style.setProperty("--sp", (v * 270) + "deg"); const rb = document.getElementById("rpmbar"); if (rb) rb.style.width = (v * 100) + "%"; const se = document.getElementById("speed"); if (se) se.textContent = Math.round(v * 240); } }
  // the key appears in the driver's hand while he reaches for the ignition
  let keyMesh = null;
  function keyTick() {
    const want = ign && ignReach > 0.3 && hero.ready && hero.bones && hero.bones.RightHand && mode === "car" && !(tempCar && tempCar.kind);
    if (!want) { if (keyMesh) keyMesh.setEnabled(false); return; }
    if (!keyMesh) {
      keyMesh = new BABYLON.TransformNode("carKey", scene);
      const km = new BABYLON.PBRMaterial("keyM", scene); km.albedoColor = new BABYLON.Color3(0.08, 0.08, 0.09); km.metallic = 0.3; km.roughness = 0.4;
      const bm = new BABYLON.PBRMaterial("keyB", scene); bm.albedoColor = new BABYLON.Color3(0.8, 0.8, 0.82); bm.metallic = 1; bm.roughness = 0.25;
      const fob = BABYLON.MeshBuilder.CreateBox("keyFob", { width: 0.035, height: 0.015, depth: 0.06 }, scene); fob.material = km; fob.parent = keyMesh;
      const bl = BABYLON.MeshBuilder.CreateBox("keyBlade", { width: 0.01, height: 0.004, depth: 0.05 }, scene); bl.material = bm; bl.parent = keyMesh; bl.position.z = 0.05;
      const btn = BABYLON.MeshBuilder.CreateCylinder("keyBtn", { diameter: 0.012, height: 0.004 }, scene); btn.material = bm; btn.parent = keyMesh; btn.position.set(0, 0.009, -0.01);
      keyMesh.getChildMeshes().forEach(function (m) { m.isPickable = false; });
    }
    keyMesh.setEnabled(true);
    const hb = hero.bones.RightHand; hb.computeWorldMatrix(true);
    const p = hb.getAbsolutePosition(), h = st.heading;
    keyMesh.position.set(p.x + Math.sin(h) * 0.06, p.y - 0.02, p.z + Math.cos(h) * 0.06);
    keyMesh.rotation.set(0, h, 0);
  }
  scene.onBeforeRenderObservable.add(function () { try { keyTick(); } catch (e) { /* */ } });
  function showStart(on) {
    if (!startBtn) {
      startBtn = document.createElement("div"); startBtn.id = "startBtn";
      startBtn.style.cssText = "position:absolute;left:50%;bottom:126px;transform:translateX(-50%);width:70px;height:70px;border-radius:50%;z-index:6;display:none;align-items:center;justify-content:center;text-align:center;" +
        "background:radial-gradient(circle at 50% 40%,#e23b3b,#8e0f0f 70%);border:4px solid #c9ccd2;box-shadow:0 0 0 3px #222,0 0 18px rgba(255,60,60,.7);color:#fff;font:900 13px/1.1 sans-serif;letter-spacing:.5px;user-select:none;touch-action:manipulation";
      startBtn.innerHTML = "<span style='font-size:18px'>⏻</span><br><span style='font-size:10px'>START</span>";
      const go = function (e) { if (e) { e.preventDefault(); e.stopPropagation(); } if (engineOn || ign) return; showStart(false); startIgnition(); };
      startBtn.addEventListener("touchend", go, { passive: false }); startBtn.addEventListener("click", go);
      (document.getElementById("wrap") || document.body).appendChild(startBtn);
    }
    startBtn.style.display = on ? "flex" : "none";
    if (on && !engineOn && !ign) dashPower(false);
  }
  function setMode(m) {
    const was = mode;
    mode = m;
    try { if (m !== "car" && audio && audio.squeal) audio.squeal.g.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.03); } catch (e) { /* */ }
    try { if (m !== "car" && DR.el) { DR.el.style.display = "none"; DR.on = false; } } catch (e) { /* */ }
    try {
      if (m === "car" && was !== "car" && pl.seat !== "pass" && !tempCar && !navigator.webdriver) { engineOn = false; showStart(true); }
      else if (m !== "car" || pl.seat === "pass") { showStart(false); engineOn = true; }
    } catch (e) { /* not ready */ }
    try { if (!(m === "ride" && ride && ride.metro)) showSkip(null); } catch (e) { /* not ready */ }
    try { radioMode(m === "car" || m === "ride"); } catch (e) { /* radio not ready yet */ }
    try { if (m !== "car") planeHud(null); } catch (e) { /* not ready */ }
    const foot = m === "foot", drives = m === "car" && pl.seat !== "pass";
    document.getElementById("left").style.display = drives ? "flex" : "none";
    document.getElementById("right").style.display = drives ? "flex" : "none";
    document.getElementById("dash").style.display = m === "car" ? "block" : "none";
    joy.style.display = foot ? "block" : "none";
    if (m === "ride") document.getElementById("dash").style.display = "none";
    document.getElementById("footpad").style.display = foot ? "flex" : "none";
    document.getElementById("cross").style.display = foot && weapon ? "block" : "none";
    person.setEnabled(true);
    Object.keys(input).forEach(function (k) { input[k] = false; });
    shownMarker = undefined;
  }
  // ---------- Seats: walk to the door, door opens, sit (driver or passenger), door closes ----------
  // seat = hip position in the vehicle's own frame (x right, y up from the ground, z forward)
  function seatLocal(D, seat) {
    const big = D.L > 8, tall = D.H > 2.1;
    const side = (seat === "pass" ? 1 : -1) * (D.rhd ? -1 : 1);   // right-hand-drive models sit the driver on the right
    if (tempCar && tempCar.kind === "plane") return new BABYLON.Vector3(0, D.H * 0.36, D.L * 0.22);   // fighter cockpit: in the middle, near the nose
    if (!tempCar && isBike() && mode !== "ride") return new BABYLON.Vector3(0, D.H * 0.66, -D.L * 0.1);   // motorbike: astride, in the middle
    if (big && D.H > 2.6) {   // city bus: driver at the front, passenger in the first row
      const hw = D.W / 2 - 0.12, hl = D.L / 2 - 0.35;
      return seat === "pass" ? new BABYLON.Vector3(side * (hw - 0.28), BUS_FLOOR + 0.55, hl - 2.3) : new BABYLON.Vector3(side * (hw - 0.55), BUS_FLOOR + 0.6, hl - 1.1);
    }
    if (big) return new BABYLON.Vector3(side * D.W * 0.28, D.H * 0.42, seat === "pass" ? D.L * 0.22 : D.L * 0.38);
    return new BABYLON.Vector3(side * D.W * 0.21, D.H < 1.3 ? Math.max(0.28, D.H * 0.27) : D.H * (tall ? 0.4 : 0.36), -D.L * 0.06);
  }
  // vehicle frame: position, ground height and heading -> world point
  function carFrame() { return { x: st.x, y: st.y, z: st.z, h: st.heading }; }
  function rideFrame(t) { return { x: t.x, y: (t.m && t.m.position ? t.m.position.y : W.groundH(t.x, t.z)), z: t.z, h: t.h }; }
  function toWorld(f, v) { const c = Math.cos(f.h), s2 = Math.sin(f.h); return new BABYLON.Vector3(f.x + v.x * c + v.z * s2, f.y + v.y, f.z - v.x * s2 + v.z * c); }
  function doorLocal(D, seat) { const s0 = seatLocal(D, seat); return new BABYLON.Vector3(Math.sign(s0.x) * (D.W / 2 + 0.75), 0, s0.z); }
  // turn one bone so that it points from itself towards its child along a world direction
  const _v1 = new BABYLON.Vector3(), _v2 = new BABYLON.Vector3();
  function aimBone(b, child, dir) {
    if (!b || !child || !b.parent) return;
    b.computeWorldMatrix(true); child.computeWorldMatrix(true);
    const cur = child.getAbsolutePosition().subtract(b.getAbsolutePosition());
    if (cur.lengthSquared() < 1e-8) return;
    const inv = b.parent.getWorldMatrix().clone().invert();
    const a = BABYLON.Vector3.TransformNormal(cur, inv).normalize(), t = BABYLON.Vector3.TransformNormal(dir, inv).normalize();
    const d = Math.max(-1, Math.min(1, BABYLON.Vector3.Dot(a, t)));
    const axis = BABYLON.Vector3.Cross(a, t); if (axis.lengthSquared() < 1e-10) return; axis.normalize();
    const dq = BABYLON.Quaternion.RotationAxis(axis, Math.acos(d));
    const q0 = b.rotationQuaternion || BABYLON.Quaternion.FromEulerVector(b.rotation);
    // write into the same quaternion object: the running animations keep a reference to it
    if (b._wcOwn && b.rotationQuaternion) b.rotationQuaternion.copyFrom(dq.multiply(q0)); else b.rotationQuaternion = dq.multiply(q0);
    b.computeWorldMatrix(true);
  }
  // seated pose (driver: hands on the wheel; passenger: hands on the lap)
  // the seated pose is laid over the running idle animation right after the animations are applied
  // (the animations are never stopped for it, so walking and running always come back)
  function sitPose(h, driver) {
    if (!hero.bones) return;
    heroAnim("Idle", 1);
    hero.sitReq = { h: h, driver: driver };
  }
  function applySit() {
    const req = hero.sitReq; hero.sitReq = null;
    if (!req) return;
    // the boy's body is posed directly; the hidden soldier skeleton keeps its animations untouched
    const B = (boy.on && boy.bones) ? boy.bones : hero.bones, h = req.h, driver = req.driver;
    const F = new BABYLON.Vector3(Math.sin(h), 0, Math.cos(h)), U = new BABYLON.Vector3(0, 1, 0), R = new BABYLON.Vector3(Math.cos(h), 0, -Math.sin(h));
    const mix = function (a, ka, b, kb, c, kc) { return a.scale(ka).add(b.scale(kb)).add(c ? c.scale(kc) : BABYLON.Vector3.Zero()); };
    if (req.punch !== undefined) {
      // right arm: pulled back (k < 0), then thrown straight out at window height (k = 1)
      const k = req.punch;
      if (k < 0) { aimBone(B.RightArm, B.RightForeArm, mix(F, -0.5, U, -0.6, R, 0.5)); aimBone(B.RightForeArm, B.RightHand, mix(F, 0.9, U, 0.3, R, -0.2)); }
      else { aimBone(B.RightArm, B.RightForeArm, mix(F, 0.3 + 0.7 * k, U, -0.8 + 0.85 * k, R, 0.25 - 0.2 * k)); aimBone(B.RightForeArm, B.RightHand, mix(F, 0.6 + 0.4 * k, U, 0.5 - 0.45 * k, R, -0.25 + 0.2 * k)); }
      return;
    }
    if (req.bike) {
      // rider: leaning into the corner, chest forward over the tank, knees gripping, feet back on the pegs, hands on the bars
      const ln = req.lean || 0, cl = Math.cos(ln), sl = Math.sin(ln);
      const U2 = U.scale(cl).add(R.scale(-sl)).normalize(), R2 = R.scale(cl).add(U.scale(sl)).normalize();
      aimBone(B.Spine, B.Spine2 || B.Neck, mix(U2, 0.62, F, 0.78));
      if (B.Neck && B.Head) aimBone(B.Neck, B.Head, mix(U2, 0.9, F, 0.35));
      ["Left", "Right"].forEach(function (sd, i) {
        const out = i ? 1 : -1;
        aimBone(B[sd + "UpLeg"], B[sd + "Leg"], mix(F, 0.7, U2, -0.6, R2, out * 0.22));
        aimBone(B[sd + "Leg"], B[sd + "Foot"], mix(U2, -0.7, F, -0.62, R2, out * 0.05));
        aimBone(B[sd + "Arm"], B[sd + "ForeArm"], mix(F, 0.75, U2, -0.5, R2, out * 0.3));
        aimBone(B[sd + "ForeArm"], B[sd + "Hand"], mix(F, 0.92, U2, -0.25, R2, -out * 0.08));
      });
      return;
    }
    aimBone(B.Spine, B.Spine2 || B.Neck, mix(U, 1, F, -0.12));
    ["Left", "Right"].forEach(function (sd, i) {
      const out = i ? 1 : -1;
      aimBone(B[sd + "UpLeg"], B[sd + "Leg"], mix(F, 0.97, U, -0.05, R, out * 0.12));
      aimBone(B[sd + "Leg"], B[sd + "Foot"], mix(U, -0.85, F, 0.5));
      if (driver && i === 1 && ignReach > 0.01) {
        // reaching to the right of the steering column: key / start button
        const k = ignReach;
        aimBone(B[sd + "Arm"], B[sd + "ForeArm"], mix(F, 0.6 + 0.25 * k, U, -0.7 + 0.35 * k, R, out * (0.18 + 0.22 * k)));
        aimBone(B[sd + "ForeArm"], B[sd + "Hand"], mix(F, 0.85, U, 0.38 - 0.5 * k, R, -out * (0.35 - 0.45 * k)));
      } else if (driver) {
        aimBone(B[sd + "Arm"], B[sd + "ForeArm"], mix(F, 0.6, U, -0.7, R, out * 0.18));
        aimBone(B[sd + "ForeArm"], B[sd + "Hand"], mix(F, 0.85, U, 0.38, R, -out * 0.35));
      } else {
        aimBone(B[sd + "Arm"], B[sd + "ForeArm"], mix(F, 0.25, U, -0.95, R, out * 0.1));
        aimBone(B[sd + "ForeArm"], B[sd + "Hand"], mix(F, 0.9, U, -0.3, R, -out * 0.2));
      }
    });
  }
  // put the hero on a seat of a vehicle node (wm = its world matrix, h = heading)
  function placeOnSeat(f, D, seat, h) {
    let p = toWorld(f, seatLocal(D, seat));
    const inPlane = tempCar && tempCar.kind === "plane" && mode === "car", onBike = !tempCar && mode === "car" && isBike();
    if (inPlane || onBike) { carBody.computeWorldMatrix(true); p = BABYLON.Vector3.TransformCoordinates(seatLocal(D, seat), carBody.getWorldMatrix()); }   // follows the jet's pitch and roll / the bike's lean
    person.position.set(p.x, p.y - (hero.hipH || 0.95), p.z);
    if (inPlane) person.rotation.set(st.pitch, h, st.roll); else if (onBike) person.rotation.set(carBody.rotation.x, h, carBody.rotation.z); else person.rotation.set(0, h, 0);
    if (hero.ready) { sitPose(h, seat === "driver"); if (onBike && hero.sitReq) { hero.sitReq.bike = true; hero.sitReq.lean = carBody.rotation.z; hero.sitReq.pitch = carBody.rotation.x; } }
    if (limbs.gun) limbs.gun.setEnabled(false);
    snapHips(p);
  }
  // move the body so the hips really are on the seat point (the model's own offsets differ)
  function nodeWorld(n) { const chain = []; let q = n; while (q) { chain.unshift(q); q = q.parent; } chain.forEach(function (c) { c.computeWorldMatrix(true); }); return n.getAbsolutePosition(); }
  function snapHips(target) {
    const hb = hero.ready && hero.bones && hero.bones.Hips; if (!hb) return;
    const hp = nodeWorld(hb);
    if (!isFinite(hp.y)) return;
    const d = target.subtract(hp);
    if (d.length() > 6) return;
    person.position.addInPlace(d);
    person.computeWorldMatrix(true);
  }
  // doors: models that have door parts (door_lf / door_rf) swing them open and shut
  function doorPart(seat) { const want = seat === "pass" ? "door_rf" : "door_lf"; return parts.find(function (q) { return q.name.indexOf(want) === 0 && !q.off; }); }
  function swingDoor(seat, k) {
    const d = doorPart(seat); if (!d) return;
    if (d.openSign === undefined) {
      // find which way opens outwards: try both and keep the one that moves the door away from the car
      const test = function (sg) { d.node.rotation = d.rotE.clone(); d.node.rotationQuaternion = null; d.node.rotation.y = d.rotE.y + sg * 0.6; d.node.computeWorldMatrix(true); const c = d.node.getHierarchyBoundingVectors(true); return c.min.add(c.max).scale(0.5); };
      const inv = carBody.getWorldMatrix().clone().invert();
      const a = BABYLON.Vector3.TransformCoordinates(test(1), inv), b = BABYLON.Vector3.TransformCoordinates(test(-1), inv);
      d.openSign = (seat === "pass" ? a.x > b.x : a.x < b.x) ? 1 : -1;
    }
    d.node.rotationQuaternion = null;
    d.node.rotation.y = d.rotE.y + d.openSign * 1.05 * k;
  }
  let seq = null;                     // the walk-in / climb-out sequence that is playing
  // ---------- stealing a car: walk to the driver door, smash the window with your elbow, unlock, get in, hot-wire it ----------
  let stealCand = null;
  const glassBits = [];
  function glassShatter(p) {
    try {
      const ps = new BABYLON.ParticleSystem("glassBits", 140, scene);
      ps.particleTexture = new BABYLON.Texture("data:image/svg+xml;base64," + btoa("<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16'><polygon points='2,1 15,6 7,15' fill='white'/></svg>"), scene);
      ps.emitter = p.clone(); ps.minEmitBox = new BABYLON.Vector3(-0.3, -0.15, -0.3); ps.maxEmitBox = new BABYLON.Vector3(0.3, 0.15, 0.3);
      ps.color1 = new BABYLON.Color4(0.85, 0.95, 1, 1); ps.color2 = new BABYLON.Color4(0.6, 0.8, 0.9, 0.9); ps.colorDead = new BABYLON.Color4(0.6, 0.8, 0.9, 0);
      ps.minSize = 0.015; ps.maxSize = 0.05; ps.minLifeTime = 0.5; ps.maxLifeTime = 1.1; ps.gravity = new BABYLON.Vector3(0, -9.8, 0);
      ps.direction1 = new BABYLON.Vector3(-1.5, 1, -1.5); ps.direction2 = new BABYLON.Vector3(1.5, 2.2, 1.5); ps.minEmitPower = 1; ps.maxEmitPower = 3.2;
      ps.manualEmitCount = 120; ps.minAngularSpeed = -8; ps.maxAngularSpeed = 8; ps.start();
      setTimeout(function () { ps.dispose(); }, 2000);
    } catch (e) { /* */ }
    if (audio) try {
      crashSound(0.45);
      const ctx = audio.ctx, t0 = ctx.currentTime;
      for (let k = 0; k < 7; k++) {           // tinkling shards
        const src = ctx.createBufferSource(); src.buffer = audio.nb; const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 3500 + Math.random() * 4000; f.Q.value = 12;
        const g = ctx.createGain(); const t = t0 + 0.03 + Math.random() * 0.4; g.gain.setValueAtTime(0, t0); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        src.connect(f); f.connect(g); g.connect(audio.master || ctx.destination); src.start(t0); src.stop(t + 0.15);
      }
    } catch (e) { /* */ }
  }
  function clickSound() {
    if (!audio) return;
    try { const ctx = audio.ctx, t0 = ctx.currentTime; [0, 0.09].forEach(function (d) { const src = ctx.createBufferSource(); src.buffer = audio.nb; const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 1800; f.Q.value = 4; const g = ctx.createGain(); g.gain.setValueAtTime(0.5, t0 + d); g.gain.exponentialRampToValueAtTime(0.001, t0 + d + 0.035); src.connect(f); f.connect(g); g.connect(audio.master || ctx.destination); src.start(t0 + d); src.stop(t0 + d + 0.05); }); } catch (e) { /* */ }
  }
  function startSteal(t) {
    if (seq || !t) return;
    t.hold = 30; t.v = 0;
    seq = { kind: "steal", car: t, t: 0, phase: "walk" };
    camYaw = 0; camPitch = 0;
  }
  function stealRun(S, dt) {
    const t = S.car, D = rideDims(t), f = rideFrame(t);
    t.v = 0; t.hold = 30;
    const door = toWorld(f, doorLocal(D, "driver"));
    if (S.phase === "walk") {
      const dx = door.x - pl.x, dz = door.z - pl.z, d = Math.hypot(dx, dz);
      if (d > 0.3 && S.t < 6) { const sp = Math.min(3.4, d * 3); pl.x += dx / d * sp * dt; pl.z += dz / d * sp * dt; pl.heading = turnTo(pl.heading, Math.atan2(dx, dz), dt * 10); pl.y = W.groundH(pl.x, pl.z, pl.y); person.position.set(pl.x, pl.y, pl.z); person.rotation.set(0, pl.heading, 0); heroAnim("Walk", 1); return; }
      S.phase = "smash"; S.t = 0;
    }
    const face = t.h + (Math.sign(seatLocal(D, "driver").x) < 0 ? Math.PI / 2 : -Math.PI / 2);
    if (S.phase === "smash") {
      pl.heading = turnTo(pl.heading, face, dt * 12); person.rotation.set(0, pl.heading, 0); heroAnim("Idle", 1);
      // wind up, then drive the elbow / fist through the side window
      const k = S.t < 0.3 ? -0.4 * (S.t / 0.3) : S.t < 0.42 ? -0.4 + 1.4 * ((S.t - 0.3) / 0.12) : Math.max(0, 1 - (S.t - 0.42) / 0.4);
      if (hero.ready) hero.sitReq = { h: pl.heading, punch: k };
      if (!S.hit && S.t > 0.42) {
        S.hit = true; camShake = Math.max(camShake, 0.35);
        const win = toWorld(f, new BABYLON.Vector3(seatLocal(D, "driver").x * 1.9, D.H * 0.72, seatLocal(D, "driver").z + 0.2));
        glassShatter(win); toast("💥 Window smashed");
      }
      if (S.t > 0.95) { S.phase = "unlock"; S.t = 0; clickSound(); toast("🔓 Unlocked"); }
      return;
    }
    if (S.phase === "unlock") {
      if (S.t < 0.5) { if (hero.ready) hero.sitReq = { h: pl.heading, punch: 0.55 * Math.sin(S.t / 0.5 * Math.PI) }; return; }
      seq = null; stealTake(t);
    }
  }
  function stealTake(t) {
    const key = t.visKey, L = LIB[key]; if (!L) return;
    const x = t.x, z = t.z, h = t.h;
    // the traffic car is gone from the street (it comes back somewhere else later); you now have it
    try { placeTraffic(t, -300 + Math.random() * 600); t.hold = 0; } catch (e) { /* */ }
    if (tempSpot && tempSpot.o) tempSpot.o.node.setEnabled(true);
    tempSpot = null;
    tempCar = { id: "s_" + key, name: key, file: L.f, len: L.len || 5, cur: "gold", price: 0, paint: null, desc: "", kind: "car", flip: !!L.flip, speed: 1.05, accel: 1.05, grip: 1.05, stolen: true };
    const tc = tempCar; tc.loading = true;
    loadCar(tc.file, tc.len).then(function () {
      tc.loading = false; if (tempCar !== tc) return;
      applyCar(true); respawn({ x: x, z: z, heading: h + (L.flip ? Math.PI : 0) });
      pl.seat = "driver"; enterCar(true);
      engineOn = false; showStart(true);
      try { addWanted(t.patrol ? 2 : 1, "car theft"); } catch (e) { /* */ }
      toast("🔧 Press START to hot-wire it");
    });
  }
  function startEnter(seat) {
    if (seq || Math.hypot(pl.x - st.x, pl.z - st.z) > 5) return;
    carBody.computeWorldMatrix(true);
    seq = { kind: "in", seat: seat, t: 0, phase: "walk" };
    camYaw = 0; camPitch = 0;
  }
  function startExit() {
    if (seq) return;
    if (mode === "ride" && ride && ride.metro) { metroExit(); return; }
    if (mode === "ride" && ride && ride.cabin) { cabinStand(); return; }
    if (mode === "ride") { seq = { kind: "outRide", t: 0, phase: "open" }; return; }
    if (Math.hypot(st.vx, st.vz) > 4) { toast("Stop the car first"); return; }
    seq = { kind: "out", seat: pl.seat || "driver", t: 0, phase: "open" };
  }
  function runSeq(dt) {
    const S = seq; S.t += dt; S.age = (S.age || 0) + dt;
    // never get stuck half way: after 8 s finish the move at once
    if (S.age > 8) {
      seq = null;
      if (S.kind === "in") { pl.seat = S.seat; enterCar(true); }
      else if (S.kind === "out") { exitCar(); }
      else if (S.kind === "rideIn") { ride = S.car; pl.seat = "pass"; setMode("ride"); }
      else if (S.kind === "steal") { stealTake(S.car); }
      else { ride = null; setMode("foot"); }
      return;
    }
    actBtn.style.display = "none"; actBtn2.style.display = "none";
    if (S.kind === "steal") { stealRun(S, dt); return; }
    if (S.kind === "in") {
      const wm = carFrame(), D = carDims;
      const door = toWorld(wm, doorLocal(D, S.seat));
      if (S.phase === "walk") {
        const dx = door.x - pl.x, dz = door.z - pl.z, d = Math.hypot(dx, dz);
        if (d > 0.25 && S.t < 6) {
          const sp = Math.min(3.2, d * 3);
          pl.x += dx / d * sp * dt; pl.z += dz / d * sp * dt; pl.heading = turnTo(pl.heading, Math.atan2(dx, dz), dt * 10);
          pl.y = W.groundH(pl.x, pl.z, pl.y); person.position.set(pl.x, pl.y, pl.z); person.rotation.set(0, pl.heading, 0);
          heroAnim("Walk", 1);
          return;
        }
        S.phase = "open"; S.t = 0;
      }
      if (S.phase === "open") {
        pl.heading = turnTo(pl.heading, st.heading + (S.seat === "pass" ? -Math.PI / 2 : Math.PI / 2), dt * 10); person.rotation.set(0, pl.heading, 0);
        heroAnim("Idle", 1); swingDoor(S.seat, Math.min(1, S.t / 0.45));
        if (S.t > 0.5) { S.phase = "sit"; S.t = 0; }
        return;
      }
      if (S.phase === "sit") {
        const k = Math.min(1, S.t / 0.7);
        const s0 = toWorld(wm, seatLocal(D, S.seat));
        const hy = pl.y + (hero.hipH || 0.95);
        person.position.set(door.x + (s0.x - door.x) * k, (pl.y + (s0.y - (hero.hipH || 0.95) - pl.y) * k), door.z + (s0.z - door.z) * k);
        person.rotation.set(0, st.heading, 0);
        if (hero.ready && k > 0.25) { sitPose(st.heading, S.seat === "driver"); snapHips(new BABYLON.Vector3(door.x + (s0.x - door.x) * k, hy + (s0.y - hy) * k, door.z + (s0.z - door.z) * k)); }
        if (S.t > 0.75) { S.phase = "close"; S.t = 0; }
        return;
      }
      if (S.phase === "close") {
        placeOnSeat(wm, D, S.seat, st.heading); swingDoor(S.seat, 1 - Math.min(1, S.t / 0.4));
        if (S.t > 0.45) { seq = null; pl.seat = S.seat; enterCar(true); }
        return;
      }
    } else if (S.kind === "out") {
      const wm = carFrame(), D = carDims;
      const door = toWorld(wm, doorLocal(D, S.seat));
      if (S.phase === "open") { placeOnSeat(wm, D, S.seat, st.heading); swingDoor(S.seat, Math.min(1, S.t / 0.4)); if (S.t > 0.45) { S.phase = "step"; S.t = 0; } return; }
      if (S.phase === "step") {
        const k = Math.min(1, S.t / 0.6), s0 = toWorld(wm, seatLocal(D, S.seat)), gy = W.groundH(door.x, door.z);
        person.position.set(s0.x + (door.x - s0.x) * k, s0.y - (hero.hipH || 0.95) + (gy - (s0.y - (hero.hipH || 0.95))) * k, s0.z + (door.z - s0.z) * k);
        if (k > 0.6) heroAnim("Idle", 1);
        if (S.t > 0.65) { S.phase = "close"; S.t = 0; pl.x = door.x; pl.z = door.z; pl.y = gy; exitCar(true); }
        return;
      }
      if (S.phase === "close") { swingDoor(S.seat, 1 - Math.min(1, S.t / 0.4)); if (S.t > 0.45) seq = null; return; }
    } else if (S.kind === "rideIn") {
      const t = S.car, D = rideDims(t);
      const door = toWorld(rideFrame(t), doorLocal(D, "pass"));
      const dx = door.x - pl.x, dz = door.z - pl.z, d = Math.hypot(dx, dz);
      t.v = 0; t.hold = 1;
      if (d > 0.3 && S.t < 5) { const sp = Math.min(3.2, d * 3); pl.x += dx / d * sp * dt; pl.z += dz / d * sp * dt; pl.heading = turnTo(pl.heading, Math.atan2(dx, dz), dt * 10); pl.y = W.groundH(pl.x, pl.z, pl.y); person.position.set(pl.x, pl.y, pl.z); person.rotation.set(0, pl.heading, 0); heroAnim("Walk", 1); return; }
      seq = null; ride = t; t.hold = 1.2; setMode("ride"); pl.seat = "pass";
    } else if (S.kind === "outRide") {
      const t = ride; if (!t) { seq = null; setMode("foot"); return; }
      const door = toWorld(rideFrame(t), doorLocal(rideDims(t), "pass"));
      t.v = 0; t.hold = 1;
      if (S.t > 0.4) { pl.x = door.x; pl.z = door.z; pl.y = W.groundH(door.x, door.z); pl.heading = t.h; footYaw = t.h; ride = null; seq = null; setMode("foot"); heroAnim("Idle", 1); }
    }
  }
  // riding in a taxi, bus or any car of the traffic as a passenger (the driver keeps driving)
  let ride = null;
  function rideDims(t) { if (t.metro) return { W: 2.9, H: 3.5, L: 18.5 }; const L = (t.vis && LIB[t.visKey] && LIB[t.visKey].len) || 5; return { W: L > 8 ? 2.5 : 1.9, H: L > 8 ? 3.1 : 1.5, L: L }; }
  function nearTraffic() {
    let best = null, bd = 6;
    traffic.forEach(function (t) { if (!t.m || t.hp <= 0) return; const d = Math.hypot(t.x - pl.x, t.z - pl.z); if (d < bd && Math.abs(t.v || 0) < 4) { bd = d; best = t; } });
    return best;
  }
  function exitCar() {
    if (tempCar && tempCar.kind === "boat") {
      const ep = boatExitPoint(); if (!ep) { toast("🚤 Sail back to Wolf Marina to get off"); return; }
      if (Math.abs(flight.spd) > 3) { toast("Slow down first"); return; }
      pl.x = ep.x; pl.z = ep.z; pl.y = W.MARINA2.deck; pl.heading = st.heading; pl.vy = 0; pl.seat = null; flight.spd = 0; st.vx = st.vz = 0; camYaw = 0; footYaw = st.heading; planeHud(null); if (flight.wake) flight.wake.emitRate = 0; setMode("foot"); return;
    }
    if (Math.hypot(st.vx, st.vz) > 4) { toast("Stop the car first"); return; }
    if (!arguments[0]) {
      const lx = Math.cos(st.heading), lz = -Math.sin(st.heading);
      pl.x = st.x - lx * 1.9; pl.z = st.z - lz * 1.9;
      pl.y = W.groundH(pl.x, pl.z);
    }
    pl.heading = st.heading; pl.vy = 0; pl.seat = null;
    st.vx = st.vz = 0;
    camYaw = 0;
    footYaw = st.heading;
    setMode("foot");
  }
  function enterCar(seated) {
    if (!seated && Math.hypot(pl.x - st.x, pl.z - st.z) > 4.5) return;
    if (!seated) pl.seat = "driver";
    camYaw = 0; camPitch = 0;
    setMode("car");
  }
  let footYaw = 0;
  const near2 = [];
  function updatePlayer(dt) {
    if (inMenu) { actBtn.style.display = "none"; actBtn2.style.display = "none"; return; }
    if (seq) { runSeq(dt); return; }
    if (mode === "ride") {
      if (!ride || ride.hp <= 0) { ride = null; setMode("foot"); return; }
      if (ride.cabin) {
        person.position.set(ride.seat.x, ride.seat.y - (hero.hipH || 0.95), ride.seat.z); person.rotation.set(0, 0, 0);
        if (hero.ready) { sitPose(0, false); snapHips(ride.seat); }
        actBtn.style.display = "block"; actBtn.textContent = "STAND 🚶"; actBtn2.style.display = "none";
        return;
      }
      if (ride.metro) {
        const c = ride.m; ride.x = c.position.x; ride.z = c.position.z; ride.h = c.rotation.y;
        const f = { x: ride.x, y: c.position.y, z: ride.z, h: ride.h };
        const sp = toWorld(f, METRO_SEAT);
        person.position.set(sp.x, sp.y - (hero.hipH || 0.95), sp.z); person.rotation.set(0, ride.h + Math.PI / 2, 0);
        if (hero.ready) { sitPose(ride.h + Math.PI / 2, false); snapHips(sp); }
        pl.x = ride.x; pl.z = ride.z; pl.y = c.position.y - 2.15;
        const stopped = ride.metro.wait > 0 && ride.metro.at >= 0;
        actBtn.style.display = stopped ? "block" : "none"; actBtn.textContent = "GET OUT 🚶";
        if (skipFn !== metroSkip) showSkip(metroSkip);
        actBtn2.style.display = "none";
        return;
      }
      placeOnSeat(rideFrame(ride), rideDims(ride), "pass", ride.h);
      pl.x = ride.x; pl.z = ride.z;
      actBtn.style.display = Math.abs(ride.v || 0) < 4 ? "block" : "none"; actBtn.textContent = "GET OUT 🚶";
      actBtn2.style.display = "none";
      return;
    }
    if (mode !== "foot") {
      placeOnSeat(carFrame(), carDims, pl.seat || "driver", st.heading);
      if (pl.seat === "pass") { input.gas = input.brake = input.rev = input.left = input.right = input.hand = false; input.axisOn = false; input.axis = 0; }
      const slow = Math.hypot(st.vx, st.vz) < 4;
      actBtn.style.display = hero.ready && !mission && slow ? "block" : "none";
      actBtn.textContent = "EXIT 🚶";
      actBtn2.style.display = hero.ready && !mission && slow ? "block" : "none";
      actBtn2.textContent = pl.seat === "pass" ? "DRIVER SEAT 🚗" : "PASSENGER SEAT 💺";
      if (hero.ready) limbs.gun.setEnabled(false);
      return;
    }
    // movement relative to the camera
    const yaw = footYaw + camYaw;
    const downNow = pl.down > 0;
    const mx = downNow ? 0 : stick.x, mz = downNow ? 0 : stick.y;
    const amt = Math.min(1, Math.hypot(mx, mz));
    const run = amt > 0.85 || (input.run && amt > 0.1);
    const speed = amt < 0.1 ? 0 : (run ? 6.2 * Math.max(amt, 0.85) : 1.9 + 1.0 * amt);
    let vx = 0, vz = 0;
    if (speed > 0) {
      const a = yaw + Math.atan2(mx, mz);
      vx = Math.sin(a) * speed; vz = Math.cos(a) * speed;
      if (!firing) pl.heading = turnTo(pl.heading, a, dt * (run ? 6 : 8));
    }
    if (firing && weapon) pl.heading = turnTo(pl.heading, yaw, dt * 20);
    // body has weight: speeds up and slows down smoothly (GTA style), knock-backs push the body
    pl.mvx = (pl.mvx || 0) + (vx - (pl.mvx || 0)) * Math.min(1, dt * (speed > 0 ? 7 : 10));
    pl.mvz = (pl.mvz || 0) + (vz - (pl.mvz || 0)) * Math.min(1, dt * (speed > 0 ? 7 : 10));
    pl.kx = (pl.kx || 0) * Math.exp(-dt * (pl.air ? 0.3 : 3)); pl.kz = (pl.kz || 0) * Math.exp(-dt * (pl.air ? 0.3 : 3));
    vx = pl.mvx; vz = pl.mvz;
    pl.x += (vx + pl.kx) * dt; pl.z += (vz + pl.kz) * dt;
    // hit by a moving car: thrown back and falls (ragdoll style)
    if (!downNow) {
      const hitBy = function (c) {
        if (!c || Math.abs(c.v || 0) < 4) return false;
        const fx = Math.sin(c.h), fz = Math.cos(c.h), dx = pl.x - c.x, dz = pl.z - c.z;
        const al = dx * fx + dz * fz, sd = Math.abs(dx * fz - dz * fx);
        if (al < 0 || al > 3.2 || sd > 1.3) return false;
        const v = Math.abs(c.v);
        pl.kx = fx * v * 0.8; pl.kz = fz * v * 0.8; pl.vy = 2 + v * 0.12; pl.air = true;
        pl.down = 2.2; pl.fallDir = -1; camShake = Math.max(camShake, 0.5); crashSound(0.4);
        return true;
      };
      for (let i = 0; i < traffic.length && !pl.down; i++) hitBy(traffic[i]);
      for (let i = 0; i < cops.length && !pl.down; i++) hitBy(cops[i]);
    }
    // collisions (circle 0.35 m)
    W.nearColliders(pl.x, pl.z, near2);
    for (let k = 0; k < near2.length; k++) {
      const c = near2[k];
      if (c.broken) continue;
      if ((c.top !== undefined && pl.y > c.top) || (c.bot !== undefined && pl.y < c.bot)) continue;
      let nx, nz, pen;
      if (c.hw !== undefined) {
        const qx = Math.max(c.x - c.hw, Math.min(c.x + c.hw, pl.x)), qz = Math.max(c.z - c.hd, Math.min(c.z + c.hd, pl.z));
        const dx = pl.x - qx, dz = pl.z - qz, d = Math.hypot(dx, dz);
        if (d >= 0.35) continue;
        if (d < 1e-4) { nx = Math.sign(pl.x - c.x) || 1; nz = 0; pen = 0.35 + c.hw - Math.abs(pl.x - c.x); } else { nx = dx / d; nz = dz / d; pen = 0.35 - d; }
      } else {
        const dx = pl.x - c.x, dz = pl.z - c.z, d = Math.hypot(dx, dz), rr = 0.35 + c.r;
        if (d >= rr || d < 1e-4) continue;
        nx = dx / d; nz = dz / d; pen = rr - d;
      }
      pl.x += nx * pen; pl.z += nz * pen;
    }
    // car is solid too
    const cdx = pl.x - st.x, cdz = pl.z - st.z;
    const cf = Math.sin(st.heading), cc = Math.cos(st.heading);
    const along = cdx * cf + cdz * cc, side = cdx * cc - cdz * cf;
    if (Math.abs(along) < 2.5 && Math.abs(side) < 1.2) {
      const push = 1.2 - Math.abs(side);
      pl.x += cc * push * Math.sign(side || 1); pl.z -= cf * push * Math.sign(side || 1);
    }
    // gravity / ground
    const g = W.groundH(pl.x, pl.z, pl.y);
    if (pl.air) {
      pl.vy -= 14 * dt; pl.y += pl.vy * dt;
      if (pl.y <= g) {
        // a hard landing knocks the hero down; he rolls and gets up
        if (pl.vy < -11 && !(pl.down > 0)) { pl.down = 1.6; pl.fallDir = 1; camShake = Math.max(camShake, 0.4); }
        pl.y = g; pl.air = false; pl.vy = 0;
      }
    }
    else { if (g < pl.y - 0.5) { pl.air = true; } else pl.y = g; }
    if (g < W.WATER - 0.9) { toast("The water is too deep!"); pl.x -= vx * dt * 3; pl.z -= vz * dt * 3; }
    person.position.set(pl.x, pl.y, pl.z);
    person.rotation.y = pl.heading;
    // falling over and getting up
    let tilt = 0;
    if (pl.down > 0) {
      pl.down -= dt;
      const t = pl.down;                                   // counts down: fall fast, lie, then stand up
      tilt = (pl.fallDir || 1) * (Math.PI / 2) * (t > 0.6 ? Math.min(1, (2.4 - t) * 4) : Math.max(0, t / 0.6));
    } else if (pl.air) tilt = Math.max(-0.35, Math.min(0.35, -pl.vy * 0.03));
    else if (speed > 4) tilt = 0.07 + Math.max(0, (speed - (pl.lastSp || 0)) / Math.max(dt, 0.001)) * 0.004;   // running: lean forward, more when speeding up
    pl.lastSp = speed;
    person.rotation.x += (tilt - person.rotation.x) * Math.min(1, dt * 12);
    // lean into turns while running (like a real body), straighten up when slow
    let dh = pl.heading - (pl.lastH === undefined ? pl.heading : pl.lastH); dh = Math.atan2(Math.sin(dh), Math.cos(dh)); pl.lastH = pl.heading;
    const lean = !(pl.down > 0) && !pl.air && speed > 2.5 ? Math.max(-0.2, Math.min(0.2, -dh / Math.max(dt, 0.001) * speed * 0.012)) : 0;
    person.rotation.z += (lean - person.rotation.z) * Math.min(1, dt * 6);
    // walk animation
    pl.speed = speed;
    const ph0 = pl.phase;
    pl.phase += dt * (speed > 0 ? 2.2 + speed * 1.3 : 0);
    if (speed > 0.5 && !pl.air && Math.floor(ph0 / Math.PI) !== Math.floor(pl.phase / Math.PI)) footstep(speed);
    const sw = speed > 0 ? Math.sin(pl.phase) * Math.min(0.8, 0.25 + speed * 0.1) : 0;
    limbs.legL.rotation.x = sw; limbs.legR.rotation.x = -sw;
    limbs.armL.rotation.x = -sw * 0.8;
    if (weapon) { limbs.armR.rotation.x = -Math.PI / 2 + 0.05; limbs.armL.rotation.x = firing ? -1.2 : -sw * 0.8; }
    else limbs.armR.rotation.x = sw * 0.8;
    if (pl.air) { limbs.legL.rotation.x = -0.5; limbs.legR.rotation.x = 0.3; }
    if (hero.ready) {
      if (punchT > 0 && hero.groups.Punch) heroAnim("Punch", 1.6);
      else if (pl.air && hero.groups.Jump && !weapon) heroAnim("Jump", 1.3);
      else { const aSp = Math.hypot(pl.mvx || 0, pl.mvz || 0);   // the real body speed, so the feet match the ground (no sliding / snapping)
        heroAnim(pl.air ? "Idle" : aSp > 3.6 ? "Run" : aSp > 0.35 ? "Walk" : "Idle", aSp > 3.6 ? Math.max(0.85, Math.min(1.25, aSp / 5.6)) : aSp > 0.35 ? Math.max(0.6, Math.min(1.15, aSp / 1.9)) : 1); }
      const g2 = limbs.gun;
      if (weapon) {
        const hp = hero.hand ? hero.hand.getAbsolutePosition() : new BABYLON.Vector3(pl.x + Math.cos(pl.heading) * 0.3, pl.y + 1.3, pl.z - Math.sin(pl.heading) * 0.3);
        // when standing and aiming, hold the gun at chest height in front of the body
        const aim = speed < 0.3 || firing || reloading > 0;
        if (aim) g2.position.set(pl.x + Math.sin(pl.heading) * 0.45 + Math.cos(pl.heading) * 0.18, pl.y + 1.38, pl.z + Math.cos(pl.heading) * 0.45 - Math.sin(pl.heading) * 0.18);
        else g2.position.copyFrom(hp);
        hero.aimReq = hero.bones && !(pl.down > 0) ? { h: pl.heading, p: aim ? camPitch : 0, low: !aim } : null;      // both hands on the gun (raised to aim, lowered while walking or running, like GTA)
        g2.rotation.set(-gunKick * 2.5, pl.heading, 0);
        g2.position.x -= Math.sin(pl.heading) * gunKick; g2.position.z -= Math.cos(pl.heading) * gunKick;
        gunKick = Math.max(0, gunKick - dt * 0.6);
        g2.setEnabled(true);
      } else g2.setEnabled(false);
    }
    // enter buttons: drive your car, sit as passenger, or ride in a taxi / bus / traffic car
    const dCar = Math.hypot(pl.x - st.x, pl.z - st.z);
    actBtn.style.display = dCar < 5 ? "block" : "none";
    actBtn.textContent = "DRIVE 🚗";
    if (dCar >= 5 && nearSpare()) { actBtn.style.display = "block"; actBtn.textContent = "DRIVE " + (spare.id === "rs5w" ? "R-Five" : "M-Four") + " 🚗"; }
    const nt = dCar < 5 ? null : nearTraffic();
    const nm = dCar < 5 || nt ? null : nearMetro();
    actBtn2.style.display = dCar < 5 || nt || nm ? "block" : "none";
    actBtn2.textContent = dCar < 5 ? "PASSENGER 💺" : nt ? "RIDE 🚕" : "METRO 🚇";
    stealCand = nt && !nt.bus && nt.vis && LIB[nt.visKey] && (LIB[nt.visKey].len || 5) < 7 ? nt : null;
    if (stealCand) { actBtn.style.display = "block"; actBtn.textContent = "STEAL 🔓"; }
    const hw2 = hotelWhere(), bed = jail ? null : nearBed();
    if (hw2 === "lobby" || hw2 === "rooms") hotelClamp(hw2);
    if (hw2 === "roof" && curB) { const RF = roofOf(); pl.x = Math.max(RF.x0 + 0.8, Math.min(RF.x1 - 0.8, pl.x)); pl.z = Math.max(RF.z0 + 0.8, Math.min(RF.z1 - 0.8, pl.z)); person.position.x = pl.x; person.position.z = pl.z; }   // the parapet keeps you on the roof
    if (jail) {
      actBtn.style.display = "block"; actBtn.textContent = "BAIL 🪙" + jail.bail; actBtn2.style.display = "none";
    } else if (inInt()) {
      const I = inInt(); intClamp(I);
      const atDoor = pl.z < I.z - I.d / 2 + 2.2 && pl.x < I.x - I.w / 2 + 4;
      const bd = nearBed(), teller = I === INTS.bank && pl.z > I.z + I.d / 2 - 5.4, gunc = I === INTS.gunstore && pl.z > I.z + I.d / 2 - 3.8;
      actBtn.style.display = atDoor || bd || teller || gunc ? "block" : "none"; actBtn.textContent = gunc && !atDoor ? "BUY 🔫" : teller && !atDoor ? "BANK 🏦" : bd && !atDoor ? "SLEEP 😴" : "EXIT 🚪"; actBtn2.style.display = "none";
    } else if (inPolice()) {
      policeClamp();
      const atDoor = pl.z < POL.z - POL.d / 2 + 3.5 && Math.abs(pl.x - POL.x) < 4;
      actBtn.style.display = atDoor ? "block" : "none"; actBtn.textContent = "EXIT 🚪"; actBtn2.style.display = "none";
    } else if (hw2) {
      const C = hw2 === "lobby" ? HLOB : HROOM;
      const atLift = hw2 === "roof" ? Math.hypot(pl.x - roofOf().lift.x, pl.z - roofOf().lift.z) < 4 : hw2 === "lobby" ? pl.z > C.z + C.d / 2 - 4 && Math.abs(pl.x - C.x) < 6 : pl.x < C.x - C.w / 2 + 4;
      const atDoor = hw2 === "lobby" && pl.z < C.z - C.d / 2 + 3.5 && Math.abs(pl.x - C.x) < 5;
      actBtn.style.display = atLift || atDoor || bed ? "block" : "none";
      actBtn.textContent = bed ? "SLEEP 😴" : atLift ? "LIFT 🛗" : "EXIT 🚪";
      actBtn2.style.display = "none";
    } else if (bed) {
      actBtn.style.display = "block"; actBtn.textContent = "SLEEP 😴"; actBtn2.style.display = "none";
    } else if (inMall()) {
      mallClamp();
      const atDoor = pl.z < MALLIN.z - MALLIN.d / 2 + 4 && Math.abs(pl.x - MALLIN.x) < 5;
      actBtn.style.display = atDoor ? "block" : "none"; actBtn.textContent = "EXIT 🚪"; actBtn2.style.display = "none";
    } else if (inCabin()) {
      cabinClamp();
      actBtn.style.display = "block"; actBtn.textContent = nearCabinDoor() ? "EXIT ✈" : "SIT 💺";
      actBtn2.style.display = "none";
    } else if (dCar >= 5 && !nt && !nm) {
      const nb = nearBorrow();
      const nmall = nb ? false : nearMallDoor();
      const np = nb || nmall ? null : nearPlane();
      if (nmall) { actBtn2.style.display = "block"; actBtn2.textContent = "MALL 🛍"; }
      else if (!nb && !np && nearHotelDoor()) { actBtn2.style.display = "block"; actBtn2.textContent = "HOTEL 🏨"; }
      else if (!nb && !np && nearBank()) { actBtn2.style.display = "block"; actBtn2.textContent = "BANK 🏦"; }
      else if (!nb && !np && nearLift()) { actBtn2.style.display = "block"; actBtn2.textContent = "LIFT 🛗"; }
      else if (!nb && !np && nearCasinoGame()) { const cg = nearCasinoGame(); actBtn2.style.display = "block"; actBtn2.textContent = cg.kind === "slots" ? "PLAY 🎰" : cg.kind === "roulette" ? "ROULETTE 🎡" : "CARDS 🃏"; }
      else if (!nb && !np && nearPoliceDoor()) { actBtn2.style.display = "block"; actBtn2.textContent = "POLICE 👮"; }
      else if (!nb && !np && !hw2 && nearTowerDoor()) { actBtn2.style.display = "block"; actBtn2.textContent = "ENTER 🏢"; }
      else if (!nb && !np && !hw2 && nearBuildingDoor()) { actBtn2.style.display = "block"; actBtn2.textContent = "ENTER 🚪"; }
      if (nb && !airOwned(nb.key)) { actBtn2.style.display = "block"; actBtn2.textContent = AIR_SALE[nb.key].boat ? "BUY BOAT 💰" : "BUY JET 💰"; }
      else if (nb && BORROW_KIND[nb.key] === "boat") { actBtn2.style.display = "block"; actBtn2.textContent = "BOAT 🚤"; }
      else if (nb) { actBtn2.style.display = "block"; actBtn2.textContent = BORROW_KIND[nb.key] === "heli" ? "FLY 🚁" : BORROW_KIND[nb.key] === "plane" ? "PILOT ✈️" : BORROW_KIND[nb.key] === "tank" ? "TANK 🪖" : "TRUCK 🚚"; }
      else if (np) { actBtn2.style.display = "block"; actBtn2.textContent = "BOARD ✈"; }
    }
    // leave a borrowed vehicle far behind and it goes back to its place; your own car comes back
    if (tempCar && dCar > 70) returnVehicle();
    // shooting
    if (reloading > 0) { reloading -= dt; if (reloading <= 0) finishReload(); }
    if (firing && weapon && inSafe && clock >= nextShot) { toast("No shooting in the safe zone 🛡"); nextShot = clock + 1.5; }
    if (firing && weapon && !inSafe && clock >= nextShot && reloading <= 0) shoot();
    // no gun: the FIRE button throws a punch
    if (punchT > 0) { punchT -= dt; if (!punchHit && punchT < 0.42) { punchHit = true; doPunchHit(); } }
    if (firing && !weapon && mode === "foot" && punchT <= 0 && !pl.air) { punchT = 0.75; punchHit = false; whoosh(); }
    document.getElementById("cross").style.display = weapon ? "block" : "none";
    const fireEl = document.getElementById("fire"), rlEl = document.getElementById("reloadBtn");
    const fLab = weapon ? "FIRE" : "👊 PUNCH"; if (fireEl.textContent !== fLab) fireEl.textContent = fLab;
    if (rlEl) rlEl.style.display = weapon && clip < WEAPONS[weapon].mag && save.guns[weapon] > 0 && reloading <= 0 ? "block" : "none";
    const ammoEl = document.getElementById("ammo");
    ammoEl.style.display = weapon ? "block" : "none";
    if (weapon) ammoEl.textContent = WEAPONS[weapon].name + "  " + clip + " / " + save.guns[weapon] + (reloading > 0 ? "  (reload...)" : "");
  }
  function turnTo(a, b, k) {
    let d = ((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    return a + d * Math.min(1, k);
  }
  let punchT = 0, punchHit = false;
  function whoosh() { try { const a = audio.ctx; if (!a) return; const n = a.createBufferSource(), b = a.createBuffer(1, a.sampleRate * 0.18, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(i / d.length * Math.PI); n.buffer = b; const f = a.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 900; const gn = a.createGain(); gn.gain.value = 0.25; n.connect(f); f.connect(gn); gn.connect(audio.master || a.destination); n.start(); } catch (e) { /* */ } }
  function doPunchHit() {
    const F = new BABYLON.Vector3(Math.sin(pl.heading), 0, Math.cos(pl.heading));
    const o = new BABYLON.Vector3(pl.x, pl.y + 1.4, pl.z).subtract(F.scale(1.1));
    const p = rayHit(o, F, 2.9, 34);
    if (BABYLON.Vector3.Distance(p, o) < 2.85) { camShake = Math.max(camShake, 0.18); try { clickSound(); } catch (e) { /* */ } sparks.emitter = p; sparks.manualEmitCount = 4; }
  }
  // reload: the gun dips, the empty magazine drops to the ground, a new one clicks in
  let reloadT0 = 0, magMesh = null;
  const mags = [];
  function startReload() {
    if (!weapon || reloading > 0) return;
    const w = WEAPONS[weapon];
    if (clip >= w.mag || save.guns[weapon] <= 0) return;
    reloading = w.reload; reloadT0 = w.reload;
    reloadSound(weapon);
    if (weapon !== "shotgun" && weapon !== "marksman") dropMag();
  }
  function dropMag() {
    if (!limbs.gun) return;
    if (!magMesh) { magMesh = BABYLON.MeshBuilder.CreateBox("magDrop", { width: 0.028, height: 0.11, depth: 0.05 }, scene); magMesh.material = pbr("magM", new BABYLON.Color3(0.06, 0.06, 0.065), 0.5, 0.6); magMesh.isPickable = false; magMesh.setEnabled(false); }
    if (mags.length > 6) mags.shift().m.dispose();
    limbs.gun.computeWorldMatrix(true);
    const m = magMesh.createInstance("mg"); m.position.copyFrom(BABYLON.Vector3.TransformCoordinates(new BABYLON.Vector3(0, -0.06, 0.06), limbs.gun.getWorldMatrix()));
    m.rotation.y = pl.heading;
    mags.push({ m: m, vy: -0.5, t: 0 });
  }
  function updateMags(dt) {
    for (let i = mags.length - 1; i >= 0; i--) {
      const q = mags[i]; q.t += dt;
      if (q.t > 20) { q.m.dispose(); mags.splice(i, 1); continue; }
      const g = W.groundH(q.m.position.x, q.m.position.z, q.m.position.y) + 0.014;
      if (q.m.position.y > g) { q.vy -= 9.8 * dt; q.m.position.y = Math.max(g, q.m.position.y + q.vy * dt); if (q.m.position.y <= g) { q.m.rotation.z = Math.PI / 2; try { clickSound(); } catch (e) { /* */ } } }
    }
  }
  function reloadSound(k) {
    try { const a = audio.ctx; if (!a) return; const w = WEAPONS[k];
      const tick = function (at, f, v) { const o = a.createOscillator(), g = a.createGain(); o.type = "square"; o.frequency.value = f; g.gain.setValueAtTime(v, a.currentTime + at); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + at + 0.05); o.connect(g); g.connect(audio.master || a.destination); o.start(a.currentTime + at); o.stop(a.currentTime + at + 0.06); };
      if (k === "shotgun") { const n = Math.min(4, w.mag - clip); for (let i = 0; i < n; i++) tick(0.3 + i * (w.reload - 0.6) / n, 1400, 0.08); tick(w.reload - 0.2, 600, 0.12); tick(w.reload - 0.1, 450, 0.12); }
      else { tick(0.15, 900, 0.1); tick(w.reload * 0.55, 1200, 0.1); tick(w.reload * 0.85, 700, 0.14); tick(w.reload * 0.92, 500, 0.12); }
    } catch (e) { /* */ }
  }
  function finishReload() {
    const w = WEAPONS[weapon]; if (!w) { reloading = 0; return; }
    const take = Math.min(w.mag - clip, save.guns[weapon]);
    save.guns[weapon] -= take; clip += take; writeSave();
  }
  // tracer + impact effect
  const tracerMat = pbr("tracer", new BABYLON.Color3(1, 0.9, 0.5), 0.5); tracerMat.emissiveColor = new BABYLON.Color3(1, 0.85, 0.4);
  const tracers = [];
  const sparks = new BABYLON.ParticleSystem("sparks", 200, scene);
  sparks.particleTexture = sTex; sparks.emitter = new BABYLON.Vector3(0, -100, 0);
  sparks.color1 = new BABYLON.Color4(1, 0.8, 0.4, 1); sparks.color2 = new BABYLON.Color4(0.6, 0.55, 0.5, 0.8); sparks.colorDead = new BABYLON.Color4(0.3, 0.3, 0.3, 0);
  sparks.minSize = 0.05; sparks.maxSize = 0.25; sparks.minLifeTime = 0.15; sparks.maxLifeTime = 0.5;
  sparks.direction1 = new BABYLON.Vector3(-2, 2, -2); sparks.direction2 = new BABYLON.Vector3(2, 4, 2); sparks.gravity = new BABYLON.Vector3(0, -9, 0);
  sparks.minEmitPower = 1; sparks.maxEmitPower = 3; sparks.emitRate = 0; sparks.start();
  function shoot() {
    const w = WEAPONS[weapon];
    if (clip <= 0) {
      if (save.guns[weapon] > 0) startReload(); else toast("Out of ammo! Go to the Gun Shop");
      nextShot = clock + 0.4;
      return;
    }
    clip--;
    nextShot = clock + w.rate;
    gunSound(weapon);
    scarePeds(pl.x, pl.z);

    limbs.flash.isVisible = true; limbs.flash.getChildMeshes().forEach(function (m) { m.isVisible = true; });
    setTimeout(function () { limbs.flash.isVisible = false; limbs.flash.getChildMeshes().forEach(function (m) { m.isVisible = false; }); }, 50);
    if (weapon !== "shotgun" && weapon !== "marksman" && weapon !== "sniper") ejectShell();
    camShake = Math.max(camShake, weapon === "shotgun" || weapon === "sniper" || weapon === "marksman" ? 0.35 : 0.12);
    // recoil: the aim climbs a little and the gun kicks back (like BGMI / Free Fire)
    camPitch = Math.max(-0.35, camPitch - (w.kick || 0.02) * (0.7 + Math.random() * 0.6));
    camYaw += (Math.random() - 0.5) * (w.kick || 0.02) * 0.6;
    gunKick = Math.min(0.12, gunKick + (w.kick || 0.02) * 1.2);
    limbs.flash.scaling.setAll(weapon === "sniper" || weapon === "shotgun" ? 1.8 : 1);
    limbs.flash.rotation.z = Math.random() * 3;
    const o = camera.position.clone();
    const fwd = camera.getDirection(new BABYLON.Vector3(0, 0, 1));
    for (let p = 0; p < w.pellets; p++) {
      const d = new BABYLON.Vector3(fwd.x + (Math.random() - 0.5) * w.spread * 2, fwd.y + (Math.random() - 0.5) * w.spread * 2, fwd.z + (Math.random() - 0.5) * w.spread * 2).normalize();
      const hitP = rayHit(o, d, w.range, w.dmg * (1 + 0.15 * ((save.gunLv || {})[weapon] || 0)));
      // tracer from the gun to the hit point
      limbs.flash.computeWorldMatrix(true);
      const from = limbs.flash.getAbsolutePosition().clone();
      const len = BABYLON.Vector3.Distance(from, hitP);
      if (len > 0.5) {
        const tr = BABYLON.MeshBuilder.CreateBox("tr", { width: 0.03, height: 0.03, depth: len }, scene);
        tr.material = tracerMat;
        tr.position = from.add(hitP).scale(0.5);
        tr.lookAt(hitP);
        tracers.push({ m: tr, t: 0.06 });
      }
      sparks.emitter = hitP; sparks.manualEmitCount = 12;
    }
    if (clip <= 0 && save.guns[weapon] > 0) setTimeout(startReload, Math.max(120, w.rate * 1000));
    // pump / bolt guns: the empty shell flies out a moment after the shot
    if (weapon === "shotgun" || weapon === "marksman" || weapon === "sniper") { pumpT = 0.45; setTimeout(function () { ejectShell(weapon === "shotgun"); }, 330); }
  }
  // walk along the ray and test what it hits (props, lamps, trees, buildings, the car, targets, ground)
  function rayHit(o, d, range, dmg) {
    const p = new BABYLON.Vector3();
    let last = null;
    for (let t = 1.2; t < range; t += 0.5) {
      p.set(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t);
      if (p.y < W.groundH(p.x, p.z)) return p.clone();
      const cell = Math.floor(p.x / 25) * 1000 + Math.floor(p.z / 25);
      if (cell !== last) { last = cell; W.nearColliders(p.x, p.z, near2); }
      for (let k = 0; k < near2.length; k++) {
        const c = near2[k];
        if (c.broken) continue;
        if (c.hw !== undefined) {
          if (Math.abs(p.x - c.x) < c.hw && Math.abs(p.z - c.z) < c.hd && p.y < 60) return p.clone();
        } else if (Math.hypot(p.x - c.x, p.z - c.z) < c.r + 0.1) {
          const top = c.kind === "lamp" ? 8 : (c.kind === "prop" ? 1.2 : (c.kind === "tree" ? 9 : 10));
          if (p.y < top) {
            if (c.kind === "prop") knock(c, d.x * 8, d.z * 8, 8);
            if (c.kind === "lamp") breakLamp(c, d.x, d.z);
            if (c.kind === "target") hitTarget(c);
            return p.clone();
          }
        }
      }
      for (let k = 0; k < traffic.length; k++) {
        const t = traffic[k];
        if (Math.abs(p.x - t.x) < 2.4 && Math.abs(p.z - t.z) < 2.4 && p.y < 1.6) {
          const tf = Math.sin(t.h), tc = Math.cos(t.h), ex = p.x - t.x, ez = p.z - t.z;
          if (Math.abs(ex * tf + ez * tc) < 2.2 && Math.abs(ex * tc - ez * tf) < 0.95) { t.hp -= dmg; t.hit = 3; if (t.hp < 50 && t.hp + dmg >= 50) addWanted(1, "car destroyed"); return p.clone(); }
        }
      }
      for (let k = 0; k < cops.length; k++) {
        const c = cops[k];
        if (Math.abs(p.x - c.x) < 2.4 && Math.abs(p.z - c.z) < 2.4 && p.y < 1.7) {
          c.hp -= dmg; if (wanted < 3) addWanted(3 - wanted, "shot at police"); else if (c.hp <= 0 && c.hp + dmg > 0) addWanted(1, "police car destroyed");
          return p.clone();
        }
      }
      // own car
      const cdx = p.x - st.x, cdz = p.z - st.z;
      if (Math.abs(cdx) < 3 && Math.abs(cdz) < 3 && p.y < st.y + 1.6 && p.y > st.y) {
        const cf = Math.sin(st.heading), cc = Math.cos(st.heading);
        if (Math.abs(cdx * cf + cdz * cc) < 2.3 && Math.abs(cdx * cc - cdz * cf) < 0.95) { damage(dmg * 0.15); dent(p.clone(), d.scale(-1), 0.04); return p.clone(); }
      }
    }
    return p.clone();
  }
  function updateTracers(dt) {
    for (let i = tracers.length - 1; i >= 0; i--) { tracers[i].t -= dt; if (tracers[i].t <= 0) { tracers[i].m.dispose(); tracers.splice(i, 1); } }
  }

  // shooting range targets behind the gun shop
  const targetMat = new BABYLON.PBRMaterial("targetM", scene);
  targetMat.albedoTexture = (function () {
    const t = new BABYLON.DynamicTexture("tgt", { width: 128, height: 128 }, scene, false);
    const c = t.getContext();
    ["#ffffff", "#d22", "#fff", "#d22", "#fff"].forEach(function (col, i) { c.fillStyle = col; c.beginPath(); c.arc(64, 64, 60 - i * 12, 0, 6.3); c.fill(); });
    t.update(); return t;
  })();
  targetMat.roughness = 0.8;
  const targets = W.targets.map(function (tg, i) {
    const board = BABYLON.MeshBuilder.CreatePlane("target" + i, { width: 1.4, height: 1.4, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
    board.position.set(tg.x, 1.5, tg.z); board.material = targetMat;
    const post = BABYLON.MeshBuilder.CreateBox("tpost", { width: 0.1, height: 1, depth: 0.1 }, scene); post.position.set(tg.x, 0.5, tg.z); post.material = woodTgt();
    const o = { x: tg.x, z: tg.z, r: 0.7, kind: "target", board: board, down: 0 };
    W.addCollider(o);
    return o;
  });
  function woodTgt() { return woodTgt.m || (woodTgt.m = pbr("tgtWood", new BABYLON.Color3(0.4, 0.28, 0.16), 0.8)); }
  let targetScore = 0;
  function hitTarget(t) {
    if (t.down > 0) return;
    t.down = 3; t.board.rotation.x = -1.4;
    targetScore++;
    save.gold += 10; writeSave();
    toast("Target hit! +🪙10 (" + targetScore + ")");
  }
  function updateTargets(dt) { targets.forEach(function (t) { if (t.down > 0) { t.down -= dt; if (t.down <= 0) t.board.rotation.x = 0; } }); }

  // ---------- Jobs: delivery and taxi ----------
  let job = null;
  const jobEl = document.getElementById("job");
  const jobMarker = makeMarker(0, -500, 0, "job");
  const passenger = new BABYLON.TransformNode("passenger", scene);
  (function () {
    const c = pbr("pasShirt", new BABYLON.Color3(0.6, 0.15, 0.15), 0.8), s2 = pbr("pasSkin", new BABYLON.Color3(0.55, 0.4, 0.3), 0.7), j = pbr("pasJeans", new BABYLON.Color3(0.2, 0.2, 0.22), 0.8);
    const b = BABYLON.MeshBuilder.CreateBox("pb", { width: 0.45, height: 0.65, depth: 0.25 }, scene); b.position.y = 1.32; b.material = c; b.parent = passenger;
    const l = BABYLON.MeshBuilder.CreateBox("pl", { width: 0.38, height: 0.95, depth: 0.2 }, scene); l.position.y = 0.5; l.material = j; l.parent = passenger;
    const h = BABYLON.MeshBuilder.CreateSphere("ph", { diameter: 0.27 }, scene); h.position.y = 1.8; h.material = s2; h.parent = passenger;
    const a = BABYLON.MeshBuilder.CreateBox("pa", { width: 0.12, height: 0.5, depth: 0.12 }, scene); a.position.set(0.3, 1.75, 0); a.rotation.z = -0.3; a.material = c; a.parent = passenger;
  })();
  passenger.setEnabled(false);
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
  function setJobMarker(p) { jobMarker.node.position.set(p.x, W.groundH(p.x, p.z) + 0.1, p.z); }
  function startDelivery(m) {
    let d;
    do { d = pick(W.dropSpots); } while (Math.hypot(d.x - st.x, d.z - st.z) < 150);
    const dist = Math.hypot(d.x - st.x, d.z - st.z);
    job = { type: "delivery", to: d, time: Math.round(dist / 11 + 40), reward: Math.round(150 + dist * 0.6) };
    setJobMarker(d);
    toast("📦 Saamaan " + d.name + " pahunchao!");
  }
  function startTaxi() {
    let p;
    do { p = pick(W.pickupSpots); } while (Math.hypot(p.x - st.x, p.z - st.z) < 80);
    job = { type: "taxi", stage: 0, from: p, time: 90, reward: 0 };
    setJobMarker(p);
    passenger.position.set(p.x + 2, 0.15, p.z);
    toast("🚕 Pick up the passenger (yellow circle)");
  }
  function endJob(msg) {
    job = null; jobEl.style.display = "none";
    jobMarker.node.position.y = -500; passenger.setEnabled(false);
    if (msg) toast(msg);
    shownMarker = undefined;
  }
  function updateJob(dt) {
    if (!job) return;
    job.time -= dt;
    const target = job.type === "taxi" && job.stage === 0 ? job.from : job.to;
    const p = me();
    const d = Math.hypot(target.x - p.x, target.z - p.z);
    jobEl.style.display = "block";
    jobEl.textContent = (job.type === "taxi" ? (job.stage === 0 ? "🚕 Pick up passenger" : "🚕 " + job.to.name) : "📦 " + job.to.name) + " · " + Math.round(d) + " m · " + Math.max(0, Math.ceil(job.time)) + " s";
    if (job.time <= 0) { endJob("⏰ Time's up! Job failed"); return; }
    if (d < 4 && p.car && Math.abs(st.vF) < 2.5) {
      if (job.type === "taxi" && job.stage === 0) {
        passenger.setEnabled(false);
        let to; do { to = pick(W.dropSpots); } while (Math.hypot(to.x - st.x, to.z - st.z) < 200);
        const dist = Math.hypot(to.x - st.x, to.z - st.z);
        job.stage = 1; job.to = to; job.time = Math.round(dist / 10 + 45); job.reward = Math.round(100 + dist * 0.7);
        setJobMarker(to);
        toast("Passenger on board! Drive to " + to.name);
      } else {
        const bonus = Math.round(job.reward * (st.hp / 100));
        save.gold += bonus; writeSave();
        endJob((job.type === "taxi" ? "🚕 Fare paid: " : "📦 Delivered! ") + "+🪙" + bonus);
      }
    }
  }

  // ---------- Phone: call my car, book a cab ----------
  document.getElementById("phonebtn").addEventListener("click", openPhone);
  function openPhone() {
    const body = document.getElementById("phonebody");
    body.innerHTML = "";
    function row(label, sub, btnText, fn, disabled) {
      const r = document.createElement("div"); r.className = "row";
      r.innerHTML = "<span><b>" + label + "</b>" + (sub ? "<br><small>" + sub + "</small>" : "") + "</span>";
      const b = document.createElement("button"); b.textContent = btnText; if (disabled) { b.disabled = true; b.className = "gray"; }
      b.addEventListener("click", fn); r.appendChild(b); body.appendChild(r);
    }
    const hc = document.createElement("div"); hc.innerHTML = "<b>🚚 Deliver my car</b>" + (mode === "foot" ? "" : "<br><small>(get out of the car first)</small>"); body.appendChild(hc);
    [[5, 1000, "⚡ Premium · 5 second"], [30, 500, "Fast · 30 second"], [60, 100, "Normal · 1 minute"]].forEach(function (o) {
      row(o[2], "", money(o[1]), function () { orderCar(o[0], o[1]); closeP(); }, mode !== "foot" || save.gold < o[1] || !!carDelivery);
    });
    const h = document.createElement("div"); h.innerHTML = "<br><b>🚕 Book a cab</b>"; body.appendChild(h);
    W.cabSpots.forEach(function (c) {
      const dist = Math.round(Math.hypot(c.x - me().x, c.z - me().z));
      row(c.name, dist + " m", money(c.price), function () { bookCab(c); closeP(); }, save.gold < c.price);
    });
    row("🚁 Drone", "See the city from above", "FLY", function () { closeP(); startDrone(); }, !!drone);
    row("📷 Camera (in-car view)", "Also with the Camera button in the car", "CHANGE", function () { camMode = (camMode + 1) % CAM_MODES.length; closeP(); }, mode === "foot");
    row("🏦 Bank account", "Balance " + money(save.bank || 0) + " · deposit or withdraw at the Central Bank", "MAP", function () { closeP(); toast("🏦 Central Bank: east of the city, near the Army Highway"); });
    if (job) row("❌ Cancel current job", "", "CANCEL", function () { endJob("Job cancelled"); closeP(); });
    document.getElementById("phone").style.display = "block";
    function closeP() { document.getElementById("phone").style.display = "none"; }
  }
  // ---------- Central Bank: keep your gold safe (police fines only take cash), small daily interest ----------
  function nearBank() {
    const B = W.bankHQ; if (!B) return false;
    const x = B.x0 - 6, z = B.z;
    const y = mode === "foot" ? pl.y : st.y;
    return Math.hypot(me().x - x, me().z - z) < 14 && Math.abs(y - W.groundH(x, z)) < 4;
  }
  function openBank() {
    save.bank = save.bank || 0;
    const now = Date.now(), days = save.bankT ? Math.floor((now - save.bankT) / 86400000) : 0;
    if (!save.bankT) save.bankT = now;
    if (days > 0 && save.bank > 0) { const it = Math.round(save.bank * 0.02 * Math.min(days, 30)); save.bank += it; save.bankT += days * 86400000; toast("🏦 Interest paid: " + money(it)); }
    writeSave();
    const draw = function () {
      info("🏦 Wolf Central Bank", "<div class='row'><span><b>Cash</b></span><span>" + money(save.gold) + "</span></div>" +
        "<div class='row'><span><b>Bank balance</b><br><small>safe from police fines · 2% interest a day</small></span><span>" + money(save.bank) + "</span></div>" +
        "<div class='row'><span>Deposit</span><span><button data-d='1000'>1,000</button> <button data-d='10000'>10,000</button> <button data-d='all'>ALL</button></span></div>" +
        "<div class='row'><span>Withdraw</span><span><button data-w='1000'>1,000</button> <button data-w='10000'>10,000</button> <button data-w='all'>ALL</button></span></div>");
      const box = document.getElementById("minfoB");
      box.querySelectorAll("[data-d]").forEach(function (b) { b.onclick = function () { const n = b.dataset.d === "all" ? save.gold : Math.min(save.gold, +b.dataset.d); if (n <= 0) { toast("No cash to deposit"); return; } save.gold -= n; save.bank += n; writeSave(); updateMoneyUI(); draw(); }; });
      box.querySelectorAll("[data-w]").forEach(function (b) { b.onclick = function () { const n = b.dataset.w === "all" ? save.bank : Math.min(save.bank, +b.dataset.w); if (n <= 0) { toast("Nothing in the bank"); return; } save.bank -= n; save.gold += n; writeSave(); updateMoneyUI(); draw(); }; });
    };
    draw();
  }
  function callCar() {
    // car arrives on the nearest free spot next to the player
    for (let a = 0; a < 12; a++) {
      const ang = footYaw + a * 0.52;
      const x = pl.x + Math.sin(ang) * 6, z = pl.z + Math.cos(ang) * 6;
      W.nearColliders(x, z, near2);
      const blocked = near2.some(function (c) { return c.hw !== undefined ? Math.abs(x - c.x) < c.hw + 2.5 && Math.abs(z - c.z) < c.hd + 2.5 : Math.hypot(x - c.x, z - c.z) < c.r + 2.5; });
      if (blocked || W.groundH(x, z) < W.WATER) continue;
      respawn({ x: x, z: z, heading: ang + Math.PI / 2 });
      toast("🚗 Your car has arrived!");
      return;
    }
    toast("Your car can't reach here, go to an open area");
  }
  function bookCab(c) {
    if (save.gold < c.price) return;
    save.gold -= c.price; writeSave();
    const fade = document.getElementById("fade");
    fade.textContent = "🚕 Taking a cab to " + c.name + "...";
    fade.style.opacity = 1;
    setTimeout(function () {
      if (mode === "foot") {
        pl.x = c.x; pl.z = c.z; pl.y = W.groundH(c.x, c.z);
        callCar();
      } else respawn({ x: c.x, z: c.z, heading: 0 });
      lastStream = -10;
      setTimeout(function () { fade.style.opacity = 0; toast("Arrived: " + c.name); }, 900);
    }, 900);
  }

  // ---------- Controls ----------
  function hold(id, key) {
    const el = document.getElementById(id);
    const on = function (e) { e.preventDefault(); input[key] = true; el.classList.add("on"); };
    const off = function (e) { e.preventDefault(); input[key] = false; el.classList.remove("on"); };
    el.addEventListener("pointerdown", on); el.addEventListener("pointerup", off);
    el.addEventListener("pointercancel", off); el.addEventListener("pointerleave", off);
  }
  // bike WHEELIE button (hold) and SPEED LOCK (tap to lock the current speed, tap again or brake to free it)
  (function () {
    const rp = document.getElementById("right"); if (!rp || !document.createElement) return;
    const col = document.createElement("div"); col.className = "pcol"; col.id = "xcol";
    col.innerHTML = "<div class='btn mini' id='wheelieBtn' style='display:none;background:rgba(160,40,30,.6);font-size:10px;line-height:1.1'>FRONT<br>UP</div><div class='btn mini' id='cruiseBtn' style='font-size:10px;line-height:1.1;background:rgba(20,20,26,.55)'>SPEED<br>LOCK</div>";
    rp.insertBefore(col, rp.firstChild);
  })();
  function cruiseUI() { const b = document.getElementById("cruiseBtn"); if (!b) return; b.classList.toggle("on", !!input.cruise); b.style.background = input.cruise ? "rgba(30,160,80,.8)" : "rgba(20,20,26,.55)"; b.innerHTML = input.cruise ? "LOCK<br>" + Math.round((st.cruiseV || 0) * 3.6) : "SPEED<br>LOCK"; }
  if (document.getElementById("wheelieBtn")) hold("wheelieBtn", "wheelie");
  if (document.getElementById("cruiseBtn")) document.getElementById("cruiseBtn").addEventListener("pointerdown", function (e) {
    e.preventDefault(); if (mode !== "car") return;
    if (!input.cruise) { if (!engineOn || (st.vF || 0) < 3) { toast("Drive faster than 10 km/h to lock the speed"); return; } st.cruiseV = st.vF; input.cruise = true; toast("Speed locked at " + Math.round(st.vF * 3.6) + " km/h"); }
    else input.cruise = false;
    cruiseUI();
  });
  (function () { const g = document.getElementById("gas"), b = document.getElementById("brake"); if (g && g.querySelector("span")) g.querySelector("span").textContent = "GAS"; if (b) { b.classList.add("pedal"); b.classList.remove("btn", "mini"); b.innerHTML = "<span>BRAKE</span>"; } })();
  hold("gas", "gas"); hold("brake", "brake"); hold("rev", "rev"); hold("hand", "hand"); if (document.getElementById("nitro")) hold("nitro", "nitro");
  // MadOut style steering: two big arrow buttons
  if (document.getElementById("sLeft")) { hold("sLeft", "left"); hold("sRight", "right"); }
  // on-screen steering wheel (built here; shown when the steering setting is "Wheel")
  (function () {
    const left = document.getElementById("left"); if (!left || document.getElementById("wheelCtl") || !document.createElement) return;
    const d = document.createElement("div"); d.id = "wheelCtl"; d.style.display = "none";
    // race-style wheel: flat-bottom leather rim, red top marker, side grips with buttons, small hub, RPM lights
    // German sport-saloon style wheel: thick perforated leather rim with thumb rests, three brushed-metal spokes, plain hub (no badge)
    d.innerHTML = "<svg id='wheelSvg' viewBox='0 0 100 100' width='150' height='150' style='transition:none'>" +
      "<defs><radialGradient id='wlL' cx='50%' cy='28%' r='80%'><stop offset='0' stop-color='#3b3b40'/><stop offset='.45' stop-color='#161618'/><stop offset='1' stop-color='#050506'/></radialGradient>" +
      "<pattern id='wlP' width='2.2' height='2.2' patternUnits='userSpaceOnUse'><rect width='2.2' height='2.2' fill='none'/><circle cx='1.1' cy='1.1' r='.35' fill='rgba(0,0,0,.55)'/></pattern>" +
      "<linearGradient id='wlM' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#e9ecef'/><stop offset='.45' stop-color='#9aa1a8'/><stop offset='.55' stop-color='#6d737a'/><stop offset='1' stop-color='#c9ced3'/></linearGradient>" +
      "<radialGradient id='wlH' cx='45%' cy='35%' r='70%'><stop offset='0' stop-color='#2c2d31'/><stop offset='1' stop-color='#0c0c0e'/></radialGradient></defs>" +
      "<circle cx='50' cy='50' r='40' fill='none' stroke='rgba(0,0,0,.5)' stroke-width='14'/>" +
      "<circle cx='50' cy='50' r='40' fill='none' stroke='url(#wlL)' stroke-width='11.5'/>" +
      "<path d='M17 38 A36 36 0 0 1 30 20 M83 38 A36 36 0 0 0 70 20' fill='none' stroke='url(#wlP)' stroke-width='11'/>" +
      "<path d='M12.5 44 A38 38 0 0 1 14 36 M87.5 44 A38 38 0 0 0 86 36' fill='none' stroke='#202024' stroke-width='14' stroke-linecap='round'/>" +
      "<circle cx='50' cy='50' r='45.6' fill='none' stroke='rgba(255,255,255,.12)' stroke-width='.6'/><circle cx='50' cy='50' r='34.3' fill='none' stroke='rgba(255,255,255,.1)' stroke-width='.6'/>" +
      "<path d='M47.6 10.2 L52.4 10.2 L52.4 15.6 L47.6 15.6 Z' fill='#c8102e'/>" +
      "<path d='M11 50 L36 46 Q38 50 36 56 L12 57 Z' fill='url(#wlM)'/><path d='M89 50 L64 46 Q62 50 64 56 L88 57 Z' fill='url(#wlM)'/>" +
      "<path d='M14 51 L34 48.4 L34 54 L15 55 Z' fill='#111214'/><path d='M86 51 L66 48.4 L66 54 L85 55 Z' fill='#111214'/>" +
      "<path d='M42 61 L58 61 L55 88 L45 88 Z' fill='url(#wlM)'/><path d='M45.5 64 L54.5 64 L52.6 85 L47.4 85 Z' fill='#111214'/>" +
      "<circle cx='50' cy='51' r='14.5' fill='url(#wlH)' stroke='url(#wlM)' stroke-width='1.4'/><circle cx='50' cy='51' r='9.5' fill='none' stroke='rgba(255,255,255,.08)' stroke-width='.8'/>" +
      "<g style='display:none'><circle id='wLed0'/><circle id='wLed1'/><circle id='wLed2'/><circle id='wLed3'/><circle id='wLed4'/><circle id='wLed5'/><circle id='wLed6'/><circle id='wLed7'/></g>" +
      "</svg>";
    left.appendChild(d);
  })();
  // steering: "Buttons" (arrows), "Wheel" (turn the on-screen wheel) or "Tilt" (turn the phone like a wheel)
  save.steer = save.steer || "Wheel";      // a real-feeling steering wheel by default
  let tiltAxis = null;
  function applySteerMode() {
    const L = document.getElementById("sLeft"), R = document.getElementById("sRight"), Wc = document.getElementById("wheelCtl");
    const arrows = save.steer === "Buttons" || bikeUiOn;
    if (L) L.style.display = arrows ? "flex" : "none";
    if (R) R.style.display = arrows ? "flex" : "none";
    if (Wc) Wc.style.display = save.steer === "Wheel" && !bikeUiOn ? "block" : "none";
    if (save.steer !== "Tilt" && tiltAxis !== null) { tiltAxis = null; input.axisOn = false; input.axis = 0; }
  }
  window.addEventListener("deviceorientation", function (e) {
    if (save.steer !== "Tilt" || e.beta === null) return;
    const ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    let t = ang === 90 ? e.beta : (ang === 270 || ang === -90) ? -e.beta : e.gamma;
    if (Math.abs(t) < 3) t = 0; else t -= Math.sign(t) * 3;
    tiltAxis = Math.max(-1, Math.min(1, t / 28));
    if (mode === "car") { input.axis = tiltAxis; input.axisOn = true; }
  });
  setTimeout(applySteerMode, 0);
  // steering wheel: turn it with one finger (works the same when the screen is rotated)
  (function () {
    const wc = document.getElementById("wheelCtl"), svg = document.getElementById("wheelSvg");
    if (!wc || !svg) return;
    let id = null, a0 = 0, rot0 = 0, rot = 0;
    function ang(e) { const r = wc.getBoundingClientRect(); return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)); }
    wc.addEventListener("pointerdown", function (e) { e.preventDefault(); id = e.pointerId; a0 = ang(e); rot0 = rot; });
    window.addEventListener("pointermove", function (e) {
      if (e.pointerId !== id) return;
      let d = ang(e) - a0; d = Math.atan2(Math.sin(d), Math.cos(d));
      rot = Math.max(-2.2, Math.min(2.2, rot0 + d));
      input.axis = rot / 2.2; input.axisOn = true;
      svg.style.transform = "rotate(" + rot + "rad)";
    });
    function up(e) {
      if (e.pointerId !== id) return;
      id = null;
      const back = function () { rot *= 0.7; if (Math.abs(rot) < 0.02) rot = 0; input.axis = rot / 2.2; svg.style.transform = "rotate(" + rot + "rad)"; if (rot && id === null) requestAnimationFrame(back); else if (!rot) input.axisOn = false; };
      back();
    }
    window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  })();
  const KEYS = { ArrowUp: "gas", KeyW: "gas", ArrowDown: "rev", KeyS: "rev", KeyB: "brake", ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", Space: "hand", ShiftLeft: "nitro" };
  window.addEventListener("keydown", function (e) { if (KEYS[e.code]) input[KEYS[e.code]] = true; if (e.code === "KeyM") openBigMap(); });
  window.addEventListener("keyup", function (e) { if (KEYS[e.code]) input[KEYS[e.code]] = false; });
  document.getElementById("qbtn").addEventListener("click", function () { quality = QNAMES[(QNAMES.indexOf(quality) + 1) % QNAMES.length]; applyQuality(); });
  document.getElementById("cbtn").addEventListener("click", function () { camMode = (camMode + 1) % CAM_MODES.length; });
  document.getElementById("rbtn").addEventListener("click", function (e) { e.stopImmediatePropagation(); const ms = document.getElementById("m_settings"); if (ms) ms.click(); }, true);
  document.getElementById("rbtn").addEventListener("click", function () {
    repairCar();
    if (Math.hypot(st.vx, st.vz) < 2) respawn({ x: st.x, z: st.z, heading: st.heading });
    toast("Car repaired 🔧");
  });
  function respawn(p) {
    seq = null; if (ride) { ride = null; }
    st.x = p.x; st.z = p.z; st.heading = p.heading;
    st.vx = st.vz = st.vy = 0; st.air = false; st.yawV = 0; st.gear = 1;
    st.y = W.groundH(st.x, st.z);
  }

  // ---------- HUD ----------
  const speedEl = document.getElementById("speed"), infoEl = document.getElementById("info");
  const hpbar = document.getElementById("hpbar");
  let hudT = 0;
  function updateHud(dt) {
    hudT += dt;
    if (hudT < 0.2) return;
    hudT = 0;
    const kmh = Math.round(Math.hypot(st.vx, st.vz) * 3.6);
    if (sweepV < 0) {
      speedEl.textContent = kmh;
      const g = document.getElementById("gauge"); if (g) g.style.setProperty("--sp", Math.min(270, kmh / 240 * 270) + "deg");
      const rb = document.getElementById("rpmbar"); if (rb) rb.style.width = (!engineOn ? 0 : Math.round(Math.max(st.revRpm || 0, st.rpm || 0.12) * 100)) + "%";
    }
    const gr = document.getElementById("gear"); if (gr) gr.textContent = st.vF < -0.5 ? "R" : (kmh < 2 ? "N" : "D" + (st.gear || 1));
    checkLevel();
    infoEl.innerHTML = "FPS " + Math.round(engine.getFps()) + " · " + quality + (usingModel ? "" : " · " + (infoEl.dataset.car || "code car")) + (loadingNow ? " · buildings load..." : "");
    document.getElementById("gold").textContent = Math.floor(save.gold).toLocaleString();
    document.getElementById("dia").textContent = save.dia;
    hpbar.style.width = st.hp + "%";
    hpbar.style.background = st.hp > 60 ? "#3c3" : (st.hp > 25 ? "#ec3" : "#e33");
    engineSmoke.emitRate = st.hp < 60 ? (st.hp < 25 ? 60 : 25) : 0;
    fire.emitRate = st.hp <= 10 ? 80 : 0;
  }
  let toastTimer = null;
  function toast(t) {
    const el = document.getElementById("toast");
    el.textContent = t; el.style.display = "block";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.style.display = "none"; }, 2600);
  }
  function setMsg(t) {
    const el = document.getElementById("loadmsg");
    if (el) el.textContent = t;
    else if (/^Car /.test(t)) { const i = document.getElementById("info"); if (i) i.dataset.car = t; }
  }

  // ---------- Car radio: three stations of music made on the fly (no recordings, no copyright) ----------
  const STATIONS = [
    { name: "Wolf FM", bpm: 112, root: 57, scale: [0, 2, 4, 7, 9], prog: [0, 5, 3, 4], wave: "triangle", kick: [0, 8], snare: [4, 12], hat: 2 },
    { name: "Night Drive", bpm: 96, root: 52, scale: [0, 3, 5, 7, 10], prog: [0, 3, 5, 4], wave: "sawtooth", kick: [0, 6, 8], snare: [4, 12], hat: 1 },
    { name: "Desi Beats", bpm: 124, root: 55, scale: [0, 1, 4, 5, 7, 8, 11], prog: [0, 0, 3, 4], wave: "square", kick: [0, 3, 6, 10], snare: [8], hat: 2, dhol: true }
  ];
  const radio = { on: -1, ctx: null, out: null, step: 0, next: 0, timer: null, mel: 0 };
  function radioNote(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function radioStart() {
    if (!radio.ctx) {
      radio.ctx = new (window.AudioContext || window.webkitAudioContext)();
      radio.out = radio.ctx.createGain(); radio.out.gain.value = 0.22; radio.out.connect(radio.ctx.destination);
      const nb = radio.ctx.createBuffer(1, radio.ctx.sampleRate, radio.ctx.sampleRate), d = nb.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      radio.noise = nb;
    }
    if (radio.ctx.state === "suspended") radio.ctx.resume();
    radio.next = radio.ctx.currentTime + 0.1; radio.step = 0;
    if (!radio.timer) radio.timer = setInterval(radioTick, 50);
  }
  function radioStop() { if (radio.timer) { clearInterval(radio.timer); radio.timer = null; } }
  function rTone(t, f, dur, type, vol, glide) {
    const c = radio.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(radio.out); o.start(t); o.stop(t + dur + 0.02);
  }
  function rNoise(t, dur, vol, hp) {
    const c = radio.ctx, s2 = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s2.buffer = radio.noise; f.type = "highpass"; f.frequency.value = hp;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s2.connect(f); f.connect(g); g.connect(radio.out); s2.start(t, Math.random() * 0.5); s2.stop(t + dur + 0.02);
  }
  function radioTick() {
    if (radio.on < 0 || !radio.ctx) return;
    const S = STATIONS[radio.on], c = radio.ctx, sixteenth = 60 / S.bpm / 4;
    while (radio.next < c.currentTime + 0.2) {
      const t = radio.next, k = radio.step % 16, bar = Math.floor(radio.step / 16) % S.prog.length;
      const chordRoot = S.root + S.scale[S.prog[bar] % S.scale.length];
      if (S.kick.indexOf(k) >= 0) rTone(t, 120, 0.22, "sine", 0.9, 40);
      if (S.snare.indexOf(k) >= 0) rNoise(t, 0.16, 0.35, 1500);
      if (k % S.hat === 0) rNoise(t, 0.04, 0.12, 7000);
      if (S.dhol && (k === 2 || k === 7 || k === 11 || k === 14)) rTone(t, 210, 0.12, "sine", 0.5, 140);
      if (k % 4 === 0) rTone(t, radioNote(chordRoot - 12), sixteenth * 3.5, "triangle", 0.35);           // bass
      if (k === 0) [0, 2, 4].forEach(function (i) { rTone(t, radioNote(S.root + 12 + S.scale[(S.prog[bar] + i) % S.scale.length]), sixteenth * 14, S.wave, 0.05); });   // chord
      if (k % 2 === 0 && Math.random() < 0.55) {                                                     // melody
        radio.mel = Math.max(0, Math.min(S.scale.length * 2 - 1, radio.mel + (Math.floor(Math.random() * 5) - 2)));
        const n = S.root + 12 + S.scale[radio.mel % S.scale.length] + 12 * Math.floor(radio.mel / S.scale.length);
        rTone(t, radioNote(n), sixteenth * 1.8, S.wave === "square" ? "square" : "triangle", 0.07);
      }
      radio.next += sixteenth; radio.step++;
    }
  }
  const radioBtn = document.getElementById("radiobtn"), radioTag = document.getElementById("radiotag");
  if (radioBtn) radioBtn.addEventListener("click", function () {
    radio.on = radio.on + 1 >= STATIONS.length ? -1 : radio.on + 1;
    save.radio = radio.on; writeSave();
    if (radio.on >= 0) { radioStart(); radioTag.textContent = "📻 " + STATIONS[radio.on].name; radioTag.style.display = "block"; toast("Radio: " + STATIONS[radio.on].name); }
    else { radioStop(); radioTag.style.display = "none"; toast("Radio off"); }
  });
  function radioMode(inCar) {   // radio plays only inside vehicles
    if (!radioBtn) return;
    radioBtn.style.display = inCar ? "flex" : "none";
    if (!inCar) { radioTag.style.display = "none"; if (radio.ctx && radio.out) radio.out.gain.value = 0; }
    else if (radio.on >= 0) { radioTag.style.display = "block"; let so = true; try { so = soundOn; } catch (e) { /* */ } if (radio.out) radio.out.gain.value = so ? 0.22 : 0; }
  }

  // ---------- Sound (engine, skid, crash) made with WebAudio ----------
  let audio = null;
  function startAudio() {
    if (audio) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
      const o1 = ctx.createOscillator(); o1.type = "sawtooth";
      const o2 = ctx.createOscillator(); o2.type = "square";
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 600;
      const eg = ctx.createGain(); eg.gain.value = 0.08;
      // third voice an octave up: the scream of a supercar or a sports bike (silent on normal cars)
      const o3 = ctx.createOscillator(); o3.type = "sawtooth"; const g3 = ctx.createGain(); g3.gain.value = 0;
      o3.connect(g3); g3.connect(lp);
      o1.connect(lp); o2.connect(lp); lp.connect(eg); eg.connect(master);
      o1.start(); o2.start(); o3.start();
      // noise for skids and crashes
      const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const skid = ctx.createBufferSource(); skid.buffer = nb; skid.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1800; bp.Q.value = 3;
      const sg = ctx.createGain(); sg.gain.value = 0;
      skid.connect(bp); bp.connect(sg); sg.connect(master); skid.start();
      audio = { ctx: ctx, master: master, o1: o1, o2: o2, o3: o3, g3: g3, lp: lp, eg: eg, sg: sg, nb: nb };
    } catch (e) { audio = null; }
  }
  const sndPops = [];
  // the engine sound's settings for this frame (used to put the game's own sound on recorded clips)
  window.__perf = function () { let pc = 0; scene.particleSystems.forEach(function (p) { try { pc += p.getActiveCount(); } catch (e) { } }); return JSON.stringify({ fps: Math.round(engine.getFps()), mode: mode, active: scene.getActiveMeshes().length, meshes: scene.meshes.length, particles: pc, psN: scene.particleSystems.length, snow: !!snowOn, cam: [Math.round(camera.position.x), Math.round(camera.position.y), Math.round(camera.position.z)], pl: [Math.round(pl.x), Math.round(pl.z)] }); };
  window.WC_SND = function () {
    const sp = Math.abs(st.vF || 0), gear = (st.gear || 1) - 1;
    let rpm = (st.rpm !== undefined ? st.rpm : 0.25) * 0.85 + (input.gas ? 0.15 : 0) - (st.shiftT > 0 ? 0.25 : 0);
    if (st.revRpm > 0) rpm = Math.max(rpm, 0.2 + st.revRpm * 0.95 + (st.revRpm > 0.96 ? Math.sin(clock * 60) * 0.04 : 0));
    const bk = mode === "car" && isBike();
    const r = { f: (bk ? 70 : 42) + rpm * (bk ? 210 : 110) + gear * 5, lp: 400 + rpm * 1400, eg: !engineOn || mode !== "car" ? 0 : (input.gas ? (st.revIn ? 0.16 : 0.11) : 0.06),
      sg: mode === "car" && !st.air && (Math.abs(st.vR || 0) > 4 || (st.revIn && (st.revRpm || 0) > 0.3)) ? (st.revIn ? 0.16 : 0.12) : 0, pops: sndPops.splice(0) };
    return r;
  };
  // engine voices: sports bikes loud and high, supercars a high scream, sporty German cars in between,
  // everyday cars and Indian SUVs (Thar etc.) a calm, normal engine
  let voiceKey = "", voiceCache = null;
  function engineVoice() {
    const c = curCarDef(), k = (mode === "car" && c && !tempCar) ? c.id : "";
    if (k === voiceKey && voiceCache) return voiceCache;
    voiceKey = k;
    let v = { f0: 40, fr: 100, gs: 4, lp0: 360, lpr: 1150, h3: 0, vol: 0.85, pop: 0.8 };          // normal car
    if (c && !tempCar) {
      const ty = vtype(c), A = W.dealers.find(function (d) { return d.id === "autohaus"; });
      if (ty === "bike") v = { f0: 85, fr: 310, gs: 6, lp0: 900, lpr: 3400, h3: 0.55, vol: 1.6, pop: 1.5 };
      else if (ty === "super") v = { f0: 58, fr: 240, gs: 7, lp0: 750, lpr: 2900, h3: 0.45, vol: 1.4, pop: 1.35 };
      else if (A && A.cars.indexOf(c.id) >= 0) v = { f0: 48, fr: 160, gs: 6, lp0: 520, lpr: 2000, h3: 0.2, vol: 1.15, pop: 1.1 };
      else if (ty === "big") v = { f0: 30, fr: 70, gs: 3, lp0: 280, lpr: 800, h3: 0, vol: 0.9, pop: 0.6 };
    }
    voiceCache = v; return v;
  }
  function updateSound() {
    if (!audio) return;
    const sp = Math.abs(st.vF || 0);
    const gear = (st.gear || 1) - 1;
    let rpm = (st.rpm !== undefined ? st.rpm : 0.25 + (sp % 12) / 12 * 0.75) * 0.85 + (input.gas ? 0.15 : 0) - (st.shiftT > 0 ? 0.25 : 0);
    if (st.revRpm > 0) rpm = Math.max(rpm, 0.2 + st.revRpm * 0.95 + (st.revRpm > 0.96 ? Math.sin(clock * 60) * 0.04 : 0));
    const E = engineVoice();
    const f = E.f0 + rpm * E.fr + gear * E.gs;
    const t = audio.ctx.currentTime;
    audio.o1.frequency.setTargetAtTime(f, t, 0.05);
    audio.o2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    if (audio.o3) { audio.o3.frequency.setTargetAtTime(f * 2, t, 0.05); audio.g3.gain.setTargetAtTime(E.h3 * (0.4 + rpm * 0.6), t, 0.08); }
    audio.lp.frequency.setTargetAtTime(E.lp0 + rpm * E.lpr, t, 0.05);
    const carSnd = mode === "car" && !inMenu && !(typeof gs !== "undefined" && gs.open);   // the engine is heard only while you are in the car (no hum on foot, in the lobby or in the shop)
    if (!carSnd && audio.g3) audio.g3.gain.setTargetAtTime(0, t, 0.08);
    audio.eg.gain.setTargetAtTime(!carSnd || st.hp <= 0 || st.sink || !engineOn ? 0 : (input.gas ? (st.revIn ? 0.16 : 0.11) : 0.06) * E.vol, t, 0.1);
    audio.sg.gain.setTargetAtTime(carSnd && !st.air && (Math.abs(st.vR || 0) > 4 || (st.revIn && (st.revRpm || 0) > 0.3)) ? (st.revIn ? 0.16 : 0.12) : 0, t, 0.05);
  }
  function footstep(sp) {
    if (!audio || !soundOn) return;
    try {
      const ctx = audio.ctx, src = ctx.createBufferSource(); src.buffer = audio.nb;
      const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 180 + Math.random() * 120; f.Q.value = 1.2;
      const g = ctx.createGain(), t = ctx.currentTime; g.gain.setValueAtTime(Math.min(0.5, 0.18 + sp * 0.04), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      src.connect(f); f.connect(g); g.connect(audio.master); src.start(t, Math.random() * 0.5); src.stop(t + 0.1);
    } catch (e) { /* */ }
  }
  function crashSound(v) {
    if (!audio || v < 0.05) return;
    const ctx = audio.ctx;
    const src = ctx.createBufferSource(); src.buffer = audio.nb;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900;
    const g = ctx.createGain(); g.gain.value = 0.6 * v;
    g.gain.setTargetAtTime(0, ctx.currentTime + 0.05, 0.12);
    src.connect(lp); lp.connect(g); g.connect(audio.master);
    src.start(); src.stop(ctx.currentTime + 0.8);
  }
  // gun shot in layers: sharp crack + body boom + low thump + the echo from the buildings
  const GS = { pistol: [3200, 0.55, 0.05, 120, 0.5], smg: [3600, 0.45, 0.04, 110, 0.35], rifle: [2600, 0.7, 0.07, 90, 0.6], shotgun: [1500, 0.95, 0.12, 60, 0.9], marksman: [1800, 0.95, 0.14, 55, 1.0], sniper: [1300, 1.0, 0.18, 45, 1.1] };
  let gunEcho = null;
  function gunSound(k) {
    if (!audio) return;
    const ctx = audio.ctx, t = ctx.currentTime, P = GS[k] || GS.pistol;
    if (!gunEcho) { const d = ctx.createDelay(1); d.delayTime.value = 0.23; const fb = ctx.createGain(); fb.gain.value = 0.32; const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1200; const out = ctx.createGain(); out.gain.value = 0.5; d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(out); out.connect(audio.master); gunEcho = d; }
    const crack = ctx.createBufferSource(); crack.buffer = audio.nb;
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = P[0];
    const g1 = ctx.createGain(); g1.gain.setValueAtTime(P[1] * 0.9, t); g1.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    crack.connect(hp); hp.connect(g1); g1.connect(audio.master); crack.start(t, Math.random() * 0.35); crack.stop(t + 0.06);
    const body = ctx.createBufferSource(); body.buffer = audio.nb;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.setValueAtTime(P[0] * 0.8, t); lp.frequency.exponentialRampToValueAtTime(300, t + P[2] * 2);
    const g2 = ctx.createGain(); g2.gain.setValueAtTime(P[1], t); g2.gain.exponentialRampToValueAtTime(0.001, t + P[2] * 3 + 0.08);
    body.connect(lp); lp.connect(g2); g2.connect(audio.master); g2.connect(gunEcho); body.start(t, Math.random() * 0.35); body.stop(t + 0.6);
    const o = ctx.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(P[3] * 2, t); o.frequency.exponentialRampToValueAtTime(P[3] * 0.5, t + 0.12);
    const g3 = ctx.createGain(); g3.gain.setValueAtTime(P[4], t); g3.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g3); g3.connect(audio.master); o.start(t); o.stop(t + 0.2);
  }
  let siren = null;
  function updateSiren() {
    if (!audio) return;
    const near = wanted && cops.some(function (c) { return Math.hypot(c.x - me().x, c.z - me().z) < 150; });
    if (near && !siren) {
      const o = audio.ctx.createOscillator(); o.type = "triangle";
      const g = audio.ctx.createGain(); g.gain.value = 0.05;
      o.connect(g); g.connect(audio.master); o.start();
      siren = { o: o, g: g };
    }
    if (!near && siren) { siren.o.stop(); siren = null; }
    if (siren) siren.o.frequency.setTargetAtTime(Math.floor(clock * 1.6) % 2 ? 950 : 650, audio.ctx.currentTime, 0.02);
  }
  function splash() {
    crashSound(0.6);
  }

  // ---------- Free-roam rewards: drift combos and big jumps (keeps players hooked) ----------
  const comboEl = document.getElementById("combo");
  let drift = { score: 0, idle: 0, on: false }, airT = 0, comboHide = 0;
  function showCombo(big, small) { comboEl.innerHTML = big + (small ? "<small>" + small + "</small>" : ""); comboEl.style.display = "block"; comboHide = 1.6; }
  function updateCombos(dt) {
    if (comboHide > 0) { comboHide -= dt; if (comboHide <= 0) comboEl.style.display = "none"; }
    if (inMenu || mission || mode !== "car") return;
    const drifting = !st.air && Math.abs(st.vR || 0) > 3.2 && Math.abs(st.vF || 0) > 8;
    if (drifting) {
      drift.score += Math.abs(st.vR) * Math.abs(st.vF) * dt * 1.2; drift.idle = 0; drift.on = true;
      const mult = 1 + Math.min(4, Math.floor(drift.score / 600));
      showCombo("DRIFT " + Math.round(drift.score) + (mult > 1 ? "  x" + mult : ""), "");
    } else if (drift.on) {
      drift.idle += dt;
      if (drift.idle > 0.9) {
        const mult = 1 + Math.min(4, Math.floor(drift.score / 600));
        const gold = Math.round(drift.score / 25 * mult);
        if (gold >= 5) { save.gold += gold; save.xp = (save.xp || 0) + Math.round(gold / 2); writeSave(); showCombo("+🪙 " + gold, "Drift " + Math.round(drift.score) + (mult > 1 ? " · x" + mult : "")); }
        drift = { score: 0, idle: 0, on: false };
      }
    }
    if (st.air) airT += dt;
    else if (airT > 0) {
      if (airT > 0.7) { const gold = Math.round(airT * 60); save.gold += gold; save.xp = (save.xp || 0) + gold; writeSave(); showCombo("+🪙 " + gold, "Jump " + airT.toFixed(1) + "s ✈️"); }
      airT = 0;
    }
  }
  let lastLevel = 1 + Math.floor((save.xp || 0) / 500);
  function checkLevel() {
    const lvl = 1 + Math.floor((save.xp || 0) / 500);
    if (lvl > lastLevel) { lastLevel = lvl; save.dia += 5; writeSave(); showCombo("LEVEL " + lvl + "!", "+💎 5"); }
  }
  function updateBadges() {
    const ready = Date.now() - (save.lastDaily || 0) > 20 * 3600 * 1000;
    ["m_daily", "m_dailyI"].forEach(function (id) { const e = document.getElementById(id); if (e) { e.classList.toggle("dot", ready); e.style.position = e.style.position || "relative"; } });
  }

  // ---------- Fullscreen + landscape ----------
  // ---------- Lobby (garage scene) ----------
  let inMenu = true;
  const startEl = document.getElementById("start");
  function goFull() {
    const el = document.documentElement;
    const go = el.requestFullscreen ? el.requestFullscreen({ navigationUI: "hide" }) : Promise.resolve();
    Promise.resolve(go).then(function () {
      if (screen.orientation && screen.orientation.lock) return screen.orientation.lock("landscape");
    }).catch(function () { /* not supported */ }).then(function () {
      setTimeout(function () { if (window.wcLayout) window.wcLayout(); engine.resize(); }, 300);
    });
  }
  function updateMoneyUI() {
    ["mgold", "cgold"].forEach(function (id) { const e = document.getElementById(id); if (e) e.textContent = save.gold.toLocaleString(); });
    ["mdia", "cdia"].forEach(function (id) { const e = document.getElementById(id); if (e) e.textContent = save.dia; });
    const lvl = 1 + Math.floor((save.xp || 0) / 500);
    document.getElementById("lvl").textContent = lvl;
    document.getElementById("seasonLv").textContent = "Lv. " + lvl;
    const done = MISSIONS.filter(function (m) { return save.story[m.id]; }).length;
    document.getElementById("evprog").textContent = done + "/" + MISSIONS.length;
  }
  // profile picture: the player's own photo, or the Wolf Studio logo
  const WOLF_LOGO = "data:image/svg+xml," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' fill='#141a24'/><circle cx='50' cy='50' r='44' fill='#1b2330' stroke='#c9a24a' stroke-width='4'/><path d='M22 18 L40 40 L60 40 L78 18 L74 52 L64 70 L56 84 L50 88 L44 84 L36 70 L26 52 Z' fill='#d9dee6'/><path d='M40 40 L50 58 L60 40 L56 66 L50 74 L44 66 Z' fill='#8d97a6'/><path d='M36 46 L45 50 L38 52 Z M64 46 L55 50 L62 52 Z' fill='#141a24'/><path d='M46 80 L50 88 L54 80 Z' fill='#222'/></svg>");
  let avImg = null, avSrc = "";
  function drawAvatar() {
    const c = document.getElementById("avc"); if (!c || !c.getContext) return;
    const src = save.photo || WOLF_LOGO;
    try {
      if (typeof Image !== "undefined") {
        if (avSrc !== src) { avSrc = src; avImg = new Image(); avImg.onload = drawAvatar; avImg.src = src; }
        if (avImg && avImg.complete && avImg.naturalWidth) { const g = c.getContext("2d"); g.clearRect(0, 0, 96, 96); g.drawImage(avImg, 0, 0, 96, 96); }
      }
      const pn = document.getElementById("pname"); if (pn) pn.textContent = save.pname || "Player";
      const pi = document.getElementById("pid"); if (pi) pi.textContent = "ID " + save.pid;
    } catch (e) { /* */ }
    return;
  }
  function drawAvatarOld() {
    const c = document.getElementById("avc"); if (!c || !c.getContext) return;
    const x = c.getContext("2d"), L = save.look;
    x.fillStyle = "#2b3340"; x.fillRect(0, 0, 96, 96);
    x.fillStyle = L.shirt; x.beginPath(); x.ellipse(48, 100, 40, 26, 0, 0, 6.3); x.fill();
    x.fillStyle = L.skin; x.beginPath(); x.ellipse(48, 48, 22, 26, 0, 0, 6.3); x.fill();
    x.fillStyle = L.hair; x.beginPath(); x.ellipse(48, 30, 24, 14, 0, Math.PI, 0); x.fill();
    if (L.girl) { x.fillRect(24, 30, 9, 36); x.fillRect(63, 30, 9, 36); }
    x.fillStyle = "#111"; x.fillRect(36, 44, 9, 4); x.fillRect(52, 44, 9, 4);
  }
  if (!save.pid) { save.pid = String(10000000 + Math.floor(Math.random() * 89999999)); writeSave(); }
  function openProfile() {
    info("👤 Profile", "<div class='row'><span>Player ID</span><b>" + save.pid + "</b></div>" +
      "<div class='row'><span>Name</span><input id='prName' maxlength='16' value='" + String(save.pname || "Player").replace(/[<>'\"&]/g, "") + "' style='width:150px;padding:6px;border-radius:6px;border:1px solid #555;background:#111;color:#fff;font-size:15px'></div>" +
      "<div class='row'><span>Photo</span><button id='prPhoto'>📷 CHOOSE</button><button class='gray' id='prLogo'>WOLF LOGO</button></div>" +
      "<div class='row'><span></span><button id='prSave'>SAVE</button></div>");
    document.getElementById("prSave").onclick = function () { const v = (document.getElementById("prName").value || "").trim().slice(0, 16); save.pname = v || "Player"; writeSave(); drawAvatar(); document.getElementById("menuinfo").style.display = "none"; toast("Profile saved"); };
    document.getElementById("prLogo").onclick = function () { save.photo = null; writeSave(); drawAvatar(); toast("Wolf Studio logo set"); };
    document.getElementById("prPhoto").onclick = function () {
      const f = document.createElement("input"); f.type = "file"; f.accept = "image/*";
      f.onchange = function () {
        const file = f.files && f.files[0]; if (!file) return;
        const r = new FileReader(); r.onload = function () {
          const im = new Image(); im.onload = function () {
            const cv = document.createElement("canvas"); cv.width = cv.height = 160; const g = cv.getContext("2d");
            const sz = Math.min(im.width, im.height); g.drawImage(im, (im.width - sz) / 2, (im.height - sz) / 2, sz, sz, 0, 0, 160, 160);
            try { save.photo = cv.toDataURL("image/jpeg", 0.82); writeSave(); drawAvatar(); toast("Photo saved"); } catch (e) { toast("Could not use this photo"); }
          }; im.src = r.result;
        }; r.readAsDataURL(file);
      };
      f.click();
    };
  }
  // PLAY: offline main map, you start at home (the mansion) in your car
  function goHome() {
    document.getElementById("playmode").style.display = "none";
    goFull(); hideMenu();
    // start outside the showroom door on foot, your own car parked beside you
    const X = SR.x + 6, Z = SR.z + 14;
    if (mode !== "car") setMode("car");
    pl.seat = "driver";
    respawn({ x: X, z: Z + 5, heading: Math.PI / 2 });
    applyCar();
    engineOn = false; showStart(true);
    // step out a moment later (stepping out in the same frame left the camera stuck at the lobby: black screen)
    setTimeout(function () { try { if (mode === "car") exitCar(); pl.x = X - 2; pl.z = Z - 3; pl.y = W.groundH(pl.x, pl.z); pl.heading = footYaw = Math.PI / 2; person.position.set(pl.x, pl.y, pl.z); lastStream = -10; } catch (e) { /* */ } }, 1500);
    lastStream = -10;
    toast("🏙 Welcome to Wolf City");
  }
  // the second car parked beside yours: walk to it and press DRIVE to swap (the other one stays parked there)
  let spare = null;
  function placeSpare(id, x, z, h) {
    const c = CARS.find(function (q) { return q.id === id; }); if (!c) return;
    if (spare && spare.node) spare.node.dispose();
    spare = { id: id, x: x, z: z, h: h, node: null };
    const key = "spare_" + id; LIB[key] = LIB[key] || { f: c.file, len: c.len || 4.7 };
    const my = spare;
    libSpawn(key, null, "now").then(function (o) {
      if (spare !== my) { o.node.dispose(); return; }
      const fr = o.node.getChildMeshes(false).find(function (m) { return /bump_front|bonnet|hood|front/i.test(m.name) && m.getTotalVertices() > 0; });
      o.node.position.set(x, W.groundH(x, z), z); o.node.rotation.y = h; o.node.computeWorldMatrix(true);
      if (fr) { const bb = o.node.getHierarchyBoundingVectors(true), cz = fr.getBoundingInfo().boundingBox.centerWorld; const fwd = (cz.x - (bb.min.x + bb.max.x) / 2) * Math.sin(h) + (cz.z - (bb.min.z + bb.max.z) / 2) * Math.cos(h); if (fwd < 0) o.node.rotation.y += Math.PI; }
      my.node = o.node;
      W.addCollider(my.col = { x: x, z: z, hw: 1.0, hd: 2.3, kind: "car" });
    }).catch(function (e) { console.warn("spare", e); });
  }
  function nearSpare() { return spare && spare.node && mode === "foot" && Math.hypot(pl.x - spare.x, pl.z - spare.z) < 4.5 ? spare : null; }
  function takeSpare() {
    const sp = spare, oldId = save.car, ox = st.x, oz = st.z, oh = st.heading;
    if (sp.col) { sp.col.off = true; }
    sp.node.dispose(); spare = null;
    save.car = sp.id; save.mod = modsFor(CARS.find(function (q) { return q.id === sp.id; })); writeSave();
    respawn({ x: sp.x, z: sp.z, heading: sp.h }); applyCar();
    exitCar(); pl.x = sp.x + 2.4; pl.z = sp.z; pl.y = W.groundH(pl.x, pl.z); person.position.set(pl.x, pl.y, pl.z);
    placeSpare(oldId, ox, oz, oh);
    startEnter("driver");
  }
  // lobby backdrop: dark stone wall with the WOLF CITY crown logo (only seen in the menu)
  let lobbyWall = null;
  function makeLobbyWall() {
    lobbyWall = [];
    try {
      const C3 = BABYLON.Color3, T = new BABYLON.DynamicTexture("lobbyLogoT", { width: 1024, height: 1024 }, scene, true), c = T.getContext();
      const g0 = c.createLinearGradient(0, 0, 0, 1024); g0.addColorStop(0, "#2a2d33"); g0.addColorStop(1, "#15171b"); c.fillStyle = g0; c.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 9000; i++) { const v = 30 + Math.random() * 40 | 0; c.fillStyle = "rgba(" + v + "," + v + "," + (v + 4) + ",0.35)"; c.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2); }
      c.strokeStyle = "rgba(0,0,0,0.5)"; c.lineWidth = 3; for (let y = 256; y < 1024; y += 256) { c.beginPath(); c.moveTo(0, y); c.lineTo(1024, y); c.stroke(); } c.beginPath(); c.moveTo(512, 0); c.lineTo(512, 1024); c.stroke();
      // gold crown
      const gold = c.createLinearGradient(0, 150, 0, 360); gold.addColorStop(0, "#fff0b0"); gold.addColorStop(0.5, "#e2b23c"); gold.addColorStop(1, "#8a6110");
      c.fillStyle = gold; c.beginPath(); c.moveTo(352, 360); c.lineTo(330, 190); c.lineTo(420, 270); c.lineTo(512, 160); c.lineTo(604, 270); c.lineTo(694, 190); c.lineTo(672, 360); c.closePath(); c.fill();
      c.fillRect(350, 372, 324, 26); [330, 512, 694].forEach(function (x, i) { c.beginPath(); c.arc(x, i === 1 ? 150 : 182, 16, 0, 7); c.fill(); });
      // brushed silver letters
      const sil = c.createLinearGradient(0, 430, 0, 900); sil.addColorStop(0, "#ffffff"); sil.addColorStop(0.45, "#c3c9d1"); sil.addColorStop(0.55, "#8e959e"); sil.addColorStop(1, "#e6e9ed");
      c.textAlign = "center"; c.textBaseline = "middle"; c.font = "900 230px 'Arial Black', Arial, sans-serif";
      c.shadowColor = "rgba(0,0,0,0.8)"; c.shadowBlur = 18; c.shadowOffsetY = 8; c.fillStyle = sil; c.fillText("WOLF", 512, 540); c.fillText("CITY", 512, 780);
      T.update();
      const M = new BABYLON.PBRMaterial("lobbyLogoM", scene); M.albedoTexture = T; M.roughness = 0.35; M.metallic = 0.3; M.emissiveTexture = T; M.emissiveColor = new C3(0.35, 0.35, 0.35);
      const stone = pbr("lobbyStone", new C3(0.12, 0.12, 0.13), 0.4, 0.2);
      const glow = new BABYLON.StandardMaterial("lobbyGlow", scene); glow.emissiveColor = new C3(1, 0.85, 0.55); glow.disableLighting = true;
      const X = LOBBY.x - 13, Z = LOBBY.z - 7.5;
      const back = BABYLON.MeshBuilder.CreateBox("lobbyWallB", { width: 0.6, height: 7.4, depth: 7.4 }, scene); back.position.set(X - 0.35, 3.7, Z); back.rotation.y = -0.35; back.material = stone;
      const face = BABYLON.MeshBuilder.CreatePlane("lobbyWallF", { width: 6.6, height: 6.6 }, scene); face.position.set(X + 0.0, 3.75, Z); face.rotation.y = -Math.PI / 2 - 0.35; face.material = M;
      const strip = BABYLON.MeshBuilder.CreateBox("lobbyWallL", { width: 0.12, height: 0.08, depth: 7.4 }, scene); strip.position.set(X + 0.02, 0.25, Z); strip.rotation.y = -0.35; strip.material = glow;
      const strip2 = strip.clone("lobbyWallL2"); strip2.position.y = 7.35;
      [back, face, strip, strip2].forEach(function (m) { m.isPickable = false; m.setEnabled(inMenu); lobbyWall.push(m); });
      const lamp = new BABYLON.PointLight("lobbyWallLamp", new BABYLON.Vector3(X + 1.5, 0.6, Z), scene); lamp.diffuse = new C3(1, 0.8, 0.5); lamp.intensity = 18; lamp.range = 10; lamp.setEnabled(inMenu); lobbyWall.push(lamp);
    } catch (e) { /* */ }
  }
  // lobby pose: car at an angle, character standing beside it
  const LOBBY = { x: W.showroom.x - 8, z: W.showroom.z + 4 };
  function showMenu() {
    clearWanted();
    if (mission) mission = null;
    inMenu = true;
    startEl.style.display = "block";
    try { document.body.classList.add("inmenu"); } catch (e) { /* */ }
    if (!lobbyWall) makeLobbyWall();
    lobbyWall.forEach(function (m) { m.setEnabled(true); });
    markers.forEach(function (o) { if (Math.hypot(o.data.x - LOBBY.x, o.data.z - LOBBY.z) < 20) o.node.setEnabled(false); });
    document.getElementById("chapters").style.display = "none";
    document.getElementById("result").style.display = "none";
    ["mission", "count"].forEach(function (id) { document.getElementById(id).style.display = "none"; });
    if (mode === "foot") setMode("car");
    respawn({ x: LOBBY.x, z: LOBBY.z, heading: 2.1 });
    person.setEnabled(false);   // character comes later (real model from the user)
    pl.x = LOBBY.x + 1.2; pl.z = LOBBY.z + 2.9; pl.y = W.groundH(pl.x, pl.z);
    person.position.set(pl.x, pl.y, pl.z); person.rotation.y = Math.PI / 2 + 0.25;
    Object.keys(limbs).forEach(function (k) { if (limbs[k] && limbs[k].rotation) limbs[k].rotation.x = 0; });
    if (limbs.armL) { limbs.armL.rotation.z = 0.08; limbs.armR.rotation.z = -0.08; }
    updateMoneyUI(); drawAvatar(); updateBadges();
    lastStream = -10;
    if (!thumbs.base) setTimeout(makeThumbs, 1500);
  }
  function hideMenu() {
    inMenu = false;
    startEl.style.display = "none";
    try { document.body.classList.remove("inmenu"); } catch (e) { /* */ }
    if (lobbyWall) lobbyWall.forEach(function (m) { m.setEnabled(false); });
    markers.forEach(function (o) { if (Math.hypot(o.data.x - LOBBY.x, o.data.z - LOBBY.z) < 20) o.node.setEnabled(true); });
    document.getElementById("chapters").style.display = "none";
    person.setEnabled(mode === "foot");
    if (limbs.armL) { limbs.armL.rotation.z = 0; limbs.armR.rotation.z = 0; }
    startAudio();
  }
  function menuCamera(dt) {
    camera.position.set(LOBBY.x + 6.4, 1.6, LOBBY.z - 1.2);
    camera.setTarget(new BABYLON.Vector3(LOBBY.x - 0.3, 0.8, LOBBY.z + 0.4));
    camera.fov = 0.72; camera.minZ = 0.1;
  }
  // card pictures: one real screenshot of the garage, tinted per mission type
  const thumbs = {};
  function makeThumbs() {
    try {
      BABYLON.Tools.CreateScreenshotUsingRenderTarget(engine, camera, { width: 400, height: 225 }, function (data) { thumbs.base = data; if (document.getElementById("chapters").style.display === "block") renderChapters(); });
    } catch (e) { /* ignore */ }
  }
  const TYPE_STYLE = {
    race: { title: "Sprint Race", f: "hue-rotate(190deg) saturate(1.4)" }, time: { title: "Time Race", f: "hue-rotate(320deg) saturate(1.6)" },
    park: { title: "Parking", f: "grayscale(.4) brightness(1.1)" }, drift: { title: "Drift", f: "hue-rotate(30deg) saturate(2) contrast(1.2)" },
    speed: { title: "Top Speed", f: "hue-rotate(100deg) saturate(1.6)" }, free: { title: "Free Ride", f: "saturate(1.3) brightness(1.1)" }
  };
  document.getElementById("playbtn").addEventListener("click", function () { document.getElementById("playmode").style.display = "block"; });
  document.getElementById("pm_off").addEventListener("click", goHome);
  document.getElementById("m_profile").addEventListener("click", function (e) { if (e && e.target && e.target.id === "m_settings") return; openProfile(); });
  document.getElementById("shopbtn").addEventListener("click", function () { openGarageShop(); });
  document.getElementById("m_carpromo").addEventListener("click", function () { gs.cat = "all"; openGarageShop(); const rg = CARS.find(function (c) { return c.id === "rangergt"; }); if (rg) gsSelect(rg); });
  if (false) document.getElementById("shopbtn").addEventListener("click", function () {
    info("🛒 Shop", "<div class='row'><span><b>🚗 Cars</b></span><button id='s1'>OPEN</button></div><div class='row'><span><b>🔫 Guns</b></span><button id='s2'>OPEN</button></div>" +
      "<div class='row'><span><b>👕 Clothes</b></span><button id='s3'>OPEN</button></div><div class='row'><span><b>🎁 Crates</b></span><button id='s4'>OPEN</button></div><div class='row'><span><b>🏠 Real Estate</b></span><button id='s5'>OPEN</button></div>");
    document.getElementById("s1").onclick = openCarShop; document.getElementById("s2").onclick = openShop;
    document.getElementById("s3").onclick = openWardrobe; document.getElementById("s4").onclick = openCrates; document.getElementById("s5").onclick = openEstate;
  });
  document.getElementById("pausebtn").addEventListener("click", function () { showMenu(); });
  document.getElementById("m_shop").addEventListener("click", openShop);
  document.getElementById("m_eventStory").addEventListener("click", function () { goFull(); openChapters("all"); });

  document.getElementById("m_plus").addEventListener("click", function () { openCrates(); });
  document.getElementById("m_dailyI").addEventListener("click", function () { openDaily(); });
  function info(title, html) {
    document.getElementById("minfoT").textContent = title;
    document.getElementById("minfoB").innerHTML = html;
    document.getElementById("menuinfo").style.display = "block";
  }
  function openEstate() {
    let h = "<div class='row'><span><b>🏠 " + (save.home || "Wolf Hill Mansion") + "</b><br><small>Your house · start point</small></span><span>✅ Home</span></div>";
    W.markers.filter(function (m) { return m.kind === "house"; }).forEach(function (m) {
      h += "<div class='row'><span><b>" + m.name + "</b><br><small>🪙 " + m.price.toLocaleString() + "</small></span><span>" + (save.owned[m.id] ? "✅ Owned" : "Green circle on the map") + "</span></div>";
    });
    info("🏠 Real Estate", h);
  }
  document.getElementById("m_estate").addEventListener("click", openEstate);
  document.getElementById("m_settings").addEventListener("click", function () {
    info("⚙️ Settings", "<div class='row'><span>Graphics</span><button id='setQ'>" + quality + "</button></div>" +
      "<div class='row'><span>Sound</span><button id='setS'>" + (soundOn ? "ON" : "OFF") + "</button></div>" +
      "<div class='row'><span>Time of day</span><button id='setT'>" + (save.dn || "Auto") + "</button></div>" +
      "<div class='row'><span>Weather</span><button id='setW'>" + (save.wx || "Auto") + "</button></div>" +
      "<div class='row'><span>Steering</span><button id='setC'>" + save.steer + "</button></div>" +
      "<div class='row'><span>Language</span><button id='setL'>" + ((window.WC_LANG && WC_LANG.get() === "hi") ? "हिंदी" : "English") + "</button></div>" +
      "<div class='row'><span>Reset progress</span><button class='gray' id='setR'>RESET</button></div>");
    document.getElementById("setQ").onclick = function () { quality = QNAMES[(QNAMES.indexOf(quality) + 1) % QNAMES.length]; applyQuality(); this.textContent = quality; };
    document.getElementById("setC").onclick = function () { const L = ["Buttons", "Wheel", "Tilt"]; save.steer = L[(L.indexOf(save.steer) + 1) % 3]; writeSave(); applySteerMode(); this.textContent = save.steer; if (save.steer === "Tilt") toast("📱 Turn the phone like a steering wheel"); };
    document.getElementById("setT").onclick = function () { const L = ["Auto", "Day", "Sunset", "Night"]; save.dn = L[(L.indexOf(save.dn || "Auto") + 1) % 4]; writeSave(); this.textContent = save.dn; dnT = 0; };
    document.getElementById("setL").onclick = function () { if (!window.WC_LANG) return; WC_LANG.set(WC_LANG.get() === "hi" ? "en" : "hi"); this.textContent = WC_LANG.get() === "hi" ? "हिंदी" : "English"; };
    document.getElementById("setW").onclick = function () { const L = ["Auto", "Clear", "Rain", "Storm", "Snow"]; save.wx = L[(L.indexOf(save.wx || "Auto") + 1) % 4]; writeSave(); this.textContent = save.wx; wxT = 0; };
    document.getElementById("setS").onclick = function () { soundOn = !soundOn; if (audio) audio.master.gain.value = soundOn ? 0.5 : 0; if (radio.out) radio.out.gain.value = soundOn && radio.on >= 0 ? 0.22 : 0; this.textContent = soundOn ? "ON" : "OFF"; };
    document.getElementById("setR").onclick = function () { if (confirm("All progress will be deleted. Are you sure?")) { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* */ } location.reload(); } };
  });
  let soundOn = true;

  // ---------- Modify car (paint, rims, window tint, height) ----------
  save.mod = save.mod || { paint: null, rim: null, tint: 0, low: 0 };
  // every car keeps its own mods; ready-made modified cars start with their preset
  save.mods = save.mods || {};
  if (save.car && !save.mods[save.car]) save.mods[save.car] = save.mod;
  if (save.car) save.mod = save.mods[save.car];
  function modsFor(c) { if (!save.mods[c.id]) save.mods[c.id] = Object.assign({ paint: c.paint, rim: null, tint: 0, low: 0 }, c.preset || {}); return save.mods[c.id]; }
  const PAINTS = ["#07080a", "#eef0f2", "#9a0b12", "#0d2f7a", "#b9bdc2", "#4a4f55", "#7d8388", "#0f3d26", "#c96a00", "#5a1020", "#b59a6a", "#4b1f78", "#1aa0c8", "#d4b000"];   // real factory colours: obsidian, pearl white, soul red, racing blue, silver, gunmetal, nardo grey, racing green, papaya, burgundy, champagne, purple, miami blue, yellow
  // ---------- Custom mods on any car: alloy wheels (bigger, spinning), neon underglow, police lights, speaker box, lift ----------
  const modFx = { wheels: [], neon: null, police: null, speaker: null, t: 0 };
  const MODM = {
    chrome: pbr("modChrome", new BABYLON.Color3(0.92, 0.93, 0.95), 0.08, 1), black: pbr("modBlack", new BABYLON.Color3(0.05, 0.05, 0.06), 0.3, 0.8),
    gold: pbr("modGold", new BABYLON.Color3(0.85, 0.65, 0.3), 0.18, 1), tyre: pbr("modTyre", new BABYLON.Color3(0.06, 0.06, 0.065), 0.9),
    cone: pbr("modCone", new BABYLON.Color3(0.08, 0.08, 0.09), 0.6), red: pbr("modRed", new BABYLON.Color3(0.8, 0.05, 0.05), 0.4, 0.3)
  };
  MODM.tyre.albedoTexture = noiseTex("modTyreT", 128, [26, 26, 28], 6, function (ctx, s2) { for (let k = 0; k < 32; k++) { ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(k * 4, 0, 2, s2); } });
  MODM.tyre.albedoTexture.uScale = 6;
  const WHEEL_STYLES = { stock: "Stock", chrome5: "Chrome 5-spoke", black5: "Black sport", deep: "Deep dish", mesh: "Gold mesh" };
  // real alloy designs (models/wheels/rimNN.glb: axle +x, face +x, radius 1)
  const RIM_COUNT = 14;
  for (let i = 1; i <= RIM_COUNT; i++) WHEEL_STYLES["g" + (i < 10 ? "0" : "") + i] = "Alloy " + i;
  const RIMC = {};
  function rimContainer(style) {
    if (!RIMC[style]) RIMC[style] = BABYLON.SceneLoader.LoadAssetContainerAsync("models/wheels/", "rim" + style.slice(1) + ".glb", scene).catch(function () { RIMC[style] = null; return null; });
    return RIMC[style];
  }
  // a custom wheel: tyre with tread, rim face with spokes; built facing +x, radius 1 (scaled later)
  function buildModWheel(style) {
    if (/^g\d\d$/.test(style)) {
      // tyre from primitives + the real alloy model inside it
      const tp = [];
      const ty = BABYLON.MeshBuilder.CreateCylinder("mwT", { diameter: 2, height: 0.72, tessellation: 32, cap: BABYLON.Mesh.NO_CAP, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene); ty.rotation.z = Math.PI / 2; ty.material = MODM.tyre; tp.push(ty);
      const back = BABYLON.MeshBuilder.CreateCylinder("mwBk", { diameter: 1.96, height: 0.02, tessellation: 32 }, scene); back.rotation.z = Math.PI / 2; back.position.x = -0.3; back.material = MODM.tyre; tp.push(back);
      [0.3, -0.3].forEach(function (x) { const sd = BABYLON.MeshBuilder.CreateTorus("mwS", { diameter: 1.7, thickness: 0.32, tessellation: 32 }, scene); sd.rotation.z = Math.PI / 2; sd.position.x = x; sd.material = MODM.tyre; tp.push(sd); });
      const m = BABYLON.Mesh.MergeMeshes(tp, true, true, undefined, false, true); m.isPickable = false;
      const M = save.mod || {};
      const p = rimContainer(style);
      if (p) p.then(function (c) {
        if (!c || m.isDisposed()) return;
        const inst = c.instantiateModelsToScene(function (n) { return n; }, false);
        const r = inst.rootNodes[0]; r.parent = m; r.rotationQuaternion = null; r.rotation.set(0, 0, 0); r.scaling.set(0.71, 0.71, -0.71);   // keep the glTF mirror (z) so faces stay outward; design face on +x
        r.getChildMeshes(false).forEach(function (q) {
          q.isPickable = false;
          const mt = q.material;
          if (mt && mt instanceof BABYLON.PBRMaterial && !/^Material\.(008|011|013|022)$/.test(mt.name)) {
            const cm = mt.clone(mt.name + "_c"); q.material = cm;
            if (M.rim) cm.albedoColor = hex(M.rim);
            cm.metallic = 1; cm.roughness = M.rim === "#1a1a1a" ? 0.4 : 0.16; try { carRefl(cm); } catch (e) { /* */ }
          }
        });
      });
      return m;
    }
    const parts = [], rimM = style === "black5" ? MODM.black : style === "mesh" ? MODM.gold : MODM.chrome;
    const ty = BABYLON.MeshBuilder.CreateCylinder("mwT", { diameter: 2, height: 0.72, tessellation: 28, cap: BABYLON.Mesh.NO_CAP, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
    const back = BABYLON.MeshBuilder.CreateCylinder("mwBk", { diameter: 1.96, height: 0.02, tessellation: 28 }, scene); back.rotation.z = Math.PI / 2; back.position.x = -0.05; back.material = MODM.tyre; parts.push(back); ty.rotation.z = Math.PI / 2; ty.material = MODM.tyre; parts.push(ty);
    const side = BABYLON.MeshBuilder.CreateTorus("mwS", { diameter: 1.72, thickness: 0.3, tessellation: 28 }, scene); side.rotation.z = Math.PI / 2; side.position.x = 0.3; side.material = MODM.tyre; parts.push(side);
    const barrel = BABYLON.MeshBuilder.CreateCylinder("mwB", { diameter: 1.42, height: 0.6, tessellation: 28 }, scene); barrel.rotation.z = Math.PI / 2; barrel.material = style === "deep" ? MODM.chrome : MODM.black; parts.push(barrel);
    const lip = BABYLON.MeshBuilder.CreateTorus("mwL", { diameter: 1.42, thickness: style === "deep" ? 0.12 : 0.06, tessellation: 28 }, scene); lip.rotation.z = Math.PI / 2; lip.position.x = 0.36; lip.material = rimM; parts.push(lip);
    const face = BABYLON.MeshBuilder.CreateCylinder("mwF", { diameter: 0.34, height: 0.1, tessellation: 16 }, scene); face.rotation.z = Math.PI / 2; face.position.x = style === "deep" ? 0.16 : 0.33; face.material = rimM; parts.push(face);
    const n = style === "mesh" ? 10 : 5;
    for (let k = 0; k < n; k++) {
      const a = k / n * Math.PI * 2;
      const sp = BABYLON.MeshBuilder.CreateBox("mwSp", { width: 0.07, height: 0.56, depth: style === "mesh" ? 0.06 : 0.16 }, scene);
      sp.position.set(style === "deep" ? 0.16 : 0.31, Math.cos(a) * 0.38, Math.sin(a) * 0.38); sp.rotation.x = -a; sp.material = rimM; parts.push(sp);
      if (style === "mesh") { const s2 = sp.clone("mwSp2"); s2.rotation.x = -a - 0.6; parts.push(s2); }
    }
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 + 0.3; const nut = BABYLON.MeshBuilder.CreateCylinder("mwN", { diameter: 0.05, height: 0.06, tessellation: 6 }, scene); nut.rotation.z = Math.PI / 2; nut.position.set(0.38, Math.cos(a) * 0.1, Math.sin(a) * 0.1); nut.material = MODM.chrome; parts.push(nut); }
    const cal = BABYLON.MeshBuilder.CreateBox("mwC", { width: 0.12, height: 0.36, depth: 0.22 }, scene); cal.position.set(0.12, 0.5, 0.25); cal.material = MODM.red; parts.push(cal);
    const m = BABYLON.Mesh.MergeMeshes(parts, true, true, undefined, false, true); m.isPickable = false; return m;
  }
  function neonTex() {
    if (modFx._neonT) return modFx._neonT;
    const t = new BABYLON.DynamicTexture("neonT", { width: 128, height: 256 }, scene, true), c = t.getContext();
    const g = c.createRadialGradient(64, 128, 10, 64, 128, 128); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.5, "rgba(255,255,255,0.55)"); g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g; c.fillRect(0, 0, 128, 256); t.hasAlpha = true; t.update(); modFx._neonT = t; return t;
  }
  // find the axles of a one-piece model: the lowest vertices are the tyre contact patches, front and back
  function measureAxles() {
    try {
      if (carModel._axles !== undefined) return carModel._axles;
      carModel._axles = null;
      carBody.computeWorldMatrix(true);
      const inv = BABYLON.Matrix.Invert(carBody.getWorldMatrix()), v = new BABYLON.Vector3();
      const xs = [], ys = [], zs = [];
      carBody.getChildMeshes(false).forEach(function (m) {
        if (!m.getTotalVertices || !m.getTotalVertices() || !m.isEnabled() || /^mw|^ck/.test(m.name)) return;
        const pos = m.getVerticesData(BABYLON.VertexBuffer.PositionKind); if (!pos) return;
        const M2 = m.computeWorldMatrix(true).multiply(inv), step = pos.length > 600000 ? 6 : 3;
        for (let i = 0; i < pos.length; i += step) { BABYLON.Vector3.TransformCoordinatesFromFloatsToRef(pos[i], pos[i + 1], pos[i + 2], M2, v); xs.push(v.x); ys.push(v.y); zs.push(v.z); }
      });
      if (xs.length < 100) return null;
      let y0 = 1e9, y1 = -1e9; for (let i = 0; i < ys.length; i++) { if (ys[i] < y0) y0 = ys[i]; if (ys[i] > y1) y1 = ys[i]; }
      const lim = y0 + (y1 - y0) * 0.035, F = [], R = [], X = [];
      for (let i = 0; i < ys.length; i++) if (ys[i] < lim) { (zs[i] > 0 ? F : R).push(zs[i]); X.push(Math.abs(xs[i])); }
      if (F.length < 4 || R.length < 4) return null;
      const mid = function (a) { a.sort(function (p, q) { return p - q; }); return (a[Math.floor(a.length * 0.1)] + a[Math.floor(a.length * 0.9)]) / 2; };
      X.sort(function (p, q) { return p - q; });
      const r = Math.min(0.5, Math.max(0.3, Math.max(carDims.H * 0.2, carDims.L * 0.088)));
      const xo = X[Math.floor(X.length * 0.95)], x = Math.max(carDims.W * 0.3, xo - r * 0.22);
      const zf = mid(F), zr = mid(R);
      if (zf - zr < carDims.L * 0.4) return null;
      carModel._axles = { zf: zf, zr: zr, x: x, xo: xo, r: r, y0: y0 };
      return carModel._axles;
    } catch (e) { return null; }
  }
  function modBaseY() { const M = save.mod || {}; return -(M.low || 0) + (M.lift || 0) + (modFx.dy || 0); }
  function applyExtraMods() {
    const M = save.mod || {};
    // wheels
    modelWheels.forEach(function (w) { if (w._sus) { w.pivot.position.y -= w._sus; w._sus = 0; } });
    modFx.wheels.forEach(function (q) { q.m.dispose(); q.orig.forEach(function (n) { n.setEnabled(true); }); q.w.pivot.position.y = q.y0; });
    modFx.wheels = []; modFx.dy = 0;
    // models made as one piece have no wheels of their own to turn (their baked tyres are often flat at the bottom):
    // always put real turning wheels over them, at the axles measured from where the tyres touch the ground
    const onePiece = !modelWheels.length && carDims && !tempCar && carModel && !isBike() && carDims.L < 6.2;
    let style = M.wheel && M.wheel !== "stock" ? M.wheel : null; const k = M.wsize || 1;
    if (onePiece && (!style || style === "black5")) style = "chrome5";
    if (onePiece) {
      const ax = measureAxles();
      const r0 = (ax ? ax.r : Math.max(0.3, carDims.H * 0.2)) * 1.2, xA = ax ? ax.xo + 0.03 - 0.36 * r0 * 0.62 : carDims.W / 2 * 0.86, y0 = ax ? ax.y0 : 0;
      [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(function (q) {
        const zA = ax ? (q[1] > 0 ? ax.zf : ax.zr) : q[1] * (carDims.L / 2 - carDims.L * 0.19);
        const pivot = new BABYLON.TransformNode("mwPivotX", scene); pivot.parent = carBody; pivot.position.set(q[0] * xA, y0 + r0, zA);
        const spin = new BABYLON.TransformNode("mwSpinX", scene); spin.parent = pivot;
        modelWheels.push({ pivot: pivot, spin: spin, front: q[1] > 0, r: r0, pseudo: true });
      });
    }
    if (modelWheels.length && (style || k !== 1 || M.lift)) {
      let rAvg = 0; modelWheels.forEach(function (w) { rAvg += w.r; }); rAvg /= modelWheels.length;
      modFx.dy = rAvg * (k - 1);
      modelWheels.forEach(function (w) {
        const orig = style ? w.spin.getChildren().slice() : [];
        const R = w.r * k;
        const m = style ? buildModWheel(style) : null;
        if (m) { orig.forEach(function (n) { n.setEnabled(false); }); m.parent = w.spin; m.scaling.set(R * (w.pseudo ? 0.62 : 0.42), R, R); m.rotation.y = w.pivot.position.x < 0 ? Math.PI : 0; }
        else if (k !== 1) w.spin.scaling.setAll(k);
        const y0 = w.pivot.position.y; w.pivot.position.y = y0 - (M.lift || 0);
        modFx.wheels.push({ w: w, m: m || { dispose: function () { w.spin.scaling.setAll(1); } }, orig: orig, y0: y0 });
        window.__modDbg = { n: modelWheels.length, r: w.r, R: R, orig: orig.length, spinKids: w.spin.getChildren().length, pos: [w.pivot.position.x, w.pivot.position.y, w.pivot.position.z], m: !!m, mv: m ? m.getTotalVertices() : 0 };
      });
    }
    carBody.position.y = modBaseY();
    // neon under the car
    if (modFx.neon) { modFx.neon.dispose(); modFx.neon = null; }
    if (M.neon) {
      const g = BABYLON.MeshBuilder.CreateGround("neon", { width: (carDims ? carDims.W : 1.9) * 1.9, height: (carDims ? carDims.L : 4.6) * 1.35 }, scene);
      const nm = new BABYLON.StandardMaterial("neonM", scene); nm.diffuseColor = BABYLON.Color3.Black(); nm.emissiveColor = hex(M.neon); nm.opacityTexture = neonTex(); nm.disableLighting = true; nm.alphaMode = BABYLON.Engine.ALPHA_ADD; nm.zOffset = -2;
      g.material = nm; g.parent = car; g.position.y = 0.05; g.isPickable = false; modFx.neon = g;
    }
    // police light bar on the roof, strobes in the grille
    if (modFx.police) { modFx.police.forEach(function (m) { m.dispose(); }); modFx.police = null; }
    if (M.police && carDims) {
      const H = carDims.H, mk = function (w, h, d, x, y, z, mt) { const b = BABYLON.MeshBuilder.CreateBox("pol", { width: w, height: h, depth: d }, scene); b.position.set(x, y, z); b.material = mt; b.parent = carBody; return b; };
      const base = mk(carDims.W * 0.62, 0.06, 0.24, 0, H + 0.02, -0.15, MODM.black);
      const r = mk(carDims.W * 0.29, 0.1, 0.2, -carDims.W * 0.155, H + 0.1, -0.15, sirenR), bl = mk(carDims.W * 0.29, 0.1, 0.2, carDims.W * 0.155, H + 0.1, -0.15, sirenB);
      const f1 = mk(0.12, 0.05, 0.03, -0.25, H * 0.48, carDims.L / 2 + 0.01, sirenR), f2 = mk(0.12, 0.05, 0.03, 0.25, H * 0.48, carDims.L / 2 + 0.01, sirenB);
      modFx.police = [base, r, bl, f1, f2];
    }
    // speaker box: two big woofers facing back, behind the rear seats
    if (modFx.speaker) { modFx.speaker.dispose(false, true); modFx.speaker = null; }
    if (M.speaker && carDims) {
      const root = new BABYLON.TransformNode("spk", scene); root.parent = carBody; root.position.set(0, carDims.H * 0.42, -carDims.L / 2 + Math.min(1, carDims.L * 0.2));
      const box = BABYLON.MeshBuilder.CreateBox("spkB", { width: carDims.W * 0.66, height: 0.48, depth: 0.4 }, scene); box.material = MODM.black; box.parent = root;
      [-1, 1].forEach(function (sd) {
        const ring = BABYLON.MeshBuilder.CreateTorus("spkR", { diameter: 0.36, thickness: 0.04, tessellation: 24 }, scene); ring.rotation.x = Math.PI / 2; ring.position.set(sd * carDims.W * 0.16, 0, -0.21); ring.material = MODM.chrome; ring.parent = root;
        const cone = BABYLON.MeshBuilder.CreateCylinder("spkC", { diameterTop: 0.08, diameterBottom: 0.34, height: 0.08, tessellation: 24 }, scene); cone.rotation.x = -Math.PI / 2; cone.position.set(sd * carDims.W * 0.16, 0, -0.2); cone.material = MODM.cone; cone.parent = root;
        const led = BABYLON.MeshBuilder.CreateTorus("spkL", { diameter: 0.4, thickness: 0.015, tessellation: 24 }, scene); led.rotation.x = Math.PI / 2; led.position.set(sd * carDims.W * 0.16, 0, -0.215); led.parent = root;
        const lm = new BABYLON.StandardMaterial("spkLM", scene); lm.emissiveColor = M.neon ? hex(M.neon) : new BABYLON.Color3(0.9, 0.9, 0.2); lm.disableLighting = true; led.material = lm;
      });
      modFx.speaker = root;
    }
  }
  function modTick(dt) {
    modFx.t += dt;
    if (modFx.police) { const on = Math.floor(modFx.t * 6) % 2 === 0; sirenR.emissiveColor.set(on ? 1 : 0.1, 0, 0); sirenB.emissiveColor.set(0, on ? 0.02 : 0.2, on ? 0.15 : 1); }
    if (modFx.neon) modFx.neon.material.alpha = 0.85 + Math.sin(modFx.t * 3) * 0.1;
    if (modFx.speaker && save.radio) { const s = 1 + Math.max(0, Math.sin(modFx.t * 13)) * 0.03; modFx.speaker.scaling.set(s, s, 1); }
  }
  function applyMods() {
    const M = save.mod;
    const prim = carMats.primary || carMats.wigeon || carMats.body || carMats.paint;
    if (prim && M.paint) {
      prim.albedoTexture = null;
      prim.albedoColor = hex(M.paint);
      // factory metallic paint: coloured metal flake base under a thick glossy clear coat
      prim.metallic = 0.55; prim.roughness = 0.3;
      if (prim.clearCoat) { prim.clearCoat.isEnabled = true; prim.clearCoat.intensity = 1; prim.clearCoat.roughness = 0.015; }
      try { carRefl(prim); } catch (e) { /* */ }
    }
    ["roda.0", "roda.1"].forEach(function (n) { const mt = carMats[n]; if (mt && M.rim && n === "roda.1") { mt.albedoTexture = null; mt.albedoColor = hex(M.rim); mt.metallic = 0.9; mt.roughness = 0.25; } });
    ["glass", "glass.001"].forEach(function (n) {
      const mt = carMats[n]; if (!mt) return;
      mt.alpha = 0.35 + M.tint * 0.6;
      mt.albedoColor = new BABYLON.Color3(0.25 * (1 - M.tint), 0.28 * (1 - M.tint), 0.3 * (1 - M.tint));
      mt.transparencyMode = 2;
    });
    // paint on other car models: the body paint material
    if (M.paint && !prim) Object.keys(carMats).forEach(function (n) {
      if (!/car_?paint|carpaint|body_?paint|_paint|^paint|exterior_?paint|paint_material|primary/i.test(n) || /glass|interior|caliper|light/i.test(n)) return;
      const mt = carMats[n]; mt.albedoTexture = null; mt.albedoColor = hex(M.paint); if (mt.metallic !== undefined) { mt.metallic = 0.6; mt.roughness = 0.25; }
    });
    // window tint on any model
    if (M.tint) Object.keys(carMats).forEach(function (n) { if (!/glass|window|windscreen|kaca/i.test(n) || /light|lamp|head|tail/i.test(n)) return; const mt = carMats[n]; mt.alpha = Math.max(mt.alpha || 0.3, 0.35 + M.tint * 0.6); if (mt.albedoColor) mt.albedoColor = new BABYLON.Color3(0.05, 0.05, 0.06); });
    try { applyExtraMods(); } catch (e) { console.warn("mods", e); }
  }
  // ---------- Car shop (garage style): category filters, card list, the car turning in the showroom, stats, buy / drive / tuning ----------
  const SUV_IDS = ["gladi20", "ranger", "rangergt", "black", "scorp", "scorpneon", "thar3", "tharjaat", "safar", "fortun", "fortun21", "fortunmod", "fortunblk", "gwagon", "gblack", "brabx", "escal", "rrs", "rr23", "rrs18", "def130", "lc300", "yuk", "yukd", "raptr", "gladi", "cybt", "cyberx", "carni", "pdraptor", "bolerom"];
  const BIG_IDS = ["vhbus", "wbus", "coachx", "tanker", "wfire", "wambu", "carryv", "wcab", "wpatrol", "pdcharger"];
  const SEDAN_IN_HYPER = ["fl5", "gryaris", "contgt", "bacalar", "batur", "a6", "royales", "royalew", "gt", "ctsv", "zebra", "m3t", "plaid", "pole1", "rangergt"];
  function vtype(c) {
    if (c.bike) return "bike";
    if (BIG_IDS.indexOf(c.id) >= 0) return "big";
    if (SUV_IDS.indexOf(c.id) >= 0) return "suv";
    const H = W.dealers.find(function (d) { return d.id === "hyper"; });
    if (H && H.cars.indexOf(c.id) >= 0 && SEDAN_IN_HYPER.indexOf(c.id) < 0) return "super";
    return "car";
  }
  function rarity(c) {
    if (c.cur === "dia") return { n: "MYTHIC", col: "#b3121a", bg: "linear-gradient(160deg,#c3232b,#5a0b0f)" };
    const p = c.price || 0;
    if (p >= 250000) return { n: "LEGENDARY", col: "#ffb52e", bg: "linear-gradient(160deg,#d99a2b,#6b4310)" };
    if (p >= 80000) return { n: "EPIC", col: "#b07cff", bg: "linear-gradient(160deg,#7b4ad6,#33195f)" };
    if (p >= 25000) return { n: "RARE", col: "#5aa8ff", bg: "linear-gradient(160deg,#2f6fd8,#102a5c)" };
    return { n: "COMMON", col: "#7fe07a", bg: "linear-gradient(160deg,#2f9a4a,#0f3d1d)" };
  }
  const TYPE_ICON = {
    super: "<svg viewBox='0 0 64 32'><path d='M4 22 L10 16 L24 12 L40 12 L52 17 L60 19 L60 24 L4 24 Z' fill='currentColor'/><circle cx='16' cy='24' r='5' fill='#111' stroke='currentColor' stroke-width='2'/><circle cx='49' cy='24' r='5' fill='#111' stroke='currentColor' stroke-width='2'/></svg>",
    car: "<svg viewBox='0 0 64 32'><path d='M4 23 L6 17 L16 15 L22 8 L42 8 L50 15 L60 17 L60 24 L4 24 Z' fill='currentColor'/><circle cx='16' cy='24' r='5' fill='#111' stroke='currentColor' stroke-width='2'/><circle cx='48' cy='24' r='5' fill='#111' stroke='currentColor' stroke-width='2'/></svg>",
    suv: "<svg viewBox='0 0 64 32'><path d='M4 24 L4 15 L12 13 L16 5 L50 5 L56 13 L60 14 L60 24 Z' fill='currentColor'/><circle cx='16' cy='24' r='6' fill='#111' stroke='currentColor' stroke-width='2'/><circle cx='48' cy='24' r='6' fill='#111' stroke='currentColor' stroke-width='2'/></svg>",
    bike: "<svg viewBox='0 0 64 32'><circle cx='14' cy='22' r='8' fill='none' stroke='currentColor' stroke-width='3'/><circle cx='50' cy='22' r='8' fill='none' stroke='currentColor' stroke-width='3'/><path d='M14 22 L26 12 L40 12 L50 22 M30 12 L36 6 L46 8 M24 12 L20 6 L28 6' fill='none' stroke='currentColor' stroke-width='3'/></svg>",
    big: "<svg viewBox='0 0 64 32'><path d='M2 24 L2 4 L46 4 L46 24 Z M48 10 L56 10 L62 17 L62 24 L48 24 Z' fill='currentColor'/><circle cx='12' cy='25' r='5' fill='#111' stroke='currentColor' stroke-width='2'/><circle cx='36' cy='25' r='5' fill='#111' stroke='currentColor' stroke-width='2'/><circle cx='54' cy='25' r='5' fill='#111' stroke='currentColor' stroke-width='2'/></svg>"
  };
  const NO_THUMB = { civi: 1, cyberx: 1, m3e46: 1 };
  const icMask = function (k) { return "<i class='gic2' style='-webkit-mask-image:url(assets/thumbs/ic_" + k + ".png);mask-image:url(assets/thumbs/ic_" + k + ".png)'></i>"; };
  const RIFLE = "<svg viewBox='0 0 64 24' width='34' height='14'><path fill='currentColor' d='M2 10h30l3-3h9v3h18v3H46l-2 2h-6l-2 6h-6l2-6H22l-6 3H6l2-5H2z'/></svg>";
  const TYPE_NAME = { super: "SUPERCAR", car: "CAR", suv: "SUV / 4x4", big: "TRUCK & BUS", bike: "MOTORBIKE" };
  const gs = { open: false, sel: null, node: null, nodeC: null, cat: "all", rot: 2.1, drag: null, tok: 0, thumbs: {}, el: null };
  save.fav = save.fav || {};
  // cheapest first, then more and more expensive (diamond cars at the end)
  function priceKey(c) { return c.cur === "dia" ? 1e7 + (c.price || 0) : (c.price || 0); }
  function byPrice(a, b) { return priceKey(a) - priceKey(b); }
  function gsList() {
    return CARS.slice().sort(byPrice).filter(function (c) {
      if (c.id === "black" || c.id === "ranger") { if (save.cars.indexOf(c.id) < 0) return false; }
      if (gs.cat === "all") return true;
      if (gs.cat === "own") return save.cars.indexOf(c.id) >= 0;
      return vtype(c) === gs.cat;
    });
  }
  function gsBuild() {
    const el = gs.el = document.createElement("div"); el.id = "gshop";
    el.innerHTML = "<div class='gtop'><span class='gback' id='gsBack'>◁</span><div><small>CARS</small><b id='gsTitle'>ALL</b></div><span class='gsp'></span><span class='cur'><i class='coin'></i><b id='gsGold'></b></span><span class='cur'><i>💎</i><b id='gsDia'></b></span></div>" +
      "<div class='grail'><span data-sec='cars' class='on'>" + icMask("super") + "</span><span data-sec='clothes'>👕</span><span data-sec='guns'>" + RIFLE + "</span><span data-sec='estate'>🏠</span><span data-sec='crates'>🎁</span></div>" +
      "<div class='gfilt'>" + [["all", "ALL"], ["own", "✔"], ["super", icMask("super")], ["car", icMask("car")], ["suv", icMask("suv")], ["bike", icMask("bike")], ["big", icMask("big")]].map(function (f) { return "<span data-cat='" + f[0] + "'>" + f[1] + "</span>"; }).join("") + "</div>" +
      "<div class='glist' id='gsList'></div>" +
      "<div class='ginfo' id='gsInfo'></div><div class='gload' id='gsLoad'>Loading…</div>" +
      "<div class='gpaint' id='gsPaint'></div>" +
      "<div class='gbtns' id='gsBtns'></div><div class='gdrag' id='gsDrag'></div>";
    (document.body).appendChild(el);
    el.querySelector("#gsBack").onclick = closeGarageShop;
    el.querySelectorAll("[data-cat]").forEach(function (b) { const go = function (e) { if (e) { e.preventDefault(); e.stopPropagation(); } gs.cat = b.dataset.cat; gsRender(); const L = gsList(); if (L.length && L.indexOf(gs.sel) < 0) gsSelect(L[0]); }; b.addEventListener("pointerdown", go); });   // pointerdown: taps on phones always work
    el.querySelectorAll("[data-sec]").forEach(function (b) { b.onpointerdown = function (e) { e.preventDefault(); e.stopPropagation(); const s2 = b.dataset.sec; if (s2 === "cars") return; closeGarageShop(); if (s2 === "clothes") openWardrobe(); else if (s2 === "guns") openShop(); else if (s2 === "estate") openEstate(); else openCrates(); }; });
    const dg = el.querySelector("#gsDrag");
    const down = function (x) { gs.drag = x; }, move = function (x) { if (gs.drag === null) return; gs.rot -= (x - gs.drag) * 0.012; gs.drag = x; }, up = function () { gs.drag = null; };
    dg.addEventListener("touchstart", function (e) { down(e.touches[0].clientX); }, { passive: true }); dg.addEventListener("touchmove", function (e) { move(e.touches[0].clientX); }, { passive: true }); dg.addEventListener("touchend", up);
    dg.addEventListener("mousedown", function (e) { down(e.clientX); }); window.addEventListener("mousemove", function (e) { move(e.clientX); }); window.addEventListener("mouseup", up);
  }
  function openGarageShop() {
    if (!gs.el) gsBuild();
    gs.open = true; gs.el.style.display = "block"; startEl.style.display = "none";
    try { carBody.setEnabled(false); } catch (e) { /* */ }
    const list = gsList(); gsRender();
    gsSelect(gs.sel && list.indexOf(gs.sel) >= 0 ? gs.sel : (CARS.find(function (c) { return c.id === save.car; }) || list[0]));
  }
  function closeGarageShop() {
    gs.open = false; gs.tok++;
    if (gs.el) gs.el.style.display = "none";
    if (gs.node) { dispFree(gs.nodeC, gs.node); gs.node = null; }
    try { carBody.setEnabled(true); } catch (e) { /* */ }
    if (inMenu) startEl.style.display = "block";
    updateMoneyUI();
  }
  function gsRender() {
    const el = gs.el; if (!el) return;
    el.querySelectorAll("[data-cat]").forEach(function (b) { b.classList.toggle("on", b.dataset.cat === gs.cat); });
    el.querySelector("#gsTitle").textContent = gs.cat === "all" ? "ALL" : gs.cat === "own" ? "MY CARS" : gs.cat === "fav" ? "FAVORITES" : TYPE_NAME[gs.cat];
    el.querySelector("#gsGold").textContent = Math.floor(save.gold).toLocaleString(); el.querySelector("#gsDia").textContent = save.dia;
    const L = el.querySelector("#gsList"); L.innerHTML = "";
    const list = gsList();
    if (!list.length) L.innerHTML = "<div class='gempty'>" + (gs.cat === "fav" ? "No favorite cars" : "No cars") + "</div>";
    list.forEach(function (c) {
      const r = rarity(c), own = save.cars.indexOf(c.id) >= 0, d = document.createElement("div");
      d.className = "gcard" + (gs.sel === c ? " sel" : "") + (save.car === c.id ? " use" : "");
      d.style.background = r.bg;
      d.innerHTML = (NO_THUMB[c.id] ? "<div class='gsil'>" + TYPE_ICON[vtype(c)] + "</div>" : "<img loading='lazy' src='assets/thumbs/" + c.id + ".webp'>") +
        "<span class='glv'>LV " + Math.max(1, Math.round((c.speed || 1) * 4 - 3)) + "</span>" + (own ? "<span class='gok'>✔</span>" : "<span class='gpr'>" + (c.cur === "dia" ? "💎 " + c.price : "🪙 " + (c.price || 0).toLocaleString()) + "</span>") + "";
      d.onclick = function () { gsSelect(c); };
      L.appendChild(d);
    });
  }
  function bar(v, max) { return "<i><u style='width:" + Math.round(Math.max(4, Math.min(100, v / max * 100))) + "%'></u></i>"; }
  function gsSelect(c) {
    if (!c) return;
    gs.sel = c; gsRender();
    const r = rarity(c), own = save.cars.indexOf(c.id) >= 0, t = vtype(c);
    const sp = Math.round(170 * (c.speed || 1)), ac = Math.round(60 * (c.accel || 1)), hd = Math.round(80 * (c.grip || 1));
    const br = Math.round(70 + 40 * (c.grip || 1)), du = Math.round((c.len || 4.6) * 260), ca = t === "big" ? 2000 : t === "suv" ? 700 : t === "super" ? 150 : t === "bike" ? 40 : 350;
    gs.el.querySelector("#gsInfo").innerHTML = "<b>" + TYPE_NAME[t] + "</b><small style='color:" + r.col + "'>" + r.n + "</small>" +
      "<div class='gst'><span>Speed</span><em>" + sp + "</em>" + bar(sp, 300) + "<span>Braking</span><em>" + br + "</em>" + bar(br, 200) +
      "<span>Acceleration</span><em>" + ac + "</em>" + bar(ac, 120) + "<span>Durability</span><em>" + du + "</em>" + bar(du, 3500) +
      "<span>Handling</span><em>" + hd + "</em>" + bar(hd, 150) + "<span>Capacity</span><em>" + ca + "</em>" + bar(ca, 2000) + "</div>";
    const B = gs.el.querySelector("#gsBtns");
    B.innerHTML = (own ? (save.car === c.id ? "<button class='gb gray'>✔ IN USE</button>" : "<button class='gb green' id='gsUse'>🚗 DRIVE</button>") + "<button class='gb yel' id='gsTune'>🔧 TUNING</button>"
        : "<button class='gb yel' id='gsBuy'>" + (c.cur === "dia" ? "💎 " + c.price : "🪙 " + (c.price || 0).toLocaleString()) + "</button>");
    const use = B.querySelector("#gsUse"); if (use) use.onclick = function () { save.car = c.id; save.mod = modsFor(c); writeSave(); applyCar(); toast("🚗 Ready to drive"); gsSelect(c); };
    const tune = B.querySelector("#gsTune"); if (tune) tune.onclick = function () { if (save.car !== c.id) { save.car = c.id; save.mod = modsFor(c); writeSave(); applyCar(); } closeGarageShop(); openModify(); };
    const buy = B.querySelector("#gsBuy"); if (buy) buy.onclick = function () {
      if (c.cur === "dia") { if (save.dia < c.price) { toast("Not enough diamonds"); return; } save.dia -= c.price; }
      else { if (save.gold < (c.price || 0)) { toast("Not enough gold"); return; } save.gold -= c.price || 0; }
      save.cars.push(c.id); save.car = c.id; save.mod = modsFor(c); writeSave(); applyCar(); toast("🎉 It's yours!"); gsSelect(c);
    };
    // paint swatches for owned cars (used when you drive it)
    const P = gs.el.querySelector("#gsPaint"); P.innerHTML = "";
    if (own) PAINTS.slice(0, 6).forEach(function (col) { const s2 = document.createElement("span"); s2.style.background = col; const m = modsFor(c); if (m.paint === col) s2.className = "on"; s2.onclick = function () { m.paint = col; writeSave(); if (save.car === c.id) applyCar(); gsSelect(c); }; P.appendChild(s2); });
    // show the car turning in the showroom
    if (gs.nodeC === c && gs.node) return;
    const tok = ++gs.tok; gs.el.querySelector("#gsLoad").style.display = "block";
    if (gs.node) { dispFree(gs.nodeC, gs.node); gs.node = null; gs.nodeC = null; }
    dispSpawn(c, true).then(function (o) {
      if (tok !== gs.tok || !gs.open) { dispFree(c, o.node); return; }
      gs.node = o.node; gs.nodeC = c; o.node.position.set(LOBBY.x, W.groundH(LOBBY.x, LOBBY.z) + 0.02, LOBBY.z); o.node.rotation.y = gs.rot;
      gs.el.querySelector("#gsLoad").style.display = "none";
    }).catch(function () { if (tok === gs.tok) gs.el.querySelector("#gsLoad").textContent = "Could not load"; });
  }
  // smart digital meter (cars and bikes): dark until ENGINE START, then a start-up sweep of the rev needle, then live speed, gear and RPM.
  // The same picture is shown on the HUD and on a screen behind the steering wheel in the cockpit view.
  let bikeUiOn = false, footUiOn = false;
  let bikeMeter = null, bmLast = "", mWasOn = false, mBoot = 0, ckScreen = null, ckTex = null, ckT = 0;
  function meterValues() {
    const kmh = Math.round(Math.abs(st.vF || 0) * 3.6);
    let rpm = Math.max(st.revRpm || 0, (st.rpm || 0.12) * (input.gas ? 1 : 0.8));
    if (!engineOn) rpm = 0;
    if (mBoot > 0) { const k = 1 - mBoot / 1.4; rpm = k < 0.5 ? k * 2 : (1 - k) * 2; }
    const gear = !engineOn ? "-" : (st.vF || 0) < -0.5 ? "R" : kmh < 2 && !input.gas ? "N" : String(st.gear || 1);
    return { kmh: engineOn ? kmh : 0, rpm: Math.max(0, Math.min(1, rpm)), gear: gear };
  }
  function drawCkScreen() {
    if (!ckTex) return;
    const c = ckTex.getContext(), W2 = 512, H2 = 212, v = meterValues();
    c.fillStyle = "#020305"; c.fillRect(0, 0, W2, H2);
    if (!engineOn) { c.fillStyle = "#30343c"; c.font = "700 26px Arial"; c.textAlign = "center"; c.fillText("PRESS ENGINE START", W2 / 2, H2 / 2 + 8); ckTex.update(); return; }
    // rev arc (left) and speed (right), coloured bar like a real digital cluster
    const cx = 150, cy = 150, R = 110;
    c.lineWidth = 16; c.strokeStyle = "#1a2029"; c.beginPath(); c.arc(cx, cy, R, Math.PI * 0.9, Math.PI * 2.1); c.stroke();
    const a1 = Math.PI * 0.9 + v.rpm * Math.PI * 1.2;
    const g = c.createLinearGradient(cx - R, 0, cx + R, 0); g.addColorStop(0, "#22d36b"); g.addColorStop(0.65, "#ffc21a"); g.addColorStop(1, "#ff2a2a");
    c.strokeStyle = g; c.beginPath(); c.arc(cx, cy, R, Math.PI * 0.9, a1); c.stroke();
    c.strokeStyle = "#fff"; c.lineWidth = 4; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a1) * (R - 18), cy + Math.sin(a1) * (R - 18)); c.stroke();
    c.fillStyle = "#9fb3c8"; c.font = "700 16px Arial"; c.textAlign = "center"; c.fillText("x1000 rpm", cx, cy - 30);
    c.fillStyle = "#ffc21a"; c.font = "900 54px Arial"; c.fillText(v.gear, cx, cy + 14);
    c.fillStyle = "#fff"; c.font = "900 92px Arial"; c.textAlign = "right"; c.fillText(String(v.kmh), W2 - 30, 128);
    c.fillStyle = "#8fb7ff"; c.font = "700 20px Arial"; c.fillText("km/h", W2 - 30, 160);
    const fl = typeof fuelNow === "function" ? fuelNow() : 100; c.fillStyle = "#1a2029"; c.fillRect(300, 182, 180, 10); c.fillStyle = fl < 20 ? "#ff3b2a" : "#2fd06a"; c.fillRect(300, 182, 1.8 * fl, 10);
    ckTex.update();
  }
  function ensureCkScreen() {
    const ck = carModel && carModel.cockpit;
    if (!ck || ck.screen) return ck && ck.screen;
    if (!ckTex) { ckTex = new BABYLON.DynamicTexture("ckMeterT", { width: 512, height: 212 }, scene, true); }
    const m = new BABYLON.StandardMaterial("ckMeterM", scene); m.diffuseColor = new BABYLON.Color3(0, 0, 0); m.emissiveTexture = ckTex; m.emissiveColor = new BABYLON.Color3(1, 1, 1); m.disableLighting = true;
    const p = BABYLON.MeshBuilder.CreatePlane("ckMeter", { width: 0.26, height: 0.108 }, scene); p.parent = ck.root; p.position.set(0, 0.115, 0.21); p.rotation.x = -0.18; p.material = m; p.isPickable = false;
    const bezel = BABYLON.MeshBuilder.CreateBox("ckBezel", { width: 0.29, height: 0.13, depth: 0.03 }, scene); bezel.parent = ck.root; bezel.position.set(0, 0.115, 0.228); bezel.rotation.x = -0.18; bezel.material = cockpitMats.hub; bezel.isPickable = false;
    ck.screen = p; ck.bezel = bezel; return p;
  }
  function bikeMeterTick() {
    const on = mode === "car" && !tempCar && !inMenu;
    const ft = mode === "foot" && !inMenu;
    if (ft !== footUiOn) { footUiOn = ft; document.body.classList.toggle("footUI", ft); if (ft) setTimeout(function () { const j = document.getElementById("joy"), k = document.getElementById("knob"); if (j && k && j.clientWidth) { const o = (j.clientWidth - k.offsetWidth) / 2; k.style.left = o + "px"; k.style.top = o + "px"; } }, 50); }
    const bk = on && isBike();
    if (bk !== bikeUiOn) {
      bikeUiOn = bk;
      const wb = document.getElementById("wheelieBtn"), g = document.getElementById("gas");
      if (wb) wb.style.display = bk ? "" : "none";
      if (g) { const sp = g.querySelector("span"); if (sp) sp.textContent = bk ? "THROTTLE" : "GAS"; }
      document.body.classList.toggle("bikeUI", bk);
      if (wb) wb.innerHTML = "<span style='font-size:20px;line-height:1'>🏍</span><b style='font-size:9px'>WHEELIE</b>";
      try { applySteerMode(); } catch (e) { }
    }
    if (engineOn && !mWasOn && on) mBoot = 1.4;            // the needle sweeps up and back when you start the engine
    mWasOn = engineOn;
    if (mBoot > 0) mBoot = Math.max(0, mBoot - engine.getDeltaTime() / 1000);
    // cockpit screen
    const fp = on && CAM_MODES[camMode].fp;
    
    if (!bikeMeter) {
      if (!on) return;
      bikeMeter = buildMeter();
    }
    bikeMeter.style.display = on ? "block" : "none";
    const dash = document.getElementById("dash"); if (dash) dash.style.visibility = on ? "hidden" : "";
    if (!on) return;
    const v = meterValues(), seg = Math.round(v.rpm * 200), fl = Math.round(typeof fuelNow === "function" ? fuelNow() : 100);
    const key = v.kmh + "|" + seg + "|" + v.gear + "|" + engineOn + "|" + fl;
    if (key === bmLast) return; bmLast = key;
    const q = function (id) { return bikeMeter.querySelector("#" + id); };
    q("mOff").style.display = engineOn ? "none" : "";
    q("mAll").style.opacity = engineOn ? "1" : "0.45";
    q("mArc").setAttribute("stroke-dasharray", (METER_LEN * Math.min(v.rpm, 0.875)).toFixed(1) + " 999");
    q("mRed").setAttribute("stroke-dasharray", (v.rpm > 0.875 ? METER_LEN * (v.rpm - 0.875) : 0).toFixed(1) + " 999");
    q("mNeedle").setAttribute("transform", "rotate(" + (-135 + v.rpm * 270).toFixed(1) + " 100 100)");
    q("mSpd").textContent = v.kmh; q("mGear").textContent = v.gear;
    q("mGear").setAttribute("fill", v.rpm > 0.875 ? "#ff4a3a" : "#ffd23a");
    q("mFuel").setAttribute("width", (0.6 * fl).toFixed(1)); q("mFuel").setAttribute("fill", fl < 20 ? "#ff3b2a" : "#40d8ff");
    // RPM lights on the steering wheel: green, yellow, then red near the limiter
    const lit = Math.round(v.rpm * 8);
    for (let i = 0; i < 8; i++) { const L = document.getElementById("wLed" + i); if (L) L.setAttribute("fill", i < lit ? (i < 4 ? "#3cff6a" : i < 6 ? "#ffd23a" : "#ff3b2a") : "#26262b"); }
  }
  // transparent RPM meter: rings, numbers and needle only, so the road shows through it
  const METER_LEN = 84 * Math.PI * 1.5;
  function buildMeter() {
    const el = document.createElement("div"); el.id = "bikeMeter";
    el.style.cssText = "position:absolute;left:50%;bottom:2px;transform:translateX(-50%);width:190px;height:166px;z-index:5;pointer-events:none";
    const pt = function (deg, r) { const a = deg * Math.PI / 180; return [100 + Math.cos(a) * r, 100 + Math.sin(a) * r]; };
    const arcD = function (d0, d1, r) { const p0 = pt(d0, r), p1 = pt(d1, r); return "M" + p0[0].toFixed(1) + " " + p0[1].toFixed(1) + " A" + r + " " + r + " 0 " + (d1 - d0 > 180 ? 1 : 0) + " 1 " + p1[0].toFixed(1) + " " + p1[1].toFixed(1); };
    let ticks = "";
    for (let i = 0; i <= 8; i++) {
      const dg = 135 + i * 33.75, a = pt(dg, 92), b2 = pt(dg, 79), t = pt(dg, 66), red = i >= 7;
      ticks += "<line x1='" + a[0].toFixed(1) + "' y1='" + a[1].toFixed(1) + "' x2='" + b2[0].toFixed(1) + "' y2='" + b2[1].toFixed(1) + "' stroke='" + (red ? "#ff3b2a" : "#fff") + "' stroke-width='3.5' stroke-linecap='round'/>";
      ticks += "<text x='" + t[0].toFixed(1) + "' y='" + (t[1] + 5).toFixed(1) + "' text-anchor='middle' class='mT' fill='" + (red ? "#ff5a4a" : "#fff") + "'>" + i + "</text>";
      if (i < 8) { const m1 = pt(dg + 16.9, 92), m2 = pt(dg + 16.9, 85); ticks += "<line x1='" + m1[0].toFixed(1) + "' y1='" + m1[1].toFixed(1) + "' x2='" + m2[0].toFixed(1) + "' y2='" + m2[1].toFixed(1) + "' stroke='rgba(255,255,255,.7)' stroke-width='2'/>"; }
    }
    el.innerHTML = "<svg viewBox='0 0 200 175' width='190' height='166' style='overflow:visible'>" +
      "<style>.mT{font:800 13px Arial;paint-order:stroke;stroke:rgba(0,0,0,.75);stroke-width:3px}.mB{font-family:Arial;font-weight:900;paint-order:stroke;stroke:rgba(0,0,0,.7)}</style>" +
      "<g id='mAll'>" +
      "<path d='" + arcD(135, 405, 84) + "' fill='none' stroke='rgba(0,0,0,.35)' stroke-width='12'/>" +
      "<path d='" + arcD(135, 405, 84) + "' fill='none' stroke='rgba(255,255,255,.22)' stroke-width='8'/>" +
      "<path d='" + arcD(371.25, 405, 84) + "' fill='none' stroke='rgba(255,59,42,.45)' stroke-width='8'/>" +
      "<path id='mArc' d='" + arcD(135, 405, 84) + "' fill='none' stroke='#40d8ff' stroke-width='8' stroke-linecap='round' stroke-dasharray='0 999'/>" +
      "<path id='mRed' d='" + arcD(371.25, 405, 84) + "' fill='none' stroke='#ff3b2a' stroke-width='8' stroke-dasharray='0 999'/>" +
      ticks +
      "<g id='mNeedle' transform='rotate(-135 100 100)'><line x1='100' y1='108' x2='100' y2='28' stroke='rgba(0,0,0,.5)' stroke-width='6' stroke-linecap='round'/><line x1='100' y1='108' x2='100' y2='28' stroke='#ff3b2a' stroke-width='3.5' stroke-linecap='round'/></g>" +
      "<circle cx='100' cy='100' r='7' fill='#1a1c22' stroke='#40d8ff' stroke-width='2.5'/>" +
      "<text id='mGear' x='100' y='76' text-anchor='middle' class='mB' style='font-size:22px;stroke-width:3px' fill='#ffd23a'>N</text>" +
      "<text x='100' y='90' text-anchor='middle' style='font:700 8px Arial;fill:#fff;opacity:.85'>RPM x1000</text>" +
      "<text id='mSpd' x='100' y='145' text-anchor='middle' class='mB' style='font-size:42px;stroke-width:4px' fill='#fff'>0</text>" +
      "<text x='100' y='160' text-anchor='middle' class='mB' style='font-size:10px;stroke-width:2.5px' fill='#40d8ff'>KM/H</text>" +
      "<rect x='70' y='166' width='60' height='4' rx='2' fill='rgba(0,0,0,.45)'/><rect id='mFuel' x='70' y='166' width='60' height='4' rx='2' fill='#40d8ff'/>" +
      "</g><text id='mOff' x='100' y='118' text-anchor='middle' class='mB' style='font-size:12px;stroke-width:3px' fill='#9aa3ad'>ENGINE OFF</text></svg>";
    (document.getElementById("wrap") || document.body).appendChild(el);
    return el;
  }
  function gsTick(dt) {
    if (!gs.open || !gs.node) return;
    if (gs.drag === null) gs.rot += dt * 0.3;
    gs.node.rotation.y = gs.rot;
  }
  function openModify() {
    const M = save.mod;
    function sw(list, cur, key, price) {
      return list.map(function (c) { return "<span class='swatch" + (c === cur ? " on" : "") + "' data-k='" + key + "' data-c='" + c + "' data-p='" + price + "' style='background:" + c + "'></span>"; }).join("");
    }
    info("🔧 Modify Car", "<div class='row'><span><b>Paint</b> · 🪙300</span></div>" + sw(PAINTS, M.paint, "paint", 300) +
      "<div class='row'><span><b>Alloy rims</b> · 🪙400</span></div>" + sw(["#c9ccd1", "#1a1a1a", "#c8a24a", "#b3121a", "#1b3fa8"], M.rim, "rim", 400) +
      "<div class='row'><span><b>Window tint</b> · 🪙200</span><span><button data-t='0'>0%</button> <button data-t='0.5'>50%</button> <button data-t='0.9'>90%</button></span></div>" +
      "<div class='row'><span><b>Lowered suspension</b> · 🪙250</span><span><button data-l='0'>Normal</button> <button data-l='0.05'>Low</button> <button data-l='0.1'>Very low</button></span></div>" +
      "<div class='row'><span><b>Alloy wheels</b> · 🪙600 · all 4 wheels</span></div><div style='display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 8px'>" + Object.keys(WHEEL_STYLES).map(function (k) { return "<button data-w='" + k + "'" + ((M.wheel || "stock") === k ? " style='outline:2px solid #ffd54a'" : "") + ">" + WHEEL_STYLES[k] + "</button>"; }).join("") + "</div>" +
      "<div class='row'><span><b>Wheel size</b> · 🪙400</span><span><button data-ws='0.9'>Small</button> <button data-ws='1'>Normal</button> <button data-ws='1.12'>Big</button> <button data-ws='1.25'>Huge</button></span></div>" +
      "<div class='row'><span><b>Lift kit (off-road)</b> · 🪙400</span><span><button data-li='0'>Normal</button> <button data-li='0.06'>+6 cm</button> <button data-li='0.14'>+14 cm</button></span></div>" +
      "<div class='row'><span><b>Neon underglow</b> · 🪙500</span></div>" + sw(["#2aa8ff", "#ff2a4d", "#2aff7a", "#a63cff", "#ffffff"], M.neon, "neon", 500) + "<div class='row'><span></span><span><button data-n='off'>Neon off</button></span></div>" +
      "<div class='row'><span><b>🚨 Police lights</b> · 🪙800</span><span><button data-p='1'>ON</button> <button data-p='0'>OFF</button></span></div>" +
      "<div class='row'><span><b>🔊 Speaker box</b> · 🪙700</span><span><button data-s='1'>ON</button> <button data-s='0'>OFF</button></span></div>" +
      (usingModel ? "" : "<small>Shown after the car model loads</small>"));
    const box = document.getElementById("minfoB");
    function pay(p) { if (save.gold < p) { toast("Not enough gold"); return false; } save.gold -= p; return true; }
    box.querySelectorAll(".swatch").forEach(function (e) { e.onclick = function () { if (!pay(+e.dataset.p)) return; M[e.dataset.k] = e.dataset.c; writeSave(); applyMods(); openModify(); }; });
    box.querySelectorAll("[data-t]").forEach(function (e) { e.onclick = function () { if (!pay(200)) return; M.tint = +e.dataset.t; writeSave(); applyMods(); }; });
    box.querySelectorAll("[data-l]").forEach(function (e) { e.onclick = function () { if (!pay(250)) return; M.low = +e.dataset.l; writeSave(); applyMods(); }; });
    box.querySelectorAll("[data-w]").forEach(function (e) { e.onclick = function () { if (!pay(600)) return; M.wheel = e.dataset.w; writeSave(); applyMods(); openModify(); }; });
    box.querySelectorAll("[data-ws]").forEach(function (e) { e.onclick = function () { if (!pay(400)) return; M.wsize = +e.dataset.ws; writeSave(); applyMods(); }; });
    box.querySelectorAll("[data-li]").forEach(function (e) { e.onclick = function () { if (!pay(400)) return; M.lift = +e.dataset.li; writeSave(); applyMods(); }; });
    box.querySelectorAll("[data-n]").forEach(function (e) { e.onclick = function () { M.neon = null; writeSave(); applyMods(); openModify(); }; });
    box.querySelectorAll("[data-p]").forEach(function (e) { e.onclick = function () { if (e.dataset.p === "1" && !pay(800)) return; M.police = e.dataset.p === "1"; writeSave(); applyMods(); }; });
    box.querySelectorAll("[data-s]").forEach(function (e) { e.onclick = function () { if (e.dataset.s === "1" && !pay(700)) return; M.speaker = e.dataset.s === "1"; writeSave(); applyMods(); }; });
  }

  // ---------- Wardrobe ----------
  function openWardrobe() {
    const L = save.look;
    function sw(list, key) { return list.map(function (c) { return "<span class='swatch" + (c === L[key] ? " on" : "") + "' data-k='" + key + "' data-c='" + c + "' style='background:" + c + "'></span>"; }).join(""); }
    info("👕 Wardrobe", "<div class='row'><span><b>Player</b></span><span><button data-h='aarav'>Aarav</button> <button data-h='kabir'>Kabir</button> <button data-h='ananya'>Ananya 👧</button> <button data-h='boy'>Boy</button> <button data-h='soldier'>Soldier</button></span></div>" +
      "<div class='row'><span><b>Character</b></span><span><button data-g='0'>Male</button> <button data-g='1'>Female</button></span></div>" +
      "<div class='row'><span><b>Shirt / Jacket</b> · 🪙150</span></div>" + sw(["#14474f", "#0b0b0d", "#f2f2f2", "#b3121a", "#e8b10f", "#2d5a27", "#7a2fd0", "#d9a5b3"], "shirt") +
      "<div class='row'><span><b>Pant</b> · 🪙150</span></div>" + sw(["#1f294d", "#0b0b0d", "#6b5a45", "#8c9196", "#f2f2f2"], "jeans") +
      "<div class='row'><span><b>Hair</b> · free</span></div>" + sw(["#100c0a", "#5a3a1e", "#c9a35c", "#8a1f1f", "#e6e6e6"], "hair") +
      "<div class='row'><span><b>Skin</b> · free</span></div>" + sw(["#f0c8a8", "#d8a47f", "#b8856a", "#8d5a3c", "#5c3a24"], "skin"));
    const box = document.getElementById("minfoB");
    box.querySelectorAll(".swatch").forEach(function (e) {
      e.onclick = function () {
        const k = e.dataset.k, paid = k === "shirt" || k === "jeans";
        if (paid) { if (save.gold < 150) { toast("Not enough gold"); return; } save.gold -= 150; }
        L[k] = e.dataset.c; writeSave(); applyLook(); openWardrobe();
      };
    });
    box.querySelectorAll("[data-h]").forEach(function (e) { e.onclick = function () { const hk = e.dataset.h; save.look.hero = hk; writeSave(); if (BODIES[hk]) { if (boy.ready && boy.key === hk) setHeroBody(true); else if (hero.ready) loadBoy(hk); } else setHeroBody(false); toast("Player: " + (BODIES[hk] ? BODIES[hk].name : "Soldier")); }; });
    box.querySelectorAll("[data-g]").forEach(function (e) { e.onclick = function () { L.girl = e.dataset.g === "1"; writeSave(); applyLook(); }; });
  }
  document.getElementById("m_wardrobe").addEventListener("click", openWardrobe);

  // ---------- Crates (loot boxes paid with diamonds) ----------
  function openCrates() {
    info("🎁 Crates", "<div class='row'><span><b>Wolf Crate</b><br><small>Win Gold, Diamonds or a Gun</small></span><button id='cr1'>💎 10</button></div>" +
      "<div class='row'><span><b>Gold Crate</b><br><small>Big prize: 1000-5000 Gold</small></span><button id='cr2'>💎 25</button></div><div id='crres' style='text-align:center;font-size:20px;padding:12px'></div>");
    document.getElementById("cr1").onclick = function () { openCrate(10, false); };
    document.getElementById("cr2").onclick = function () { openCrate(25, true); };
  }
  function openCrate(cost, big) {
    const res = document.getElementById("crres");
    if (save.dia < cost) { res.textContent = "Not enough diamonds 💎"; return; }
    save.dia -= cost;
    let msg;
    const r = Math.random();
    const notOwned = Object.keys(WEAPONS).filter(function (k) { return save.guns[k] === undefined; });
    if (big) { const g = 1000 + Math.floor(Math.random() * 40) * 100; save.gold += g; msg = "🪙 " + g + " Gold!"; }
    else if (r < 0.15 && notOwned.length) { const k = pick(notOwned); save.guns[k] = WEAPONS[k].mag * 2; msg = "🔫 " + WEAPONS[k].name + " won!"; }
    else if (r < 0.3) { const d = 5 + Math.floor(Math.random() * 16); save.dia += d; msg = "💎 " + d + " Diamond!"; }
    else { const g = 200 + Math.floor(Math.random() * 18) * 100; save.gold += g; msg = "🪙 " + g + " Gold!"; }
    writeSave();
    let n = 0;
    const spin = ["🎁", "✨", "🎁", "💫"];
    const iv = setInterval(function () { res.textContent = spin[n++ % 4]; if (n > 8) { clearInterval(iv); res.textContent = msg; crashSound(0.1); } }, 120);
    updateMoneyUI();
  }
  document.getElementById("m_crates").addEventListener("click", openCrates);

  // ---------- Daily reward ----------
  function openDaily() {
    const now = Date.now(), last = save.lastDaily || 0;
    const day = ((save.dailyDay || 0) % 7) + 1;
    const ready = now - last > 20 * 3600 * 1000;
    let h = "<div style='display:flex;gap:6px;flex-wrap:wrap'>";
    for (let d = 1; d <= 7; d++) h += "<div class='card' style='width:62px;text-align:center" + (d === day && ready ? ";border-color:#ffd24a" : "") + "'>Day " + d + "<br>" + (d === 7 ? "💎10" : "🪙" + d * 200) + "</div>";
    h += "</div><br>" + (ready ? "<button id='dclaim'>CLAIM 🎁</button>" : "<small>Next reward in " + Math.ceil((20 * 3600 * 1000 - (now - last)) / 3600000) + " hours</small>");
    info("📅 Daily Reward", h);
    const b = document.getElementById("dclaim");
    if (b) b.onclick = function () {
      if (day === 7) save.dia += 10; else save.gold += day * 200;
      save.dailyDay = day; save.lastDaily = Date.now(); writeSave();
      toast("Day " + day + " reward collected! 🎁"); openDaily();
      updateMoneyUI();
    };
  }
  document.getElementById("m_daily").addEventListener("click", openDaily);

  // ---------- Safe zone around the showroom ----------
  const zoneEl = document.getElementById("zone");
  let inSafe = false;
  function updateZone() {
    const p = me();
    const s2 = Math.hypot(p.x - W.showroom.x, p.z - W.showroom.z) < 75;
    if (s2 !== inSafe) { inSafe = s2; zoneEl.style.display = s2 && !inMenu ? "block" : "none"; if (!inMenu) toast(s2 ? "🛡 You are in the safe zone" : "You left the safe zone"); }
    if (inMenu) zoneEl.style.display = "none";
  }

  // ---------- Drone mode ----------
  let drone = null;
  function startDrone() {
    const p = me();
    drone = { x: p.x, y: W.groundH(p.x, p.z) + 25, z: p.z, yaw: mode === "foot" ? footYaw : st.heading };
    camYaw = 0; camPitch = 0.4;
    ["left", "right", "footpad"].forEach(function (id) { document.getElementById(id).style.display = "none"; });
    joy.style.display = "block";
    document.getElementById("dronepad").style.display = "flex";
    toast("🚁 Drone mode");
  }
  function stopDrone() {
    drone = null; camPitch = 0; camYaw = 0;
    document.getElementById("dronepad").style.display = "none";
    setMode(mode);
  }
  let droneUp = 0;
  hold2("dup", function (v) { droneUp = v ? 1 : 0; });
  hold2("ddown", function (v) { droneUp = v ? -1 : 0; });
  document.getElementById("dexit").addEventListener("click", stopDrone);
  function droneCamera(dt) {
    const yaw = drone.yaw + camYaw;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    drone.x += (fx * stick.y + fz * stick.x) * 22 * dt;
    drone.z += (fz * stick.y - fx * stick.x) * 22 * dt;
    drone.y = Math.max(W.groundH(drone.x, drone.z) + 3, Math.min(400, drone.y + droneUp * 12 * dt));
    camera.position.set(drone.x, drone.y, drone.z);
    camera.setTarget(new BABYLON.Vector3(drone.x + fx * 10, drone.y - Math.max(0.1, camPitch) * 10, drone.z + fz * 10));
    camera.minZ = 0.3;
    lastStream = Math.min(lastStream, clock - 0.4);
  }

  // ---------- Opening cinematic ----------
  let intro = null;
  function playIntro(done) {
    const el = document.getElementById("intro");
    el.style.display = "flex";
    intro = { t: 0, done: done };
    setTimeout(function () { document.getElementById("it1").style.opacity = 1; }, 300);
    setTimeout(function () { document.getElementById("it1").style.opacity = 0; document.getElementById("it2").style.opacity = 1; }, 3200);
    el.onclick = finishIntro;
  }
  function finishIntro() {
    if (!intro) return;
    const d = intro.done; intro = null;
    document.getElementById("intro").style.display = "none";
    d();
  }
  function introCamera(dt) {
    intro.t += dt;
    const t = Math.min(1, intro.t / 8);
    // fly from over the sea, across the city, down to the showroom
    const e = t * t * (3 - 2 * t);
    const P0 = [200, 160, -1300], P1 = [0, 120, -300], P2 = [W.showroom.x + 60, 25, W.showroom.z + 40];
    const a = e < 0.5 ? e * 2 : (e - 0.5) * 2;
    const A = e < 0.5 ? P0 : P1, B = e < 0.5 ? P1 : P2;
    camera.position.set(A[0] + (B[0] - A[0]) * a, A[1] + (B[1] - A[1]) * a, A[2] + (B[2] - A[2]) * a);
    camera.setTarget(new BABYLON.Vector3(W.showroom.x * e, 20 * (1 - e), (W.showroom.z) * e + 200 * (1 - e)));
    camera.fov = 0.9;
    if (intro.t > 9) finishIntro();
  }

  // ---------- Car shop + garage (different cars = different performance and paint) ----------
  const CARS = [
    { id: "ranger", name: "Wolf Ranger", file: "car.glb", len: 4.8, price: 0, cur: "gold", speed: 1, accel: 1, grip: 1, paint: null, desc: "Starter SUV" },
    { id: "hatch", name: "Wolf Hatch", file: "cars/wagonr.glb", len: 3.6, price: 4000, cur: "gold", speed: 0.92, accel: 1.05, grip: 1.05, paint: null, desc: "Small city car" },
    { id: "sedan", name: "Wolf Sedan", file: "cars/superb.glb", len: 4.86, price: 14000, cur: "gold", speed: 1.15, accel: 1.15, grip: 1.1, paint: null, desc: "Luxury sedan" },
    { id: "rsport", name: "Wolf R-Sport", file: "cars/supra.glb", len: 4.5, price: 70000, cur: "gold", speed: 1.32, accel: 1.5, grip: 1.22, paint: null, desc: "Sports car, very fast" },
    { id: "mini", name: "Wolf Mini 800", file: "cars/mini800.glb", len: 3.34, price: 2000, cur: "gold", speed: 0.85, accel: 0.95, grip: 1.0, paint: null, desc: "Classic small car" },
    { id: "gt", name: "Wolf GT Sedan", file: "cars/gtsedan.glb", len: 4.56, price: 20000, cur: "gold", speed: 1.2, accel: 1.25, grip: 1.12, paint: null, desc: "Sporty sedan" },
    { id: "scorp", name: "Wolf Scorp-N", file: "cars/scorpn.glb", len: 4.66, price: 28000, cur: "gold", speed: 1.15, accel: 1.2, grip: 1.1, paint: null, desc: "Big powerful SUV" },
    { id: "f1classic", name: "Wolf F1 Classic", file: "cars/mclarenf1.glb", len: 4.29, price: 400000, cur: "gold", speed: 1.35, accel: 1.35, grip: 1.2, paint: null, desc: "90s legend supercar" },
    { id: "mcoupe", name: "Wolf M-Coupe Wide", file: "cars/m4.glb", len: 4.8, price: 130000, cur: "gold", speed: 1.35, accel: 1.4, grip: 1.22, paint: null, desc: "Widebody sports coupe" },
    { id: "gtrlegend", name: "Wolf GTR Legend", file: "cars/m3gtr.glb", len: 4.5, price: 150000, cur: "gold", speed: 1.4, accel: 1.4, grip: 1.3, paint: null, desc: "Legend in race livery" },
    { id: "nineeleven", name: "Wolf 9-Eleven RS", file: "cars/p911.glb", len: 4.57, price: 190000, cur: "gold", speed: 1.45, accel: 1.5, grip: 1.32, paint: null, desc: "Built for the track" },
    { id: "tourbo", name: "Wolf Tourbo X", file: "cars/tourbillon.glb", len: 4.67, price: 900000, cur: "gold", speed: 1.6, accel: 1.55, grip: 1.3, paint: null, desc: "Hypercar, the fastest" },
    { id: "fenomo", name: "Wolf Fenomo", file: "cars/fenomeno.glb", len: 4.95, price: 700000, cur: "gold", speed: 1.55, accel: 1.6, grip: 1.3, paint: null, desc: "V12 supercar" },
    { id: "siano", name: "Wolf Siano Hybrid", file: "cars/sian.glb", len: 4.98, price: 250, cur: "dia", speed: 1.55, accel: 1.6, grip: 1.3, paint: null, desc: "Hybrid hypercar" },
    { id: "boltrack", name: "Wolf Bolt Track", file: "cars/bolide.glb", len: 4.76, price: 300, cur: "dia", speed: 1.65, accel: 1.7, grip: 1.45, paint: null, desc: "Track-only hypercar" },
    { id: "f1long", name: "Wolf F1 Longtail", file: "cars/f1gt.glb", len: 4.29, price: 450000, cur: "gold", speed: 1.4, accel: 1.38, grip: 1.25, paint: null, desc: "Long-tail classic" },
    { id: "f1racer", name: "Wolf F1 Racer", file: "cars/f1gtr.glb", len: 4.29, price: 500000, cur: "gold", speed: 1.45, accel: 1.45, grip: 1.35, paint: null, desc: "Le Mans race livery" },
    { id: "gwagon", name: "Wolf G-Wagon 63", file: "cars/g63.glb", len: 4.87, price: 250000, cur: "gold", speed: 1.25, accel: 1.3, grip: 1.15, paint: null, desc: "Luxury off-road SUV" },
    { id: "royalew", name: "Wolf Royale White", file: "cars/s450.glb", len: 5.47, price: 200000, cur: "gold", speed: 1.2, accel: 1.2, grip: 1.15, paint: null, desc: "VIP luxury sedan" },
    { id: "royales", name: "Wolf Royale S", file: "cars/sclass.glb", len: 5.47, price: 240000, cur: "gold", speed: 1.22, accel: 1.22, grip: 1.15, paint: null, desc: "Two-tone VIP sedan" },
    { id: "pone", name: "Wolf P-One", file: "cars/p1.glb", len: 4.59, price: 600000, cur: "gold", speed: 1.55, accel: 1.58, grip: 1.32, paint: null, desc: "Hybrid hypercar" },
    { id: "tuatar", name: "Wolf Tuatar", file: "cars/tuatara.glb", len: 4.68, price: 850000, cur: "gold", speed: 1.65, accel: 1.55, grip: 1.3, paint: null, desc: "Top speed king" },
    { id: "tridentgt3", name: "Wolf Trident GT3", file: "cars/mgt3.glb", len: 4.78, price: 200, cur: "dia", speed: 1.5, accel: 1.5, grip: 1.45, paint: null, desc: "GT3 race car" },
    { id: "thar3", name: "Wolf Thar 4x4", file: "cars/thar.glb", len: 3.98, preset: { wheel: "black5" }, price: 22000, cur: "gold", speed: 1.05, accel: 1.12, grip: 1.12, paint: null, desc: "King of off-road" },
    { id: "balen", name: "Wolf Balen", file: "cars/baleno.glb", len: 3.99, price: 8000, cur: "gold", speed: 1.0, accel: 1.08, grip: 1.06, paint: null, desc: "Premium hatchback" },
    { id: "safar", name: "Wolf Safar", file: "cars/safari.glb", len: 4.66, price: 26000, cur: "gold", speed: 1.12, accel: 1.15, grip: 1.08, paint: null, desc: "Big 7-seater SUV" },
    { id: "ciazo", name: "Wolf Ciazo", file: "cars/ciaz.glb", len: 4.49, price: 9000, cur: "gold", speed: 1.05, accel: 1.08, grip: 1.06, paint: null, desc: "Comfort sedan" },
    { id: "fortun", name: "Wolf Fortun", file: "cars/fortuner.glb", len: 4.8, h: 1.86, price: 32000, cur: "gold", speed: 1.15, accel: 1.18, grip: 1.1, paint: null, desc: "Powerful full-size SUV" },
    { id: "supralbw", name: "Wolf R-Sport LB", file: "cars/supralb.glb", len: 4.6, price: 150, cur: "dia", speed: 1.45, accel: 1.55, grip: 1.3, paint: null, desc: "Liberty-walk widebody" },
    { id: "vulkan", name: "Wolf Vulkan GT", file: "veh/vulcan.glb", len: 4.73, price: 220, cur: "dia", speed: 1.55, accel: 1.55, grip: 1.45, paint: null, desc: "Track-only V12 monster" },
    { id: "formularc", name: "Wolf Formula RC", file: "veh/racecar12.glb", len: 5.0, price: 260, cur: "dia", speed: 1.6, accel: 1.7, grip: 1.6, paint: null, desc: "Open-wheel race car" },
    { id: "cyberx", name: "Wolf Cyber X", file: "veh/cyber_car.glb", len: 4.8, price: 150000, cur: "gold", speed: 1.4, accel: 1.4, grip: 1.25, paint: null, desc: "Future muscle car" },
    { id: "gblack", name: "Wolf G-Wagon Black", file: "veh/g63b.glb", len: 4.87, price: 220000, cur: "gold", speed: 1.22, accel: 1.28, grip: 1.15, paint: null, desc: "Black luxury 4x4" },
    { id: "wcab", name: "Wolf City Cab", file: "veh/taxi.glb", len: 5.3, price: 9000, cur: "gold", speed: 1.0, accel: 1.0, grip: 1.05, paint: null, desc: "Yellow city taxi" },
    { id: "wpatrol", name: "Wolf Patrol Car", file: "veh/policecar.glb", len: 5.3, price: 50000, cur: "gold", speed: 1.2, accel: 1.2, grip: 1.12, paint: null, desc: "Police interceptor" },
    { id: "wambu", name: "Wolf Ambulance", file: "veh/ambulance1.glb", len: 6.7, price: 25000, cur: "gold", speed: 0.95, accel: 0.95, grip: 1.0, paint: null, desc: "Emergency van" },
    { id: "wbus", name: "Wolf City Bus", file: "veh/bus_nagoya.glb", len: 10.9, price: 30000, cur: "gold", speed: 0.85, accel: 0.8, grip: 0.95, paint: null, desc: "Big city bus" },
    { id: "wfire", name: "Wolf Fire Truck", file: "veh/firetruck.glb", len: 10.0, price: 40000, cur: "gold", speed: 0.85, accel: 0.8, grip: 0.95, paint: null, desc: "Fire brigade truck" },
    { id: "civi", name: "Wolf Civi", file: "cars/civic.glb", len: 4.65, price: 11000, cur: "gold", speed: 1.08, accel: 1.1, grip: 1.08, paint: null, desc: "Sporty city sedan" },
    { id: "civitr", name: "Wolf Civi Type-W", file: "cars/civictr.glb", len: 4.57, price: 55000, cur: "gold", speed: 1.32, accel: 1.38, grip: 1.25, paint: null, desc: "Hot hatch for the track" },
    { id: "carni", name: "Wolf Carni VIP", file: "cars/carnival.glb", len: 5.15, price: 34000, cur: "gold", speed: 1.0, accel: 1.0, grip: 1.02, paint: null, desc: "Luxury family van" },
    { id: "octa", name: "Wolf Octa", file: "cars/octavia.glb", len: 4.7, price: 16000, cur: "gold", speed: 1.12, accel: 1.14, grip: 1.1, paint: null, desc: "Smart family sedan" },
    { id: "superiorx", name: "Wolf Superior Estate", file: "cars/superbc.glb", len: 4.9, price: 19000, cur: "gold", speed: 1.15, accel: 1.15, grip: 1.1, paint: null, desc: "Big comfy estate" },
    { id: "carryv", name: "Wolf Carry Van", file: "cars/carry.glb", len: 3.46, price: 5000, cur: "gold", speed: 0.82, accel: 0.9, grip: 0.98, paint: null, desc: "Little delivery van" },
    { id: "a6", name: "Wolf A-Six Limousine", file: "cars/a6.glb", len: 4.96, price: 38000, cur: "gold", speed: 1.18, accel: 1.15, grip: 1.15, paint: null, desc: "Executive saloon" },
    { id: "r34n", name: "Wolf Skyrun R34", file: "cars/r34n.glb", len: 4.6, price: 85000, cur: "gold", speed: 1.3, accel: 1.32, grip: 1.22, paint: null, desc: "Legendary JDM coupe" },
    { id: "r34r", name: "Wolf Skyrun R34 Race", file: "cars/r34r.glb", len: 4.6, price: 110000, cur: "gold", speed: 1.38, accel: 1.4, grip: 1.3, paint: null, desc: "Stripped-out race build" },
    { id: "ctsv", name: "Wolf Cadet V", file: "cars/ctsv.glb", len: 4.8, price: 30000, cur: "gold", speed: 1.18, accel: 1.2, grip: 1.1, paint: null, desc: "Muscle executive sedan" },
    { id: "gladi", name: "Wolf Gladius Pickup", file: "cars/gladi.glb", len: 5.6, price: 30000, cur: "gold", speed: 0.98, accel: 0.95, grip: 1.08, paint: null, desc: "Off-road pickup truck" },
    { id: "i4m", name: "Wolf i-Volt M (EV)", file: "cars/i4m.glb", len: 4.78, price: 48000, cur: "gold", speed: 1.25, accel: 1.38, grip: 1.15, paint: null, ev: true, desc: "Electric sports sedan" },
    { id: "snake", name: "Wolf Super Viper", file: "cars/snake.glb", len: 4.8, price: 140000, cur: "gold", speed: 1.42, accel: 1.44, grip: 1.25, paint: null, desc: "Supercharged pony car" },
    { id: "vant", name: "Wolf Vanta GT", file: "cars/vant.glb", len: 4.47, price: 160000, cur: "gold", speed: 1.44, accel: 1.42, grip: 1.3, paint: null, desc: "British grand tourer" },
    { id: "m4f", name: "Wolf M-Four", file: "cars/m4f.glb", len: 4.67, price: 90000, cur: "gold", speed: 1.36, accel: 1.38, grip: 1.25, paint: null, desc: "Sports coupe" },
    { id: "m4w", name: "Wolf M-Four Widebody", file: "cars/m4w.glb", len: 4.9, price: 120000, cur: "gold", speed: 1.42, accel: 1.42, grip: 1.32, paint: null, desc: "Widebody track coupe" },
    { id: "hellc", name: "Wolf Hellhound", file: "cars/hellc.glb", len: 5.0, price: 95000, cur: "gold", speed: 1.4, accel: 1.45, grip: 1.12, paint: null, desc: "Supercharged muscle car" },
    { id: "laf", name: "Wolf Inferno Hyper", file: "cars/laf.glb", len: 4.7, price: 800000, cur: "gold", speed: 1.62, accel: 1.66, grip: 1.45, paint: null, desc: "Hybrid hypercar" },
    { id: "avr", name: "Wolf Aventa Roadster", file: "cars/avr.glb", len: 4.8, price: 520000, cur: "gold", speed: 1.58, accel: 1.6, grip: 1.4, paint: null, desc: "V12 roadster" },
    { id: "sl63", name: "Wolf SL Roadster", file: "cars/sl63.glb", len: 4.7, price: 150000, cur: "gold", speed: 1.42, accel: 1.4, grip: 1.3, paint: null, desc: "Luxury roadster" },
    { id: "p911t", name: "Wolf 9-Eleven Turbo", file: "cars/p911t.glb", len: 4.54, price: 220000, cur: "gold", speed: 1.52, accel: 1.58, grip: 1.42, paint: null, desc: "Rear-engined super coupe" },
    { id: "gt300", name: "Wolf Supreme GT300", file: "cars/gt300.glb", len: 4.6, price: 180000, cur: "gold", speed: 1.48, accel: 1.46, grip: 1.42, paint: null, desc: "GT race car" },
    { id: "pole1", name: "Wolf Pole One KS (EV)", file: "cars/pole1.glb", len: 4.9, price: 180000, cur: "gold", speed: 1.42, accel: 1.5, grip: 1.3, paint: null, ev: true, desc: "Hybrid track GT" },
    { id: "m3t", name: "Wolf Volt 3 (EV)", file: "cars/m3t.glb", len: 4.69, price: 45000, cur: "gold", speed: 1.25, accel: 1.42, grip: 1.15, paint: null, ev: true, desc: "Electric family sedan" },
    { id: "plaid", name: "Wolf Volt S Plaid (EV)", file: "cars/plaid.glb", len: 5.02, price: 160000, cur: "gold", speed: 1.45, accel: 1.72, grip: 1.25, paint: null, ev: true, desc: "Fastest electric sedan" },
    { id: "cybt", name: "Wolf Cyber Truck (EV)", file: "cars/cybt.glb", len: 5.68, price: 140000, cur: "gold", speed: 1.2, accel: 1.45, grip: 1.15, paint: null, ev: true, desc: "Steel electric pickup" },
    { id: "yuk", name: "Wolf Tundra XL", file: "cars/yuk.glb", len: 5.5, price: 32000, cur: "gold", speed: 1.02, accel: 0.98, grip: 1.04, paint: null, desc: "Full-size SUV" },
    { id: "yukd", name: "Wolf Tundra XL Black", file: "cars/yukd.glb", len: 5.5, price: 36000, cur: "gold", speed: 1.04, accel: 1.0, grip: 1.05, paint: null, desc: "Luxury full-size SUV" },
    { id: "def130", name: "Wolf Defend 130", file: "cars/def130.glb", len: 5.36, price: 90000, cur: "gold", speed: 1.05, accel: 1.02, grip: 1.12, paint: null, desc: "Adventure off-roader" },
    { id: "rrs18", name: "Wolf Range Sport", file: "cars/rrs18.glb", len: 4.88, price: 85000, cur: "gold", speed: 1.15, accel: 1.15, grip: 1.12, paint: null, desc: "Luxury performance SUV" },
    { id: "lc300", name: "Wolf Cruiser 300", file: "cars/lc300.glb", len: 4.98, price: 95000, cur: "gold", speed: 1.06, accel: 1.02, grip: 1.12, paint: null, desc: "Big desert SUV" },
    { id: "h2r", name: "Wolf Hyper H-2R", file: "bikes/h2r.glb", len: 2.07, price: 450000, cur: "gold", speed: 1.85, accel: 1.95, grip: 1.3, paint: null, bike: true, desc: "Supercharged track hyperbike" },
    { id: "h2", name: "Wolf Hyper H-2", file: "bikes/h2.glb", len: 2.07, price: 300000, cur: "gold", speed: 1.7, accel: 1.85, grip: 1.3, paint: null, bike: true, desc: "Supercharged hyperbike" },
    { id: "zx6r", name: "Wolf Green Six-R", file: "bikes/zx6r.glb", len: 2.03, price: 60000, cur: "gold", speed: 1.45, accel: 1.6, grip: 1.35, paint: null, bike: true, desc: "Middleweight supersport" },
    { id: "v4r", name: "Wolf Rosso V4-R", file: "bikes/v4r.glb", len: 2.05, price: 240000, cur: "gold", speed: 1.68, accel: 1.8, grip: 1.38, paint: null, bike: true, desc: "Italian superbike" },
    { id: "sfv4", name: "Wolf Street Brawler V4", file: "bikes/sfv4.glb", len: 2.1, price: 150000, cur: "gold", speed: 1.55, accel: 1.75, grip: 1.35, paint: null, bike: true, desc: "Naked superbike" },
    { id: "rsv4", name: "Wolf Racer RS-4", file: "bikes/rsv4.glb", len: 2.05, price: 180000, cur: "gold", speed: 1.6, accel: 1.72, grip: 1.38, paint: null, bike: true, desc: "V4 superbike" },
    { id: "r1m", name: "Wolf R-One M", file: "bikes/r1m.glb", len: 2.06, price: 200000, cur: "gold", speed: 1.62, accel: 1.75, grip: 1.4, paint: null, bike: true, desc: "Track superbike" },
    { id: "r15", name: "Wolf R-Fifteen", file: "bikes/r15.glb", len: 1.99, price: 12000, cur: "gold", speed: 1.1, accel: 1.25, grip: 1.3, paint: null, bike: true, desc: "Sporty 155 cc" },
    { id: "cbr650", name: "Wolf CB-650R", file: "bikes/cbr650.glb", len: 2.12, price: 35000, cur: "gold", speed: 1.32, accel: 1.45, grip: 1.3, paint: null, bike: true, desc: "Four-cylinder sport" },
    { id: "nrod", name: "Wolf Night Cruiser", file: "bikes/nrod.glb", len: 2.4, price: 48000, cur: "gold", speed: 1.25, accel: 1.35, grip: 1.1, paint: null, bike: true, desc: "Muscle cruiser" },
    { id: "iron883", name: "Wolf Iron Cruiser 883", file: "bikes/iron883.glb", len: 2.18, price: 40000, cur: "gold", speed: 1.12, accel: 1.2, grip: 1.08, paint: null, bike: true, desc: "Classic cruiser" },
    { id: "veneno", name: "Wolf Venom LP", file: "cars/veneno.glb", len: 5.02, price: 1200000, cur: "gold", speed: 1.72, accel: 1.72, grip: 1.5, paint: null, desc: "Limited hypercar" },
    { id: "divo", name: "Wolf Divine W16", file: "cars/divo.glb", len: 4.64, price: 1500000, cur: "gold", speed: 1.78, accel: 1.75, grip: 1.55, paint: null, desc: "W16 hypercar" },
    { id: "r35", name: "Wolf Skyrun R35 GT", file: "cars/r35.glb", len: 4.71, price: 230000, cur: "gold", speed: 1.55, accel: 1.62, grip: 1.42, paint: null, desc: "Tuned GT" },
    { id: "m8w", name: "Wolf M-Eight Widebody", file: "cars/m8w.glb", len: 4.87, price: 210000, cur: "gold", speed: 1.5, accel: 1.55, grip: 1.35, paint: null, desc: "Widebody grand tourer" },
    { id: "rs5w", name: "Wolf R-Five Sportback", file: "cars/rs5w.glb", len: 4.78, price: 120000, cur: "gold", speed: 1.4, accel: 1.45, grip: 1.32, paint: null, desc: "Fast German sport saloon" },
    { id: "r34s", name: "Wolf Skyrun R34 Street", file: "cars/r34s.glb", len: 4.6, price: 98000, cur: "gold", speed: 1.34, accel: 1.36, grip: 1.25, paint: null, desc: "Street-tuned JDM legend" },
    { id: "s90", name: "Wolf Nordic S-90", file: "cars/s90.glb", len: 4.96, price: 52000, cur: "gold", speed: 1.18, accel: 1.16, grip: 1.14, paint: null, desc: "Calm luxury saloon" },
    { id: "bolerom", name: "Wolf Bolder 4x4 Custom", file: "cars/bolerom.glb", len: 4.0, h: 1.9, price: 18000, cur: "gold", speed: 1.0, accel: 1.02, grip: 1.1, paint: null, desc: "Modified desi off-roader" },
    { id: "s15", name: "Wolf Drift S-15", file: "cars/s15.glb", len: 4.52, price: 60000, cur: "gold", speed: 1.32, accel: 1.38, grip: 1.25, paint: null, desc: "Drift legend" },
    { id: "fl5", name: "Wolf Civi Type-W FL", file: "cars/fl5.glb", len: 4.59, price: 65000, cur: "gold", speed: 1.36, accel: 1.4, grip: 1.32, paint: null, desc: "Hot hatch" },
    { id: "m4adro", name: "Wolf M-Four Aero", file: "cars/m4adro.glb", len: 4.79, price: 160000, cur: "gold", speed: 1.48, accel: 1.52, grip: 1.35, paint: null, desc: "Carbon aero coupe" },
    { id: "m2w", name: "Wolf M-Two Widebody", file: "cars/m2w.glb", len: 4.46, price: 120000, cur: "gold", speed: 1.44, accel: 1.5, grip: 1.33, paint: null, desc: "Compact widebody" },
    { id: "avc", name: "Wolf Aventa Custom", file: "cars/avc.glb", len: 4.78, price: 650000, cur: "gold", speed: 1.7, accel: 1.7, grip: 1.45, paint: null, desc: "Custom V12" },
    { id: "mustgtr", name: "Wolf Stallion GT-R", file: "cars/mustgtr.glb", len: 4.79, price: 140000, cur: "gold", speed: 1.48, accel: 1.5, grip: 1.3, paint: null, desc: "Track muscle" },
    { id: "rsetron", name: "Wolf Volt RS Wide (EV)", file: "cars/rsetron.glb", len: 4.99, price: 280000, cur: "gold", speed: 1.55, accel: 1.75, grip: 1.38, paint: null, ev: true, desc: "Electric widebody GT" },
    { id: "gryaris", name: "Wolf Rally GR Wide", file: "cars/gryaris.glb", len: 3.99, price: 75000, cur: "gold", speed: 1.36, accel: 1.45, grip: 1.4, paint: null, desc: "Rally hatch" },
    { id: "r33", name: "Wolf Skyrun R33", file: "cars/r33.glb", len: 4.68, price: 110000, cur: "gold", speed: 1.45, accel: 1.48, grip: 1.33, paint: null, desc: "Tuned legend" },
    { id: "mc720", name: "Wolf Seven-Twenty LB", file: "cars/mc720.glb", len: 4.54, price: 450000, cur: "gold", speed: 1.68, accel: 1.7, grip: 1.45, paint: null, desc: "Widebody supercar" },
    { id: "bacalar", name: "Wolf Baca Roadster", file: "cars/bacalar.glb", len: 4.8, price: 600000, cur: "gold", speed: 1.6, accel: 1.58, grip: 1.35, paint: null, desc: "Luxury roadster" },
    { id: "batur", name: "Wolf Batu GT", file: "cars/batur.glb", len: 4.91, price: 620000, cur: "gold", speed: 1.62, accel: 1.6, grip: 1.36, paint: null, desc: "Luxury coupe" },
    { id: "contgt", name: "Wolf Continent GT", file: "cars/contgt.glb", len: 4.85, price: 300000, cur: "gold", speed: 1.55, accel: 1.52, grip: 1.32, paint: null, desc: "Grand tourer" },
    { id: "gladi20", name: "Wolf Gladius Rubicon", file: "cars/gladi20.glb", len: 5.54, price: 85000, cur: "gold", speed: 1.12, accel: 1.15, grip: 1.1, paint: null, desc: "Off-road pickup" },
    { id: "bgt3", name: "Wolf Continent GT3", file: "cars/bgt3.glb", len: 4.86, price: 500000, cur: "gold", speed: 1.66, accel: 1.62, grip: 1.5, paint: null, desc: "GT3 race car" },
    { id: "tanker", name: "Wolf Fuel Tanker", file: "veh/tanker.glb", len: 16.5, price: 45000, cur: "gold", speed: 0.72, accel: 0.62, grip: 0.95, paint: null, desc: "Heavy fuel tanker truck" },
    { id: "vhbus", name: "Wolf City Bus XL", file: "veh/vhbus.glb", len: 12.0, price: 32000, cur: "gold", speed: 0.75, accel: 0.7, grip: 0.95, paint: null, desc: "Low-floor city bus" },
    { id: "fortun21", name: "Wolf Fortun 21", file: "cars/fortuner21.glb", len: 4.7, price: 35000, cur: "gold", speed: 1.15, accel: 1.18, grip: 1.1, paint: null, desc: "New full-size SUV" },
    { id: "fortunmod", name: "Wolf Fortun Legend MOD", file: "cars/fortuner21.glb", len: 4.7, price: 55000, cur: "gold", speed: 1.2, accel: 1.22, grip: 1.12, paint: "#f2f2f2", preset: { wheel: "chrome5", wsize: 1.12, tint: 0.9 }, desc: "White, big chrome alloys, black glass" },
    { id: "fortunblk", name: "Wolf Fortun Black Ops", file: "cars/fortuner21.glb", len: 4.7, price: 65000, cur: "gold", speed: 1.22, accel: 1.24, grip: 1.12, paint: "#0b0b0d", preset: { wheel: "black5", wsize: 1.12, tint: 0.9, police: true }, desc: "All black with police lights" },
    { id: "tharjaat", name: "Wolf Thar JAAT", file: "cars/thar.glb", len: 3.98, price: 38000, cur: "gold", speed: 1.08, accel: 1.15, grip: 1.15, paint: "#0b0b0d", preset: { wheel: "black5", wsize: 1.18, lift: 0.06, tint: 0.9, speaker: true }, desc: "Lifted, big wheels, speaker box" },
    { id: "scorpneon", name: "Wolf Scorp-N Neon", file: "cars/scorpn.glb", len: 4.66, price: 42000, cur: "gold", speed: 1.15, accel: 1.2, grip: 1.1, paint: "#0b0b0d", preset: { wheel: "chrome5", wsize: 1.12, neon: "#2aa8ff", tint: 0.9 }, desc: "Black, chrome alloys, blue neon" },
    { id: "jettyx", name: "Wolf Jetty GLX", file: "cars/jetta.glb", len: 4.76, price: 17000, cur: "gold", speed: 1.18, accel: 1.2, grip: 1.12, paint: null, desc: "Sporty sedan" },
    { id: "coachx", name: "Wolf Touring Coach", file: "cars/coach.glb", len: 14.85, price: 55000, cur: "gold", speed: 0.82, accel: 0.75, grip: 0.95, paint: null, desc: "Long-distance luxury coach" },
    { id: "dtmr", name: "Wolf DTM Racer", file: "cars/dtm.glb", len: 4.94, price: 220, cur: "dia", speed: 1.5, accel: 1.5, grip: 1.45, paint: null, desc: "Touring race car" },
    { id: "formula26", name: "Wolf Formula 26", file: "cars/rb22.glb", len: 5.4, price: 320, cur: "dia", speed: 1.72, accel: 1.8, grip: 1.7, paint: null, desc: "Open-wheel race car, the quickest" },
    { id: "m5x", name: "Wolf M-Five CS", file: "veh/m5cs.glb", len: 4.98, price: 140000, cur: "gold", speed: 1.38, accel: 1.42, grip: 1.22, paint: null, desc: "Super sedan" },
    { id: "m8x", name: "Wolf M-Eight Coupe", file: "veh/m8.glb", len: 4.87, price: 170000, cur: "gold", speed: 1.42, accel: 1.45, grip: 1.25, paint: null, desc: "Big GT coupe" },
    { id: "shelby", name: "Wolf Stallion 500", file: "veh/gt500.glb", len: 4.82, price: 130000, cur: "gold", speed: 1.4, accel: 1.48, grip: 1.15, paint: null, desc: "American muscle" },
    { id: "escal", name: "Wolf Escala", file: "veh/escalade.glb", len: 5.38, price: 120000, cur: "gold", speed: 1.12, accel: 1.15, grip: 1.08, paint: null, desc: "Full-size luxury SUV" },
    { id: "ghostr", name: "Wolf Phantom Ghost", file: "veh/ghost.glb", len: 5.55, price: 180, cur: "dia", speed: 1.3, accel: 1.25, grip: 1.15, paint: null, desc: "Ultra luxury saloon" },
    { id: "zebra", name: "Wolf Zebra GT", file: "veh/polestar.glb", len: 4.59, price: 160, cur: "dia", speed: 1.45, accel: 1.5, grip: 1.35, paint: null, desc: "Zebra-wrap drift coupe" },
    { id: "rmk4", name: "Wolf R-Sport Mk4", file: "veh/supramk4.glb", len: 4.51, price: 120000, cur: "gold", speed: 1.38, accel: 1.45, grip: 1.22, paint: null, desc: "90s tuner legend" },
    { id: "mayba", name: "Wolf Mayba 600", file: "veh/maybach.glb", len: 5.21, price: 280000, cur: "gold", speed: 1.2, accel: 1.18, grip: 1.12, paint: null, desc: "VIP luxury SUV" },
    { id: "rrs", name: "Wolf Rover Sport", file: "veh/rrsport.glb", len: 4.88, price: 130000, cur: "gold", speed: 1.22, accel: 1.25, grip: 1.15, paint: null, desc: "Sporty luxury SUV" },
    { id: "zed", name: "Wolf Zed Nismo", file: "veh/z370.glb", len: 4.33, price: 70000, cur: "gold", speed: 1.32, accel: 1.4, grip: 1.25, paint: null, desc: "Light sports coupe" },
    { id: "diab", name: "Wolf Diablo SV", file: "veh/diablo.glb", len: 4.47, price: 380000, cur: "gold", speed: 1.52, accel: 1.5, grip: 1.28, paint: null, desc: "Classic V12 supercar" },
    { id: "raptr", name: "Wolf Raptor 4x4", file: "veh/raptor.glb", len: 5.89, price: 90000, cur: "gold", speed: 1.15, accel: 1.22, grip: 1.12, paint: null, desc: "Off-road pickup" },
    { id: "m5old", name: "Wolf M-Five Classic", file: "veh/m5e34.glb", len: 4.72, price: 35000, cur: "gold", speed: 1.22, accel: 1.25, grip: 1.15, paint: null, desc: "90s sports sedan" },
    { id: "pdcharger", name: "Wolf Interceptor", file: "veh/charger_pd.glb", len: 5.1, price: 70000, cur: "gold", speed: 1.35, accel: 1.38, grip: 1.18, paint: null, desc: "Police muscle sedan" },
    { id: "brabx", name: "Wolf G-Wagon Brabo", file: "veh/brabus.glb", len: 4.9, price: 210, cur: "dia", speed: 1.3, accel: 1.35, grip: 1.15, paint: null, desc: "Widebody luxury 4x4" },
    { id: "rr23", name: "Wolf Rover Sport 23", file: "veh/rr23.glb", len: 4.95, price: 180000, cur: "gold", speed: 1.25, accel: 1.28, grip: 1.15, paint: null, desc: "New luxury SUV" },
    { id: "rc10", name: "Wolf RC-10 Racer", file: "veh/rc10.glb", len: 4.8, price: 280, cur: "dia", speed: 1.62, accel: 1.72, grip: 1.6, paint: null, desc: "Formula race car" },
    { id: "rc14", name: "Wolf RC-14 Racer", file: "veh/rc14.glb", len: 4.6, price: 240, cur: "dia", speed: 1.6, accel: 1.7, grip: 1.6, paint: null, desc: "Formula race car" },
    { id: "m3e46", name: "Wolf M-Three Night", file: "veh/e46.glb", len: 4.49, price: 75000, cur: "gold", speed: 1.33, accel: 1.38, grip: 1.22, paint: null, desc: "Night-rider tuner coupe" },
    { id: "pdraptor", name: "Wolf Police Raptor", file: "veh/raptor_pd.glb", len: 5.9, price: 75000, cur: "gold", speed: 1.18, accel: 1.22, grip: 1.12, paint: null, desc: "Police off-road pickup" },
    { id: "rangergt", name: "Wolf Ranger GT", file: "car.glb", len: 4.8, price: 18000, cur: "gold", speed: 1.12, accel: 1.2, grip: 1.08, paint: "#b3121a", desc: "Fast and sporty" },
    { id: "black", name: "Ranger Black Edition", file: "car.glb", len: 4.8, price: 50, cur: "dia", speed: 1.28, accel: 1.45, grip: 1.18, paint: "#0b0b0d", desc: "Premium SUV" }
  ];
  // TESTING: enough gold and diamonds to buy every car (topped up once per test build)
  (function () {
    let g = 0, d = 0; CARS.forEach(function (c) { if (c.cur === "dia") d += c.price || 0; else g += c.price || 0; });
    if (save.testFill !== 2) { save.testFill = 2; save.gold = Math.max(save.gold || 0, Math.ceil(g * 1.3)); save.dia = Math.max(save.dia || 0, Math.ceil(d * 1.3)); writeSave(); }
  })();
  if (save.car === "rangerrs") save.car = "rangergt";
  // every player starts with a home (the one-floor Wolf Hill Mansion) and a black Thar in its garage
  save.cars = save.cars || ["thar3"];
  save.car = save.car || "thar3";
  if (!save.homeV) {
    save.homeV = 1; save.home = "Wolf Hill Mansion";
    if (save.cars.indexOf("thar3") < 0) save.cars.push("thar3");
    save.mods = save.mods || {}; save.mods.thar3 = Object.assign(save.mods.thar3 || { rim: null, tint: 0, low: 0 }, { paint: "#0b0b0d" });
    save.car = "thar3"; save.mod = save.mods.thar3; writeSave();
  }
  // a link can start you straight in a chosen car: ?car=m4f&drive=1 (for testing the driving physics)
  (function () { const uc = params.get("car"); const c = uc && CARS.find(function (x) { return x.id === uc; }); if (c) { if (save.cars.indexOf(uc) < 0) save.cars.push(uc); save.car = uc; save.mod = modsFor(c); } })();
  function applyCar(fromLoad) {
    const c = tempCar || CARS.find(function (x) { return x.id === save.car; }) || CARS[0];
    MAX_SPEED = 58 * c.speed; ACCEL = 10 * c.accel; GRIP = c.grip;
    if (!fromLoad && (!carModel || carModel.file !== c.file)) { loadCar(c.file, c.len); return; }
    applyMods();
  }
  function stars(v) { return "<div class='bar'><i style='width:" + Math.round(Math.min(1, (v - 0.8) / 0.6) * 100) + "%'></i></div>"; }
  function openCarShop(dealerId) {
    let h = "";
    const D = typeof dealerId === "string" ? W.dealers.find(function (q) { return q.id === dealerId; }) : null;
    if (D) h += "<div style='padding:4px 2px 8px;opacity:.85;font-size:12px'>Buy a car here: it waits for you outside on the yellow SALE bay, under a cover.</div>";
    (D ? D.cars.map(carDefById).filter(Boolean) : CARS).slice().sort(byPrice).forEach(function (c) {
      const own = save.cars.indexOf(c.id) >= 0;
      h += "<div class='row'><span style='flex:1'><b>" + c.name + "</b> <small>" + c.desc + "</small><br><small>Speed</small>" + stars(c.speed) + "<small>Acceleration</small>" + stars(c.accel) +
        "</span>" + (own ? "<span>✅</span>" : "<button data-car='" + c.id + "'>" + (c.cur === "dia" ? "💎 " + c.price : money(c.price)) + "</button>") + "</div>";
    });
    info(D ? "🚗 " + D.name : "🚗 Wolf Motors", h);
    document.getElementById("minfoB").querySelectorAll("[data-car]").forEach(function (b) {
      b.onclick = function () {
        const c = CARS.find(function (x) { return x.id === b.dataset.car; });
        if (c.cur === "dia") { if (save.dia < c.price) { toast("Not enough diamonds"); return; } save.dia -= c.price; }
        else { if (save.gold < c.price) { toast("Not enough gold"); return; } save.gold -= c.price; }
        if (D) {
          save.cars.push(c.id); writeSave(); document.getElementById("menuinfo").style.display = "none";
          deliverCar(D, c); toast("🎉 " + c.name + " is yours! It is waiting outside on the SALE bay");
          return;
        }
        save.cars.push(c.id); save.car = c.id; save.mod = modsFor(c); writeSave(); applyCar();
        toast("🎉 " + c.name + " is yours!"); openCarShop();
      };
    });
  }
  function openGarage() {
    let h = "";
    save.cars.forEach(function (id) {
      const c = CARS.find(function (x) { return x.id === id; });
      h += "<div class='row'><span><b>" + c.name + "</b></span>" + (save.car === id ? "<span>🚗 In use</span>" : "<button data-use='" + id + "'>DRIVE</button>") + "</div>";
    });
    h += "<div class='row'><span><b>🔧 Wolf Customs</b><br><small>Paint, rims, tint, suspension</small></span><button id='gmod'>MODIFY</button></div>";
    h += "<div class='row'><span><b>🛠 Repair</b><br><small>Health " + Math.round(st.hp) + "%</small></span><button id='grep'>🪙 100</button></div>";
    info("🏁 Garage", h);
    const box = document.getElementById("minfoB");
    box.querySelectorAll("[data-use]").forEach(function (b) {
      b.onclick = function () { save.car = b.dataset.use; const c = CARS.find(function (x) { return x.id === save.car; }); save.mod = modsFor(c); writeSave(); applyCar(); openGarage(); toast(c.name + " is on the way..."); };
    });
    document.getElementById("gmod").onclick = openModify;
    document.getElementById("grep").onclick = function () { if (save.gold < 100) { toast("Not enough gold"); return; } save.gold -= 100; writeSave(); repairCar(); openGarage(); };
  }
  document.getElementById("m_garage").addEventListener("click", openGarage);

  // ---------- Road details: zebra crossings, stop lines, highway rails ----------
  (function () {
    const stripes = [];
    W.cityLines.forEach(function (x) {
      W.cityLines.forEach(function (z) {
        if (Math.abs(x) >= W.CITY_R || Math.abs(z) >= W.CITY_R) return;
        const h = W.ROAD_W / 2;
        // four approaches
        [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(function (d) {
          for (let k = -2; k <= 2; k++) {
            const m = BABYLON.MeshBuilder.CreateGround("zebra", { width: d[0] ? 2.6 : 0.9, height: d[0] ? 0.9 : 2.6 }, scene);
            const off = d[0] ? W.hxOf(x) + 2 : h + 2;
            m.position.set(x + d[0] * off + (d[0] ? 0 : k * 2.1), W.cityH(x, z) + 0.075, z + d[1] * off + (d[1] ? 0 : k * 2.1));
            stripes.push(m);
          }
        });
      });
    });
    if (stripes.length) { const m = BABYLON.Mesh.MergeMeshes(stripes, true, true); m.material = whiteMat; m.freezeWorldMatrix(); }
    // guard rails
    const railParts = [];
    W.rails.forEach(function (r) {
      const dx = r.x2 - r.x, dz = r.z2 - r.z, len = Math.hypot(dx, dz);
      if (len < 0.1) return;
      const b = BABYLON.MeshBuilder.CreateBox("grail", { width: 0.12, height: 0.35, depth: len + 0.05 }, scene);
      b.position.set((r.x + r.x2) / 2, r.h + 0.75, (r.z + r.z2) / 2); b.rotation.y = Math.atan2(dx, dz);
      railParts.push(b);
    });
    for (let i = 0; i < W.rails.length; i += 2) {
      const r = W.rails[i];
      const p = BABYLON.MeshBuilder.CreateBox("gpost", { width: 0.12, height: 0.9, depth: 0.12 }, scene);
      p.position.set(r.x, r.h + 0.45, r.z); railParts.push(p);
    }
    if (railParts.length) {
      const steelR = pbr("railSteel", new BABYLON.Color3(0.72, 0.74, 0.76), 0.35, 0.9);
      const m = BABYLON.Mesh.MergeMeshes(railParts, true, true); m.material = steelR; m.freezeWorldMatrix();
    }
  })();

  // ---------- Traffic: cars that drive on the city streets and stop at red lights ----------
  // ---------- NPC car shapes (traffic, taxi, police): layered body, glass cabin, bumpers, rims, lights ----------
  const npcMats = {
    trimN: pbr("npcTrim", new BABYLON.Color3(0.06, 0.06, 0.07), 0.5, 0.3),
    chrome: pbr("npcChrome", new BABYLON.Color3(0.8, 0.8, 0.82), 0.15, 1.0),
    plate: pbr("npcPlate", new BABYLON.Color3(0.95, 0.95, 0.9), 0.5),
    yellowN: pbr("npcTaxi", new BABYLON.Color3(1, 0.75, 0.05), 0.4),
    red: pbr("npcRedL", new BABYLON.Color3(1, 0.05, 0.05), 0.3), blue: pbr("npcBlueL", new BABYLON.Color3(0.05, 0.25, 1), 0.3)
  };
  npcMats.red.emissiveColor = new BABYLON.Color3(0.9, 0.05, 0.05); npcMats.blue.emissiveColor = new BABYLON.Color3(0.05, 0.2, 1);
  function buildNpcCar(kind, paint, glass, tyreM, headM, tailM, extra, paint2) {
    const P = [];
    const box = function (w, h, d, x, y, z, mat, rx) { const b = BABYLON.MeshBuilder.CreateBox("nc", { width: w, height: h, depth: d }, scene); b.position.set(x, y, z); if (rx) b.rotation.x = rx; b.material = mat; P.push(b); return b; };
    const dims = { sedan: [1.82, 4.6, 0.6, 1.45], hatch: [1.74, 3.9, 0.62, 1.5], suv: [1.95, 4.7, 0.78, 1.75], van: [1.95, 4.9, 0.9, 2.05] }[kind];
    const W2 = dims[0], L2 = dims[1], BH = dims[2], TOP = dims[3];
    const y0 = 0.32;
    box(W2, BH, L2 - 0.3, 0, y0 + BH / 2, 0, paint);                                        // main body
    box(W2 - 0.06, 0.22, L2 - 0.5, 0, y0 + BH + 0.08, kind === "van" ? 0.1 : 0, paint);        // shoulder line
    box(W2 + 0.02, 0.3, 0.3, 0, y0 + 0.2, L2 / 2 - 0.12, npcMats.trimN);                    // front bumper
    box(W2 + 0.02, 0.3, 0.3, 0, y0 + 0.2, -L2 / 2 + 0.12, npcMats.trimN);                   // rear bumper
    box(W2 - 0.5, 0.22, 0.06, 0, y0 + 0.45, L2 / 2 - 0.12, npcMats.trimN);                  // grille
    box(0.5, 0.12, 0.04, 0, y0 + 0.28, -L2 / 2 - 0.02, npcMats.plate); box(0.5, 0.12, 0.04, 0, y0 + 0.28, L2 / 2 + 0.03, npcMats.plate);
    [-1, 1].forEach(function (sd) {
      box(0.05, 0.12, L2 - 1.6, sd * (W2 / 2 + 0.01), y0 + 0.12, 0, npcMats.trimN);         // side skirt
      box(0.04, 0.5, 0.03, sd * (W2 / 2 + 0.005), y0 + BH * 0.7, -0.15, npcMats.trimN);     // door line
      box(0.22, 0.12, 0.1, sd * (W2 / 2 + 0.1), y0 + BH + 0.35, L2 * 0.17, paint);         // mirror
      box(0.42, 0.13, 0.05, sd * (W2 / 2 - 0.35), y0 + BH - 0.08, L2 / 2 - 0.13, headM);    // headlight
      box(0.42, 0.14, 0.05, sd * (W2 / 2 - 0.35), y0 + BH - 0.05, -L2 / 2 + 0.13, tailM);  // tail light
    });
    // glass cabin: sedans and hatches have sloped glass, SUV and van a taller box
    if (kind === "sedan" || kind === "hatch") {
      const cab = BABYLON.MeshBuilder.CreateCylinder("ncab", { diameterTop: 1.5, diameterBottom: 2.4, height: TOP - BH - 0.1, tessellation: 4 }, scene);
      cab.rotation.y = Math.PI / 4; cab.scaling.set(W2 / 1.9, 1, kind === "sedan" ? 1.3 : 1.15); cab.position.set(0, y0 + BH + (TOP - BH) / 2 + 0.12, kind === "sedan" ? -0.25 : -0.45); cab.material = glass; P.push(cab);
      box(W2 * 0.76, 0.07, kind === "sedan" ? 1.5 : 1.7, 0, y0 + TOP + 0.08, kind === "sedan" ? -0.25 : -0.5, paint2 || paint);
    } else {
      box(W2 - 0.12, TOP - BH - 0.05, L2 * (kind === "van" ? 0.78 : 0.62), 0, y0 + BH + (TOP - BH) / 2 + 0.1, kind === "van" ? -0.3 : -0.35, glass);
      [-1, 1].forEach(function (sd) { box(0.06, TOP - BH - 0.1, 0.12, sd * (W2 / 2 - 0.06), y0 + BH + (TOP - BH) / 2 + 0.1, 0.15, paint); });
      box(W2 - 0.1, 0.09, L2 * (kind === "van" ? 0.8 : 0.64), 0, y0 + TOP + 0.12, kind === "van" ? -0.3 : -0.35, paint2 || paint);
      if (kind === "suv") [-1, 1].forEach(function (sd) { box(0.06, 0.06, L2 * 0.55, sd * (W2 / 2 - 0.2), y0 + TOP + 0.22, -0.35, npcMats.chrome); });
      const hood = box(W2 - 0.1, 0.1, 1.1, 0, y0 + BH + 0.2, L2 / 2 - 0.75, paint); hood.rotation.x = 0.06;
    }
    // wheels with arches and rims
    const wz = L2 / 2 - 0.85;
    [[-1, wz], [1, wz], [-1, -wz], [1, -wz]].forEach(function (w) {
      const arch = BABYLON.MeshBuilder.CreateCylinder("narch", { diameter: 0.86, height: 0.1, tessellation: 16 }, scene); arch.rotation.z = Math.PI / 2; arch.position.set(w[0] * (W2 / 2 + 0.005), y0 + 0.05, w[1]); arch.material = npcMats.trimN; P.push(arch);
      const t = BABYLON.MeshBuilder.CreateCylinder("ntyre", { diameter: 0.7, height: 0.26, tessellation: 16 }, scene); t.rotation.z = Math.PI / 2; t.position.set(w[0] * (W2 / 2 - 0.1), 0.35, w[1]); t.material = tyreM; P.push(t);
      const r = BABYLON.MeshBuilder.CreateCylinder("nrim", { diameter: 0.42, height: 0.03, tessellation: 12 }, scene); r.rotation.z = Math.PI / 2; r.position.set(w[0] * (W2 / 2 + 0.035), 0.35, w[1]); r.material = npcMats.chrome; P.push(r);
    });
    if (extra === "taxi") { box(0.7, 0.22, 0.3, 0, y0 + TOP + 0.25, -0.25, npcMats.yellowN); }
    if (extra === "police") {
      [-1, 1].forEach(function (sd) { box(0.06, BH * 0.7, 2.2, sd * (W2 / 2 + 0.02), y0 + BH * 0.55, -0.1, paint2); });     // white doors
      box(0.55, 0.14, 0.32, -0.32, y0 + TOP + 0.2, -0.25, npcMats.red); box(0.55, 0.14, 0.32, 0.32, y0 + TOP + 0.2, -0.25, npcMats.blue);
      box(1.25, 0.06, 0.36, 0, y0 + TOP + 0.12, -0.25, npcMats.trimN);
      box(W2 + 0.06, 0.18, 0.3, 0, y0 + 0.42, L2 / 2 + 0.05, npcMats.trimN);               // push bar
    }
    return BABYLON.Mesh.MergeMeshes(P, true, true, undefined, false, true);
  }
  const TRAFFIC_N = 20;
  const traffic = [];
  (function () {
    const colors = ["#d8d8d8", "#1a1a1a", "#8a1010", "#14306e", "#6b6f74", "#c9a227", "#f2f2f2", "#2d5a27"];
    const glassT = pbr("tGlass", new BABYLON.Color3(0.06, 0.08, 0.1), 0.08, 0.6);
    const tyre = pbr("tTyre", new BABYLON.Color3(0.03, 0.03, 0.03), 0.9);
    const head = pbr("tHead", new BABYLON.Color3(1, 1, 1), 0.3); head.emissiveColor = new BABYLON.Color3(1, 0.95, 0.8);
    const tail = pbr("tTail", new BABYLON.Color3(0.4, 0, 0), 0.3); tail.emissiveColor = new BABYLON.Color3(0.7, 0.03, 0.03);
    const templates = colors.map(function (c, i) {
      const paintT = pbr("tPaint" + i, hex(c), 0.3, 0.6);
      paintT.clearCoat.isEnabled = true;
      const m = buildNpcCar(["sedan", "hatch", "suv", "sedan", "van", "hatch", "suv", "sedan"][i % 8], paintT, glassT, tyre, head, tail, i === 5 ? "taxi" : null);
      m.isVisible = false;
      return m;
    });
    const L = W.cityLines;
    for (let i = 0; i < TRAFFIC_N; i++) {
      const inst = templates[i % templates.length].createInstance("traffic" + i);
      const t = { m: inst, x: 0, z: 0, h: 0, v: 0, axis: i % 2, line: L[1 + (i % (L.length - 2))], dir: i % 4 < 2 ? 1 : -1, wps: [], hp: 100, hit: 0, ix: 0 };
      // start somewhere along its street
      const along = -300 + ((i * 97) % 600);
      placeTraffic(t, along);
      traffic.push(t);
    }
  })();
  function laneOff(axis, dir, line) {
    // right-hand traffic; on the boulevard each direction has its own carriageway beside the metro
    if (axis === 0 && line === W.BLVD.x) return (W.BLVD.med / 2 + 5.5) * dir;
    return axis === 0 ? 4 * dir : -4 * dir;   // axis 0 = road along z (x fixed), axis 1 = road along x (z fixed)
  }
  function placeTraffic(t, along) {
    if (t.axis === 0) { t.x = t.line + laneOff(0, t.dir, t.line); t.z = along; t.h = t.dir > 0 ? 0 : Math.PI; }
    else { t.z = t.line + laneOff(1, t.dir, t.line); t.x = along; t.h = t.dir > 0 ? Math.PI / 2 : -Math.PI / 2; }
    t.wps = []; planTraffic(t);
  }
  function nextCrossing(t) {
    const L = W.cityLines;
    const pos = t.axis === 0 ? t.z : t.x;
    let best = null;
    L.forEach(function (c) { if ((c - pos) * t.dir > 6 && (best === null || Math.abs(c - pos) < Math.abs(best - pos))) best = c; });
    return best;
  }
  function planTraffic(t) {
    const L = W.cityLines, lim = W.CITY_R;
    const c = nextCrossing(t);
    if (c === null) { t.dir = -t.dir; placeTraffic(t, t.axis === 0 ? t.z : t.x); return; }
    const cx = t.axis === 0 ? t.line : c, cz = t.axis === 0 ? c : t.line;
    const fx = t.axis === 0 ? 0 : t.dir, fz = t.axis === 0 ? t.dir : 0;
    const lo = laneOff(t.axis, t.dir, t.line);
    const stopD = t.axis === 1 ? W.hxOf(c) + 2 : 10;
    const lx = t.axis === 0 ? lo : 0, lz = t.axis === 0 ? 0 : lo;
    t.wps.push({ x: cx + lx - fx * stopD, z: cz + lz - fz * stopD, stop: true, cx: cx, cz: cz, axis: t.axis });
    // choose: straight, left or right (stay inside the city grid)
    const opts = [];
    const beyond = function (from, dir) { return L.some(function (l) { return (l - from) * dir > 6 && Math.abs(l) <= lim; }); };
    if (beyond(c, t.dir)) opts.push("s", "s");
    const perpLine = c; // the crossing street
    [1, -1].forEach(function (nd) { if (beyond(t.line, nd)) opts.push(nd); });
    const ch = opts[Math.floor(Math.random() * opts.length)] || "s";
    if (ch === "s") {
      t.wps.push({ x: cx + lx + fx * stopD, z: cz + lz + fz * stopD });
    } else {
      const nAxis = 1 - t.axis, nDir = ch;
      const nlo = laneOff(nAxis, nDir, perpLine);
      const nfx = nAxis === 0 ? 0 : nDir, nfz = nAxis === 0 ? nDir : 0;
      const nlx = nAxis === 0 ? nlo : 0, nlz = nAxis === 0 ? 0 : nlo;
      t.wps.push({ x: cx + lx * 0.5 + nlx * 0.5 + (fx + nfx) * 2, z: cz + lz * 0.5 + nlz * 0.5 + (fz + nfz) * 2 });
      t.wps.push({ x: cx + nlx + nfx * 9, z: cz + nlz + nfz * 9 });
      t.axis = nAxis; t.dir = nDir; t.line = perpLine;
    }
  }
  function redFor(axis) {
    // signal group 0 controls north-south traffic, group 1 east-west
    if (axis === 0) return !(sigT < 8);
    return !(sigT >= 10 && sigT < 18);
  }
  function updateTraffic(dt) {
    traffic.forEach(function (t) {
      if (t.path) { updatePathCar(t, dt); return; }
      if (t.hit > 0) { t.hit -= dt; t.v *= Math.exp(-dt * 3); }
      if (!t.wps.length) planTraffic(t);
      const w = t.wps[0];
      const dx = w.x - t.x, dz = w.z - t.z, d = Math.hypot(dx, dz);
      let target = 11;
      if (t.hold > 0) { t.hold -= dt; target = 0; }
      if (w.stop && Math.abs(w.cx) < W.CITY_R && Math.abs(w.cz) < W.CITY_R && redFor(w.axis) && d < 25) target = d < 1.5 ? 0 : Math.min(target, d * 0.6);
      // keep distance to cars ahead (other traffic and the player)
      const fx = Math.sin(t.h), fz = Math.cos(t.h);
      const others = traffic.concat([{ x: st.x, z: st.z }, mode === "foot" ? { x: pl.x, z: pl.z } : null]);
      for (let k = 0; k < others.length; k++) {
        const o = others[k]; if (!o || o === t) continue;
        const ox = o.x - t.x, oz = o.z - t.z;
        const ahead = ox * fx + oz * fz, side = Math.abs(ox * fz - oz * fx);
        if (ahead > 0 && ahead < 14 && side < 2.2) target = Math.min(target, Math.max(0, (ahead - 6) * 0.9));
      }
      // buses pull up at the bus stops on their street for a few seconds
      if (t.bus) {
        if (t.busWait > 0) { t.busWait -= dt; target = 0; }
        else {
          const pos = t.axis === 0 ? t.z : t.x;
          for (let b = 0; b < W.busStops.length; b++) {
            const bs = W.busStops[b];
            if (bs.axis !== t.axis || bs.line !== t.line || bs.dir !== t.dir || bs === t.lastStop) continue;
            const ahead2 = (bs.along - pos) * t.dir;
            if (ahead2 > -1 && ahead2 < 30) { target = Math.min(target, Math.max(0, ahead2 * 0.5)); if (ahead2 < 1.2) { t.busWait = 6; t.lastStop = bs; } }
          }
        }
      }
      if (t.lights) { const f = Math.floor(clock * 6) % 2; t.lights[0].isVisible = !!f; t.lights[1].isVisible = !f; }
      if (t.hp <= 0) target = 0;
      t.v += Math.max(-12 * dt, Math.min(4 * dt, target - t.v));
      if (d < 2.5 && !(w.stop && target < 0.5)) { t.wps.shift(); return; }
      const want = Math.atan2(dx, dz);
      let dh = ((want - t.h + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
      t.h += dh * Math.min(1, dt * 3.5);
      t.x += Math.sin(t.h) * t.v * dt; t.z += Math.cos(t.h) * t.v * dt;
      t.m.position.set(t.x, W.cityH(t.x, t.z) + 0.04, t.z);
      t.m.rotation.y = t.h;
    });
  }
  // the player's car hits traffic
  function collideTraffic() {
    const fx = Math.sin(st.heading), fz = Math.cos(st.heading);
    traffic.forEach(function (t) {
      const tfx = Math.sin(t.h), tfz = Math.cos(t.h);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const px = st.x + fx * a * 1.55, pz = st.z + fz * a * 1.55;
        const qx = t.x + tfx * b * 1.5, qz = t.z + tfz * b * 1.5;
        const dx = px - qx, dz = pz - qz, d = Math.hypot(dx, dz);
        if (d > 2 || d < 1e-3) continue;
        const nx = dx / d, nz = dz / d, pen = 2 - d;
        st.x += nx * pen * 0.6; st.z += nz * pen * 0.6;
        t.x -= nx * pen * 0.4; t.z -= nz * pen * 0.4;
        const rel = (st.vx - Math.sin(t.h) * t.v) * nx + (st.vz - Math.cos(t.h) * t.v) * nz;
        if (rel < 0) {
          st.vx -= 1.2 * rel * nx * 0.6; st.vz -= 1.2 * rel * nz * 0.6;
          if (-rel > 4) { hit(-rel * 0.8, new BABYLON.Vector3(nx, 0, nz), new BABYLON.Vector3(px - nx, st.y + 0.7, pz - nz)); t.hp -= -rel * 3; t.hit = 2; t.v = 0; }
        }
      }
    });
  }

  // ---------- Pedestrians walking on the sidewalks ----------
  const peds = [];
  (function () {
    const shirtCols = ["#b3121a", "#1b3fa8", "#e8b10f", "#2d5a27", "#f2f2f2", "#7a2fd0", "#0b0b0d"];
    const legsM = pbr("pLegs", new BABYLON.Color3(0.15, 0.17, 0.25), 0.85);
    const skinM = pbr("pSkin", new BABYLON.Color3(0.65, 0.46, 0.34), 0.7);
    const tpl = shirtCols.map(function (c, i) {
      const sm = pbr("pShirt" + i, hex(c), 0.8);
      const a = BABYLON.MeshBuilder.CreateBox("pa", { width: 0.42, height: 0.62, depth: 0.24 }, scene); a.position.y = 1.32; a.material = sm;
      const l = BABYLON.MeshBuilder.CreateBox("pl", { width: 0.36, height: 0.98, depth: 0.2 }, scene); l.position.y = 0.5; l.material = legsM;
      const hd = BABYLON.MeshBuilder.CreateSphere("ph", { diameter: 0.26, segments: 8 }, scene); hd.position.y = 1.8; hd.material = skinM;
      const ar = BABYLON.MeshBuilder.CreateBox("par", { width: 0.56, height: 0.5, depth: 0.12 }, scene); ar.position.y = 1.3; ar.material = sm;
      const m = BABYLON.Mesh.MergeMeshes([a, l, hd, ar], true, true, undefined, false, true); m.isVisible = false; return m;
    });
    const L = W.cityLines;
    for (let i = 0; i < 0; i++) {
      // each walks round one block on the sidewalk
      const a = 1 + (i % 4), b = 1 + Math.floor(i / 4) % 4;
      const x0 = L[a] + W.ROAD_W / 2 + 2, x1 = L[a + 1] - W.ROAD_W / 2 - 2, z0 = L[b] + W.ROAD_W / 2 + 2, z1 = L[b + 1] - W.ROAD_W / 2 - 2;
      const path = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
      if (i % 2) path.reverse();
      const inst = tpl[i % tpl.length].createInstance("ped" + i);
      const p = { m: inst, path: path, k: 0, x: path[0][0], z: path[0][1] + (i % 3) * 20, h: 0, down: 0, vx: 0, vz: 0, vy: 0, y: 0.15, speed: 1.2 + (i % 3) * 0.3, flee: 0 };
      p.m.rotationQuaternion = null;
      peds.push(p);
    }
  })();
  function updatePeds(dt) {
    peds.forEach(function (p) {
      if (p.down > 0) {
        p.down -= dt;
        p.vy -= 14 * dt; p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;
        const g = W.groundH(p.x, p.z);
        if (p.y < g + 0.15) { p.y = g + 0.15; p.vy = 0; p.vx *= 0.8; p.vz *= 0.8; }
        p.m.position.set(p.x, p.y, p.z);
        p.m.rotation.x = Math.min(Math.PI / 2, p.m.rotation.x + dt * 6);
        if (p.down <= 0) { p.m.rotation.x = 0; p.y = 0.15; }
        return;
      }
      const tg = p.path[p.k];
      const dx = tg[0] - p.x, dz = tg[1] - p.z, d = Math.hypot(dx, dz);
      if (d < 1) { p.k = (p.k + 1) % p.path.length; return; }
      const sp = p.flee > 0 ? 4.5 : p.speed;
      if (p.flee > 0) p.flee -= dt;
      p.h = Math.atan2(dx, dz);
      p.x += dx / d * sp * dt; p.z += dz / d * sp * dt;
      p.m.position.set(p.x, 0.15 + Math.abs(Math.sin(clock * sp * 3 + p.speed * 9)) * 0.05, p.z);
      p.m.rotation.y = p.h;
      // hit by the player's car
      if (mode === "car") {
        const sp2 = Math.hypot(st.vx, st.vz);
        if (sp2 > 3 && Math.hypot(p.x - st.x, p.z - st.z) < 2) {
          p.down = 8; p.vx = st.vx * 0.5; p.vz = st.vz * 0.5; p.vy = 3; p.y = 0.15;
          addWanted(1, "hit people");
          st.vx *= 0.92; st.vz *= 0.92; crashSound(0.3);
        }
      }
    });
  }
  function scarePeds(x, z) { peds.forEach(function (p) { if (Math.hypot(p.x - x, p.z - z) < 60) p.flee = 6; }); }

  // ---------- Highway + mountain traffic (follow the road path, no traffic lights) ----------
  (function () {
    const ring = W.roads.find(function (r) { return r.highway; });
    const mtn = W.roads.find(function (r) { return r.linear; });
    function pathCar(rd, s0, dir, lane, tplIndex) {
      const L = [0];
      for (let i = 1; i < rd.pts.length; i++) L.push(L[i - 1] + Math.hypot(rd.pts[i][0] - rd.pts[i - 1][0], rd.pts[i][1] - rd.pts[i - 1][1]));
      const inst = traffic[tplIndex % traffic.length].m.sourceMesh.createInstance("hwy" + traffic.length);
      const t = { m: inst, x: 0, z: 0, h: 0, v: 14, hp: 100, hit: 0, path: rd, L: L, s: s0, dir: dir, lane: lane, loop: !!rd.highway, wps: [] };
      traffic.push(t);
    }
    for (let i = 0; i < 6; i++) pathCar(ring, i * 700, i % 2 ? 1 : -1, 5.5, i);
    pathCar(mtn, 200, 1, 2.8, 2); pathCar(mtn, 1600, -1, 2.8, 5);
  })();
  function updatePathCar(t, dt) {
    if (t.hit > 0) { t.hit -= dt; t.v *= Math.exp(-dt * 3); }
    let target = t.hp <= 0 ? 0 : (t.loop ? 20 : 12);
    if (t.hold > 0) { t.hold -= dt; target = 0; }
    const fx = Math.sin(t.h), fz = Math.cos(t.h);
    const ox = st.x - t.x, oz = st.z - t.z, ahead = ox * fx + oz * fz, side = Math.abs(ox * fz - oz * fx);
    if (ahead > 0 && ahead < 16 && side < 2.4) target = Math.min(target, Math.max(0, (ahead - 7)));
    t.v += Math.max(-12 * dt, Math.min(4 * dt, target - t.v));
    const total = t.L[t.L.length - 1];
    t.s += t.dir * t.v * dt;
    if (t.loop) t.s = ((t.s % total) + total) % total;
    else if (t.s > total - 5 || t.s < 5) { t.dir = -t.dir; t.s = Math.max(5, Math.min(total - 5, t.s)); }
    let lo = 0, hi = t.L.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (t.L[mid] <= t.s) lo = mid; else hi = mid; }
    const a = t.path.pts[lo], b = t.path.pts[hi], f = (t.s - t.L[lo]) / Math.max(0.01, t.L[hi] - t.L[lo]);
    let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    if (t.dir < 0) { dx = -dx; dz = -dz; }
    const rx = dz, rz = -dx;  // right side
    t.x = a[0] + (b[0] - a[0]) * f + rx * t.lane; t.z = a[1] + (b[1] - a[1]) * f + rz * t.lane;
    t.h = Math.atan2(dx, dz);
    const y = t.path.h[lo] + (t.path.h[hi] - t.path.h[lo]) * f;
    t.m.position.set(t.x, y + 0.1, t.z); t.m.rotation.y = t.h;
  }

  // ---------- Real vehicle, aircraft and army models (shared, many copies) ----------
  // each file is loaded once; copies share geometry. Wheels (wheel_*) spin, rotors (rotor_*) turn.
  // the player's car loads first; the shared models wait for it, then load two at a time (keeps the phone smooth)
  function libPump() {
    while (libActive < 4 && libQueue.length) {
      const job = libQueue.shift(); libActive++;
      BABYLON.SceneLoader.LoadAssetContainerAsync(job.dir, job.file, scene).then(function (c) {
        c.meshes.forEach(function (m) { m.isPickable = false; }); job.ok(c);
      }).catch(function (e) { console.warn("model failed", job.dir + job.file, e && e.message); job.bad(e); }).then(function () { libActive--; libPump(); });
    }
  }
  function libLoad(key, prio) {
    const L = LIB[key];
    if (!libCont[key]) {
      const i = L.f.lastIndexOf("/");
      libCont[key] = carReadyP.then(function () {
        const base = (window.WC_REMOTE && window.WC_REMOTE[L.f]) ? "https://puspendergmail-hub.github.io/wolf-city/models/" : "models/";
        return new Promise(function (ok, bad) { const job = { dir: base + L.f.slice(0, i + 1), file: L.f.slice(i + 1), ok: ok, bad: bad }; if (prio === "now") { BABYLON.SceneLoader.LoadAssetContainerAsync(job.dir, job.file, scene).then(function (c) { c.meshes.forEach(function (m) { m.isPickable = false; }); ok(c); }).catch(function (e) { bad(e); }); return; } if (prio) libQueue.unshift(job); else libQueue.push(job); libPump(); });
      });
    }
    return libCont[key];
  }
  // make a copy: returns { node, wheels: [{n, r}], rotors: [{n, axis}] } ; node faces +z, base at y=0, real size
  function libSpawn(key, parent, prio) {
    const L = LIB[key];
    return libLoad(key, prio).then(function (c) {
      const inst = c.instantiateModelsToScene(function (n) { return n; }, false);
      const root = inst.rootNodes[0];
      try { hideBadges(root.getChildMeshes(false)); } catch (e) { /* */ }
      const hold = new BABYLON.TransformNode("lib_" + key, scene);
      const mid = new BABYLON.TransformNode("libf_" + key, scene);
      mid.parent = hold; root.parent = mid;
      if (L.flip) mid.rotation.y = Math.PI;
      let bb = root.getHierarchyBoundingVectors(true);
      let sz = bb.max.subtract(bb.min);
      if (L.maxLen && sz.x > sz.z * 1.05) { mid.rotation.y += Math.PI / 2; mid.computeWorldMatrix(true); root.computeWorldMatrix(true); bb = root.getHierarchyBoundingVectors(true); sz = bb.max.subtract(bb.min); }
      const k = L.h ? L.h / Math.max(0.001, sz.y) : L.len ? L.len / Math.max(0.001, L.maxLen ? Math.max(sz.x, sz.z) : sz.z) : (L.scale || 1);
      hold.scaling.setAll(k);
      root.position.y = -bb.min.y;
      const out = { node: hold, wheels: [], rotors: [], k: k, dir: L.flip ? -1 : 1 };
      if (L.anim && inst.animationGroups) inst.animationGroups.forEach(function (g) { g.play(true); });
      else if (inst.animationGroups) inst.animationGroups.forEach(function (g) { g.stop(); });
      hold.computeWorldMatrix(true); mid.computeWorldMatrix(true); root.computeWorldMatrix(true);
      const splitW = {};
      root.getChildTransformNodes(false).forEach(function (n) {
        const sm = /^(wheel_[lr][fr])(\.\d+)?$/i.exec(n.name);
        if (sm) { (splitW[sm[1].toLowerCase()] = splitW[sm[1].toLowerCase()] || []).push(n); return; }
        if (/^wheel/.test(n.name)) { const b2 = n.getHierarchyBoundingVectors(true); out.wheels.push({ n: n, r: Math.max(0.15, (b2.max.y - b2.min.y) / 2) }); }
        else if (/^rotor_/.test(n.name)) out.rotors.push({ n: n, axis: n.name.charAt(6) });
      });
      // wheels cut out of merged models: their node origin is not the wheel centre, so they turn on a pivot at the centre
      const hinv = hold.getWorldMatrix().clone().invert();
      Object.keys(splitW).forEach(function (k2) {
        let mn = null, mx = null;
        splitW[k2].forEach(function (n) { const bb = n.getHierarchyBoundingVectors(true); if (!isFinite(bb.min.x)) return; mn = mn ? BABYLON.Vector3.Minimize(mn, bb.min) : bb.min.clone(); mx = mx ? BABYLON.Vector3.Maximize(mx, bb.max) : bb.max.clone(); });
        if (!mn) return;
        const pv = new BABYLON.TransformNode("wPivot", scene); pv.parent = hold;
        pv.position.copyFrom(BABYLON.Vector3.TransformCoordinates(mn.add(mx).scale(0.5), hinv)); pv.computeWorldMatrix(true);
        splitW[k2].forEach(function (n) { n.setParent(pv); });
        out.wheels.push({ n: pv, r: Math.max(0.15, (mx.y - mn.y) / 2) });
      });
      if (parent) hold.parent = parent;
      return out;
    });
  }
  // spin wheels (v = speed m/s) and rotors
  function libAnim(o, v, dt, rotorSpeed) {
    if (!o) return;
    for (let i = 0; i < o.wheels.length; i++) o.wheels[i].n.rotation.x += o.dir * v * dt / o.wheels[i].r;
    for (let i = 0; i < o.rotors.length; i++) { const r = o.rotors[i].n; if (o.rotors[i].axis === "y") r.rotation.y += rotorSpeed * dt; else r.rotation.x += rotorSpeed * 1.6 * dt; }
  }
  // traffic gets real models (the old box cars stay as a fallback until a model is ready)
  // city cars (first TRAFFIC_N), then the highway / mountain cars use HWY_MODELS; buses stop at the bus stops
  const TRAFFIC_MODELS = ["taxi", "m5cs", "busA", "police", "escalade", "ambulance", "ghost", "busC", "rrsport", "taxi", "gblack", "busB", "m5cs", "vulkan", "escalade", "rrsport", "police", "taxi", "ghost", "m5cs"];
  const HWY_MODELS = ["gblack", "bus", "taxi", "vulkan", "escalade", "busB", "m5cs", "m5cs", "escalade", "rrsport", "ghost", "armytruck"];
  setTimeout(function () {
    traffic.forEach(function (t, i) {
      const key = t.path ? HWY_MODELS[i % HWY_MODELS.length] : TRAFFIC_MODELS[i % TRAFFIC_MODELS.length];
      t.visKey = key;
      if (!t.path && /^bus|cvBus/.test(key)) t.bus = true;
      if (!t.path && (key === "cvPolice" || key === "police")) t.patrol = true;
      try { t.m.isVisible = false; t.m.getChildMeshes(false).forEach(function (q) { q.isVisible = false; }); } catch (e) { /* */ }
      libSpawn(key, t.m).then(function (o) {
        t.vis = o; t.m.isVisible = false;
        if (t.patrol) {    // flashing light bar on the patrol cars
          const lr = BABYLON.MeshBuilder.CreateBox("plr", { width: 0.4, height: 0.12, depth: 0.25 }, scene), lb = lr.clone("plb");
          lr.material = sirenR; lb.material = sirenB; lr.parent = t.m; lb.parent = t.m; lr.position.set(-0.3, 1.93, -0.3); lb.position.set(0.3, 1.93, -0.3); t.lights = [lr, lb];
        }
      }).catch(function (e) { console.warn("traffic model", key, e); });
    });
  }, 1500);

  // ---------- Airport and army base: parked planes, helicopters, tanks; aircraft flying over the map ----------
  const flyers = [], parkedRot = [];
  // ---------- Army tanks, trucks and helicopters you can take (they go back to their place when you leave them) ----------
  const BORROW_KIND = { abrams: "tank", t90: "tank", leopard: "tank", armytruck: "truck", md84: "truck", tiger: "truck", bmp3: "tank", type10: "tank",
    f16: "plane", kf21: "plane", bizjet: "plane", crj: "plane", yacht: "boat", speedboat: "boat", jetski: "boat", submarine: "boat",
    heli1: "heli", apache: "heli", blackhawk: "heli", seahawk: "heli", comanche: "heli", huey: "heli", dauphin: "heli", griffon: "heli" };
  const BORROW_STATS = { tank: { speed: 0.55, accel: 0.5, grip: 1.6 }, truck: { speed: 0.8, accel: 0.6, grip: 1.05 }, heli: { speed: 1.2, accel: 1, grip: 1 }, plane: { speed: 1, accel: 1, grip: 1 }, boat: { speed: 1, accel: 1, grip: 1 } };
  const borrowSpots = [];
  // private aircraft you buy once (like GTA): walk up to one at the airport, buy it, then fly it any time
  const AIR_SALE = { bizjet: { name: "Wolf Private Jet", price: 300000 }, crj: { name: "Wolf Business Jet XL", price: 650000 },
    yacht: { name: "Wolf Super Yacht", price: 450000, boat: true }, speedboat: { name: "Wolf Speedboat", price: 45000, boat: true }, jetski: { name: "Wolf Jet Ski", price: 15000, boat: true }, submarine: { name: "Wolf Deep Submarine", price: 900000, boat: true } };
  function airOwned(key) { return !AIR_SALE[key] || !!(save.air && save.air[key]); }
  function buyAircraft(b) {
    const S = AIR_SALE[b.key];
    info((S.boat ? "🛥 " : "✈️ ") + S.name, "<div class='row'><span><b>" + (S.boat ? "Your own boat" : "Your own aircraft") + "</b><br><small>" + (S.boat ? "Moored at Wolf Marina, ready to sail any time." : "Parked at the airport, ready to fly any time. Take off from the runway.") + "</small></span></div>" +
      "<div class='row'><span><b>Price</b></span><span>" + money(S.price) + "</span></div><div class='row'><span></span><button id='airBuy'>BUY</button></div>");
    document.getElementById("airBuy").onclick = function () {
      if (save.gold < S.price) { toast("Not enough gold"); return; }
      save.gold -= S.price; save.air = save.air || {}; save.air[b.key] = true; writeSave(); updateHud();
      document.getElementById("menuinfo").style.display = "none"; toast("🎉 " + S.name + " is yours! " + (S.boat ? "Tap BOAT to sail" : "Tap FLY to take off"));
    };
  }
  function nearBorrow() {
    let best = null, bd = 9;
    borrowSpots.forEach(function (b) { if (b === tempSpot) return; const d = Math.hypot(b.x - pl.x, b.z - pl.z) - (b.r ? b.r - 9 : 0); if (d < bd && Math.abs(pl.y - b.y) < 4) { bd = d; best = b; } });
    return best;
  }
  function takeVehicle(b) {
    if (tempSpot && tempSpot.o) tempSpot.o.node.setEnabled(true);
    if (tempSpot) setDeck(tempSpot.deck, true);
    const L = LIB[b.key], kind = BORROW_KIND[b.key];
    tempCar = Object.assign({ id: "b_" + b.key, name: b.key, file: L.f, len: L.len || 8, cur: "gold", price: 0, paint: null, desc: "", kind: kind, flip: !!L.flip }, BORROW_STATS[kind]);
    tempSpot = b; if (b.o) b.o.node.setEnabled(false); setDeck(b.deck, false);
    flight.on = false; flight.alt = 0; flight.thr = 0; flight.spd = 0; flight.pitch = 0; flight.bank = 0; flight.vy = 0;
    tempCar.loading = true;
    const tc = tempCar;
    loadCar(tempCar.file, tempCar.len).then(function () {
      tc.loading = false;
      if (tempCar !== tc) return;
      applyCar(true);
      respawn({ x: b.x, z: b.z, heading: b.h + (L.flip && kind !== "plane" ? Math.PI : 0) });
      st.y = b.y; pl.seat = "driver"; enterCar(true);
      if (kind === "plane") { flight.home = { x: b.x, z: b.z, h: b.h, y: b.y }; toast("✈️ Pilot seat: GAS = more power, BRAKE = less power. Taxi to a runway, over 220 km/h press ▲ to take off. Steer to bank and turn, ▼ to dive. Land slowly and level!"); } else
      if (kind === "boat") { flight.spd = 0; toast("🚤 GAS to go, steer to turn. Get off at the marina pier."); return; }
      toast(kind === "heli" ? "Helicopter: ▲ ▼ to go up and down, steer to turn, gas to fly forward" : kind === "tank" ? "Tank: slow but heavy 🪖" : "Army truck 🚚");
    });
  }
  function returnVehicle() {
    if (!tempCar || tempCar.loading) return;
    if (tempSpot && tempSpot.o) tempSpot.o.node.setEnabled(true);
    if (tempSpot) setDeck(tempSpot.deck, true);
    tempCar = null; tempSpot = null; flight.on = false; planeHud(null);
    applyCar();
  }
  // helicopter flight
  const flight = { on: false, alt: 0, up: 0, down: 0, tiltF: 0, tiltR: 0, vy: 0, thr: 0, spd: 0, pitch: 0, bank: 0, home: null, crashT: 0 };
  // ---------- Fighter jet flight: throttle, take-off roll, pitch with ▲ ▼, bank to turn, stall, landing or crash ----------
  let hudEl = null;
  function planeHud(txt) {
    if (!hudEl) { hudEl = document.createElement("div"); hudEl.id = "planeHud"; hudEl.style.cssText = "position:fixed;top:54px;left:50%;transform:translateX(-50%);background:rgba(10,20,30,.6);color:#bff;font:700 13px/1.3 system-ui,sans-serif;padding:5px 12px;border-radius:12px;z-index:6;pointer-events:none;white-space:nowrap;display:none"; document.body.appendChild(hudEl); }
    hudEl.style.display = txt ? "block" : "none"; if (txt) hudEl.textContent = txt;
  }
  const V_ROT = 62, V_STALL = 52;
  function updatePlane(dt) {
    const F = flight, g = W.groundH(st.x, st.z, st.y);
    if (F.crashT > 0) {                                  // after a crash: wait, then the jet is back at its hangar
      F.crashT -= dt;
      if (F.crashT <= 0 && F.home) { F.thr = F.spd = F.pitch = F.bank = F.vy = 0; respawn({ x: F.home.x, z: F.home.z, heading: F.home.h }); st.y = F.home.y; toast("✈️ A new jet is ready in the hangar"); }
      return;
    }
    const onGround = st.y <= g + 0.15;
    // throttle
    if (input.gas) F.thr = Math.min(1, F.thr + dt * 0.45);
    if (input.brake || input.rev) F.thr = Math.max(0, F.thr - dt * 0.7);
    const turn = input.axisOn ? input.axis : (input.left ? -1 : 0) + (input.right ? 1 : 0);
    const pin = (F.up ? 1 : 0) - (F.down ? 1 : 0);
    // speed: thrust - air drag - gravity along the path - rolling friction / wheel brakes on the ground
    let acc = F.thr * 30 - 0.00095 * F.spd * F.spd - 9.8 * Math.sin(F.pitch);
    if (onGround) acc -= (input.brake || input.rev) && F.thr === 0 ? 9 : 0.6;
    F.spd = Math.max(0, F.spd + acc * dt);
    if (onGround) {
      // steer the nose wheel, lift the nose only above rotation speed
      st.heading += turn * dt * 0.7 * Math.min(1, F.spd / 8) / (1 + F.spd / 40);
      F.bank += (0 - F.bank) * Math.min(1, dt * 6);
      if (pin > 0 && F.spd > V_ROT) F.pitch = Math.min(0.3, F.pitch + dt * 0.35);
      else F.pitch += (0 - F.pitch) * Math.min(1, dt * 3);
      F.vy = F.spd * Math.sin(F.pitch);
      if (F.vy < 0) F.vy = 0;
    } else {
      // in the air: ▲ ▼ change the pitch, steering banks the wings and the bank turns the jet
      F.pitch += pin * dt * 0.7;
      if (!pin) F.pitch *= Math.exp(-dt * (F.pitch < 0 ? 0.5 : 0.25));        // gentle auto-trim back to level flight
      F.pitch -= Math.abs(Math.sin(F.bank)) * 0.05 * dt;                       // a hard turn costs a little height
      F.bank += (turn * 1.05 - F.bank) * Math.min(1, dt * (turn ? 2.2 : 1.4));
      st.heading += 9.8 * Math.tan(F.bank) / Math.max(F.spd, 45) * dt * 2.2;
      if (F.spd < V_STALL) F.pitch -= (1 - F.spd / V_STALL) * dt * 0.9;      // stall: the nose drops
      F.pitch = Math.max(-0.85, Math.min(0.85, F.pitch));
      F.vy = F.spd * Math.sin(F.pitch) - Math.max(0, 1 - F.spd / V_STALL) * 14;
    }
    const hs = F.spd * Math.cos(F.pitch);
    st.vx = Math.sin(st.heading) * hs; st.vz = Math.cos(st.heading) * hs;
    st.x += st.vx * dt; st.z += st.vz * dt; st.y += F.vy * dt;
    const lim = W.HALF - 30;
    if (Math.abs(st.x) > lim || Math.abs(st.z) > lim) { st.x = Math.max(-lim, Math.min(lim, st.x)); st.z = Math.max(-lim, Math.min(lim, st.z)); st.heading += Math.PI * dt; }
    st.y = Math.min(st.y, 1400);
    const g2 = W.groundH(st.x, st.z, st.y);
    if (st.y < g2) {
      // touching the ground: a soft, level landing rolls on, anything else is a crash
      if (!onGround && (F.vy < -8 || Math.abs(F.bank) > 0.45 || F.pitch < -0.25 || F.spd > 115)) {
        F.crashT = 2.5; camShake = 1.5; st.y = g2; F.spd = 0; F.thr = 0;
        try { if (typeof explodeAt === "function") explodeAt(st.x, g2 + 1, st.z); } catch (e) {}
        toast("💥 Crash! Land slower and keep the wings level");
        return;
      }
      if (!onGround) { landSquash = 0.5; camShake = 0.3; if (F.spd > 20) toast("✅ Smooth landing!"); }
      st.y = g2; F.vy = 0; F.pitch = Math.max(0, F.pitch);
    }
    st.air = st.y > g2 + 0.5; st.vy = F.vy; st.vF = F.spd;
    st.pitch = -F.pitch; st.roll = -F.bank;
    car.position.set(st.x, st.y, st.z);
    car.rotation.set(st.pitch, st.heading, st.roll);
    blob.position.set(st.x, g2 + 0.06, st.z); blob.visibility = Math.max(0, 1 - (st.y - g2) / 40);
    planeHud("✈️ " + Math.round(F.spd * 3.6) + " km/h   ⬆ " + Math.round(st.y - g2) + " m   🔥 " + Math.round(F.thr * 100) + "%" + (!onGround && F.spd < V_STALL ? "   ⚠ STALL" : onGround && F.spd > V_ROT ? "   ▲ TAKE OFF" : ""));
  }
  function updateHeli(dt) {
    const g = W.groundH(st.x, st.z, st.y);
    const lift = (flight.up ? 1 : 0) - (flight.down ? 1 : 0);
    flight.vy += (lift * 7 - flight.vy) * Math.min(1, dt * 2.5);
    st.y += flight.vy * dt;
    if (st.y < g) { st.y = g; flight.vy = Math.max(0, flight.vy); }
    st.y = Math.min(st.y, g + 260);
    const airborne = st.y > g + 0.6;
    const turn = input.axisOn ? input.axis : (input.left ? -1 : 0) + (input.right ? 1 : 0);
    if (airborne) st.heading += turn * 1.1 * dt;
    const fwd = airborne ? ((input.gas ? 1 : 0) - (input.rev || input.brake ? 0.6 : 0)) : 0;
    const fx = Math.sin(st.heading), fz = Math.cos(st.heading);
    st.vx += (fx * fwd * 45 - st.vx) * Math.min(1, dt * 0.9);
    st.vz += (fz * fwd * 45 - st.vz) * Math.min(1, dt * 0.9);
    if (!airborne) { st.vx *= Math.exp(-dt * 6); st.vz *= Math.exp(-dt * 6); }
    st.x += st.vx * dt; st.z += st.vz * dt;
    const lim = W.HALF - 20; st.x = Math.max(-lim, Math.min(lim, st.x)); st.z = Math.max(-lim, Math.min(lim, st.z));
    flight.tiltF += (fwd * 0.18 - flight.tiltF) * Math.min(1, dt * 2);
    flight.tiltR += (turn * 0.15 * (airborne ? 1 : 0) - flight.tiltR) * Math.min(1, dt * 2);
    st.pitch = flight.tiltF; st.roll = -flight.tiltR; st.air = airborne; st.vy = flight.vy;
    car.position.set(st.x, st.y, st.z);
    car.rotation.set(st.pitch, st.heading, st.roll);
    blob.position.set(st.x, g + 0.06, st.z); blob.visibility = Math.max(0, 1 - (st.y - g) / 30);
    if (carModel && carModel.rotors) carModel.rotors.forEach(function (r) { r.rotation.y += dt * 40; });
  }

  setTimeout(function () {
    const place = function (key, x, z, h, y, rotor) {
      const spot = BORROW_KIND[key] ? { key: key, x: x, z: z, h: h || 0, y: (y === undefined ? W.groundH(x, z) : y), o: null } : null;
      if (spot) borrowSpots.push(spot);
      return libSpawn(key).then(function (o) {
        o.node.position.set(x, (y === undefined ? W.groundH(x, z) : y), z); o.node.rotation.y = h || 0;
        if (rotor) parkedRot.push(o);
        if (spot) { spot.o = o; if (spot === tempSpot) o.node.setEnabled(false); }
        return o;
      }).catch(function (e) { console.warn("prop", key, e); });
    };
    const R = W.runway, A = W.ARMY;
    // airport: airliners at the gates of both terminals, cargo and business jets, heliport
    seaSpawnAll();
    W.terminals.forEach(function (TT, ti) {
      place(ti ? "a340" : "jet787", TT.x + TT.w / 2 + (ti ? 78 : 70), TT.doorsE[0][0] + 4, -Math.PI / 2);
      place(ti ? "a320" : "jet787", TT.x + TT.w / 2 + 70, TT.doorsE[2][0] + 4, -Math.PI / 2);
      place("crj", TT.x + TT.w / 2 + 50, TT.doorsE[1][0] + 4, -Math.PI / 2);
    });
    place("jet787", 1730, 330, -Math.PI / 2);
    place("a340", 1740, 1060, -Math.PI / 2);
    place("bizjet", 1700, -480, -Math.PI / 2);
    place("bizjet", 1700, -540, -Math.PI / 2);
    place("a320", 1700, -620, -Math.PI / 2);
    place("skycrane", 1795, -720, 0, undefined, true);
    place("harley", 1486, -200, 0.4); place("harley", 1486, -196, 0.4); place("tahoe", 1470, -150, 0); place("charger", 1470, -165, 0);
    place("dauphin", 1640, -720, 0); place("griffon", 1690, -720, 0); place("huey", 1740, -720, 0);
    place("heli1", 1640, -800, 0); [1640, 1690, 1740].forEach(function (hx) { place("helipadM", hx, -800, 0, W.groundH(hx, -800) + 0.42); });
    W.hangars.forEach(function (h2) { place("hangar", h2.x, h2.z, Math.PI / 2); });
    // air force base: hangars open to the south (runways), a fighter in each, big transports on the apron
    const AB = W.AIRBASE;
    if (AB && AB.hangars) {
      AB.hangars.forEach(function (h2) { place("hangar", h2.x, h2.z, Math.PI, AB.h); });
      AB.jets.forEach(function (j) { place(j[2], j[0], j[1], Math.PI, AB.h); });
      AB.bigJets.forEach(function (j) { place(j[2], j[0], j[1], Math.PI / 2, AB.h); });
    }
    // army base: everything parked on the base ground (y = A.h)
    if (A) {
      (A.tanksPark || []).forEach(function (t, i) { place(["abrams", "t90", "leopard"][i % 3], t[0], t[1], Math.PI, A.h); });
      (A.patriot || []).forEach(function (t) { place("patriot", t[0], t[1], Math.PI, A.h); });
      (A.jets || []).forEach(function (j, i) { place(i ? "c18" : "c17", j[0], j[1], j[2], A.h); });
      (A.towers || []).forEach(function (t) { place("watchtower", t[0], t[1], 0, A.h); });
      const hp = A.helipads || [];
      ["apache", "blackhawk", "chinook"].forEach(function (k, i) { if (hp[i]) place(k, hp[i][0], hp[i][1], Math.PI, A.h + 0.2, true); });
      if (A.osprey) place("osprey", A.osprey[0], A.osprey[1], Math.PI, A.h);
      (A.vehPark || []).forEach(function (v) { place(v[2], v[0], v[1], Math.PI, A.h); });
      (A.fighters || []).forEach(function (v) { place(v[2], v[0], v[1], Math.PI / 2, A.h); });
      (A.extraHelis || []).forEach(function (v) { place(v[2], v[0], v[1], Math.PI, A.h + 0.2, true); });
      (A.hangarsM || []).forEach(function (h2) { place("hangar", h2[0], h2[1], Math.PI / 2, A.h); });
      if (A.command) place("milbase", A.command[0], A.command[1], 0, A.h);
      if (A.compound) place(A.compound.key, A.compound.x, A.compound.z, 0, A.h);
      (A.garageM || []).forEach(function (q) { place("garageCar", q[0], q[1], 0, A.h); });
      (A.warehouses || []).forEach(function (w) { place(w.key, w.x, w.z, Math.PI, A.h); });
      // trucks and vehicles parked at the warehouses' loading areas
      (A.warehouses || []).forEach(function (w, i) { if (w.key === "whBig") place(i ? "md84" : "armytruck", w.x + 12, w.z - w.d / 2 - 8, Math.PI, A.h); });
      (A.guards || []).forEach(function (g, i) {
        place(i % 3 === 2 ? "pSoldier" : i % 2 ? "guardB" : "guardA", g[0], g[1], g[2], A.h);
        W.addCollider({ x: g[0], z: g[1], r: 0.4, kind: "pillar" });
      });
      // cars in the car park outside the gate
      const PK = A.parking;
      if (PK) ["gPick", "gSedan", "cvVan", "gHatch", "tiger"].forEach(function (k, i) { place(k, PK.x - PK.w / 2 + 8 + i * 8, PK.z - PK.d / 2 + 4, 0); });
    }
    // bus stops with people waiting, traffic police at the busy crossings, people around town
    const PPL = ["pTrek", "pDress", "pMale7", "pVarsity", "pWarrior", "pCyber2", "pGirl", "pExec1", "pExec2", "pCyber1", "pScifi"];
    (W.busStops || []).forEach(function (b, i) {
      const face = b.axis === 0 ? (b.dir > 0 ? -Math.PI / 2 : Math.PI / 2) : (b.dir > 0 ? 0 : Math.PI);
      const y = W.cityH(b.x, b.z) + 0.15;
      place("busstopM", b.x, b.z, face + Math.PI, y);
      if (i % 2 === 0) place(PPL[i % PPL.length], b.x + (b.axis === 1 ? 2.5 : 0), b.z + (b.axis === 0 ? 2.5 : 0), face, y);
    });
    (W.copPosts || []).forEach(function (c, i) { place(i % 2 ? "pCopF" : "pCop", c.x, c.z, c.h, W.cityH(c.x, c.z) + 0.15); W.addCollider({ x: c.x, z: c.z, r: 0.4, kind: "pillar" }); });
    (W.bumps || []).forEach(function (b) { place("bumpM", b.x, b.z, b.axis === 0 ? 0 : Math.PI / 2, W.cityH(b.x, b.z) + 0.02); });
    const fs = W.placements.find(function (p) { return p.model === "firestation"; });
    if (fs) { place("pFire", fs.x + fs.hw + 3, fs.z + 4, -Math.PI / 2, 0.15); place("pFire", fs.x + fs.hw + 3, fs.z - 2, -Math.PI / 2, 0.15); }
    place("pDancer", W.PLAZA.cx + 6, W.PLAZA.cz - W.PLAZA.R - 6, Math.PI, W.cityH(W.PLAZA.cx, W.PLAZA.cz - W.PLAZA.R - 6) + 0.15);
    place("pBoy", W.PLAZA.cx - 5, W.PLAZA.cz - W.PLAZA.R - 7, 2.6, W.cityH(W.PLAZA.cx, W.PLAZA.cz - W.PLAZA.R - 7) + 0.15);
    place("pScifi", W.showroom.x + W.showroom.w / 2 + 6, W.showroom.z + 10, -Math.PI / 2, 0.2);
    place("pExec2", W.showroom.x - 10, W.showroom.z - 6, Math.PI / 2, 0.2);
    if (W.MOTEGI && W.MOTEGI.line) { const q = W.MOTEGI.line[0]; place("pDriver", q[0] + 14, q[1] + 6, 0); place("pRaceDrv", q[0] + 12, q[1] + 9, 0.5); place("rc14", q[0] + 18, q[1] + 6, 0); }
    // aircraft carrier out at sea
    place("carrier", 300, -1760, Math.PI / 2, W.WATER - 9);
    place("enterprise", -200, -1800, Math.PI / 2, W.WATER - 9);
    // flying: an airliner circling high, helicopters over the city and the army base
    const fly = function (key, cx, cz, rad, y, speed, rotor) {
      libSpawn(key).then(function (o) { flyers.push({ o: o, cx: cx, cz: cz, rad: rad, y: y, w: speed / rad, a: Math.random() * 6.28, rotor: rotor }); }).catch(function () {});
    };
    fly("jet787", 300, 0, 1500, 330, 75, 0);
    fly("blackhawk", 0, 0, 520, 120, 28, 30);
    fly("apache", (A ? (A.x0 + A.x1) / 2 : 1500), (A ? (A.z0 + A.z1) / 2 : 900), 380, 90, 24, 32);
    fly("dauphin", 900, -300, 700, 140, 30, 30);
  }, 3000);
  function updateVehicleModels(dt) {
    for (let i = 0; i < traffic.length; i++) { const t = traffic[i]; if (t.vis) libAnim(t.vis, t.v || 0, dt, 0); }
    for (let i = 0; i < cops.length; i++) { const c = cops[i]; if (c.vis) libAnim(c.vis, c.v || 0, dt, 0); }
    for (let i = 0; i < flyers.length; i++) {
      const f = flyers[i]; f.a += f.w * dt;
      const x = f.cx + Math.cos(f.a) * f.rad, z = f.cz + Math.sin(f.a) * f.rad;
      f.o.node.position.set(x, f.y + Math.sin(f.a * 3) * 4, z);
      f.o.node.rotation.y = Math.atan2(-Math.sin(f.a), Math.cos(f.a));   // heading along the circle
      f.o.node.rotation.z = -0.18;                                          // banking into the turn
      libAnim(f.o, 0, dt, f.rotor);
    }
    for (let i = 0; i < parkedRot.length; i++) libAnim(parkedRot[i], 0, dt, 1.5);   // idling rotors turn slowly
  }

  // ---------- Police and wanted level ----------
  let wanted = 0, wantedCool = 0, bustedT = 0;
  const cops = [];
  const starsEl = document.getElementById("stars");
  const copTpl = (function () {
    const white = pbr("copW", new BABYLON.Color3(0.92, 0.92, 0.92), 0.3, 0.5);
    const black = pbr("copB", new BABYLON.Color3(0.05, 0.05, 0.06), 0.3, 0.5);
    const glassC = pbr("copG", new BABYLON.Color3(0.05, 0.07, 0.09), 0.08, 0.6);
    const tyre = pbr("copT", new BABYLON.Color3(0.03, 0.03, 0.03), 0.9);
    const headC = pbr("copH", new BABYLON.Color3(1, 1, 0.9), 0.3); headC.emissiveColor = new BABYLON.Color3(0.9, 0.9, 0.8);
    const tailC = pbr("copTl", new BABYLON.Color3(0.6, 0, 0), 0.3); tailC.emissiveColor = new BABYLON.Color3(0.6, 0.02, 0.02);
    const m = buildNpcCar("sedan", black, glassC, tyre, headC, tailC, "police", white);
    m.isVisible = false;
    return m;
  })();
  const sirenR = pbr("sirR", new BABYLON.Color3(1, 0, 0), 0.3), sirenB = pbr("sirB", new BABYLON.Color3(0, 0.2, 1), 0.3);
  function addCop() {
    const p = me();
    // appear on a street behind the player, out of sight
    const ang = (mode === "foot" ? footYaw : st.heading) + Math.PI + (Math.random() - 0.5);
    let x = p.x + Math.sin(ang) * 140, z = p.z + Math.cos(ang) * 140;
    const L = W.cityLines;
    if (Math.abs(x) < W.CITY_R && Math.abs(z) < W.CITY_R) { x = L.reduce(function (a, b) { return Math.abs(b - x) < Math.abs(a - x) ? b : a; }); }
    const inst = copTpl.createInstance("cop" + cops.length);
    const r = BABYLON.MeshBuilder.CreateBox("sr", { width: 0.45, height: 0.15, depth: 0.3 }, scene); r.material = sirenR; r.parent = inst; r.position.set(-0.3, 1.62, -0.25);
    const b = BABYLON.MeshBuilder.CreateBox("sb", { width: 0.45, height: 0.15, depth: 0.3 }, scene); b.material = sirenB; b.parent = inst; b.position.set(0.3, 1.62, -0.25);
    const cop = { m: inst, x: x, z: z, h: Math.atan2(p.x - x, p.z - z), v: 0, hp: 100, stuck: 0, lights: [r, b] };
    cops.push(cop);
    const COPM = ["police", "charger", "tahoe", "mustangpd", "police"];
    libSpawn(COPM[(Math.random() * COPM.length) | 0], inst).then(function (o) {
      cop.vis = o; inst.isVisible = false;
      inst.computeWorldMatrix(true); const bb = o.node.getHierarchyBoundingVectors(true), top = bb.max.y - inst.position.y + 0.08;
      r.position.y = top; b.position.y = top;
    }).catch(function () {});
  }
  function addWanted(n, why) {
    if (inMenu || mission) return;
    const before = wanted;
    wanted = Math.min(5, wanted + n);
    wantedCool = 0;
    if (wanted > before) toast("🚨 Police! " + "★".repeat(wanted) + (why ? " (" + why + ")" : ""));
  }
  function clearWanted() {
    wanted = 0;
    cops.forEach(function (c) { c.m.dispose(); });
    cops.length = 0;
  }
  function updatePolice(dt) {
    starsEl.textContent = wanted ? "★".repeat(wanted) + "☆".repeat(5 - wanted) : "";
    starsEl.className = "ui" + (wanted && cops.some(function (c) { return Math.hypot(c.x - me().x, c.z - me().z) < 120; }) ? " flash" : "");
    if (!wanted) return;
    const want = Math.min(4, wanted);
    if (cops.length < want && Math.random() < dt) addCop();
    const p = me();
    let nearest = 1e9;
    const flash = Math.floor(clock * 6) % 2;
    cops.forEach(function (c) {
      c.lights[0].material.emissiveColor = flash ? new BABYLON.Color3(1, 0, 0) : new BABYLON.Color3(0.15, 0, 0);
      c.lights[1].material.emissiveColor = flash ? new BABYLON.Color3(0, 0.05, 0.15) : new BABYLON.Color3(0, 0.3, 1);
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz);
      nearest = Math.min(nearest, d);
      if (c.hp <= 0) { c.v *= Math.exp(-dt * 2); }
      else {
        // pursuit: aim a bit ahead of the player
        const lead = mode === "car" ? Math.min(1.5, d / 30) : 0;
        const tx = p.x + (mode === "car" ? st.vx * lead : 0), tz = p.z + (mode === "car" ? st.vz * lead : 0);
        const want2 = Math.atan2(tx - c.x, tz - c.z);
        let dh = ((want2 - c.h + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
        c.h += dh * Math.min(1, dt * 2.6);
        const top = MAX_SPEED * (0.75 + wanted * 0.06);
        const tgt = d < 7 ? Math.max(0, d - 4) : top;
        c.v += Math.max(-15 * dt, Math.min(9 * dt, tgt - c.v));
      }
      c.x += Math.sin(c.h) * c.v * dt; c.z += Math.cos(c.h) * c.v * dt;
      // buildings push police cars out; if stuck, they jump back onto the road behind you
      W.nearColliders(c.x, c.z, near2);
      near2.forEach(function (o) {
        if (o.broken) return;
        if (o.hw !== undefined) {
          const qx = Math.max(o.x - o.hw, Math.min(o.x + o.hw, c.x)), qz = Math.max(o.z - o.hd, Math.min(o.z + o.hd, c.z));
          const ex = c.x - qx, ez = c.z - qz, ed = Math.hypot(ex, ez);
          if (ed < 1.4 && ed > 1e-3) { c.x += ex / ed * (1.4 - ed); c.z += ez / ed * (1.4 - ed); c.v *= 0.7; }
        } else if (o.kind === "prop" && c.v > 3) knock(o, Math.sin(c.h) * c.v, Math.cos(c.h) * c.v, c.v);
        else if (o.kind === "lamp" && c.v > 3) breakLamp(o, Math.sin(c.h), Math.cos(c.h));
      });
      if (c.v < 2 && d > 25 && c.hp > 0) { c.stuck += dt; if (c.stuck > 3) { c.m.dispose(); c.dead = true; } } else c.stuck = 0;
      // ram the player's car
      if (mode === "car" && d < 3.2) {
        const nx = dx / (d || 1), nz = dz / (d || 1);
        st.x += nx * (3.2 - d) * 0.5; st.z += nz * (3.2 - d) * 0.5;
        c.x -= nx * (3.2 - d) * 0.5; c.z -= nz * (3.2 - d) * 0.5;
        const rel = c.v - (st.vx * Math.sin(c.h) + st.vz * Math.cos(c.h));
        if (rel > 5) { hit(rel * 0.5, new BABYLON.Vector3(nx, 0, nz), new BABYLON.Vector3(st.x - nx * 2, st.y + 0.7, st.z - nz * 2)); c.v *= 0.5; }
      }
      c.m.position.set(c.x, W.groundH(c.x, c.z) + 0.04, c.z); c.m.rotation.y = c.h;
    });
    for (let i = cops.length - 1; i >= 0; i--) if (cops[i].dead) cops.splice(i, 1);
    // busted: slow and surrounded
    const slow = mode === "foot" ? true : Math.hypot(st.vx, st.vz) < 2;
    if (nearest < 6 && slow) bustedT += dt; else bustedT = Math.max(0, bustedT - dt);
    if (bustedT > 3.5) {
      bustedT = 0;
      if (mission) { endMission(false, "Busted by the police"); }
      const fine = Math.round(save.gold * 0.1), stars = wanted;
      save.gold -= fine; writeSave();
      clearWanted();
      const fade = document.getElementById("fade"); fade.textContent = "🚔 BUSTED! Fine: 🪙" + fine + (stars >= 3 ? " · ⛓ Prison" : " · 🔒 Jail"); fade.style.opacity = 1;
      setTimeout(function () {
        repairCar(); goToJail(stars);
        setTimeout(function () { fade.style.opacity = 0; }, 1200);
      }, 900);
      return;
    }
    // escape: stay far from police for a while
    if (nearest > 220) { wantedCool += dt; if (wantedCool > 14) { wanted--; wantedCool = 0; toast(wanted ? "Police are far away... " + "★".repeat(wanted) : "😎 You escaped!"); if (!wanted) clearWanted(); } }
    else wantedCool = 0;
  }

  // ---------- Missions: Story, Parking, Skill Tests, Races ----------
  const SR = { x: W.showroom.x + W.showroom.w / 2 + 14, z: W.showroom.z, heading: Math.PI / 2 };
  function R(id, cat, name, type, start, cps, time, reward) { return { id: id, cat: cat, name: name, type: type, start: start, cps: cps, time: time, reward: reward }; }
  const MISSIONS = [
    // story chapter
    { id: "m1", cat: "story", name: "Parking Test", type: "park", time: 60, reward: 300, start: SR, target: { x: W.mall.x + W.mall.w / 2 + 25, z: W.mall.z } },
    R("m2", "story", "Sprint Race", "race", { x: -167, z: -140, heading: 0 }, [[-170, 170], [-170, 450], [170, 450], [170, 170], [170, -170], [-170, -170], [-170, -150]], 80, 600),
    R("m3", "story", "Airport Dash", "time", { x: 181.5, z: -60, heading: 0 }, [[170, 170], [450, 170], [545, 150], [860, 150], [1460, 150], [1610, 300]], 90, 800),
    { id: "m4", cat: "story", name: "Drift King", type: "drift", time: 60, reward: 800, goal: 2500, start: { x: 1700, z: 0, heading: 0 } },
    R("m5", "story", "Hill Climb", "time", { x: 0, z: 548, heading: 0 }, [[0, 680], [-280, 750], [270, 860], [-280, 970], [230, 1060], [150, 1150]], 150, 1200),
    Object.assign(R("m6", "story", "Port Rush", "time", { x: 200, z: -167, heading: Math.PI / 2 }, [[450, -170], [545, -300], [820, -420], [900, -600], [880, -700]], 75, 900), { maxDamage: 40 }),
    R("m7", "story", "Highway Lap", "race", { x: 545, z: 0, heading: 0 }, [[540, 480], [0, 545], [-540, 480], [-545, 0], [-480, -545], [480, -545], [545, -60]], 110, 1300),
    R("m8", "story", "Villa Run", "time", { x: 453, z: 400, heading: 0 }, [[300, 545], [300, 610], [330, 680], [560, 690]], 45, 1000),
    R("m9", "story", "Military Rush", "time", { x: SR.x, z: SR.z, heading: Math.PI / 2 }, [[170, -40], [170, 170], [450, 170], [545, 150], [860, 150], [900, 420], [1000, 590], [1160, 625]], 120, 1600),
    // parking
    { id: "p1", cat: "park", name: "Mall Parking", type: "park", time: 50, reward: 250, start: SR, target: { x: W.mall.x + W.mall.w / 2 + 25, z: W.mall.z } },
    { id: "p2", cat: "park", name: "Bank Parking", type: "park", time: 50, reward: 250, start: { x: 158.5, z: 60, heading: Math.PI }, target: { x: W.lots[0].x, z: W.lots[0].z } },
    { id: "p3", cat: "park", name: "Airport Apron", type: "park", time: 70, reward: 350, start: { x: 1300, z: 145, heading: Math.PI / 2 }, target: { x: 1660, z: 120 } },
    { id: "p4", cat: "park", name: "Port Yard", type: "park", time: 70, reward: 350, start: { x: 700, z: -716, heading: Math.PI / 2 }, target: { x: 1150, z: -760 } },
    { id: "p5", cat: "park", name: "Hilltop Square", type: "park", time: 80, reward: 450, start: { x: 200, z: 1060, heading: 0 }, target: { x: 150, z: 1170 } },
    { id: "p6", cat: "park", name: "Showroom Door", type: "park", time: 60, reward: 300, start: { x: -167, z: 150, heading: Math.PI }, target: { x: SR.x - 4, z: SR.z } },
    // skill tests
    { id: "k1", cat: "skill", name: "Drift 1500", type: "drift", time: 50, reward: 300, goal: 1500, start: { x: 1700, z: 0, heading: 0 } },
    { id: "k2", cat: "skill", name: "Drift 3500", type: "drift", time: 60, reward: 600, goal: 3500, start: { x: 1700, z: 0, heading: 0 } },
    { id: "k3", cat: "skill", name: "Drift 6000", type: "drift", time: 70, reward: 1000, goal: 6000, start: { x: 1700, z: 0, heading: 0 } },
    { id: "k4", cat: "skill", name: "150 km/h", type: "speed", time: 25, reward: 300, goal: 150, start: { x: 1830, z: -260, heading: 0 } },
    { id: "k5", cat: "skill", name: "180 km/h", type: "speed", time: 25, reward: 600, goal: 180, start: { x: 1830, z: -260, heading: 0 } },
    { id: "k6", cat: "skill", name: "200 km/h", type: "speed", time: 25, reward: 1000, goal: 200, start: { x: 1830, z: -260, heading: 0 } },
    (function () { const J = W.jumpHw, A = J.all, s0 = A[Math.max(0, J.a0 - 40)], s1 = A[Math.max(1, J.a0 - 39)];
      return R("k7", "skill", "River Jump", "time", { x: s0[0], z: s0[1], heading: Math.atan2(s1[0] - s0[0], s1[1] - s0[1]) }, [A[J.g0 - 3], A[J.g1 + 4], A[J.b1]].map(function (p) { return [p[0], p[1]]; }), 45, 1500); })(),
    (function () { const T = W.track.pts, n = T.length, cps = [];
      for (let k = 1; k <= 12; k++) { const p = T[Math.floor(k * (n - 1) / 12)]; cps.push([p[0], p[1]]); }
      return R("k8", "skill", "Wolf Raceway", "race", { x: T[0][0], z: T[0][1], heading: Math.atan2(T[1][0] - T[0][0], T[1][1] - T[0][1]) }, cps, 170, 2500); })(),
    R("k9", "skill", "Drag Race", "time", { x: W.runway.x, z: W.runway.z - 380, heading: 0 }, [[W.runway.x, W.runway.z - 180], [W.runway.x, W.runway.z + 20], [W.runway.x, W.runway.z + 220]], 16, 900),
    // crime: police chases, bank job, army breakout (Wolf City style)
    Object.assign(R("c1", "crime", "Bank Job", "time", { x: 860, z: 290, heading: 0 }, [[918, 335], [860, 345], [860, 150], [545, 150], [545, -300], [820, -420], [900, -600]], 210, 3000),
      { hold: { cp: 0, sec: 6, text: "Loading the cash" }, after: 3, lose: true }),
    Object.assign(R("c2", "crime", "Getaway", "time", { x: SR.x, z: SR.z, heading: Math.PI / 2 }, [[-170, 170], [-545, 290], [-750, 360], [-900, 300]], 150, 1500), { wanted: 2, lose: true }),
    Object.assign(R("c3", "crime", "Hot Delivery", "time", { x: 3, z: 500, heading: 0 }, [[0, 680], [-280, 750], [270, 860], [-280, 970], [230, 1060], [150, 1150]], 140, 1800), { wanted: 1 }),
    Object.assign(R("c4", "crime", "Army Breakout", "time", { x: W.ARMY.gateX, z: W.ARMY.z0 + 60, heading: Math.PI }, [[W.ARMY.gateX, W.ARMY.z0 - 10], [W.ARMY.gateX, 600], [1040, 585], [975, 520], [930, 420], [860, 345], [700, 332]], 160, 2500), { wanted: 3, lose: true }),
    Object.assign(R("c5", "crime", "Cash Van", "time", { x: 860, z: 290, heading: 0 }, [[918, 335], [860, 345], [860, 150], [1460, 150], [1610, 300]], 180, 2200),
      { hold: { cp: 0, sec: 5, text: "Loading the cash van" }, after: 2, maxDamage: 50 }),
    Object.assign(R("c6", "crime", "Port Smuggler", "time", { x: 200, z: -167, heading: Math.PI / 2 }, [[450, -170], [545, -300], [820, -420], [900, -600], [880, -700]], 95, 2000), { wanted: 2, lose: true }),
    // races
    R("r1", "race", "Downtown", "race", { x: -3, z: -150, heading: 0 }, [[-36, -40], [-170, -40], [-170, 170], [170, 170], [170, -170], [0, -170], [0, -110]], 70, 500),
    R("r2", "race", "Long Avenue", "race", { x: -447, z: -440, heading: 0 }, [[-450, 450], [450, 450], [450, -450], [-440, -450]], 95, 700),
    R("r3", "race", "Airport Run", "time", { x: SR.x, z: SR.z, heading: Math.PI / 2 }, [[170, -40], [170, 170], [545, 150], [860, 150], [1460, 150], [1830, 400], [1830, -150]], 110, 1000),
    R("r4", "race", "Coast Road", "time", { x: -545, z: -400, heading: Math.PI }, [[-700, -800], [-500, -980], [-100, -1040], [300, -1000], [600, -880], [700, -720]], 110, 1100),
    R("r5", "race", "West Hills", "time", { x: -545, z: 290, heading: -Math.PI / 2 }, [[-750, 360], [-900, 300], [-1050, 380], [-1250, 300]], 70, 900),
    R("r6", "race", "Ring Sprint", "race", { x: 0, z: -545, heading: Math.PI / 2 }, [[480, -545], [545, 0], [480, 545], [0, 545], [-480, 545], [-545, 0], [-480, -545], [-60, -545]], 120, 1400),
    R("r7", "race", "Hill Climb Pro", "time", { x: 3, z: 500, heading: 0 }, [[0, 680], [-280, 750], [270, 860], [-280, 970], [230, 1060], [150, 1150]], 120, 1800),
    R("r8", "race", "Port Express", "time", { x: SR.x, z: SR.z, heading: Math.PI / 2 }, [[0, -170], [170, -170], [450, -170], [545, -300], [900, -600], [900, -1000]], 100, 1300),
    R("r9", "race", "Grand Tour", "race", { x: SR.x, z: SR.z, heading: Math.PI / 2 }, [[170, -40], [170, 450], [300, 545], [300, 690], [545, 150], [860, 150], [545, -300], [-545, -400], [-170, -170]], 220, 3000)
  ];
  const CATS = [
    { id: "all", name: "New City", type: "race" }, { id: "free", name: "Free Ride", type: "free" }, { id: "story", name: "Story", type: "race" }, { id: "crime", name: "Crime", type: "time" },
    { id: "park", name: "Parking", type: "park" }, { id: "skill", name: "Skill Tests", type: "drift" }, { id: "race", name: "Races", type: "time" }
  ];
  save.story = save.story || {};
  let mission = null, curCat = "story", page = 0;
  const cpMarker = makeMarker(0, -500, 0, "job");
  const missionEl = document.getElementById("mission"), countEl = document.getElementById("count");
  function catList(c) { return c === "all" ? MISSIONS.slice() : MISSIONS.filter(function (m) { return m.cat === c; }); }
  function openChapters(cat) {
    curCat = cat || curCat; page = 0;
    document.getElementById("chapters").style.display = "block";
    renderChapters();
  }
  function thumbStyle(type) {
    const ts = TYPE_STYLE[type] || TYPE_STYLE.race;
    return (thumbs.base ? "background-image:url(" + thumbs.base + ");" : "background:linear-gradient(135deg,#2a3340,#11151b);") + "filter:" + ts.f;
  }
  function renderChapters() {
    updateMoneyUI();
    const left = document.getElementById("chleft"); left.innerHTML = "";
    CATS.forEach(function (c) {
      const list = catList(c.id), done = list.filter(function (m) { return save.story[m.id]; }).length;
      const d = document.createElement("div"); d.className = "cat" + (c.id === curCat ? " on" : "");
      d.innerHTML = "<b>" + c.name + "</b>" + (c.id === "free" ? "" : "<span>" + done + "/" + list.length + "</span>") + "<div class='th' style='" + thumbStyle(c.type) + "'></div>";
      d.onclick = function () { curCat = c.id; page = 0; renderChapters(); };
      left.appendChild(d);
    });
    const grid = document.getElementById("chgrid"); grid.innerHTML = "";
    const list = curCat === "free" ? [{ id: "free", name: "Free Ride", type: "free" }] : catList(curCat);
    const pages = Math.max(1, Math.ceil(list.length / 9));
    page = Math.min(page, pages - 1);
    document.getElementById("chtitle").textContent = (CATS.find(function (c) { return c.id === curCat; }).name.toUpperCase()) + ": " + (page + 1) + "/" + pages;
    const dots = document.getElementById("chdots"); dots.innerHTML = "";
    for (let i = 0; i < pages; i++) { const e = document.createElement("i"); if (i === page) e.className = "on"; dots.appendChild(e); }
    list.slice(page * 9, page * 9 + 9).forEach(function (m, i) {
      const idx = page * 9 + i;
      let locked = curCat !== "free" && idx > 0 && !save.story[list[idx - 1].id];
      if (curCat === "all") { const own = catList(m.cat), oi = own.indexOf(m); locked = oi > 0 && !save.story[own[oi - 1].id]; }
      const stars = save.story[m.id] || 0;
      const c = document.createElement("div"); c.className = "mcard";
      c.innerHTML = "<div style='position:absolute;inset:0;" + thumbStyle(m.type) + ";background-size:cover;background-position:center'></div>" +
        "<div class='ttl'>" + (m.type === "free" ? "Free Ride" : m.name) + "</div>" +
        (stars ? "<span class='chk'>✔</span><span class='st'>" + "★".repeat(stars) + "</span>" : "") +
        (m.type === "free" ? "" : "<span class='num'>" + (idx + 1) + "</span>") + (locked ? "<div class='lock'>🔒</div>" : "");
      c.onclick = function () {
        if (locked) return;
        if (m.type === "free") { goHome(); return; }
        startMission(m);
      };
      grid.appendChild(c);
    });
    document.getElementById("chprev").style.visibility = page > 0 ? "visible" : "hidden";
    document.getElementById("chnext").style.visibility = page < pages - 1 ? "visible" : "hidden";
  }
  document.getElementById("chback").addEventListener("click", function () { document.getElementById("chapters").style.display = "none"; });
  document.getElementById("chprev").addEventListener("click", function () { page--; renderChapters(); });
  document.getElementById("chnext").addEventListener("click", function () { page++; renderChapters(); });

  function startMission(m) {
    if (job) endJob();
    if (mode === "foot") setMode("car");
    hideMenu();
    document.getElementById("result").style.display = "none";
    clearWanted();
    repairCar();
    respawn(m.start);
    mission = { def: m, t: m.time, cp: 0, score: 0, count: 3, top: 0, hold: 0 };
    if (m.wanted) setTimeout(function () { if (mission && mission.def === m) addWanted(m.wanted, "mission"); }, 3200);
    showCp();
    countEl.style.display = "block";
  }
  function showCp() {
    const m = mission.def;
    let p = null;
    if (m.cps) p = { x: m.cps[mission.cp][0], z: m.cps[mission.cp][1] };
    if (m.type === "park") p = m.target;
    if (p) cpMarker.node.position.set(p.x, W.groundH(p.x, p.z) + 0.1, p.z); else cpMarker.node.position.y = -500;
    mission.target = p;
  }
  function endMission(win, msg) {
    const m = mission.def;
    let stars = 0, reward = 0;
    if (win) {
      const frac = mission.t / m.time;
      stars = frac > 0.45 ? 3 : (frac > 0.2 ? 2 : 1);
      save.story[m.id] = Math.max(save.story[m.id] || 0, stars);
      reward = Math.round(m.reward * (0.6 + stars * 0.2));
      save.gold += reward; save.xp = (save.xp || 0) + 100 * stars;
      if (stars === 3) save.dia += 2;
      writeSave();
    }
    const last = m;
    mission = null;
    cpMarker.node.position.y = -500;
    missionEl.style.display = "none"; countEl.style.display = "none";
    st.vx = st.vz = 0;
    document.getElementById("rtitle").textContent = win ? "MISSION PASSED" : "MISSION FAILED";
    document.getElementById("rtitle").style.color = win ? "#7ee35a" : "#ff5a4a";
    document.getElementById("rstars").innerHTML = win ? "★".repeat(stars) + "<span style='opacity:.25'>" + "★".repeat(3 - stars) + "</span>" : "";
    document.getElementById("rreward").textContent = win ? "+🪙 " + reward + (stars === 3 ? "   +💎 2" : "") : (msg || "");
    const list = catList(last.cat), next = list[list.indexOf(last) + 1];
    document.getElementById("rnext").style.display = win && next ? "inline-block" : "none";
    document.getElementById("rretry").onclick = function () { startMission(last); };
    document.getElementById("rnext").onclick = function () { startMission(next); };
    document.getElementById("rmenu").onclick = function () { showMenu(); };
    document.getElementById("result").style.display = "flex";
  }
  function updateMission(dt) {
    if (!mission) return;
    const m = mission.def;
    if (mission.count > 0) {
      mission.count -= dt;
      st.vx = st.vz = 0;
      countEl.textContent = mission.count > 0 ? Math.ceil(mission.count) : "GO!";
      if (mission.count <= 0) setTimeout(function () { countEl.style.display = "none"; }, 600);
      return;
    }
    mission.t -= dt;
    const tt = Math.max(0, mission.t), mm = Math.floor(tt / 60), ss = Math.floor(tt % 60);
    let sub = m.name;
    if (m.cps) {
      const c = m.cps[mission.cp];
      const d = Math.hypot(c[0] - st.x, c[1] - st.z);
      sub += " · " + (mission.cp + 1) + "/" + m.cps.length + " · " + Math.round(d) + "m";
      const last = mission.cp === m.cps.length - 1;
      if (m.hold && mission.cp === m.hold.cp && d < 12) {           // stay here a few seconds (loading cash)
        mission.hold += dt;
        if (mission.hold < m.hold.sec) {
          sub = m.name + " · " + m.hold.text + " " + Math.min(100, Math.round(mission.hold / m.hold.sec * 100)) + "%";
          missionEl.style.display = "block"; missionEl.innerHTML = "<span class='mt'>" + mm + ":" + (ss < 10 ? "0" : "") + ss + "</span>" + sub;
          return;
        }
        if (m.after) { addWanted(m.after, "robbery"); toast("🚨 The alarm went off! Escape!"); }
        mission.cp++; crashSound(0.15); showCp(); return;
      }
      if (last && m.lose && wanted > 0 && d < 14) { sub = m.name + " · Lose the police first! ⭐".repeat(1); }
      else if (d < (Math.abs(c[0] - W.BLVD.x) < 1 && Math.abs(c[1]) < 545 ? 24 : 10) && !(m.hold && mission.cp === m.hold.cp)) {
        mission.cp++;
        crashSound(0.15);
        if (mission.cp >= m.cps.length) {
          if (m.maxDamage && 100 - st.hp > m.maxDamage) { endMission(false, "Car badly damaged"); return; }
          endMission(true); return;
        }
        showCp();
      }
    } else if (m.type === "park") {
      const d = Math.hypot(m.target.x - st.x, m.target.z - st.z);
      sub += " · " + Math.round(d) + "m";
      if (d < 2 && Math.hypot(st.vx, st.vz) < 0.4) { endMission(true); return; }
    } else if (m.type === "drift") {
      if (!st.air && Math.abs(st.vR) > 3 && Math.abs(st.vF) > 8) mission.score += Math.abs(st.vR) * Math.abs(st.vF) * dt * 1.5;
      sub += " · " + Math.round(mission.score) + " / " + m.goal;
      if (mission.score >= m.goal) { endMission(true); return; }
    } else if (m.type === "speed") {
      const kmh = Math.hypot(st.vx, st.vz) * 3.6;
      mission.top = Math.max(mission.top, kmh);
      sub += " · " + Math.round(mission.top) + " / " + m.goal + " km/h";
      if (mission.top >= m.goal) { endMission(true); return; }
    }
    missionEl.style.display = "block";
    missionEl.innerHTML = "<span class='mt'>" + mm + ":" + (ss < 10 ? "0" : "") + ss + "</span>" + sub;
    if (mission.t <= 0) endMission(false, "Time's up");
  }

  // ---------- Premium car delivery (phone) ----------
  let carDelivery = null;
  function orderCar(sec, price) {
    if (save.gold < price) { toast("Not enough gold"); return; }
    save.gold -= price; writeSave();
    carDelivery = { t: sec };
    toast(sec <= 5 ? "⚡ Premium delivery! Car arrives in " + sec + " seconds" : "🚗 Car arrives in " + sec + " seconds");
  }
  function updateCarDelivery(dt) {
    if (!carDelivery) return;
    carDelivery.t -= dt;
    missionEl.style.display = "block";
    missionEl.textContent = "🚚 Car arriving: " + Math.max(0, Math.ceil(carDelivery.t)) + "s";
    if (carDelivery.t <= 0) {
      carDelivery = null; missionEl.style.display = "none";
      if (mode === "foot") callCar(); else toast("Your car is here");
    }
  }

  // ---------- Start ----------
  await stage("Starting...");
  st.y = W.groundH(st.x, st.z);
  applyQuality();
  stream();
  setMsg("Preparing graphics...");
  // the last part of loading: textures and shaders getting ready (80% -> 99%), shown honestly instead of a frozen bar
  let waitMax = 1;
  const waitTimer = setInterval(function () {
    let n = 0; try { n = scene.getWaitingItemsCount(); } catch (e) { /* */ }
    waitMax = Math.max(waitMax, n);
    const pc = Math.round(80 + 19 * (1 - n / waitMax));
    const f = document.getElementById("lfill"); if (f) f.style.width = pc + "%";
    const lp = document.getElementById("lpct"); if (lp) lp.textContent = pc + "%";
    if (started) clearInterval(waitTimer);
  }, 250);
  let started = false;
  function hideLoading() {
    if (started) return; started = true;
    const lp = document.getElementById("lpct"); if (lp) lp.textContent = "100%";
    const lf = document.getElementById("lfill"); if (lf) lf.style.width = "100%";
    showMenu();
    if (params.get("drive")) setTimeout(function () { try { finishIntro(); } catch (e) { /* */ } try { hideMenu(); } catch (e) { /* */ } }, 300);
    // let the intro video finish (8 s) before the lobby appears
    const v = document.getElementById("introVid");
    const left = v && !v.ended && v.duration ? Math.max(0, (v.duration - v.currentTime) * 1000) : 0;
    setTimeout(function () {
      const l = document.getElementById("loading");
      if (!l) return;
      l.style.transition = "opacity .6s"; l.style.opacity = 0;
      setTimeout(function () { l.remove(); }, 650);
    }, Math.min(left, 1500) + 300);   // don't keep the player waiting for the intro video once the game is ready
  }
  scene.executeWhenReady(hideLoading);
  setTimeout(hideLoading, 15000);
  // car model loads in the background (code car until then), then buildings start streaming
  loadCar().then(function () {
    applyQuality();
    streamingOn = true; lastStream = -10;
    if (firstRunQ) setTimeout(function () { try { localStorage.setItem("wc_first", "1"); } catch (e) { /* */ } quality = firstRunQ; firstRunQ = null; applyQuality();
      // the phone could not keep up: go back to medium so the game never feels stuck
    }, 1500);
  });
  setTimeout(function () { streamingOn = true; lastStream = -10; }, 30000);

  let frame = 0, fpsT = 0, fpsN = 0, fpsSum = 0, autoDone = 0;
  let dynT = 0, dynN = 0, dynSum = 0;
  function dynamicResolution(dt) {
    if (clock < 4) return;
    const base = levelFor(QUALITY[quality].res), worst = levelFor(mobile ? 0.62 : 0.75);     // keep the picture sharp: never below ~62-75% resolution
    if (dynScale === null) dynScale = base;
    dynT += dt; dynN++; dynSum += engine.getFps();
    if (dynT < 1.5) return;
    const fps = dynSum / dynN; dynT = 0; dynN = 0; dynSum = 0;
    let ns = dynScale;
    if (fps < 27) ns = Math.min(worst, dynScale * 1.12);
    else if (fps > 48) ns = Math.max(base, dynScale / 1.08);
    if (Math.abs(ns - dynScale) > 0.01) { dynScale = ns; engine.setHardwareScalingLevel(dynScale); }
  }
  function autoQuality(dt) {
    dynamicResolution(dt);
    // first try a lower resolution; only if that is already at its lowest and the game still crawls, step the effects down
    if (dynScale !== null && dynScale < levelFor(mobile ? 0.62 : 0.75) * 0.98) { fpsT = 0; fpsN = 0; fpsSum = 0; return; }
    if (autoDone >= 2 || clock < 20) return;
    fpsT += dt; fpsN++; fpsSum += engine.getFps();
    if (fpsT < 6) return;
    const avg = fpsSum / fpsN;
    fpsT = 0; fpsN = 0; fpsSum = 0;
    const qi = QNAMES.indexOf(quality);
    if ((avg < 24 && qi > QNAMES.indexOf("high")) || (avg < 16 && qi > QNAMES.indexOf("medium"))) {   // Ultra->High when a bit slow; High->Medium only when the phone really crawls
      quality = QNAMES[qi - 1]; autoDone++;
      applyQuality();
      toast("For smooth play, quality set to: " + quality);
    } else autoDone = 2;
  }
  window.__ck = function () { const ck = carModel && carModel.cockpit; const r = { dbg: window.__ckDbg, eye: [camera.position.x - st.x, camera.position.y - st.y, camera.position.z - st.z].map(function (v) { return +v.toFixed(2); }), cbp: carBody.getAbsolutePosition().y.toFixed(2), has: carModel ? (carModel.cockpit === undefined ? "undef" : !!ck) : "nomodel", cam: [camera.position.x, camera.position.y, camera.position.z].map(function (v) { return +v.toFixed(2); }), car: [st.x, st.y, st.z].map(function (v) { return +v.toFixed(2); }), body: [carBody.rotation.x, carBody.rotation.z, carBody.position.y].map(function (v) { return +v.toFixed(3); }), head: [head.x, head.y, head.z].map(function (v) { return +v.toFixed(3); }), mode: mode, cm: camMode, seat: pl.seat };
    if (ck) { r.c = [ck.root.position.x, ck.root.position.y, ck.root.position.z].map(function (v) { return +v.toFixed(2); }); r.en = ck.hands[0].parts[0].isEnabled(); r.fore = [ck.hands[0].fore.position.x, ck.hands[0].fore.position.y, ck.hands[0].fore.position.z, ck.hands[0].fore.scaling.y].map(function (v) { return +v.toFixed(2); }); }
    try { if (!ck && carModel && carModel.cockpit === null) { carModel.cockpit = undefined; buildCockpit(); } } catch (e) { r.err = e.message; }
    try { const fr = camera.getForwardRay(3), hh = scene.pickWithRay(fr, function (m) { return m.isEnabled() && m.isVisible; }); r.front = hh && hh.hit ? hh.pickedMesh.name + "@" + hh.distance.toFixed(2) : "none"; } catch (e) { r.front = "err " + e.message; }
    r.parts = 0; scene.particleSystems.forEach(function (ps) { if (ps.getActiveCount && ps.getActiveCount() > 0 && ps.emitter && ps.emitter.position) { const d = BABYLON.Vector3.Distance(ps.emitter.position || ps.emitter, camera.position); if (d < 6) r.parts += ps.getActiveCount(); } });
    console.log("CK " + JSON.stringify(r)); return r; };
  // test link: ?test=1 gives every car, jet and boat plus plenty of gold; &drive=ID puts you in that car
  if (params.get("test") === "1") {
    try {
      save.gold = Math.max(save.gold || 0, 2000000); save.dia = Math.max(save.dia || 0, 5000);
      CARS.forEach(function (c) { if (save.cars.indexOf(c.id) < 0) save.cars.push(c.id); });
      save.air = save.air || {}; Object.keys(AIR_SALE).forEach(function (k) { save.air[k] = true; });
      const want = params.get("drive"); if (want && CARS.find(function (c) { return c.id === want; })) { save.car = want; const c = CARS.find(function (x) { return x.id === want; }); save.mod = modsFor(c); }
      writeSave(); setTimeout(function () { try { applyCar(); updateHud(); toast("🧪 Test mode: all cars, jets and boats unlocked"); } catch (e) { } }, 1500);
    } catch (e) { }
  }
  window.__showStart = function (on) { showStart(on); };
  window.__setQ = function (q) { if (!QUALITY[q]) return; quality = q; applyQuality(); try { lastStream = -10; } catch (e) { /* */ } return q; };
  window.__wx = function () { return { set: save.wx, snowOn: snowOn, snowAmt: snowAmt, applied: snowApplied, sys: !!snowSys, rate: snowSys && snowSys.emitRate, terr: !!(terrainMat && terrainMat.diffuseTexture1 !== undefined), err: window.__wxErr }; };
  window.__dealer = function (id, k) { const d = W.dealers.find(function (q) { return q.id === id; }); if (!d) return "none"; const p = d.L(0, d.Dp / 2 + (k === "in" ? -10 : 24)); if (mode === "car") respawn({ x: p[0], z: p[1], heading: d.hd + Math.PI }); else { pl.x = p[0]; pl.z = p[1]; pl.y = d.G; } lastStream = -10; return p; };
  window.__dealerBuy = function (id, car) { const d = W.dealers.find(function (q) { return q.id === id; }); const c = carDefById(car || d.cars[0]); deliverCar(d, c); return d.sale[0]; };
  window.__saleAct = function () { saleAction(); return saleNow && saleNow.state; };
  window.__lift = function (id, k) { const d = W.dealers.find(function (q) { return q.id === id; }); const L = d.lift; if (k !== undefined && !L.moving) { L.target = k; L.moving = true; L.gates.forEach(function (g) { g.off = false; }); } return { y: L.y, k: L.k, moving: !!L.moving, st: [st.x, st.y, st.z], mode: mode }; };
  window.__goFoot = function (x, y, z, h) { if (mode === "car") setMode("foot"); pl.x = x; pl.y = y; pl.z = z; pl.vy = 0; pl.heading = h; footYaw = h; camYaw = 0; return [x, y, z]; };
  window.WC_DEBUG = { intNow: function (k) { exitCar(); intFrom = { x: pl.x, z: pl.z }; intGo(k); return "ok"; }, ign: function () { engineOn = false; startIgnition(); return "ok"; }, stealNear: function () { let b = null, bd = 1e9; traffic.forEach(function (t) { if (!t.vis || t.bus) return; const d = Math.hypot(t.x - pl.x, t.z - pl.z); if (d < bd) { bd = d; b = t; } }); if (!b) return "none"; exitCar(); pl.x = b.x + 6; pl.z = b.z; startSteal(b); return [b.visKey, Math.round(bd)]; }, mod: function (o) { Object.assign(save.mod, o); try { applyMods(); } catch (e) { return e.message; } return "ok"; }, hotel: function (w) { if (!hotelFrom) hotelFrom = { x: pl.x, z: pl.z }; hotelGo(w); }, sleep: function () { sleepNow(); }, mallNow: function () { mallEnter(); }, borrow: function (k) { const b = borrowSpots.find(function (q) { return q.key === k; }); if (!b) return "none " + borrowSpots.length; pl.x = b.x + 3; pl.z = b.z; takeVehicle(b); return [b.x, b.z]; }, flight: function () { return flight; }, dbgLeg: function () { const f = function (q) { return q ? [q.x, q.y, q.z, q.w].map(function (v) { return +v.toFixed(3); }) : null; };
    const g = hero.groups[hero.cur || "Idle"]; let fr = null; try { fr = g.animatables[0] && g.animatables[0].masterFrame; } catch (e) {}
    return JSON.stringify({ cur: hero.cur, sLeg: f(hero.bones.LeftUpLeg.rotationQuaternion), sArm: f(hero.bones.LeftArm.rotationQuaternion), bLeg: boy.bones && f(boy.bones.LeftUpLeg.rotationQuaternion), fr: fr, boyOn: boy.on, sVis: hero.soldierMeshes && hero.soldierMeshes[1] && hero.soldierMeshes[1].isVisible, nAG: scene.animationGroups.length, nAnim: scene.getAllAnimatablesByTarget ? 1 : 0, act: scene._activeAnimatables ? scene._activeAnimatables.length : -1, t: scene._animationTime }); }, body: function (b) { setHeroBody(b); }, heroCur: function () { return hero.cur + " " + Object.keys(hero.groups).filter(function (k) { return hero.groups[k].isPlaying; }).join(","); }, nodes: function (pre) { const n = scene.transformNodes.filter(function (t) { return t.name.indexOf(pre) === 0; }); return n.length + " " + n.slice(0, 12).map(function (t) { return Math.round(t.position.x) + "," + Math.round(t.position.z) + (t.isEnabled() ? "" : "off"); }).join(" "); }, libQ: function () { return libQueue.length; }, wheelsN: function () { return modelWheels.length + " " + modelWheels.map(function (w) { return (w.front ? "F" : "R") + w.r.toFixed(2); }).join(" "); }, jail: function (n) { goToJail(n || 1); }, intGo: function (k) { if (k) intFrom = { x: pl.x, z: pl.z }; intGo(k); }, release: function () { releaseJail(); }, police: function () { polFrom = { x: pl.x, z: pl.z }; policeGo(true); }, enterTower: function (i) { const t = W.towers[i || 0]; hotelFrom = { x: pl.x, z: pl.z }; curB = t; useTowerRoof(t); hotelGo("lobby"); return t.roofY; }, steerMode: function (m) { save.steer = m; applySteerMode(); }, steerWheels: function () { return carModel && carModel.steerWheels ? carModel.steerWheels.map(function (q) { return q.m.name; }).join(",") : "none"; }, repairShop: function () { openRepairShop(); }, planeTest: function () { tempCar = { kind: "plane", file: "x", len: 15 }; flight.home = { x: st.x, z: st.z, h: st.heading, y: st.y }; Object.assign(flight, { thr: 0, spd: 0, pitch: 0, bank: 0, vy: 0, crashT: 0 }); }, pilot: function () { const b = borrowSpots.filter(function (q) { return BORROW_KIND[q.key] === "plane" && q.x < -1000; })[0]; if (b) takeVehicle(b); return !!b; }, fly: function (o) { Object.assign(flight, o || {}); return { spd: flight.spd, thr: flight.thr, pitch: flight.pitch, y: st.y, x: st.x, z: st.z, crash: flight.crashT }; }, planeNow: function () { cabinBoard(nearPlane() || { x: 1730, z: 330 }); }, cabinSit: function () { cabinSit(); }, metroNow: function () { metroBoard(ringTrains[0]); return ringTrains[0].cars[1].position; }, metroExit: function () { metroExit(); }, anim: function (n) { heroAnim(n, 1); }, boy: function () { return boy; }, realAt: function (n) { const p = W.placements.find(function (q) { return q.model === n; }); return p ? { x: p.x, y: p.y, z: p.z, rot: p.rot, hw: p.hw, hd: p.hd, inst: !!p.inst } : null; }, goHome: function () { goHome(); }, camInfo: function () { const c = camera.position; return JSON.stringify({ cam: [c.x, c.y, c.z].map(function (v) { return +v.toFixed(1); }), act: scene.getActiveMeshes().length, fps: Math.round(engine.getFps()), camMode: camMode, inMenu: inMenu, hw: hotelWhere(), int: !!inInt(), mall: inMall(), pol: inPolice() }); }, win: function () { toggleWindows(); return sideWindows().length; }, setBody: function (k) { save.look.hero = k; loadBoy(k); }, heroInfo: function () { return JSON.stringify({ body: boy.key, ready: boy.ready, on: boy.on, groups: Object.keys(hero.groups), guns: Object.keys(limbs.gunParts).map(function (k) { return k + ":" + limbs.gunParts[k].length; }) }); }, treesInfo: function () { let n = 0; scene.meshes.forEach(function (m) { if (m.name === "tp" || m.name.indexOf("tp") === 0) n++; }); return n; }, rideNow: function () { let b = null, bd = 1e9; traffic.forEach(function (t) { if (!t.m) return; const d = Math.hypot(t.x - pl.x, t.z - pl.z); if (d < bd) { bd = d; b = t; } }); if (!b) return "none"; ride = b; b.hold = 30; b.v = 0; pl.seat = "pass"; setMode("ride"); return [b.x, b.z, b.h]; }, info: function () { const hb = hero.bones && hero.bones.Hips; const hp = hb ? nodeWorld(hb) : null; const r = { dims: carDims, hipH: hero.hipH, st: [st.x, st.y, st.z], person: [person.position.x, person.position.y, person.position.z], hips: hp && [hp.x, hp.y, hp.z], seat: pl.seat, mode: mode, seq: seq && seq.phase }; console.log("INFO " + JSON.stringify(r)); return r; }, startEnter: startEnter, startExit: startExit, setCam: function (m) { camMode = m; }, getSeq: function () { return seq; }, respawn: respawn, stream: function () { lastStream = -10; }, openChapters: openChapters, endMission: function () { if (mission) endMission(false); }, addWanted: addWanted, cops: cops, getWanted: function () { return wanted; }, openCarShop: openCarShop, openGarage: openGarage, openGarageShop: openGarageShop, gsSelect: function (id) { gsSelect(CARS.find(function (c) { return c.id === id; })); }, traffic: traffic, peds: peds, openModify: openModify, openWardrobe: openWardrobe, openCrates: openCrates, openCrate: openCrate, openDaily: openDaily, startDrone: startDrone, stopDrone: stopDrone, openWheel: openWheel, playIntro: playIntro, finishIntro: finishIntro, startMission: startMission, MISSIONS: MISSIONS, orderCar: orderCar, showMenu: showMenu, hideMenu: hideMenu, exitCar: exitCar, enterCar: enterCar, startDelivery: startDelivery, startTaxi: startTaxi, openShop: openShop, equip: equip, openPhone: openPhone, bookCab: bookCab, callCar: callCar, setFiring: function (v) { firing = v; }, applyCar: applyCar, flyTest: function (key) { const b = borrowSpots.filter(function (q) { return q.key === key; })[0]; if (!b) return 'none'; save.air = save.air || {}; save.air[key] = true; if (mode === 'car') exitCar(); pl.x = b.x + 4; pl.z = b.z; takeVehicle(b); return [b.x, b.z]; }, carNow: function (id) { const c = CARS.find(function (x) { return x.id === id; }); if (!c) return 'no'; save.car = id; if (save.cars.indexOf(id) < 0) save.cars.push(id); save.mod = modsFor(c); applyCar(); return c.file; }, save: save, st: st, pl: pl, stick: stick, input: input };
  // autopilot (used to film promo videos): follows a list of points
  let autoP = null;
  function autopilot() {
    if (!autoP || mode !== "car") return;
    const P = autoP.pts, n = P.length, at = function (k) { return P[autoP.loop ? ((k % n) + n) % n : Math.min(k, n - 1)]; };
    let i = autoP.i;
    for (let k = 0; k < 30; k++) { const p = at(i), q = at(i + 1); if (Math.hypot(q[0] - st.x, q[1] - st.z) < Math.hypot(p[0] - st.x, p[1] - st.z)) i++; else break; }
    autoP.i = i;
    let j = i; const L = 9 + Math.abs(st.vF) * 0.55;
    while (j < i + n - 1 && Math.hypot(at(j)[0] - st.x, at(j)[1] - st.z) < L) j++;
    let j2 = j; while (j2 < i + n - 1 && Math.hypot(at(j2)[0] - st.x, at(j2)[1] - st.z) < L * 2.4) j2++;
    const t = at(j), t2 = at(j2);
    let d = Math.atan2(t[0] - st.x, t[1] - st.z) - st.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
    let d2 = Math.atan2(t2[0] - st.x, t2[1] - st.z) - st.heading; d2 = Math.atan2(Math.sin(d2), Math.cos(d2));
    input.axisOn = true; input.axis = Math.max(-1, Math.min(1, d * 3));
    const sharp = Math.max(Math.abs(d), Math.abs(d2) * 0.8);
    const vT = autoP.vmax * (sharp > 0.5 ? 0.42 : sharp > 0.3 ? 0.6 : sharp > 0.15 ? 0.8 : 1);
    input.gas = st.vF < vT; input.brake = st.vF > vT + 5;
  }
  window.WC_DEBUG.auto = function (pts, vmax, loop, i0) {
    if (!pts) { autoP = null; input.axisOn = false; input.axis = 0; input.gas = false; input.brake = false; return; }
    autoP = { pts: pts, vmax: vmax || 40, loop: !!loop, i: i0 || 0 };
  };
  window.WC_DEBUG.wip = function () { toggleWipers(); return { mode: WIP.mode, root: !!WIP.root, pos: WIP.root ? [WIP.root.position.y, WIP.root.position.z, WIP.root.rotation.x].map(function (v) { return +v.toFixed(2); }) : null, dims: carDims }; };
  window.WC_DEBUG.wipHold = function (v) { WIP.hold = v; return v; };
  window.WC_DEBUG.lit = function () { toggleLights(); return LIGHTS; };
  window.WC_DEBUG.state = function () { return { mode: mode, menu: inMenu, intro: !!intro, x: st.x, z: st.z, v: st.vF, wanted: wanted, cops: cops.length }; };
  // fixed time steps for filming (the normal loop pauses while window.WC_REC is set)
  window.WC_DEBUG.step = function (n, fdt) { for (let k = 0; k < (n || 1); k++) tick(fdt || 1 / 30); };
  // first start: choose the language (not on the automatic screenshot runs)
  if (window.WC_LANG && !WC_LANG.get() && !navigator.webdriver && !document.getElementById("langPick")) WC_LANG.ask();
  setTimeout(function () { if (usingModel) applyMods(); }, 0);   // car may have loaded before the mod code was ready
  engine.runRenderLoop(function () {
    if (window.WC_REC) return;
    tick(Math.min(engine.getDeltaTime() / 1000, 0.05));
  });
  function tick(dt) {
    autopilot();
    clock += dt;
    const steps = Math.ceil(dt / 0.017);
    for (let i = 0; i < steps; i++) updateCar(dt / steps);
    updateFalling(dt);
    updateFlying(dt);
    updateParts(dt);
    updatePlayer(dt);
    updateRaceway();
    updateVehicleModels(dt);
    updateArmy(dt);
    updateTracers(dt);
    updateTargets(dt);
    updateJob(dt);
    updateMission(dt);
    updateCarDelivery(dt);
    updateCombos(dt);
    updateZone();
    updateTraffic(dt);
    if (mode === "car" && !inMenu) collideTraffic();
    updatePeds(dt);
    updatePolice(dt);
    updateSiren();
    updateSound();
    if (clock - lastStream > 0.25) { lastStream = clock; stream(); }
    updateSun();
    updateShells(dt); updateMags(dt); if (pumpT > 0) pumpT -= dt;
    jailTick(dt);
    mansionTick(dt); estateTick(dt); casinoTick(dt); modTick(dt);
    n2oTick();
    updateCamera(dt);
    updateMarkers(clock);
    updateHud(dt);
    updateTrain(dt);
    updateBoats(dt);
    evTick(dt);
    mallTick();
    dealerTick(dt);
    gsTick(dt);
    bikeMeterTick();
    boomTick(dt);
    updateSignals(dt);
    if ((frame++ & 1) === 0) drawMini();
    if (!window.WC_REC) autoQuality(dt);
    try { updateDayNight(dt); } catch (e) { /* keep the day */ }
    try { updateWeather(dt); } catch (e) { if (!window.__wxErr) { window.__wxErr = (e && e.message) || "err"; console.warn("weather error", window.__wxErr); } }
    // Babylon waits for every pending file before it starts the animation clock; the city streams
    // models all the time, so start the clock ourselves (otherwise the characters stand frozen)
    if (!scene._animationTimeLast) scene._animationTimeLast = (BABYLON.PrecisionDate ? BABYLON.PrecisionDate.Now : performance.now());
    scene.render();
  }
  window.addEventListener("resize", function () { engine.resize(); });
})();
