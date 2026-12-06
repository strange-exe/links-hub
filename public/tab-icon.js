// Animated AG tab icon. The same file ships on portfolio.abhinesh.codes and links.abhinesh.codes.
//
// It reads the page's own static SVG icon (<link rel="icon" type="image/svg+xml">) and animates what is in it, on the
// 7 s loop the links page's monogram used: strokes draw in over 1.6 s, hold, erase over 1 s, a blank beat, redraw.
// Filled shapes (the portfolio's serif AG) trace their outline instead, then fill in, and fade as the outline erases.
// Each frame is drawn on a 64 px canvas and set as a PNG data URL on one <link rel="icon">; when the loop stops, that
// link shows the fully drawn icon, which is the static SVG drawn as is.
// Colours come from the SVG as the browser resolves it, its own prefers-color-scheme rules included (both icons drop
// their dark tile on light and dark tab strips in Chrome, Edge and Firefox, and pick a mark colour for each), and are
// read again when the scheme changes.
//
// - Browsers run timers in a background tab rarely or not at all, and that is when the tab strip shows the icon, so a
//   hidden tab gets the fully drawn icon and the loop restarts when the tab is shown again.
// - prefers-reduced-motion: no loop; the static icon stays untouched.
// - links.abhinesh.codes' Pause (html[data-motion="paused"]) stops it with the icon fully drawn.
// - html[data-tab-icon] records the state for tests: "looping", "still" (stopped, full icon shown) or "off".
// - If anything fails (no SVG icon, a parse or canvas error) the static icons are left alone.
(function () {
  "use strict";

  var PERIOD = 7000;
  var DRAW = 1600, FILL_IN = 400, HOLD_END = 5600, FILL_OUT = 300, ERASE = 1000;
  var ease = function (x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  var clamp = function (x) { return Math.min(1, Math.max(0, x)); };

  // How far each part of the loop is at time t (ms): draw 0..1, fill 0..1 (opacity), erase 0..1.
  function phase(t) {
    t = ((t % PERIOD) + PERIOD) % PERIOD;
    if (t < DRAW) return { draw: ease(t / DRAW), fill: 0, erase: 0 };
    if (t < HOLD_END) return { draw: 1, fill: ease(clamp((t - DRAW) / FILL_IN)), erase: 0 };
    if (t <= HOLD_END + ERASE) {
      return { draw: 1, fill: 1 - ease(clamp((t - HOLD_END) / FILL_OUT)), erase: ease((t - HOLD_END) / ERASE) };
    }
    return { draw: 0, fill: 0, erase: 0 };
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { phase: phase, PERIOD: PERIOD };
    return;
  }

  var root = document.documentElement;
  var setState = function (s) { root.setAttribute("data-tab-icon", s); };
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)");
  if (!reduce || reduce.matches) return setState("off");

  var source = document.querySelector('link[rel~="icon"][type="image/svg+xml"]');
  if (!source || !source.href) return setState("off");

  var SIZE = 64;

  // Splits a path into its subpaths (absolute M only) so each can be measured: a dash restarts on every subpath.
  function subpaths(d) {
    return /m/.test(d) ? [d] : d.split(/(?=M)/).filter(function (s) { return s.trim(); });
  }

  // The icon is read from a live copy in a shadow root: its own <style> (the colour-scheme rules that drop the tile
  // and recolour the mark) applies there and nowhere else, getComputedStyle resolves the colours for the current
  // scheme, and getTotalLength gets a rendered element, which some engines need. The copy stays, hidden, so the
  // colours can be read again when the scheme changes.
  function parseIcon(text) {
    var doc = new DOMParser().parseFromString(text, "image/svg+xml");
    var src = doc.documentElement;
    if (!src || src.nodeName !== "svg") throw new Error("no svg");
    var host = document.createElement("div");
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
    var shadow = host.attachShadow ? host.attachShadow({ mode: "closed" }) : host;
    var svg = document.importNode(src, true);
    svg.setAttribute("width", "0");
    svg.setAttribute("height", "0");
    shadow.appendChild(svg);
    document.body.appendChild(host);
    var vb = (svg.getAttribute("viewBox") || "0 0 64 64").split(/[\s,]+/).map(Number);
    var measure = function (d) {
      var p = document.createElementNS("http://www.w3.org/2000/svg", "path");
      p.setAttribute("d", d);
      svg.appendChild(p);
      var n = p.getTotalLength();
      svg.removeChild(p);
      return n;
    };
    var shift = function (el) {
      var x = 0, y = 0;
      for (var n = el.parentNode; n && n.getAttribute; n = n.parentNode) {
        var m = /translate\(\s*([-\d.]+)[\s,]+([-\d.]+)\s*\)/.exec(n.getAttribute("transform") || "");
        if (m) { x += +m[1]; y += +m[2]; }
      }
      return [x, y];
    };
    var rect = svg.querySelector("rect");
    var paths = Array.prototype.map.call(svg.querySelectorAll("path"), function (el) {
      var d = el.getAttribute("d");
      var parts = subpaths(d);
      return {
        el: el,
        parts: parts.map(function (s) { return new Path2D(s); }),
        whole: new Path2D(d),
        len: Math.max.apply(null, parts.map(measure)) + 1,
        at: shift(el),
      };
    });
    if (!paths.length) throw new Error("no paths");
    var icon = { vb: vb, paths: paths, tile: null };
    // Colours for the current colour scheme; call again when it changes.
    icon.read = function () {
      var cs = rect && getComputedStyle(rect);
      icon.tile = cs && cs.display !== "none" && cs.fill !== "none"
        ? { fill: cs.fill, rx: +(rect.getAttribute("rx") || 0) }
        : null;
      paths.forEach(function (s) {
        var c = getComputedStyle(s.el);
        s.fill = c.fill;
        s.stroke = c.stroke && c.stroke !== "none" ? c.stroke : null;
        s.width = parseFloat(c.strokeWidth) || 1;
      });
    };
    icon.read();
    return icon;
  }

  function paint(ctx, icon, p) {
    var vb = icon.vb;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.setTransform(SIZE / vb[2], 0, 0, SIZE / vb[3], -vb[0] * SIZE / vb[2], -vb[1] * SIZE / vb[3]);
    if (icon.tile && icon.tile.fill) {
      ctx.fillStyle = icon.tile.fill;
      ctx.beginPath();
      if (ctx.roundRect && icon.tile.rx) ctx.roundRect(vb[0], vb[1], vb[2], vb[3], icon.tile.rx);
      else ctx.rect(vb[0], vb[1], vb[2], vb[3]);
      ctx.fill();
    }
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    icon.paths.forEach(function (s) {
      ctx.save();
      ctx.translate(s.at[0], s.at[1]);
      // Dash = gap = the longest subpath, so a subpath shows min(its length, progress x longest): one pen speed.
      var dash = function (color, width) {
        if (p.draw <= 0 || p.erase >= 1) return;
        ctx.setLineDash([s.len, s.len]);
        ctx.lineDashOffset = p.erase > 0 ? -s.len * p.erase : s.len * (1 - p.draw);
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        s.parts.forEach(function (part) { ctx.stroke(part); });
      };
      if (s.stroke) dash(s.stroke, s.width);
      else {
        var fill = s.fill && s.fill !== "none" ? s.fill : "#000";
        // The outline shows while it is being drawn or erased, not during the hold (the static icon has no outline)
        if (p.fill < 1) dash(fill, vb[2] / SIZE * 1.25);
        if (p.fill > 0) {
          ctx.globalAlpha = p.fill;
          ctx.fillStyle = fill;
          ctx.fill(s.whole);
        }
      }
      ctx.restore();
    });
  }

  var FULL = { draw: 1, fill: 1, erase: 0 };

  function start(icon) {
    var canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIZE;
    var ctx = canvas.getContext("2d");
    if (!ctx) return setState("off");
    paint(ctx, icon, FULL);
    var full = canvas.toDataURL("image/png");

    // One icon link from here on: the others would compete for the tab (engines pick by type and size). They are
    // switched off by renaming their rel (kept in data-tab-icon-rel), never removed: React 19 owns the links Next.js
    // renders and crashes the next client-side navigation if one it still holds is gone. It also puts them back when
    // it hydrates (looking them up by href), possibly after this runs, and may render new ones on a navigation, so
    // links added or re-labelled later are switched off too.
    var live = document.createElement("link");
    live.rel = "icon";
    live.type = "image/png";
    live.setAttribute("sizes", SIZE + "x" + SIZE);
    live.id = "tab-icon-live";
    live.href = full;
    var quiet = function () {
      Array.prototype.forEach.call(document.querySelectorAll('link[rel~="icon"]'), function (l) {
        if (l === live || /apple-touch-icon/.test(l.rel)) return;
        l.setAttribute("data-tab-icon-rel", l.rel);
        l.rel = "tab-icon-off";
      });
    };
    quiet();
    document.head.appendChild(live);
    new MutationObserver(quiet).observe(document.head, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["rel"],
    });

    var timer = 0, began = 0;
    var tick = function () {
      paint(ctx, icon, phase(performance.now() - began));
      live.href = canvas.toDataURL("image/png");
      timer = setTimeout(tick, 1000 / 15);
    };
    var update = function () {
      var run = !document.hidden && !reduce.matches && root.getAttribute("data-motion") !== "paused";
      if (run && !timer) {
        began = performance.now();
        setState("looping");
        tick();
      } else if (!run) {
        clearTimeout(timer);
        timer = 0;
        live.href = full;
        setState(reduce.matches ? "off" : "still");
      }
    };
    document.addEventListener("visibilitychange", update);
    if (reduce.addEventListener) reduce.addEventListener("change", update);
    // The tab strip follows the browser's light/dark setting, as prefers-color-scheme does: re-read the colours.
    var scheme = matchMedia("(prefers-color-scheme: dark)");
    if (scheme.addEventListener) {
      scheme.addEventListener("change", function () {
        icon.read();
        paint(ctx, icon, FULL);
        full = canvas.toDataURL("image/png");
        if (!timer) live.href = full;
      });
    }
    new MutationObserver(update).observe(root, { attributes: true, attributeFilter: ["data-motion"] });
    update();
  }

  fetch(source.href)
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
    .then(function (text) { start(parseIcon(text)); })
    .catch(function () { setState("off"); });
})();
