/* 训练进行页：读取家庭真实任务；点「完成训练」时写入 chunya_completions。 */
(function (w, d) {
  'use strict';
  var main = d.getElementById('training-main');
  var timerId = null;
  var startedAt = 0;
  var task = null;

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }
  function dateLabel(iso) {
    var p = String(iso || '').slice(0, 10).split('-');
    return p.length === 3 ? parseInt(p[1], 10) + '月' + parseInt(p[2], 10) + '日' : esc(iso);
  }
  function friendly(error) {
    var msg = String((error && error.message) || error || '');
    if ((error && error.code) === 'PGRST202' || /could not find the function|schema cache/i.test(msg)) {
      return '数据功能还没有启用，请先在 Supabase 执行家庭主页迁移。';
    }
    if (/Failed to fetch|NetworkError/i.test(msg)) return '网络连接失败，请检查网络后再试。';
    if (/登录已失效|jwt/i.test(msg)) return '登录已失效，请重新登录。';
    return msg || '操作失败，请稍后再试。';
  }
  function toast(text) {
    var el = d.getElementById('training-toast');
    el.textContent = text;
    el.hidden = false;
    w.setTimeout(function () { el.hidden = true; }, 2600);
  }
  function rpc(name, args) {
    return w.sb.rpc(name, args || {}).then(function (res) { if (res.error) throw res.error; return res.data; });
  }
  function elapsedText(seconds) {
    var m = Math.floor(seconds / 60), s = seconds % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function showError(message) {
    main.innerHTML = '<div class="page-error"><strong>这次训练没有打开</strong>' + esc(message) +
      '<div class="form-actions"><a class="btn-small btn-soft" href="home.html#daily">返回每日训练</a></div></div>';
  }

  function render() {
    var isDone = !!task.completed;
    var title = '正在训练';
    d.title = esc(task.title) + ' · 春芽';
    var html = '<article class="training-card"><p class="training-kicker">' + (isDone ? '今日训练 · 已完成' : '今日训练 · 进行中') + '</p>' +
      '<h1>' + esc(task.title) + '</h1>' +
      (task.description ? '<p class="training-desc">' + esc(task.description) + '</p>' : '') +
      '<div class="training-meta"><span>预计 ' + esc(task.duration_minutes) + ' 分钟</span><span>安排日期：' + esc(dateLabel(task.due_date)) + '</span></div>';
    if (isDone) {
      html += '<div class="training-done">这次训练已经完成，记录已经保存。' +
        '<br><a class="training-back-link" href="home.html#home">回到家庭主页</a> · <a class="training-back-link" href="home.html#records">查看训练记录</a></div></article>';
      main.innerHTML = html;
      return;
    }
    html += '<div class="training-timer-box"><p class="training-timer-label">练习用时</p><p class="training-timer" id="training-timer">00:00</p></div>' +
      '<div class="training-actions"><button class="btn-small" id="complete-training" type="button">完成训练</button>' +
      '<a class="btn-small btn-soft" href="home.html#home">稍后再练</a></div>' +
      '<p class="training-msg" id="training-msg" role="status">按照视训师给的说明练习，完成时点「完成训练」。</p></article>';
    main.innerHTML = html;
    startedAt = Date.now();
    var timer = d.getElementById('training-timer');
    timerId = w.setInterval(function () {
      var elapsed = Math.floor((Date.now() - startedAt) / 1000);
      timer.textContent = elapsedText(elapsed);
    }, 1000);
    d.getElementById('complete-training').addEventListener('click', complete);
  }

  async function complete() {
    var btn = d.getElementById('complete-training');
    var msg = d.getElementById('training-msg');
    btn.disabled = true;
    btn.textContent = '正在保存…';
    msg.classList.remove('err');
    msg.textContent = '正在保存完成记录…';
    try {
      await rpc('chunya_complete_task', { p_task_id: task.id });
      if (timerId) w.clearInterval(timerId);
      try { w.sessionStorage.setItem('chunya.home.flash', '训练完成啦，已经记到今天的足迹里。'); } catch (e) {}
      msg.textContent = '训练完成，记录已保存。';
      w.setTimeout(function () { w.location.replace('home.html#home'); }, 450);
    } catch (error) {
      msg.textContent = friendly(error);
      msg.classList.add('err');
      btn.disabled = false;
      btn.textContent = '完成训练';
    }
  }

  (async function boot() {
    try {
      var session = await w.sb.auth.getSession();
      if (!session.data || !session.data.session) {
        w.location.replace('login.html');
        return;
      }
      w.state.user = session.data.session.user;
      var taskId = new URLSearchParams(w.location.search).get('task');
      if (!taskId) { showError('没有指明要打开哪一条训练任务。'); return; }
      var data = await rpc('chunya_get_home', {});
      var all = [].concat(Array.isArray(data.tasks) ? data.tasks : [], Array.isArray(data.today_tasks) ? data.today_tasks : []);
      for (var i = 0; i < all.length; i++) {
        if (String(all[i].id) === String(taskId)) { task = all[i]; break; }
      }
      if (!task) { showError('找不到这条训练任务，可能不是当前家庭的安排。'); return; }
      if (!data.family || !data.child) { showError('请先完成家庭和孩子信息。'); return; }
      render();
    } catch (error) {
      showError(friendly(error));
    }
  })();

  w.addEventListener('beforeunload', function () { if (timerId) w.clearInterval(timerId); });
})(window, document);
