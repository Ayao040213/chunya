/* 开屏人物位：本地 @rive-app/canvas（vendor/rive，现为 2.58.0），不走 CDN。
   资源 assets/spring.riv（嵌入导出）。画板「春芽_透明_棋盘格预览」必须点名。
   状态机 main；悬停摇摆已内置 Pointer Enter/Exit，不要关 Rive listeners。
   DPR 补丁在 index.html、加载 rive.js 之前。
   按任务书：autoplay false；onLoad 里 resize → ready → 遮罩淡出 → play()；
   点击只 fire replay，不做像素采样、不 reset 画板。 */
(function () {
  var ARTBOARD = "春芽_透明_棋盘格预览";
  var STATE_MACHINE = "main";
  var wrap = document.getElementById("open-breathe-wrap");
  var canvas = document.getElementById("open-breathe");
  var fallback = document.querySelector(".mascot-fallback");
  if (!canvas || !wrap) return;

  function showFallback() {
    wrap.hidden = true;
    if (!fallback) return;
    if (!fallback.getAttribute("src")) fallback.src = fallback.getAttribute("data-src");
    fallback.hidden = false;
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

  var inst = new rive.Rive({
    src: "assets/spring.riv",
    canvas: canvas,
    artboard: ARTBOARD,
    stateMachine: STATE_MACHINE,
    autoplay: false,
    autoBind: true,
    layout: new rive.Layout({
      fit: rive.Fit.Contain,
      alignment: rive.Alignment.Center
    }),
    onLoad: function () {
      inst.resizeDrawingSurfaceToCanvas();
      canvas.classList.add("ready");
      wrap.classList.add("loaded");
      inst.play();
    },
    onLoadError: function (err) {
      console.error("Rive 加载失败", err);
      showFallback();
    }
  });

  canvas.addEventListener("click", function () {
    var inputs = inst.stateMachineInputs(STATE_MACHINE) || [];
    var replay = inputs.find(function (input) { return input.name === "replay"; });
    if (replay) replay.fire();
  });

  if (typeof ResizeObserver === "function") {
    new ResizeObserver(function () {
      inst.resizeDrawingSurfaceToCanvas();
    }).observe(wrap);
  }
})();
