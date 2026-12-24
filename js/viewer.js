// Shows a picture on the whole screen. Pinch, double tap, the wheel or the buttons make it larger.
window.CLP_VIEWER = (function () {
  "use strict";
  var MAX = 6, close = null;
  function button(text, label, run) {
    var b = document.createElement("button"); b.type = "button"; b.textContent = text; b.setAttribute("aria-label", label); b.addEventListener("click", run); return b;
  }
  function open(url, name) {
    if (close) return;
    var back = document.activeElement, zoom = 1, pinch = null, lastTap = 0;
    var box = document.createElement("div"), area = document.createElement("div"), bar = document.createElement("div"), img = document.createElement("img"), title = document.createElement("span");
    box.className = "viewer"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", name);
    area.className = "area"; bar.className = "vbar"; title.textContent = name; img.src = url; img.alt = name; img.draggable = false;
    var out = button("−", "Smaller", function () { set(zoom / 1.5); }), into = button("+", "Larger", function () { set(zoom * 1.5); });
    var end = button("Close", "Close the picture", function () { history.back(); });
    bar.append(title, out, into, end); area.append(img); box.append(bar, area); document.body.append(box); document.body.classList.add("noscroll");

    function fit() { // at zoom 1 the whole picture is on the screen
      var k = Math.min(area.clientWidth / img.naturalWidth, area.clientHeight / img.naturalHeight) || 1;
      img.style.width = Math.max(1, img.naturalWidth * k * zoom) + "px";
      out.disabled = zoom <= 1; into.disabled = zoom >= MAX;
    }
    function set(z, x, y) { // keeps the point (x, y) of the screen in its place
      var a = area.getBoundingClientRect();
      if (x === undefined) { x = a.left + a.width / 2; y = a.top + a.height / 2; }
      var r = img.getBoundingClientRect(), fx = (x - r.left) / r.width, fy = (y - r.top) / r.height;
      zoom = Math.min(MAX, Math.max(1, z)); fit();
      r = img.getBoundingClientRect();
      area.scrollLeft += r.left + fx * r.width - x; area.scrollTop += r.top + fy * r.height - y;
    }
    function two(e) { var a = e.touches[0], b = e.touches[1]; return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }; }
    area.addEventListener("touchstart", function (e) { if (e.touches.length === 2) { e.preventDefault(); pinch = { d: two(e).d, zoom: zoom }; lastTap = 0; } }, { passive: false });
    area.addEventListener("touchmove", function (e) { if (pinch && e.touches.length === 2) { e.preventDefault(); var t = two(e); set(pinch.zoom * t.d / pinch.d, t.x, t.y); } }, { passive: false });
    area.addEventListener("touchend", function (e) { if (e.touches.length < 2) pinch = null; });
    area.addEventListener("click", function (e) {
      var t = Date.now();
      if (t - lastTap < 350) { lastTap = 0; set(zoom > 1.1 ? 1 : 3, e.clientX, e.clientY); } else lastTap = t;
    });
    area.addEventListener("wheel", function (e) { if (e.ctrlKey || e.metaKey) { e.preventDefault(); set(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY); } }, { passive: false });
    function keys(e) {
      if (e.key === "Escape") history.back();
      if (e.key === "+" || e.key === "=") set(zoom * 1.5);
      if (e.key === "-") set(zoom / 1.5);
      if (e.key === "Tab") { e.preventDefault(); var all = [out, into, end].filter(function (b) { return !b.disabled; }), i = all.indexOf(document.activeElement); all[(i + (e.shiftKey ? all.length - 1 : 1)) % all.length].focus(); }
    }
    close = function () {
      close = null; box.remove(); document.body.classList.remove("noscroll");
      window.removeEventListener("resize", fit); document.removeEventListener("keydown", keys); window.removeEventListener("popstate", close0);
      if (back && back.focus) back.focus({ preventScroll: true });
    };
    var close0 = function () { if (close) close(); };
    if (img.complete) fit(); img.addEventListener("load", fit);
    window.addEventListener("resize", fit); document.addEventListener("keydown", keys);
    history.pushState({ viewer: true }, ""); window.addEventListener("popstate", close0); // the phone's back button closes the picture, not the lesson
    end.focus();
  }
  return { open: open };
})();
