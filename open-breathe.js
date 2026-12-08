/* 开屏人物位：@rive-app/canvas 2.58.0（MIT），随静态站一起提供，不走 CDN。
   实名以 runtime 列出的为准（规范 §4.2：粗读字符串不要当状态名用）：
   - 画板不是 "main"。英雄画板是「春芽_透明_棋盘格预览」（1299×1693）。
   - 状态机不是 "State Machine 1"。那个名字只在水印画板上。
     英雄状态机叫 "main"，输入 replay 是 Trigger。
   - 四条线性动画没有名字，循环标记都是 loop。页面只播状态机，不单独播时间线，
     避免把开场整段 loop。状态名在 runtime 里是空字符串，这里不另起 Intro/Idle。
   文件开头约两秒是导出水印（黑底 R）。画布先不显示，角落不再是纯黑后再露出来，
   这样开屏仍是暖米白，水印不进画面。 */
(function () {
  var ARTBOARD = "春芽_透明_棋盘格预览";
  var STATE_MACHINE = "main";
  var canvas = document.getElementById("open-breathe");
  var fallback = document.querySelector(".mascot-fallback");
  if (!canvas) return;

  function showFallback() {
    canvas.hidden = true;
    if (fallback) {
    if (!fallback.getAttribute("src")) fallback.src = fallback.getAttribute("data-src");
    fallback.hidden = false;
  }
  }

  if (!window.rive || !window.rive.Rive) {
    showFallback();
    return;
  }

  var rive = window.rive;
  rive.RuntimeLoader.setWasmUrl("vendor/rive/rive.wasm");
  rive.RuntimeLoader.setWasmFallbackUrl("vendor/rive/rive_fallback.wasm");
  if (typeof rive.RuntimeLoader.setWasmThreadsUrl === "function") {
    rive.RuntimeLoader.setWasmThreadsUrl(null);
  }

  canvas.getContext("2d", { willReadFrequently: true });
  var revealed = false;
  var sawCover = false;

  function cornerCovered(pixel) {
    return pixel[3] > 180 && pixel[0] < 28 && pixel[1] < 28 && pixel[2] < 28;
  }

  function sampleCorner(x, y) {
    var ctx = canvas.getContext("2d");
    if (!ctx || canvas.width < 4 || canvas.height < 4) return null;
    var sx = Math.max(1, Math.min(canvas.width - 2, x));
    var sy = Math.max(1, Math.min(canvas.height - 2, y));
    try {
      return ctx.getImageData(sx, sy, 1, 1).data;
    } catch (err) {
      return null;
    }
  }

  function reveal() {
    if (revealed) return;
    revealed = true;
    canvas.classList.add("is-on");
    canvas.removeAttribute("aria-hidden");
  }

  // 只在水印快结束时抽几次角落像素，不在每一帧读画布，避免拖慢状态机。
  function watchCover() {
    if (revealed) return;
    var w = canvas.width;
    var h = canvas.height;
    var corners = [
      sampleCorner(2, 2),
      sampleCorner(w - 3, 2),
      sampleCorner(2, h - 3),
      sampleCorner(w - 3, h - 3)
    ];
    if (corners.some(function (pixel) { return !pixel; })) return;
    if (corners.every(cornerCovered)) sawCover = true;
    else if (sawCover) reveal();
  }

  var inst = new rive.Rive({
    src: "assets/chunya-open-breathe.riv",
    canvas: canvas,
    autoplay: true,
    artboard: ARTBOARD,
    stateMachine: STATE_MACHINE,
    shouldDisableRiveListeners: true,
    layout: new rive.Layout({
      fit: rive.Fit.Contain,
      alignment: rive.Alignment.Center
    }),
    onLoad: function () {
      inst.resizeDrawingSurfaceToCanvas();
      var tries = 0;
      function poke() {
        if (revealed) return;
        tries += 1;
        watchCover();
        if (revealed) return;
        if (tries >= 16) {
          reveal();
          return;
        }
        setTimeout(poke, 150);
      }
      setTimeout(poke, 1700);
    },
    onLoadError: function () {
      showFallback();
    }
  });

  window.addEventListener("resize", function () {
    inst.resizeDrawingSurfaceToCanvas();
  });
})();
