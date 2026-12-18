/* 身份选择页。宽屏用 assets/identity-select.riv 的 Artboard 1 / State Machine 1（1280×800）。
   视口宽度 ≤ 720px 用 assets/identity-select-mobile.riv 的 Artboard 1 / State Machine 1（390×844）。
   网页只读视图模型，不另画界面，不改 profiles.role。

   PC：IdentityVM。Selected 0 未选，1 家庭，2 训练师
   （文件里点爸爸/孩子/妈妈都会变成 1，点训练师变成 2）。
   「是我」按下时 Down 为 true，松开变 false。未选时不记。
   左上返回按下时 BackDown 为 true，松开后回到登录表单（login.html?form=1），不退出登录。
   松开「是我」时把 family / trainer 记在本机，键是 chunya.identityChoice.v1.<用户 id>。
   写下之前如果这个键还不存在：记下 family 去 child-info.html，记下 trainer 去 trainer-invite.html。
   已经有 family 或 trainer 的人留在本页。

   移动端：IdentityMobileVM。没有「是我」。
   点「家庭」或「训练师」后 familySelected / trainerSelected 变为 true，当时就把同一套本机记录写下。
   移动端不进孩子信息页，也不进训练师邀请码页。
   返回看 backDown，松开后同样去 login.html?form=1，不退出登录。 */
(function (w) {
  var FAMILY = 1;
  var TRAINER = 2;
  var MOBILE_QUERY = '(max-width: 720px)';

  function choiceFromSelected(value) {
    if (value === FAMILY) return 'family';
    if (value === TRAINER) return 'trainer';
    return null;
  }

  function resize(r) {
    r.resizeDrawingSurfaceToCanvas();
  }

  function showFallback() {
    var fallback = document.getElementById('identity-fallback');
    if (fallback) fallback.hidden = false;
  }

  function wire(r) {
    var vmi = r.viewModelInstance;
    if (!vmi) {
      showFallback();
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
      var prior = typeof w.readIdentityChoice === 'function' ? w.readIdentityChoice(user.id) : null;
      if (!w.writeIdentityChoice(user.id, choice)) return;
      if (!prior && choice === 'family') {
        left = true;
        w.location.href = 'child-info.html';
        return;
      }
      if (!prior && choice === 'trainer') {
        left = true;
        w.location.href = 'trainer-invite.html';
      }
    });
  }

  function rememberMobileChoice(choice) {
    var user = w.state && w.state.user;
    if (!choice || !user || typeof w.writeIdentityChoice !== 'function') return;
    w.writeIdentityChoice(user.id, choice);
  }

  function wireMobile(r) {
    var vmi = r.viewModelInstance;
    if (!vmi || vmi.viewModelName !== 'IdentityMobileVM') {
      var vm = r.viewModelByName('IdentityMobileVM');
      var inst = vm && vm.defaultInstance();
      if (!inst) {
        showFallback();
        return;
      }
      r.bindViewModelInstance(inst);
      vmi = r.viewModelInstance;
    }
    if (!vmi) {
      showFallback();
      return;
    }
    var familySelected = vmi.boolean('familySelected');
    var trainerSelected = vmi.boolean('trainerSelected');
    var backDown = vmi.boolean('backDown');
    if (!familySelected || !trainerSelected || !backDown) {
      showFallback();
      return;
    }
    var backArmed = false;
    var left = false;

    familySelected.on(function (selected) {
      if (selected) rememberMobileChoice('family');
    });
    trainerSelected.on(function (selected) {
      if (selected) rememberMobileChoice('trainer');
    });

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
  }

  function useRuntime() {
    w.rive.RuntimeLoader.setWasmUrl('vendor/rive/rive.wasm');
    w.rive.RuntimeLoader.setWasmFallbackUrl(null);
    w.rive.RuntimeLoader.setWasmThreadsUrl(null);
  }

  function start(canvas) {
    useRuntime();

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
        showFallback();
      }
    });
    return r;
  }

  function startMobile(canvas) {
    useRuntime();

    var r = new w.rive.Rive({
      src: 'assets/identity-select-mobile.riv',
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
        wireMobile(r);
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
    var pcCanvas = document.getElementById('identity-canvas');
    var mobileCanvas = document.getElementById('identity-canvas-mobile');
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

    var mobileQuery = w.matchMedia(MOBILE_QUERY);
    var pcRuntime = null;
    var mobileRuntime = null;

    function showForViewport() {
      if (mobileQuery.matches) {
        if (!mobileRuntime) mobileRuntime = startMobile(mobileCanvas);
        else resize(mobileRuntime);
      } else if (!pcRuntime) {
        pcRuntime = start(pcCanvas);
      } else {
        resize(pcRuntime);
      }
    }

    showForViewport();
    if (mobileQuery.addEventListener) {
      mobileQuery.addEventListener('change', showForViewport);
    } else if (mobileQuery.addListener) {
      mobileQuery.addListener(showForViewport);
    }
  })();
})(window);
