/* 春芽登录域：逻辑自仓库 js/auth.js 照抄。依赖 window.sb / window.state；afterLogin 调用 window.home（春芽页内联占位分流）。
   适配：显隐用清空 inline display，让 login-form.css 的 flex 列继续居中；根目录 cloud 仍用 display:block。
   登录页把 Chunya.routeNewUserToIdentity 设为 true 后：还没在本机记下身份选择的用户去 identity.html，
   已经记下的仍进占位首页。PC 在松开「是我」时写入，移动端在点中「家庭」或「训练师」时写入，键相同。
   这个标记只写在本机 localStorage，不写 profiles.role。注册成功仍去 login.html。
   管理员看 profiles.role === 'admin'，不看本机身份选择。登录页设 routeAdminToPages 后改走页面清单；
   注册页设 adminSeesForm 后留在注册表单。其他角色的跳转不动。 */
(function (w) {
  var T = (w.Chunya = w.Chunya || {});

  function $(id) {
    return (w.$ || document.getElementById.bind(document))(id);
  }

  // 把 Supabase 英文错误映射成中文可执行文案
  function errText(msg) {
    msg = String(msg || '');
    if (/invalid login credentials/i.test(msg)) return '邮箱或密码错误';
    if (/already registered/i.test(msg)) return '该邮箱已注册，请直接登录';
    if (/email not confirmed/i.test(msg)) return '邮箱未确认，请先到邮箱点确认链接';
    if (/duplicate key/i.test(msg)) return '数据重复，请勿重复提交';
    if (/row-level security|policy/i.test(msg)) return '没有权限操作';
    if (/jwt expired|invalid jwt|token expired/i.test(msg)) return '登录已过期，请重新登录';
    if (/failed to fetch|network/i.test(msg)) return '网络连接失败，请检查网络后重试';
    if (/rate limit/i.test(msg)) return '操作太频繁，请稍后再试';
    return msg;
  }

  function thrownAuthText(e) {
    var msg = (e && e.message) ? e.message : '';
    return errText(msg) || '网络连接失败，请检查网络后重试';
  }

  function hideAdminView() {
    var admin = document.getElementById('admin-view');
    if (admin) admin.style.display = 'none';
  }

  function showLogin() {
    $('login-view').style.display = '';
    $('main-view').style.display = 'none';
    hideAdminView();
  }

  function showMain() {
    $('login-view').style.display = 'none';
    $('main-view').style.display = '';
    hideAdminView();
  }

  function showAdmin() {
    $('login-view').style.display = 'none';
    $('main-view').style.display = 'none';
    var admin = document.getElementById('admin-view');
    if (admin) admin.style.display = '';
  }

  function showMsg(text, ok) {
    var m = $('msg');
    m.textContent = text;
    m.className = 'msg ' + (ok ? 'ok' : 'err');
  }

  async function signUp() {
    var sb = w.sb;
    var email = $('email').value.trim(), password = $('password').value;
    if (!email || !password) { showMsg('请填写邮箱和密码'); return; }
    showMsg('正在注册……');
    try {
      var res = await sb.auth.signUp({ email: email, password: password });
      if (res.error) { showMsg('注册失败：' + errText(res.error.message)); return; }
      // 注册一律按家长。授权码升级（register_therapist）由老板后续再加，此处不调用。
      // 注册成功直接去登录页。确认邮箱开启时通常没有会话。
      // 若响应里已有会话，先清掉本机登录态再跳转，否则 login.html 会因 getSession 按登录成功处理。
      // 注册这条仍只进登录页。登录成功后的去向在 afterLogin。
      if (res.data && res.data.session) {
        try { await sb.auth.signOut({ scope: 'local' }); } catch (e) {}
      }
      w.location.href = 'login.html';
    } catch (e) {
      showMsg('注册失败：' + thrownAuthText(e));
    }
  }

  async function signIn() {
    var sb = w.sb;
    var email = $('email').value.trim(), password = $('password').value;
    if (!email || !password) { showMsg('请填写邮箱和密码'); return; }
    showMsg('正在登录……');
    try {
      var res = await sb.auth.signInWithPassword({ email: email, password: password });
      if (res.error) { showMsg('登录失败：' + errText(res.error.message)); return; }
      await afterLogin(res.data.user);
    } catch (e) {
      showMsg('登录失败：' + thrownAuthText(e));
    }
  }

  async function signOut() {
    await w.sb.auth.signOut();
    w.state.user = null;
    w.state.profile = null;
    showLogin();
  }

  // 本机记下身份选择。不是账号角色，不写 profiles。PC 与移动端共用这一键。
  function identityChoiceKey(userId) {
    return 'chunya.identityChoice.v1.' + userId;
  }

  function readIdentityChoice(userId) {
    if (!userId) return null;
    try {
      var raw = w.localStorage.getItem(identityChoiceKey(userId));
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (data && (data.choice === 'family' || data.choice === 'trainer')) return data.choice;
    } catch (e) {}
    return null;
  }

  function writeIdentityChoice(userId, choice) {
    if (!userId || (choice !== 'family' && choice !== 'trainer')) return false;
    try {
      w.localStorage.setItem(identityChoiceKey(userId), JSON.stringify({
        choice: choice,
        confirmedAt: new Date().toISOString()
      }));
      return true;
    } catch (e) {
      return false;
    }
  }

  function isAdmin() {
    return !!(w.state.profile && w.state.profile.role === 'admin');
  }

  // 登录后：读档案。管理员不走新用户身份选择。
  // 注册页要看表单时设 adminSeesForm；登录页设 routeAdminToPages，由页面打开清单或占位首页。
  // 其他角色仍只在登录页、且本机还没记下身份选择时去 identity.html，已经记下的进占位首页。
  async function afterLogin(user) {
    w.state.user = user;
    await loadProfile();
    if (isAdmin() && T.adminSeesForm) {
      showLogin();
      return;
    }
    if (isAdmin() && T.routeAdminToPages && typeof w.showAdminPages === 'function') {
      w.showAdminPages();
      return;
    }
    var savedIdentity = readIdentityChoice(user && user.id);
    if (T.routeNewUserToIdentity && !savedIdentity) {
      w.location.href = 'identity.html';
      return;
    }
    // 已经确认过身份并登录的账号进入真实页面，不再停在占位首页。
    if (savedIdentity === 'family') {
      w.location.replace('home.html#home');
      return;
    }
    if (savedIdentity === 'trainer') {
      w.location.replace(w.state.profile && w.state.profile.role === 'therapist' ? 'trainer-home.html' : 'trainer-invite.html');
      return;
    }
    showMain();
    if (typeof w.home === 'function') w.home();
  }

  async function loadProfile() {
    var res = await w.sb.from('profiles').select('role, name, family_id').eq('id', w.state.user.id).single();
    if (res.error || !res.data) { w.state.profile = { role: 'parent', name: '', family_id: null }; return; }
    w.state.profile = res.data;
  }

  T.errText = errText;
  T.thrownAuthText = thrownAuthText;
  T.showLogin = showLogin;
  T.showMain = showMain;
  T.showAdmin = showAdmin;
  T.isAdmin = isAdmin;
  T.showMsg = showMsg;
  T.signUp = signUp;
  T.signIn = signIn;
  T.signOut = signOut;
  T.afterLogin = afterLogin;
  T.loadProfile = loadProfile;
  T.readIdentityChoice = readIdentityChoice;
  T.writeIdentityChoice = writeIdentityChoice;

  // 保持原函数名可被 cloud 内联绑定： $('login-btn').onclick = signIn
  w.errText = errText;
  w.thrownAuthText = thrownAuthText;
  w.showLogin = showLogin;
  w.showMain = showMain;
  w.showAdmin = showAdmin;
  w.isAdmin = isAdmin;
  w.showMsg = showMsg;
  w.signUp = signUp;
  w.signIn = signIn;
  w.signOut = signOut;
  w.afterLogin = afterLogin;
  w.loadProfile = loadProfile;
  w.readIdentityChoice = readIdentityChoice;
  w.writeIdentityChoice = writeIdentityChoice;
})(window);
