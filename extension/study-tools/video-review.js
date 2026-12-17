(() => {
  "use strict";

  const host = document.createElement("div");
  host.hidden = true;
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <style>
      :host { position: fixed; z-index: 2147483000; inset: auto auto 62px 12px; font: 13px/1.4 system-ui, sans-serif; color: #172438; }
      :host([hidden]), [hidden] { display: none !important; }
      button, select { padding: 5px 9px; border: 1px solid #aab9d4; border-radius: 6px; background: #fff; color: #173a93; font: inherit; }
      button { cursor: pointer; }
      button:disabled { cursor: default; opacity: .6; }
      #open { background: #244db9; border-color: #244db9; color: #fff; }
      #review { background: #f9fbff; padding: 10px; margin-top: 6px; border: 1px solid #adbad3; border-radius: 8px; max-width: min(310px, 92vw); }
      .controls { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-bottom: 7px; }
      #review-status { min-height: 18px; }
      :focus-visible { outline: 2px solid #244db9; outline-offset: 2px; }
    </style>
    <button id="open" type="button" aria-expanded="false" aria-controls="review">视频复习</button>
    <section id="review" aria-label="视频复习" hidden>
      <div class="controls">
        <button id="play" type="button">播放</button>
        <label>倍速 <select id="rate"><option value="0.75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="1.75">1.75×</option><option value="2">2×</option></select></label>
      </div>
      <div class="controls">
        <button id="start" type="button">记起点</button>
        <button id="end" type="button">记终点</button>
        <button id="clip" type="button" aria-pressed="false">循环片段</button>
        <button id="whole" type="button" aria-pressed="false">循环整段</button>
      </div>
      <div id="review-status" role="status"></div>
    </section>`;
  document.documentElement.append(host);

  const open = shadow.querySelector("#open");
  const panel = shadow.querySelector("#review");
  const play = shadow.querySelector("#play");
  const rate = shadow.querySelector("#rate");
  const start = shadow.querySelector("#start");
  const end = shadow.querySelector("#end");
  const clip = shadow.querySelector("#clip");
  const whole = shadow.querySelector("#whole");
  const status = shadow.querySelector("#review-status");
  let player = null;
  let originalLoop = false;
  let from = null;
  let to = null;
  let loop = "";

  function timestamp(seconds) {
    return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  }

  function sync() {
    play.textContent = player?.paused ? "继续播放" : "暂停";
    rate.value = String(player?.playbackRate ?? 1);
    clip.disabled = from === null || to === null;
    clip.setAttribute("aria-pressed", String(loop === "clip"));
    whole.setAttribute("aria-pressed", String(loop === "whole"));
    status.textContent = loop === "whole" ? "正在循环当前视频"
      : from === null ? "选择起点和终点后可以循环复习片段。"
      : to === null ? `起点 ${timestamp(from)}，请标记终点。`
      : `${loop === "clip" ? "正在循环" : "片段"} ${timestamp(from)}–${timestamp(to)}`;
  }

  function onTime() {
    if (!player.paused && !player.seeking && loop === "clip" && player.currentTime >= to) {
      player.currentTime = from;
    }
  }

  function setLoop(next) {
    loop = next;
    player.loop = next === "whole" || (next === "" && originalLoop);
    sync();
  }

  function switchPlayer(next) {
    if (next === player) return;
    if (player) {
      if (loop) player.loop = originalLoop;
      player.removeEventListener("timeupdate", onTime);
      for (const event of ["play", "pause", "ratechange"]) player.removeEventListener(event, sync);
    }
    player = next;
    from = to = null;
    loop = "";
    host.hidden = !player;
    if (player) {
      originalLoop = player.loop;
      player.addEventListener("timeupdate", onTime);
      for (const event of ["play", "pause", "ratechange"]) player.addEventListener(event, sync);
    }
    sync();
  }

  function refreshPlayer() {
    const visible = Array.from(document.querySelectorAll("video")).filter((video) => {
      const rect = video.getBoundingClientRect();
      return rect.width >= 160 && rect.height >= 90 && rect.bottom > 0 && rect.right > 0 &&
        rect.left < innerWidth && rect.top < innerHeight && getComputedStyle(video).visibility === "visible";
    });
    switchPlayer(visible.find((video) => !video.paused) ?? (visible.includes(player) ? player : visible[0]) ?? null);
  }

  let pending = false;
  function scheduleRefresh() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      refreshPlayer();
    });
  }

  open.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    open.setAttribute("aria-expanded", String(!panel.hidden));
  });
  play.addEventListener("click", async () => {
    if (!player) return;
    try {
      if (player.paused) await player.play();
      else player.pause();
    } catch {
      status.textContent = "播放器暂时无法继续，请使用课程页的播放按钮。";
    }
  });
  rate.addEventListener("change", () => {
    if (!player) return;
    try {
      player.playbackRate = Number(rate.value);
    } catch {
      sync();
      status.textContent = "播放器暂时不支持这个倍速。";
    }
  });
  start.addEventListener("click", () => {
    if (!player) return;
    from = player.currentTime;
    to = null;
    if (loop === "clip") setLoop("");
    else sync();
  });
  end.addEventListener("click", () => {
    if (!player) return;
    if (from === null || player.currentTime <= from + 0.25) {
      status.textContent = "请先选起点，再把终点设在起点之后。";
      return;
    }
    to = player.currentTime;
    sync();
  });
  clip.addEventListener("click", () => {
    if (player && from !== null && to !== null) {
      setLoop(loop === "clip" ? "" : "clip");
      if (loop && (player.currentTime < from || player.currentTime >= to)) player.currentTime = from;
    }
  });
  whole.addEventListener("click", () => {
    if (player) setLoop(loop === "whole" ? "" : "whole");
  });
  new MutationObserver(scheduleRefresh).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("loadedmetadata", scheduleRefresh, true);
  document.addEventListener("play", scheduleRefresh, true);
  window.addEventListener("resize", scheduleRefresh);
  window.addEventListener("scroll", scheduleRefresh, { capture: true, passive: true });
  refreshPlayer();
})();
