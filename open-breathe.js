/* 开屏人物：本地 @rive-app/canvas（vendor/rive，现为 2.58.0），不走 CDN。
   资源 assets/spring.riv（嵌入导出）。画板「春芽_透明_棋盘格预览」必须点名，
   文件里还有 Watermark 等画板，不写 artboard 会落到默认画板。
   状态机 main。悬停摇摆在 .riv 的 Pointer Enter/Exit 里，不要关 Rive listeners。
   DPR 补丁在 index.html、rive.js 之前。autoplay 保持 false，onLoad 里先铺满
   绘制表面、露出画布，再 play()。
   这份导出在开场大约 2.5 秒是满幅黑底 RIVE 水印，onLoad 时已经画在画布上。
   遮罩保持不透明，直到采样不再是满幅黑底，再加 .loaded 淡出，用户才看得到土堆。 */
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

  canvas.getContext("2d", { willReadFrequently: true });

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
      inst.play();
      startWatch();
    },
    onLoadError: function (err) {
      console.error("Rive 加载失败", err);
      showFallback();
    }
  });

  // 满幅近黑才算水印卡。土堆和角色是有颜色的不透明像素，角上是透明的。
  function frameIsCoverCard() {
    var w = canvas.width;
    var h = canvas.height;
    if (w < 8 || h < 8) return true;
    var ctx = canvas.getContext("2d");
    if (!ctx) return true;
    var xs = [2, (w * 0.35) | 0, w >> 1, w - 3];
    var ys = [2, (h * 0.45) | 0, (h * 0.72) | 0, h - 3];
    var dark = 0;
    var painted = 0;
    for (var yi = 0; yi < ys.length; yi++) {
      for (var xi = 0; xi < xs.length; xi++) {
        var pixel;
        try {
          pixel = ctx.getImageData(xs[xi], ys[yi], 1, 1).data;
        } catch (err) {
          return true;
        }
        if (pixel[3] > 180 && pixel[0] < 32 && pixel[1] < 32 && pixel[2] < 32) dark++;
        else if (pixel[3] > 40 && (pixel[0] > 40 || pixel[1] > 40 || pixel[2] > 40)) painted++;
      }
    }
    if (dark >= 10) return true;
    if (painted >= 2) return false;
    return true;
  }

  var watchGen = 0;
  function startWatch() {
    var gen = ++watchGen;
    var started = performance.now();
    function tick() {
      if (gen !== watchGen) return;
      var elapsed = performance.now() - started;
      if (!frameIsCoverCard() || elapsed > 4500) {
        wrap.classList.add("loaded");
        return;
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function coverNow() {
    wrap.classList.add("hold");
    wrap.classList.remove("loaded");
    void wrap.offsetWidth;
    wrap.classList.remove("hold");
  }

  // 任务书要求 fire('replay')。这份文件的触发器不会把入场倒回土堆
  // （状态名会跳一下，画面停在站定姿势），所以接着用同一画板和状态机 reset，
  // 入场才会从头再播。遮罩先盖住，水印结束再淡出。
  function replayFromStart() {
    coverNow();
    inst.reset({
      artboard: ARTBOARD,
      stateMachine: STATE_MACHINE,
      autoplay: true,
      autoBind: true
    });
    inst.resizeDrawingSurfaceToCanvas();
    inst.play();
    startWatch();
  }

  canvas.addEventListener("click", function () {
    var inputs = inst.stateMachineInputs(STATE_MACHINE) || [];
    var replay = inputs.find(function (input) { return input.name === "replay"; });
    if (replay) replay.fire();
    replayFromStart();
  });

  if (typeof ResizeObserver === "function") {
    new ResizeObserver(function () {
      inst.resizeDrawingSurfaceToCanvas();
    }).observe(wrap);
  }
})();
