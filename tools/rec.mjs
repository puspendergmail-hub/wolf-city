// Films gameplay clips for promo videos on a GitHub runner: the game is stepped 1/30 s per frame and each frame is saved.
import { chromium } from "playwright";
import fs from "fs";
const clips = JSON.parse(fs.readFileSync("tools/rec.json", "utf8"));
fs.mkdirSync("rec", { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const T_START = Date.now();
const log = [];
page.on("console", (m) => { if (m.type() !== "log") log.push(m.type() + ": " + m.text()); });
page.on("pageerror", (e) => log.push("PAGEERROR: " + e.message));
await page.goto("http://localhost:8080/index.html?hud=0", { timeout: 180000 });
await page.waitForFunction(() => window.WC_DEBUG, null, { timeout: 900000 });
await page.waitForTimeout(10000);
await page.evaluate(() => { try { window.WC_DEBUG.finishIntro(); } catch (e) {} try { window.WC_DEBUG.hideMenu(); } catch (e) {} });
const ss = (t) => t * t * (3 - 2 * t);
for (const c of clips) {
  const t0 = Date.now();
  try {
    fs.mkdirSync("rec/" + c.name, { recursive: true });
    await page.evaluate((c) => {
      window.WC_REC = false; window.WC_DEBUG.auto(null);
      try { window.WC_DEBUG.finishIntro(); } catch (e) {} try { window.WC_DEBUG.hideMenu(); } catch (e) {}
      window.WC_DEBUG.respawn({ x: c.car[0], z: c.car[1], heading: c.car[2] || 0 });
      window.WC_CAM = c.cam || null; window.WC_DEBUG.stream();
    }, c);
    await page.evaluate((h) => { const e = document.getElementById('hudHide'); if (e) e.disabled = !!h; }, !!c.hud);
    if (c.js) await page.evaluate(c.js);
    await page.waitForTimeout(c.warm || 12000);
    await page.evaluate((c) => { try { window.WC_DEBUG.hideMenu(); } catch (e) {} window.WC_DEBUG.respawn({ x: c.car[0], z: c.car[1], heading: c.car[2] || 0 }); }, c);
    await page.waitForTimeout(2000);
    if (c.auto) await page.evaluate(c.auto);
    if (c.pre) { await page.evaluate((n) => { window.WC_REC = true; window.WC_DEBUG.step(n, 1 / 30); }, c.pre); }
    await page.evaluate(() => { window.WC_REC = true; });
    const snd = [];
    for (let f = 0; f < c.frames; f++) {
      if (Date.now() - T_START > 125 * 60000) { log.push("time budget reached at " + c.name + " frame " + f); break; }
      const sv = await page.evaluate(([c, f]) => {
        if (c.inp) c.inp.forEach(function (q) { if (q[0] === f) Object.assign(window.WC_DEBUG.input, q[1]); });
        if (c.ev) c.ev.forEach(function (q) { if (q[0] === f) { try { (0, eval)(q[1]); } catch (e) { console.warn('ev', e.message); } } });
        if (c.cam && c.cam2) { const t = f / Math.max(1, c.frames - 1), k = t * t * (3 - 2 * t); window.WC_CAM = c.cam.map((v, i) => v + (c.cam2[i] - v) * k); }
        if (c.orbit) { const o = c.orbit, a = o[4] + f * o[5]; window.WC_CAM = [o[0] + Math.sin(a) * o[3], o[2], o[1] + Math.cos(a) * o[3], o[0], o[6], o[1]]; }
        window.WC_DEBUG.step(1, 1 / 30);
        return window.WC_SND ? window.WC_SND() : null;
      }, [c, f]);
      snd.push(sv); if (f % 30 === 0) fs.writeFileSync("rec/" + c.name + "/snd.json", JSON.stringify(snd));
      await page.screenshot({ path: "rec/" + c.name + "/" + String(f).padStart(4, "0") + ".jpg", type: "jpeg", quality: 88, timeout: 120000 });
    }
    fs.writeFileSync("rec/" + c.name + "/snd.json", JSON.stringify(snd));
    const st = await page.evaluate(() => window.WC_DEBUG.state());
    log.push("CLIP " + c.name + " ok in " + Math.round((Date.now() - t0) / 1000) + "s " + JSON.stringify(st));
  } catch (e) { log.push("CLIP FAILED " + c.name + ": " + e.message); }
  await page.evaluate(() => { window.WC_REC = false; try { window.WC_DEBUG.auto(null); } catch (e) {} });
}
fs.writeFileSync("rec/console.txt", log.join("\n"));
await browser.close();
