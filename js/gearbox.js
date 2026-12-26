// The animation at the top of the gearbox page and of the BIOBUZZ robot page.
//
// This file runs the simulation and the controls. The 3D picture is drawn by
// js/gearbox3d.js. If a browser cannot do 3D, the flat drawing in this file
// is used instead. Numbers and positions come from js/gearbox-data.js, which
// tools/build.py writes from the gearbox data file. Nothing here is needed
// to read the page.
(function () {
  "use strict";
  var DATA = window.GEARBOX_DATA;
  if (!DATA || !document.createElementNS || !window.requestAnimationFrame) return;

  var NS = "http://www.w3.org/2000/svg";
  var T = DATA.teeth;
  var RPM = DATA.motor.no_load_rpm_theoretical;
  var INK = "#3c3c3a";
  // Two colors carry the state: green is locked, grey is freewheeling. Every
  // state is also written out in words beside the picture.
  var PAL = {
    locked: "#1D9E75", slipping: "#CFCDC5",
    part: "#4A4D53", dark: "#2A2C30", steel: "#B9BEC6", belt: "#1B1C1F",
    wheel: "#E6E7EA", wheelEdge: "#9BA0A8", spoke: "#8A8F97",
    ball: "#F1D97C", ballEdge: "#C8AE4C", stop: "#55585E",
    keep: "#F3F4F6", bad: "#D64545", warn: "#D9920B"
  };
  var reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var query = new URLSearchParams(location.search);        // options used for test pictures

  function el(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function pr(teeth) { return teeth / Math.PI; }            // GT2 pitch radius, mm
  function num(n) { return Math.round(n).toLocaleString("en-US"); }
  function dist(a, b) { return Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1])); }
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }
  function setText(node, text) { if (node && node.textContent !== text) node.textContent = text; }

  // ---------------------------------------------------------------------
  // Geometry (side view: x toward the front of the robot, y up, mm)
  // ---------------------------------------------------------------------
  var S = { M: [DATA.shafts.motor.x, DATA.shafts.motor.y], S1: [DATA.shafts.shaft1.x, DATA.shafts.shaft1.y],
            X: [DATA.shafts.middle.x, DATA.shafts.middle.y], R1: [DATA.shafts.intake1.x, DATA.shafts.intake1.y] };
  DATA.rollers.intake.concat(DATA.rollers.transfer).forEach(function (r) { S[r.id] = [r.x, r.y]; });
  var arm = DATA.rollers.arm;
  S.RA = [S.RS[0] + arm.length * Math.cos(arm.angle_down_rad), S.RS[1] + arm.length * Math.sin(arm.angle_down_rad)];

  function gearPath(n, rPitch, mod) {
    var ro = rPitch + mod, rr = rPitch - 1.25 * mod, p = 2 * Math.PI / n, d = "";
    for (var i = 0; i < n; i++) {
      var a = i * p, q = [[-0.25, rr], [-0.12, ro], [0.12, ro], [0.25, rr]];
      for (var j = 0; j < 4; j++) {
        d += (i === 0 && j === 0 ? "M" : "L") + (q[j][1] * Math.cos(a + q[j][0] * p)).toFixed(3) + "," +
             (q[j][1] * Math.sin(a + q[j][0] * p)).toFixed(3);
      }
    }
    return d + "Z";
  }
  // A closed belt as a line along its pitch line, so its length is the belt's real length.
  function beltPath(c1, r1, c2, r2) {
    var d = dist(c1, c2), ang = Math.atan2(c2[1] - c1[1], c2[0] - c1[0]);
    var b = Math.asin((r2 - r1) / d);
    var nL = ang + Math.PI / 2 + b, nR = ang - Math.PI / 2 - b, pts = [];
    function arc(c, r, from, to) {                          // clockwise: the angle goes down
      while (to > from) to -= 2 * Math.PI;
      var steps = Math.max(8, Math.ceil((from - to) * r / 0.5));
      for (var i = 0; i <= steps; i++) {
        var a = from + (to - from) * i / steps;
        pts.push((c[0] + r * Math.cos(a)).toFixed(3) + "," + (c[1] + r * Math.sin(a)).toFixed(3));
      }
    }
    arc(c2, r2, nL, nR);
    arc(c1, r1, nR, nL);
    return "M" + pts.join("L") + "Z";
  }

  // The ball's center line, as a function of distance s along it.
  var seg = DATA.ball_path.segments;
  var L0 = seg[0].length, L1 = seg[1].length, L2 = seg[2].length, L3 = seg[3].length;
  var TOTAL = L0 + L1 + L2 + L3, S_DRIVE = DATA.ball_path.s_drive, S_TOP = DATA.ball_path.s_top;
  var DMIN = DATA.ball.spacing_mm, BALL_R = DATA.ball.diameter_mm / 2;
  function pathAt(s) {
    if (s < L0) return [seg[0].start[0] - s, seg[0].start[1]];
    s -= L0;
    if (s < L1) return [seg[1].start[0] + seg[1].dir[0] * s, seg[1].start[1] + seg[1].dir[1] * s];
    s -= L1;
    if (s < L2) {
      var a = seg[2].start_angle_rad - s / seg[2].radius;
      return [seg[2].centre[0] + seg[2].radius * Math.cos(a), seg[2].centre[1] + seg[2].radius * Math.sin(a)];
    }
    return [seg[3].start[0], seg[3].start[1] + (s - L2)];
  }
  var STOP_AT = pathAt(S_TOP + BALL_R + 1.5);

  // ---------------------------------------------------------------------
  // The simulation. Speeds are signed: + is clockwise in the side view. A
  // one-way bearing lets its shaft turn clockwise faster than the part on
  // it, never slower. So each shaft takes its fastest clockwise part: max().
  // ---------------------------------------------------------------------
  var ANIM = 7.5;                       // drawn motor speed, rad/s (the real one is about 628)
  var RAMP = 0.35;                      // seconds for the motor to stop or to start
  function solve(wMotor, wBallPush) {
    var gearB = -wMotor * T.motor_gear / T.gear_b;           // gears flip the direction
    var pulleyA = wMotor * T.motor_pulley / T.pulley_a;      // a belt keeps it
    var shaft1 = Math.max(gearB, pulleyA, 0);
    var pulleyC = wMotor * T.motor_pulley / T.pulley_c;
    var middle = Math.max(pulleyC, wBallPush, 0);
    var intake = shaft1 * T.out_pulley / T.intake_pulley;
    var eps = 1e-9;
    return { motor: wMotor, gearB: gearB, pulleyA: pulleyA, shaft1: shaft1, pulleyC: pulleyC,
             middle: middle, intake: intake,
             lockB: shaft1 > eps && gearB >= shaft1 - eps,
             lockA: shaft1 > eps && pulleyA >= shaft1 - eps,
             lockC: middle > eps && pulleyC >= middle - eps };
  }
  function makeSim() {
    var target = -1, wMotor = -ANIM, held = 0, now = solve(wMotor, 0);
    var ang = { motor: 0, gearB: 0, pulleyA: 0, shaft1: 0, pulleyC: 0, middle: 0, intake: 0, beltMotor: 0, beltOut: 0 };
    var balls = [70, -80, -230, -380].map(function (s) { return { s: s, old: s }; });
    function gap(a, b) { return dist(pathAt(a.s), pathAt(b.s)); }
    function step(dt) {
      var dw = ANIM / RAMP * dt;
      wMotor += Math.max(-dw, Math.min(dw, target * ANIM - wMotor));
      // The intake pushes a ball as far as S_DRIVE. Balls behind push the ones
      // ahead. While collecting, nothing passes the stop at S_TOP.
      var pre = solve(wMotor, 0), feeding = pre.lockC, v = pre.intake * 24 * dt, n = balls.length, moved = 0, i, k;
      balls.sort(function (a, b) { return b.s - a.s; });
      balls.forEach(function (b) { b.old = b.s; if (b.s < L0 || feeding || b.s < S_DRIVE || b.s > S_TOP + 1) b.s += v; });
      for (i = n - 1; i > 0; i--) {
        if (balls[i - 1].s < L0) continue;
        k = 0;
        while (gap(balls[i], balls[i - 1]) < DMIN && k++ < 300) balls[i - 1].s += 0.5;
      }
      for (i = 0; i < n; i++) {
        if (!feeding && balls[i].old <= S_TOP + 0.01) balls[i].s = Math.min(balls[i].s, S_TOP);
        if (i > 0) { k = 0; while (gap(balls[i - 1], balls[i]) < DMIN && k++ < 300) balls[i].s -= 0.5; }
        if (balls[i].s > S_DRIVE) moved = Math.max(moved, balls[i].s - balls[i].old);
      }
      if (balls[0].s > TOTAL + 40) balls[0].s = Math.min(-60, balls[n - 1].s - 150);
      held = balls.filter(function (b) { return b.s > L0 + 15 && b.s <= S_TOP + 2; }).length;
      now = solve(wMotor, dt > 0 ? moved / 24 / dt : 0);     // a pushed ball turns the free transfer
      ang.motor += now.motor * dt; ang.gearB += now.gearB * dt; ang.pulleyA += now.pulleyA * dt;
      ang.shaft1 += now.shaft1 * dt; ang.pulleyC += now.pulleyC * dt; ang.middle += now.middle * dt;
      ang.intake += now.intake * dt;
      ang.beltMotor += now.motor * pr(T.motor_pulley) * dt;  // belts A and C share the motor pulley
      ang.beltOut += now.shaft1 * pr(T.out_pulley) * dt;
    }
    return {
      step: step,
      run: function (seconds) { for (var t = 0; t < seconds; t += 1 / 60) step(1 / 60); },
      setMode: function (forward) { target = forward ? 1 : -1; },
      forward: function () { return target > 0; },
      rpm: function (w) { return Math.round(Math.abs(w) / ANIM * RPM); },
      state: function () {
        return { now: now, held: held, ang: ang, balls: balls.map(function (b) { return pathAt(b.s); }) };
      }
    };
  }

  // ---------------------------------------------------------------------
  // The flat drawing. It stands in when the 3D view cannot run.
  // ---------------------------------------------------------------------
  var VIEWS = { all: "-190 -180 505 255", box: "-172 -88 156 104" };
  function makeFlat(stage) {
    var svg = el("svg", { role: "img", focusable: "false" });
    el("title", {}, svg).textContent = "Side view of the one-motor intake and transfer drive";
    stage.textContent = "";
    stage.appendChild(svg);
    var world = el("g", { transform: "scale(1,-1)" }, svg);
    function mk(name, attrs) { return el(name, attrs, world); }
    function spinner(c) { var g = mk("g", {}); g._c = c; return g; }
    function setAngle(g, a) {
      g.setAttribute("transform", "translate(" + g._c[0] + "," + g._c[1] + ") rotate(" + (-a * 180 / Math.PI).toFixed(2) + ")");
    }
    function gear(g, n, rPitch, mod, fill) {
      el("path", { d: gearPath(n, rPitch, mod), fill: fill, stroke: INK, "stroke-width": 0.25 }, g);
    }
    function pulley(g, teeth, fill) {
      var r = pr(teeth), c = 2 * Math.PI * (r - 0.55) / teeth;
      el("circle", { r: r, fill: fill, stroke: INK, "stroke-width": 0.25 }, g);
      el("circle", { r: r - 0.55, fill: "none", stroke: INK, "stroke-width": 1.0, "stroke-opacity": 0.55,
                     "stroke-dasharray": (c * 0.45) + " " + (c * 0.55) }, g);
    }
    function wheel(g, dia) {
      el("circle", { r: dia / 2, fill: PAL.wheel, stroke: PAL.wheelEdge, "stroke-width": 0.4 }, g);
      for (var i = 0; i < 3; i++) {
        var a = i * 2 * Math.PI / 3;
        el("line", { x1: 5 * Math.cos(a), y1: 5 * Math.sin(a), x2: (dia / 2 - 1.5) * Math.cos(a),
                     y2: (dia / 2 - 1.5) * Math.sin(a), stroke: PAL.spoke, "stroke-width": 1.6, "stroke-linecap": "round" }, g);
      }
    }
    function shaftDot(g) {
      el("circle", { r: 4, fill: PAL.steel, stroke: INK, "stroke-width": 0.25 }, g);
      el("line", { x1: 0, y1: 0, x2: 4, y2: 0, stroke: INK, "stroke-width": 0.7 }, g);
    }
    function belt(c1, t1, c2, t2) {
      var d = beltPath(c1, pr(t1), c2, pr(t2));
      mk("path", { d: d, fill: "none", stroke: PAL.belt, "stroke-width": 1.6, "stroke-opacity": 0.3 });
      return mk("path", { d: d, fill: "none", stroke: PAL.belt, "stroke-width": 1.6, "stroke-dasharray": "1.2 0.8" });
    }
    mk("line", { x1: -190, y1: -56, x2: 315, y2: -56, stroke: "#C9CCD1", "stroke-width": 0.6 });
    var stopBar = mk("rect", { x: STOP_AT[0] - 30, y: STOP_AT[1] - 1.5, width: 60, height: 3, rx: 1.5, fill: PAL.stop });
    var balls = [0, 1, 2, 3].map(function () {
      return mk("circle", { r: BALL_R, fill: PAL.ball, stroke: PAL.ballEdge, "stroke-width": 0.5 });
    });
    var G = {};
    ["R1", "R2", "RS", "RA", "TL", "TU", "TR", "TS"].forEach(function (id) { G[id] = spinner(S[id]); wheel(G[id], id === "TS" ? 32 : 48); });
    var MOD_T = 40.6 / 35;
    G.gX = spinner(S.X); gear(G.gX, 35, 20.3, MOD_T, PAL.steel);
    G.gTL = spinner(S.TL); gear(G.gTL, 35, 20.3, MOD_T, PAL.steel);
    G.gTU = spinner(S.TU); gear(G.gTU, 35, 20.3, MOD_T, PAL.steel);
    var beltO = belt(S.S1, T.out_pulley, S.R1, T.intake_pulley);
    G.gearB = spinner(S.S1); gear(G.gearB, T.gear_b, 19.2, 0.8, PAL.slipping);
    G.motorGear = spinner(S.M); gear(G.motorGear, T.motor_gear, 9.6, 0.8, PAL.steel);
    var beltC = belt(S.M, T.motor_pulley, S.X, T.pulley_c);
    G.pulleyC = spinner(S.X); pulley(G.pulleyC, T.pulley_c, PAL.slipping);
    var beltA = belt(S.M, T.motor_pulley, S.S1, T.pulley_a);
    G.pulleyA = spinner(S.S1); pulley(G.pulleyA, T.pulley_a, PAL.slipping);
    G.motorPulley = spinner(S.M); pulley(G.motorPulley, T.motor_pulley, PAL.dark);
    G.outPulley = spinner(S.S1); pulley(G.outPulley, T.out_pulley, PAL.part);
    G.inPulley = spinner(S.R1); pulley(G.inPulley, T.intake_pulley, PAL.part);
    G.sM = spinner(S.M); shaftDot(G.sM);
    G.s1 = spinner(S.S1); shaftDot(G.s1);
    G.sX = spinner(S.X); shaftDot(G.sX);

    var meshAngle = Math.atan2(S.S1[1] - S.M[1], S.S1[0] - S.M[0]);
    var phaseMotorGear = meshAngle, phaseGearB = meshAngle + Math.PI + Math.PI / T.gear_b;
    function phaseFor(c) { var a = Math.atan2(c[1] - S.X[1], c[0] - S.X[0]); return a + Math.PI + Math.PI / 35 + a; }
    function paint(g, locked) {
      g.firstChild.setAttribute("fill", locked ? PAL.locked : PAL.slipping);
      g.firstChild.setAttribute("stroke-width", locked ? 0.7 : 0.25);
    }
    return {
      setView: function (v) { svg.setAttribute("viewBox", VIEWS[v]); },
      resize: function () {},
      draw: function (s) {
        var a = s.ang;
        setAngle(G.motorGear, a.motor - phaseMotorGear); setAngle(G.motorPulley, a.motor); setAngle(G.sM, a.motor);
        setAngle(G.gearB, a.gearB - phaseGearB); setAngle(G.pulleyA, a.pulleyA);
        setAngle(G.s1, a.shaft1); setAngle(G.outPulley, a.shaft1);
        setAngle(G.pulleyC, a.pulleyC); setAngle(G.sX, a.middle);
        setAngle(G.gX, a.middle); setAngle(G.gTL, -a.middle - phaseFor(S.TL)); setAngle(G.gTU, -a.middle - phaseFor(S.TU));
        setAngle(G.TL, -a.middle); setAngle(G.TU, -a.middle); setAngle(G.TR, a.middle); setAngle(G.TS, -a.middle);
        ["R1", "R2", "RS", "RA"].forEach(function (id) { setAngle(G[id], a.intake); });
        setAngle(G.inPulley, a.intake);
        beltA.setAttribute("stroke-dashoffset", (-a.beltMotor).toFixed(2));
        beltC.setAttribute("stroke-dashoffset", (-a.beltMotor).toFixed(2));
        beltO.setAttribute("stroke-dashoffset", (-a.beltOut).toFixed(2));
        paint(G.gearB, s.now.lockB); paint(G.pulleyA, s.now.lockA); paint(G.pulleyC, s.now.lockC);
        stopBar.setAttribute("visibility", s.now.lockC ? "hidden" : "visible");
        s.balls.forEach(function (p, i) { balls[i].setAttribute("cx", p[0].toFixed(2)); balls[i].setAttribute("cy", p[1].toFixed(2)); });
      }
    };
  }

  // ---------------------------------------------------------------------
  // One loop drives the animation. Off screen or paused, it does no work.
  // ---------------------------------------------------------------------
  var actors = [], lastTime = 0;
  function addActor(root, actor) {
    actor.visible = true;
    if (window.IntersectionObserver) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (e) { actor.visible = e.isIntersecting; });
      }, { rootMargin: "80px" }).observe(root);
    }
    actors.push(actor);
  }
  function loop(time) {
    var dt = Math.min(0.05, (time - lastTime) / 1000 || 0);
    lastTime = time;
    actors.forEach(function (a) { if (a.visible && a.playing) a.frame(dt); });
    requestAnimationFrame(loop);
  }
  function chip(node, locked) {
    if (!node) return;
    setText(node, locked ? "locked" : "freewheeling");
    node.className = "chip " + (locked ? "is-locked" : "is-slip");
  }

  // ---------------------------------------------------------------------
  // 1. The animation at the top: Collect / Feed, two views, pause
  // ---------------------------------------------------------------------
  function initHero(root) {
    var stage = root.querySelector(".mech-stage");
    var narrow = root.getBoundingClientRect().width < 560;
    var sim = makeSim();
    var model = stage.getAttribute("data-model"), kind = stage.getAttribute("data-kind") || "gearbox";
    var shown = "all", picture = null;
    // The 3D robot loads in the background. If it cannot load, the gearbox page
    // falls back to the flat drawing. The robot page just keeps its still picture.
    function useFlat() {
      if (kind === "robot") {
        actor.playing = false;
        each(root.querySelectorAll(".mech-bar, .mech-live"), function (n) { n.hidden = true; });
        return;
      }
      picture = makeFlat(stage);
      root.classList.remove("is-3d"); root.classList.add("is-flat");
      var full = root.querySelector("[data-act=full]");
      if (full) full.hidden = true;
      picture.setView(shown);
      paint();
    }
    var view3d = window.GEARBOX_3D && model && !query.get("flat")
      ? window.GEARBOX_3D.create(stage, {
          model: model, version: stage.getAttribute("data-v") || "", kind: kind,
          label: "3D model of the robot with the gearbox, the transfer rollers and the intake turning",
          onFail: useFlat })
      : null;
    if (!view3d && kind === "robot") return;                // no 3D here: the still picture stays
    picture = view3d || makeFlat(stage);
    root.classList.add(view3d ? "is-3d" : "is-flat");
    var out = {};
    each(root.querySelectorAll("[data-out]"), function (n) { out[n.getAttribute("data-out")] = n; });
    var modeBtns = root.querySelectorAll("[data-mode]"), viewBtns = root.querySelectorAll("[data-view]");
    var pauseBtn = root.querySelector("[data-act=pause]");
    var auto = !reduce && !query.get("mode") && !query.get("freeze"), clock = 0, fullFor = 0;
    var actor = { playing: !reduce && !query.get("freeze"), frame: frame };

    function paint(dt) {
      var st = sim.state(), n = st.now, fwd = sim.forward();
      picture.draw(st, dt);
      setText(out.motor, (fwd ? "forward, " : "reverse, ") + num(sim.rpm(n.motor)) + " RPM");
      chip(out.b, n.lockB); chip(out.a, n.lockA); chip(out.c, n.lockC);
      setText(out.intake, num(sim.rpm(n.intake)) + " RPM, pulling in");
      setText(out.transfer, n.lockC ? num(sim.rpm(n.middle)) + " RPM" : (n.middle > 1e-6 ? "free, pushed by a ball" : "free"));
    }
    function setMode(forward) {
      sim.setMode(forward);
      each(modeBtns, function (b) { b.setAttribute("aria-pressed", (b.getAttribute("data-mode") === "feed") === forward ? "true" : "false"); });
      clock = 0; fullFor = 0;
      if (!actor.playing) { sim.run(1); paint(); }         // paused: jump to the new state
    }
    function setView(v, instant) {
      shown = v;
      picture.setView(v, instant || reduce);
      each(viewBtns, function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-view") === v ? "true" : "false"); });
    }
    function frame(dt) {
      sim.step(dt);
      if (auto) {
        // Idle demo: collect until the robot is full, feed the row out, repeat.
        clock += dt;
        if (!sim.forward()) {
          fullFor = sim.state().held >= DATA.ball.held ? fullFor + dt : 0;
          if (fullFor > 1.6 || clock > 16) setMode(true);
        } else if (clock > 4.5) setMode(false);
      }
      paint(dt);
    }
    each(modeBtns, function (b) {
      b.addEventListener("click", function () { auto = false; setMode(b.getAttribute("data-mode") === "feed"); });
    });
    each(viewBtns, function (b) { b.addEventListener("click", function () { setView(b.getAttribute("data-view")); }); });
    if (pauseBtn) {
      pauseBtn.addEventListener("click", function () {
        actor.playing = !actor.playing; auto = false;
        setText(pauseBtn, actor.playing ? "Pause" : "Play");
      });
      setText(pauseBtn, actor.playing ? "Pause" : "Play");
    }
    // "Full robot" puts back the near side plates, wheels and hub that the cutaway hides.
    var fullBtn = root.querySelector("[data-act=full]");
    if (fullBtn && view3d) {
      fullBtn.addEventListener("click", function () {
        var on = fullBtn.getAttribute("aria-pressed") !== "true";
        fullBtn.setAttribute("aria-pressed", on ? "true" : "false");
        view3d.setCut(!on);
      });
      if (query.get("full")) fullBtn.click();
    } else if (fullBtn) fullBtn.hidden = true;
    each(root.querySelectorAll(".mech-bar, .mech-live"), function (n) { n.hidden = false; });

    setMode(query.get("mode") === "feed");
    var v = query.get("view");
    setView(v === "box" || v === "all" ? v : (narrow && kind !== "robot" ? "box" : "all"), true);   // a phone leads with the close-up
    // A first frame with a few balls already inside reads better than an empty robot.
    sim.run(parseFloat(query.get("t") || (reduce ? "9" : "2.5")));
    paint();
    addActor(root, actor);
  }

  var INIT = { hero: initHero };
  each(document.querySelectorAll("[data-mech]"), function (root) {
    var fn = INIT[root.getAttribute("data-mech")];
    if (!fn) return;
    try { fn(root); root.classList.add("is-on"); } catch (e) { if (window.console) console.error(e); }
  });
  requestAnimationFrame(loop);
})();
