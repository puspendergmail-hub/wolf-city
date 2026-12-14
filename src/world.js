// Wolf City - world data: height map, roads, city layout, colliders.
// Pure data (no Babylon), so it can be reused by the game and the minimap.
(function () {
  "use strict";

  const W = {};
  W.SIZE = 3000;          // map is 3 km x 3 km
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
  // City: x,z in [-640, 640]. Industrial/port: x in [700, 1300], z in [-1100, -500].
  // Mountains to the north (z > 700). Sea to the south (z < -1150). Countryside elsewhere.
  W.CITY = { x0: -640, x1: 640, z0: -640, z1: 640 };
  W.PORT = { x0: 650, x1: 1300, z0: -1120, z1: -560 };
  W.HILLTOP = { x: 150, z: 1180, r: 150 };   // plateau with houses on the mountain

  function rectDist(x, z, r) {
    const dx = Math.max(r.x0 - x, 0, x - r.x1);
    const dz = Math.max(r.z0 - z, 0, z - r.z1);
    return Math.sqrt(dx * dx + dz * dz);
  }

  function baseHeight(x, z) {
    // gentle countryside hills
    let h = (fbm(x * 0.004, z * 0.004, 4) - 0.45) * 22;
    // mountains in the north
    const m = sstep(650, 1150, z);
    const ridge = 1 - Math.abs(fbm(x * 0.0035 + 10, z * 0.0035, 4) * 2 - 1);
    h += m * (90 + ridge * 170 + fbm(x * 0.01, z * 0.01, 3) * 40);
    // western hills
    h += sstep(900, 1400, -x) * (40 + fbm(x * 0.006, z * 0.006, 3) * 60);
    // sea in the south
    const sea = sstep(-1000, -1250, z);
    h = h * (1 - sea) + (-9) * sea;
    // flat city and port
    const fc = 1 - sstep(0, 160, rectDist(x, z, W.CITY));
    const fp = 1 - sstep(0, 120, rectDist(x, z, W.PORT));
    h = h * (1 - fc) + 0 * fc;
    h = h * (1 - fp) + 0.4 * fp;
    // flat hilltop plateau
    const dh = Math.hypot(x - W.HILLTOP.x, z - W.HILLTOP.z);
    const ft = 1 - sstep(W.HILLTOP.r, W.HILLTOP.r + 90, dh);
    W._hillH = W._hillH || null;
    return { h: h, ft: ft };
  }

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
  // Each road: { pts: [[x,z],...], w: width, kind: "city" | "rural" }
  W.roads = [];
  W.STREET = 150;          // city block pitch
  W.ROAD_W = 12;
  const lines = [];
  for (let v = -600; v <= 600; v += W.STREET) lines.push(v);
  W.cityLines = lines;
  lines.forEach(function (v) {
    W.roads.push({ pts: [[v, -600], [v, 600]], w: W.ROAD_W, kind: "city" });
    W.roads.push({ pts: [[-600, v], [600, v]], w: W.ROAD_W, kind: "city" });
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

  // Rural roads (smooth curves)
  const RURAL = [
    // mountain road with switchbacks up to the hilltop houses
    [[0, 600], [0, 680], [-250, 720], [-300, 780], [250, 830], [300, 890], [-250, 940], [-300, 1000], [200, 1040], [250, 1080], [150, 1110]],
    // highway east to the port
    [[600, -300], [700, -320], [820, -420], [900, -560]],
    // port inner road
    [[700, -700], [1250, -700]],
    [[900, -560], [900, -1050]],
    // west country road along the hills
    [[-600, 300], [-750, 360], [-900, 300], [-1050, 380], [-1250, 300]],
    // south coast road
    [[-600, -600], [-700, -800], [-500, -980], [-100, -1040], [300, -1000], [600, -880], [700, -700]],
    // east road into the countryside
    [[600, 300], [800, 380], [1000, 300], [1250, 420]]
  ];
  RURAL.forEach(function (ctrl, i) {
    W.roads.push({ pts: catmull(ctrl, 4), w: 11, kind: "rural", linear: i === 0 });
  });

  // carve roads into the height grid so they are smooth
  (function carve() {
    W.roads.forEach(function (rd) {
      if (rd.kind === "city") return;
      // sample centre heights and smooth them along the road
      const pts = rd.pts;
      const raw = pts.map(function (p) { return gridH(p[0], p[1]); });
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
      const inner = rd.w / 2 + 2, outer = rd.w / 2 + 14;
      const best = new Map();
      for (let i = 0; i < pts.length; i++) {
        const x = pts[i][0], z = pts[i][1];
        const i0 = Math.floor((x - outer + W.HALF) / W.CELL), i1 = Math.ceil((x + outer + W.HALF) / W.CELL);
        const j0 = Math.floor((z - outer + W.HALF) / W.CELL), j1 = Math.ceil((z + outer + W.HALF) / W.CELL);
        for (let j = Math.max(0, j0); j <= Math.min(W.N, j1); j++) {
          for (let ii = Math.max(0, i0); ii <= Math.min(W.N, i1); ii++) {
            const gx = -W.HALF + ii * W.CELL, gz = -W.HALF + j * W.CELL;
            const d = Math.hypot(gx - x, gz - z);
            if (d > outer) continue;
            const wgt = 1 - sstep(inner, outer, d);
            const key = j * NP + ii;
            const cur = best.get(key);
            if (!cur || wgt > cur.w) best.set(key, { w: wgt, h: sm[i] });
          }
        }
      }
      best.forEach(function (v, key) { H[key] = H[key] * (1 - v.w) + v.h * v.w; });
      rd.h = pts.map(function (p) { return gridH(p[0], p[1]); });
    });
  })();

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
      if (l) for (let i = 0; i < l.length; i++) if (out.indexOf(l[i]) < 0) out.push(l[i]);
    }
    return out;
  };

  // ---------- City layout ----------
  // Placements: { model, x, z, rot (0..3 quarter turns), y }
  // Model catalog: footprint (largest side in metres) and original proportions [x, y, z].
  W.MODELS = {
    bank:        { file: "bank.glb",        F: 26,  size: [19.3, 12.87, 15] },
    containers:  { file: "containers.glb",  F: 12,  size: [6.86, 5.17, 9.11] },
    diner:       { file: "diner.glb",       F: 34,  size: [33.94, 5.89, 36.27] },
    factory1:    { file: "factory1.glb",    F: 30,  size: [10.75, 11.03, 19.16] },
    factory2:    { file: "factory2.glb",    F: 60,  size: [56.99, 18.77, 36.15] },
    firestation: { file: "firestation.glb", F: 34,  size: [31.27, 10.57, 23.61] },
    gym:         { file: "gym.glb",         F: 26,  size: [15.23, 8.05, 18.35] },
    hospital:    { file: "hospital.glb",    F: 72,  size: [61.41, 30.35, 69.65] },
    hotel:       { file: "hotel.glb",       F: 110, size: [52.46, 39.72, 117.78] },
    house:       { file: "house.glb",       F: 15,  size: [1.33, 0.75, 1.47] },
    mansion:     { file: "mansion.glb",     F: 30,  size: [5652, 1134, 4991] },
    police:      { file: "police.glb",      F: 36,  size: [32.8, 10.5, 17.95] },
    school:      { file: "school.glb",      F: 120, size: [155.68, 12.46, 113.12] },
    showroom:    { file: "showroom.glb",    F: 28,  size: [12.36, 3.49, 9.32] },
    apartment:   { file: "apartment.glb",   F: 28,  size: [1128, 1260, 1050] },
    busstop:     { file: "busstop.glb",     F: 6,   size: [5.73, 3.36, 5.73] }
  };
  // footprint half sizes after fitting and rotation
  W.footprint = function (name, rot) {
    const m = W.MODELS[name];
    const s = m.F / Math.max(m.size[0], m.size[2]);
    let hw = m.size[0] * s / 2, hd = m.size[2] * s / 2;
    if (rot % 2 === 1) { const t = hw; hw = hd; hd = t; }
    return { hw: hw, hd: hd, h: m.size[1] * s };
  };

  W.placements = [];
  W.towers = [];       // code-made tall buildings {x,z,w,d,h,style}
  W.parks = [];        // {x,z,w,d}
  W.lamps = [];        // breakable street lamps {x,z}
  W.trees = [];        // {x,z,s,type}
  W.markers = [];      // green circles {id, x, z, y, kind, name, price}

  const SIDEWALK = 4;
  const half = W.ROAD_W / 2;
  function place(name, x, z, rot, y) {
    const fp = W.footprint(name, rot);
    const p = { model: name, x: x, z: z, rot: rot, y: y || 0.15, hw: fp.hw, hd: fp.hd };
    W.placements.push(p);
    W.addCollider({ x: x, z: z, hw: fp.hw - 0.3, hd: fp.hd - 0.3, kind: "building" });
    return p;
  }

  // blocks
  const special = {
    "3,3": ["hotel"], "4,4": ["hospital"], "4,3": ["bank", "police"], "3,4": ["showroom", "firestation"],
    "1,5": ["school"], "6,2": ["gym", "diner"], "2,6": ["diner", "gym"], "5,5": ["apartment", "apartment", "bank"]
  };
  for (let bi = 0; bi < lines.length - 1; bi++) {
    for (let bj = 0; bj < lines.length - 1; bj++) {
      const x0 = lines[bi] + half + SIDEWALK, x1 = lines[bi + 1] - half - SIDEWALK;
      const z0 = lines[bj] + half + SIDEWALK, z1 = lines[bj + 1] - half - SIDEWALK;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const bw = x1 - x0, bd = z1 - z0;
      const key = bi + "," + bj;
      const centre = Math.max(Math.abs(bi - 3.5), Math.abs(bj - 3.5));
      if (key === "2,2" || key === "5,6") { W.parks.push({ x: cx, z: cz, w: bw, d: bd }); continue; }
      if (special[key]) {
        const list = special[key];
        if (list.length === 1) {
          place(list[0], cx, cz, 0);
        } else {
          // up to 4 slots in quarters
          const slots = [[-1, -1], [1, 1], [1, -1], [-1, 1]];
          list.forEach(function (name, i) {
            const s = slots[i];
            const rot = s[0] < 0 ? 1 : 3;
            const fp = W.footprint(name, rot);
            const x = s[0] < 0 ? x0 + fp.hw + 2 : x1 - fp.hw - 2;
            const z = s[1] < 0 ? z0 + fp.hd + 6 : z1 - fp.hd - 6;
            place(name, x, z, rot);
          });
        }
        continue;
      }
      if (centre <= 1.5) {
        // downtown: tall towers made with code
        const n = 2;
        for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
          const tw = 34 + rnd() * 18, td = 34 + rnd() * 18;
          const tx = x0 + (a + 0.5) * bw / n, tz = z0 + (b + 0.5) * bd / n;
          const h = 60 + rnd() * 120 * (1.6 - centre * 0.4);
          W.towers.push({ x: tx, z: tz, w: tw, d: td, h: h, style: Math.floor(rnd() * 4) });
          W.addCollider({ x: tx, z: tz, hw: tw / 2, hd: td / 2, kind: "building" });
        }
      } else if (centre <= 2.5) {
        // mid town: mix of apartments and medium towers
        const opts = ["apartment", "tower", "gym", "tower", "apartment", "diner"];
        const slots = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
        slots.forEach(function (s) {
          const pick = opts[Math.floor(rnd() * opts.length)];
          const qx = cx + s[0] * bw / 4, qz = cz + s[1] * bd / 4;
          if (pick === "tower") {
            const tw = 28 + rnd() * 14, td = 28 + rnd() * 14, h = 25 + rnd() * 50;
            W.towers.push({ x: qx, z: qz, w: tw, d: td, h: h, style: Math.floor(rnd() * 4) });
            W.addCollider({ x: qx, z: qz, hw: tw / 2, hd: td / 2, kind: "building" });
          } else {
            place(pick, qx, qz, s[1] < 0 ? 0 : 2);
          }
        });
      } else {
        // outer ring: houses with gardens
        for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
          if (a === 1 && b === 1) {
            for (let t = 0; t < 4; t++) W.trees.push({ x: cx + (rnd() - 0.5) * 30, z: cz + (rnd() - 0.5) * 30, s: 0.8 + rnd() * 0.5, type: 1 });
            continue;
          }
          const qx = x0 + (a + 0.5) * bw / 3, qz = z0 + (b + 0.5) * bd / 3;
          const rot = b === 0 ? 2 : (b === 2 ? 0 : (a === 0 ? 1 : 3));
          place(rnd() < 0.8 ? "house" : "mansion", qx, qz, rot);
        }
      }
    }
  }

  // parks: trees
  W.parks.forEach(function (p) {
    for (let i = 0; i < 40; i++) {
      W.trees.push({ x: p.x + (rnd() - 0.5) * (p.w - 10), z: p.z + (rnd() - 0.5) * (p.d - 10), s: 0.8 + rnd() * 0.6, type: 1 });
    }
  });

  // street lamps (breakable) and bus stops
  lines.forEach(function (v) {
    for (let t = -600 + 30; t < 600; t += 50) {
      if (lines.some(function (l) { return Math.abs(l - t) < 14; })) continue;
      W.lamps.push({ x: v + half + 1.2, z: t });
      W.lamps.push({ x: t + 25, z: v - half - 1.2 });
    }
  });
  [[-300 + half + 4, 75], [150 + half + 4, -225], [-75, 300 - half - 4]].forEach(function (b, i) {
    const p = { model: "busstop", x: b[0], z: b[1], rot: i === 2 ? 0 : 1, y: 0.15 };
    const fp = W.footprint("busstop", p.rot);
    p.hw = fp.hw; p.hd = fp.hd;
    W.placements.push(p);
    W.addCollider({ x: p.x, z: p.z, hw: fp.hw * 0.4, hd: fp.hd * 0.4, kind: "building" });
  });

  // port / industrial
  place("factory2", 760, -620, 0, 0.4);
  place("factory2", 1060, -620, 0, 0.4);
  place("factory1", 1220, -620, 1, 0.4);
  for (let i = 0; i < 6; i++) for (let k = 0; k < 3; k++) {
    place("containers", 760 + i * 18, -800 - k * 30, k % 2, 0.4);
  }
  for (let i = 0; i < 4; i++) place("factory1", 1000 + i * 60, -900, 1, 0.4);

  // hilltop houses with green "buy" circles
  const hh = W.HILLTOP;
  const hill = [
    { name: "mansion", dx: -60, dz: 40, rot: 2, price: 12000, title: "Pahaad Mansion" },
    { name: "house", dx: 20, dz: 70, rot: 2, price: 4000, title: "Pahaad Ghar 1" },
    { name: "house", dx: 70, dz: 20, rot: 3, price: 4500, title: "Pahaad Ghar 2" },
    { name: "house", dx: -10, dz: -60, rot: 0, price: 3500, title: "Pahaad Ghar 3" }
  ];
  hill.forEach(function (o, i) {
    const p = place(o.name, hh.x + o.dx, hh.z + o.dz, o.rot, hh.h + 0.05);
    const vx = -o.dx, vz = -o.dz, vl = Math.hypot(vx, vz) || 1;
    const off = Math.hypot(p.hw, p.hd) + 3;
    const mx = p.x + vx / vl * off, mz = p.z + vz / vl * off;
    W.markers.push({ id: "hill" + i, x: mx, z: mz, y: hh.h, kind: "house", name: o.title, price: o.price });
  });
  // one city house for sale too
  W.markers.push({ id: "city0", x: -525 + 28, z: -525 + 8, y: 0.15, kind: "house", name: "Shehar Ghar", price: 2500 });

  // ---------- Trees in the countryside and mountains ----------
  for (let i = 0; i < 4500; i++) {
    const x = (rnd() - 0.5) * (W.SIZE - 60), z = (rnd() - 0.5) * (W.SIZE - 60);
    if (rectDist(x, z, W.CITY) < 40 || rectDist(x, z, W.PORT) < 40) continue;
    if (Math.hypot(x - hh.x, z - hh.z) < hh.r + 10) continue;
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
    W.trees.push({ x: x, z: z, s: 0.7 + rnd() * 0.8, type: h > 70 ? 0 : (rnd() < 0.5 ? 0 : 1) });
  }
  W.trees.forEach(function (t) { W.addCollider({ x: t.x, z: t.z, r: 0.5 * t.s + 0.2, kind: "tree" }); });

  // ground height including sidewalks (car rides up on them)
  W.groundH = function (x, z) {
    let h = gridH(x, z);
    if (x > W.CITY.x0 + 40 && x < W.CITY.x1 - 40 && z > W.CITY.z0 + 40 && z < W.CITY.z1 - 40) {
      // inside the city grid: sidewalks are raised 15 cm
      const mx = ((x + 600) % W.STREET + W.STREET) % W.STREET;
      const mz = ((z + 600) % W.STREET + W.STREET) % W.STREET;
      const onRoadX = mx < half || mx > W.STREET - half;
      const onRoadZ = mz < half || mz > W.STREET - half;
      if (!onRoadX && !onRoadZ && Math.abs(x) <= 600 && Math.abs(z) <= 600) h = 0.15;
    }
    return h;
  };

  W.spawn = { x: 3, z: -40, heading: 0 };
  window.WC_WORLD = W;
})();
