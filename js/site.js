// Small behaviors for the site. Nothing here is required to read the pages.
(function () {
  var root = document.documentElement;

  // ---- Dark mode. The choice is remembered in this browser only. ----
  var modeBtn = document.querySelector(".mode-toggle");
  // ---- Night sky: in dark mode the page sits on a field of stars.
  //      Everything is drawn here, not a photo: a deep blue sky with a soft glowing band,
  //      many faint stars, some bright ones that glow and twinkle, and now and
  //      then a shooting star. ----
  var sky = null, skyBack = null, skyFaint = [], skyBright = [], skyRun = 0, skyLast = 0, shoot = null, nextShoot = 0;
  var skyPainted = "", skyStill = false;
  function skyRandom(seed) {                 // the same sky on every page and every visit
    return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  }
  function makeStars() {
    var rnd = skyRandom(20261226), i, tint;
    function color() { tint = rnd(); return tint > 0.8 ? "174,203,255" : tint < 0.14 ? "255,224,178" : "255,255,255"; }
    for (i = 0; i < 1500; i++) skyFaint.push({ x: rnd(), y: rnd(), r: 0.4 + rnd() * 0.7, a: 0.2 + rnd() * 0.42, c: color() });
    for (i = 0; i < 150; i++) skyBright.push({ x: rnd(), y: rnd(), r: 0.9 + rnd() * 0.9, a: 0.5 + rnd() * 0.32,
      s: 0.5 + rnd() * 1.6, p: rnd() * 6.28, c: color(), cross: rnd() > 0.82 });
  }
  // The sky's size comes from its own box on the page, which the stylesheet
  // makes as tall as the window ever gets. On a phone the window's height
  // changes all the time as the address bar slides in and out, and following
  // that meant redrawing (and using up memory) on every scroll.
  function skyBox() {
    var r = sky.getBoundingClientRect();
    return [Math.round(r.width) || window.innerWidth, Math.round(r.height) || window.innerHeight];
  }
  function paintBack(w, h, ratio) {          // the part that never moves, drawn once per window size
    var i;
    sky.width = Math.round(w * ratio); sky.height = Math.round(h * ratio);
    // One spare canvas, made once and reused. Making a new one for every size
    // change could use up a phone's memory and crash the page.
    if (!skyBack) skyBack = document.createElement("canvas");
    skyBack.width = sky.width; skyBack.height = sky.height;
    var c = skyBack.getContext("2d");
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    var g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#02040b"); g.addColorStop(0.55, "#070c1c"); g.addColorStop(1, "#0e1430");
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    var rnd = skyRandom(77), far = Math.max(w, h);
    for (i = 0; i < 8; i++) {                 // a soft band of light from lower left to upper right
      var t = i / 7, x = w * (0.02 + 0.96 * t), y = h * (0.86 - 0.72 * t) + (rnd() - 0.5) * h * 0.14, r = far * (0.2 + rnd() * 0.14);
      var glow = c.createRadialGradient(x, y, 0, x, y, r);
      glow.addColorStop(0, i % 2 ? "rgba(92,112,210,0.08)" : "rgba(150,100,200,0.06)");
      glow.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = glow; c.fillRect(0, 0, w, h);
    }
    // A halo in the middle ties the sky together: a soft tilted glow, like a
    // galaxy seen at an angle, with a faint ring around it.
    var R = Math.min(w * 0.46, h * 0.8);
    c.save();
    c.translate(w / 2, h * 0.47); c.rotate(-0.32); c.scale(1, 0.46);
    var halo = c.createRadialGradient(0, 0, 0, 0, 0, R);
    halo.addColorStop(0, "rgba(200,208,255,0.20)");
    halo.addColorStop(0.16, "rgba(150,160,245,0.10)");
    halo.addColorStop(0.46, "rgba(110,115,220,0.03)");
    halo.addColorStop(0.64, "rgba(160,170,255,0.075)");
    halo.addColorStop(0.76, "rgba(150,160,255,0.025)");
    halo.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = halo; c.fillRect(-R, -R, R * 2, R * 2);
    c.restore();
    var n = Math.min(skyFaint.length, Math.round(w * h / 1500));
    for (i = 0; i < n; i++) {
      var st = skyFaint[i];
      c.fillStyle = "rgba(" + st.c + "," + st.a + ")";
      c.beginPath(); c.arc(st.x * w, st.y * h, st.r, 0, 6.2832); c.fill();
    }
  }
  function drawSky(time) {
    if (!sky || sky.hidden) return;
    var ratio = Math.min(window.devicePixelRatio || 1, 2), box = skyBox(), w = box[0], h = box[1], i;
    var key = w + "x" + h + "@" + ratio, fresh = key !== skyPainted;
    if (skyStill && !fresh) return;           // a still sky is drawn once per size
    if (fresh) { paintBack(w, h, ratio); skyPainted = key; }
    if (skyStill) time = 0;
    var c = sky.getContext("2d");
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(skyBack, 0, 0);
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    var t = time / 1000, n = Math.min(skyBright.length, Math.round(w * h / 15000));
    for (i = 0; i < n; i++) {
      var st = skyBright[i], a = st.a * (0.6 + 0.4 * Math.sin(t * st.s + st.p)), x = st.x * w, y = st.y * h, halo = st.r * 5;
      var g = c.createRadialGradient(x, y, 0, x, y, halo);
      g.addColorStop(0, "rgba(" + st.c + "," + (a * 0.4) + ")"); g.addColorStop(1, "rgba(" + st.c + ",0)");
      c.fillStyle = g; c.fillRect(x - halo, y - halo, halo * 2, halo * 2);
      c.fillStyle = "rgba(" + st.c + "," + a + ")";
      c.beginPath(); c.arc(x, y, st.r, 0, 6.2832); c.fill();
      if (st.cross) {                         // a few stars get a small four-point sparkle
        var len = st.r * 7 * (0.7 + 0.3 * Math.sin(t * st.s + st.p));
        c.strokeStyle = "rgba(" + st.c + "," + (a * 0.5) + ")"; c.lineWidth = 0.6;
        c.beginPath(); c.moveTo(x - len, y); c.lineTo(x + len, y); c.moveTo(x, y - len); c.lineTo(x, y + len); c.stroke();
      }
    }
    if (skyStill) {                           // nothing moves, so give the spare canvas's memory back
      skyBack.width = skyBack.height = 0;
    } else if (shoot) {                       // a shooting star: a short bright streak with a fading tail
      var k = (time - shoot.t0) / 900;
      if (k >= 1) shoot = null;
      else {
        var hx = shoot.x + shoot.dx * k, hy = shoot.y + shoot.dy * k, tx = hx - shoot.dx * 0.22, ty = hy - shoot.dy * 0.22;
        var tail = c.createLinearGradient(tx, ty, hx, hy), fade = Math.sin(k * 3.1416);
        tail.addColorStop(0, "rgba(255,255,255,0)"); tail.addColorStop(1, "rgba(255,255,255," + (0.65 * fade) + ")");
        c.strokeStyle = tail; c.lineWidth = 1.4; c.lineCap = "round";
        c.beginPath(); c.moveTo(tx, ty); c.lineTo(hx, hy); c.stroke();
      }
    } else if (time > nextShoot) {
      if (nextShoot) shoot = { t0: time, x: w * (0.1 + Math.random() * 0.6), y: h * Math.random() * 0.4, dx: w * 0.32, dy: h * 0.22 };
      nextShoot = time + 12000 + Math.random() * 14000;
    }
  }
  function skyLoop(time) {
    if (!sky || sky.hidden) { skyRun = 0; return; }
    if (!document.hidden && time - skyLast > 32) { skyLast = time; drawSky(time); }
    skyRun = requestAnimationFrame(skyLoop);
  }
  function setSky(on) {
    if (on && !sky) {
      sky = document.createElement("canvas");
      sky.className = "sky"; sky.setAttribute("aria-hidden", "true");
      document.body.insertBefore(sky, document.body.firstChild);
      makeStars();
      // On phones and tablets, and for anyone who asked their device for less
      // motion, the sky is a still picture: no twinkling, nothing running.
      skyStill = !!(window.matchMedia && (window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
                                          window.matchMedia("(pointer: coarse)").matches));
      window.addEventListener("resize", function () { drawSky(performance.now()); });
    }
    if (!sky) return;
    sky.hidden = !on;
    if (!on) return;
    skyPainted = "";                           // draw it fresh each time it is switched on
    drawSky(0);
    if (!skyStill && !skyRun) skyRun = requestAnimationFrame(skyLoop);
  }

  function paintMode() {
    var on = root.classList.contains("dark");
    setSky(on);
    modeBtn.setAttribute("aria-pressed", on ? "true" : "false");
    modeBtn.textContent = on ? "Light mode" : "Dark mode";
  }
  if (modeBtn) {
    modeBtn.addEventListener("click", function () {
      root.classList.toggle("dark");
      try {
        localStorage.setItem("dark-mode", root.classList.contains("dark") ? "1" : "0");
      } catch (e) {}
      paintMode();
    });
    paintMode();
  }

  // ---- 3D models: show "loading" until each one is ready. ----
  function watch(mv) {
    var status = mv.parentElement.querySelector(".mv-status");
    if (!status) return;
    mv.addEventListener("load", function () { status.classList.add("done"); });
    mv.addEventListener("error", function () {
      status.classList.remove("done");
      status.textContent = "3D model could not load";
    });
    // The 3D viewer comes from another site. If it never arrives, stop saying
    // "loading": the still picture stays, or the box says what happened.
    setTimeout(function () {
      if (window.customElements && window.customElements.get("model-viewer")) return;
      var hint = mv.parentElement.querySelector(".hint");
      if (hint) hint.hidden = true;
      if (mv.getAttribute("poster")) status.classList.add("done");
      else status.textContent = "3D model could not load";
    }, 12000);
  }
  Array.prototype.forEach.call(document.querySelectorAll("model-viewer"), watch);

  // ---- Project pages: tabs swap the model, and zoom only works after you
  //      click the model, so scrolling the page never gets stuck on it. ----
  var viewer = document.querySelector(".viewer model-viewer");
  if (viewer) {
    var status = viewer.parentElement.querySelector(".mv-status");
    Array.prototype.forEach.call(document.querySelectorAll(".tabs button"), function (btn) {
      btn.addEventListener("click", function () {
        if (btn.getAttribute("aria-selected") === "true") return;
        Array.prototype.forEach.call(btn.parentElement.children, function (b) {
          b.setAttribute("aria-selected", b === btn ? "true" : "false");
        });
        var running = window.customElements && window.customElements.get("model-viewer");
        var still = btn.getAttribute("data-poster");
        // Show the new model's still picture right away, then the model when it arrives.
        viewer.style.backgroundImage = still ? "url(" + still + ")" : "none";
        if (still) viewer.setAttribute("poster", still); else viewer.removeAttribute("poster");
        viewer.setAttribute("alt", "3D model: " + btn.textContent);
        if (!running) return;              // no 3D viewer: the still picture is the answer
        if (status) { status.textContent = "loading 3D model"; status.classList.remove("done"); }
        if (still && viewer.showPoster) viewer.showPoster();
        viewer.setAttribute("src", btn.getAttribute("data-src"));
      });
    });
    viewer.addEventListener("load", function () { if (viewer.dismissPoster) viewer.dismissPoster(); });
    viewer.addEventListener("pointerdown", function () { viewer.removeAttribute("disable-zoom"); });
    viewer.addEventListener("pointerleave", function () { viewer.setAttribute("disable-zoom", ""); });
  }

  // ---- Photo viewer: click a photo and it fills the page, with its caption
  //      underneath. Arrow keys, the side buttons, or a swipe move to the next. ----
  var shots = Array.prototype.slice.call(document.querySelectorAll(".gallery .shot, .inline-fig .shot-link"));
  if (shots.length) {
    var box = document.createElement("div");
    box.className = "lightbox";
    box.hidden = true;
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", "Photo viewer");
    var touch = window.matchMedia && window.matchMedia("(hover: none)").matches;
    var many = shots.length > 1;
    box.innerHTML =
      '<button type="button" class="lb-btn lb-close" aria-label="Close">&times;</button>' +
      (many ? '<button type="button" class="lb-btn lb-prev" aria-label="Previous photo">&lsaquo;</button>' +
              '<button type="button" class="lb-btn lb-next" aria-label="Next photo">&rsaquo;</button>' : '') +
      '<div class="lb-stage"><img alt="" /></div>' +
      '<div class="lb-foot"><p class="lb-cap"></p><p class="lb-help"><span class="lb-count"></span>' +
      (touch ? "tap to close" + (many ? ", swipe for the next photo" : "")
             : "click or Esc to close" + (many ? ", arrow keys for the next photo" : "")) + '</p></div>';
    document.body.appendChild(box);
    var big = box.querySelector("img");
    var cap = box.querySelector(".lb-cap");
    var count = box.querySelector(".lb-count");
    var closeBtn = box.querySelector(".lb-close");
    var at = 0, cameFrom = null;

    function show(i) {
      at = (i + shots.length) % shots.length;
      var shot = shots[at], small = shot.querySelector("img"), full = shot.getAttribute("href"), mine = at;
      // A small photo is only enlarged a little, so it never turns blurry.
      var side = parseInt(shot.getAttribute("data-l"), 10) || 0;
      big.style.maxWidth = big.style.maxHeight = side ? Math.round(side * 1.6) + "px" : "";
      // The small copy is already loaded, so it shows at once. The full photo
      // replaces it as soon as it has arrived. Both fill the same space, so
      // nothing jumps.
      big.src = small.currentSrc || small.src;
      big.alt = small.alt;
      cap.textContent = shot.getAttribute("data-cap") || "";
      count.textContent = many ? (at + 1) + " / " + shots.length + "  \u00b7  " : "";
      var loader = new Image();
      loader.onload = function () { if (!box.hidden && at === mine) big.src = full; };
      loader.src = full;
      if (box.hidden) {
        cameFrom = document.activeElement;
        box.hidden = false;
        root.style.overflow = "hidden";     // the page behind stays still
        closeBtn.focus();
      }
    }
    function close() {
      box.hidden = true;
      root.style.overflow = "";
      if (cameFrom && cameFrom.focus) cameFrom.focus();
    }
    shots.forEach(function (a, i) {
      a.addEventListener("click", function (e) { e.preventDefault(); show(i); });
    });
    if (many) {
      box.querySelector(".lb-prev").addEventListener("click", function (e) { e.stopPropagation(); show(at - 1); });
      box.querySelector(".lb-next").addEventListener("click", function (e) { e.stopPropagation(); show(at + 1); });
    }
    var down = null, swiped = false;
    box.addEventListener("touchstart", function (e) {
      swiped = false;
      // One finger only, and not while zoomed in: those moves belong to zooming.
      var zoomed = window.visualViewport && window.visualViewport.scale > 1.05;
      down = (e.touches.length === 1 && !zoomed) ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    }, { passive: true });
    box.addEventListener("touchend", function (e) {
      if (!down) return;
      var dx = e.changedTouches[0].clientX - down.x, dy = e.changedTouches[0].clientY - down.y;
      down = null;
      // A swipe is clearly sideways: far enough, and much more across than up or down.
      if (many && Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy)) { swiped = true; show(at + (dx < 0 ? 1 : -1)); }
    });
    box.addEventListener("click", function () {
      if (swiped) { swiped = false; return; }
      close();
    });
    document.addEventListener("keydown", function (e) {
      if (box.hidden) return;
      if (e.key === "Escape") close();
      if (many && e.key === "ArrowRight") show(at + 1);
      if (many && e.key === "ArrowLeft") show(at - 1);
    });
  }
})();

// Home page: the BIOBUZZ card shows our own 3D robot. Its scripts and model
// load only when the card is close to the screen. The picture stays if not.
(function () {
  var stage = document.querySelector(".robot-stage");
  if (!stage || !window.IntersectionObserver || !window.fetch) return;
  var started = false;
  function load(list, done) {
    if (!list.length) return done();
    var el = document.createElement("script");
    el.src = list[0];
    el.onload = function () { load(list.slice(1), done); };
    document.body.appendChild(el);
  }
  var watch = new IntersectionObserver(function (entries) {
    if (started || !entries[entries.length - 1].isIntersecting) return;
    started = true;
    watch.disconnect();
    load(stage.getAttribute("data-scripts").split(","), function () {
      if (!window.GEARBOX_3D) return;
      window.GEARBOX_3D.create(stage, {
        model: stage.getAttribute("data-model"), version: stage.getAttribute("data-v"),
        kind: "robot", card: true, cut: false,
        label: "3D model of the BIOBUZZ robot, slowly turning"
      });
    });
  }, { rootMargin: "600px" });
  watch.observe(stage);
})();

// The small clip by the intro stays still for people who ask for less motion.
(function () {
  var clip = document.querySelector(".reel video");
  if (!clip) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    clip.removeAttribute("autoplay");
    clip.pause();
  }
})();
