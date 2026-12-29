// Wolf City - world data: height map, roads, city layout, colliders.
// Pure data (no Babylon), so it can be reused by the game and the minimap.
(function () {
  "use strict";

  const W = {};
  W.SIZE = 4200;          // map is 4.2 km x 4.2 km
  W.HALF = W.SIZE / 2;
  W.CELL = 6;             // height grid spacing (m)
  W.N = W.SIZE / W.CELL;  // cells per side
  W.WATER = -1.6;         // sea level

  // ---------- Noise ----------
  let seed = 1337;
  function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  W.rnd = rnd;
  const perm = new Uint8Array(512);
  (function () {
    const p = [];
    for (let i = 0; i < 256; i++) p.push(i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  })();
  function hash(x, y) { return perm[(perm[x & 255] + y) & 255] / 255; }
  function smooth(t) { return t * t * (3 - 2 * t); }
  function vnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    const u = smooth(xf), v = smooth(yf);
    return (a + (b - a) * u) + ((c + (d - c) * u) - (a + (b - a) * u)) * v;
  }
  function fbm(x, y, oct) {
    let s = 0, a = 0.5, f = 1;
    for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f); a *= 0.5; f *= 2.03; }
    return s;
  }
  function sstep(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  W.sstep = sstep;

  // ---------- Zones ----------
  // City centre (streets inside the highway ring), port (south-east), airport (east),
  // mountains (north) with hilltop houses, sea (south).
  W.CITY_R = 450;            // streets run inside [-450, 450]
  W.RING = 545;              // highway ring around the city
  W.CITY = { x0: -620, x1: 620, z0: -620, z1: 620 };
  W.PORT = { x0: 650, x1: 1300, z0: -1120, z1: -600 };
  W.AIRPORT = { x0: 1440, x1: 2080, z0: -1040, z1: 1150 };
  W.HILLTOP = { x: 150, z: 1180, r: 150 };
  W.LAKE = { x: 760, z: 760, r: 120 };
  W.VILLA = { x0: 260, x1: 620, z0: 600, z1: 780, h: 6 };      // luxury villa district
  // Wolf Hill Mansion: the player's own modern villa (auto gate, garage under the house, pool, palms)
  W.MANSION = { x: 205, z: 668, w: 80, d: 72, h: 7, x0: 165, x1: 245, z0: 632, z1: 704 };
  // more mansions in other places, each its own design: a house of 3-4 floors on a deck, a big parking level under it
  // (reached by a ramp just inside the auto gate). Square plots, half size E.A; the parking level is E.dig lower.
  W.ESTATES = [
    { id: "crest", name: "Hill Crest Mansion", x: -620, z: -840, style: 0 },
    { id: "ocean", name: "Ocean Villa", x: 460, z: -880, style: 1 },
    { id: "lake", name: "Lakeview Estate", x: 860, z: 480, style: 2 },
    { id: "skyline", name: "Skyline Mansion", x: 1260, z: -340, style: 3 },
    { id: "desert", name: "Desert Palace", x: -1040, z: -540, style: 4 },
    { id: "coast", name: "Coastline Residence", x: 280, z: -1080, style: 6, noDig: true },     // parking on the ground, garage in the house, helipad in the yard
    { id: "heights", name: "Wolf Heights Tower", x: -1340, z: 260, style: 5 }                    // 10-floor residential tower, lift to every floor
  ];
  W.ESTATES.forEach(function (E) { E.A = 36; E.dig = E.noDig ? 0 : 4.8; });
  W.HOUSE_FH = 3.6;
  W.HOUSE_STYLES = [
    { slab: "white", floors: [{ a: -9, b: 17, w: 40, d: 24, c: "white", g: "flr" }, { a: -13, b: 15, w: 34, d: 22, c: "white", g: "flr" }, { a: -5, b: 18, w: 28, d: 18, c: "wood", g: "fr" }, { a: -10, b: 20, w: 20, d: 14, c: "white", g: "flrk" }] },
    { slab: "white", floors: [{ a: -9, b: 17, w: 42, d: 24, c: "stone", g: "f" }, { a: -9, b: 18, w: 38, d: 22, c: "white", g: "flr" }, { a: -9, b: 21, w: 30, d: 16, c: "wood", g: "flr" }], pergola: 1 },
    { slab: "dark", floors: [{ a: -9, b: 17, w: 40, d: 24, c: "dark", g: "flr" }, { a: -7, b: 17, w: 38, d: 24, c: "dark", g: "flrk" }, { a: -11, b: 18, w: 32, d: 20, c: "stone", g: "flr" }, { a: -9, b: 20, w: 22, d: 14, c: "dark", g: "fl" }] },
    // 6 floors: glass tower-mansion, every floor a little smaller
    { slab: "white", floors: [{ a: -9, b: 17, w: 40, d: 24, c: "stone", g: "flr" }, { a: -9, b: 17, w: 38, d: 24, c: "white", g: "flrk" }, { a: -10, b: 18, w: 36, d: 22, c: "white", g: "flrk" }, { a: -9, b: 18, w: 34, d: 22, c: "wood", g: "flr" }, { a: -10, b: 19, w: 30, d: 20, c: "white", g: "flrk" }, { a: -9, b: 20, w: 24, d: 16, c: "white", g: "flr" }] },
    // 1 floor: long low bungalow
    { slab: "white", floors: [{ a: -9, b: 17, w: 50, d: 26, c: "stone", g: "flr" }], pergola: 1 },
    // 10 floors: residential glass tower
    { slab: "white", tower: 1, floors: (function () { const f = []; for (let k = 0; k < 10; k++) f.push({ a: -9, b: 17, w: k === 0 ? 36 : 32, d: 24, c: k % 3 === 0 ? "stone" : "white", g: "flrk" }); return f; })() },
    // 4 floors, ground floor with its own garage (no parking under the plot)
    { slab: "dark", floors: [{ a: -9, b: 17, w: 42, d: 24, c: "stone", g: "flr" }, { a: -9, b: 17, w: 40, d: 24, c: "dark", g: "flrk" }, { a: -10, b: 18, w: 36, d: 22, c: "white", g: "flr" }, { a: -9, b: 19, w: 28, d: 18, c: "dark", g: "flrk" }] }
  ];
  // Wolf Army Base (like Fort Zancudo): big fenced base with runway, hangars, barracks, towers
  W.ARMY = { x0: 960, x1: 1380, z0: 640, z1: 1200, h: 6, gateX: 1100 };   // its own valley north-east of the city (top right on the map), gate facing the city
  W.DOCK = { x0: 780, x1: 1180, z0: -1260, z1: -1125 };   // deep water basin for ships
  // Wolf Air Force Base: five runways and a long row of hangars on the flat south-west plain
  W.AIRBASE = { x0: -2060, x1: -1160, z0: -2060, z1: -1520, h: 6.5, gateX: -1600 };
  // farmland between the coast road and the air base
  W.FARM = { x0: -2000, x1: -1000, z0: -1470, z1: -990, h: 6.6 };
  // Wolf State Prison on its own island in the bay (like Alcatraz)
  W.PRISON = { x: 100, z: -1560, r: 150, h: 4.5 };
  // ---------- City levels ----------
  // the north half of the city sits higher; roads climb between z = 20 and 150.
  // in the centre block the step is a wall with a waterfall (WOLF CITY sign on top).
  W.CITY_LIFT = 9;
  W.PLAZA = { cx: 0, cz: -40, R: 36, wallZ: 78, wallX: 150 };
  W.cityH = function (x, z) {
    if (Math.abs(x) < 620 && Math.abs(z) < 700) {
      if (Math.abs(x) < W.PLAZA.wallX && z > 0 && z < 168) return W.CITY_LIFT * sstep(W.PLAZA.wallZ - 2, W.PLAZA.wallZ + 4, z);
      return W.CITY_LIFT * sstep(20, 150, z);
    }
    return 0;
  };
  // big river (half width of the water) and new areas
  W.RIVER_HALF = 70;
  W.STUNT = { x0: -1360, x1: -1100, z0: -940, z1: -790 };        // stunt park with ramps (desert)
  // Wolf Raceway: the real race circuit model sits in the west, across the river
  W.MOTEGI = (function () {
    const D = (typeof window !== "undefined" && window.WC_MOTEGI) || null;
    if (!D) return null;
    let bytes;
    if (typeof atob === "function") { const t = atob(D.A); bytes = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) bytes[i] = t.charCodeAt(i); }
    else bytes = new Uint8Array(Buffer.from(D.A, "base64"));
    D.H = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length >> 1);
    D.low = new Map(); D.BI.forEach(function (k, i) { D.low.set(k, D.BV[i] / 100); });
    D.rect = { x0: D.X0, x1: D.X1, z0: D.Z0, z1: D.Z1 };
    return D;
  })();
  // is (x, z) inside the circuit area (the south-east corner is left for the jump highway)
  W.inMotegi = function (x, z) { const M = W.MOTEGI; return !!M && x > M.X0 && x < M.X1 && z > M.Z0 && z < M.Z1 && !(x > -1135 && z < -440); };
  function motegiCell(i, j) { const M = W.MOTEGI; i = Math.max(0, Math.min(M.NX - 1, i)); j = Math.max(0, Math.min(M.NZ - 1, j)); return M.H[j * M.NX + i]; }
  // smooth ground of the circuit for the terrain mesh (filled outside the model, a little below it)
  function motegiTerrain(x, z) {
    const M = W.MOTEGI, gx = (x - M.X0) / M.C, gz = (z - M.Z0) / M.C, i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
    const v = function (a, b) { return (motegiCell(a, b) >> 1) * 0.02; };
    return v(i, j) * (1 - fx) * (1 - fz) + v(i + 1, j) * fx * (1 - fz) + v(i, j + 1) * (1 - fx) * fz + v(i + 1, j + 1) * fx * fz - 0.6;
  }
  // exact drivable surface of the circuit model (null where the model has no ground)
  W.motegiH = function (x, z, yRef) {
    if (!W.inMotegi(x, z)) return null;
    const M = W.MOTEGI, gx = (x - M.X0) / M.C, gz = (z - M.Z0) / M.C, i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
    const c = [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]], w = [(1 - fx) * (1 - fz), fx * (1 - fz), (1 - fx) * fz, fx * fz];
    let h = 0;
    for (let k = 0; k < 4; k++) {
      const a = Math.max(0, Math.min(M.NX - 1, c[k][0])), b = Math.max(0, Math.min(M.NZ - 1, c[k][1])), raw = M.H[b * M.NX + a];
      if (raw & 1) return null;
      let hh = raw / 100;
      const lo = M.low.get(b * M.NX + a);
      if (lo !== undefined && yRef !== undefined && yRef < (hh + lo) / 2) hh = lo;      // road under a bridge
      h += hh * w[k];
    }
    return h;
  };
  W.TOWNS = [
    { name: "Beach Town", x0: -60, x1: 280, z0: -960, z1: -850 },
    { name: "Riverside Village", x0: -1230, x1: -960, z0: 230, z1: 480 },
    { name: "East Town", x0: 900, x1: 1330, z0: -230, z1: 400 }
  ];
  W.STATION = { x0: 960, x1: 1240, z0: 440, z1: 520 };         // railway station
  W.NAGAR = { x0: -380, x1: 360, z0: -830, z1: -640 };          // Wolf Nagar: panel apartment blocks (east-European style)
  // canals (nahar) through the farmland: polylines
  W.CANAL_HALF = 7;
  W.canals = [
    [[1330, -1060], [1385, -800], [1400, -500], [1395, -200], [1392, 100], [1396, 300], [1385, 430]],
    [[-880, 520], [-760, 560], [-650, 640], [-600, 820]],
    [[-1250, 330], [-1500, 380], [-1750, 420], [-2050, 450]]
  ].map(function (c) {
    const out = [];
    for (let i = 0; i < c.length - 1; i++) { const a = c[i], b = c[i + 1], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6); for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
    out.push(c[c.length - 1]); return out;
  });
  // the first one is the wide East River between East Town and the airport
  W.canalHalfs = [24, W.CANAL_HALF, W.CANAL_HALF];
  // distance to the water's edge, shifted so every canal looks like the standard one (half width CANAL_HALF)
  W.canalDist = function (x, z) {
    let best = 1e9;
    for (let c = 0; c < W.canals.length; c++) { const C = W.canals[c], ex = W.canalHalfs[c] - W.CANAL_HALF, lim = 60 + ex;
      let bc = 1e9;
      for (let i = 0; i < C.length; i += 1) { const dx = C[i][0] - x, dz = C[i][1] - z; if (Math.abs(dx) > lim || Math.abs(dz) > lim) { i += 4; continue; } const d = dx * dx + dz * dz; if (d < bc) bc = d; }
      if (bc < 1e9) best = Math.min(best, Math.sqrt(bc) - ex);
    }
    return best;
  };
  W.MARINA = { x0: -700, x1: -600, z0: 40, z1: 200 };            // boat club on the river bank
  // desert in the south-west
  W.desertF = function (x, z) { return sstep(-620, -880, x) * sstep(-200, -460, z) * (W.FARM ? sstep(0, 90, rectDist(x, z, W.FARM)) : 1); };   // the farmland is green (watered by the river)
  // river from the western mountains down to the sea
  W.river = [];
  (function () {
    const ctrl = [[-640, 1450], [-700, 1150], [-820, 900], [-760, 600], [-880, 300], [-800, 0], [-900, -300], [-820, -650], [-900, -950], [-860, -1300]];
    for (let i = 0; i < ctrl.length - 1; i++) {
      const a = ctrl[i], b = ctrl[i + 1];
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8);
      for (let k = 0; k < n; k++) {
        const t = k / n, w = Math.sin(t * Math.PI) * 25 * (i % 2 ? 1 : -1);
        W.river.push([a[0] + (b[0] - a[0]) * t + w, a[1] + (b[1] - a[1]) * t]);
      }
    }
    W.river.push(ctrl[ctrl.length - 1]);
  })();
  W.riverDist = function (x, z) {
    let best = 1e9;
    for (let i = 0; i < W.river.length; i += 2) {
      const p = W.river[i];
      const d = (p[0] - x) * (p[0] - x) + (p[1] - z) * (p[1] - z);
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  };

  function rectDist(x, z, r) {
    const dx = Math.max(r.x0 - x, 0, x - r.x1);
    const dz = Math.max(r.z0 - z, 0, z - r.z1);
    return Math.sqrt(dx * dx + dz * dz);
  }
  W.rectDist = rectDist;

  function baseHeight(x, z) {
    let h = (fbm(x * 0.004, z * 0.004, 4) - 0.45) * 22;
    // rolling hills and valleys everywhere in the countryside (ups and downs)
    h += (fbm(x * 0.0028 + 7, z * 0.0028 - 3, 4) - 0.42) * 60;
    h += Math.max(0, fbm(x * 0.0016 - 20, z * 0.0016 + 11, 3) - 0.55) * 220;   // a few separate big hills
    h = Math.max(h, W.WATER + 1.4);
    const m = sstep(650, 1150, z);
    const ridge = 1 - Math.abs(fbm(x * 0.0035 + 10, z * 0.0035, 4) * 2 - 1);
    h += m * (90 + ridge * 170 + fbm(x * 0.01, z * 0.01, 3) * 40);
    h += sstep(900, 1400, -x) * (40 + fbm(x * 0.006, z * 0.006, 3) * 60);
    const sea = sstep(-1000, -1250, z);
    h = h * (1 - sea) + (-9) * sea;
    const fc = 1 - sstep(0, 160, rectDist(x, z, W.CITY));
    const fp = 1 - sstep(0, 120, rectDist(x, z, W.PORT));
    const fa = 1 - sstep(0, 140, rectDist(x, z, W.AIRPORT));
    h = h * (1 - fc) + W.cityH(x, z) * fc;
    h = h * (1 - fp) + 0.4 * fp;
    h = h * (1 - fa) + 0.3 * fa;
    // desert: low dunes instead of hills
    const df = W.desertF(x, z);
    if (df > 0) h = h * (1 - df) + (2 + fbm(x * 0.012, z * 0.012, 3) * 10) * df;
    // lake
    const dl = Math.hypot(x - W.LAKE.x, z - W.LAKE.z);
    const lk = 1 - sstep(W.LAKE.r * 0.55, W.LAKE.r * 1.05, dl);
    h = h * (1 - lk) + (-6) * lk;
    // race circuit ground
    if (W.MOTEGI) {
      const fm2 = (1 - sstep(0, 70, rectDist(x, z, W.MOTEGI.rect))) * (1 - sstep(-1175, -1135, x) * sstep(-400, -440, z));
      if (fm2 > 0) h = h * (1 - fm2) + motegiTerrain(x, z) * fm2;
    }
    // villa terrace and military base are flat
    const fm = 1 - sstep(0, 30, rectDist(x, z, W.MANSION));
    h = h * (1 - fm) + W.MANSION.h * fm;
    const fv = 1 - sstep(0, 70, rectDist(x, z, W.VILLA));
    h = h * (1 - fv) + W.VILLA.h * fv;
    const fA = 1 - sstep(0, z > W.ARMY.z1 ? 320 : x > W.ARMY.x1 ? 70 : 110, rectDist(x, z, W.ARMY));
    h = h * (1 - fA) + W.ARMY.h * fA;
    const fI = 1 - sstep(W.PRISON.r * 0.72, W.PRISON.r * 1.15, Math.hypot(x - W.PRISON.x, z - W.PRISON.z));
    h = h * (1 - fI) + (W.PRISON.h + (fbm(x * 0.03, z * 0.03, 2) - 0.5) * 0.6) * fI;
    const fB = 1 - sstep(0, 120, rectDist(x, z, W.AIRBASE));
    h = h * (1 - fB) + W.AIRBASE.h * fB;
    const fF = (1 - sstep(0, 60, rectDist(x, z, W.FARM))) * 0.85;       // fields: gentle, not quite flat
    h = h * (1 - fF) + (W.FARM.h + 0.8 * Math.sin(x * 0.012) * Math.cos(z * 0.015)) * fF;
    // flat pads: towns, stunt park, marina
    for (let i = 0; i < PADS.length; i++) {
      const P = PADS[i]; const f = 1 - sstep(0, P.fade, rectDist(x, z, P));
      if (f > 0) h = h * (1 - f) + P.h * f;
    }
    // dock basin
    if (x > W.DOCK.x0 && x < W.DOCK.x1 && z > W.DOCK.z0 && z < W.DOCK.z1) h = -9;
    const dh = Math.hypot(x - W.HILLTOP.x, z - W.HILLTOP.z);
    const ft = 1 - sstep(W.HILLTOP.r, W.HILLTOP.r + 90, dh);
    return { h: h, ft: ft };
  }

  // pads are flattened to the average height of the land under them
  const PADS = [];
  W.TOWNS.concat([W.STUNT, W.MARINA, W.STATION, W.NAGAR]).forEach(function (r) {
    let sum = 0, c = 0;
    for (let i = 0; i <= 4; i++) for (let k = 0; k <= 4; k++) { sum += baseHeight(r.x0 + (r.x1 - r.x0) * i / 4, r.z0 + (r.z1 - r.z0) * k / 4).h; c++; }
    r.h = Math.max(W.WATER + 2.2, sum / c);
    if (r === W.MARINA) r.h = W.WATER + 1.6;
    PADS.push({ x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, h: r.h, fade: 60 });
  });

  // ---------- Height grid ----------
  const NP = W.N + 1;
  const H = new Float32Array(NP * NP);
  W.H = H;
  W.NP = NP;
  (function buildGrid() {
    // hilltop height = average base height around it
    let sum = 0, cnt = 0;
    for (let a = 0; a < 16; a++) {
      const r = baseHeight(W.HILLTOP.x + Math.cos(a) * 60, W.HILLTOP.z + Math.sin(a) * 60);
      sum += r.h; cnt++;
    }
    W.HILLTOP.h = Math.round(sum / cnt);
    for (let j = 0; j < NP; j++) {
      for (let i = 0; i < NP; i++) {
        const x = -W.HALF + i * W.CELL, z = -W.HALF + j * W.CELL;
        const r = baseHeight(x, z);
        H[j * NP + i] = r.h * (1 - r.ft) + W.HILLTOP.h * r.ft;
      }
    }
  })();

  // river channel
  const H0 = H.slice();
  (function carveRiver() {
    for (let j = 0; j < NP; j++) {
      const z = -W.HALF + j * W.CELL;
      if (z < -1500 || z > 1500) continue;
      for (let i = 0; i < NP; i++) {
        const x = -W.HALF + i * W.CELL;
        if (x > -470 || x < -1130) continue;
        const d = W.riverDist(x, z);
        if (d > 100) continue;
        const k = 1 - sstep(W.RIVER_HALF - 12, 100, d);
        const bed = Math.min(H[j * NP + i], -4.5 - 3 * (1 - sstep(0, W.RIVER_HALF, d)));
        H[j * NP + i] = H[j * NP + i] * (1 - k) + bed * k;
      }
    }
  })();
  (function carveCanals() {
    W.canals.forEach(function (C) {
      const seen = new Set();
      C.forEach(function (p) {
        const i0 = Math.floor((p[0] - 16 + W.HALF) / W.CELL), i1 = Math.ceil((p[0] + 16 + W.HALF) / W.CELL);
        const j0 = Math.floor((p[1] - 16 + W.HALF) / W.CELL), j1 = Math.ceil((p[1] + 16 + W.HALF) / W.CELL);
        for (let j = Math.max(0, j0); j <= Math.min(W.N, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(W.N, i1); i++) {
          const key = j * NP + i; if (seen.has(key)) continue;
          const x = -W.HALF + i * W.CELL, z = -W.HALF + j * W.CELL, d = W.canalDist(x, z);
          if (d > 16) continue; seen.add(key);
          const k = 1 - sstep(W.CANAL_HALF - 1, 16, d);
          H[key] = H[key] * (1 - k) + Math.min(H[key], W.WATER - 2.5) * k;
        }
      });
    });
  })();
  // estates: flat pad at the land's own height, the parking level dug in under the plot
  (function carveEstates() {
    W.ESTATES.forEach(function (E) {
      const pad = { x0: E.x - E.A - 14, x1: E.x + E.A + 14, z0: E.z - E.A - 14, z1: E.z + E.A + 14 };
      const pit = { x0: E.x - E.A - 7, x1: E.x + E.A + 7, z0: E.z - E.A - 7, z1: E.z + E.A + 7 };
      let sum = 0, c = 0;
      for (let j = 0; j < NP; j++) for (let i = 0; i < NP; i++) {
        const x = -W.HALF + i * W.CELL, z = -W.HALF + j * W.CELL;
        if (rectDist(x, z, pad) === 0) { sum += H[j * NP + i]; c++; }
      }
      E.P = Math.max(W.WATER + 2.5, c ? sum / c : 5);
      for (let j = 0; j < NP; j++) for (let i = 0; i < NP; i++) {
        const x = -W.HALF + i * W.CELL, z = -W.HALF + j * W.CELL, d = rectDist(x, z, pad);
        if (d > 40) continue;
        const f = 1 - sstep(0, 40, d), k = j * NP + i;
        H[k] = H[k] * (1 - f) + E.P * f;
        if (!E.noDig && rectDist(x, z, pit) === 0) H[k] = E.P - E.dig;
      }
    });
  })();
  // ---------- Car dealerships (Wolf Hypercars, Autohaus, Bharat Motors, SUV Centre, Trucks & Buses) ----------
  // each stands back from a main road: big customer parking in front, glass building with 1-4 floors, a car lift in the middle.
  // local frame: u across the front, v from the back wall (-) to the front wall (+); F points from the building to the road.
  W.dealers = [
    { id: "hyper", name: "WOLF HYPERCARS", x: 1183, z: 240, F: [0, -1], Wd: 76, Dp: 44, Pk: 40, floors: 4, FH: 6, theme: "hyper",
      cars: ["laf", "tourbo", "fenomo", "siano", "boltrack", "pone", "tuatar", "avr", "vant", "snake", "diab", "vulkan",
        "f1classic", "f1long", "f1racer", "tridentgt3", "p911t", "nineeleven", "gt300", "hellc", "sl63", "zed", "shelby", "rmk4",
        "rsport", "supralbw", "r34n", "r34r", "r34s", "ctsv", "gt", "zebra", "royales", "royalew", "a6", "plaid", "m3t",
        "pole1", "formularc", "formula26", "rc10", "rc14", "rangergt",
        "veneno", "divo", "avc", "mc720", "r35", "r33", "s15", "mustgtr", "rsetron", "bgt3", "batur", "bacalar", "contgt", "fl5", "gryaris"] },
    { id: "autohaus", name: "WOLF AUTOHAUS", x: -240, z: 620, F: [0, -1], Wd: 84, Dp: 44, Pk: 36, floors: 2, FH: 6, theme: "autohaus",
      cars: ["m8w", "m4adro", "m2w", "m5x", "m8x", "m4f", "m4w", "mcoupe", "gtrlegend", "i4m", "m5old", "m3e46", "dtmr", "rs5w", "s90"] },
    { id: "bharat", name: "WOLF BHARAT MOTORS", x: 440, z: 620, F: [0, -1], Wd: 84, Dp: 44, Pk: 36, floors: 2, FH: 6, theme: "bharat",
      cars: ["r15", "h2r", "zx6r", "v4r", "sfv4", "rsv4", "r1m", "cbr650", "nrod", "iron883", "h2", "scorp", "scorpneon", "thar3", "tharjaat", "bolerom", "safar", "fortun", "fortun21", "fortunmod", "fortunblk", "balen", "ciazo", "hatch", "mini", "carryv", "sedan", "octa", "jettyx", "civi", "civitr"] },
    { id: "suv", name: "WOLF SUV CENTRE", x: 1270, z: 66, F: [0, 1], Wd: 80, Dp: 40, Pk: 36, floors: 2, FH: 6, theme: "suv",
      cars: ["gladi20", "gwagon", "gblack", "brabx", "escal", "rrs", "rr23", "rrs18", "def130", "lc300", "yuk", "yukd", "raptr", "gladi", "cybt", "carni", "cyberx", "ghostr", "mayba"] },
    { id: "trucks", name: "WOLF TRUCKS & BUSES", x: 640, z: -25, F: [-1, 0], Wd: 140, Dp: 96, Pk: 34, floors: 1, FH: 9, theme: "trucks",
      cars: ["vhbus", "wbus", "coachx", "tanker", "wfire", "wambu", "carryv", "wcab", "cybt", "gladi", "raptr"] }
  ];
  W.dealers.forEach(function (d) {
    const F = d.F, R = [-F[1], F[0]];
    d.R = R; d.L = function (u, v) { return [d.x + R[0] * u + F[0] * v, d.z + R[1] * u + F[1] * v]; };
    d.rect = function (u0, u1, v0, v1) { const a = d.L(u0, v0), b = d.L(u1, v1); return { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), z0: Math.min(a[1], b[1]), z1: Math.max(a[1], b[1]) }; };
    d.hd = Math.atan2(F[0], F[1]);                       // heading that faces the road
    d.parkW = d.Wd + 34;                                 // parking is wider than the building (double the old lot)
    d.all = d.rect(-d.parkW / 2, d.parkW / 2, -d.Dp / 2 - 4, d.Dp / 2 + 3 + d.Pk);
    let sum = 0, c = 0;
    for (let j = 0; j < NP; j++) for (let i = 0; i < NP; i++) {
      const x = -W.HALF + i * W.CELL, z = -W.HALF + j * W.CELL;
      if (rectDist(x, z, d.all) === 0) { sum += H[j * NP + i]; c++; }
    }
    d.G = Math.max(W.WATER + 2, c ? sum / c : 4);
    for (let j = 0; j < NP; j++) for (let i = 0; i < NP; i++) {
      const x = -W.HALF + i * W.CELL, z = -W.HALF + j * W.CELL, dd = rectDist(x, z, d.all);
      if (dd > 30) continue;
      const f = 1 - sstep(0, 30, dd), k = j * NP + i;
      H[k] = H[k] * (1 - f) + d.G * f;
    }
  });
  function gridH0(x, z) {
    const gx = Math.max(0, Math.min(W.N, Math.round((x + W.HALF) / W.CELL)));
    const gz = Math.max(0, Math.min(W.N, Math.round((z + W.HALF) / W.CELL)));
    return H0[gz * NP + gx];
  }
  function gridH(x, z) {
    const gx = (x + W.HALF) / W.CELL, gz = (z + W.HALF) / W.CELL;
    const i = Math.max(0, Math.min(W.N - 1, Math.floor(gx)));
    const j = Math.max(0, Math.min(W.N - 1, Math.floor(gz)));
    const fx = Math.max(0, Math.min(1, gx - i)), fz = Math.max(0, Math.min(1, gz - j));
    // same triangle split as the Babylon ground mesh
    const h00 = H[j * NP + i], h10 = H[j * NP + i + 1], h01 = H[(j + 1) * NP + i], h11 = H[(j + 1) * NP + i + 1];
    if (fx + fz <= 1) return h00 + (h10 - h00) * fx + (h01 - h00) * fz;
    return h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
  }
  W.terrainH = gridH;

  // ---------- Roads ----------
  W.roads = [];
  W.STREET = 150;
  W.ROAD_W = 16;
  // the x = 170 avenue is a wide boulevard: metro tracks in the middle, a 2-lane road on each side
  W.BLVD = { x: 170, med: 12, carW: 15 };
  W.BLVD.half = W.BLVD.med / 2 + W.BLVD.carW;
  W.hxOf = function (v) { return v === W.BLVD.x ? W.BLVD.half : W.ROAD_W / 2; };   // half width of the north-south street at x = v
  const lines = [];
  [-450, -170, 170, 450].forEach(function (v) { lines.push(v); });
  W.cityLines = lines;
  lines.forEach(function (v) {
    W.roads.push({ pts: [[v, -W.RING], [v, W.RING]], w: W.ROAD_W, kind: "city" });
    W.roads.push({ pts: [[-W.RING, v], [W.RING, v]], w: W.ROAD_W, kind: "city" });
  });

  function catmull(points, step) {
    const out = [];
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)];
      const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      const n = Math.max(1, Math.ceil(len / step));
      for (let k = 0; k < n; k++) {
        const t = k / n, t2 = t * t, t3 = t2 * t;
        out.push([
          0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
        ]);
      }
    }
    out.push(points[points.length - 1]);
    return out;
  }

  // straight polyline with rounded corners (for the highway ring)
  function ringPts(R, cut, step) {
    const c = [[-R + cut, -R], [R - cut, -R], [R, -R + cut], [R, R - cut], [R - cut, R], [-R + cut, R], [-R, R - cut], [-R, -R + cut], [-R + cut, -R]];
    const out = [];
    for (let i = 0; i < c.length - 1; i++) {
      const a = c[i], b = c[i + 1];
      const corner = i % 2 === 1;
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        let x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
        if (corner) { // bend outwards a little to round the corner
          const cx = Math.sign(a[0] + b[0]) * R, cz = Math.sign(a[1] + b[1]) * R;
          const bulge = Math.sin(t * Math.PI) * cut * 0.3;
          const dx = cx - (a[0] + b[0]) / 2, dz = cz - (a[1] + b[1]) / 2, dl = Math.hypot(dx, dz) || 1;
          x += dx / dl * bulge; z += dz / dl * bulge;
        }
        out.push([x, z]);
      }
    }
    out.push(c[c.length - 1]);
    return out;
  }
  W.ringPts = ringPts;
  W.roads.push({ pts: ringPts(W.RING, 60, 4), w: 20, kind: "rural", highway: true });

  const RURAL = [
    // mountain road with switchbacks up to the hilltop houses
    [[0, W.RING], [0, 680], [-250, 720], [-300, 780], [250, 830], [300, 890], [-250, 940], [-300, 1000], [200, 1040], [250, 1080], [150, 1110]],
    // Airport Expressway, north carriageway (the south one and the metro are added below)
    [[W.RING, 163], [700, 163], [860, 163], [1200, 163], [1460, 163]],
    // highway south-east to the port
    [[W.RING, -300], [700, -320], [820, -420], [900, -600]],
    [[700, -720], [1250, -720]],
    [[900, -600], [900, -1050]],
    // west country road along the hills
    [[-W.RING, 300], [-750, 360], [-900, 300], [-1050, 380], [-1250, 300]],
    // south coast road
    [[-W.RING, -W.RING + 60], [-700, -800], [-500, -980], [-100, -1040], [300, -1000], [600, -880], [700, -720]],
    // East Town main street (old airport road)
    [[860, 150], [871, -150], [1050, -250], [1300, -250]],
    // road up to the villa district
    [[300, W.RING], [300, 610], [330, 680], [600, 690]],
    // station spur from the Army Highway
    [[960, 600], [1040, 560], [1100, 535]]
  ];
  RURAL.forEach(function (ctrl, i) {
    W.roads.push({ pts: catmull(ctrl, 4), w: i === 1 ? 16 : i < 3 ? 16 : 11, kind: "rural", linear: i === 0, lanes4: i === 1, expressway: i === 1 });
  });
  // Airport Expressway: south carriageway, and the airport metro line in the median
  W.roads.push({ pts: catmull([[W.RING, 137], [700, 137], [860, 137], [1200, 137], [1460, 137]], 4), w: 16, kind: "rural", lanes4: true, expressway: true });
  W.airMetro = catmull([[600, 150], [700, 150], [860, 150], [1200, 150], [1500, 150], [1540, 160]], 4);
  W.roads.push({ pts: W.airMetro, w: 6, kind: "rail", airMetro: true });
  W.airMetroStations = [{ x: 640, z: 150, name: "CITY EAST" }, { x: 1000, z: 150, name: "EAST TOWN" }, { x: 1520, z: 154, name: "AIRPORT" }];
  // north-west coast road (past the stunt park) to the seaside houses
  W.roads.push({ pts: catmull([[-1092, -810], [-1070, -950], [-1100, -1100], [-1250, -1215], [-1450, -1262], [-1520, -1270]], 4), w: 12, kind: "rural" });
  // on to the air force base gate, through the fields
  W.roads.push({ pts: catmull([[-1520, -1270], [-1570, -1330], [-1595, -1420], [-1600, -1515]], 4), w: 14, kind: "rural", airbase: true });
  // dirt track from the coast road to the farmyard
  W.roads.push({ pts: catmull([[-1512, -1262], [-1560, -1200], [-1640, -1150], [-1705, -1148], [-1705, -1162]], 4), w: 7, kind: "rural", dirt: true });
  // ARMY HIGHWAY: wide 4-lane road from the city (ring road and the expressway) straight to the army base gate
  (function () {
    const A = W.ARMY;
    W.armyHwy = catmull([[W.RING + 8, 330], [700, 332], [860, 345], [930, 420], [975, 520], [1040, 585], [A.gateX, 600], [A.gateX, A.z0 + 2]], 4);
    W.roads.push({ pts: W.armyHwy, w: 22, kind: "rural", lanes4: true, armyHwy: true });
    W.roads.push({ pts: catmull([[860, 163], [862, 250], [860, 345]], 4), w: 14, kind: "rural" });            // link from the expressway
    W.roads.push({ pts: catmull([[975, 520], [900, 600], [800, 600], [700, 610]], 4), w: 12, kind: "rural" });   // link west towards the villa road
    W.armyJunctions = [[860, 345], [975, 520], [A.gateX, 600]];
    // roads inside the base: main avenue from the gate, four cross streets, the taxiway road
    W.roads.push({ pts: catmull([[A.gateX, A.z0], [A.gateX, A.z0 + 150], [A.gateX, A.z0 + 300], [A.gateX, A.z1 - 30]], 4), w: 14, kind: "rural", army: true });
    [A.z0 + 120, A.z0 + 235, A.z0 + 380, A.z1 - 20].forEach(function (z) {
      W.roads.push({ pts: catmull([[A.x0 + 18, z], [A.gateX, z], [A.x1 - 110, z]], 4), w: 10, kind: "rural", army: true });
    });
    W.roads.push({ pts: catmull([[A.x1 - 110, A.z0 + 60], [A.x1 - 110, A.z0 + 300], [A.x1 - 110, A.z1 - 40]], 4), w: 10, kind: "rural", army: true });
  })();
  // airport service road along both terminals
  W.roads.push({ pts: catmull([[1460, 150], [1462, 60], [1462, -120], [1462, -330], [1470, -520]], 4), w: 14, kind: "rural" });
  W.roads.push({ pts: catmull([[1460, 150], [1462, 300], [1462, 500], [1462, 700], [1466, 860]], 4), w: 14, kind: "rural" });
  // railway line (ground level): east end by the airport -> railway station -> port freight yard
  W.railway = catmull([[1330, 500], [1240, 480], [960, 480], [800, 400], [770, 250], [745, 100], [730, -60], [720, -380], [700, -560]], 4);
  W.roads.push({ pts: W.railway, w: 7, kind: "rail" });
  // roundabout in the city centre with three spokes (north side is the waterfall wall)
  (function () {
    const P = W.PLAZA, ring = [];
    for (let k = 0; k <= 72; k++) { const a = k / 72 * Math.PI * 2; ring.push([P.cx + Math.sin(a) * P.R, P.cz + Math.cos(a) * P.R]); }
    W.roads.push({ pts: ring, w: 12, kind: "rural", cityRoad: true, round: true });
    const sp = function (a, b) { const out = []; const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4); for (let k = 0; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); return out; };
    W.roads.push({ pts: sp([P.cx - P.R, P.cz], [-170, P.cz]), w: 12, kind: "rural", cityRoad: true });
    W.roads.push({ pts: sp([P.cx + P.R, P.cz], [170, P.cz]), w: 12, kind: "rural", cityRoad: true });
    W.roads.push({ pts: sp([P.cx, P.cz - P.R], [P.cx, -170]), w: 12, kind: "rural", cityRoad: true });
  })();
  // Wolf Nagar streets: two avenues from the ring road and a main street across
  W.roads.push({ pts: catmull([[-170, -555], [-170, -640], [-170, -735]], 4), w: 12, kind: "rural" });
  W.roads.push({ pts: catmull([[170, -555], [170, -640], [170, -735]], 4), w: 12, kind: "rural" });
  W.roads.push({ pts: catmull([[-390, -735], [-170, -735], [170, -735], [370, -735]], 4), w: 12, kind: "rural" });
  // roads to the new towns
  W.roads.push({ pts: catmull([[100, -880], [100, -930], [140, -990]], 4), w: 11, kind: "rural" });
  W.roads.push({ pts: catmull([[-600, 160], [-560, 200], [-545, 230]], 4), w: 9, kind: "rural" });

  // ---------- Broken highway: jumps over the big river ----------
  // ground parts are normal roads; the part over the river is elevated with a gap in the middle
  W.jumpHw = (function () {
    const all = catmull([[-545, -160], [-650, -185], [-760, -220], [-870, -265], [-980, -330], [-1060, -420], [-1110, -530], [-1110, -640], [-1080, -700]], 4);
    const dist = [0];
    for (let i = 1; i < all.length; i++) dist.push(dist[i - 1] + Math.hypot(all[i][0] - all[i - 1][0], all[i][1] - all[i - 1][1]));
    let ic = 0, best = 1e9;
    all.forEach(function (p, i) { const d = W.riverDist(p[0], p[1]); if (d < best) { best = d; ic = i; } });
    const GAP = 24, SPAN = 105, RAMP = 140, dc = dist[ic];
    const idx = function (d) { let k = 0; while (k < dist.length - 1 && dist[k] < d) k++; return k; };
    const a0 = idx(dc - SPAN - RAMP), g0 = idx(dc - GAP / 2), g1 = idx(dc + GAP / 2), b1 = idx(dc + SPAN + RAMP);
    return { all: all, dist: dist, a0: a0, g0: g0, g1: g1, b1: b1, RAMP: RAMP };
  })();
  W.roads.push({ pts: W.jumpHw.all.slice(0, W.jumpHw.a0 + 1), w: 16, kind: "rural" });
  W.roads.push({ pts: W.jumpHw.all.slice(W.jumpHw.b1), w: 16, kind: "rural" });

  // ---------- Dirt (kaccha) trails up the hills ----------
  [
    [[-300, 780], [-420, 860], [-560, 900], [-640, 1000], [-560, 1120], [-420, 1180]],
    [[250, 1080], [420, 1150], [560, 1260], [520, 1380]]
  ].forEach(function (ctrl) { if (ctrl.length) W.roads.push({ pts: catmull(ctrl, 4), w: 8, kind: "rural", dirt: true }); });

  // ---------- Wolf Woods off-road park: winding mud tracks through a forest, round and over the hill (south-west of the city) ----------
  W.OFFROAD = { x0: -700, x1: -395, z0: -905, z1: -590, name: "WOLF WOODS OFF-ROAD" };
  [
    [[-684, -770], [-655, -712], [-615, -655], [-560, -618], [-492, -606], [-440, -628], [-418, -676], [-428, -722], [-446, -770], [-432, -826], [-458, -872], [-520, -890], [-580, -878], [-622, -846], [-652, -808], [-684, -770]],
    [[-615, -655], [-575, -700], [-530, -742], [-500, -790], [-470, -820], [-432, -826]],
    [[-492, -606], [-505, -660], [-540, -700], [-575, -745], [-600, -800], [-622, -846]]
  ].forEach(function (ctrl) { W.roads.push({ pts: catmull(ctrl, 4), w: 7, kind: "rural", dirt: true, offroad: true }); });

  // ---------- Race track: Wolf Raceway (the circuit model), racing line from the model ----------
  if (W.MOTEGI) {
    const L = W.MOTEGI.line;
    let cx = 0, cz = 0; L.forEach(function (p) { cx += p[0]; cz += p[1]; });
    W.track = { pts: L.concat([L[0]]), w: 11, cx: cx / L.length, cz: cz / L.length, motegi: true };
  } else W.track = { pts: [[-1500, -300], [-1600, -300]], w: 11, cx: -1550, cz: -300, motegi: true };
  // link road from the jump highway to the stunt park
  W.roads.push({ pts: catmull([[-1080, -700], [-1072, -760], [-1092, -810]], 4), w: 12, kind: "rural" });

  // carve roads into the height grid so they are smooth
  // ---------- Flyover expressway (elevated road on pillars) ----------
  (function () {
    const pts = catmull([[556, -180], [640, -182], [760, -232], [880, -332], [960, -470], [990, -610]], 4);
    const dist = [0];
    for (let i = 1; i < pts.length; i++) dist.push(dist[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const L = dist[dist.length - 1];
    const h0 = gridH(pts[0][0], pts[0][1]) + 0.05, h1 = 0.45, TOP = 14;
    const h = dist.map(function (d) {
      const up = sstep(0, 170, d), down = sstep(L, L - 170, d);
      return h0 * (1 - up) + h1 * (1 - down) * up + TOP * Math.min(up, down);
    });
    W.roads.push({ pts: pts, w: 12, kind: "rural", elevated: true, h: h, fixedH: true });
    W.elevated = W.roads[W.roads.length - 1];
  })();
  W.bridges = [];
  (function carve() {
    W.roads.forEach(function (rd) {
      if (rd.kind === "city" || rd.fixedH) return;
      // sample centre heights and smooth them along the road
      const pts = rd.pts;
      const raw = pts.map(function (p) { return gridH0(p[0], p[1]); });
      const nearRiver = pts.map(function (p) { return (p[0] < -470 && p[0] > -1130 && W.riverDist(p[0], p[1]) < 92) || W.canalDist(p[0], p[1]) < 14; });
      const dist = [0];
      for (let i = 1; i < pts.length; i++) dist.push(dist[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      let sm;
      if (rd.linear) {
        const h0 = raw[0], h1 = W.HILLTOP.h, L = dist[dist.length - 1];
        sm = dist.map(function (d) { return h0 + (h1 - h0) * d / L; });
      } else {
        sm = raw.map(function (_, i) {
          let s = 0, c = 0;
          for (let k = -25; k <= 25; k++) { const q = raw[Math.max(0, Math.min(raw.length - 1, i + k))]; s += q; c++; }
          return s / c;
        });
        const G = 0.12;
        for (let i = 1; i < sm.length; i++) { const d = dist[i] - dist[i - 1]; sm[i] = Math.max(sm[i - 1] - G * d, Math.min(sm[i - 1] + G * d, sm[i])); }
        for (let i = sm.length - 2; i >= 0; i--) { const d = dist[i + 1] - dist[i]; sm[i] = Math.max(sm[i + 1] - G * d, Math.min(sm[i + 1] + G * d, sm[i])); }
      }
      rd.h = sm;
      // the flat band reaches a little more than one grid cell past the road edge: with a narrower band the ground's
      // triangles rose through the road edge (grass poking into the asphalt, jagged edges)
      const inner = rd.w / 2 + W.CELL * 1.2, outer = inner + 9;
      const best = new Map();
      for (let i = 0; i < pts.length; i++) {
        if (nearRiver[i]) continue;
        const x = pts[i][0], z = pts[i][1];
        const i0 = Math.floor((x - outer + W.HALF) / W.CELL), i1 = Math.ceil((x + outer + W.HALF) / W.CELL);
        const j0 = Math.floor((z - outer + W.HALF) / W.CELL), j1 = Math.ceil((z + outer + W.HALF) / W.CELL);
        for (let j = Math.max(0, j0); j <= Math.min(W.N, j1); j++) {
          for (let ii = Math.max(0, i0); ii <= Math.min(W.N, i1); ii++) {
            const gx = -W.HALF + ii * W.CELL, gz = -W.HALF + j * W.CELL;
            const d = Math.hypot(gx - x, gz - z);
            if (d > outer) continue;
            // never fill an estate's dug parking level back in (roads ending inside the Crest and Lakeview estates
            // raised the ground into their underground garages)
            if (W.ESTATES && W.ESTATES.some(function (E) { return !E.noDig && Math.abs(gx - E.x) <= E.A + 7 && Math.abs(gz - E.z) <= E.A + 7; })) continue;
            const wgt = 1 - sstep(inner, outer, d);
            const key = j * NP + ii;
            const cur = best.get(key);
            if (!cur || wgt > cur.w) best.set(key, { w: wgt, h: sm[i] });
          }
        }
      }
      best.forEach(function (v, key) { H[key] = H[key] * (1 - v.w) + v.h * v.w; });
      rd.h = pts.map(function (p, i) { return nearRiver[i] ? Math.max(sm[i], W.WATER + (W.canalDist(p[0], p[1]) < 14 ? 2.5 : 4)) : gridH(p[0], p[1]); });
      // bridges over the river
      let cur = null;
      for (let i = 0; i < pts.length; i++) {
        if (nearRiver[i]) {
          if (!cur) { cur = { pts: [], h: [], w: rd.w }; W.bridges.push(cur); }
          cur.pts.push(pts[i]); cur.h.push(rd.h[i]); cur.rail = rd.kind === "rail";
        } else cur = null;
      }
    });
  })();

  // ---------- Elevated jump bridge (built after carving so it meets the ground roads) ----------
  W.elevList = [W.elevated];
  (function () {
    const J = W.jumpHw, all = J.all, dist = J.dist;
    const TOP = W.WATER + 15, KICK = 22, KH = 2.6, DROP = -1.0;
    const hA0 = gridH(all[J.a0][0], all[J.a0][1]) + 0.02, hB1 = gridH(all[J.b1][0], all[J.b1][1]) + 0.02;
    const A = all.slice(J.a0, J.g0 + 1), dA = dist.slice(J.a0, J.g0 + 1).map(function (d) { return d - dist[J.a0]; });
    const LA = dA[dA.length - 1];
    const hA = dA.map(function (d) {
      const base = hA0 + (TOP - hA0) * sstep(0, J.RAMP, d);
      return base + KH * sstep(LA - KICK, LA, d);            // kicker at the broken end
    });
    const B = all.slice(J.g1, J.b1 + 1), dB = dist.slice(J.g1, J.b1 + 1).map(function (d) { return d - dist[J.g1]; });
    const LB = dB[dB.length - 1];
    const hB = dB.map(function (d) { return (TOP - DROP) + (hB1 - (TOP - DROP)) * sstep(LB - J.RAMP, LB, d); });
    [[A, hA, "A"], [B, hB, "B"]].forEach(function (o) {
      const rd = { pts: o[0], w: 16, kind: "rural", elevated: true, h: o[1], fixedH: true, broken: o[2] };
      W.roads.push(rd); W.elevList.push(rd);
    });
    W.jumpGap = { a: all[J.g0], b: all[J.g1], top: TOP };
  })();
  // ---------- Raceway flyover: from the west ring road over the river up to the circuit ----------
  if (W.MOTEGI) {
    const pts = catmull([[-545, 10], [-620, 10], [-720, 5], [-840, -10], [-960, -30], [-1080, -50], [-1200, -62]], 4);
    const dist = [0];
    for (let i = 1; i < pts.length; i++) dist.push(dist[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const L = dist[dist.length - 1], e = pts[pts.length - 1];
    const h0 = gridH(pts[0][0], pts[0][1]) + 0.03;
    const h1 = (W.motegiH(e[0], e[1]) || gridH(e[0], e[1])) + 0.05;
    const h = dist.map(function (d, i) {
      const t = d / L, k = t * t * (3 - 2 * t);
      let v = h0 + (h1 - h0) * k;
      if (W.riverDist(pts[i][0], pts[i][1]) < 110) v = Math.max(v, W.WATER + 16);
      return Math.max(v, gridH(pts[i][0], pts[i][1]) + (t > 0.97 || t < 0.04 ? 0.05 : 0.6));
    });
    for (let p = 0; p < 3; p++) for (let i = 1; i < h.length - 1; i++) h[i] = Math.max(h[i], (h[i - 1] + h[i + 1]) / 2);
    const rd = { pts: pts, w: 14, kind: "rural", elevated: true, h: h, fixedH: true, raceway: true };
    W.roads.push(rd); W.elevList.push(rd);
    W.raceFly = rd;
    // ground road from the end of the flyover down to the circuit
    let best = 1e9, tgt = null;
    W.track.pts.forEach(function (q) { const d = Math.hypot(q[0] + 1295, q[1] + 170); if (d < best) { best = d; tgt = q; } });
    const cp = catmull([[e[0], e[1]], [e[0] - 30, e[1] - 30], [-1268, -135], [tgt[0], tgt[1]]], 3);
    W.raceEntry = { pts: cp, w: 10, gate: [e[0] - 12, e[1] - 12], ang: Math.atan2(cp[3][0] - cp[0][0], cp[3][1] - cp[0][1]) };
  }
  // ---------- Skyways: wide elevated highways (6 lanes) over the sea for fast driving ----------
  // Wolf Sea Link: from the north beach, out around the prison island bay and back to the coast road
  // Wolf Sea Expressway: from the east end of the coast road, out over the sea past the port, down to the airport road
  function skyway(name, A, hA, mids, B, hB, w, TOP) {
    const pts = catmull([[A[0], A[1]]].concat(mids, [[B[0], B[1]]]), 4);
    const dist = [0];
    for (let i = 1; i < pts.length; i++) dist.push(dist[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const L = dist[dist.length - 1], h0 = hA + 0.03, h1 = hB + 0.03;
    const h = dist.map(function (d, i) {
      const up = sstep(0, 280, d), down = sstep(L, L - 280, d);
      const v = h0 * (1 - up) + h1 * (1 - down) * up + TOP * Math.min(up, down);
      return Math.max(v, gridH(pts[i][0], pts[i][1]) + (d < 8 || d > L - 8 ? 0.03 : 0.4));
    });
    const rd = { pts: pts, w: w, kind: "rural", elevated: true, h: h, fixedH: true, seaLink: true, name: name };
    W.roads.push(rd); W.elevList.push(rd); (W.skyways = W.skyways || []).push(rd);
    return rd;
  }
  (function () {
    const coast = W.roads.find(function (r) { return r.kind === "rural" && r.h && !r.elevated && r.pts.some(function (p) { return Math.hypot(p[0] + 420, p[1] + 1004) < 6; }); });
    if (!coast) return;
    const near = function (x, z) { let b = 0, bd = 1e9; coast.pts.forEach(function (p, i) { const d = Math.hypot(p[0] - x, p[1] - z); if (d < bd) { bd = d; b = i; } }); return b; };
    const i0 = near(-430, -1002), i1 = near(304, -999), i2 = near(501, -934);
    W.seaLink = skyway("Wolf Sea Link", coast.pts[i0], coast.h[i0], [[-490, -1090], [-560, -1250], [-560, -1430], [-470, -1590], [-290, -1660], [-140, -1560], [-60, -1420], [80, -1365], [230, -1330], [320, -1220], [335, -1110]], coast.pts[i1], coast.h[i1], 26, 24);
    const air = W.roads.find(function (r) { return r.kind === "rural" && r.h && r.pts.length && Math.hypot(r.pts[r.pts.length - 1][0] - 1470, r.pts[r.pts.length - 1][1] + 520) < 3; });
    if (air) { const e = air.pts[air.pts.length - 1];
      W.seaExpress = skyway("Wolf Sea Expressway", coast.pts[i2], coast.h[i2], [[545, -1040], [600, -1180], [700, -1300], [900, -1335], [1150, -1335], [1330, -1265], [1430, -1120], [1460, -900], [1467, -700]], e, air.h[air.h.length - 1], 26, 24); }
  })();
  W.elevList.forEach(function (E) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    E.pts.forEach(function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); });
    E.bb = { x0: x0 - E.w, x1: x1 + E.w, z0: z0 - E.w, z1: z1 + E.w };
  });

  // ---------- Colliders (2D, top view) ----------
  // box: {x, z, hw, hd} axis aligned; circle: {x, z, r}
  const GRID = 50;
  const cells = new Map();
  function cellKey(cx, cz) { return cx * 10007 + cz; }
  W.addCollider = function (c) {
    const r = c.r || Math.max(c.hw, c.hd);
    const cx0 = Math.floor((c.x - r) / GRID), cx1 = Math.floor((c.x + r) / GRID);
    const cz0 = Math.floor((c.z - r) / GRID), cz1 = Math.floor((c.z + r) / GRID);
    for (let a = cx0; a <= cx1; a++) for (let b = cz0; b <= cz1; b++) {
      const k = cellKey(a, b);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(c);
    }
    return c;
  };
  W.nearColliders = function (x, z, out) {
    out.length = 0;
    const cx = Math.floor(x / GRID), cz = Math.floor(z / GRID);
    for (let a = cx - 1; a <= cx + 1; a++) for (let b = cz - 1; b <= cz + 1; b++) {
      const l = cells.get(cellKey(a, b));
      if (l) for (let i = 0; i < l.length; i++) if (!l[i].off && out.indexOf(l[i]) < 0) out.push(l[i]);
    }
    return out;
  };

  // ---------- City layout ----------
  W.MODELS = {
    bank:        { file: "bank.glb",        F: 30,  size: [19.3, 12.87, 15] },
    containers:  { file: "containers.glb",  F: 12,  size: [6.86, 5.17, 9.11] },
    diner:       { file: "diner.glb",       F: 40,  size: [33.94, 5.89, 36.27] },
    factory1:    { file: "factory1.glb",    F: 30,  size: [10.75, 11.03, 19.16] },
    factory2:    { file: "factory2.glb",    F: 60,  size: [56.99, 18.77, 36.15] },
    firestation: { file: "firestation.glb", F: 40,  size: [31.27, 10.57, 23.61] },
    gym:         { file: "gym.glb",         F: 30,  size: [15.23, 8.05, 18.35] },
    hospital:    { file: "hospital.glb",    F: 90,  size: [61.41, 30.35, 69.65] },
    hotel:       { file: "hotel.glb",       F: 110, size: [52.46, 39.72, 117.78] },
    house:       { file: "house.glb",       F: 16,  size: [1.33, 0.75, 1.47] },
    cottage:     { file: "house.glb",       F: 15,  size: [1.33, 0.75, 1.47] },
    mansion:     { file: "mansion.glb",     F: 34,  size: [5652, 1134, 4991] },
    police:      { file: "police.glb",      F: 45,  size: [32.8, 10.5, 17.95] },
    school:      { file: "school.glb",      F: 120, size: [155.68, 12.46, 113.12] },
    showroom:    { file: "showroom.glb",    F: 60,  size: [12.36, 3.49, 9.32] },
    apartment:   { file: "apartment.glb",   F: 40,  size: [1128, 1260, 1050] },
    busstop:     { file: "busstop.glb",     F: 6,   size: [5.73, 3.36, 5.73] },
    military:    { file: "military.glb",    F: 150, size: [53.09, 8.29, 37.03] },
    modtower:    { file: "modtower.glb",    F: 48,  size: [47.67, 27.02, 47.69] },
    crane:       { file: "crane.glb",       F: 57,  size: [4.77, 42.77, 57.24] },
    parking:     { file: "parking.glb",     F: 55,  size: [51.99, 10.94, 61.46] },
    nymetro:     { file: "nymetro.glb",     F: 9,   size: [4.72, 5.81, 8.57] },
    supermarket: { file: "supermarket.glb", F: 60,  size: [516.5, 191.02, 480.5] },
    garage:      { file: "garage.glb",      F: 9,   size: [7.53, 3.08, 9.07] },
    stairs:      { file: "stairs.glb",      F: 16,  size: [1612.28, 756.6, 1584.19] },
    heliport:    { file: "heliport.glb",    F: 70,  size: [3727.94, 235.26, 3727.94] },
    // real buildings (front door on the model's +z side)
    apt_a:       { file: "apt_a.glb",       F: 29.5, size: [1128, 1260, 1050] },
    apt_hirise:  { file: "apt_hirise.glb",  F: 38,  size: [5580, 16135.18, 5580] },
    apt_complex: { file: "apt_complex.glb", F: 49,  size: [42.25, 44.74, 49.3] },
    office_b2:   { file: "office_b2.glb",   F: 60,  size: [290.11, 339.82, 98.46] },
    office_atl:  { file: "office_atl.glb",  F: 50,  size: [60.83, 212, 96.85], hide: /Billboard/ },
    office_low:  { file: "office_low.glb",  F: 36,  size: [3200, 3531.45, 3016.15] },
    shop_brick:  { file: "shop_brick.glb",  F: 11,  size: [0.94, 0.78, 0.79] },
    gunshop2:    { file: "gunshop2.glb",    F: 11,  size: [6, 3.79, 8.19], hide: /^sign_gunStoresign|signBracket/ },
    house_m1:    { file: "house_m1.glb",    F: 30,  size: [25.72, 20.74, 35.11] },
    house_m2:    { file: "house_m2.glb",    F: 20,  size: [21.06, 8.6, 21.07] },
    house_m3:    { file: "house_m3.glb",    F: 9,   size: [0.26, 0.25, 0.28] }
  };
  W.footprint = function (name, rot) {
    const m = W.MODELS[name];
    const s = m.F / Math.max(m.size[0], m.size[2]);
    let hw = m.size[0] * s / 2, hd = m.size[2] * s / 2;
    if (rot % 2 === 1) { const t = hw; hw = hd; hd = t; }
    return { hw: hw, hd: hd, h: m.size[1] * s };
  };

  W.placements = [];
  W.towers = [];
  W.parks = [];
  W.lots = [];          // parking lots {x,z,w,d}
  W.lamps = [];
  W.trees = [];
  W.markers = [];

  const half = W.ROAD_W / 2;
  function place(name, x, z, rot, y) {
    const fp = W.footprint(name, rot);
    const p = { model: name, x: x, z: z, rot: rot, y: y === undefined ? 0.15 : y, hw: fp.hw, hd: fp.hd };
    W.placements.push(p);
    if (name === "house") { p.proc = true; return p; }    // houses are built with code (walk-in interior); walls added later
    p.col = { x: x, z: z, hw: fp.hw - 0.3, hd: fp.hd - 0.3, kind: "building", model: name };
    W.addCollider(p.col);
    return p;
  }

  // Block (a, b): a = column (x), b = row (z), 0..5. Centre blocks are 2 and 3.
  function block(a, b) {
    const x0 = lines[a] + half + 4, x1 = lines[a + 1] - half - 4;
    const z0 = lines[b] + half + 4, z1 = lines[b + 1] - half - 4;
    return { x0: x0, x1: x1, z0: z0, z1: z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 };
  }
  // put a building against one side of the block, facing the street
  function edge(name, B, side, along) {
    // side: 0 = south (front faces -z), 1 = east, 2 = north, 3 = west
    const rot = [2, 1, 0, 3][side];
    const fp = W.footprint(name, rot);
    let x, z;
    if (side === 0) { z = B.z0 + fp.hd + 2; x = B.cx + along * (B.w / 2 - fp.hw - 2); }
    if (side === 2) { z = B.z1 - fp.hd - 2; x = B.cx + along * (B.w / 2 - fp.hw - 2); }
    if (side === 1) { x = B.x1 - fp.hw - 2; z = B.cz + along * (B.d / 2 - fp.hd - 2); }
    if (side === 3) { x = B.x0 + fp.hw + 2; z = B.cz + along * (B.d / 2 - fp.hd - 2); }
    return place(name, x, z, rot);
  }
  function park(B) { W.parks.push({ x: B.cx, z: B.cz, w: B.w, d: B.d }); }
  function lot(x, z, w, d) { W.lots.push({ x: x, z: z, w: w, d: d }); }

  // ---------- City layout (3 x 3 big blocks, buildings spread out, concrete + parking everywhere) ----------
  const cy = function (x, z) { return W.cityH(x, z) + 0.15; };
  const placeC = function (name, x, z, rot) { return place(name, x, z, rot, cy(x, z)); };
  W.buy = [];   // businesses and plots for sale {id, x, z, name, price, kind}
  const sell = function (id, x, z, name, price) { W.markers.push({ id: id, x: x, z: z, y: cy(x, z) + 0.05, kind: "house", name: name, price: price }); };
  W.plots = [];
  // --- south row (flat) ---
  // car showroom (made with code: glass walls, interior, drive-in door on the east side)
  W.showroom = { x: -70, z: -300, w: 96, d: 64, h: 12, door: 14 };
  (function () {
    const S = W.showroom, t = 0.6;
    const x0 = S.x - S.w / 2, x1 = S.x + S.w / 2, z0 = S.z - S.d / 2, z1 = S.z + S.d / 2;
    W.addCollider({ x: S.x, z: z0, hw: S.w / 2, hd: t, kind: "building" });
    W.addCollider({ x: S.x, z: z1, hw: S.w / 2, hd: t, kind: "building" });
    W.addCollider({ x: x0, z: S.z, hw: t, hd: S.d / 2, kind: "building" });
    const seg = (S.d - S.door) / 4;
    W.addCollider({ x: x1, z: z0 + seg, hw: t, hd: seg, kind: "building" });
    W.addCollider({ x: x1, z: z1 - seg, hw: t, hd: seg, kind: "building" });
    W.showroomPods = [];
    for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) {
      const px = x0 + 18 + i * 24, pz = S.z + (k ? 17 : -17);
      W.showroomPods.push({ x: px, z: pz });
      W.addCollider({ x: px, z: pz, r: 4.2, kind: "building" });
    }
    W.addCollider({ x: x0 + 8, z: S.z, hw: 2, hd: 5, kind: "building" });   // reception desk
  })();
  // one-lane drive from the showroom door out to the boulevard (like a GTA dealership, set back from the main road)
  W.showroomDrive = { x: (W.showroom.x + W.showroom.w / 2 + 149) / 2, z: W.showroom.z, w: 149 - (W.showroom.x + W.showroom.w / 2), d: 16 };
  // gun shop next to the showroom
  W.gunshop = { x: 95, z: -215, w: 36, d: 24, h: 8 };
  (function () {
    const G = W.gunshop, t = 0.5, door = 5;
    const x0 = G.x - G.w / 2, x1 = G.x + G.w / 2, z0 = G.z - G.d / 2, z1 = G.z + G.d / 2;
    W.addCollider({ x: G.x, z: z0, hw: G.w / 2, hd: t, kind: "building" });
    W.addCollider({ x: x0, z: G.z, hw: t, hd: G.d / 2, kind: "building" });
    W.addCollider({ x: x1, z: G.z, hw: t, hd: G.d / 2, kind: "building" });
    const sw = (G.w - door) / 2;
    W.addCollider({ x: x0 + sw / 2, z: z1, hw: sw / 2, hd: t, kind: "building" });
    W.addCollider({ x: x1 - sw / 2, z: z1, hw: sw / 2, hd: t, kind: "building" });
    W.addCollider({ x: G.x, z: G.z - 5, hw: 10, hd: 1, kind: "building" });   // counter
    W.markers.push({ id: "gunshop", x: G.x, z: G.z, y: 0.2, kind: "gunshop", name: "WOLF ARMS - Gun Shop" });
  })();
  W.targets = [];
  for (let i = 0; i < 5; i++) W.targets.push({ x: W.gunshop.x - 24 + i * 12, z: W.gunshop.z - 40 });
  // shopping mall (made with code) with a big parking lot in front
  W.mall = { x: 315, z: -251, w: 190, d: 78, h: 14, front: 1 };     // front (entrance) faces +z, towards the road
  W.mall.G = W.terrainH(W.mall.x, W.mall.z);
  W.mall.col = W.addCollider({ x: W.mall.x, z: W.mall.z, hw: W.mall.w / 2, hd: W.mall.d / 2, kind: "building", bot: W.mall.G - 0.4, top: W.mall.G + W.mall.h - 0.3 });
  // --- middle row ---
  const bank = placeC("bank", 250, -150, 2);
  lot(250, -110, 70, 40);                                   // lots[0] = bank parking (mission)
  lot(-70, -215, 90, 36);                                   // showroom customer parking
  lot(310, -370, 170, 80);                                  // mall parking
  lot(95, -300, 70, 50);                                    // gun shop / showroom side parking
  const police = placeC("police", -380, -110, 2);
  lot(-380, -50, 80, 50);
  placeC("firestation", -240, -120, 2);
  placeC("hospital", 360, -10, 3);
  lot(240, -10, 60, 90);
  placeC("gym", -250, -30, 1);
  // --- north row (raised) ---
  placeC("hotel", -385, 330, 0);
  lot(-300, 330, 60, 110);
  const diner = placeC("diner", -230, 230, 2);
  lot(-230, 290, 50, 40);
  placeC("apartment", -110, 240, 2);
  placeC("apartment", -110, 390, 0);
  placeC("school", 60, 340, 0);
  lot(60, 230, 120, 40);
  placeC("mansion", 240, 400, 0); placeC("mansion", 320, 400, 0); placeC("mansion", 400, 400, 0);
  const cityHouse = placeC("house", 230, 250, 2); placeC("house", 290, 250, 2);
  // --- south-west: homes with driveways and empty plots for sale ---
  const homes = [];
  [[-210, -330, "Empty Plot 1", 3000], [400, 250, "Empty Plot 3 (VIP)", 9000]].forEach(function (pl, i) {
    W.plots.push({ x: pl[0], z: pl[1], w: 30, d: 30 });
    sell("plot" + i, pl[0], pl[1], pl[2], pl[3]);
  });
  // businesses for sale (buy them like houses)
  sell("biz_diner", diner.x, diner.z + diner.hd + 6, "Business: Wolf Diner", 15000);
  sell("biz_bank", bank.x - 25, bank.z + bank.hd + 6, "Business: City Bank", 40000);
  sell("biz_gym", -250 + 16, -30, "Business: Wolf Gym", 12000);
  // centre plaza: waterfall wall + walls along the raised terrace
  W.addCollider({ x: 0, z: W.PLAZA.wallZ, hw: W.PLAZA.wallX, hd: 1.2, kind: "building" });
  W.addCollider({ x: -W.PLAZA.wallX, z: 123, hw: 1.2, hd: 45, kind: "building" });
  W.addCollider({ x: W.PLAZA.wallX, z: 123, hw: 1.2, hd: 45, kind: "building" });
  W.addCollider({ x: W.PLAZA.cx, z: W.PLAZA.cz, r: W.PLAZA.R - 7, kind: "building" });   // fountain island
  // ---------- Market (south-west block): shops, temple, petrol pump ----------
  W.shops = []; W.temples = []; W.churches = []; W.graveyards = [];
  const SHOPN = ["WOLF MART", "CHAI POINT", "MOBILE ZONE", "CLOTHING STORE", "MEDICAL", "PIZZA HUB", "JEWELLERS", "SWEETS", "HARDWARE", "BAKERY", "SALON", "BOOK STORE"];
  const shopCols = ["#c0392b", "#2471a3", "#27ae60", "#d68910", "#8e44ad", "#16a085", "#b03a2e", "#ca6f1e"];
  let shopK = 0;
  function shopRow(x0, z, n, rot) {   // rot 0: front faces +z, 2: front faces -z
    for (let i = 0; i < n; i++) {
      const x = x0 + i * 20, w = 18, d = 14, h = 6 + (i % 3) * 2;
      W.shops.push({ x: x, z: z, w: w, d: d, h: h, rot: rot, y: W.terrainH(x, z), name: SHOPN[shopK % SHOPN.length], col: shopCols[shopK % shopCols.length] });
      W.addCollider({ x: x, z: z, hw: w / 2, hd: d / 2, kind: "building" });
      shopK++;
    }
  }
  shopRow(-420, -192, 10, 0);       // along the street, fronts face north
  shopRow(-420, -265, 6, 2);
  lot(-300, -235, 110, 28);
  W.temples.push({ x: -390, z: -360, rot: 0, y: 0.15 });
  W.addCollider({ x: -390, z: -360, hw: 13, hd: 13, kind: "building" });
  sell("biz_market", -380, -178, "Business: Wolf Mart", 18000);
  // ---------- City districts (like the Wolf City map) ----------
  // RESIDENTIAL AREA (north-west block): two lanes with family houses facing them, gardens between the rows
  W.reserved = [];
  W.resLanes = [];
  (function () {
    const x0 = -345, x1 = -178;
    [300, 400].forEach(function (z, li) {
      W.resLanes.push({ x0: x0 - 6, x1: x1, z: z });
      W.roads.push({ pts: catmull([[x0 - 6, z], [(x0 + x1) / 2, z], [x1 + 8, z]], 4), w: 8, kind: "rural", drive: true, lane: true });
      for (let k = 0; k < 7; k++) {
        const x = x0 + 10 + k * 23;
        [1, -1].forEach(function (sd) {
          const zz = z + sd * 17;
          if (li === 0 && sd < 0 && x > -255) return;            // the diner's corner
          const forSale = (k === 2 || k === 5) && sd > 0;
          const p = place(forSale ? "house" : "cottage", x, zz, sd > 0 ? 2 : 0, cy(x, zz));
          if (forSale) W.markers.push({ id: "res" + li + k, x: x, z: z + sd * 4.5, y: cy(x, z), kind: "house", name: "Family House " + (li * 7 + k + 1), price: 6000 + k * 500 });
        });
      }
    });
    W.reserved.push({ x0: x0 - 14, x1: x1 + 4, z0: 268, z1: 434 });
    W.districts = [];
  })();
  // APARTMENTS (west-centre block): tall apartment buildings with a shared car park
  [[-410, 85, 0], [-410, 25, 0], [-330, 130, 1]].forEach(function (a) { placeC("apartment", a[0], a[1], a[2]); });
  lot(-330, 60, 40, 30);
  // GOVERNMENT CENTRE around the plaza: Government HQ above the waterfall, City Hall, Police HQ, Courthouse, Treasury
  W.civic = [
    { id: "gov", name: "GOVERNMENT HQ", x: 0, z: 128, w: 96, d: 36, h: 16, face: 2, dome: true, col: "#f1ead6" },
    { id: "hall", name: "CITY HALL", x: -98, z: 22, w: 64, d: 34, h: 13, face: 1, dome: false, col: "#efe6d0" },
    { id: "police", name: "POLICE HQ", x: 98, z: 22, w: 64, d: 34, h: 13, face: 3, dome: false, col: "#d9e2ec", police: true },
    { id: "court", name: "HIGH COURT", x: 92, z: -112, w: 62, d: 40, h: 22, face: 3, dome: false, col: "#e7dcc6" },
    { id: "treasury", name: "TREASURY", x: -92, z: -112, w: 62, d: 40, h: 12, face: 1, dome: false, col: "#e9e4da" }
  ];
  W.civic.forEach(function (c) {
    c.y = cy(c.x, c.z);
    W.addCollider({ x: c.x, z: c.z, hw: c.w / 2, hd: c.d / 2, kind: "building" });
    W.reserved.push({ x0: c.x - c.w / 2 - 10, x1: c.x + c.w / 2 + 10, z0: c.z - c.d / 2 - 10, z1: c.z + c.d / 2 + 10 });
  });
  // office towers fill the business blocks (made with code, different heights and styles)
  (function () {
    const busy = function (x, z, hw, hd) {
      const m = 8;
      if (W.placements.some(function (p) { return Math.abs(p.x - x) < p.hw + hw + m && Math.abs(p.z - z) < p.hd + hd + m; })) return true;
      if (W.lots.some(function (l) { return Math.abs(l.x - x) < l.w / 2 + hw + 4 && Math.abs(l.z - z) < l.d / 2 + hd + 4; })) return true;
      if (W.plots.some(function (l) { return Math.abs(l.x - x) < l.w / 2 + hw + 6 && Math.abs(l.z - z) < l.d / 2 + hd + 6; })) return true;
      if ((W.reserved || []).some(function (r) { return x + hw > r.x0 && x - hw < r.x1 && z + hd > r.z0 && z - hd < r.z1; })) return true;
      if ([W.showroom, W.mall, W.gunshop, W.showroomDrive].some(function (S) { return Math.abs(S.x - x) < S.w / 2 + hw + 10 && Math.abs(S.z - z) < S.d / 2 + hd + 10; })) return true;
      if (W.towers.some(function (t) { return Math.abs(t.x - x) < t.w / 2 + hw + 10 && Math.abs(t.z - z) < t.d / 2 + hd + 10; })) return true;
      if (Math.abs(x) < W.PLAZA.wallX + 14 && z > -175 && z < 175) return true;          // centre plaza block
      if (Math.abs(x - W.BLVD.x) < W.BLVD.half + hw + 6) return true;                      // boulevard
      if (x < -170 && z < -170) return true;                                              // market block
      if (x > 170 && z > 300) return true;                                                // mansions
      return false;
    };
    // real 3D buildings first: towers and apartments inside the blocks, shops and houses along the streets
    W.gunshop2 = null;
    (W.reserved = W.reserved || []).push({ x0: W.showroom.x + W.showroom.w / 2, x1: W.showroom.x + W.showroom.w / 2 + 45, z0: W.showroom.z - 25, z1: W.showroom.z + 25 });   // keep the showroom driveway free (players start there)
    const REAL = [["office_atl", 2, 0], ["office_b2", 2, 0], ["office_low", 3, 0], ["apt_hirise", 2, 0], ["apt_complex", 2, 0], ["apt_a", 3, 0],
      ["shop_brick", 10, 1], ["gunshop2", 1, 1], ["house_m2", 3, 1], ["house_m1", 1, 1], ["house_m3", 4, 1]];
    REAL.forEach(function (R) {
      let made = 0;
      for (let tries = 0; tries < 400 && made < R[1]; tries++) {
        const B = block(Math.floor(rnd() * 3), Math.floor(rnd() * 3)), side = Math.floor(rnd() * 4), rot = [2, 1, 0, 3][side];
        const fp = W.footprint(R[0], rot), al = rnd() * 2 - 1;
        let x, z;
        if (R[2]) {              // on the edge of the block, door to the street
          if (side === 0) { z = B.z0 + fp.hd + 2; x = B.cx + al * (B.w / 2 - fp.hw - 2); }
          if (side === 2) { z = B.z1 - fp.hd - 2; x = B.cx + al * (B.w / 2 - fp.hw - 2); }
          if (side === 1) { x = B.x1 - fp.hw - 2; z = B.cz + al * (B.d / 2 - fp.hd - 2); }
          if (side === 3) { x = B.x0 + fp.hw + 2; z = B.cz + al * (B.d / 2 - fp.hd - 2); }
        } else { x = B.x0 + fp.hw + 6 + rnd() * Math.max(0, B.w - fp.hw * 2 - 12); z = B.z0 + fp.hd + 6 + rnd() * Math.max(0, B.d - fp.hd * 2 - 12); }
        if (busy(x, z, fp.hw, fp.hd)) continue;
        const p = place(R[0], x, z, rot, Math.min(W.cityH(x, z - fp.hd), W.cityH(x, z + fp.hd)) + 0.15);
        if (R[0] === "gunshop2") {
          const F = [[0, -1], [1, 0], [0, 1], [-1, 0]][side];
          W.gunshop2 = p;
          W.markers.push({ id: "gunshop2", x: x - F[0] * 0 + [0, 1, 0, -1][side] * (fp.hw + 3), z: z + [-1, 0, 1, 0][side] * (fp.hd + 3), y: p.y + 0.05, kind: "gunshop", name: "Corner Gun Store" });
        }
        made++;
      }
    });
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
      const B = block(a, b);
      let made = 0;
      for (let tries = 0; tries < 220 && made < 6; tries++) {
        const w = 24 + Math.floor(rnd() * 3) * 8, d = 24 + Math.floor(rnd() * 3) * 8;
        const x = B.x0 + w / 2 + 6 + rnd() * (B.w - w - 12), z = B.z0 + d / 2 + 6 + rnd() * (B.d - d - 12);
        if (busy(x, z, w / 2, d / 2)) continue;
        const north = z > 150, hgt = (north ? 40 : 24) + Math.floor(rnd() * 5) * (north ? 12 : 8);
        const y = Math.min(W.cityH(x, z - d / 2), W.cityH(x, z + d / 2));
        const tw0 = { x: x, z: z, w: w, d: d, h: hgt, y: y, style: Math.floor(rnd() * 4) };
        tw0.roofY = y + 0.15 + hgt + 2.4;                                   // top of the crown slab (walkable roof)
        tw0.rw = hgt > 60 ? w * 0.72 : w; tw0.rd = hgt > 60 ? d * 0.72 : d;
        W.towers.push(tw0);
        tw0.col = W.addCollider({ x: x, z: z, hw: w / 2 - 0.3, hd: d / 2 - 0.3, kind: "building" });
        made++;
      }
    }
  })();
  // street trees on the sidewalks (only where there is room)
  lines.forEach(function (v) {
    for (let t = -440; t <= 440; t += 26) {
      if (lines.some(function (l) { return Math.abs(l - t) < 16; })) continue;
      [[v + W.hxOf(v) + 3.2, t], [t, v - half - 3.2]].forEach(function (q) {
        const free = !W.placements.some(function (p) { return Math.abs(p.x - q[0]) < p.hw + 3 && Math.abs(p.z - q[1]) < p.hd + 3; }) &&
          !W.lots.some(function (l) { return Math.abs(l.x - q[0]) < l.w / 2 + 2 && Math.abs(l.z - q[1]) < l.d / 2 + 2; }) &&
          !W.towers.some(function (l) { return Math.abs(l.x - q[0]) < l.w / 2 + 2 && Math.abs(l.z - q[1]) < l.d / 2 + 2; }) &&
          Math.abs(q[0]) < 445 && Math.abs(q[1]) < 445 && Math.hypot(q[0] - W.PLAZA.cx, q[1] - W.PLAZA.cz) > 60;
        if (free && rnd() < 0.7) W.trees.push({ x: q[0], z: q[1], s: 0.7 + rnd() * 0.3, type: 0 });
      });
    }
  });
  // street lamps on both sides of every city street (breakable), every 34 m, arms over the road
  lines.forEach(function (v) {
    for (let t = -W.CITY_R - 80; t < W.CITY_R + 80; t += 34) {
      if (lines.some(function (l) { return Math.abs(l - t) < 16; })) continue;
      const sh = ((t / 34) | 0) % 2 ? 17 : 0;                                   // the two sides alternate
      W.lamps.push({ x: v + W.hxOf(v) + 1.2, z: t, ang: -Math.PI / 2 });
      W.lamps.push({ x: v - W.hxOf(v) - 1.2, z: t + sh, ang: Math.PI / 2 });
      W.lamps.push({ x: t, z: v - half - 1.2, ang: 0 });
      W.lamps.push({ x: t + sh, z: v + half + 1.2, ang: Math.PI });
    }
  });
  // overhead sign gantries over the city streets and the ring highway
  W.gantries = [];
  lines.forEach(function (v, li) {
    [-310, 0, 310].forEach(function (t, ti) {
      if (v !== W.BLVD.x) W.gantries.push({ x: v, z: t, along: "z", w: W.hxOf(v) * 2, n: li * 3 + ti });
      W.gantries.push({ x: t, z: v, along: "x", w: half * 2, n: li * 3 + ti + 1 });
    });
  });

  // ---------- Villa district ----------
  W.pools = [];
  [[380, 735, "Villa 1", 20000], [470, 735, "Villa 2", 22000], [560, 735, "Villa 3", 25000]].forEach(function (v, i) {
    const p = place("mansion", v[0], v[1], 0, W.VILLA.h + 0.05);
    W.pools.push({ x: v[0] + 26, z: v[1] - 4, w: 8, d: 16 });
    W.markers.push({ id: "villa" + i, x: v[0], z: v[1] - p.hd - 5, y: W.VILLA.h, kind: "house", name: v[2], price: v[3] });
  });
  for (let i = 0; i < 20; i++) W.trees.push({ x: 280 + rnd() * 320, z: 750 + rnd() * 25, s: 1 + rnd() * 0.4, type: 0 });
  // ---------- Wolf Hill Mansion layout (local coords from its centre: x east, z north) ----------
  (function () {
    const MS = W.MANSION, X = MS.x, Z = MS.z;
    const col = function (x, z, hw, hd, extra) { return W.addCollider(Object.assign({ x: X + x, z: Z + z, hw: hw, hd: hd, kind: "building" }, extra || {})); };
    // boundary wall with the gate in the east side
    col(0, -36, 40, 0.3); col(0, 36, 40, 0.3); col(-40, 0, 0.3, 36); col(40, -26, 0.3, 10); col(40, 14, 0.3, 22);
    MS.gate = { x: X + 40, z: Z - 12, w: 8 };                                   // sliding gate (opens by itself)
    MS.gateCol = col(40, -12, 0.3, 4);
    // garage under the house: walls, roll-up door on the south side
    MS.garage = { x: X - 6, z: Z + 12, w: 30, d: 18, h: 4.4, door: { x: X - 6, z: Z + 3, w: 7 } };
    col(-6, 21, 15, 0.3); col(-21, 12, 0.3, 9); col(9, 12, 0.3, 9); col(-15, 3, 6, 0.3); col(6, 3, 3, 0.3);
    MS.doorCol = col(-6, 3, 3.5, 0.3);
    MS.pool = { x: X - 22, z: Z - 18, w: 14, d: 7 };
    col(-22, -18, 7, 3.5, { kind: "pillar" });
    MS.palms = [[-34, -30], [-10, -30], [12, -30], [34, -30], [34, 28], [-34, 28], [-34, 0], [30, -2], [20, 30]];
    MS.driveway = true;
  })();
  W.roads.push({ pts: catmull([[300, 612], [285, 622], [262, 640], [252, 652], [244, 656]], 3), w: 9, kind: "rural", mansion: true });


  // ---------- Breakable props (cones, bins, barriers, benches) ----------
  W.props = [];
  function prop(type, x, z, rot) { W.props.push({ type: type, x: x, z: z, rot: rot || 0 }); }
  // bins and benches on the sidewalks
  lines.forEach(function (v) {
    for (let t = -W.CITY_R + 70; t < W.CITY_R; t += 120) {
      if (lines.some(function (l) { return Math.abs(l - t) < 16; })) continue;
      prop("bin", v - W.hxOf(v) - 1.5, t + 10);
      prop("bench", t + 30, v + half + 1.8, 0);
    }
  });
  // road works with cones and barriers
  // (no road works in the middle of the streets: traffic drove straight through them)
  // barriers along the quay and at the end of roads
  for (let x = 800; x <= 1160; x += 24) prop("barrier", x, W.DOCK.z1 + 4, 0);
  W.props.forEach(function (pr) { pr.r = { cone: 0.3, bin: 0.4, bench: 0.9, barrier: 1.1 }[pr.type]; pr.kind = "prop"; W.addCollider(pr); });

  // ---------- Speed bumps ----------
  W.bumps = [];
  [[-170, -300, 0], [183.5, -100, 0], [-300, -170, 1], [300, 170, 1], [156.5, 320, 0], [-450, 0, 0]].forEach(function (b) {
    W.bumps.push({ x: b[0], z: b[1], axis: b[2], len: W.ROAD_W });   // axis 0: bump across a north-south street
  });

  // ---------- Jobs: delivery depots, taxi stand, places for drop-offs, cab destinations ----------
  W.markers.push({ id: "depot1", x: 790, z: -700 + 14, y: 0.45, kind: "delivery", name: "Delivery Depot (Port)" });
  W.markers.push({ id: "depot2", x: W.mall.x + W.mall.w / 2 + 25, z: W.mall.z + W.mall.d / 2 + 6, y: 0.2, kind: "delivery", name: "Delivery Depot (Mall)" });
  W.markers.push({ id: "taxi", x: 170 + W.BLVD.half + 3, z: -100, y: 0.2, kind: "taxi", name: "Taxi Stand" });
  W.dropSpots = [];
  W.markers.forEach(function (m) { if (m.kind === "house") W.dropSpots.push({ x: m.x, z: m.z, name: m.name }); });
  [[1610, 300, "Airport Terminal"], [1090, 465, "Railway Station"], [1150, 60, "East Town"], [700, 172, "Petrol Pump"], [1160, 640, "Military Gate"], [150, 1150, "Hilltop Square"],
   [880, -700, "Port"], [W.showroom.x + W.showroom.w / 2 + 12, W.showroom.z, "Wolf Motors"], [W.mall.x, W.mall.z + W.mall.d / 2 + 8, "Wolf Mall"]].forEach(function (d) {
    W.dropSpots.push({ x: d[0], z: d[1], name: d[2] });
  });
  // taxi passengers wait on city street corners
  W.pickupSpots = [];
  lines.forEach(function (v, i) { if (i > 0 && i < lines.length - 1) [-225, -75, 75, 225].forEach(function (t) { W.pickupSpots.push({ x: v + W.hxOf(v) + 2, z: t }); }); });
  W.cabSpots = [
    { name: "Wolf Motors", x: W.showroom.x + W.showroom.w / 2 + 14, z: W.showroom.z + 12, price: 50 },
    { name: "Airport", x: 1600, z: 270, price: 250 },
    { name: "Railway Station", x: 1090, z: 430, price: 200 },
    { name: "East Town", x: 1150, z: 165, price: 180 },
    { name: "Port", x: 850, z: -690, price: 150 },
    { name: "Villa District", x: 450, z: 700, price: 200 },
    { name: "Hilltop", x: 150, z: 1140, price: 300 },
    { name: "Military Base", x: 1160, z: 610, price: 200 },
    { name: "Wolf Mall", x: W.mall.x, z: W.mall.z - W.mall.d / 2 - 20, price: 50 },
    { name: "Gun Shop", x: W.gunshop.x, z: W.gunshop.z + W.gunshop.d / 2 + 8, price: 50 }
  ];

  // ---------- Highway guard rails (outer edge of the ring, with gaps for roads) ----------
  W.rails = [];
  (function () {
    const ring = W.roads.find(function (r) { return r.highway; });
    const others = W.roads.filter(function (r) { return r.kind === "rural" && !r.highway; });
    const off = ring.w / 2 + 1.2;
    for (let i = 0; i < ring.pts.length - 1; i += 1) {
      const a = ring.pts[i], b = ring.pts[i + 1];
      let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      // outward normal (away from the city centre)
      let nx = dz, nz = -dx;
      if (nx * a[0] + nz * a[1] < 0) { nx = -nx; nz = -nz; }
      const x = a[0] + nx * off, z = a[1] + nz * off;
      const gap = others.some(function (r) { for (let k = 0; k < Math.min(30, r.pts.length); k++) if (Math.hypot(r.pts[k][0] - x, r.pts[k][1] - z) < 16) return true; return false; });
      if (gap) continue;
      W.rails.push({ x: x, z: z, x2: b[0] + nx * off, z2: b[1] + nz * off, h: ring.h[i] });
    }
    W.rails.forEach(function (r, i) { if (i % 2 === 0) W.addCollider({ x: r.x, z: r.z, r: 0.5, kind: "pillar" }); });
  })();

  // ---------- Flyover pillars and railings ----------
  W.flyPillars = [];
  W.elevList.forEach(function (E) {
    const others = W.roads.filter(function (r) { return W.elevList.indexOf(r) < 0; });
    function nearRoad(x, z, d) {
      return others.some(function (r) {
        if (r.kind === "city") { const a = r.pts[0], b = r.pts[1]; if (a[0] === b[0]) return Math.abs(x - a[0]) < d + r.w / 2 && z > Math.min(a[1], b[1]) - d && z < Math.max(a[1], b[1]) + d; return Math.abs(z - a[1]) < d + r.w / 2 && x > Math.min(a[0], b[0]) - d && x < Math.max(a[0], b[0]) + d; }
        for (let k = 0; k < r.pts.length; k += 2) if (Math.hypot(r.pts[k][0] - x, r.pts[k][1] - z) < d + r.w / 2) return true;
        return false;
      });
    }
    for (let i = 0; i < E.pts.length; i += 7) {
      const p = E.pts[i];
      if (E.h[i] - gridH(p[0], p[1]) < 4) continue;
      if (nearRoad(p[0], p[1], 3)) continue;
      W.flyPillars.push({ x: p[0], z: p[1], h: E.h[i], E: E });
      W.addCollider({ x: p[0], z: p[1], r: 1.2, kind: "pillar", top: E.h[i] - 1.6 });
    }
    for (let i = 0; i < E.pts.length - 1; i += 1) {
      if (E.h[i] - gridH(E.pts[i][0], E.pts[i][1]) < 1.5) continue;
      const a = E.pts[i], b = E.pts[i + 1];
      let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      [-1, 1].forEach(function (sd) { W.addCollider({ x: a[0] + dz * (E.w / 2 + 0.4) * sd, z: a[1] - dx * (E.w / 2 + 0.4) * sd, r: 0.45, kind: "pillar", bot: E.h[i] - 1.2 }); });
    }
  });

  // ---------- Car shop (inside the showroom) and garage ----------
  W.markers.push({ id: "carshop", x: W.showroom.x - 6, z: W.showroom.z, y: 0.2, kind: "carshop", name: "Wolf Motors - Car Shop" });
  W.markers.push({ id: "garage", x: W.showroom.x + W.showroom.w / 2 + 10, z: W.showroom.z + W.showroom.d / 2 + 8, y: 0.2, kind: "garage", name: "Garage & Wolf Customs" });

  // clothes shop inside the mall entrance, police station spot for "busted"
  W.markers.push({ id: "clothes", x: W.mall.x + 30, z: W.mall.z - W.mall.d / 2 - 6, y: 0.2, kind: "clothes", name: "WOLF STYLE - Clothing" });
  W.policeHQ = (function () { const p = W.placements.find(function (q) { return q.model === "police"; }); return p ? { x: p.x, z: p.z - p.hd - 10 } : { x: 0, z: 0 }; })();

  // ---------- Gas stations (beside the highways) ----------
  W.gas = [{ x: 700, z: 190, rot: 0 }, { x: -590, z: -60, rot: 1 }, { x: -300, z: -405, rot: 0 }, { x: 1250, z: 190, rot: 0 }, { x: 330, z: -1000, rot: 0 }, { x: -1060, z: 210, rot: 0 }];
  W.gas.forEach(function (g) {
    const L = function (lx, lz) { return g.rot ? [g.x + lz, g.z - lx] : [g.x + lx, g.z + lz]; };
    const shop = L(0, 16);
    W.addCollider({ x: shop[0], z: shop[1], hw: g.rot ? 6 : 8, hd: g.rot ? 8 : 6, kind: "building" });
    [[-7, 0], [7, 0], [15, -9], [-3.5, -4.6], [-3.5, 4.6], [3.5, -4.6], [3.5, 4.6], [-3.5, 0], [3.5, 0]].forEach(function (o, i) {
      const q = L(o[0], o[1]); W.addCollider({ x: q[0], z: q[1], r: i >= 7 ? 0.8 : 0.35, kind: "pillar" });
    });
  });

  // ---------- Repair & customs garages beside three gas stations (drive in through the open front) ----------
  W.repairShops = [[0, 27], [3, 27], [1, -27]].map(function (q) {
    const g = W.gas[q[0]], lx0 = q[1];
    const L = function (lx, lz) { return g.rot ? [g.x + lz, g.z - lx] : [g.x + lx, g.z + lz]; };
    const wall = function (lx, lz, hw, hd) { const c = L(lx, lz); W.addCollider({ x: c[0], z: c[1], hw: g.rot ? hd : hw, hd: g.rot ? hw : hd, kind: "building" }); };
    wall(lx0, 13, 7.4, 0.4); wall(lx0 - 7.2, 6, 0.4, 7.4); wall(lx0 + 7.2, 6, 0.4, 7.4);
    const c = L(lx0, 6), bay = L(lx0, 5);
    return { gx: g.x, gz: g.z, rot: g.rot, lx: lx0, x: c[0], z: c[1], bay: { x: bay[0], z: bay[1] } };
  });
  W.repairShops.forEach(function (R, i) { W.markers.push({ id: "repair" + i, x: R.bay.x, z: R.bay.z, y: W.terrainH(R.bay.x, R.bay.z) + 0.2, kind: "repair", name: "🔧 Repair & Customs" }); });

  // ---------- Traffic signals at the inner crossings ----------
  W.signals = [];
  lines.forEach(function (x) {
    lines.forEach(function (z) {
      if (Math.abs(x) >= W.CITY_R || Math.abs(z) >= W.CITY_R) return;
      W.signals.push({ x: x + W.hxOf(x) + 1.5, z: z - half - 1.5, dir: 0 });   // faces traffic going north
      W.signals.push({ x: x - W.hxOf(x) - 1.5, z: z + half + 1.5, dir: 1 });   // faces traffic going east/west
    });
  });
  W.signals.forEach(function (sg) { W.addCollider({ x: sg.x, z: sg.z, r: 0.3, kind: "pillar" }); });

  // ---------- Elevated train line (runs beside the highway, not through the centre) ----------
  W.RAIL_R = 505;
  W.RAIL_H = 19;
  W.rail = ringPts(W.RAIL_R, 50, 5);
  W.pillars = [];
  for (let i = 0; i < W.rail.length; i += 6) {
    const p = W.rail[i];
    // skip pillars that would stand on a street
    if (lines.some(function (l) { return Math.abs(p[0] - l) < 9 || Math.abs(p[1] - l) < 9; })) continue;
    W.pillars.push({ x: p[0], z: p[1] });
  }
  W.pillars.forEach(function (p) { W.addCollider({ x: p.x, z: p.z, r: 0.9, kind: "pillar" }); });
  W.station = { x: 75, z: W.RAIL_R, rot: 0, len: 90 };

  // ---------- Airport ----------
  // two runways, a long apron and a walk-in terminal (glass walls, doors on the kerb side, gates on the apron side)
  W.runway = { x: 1860, z: 50, w: 70, len: 2100 };
  W.runway2 = { x: 2012, z: 60, w: 54, len: 1800 };
  W.terminal = { x: 1530, z: -120, w: 70, d: 300, h: 22, name: "TERMINAL 1" };
  W.terminal2 = { x: 1530, z: 640, w: 70, d: 260, h: 20, name: "TERMINAL 2" };
  W.terminals = [W.terminal, W.terminal2];
  W.apron = { x: 1700, z: 50, w: 240, d: 2100 };
  W.terminals.forEach(function (T) {
    const x0 = T.x - T.w / 2, x1 = T.x + T.w / 2, z0 = T.z - T.d / 2, z1 = T.z + T.d / 2;
    // openings (z ranges) in the long walls: entrance doors on the west, gate doors on the east
    T.doorsW = [[T.z - 70, T.z - 58], [T.z - 6, T.z + 6], [T.z + 58, T.z + 70]];
    T.doorsE = [[T.z - 116, T.z - 108], [T.z - 4, T.z + 4], [T.z + 108, T.z + 116]];
    const wall = function (x, za, zb) { W.addCollider({ x: x, z: (za + zb) / 2, hw: 0.6, hd: (zb - za) / 2, kind: "building" }); };
    [[x0, T.doorsW], [x1, T.doorsE]].forEach(function (s2) {
      let z = z0; s2[1].forEach(function (d) { wall(s2[0], z, d[0]); z = d[1]; }); wall(s2[0], z, z1);
    });
    W.addCollider({ x: T.x, z: z0, hw: T.w / 2, hd: 0.6, kind: "building" });
    W.addCollider({ x: T.x, z: z1, hw: T.w / 2, hd: 0.6, kind: "building" });
  });
  W.hangars = [{ x: 1530, z: -360, w: 60, d: 45, h: 16 }, { x: 1530, z: -430, w: 60, d: 45, h: 16 }, { x: 1530, z: 900, w: 60, d: 45, h: 16 }, { x: 1530, z: 970, w: 60, d: 45, h: 16 }, { x: 1530, z: 1040, w: 60, d: 45, h: 16 }];
  W.hangars.forEach(function (h) { W.addCollider({ x: h.x, z: h.z, hw: h.w / 2, hd: h.d / 2, kind: "building" }); });
  // East Town: construction site (tower + crane), multi-storey car park, metro entrance by the expressway
  (function () {
    const gh = function (x, z) { return W.terrainH(x, z) + 0.05; };
    place("modtower", 1130, -300, 0, gh(1130, -300));
    W.placements.push({ model: "crane", x: 1166, z: -300, rot: 0, y: gh(1166, -300), hw: 2.4, hd: 28.6 });
    W.addCollider({ x: 1166, z: -286, r: 2.6, kind: "pillar" });
    place("nymetro", 660, 183, 0, gh(660, 183));
    place("supermarket", 910, -60, 1, gh(910, -60));
    place("parking", 1170, 75, 0, gh(1170, 75));
    W.markers.push({ id: "smart", x: 875, z: -60, y: gh(875, -60), kind: "house", name: "Business: Wolf Supermarket", price: 25000 });
    const clear = function (x, z, r) { W.trees = W.trees.filter(function (t) { return Math.hypot(t.x - x, t.z - z) > r; }); };
    clear(1130, -300, 40); clear(660, 183, 8); clear(910, -60, 45); clear(1170, 75, 42);
  })();

  // ---------- Port ----------
  place("factory2", 760, -650, 0, 0.4);
  place("factory2", 1080, -650, 0, 0.4);
  for (let i = 0; i < 5; i++) for (let k = 0; k < 3; k++) place("containers", 760 + i * 20, -800 - k * 32, k % 2, 0.4);
  // dock yard: container stacks (2-3 high) along the quay
  W.stacks = [];
  for (let i = 0; i < 8; i++) for (let k = 0; k < 2; k++) {
    const x = 900 + i * 26, z = -1040 + k * 40, hgt = 2 + ((i + k) % 2);
    W.stacks.push({ x: x, z: z, n: hgt, rot: 0 });
    W.addCollider({ x: x, z: z, hw: 3.8, hd: 6, kind: "building" });
  }
  for (let i = 0; i < 3; i++) place("factory1", 1020 + i * 70, -900, 1, 0.4);

  // ---------- Hilltop houses with green "buy" circles ----------
  const hh = W.HILLTOP;
  [
    { name: "mansion", dx: -60, dz: 40, rot: 2, price: 12000, title: "Hill Mansion" },
    { name: "house", dx: 20, dz: 70, rot: 2, price: 4000, title: "Hill House 1" },
    { name: "house", dx: 70, dz: 20, rot: 3, price: 4500, title: "Hill House 2" },
    { name: "house", dx: -10, dz: -60, rot: 0, price: 3500, title: "Hill House 3" }
  ].forEach(function (o, i) {
    const p = place(o.name, hh.x + o.dx, hh.z + o.dz, o.rot, hh.h + 0.05);
    const vx = -o.dx, vz = -o.dz, vl = Math.hypot(vx, vz) || 1;
    const off = Math.hypot(p.hw, p.hd) + 3;
    W.markers.push({ id: "hill" + i, x: p.x + vx / vl * off, z: p.z + vz / vl * off, y: hh.h, kind: "house", name: o.title, price: o.price });
  });
  // city house for sale (on the sidewalk in front of it)
  W.markers.push({ id: "city0", x: cityHouse.x, z: cityHouse.z - cityHouse.hd - 4, y: W.cityH(cityHouse.x, cityHouse.z - cityHouse.hd - 4) + 0.15, kind: "house", name: "City House", price: 2500 });


  // ---------- Towns outside the city (buildings spread over the map) ----------
  function roadClear(x, z, r) {
    for (let k = 0; k < W.roads.length; k++) {
      const rd = W.roads[k];
      if (rd.kind === "city") continue;
      for (let i = 0; i < rd.pts.length; i += 2) if (Math.hypot(rd.pts[i][0] - x, rd.pts[i][1] - z) < r + rd.w / 2 + 4) return false;
    }
    return true;
  }
  function placeFree(name, x, z, rot, y) {
    const fp = W.footprint(name, rot), r = Math.hypot(fp.hw, fp.hd);
    if (!roadClear(x, z, r)) return null;
    if (W.placements.some(function (p) { return Math.abs(p.x - x) < p.hw + fp.hw + 4 && Math.abs(p.z - z) < p.hd + fp.hd + 4; })) return null;
    const hit = function (q, w, d) { return Math.abs(q.x - x) < w / 2 + fp.hw + 5 && Math.abs(q.z - z) < d / 2 + fp.hd + 5; };
    if (W.shops.some(function (q) { return hit(q, q.w, q.d); }) || W.lots.some(function (q) { return hit(q, q.w, q.d); }) ||
        W.graveyards.some(function (q) { return hit(q, q.w, q.d); }) || W.churches.some(function (q) { return hit(q, 24, 46); }) ||
        W.temples.some(function (q) { return hit(q, 28, 28); }) || (W.STATION && rectDist(x, z, W.STATION) < Math.max(fp.hw, fp.hd) + 4)) return null;
    return place(name, x, z, rot, y);
  }
  // East Town landmarks
  (function () {
    const T = W.TOWNS[2], y = T.h;
    W.churches.push({ x: 1000, z: 300, rot: 2, y: y });
    W.addCollider({ x: 1000, z: 300, hw: 11, hd: 22, kind: "building" });
    W.graveyards.push({ x: 1060, z: 330, w: 60, d: 70, y: y });
    W.temples.push({ x: 1250, z: 330, rot: 2, y: y });
    W.addCollider({ x: 1250, z: 330, hw: 13, hd: 13, kind: "building" });
    shopRow(960, 110, 8, 2); shopRow(960, 190, 8, 0);
    lot(1110, 60, 80, 40);
    sell("biz_easttown", 1000, 98, "Business: East Town Market", 20000);
  })();
  // Beach Town shops
  (function () { shopRow(-30, -880, 4, 2); })();
  W.TOWNS.forEach(function (T, ti) {
    const list = [
      ["diner", "apartment", "firestation", "house", "house", "house", "gym", "house", "house", "bank"],
      ["house", "house", "house", "diner", "house", "house", "gym", "house", "mansion", "house"],
      ["house", "house", "apartment", "house", "diner", "house", "house", "gym", "house", "house", "house", "bank"]
    ][ti];
    let n = 0;
    for (let tries = 0; tries < 300 && n < list.length; tries++) {
      const name = list[n];
      const x = T.x0 + 20 + rnd() * (T.x1 - T.x0 - 40), z = T.z0 + 20 + rnd() * (T.z1 - T.z0 - 40);
      if (placeFree(name, x, z, Math.floor(rnd() * 4), T.h + 0.05)) n++;
    }
    for (let i = 0; i < 14; i++) W.trees.push({ x: T.x0 + rnd() * (T.x1 - T.x0), z: T.z0 + rnd() * (T.z1 - T.z0), s: 0.8 + rnd() * 0.5, type: 0 });
  });
  // single houses along the country roads
  for (let i = 0, made = 0; i < 400 && made < 14; i++) {
    const rd = W.roads[14 + Math.floor(rnd() * 10)];
    if (!rd || rd.kind === "city" || rd.elevated) continue;
    const k = Math.floor(rnd() * rd.pts.length), p = rd.pts[k], q = rd.pts[Math.min(rd.pts.length - 1, k + 1)];
    let dx = q[0] - p[0], dz = q[1] - p[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const side = rnd() < 0.5 ? 1 : -1, x = p[0] + dz * 22 * side, z = p[1] - dx * 22 * side;
    if (rectDist(x, z, W.CITY) < 60 || rectDist(x, z, W.AIRPORT) < 40 || rectDist(x, z, W.PORT) < 40) continue;
    const gh = gridH(x, z);
    if (gh < W.WATER + 2 || gh > 200 || W.riverDist(x, z) < 110) continue;
    const slope = Math.abs(gridH(x + 8, z) - gridH(x - 8, z)) + Math.abs(gridH(x, z + 8) - gridH(x, z - 8));
    if (slope > 3) continue;
    if (placeFree("house", x, z, Math.floor(rnd() * 4), gh - 0.2)) made++;
  }

  // ---------- Stunt park: ramps of many sizes ----------
  W.ramps = [];
  (function () {
    // ramps sit on the ground where they start (they used to float in the air at the stunt park height)
    const add = function (x, z, ang, len, w, h, curve) { W.ramps.push({ x: x, z: z, ang: ang, len: len, w: w, h: h, y: 0, curve: !!curve }); };
    // stunt park (inside its flat desert yard)
    add(-1300, -845, Math.PI / 2, 14, 8, 2.2);
    add(-1260, -900, Math.PI / 2, 18, 9, 3.4, true);
    add(-1240, -800, Math.PI / 2, 22, 10, 5, true);
    add(-1150, -805, -Math.PI / 2, 12, 7, 1.6);
    add(-1150, -885, -Math.PI / 2, 26, 12, 7, true);   // mega ramp
    add(-1200, -860, 0, 10, 6, 1.4);
    add(-1200, -840, Math.PI, 10, 6, 1.4);             // two ramps facing each other (gap jump)
    // airport apron and the beach road
    add(1760, 360, 0, 16, 9, 3.2, true); add(1700, 470, Math.PI, 20, 10, 4.5, true);
    add(560, -1000, Math.PI / 2, 14, 8, 2.6, true);
  })();
  W.ramps.forEach(function (R) { R.y = gridH(R.x, R.z) + 0.02; });

  // ---------- Marina (boat club) on the river, boats on the river and the lake ----------
  W.boats = [];
  (function () {
    const M = W.MARINA;
    W.piers = [];
    for (let i = 0; i < 4; i++) {
      const z = M.z0 + 20 + i * 38;
      // pier goes from the bank westwards over the water
      W.piers.push({ x: M.x0 - 20, z: z, len: 50, w: 4, ang: -Math.PI / 2 });
      W.boats.push({ x: M.x0 - 30, z: z + 7, ang: -Math.PI / 2 + 0.1, len: 9, kind: "speed" });
      W.boats.push({ x: M.x0 - 52, z: z - 7, ang: -Math.PI / 2 - 0.05, len: 11, kind: "yacht" });
    }
    // moving boats on the river and the lake
    for (let i = 0; i < 5; i++) W.boats.push({ path: "river", t: i / 5, len: 8 + (i % 2) * 3, kind: i % 2 ? "yacht" : "speed" });
    for (let i = 0; i < 3; i++) W.boats.push({ path: "lake", t: i / 3, len: 7, kind: "speed" });
  })();

  // ---------- Wolf Nagar: long panel apartment blocks with balconies, garages, kiosks, a playground ----------
  W.panels = []; W.garages = []; W.kiosks = [];
  (function () {
    const N = W.NAGAR, y = N.h;
    const free = function (x, z, hw, hd) { return roadClear(x, z, Math.max(hw, hd) * 0.2 + 4) && !W.roads.some(function (rd) { if (rd.kind === "city") return false; return rd.pts.some(function (p) { return Math.abs(p[0] - x) < hw + rd.w / 2 + 3 && Math.abs(p[1] - z) < hd + rd.w / 2 + 3; }); }) &&
      !W.panels.some(function (q) { return Math.abs(q.x - x) < q.w / 2 + hw + 14 && Math.abs(q.z - z) < q.d / 2 + hd + 14; }) &&
      !W.placements.some(function (q) { return Math.abs(q.x - x) < q.hw + hw + 6 && Math.abs(q.z - z) < q.hd + hd + 6; }); };
    const cols = ["#d9d2c1", "#c9d3d9", "#e2d6bf", "#cfc9bd", "#d6c3b0"];
    let n = 0;
    for (let row = 0; row < 2; row++) for (let i = 0; i < 9; i++) {
      const longX = (i + row) % 3 !== 2;
      const w = longX ? 64 + (i % 2) * 18 : 13, d = longX ? 13 : 56;
      const x = N.x0 + 50 + i * 80 + (row ? 30 : 0), z = row ? -790 : -680;
      if (x + w / 2 > N.x1 - 10) continue;
      if (!free(x, z, w / 2, d / 2)) continue;
      const floors = (i + row) % 2 ? 9 : 5;
      W.panels.push({ x: x, z: z, w: w, d: d, h: floors * 3, floors: floors, y: y, col: cols[n % cols.length] });
      W.addCollider({ x: x, z: z, hw: w / 2, hd: d / 2, kind: "building" });
      n++;
    }
    // rows of small garages and street kiosks
    [[-300, -715], [60, -715], [240, -757]].forEach(function (g) {
      if (!free(g[0], g[1], 30, 4)) return;
      W.garages.push({ x: g[0], z: g[1], n: 10, y: y });
      W.addCollider({ x: g[0], z: g[1], hw: 30, hd: 3.5, kind: "building" });
    });
    [[-185, -715, "GAZETA"], [-155, -757, "SHAWARMA"], [185, -715, "CHAI"], [155, -757, "MOBILE"]].forEach(function (k) {
      W.kiosks.push({ x: k[0], z: k[1], name: k[2], y: y });
      W.addCollider({ x: k[0], z: k[1], hw: 2, hd: 1.6, kind: "building" });
    });
    sell("biz_nagar", -170 + 12, -700, "Home: Wolf Nagar Flat", 6000);
  })();
  // ---------- Concrete pads under every building outside the city, parking next to businesses ----------
  W.pads = [];
  W.placements.forEach(function (p) {
    if (rectDist(p.x, p.z, { x0: -450, x1: 450, z0: -450, z1: 450 }) < 1) return;
    if (/military|containers|factory/.test(p.model) || rectDist(p.x, p.z, W.PORT) < 1) return;
    W.pads.push({ x: p.x, z: p.z, w: p.hw * 2 + 10, d: p.hd * 2 + 10 });
    if (/diner|gym|bank|firestation|apartment/.test(p.model)) {
      const lx = p.x + p.hw + 18;
      const ld = Math.max(20, p.hd * 2);
      const free = roadClear(lx, p.z, 14) && !W.placements.some(function (q) { return Math.abs(q.x - lx) < q.hw + 15 && Math.abs(q.z - p.z) < q.hd + ld / 2 + 2; });
      if (free) lot(lx, p.z, 26, ld);
    }
  });
  // ---------- One-lane driveways: from every building to the nearest street ----------
  W.drives = [];
  (function () {
    const L = W.cityLines, hw = W.ROAD_W / 2;
    const items = W.placements.filter(function (p) { return Math.abs(p.x) < 450 && Math.abs(p.z) < 450; })
      .map(function (p) { return { x: p.x, z: p.z, hw: p.hw, hd: p.hd }; })
      .concat(W.towers.map(function (t) { return { x: t.x, z: t.z, hw: t.w / 2, hd: t.d / 2 }; }))
      .concat(W.lots.filter(function (l) { return Math.abs(l.x) < 450 && Math.abs(l.z) < 450; }).map(function (l) { return { x: l.x, z: l.z, hw: l.w / 2, hd: l.d / 2, lot: true }; }));
    items.forEach(function (b) {
      // nearest street on each side
      let best = null;
      L.forEach(function (l) {
        const hv = W.hxOf(l);
        if (l > b.x) { const d = (l - hv) - (b.x + b.hw); if (d >= 0 && (!best || d < best.d)) best = { d: d, axis: "x", s: 1, l: l, h: hv }; }
        if (l < b.x) { const d = (b.x - b.hw) - (l + hv); if (d >= 0 && (!best || d < best.d)) best = { d: d, axis: "x", s: -1, l: l, h: hv }; }
        if (l > b.z) { const d = (l - hw) - (b.z + b.hd); if (d >= 0 && (!best || d < best.d)) best = { d: d, axis: "z", s: 1, l: l }; }
        if (l < b.z) { const d = (b.z - b.hd) - (l + hw); if (d >= 0 && (!best || d < best.d)) best = { d: d, axis: "z", s: -1, l: l }; }
      });
      if (!best || best.d < 1 || best.d > 140) return;
      if (best.axis === "x") { const x0 = b.s > 0 ? b.x + b.hw : best.l + best.h, x1 = b.s > 0 ? best.l - best.h : b.x - b.hw; W.drives.push({ x: (x0 + x1) / 2, z: b.z, w: x1 - x0, d: 6 }); }
      else { const z0 = b.s > 0 ? b.z + b.hd : best.l + hw, z1 = b.s > 0 ? best.l - hw : b.z - b.hd; W.drives.push({ x: b.x, z: (z0 + z1) / 2, w: 6, d: z1 - z0 }); }
    });
    // outside the city: pads link to the nearest road point
    W.pads.forEach(function (q) {
      let best = null;
      W.roads.forEach(function (rd) { if (rd.kind !== "rural" || rd.elevated || rd.track) return; for (let i = 0; i < rd.pts.length; i += 2) { const p = rd.pts[i], d = Math.hypot(p[0] - q.x, p[1] - q.z); if (!best || d < best.d) best = { d: d, p: p, w: rd.w }; } });
      if (!best || best.d > 90) return;
      const dx = best.p[0] - q.x, dz = best.p[1] - q.z, L2 = Math.hypot(dx, dz) || 1;
      const s0 = Math.min(q.w, q.d) / 2, s1 = L2 - best.w / 2;
      if (s1 - s0 < 2) return;
      W.drives.push({ path: [[q.x + dx / L2 * s0, q.z + dz / L2 * s0], [q.x + dx / L2 * s1, q.z + dz / L2 * s1]], w: 5 });
    });
  })();
  // ---------- Street lights along the highways and main roads ----------
  W.roads.forEach(function (rd) {
    if (rd.kind !== "rural" || rd.elevated || rd.dirt || rd.track || rd.w < 7 || rd.cityRoad || rd.drive || rd.estate || rd.lane || rd.mansion) return;
    let acc = 0, side = 1;
    for (let i = 1; i < rd.pts.length; i++) {
      acc += Math.hypot(rd.pts[i][0] - rd.pts[i - 1][0], rd.pts[i][1] - rd.pts[i - 1][1]);
      if (acc < 48) continue; acc = 0;
      const a = rd.pts[i - 1], b = rd.pts[i]; let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const off = rd.w / 2 + 2.2, x = b[0] + dz * off * side, z = b[1] - dx * off * side;
      if (W.canalDist(x, z) < 12 || W.riverDist(x, z) < 80) continue;
      W.lamps.push({ x: x, z: z, ang: Math.atan2(-dz * side, dx * side) });
      side = rd.highway || rd.lanes4 ? side : -side;
    }
  });
  // sign gantries on the ring highway every ~260 m
  (function () {
    const rd = W.roads.find(function (r) { return r.highway; }); if (!rd) return;
    let acc = 0, n = 0;
    for (let i = 1; i < rd.pts.length; i++) {
      acc += Math.hypot(rd.pts[i][0] - rd.pts[i - 1][0], rd.pts[i][1] - rd.pts[i - 1][1]);
      if (acc < 260) continue; acc = 0;
      const a = rd.pts[i - 1], b = rd.pts[i];
      if (W.riverDist(b[0], b[1]) < 60 || W.canalDist(b[0], b[1]) < 20) continue;
      W.gantries.push({ x: b[0], z: b[1], ang: Math.atan2(b[0] - a[0], b[1] - a[1]), w: rd.w + 2, y: rd.h ? rd.h[i] : undefined, n: 100 + n++ });
    }
  })();
  // ---------- Railway station building and platform ----------
  W.stationB = { x: 1100, z: 506, w: 96, d: 20, h: 14, y: W.STATION.h };
  W.addCollider({ x: W.stationB.x, z: W.stationB.z, hw: W.stationB.w / 2, hd: W.stationB.d / 2, kind: "building" });
  W.addCollider({ x: 1100, z: 489, hw: 70, hd: 3, kind: "building" });          // platform edge
  // ---------- Metro line 2: elevated over the x = 170 avenue, through the whole city ----------
  W.METRO_GROUND = true;
  W.metro = []; for (let z = -540; z <= 540; z += 5) W.metro.push([W.BLVD.x, z]);
  W.metroStations = [{ x: 170, z: -300 }, { x: 170, z: 300 }];
  W.metroPillars = [];
  // low barriers along the median (gaps at the crossings) and the two stations
  for (let z = -536; z <= 536; z += 3) {
    if (W.cityLines.some(function (l) { return Math.abs(z - l) < half + 3; })) continue;
    [-1, 1].forEach(function (sd) { W.addCollider({ x: W.BLVD.x + sd * (W.BLVD.med / 2 - 0.3), z: z, r: 0.35, kind: "pillar" }); });
  }
  // trees must not stand on pads or lots
  W.trees = W.trees.filter(function (t) {
    return !W.pads.some(function (q) { return Math.abs(t.x - q.x) < q.w / 2 + 2 && Math.abs(t.z - q.z) < q.d / 2 + 2; }) &&
      !W.lots.some(function (q) { return Math.abs(t.x - q.x) < q.w / 2 + 2 && Math.abs(t.z - q.z) < q.d / 2 + 2; });
  });

  // ---------- Trees in the countryside and mountains ----------
  for (let i = 0; i < 3500; i++) {
    const x = (rnd() - 0.5) * (W.SIZE - 60), z = (rnd() - 0.5) * (W.SIZE - 60);
    if (rectDist(x, z, W.CITY) < 40 || rectDist(x, z, W.PORT) < 40 || rectDist(x, z, W.AIRPORT) < 30) continue;
    if (Math.hypot(x - hh.x, z - hh.z) < hh.r + 10) continue;
    if (rectDist(x, z, W.ARMY) < 30) continue;
    if (rectDist(x, z, W.AIRBASE) < 40 || rectDist(x, z, W.FARM) < 10) continue;
    if (rectDist(x, z, W.STUNT) < 30 || (W.MOTEGI && rectDist(x, z, W.MOTEGI.rect) < 25) || W.riverDist(x, z) < 80) continue;
    if (W.TOWNS.some(function (T) { return rectDist(x, z, T) < 10; })) continue;
    if (W.pads.some(function (q) { return Math.abs(x - q.x) < q.w / 2 + 3 && Math.abs(z - q.z) < q.d / 2 + 3; })) continue;
    const h = gridH(x, z);
    if (h < W.WATER + 1.5 || h > 260) continue;
    // keep trees off the roads
    let onRoad = false;
    for (let r = 0; r < W.roads.length && !onRoad; r++) {
      const rd = W.roads[r];
      if (rd.kind === "city") continue;
      for (let k = 0; k < rd.pts.length; k += 3) {
        if (Math.abs(rd.pts[k][0] - x) < 14 && Math.abs(rd.pts[k][1] - z) < 14) { onRoad = true; break; }
      }
    }
    if (onRoad) continue;
    if (fbm(x * 0.01 + 50, z * 0.01, 2) < 0.42) continue; // forests in patches
    if (W.desertF(x, z) > 0.3 && rnd() > 0.05) continue;
    W.trees.push({ x: x, z: z, s: 0.7 + rnd() * 0.8, type: h > 70 ? 0 : (rnd() < 0.5 ? 0 : 1) });
  }
  // no tree may stand on any road (city streets, highways, rural roads, rails): checked against every road segment,
  // not just every third point (that left trees in the middle of some roads)
  (function () {
    const G = 40, segs = new Map();
    W.roads.forEach(function (rd) {
      const hw = (rd.w || 12) / 2 + 2.5;
      for (let k = 0; k + 1 < rd.pts.length; k++) {
        const a = rd.pts[k], b = rd.pts[k + 1], sg = [a[0], a[1], b[0], b[1], hw];
        const x0 = Math.floor((Math.min(a[0], b[0]) - hw) / G), x1 = Math.floor((Math.max(a[0], b[0]) + hw) / G);
        const z0 = Math.floor((Math.min(a[1], b[1]) - hw) / G), z1 = Math.floor((Math.max(a[1], b[1]) + hw) / G);
        for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) { const key = gx * 100003 + gz; if (!segs.has(key)) segs.set(key, []); segs.get(key).push(sg); }
      }
    });
    const before = W.trees.length;
    W.trees = W.trees.filter(function (t) {
      const L = segs.get(Math.floor(t.x / G) * 100003 + Math.floor(t.z / G)); if (!L) return true;
      const tr = 0.5 * (t.s || 1);
      for (let i = 0; i < L.length; i++) {
        const q = L[i], dx = q[2] - q[0], dz = q[3] - q[1], l2 = dx * dx + dz * dz;
        let u = l2 > 0 ? ((t.x - q[0]) * dx + (t.z - q[1]) * dz) / l2 : 0; u = u < 0 ? 0 : u > 1 ? 1 : u;
        const ex = q[0] + dx * u - t.x, ez = q[1] + dz * u - t.z;
        if (ex * ex + ez * ez < (q[4] + tr) * (q[4] + tr)) return false;
      }
      return true;
    });
    W.treesOffRoad = before - W.trees.length;
  })();
  W.trees.forEach(function (t) { W.addCollider({ x: t.x, z: t.z, r: 0.5 * t.s + 0.2, kind: "tree" }); });

  // ---------- Wolf Army Base layout (north-east valley, gate on the south side facing the city) ----------
  // west of the main avenue: HQ, barracks, vehicle park, stores; east: garages, helipads, hangars, air defence;
  // runway along the east fence. Walkways along the avenue, car parks inside and outside the gate.
  (function () {
    const A = W.ARMY, g = A.gateX, z0 = A.z0, z1 = A.z1, x0 = A.x0, x1 = A.x1;
    A.runway = { x: x1 - 42, z: (z0 + z1) / 2 + 20, w: 44, len: 520, alongZ: true };
    A.taxi = { x: x1 - 80, z: (z0 + z1) / 2 + 20, w: 18, len: 440, alongZ: true };
    A.hq = { x: x0 + 70, z: z0 + 60, w: 70, d: 40, h: 12, name: "ARMY HEADQUARTERS" };
    // real models from the Drive: barracks compound, vehicle workshops, warehouses (big and small)
    A.barracks = [];
    A.compound = { x: x0 + 70, z: z0 + 177, w: 80, d: 55, key: "milpack" };
    A.garages = []; A.garageM = [[g + 45, z0 + 50], [g + 95, z0 + 50], [g + 145, z0 + 50]];
    A.stores = [];
    A.warehouses = [{ x: x0 + 55, z: z0 + 420, key: "whBig", w: 52, d: 60 }, { x: x0 + 55, z: z0 + 495, key: "whBig", w: 52, d: 60 }, { x: g - 30, z: z0 + 415, key: "whSmall", w: 18, d: 24 }, { x: g - 30, z: z0 + 495, key: "whSmall", w: 18, d: 24 }];
    A.hangarsM = [[x1 - 150, z0 + 330], [x1 - 150, z0 + 440]];
    A.helipads = [[g + 40, z0 + 175], [g + 80, z0 + 175], [g + 120, z0 + 175], [g + 160, z0 + 175], [g + 160, z0 + 212]];
    A.extraHelis = [[g + 160, z0 + 175, "seahawk"], [g + 160, z0 + 212, "comanche"]];
    A.osprey = [g + 60, z0 + 207];
    A.command = [g + 70, z1 - 95];                     // the "small military base" model (fort, towers)
    A.tanksPark = []; for (let i = 0; i < 7; i++) A.tanksPark.push([x0 + 25 + (i % 4) * 22, z0 + 255 + Math.floor(i / 4) * 26]);
    A.vehPark = []; ["armytruck", "tiger", "tunguska", "bmp3", "jaguar", "type10", "radartruck", "md84"].forEach(function (k, i) { A.vehPark.push([x0 + 25 + (i % 4) * 20, z0 + 318 + Math.floor(i / 4) * 28, k]); });
    A.patriot = [[g + 30, z1 - 150], [g + 60, z1 - 150]];
    A.jets = [[x1 - 75, z0 + 120, 0], [x1 - 75, z0 + 200, 0]];
    A.fighters = [[x1 - 150, z0 + 325, "f16"], [x1 - 150, z0 + 435, "kf21"]];      // parked inside the hangars
    A.towers = [[x0 + 6, z0 + 6], [x1 - 6, z0 + 6], [x0 + 6, z1 - 6], [x1 - 6, z1 - 6], [x0 + 6, (z0 + z1) / 2], [x1 - 6, (z0 + z1) / 2], [g - 40, z0 + 6], [g + 40, z0 + 6], [(x0 + x1) / 2, z1 - 6]];
    A.guards = [[g - 9, z0 - 5, Math.PI], [g + 9, z0 - 5, Math.PI], [g - 9, z0 + 8, Math.PI], [A.hq.x, A.hq.z - 26, Math.PI], [g + 5, z0 + 260, 0], [x1 - 110, z0 + 200, -Math.PI / 2], [g - 20, z1 - 60, Math.PI]];
    A.lotIn = { x: g + 80, z: z0 + 99, w: 120, d: 24 };      // vehicle parking inside the gate
    A.parking = { x: g - 75, z: z0 - 30, w: 70, d: 34 };      // visitor car park outside the gate
    A.walks = [[g - 10.5, z0, g - 10.5, z1 - 40], [g + 10.5, z0, g + 10.5, z1 - 40]];
    W.lots.push({ x: A.lotIn.x, z: A.lotIn.z, w: A.lotIn.w, d: A.lotIn.d }, { x: A.parking.x, z: A.parking.z, w: A.parking.w, d: A.parking.d });
    const box = function (o) { W.addCollider({ x: o.x, z: o.z, hw: o.w / 2, hd: o.d / 2, kind: "building" }); };
    [A.hq, A.compound].concat(A.warehouses).forEach(box);
    A.garageM.forEach(function (q) { W.addCollider({ x: q[0], z: q[1], hw: 12, hd: 15, kind: "building" }); });
    W.addCollider({ x: A.command[0], z: A.command[1], hw: 33, hd: 33, kind: "building" });
    A.tanksPark.concat(A.vehPark).forEach(function (t) { W.addCollider({ x: t[0], z: t[1], hw: 2, hd: 5, kind: "building" }); });
    A.patriot.forEach(function (t) { W.addCollider({ x: t[0], z: t[1], hw: 2, hd: 5.5, kind: "building" }); });
    A.hangarsM.forEach(function (h) { W.addCollider({ x: h[0] - 22, z: h[1], hw: 3, hd: 38, kind: "building" }); W.addCollider({ x: h[0], z: h[1] - 37, hw: 24, hd: 1.5, kind: "building" }); W.addCollider({ x: h[0], z: h[1] + 37, hw: 24, hd: 1.5, kind: "building" }); });
    A.towers.forEach(function (t) { W.addCollider({ x: t[0], z: t[1], hw: 2.4, hd: 2.4, kind: "building" }); });
    // perimeter fence with the gate on the south side
    const g0 = g - 12, g1 = g + 12;
    W.addCollider({ x: (x0 + g0) / 2, z: z0, hw: (g0 - x0) / 2, hd: 0.4, kind: "building" });
    W.addCollider({ x: (g1 + x1) / 2, z: z0, hw: (x1 - g1) / 2, hd: 0.4, kind: "building" });
    W.addCollider({ x: (x0 + x1) / 2, z: z1, hw: (x1 - x0) / 2, hd: 0.4, kind: "building" });
    W.addCollider({ x: x0, z: (z0 + z1) / 2, hw: 0.4, hd: (z1 - z0) / 2, kind: "building" });
    W.addCollider({ x: x1, z: (z0 + z1) / 2, hw: 0.4, hd: (z1 - z0) / 2, kind: "building" });
    W.addCollider({ x: g + 16, z: z0 - 4, hw: 2, hd: 2, kind: "building" });       // guard booth
    W.trees = W.trees.filter(function (t) { return rectDist(t.x, t.z, A) > 14 && Math.hypot(t.x - A.parking.x, t.z - A.parking.z) > 40; });
    // street lights along the Army Highway, both sides
    const P = W.armyHwy;
    for (let i = 4; i < P.length - 4; i += 9) {
      const q = P[i], r = P[i + 1], dx = r[0] - q[0], dz = r[1] - q[1], l = Math.hypot(dx, dz) || 1;
      [-1, 1].forEach(function (sd) { W.lamps.push({ x: q[0] + dz / l * 13.5 * sd, z: q[1] - dx / l * 13.5 * sd, ang: Math.atan2(-dz * sd, dx * sd) }); });
    }
    W.trees = W.trees.filter(function (t) { return !P.some(function (q) { return Math.hypot(t.x - q[0], t.z - q[1]) < 18; }); });
  })();

  // ground height including sidewalks (car rides up on them)
  // raised flat floors a car can drive onto (fuel-station forecourts, the villa's lawn and garage floor...):
  // without them the wheels sank into the slab by its height. Each pad: x0,x1,z0,z1, top (absolute y).
  W.surfPads = W.surfPads || [];
  W.addSurfPad = function (x0, x1, z0, z1, top) { W.surfPads.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), top: top }); };
  function padH(x, z, h, yRef) {
    for (let q = 0; q < W.surfPads.length; q++) {
      const P = W.surfPads[q];
      if (x < P.x0 || x > P.x1 || z < P.z0 || z > P.z1) continue;
      if (P.top > h && P.top - h < 0.6 && (yRef === undefined || yRef < P.top + 2.5)) h = P.top;
    }
    return h;
  }
  W.groundH = function (x, z, yRef) {
    let h = gridH(x, z);
    if (W.surfPads.length) h = padH(x, z, h, yRef);
    if (W.slopes) for (let q = 0; q < W.slopes.length; q++) {
      const S = W.slopes[q];
      if (S.off) continue;
      if (x < S.bx0 || x > S.bx1 || z < S.bz0 || z > S.bz1) continue;
      const rx = x - S.x, rz = z - S.z, t = (rx * S.dx + rz * S.dz) / S.len, l = Math.abs(-rx * S.dz + rz * S.dx);
      if (t < 0 || t > 1 || l > S.hw) continue;
      const hh = S.h0 + (S.h1 - S.h0) * t;
      if (yRef === undefined || Math.abs(yRef - hh) < 3.2) return hh;
    }
    if (W.floorsets && yRef !== undefined) for (let q = 0; q < W.floorsets.length; q++) {
      const FS = W.floorsets[q];
      if (FS.off) continue;
      if (x < FS.x0 || x > FS.x1 || z < FS.z0 || z > FS.z1) continue;
      for (let k = 0; k < FS.lv.length; k++) { const L = FS.lv[k]; if (x > L.x0 && x < L.x1 && z > L.z0 && z < L.z1 && yRef > L.y - 0.8) return L.y; }
    }
    if (W.basements) for (let b = 0; b < W.basements.length; b++) {
      const B = W.basements[b];
      if (x > B.x0 && x < B.x1 && z > B.z0 && z < B.z1) {
        // estates: the box reaches 14 m past the plot walls; out there it is ordinary ground (on the slope by the railway the
        // car was put down to the parking level, under the grass)
        if (B.estate) { const E = B.estate, m = E.A + 0.5; if (Math.abs(x - E.x) > m || Math.abs(z - E.z) > m) return Math.max(h, B.top + 0.02); }   // the paved/lawn apron round the walls is laid at deck height (the car sank into it); never the parking level out here
        // mall: the box is wider than the dug pit; on the ground that was not dug, a car put down without a height is on the surface
        else if (yRef === undefined && h > B.y0 + 1) continue;
        if (yRef !== undefined && yRef > B.y0 + 3.6) return Math.max(B.top, h);   // never below the visible ground
        return B.y0;
      }
    }
    if (x < -1090 && W.MOTEGI) { const mh = W.motegiH(x, z, yRef); if (mh !== null) h = mh; }
    if (yRef !== undefined) {
      for (let e = 0; e < W.elevList.length; e++) {
        const E = W.elevList[e], bb = E.bb;
        if (x < bb.x0 || x > bb.x1 || z < bb.z0 || z > bb.z1) continue;
        const hw = E.w / 2 + 0.3, lim = E.w / 2 + 6;
        let bestD = 1e9, bestH = 0;
        for (let i = 0; i < E.pts.length - 1; i += 1) {
          const p = E.pts[i];
          if (Math.abs(p[0] - x) > lim || Math.abs(p[1] - z) > lim) continue;
          const q = E.pts[i + 1], sx = q[0] - p[0], sz = q[1] - p[1], L2 = sx * sx + sz * sz || 1;
          const t = ((x - p[0]) * sx + (z - p[1]) * sz) / L2;
          if (t < 0 || t > 1) continue;
          const d = Math.abs((x - p[0]) * sz - (z - p[1]) * sx) / Math.sqrt(L2);
          const hh = E.h[i] + (E.h[i + 1] - E.h[i]) * t;
          if (d < hw && d < bestD && Math.abs(yRef - hh) < 3.2) { bestD = d; bestH = hh; }
        }
        if (bestD < 1e9) return Math.max(h, bestH + 0.12);
      }
    }
    for (let r = 0; r < W.ramps.length; r++) {
      const R = W.ramps[r];
      const dx = x - R.x, dz = z - R.z;
      if (Math.abs(dx) > R.len + R.w || Math.abs(dz) > R.len + R.w) continue;
      const along = dx * Math.sin(R.ang) + dz * Math.cos(R.ang), across = dx * Math.cos(R.ang) - dz * Math.sin(R.ang);
      if (along >= 0 && along <= R.len && Math.abs(across) <= R.w / 2) {
        const t = along / R.len;
        return Math.max(h, R.y + R.h * (R.curve ? t * t * 0.6 + t * 0.4 : t));
      }
    }
    for (let b = 0; b < W.bumps.length; b++) {
      const bp = W.bumps[b];
      const along = bp.axis === 0 ? z - bp.z : x - bp.x, across = bp.axis === 0 ? x - bp.x : z - bp.z;
      if (Math.abs(along) < 0.9 && Math.abs(across) < bp.len / 2) return h + 0.13 * Math.cos(along / 0.9 * Math.PI / 2);
    }
    {
      for (let b = 0; b < W.bridges.length; b++) {
        const br = W.bridges[b];
        if (!br.bb) { let a0 = 1e9, a1 = -1e9, c0 = 1e9, c1 = -1e9; br.pts.forEach(function (p) { a0 = Math.min(a0, p[0]); a1 = Math.max(a1, p[0]); c0 = Math.min(c0, p[1]); c1 = Math.max(c1, p[1]); }); br.bb = [a0 - br.w, a1 + br.w, c0 - br.w, c1 + br.w]; }
        if (x < br.bb[0] || x > br.bb[1] || z < br.bb[2] || z > br.bb[3]) continue;
        for (let i = 0; i < br.pts.length; i++) {
          const p = br.pts[i];
          if (Math.abs(p[0] - x) < br.w && Math.abs(p[1] - z) < br.w && Math.hypot(p[0] - x, p[1] - z) < br.w / 2 + 0.5) {
            // the deck is drawn 10-12 cm above the height line and smooth between points: use the road surface there
            // (the nearest point's own height made the car sit low and step up and down along the bridge)
            const rs = W.roadSurf ? W.roadSurf(x, z, yRef === undefined ? br.h[i] : yRef) : null;
            return Math.max(h, rs !== null && Math.abs(rs - br.h[i]) < 1.5 ? rs : br.h[i] + 0.1);
          }
        }
      }
    }
    // country roads: the road surface is drawn 12 cm above the road's own height line, flat across its width, but the car
    // used the terrain under it (lower, and uneven between grid points): wheels sank into the road and the car dipped
    // when going from one road onto another. On a road the car now stands on the drawn surface.
    if (W.roadSurf) { const rh = W.roadSurf(x, z, yRef); if (rh !== null) h = Math.max(h, rh); }   // only a road within 3.2 m of the car's height (never one passing above)
    if (Math.abs(x) < W.CITY_R && Math.abs(z) < W.CITY_R) {
      // inside the city grid: blocks (sidewalks) are raised 15 cm
      let onRoad = lines.some(function (l) { return Math.abs(x - l) < W.hxOf(l) || Math.abs(z - l) < half; });
      if (onRoad && Math.abs(x - W.BLVD.x) < W.BLVD.med / 2 && !lines.some(function (l) { return Math.abs(z - l) < half; })) onRoad = false;   // metro median
      if (!onRoad) { const P = W.PLAZA, dp = Math.hypot(x - P.cx, z - P.cz); onRoad = Math.abs(dp - P.R) < 6.5 || (Math.abs(z - P.cz) < 6.5 && Math.abs(x) < 170) || (Math.abs(x - P.cx) < 6.5 && z < P.cz && z > -170); }
      if (!onRoad) h = Math.max(h, W.cityH(x, z) + 0.15);
      else h = Math.max(h, W.cityH(x, z) + 0.04);
    }
    // the city streets are drawn past the city blocks out to the ring (545 m), lifted to the city level; out there the
    // car used the lower ground under them and sank up to 1.2 m into the street (by the Airport Expressway junctions)
    else if (Math.abs(x) <= W.RING + 1 && Math.abs(z) <= W.RING + 1 && (yRef === undefined || yRef > W.cityH(x, z) - 2.5)) {
      if (lines.some(function (l) { return (Math.abs(x - l) < W.hxOf(l) && Math.abs(z) <= W.RING) || (Math.abs(z - l) < half && Math.abs(x) <= W.RING); })) h = Math.max(h, W.cityH(x, z) + 0.04);
    }
    return h;
  };
  // the stone court at home is 12 cm above the plot: stand on it, not in it
  (function () { const g0 = W.groundH; W.groundH = function (x, z, yRef) { const h = g0(x, z, yRef), M = W.MANSION; if (M && Math.abs(x - M.x) < 39 && z > M.z - 34 && z < M.z - 4 && (yRef === undefined || yRef < h + 3)) return h + 0.12; return h; }; })();

  // ---------- Walk-in houses: pick the side that faces the nearest road, style, and wall colliders with a door ----------
  W.houses = [];
  W.placements.forEach(function (p, i) {
    if (!p.proc) return;
    let best = 1e9, dir = 0;
    const test = function (x, z) { const d = Math.hypot(x - p.x, z - p.z); if (d < best) { best = d; dir = Math.abs(x - p.x) > Math.abs(z - p.z) ? (x > p.x ? 1 : 3) : (z > p.z ? 0 : 2); } };
    if (Math.abs(p.x) < 470 && Math.abs(p.z) < 470) W.cityLines.forEach(function (l) { test(l, p.z); test(p.x, l); });
    W.roads.forEach(function (rd) { if (rd.kind === "rail" || rd.elevated) return; for (let k = 0; k < rd.pts.length; k += 2) test(rd.pts[k][0], rd.pts[k][1]); });
    const w = (dir % 2 ? p.hd : p.hw) * 2 - 2, d = (dir % 2 ? p.hw : p.hd) * 2 - 2;     // width along the front, depth
    const H = { x: p.x, z: p.z, y: p.y, w: Math.min(w, 16), d: Math.min(d, 14), dir: dir, style: (i * 7 + Math.floor(Math.abs(p.x))) % 3 };
    W.houses.push(H);
    // local (lx along the front, lz towards the front) -> world
    const L = function (lx, lz) { return [[p.x + lx, p.z + lz], [p.x + lz, p.z - lx], [p.x - lx, p.z - lz], [p.x - lz, p.z + lx]][dir]; };
    const wall = function (lx, lz, hwL, hdL) { const q = L(lx, lz); W.addCollider({ x: q[0], z: q[1], hw: dir % 2 ? hdL : hwL, hd: dir % 2 ? hwL : hdL, kind: "building" }); };
    const hw = H.w / 2, hd = H.d / 2, door = 0.9;
    wall(0, -hd, hw, 0.15);                                   // back
    wall(-hw, 0, 0.15, hd); wall(hw, 0, 0.15, hd);            // sides
    wall(-(hw + door) / 2, hd, (hw - door) / 2, 0.15);       // front, left of the door
    wall((hw + door) / 2, hd, (hw - door) / 2, 0.15);        // front, right of the door
  });
  // markers in the city follow the city levels
  W.markers.forEach(function (m) { if (Math.abs(m.x) < 560 && Math.abs(m.z) < 560) m.y = Math.max(m.y, W.cityH(m.x, m.z) + 0.2); });
  W.lots.forEach(function (l) { l.y = W.groundH(l.x, l.z) + 0.02; });
  // ---------- Showroom drive, Central Bank with parking under it, bus stops, ring metro, traffic police ----------
  (function () {
    const S = W.showroom, D = W.showroomDrive;
    W.roads.push({ pts: catmull([[S.x + S.w / 2 + 1, S.z], [D.x, S.z], [149, S.z]], 4), w: 8, kind: "rural", drive: true });
  })();
  // Wolf Central Bank (East Town): the bank stands on a raised deck; the cash-van garage is under the deck.
  (function () {
    const B = W.bankHQ = { x: 960, z: 335, w: 76, d: 52, H: 7.2 };
    B.y0 = W.terrainH(B.x, B.z) + 0.05; B.top = B.y0 + B.H;
    B.x0 = B.x - B.w / 2; B.x1 = B.x + B.w / 2; B.z0 = B.z - B.d / 2; B.z1 = B.z + B.d / 2;
    B.door = { z: B.z, w: 12 };                      // garage door on the west side
    W.basements = [B];
    const top = B.top + 0.5;
    // walls (only low down: the deck above has no walls), gap for the garage door
    const wall = function (x, z, hw, hd) { W.addCollider({ x: x, z: z, hw: hw, hd: hd, kind: "building", top: top }); };
    wall(B.x, B.z0, B.w / 2, 0.5); wall(B.x, B.z1, B.w / 2, 0.5); wall(B.x1, B.z, 0.5, B.d / 2);
    const d0 = B.door.z - B.door.w / 2, d1 = B.door.z + B.door.w / 2;
    wall(B.x0, (B.z0 + d0) / 2, 0.5, (d0 - B.z0) / 2); wall(B.x0, (d1 + B.z1) / 2, 0.5, (B.z1 - d1) / 2);
    // edge railing on the deck (only above it)
    [[B.x, B.z0, B.w / 2, 0.3], [B.x, B.z1, B.w / 2, 0.3], [B.x0, B.z, 0.3, B.d / 2], [B.x1, B.z, 0.3, B.d / 2]].forEach(function (c) { W.addCollider({ x: c[0], z: c[1], hw: c[2], hd: c[3], kind: "building", bot: B.top - 0.5 }); });
    // pillars in the garage
    B.pillars = []; for (let i = 1; i < 4; i++) for (let k = 1; k < 3; k++) { const px = B.x0 + i * B.w / 4, pz = B.z0 + k * B.d / 3; if (Math.abs(pz - B.door.z) < 3 && i === 1) continue; B.pillars.push([px, pz]); W.addCollider({ x: px, z: pz, r: 0.6, kind: "pillar", top: top }); }
    // cash vans and the money pallets
    B.vans = [[B.x0 + 30, B.z0 + 10, 0], [B.x0 + 46, B.z0 + 10, 0]];
    B.vans.forEach(function (v) { W.addCollider({ x: v[0], z: v[1], hw: 1.5, hd: 3.3, kind: "building", top: top }); });
    B.pallets = [[B.x0 + 30, B.z0 + 18], [B.x0 + 34, B.z0 + 18], [B.x0 + 46, B.z0 + 18]];
    B.pallets.forEach(function (p) { W.addCollider({ x: p[0], z: p[1], hw: 0.7, hd: 0.7, kind: "prop", top: top }); });
    // bank building on the deck, stairs up on the south side, drive from the road to the garage door
    place("bank", B.x + 6, B.z + 4, 0, B.top);
    W.ramps.push({ x: B.x - 10, z: B.z0 - 20, ang: 0, len: 20, w: 10, h: B.H, y: B.y0 });
    B.stairs = { x: B.x - 10, z: B.z0 - 10 };
    W.placements.push({ model: "stairs", x: B.x - 10, z: B.z0 - 10, rot: 0, y: B.y0, hw: 5, hd: 10 });
    W.roads.push({ pts: catmull([[B.x0 - 1, B.door.z], [B.x0 - 25, B.door.z], [B.x0 - 52, B.door.z]], 4), w: 8, kind: "rural", drive: true });
    W.markers.push({ id: "bankhq", x: B.x0 + 20, z: B.z0 + 26, y: B.y0, kind: "house", name: "Business: Wolf Central Bank", price: 40000 });
    W.trees = W.trees.filter(function (t) { return !(t.x > B.x0 - 60 && t.x < B.x1 + 8 && t.z > B.z0 - 30 && t.z < B.z1 + 8); });
  })();
  // bus stops: on the right-hand side of the inner streets, half way along each block
  W.busStops = [];
  (function () {
    const L = W.cityLines, side = W.ROAD_W / 2 + 2.2;
    [[0, -170], [1, -170], [1, 170], [0, 450], [0, -450], [1, 450], [1, -450]].forEach(function (q) {
      const axis = q[0], line = q[1];
      [-310, 310, -40].forEach(function (along) {
        [1, -1].forEach(function (dir) {
          if (axis === 0 && Math.abs(along) < 175 && Math.abs(line) < 175) return;
          const lane = axis === 0 ? 4 * dir : -4 * dir;          // same right-hand lane rule as the traffic
          const off = axis === 0 ? side * dir : -side * dir;
          const x = axis === 0 ? line + off : along + dir * 4, z = axis === 0 ? along + dir * 4 : line + off;
          if (Math.abs(x) > W.CITY_R + 5 || Math.abs(z) > W.CITY_R + 5) return;
          W.busStops.push({ axis: axis, line: line, dir: dir, along: along, x: x, z: z, lane: lane });
        });
      });
    });
  })();
  // ring metro: a ground-level loop just outside the highway ring, stations all around the city
  (function () {
    const R = W.RING + 32;
    W.metroRing = ringPts(R, 70, 4);
    W.metroRing.push(W.metroRing[0]);
    const names = ["HARBOUR", "PORT LINK", "EAST PARK", "LAKE VIEW", "VILLA HILLS", "MOUNTAIN ROAD", "RIVERSIDE", "OLD TOWN"];
    const n = W.metroRing.length - 1, cand = [];
    for (let k = 0; k < 8; k++) cand.push(Math.round(n * (k + 0.5) / 8));
    // keep stations away from road crossings
    const nearRoad = function (p) { return W.roads.some(function (r) { if (r.kind === "rail" || r.highway || r.ringMetro) return false; return r.pts.some(function (q) { return Math.hypot(q[0] - p[0], q[1] - p[1]) < 45; }); }); };
    W.ringStations = [];
    cand.forEach(function (i, k) {
      let j = i, tries = 0;
      while (nearRoad(W.metroRing[j]) && tries < 30) { j = (j + 3) % n; tries++; }
      const p = W.metroRing[j], q = W.metroRing[(j + 1) % n];
      W.ringStations.push({ x: p[0], z: p[1], i: j, ang: Math.atan2(q[0] - p[0], q[1] - p[1]), name: names[k] });
    });
    W.roads.push({ pts: W.metroRing, w: 6, kind: "rail", ringMetro: true });
  })();
  // traffic police at the busy crossings
  W.copPosts = [];
  [[-170, -170], [170, -170], [-170, 170], [170, 170], [-450, -170], [450, 170], [-170, 450], [170, -450]].forEach(function (c, i) {
    W.copPosts.push({ x: c[0] + 11, z: c[1] + 11, h: Math.PI * 1.25 });
  });

  // ---------- Toll plazas on the airport expressway, the army highway and the dockyard expressway (both directions, booms open by themselves) ----------
  (function () {
    W.tolls = [];
    const near = function (tx, tz) {
      let b = null, bd = 1e9;
      W.roads.forEach(function (r, ri) { if (!r.pts || r.kind === "rail" || r.elevated || r.w < 10) return; r.pts.forEach(function (p, pi) { const d = Math.hypot(p[0] - tx, p[1] - tz); if (d < bd) { bd = d; b = { r: r, pi: pi }; } }); });
      return b;
    };
    [[1300, 140, "AIRPORT"], [1300, 160, "AIRPORT"], [1030, 580, "ARMY BASE"], [850, -610, "DOCKYARD"]].forEach(function (t) {
      const b = near(t[0], t[1]); if (!b) return;
      const pts = b.r.pts, p = pts[b.pi], a = pts[Math.max(0, b.pi - 2)], c = pts[Math.min(pts.length - 1, b.pi + 2)];
      const h = Math.atan2(c[0] - a[0], c[1] - a[1]), T = { x: p[0], z: p[1], h: h, w: b.r.w, y: W.groundH(p[0], p[1]), name: t[2] };
      W.tolls.push(T);
      const fx = Math.sin(h), fz = Math.cos(h);
      for (let k = -2; k <= 2; k++) W.addCollider({ x: p[0] + fx * k * 1.5, z: p[1] + fz * k * 1.5, r: 1.1, kind: "pillar" });       // booth island in the middle
      [-1, 1].forEach(function (sd) { const ox = fz * sd * (b.r.w / 2 + 1.2), oz = -fx * sd * (b.r.w / 2 + 1.2); W.addCollider({ x: p[0] + ox, z: p[1] + oz, r: 0.6, kind: "pillar" }); });   // canopy columns
    });
  })();
  // ---------- Wolf Mall parking: underground garage (ramp down near the casino) and a roof car park (ramps up on the west side) ----------
  (function () {
    const M = W.mall, G = M.G, x0 = M.x - M.w / 2, x1 = M.x + M.w / 2, z0 = M.z - M.d / 2, z1 = M.z + M.d / 2;   // 220..410, -290..-212
    const y0 = G - 5.2, Gr = G + M.h, Gm = G + 7;
    const P = M.park = { G: G, y0: y0, roof: Gr, mid: Gm, R: { x0: x0 - 6, x1: x1 + 6, z0: z0 - 19, z1: z1 }, lane: { x0: x0 + 2, x1: x0 + 80, z0: z0 - 11, z1: z0 - 3, ramp1: x0 + 50 },
      west: { xa: x0 - 14, xb: x0 - 6, xc: x0 + 2 - 4, zTop: z1 + 2, zBot: z0, land0: z0 - 12 }, bays: [], roofBays: [] };
    const R = P.R, Ln = P.lane;
    // clear the ground: trees and lots in the way
    const inR = function (x, z, m) { return x > R.x0 - 18 - m && x < R.x1 + m && z > R.z0 - m && z < R.z1 + 8 + m; };
    W.trees = W.trees.filter(function (t) { return !inR(t.x, t.z, 2); });
    W.lots = W.lots.filter(function (l) { return !inR(l.x, l.z, 0); });
    // dig the pit (only cells well inside, so the ground stays level at the edges)
    for (let j = 0; j < W.NP; j++) for (let i = 0; i < W.NP; i++) {
      const x = -W.HALF + i * W.CELL, z = -W.HALF + j * W.CELL;
      if (x > R.x0 + W.CELL && x < R.x1 - W.CELL && z > R.z0 + W.CELL && z < R.z1 - W.CELL) W.H[j * W.NP + i] = y0 - 1.5;
    }
    W.basements.push({ x0: R.x0, x1: R.x1, z0: R.z0, z1: R.z1, y0: y0, top: G, mall: true });
    W.slopes = W.slopes || []; W.floorsets = W.floorsets || [];
    const slope = function (xa, za, xb, zb, h0, h1, hw) {
      const len = Math.hypot(xb - xa, zb - za);
      W.slopes.push({ x: xa, z: za, dx: (xb - xa) / len, dz: (zb - za) / len, len: len, hw: hw, h0: h0, h1: h1, bx0: Math.min(xa, xb) - hw, bx1: Math.max(xa, xb) + hw, bz0: Math.min(za, zb) - hw, bz1: Math.max(za, zb) + hw });
    };
    const zl = (Ln.z0 + Ln.z1) / 2;
    slope(Ln.x0, zl, Ln.ramp1, zl, G, y0, 4);                                     // down into the garage, heading east
    // roof ramps on the west side: up along x = xa..xb heading -z, U-turn landing, up again heading +z
    const Wd = P.west, xA = (Wd.xa + Wd.xb) / 2, xB = Wd.xb + 4;
    slope(xA, Wd.zTop, xA, Wd.zBot, G, Gm, 4);
    slope(xB, Wd.zBot, xB, z1 - 2, Gm, Gr, 4);
    W.floorsets.push({ x0: Wd.xa, x1: Wd.xb + 8, z0: Wd.land0, z1: Wd.zBot + 2, lv: [{ y: Gm, x0: Wd.xa, x1: Wd.xb + 8, z0: Wd.land0, z1: Wd.zBot + 2 }] });
    W.floorsets.push({ x0: Wd.xb, x1: x1, z0: z0, z1: z1, lv: [{ y: Gr, x0: x0, x1: x1, z0: z0, z1: z1 }, { y: Gr, x0: Wd.xb, x1: x0, z0: z1 - 12, z1: z1 }] });
    // walls and rails (colliders with a height band)
    const box = function (xa, za, xb, zb, bot, top) { W.addCollider({ x: (xa + xb) / 2, z: (za + zb) / 2, hw: Math.max(0.2, Math.abs(xb - xa) / 2), hd: Math.max(0.2, Math.abs(zb - za) / 2), kind: "building", bot: bot, top: top }); };
    const bL = y0 - 1, bT = G - 0.5;
    box(x0, z1, x1, z1, bL, bT); box(x0, z0, x0, z1, bL, bT); box(x1, z0, x1, z1, bL, bT);           // garage walls under the mall
    box(x0, z0, Ln.ramp1 + 2, z0, bL, bT); box(Ln.ramp1 + 30, z0, x1, z0, bL, bT);                 // south wall, opening behind the ramp
    box(Ln.x0, Ln.z0, Ln.ramp1 + 30, Ln.z0, bL, G + 1.1); box(Ln.x0 + 4, Ln.z1, Ln.ramp1, Ln.z1, bL, G + 1.1); box(Ln.ramp1 + 30, Ln.z0, Ln.ramp1 + 30, Ln.z1, bL, G + 1.1);
    for (let x = x0 + 14; x < x1 - 6; x += 18) for (let z = z0 + 12; z < z1 - 6; z += 16) W.addCollider({ x: x, z: z, r: 0.5, kind: "pillar", bot: bL, top: bT });
    // ramp rails: a band that follows each ramp
    const hA = function (z) { return G + (Gm - G) * (Wd.zTop - z) / (Wd.zTop - Wd.zBot); }, hB = function (z) { return Gm + (Gr - Gm) * (z - Wd.zBot) / (z1 - 2 - Wd.zBot); };
    for (let z = Wd.zBot; z < Wd.zTop; z += 4) {
      const a = hA(z + 2), b = hB(z + 2);
      box(Wd.xa, z, Wd.xa, z + 4, a - 0.6, a + 1.2);
      if (z > Wd.zBot + 6) box(Wd.xb, z, Wd.xb, z + 4, Math.min(a, b) - 0.6, Math.max(a, b) + 1.2);
      if (z < z1 - 14) box(Wd.xb + 8, z, Wd.xb + 8, z + 4, b - 0.6, b + 1.2);
    }
    box(Wd.xa, Wd.land0, Wd.xb + 8, Wd.land0, Gm - 0.6, Gm + 1.2); box(Wd.xa, Wd.land0, Wd.xa, Wd.zBot, Gm - 0.6, Gm + 1.2); box(Wd.xb + 8, Wd.land0, Wd.xb + 8, Wd.zBot, Gm - 0.6, Gm + 1.2);
    box(x0, z0, x1, z0, Gr - 0.5, Gr + 1.3); box(x1, z0, x1, z1, Gr - 0.5, Gr + 1.3); box(x0, z1, x1, z1, Gr - 0.5, Gr + 1.3); box(x0, z0, x0, z1 - 12, Gr - 0.5, Gr + 1.3);
    // parking bays: garage rows and roof rows (x, y, z, heading)
    for (let x = x0 + 8; x < x1 - 8; x += 3.2) {
      [z1 - 4, z0 + 4 + 30].forEach(function (z, r) { if (r === 1 && x > Ln.ramp1 - 4 && x < Ln.ramp1 + 34) return; P.bays.push([x, y0, z, r ? Math.PI : 0]); });
      [z1 - 5, z0 + 5, M.z + 8, M.z - 8].forEach(function (z, r) { P.roofBays.push([x, Gr, z, r % 2 ? Math.PI : 0]); });
    }
  })();
  // ---------- Wolf Casino (east of the boulevard, south block): big casino hall you walk into, hotel tower, drop-off loop ----------
  (function () {
    const C = W.CASINO = { x0: 195, x1: 442, z0: -442, z1: -305, bx0: 268, bx1: 432, bz0: -428, bz1: -318, H: 15 };
    const inside = function (x, z, m) { return x > C.x0 - m && x < C.x1 + m && z > C.z0 - m && z < C.z1 + m; };
    // clear what stood here before: towers, the parking lot, trees
    W.towers = W.towers.filter(function (t) { if (inside(t.x, t.z, Math.max(t.w, t.d) / 2)) { if (t.col) { t.col.hw = 0.01; t.col.hd = 0.01; t.col.kind = "gone"; } return false; } return true; });
    W.lots = W.lots.filter(function (l) { return !inside(l.x, l.z, 0); });
    W.trees = W.trees.filter(function (t) { return !inside(t.x, t.z, 2); });
    C.y = W.cityH((C.bx0 + C.bx1) / 2, (C.bz0 + C.bz1) / 2) + 0.15;
    const Y = C.y, FY = Y + 0.3;                              // hall floor
    C.floorY = FY; C.ceil = FY + 8;
    const wcol = function (x, z, hw, hd, extra) { return W.addCollider(Object.assign({ x: x, z: z, hw: hw, hd: hd, kind: "building" }, extra || {})); };
    // outer walls, entrance on the west side (towards the boulevard): two doors with a bollard in each
    C.doors = [[-381, 3.2], [-365, 3.2]];
    const zc = (C.bz0 + C.bz1) / 2;
    wcol(C.bx0, (C.bz0 + -382.6) / 2, 0.4, (-382.6 - C.bz0) / 2); wcol(C.bx0, -373, 0.4, 4.4); wcol(C.bx0, (-363.4 + C.bz1) / 2, 0.4, (C.bz1 - -363.4) / 2);
    C.doors.forEach(function (d) { wcol(C.bx0, d[0], 0.25, 0.25, { kind: "pillar" }); });
    wcol(C.bx1, zc, 0.4, (C.bz1 - C.bz0) / 2); wcol((C.bx0 + C.bx1) / 2, C.bz0, (C.bx1 - C.bx0) / 2, 0.4); wcol((C.bx0 + C.bx1) / 2, C.bz1, (C.bx1 - C.bx0) / 2, 0.4);
    W.floorsets = W.floorsets || [];
    W.floorsets.push({ x0: C.bx0, x1: C.bx1, z0: C.bz0, z1: C.bz1, lv: [{ y: FY, x0: C.bx0, x1: C.bx1, z0: C.bz0, z1: C.bz1 }] });
    // inside: gold columns, slot machine rows, tables, bar, cashier, VIP room (glass)
    C.cols = []; for (let x = 290; x <= 410; x += 24) [-405, -341].forEach(function (z) { C.cols.push([x, z]); wcol(x, z, 0.7, 0.7, { kind: "pillar" }); });
    C.slots = [];
    for (let x = 284; x <= 392; x += 2.2) { C.slots.push([x, C.bz0 + 1.2, 0]); C.slots.push([x, C.bz1 - 1.2, Math.PI]); }
    [[300, -373], [324, -373]].forEach(function (q) { for (let k = 0; k < 6; k++) { C.slots.push([q[0] - 5.5 + k * 2.2, q[1] - 1.1, Math.PI]); C.slots.push([q[0] - 5.5 + k * 2.2, q[1] + 1.1, 0]); } wcol(q[0], q[1], 7, 2, { kind: "pillar" }); });
    wcol(338, C.bz0 + 1.2, 54, 0.8, { kind: "pillar" }); wcol(338, C.bz1 - 1.2, 54, 0.8, { kind: "pillar" });
    C.roulette = [[350, -395], [372, -395], [350, -351], [372, -351]];
    C.blackjack = [[300, -415], [324, -415], [300, -331], [324, -331]];
    C.roulette.concat(C.blackjack).forEach(function (q) { wcol(q[0], q[1], 2.4, 1.3, { kind: "pillar", top: FY + 1.2 }); });
    C.bar = { x: 398, z: -373, w: 6, d: 22 };
    wcol(C.bar.x, C.bar.z, C.bar.w / 2, C.bar.d / 2, { kind: "pillar", top: FY + 1.2 });
    C.cashier = { x: 426, z: -340, w: 8, d: 16 };
    wcol(C.cashier.x - 3.6, C.cashier.z, 0.3, C.cashier.d / 2, { kind: "pillar" });
    C.vip = { x0: 410, x1: C.bx1, z0: C.bz0, z1: -398 };
    wcol(C.vip.x0, (C.vip.z0 + -402) / 2, 0.1, (-402 - C.vip.z0) / 2); wcol((C.vip.x0 + C.vip.x1) / 2 + 1, C.vip.z1, (C.vip.x1 - C.vip.x0) / 2 - 1, 0.1);
    // drop-off loop from the boulevard to the doors, parking on both sides
    W.roads.push({ pts: catmull([[192, -410], [222, -404], [246, -392], [252, -373], [246, -354], [222, -342], [192, -336]], 3), w: 8, kind: "rural", drive: true, casino: true });
    lot(222, -428, 50, 22); lot(222, -318, 50, 20);
    C.fountain = { x: 222, z: -373, r: 9 };
    W.addCollider({ x: C.fountain.x, z: C.fountain.z, r: C.fountain.r, kind: "building" });
    C.palms = [[200, -400], [200, -346], [262, -400], [262, -346], [236, -412], [236, -334], [205, -373]];
  })();

  // ---------- Wolf Marina on the south coast: pier with yachts, speedboats and jet skis you can buy and drive ----------
  (function () {
    const M = W.MARINA2 = { x: 460, z0: -1148, z1: -1240, deck: W.WATER + 1.25 };
    W.floorsets = W.floorsets || [];
    const lv = [];
    const rect = function (x0, x1, z0, z1) { lv.push({ y: M.deck, x0: x0, x1: x1, z0: z0, z1: z1 }); };
    rect(M.x - 2.5, M.x + 2.5, M.z1, M.z0 + 6);                       // main pier, out to sea
    M.fingers = [-1175, -1195, -1215, -1232];
    M.fingers.forEach(function (z) { rect(M.x - 36, M.x + 36, z - 1.5, z + 1.5); });
    W.floorsets.push({ x0: M.x - 40, x1: M.x + 40, z0: M.z1 - 2, z1: M.z0 + 8, lv: lv });
    M.lv = lv;
    // boats at their berths (bow out to sea), heading pi = towards -z
    M.berths = [
      { key: "yacht", x: M.x - 22, z: -1256, h: Math.PI }, { key: "yacht", x: M.x + 22, z: -1256, h: Math.PI },
      { key: "speedboat", x: M.x - 12, z: -1185, h: Math.PI }, { key: "speedboat", x: M.x + 12, z: -1185, h: Math.PI }, { key: "speedboat", x: M.x - 12, z: -1205, h: Math.PI },
      { key: "jetski", x: M.x + 8, z: -1205, h: Math.PI }, { key: "jetski", x: M.x + 12, z: -1205, h: Math.PI }, { key: "jetski", x: M.x + 16, z: -1205, h: Math.PI },
      { key: "submarine", x: M.x, z: -1262, h: Math.PI }
    ];
    // a moored super yacht you can walk aboard: passerelle from the pier, decks, saloon, sky lounge and sun deck joined by stairs.
    // Model coordinates (x across, z towards the bow, y above the waterline); the boat lies with its bow to -z, so world = (X - x, Z - z).
    M.berths.forEach(function (B) {
      if (B.key !== "yacht") return;
      const X = B.x, Z = B.z, WY = W.WATER, Yd = { main: WY + 2.85, up: WY + 5.78, sky: WY + 8.33 };
      const D = B.deck = { floorsets: [], slopes: [], cols: [], cams: [], Y: Yd };
      const R = function (y, x0, x1, z0, z1) { return { y: y, x0: X - x1, x1: X - x0, z0: Z - z1, z1: Z - z0 }; };
      const lv = [R(Yd.sky, -3.3, 3.3, -10.5, -1), R(Yd.sky, -2.4, 2.4, -1, 2.6),
        R(Yd.up, -3.8, 3.8, -15, 2), R(Yd.up, -2.8, 2.8, 2, 6),
        R(Yd.main, -3.75, 3.75, -19, 12), R(Yd.main, -2.6, 2.6, 12, 17.5)];
      D.floorsets.push({ x0: X - 4.2, x1: X + 4.2, z0: Z - 18, z1: Z + 19.5, lv: lv });
      const slope = function (lx, lz0, lz1, y0, y1, hw) {     // a stair along the boat
        const x = X - lx, za = Z - lz0, zb = Z - lz1, len = Math.abs(zb - za), dz = Math.sign(zb - za);
        D.slopes.push({ x: x, z: za, dx: 0, dz: dz, len: len, hw: hw, h0: y0, h1: y1, bx0: x - hw, bx1: x + hw, bz0: Math.min(za, zb), bz1: Math.max(za, zb) });
      };
      slope(0, -21.6, -17.2, M.deck, Yd.main, 0.7);           // passerelle from the pier finger
      slope(-1.9, 7.0, 2.2, Yd.main, Yd.up, 0.5);             // saloon stair up to the sky lounge
      slope(1.0, 3.2, -1.2, Yd.up, Yd.sky, 0.45);             // lounge stair up to the sun deck
      const wall = function (x0, z0, x1, z1, bot, top) {      // a thin wall between two model points, in short boxes
        const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.8));
        for (let i = 0; i < n; i++) {
          const ax = x0 + (x1 - x0) * (i + 0.5) / n, az = z0 + (z1 - z0) * (i + 0.5) / n;
          D.cols.push(W.addCollider({ x: X - ax, z: Z - az, hw: Math.max(0.12, Math.abs(x1 - x0) / n / 2), hd: Math.max(0.12, Math.abs(z1 - z0) / n / 2), kind: "yacht", bot: bot, top: top }));
        }
      };
      const mb = Yd.main - 0.4, mt = Yd.main + 2.5, ub = Yd.up - 0.4, ut = Yd.up + 2.2, sb = Yd.sky - 0.4, stp = Yd.sky + 1.4;
      [-1, 1].forEach(function (sd) {
        wall(sd * 3.95, -19, sd * 3.95, 12, mb, mt); wall(sd * 3.95, 12, sd * 0.6, 18.6, mb, mt);      // guard rails along the hull
        wall(sd * 0.8, -19, sd * 3.95, -19, mb, mt);                                                  // stern, gap for the passerelle
        wall(sd * 3.35, -12, sd * 3.35, 4, mb, mt); wall(sd * 3.35, 4, sd * 1.3, 10.8, mb, mt);         // saloon walls
        wall(sd * 0.9, -12, sd * 3.35, -12, mb, mt);                                                  // saloon back wall with the door
        wall(sd * 3.85, -15, sd * 3.85, 2, ub, ut); wall(sd * 3.85, 2, sd * 2.8, 7.2, ub, ut); wall(sd * 0.0001 + sd * 0.9, -15, sd * 3.85, -15, ub, ut);
        wall(sd * 3.0, -8.5, sd * 3.0, 0, ub, ut); wall(sd * 3.0, 0, sd * 1.1, 5.4, ub, ut); wall(sd * 0.9, -8.5, sd * 3.0, -8.5, ub, ut);
        wall(sd * 3.4, -10.5, sd * 3.4, -1, sb, stp); wall(sd * 3.4, -1, sd * 2.4, 2.8, sb, stp); wall(0, -10.5, sd * 3.4, -10.5, sb, stp);
      });
      wall(-0.9, -15, 0.9, -15, ub, ut);                                                              // upper deck aft balustrade
      // interiors where the camera stays under the ceiling
      D.cams.push({ x0: X - 3.2, x1: X + 3.2, z0: Z - 10.2, z1: Z + 11.8, y0: Yd.main, y1: Yd.up - 0.25 });
      D.cams.push({ x0: X - 2.9, x1: X + 2.9, z0: Z - 5.2, z1: Z + 8.3, y0: Yd.up, y1: Yd.sky - 0.25 });
      D.floorsets.forEach(function (f) { W.floorsets.push(f); }); W.slopes = W.slopes || []; D.slopes.forEach(function (q) { W.slopes.push(q); });
    });
    // road to the marina car park
    let best = null, bd = 1e9;
    W.roads.forEach(function (r) { if (r.kind === "rail" || r.estate || r.drive) return; r.pts.forEach(function (q) { const d = Math.hypot(q[0] - M.x, q[1] - (M.z0 + 25)); if (d < bd) { bd = d; best = q; } }); });
    if (best && bd < 400) W.roads.push({ pts: catmull([[best[0], best[1]], [(best[0] + M.x) / 2, (best[1] + M.z0 + 20) / 2], [M.x, M.z0 + 22]], 4), w: 8, kind: "rural", drive: true, marina: true });
    lot(M.x, M.z0 + 12, 46, 16);
    // big ships sail a long loop out at sea; a yacht and speedboats cruise nearer the coast
    W.seaRoutes = [
      { kind: "cargoship", cx: 550, cz: -1880, rx: 950, rz: 110, speed: 7, t: 0.22 }, { kind: "cargoship", cx: 550, cz: -1880, rx: 950, rz: 110, speed: 7, t: 0.72 },
      { kind: "yacht", cx: 760, cz: -1420, rx: 260, rz: 90, speed: 6, t: 0.2 }, { kind: "speedboat", cx: 300, cz: -1330, rx: 180, rz: 60, speed: 15, t: 0.6 }, { kind: "jetski", cx: 620, cz: -1300, rx: 90, rz: 45, speed: 12, t: 0.1 }
    ];
  })();

  // ---------- Estates layout (local a = across, b = depth; the gate is on the b = -A side, facing the nearest road) ----------
  W.slopes = W.slopes || [];
  W.ESTATES.forEach(function (E) {
    const A = E.A, P = E.P, F = P - E.dig;
    // nearest road decides which way the house faces
    let best = null, bd = 1e9;
    W.roads.forEach(function (r) { if (r.kind === "rail" || r.mansion || r.estate) return; r.pts.forEach(function (p) { const d = Math.hypot(p[0] - E.x, p[1] - E.z); if (d < bd) { bd = d; best = p; } }); });
    const vx = best[0] - E.x, vz = best[1] - E.z;
    E.r = Math.abs(vx) > Math.abs(vz) ? (vx > 0 ? 1 : 3) : (vz > 0 ? 2 : 0);
    const th = E.r * Math.PI / 2, c = Math.round(Math.cos(th)), sn = Math.round(Math.sin(th));
    E.c = c; E.s = sn;
    const L = E.L = function (a, b) { return [E.x + a * c - b * sn, E.z + a * sn + b * c]; };
    const col = function (a, b, ha, hb, extra) { const p = L(a, b); const o = Object.assign({ x: p[0], z: p[1], hw: E.r % 2 ? hb : ha, hd: E.r % 2 ? ha : hb, kind: "building" }, extra || {}); return W.addCollider(o); };
    // the plot: deck on top (P), parking level under it (F)
    if (!E.noDig) W.basements.push({ x0: E.x - A - 14, x1: E.x + A + 14, z0: E.z - A - 14, z1: E.z + A + 14, y0: F, top: P, estate: E });
    // walls round the plot, gate gap in the front
    E.gate = { a: 20, b: -A, w: 8 };
    col(-10, -A, 26, 0.35); col(30, -A, 6, 0.35); col(0, A, A, 0.35); col(-A, 0, 0.35, A); col(A, 0, 0.35, A);
    E.gateCol = col(20, -A, 4, 0.35);
    if (E.noDig) {
      // everything on the ground: cars park in the yard, a helipad on the right, the house has its own garage
      E.bays = [];
      for (let a = -31; a <= 7; a += 4.4) E.bays.push([a, -29, 0]);
      E.pad = { a: 22, b: -10, r: 8 };
      E.pillars = [];
    } else {
    // ramp down to the parking (a 16.5..23.5, b -27 top .. -1 bottom), walls on both sides
      const t0 = L(20, -27), t1 = L(20, -1);
      const dx = t1[0] - t0[0], dz = t1[1] - t0[1], len = Math.hypot(dx, dz);
      W.slopes.push({ x: t0[0], z: t0[1], dx: dx / len, dz: dz / len, len: len, hw: 3.6, h0: P, h1: F, bx0: Math.min(t0[0], t1[0]) - 4, bx1: Math.max(t0[0], t1[0]) + 4, bz0: Math.min(t0[1], t1[1]) - 4, bz1: Math.max(t0[1], t1[1]) + 4 });
      E.ramp = { a0: 16, a1: 24, b0: -27, b1: -1 };
      col(15.8, -14, 0.25, 13); col(24.2, -14, 0.25, 13);
      col(15.8, -31.5, 0.25, 4.5, { top: P - 0.6 }); col(24.2, -31.5, 0.25, 4.5, { top: P - 0.6 });
      // garage door at the foot of the ramp (only down in the parking)
      E.door = { a: 20, b: -1 };
      E.doorCol = col(20, -0.8, 3.8, 0.25, { top: P - 0.6 });
      // pillars in the parking
      E.pillars = [];
      [-28, -19, -10, -1, 8].forEach(function (a) { [-24, -12, 6, 20].forEach(function (b) { E.pillars.push([a, b]); col(a, b, 0.4, 0.4, { kind: "pillar", top: P - 0.4 }); }); });
      [[30, 8], [30, 20]].forEach(function (q) { E.pillars.push(q); col(q[0], q[1], 0.4, 0.4, { kind: "pillar", top: P - 0.4 }); });
      // parking bays: back row and a middle row
      E.bays = [];
      for (let a = -31; a <= 31; a += 4.4) E.bays.push([a, A - 3.4, 0]);
      for (let a = -27; a <= 3; a += 4.4) E.bays.push([a, 0, Math.PI]);
    }
    // house on the deck (style decides the shape), pool in front
    // house on the deck: a real home you walk into. Floors from W.HOUSE_STYLES; a switch-back stair in a well at the back
    // right goes up floor by floor and on to the roof (terrace and helipad). Rooms: hall, kitchen, dining, bathrooms, bedrooms.
    (function () {
      const S = W.HOUSE_STYLES[E.style % W.HOUSE_STYLES.length], FL = S.floors, FH = W.HOUSE_FH, n = FL.length;
      const R = FL.map(function (f) { return { a0: f.a - f.w / 2, a1: f.a + f.w / 2, b0: f.b - f.d / 2, b1: f.b + f.d / 2 }; });
      const I = { a0: Math.max.apply(null, R.map(function (r) { return r.a0; })), a1: Math.min.apply(null, R.map(function (r) { return r.a1; })), b0: Math.max.apply(null, R.map(function (r) { return r.b0; })), b1: Math.min.apply(null, R.map(function (r) { return r.b1; })) };
      const well = { a0: I.a1 - 4.6, a1: I.a1 - 0.6, b0: I.b1 - 7.6, b1: I.b1 - 0.6 };
      const H = E.home = { S: S, R: R, well: well, walls: [], rooms: [], doors: [], lv: [] };
      const lw = function (k) { return P + k * FH; };
      // a wall piece (local a/b), on floor k; ext = outer wall (drawn by the facade code), gaps = door openings along it
      const wall = function (k, a0, b0, a1, b1, ext, gaps) {
        const horiz = Math.abs(b1 - b0) < 1e-3, L0 = horiz ? a0 : b0, L1 = horiz ? a1 : b1;
        let cuts = [[Math.min(L0, L1), Math.max(L0, L1)]];
        (gaps || []).forEach(function (g) { const nc = []; cuts.forEach(function (c) { if (g[1] <= c[0] || g[0] >= c[1]) nc.push(c); else { if (g[0] > c[0]) nc.push([c[0], g[0]]); if (g[1] < c[1]) nc.push([g[1], c[1]]); } }); cuts = nc; });
        cuts.forEach(function (c) {
          if (c[1] - c[0] < 0.05) return;
          const seg = horiz ? { k: k, a0: c[0], a1: c[1], b0: b0, b1: b0, ext: ext } : { k: k, a0: a0, a1: a0, b0: c[0], b1: c[1], ext: ext };
          H.walls.push(seg);
          const ca = (seg.a0 + seg.a1) / 2, cb = (seg.b0 + seg.b1) / 2;
          col(ca, cb, Math.max(0.12, (seg.a1 - seg.a0) / 2), Math.max(0.12, (seg.b1 - seg.b0) / 2), { bot: lw(k) - 0.3, top: lw(k) + FH - 0.5, kind: "pillar" });
        });
        (gaps || []).forEach(function (g) { H.doors.push(horiz ? { k: k, a: (g[0] + g[1]) / 2, b: b0, w: g[1] - g[0], ax: 0, ext: ext } : { k: k, a: a0, b: (g[0] + g[1]) / 2, w: g[1] - g[0], ax: 1, ext: ext }); });
      };
      const room = function (k, type, a0, a1, b0, b1) { H.rooms.push({ k: k, type: type, a0: a0, a1: a1, b0: b0, b1: b1 }); };
      for (let k = 0; k < n; k++) {
        const r = R[k], dA = r.a0 + (r.a1 - r.a0) * 0.8;
        // outer walls: a door in the front on every floor (front door below, terrace doors above)
        wall(k, r.a0, r.b0, r.a1, r.b0, true, k === 0 && E.noDig ? [[dA - 0.8, dA + 0.8], [r.a0 + 2, r.a0 + 10]] : [[dA - 0.8, dA + 0.8]]);
        wall(k, r.a0, r.b1, r.a1, r.b1, true); wall(k, r.a0, r.b0, r.a0, r.b1, true); wall(k, r.a1, r.b0, r.a1, r.b1, true);
        const cb = well.b0 - 1.8;                                       // corridor runs along the front of the stair well
        if (k === 0) {
          // ground floor: big hall in front; kitchen, dining and a guest bathroom at the back
          if (E.noDig) {
            // garage for two cars at the front left, a door into the hall
            room(0, "garage", r.a0, r.a0 + 12, r.b0, cb);
            wall(0, r.a0 + 12, r.b0, r.a0 + 12, cb, false, [[cb - 2.4, cb - 1.4]]);
            E.homeGarage = { a: r.a0 + 6, b: (r.b0 + cb) / 2, door: { a: r.a0 + 6, b: r.b0 } };
            room(0, "hall", r.a0 + 12, r.a1, r.b0, cb);
            E.bays.push([r.a0 + 3, (r.b0 + cb) / 2, Math.PI], [r.a0 + 9, (r.b0 + cb) / 2, Math.PI]);
          } else room(0, "hall", r.a0, r.a1, r.b0, cb);
          wall(0, r.a0, cb, well.a0 - 0.2, cb, false, [[r.a0 + 6, r.a0 + 10], [well.a0 - 4, well.a0 - 1.5]]);
          room(0, "bath", r.a0, r.a0 + 4, r.b1 - 4, r.b1); wall(0, r.a0 + 4, r.b1 - 4, r.a0 + 4, r.b1, false, [[r.b1 - 3.2, r.b1 - 2.2]]); wall(0, r.a0, r.b1 - 4, r.a0 + 4, r.b1 - 4, false);
          room(0, "kitchen", r.a0 + 4, Math.min(well.a0 - 6, r.a0 + 14), cb, r.b1);
          room(0, "dining", Math.min(well.a0 - 6, r.a0 + 14), well.a0 - 0.2, cb, r.b1);
          room(0, "stair", well.a0, well.a1, well.b0, well.b1);
          if (r.a1 - well.a1 > 3) room(0, "study", well.a1, r.a1, cb, r.b1);
        } else {
          // upper floors: bedrooms side by side at the front, each with its own bathroom; corridor to the stairs
          const span = well.a0 - 0.2 - r.a0, nRooms = Math.max(1, Math.min(3, Math.floor(span / 7)));
          wall(k, r.a0, cb, well.a0 - 0.2, cb, false, (function () { const g = []; for (let q = 0; q < nRooms; q++) { const ra1 = r.a0 + span * (q + 1) / nRooms; g.push([ra1 - 2.2, ra1 - 1.2]); } return g; })());
          for (let q = 0; q < nRooms; q++) {
            const ra0 = r.a0 + span * q / nRooms, ra1 = r.a0 + span * (q + 1) / nRooms;
            if (q < nRooms - 1) wall(k, ra1, r.b0, ra1, cb, false);
            room(k, q === 0 && k === n - 1 ? "master" : "bed", ra0, ra1, r.b0, cb - 3.2);
            room(k, "bath", ra0, ra0 + 3.4, cb - 3.2, cb);
            wall(k, ra0, cb - 3.2, ra0 + 3.4, cb - 3.2, false, [[ra0 + 1.2, ra0 + 2.2]]); wall(k, ra0 + 3.4, cb - 3.2, ra0 + 3.4, cb, false);
            room(k, "closet", ra0 + 3.4, ra1, cb - 3.2, cb);
          }
          room(k, "corridor", r.a0, well.a0, cb, r.b1);
          room(k, "stair", well.a0, well.a1, well.b0, well.b1);
          if (r.a1 - well.a1 > 3) room(k, "lounge", well.a1, r.a1, r.b0, r.b1);
          // a wall closes the space behind the corridor
          if (r.b1 - well.b1 > 0.5) wall(k, r.a0, well.b1 + 0.2, well.a0, well.b1 + 0.2, false);
        }
      }
      // a glass lift next to the stairs goes to every floor and the roof
      H.lift = { a: well.a0 - 1.4, b: well.b0 - 0.9 };
      // levels you can stand on: each floor slab covers the floor below it (terraces on its roof); the top one is the roof
      for (let k = 1; k <= n; k++) { const r = R[k - 1]; const p0 = L(r.a0 - 0.7, r.b0 - 0.7), p1 = L(r.a1 + 0.7, r.b1 + 0.7); H.lv.push({ y: lw(k), x0: Math.min(p0[0], p1[0]), x1: Math.max(p0[0], p1[0]), z0: Math.min(p0[1], p1[1]), z1: Math.max(p0[1], p1[1]) }); }
      W.floorsets = W.floorsets || [];
      W.floorsets.push({ x0: Math.min.apply(null, H.lv.map(function (q) { return q.x0; })), x1: Math.max.apply(null, H.lv.map(function (q) { return q.x1; })), z0: Math.min.apply(null, H.lv.map(function (q) { return q.z0; })), z1: Math.max.apply(null, H.lv.map(function (q) { return q.z1; })), lv: H.lv.slice().reverse() });
      // glass rail round every terrace / the roof edge (people don't fall off)
      for (let k = 1; k <= n; k++) {
        const r = R[k - 1], yk = lw(k), e = 0.6, o = { bot: yk - 0.3, top: yk + 1.6, kind: "pillar" };
        col((r.a0 + r.a1) / 2, r.b0 - e, (r.a1 - r.a0) / 2 + e, 0.1, o); col((r.a0 + r.a1) / 2, r.b1 + e, (r.a1 - r.a0) / 2 + e, 0.1, o);
        col(r.a0 - e, (r.b0 + r.b1) / 2, 0.1, (r.b1 - r.b0) / 2 + e, o); col(r.a1 + e, (r.b0 + r.b1) / 2, 0.1, (r.b1 - r.b0) / 2 + e, o);
      }
      // switch-back stairs: even flights go back along the left lane, odd flights come forward on the right lane
      H.flights = [];
      for (let k = 0; k < n; k++) {
        const left = k % 2 === 0, la = left ? well.a0 + 1 : well.a1 - 1;
        const s0 = left ? well.b0 + 0.3 : well.b1 - 0.3, s1 = left ? well.b1 - 0.3 : well.b0 + 0.3;
        const t0 = L(la, s0), t1 = L(la, s1), dx = t1[0] - t0[0], dz = t1[1] - t0[1], len = Math.hypot(dx, dz);
        W.slopes.push({ x: t0[0], z: t0[1], dx: dx / len, dz: dz / len, len: len, hw: 1.0, h0: lw(k), h1: lw(k + 1), bx0: Math.min(t0[0], t1[0]) - 2, bx1: Math.max(t0[0], t1[0]) + 2, bz0: Math.min(t0[1], t1[1]) - 2, bz1: Math.max(t0[1], t1[1]) + 2 });
        H.flights.push({ k: k, a: la, b0: s0, b1: s1 });
        // the middle wall between the lanes and the rail round the hole above
        col(well.a0 + 2, (well.b0 + well.b1) / 2, 0.08, (well.b1 - well.b0) / 2 - 1.2, { bot: lw(k) - 0.3, top: lw(k + 1) + 1, kind: "pillar" });
      }
    })();
    if (!E.noDig) {
      E.pool = { a: -20, b: -20, w: 16, d: 7 };
      col(E.pool.a, E.pool.b, E.pool.w / 2, E.pool.d / 2, { kind: "pillar", bot: P - 0.4 });
    }
    E.palms = [[-33, -33], [-33, -8], [-6, -10], [8, -14], [33, -33], [33, -12], [33, 33], [-33, 33], [12, 4]];
    // driveway to the gate
    const g = L(20, -A - 1), g2 = L(20, -A - 14);
    const dp = catmull([[best[0], best[1]], [(best[0] + g2[0]) / 2, (best[1] + g2[1]) / 2], [g2[0], g2[1]], [g[0], g[1]]], 3);
    // VIP drive: street lamps along it, palms in main.js (E.drive)
    E.drive = dp;
    for (let i = 4; i < dp.length - 3; i += 9) { const q = dp[i], r2 = dp[i + 1], ddx = r2[0] - q[0], ddz = r2[1] - q[1], l = Math.hypot(ddx, ddz) || 1, sd = (i / 9) % 2 ? 1 : -1; W.lamps.push({ x: q[0] + ddz / l * 6.5 * sd, z: q[1] - ddx / l * 6.5 * sd, ang: Math.atan2(-ddz * sd, ddx * sd) }); }
    W.roads.push({ pts: dp, w: 8, kind: "rural", estate: true, drive: true, h: dp.map(function (p) { return (Math.abs(p[0] - E.x) < A + 15 && Math.abs(p[1] - E.z) < A + 15) ? P : gridH(p[0], p[1]); }) });
    W.trees = W.trees.filter(function (t) { return Math.abs(t.x - E.x) > A + 18 || Math.abs(t.z - E.z) > A + 18; });
  });

  // roads added after the terrain pass simply follow the ground
  W.roads.forEach(function (r) { if (!r.h) r.h = r.pts.map(function (p) { return gridH(p[0], p[1]); }); });
  // ---------- Air force base layout: 5 runways (along x), a taxiway, 10 hangars facing the runways, tower, fence ----------
  (function () {
    const B = W.AIRBASE, y = B.h;
    B.runways = [-1650, -1735, -1820, -1905, -1990].map(function (z, i) { return { x0: -2025, x1: -1195, z: z, w: 40, num: (i + 1) }; });
    B.taxi = { x0: -2040, x1: -1180, z: -1600, w: 26 };
    B.hangars = [];
    // hangar model is about 74 m wide and 48 m deep, open towards the runways (south); a gap is left for the gate road
    [-1990, -1906, -1822, -1738, -1654, -1546, -1462, -1378, -1294].forEach(function (x) { B.hangars.push({ x: x, z: -1555, w: 74, d: 48 }); });
    B.tower = { x: -1195, z: -1545, w: 8, d: 8, h: 26 };
    B.jets = [];
    B.hangars.forEach(function (H, i) { if (i !== 4) B.jets.push([H.x, H.z - 6, i % 2 ? "kf21" : "f16"]); });
    B.bigJets = [[-1235, -1628, "c17"], [-2005, -1628, "c18"]];
    B.y = y;
    // walls of the hangars: back and sides (the front stays open towards the runways)
    B.hangars.forEach(function (H) {
      W.addCollider({ x: H.x, z: H.z + H.d / 2, hw: H.w / 2, hd: 0.6, kind: "building" });
      [-1, 1].forEach(function (sd) { W.addCollider({ x: H.x + sd * H.w / 2, z: H.z, hw: 0.6, hd: H.d / 2, kind: "building" }); });
    });
    W.addCollider({ x: B.tower.x, z: B.tower.z, hw: B.tower.w / 2, hd: B.tower.d / 2, kind: "building" });
    // fence with a gate on the north side where the road comes in
    const t = 0.4, gx = B.gateX, g = 9;
    W.addCollider({ x: (B.x0 + gx - g) / 2, z: B.z1, hw: (gx - g - B.x0) / 2, hd: t, kind: "building" });
    W.addCollider({ x: (gx + g + B.x1) / 2, z: B.z1, hw: (B.x1 - gx - g) / 2, hd: t, kind: "building" });
    W.addCollider({ x: (B.x0 + B.x1) / 2, z: B.z0, hw: (B.x1 - B.x0) / 2, hd: t, kind: "building" });
    W.addCollider({ x: B.x0, z: (B.z0 + B.z1) / 2, hw: t, hd: (B.z1 - B.z0) / 2, kind: "building" });
    W.addCollider({ x: B.x1, z: (B.z0 + B.z1) / 2, hw: t, hd: (B.z1 - B.z0) / 2, kind: "building" });
  })();
  // ---------- Farmland: fields of wheat, mustard, sugarcane, vegetables and ploughed soil; a farmhouse, barn and silos ----------
  (function () {
    const F = W.FARM, fields = [], rs = function (n) { const x = Math.sin(n * 91.7) * 43758.5; return x - Math.floor(x); };
    const roadNear = function (x, z) { return W.roads.some(function (r) { if (r.kind === "rail") return false; for (let i = 0; i < r.pts.length; i += 2) if (Math.abs(r.pts[i][0] - x) < 48 && Math.abs(r.pts[i][1] - z) < 40) return true; return false; }); };
    let n = 0;
    for (let x = F.x0 + 40; x < F.x1 - 40; x += 92) for (let z = F.z0 + 35; z < F.z1 - 35; z += 72) {
      n++;
      if (roadNear(x, z)) continue;
      if ((W.houses || []).some(function (H) { return Math.hypot(H.x - x, H.z - z) < 70; })) continue;
      if (rectDist(x, z, W.STUNT) < 30) continue;
      if (rectDist(x, z, { x0: -1780, x1: -1680, z0: -1260, z1: -1160 }) < 46) continue;
      fields.push({ x: x, z: z, w: 84, d: 64, crop: Math.floor(rs(n) * 5) });
    }
    F.fields = fields;
    // farm buildings near the middle of the fields, next to the road
    F.house = { x: -1700, z: -1180, w: 14, d: 10 }; F.barn = { x: -1740, z: -1215, w: 20, d: 14 };
    F.silos = [[-1718, -1240], [-1708, -1240]];
    [F.house, F.barn].forEach(function (b) { W.addCollider({ x: b.x, z: b.z, hw: b.w / 2, hd: b.d / 2, kind: "building" }); });
    F.silos.forEach(function (q) { W.addCollider({ x: q[0], z: q[1], r: 3, kind: "building" }); });
  })();
  // ---------- prison walls, towers, cell block (hollow: you can walk inside), admin block ----------
  (function () {
    const P = W.PRISON, X = P.x, Z = P.z, t = 0.5, gw = 6;
    const wall = function (x, z, hw, hd) { W.addCollider({ x: X + x, z: Z + z, hw: hw, hd: hd, kind: "building" }); };
    wall(0, -60, 80, t); wall(-80, 0, t, 60); wall(80, 0, t, 60);
    wall((-80 - gw) / 2, 60, (80 - gw) / 2, t); wall((80 + gw) / 2, 60, (80 - gw) / 2, t);
    [[-80, -60], [80, -60], [-80, 60], [80, 60]].forEach(function (q) { wall(q[0], q[1], 2.5, 2.5); });
    // cell block 64 x 22 centred at (0,-20), door in the middle of the north face
    P.block = { x: X, z: Z - 20, w: 64, d: 22, h: 10 };
    wall(0, -31, 32, t); wall(-32, -20, t, 11); wall(32, -20, t, 11); wall(-18, -9, 14, t); wall(18, -9, 14, t);
    // 8 cells along the south wall (4 m deep, 7.5 m wide), bars on their north side
    P.cells = [];
    for (let k = 0; k < 8; k++) { const cx = -28 + 3.75 + k * 7.5; P.cells.push({ x: X + cx, z: Z - 31 + 2.2, x0: X + cx - 3.3, x1: X + cx + 3.3, z0: Z - 30.4, z1: Z - 27.3 }); }
    wall(45, 35, 12, 7);                       // admin building
    P.release = { x: X, z: Z + 72 };           // outside the gate (the ferry pier)
  })();
  // ---------- Dealerships: walls, floors, car lift, display pods, sales desk, SALE bays ----------
  (function () {
    (W.skyways || []).forEach(function (SK) {   // no trees through the skyway ramps
      const P = SK.pts, hit = function (x, z) { for (let i = 0; i < P.length; i += 3) if (Math.abs(x - P[i][0]) < 16 && Math.abs(z - P[i][1]) < 16 && Math.hypot(x - P[i][0], z - P[i][1]) < 16) return true; return false; };
      W.trees = W.trees.filter(function (t) { if (!hit(t.x, t.z)) return true; const nb = W.nearColliders(t.x, t.z, []); nb.forEach(function (c) { if (c.kind === "tree" && c.x === t.x && c.z === t.z) c.off = true; }); return false; });
    });
    W.floorsets = W.floorsets || [];
    W.dealers.forEach(function (d) {
      const G = d.G, t = 0.5, hw = d.Wd / 2, hd = d.Dp / 2, top = G + d.floors * d.FH;
      const box = function (u0, u1, v0, v1, o) { const r = d.rect(u0, u1, v0, v1); const c = { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, hw: Math.max(0.2, (r.x1 - r.x0) / 2), hd: Math.max(0.2, (r.z1 - r.z0) / 2), kind: "building" }; if (o) Object.assign(c, o); return W.addCollider(c); };
      // outer walls (glass), a wide door in the front on the ground floor
      d.door = d.id === "trucks" ? 26 : 14;
      box(-hw, hw, -hd - t, -hd + t); box(-hw - t, -hw + t, -hd, hd); box(hw - t, hw + t, -hd, hd);
      box(-hw, -d.door / 2, hd - t, hd + t); box(d.door / 2, hw, hd - t, hd + t);
      if (d.floors > 1) box(-d.door / 2, d.door / 2, hd - t, hd + t, { bot: G + 4 });
      // the car lift in the middle (12 x 14), glass on the sides and the back, gates at the front on every floor
      d.pods = [];
      if (d.floors > 1) {
        const lw = 6, lv0 = -7, lv1 = 7;
        const L = d.lift = { r: d.rect(-lw, lw, lv0, lv1), y: G, k: 0, target: 0, ys: [], gates: [] };
        for (let k = 0; k < d.floors; k++) L.ys.push(G + k * d.FH);
        box(-lw - 0.3, -lw + 0.1, lv0, lv1); box(lw - 0.1, lw + 0.3, lv0, lv1); box(-lw, lw, lv0 - 0.3, lv0 + 0.1);
        L.ys.forEach(function (y, k) { L.gates.push(box(-lw, lw, lv1 - 0.1, lv1 + 0.3, { bot: y - 1, top: y + 3, off: k === 0 })); });
        L.lv = { y: G, x0: L.r.x0, x1: L.r.x1, z0: L.r.z0, z1: L.r.z1 };
        const lv = [L.lv];
        for (let k = d.floors - 1; k >= 1; k--) {
          const y = G + k * d.FH;
          [d.rect(-hw, hw, lv1, hd), d.rect(-hw, hw, -hd, lv0), d.rect(-hw, -lw, lv0, lv1), d.rect(lw, hw, lv0, lv1)].forEach(function (r) { lv.push({ y: y, x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1 }); });
        }
        const R = d.rect(-hw, hw, -hd, hd);
        W.floorsets.unshift({ x0: R.x0, x1: R.x1, z0: R.z0, z1: R.z1, lv: lv });
      }
      // display spots: turntables on every floor (trucks stand in rows)
      d.cars.forEach(function (id, i) {
        let u, v, k, rot = 0;
        if (d.id === "trucks") { const col = i % 6, row = (i / 6) | 0; u = -hw + 14 + col * ((d.Wd - 28) / 5); v = row ? -hd + 22 : 6; k = 0; rot = d.hd; if (row > 1) return; }
        else {
          const per = Math.min(12, Math.ceil(d.cars.length / d.floors)); k = (i / per) | 0; if (k >= d.floors) return;
          const j = i % per, cols = [-hw + 9, -hw + 23, hw - 23, hw - 9];
          u = cols[j % 4]; v = j < 4 ? hd - 11 : j < 8 ? -hd + 10 : 0;
          if (k === 0 && j < 4 && Math.abs(u) < 20) v = hd - 13;
        }
        const p = d.L(u, v), y = G + k * d.FH;
        d.pods.push({ x: p[0], z: p[1], y: y, car: id, k: k, rot: rot });
        if (d.id === "trucks") { const r = d.rect(u - 1.6, u + 1.6, v - 6.5, v + 6.5); W.addCollider({ x: p[0], z: p[1], hw: (r.x1 - r.x0) / 2, hd: (r.z1 - r.z0) / 2, kind: "pillar", top: y + 3.5 }); }
        else W.addCollider({ x: p[0], z: p[1], r: 3.3, kind: "pillar", bot: y - 1, top: y + 2 });
      });
      d.bb = d.rect(-hw, hw, -hd, hd);
      // sales desk just inside the door, the SALE bays in the parking (new cars wait there under a cover)
      const sp = d.L(-d.door / 2 - 3, hd - 5);
      W.markers.push({ id: "dealer_" + d.id, x: sp[0], z: sp[1], y: G + 0.05, kind: "carshop", name: d.name, dealer: d.id });
      d.sale = [];
      for (let i = 0; i < 3; i++) { const q = d.L(-d.parkW / 2 + 6, hd + 8 + i * 7); d.sale.push({ x: q[0], z: q[1], h: Math.atan2(d.R[0], d.R[1]) }); }
      // keep trees, lamps and other small things out of the lot
      const A = d.all, pad = 3;
      const inA = function (x, z) { return x > A.x0 - pad && x < A.x1 + pad && z > A.z0 - pad && z < A.z1 + pad; };
      W.trees = W.trees.filter(function (q) { return !inA(q.x, q.z); });
      W.lamps = W.lamps.filter(function (q) { return !inA(q.x, q.z); });
      const near = [];
      for (let x = A.x0; x <= A.x1 + 50; x += 50) for (let z = A.z0; z <= A.z1 + 50; z += 50) W.nearColliders(Math.min(x, A.x1), Math.min(z, A.z1), near).forEach(function (c) { if ((c.kind === "tree" || (c.r && c.r < 1.2 && c.kind !== "pillar")) && inA(c.x, c.z)) c.off = true; });
      // open the roadside guardrail in front of the lot so cars can drive in
      const B = d.rect(-d.parkW / 2, d.parkW / 2, hd, hd + d.Pk + 9), gone = [];
      W.rails = (W.rails || []).filter(function (q) { const mx = (q.x + q.x2) / 2, mz = (q.z + q.z2) / 2, hit = mx > B.x0 && mx < B.x1 && mz > B.z0 && mz < B.z1; if (hit) gone.push(q); return !hit; });
      if (gone.length) W.nearColliders(d.L(0, hd + d.Pk)[0], d.L(0, hd + d.Pk)[1], near).concat(W.nearColliders(B.x0, B.z0, []), W.nearColliders(B.x1, B.z1, [])).forEach(function (c) {
        if (c.kind === "pillar" && c.r && c.r <= 0.6 && gone.some(function (q) { return Math.hypot(c.x - q.x, c.z - q.z) < 0.8 || Math.hypot(c.x - q.x2, c.z - q.z2) < 0.8; })) c.off = true;
      });
      // a row of trees along both sides of the lot (like a boulevard)
      for (let v = -hd + 4; v <= hd + d.Pk; v += 11) [-1, 1].forEach(function (sd) { const q = d.L(sd * (d.parkW / 2 + 3), v); W.trees.push({ x: q[0], z: q[1], s: 1.05, type: 0 }); W.addCollider({ x: q[0], z: q[1], r: 0.7, kind: "tree" }); });
      W.dropSpots.push({ x: d.L(0, hd + d.Pk / 2)[0], z: d.L(0, hd + d.Pk / 2)[1], name: d.name.replace("WOLF ", "Wolf ").replace(/\B[A-Z]+/g, function (m) { return m.toLowerCase(); }) });
    });
  })();
  // ---------- Paved ground map (4 m cells): roads, bridges, the city blocks, lots and dealerships; everything else is dirt / grass ----------
  (function () {
    const C = 4, N = Math.ceil(W.SIZE / C), M = new Uint8Array(N * N);
    const mark = function (x, z, r, v) {
      const i0 = Math.max(0, Math.floor((x - r + W.HALF) / C)), i1 = Math.min(N - 1, Math.floor((x + r + W.HALF) / C));
      const j0 = Math.max(0, Math.floor((z - r + W.HALF) / C)), j1 = Math.min(N - 1, Math.floor((z + r + W.HALF) / C));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = j * N + i; if (v === 2) { if (!M[q]) M[q] = 2; } else M[q] = 1; }
    };
    const roadMark = function (dirt) {
      W.roads.forEach(function (rd) {
        if (rd.kind === "rail" || !!rd.dirt !== dirt) return;
        const r = rd.w / 2 + (dirt ? 0.5 : 1);
        for (let k = 0; k < rd.pts.length - 1; k++) {
          const a = rd.pts[k], b = rd.pts[k + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 2));
          for (let t = 0; t <= n; t++) mark(a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n, r, dirt ? 2 : 1);
        }
      });
    };
    roadMark(false);
    const rect = function (x0, x1, z0, z1) { for (let z = z0; z <= z1; z += C) for (let x = x0; x <= x1; x += C) mark(x, z, 0); };
    rect(-W.CITY_R - 100, W.CITY_R + 100, -W.CITY_R - 100, W.CITY_R + 100);
    (W.lots || []).forEach(function (l) { if (l.w) rect(l.x - l.w / 2, l.x + l.w / 2, l.z - l.d / 2, l.z + l.d / 2); });
    (W.dealers || []).forEach(function (d) { const A = d.all; rect(A.x0, A.x1, A.z0, A.z1); });
    if (W.AIRPORT) rect(W.AIRPORT.x0, W.AIRPORT.x1, W.AIRPORT.z0, W.AIRPORT.z1);
    roadMark(true);
    // ground kind: 0 grass / sand, 1 paved, 2 dirt track
    W.ground = function (x, z) { const i = Math.floor((x + W.HALF) / C), j = Math.floor((z + W.HALF) / C); return i < 0 || j < 0 || i >= N || j >= N ? 0 : M[j * N + i]; };
    W.paved = function (x, z) { return W.ground(x, z) === 1 ? 1 : 0; };
    // a forest round the off-road tracks: big trees lining both sides, more scattered between; none on a track or a road
    const O = W.OFFROAD;
    if (O) {
      W.trees = W.trees.filter(function (t) { return !(t.x > O.x0 && t.x < O.x1 && t.z > O.z0 && t.z < O.z1 && W.ground(t.x, t.z)); });
      const clear = function (x, z, r) { for (let a = 0; a < 6.28; a += 1.05) if (W.ground(x + Math.cos(a) * r, z + Math.sin(a) * r)) return false; return !W.ground(x, z) && W.terrainH(x, z) > W.WATER + 1.2; };
      W.roads.forEach(function (rd) {
        if (!rd.offroad) return;
        for (let k = 2; k < rd.pts.length; k += 3) {
          const a = rd.pts[k - 1], b = rd.pts[k], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
          [-1, 1].forEach(function (sd) {
            if (rnd() < 0.1) return;
            const off = 7 + rnd() * 6, x = b[0] + dz / l * off * sd, z = b[1] - dx / l * off * sd;
            if (clear(x, z, 3)) { W.trees.push({ x: x, z: z, s: 0.85 + rnd() * 0.5, type: rnd() < 0.7 ? 2 : 1 }); W.addCollider({ x: x, z: z, r: 0.9, kind: "tree" }); }
            const bo = 4.6 + rnd() * 1.5, bx = b[0] + dz / l * bo * sd, bz = b[1] - dx / l * bo * sd;
            if (!W.ground(bx, bz) && rnd() < 0.7) W.trees.push({ x: bx, z: bz, s: 0.7 + rnd() * 0.7, type: 3 });
          });
        }
      });
      for (let i = 0; i < 560; i++) {
        const x = O.x0 + rnd() * (O.x1 - O.x0), z = O.z0 + rnd() * (O.z1 - O.z0);
        if (clear(x, z, 5)) { const t = rnd(); W.trees.push({ x: x, z: z, s: 0.8 + rnd() * 0.6, type: t < 0.6 ? 2 : t < 0.8 ? 1 : 3 }); if (t < 0.8) W.addCollider({ x: x, z: z, r: 0.9, kind: "tree" }); }
      }
    }
  })();
  W.spawn = { x: W.showroom.x + 10, z: W.showroom.z, heading: Math.PI / 2 };
  // built last, so roads added later (estate drives, marina road...) are included
  (function () {   // lookup of country-road surfaces (see W.groundH)
    const G = 30, segs = new Map();
    W.roads.forEach(function (rd) {
      if (rd.kind === "city" || rd.kind === "rail" || !rd.h) return;
      const hw = rd.w / 2;
      for (let k = 0; k + 1 < rd.pts.length; k++) {
        const a = rd.pts[k], b = rd.pts[k + 1], sg = [a[0], a[1], b[0], b[1], hw, rd.h[k] + 0.12, rd.h[k + 1] + 0.12, W.roads.indexOf(rd)];
        const x0 = Math.floor((Math.min(a[0], b[0]) - hw) / G), x1 = Math.floor((Math.max(a[0], b[0]) + hw) / G);
        const z0 = Math.floor((Math.min(a[1], b[1]) - hw) / G), z1 = Math.floor((Math.max(a[1], b[1]) + hw) / G);
        for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) { const key = gx * 100003 + gz; if (!segs.has(key)) segs.set(key, []); segs.get(key).push(sg); }
      }
    });
    // distance from (x, z) to the edge of each country road near it (negative = on the road): [{ri, edge}], nearest first
    W.roadEdges = function (x, z) {
      const L = segs.get(Math.floor(x / G) * 100003 + Math.floor(z / G)), out = new Map(); if (!L) return [];
      for (let i = 0; i < L.length; i++) {
        const q = L[i], dx = q[2] - q[0], dz = q[3] - q[1], l2 = dx * dx + dz * dz;
        let u = l2 > 0 ? ((x - q[0]) * dx + (z - q[1]) * dz) / l2 : 0; u = u < 0 ? 0 : u > 1 ? 1 : u;
        const e = Math.hypot(q[0] + dx * u - x, q[1] + dz * u - z) - q[4];
        if (!out.has(q[7]) || out.get(q[7]) > e) out.set(q[7], e);
      }
      return Array.from(out, function (kv) { return { ri: kv[0], edge: kv[1] }; }).sort(function (a, b) { return a.edge - b.edge; });
    };
    W.roadSurf = function (x, z, yRef) {
      const L = segs.get(Math.floor(x / G) * 100003 + Math.floor(z / G)); if (!L) return null;
      let best = null, bd = 1e9;
      for (let i = 0; i < L.length; i++) {
        const q = L[i], dx = q[2] - q[0], dz = q[3] - q[1], l2 = dx * dx + dz * dz;
        let u = l2 > 0 ? ((x - q[0]) * dx + (z - q[1]) * dz) / l2 : 0; u = u < 0 ? 0 : u > 1 ? 1 : u;
        const ex = q[0] + dx * u - x, ez = q[1] + dz * u - z, d2 = ex * ex + ez * ez;
        if (d2 < q[4] * q[4] && d2 < bd) { const hh = q[5] + (q[6] - q[5]) * u; if (yRef !== undefined && Math.abs(yRef - hh) > 3.2) continue; bd = d2; best = hh; }
      }
      return best;
    };
  })();
  window.WC_WORLD = W;
})();
