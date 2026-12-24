// Wolf City: language (English / Hindi). The game is written in English; when Hindi is chosen every
// piece of on-screen text that has a translation here is swapped as soon as it appears.
(function () {
  const HI = {
    // buttons on screen
    "DRIVE 🚗": "चलाओ 🚗", "EXIT 🚶": "बाहर 🚶", "GET OUT 🚶": "उतरो 🚶", "PASSENGER 💺": "सवारी सीट 💺", "PASSENGER": "सवारी",
    "DRIVER SEAT 🚗": "ड्राइवर सीट 🚗", "PASSENGER SEAT 💺": "सवारी सीट 💺", "RIDE 🚕": "सवारी 🚕", "METRO 🚇": "मेट्रो 🚇",
    "BOARD ✈": "प्लेन में चढ़ो ✈", "EXIT ✈": "प्लेन से उतरो ✈", "SIT 💺": "बैठो 💺", "STAND 🚶": "खड़े हो 🚶", "MALL 🛍": "मॉल 🛍",
    "EXIT 🚪": "बाहर 🚪", "BANK 🏦": "बैंक 🏦", "FLY 🚁": "उड़ाओ 🚁", "TANK 🪖": "टैंक 🪖", "TRUCK 🚚": "ट्रक 🚚", "⏩ SKIP": "⏩ आगे", "SLEEP 😴": "सो जाओ 😴", "HOTEL 🏨": "होटल 🏨", "LIFT 🛗": "लिफ़्ट 🛗", "😴 Sleeping...": "😴 सो रहे हैं...", "☀️ Good morning!": "☀️ सुप्रभात!", "🛗 Lift": "🛗 लिफ़्ट", "Roof · helipad": "छत · हेलीपैड", "Rooms floor": "कमरों वाला फ़्लोर", "Lobby": "लॉबी", "GO": "चलो", "🏦 Bank account": "🏦 बैंक खाता",
    "ENTER": "अंदर", "EXIT": "बाहर", "FIRE": "फ़ायर", "JUMP": "कूदो", "DRIFT": "ड्रिफ़्ट", "BUY": "ख़रीदो", "START": "शुरू",
    "Play": "खेलो", "Shop": "दुकान", "Menu": "मेन्यू", "Retry": "फिर से", "Next ▶": "अगला ▶", "New": "नया", "FREE": "मुफ़्त",
    "OFFERS": "ऑफ़र", "SEASON": "सीज़न", "Player": "खिलाड़ी", "Quality": "क्वालिटी", "Tap to skip ▶": "छोड़ने के लिए टैप करें ▶",
    "📱 Phone": "📱 फ़ोन", "🛡 Safe zone": "🛡 सुरक्षित इलाका", "NEW CITY": "नया शहर", "Offline": "ऑफ़लाइन",
    "CARS": "कारें", "CLOTHES": "कपड़े", "GARAGE": "गैराज", "SHOP": "दुकान", "Buy new cars": "नई कारें ख़रीदें",
    "Change, modify and repair your car": "कार बदलें, सजाएँ और ठीक करें", "Guns and ammo are sold here": "यहाँ हथियार और गोलियाँ मिलती हैं",
    "New clothes, male or female look": "नए कपड़े, लड़का या लड़की",
    // menus and windows
    "⚙️ Settings": "⚙️ सेटिंग्स", "🎁 Crates": "🎁 बक्से", "🏁 Garage": "🏁 गैराज", "🏠 Real Estate": "🏠 प्रॉपर्टी", "🏦 Wolf Central Bank": "🏦 वुल्फ़ सेंट्रल बैंक",
    "👕 Wardrobe": "👕 अलमारी", "📅 Daily Reward": "📅 रोज़ का इनाम", "🔧 Modify Car": "🔧 कार सजाओ", "🚗 Wolf Motors": "🚗 वुल्फ़ मोटर्स", "🛒 Shop": "🛒 दुकान",
    "Graphics": "ग्राफ़िक्स", "Sound": "आवाज़", "Time of day": "दिन का समय", "Weather": "मौसम", "Language": "भाषा", "Reset progress": "सब मिटाओ",
    "Auto": "अपने-आप", "Day": "दिन", "Night": "रात", "Clear": "साफ़", "Rain": "बारिश", "ON": "चालू", "OFF": "बंद", "RESET": "मिटाओ",
    "Cash": "नक़द", "Bank balance": "बैंक में जमा", "Deposit": "जमा करो", "Withdraw": "निकालो", "ALL": "सब",
    "safe from police fines · 2% interest a day": "पुलिस जुर्माने से सुरक्षित · रोज़ 2% ब्याज",
    "Free Ride": "खुली सैर", "Story": "कहानी", "Crime": "क्राइम", "Parking": "पार्किंग", "Skill Tests": "हुनर टेस्ट", "Races": "रेस",
    "MISSION PASSED": "मिशन पूरा", "MISSION FAILED": "मिशन फ़ेल", "Time's up": "समय ख़त्म", "Busted by the police": "पुलिस ने पकड़ लिया",
    "Player": "खिलाड़ी", "Boy": "लड़का", "Soldier": "सैनिक", "Character": "किरदार", "Male": "पुरुष", "Female": "महिला",
    // messages
    "Not enough gold": "सोना कम है", "Not enough diamonds": "हीरे कम हैं", "Not enough diamonds 💎": "हीरे कम हैं 💎", "Stop the car first": "पहले कार रोको",
    "Your car is here": "आपकी कार आ गई", "Car repaired 🔧": "कार ठीक हो गई 🔧", "Car wrecked! Tap Repair.": "कार टूट गई! Repair दबाओ।",
    "Car back on the road 🚗": "कार वापस सड़क पर 🚗", "Your car is sinking! 🌊": "कार डूब रही है! 🌊", "The water is too deep!": "पानी बहुत गहरा है!",
    "Radio off": "रेडियो बंद", "Wait for the next station": "अगले स्टेशन का इंतज़ार करो", "Metro: wait for the next station to get out": "मेट्रो: उतरने के लिए अगले स्टेशन का इंतज़ार करो",
    "🚇 Next station...": "🚇 अगला स्टेशन...", "Walk to a seat row": "सीटों तक चलो", "Welcome on board ✈ Find a seat or visit the cockpit": "स्वागत है ✈ सीट पर बैठो या कॉकपिट देखो",
    "Welcome to Wolf Mall 🛍": "वुल्फ़ मॉल में स्वागत है 🛍", "No cash to deposit": "जमा करने को नक़द नहीं", "Nothing in the bank": "बैंक में कुछ नहीं",
    "🚨 The alarm went off! Escape!": "🚨 अलार्म बज गया! भागो!", "Reload...": "लोड हो रहा...", "Out of ammo! Go to the Gun Shop": "गोलियाँ ख़त्म! हथियार की दुकान जाओ",
    "No shooting in the safe zone 🛡": "सुरक्षित इलाके में गोली नहीं 🛡", "🚁 Drone mode": "🚁 ड्रोन मोड", "🚗 Your car has arrived!": "🚗 आपकी कार आ गई!",
    "⚠ Army Base! Restricted area - leave now": "⚠ आर्मी बेस! यहाँ आना मना है - तुरंत निकलो", "Your car can't reach here, go to an open area": "कार यहाँ नहीं आ सकती, खुली जगह जाओ",
    "🚕 Pick up the passenger (yellow circle)": "🚕 सवारी उठाओ (पीला घेरा)", "Lose the police first!": "पहले पुलिस से बचो!",
    "Helicopter: ▲ ▼ to go up and down, steer to turn, gas to fly forward": "हेलीकॉप्टर: ▲ ▼ से ऊपर-नीचे, मोड़ने के लिए स्टीयरिंग, आगे के लिए गैस",
    "Tank: slow but heavy 🪖": "टैंक: धीमा पर भारी 🪖", "Army truck 🚚": "आर्मी ट्रक 🚚", "Choose your language": "अपनी भाषा चुनें"
  };
  const PRE = [["Arrived: ", "पहुँच गए: "], ["Radio: ", "रेडियो: "], ["🚔 BUSTED! Fine: ", "🚔 पकड़े गए! जुर्माना: "], ["🚕 Taking a cab to ", "🚕 टैक्सी से जा रहे हैं: "],
    ["🚚 Car arriving: ", "🚚 कार आ रही है: "], ["Passenger on board! Drive to ", "सवारी बैठ गई! गाड़ी चलाओ: "], ["🏦 Interest paid: ", "🏦 ब्याज मिला: "],
    ["Quality: ", "क्वालिटी: "], ["Player: ", "खिलाड़ी: "], ["Congratulations! ", "बधाई हो! "], ["🚨 Police! ", "🚨 पुलिस! "]];
  let on = false, obs = null;
  function tr(t) {
    if (!t) return t;
    const k = t.trim(); if (!k || k.length > 160 || /^[\d\s.,:%+\-/₹$]*$/.test(k)) return t;   // numbers (speed, gold, timers) need no work
    if (HI[k]) return t.replace(k, HI[k]);
    for (let i = 0; i < PRE.length; i++) if (k.indexOf(PRE[i][0]) === 0) return t.replace(PRE[i][0], PRE[i][1]);
    return t;
  }
  function walk(n) {
    if (n.nodeType === 3) { const v = tr(n.data); if (v !== n.data) n.data = v; return; }
    if (n.nodeType !== 1 || n.tagName === "SCRIPT" || n.tagName === "STYLE" || n.tagName === "CANVAS") return;
    for (let c = n.firstChild; c; c = c.nextSibling) walk(c);
  }
  function start() {
    if (on) return; on = true;
    walk(document.body);
    obs = new MutationObserver(function (list) {
      if (list.length > 400) list = list.slice(0, 400);
      for (let i = 0; i < list.length; i++) {
        const m = list[i];
        if (m.type === "characterData") walk(m.target);
        else for (let j = 0; j < m.addedNodes.length; j++) walk(m.addedNodes[j]);
      }
    });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  window.WC_LANG = {
    get: function () { try { return localStorage.getItem("wc_lang"); } catch (e) { return null; } },
    set: function (l) { try { localStorage.setItem("wc_lang", l); } catch (e) { /* */ } if (l === "hi") start(); else if (on) location.reload(); },
    tr: tr,
    // first start: a small window to pick the language
    ask: function (done) {
      if (document.getElementById("langPick")) return;
      const d = document.createElement("div");
      d.id = "langPick";
      const host = document.getElementById("wrap") || document.body;
      d.style.cssText = "position:" + (host === document.body ? "fixed" : "absolute") + ";left:0;top:0;width:100%;height:100%;z-index:2147483000;touch-action:manipulation;background:rgba(8,12,18,.92);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;font-family:sans-serif;color:#fff";
      d.innerHTML = "<div style='font:800 22px sans-serif'>Choose your language · अपनी भाषा चुनें</div>" +
        "<div style='display:flex;gap:16px'><button data-l='en' style='font:800 20px sans-serif;padding:14px 30px;border-radius:14px;border:0;background:#f0b429'>English</button>" +
        "<button data-l='hi' style='font:800 20px sans-serif;padding:14px 30px;border-radius:14px;border:0;background:#2f6fd6;color:#fff'>हिंदी</button></div>";
      host.appendChild(d);
      let picked = false;
      const pick = function (l) { if (picked) return; picked = true; try { d.remove(); } catch (e) { /* */ } window.WC_LANG.set(l); if (done) done(l); };
      d.querySelectorAll("button").forEach(function (b) {
        const go = function (e) { if (e) { e.preventDefault(); e.stopPropagation(); } pick(b.dataset.l); };
        b.addEventListener("click", go); b.addEventListener("touchend", go, { passive: false }); b.addEventListener("pointerup", go);
      });
      d.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
      setTimeout(function () { if (!picked && d.isConnected) pick("en"); }, 25000);   // never stay stuck here
    }
  };
  if (window.WC_LANG.get() === "hi") { if (document.body) start(); else document.addEventListener("DOMContentLoaded", start); }
  // ask for the language right away, while the game is still downloading (the screen answers touches at once)
  else if (!window.WC_LANG.get() && !navigator.webdriver) { if (document.getElementById("wrap")) window.WC_LANG.ask(); else document.addEventListener("DOMContentLoaded", function () { window.WC_LANG.ask(); }); }
})();
