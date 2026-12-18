/* 训练师邀请码页。assets/trainer-invite.riv 的 Artboard 1 / State Machine 1 / ViewModel1（1280×800）。
   只从 PC 身份选择进入：本机还没有 chunya.identityChoice.v1.<用户 id> 时，第一次松开「是我」
   且记下的是 trainer。已经记过身份的人留在身份选择页。移动端不进这页。
   未登录回登录页，和身份选择页一样。
   左上返回是网页统一的单箭头按钮（back-button.css），点击回 identity.html，不回登录页，也不退出登录。
   画板里旧的「← 返回」由网页返回区替换，不再按坐标接画板的点击。
   文件自己的确定按钮只到旧规则（悬停整面加深）；网页在原位置换成原生按钮，
   按全站绿色主按钮统一规则显示悬停和按下，旧 Rive 按钮由米白底挡住、不再接收点击。
   邀请码是叠在原框上的透明输入：输入框里不放提示字、不另画框。
   兑换要在数据库核对且通过后的去向未定，本页不提交邀请码、不写 profiles.role。 */
(function (w) {
  var ART_H = 800;
  var TEXT_PX = 16;

  function resize(r) {
    r.resizeDrawingSurfaceToCanvas();
  }

  function showFallback() {
    var fallback = document.getElementById('trainer-invite-fallback');
    if (fallback) fallback.hidden = false;
  }

  function showBack() {
    var back = document.getElementById('trainer-invite-back');
    if (back) back.hidden = false;
  }

  function showConfirm() {
    var layer = document.getElementById('trainer-confirm-layer');
    if (layer) layer.hidden = false;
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
        showBack();
        showConfirm();
        wire(r, canvas);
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
