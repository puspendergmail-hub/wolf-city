// Google AdMob ads (only inside the Android app; in a browser nothing happens).
// - Banner: only on the main menu screen, a plain 320x50 banner at the top centre (no black side bars, away from the
//   BUY buttons at the bottom), never while driving or walking.
// - Interstitial: at a natural break, when a mission ends, at most once every 4 minutes.
// - Rewarded: the player chooses to watch an ad to double a mission reward.
// The TEST app uses Google's test ads (window.WC_PROD is not set there); the Play Store build uses the real ad units.
(function () {
  const IDS = {
    banner: "ca-app-pub-4223786772417701/5282364103",
    interstitial: "ca-app-pub-4223786772417701/3004373487",
    rewarded: "ca-app-pub-4223786772417701/1699030671",
  };
  const TESTING = !window.WC_PROD;
  const A = { ready: false, bannerOn: false, lastInter: Date.now(), interReady: false, rewardReady: false };
  function plugin() { try { return window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() && window.Capacitor.Plugins && window.Capacitor.Plugins.AdMob; } catch (e) { return null; } }
  function log(m) { try { console.log("[ads] " + m); } catch (e) { /* */ } }

  async function init() {
    const ad = plugin(); if (!ad) return;
    try {
      await ad.initialize({ initializeForTesting: TESTING });
      // consent form for players in Europe / UK (Google's own form); elsewhere it does nothing
      try {
        const info = await ad.requestConsentInfo();
        if (info && info.isConsentFormAvailable && info.status === "REQUIRED") await ad.showConsentForm();
      } catch (e) { log("consent " + e); }
      A.ready = true;
      prepInter(); prepReward();
      if (A.wantBanner) showBanner();
    } catch (e) { log("init " + e); }
  }
  function prepInter() {
    const ad = plugin(); if (!ad || !A.ready) return;
    ad.prepareInterstitial({ adId: IDS.interstitial, isTesting: TESTING }).then(function () { A.interReady = true; }).catch(function (e) { A.interReady = false; log("inter " + e); });
  }
  function prepReward() {
    const ad = plugin(); if (!ad || !A.ready) return;
    ad.prepareRewardVideoAd({ adId: IDS.rewarded, isTesting: TESTING }).then(function () { A.rewardReady = true; }).catch(function (e) { A.rewardReady = false; log("reward " + e); });
  }
  function showBanner() {
    A.wantBanner = true;
    const ad = plugin(); if (!ad || !A.ready || A.bannerOn) return;
    A.bannerOn = true;
    ad.showBanner({ adId: IDS.banner, adSize: "BANNER", position: "TOP_CENTER", margin: 0, isTesting: TESTING }).catch(function (e) { A.bannerOn = false; log("banner " + e); });
  }
  function hideBanner() {
    A.wantBanner = false;
    const ad = plugin(); if (!ad || !A.bannerOn) return;
    A.bannerOn = false;
    ad.removeBanner().catch(function () { /* */ });
  }
  // a break in play (mission over): show a full-screen ad if one is loaded and the last was over 4 minutes ago
  function breakAd(done) {
    const ad = plugin();
    if (!ad || !A.ready || !A.interReady || Date.now() - A.lastInter < 240000) { if (done) done(); return; }
    A.interReady = false; A.lastInter = Date.now();
    ad.showInterstitial().then(function () { prepInter(); if (done) done(); }).catch(function () { prepInter(); if (done) done(); });
  }
  function canReward() { return !!(plugin() && A.ready && A.rewardReady); }
  // the player asked to watch an ad; onReward runs only when Google reports the reward was earned
  function rewardAd(onReward) {
    const ad = plugin(); if (!canReward()) return false;
    A.rewardReady = false;
    let got = false;
    let h = null;
    try { h = ad.addListener("onRewardedVideoAdReward", function () { got = true; }); } catch (e) { /* */ }
    ad.showRewardVideoAd().then(function (item) {
      if (got || (item && item.amount)) onReward();
    }).catch(function (e) { log("show reward " + e); }).finally(function () {
      try { if (h && h.then) h.then(function (x) { x.remove(); }); else if (h && h.remove) h.remove(); } catch (e) { /* */ }
      prepReward();
    });
    return true;
  }
  window.WC_ADS = { showBanner: showBanner, hideBanner: hideBanner, breakAd: breakAd, rewardAd: rewardAd, canReward: canReward };
  if (document.readyState === "complete") setTimeout(init, 4000); else window.addEventListener("load", function () { setTimeout(init, 4000); });
})();
