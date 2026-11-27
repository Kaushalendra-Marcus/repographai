/* RepoGraph AI — Vector Wordmark footer (vanilla port of Originkit component).
 * Text: "RepoGraph AI", font: Rubik to match site. Behaviour identical to source:
 * dotted-outline + solid-fill atlas, pointer reveal, 3-handle dashed rig + labels. */
(function () {
  "use strict";

  var MAX_DPR = 2;
  var REF_WIDTH = 1200;
  var MAX_TEX = 4096;

  var HANDLES = 3;
  var CELL_ASPECT = 0.6;
  var DRIFT_X = 0.08;
  var DRIFT_Y = 0.04;
  var DRIFT_RATE = 1.3;
  var DRIFT_RATE_Y = 1.3 * 1.3;
  var SWEEP_RATE = 0.5;
  var SWEEP_BAND = 0.28;
  var RESNAP = 0.2;
  var DAMP_REF = 20;
  var SPEED_REF = 50;
  var LABEL_MAX = 0.6;
  var DOT_DIAMETER = 4 / 440;
  var DOT_PITCH = 12 / 440;
  var FIT_W = 0.96; // keep full wordmark (incl. trailing "I") inside the host
  var FIT_H = 0.68;
  var FILE_NAMES = ["graph.ts", "auth.ts", "qa.ts", "agent.ts", "session.ts", "middleware.ts", "context.md", "risk.ts", "index.ts", "flow.ts"];

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function fract(x) { return x - Math.floor(x); }

  function parseColor(input, fallback) {
    if (!input) return fallback;
    var s = String(input).trim();
    if (s.slice(0, 4).toLowerCase() === "var(") {
      var comma = s.indexOf(","), close = s.lastIndexOf(")");
      if (comma < 0 || close < comma) return fallback;
      s = s.slice(comma + 1, close).trim();
    }
    if (s[0] === "#") {
      var h = s.slice(1);
      if (h.length === 3 || h.length === 4) {
        var x = "";
        for (var i = 0; i < h.length; i++) x += h[i] + h[i];
        h = x;
      }
      if (h.length === 6) h += "ff";
      if (h.length !== 8 || /[^0-9a-f]/i.test(h)) return fallback;
      return [
        parseInt(h.slice(0, 2), 16) / 255,
        parseInt(h.slice(2, 4), 16) / 255,
        parseInt(h.slice(4, 6), 16) / 255,
        parseInt(h.slice(6, 8), 16) / 255
      ];
    }
    var m = s.match(/^(rgba?|hsla?)\(([^)]*)\)$/i);
    if (!m) return fallback;
    var parts = m[2].split(/[\s,/]+/).filter(function (p) { return p.length > 0; });
    if (parts.length < 3) return fallback;
    function num(t, scale) {
      var v = parseFloat(t);
      if (!isFinite(v)) return 0;
      return t.indexOf("%") >= 0 ? (v / 100) * scale : v;
    }
    var alpha = parts.length > 3 ? clamp(num(parts[3], 1), 0, 1) : 1;
    if (m[1].toLowerCase().slice(0, 3) === "rgb") {
      return [
        clamp(num(parts[0], 255) / 255, 0, 1),
        clamp(num(parts[1], 255) / 255, 0, 1),
        clamp(num(parts[2], 255) / 255, 0, 1),
        alpha
      ];
    }
    var hh = fract(parseFloat(parts[0]) / 360);
    var sat = clamp(num(parts[1], 1), 0, 1);
    var li = clamp(num(parts[2], 1), 0, 1);
    var q = li < 0.5 ? li * (1 + sat) : li + sat - li * sat;
    var p = 2 * li - q;
    function chan(t) {
      var u = fract(t);
      if (u < 1 / 6) return p + (q - p) * 6 * u;
      if (u < 1 / 2) return q;
      if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
      return p;
    }
    return [chan(hh + 1 / 3), chan(hh), chan(hh - 1 / 3), alpha];
  }

  var VERT = "\nattribute vec2 aPos;\nvarying vec2 vUv;\nvoid main() {\n    vUv = aPos * 0.5 + 0.5;\n    gl_Position = vec4(aPos, 0.0, 1.0);\n}";

  var FRAG = "\nprecision highp float;\n\nuniform sampler2D uMap;\nuniform vec2 uRes;\nuniform vec2 uAtlas;\nuniform vec2 uPtr;\nuniform float uReach;\nuniform vec3 uText;\nuniform vec3 uShade;\nuniform vec4 uAccent;\nuniform vec2 uV0;\nuniform vec2 uV1;\nuniform vec2 uV2;\nuniform float uHalf;\n\nvarying vec2 vUv;\n\nfloat hash(vec2 p) {\n    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);\n}\n\nvec2 blurRG(vec2 uv, float e) {\n    vec4 sum = vec4(0.0);\n    for (int i = 0; i < 6; i++) {\n        float fi = float(i);\n        float th = radians(fi / 6.0 * 360.0);\n        vec2 dir = vec2(cos(th), sin(th));\n        vec2 off = dir * (hash(vec2(fi, uv.x + uv.y)) + e);\n        sum += texture2D(uMap, uv + off * e);\n    }\n    return (sum / 6.0).rg;\n}\n\nvec2 segment(vec2 p, vec2 a, vec2 b) {\n    vec2 ab = b - a;\n    vec2 ap = p - a;\n    float t = clamp(dot(ap, ab) / max(dot(ab, ab), 1e-8), 0.0, 1.0);\n    return vec2(length(ap - ab * t), t);\n}\n\nfloat stroke(float d, float lw, float px) {\n    return 1.0 - smoothstep(lw, lw + px, d);\n}\n\nfloat dashedLine(vec2 p, vec2 a, vec2 b, float lw, float px) {\n    vec2 s = segment(p, a, b);\n    float dash = step(0.5, fract(s.y * length(b - a) * 100.0));\n    return stroke(s.x, lw, px) * dash;\n}\n\nfloat boxEdge(vec2 p, vec2 c, float h, float lw, float px) {\n    vec2 q = abs(p - c) - vec2(h);\n    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);\n    return stroke(abs(d), lw, px);\n}\n\nvoid main() {\n    float aspect = uRes.x / uRes.y;\n    vec2 E = (vUv * uRes - (uRes - uAtlas) * 0.5) / uAtlas;\n    float inside = step(0.0, E.x) * step(E.x, 1.0) * step(0.0, E.y) * step(E.y, 1.0);\n    vec2 safeUv = clamp(E, 0.0, 1.0);\n    float b = clamp(1.0 - E.y * 3.5, 0.0, 1.0) * 0.008;\n    vec2 soft = blurRG(safeUv, b);\n    vec2 sharp = blurRG(safeUv, b * 0.1);\n    float d = length((vUv - uPtr) / vec2(1.0, aspect));\n    float k = 1.0 - pow(smoothstep(0.0, max(uReach, 1e-4), d), 3.0);\n    float mask = mix(soft.r, sharp.g, k) * inside;\n    vec3 fill = mix(uShade, uText, smoothstep(0.0, 1.0, E.y));\n    vec2 P = vec2(vUv.x * aspect, vUv.y);\n    float px = 1.0 / uRes.y;\n    float lw = px * 0.9;\n    float lines = max(\n        max(dashedLine(P, uV0, uV1, lw, px), dashedLine(P, uV1, uV2, lw, px)),\n        dashedLine(P, uV2, uV0, lw, px)\n    );\n    float boxes = max(\n        max(boxEdge(P, uV0, uHalf, lw, px), boxEdge(P, uV1, uHalf, lw, px)),\n        boxEdge(P, uV2, uHalf, lw, px)\n    );\n    float A = max(lines, boxes) * uAccent.a * (1.0 - vUv.y);\n    vec4 card = vec4(fill * mask, mask);\n    vec4 comp = vec4(uAccent.rgb * A, A) + card * (1.0 - A);\n    gl_FragColor = comp * pow(clamp(E.y, 0.0, 1.0), 0.7);\n}";

  function compile(gl, vs, fs) {
    function make(type, src) {
      var sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    }
    var p = gl.createProgram();
    gl.attachShader(p, make(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, "aPos");
    gl.linkProgram(p);
    return p;
  }

  function fontString(f, px) {
    return f.style + " " + f.weight + " " + px + "px " + f.family;
  }

  function buildAtlas(text, f, drawFontPx, dpr) {
    var probe = document.createElement("canvas").getContext("2d");
    if (!probe) return null;
    function setFont(ctx, px) {
      ctx.font = fontString(f, px);
      try {
        if ("letterSpacing" in ctx) ctx.letterSpacing = f.letterSpacing;
      } catch (e) { /* engine without canvas letter-spacing */ }
    }
    function measure(px) {
      setFont(probe, px);
      var m = probe.measureText(text);
      var asc = m.actualBoundingBoxAscent || px * 0.8;
      var desc = m.actualBoundingBoxDescent || px * 0.22;
      return { w: Math.max(1, m.width), asc: asc, desc: desc };
    }
    var fpx = Math.max(8, drawFontPx * dpr);
    var m = measure(fpx);
    var pad = fpx * 0.12;
    var over = Math.max((m.w + pad * 2) / MAX_TEX, (m.asc + m.desc + pad * 2) / MAX_TEX);
    if (over > 1) {
      fpx = Math.max(8, fpx / over);
      m = measure(fpx);
      pad = fpx * 0.12;
    }
    var w = Math.max(1, Math.ceil(m.w + pad * 2));
    var h = Math.max(1, Math.ceil(m.asc + m.desc + pad * 2));
    var canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    var ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, w, h);
    setFont(ctx, fpx);
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = "#ff0000";
    ctx.fillText(text, pad, pad + m.asc);
    var block = m.asc + m.desc;
    ctx.strokeStyle = "#00ff00";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(1, block * DOT_DIAMETER);
    ctx.setLineDash([0, Math.max(2, block * DOT_PITCH)]);
    ctx.strokeText(text, pad, pad + m.asc);
    var cssPerPx = drawFontPx / fpx;
    return { canvas: canvas, cssW: w * cssPerPx, cssH: h * cssPerPx };
  }

  function initVectorWordmark(host, opts) {
    opts = opts || {};
    var canvas = host.querySelector("canvas");
    if (!canvas) return function () {};
    var labelEls = Array.prototype.slice.call(host.querySelectorAll(".vw-label"));

    var live = {
      text: opts.text || "RepoGraph AI",
      fontSpec: {
        family: opts.fontFamily || "Rubik, system-ui, sans-serif",
        weight: String(opts.fontWeight || 700),
        style: "normal",
        size: opts.fontSize || 200,
        letterSpacing: opts.letterSpacing || "-0.02em"
      },
      textColor: opts.textColor || "#FFFFFF",
      shade: opts.shade || "#A9B6F2",
      background: opts.background || "transparent",
      accentRGBA: parseColor(opts.accent || "rgba(142,162,255,0.9)", [0.557, 0.635, 1, 0.9]),
      reach: opts.reach || 290,
      speed: opts.speed || 50,
      damping: opts.damping || 60,
      hg: {
        size: (opts.handles && opts.handles.size) || 109,
        spread: (opts.handles && opts.handles.spread) || 27,
        labels: !(opts.handles && opts.handles.labels === false)
      }
    };

    var attrs = { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: "high-performance" };
    var gl = canvas.getContext("webgl2", attrs) || canvas.getContext("webgl", attrs);
    if (!gl) return function () {};
    var isGL2 = typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;

    var prog = compile(gl, VERT, FRAG);
    var U = {
      map: gl.getUniformLocation(prog, "uMap"),
      res: gl.getUniformLocation(prog, "uRes"),
      atlas: gl.getUniformLocation(prog, "uAtlas"),
      ptr: gl.getUniformLocation(prog, "uPtr"),
      reach: gl.getUniformLocation(prog, "uReach"),
      text: gl.getUniformLocation(prog, "uText"),
      shade: gl.getUniformLocation(prog, "uShade"),
      accent: gl.getUniformLocation(prog, "uAccent"),
      v0: gl.getUniformLocation(prog, "uV0"),
      v1: gl.getUniformLocation(prog, "uV1"),
      v2: gl.getUniformLocation(prog, "uV2"),
      half: gl.getUniformLocation(prog, "uHalf")
    };

    var quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.BLEND);

    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    var alive = true;
    var boxW = Math.max(1, host.offsetWidth);
    var boxH = Math.max(1, host.offsetHeight);
    var boxDirty = true;
    var dpr = 1, bufW = 0, bufH = 0;
    var atlasRatioW = 1, atlasRatioH = 1, atlasKey = "";

    function drawFontPx() { return live.fontSpec.size * (boxW / REF_WIDTH); }

    // Shrink the quoted 200px size until the whole atlas (incl. "I") fits.
    // atlasRatio is ~invariant to px, so this converges in a frame or two.
    function effectivePx() {
      var base = Math.max(8, drawFontPx());
      if (atlasRatioW <= 1e-4 || atlasRatioH <= 1e-4) return base;
      var fit = Math.min(
        1,
        (boxW * FIT_W) / (atlasRatioW * base),
        (boxH * FIT_H) / (atlasRatioH * base)
      );
      // never upscale, never collapse
      fit = clamp(fit, 0.2, 1);
      return Math.max(8, base * fit);
    }

    function resize() {
      boxW = Math.max(1, host.offsetWidth);
      boxH = Math.max(1, host.offsetHeight);
      dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
      var w = Math.max(1, Math.round(boxW * dpr));
      var h = Math.max(1, Math.round(boxH * dpr));
      if (w === bufW && h === bufH) return;
      bufW = w; bufH = h;
      canvas.width = w; canvas.height = h;
    }

    function rebuildAtlas() {
      var f = live.fontSpec;
      var px = Math.max(8, effectivePx());
      var atlas = buildAtlas(live.text || " ", f, px, dpr);
      if (!atlas) return;
      atlasRatioW = Math.max(1e-4, atlas.cssW / px);
      atlasRatioH = Math.max(1e-4, atlas.cssH / px);
      if (typeof document !== "undefined" && document.fonts) {
        try {
          var probe = fontString(f, 64);
          if (!document.fonts.check(probe)) {
            var again = function () { if (alive) atlasKey = ""; };
            document.fonts.load(probe, live.text).then(again, again);
          }
        } catch (e) { /* no FontFaceSet */ }
      }
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      var cw = atlas.canvas.width, ch = atlas.canvas.height;
      var pot = (cw & (cw - 1)) === 0 && (ch & (ch - 1)) === 0;
      if (isGL2 || pot) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      } else {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      }
    }

    var target = { x: -0.5, y: 0.5 };
    var eased = { x: -0.5, y: 0.5 };
    var cells = [], verts = [];
    var i;
    for (i = 0; i < HANDLES; i += 1) { cells.push({ x: -0.5, y: 0.5 }); verts.push({ x: -0.5, y: 0.5 }); }
    var hasPointer = false, sweepClock = 0, driftT = 0;

    function snap(x, y, cw, ch) {
      var cx = Math.floor(x / cw), cy = Math.floor(y / ch);
      var found = [];
      for (var a = -1; a <= 1; a += 1) {
        for (var b = -1; b <= 1; b += 1) {
          var px = (cx + a + 0.5) * cw, py = (cy + b + 0.5) * ch;
          found.push({ x: px, y: py, d: Math.hypot(px - x, py - y) });
        }
      }
      found.sort(function (p, q) { return p.d - q.d; });
      for (var k = 0; k < HANDLES; k += 1) { cells[k].x = found[k + 1].x; cells[k].y = found[k + 1].y; }
    }

    function onMove(e) {
      hasPointer = true;
      var r = host.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      target.x = (e.clientX - r.left) / r.width;
      target.y = 1 - (e.clientY - r.top) / r.height;
    }
    host.addEventListener("pointermove", onMove);

    var raf = 0, last = 0, running = true;

    // One stable filename per handle — no coordinate numbers.
    var handleFiles = [];
    (function pickFiles() {
      var pool = FILE_NAMES.slice();
      // Fisher–Yates shuffle
      for (var s = pool.length - 1; s > 0; s -= 1) {
        var r = Math.floor(Math.random() * (s + 1));
        var tmp = pool[s]; pool[s] = pool[r]; pool[r] = tmp;
      }
      for (var k = 0; k < HANDLES; k += 1) handleFiles.push(pool[k % pool.length]);
    })();

    function sync() {
      if (boxDirty) { boxDirty = false; resize(); }
      var f = live.fontSpec;
      var key = [live.text, f.family, f.weight, f.style, f.letterSpacing, dpr, Math.ceil(Math.max(8, effectivePx()) / 32)].join("|");
      if (key !== atlasKey) { atlasKey = key; rebuildAtlas(); }
    }

    function step(dt) {
      var rate = Math.max(0, live.speed) / SPEED_REF;
      var cw = Math.max(0.01, live.hg.spread / 100);
      var ch = cw * CELL_ASPECT;
      var aspect = boxW / boxH;
      if (!hasPointer) {
        var band = (atlasRatioH * Math.max(8, effectivePx())) / boxH;
        target.x += dt * SWEEP_RATE * rate;
        target.y = (1 - band) / 2 + SWEEP_BAND * band;
        if (target.x > 1.5) { target.x = -0.5; eased.x = -0.5; }
        sweepClock += dt;
        if (sweepClock >= RESNAP) { sweepClock = 0; snap(target.x * aspect, target.y, cw, ch); }
      } else {
        snap(target.x * aspect, target.y, cw, ch);
      }
      var damp = clamp((live.damping / 100) * DAMP_REF * dt, 0, 1);
      eased.x += (target.x - eased.x) * damp;
      eased.y += (target.y - eased.y) * damp;
      driftT += dt * rate;
      for (var k = 0; k < HANDLES; k += 1) {
        var c = cells[k];
        var sx = Math.round(c.x / cw - 0.5), sy = Math.round(c.y / ch - 0.5);
        var h1 = fract(Math.sin(sx * 127.1 + sy * 311.7) * 43758.5453);
        var h2 = fract(Math.sin(sx * 269.5 + sy * 183.3) * 43758.5453);
        verts[k].x = c.x + DRIFT_X * cw * Math.sin(driftT * DRIFT_RATE + h1 * Math.PI * 2);
        verts[k].y = c.y + DRIFT_Y * ch * Math.sin(driftT * DRIFT_RATE_Y + h2 * Math.PI * 2);
      }
    }

    function writeLabels() {
      var aspect = boxW / boxH;
      for (var k = 0; k < HANDLES; k += 1) {
        var el = labelEls[k];
        if (!el) continue;
        if (!live.hg.labels) { el.style.opacity = "0"; continue; }
        var bx = verts[k].x / aspect, by = verts[k].y;
        // Anchor the pill centred above its square so filenames never clip.
        var lx = clamp(bx * boxW, 52, Math.max(52, boxW - 52));
        var ly = clamp((1 - by) * boxH, 40, Math.max(40, boxH - 8));
        el.style.transform = "translate(" + lx.toFixed(1) + "px," + ly.toFixed(1) + "px) translate(-50%,-135%)";
        el.style.opacity = String(LABEL_MAX);
        var txt = handleFiles[k] || FILE_NAMES[k % FILE_NAMES.length];
        if (el.textContent !== txt) el.textContent = txt;
      }
    }

    function draw() {
      var tc = parseColor(live.textColor, [0.859, 0.918, 0.992, 1]);
      var sc = parseColor(live.shade, [0.035, 0.063, 0.102, 1]);
      var ac = live.accentRGBA;
      gl.viewport(0, 0, bufW, bufH);
      gl.useProgram(prog);
      gl.uniform1i(U.map, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform2f(U.res, boxW, boxH);
      var px = Math.max(8, effectivePx());
      gl.uniform2f(U.atlas, atlasRatioW * px, atlasRatioH * px);
      gl.uniform2f(U.ptr, eased.x, eased.y);
      gl.uniform1f(U.reach, Math.max(1, live.reach) / boxW);
      gl.uniform3f(U.text, tc[0], tc[1], tc[2]);
      gl.uniform3f(U.shade, sc[0], sc[1], sc[2]);
      gl.uniform4f(U.accent, ac[0], ac[1], ac[2], ac[3]);
      gl.uniform2f(U.v0, verts[0].x, verts[0].y);
      gl.uniform2f(U.v1, verts[1].x, verts[1].y);
      gl.uniform2f(U.v2, verts[2].x, verts[2].y);
      gl.uniform1f(U.half, live.hg.size / 2 / boxH);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    function frame(now) {
      var dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      sync(); step(dt); writeLabels(); draw();
      raf = requestAnimationFrame(frame);
    }

    function gate() {
      if (running && !document.hidden) {
        if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
      } else if (raf) { cancelAnimationFrame(raf); raf = 0; }
    }

    var ro = null;
    if ("ResizeObserver" in window) {
      ro = new ResizeObserver(function () { boxDirty = true; });
      ro.observe(host);
    } else {
      window.addEventListener("resize", function () { boxDirty = true; });
    }
    document.addEventListener("visibilitychange", gate);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { if (alive) atlasKey = ""; }, function () {});
    }
    // Pause when footer is off-screen (same idea as old foot-wave is-off).
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (es) {
        es.forEach(function (en) {
          var vis = en.isIntersecting;
          if (vis && !raf && running && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); }
          else if (!vis && raf) { cancelAnimationFrame(raf); raf = 0; }
          host.classList.toggle("is-off", !vis);
        });
      }, { rootMargin: "200px 0px" }).observe(host);
    }
    gate();

    return function () {
      alive = false; running = false;
      if (raf) cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      host.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", gate);
    };
  }

  document.addEventListener("DOMContentLoaded", function () {
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var host = document.getElementById("vectorWordmark");
    if (!host) return;
    if (reduce) {
      // Static fallback: draw once without drift/sweep.
      host.classList.add("is-reduced");
    }
    initVectorWordmark(host, {
      text: "RepoGraph AI",
      fontFamily: "Rubik, system-ui, sans-serif",
      fontWeight: 700,
      fontSize: 200,
      letterSpacing: "-0.02em",
      textColor: "#FFFFFF",
      shade: "#A9B6F2",
      accent: "rgba(142,162,255,0.9)",
      reach: 290,
      speed: 50,
      damping: 60,
      handles: { size: 109, spread: 27, labels: true }
    });
  });
})();
