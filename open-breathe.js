/* 开屏人物位：本地 @rive-app/canvas（vendor/rive，现为 2.58.0），不走 CDN。
   资源 assets/spring.riv（嵌入导出）。画板「春芽_透明_棋盘格预览」必须点名。
   状态机 main；悬停摇摆已内置 Pointer Enter/Exit，不要关 Rive listeners。
   DPR 补丁在 index.html、加载 rive.js 之前。

   spring.riv 时间线开头约 2.5s 是满幅黑底 RIVE 水印（文件内容，不是运行时占位）。
   真正去掉黑底只能重新导出 .riv。页面侧：首播画布保持隐藏并 play()，水印期间用
   .mascot-fallback 静态图占住人物位（避免空白），到点再露画布。不用像素采样。
   点击只 fire replay、不 reset；fire 后不再走黑底段，故重播不再盖静态图。

   手机（max-width: 720px）不播 Rive，只显示静态人物图。 */
(function () {
  var ARTBOARD = "春芽_透明_棋盘格预览";
  var STATE_MACHINE = "main";
  /* 实测 play 后约 2.5s 才有土堆；略提前露出会闪黑底，略晚仍在 3s 验收内。 */
  var WATERMARK_MS = 2450;
  var MOBILE_MQ = window.matchMedia("(max-width: 720px)");

  var wrap = document.getElementById("open-breathe-wrap");
  var canvas = document.getElementById("open-breathe");
  var fallback = document.querySelector(".mascot-fallback");
  if (!canvas || !wrap) return;

  var revealTimer = 0;
  var inst = null;

  function ensureFallbackSrc() {
    if (!fallback) return;
    if (!fallback.getAttribute("src")) {
      fallback.src = fallback.getAttribute("data-src") || "assets/02_mascot_group.png";
    }
  }

  function showFallback() {
    ensureFallbackSrc();
    if (fallback) fallback.hidden = false;
  }

  function hideFallback() {
    if (fallback) fallback.hidden = true;
  }

  function showStaticOnly() {
    wrap.hidden = true;
    if (inst) {
      try { inst.stop(); } catch (err) {}
    }
    showFallback();
  }

  function showCover() {
    canvas.classList.remove("ready");
    wrap.classList.remove("loaded");
    showFallback();
  }

  function revealAnimation() {
    canvas.classList.add("ready");
    wrap.classList.add("loaded");
    hideFallback();
  }

  function scheduleRevealAfterWatermark() {
    if (revealTimer) clearTimeout(revealTimer);
    showCover();
    revealTimer = setTimeout(function () {
      revealTimer = 0;
      if (MOBILE_MQ.matches) return;
      revealAnimation();
    }, WATERMARK_MS);
  }

  if (!window.rive || !window.rive.Rive) {
    showStaticOnly();
    return;
  }

  if (MOBILE_MQ.matches) {
    showStaticOnly();
    return;
  }

  /* 桌面：先露出静态图，加载/水印期间人物位不空。 */
  wrap.hidden = false;
  showCover();

  var rive = window.rive;
  rive.RuntimeLoader.setWasmUrl("vendor/rive/rive.wasm");
  rive.RuntimeLoader.setWasmFallbackUrl("vendor/rive/rive_fallback.wasm");
  if (typeof rive.RuntimeLoader.setWasmThreadsUrl === "function") {
    rive.RuntimeLoader.setWasmThreadsUrl(null);
  }

  inst = new rive.Rive({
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
      /* 画布仍隐藏；先 play，水印在幕后跑，到点再 ready / 遮罩淡出 / 收静态图。 */
      inst.play();
      scheduleRevealAfterWatermark();
    },
    onLoadError: function (err) {
      console.error("Rive 加载失败", err);
      showStaticOnly();
    }
  });

  canvas.addEventListener("click", function () {
    var inputs = inst.stateMachineInputs(STATE_MACHINE) || [];
    var replay = inputs.find(function (input) { return input.name === "replay"; });
    if (replay) replay.fire();
    /* 实测 replay.fire() 不会再走文件开头的黑底段，土堆几乎立刻出现；
       只 fire，不要再盖 2.45s，否则会把土堆整段挡掉。不 reset。 */
  });

  if (typeof ResizeObserver === "function") {
    new ResizeObserver(function () {
      if (!wrap.hidden) inst.resizeDrawingSurfaceToCanvas();
    }).observe(wrap);
  }

  function onViewportChange() {
    if (MOBILE_MQ.matches) {
      if (revealTimer) {
        clearTimeout(revealTimer);
        revealTimer = 0;
      }
      showStaticOnly();
    }
  }

  if (typeof MOBILE_MQ.addEventListener === "function") {
    MOBILE_MQ.addEventListener("change", onViewportChange);
  } else if (typeof MOBILE_MQ.addListener === "function") {
    MOBILE_MQ.addListener(onViewportChange);
  }
})();
