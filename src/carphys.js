// Wolf City real car physics (no library, free): a two-axle tyre model for the player's car.
// The game keeps its own engine / gearbox / brakes for the forward speed; this works out the sideways
// motion and the turning from real tyre forces:
//  - slip angle of the front and rear tyres (where the tyre points vs where it is going)
//  - tyre grip that rises with slip then saturates and falls off a little (Pacejka-like curve)
//  - weight moving to the front when braking, to the back when accelerating (changes grip front / rear)
//  - friction circle: a tyre that is pushing the car forward or braking hard has less sideways grip
//  - the car's mass and its turning inertia, so it takes time to start and stop rotating
// At walking speed the tyre maths gets unstable, so it blends into simple geometric steering.
(function (root) {
  "use strict";
  const G = 9.81;
  function tyre(alpha, load, mu, B) {
    // lateral force of one axle (N): rises with slip angle, peaks near 8-10 degrees, then eases off
    const x = B * alpha;
    return -mu * load * Math.sin(1.35 * Math.atan(x - 0.25 * (x - Math.atan(x))));
  }
  // s: { u: forward m/s, v: sideways m/s (right +), r: yaw rate rad/s (right turn +) }
  // c: { steer (rad, right +), ax (m/s2 forward accel this step), hand (bool), driveRear (0..1 share of drive on the rear),
  //      throttle (0..1), brake (0..1) }
  // p: { L: wheelbase, a: CG->front axle, h: CG height, m, Iz, mu, Bf, Br, snow }
  function step(s, c, p, dt) {
    const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
    for (let k = 0; k < n; k++) sub(s, c, p, h);
    return s;
  }
  function sub(s, c, p, dt) {
    const L = p.L, a = p.a, b = L - p.a, m = p.m, Iz = p.Iz;
    const u = s.u, au = Math.abs(u);
    const mu = p.mu * (p.surf !== undefined ? p.surf : (p.snow ? 0.72 : 1));   // surface: dry 1, wet ~0.7, grass ~0.64, snow 0.5, water 0.38
    // weight transfer from the forward acceleration (brake -> nose down, more front grip)
    const dW = m * c.ax * p.h / L;
    let Wf = Math.max(0.15 * m * G, m * G * b / L - dW), Wr = Math.max(0.15 * m * G, m * G * a / L + dW);
    // friction circle: the forward force a tyre is using comes off its sideways grip
    // ABS: under braking the tyres are kept just short of locking, so they still steer and hold the line
    // (without it a hard stop with a touch of steering spun the car round)
    const fxCap = c.ax < 0 && !c.hand ? 0.7 : 0.95;
    const fxR = Math.min(fxCap, Math.abs(c.ax) * m * (c.ax > 0 ? (c.driveRear === undefined ? 1 : c.driveRear) : 0.4) / (mu * Wr));
    const fxF = Math.min(fxCap, Math.abs(c.ax) * m * (c.ax > 0 ? (1 - (c.driveRear === undefined ? 1 : c.driveRear)) : 0.6) / (mu * Wf));
    let muR = mu * Math.sqrt(1 - fxR * fxR), muF = mu * Math.sqrt(1 - fxF * fxF);
    if (c.hand) muR *= 0.42;                                   // handbrake: rear tyres locked, they slide
    // wheelspin: driven rear tyres spinning on the throttle lose side grip, so the tail steps out (power oversteer / drift)
    if (c.spin > 0) muR *= Math.max(0.5, 1 - Math.min(1, c.spin / 14) * 0.5 * (c.driveRear === undefined ? 1 : c.driveRear));
    // geometric (low speed) turning, used below 3 m/s and blended up to 6 m/s
    const kin = u < 0 ? 1 : au < 3 ? 1 : au > 6 ? 0 : (6 - au) / 3;   // reversing: simple geometric steering
    const uu = Math.max(au, 0.5) * (u < 0 ? -1 : 1);
    const sgn = u < 0 ? -1 : 1;
    const af = Math.atan2(s.v + a * s.r, Math.abs(uu)) - c.steer * sgn;
    const ar = Math.atan2(s.v - b * s.r, Math.abs(uu));
    let Fyf = tyre(af, Wf, muF, p.Bf), Fyr = tyre(ar, Wr, muR, p.Br);
    // sideways acceleration and turning from the tyre forces
    const cs = Math.cos(c.steer);
    let vdot = (Fyf * cs + Fyr) / m - uu * s.r;
    let rdot = (a * Fyf * cs - b * Fyr) / Iz * sgn;
    // stability assist (like a gentle ESC): when the car rotates much faster than the steering asks for, it is
    // eased back, so a slide is a controllable drift and not a spin; off while the handbrake is held
    const assist = p.assist * (c.drift > 0 ? 0.12 : 1);         // just after a handbrake flick, or while holding a slide on the throttle, the assist lets the car drift
    if (!c.hand && assist && au > 4) {
      const rWant = Math.max(-mu * G / au, Math.min(mu * G / au, u / L * Math.tan(c.steer)));
      const ex = s.r - rWant;
      if (Math.abs(ex) > 0.3) rdot -= (ex - Math.sign(ex) * 0.3) * assist;
      // ESC: the car is sliding sideways without a drift being asked for (no handbrake, no throttle slide): catch it.
      // Hardest while braking, when the light rear end would otherwise swing round
      const beta = Math.atan2(s.v, au);
      if (!(c.drift > 0) && Math.abs(beta) > 0.1) {
        const k = (c.ax < -2 ? 6 : 3) * Math.min(1, (Math.abs(beta) - 0.1) / 0.15);
        rdot -= ex * k; vdot -= s.v * k * 0.25;
      }
    }
    // drift helper (arcade-friendly on touch buttons): holds the slide at a natural angle instead of spinning out,
    // and stops the tail snapping back the other way (no tank-slappers)
    if (c.drift > 0 && au > 5 && !kin) {
      const beta = Math.atan2(s.v, au);
      if (Math.abs(beta) > 0.6 && Math.sign(s.r) === -Math.sign(beta)) rdot -= Math.sign(s.r) * (Math.abs(beta) - 0.6) * 14;   // past ~35 deg: stop rotating further
      if (Math.sign(s.r) === Math.sign(beta) && Math.abs(beta) < 0.35) rdot -= s.r * 4;                                          // tail coming back: let it settle, not whip over
    }
    if (kin > 0) {
      const rK = u / L * Math.tan(c.steer);
      vdot = vdot * (1 - kin) + (-s.v * 8) * kin;
      rdot = rdot * (1 - kin) + ((rK - s.r) * 10) * kin;
    }
    // the body frame turns with the car: sideways speed swaps into forward speed and back (u' = v r), and the
    // front tyres' side force has a backwards part when they are steered
    const udot = kin > 0 ? 0 : (s.v * s.r - Fyf * Math.sin(c.steer) * sgn / m) * (1 - kin);
    s.u += udot * dt;
    s.v += vdot * dt;
    s.r += rdot * dt;
    // tyres scrub a little energy when the car slides (keeps big drifts from going on for ever)
    s.v *= Math.exp(-dt * 0.35);
    // a real slide costs speed: tyres dragged sideways scrub the forward speed too, the more the car is crossed up,
    // so a long drift needs throttle to keep going (it used to keep nearly all its speed)
    if (au > 5) { const bs = Math.abs(Math.atan2(s.v, au)); if (bs > 0.12) s.u -= Math.sign(u) * mu * G * 0.22 * Math.sin(Math.min(bs, 0.8)) * dt; }
    if (au < 0.05 && !c.throttle) { s.v *= Math.exp(-dt * 6); s.r *= Math.exp(-dt * 6); }
    s.Wf = Wf; s.Wr = Wr; s.af = af; s.ar = ar;
  }
  function params(dims, grip, kind) {
    const L = Math.max(2.2, Math.min(4.2, (dims && dims.L || 4.6) * 0.6));
    // per kind of car: mass, centre of gravity height, tyre stiffness (B: how sharply the tyre answers the steering)
    // and stability assist. small: light and quick to turn; luxury: heavy, calm and planted; suv: tall, leans on its
    // tyres; truck/bus: very heavy, slow to turn, never slides about; super: low, sharp, allowed to drift the most
    const K = {
      small:  { m: 1050, h: 0.5,  a: 0.44, Bf: 11.0, Br: 13.5, mu: 1.0,  assist: 3.0 },
      car:    { m: 1500, h: 0.52, a: 0.47, Bf: 10.5, Br: 11.5, mu: 1.05, assist: 2.5 },
      luxury: { m: 2300, h: 0.55, a: 0.48, Bf: 9.5,  Br: 11.0, mu: 1.05, assist: 3.0 },
      suv:    { m: 2100, h: 0.72, a: 0.47, Bf: 9.5,  Br: 11.0, mu: 1.0,  assist: 2.8 },
      truck:  { m: 5200, h: 0.95, a: 0.42, Bf: 8.0,  Br: 9.5,  mu: 0.92, assist: 3.4 },
      super:  { m: 1450, h: 0.42, a: 0.55, Bf: 11.5, Br: 12.0, mu: 1.1,  assist: 2.2 }
    }[kind] || null;
    const q = K || { m: 1600, h: 0.52, a: 0.47, Bf: 10.5, Br: 11.5, mu: 1.05, assist: 2.2 };
    const m = q.m, a = L * q.a;
    return { kind: kind, L: L, a: a, h: q.h, m: m, Iz: m * 0.36 * L * L, mu: q.mu * (grip || 1), Bf: q.Bf, Br: q.Br, snow: false, assist: q.assist };
  }
  root.WCPhys = { step: step, params: params, tyre: tyre };
})(typeof window !== "undefined" ? window : globalThis);
