/* 孩子信息页。assets/child-info.riv 的 Artboard 1 / State Machine 1 / ViewModel1（1280×800）。
   只从 PC 身份选择进入：本机还没有 chunya.identityChoice.v1.<用户 id> 时，第一次松开「是我」
   且记下的是 family。已经记过身份的人不进这页。训练师不进这页。移动端不进这页。
   未登录回登录页，和身份选择页一样。
   左上返回是网页统一的单箭头按钮（back-button.css），点击回 identity.html，不回登录页，也不退出登录。
   画板里旧的「← 返回」由网页返回区替换，不再按坐标接画板的点击。
   「确定」是叠在原按钮位置上的原生按钮，补上画板没有的按下反馈。
   它仍然不跳页，不把名字或年龄写进数据库；通过后的去向等老板定。
   状态机没有焦点节点，ViewModel1 也没有名字，文件自己接不上键盘。
   名字和自定义年龄是叠在原框上的透明输入：自定义只留数字，选中时盖住「自定义」三个字。 */
(function (w) {
  var ART_W = 1280;
  var ART_H = 800;
  // 名字框仍用 16px Regular。自定义数字单独对齐年龄按钮上的字形。
  var TEXT_PX = 16;
  var CUSTOM_TEXT_PX = 19;
  // 点自定义后视图模型 selectedAge 变成 13。
  var CUSTOM_AGE = 13;
  var CUSTOM_HIT = { x: 622, y: 469 };

  function resize(r) {
    r.resizeDrawingSurfaceToCanvas();
  }

  function showFallback() {
    var fallback = document.getElementById('child-info-fallback');
    if (fallback) fallback.hidden = false;
  }

  function showBack() {
    var back = document.getElementById('child-info-back');
    if (back) back.hidden = false;
  }

  function showConfirm() {
    var layer = document.getElementById('child-confirm-layer');
    if (layer) layer.hidden = false;
  }

  function forwardTap(canvas, artX, artY) {
    var rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    var clientX = rect.left + (artX / ART_W) * rect.width;
    var clientY = rect.top + (artY / ART_H) * rect.height;
    canvas.dispatchEvent(new MouseEvent('mousedown', {
      bubbles: true, cancelable: true, clientX: clientX, clientY: clientY, button: 0, buttons: 1
    }));
    canvas.dispatchEvent(new MouseEvent('mouseup', {
      bubbles: true, cancelable: true, clientX: clientX, clientY: clientY, button: 0, buttons: 0
    }));
  }

  function fitType(canvas, nameInput, customInput) {
    var h = canvas.getBoundingClientRect().height;
    if (!h) return;
    nameInput.style.fontSize = (TEXT_PX * h / ART_H) + 'px';
    customInput.style.fontSize = (CUSTOM_TEXT_PX * h / ART_H) + 'px';
    nameInput.style.lineHeight = nameInput.getBoundingClientRect().height + 'px';
    customInput.style.lineHeight = customInput.getBoundingClientRect().height + 'px';
  }

  function digitsOnly(value) {
    return String(value || '').replace(/\D/g, '');
  }

  function wireInputs(canvas, vmi) {
    var nameInput = document.getElementById('child-name');
    var customInput = document.getElementById('child-custom-age');
    if (!nameInput || !customInput) return;
    nameInput.value = '';
    customInput.value = '';
    nameInput.hidden = false;
    customInput.hidden = false;

    function fit() { fitType(canvas, nameInput, customInput); }
    fit();
    w.addEventListener('resize', fit);

    var selected = vmi && vmi.number('selectedAge');
    function customChosen() {
      return !!(selected && selected.value === CUSTOM_AGE);
    }
    function paintCustom() {
      var show = customChosen() || document.activeElement === customInput;
      customInput.classList.toggle('is-selected', show);
    }
    if (selected && selected.on) selected.on(paintCustom);

    customInput.addEventListener('beforeinput', function (event) {
      if (event.data && /\D/.test(event.data)) event.preventDefault();
    });
    customInput.addEventListener('input', function () {
      var digits = digitsOnly(customInput.value);
      if (digits !== customInput.value) customInput.value = digits;
    });
    customInput.addEventListener('pointerdown', function () {
      forwardTap(canvas, CUSTOM_HIT.x, CUSTOM_HIT.y);
    });
    customInput.addEventListener('focus', paintCustom);
    customInput.addEventListener('blur', function () {
      w.requestAnimationFrame(paintCustom);
    });
  }

  function wire(r, canvas) {
    var vmi = r.viewModelInstance;
    if (!vmi) showFallback();
    wireInputs(canvas, vmi);
  }

  function useRuntime() {
    w.rive.RuntimeLoader.setWasmUrl('vendor/rive/rive.wasm');
    w.rive.RuntimeLoader.setWasmFallbackUrl(null);
    w.rive.RuntimeLoader.setWasmThreadsUrl(null);
  }

  function start(canvas) {
    useRuntime();

    var r = new w.rive.Rive({
      src: 'assets/child-info.riv',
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
    var canvas = document.getElementById('child-info-canvas');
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
