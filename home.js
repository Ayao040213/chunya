/* 家庭主页真实数据层。
   右侧所有名字、日期、家庭 ID、训练任务、本周足迹、最近记录都来自 Supabase RPC；
   宽屏的 Rive 文件只负责左栏的视觉和鼠标反馈。窄屏用原生导航。 */
(function (w, d) {
  'use strict';

  var ROUTES = [
    { id: 'home', label: '首页' },
    { id: 'daily', label: '每日训练' },
    { id: 'plan', label: '训练计划' },
    { id: 'records', label: '训练记录' },
    { id: 'family', label: '我的家庭' },
    { id: 'growth', label: '芽芽成长' },
    { id: 'shop', label: '春日商店' }
  ];
  var state = { user: null, profile: null, data: null, route: 'home', rive: null, toastTimer: null };
  var main = d.getElementById('home-main');

  function $(id) { return d.getElementById(id); }
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  function codeText(code) {
    var value = String(code || '').toUpperCase();
    return value.length === 8 ? value.slice(0, 4) + '-' + value.slice(4) : value;
  }

  function dateLabel(iso) {
    var parts = String(iso || '').slice(0, 10).split('-');
    if (parts.length !== 3) return iso || '';
    return parseInt(parts[1], 10) + '月' + parseInt(parts[2], 10) + '日';
  }

  function addDays(iso, amount) {
    var parts = String(iso).split('-').map(Number);
    var date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + amount));
    return date.toISOString().slice(0, 10);
  }

  function friendlyError(error) {
    var msg = String((error && error.message) || error || '');
    var code = error && error.code;
    if (code === 'PGRST202' || /could not find the function|schema cache/i.test(msg)) {
      return '首页的数据功能还没有启用：请先在 Supabase 的 SQL Editor 里执行迁移文件 supabase/migrations/202612220001_family_home_real.sql。';
    }
    if (/请先登录|jwt|session/i.test(msg)) return '登录已失效，请重新登录。';
    if (/Failed to fetch|NetworkError|load failed/i.test(msg)) return '网络连接失败，请检查网络后再试。';
    return msg || '操作失败，请稍后再试。';
  }

  function showToast(text) {
    var el = $('home-toast');
    if (!el) return;
    el.textContent = text;
    el.hidden = false;
    if (state.toastTimer) w.clearTimeout(state.toastTimer);
    state.toastTimer = w.setTimeout(function () { el.hidden = true; }, 2800);
  }

  function callRpc(name, args) {
    return w.sb.rpc(name, args || {}).then(function (res) {
      if (res.error) throw res.error;
      return res.data;
    });
  }

  function routeFromHash() {
    var raw = String(w.location.hash || '').replace(/^#\/?/, '').split(/[?&]/)[0];
    return ROUTES.some(function (r) { return r.id === raw; }) ? raw : 'home';
  }

  function navigate(route) {
    if (!ROUTES.some(function (r) { return r.id === route; })) route = 'home';
    if (routeFromHash() === route && w.location.hash) render();
    else w.location.hash = route;
  }

  function setActiveNav(route) {
    var links = d.querySelectorAll('[data-route]');
    Array.prototype.forEach.call(links, function (link) {
      var active = link.getAttribute('data-route') === route;
      link.classList.toggle('active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  function syncRiveSelection() {
    if (!state.rive || !state.rive.viewModelInstance) return;
    var index = ROUTES.map(function (r) { return r.id; }).indexOf(state.route);
    try {
      state.rive.viewModelInstance.number('selectedItem').value = index < 0 ? 0 : index;
    } catch (e) {}
  }

  function initRive() {
    var canvas = $('home-rive');
    if (!canvas || !w.rive) {
      var app = $('home-app');
      if (app) app.classList.add('rive-failed');
      return;
    }
    try {
      w.rive.RuntimeLoader.setWasmUrl('vendor/rive/rive.wasm');
      w.rive.RuntimeLoader.setWasmFallbackUrl(null);
      w.rive.RuntimeLoader.setWasmThreadsUrl(null);
      var instance = null;
      var options = {
        src: 'assets/family-home.riv',
        canvas: canvas,
        autoplay: true,
        autoBind: true,
        artboard: '家庭主页',
        stateMachine: 'State Machine 1',
        layout: new w.rive.Layout({ fit: w.rive.Fit.Contain, alignment: w.rive.Alignment.Center }),
        onLoad: function () {
          state.rive = instance;
          canvas.classList.add('loaded');
          if (instance && instance.resizeDrawingSurfaceToCanvas) {
            w.requestAnimationFrame(function () { instance.resizeDrawingSurfaceToCanvas(); });
          }
          syncRiveSelection();
        },
        onLoadError: function () {
          var app = $('home-app');
          if (app) app.classList.add('rive-failed');
        }
      };
      instance = new w.rive.Rive(options);
    } catch (e) {
      var app = $('home-app');
      if (app) app.classList.add('rive-failed');
    }

    canvas.addEventListener('click', function (event) {
      var rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var x = (event.clientX - rect.left) * 1280 / rect.width;
      var y = (event.clientY - rect.top) * 800 / rect.height;
      if (x < 24 || x > 216) return;
      var index = Math.floor((y - 148) / 64);
      if (index < 0 || index > 6) return;
      var top = 148 + index * 64;
      if (y < top || y > top + 56) return;
      navigate(ROUTES[index].id);
    });
  }

  function headTools() {
    var data = state.data || {};
    return '<div class="head-tools"><span class="head-date">' + esc(dateLabel(data.server_today)) +
      '</span><button class="logout-link" type="button" data-logout>退出</button></div>';
  }

  function dashHead(title) {
    return '<div class="dash-head"><h1>' + esc(title) + '</h1>' + headTools() + '</div>';
  }

  function pageHead(title, lead) {
    return '<div class="page-head"><div><h1>' + esc(title) + '</h1>' +
      (lead ? '<p class="page-lead">' + esc(lead) + '</p>' : '') +
      '</div>' + headTools() + '</div>';
  }

  function setupEmpty(title, text, linkText) {
    return '<div class="empty-state"><h2>' + esc(title) + '</h2><p>' + esc(text) + '</p>' +
      '<a class="btn-small" href="child-info.html">' + esc(linkText) + '</a></div>';
  }

  function bindText(data) {
    if (!data.trainer) return '还没有绑定视训师';
    var name = String(data.trainer.name || '').trim() || '视训师';
    if (name === '视训师') return '已绑定视训师';
    return '已绑定 ' + name + (name.indexOf('视训师') >= 0 ? '' : ' 视训师');
  }

  function weekInfo(data) {
    var start = data.week_start || data.server_today;
    var done = Array.isArray(data.week_completed_dates) ? data.week_completed_dates : [];
    var days = ['一', '二', '三', '四', '五', '六', '日'];
    var html = '<ol class="week-days" aria-label="本周训练足迹">';
    for (var i = 0; i < 7; i++) {
      var date = addDays(start, i);
      var isDone = done.indexOf(date) >= 0;
      html += '<li class="week-day' + (isDone ? ' done' : '') + '" style="--i:' + i + '" title="周' + days[i] +
        ' ' + esc(dateLabel(date)) + (isDone ? ' 已完成' : ' 尚无完成记录') + '"><span>' + days[i] + '</span>' +
        '<span class="week-dot" aria-hidden="true"></span></li>';
    }
    html += '</ol>';
    return { html: html, count: days.filter(function (_, j) { return done.indexOf(addDays(start, j)) >= 0; }).length };
  }

  function homeMarkup(data) {
    if (!data.family) {
      return '<div class="dashboard">' + dashHead('欢迎回来，家长') +
        '<div class="empty-state"><h2>先把家庭空间建起来</h2><p>填好孩子的名字和年龄，春芽会为这个家庭生成一个专属家庭 ID，之后视训师才能绑定并安排训练。</p>' +
        '<div class="setup-flow"><span>1. 填写孩子信息</span><span>2. 得到家庭 ID</span><span>3. 视训师绑定家庭</span></div>' +
        '<a class="btn-small" href="child-info.html">填写孩子信息</a></div></div>';
    }
    if (!data.child) {
      return '<div class="dashboard">' + dashHead('欢迎回来，家长') +
        '<div class="empty-state"><h2>还差孩子信息</h2><p>把孩子的名字和年龄补好，首页就会用孩子的名字问候，并开始记录本周的训练足迹。</p>' +
        '<a class="btn-small" href="child-info.html">补齐孩子信息</a></div></div>';
    }

    var tasks = Array.isArray(data.today_tasks) ? data.today_tasks : [];
    var pending = tasks.filter(function (task) { return !task.completed; });
    var active = pending[0] || null;
    var todayDone = tasks.length > 0 && pending.length === 0;
    var summaryHTML = '';
    var buttonHTML = '';
    if (active) {
      summaryHTML = '<p class="today-task-name">' + esc(active.title) + '</p><p class="today-task-meta">约 ' +
        esc(active.duration_minutes) + ' 分钟' + (pending.length > 1 ? ' · 还有 ' + (pending.length - 1) + ' 项待完成' : '') + '</p>';
      buttonHTML = '<a class="btn-train" href="training.html?task=' + encodeURIComponent(active.id) + '">开始训练</a>';
    } else if (tasks.length) {
      summaryHTML = '<p class="today-message">今天完成啦，做得很好。</p>';
      buttonHTML = '<button class="btn-train" type="button" disabled>今日已完成</button>';
    } else {
      summaryHTML = '<p class="today-message">' + (data.trainer ? '视训师还没有布置今天的训练。' : '等待视训师绑定后，再安排今天的训练。') + '</p>';
      buttonHTML = '<button class="btn-train" type="button" disabled>暂无训练</button>';
    }

    var week = weekInfo(data);
    var recent = Array.isArray(data.recent) ? data.recent : [];
    var recentHTML = recent.length ? '<ul class="recent-list">' + recent.map(function (item) {
      return '<li class="recent-row"><span class="recent-bullet" aria-hidden="true"></span><span>' +
        esc(dateLabel(item.done_date)) + '</span><span class="recent-task">' + esc(item.title) + '</span></li>';
    }).join('') + '</ul>' : '<p class="recent-empty">还没有完成记录，开始第一次训练后会记在这里。</p>';
    var familyCode = codeText(data.family.code);
    var childName = String(data.child.name);

    return '<div class="dashboard">' + dashHead('欢迎回来，' + childName) +
      '<div class="dash-grid">' +
        '<section class="card today-card" aria-labelledby="today-title"><h2 class="card-title" id="today-title">今日训练</h2>' +
          '<div class="today-summary">' + summaryHTML + '</div>' + buttonHTML +
          '<img class="today-mascot' + (todayDone ? ' is-celebrating' : '') + '" src="assets/' +
            (todayDone ? 'home-sprout-celebrate.png' : 'home-sprout.png') + '" width="142" height="190" alt="' +
            (todayDone ? '春芽举手庆祝今天的训练完成' : '') + '">' +
        '</section>' +
        '<section class="card child-card" aria-label="我的孩子"><p class="child-subtitle">我的孩子</p>' +
          '<p class="child-name">' + esc(childName) + ' · ' + esc(data.child.age) + '岁</p>' +
          '<p class="child-binding">' + esc(bindText(data)) + '</p>' +
          '<button class="child-family copy-button" type="button" data-copy="' + esc(data.family.code) +
            '" title="复制家庭 ID" aria-label="复制家庭 ID ' + esc(familyCode) + '">家庭 ID：' + esc(familyCode) + ' <span class="copy-hint">复制</span></button>' +
          '<img class="child-avatar" src="assets/home-child-avatar.png" width="96" height="96" alt="">' +
        '</section>' +
      '</div>' +
      '<section class="card week-card" aria-label="本周足迹"><h2 class="week-title">本周足迹</h2>' + week.html +
        '<p class="week-count">已完成 ' + week.count + ' 天</p></section>' +
      '<section class="card recent-card" aria-label="最近记录"><h2 class="recent-title">最近记录</h2>' +
        '<a class="recent-link" href="#records">查看全部记录 <span class="chevron" aria-hidden="true"></span></a>' +
        recentHTML + '</section>' +
      '</div>';
  }

  function renderSetupPage(title, lead, text) {
    return '<div class="page-view">' + pageHead(title, lead) + setupEmpty('先把家庭空间建起来', text, '填写孩子信息') + '</div>';
  }

  function taskCard(task, mode) {
    var done = !!task.completed;
    var action = '';
    if (mode === 'daily') {
      action = done ? '<span class="btn-small" aria-label="已完成">已完成</span>'
        : '<a class="btn-small" href="training.html?task=' + encodeURIComponent(task.id) + '">开始训练</a>';
    } else if (mode === 'plan') {
      action = done ? '<span class="btn-small" aria-label="已完成">已完成</span>'
        : task.due_date <= state.data.server_today
          ? '<a class="btn-small" href="training.html?task=' + encodeURIComponent(task.id) + '">开始训练</a>'
          : '<span class="task-meta"><span class="task-state">待到 ' + esc(dateLabel(task.due_date)) + '</span></span>';
    }
    var meta = '约 ' + esc(task.duration_minutes) + ' 分钟' +
      (mode === 'plan' ? ' · ' + esc(dateLabel(task.due_date)) : '') +
      (done ? ' · <span class="task-state">已完成</span>' : '');
    return '<article class="task-card' + (done ? ' completed' : '') + '"><div class="task-main"><h2' +
      (done ? ' class="done"' : '') + '>' + esc(task.title) + '</h2>' +
      (task.description ? '<p>' + esc(task.description) + '</p>' : '') +
      '<div class="task-meta">' + meta + '</div></div>' + action + '</article>';
  }

  function renderDaily(data) {
    var title = '每日训练';
    if (!data.family) return renderSetupPage(title, '', '先填好孩子信息，再等待视训师绑定家庭和安排训练。');
    var tasks = Array.isArray(data.today_tasks) ? data.today_tasks : [];
    var html = '<div class="page-view">' + pageHead(title, dateLabel(data.server_today) + ' · 今天的训练安排') + '<div id="daily-list">';
    if (!tasks.length) {
      html += '<div class="empty-state"><h2>今天还没有训练安排</h2><p>' +
        (data.trainer ? '视训师还没有为今天布置任务。可以到「训练计划」看看后面的安排。' : '先把家庭 ID 发给视训师，绑定成功后对方才能为家庭安排训练。') +
        '</p><a class="btn-small btn-soft" href="#' + (data.trainer ? 'plan' : 'family') + '">' +
        (data.trainer ? '查看训练计划' : '查看家庭 ID') + '</a></div>';
    } else {
      html += '<div class="task-list">' + tasks.map(function (task) { return taskCard(task, 'daily'); }).join('') + '</div>';
    }
    return html + '</div></div>';
  }

  function renderPlan(data) {
    var title = '训练计划';
    if (!data.family) return renderSetupPage(title, '', '先建立家庭，再由视训师为家庭安排训练计划。');
    var tasks = Array.isArray(data.tasks) ? data.tasks : [];
    var html = '<div class="page-view">' + pageHead(title, data.trainer ? '来自 ' + data.trainer.name + ' 的安排，按日期整理在这里。' :
      '绑定视训师后，家庭收到的训练安排会显示在这里。') + '<div id="plan-list">';
    if (!tasks.length) {
      html += '<div class="empty-state"><h2>还没有训练计划</h2><p>' +
        (data.trainer ? '视训师还没有布置任务。今天的任务是空的，不用着急。' : '还没有绑定视训师。可以把「我的家庭」里的家庭 ID 发给视训师。') +
        '</p><a class="btn-small btn-soft" href="#' + (data.trainer ? 'daily' : 'family') + '">' +
        (data.trainer ? '查看每日训练' : '查看我的家庭') + '</a></div>';
    } else {
      html += '<div class="task-list">' + tasks.map(function (task) { return taskCard(task, 'plan'); }).join('') + '</div>';
    }
    return html + '</div></div>';
  }

  function renderRecords(data) {
    var title = '训练记录';
    if (!data.family) return renderSetupPage(title, '', '建立家庭并完成训练后，记录会出现在这里。');
    var history = Array.isArray(data.history) ? data.history : [];
    var stats = data.stats || {};
    var html = '<div class="page-view">' + pageHead(title, '已经完成 ' + (stats.total_completed || 0) + ' 次训练，累计 ' + (stats.total_minutes || 0) + ' 分钟。') + '<div id="record-list">';
    if (!history.length) {
      html += '<div class="empty-state"><h2>还没有训练记录</h2><p>完成第一次训练后，日期、任务名称和用时都会留在这里。</p>' +
        '<a class="btn-small btn-soft" href="#daily">查看每日训练</a></div>';
    } else {
      html += '<div class="task-list">' + history.map(function (item) {
        return '<article class="task-card completed"><div class="task-main"><h2>' + esc(dateLabel(item.done_date)) + ' · ' + esc(item.title) + '</h2>' +
          (item.description ? '<p>' + esc(item.description) + '</p>' : '') +
          '<div class="task-meta">约 ' + esc(item.duration_minutes) + ' 分钟 · <span class="task-state">已完成</span></div></div>' +
          '<span class="btn-small" aria-label="已完成">已完成</span></article>';
      }).join('') + '</div>';
    }
    return html + '</div></div>';
  }

  function renderFamily(data) {
    var title = '我的家庭';
    if (!data.family) return renderSetupPage(title, '', '填好孩子信息后，这里会出现专属家庭 ID 和绑定状态。');
    var code = String(data.family.code || '').toUpperCase();
    var child = data.child || { name: '', age: 5 };
    var options = '';
    for (var age = 1; age <= 18; age++) {
      options += '<option value="' + age + '"' + (Number(child.age) === age ? ' selected' : '') + '>' + age + ' 岁</option>';
    }
    return '<div class="page-view">' + pageHead(title, '家庭 ID 用于让视训师绑定家庭；孩子资料可以在这里修改。') +
      '<div class="family-grid">' +
        '<section class="card info-card"><h2>家庭专属 ID</h2><p class="big-code">' + esc(codeText(code)) + '</p>' +
          '<div class="info-row"><button class="btn-small btn-soft" type="button" data-copy="' + esc(code) + '">复制家庭 ID</button></div>' +
          '<p class="info-note">' + (data.trainer ? '当前绑定：' + esc(bindText(data).replace(/^已绑定\s*/, '')) : '还没有绑定视训师') + '</p>' +
          '<p class="info-note">把家庭 ID 发给视训师，对方在训练师端输入后就能绑定这个家庭，并为孩子安排训练。</p></section>' +
        '<section class="card info-card"><h2>孩子信息</h2>' +
          '<form id="family-child-form" novalidate>' +
            '<label class="field" for="family-child-name">孩子名字<input id="family-child-name" name="name" type="text" maxlength="20" autocomplete="off" value="' + esc(child.name) + '" required></label>' +
            '<label class="field" for="family-child-age">年龄<select id="family-child-age" name="age">' + options + '</select></label>' +
            '<div class="form-actions"><button class="btn-small" id="family-save-btn" type="submit">保存资料</button>' +
              '<span class="form-msg" id="family-form-msg" role="status"></span></div>' +
          '</form></section>' +
      '</div><p class="soft-note">家庭 ID 相当于绑定凭证，请不要随手发到公开群里。</p></div>';
  }

  function renderGrowth(data) {
    var title = '芽芽成长';
    if (!data.family) return renderSetupPage(title, '', '每完成一次训练，这里都会留下一个小足迹。');
    var stats = data.stats || {};
    var week = weekInfo(data);
    var total = Number(stats.total_completed || 0);
    var minutes = Number(stats.total_minutes || 0);
    var msg = total === 0 ? '第一片小芽还在等你。完成第一次训练后，这里会留下它的足迹。' :
      '已经完成 ' + total + ' 次训练，累计 ' + minutes + ' 分钟。慢一点也没关系，每一次练习都算数。';
    var badges = [
      { text: '第一次完成', ok: total >= 1 },
      { text: '完成 3 次训练', ok: total >= 3 },
      { text: '累计练习 30 分钟', ok: minutes >= 30 },
      { text: '本周完成 3 天', ok: week.count >= 3 }
    ];
    return '<div class="page-view">' + pageHead(title, '这里只记录练习的足迹，不排名，也不替代视光专业人士的判断。') +
      '<div class="growth-hero"><img src="assets/home-sprout.png" alt="加油的春芽"><p>' + esc(msg) + '</p></div>' +
      '<div class="stats-grid">' +
        '<div class="card stat-card"><p class="stat-value">' + total + '</p><p class="stat-label">累计完成训练（次）</p></div>' +
        '<div class="card stat-card"><p class="stat-value">' + minutes + '</p><p class="stat-label">累计练习时长（分钟）</p></div>' +
        '<div class="card stat-card"><p class="stat-value">' + week.count + '</p><p class="stat-label">本周完成天数</p></div>' +
      '</div><div class="badges">' + badges.map(function (b) {
        return '<span class="badge' + (b.ok ? ' earned' : '') + '">' + (b.ok ? '已获得 · ' : '未解锁 · ') + esc(b.text) + '</span>';
      }).join('') + '</div><p class="soft-note">数字来自真实完成记录。成绩不作医疗效果承诺；如有视力或健康方面的疑问，请咨询具备资质的专业人士。</p></div>';
  }

  function renderShop() {
    return '<div class="page-view">' + pageHead('春日商店', '这里暂时只是一个入口。') +
      '<div class="empty-state"><h2>商店还在准备中</h2><p>目前没有上架的商品，也没有需要付款或兑换的东西。等我们准备好后，会在这里明确说明。</p></div></div>';
  }

  function render() {
    state.route = routeFromHash();
    setActiveNav(state.route);
    syncRiveSelection();
    if (!state.data) return;
    var data = state.data;
    var html = '';
    if (state.route === 'home') html = homeMarkup(data);
    else if (state.route === 'daily') html = renderDaily(data);
    else if (state.route === 'plan') html = renderPlan(data);
    else if (state.route === 'records') html = renderRecords(data);
    else if (state.route === 'family') html = renderFamily(data);
    else if (state.route === 'growth') html = renderGrowth(data);
    else html = renderShop(data);
    main.innerHTML = html;
    var labels = {
      home: '家庭主页 · 春芽', daily: '每日训练 · 春芽', plan: '训练计划 · 春芽', records: '训练记录 · 春芽',
      family: '我的家庭 · 春芽', growth: '芽芽成长 · 春芽', shop: '春日商店 · 春芽'
    };
    d.title = labels[state.route] || '家庭主页 · 春芽';
    main.scrollTop = 0;
    w.scrollTo(0, 0);
  }

  function renderError(error) {
    main.innerHTML = '<div class="page-error"><strong>家庭主页暂时打不开</strong>' + esc(friendlyError(error)) +
      '<div class="form-actions"><button class="btn-small" type="button" data-retry>再试一次</button>' +
      '<button class="btn-small btn-soft" type="button" data-logout>退出登录</button></div></div>';
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && w.isSecureContext) await navigator.clipboard.writeText(text);
      else throw new Error('clipboard unavailable');
      showToast('已复制家庭 ID');
    } catch (e) {
      try {
        var ta = d.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        d.body.appendChild(ta);
        ta.select();
        var ok = d.execCommand('copy');
        d.body.removeChild(ta);
        showToast(ok ? '已复制家庭 ID' : '复制失败，请长按家庭 ID 手动复制');
      } catch (err) {
        showToast('复制失败，请长按家庭 ID 手动复制');
      }
    }
  }

  async function saveChildForm(form) {
    var name = form.querySelector('#family-child-name');
    var ageField = form.querySelector('#family-child-age');
    var msg = form.querySelector('#family-form-msg');
    var button = form.querySelector('#family-save-btn');
    var value = name.value.trim();
    var age = Number(ageField.value);
    if (!value || value.length > 20) {
      msg.textContent = '请填写 1 到 20 个字的名字';
      msg.classList.add('err');
      name.focus();
      return;
    }
    if (!Number.isInteger(age) || age < 1 || age > 18) {
      msg.textContent = '请选择 1 到 18 岁的年龄';
      msg.classList.add('err');
      return;
    }
    msg.classList.remove('err');
    msg.textContent = '正在保存……';
    button.disabled = true;
    try {
      await callRpc('chunya_save_child', { p_name: value, p_age: age });
      state.data = await callRpc('chunya_get_home');
      render();
      showToast('孩子资料已保存');
    } catch (e) {
      msg.textContent = friendlyError(e);
      msg.classList.add('err');
      button.disabled = false;
    }
  }

  async function logout() {
    try { await w.sb.auth.signOut(); } catch (e) {}
    w.location.replace('login.html');
  }

  main.addEventListener('click', function (event) {
    var copy = event.target.closest('[data-copy]');
    if (copy) { copyText(copy.getAttribute('data-copy')); return; }
    if (event.target.closest('[data-logout]')) { logout(); return; }
    if (event.target.closest('[data-retry]')) { boot(); return; }
  });

  main.addEventListener('submit', function (event) {
    if (event.target.id === 'family-child-form') {
      event.preventDefault();
      saveChildForm(event.target);
    }
  });

  w.addEventListener('hashchange', render);

  async function boot() {
    main.innerHTML = '<div class="loading-mask" role="status">正在打开你的家庭空间…</div>';
    try {
      if (!w.sb || !w.sb.auth) throw new Error('登录服务没有加载出来，请刷新后再试。');
      var session = await w.sb.auth.getSession();
      if (!session.data || !session.data.session || !session.data.session.user) {
        w.location.replace('login.html');
        return;
      }
      state.user = session.data.session.user;
      w.state.user = state.user;
      try {
        var profile = await w.sb.from('profiles').select('role, name, family_id').eq('id', state.user.id).single();
        if (!profile.error && profile.data) {
          state.profile = profile.data;
          w.state.profile = state.profile;
        }
      } catch (e) {}
      state.data = await callRpc('chunya_get_home');
      initRive();
      render();
      var flash = null;
      try {
        flash = w.sessionStorage.getItem('chunya.home.flash');
        if (flash) w.sessionStorage.removeItem('chunya.home.flash');
      } catch (e) {}
      if (flash) showToast(flash);
    } catch (error) {
      renderError(error);
    }
  }

  boot();
})(window, document);
