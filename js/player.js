// Plays a YouTube video inside the page and tells the time.
window.CLP_PLAYER = (function () {
  "use strict";
  var apiPromise = null;
  function loadApi() {
    if (apiPromise) return apiPromise;
    apiPromise = new Promise(function (ok, ng) {
      window.onYouTubeIframeAPIReady = function () { ok(window.YT); };
      var s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.onerror = function () { apiPromise = null; s.remove(); ng(new Error("offline")); };
      document.head.appendChild(s);
    });
    return apiPromise;
  }
  function message(code) {
    if (code === 101 || code === 150) return "This video cannot play here. Ask your School Admin to turn on \"Allow embedding\" in YouTube.";
    if (code === 100) return "This video was not found. It may be private or deleted.";
    return "The video could not play. Check your internet and open the page again.";
  }
  // box: element to fill. on: { ready, error }
  function create(box, videoId, on) {
    var p = null, ready = false, dead = false;
    loadApi().then(function (YT) {
      if (dead) return;
      var el = document.createElement("div"); box.appendChild(el);
      p = new YT.Player(el, {
        videoId: videoId, width: "100%", height: "100%",
        playerVars: { playsinline: 1, rel: 0 },
        events: {
          onReady: function () { if (!dead) { ready = true; on.ready(); } },
          onError: function (e) { if (!dead) on.error(message(e.data)); }
        }
      });
    }, function () { if (!dead) on.error(message(0)); });
    function call(name, a, b) { try { return ready && p[name] ? p[name](a, b) : undefined; } catch (e) { return undefined; } }
    return {
      time: function () { return call("getCurrentTime") || 0; },
      duration: function () { return call("getDuration") || 0; },
      isPlaying: function () { return call("getPlayerState") === 1; },
      isReady: function () { return ready; },
      play: function () { call("playVideo"); },
      pause: function () { call("pauseVideo"); },
      seek: function (s) { call("seekTo", s, true); call("playVideo"); },
      destroy: function () { dead = true; try { if (p && p.destroy) p.destroy(); } catch (e) {} }
    };
  }
  return { create: create };
})();
