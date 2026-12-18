/* 训练师邀请码页。assets/trainer-invite.riv 的 Artboard 1 / State Machine 1 / ViewModel1（1280×800）。
   只从 PC 身份选择进入：本机还没有 chunya.identityChoice.v1.<用户 id> 时，第一次松开「是我」
   且记下的是 trainer。已经记过身份的人留在身份选择页。移动端不进这页。
   未登录回登录页，和身份选择页一样。
   左上「返回」回 identity.html，不回登录页，也不退出登录。
   文件里没有返回用的视图模型属性，「← 返回」是画面上的字图，所以按画板上这块字的位置接点击。
   「确定」的悬停、按下由文件自己的监听器改 confirmHovered / confirmPressed，并驱动状态机；
   网页不手动改这两个值。
   邀请码是叠在原框上的透明输入：输入框里不放提示字、不另画框。
   兑换要在数据库核对且通过后的去向未定，本页不提交邀请码、不写 profiles.role。 */
(function (w) {
  var ART_W = 1280;
  var ART_H = 800;
  var TEXT_PX = 16;
  // 「← 返回」字形大约 x 38–93、y 40–55。热区留边，右缘停在 logo（约从 x 112 起）左边。
  var BACK = { x0: 12, y0: 16, x1: 104, y1: 76 };

  function resize(r) {
    r.resizeDrawingSurfaceToCanvas();
  }

  function showFallback() {
    var fallback = document.getElementById('trainer-invite-fallback');
    if (fallback) fallback.hidden = false;
  }

  function artboardPoint(canvas, event) {
    var rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: ((event.clientX - rect.left) / rect.width) * ART_W,
      y: ((event.clientY - rect.top) / rect.height) * ART_H
    };
  }

  function inBack(canvas, event) {
    var point = artboardPoint(canvas, event);
    if (!point) return false;
    return point.x >= BACK.x0 && point.x <= BACK.x1 && point.y >= BACK.y0 && point.y <= BACK.y1;
  }

  function wireBack(canvas) {
    var armed = false;
    var left = false;

    canvas.addEventListener('pointerdown', function (event) {
      if (left) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      armed = inBack(canvas, event);
    });

    w.addEventListener('pointerup', function (event) {
      if (!armed || left) return;
      var hit = inBack(canvas, event);
      armed = false;
      if (!hit) return;
      left = true;
      w.location.href = 'identity.html';
    });

    w.addEventListener('pointercancel', function () {
      armed = false;
    });
  }

  function fitType(canvas, input) {
    var h = canvas.getBoundingClientRect().height;
    if (!h) return;
    input.style.fontSize = (TEXT_PX * h / ART_H) + 'px';
    input.style.lineHeight = input.getBoundingClientRect().height + 'px';
  }

  function wireInput(canvas) {
    var input = document.getElementById('invite-code');
    if (!input) return;
    input.value = '';
    input.hidden = false;
    function fit() { fitType(canvas, input); }
    fit();
    w.addEventListener('resize', fit);
  }

  function wire(r, canvas) {
    var vmi = r.viewModelInstance;
    if (!vmi) {
      showFallback();
      return;
    }
    wireInput(canvas);
  }

  function useRuntime() {
    w.rive.RuntimeLoader.setWasmUrl('vendor/rive/rive.wasm');
    w.rive.RuntimeLoader.setWasmFallbackUrl(null);
    w.rive.RuntimeLoader.setWasmThreadsUrl(null);
  }

  function start(canvas) {
    useRuntime();

    var r = new w.rive.Rive({
      src: 'assets/trainer-invite.riv',
      canvas: canvas,
      autoplay: true,
      autoBind: true,
      artboard: 'Artboard 1',
      stateMachines: 'State Machine 1',
      layout: new w.rive.Layout({
        fit: w.rive.Fit.Contain,
        alignment: w.rive.Alignment.Center
      }),
      onLoad: function () {
        canvas.hidden = false;
        wire(r, canvas);
        wireBack(canvas);
        w.requestAnimationFrame(function () { resize(r); });
        w.addEventListener('resize', function () { resize(r); });
      },
      onLoadError: function () {
        showFallback();
      }
    });
    return r;
  }

  function goLogin() {
    w.location.replace('login.html');
  }

  (async function boot() {
    var canvas = document.getElementById('trainer-invite-canvas');
    if (!canvas || !w.sb || !w.sb.auth) {
      goLogin();
      return;
    }
    try {
      var res = await w.sb.auth.getSession();
      if (!res.data || !res.data.session || !res.data.session.user) {
        goLogin();
        return;
      }
      w.state = w.state || { user: null, profile: null };
      w.state.user = res.data.session.user;
    } catch (e) {
      goLogin();
      return;
    }
    start(canvas);
  })();
})(window);
