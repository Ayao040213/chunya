-- 春芽 · 家庭主页真实数据
--
-- 在 Supabase 项目的 SQL Editor 里整份执行一次即可。
-- 家庭、孩子、绑定、训练任务、完成记录都以这里的新表为准。
-- 客户端不直接读写这些表，只调用下面受权限检查的 RPC。

begin;

create table if not exists public.chunya_families (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  family_code text not null unique check (family_code ~ '^[A-F0-9]{8}$'),
  created_at timestamptz not null default now()
);

create table if not exists public.chunya_children (
  family_id uuid primary key references public.chunya_families(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 20),
  age smallint not null check (age between 1 and 18),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.chunya_trainer_links (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references auth.users(id) on delete cascade,
  family_id uuid not null unique references public.chunya_families(id) on delete cascade,
  bound_at timestamptz not null default now()
);
create index if not exists chunya_trainer_links_trainer_idx
  on public.chunya_trainer_links(trainer_id);

create table if not exists public.chunya_tasks (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.chunya_families(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 500),
  duration_minutes integer not null default 10 check (duration_minutes between 1 and 180),
  due_date date not null default ((now() at time zone 'Asia/Shanghai')::date),
  created_at timestamptz not null default now()
);
create index if not exists chunya_tasks_family_due_idx
  on public.chunya_tasks(family_id, due_date, created_at);

create table if not exists public.chunya_completions (
  task_id uuid primary key references public.chunya_tasks(id) on delete cascade,
  family_id uuid not null references public.chunya_families(id) on delete cascade,
  completed_by uuid not null references auth.users(id) on delete cascade,
  completed_at timestamptz not null default now()
);
create index if not exists chunya_completions_family_time_idx
  on public.chunya_completions(family_id, completed_at);

alter table public.chunya_families enable row level security;
alter table public.chunya_children enable row level security;
alter table public.chunya_trainer_links enable row level security;
alter table public.chunya_tasks enable row level security;
alter table public.chunya_completions enable row level security;

-- 只走受控函数；不给 anon / authenticated 直接读写表的权限。
revoke all on public.chunya_families, public.chunya_children,
  public.chunya_trainer_links, public.chunya_tasks, public.chunya_completions
  from anon, authenticated;

create or replace function public.chunya_normalize_code(p_code text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

-- 保存孩子信息；没有家庭就以当前登录账号新建一个家庭，并生成专属家庭 ID。
create or replace function public.chunya_save_child(p_name text, p_age integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_family public.chunya_families%rowtype;
  v_code text;
begin
  if v_uid is null then
    raise exception '请先登录';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 20 then
    raise exception '请填写 1 到 20 个字的名字';
  end if;
  if p_age is null or p_age < 1 or p_age > 18 then
    raise exception '请选择 1 到 18 岁的年龄';
  end if;

  select * into v_family from public.chunya_families where owner_id = v_uid;
  if not found then
    loop
      v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
      begin
        insert into public.chunya_families(owner_id, family_code)
        values (v_uid, v_code)
        returning * into v_family;
        exit;
      exception when unique_violation then
        -- 极小概率的 ID 碰撞，再生成一个。
      end;
    end loop;
  end if;

  insert into public.chunya_children(family_id, name, age)
  values (v_family.id, v_name, p_age)
  on conflict (family_id) do update
    set name = excluded.name,
        age = excluded.age,
        updated_at = now();

  return jsonb_build_object(
    'ok', true,
    'family_code', v_family.family_code
  );
end;
$$;

-- 一次性训练师邀请码：在数据库里加锁核销，成功后把账号角色改为 therapist。
create or replace function public.chunya_redeem_invite(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := public.chunya_normalize_code(p_code);
  v_row public.trainer_invite_codes%rowtype;
  v_role text;
begin
  if v_uid is null then
    raise exception '请先登录';
  end if;
  select role into v_role from public.profiles where id = v_uid;
  if v_role is null then
    raise exception '账号资料还没有准备好，请重新登录后再试';
  end if;
  if v_role = 'therapist' then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if v_role = 'admin' then
    raise exception '管理员账号不需要兑换训练师邀请码';
  end if;
  if char_length(v_code) < 4 then
    raise exception '邀请码无效或已经使用过';
  end if;

  select * into v_row
  from public.trainer_invite_codes
  where upper(btrim(code)) = v_code
  for update;

  if not found or v_row.used_at is not null or v_row.used_by is not null then
    raise exception '邀请码无效或已经使用过';
  end if;

  update public.trainer_invite_codes
  set used_at = now(), used_by = v_uid
  where code = v_row.code;

  update public.profiles
  set role = 'therapist'
  where id = v_uid;

  return jsonb_build_object('ok', true, 'role', 'therapist');
end;
$$;

-- 训练师输入家庭 ID 添加家庭。只接受已核销邀请码、profiles.role = therapist 的账号。
create or replace function public.chunya_bind_family(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_code text := public.chunya_normalize_code(p_code);
  v_family public.chunya_families%rowtype;
  v_link public.chunya_trainer_links%rowtype;
  v_child public.chunya_children%rowtype;
begin
  if v_uid is null then
    raise exception '请先登录';
  end if;
  select role into v_role from public.profiles where id = v_uid;
  if v_role is distinct from 'therapist' then
    raise exception '只有训练师账号可以添加家庭';
  end if;
  if char_length(v_code) <> 8 then
    raise exception '没有找到这个家庭 ID';
  end if;

  select * into v_family from public.chunya_families where family_code = v_code;
  if not found then
    raise exception '没有找到这个家庭 ID';
  end if;

  select * into v_link from public.chunya_trainer_links where family_id = v_family.id;
  if found then
    if v_link.trainer_id = v_uid then
      return jsonb_build_object('ok', true, 'already', true, 'family_id', v_family.id);
    end if;
    raise exception '这个家庭已经绑定了其他视训师';
  end if;

  begin
    insert into public.chunya_trainer_links(trainer_id, family_id)
    values (v_uid, v_family.id);
  exception when unique_violation then
    -- 两个训练师同时输入同一个家庭 ID 时，只有一个能成功。
    raise exception '这个家庭已经绑定了其他视训师';
  end;

  select * into v_child from public.chunya_children where family_id = v_family.id;
  return jsonb_build_object(
    'ok', true,
    'family_id', v_family.id,
    'child_name', coalesce(v_child.name, ''),
    'child_age', v_child.age
  );
end;
$$;

-- 家长首页、每日训练、训练计划、训练记录、我的家庭、芽芽成长共用的真实数据。
create or replace function public.chunya_get_home()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Shanghai')::date;
  v_week_start date := v_today - (extract(isodow from v_today)::integer - 1);
  v_week_end date := v_week_start + 6;
  v_family public.chunya_families%rowtype;
  v_child public.chunya_children%rowtype;
  v_trainer_name text;
  v_today_tasks jsonb := '[]'::jsonb;
  v_tasks jsonb := '[]'::jsonb;
  v_week_dates jsonb := '[]'::jsonb;
  v_recent jsonb := '[]'::jsonb;
  v_history jsonb := '[]'::jsonb;
  v_total_completed bigint := 0;
  v_total_minutes bigint := 0;
begin
  if v_uid is null then
    raise exception '请先登录';
  end if;

  select * into v_family from public.chunya_families where owner_id = v_uid;
  if not found then
    return jsonb_build_object(
      'ok', true,
      'server_today', to_char(v_today, 'YYYY-MM-DD'),
      'week_start', to_char(v_week_start, 'YYYY-MM-DD'),
      'family', null, 'child', null, 'trainer', null,
      'today_tasks', '[]'::jsonb, 'tasks', '[]'::jsonb,
      'week_completed_dates', '[]'::jsonb, 'recent', '[]'::jsonb, 'history', '[]'::jsonb,
      'stats', jsonb_build_object('total_completed', 0, 'total_minutes', 0)
    );
  end if;

  select * into v_child from public.chunya_children where family_id = v_family.id;

  select coalesce(nullif(btrim(p.name), ''), '视训师')
    into v_trainer_name
    from public.chunya_trainer_links l
    join public.profiles p on p.id = l.trainer_id
    where l.family_id = v_family.id
    limit 1;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id,
      'title', t.title,
      'description', t.description,
      'duration_minutes', t.duration_minutes,
      'due_date', to_char(t.due_date, 'YYYY-MM-DD'),
      'completed', (c.task_id is not null),
      'completed_at', c.completed_at
    ) order by t.created_at asc), '[]'::jsonb)
    into v_today_tasks
    from public.chunya_tasks t
    left join public.chunya_completions c on c.task_id = t.id
    where t.family_id = v_family.id and t.due_date = v_today;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id,
      'title', t.title,
      'description', t.description,
      'duration_minutes', t.duration_minutes,
      'due_date', to_char(t.due_date, 'YYYY-MM-DD'),
      'completed', (c.task_id is not null),
      'completed_at', c.completed_at
    ) order by t.due_date asc, t.created_at asc), '[]'::jsonb)
    into v_tasks
    from public.chunya_tasks t
    left join public.chunya_completions c on c.task_id = t.id
    where t.family_id = v_family.id
      and t.due_date >= v_today - 6
      and t.due_date <= v_today + 30;

  select coalesce(jsonb_agg(distinct to_char((c.completed_at at time zone 'Asia/Shanghai')::date, 'YYYY-MM-DD')), '[]'::jsonb)
    into v_week_dates
    from public.chunya_completions c
    where c.family_id = v_family.id
      and (c.completed_at at time zone 'Asia/Shanghai')::date between v_week_start and v_week_end;

  select coalesce(jsonb_agg(jsonb_build_object(
      'task_id', r.task_id,
      'title', r.title,
      'duration_minutes', r.duration_minutes,
      'completed_at', r.completed_at,
      'done_date', to_char((r.completed_at at time zone 'Asia/Shanghai')::date, 'YYYY-MM-DD')
    ) order by r.completed_at desc), '[]'::jsonb)
    into v_recent
    from (
      select c.task_id, t.title, t.duration_minutes, c.completed_at
      from public.chunya_completions c
      join public.chunya_tasks t on t.id = c.task_id
      where c.family_id = v_family.id
      order by c.completed_at desc
      limit 2
    ) r;

  select coalesce(jsonb_agg(jsonb_build_object(
      'task_id', t.id,
      'title', t.title,
      'description', t.description,
      'duration_minutes', t.duration_minutes,
      'due_date', to_char(t.due_date, 'YYYY-MM-DD'),
      'completed_at', c.completed_at,
      'done_date', to_char((c.completed_at at time zone 'Asia/Shanghai')::date, 'YYYY-MM-DD')
    ) order by c.completed_at desc), '[]'::jsonb)
    into v_history
    from public.chunya_completions c
    join public.chunya_tasks t on t.id = c.task_id
    where c.family_id = v_family.id;

  select count(*), coalesce(sum(t.duration_minutes), 0)
    into v_total_completed, v_total_minutes
    from public.chunya_completions c
    join public.chunya_tasks t on t.id = c.task_id
    where c.family_id = v_family.id;

  return jsonb_build_object(
    'ok', true,
    'server_today', to_char(v_today, 'YYYY-MM-DD'),
    'week_start', to_char(v_week_start, 'YYYY-MM-DD'),
    'family', jsonb_build_object(
      'id', v_family.id,
      'code', v_family.family_code,
      'created_at', v_family.created_at
    ),
    'child', case when v_child.family_id is null then null else jsonb_build_object('name', v_child.name, 'age', v_child.age) end,
    'trainer', case when v_trainer_name is null then null else jsonb_build_object('name', v_trainer_name) end,
    'today_tasks', v_today_tasks,
    'tasks', v_tasks,
    'week_completed_dates', v_week_dates,
    'recent', v_recent,
    'history', v_history,
    'stats', jsonb_build_object('total_completed', v_total_completed, 'total_minutes', v_total_minutes)
  );
end;
$$;

-- 训练师工作台：当前账号已绑定的家庭、孩子、今天的任务和最近记录。
create or replace function public.chunya_get_trainer_home()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Shanghai')::date;
  v_role text;
  v_name text;
  v_families jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    raise exception '请先登录';
  end if;
  select role, name into v_role, v_name from public.profiles where id = v_uid;
  if v_role is distinct from 'therapist' then
    raise exception '只有训练师账号可以进入训练师工作台';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', f.id,
      'family_code', f.family_code,
      'bound_at', l.bound_at,
      'child', case when ch.family_id is null then null else jsonb_build_object('name', ch.name, 'age', ch.age) end,
      'tasks', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', t.id,
          'title', t.title,
          'description', t.description,
          'duration_minutes', t.duration_minutes,
          'due_date', to_char(t.due_date, 'YYYY-MM-DD'),
          'completed', (co.current_task_id is not null)
        ) order by t.due_date desc, t.created_at desc), '[]'::jsonb)
        from public.chunya_tasks t
        left join (select task_id as current_task_id from public.chunya_completions) co on co.current_task_id = t.id
        where t.family_id = f.id
      )
    ) order by l.bound_at desc), '[]'::jsonb)
    into v_families
    from public.chunya_trainer_links l
    join public.chunya_families f on f.id = l.family_id
    left join public.chunya_children ch on ch.family_id = f.id
    where l.trainer_id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'server_today', to_char(v_today, 'YYYY-MM-DD'),
    'trainer', jsonb_build_object('name', coalesce(nullif(btrim(v_name), ''), '视训师')),
    'families', v_families
  );
end;
$$;

-- 已绑定训练师给家庭布置一条任务。
create or replace function public.chunya_assign_task(
  p_family_id uuid,
  p_title text,
  p_description text default '',
  p_duration_minutes integer default 10,
  p_due_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_title text := btrim(coalesce(p_title, ''));
  v_desc text := btrim(coalesce(p_description, ''));
  v_due date := coalesce(p_due_date, (now() at time zone 'Asia/Shanghai')::date);
  v_task public.chunya_tasks%rowtype;
begin
  if v_uid is null then
    raise exception '请先登录';
  end if;
  select role into v_role from public.profiles where id = v_uid;
  if v_role is distinct from 'therapist' then
    raise exception '只有训练师账号可以布置训练';
  end if;
  if not exists (
    select 1 from public.chunya_trainer_links where trainer_id = v_uid and family_id = p_family_id
  ) then
    raise exception '还没有绑定这个家庭';
  end if;
  if char_length(v_title) < 1 or char_length(v_title) > 80 then
    raise exception '任务名称请填写 1 到 80 个字';
  end if;
  if char_length(v_desc) > 500 then
    raise exception '任务说明不能超过 500 个字';
  end if;
  if p_duration_minutes is null or p_duration_minutes < 1 or p_duration_minutes > 180 then
    raise exception '预计时长请填写 1 到 180 分钟';
  end if;
  if v_due < (now() at time zone 'Asia/Shanghai')::date then
    raise exception '日期不能早于今天';
  end if;

  insert into public.chunya_tasks(family_id, created_by, title, description, duration_minutes, due_date)
  values (p_family_id, v_uid, v_title, v_desc, p_duration_minutes, v_due)
  returning * into v_task;

  return jsonb_build_object(
    'ok', true,
    'task', jsonb_build_object(
      'id', v_task.id,
      'title', v_task.title,
      'description', v_task.description,
      'duration_minutes', v_task.duration_minutes,
      'due_date', to_char(v_task.due_date, 'YYYY-MM-DD')
    )
  );
end;
$$;

-- 家长开始并完成训练。一条任务只记一次完成记录；重复提交也返回成功。
create or replace function public.chunya_complete_task(p_task_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_task public.chunya_tasks%rowtype;
  v_inserted integer := 0;
begin
  if v_uid is null then
    raise exception '请先登录';
  end if;
  select * into v_task from public.chunya_tasks where id = p_task_id;
  if not found then
    raise exception '找不到这个训练任务';
  end if;
  if not exists (
    select 1 from public.chunya_families where id = v_task.family_id and owner_id = v_uid
  ) then
    raise exception '只能完成自己家庭的训练任务';
  end if;

  insert into public.chunya_completions(task_id, family_id, completed_by)
  values (v_task.id, v_task.family_id, v_uid)
  on conflict (task_id) do nothing;
  get diagnostics v_inserted = row_count;

  return jsonb_build_object(
    'ok', true,
    'already', (v_inserted = 0),
    'task_id', v_task.id
  );
end;
$$;

revoke all on function public.chunya_normalize_code(text) from public, anon;
revoke all on function public.chunya_save_child(text, integer) from public, anon;
revoke all on function public.chunya_redeem_invite(text) from public, anon;
revoke all on function public.chunya_bind_family(text) from public, anon;
revoke all on function public.chunya_get_home() from public, anon;
revoke all on function public.chunya_get_trainer_home() from public, anon;
revoke all on function public.chunya_assign_task(uuid, text, text, integer, date) from public, anon;
revoke all on function public.chunya_complete_task(uuid) from public, anon;

grant execute on function public.chunya_save_child(text, integer) to authenticated;
grant execute on function public.chunya_redeem_invite(text) to authenticated;
grant execute on function public.chunya_bind_family(text) to authenticated;
grant execute on function public.chunya_get_home() to authenticated;
grant execute on function public.chunya_get_trainer_home() to authenticated;
grant execute on function public.chunya_assign_task(uuid, text, text, integer, date) to authenticated;
grant execute on function public.chunya_complete_task(uuid) to authenticated;

commit;
