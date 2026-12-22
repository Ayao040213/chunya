/* 训练师工作台：兑换邀请码之后的世界。
   绑定家庭、查看已绑定家庭、布置训练任务，全部走真实数据库 RPC。 */
(function (w, d) {
  'use strict';
  var main = d.getElementById('trainer-main');
  var state = { user: null, data: null, timer: null };

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }
  function dateLabel(iso) {
    var p = String(iso || '').slice(0, 10).split('-');
    return p.length === 3 ? parseInt(p[1], 10) + '月' + parseInt(p[2], 10) + '日' : esc(iso);
  }
  function codeText(code) {
    var value = String(code || '').toUpperCase();
    return value.length === 8 ? value.slice(0, 4) + '-' + value.slice(4) : value;
  }
  function friendlyError(error) {
    var msg = String((error && error.message) || error || '');
    if ((error && error.code) === 'PGRST202' || /could not find the function|schema cache/i.test(msg)) {
      return '数据功能还没有启用，请先在 Supabase 执行家庭主页迁移。';
    }
    if (/Failed to fetch|NetworkError/i.test(msg)) return '网络连接失败，请检查网络后再试。';
    if (/jwt|请先登录/i.test(msg)) return '登录已失效，请重新登录。';
    return msg || '操作失败，请稍后再试。';
  }
  function toast(text) {
    var el = d.getElementById('trainer-toast');
    el.textContent = text;
    el.hidden = false;
    if (state.timer) w.clearTimeout(state.timer);
    state.timer = w.setTimeout(function () { el.hidden = true; }, 2800);
  }
  function rpc(name, args) {
    return w.sb.rpc(name, args || {}).then(function (res) { if (res.error) throw res.error; return res.data; });
  }
  function renderError(error) {
    main.innerHTML = '<div class="page-error"><strong>训练师工作台暂时打不开</strong>' + esc(friendlyError(error)) +
      '<div class="form-actions"><button class="btn-small" type="button" data-retry>再试一次</button>' +
      '<button class="btn-small btn-soft" type="button" data-logout>退出登录</button></div></div>';
  }

  function taskMini(task) {
    return '<li class="task-mini"><span class="trainer-task-date">' + esc(dateLabel(task.due_date)) + '</span>' +
      '<strong class="trainer-task-main">' + esc(task.title) + '</strong>' +
      (task.completed ? '<span class="trainer-done">已完成</span>' : '<span class="trainer-pending">待完成</span>') +
      '<span>' + esc(task.duration_minutes) + ' 分钟</span></li>';
  }

  function familyPanel(family, today) {
    var child = family.child;
    var title = child ? esc(child.name) + ' · ' + esc(child.age) + '岁' : '还没有填写孩子信息';
    var tasks = Array.isArray(family.tasks) ? family.tasks : [];
    return '<section class="trainer-panel trainer-family" data-family-card="' + esc(family.id) + '">' +
      '<h2>' + title + '</h2>' +
      '<p class="trainer-code">家庭 ID：<strong>' + esc(codeText(family.family_code)) + '</strong> · 绑定于 ' + esc(dateLabel(family.bound_at)) + '</p>' +
      '<details class="assign-box"><summary>给这个家庭布置训练</summary>' +
        '<form class="assign-form" data-family-id="' + esc(family.id) + '">' +
          '<div class="assign-grid">' +
            '<label class="field wide">任务名称<input name="title" type="text" maxlength="80" required placeholder="例如：今天的小练习"></label>' +
            '<label class="field wide">说明（选填）<textarea name="description" maxlength="500" placeholder="把做法和注意事项写清楚"></textarea></label>' +
            '<label class="field">预计时长（分钟）<input name="duration" type="number" min="1" max="180" step="1" value="10" required></label>' +
            '<label class="field">安排日期<input name="due" type="date" min="' + esc(today) + '" value="' + esc(today) + '" required></label>' +
          '</div>' +
          '<div class="form-actions"><button class="btn-small" type="submit">布置任务</button>' +
            '<span class="form-msg" role="status"></span></div>' +
        '</form>' +
      '</details>' +
      (tasks.length ? '<ul class="task-mini-list">' + tasks.map(taskMini).join('') + '</ul>' :
        '<p class="info-note">还没有给这个家庭布置过训练任务。</p>') +
    '</section>';
  }

  function render() {
    var data = state.data;
    var families = Array.isArray(data.families) ? data.families : [];
    var today = data.server_today;
    var name = (data.trainer && data.trainer.name) || '视训师';
    main.innerHTML = '<h1>训练师工作台</h1>' +
      '<p class="subtitle">' + esc(name) + '，你好。让家长把家庭 ID 发给你，添加家庭后就可以给孩子布置训练。</p>' +
      '<section class="trainer-panel"><h2>添加家庭</h2>' +
        '<p class="info-note">输入家长家庭主页上的 8 位家庭 ID。绑定成功后，你才能看到这个家庭并为其安排训练。</p>' +
        '<form id="bind-family-form">' +
          '<div class="form-inline"><label class="field" for="bind-code">家庭 ID<input id="bind-code" name="code" type="text" maxlength="12" autocomplete="off" placeholder="例如 ABCD-EFGH" required></label>' +
          '<button class="btn-small" id="bind-btn" type="submit">添加家庭</button></div>' +
          '<p class="form-msg" id="bind-msg" role="status"></p>' +
        '</form>' +
      '</section>' +
      '<section class="trainer-panel"><h2>已绑定家庭 <span aria-hidden="true">· ' + families.length + '</span></h2>';
    if (!families.length) {
      main.innerHTML += '<div class="empty-state trainer-empty"><h2>还没有绑定家庭</h2><p>先请家长把家庭主页上的家庭 ID 发给你，再在上面的输入框添加。</p></div>';
    } else {
      main.innerHTML += families.map(function (family) { return familyPanel(family, today); }).join('');
    }
    main.innerHTML += '</section><p class="trainer-note">训练记录只表示练习是否完成，不作医疗效果承诺。请按孩子实际情况布置合适的内容。</p>';
  }

  function setFormMsg(form, text, err) {
    var el = form.querySelector('.form-msg');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('err', !!err);
  }

  async function refresh() {
    state.data = await rpc('chunya_get_trainer_home', {});
    render();
  }

  async function bindFamily(form) {
    var input = form.querySelector('#bind-code');
    var btn = form.querySelector('#bind-btn');
    var raw = input.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (raw.length !== 8) {
      setFormMsg(form, '家庭 ID 应该是 8 位字母和数字', true);
      input.focus();
      return;
    }
    setFormMsg(form, '正在查找家庭……', false);
    btn.disabled = true;
    try {
      var result = await rpc('chunya_bind_family', { p_code: raw });
      setFormMsg(form, '', false);
      await refresh();
      toast(result && result.already ? '这个家庭已经绑定过了' : '家庭已添加并绑定');
    } catch (error) {
      setFormMsg(form, friendlyError(error), true);
      btn.disabled = false;
    }
  }

  async function assignTask(form) {
    var familyId = form.getAttribute('data-family-id');
    var titleInput = form.querySelector('[name="title"]');
    var descInput = form.querySelector('[name="description"]');
    var durationInput = form.querySelector('[name="duration"]');
    var dueInput = form.querySelector('[name="due"]');
    var btn = form.querySelector('button[type="submit"]');
    var title = titleInput.value.trim();
    var desc = descInput.value.trim();
    var duration = Number(durationInput.value);
    var due = dueInput.value;
    if (!title || title.length > 80) {
      setFormMsg(form, '请填写 1 到 80 个字的任务名称', true);
      titleInput.focus();
      return;
    }
    if (!Number.isInteger(duration) || duration < 1 || duration > 180) {
      setFormMsg(form, '预计时长请填写 1 到 180 分钟', true);
      durationInput.focus();
      return;
    }
    if (!due) {
      setFormMsg(form, '请选择安排日期', true);
      dueInput.focus();
      return;
    }
    setFormMsg(form, '正在布置任务……', false);
    btn.disabled = true;
    try {
      await rpc('chunya_assign_task', {
        p_family_id: familyId,
        p_title: title,
        p_description: desc,
        p_duration_minutes: duration,
        p_due_date: due
      });
      await refresh();
      toast('训练任务已经布置给这个家庭');
    } catch (error) {
      setFormMsg(form, friendlyError(error), true);
      btn.disabled = false;
    }
  }

  main.addEventListener('submit', function (event) {
    event.preventDefault();
    if (event.target.id === 'bind-family-form') bindFamily(event.target);
    else if (event.target.classList.contains('assign-form')) assignTask(event.target);
  });
  main.addEventListener('click', function (event) {
    if (event.target.closest('[data-retry]')) boot();
    if (event.target.closest('[data-logout]')) logout();
  });
  d.querySelector('.trainer-head').addEventListener('click', function (event) {
    if (event.target.closest('[data-logout]')) logout();
  });

  async function logout() {
    try { await w.sb.auth.signOut(); } catch (e) {}
    w.location.replace('login.html');
  }

  async function boot() {
    main.innerHTML = '<div class="loading-mask" role="status">正在打开训练师工作台…</div>';
    try {
      var session = await w.sb.auth.getSession();
      if (!session.data || !session.data.session) { w.location.replace('login.html'); return; }
      state.user = session.data.session.user;
      w.state.user = state.user;
      await refresh();
    } catch (error) {
      renderError(error);
    }
  }

  boot();
})(window, document);
