import {
  createAsciiReveal,
  asciiSkeletonHTML,
  animateSkeletons,
  SKELETON_CSS
} from "./vendor/ascii-reveal-core.js";

(function () {
  "use strict";

  var UNITS = ".page-header, .hero-section, .stats-section, .home-section, .feat-card, .project-list-row, .tl-item, .stack-group, .ach-hero-card, .ach-cert-card, .reco-card-page, .reco-card";
  var SKIP = ".photo-hover, #github-matrix-container, .deck-card:not([data-pos='0'])";
  var SKIP_ATTR = "[data-ascii='skip']";
  var MIN_SKELETON_MS = 450;
  var MAX_SKELETON_MS = 1500;
  var MAX_ANIMATED_SKELETONS = 60;

  var html = document.documentElement;
  var root = document.querySelector(".content-column");

  function showPage() {
    html.classList.remove("ar-boot");
  }

  /* Outermost reveal blocks, including loose children that are not in UNITS */
  function collectUnits(el, list) {
    Array.prototype.forEach.call(el.children, function (child) {
      if (child.matches(".ar-overlay, script, style")) return;
      if (child.matches(UNITS) || !child.querySelector(UNITS)) list.push(child);
      else collectUnits(child, list);
    });
    return list;
  }

  function inViewport(el) {
    var rect = el.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < window.innerHeight;
  }

  /* Rectangles of every text line and image inside a unit */
  function collectShapes(unit, shapes) {
    var walker = document.createTreeWalker(unit, NodeFilter.SHOW_TEXT);
    var range = document.createRange();
    while (walker.nextNode()) {
      var node = walker.currentNode;
      var parent = node.parentElement;
      if (!node.nodeValue.trim() || parent.closest(SKIP_ATTR) || parent.matches("script, style, option")) continue;
      range.selectNodeContents(node);
      var lines = {};
      Array.prototype.forEach.call(range.getClientRects(), function (rect) {
        if (rect.width < 1 || rect.height < 1) return;
        var key = Math.round(rect.top);
        var line = lines[key];
        if (!line) lines[key] = { left: rect.left, right: rect.right, top: rect.top, height: rect.height };
        else {
          line.left = Math.min(line.left, rect.left);
          line.right = Math.max(line.right, rect.right);
        }
      });
      Object.keys(lines).forEach(function (key) {
        var line = lines[key];
        shapes.push({ left: line.left, top: line.top, width: line.right - line.left, height: line.height });
      });
    }
    Array.prototype.forEach.call(unit.querySelectorAll("img"), function (img) {
      if (img.closest(SKIP_ATTR)) return;
      var rect = img.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      shapes.push({ left: rect.left, top: rect.top, width: rect.width, height: rect.height, block: true, radius: getComputedStyle(img).borderRadius });
    });
  }

  function buildSkeletons(units) {
    var shapes = [];
    units.forEach(function (unit) { collectShapes(unit, shapes); });

    var layer = document.createElement("div");
    layer.className = "ar-skeleton-layer";
    layer.setAttribute("data-ascii-skeleton", "");
    layer.setAttribute("aria-hidden", "true");

    var origin = root.getBoundingClientRect();
    var markup = "";
    shapes.forEach(function (shape, i) {
      var spec = { variant: "terminal", seed: i + 1, css: false, animate: i < MAX_ANIMATED_SKELETONS };
      if (shape.block) spec.rows = Math.max(2, Math.ceil(shape.height / 11));
      else { spec.lines = 1; spec.widths = ["100%"]; }
      markup += '<div class="ar-skeleton-item" style="left:' + (shape.left - origin.left) + "px;top:" + (shape.top - origin.top) +
        "px;width:" + shape.width + "px;height:" + shape.height + "px;--ars-radius:" + (shape.radius || "0") + '">' +
        asciiSkeletonHTML(spec) + "</div>";
    });
    layer.innerHTML = markup;
    root.appendChild(layer);
    return { layer: layer, stop: animateSkeletons(layer) };
  }

  function delay(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  /* Resolves once the visible part of the page is ready to decode */
  function pageReady(units) {
    var waits = [document.fonts ? document.fonts.ready : null];
    units.forEach(function (unit) {
      Array.prototype.forEach.call(unit.querySelectorAll("img"), function (img) {
        if (img.decode) waits.push(img.decode().catch(function () {}));
      });
    });
    return Promise.all([
      delay(MIN_SKELETON_MS),
      Promise.race([Promise.all(waits), delay(MAX_SKELETON_MS)])
    ]);
  }

  function start() {
    var style = document.createElement("style");
    style.textContent = SKELETON_CSS;
    document.head.appendChild(style);

    Array.prototype.forEach.call(document.querySelectorAll(SKIP), function (el) {
      el.setAttribute("data-ascii", "skip");
    });

    var reveal = createAsciiReveal(root, { preset: "dither", duration: "cinematic", speed: 1.35, origin: "top-left", lazy: false });
    var units = collectUnits(root, []);
    var visible = units.filter(inViewport);
    var later = units.filter(function (unit) { return !inViewport(unit); });

    units.forEach(function (unit) { reveal.hide({ within: unit, instant: true }); });
    var skeletons = buildSkeletons(visible);
    showPage();

    pageReady(visible).then(function () {
      skeletons.stop();
      skeletons.layer.remove();
      visible.forEach(function (unit) { reveal.reveal({ within: unit }); });

      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          observer.unobserve(entry.target);
          reveal.reveal({ within: entry.target });
        });
      }, { rootMargin: "0px 0px -8% 0px" });
      later.forEach(function (unit) { observer.observe(unit); });
    });
  }

  if (!root || !("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    showPage();
    return;
  }

  try {
    start();
  } catch (err) {
    showPage();
    if (window.console) console.error("[page-reveal]", err);
  }
})();
