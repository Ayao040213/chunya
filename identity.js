/* 身份选择页。画面和页内交互来自 assets/identity-select.riv 的 Artboard 1 / State Machine 1。
   网页只读视图模型 IdentityVM，不另画界面：
   Selected 0 未选，1 家庭，2 训练师（文件里点爸爸/孩子/妈妈都会变成 1，点训练师变成 2）。
   「是我」按下时 Down 为 true，松开变 false。未选时不记。
   左上返回按下时 BackDown 为 true，松开后回到登录表单（login.html?form=1），不退出登录。
   点「是我」只把 family / trainer 记在本机，不跳转，不改 profiles.role。 */
(function (w) {
  var FAMILY = 1;
  var TRAINER = 2;

  function choiceFromSelected(value) {
    if (value === FAMILY) return 'family';
    if (value === TRAINER) return 'trainer';
    return null;
  }

  function resize(r) {
    r.resizeDrawingSurfaceToCanvas();
  }

  function wire(r) {
    var vmi = r.viewModelInstance;
    var fallback = document.getElementById('identity-fallback');
    if (!vmi) {
      if (fallback) fallback.hidden = false;
      return;
    }
    var selected = vmi.number('Selected');
    var down = vmi.boolean('Down');
    var backDown = vmi.boolean('BackDown');
    var buttonDown = false;
    var backArmed = false;
    var left = false;

    backDown.on(function (pressed) {
      if (pressed) {
        backArmed = true;
        return;
      }
      if (!backArmed || left) return;
      backArmed = false;
      left = true;
      w.location.href = 'login.html?form=1';
    });

    down.on(function (pressed) {
      if (pressed) {
        buttonDown = true;
        return;
      }
      if (!buttonDown || left) return;
      buttonDown = false;
      var choice = choiceFromSelected(selected.value);
      var user = w.state && w.state.user;
      if (!choice || !user || typeof w.writeIdentityChoice !== 'function') return;
      w.writeIdentityChoice(user.id, choice);
    });
  }

  function start(canvas) {
    w.rive.RuntimeLoader.setWasmUrl('vendor/rive/rive.wasm');
    w.rive.RuntimeLoader.setWasmFallbackUrl(null);
    w.rive.RuntimeLoader.setWasmThreadsUrl(null);

    var r = new w.rive.Rive({
      src: 'assets/identity-select.riv',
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
        wire(r);
        w.requestAnimationFrame(function () { resize(r); });
        w.addEventListener('resize', function () { resize(r); });
      },
      onLoadError: function () {
        var fallback = document.getElementById('identity-fallback');
        if (fallback) fallback.hidden = false;
      }
    });
  }

  function goLogin() {
    w.location.replace('login.html');
  }

  (async function boot() {
    var canvas = document.getElementById('identity-canvas');
    if (!w.sb || !w.sb.auth) {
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
