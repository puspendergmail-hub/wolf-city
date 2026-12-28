// Takes screenshots of the game on a GitHub runner (software WebGL) so the look can be checked.
import { chromium } from "playwright";
import fs from "fs";
const cfg = JSON.parse(fs.readFileSync("tools/shots.json", "utf8"));
const shots = Array.isArray(cfg) ? cfg : cfg.shots, START = Array.isArray(cfg) ? "" : (cfg.start || "");   // START: e.g. "?noktx&nobake" for the before-comparison
fs.mkdirSync("out", { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--js-flags=--expose-gc", "--enable-precise-memory-info"] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const log = [];
page.on("console", (m) => log.push(m.type() + ": " + m.text()));
page.on("pageerror", (e) => log.push("PAGEERROR: " + e.message));
if (cfg.watchPct) await page.addInitScript(() => { window.__pct = []; document.addEventListener("DOMContentLoaded", () => { const el = document.getElementById("lpct"); if (!el) return; new MutationObserver(() => { const v = el.textContent; if (window.__pct[window.__pct.length - 1] !== v) window.__pct.push(v); }).observe(el, { childList: true, characterData: true, subtree: true }); }); });
let cdp = null;
if (cfg.profile) { cdp = await page.context().newCDPSession(page); await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 2000 }); await cdp.send("Profiler.start"); }
await page.goto("http://localhost:8080/index.html" + START, { timeout: 180000 });
await page.waitForFunction(() => window.WC_DEBUG, null, { timeout: 900000 });
if (cdp) { const pr = await cdp.send("Profiler.stop"); fs.writeFileSync("out/load.cpuprofile", JSON.stringify(pr.profile)); log.push("PROFILE saved"); }
await page.waitForTimeout(10000);
await page.screenshot({ path: "out/00_lobby.jpg", type: "jpeg", quality: 85, timeout: 180000 }).catch(function (e) { console.log("lobby shot", e.message); });
await page.evaluate(() => { try { window.WC_DEBUG.finishIntro(); } catch (e) {} try { window.WC_DEBUG.hideMenu(); } catch (e) {} });
for (const s of shots) {
  try {
    if (s.dump) {   // save the canvas textures (for the KTX2 copies) into out/baked/
      fs.mkdirSync("out/baked", { recursive: true });
      let meta = []; try { meta = JSON.parse(fs.readFileSync("out/baked/meta.json", "utf8")); } catch (e) { /* */ }
      const have = new Set(meta.map((m) => m.key));
      for (let from = 0; ; from += 8) {
        const r = await page.evaluate(([f, n]) => window.WC_DEBUG.bakeDump(f, n), [from, 8]);
        for (const it of r.items) {
          if (!it.key || have.has(it.key)) continue; have.add(it.key);
          const id = "b" + String(meta.length).padStart(4, "0");
          if (it.ok && it.png) fs.writeFileSync("out/baked/" + id + ".png", Buffer.from(it.png.split(",")[1], "base64"));
          delete it.png; it.id = id; meta.push(it);
        }
        if (from + 8 >= r.total) break;
      }
      fs.writeFileSync("out/baked/meta.json", JSON.stringify(meta, null, 1));
      log.push("DUMP " + s.name + ": " + meta.length + " textures, " + meta.filter((m) => m.ok).length + " can be baked");
      fs.writeFileSync("out/console.txt", log.join("\n"));
      continue;
    }
    if (s.saveB64) {   // save a file a test page produced (base64 in a window variable) into out/
      await page.goto("http://localhost:8080/" + s.saveB64.page, { timeout: 180000 });
      await page.waitForFunction((v) => window[v] || window.ENV_ERR, s.saveB64.v, { timeout: 900000 }).catch(() => {});
      const r = await page.evaluate((v) => ({ b: window[v] || "", err: window.ENV_ERR || "", info: JSON.stringify({ prefilterMs: window.PREFILTER_MS, bytes: window.ENV_BYTES }) }), s.saveB64.v);
      if (r.b) fs.writeFileSync("out/" + s.saveB64.file, Buffer.from(r.b, "base64"));
      log.push("SAVED " + s.saveB64.file + " " + r.info + " " + r.err); fs.writeFileSync("out/console.txt", log.join("\n"));
      continue;
    }
    if (s.page) {   // a separate test page (e.g. the KTX2 side-by-side viewer)
      await page.goto("http://localhost:8080/" + s.page, { timeout: 180000 });
      await page.waitForTimeout(s.wait || 30000);
      if (s.probe) { const r = await page.evaluate(s.probe).then(String).catch((e) => "ERR " + e.message); log.push("PROBE " + s.name + ": " + r); }
      await page.screenshot({ path: "out/" + s.name + ".jpg", type: "jpeg", quality: 92, timeout: 420000 });
      fs.writeFileSync("out/console.txt", log.join("\n"));
      continue;
    }
    if (s.url) {
      await page.goto("http://localhost:8080/index.html" + s.url, { timeout: 180000 });
      await page.waitForFunction(() => window.WC_DEBUG, null, { timeout: 900000 });
      await page.waitForTimeout(10000);
      await page.evaluate(() => { try { window.WC_DEBUG.finishIntro(); } catch (e) {} try { window.WC_DEBUG.hideMenu(); } catch (e) {} });
    }
    await page.evaluate((s) => { if (s.car) window.WC_DEBUG.respawn({ x: s.car[0], z: s.car[1], heading: s.car[2] || 0 }); window.WC_CAM = s.cam || null; window.WC_DEBUG.stream(); if (s.foot) window.WC_DEBUG.exitCar(); }, s);
    if (s.js) await page.evaluate(s.js);
    await page.waitForTimeout(s.wait || 20000);
    if (s.probe) { const r = await Promise.race([page.evaluate(s.probe).then(String).catch((e) => "ERR " + e.message), new Promise((ok) => setTimeout(() => ok("PROBE TIMEOUT"), 60000))]); log.push("PROBE " + s.name + ": " + r); fs.writeFileSync("out/console.txt", log.join("\n")); }
    await page.screenshot({ path: "out/" + s.name + ".jpg", type: "jpeg", quality: 90, timeout: 420000 });
  } catch (e) { log.push("SHOT FAILED " + s.name + ": " + e.message); }
  fs.writeFileSync("out/console.txt", log.join("\n"));
}
fs.writeFileSync("out/console.txt", log.join("\n"));
await browser.close();
