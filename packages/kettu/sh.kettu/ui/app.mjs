// Each mounted frame has its own request map. The host scopes replies to that frame.
const host = globalThis.kettu
const root = document.documentElement
const $ = (id) => document.getElementById(id)
let zh = !host?.locale?.startsWith('en')
const tr = (cn, en) => (zh ? cn : en)
const array = (v) => (Array.isArray(v) ? v : [])
const show = (v) =>
  v == null || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v, null, 2) : String(v)
const date = (v) =>
  v && Number.isFinite(+new Date(v))
    ? new Date(v).toLocaleString(zh ? 'zh-CN' : 'en-GB', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '—'
const count = (n) => (Number.isFinite(n) ? n.toLocaleString() : '—')
const textBytes = (value) => new TextEncoder().encode(value).length
const requests = new Map()
const drafts = new Map()
const queries = new WeakMap()
let sequence = 0,
  page = 'inbox',
  dashboard,
  currentProject,
  loadedAt,
  detail,
  loading,
  saving
let targetBot = '',
  tab = 'active',
  tool = 'route',
  documentFilter = '',
  pageIndex = 0
const icons = {
  inbox: 'M3 13L6 4h12l3 9v7H3z M3 13h5l2 3h4l2-3h5',
  team: 'M15 20v-2a5 5 0 0 0-5-5H8a5 5 0 0 0-5 5v2 M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7 M16 4a3 3 0 0 1 0 6 M17 13a5 5 0 0 1 4 5v2',
  board: 'M3 4h18v16H3z M9 4v16 M15 4v16 M6 8v3 M12 8v7 M18 8v1',
  memory: 'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0v12a8 3 0 0 0 16 0V6 M4 12a8 3 0 0 0 16 0',
  flow: 'M3 3h6v6H3z M15 15h6v6h-6z M6 9v6q0 3 3 3h6 M9 6h9v5 m-3-3 3 3 3-3',
  plan: 'M3 3v18h18 M8 16v-4 M13 16V5 M18 16V9',
  refresh: 'M20 5v5h-5 M20 10a8 8 0 1 0-1 7',
  open: 'M5 19 19 5 M6 5h13v13',
  check: 'M5 12l5 5 9-10',
  plus: 'M12 5v14 M5 12h14',
  search: 'M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M16 15l5 5',
}
function icon(name, size = 16) {
  const ns = 'http://www.w3.org/2000/svg',
    svg = document.createElementNS(ns, 'svg'),
    path = document.createElementNS(ns, 'path')
  for (const [k, v] of Object.entries({
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.7,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  }))
    svg.setAttribute(k, v)
  path.setAttribute('d', icons[name])
  svg.append(path)
  return svg
}
function el(tag, style, ...children) {
  const e = document.createElement(tag)
  if (style) e.className = style
  e.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false))
  return e
}
const box = (style, ...c) => el('div', style, ...c)
const row = (...c) => box('row', ...c),
  lead = (...c) => box('lead', ...c),
  stack = (...c) => box('stack', ...c)
const small = (...c) => el('small', '', ...c),
  meta = (...c) => box('meta', ...c.filter(Boolean).map((s) => el('span', '', show(s))))
const code = (s) => el('code', '', show(s)),
  pre = (s) => el('pre', '', show(s))
const heading = (s) => el('h3', '', show(s)),
  tag = (text, tone = '') => el('span', 'chip ' + tone, show(text))
const panel = (title, ...body) =>
  el('section', 'panel', typeof title === 'string' ? el('h2', '', title) : title, ...body)
const note = (text, tone = 'warn') => box('notice ' + tone, text)
const empty = (text, sign = 'check') => box('empty', icon(sign, 22), text)
const list = (items, render, fallback = tr('暂无记录', 'No entries')) =>
  items.length ? box('list', items.map(render)) : empty(fallback)
const item = (...c) => box('item', ...c)
const fold = (title, ...c) => el('details', '', el('summary', '', title), ...c)
const pairs = (rows) =>
  el(
    'dl',
    '',
    rows.flatMap(([k, v]) => [el('dt', '', k), el('dd', '', v instanceof Node ? v : show(v))]),
  )
const metrics = (...m) =>
  box(
    'band',
    m.map(([k, v]) => box('stat', el('span', '', k), el('strong', '', show(v)))),
  )
const field = (label, control) => el('label', '', el('span', '', label), control)
const rev = (n) => 'rev ' + show(n)
function status(s) {
  const title = {
    running: '运行中',
    needs_you: '待决定',
    idle: '空闲',
    paused: '已暂停',
    waiting: '等待中',
    done: '完成',
    on: '已开启',
    off: '已关闭',
    succeeded: '成功',
    failed: '失败',
    active: '已登记',
    revoked: '已撤回',
    pending_remote_cleanup: '待清理',
    unregistered: '未登记',
    skip: '已跳过',
    skipped: '已跳过',
    submitted: '已提交',
    error: '错误',
    blocked: '受阻',
    approved: '已批准',
    pending: '待审批',
    rejected: '已拒绝',
    changed: '设置变动',
    cancelled: '已取消',
    timed_out: '超时',
    not_reached: '未开始',
    interrupted: '中断',
    dropped: '已放弃',
    queued: '排队中',
    starting: '启动中',
  }
  return tag(
    zh && Object.hasOwn(title, s) ? title[s] : s,
    ['active', 'running', 'done', 'on', 'succeeded', 'approved', 'submitted'].includes(s)
      ? 'good'
      : ['timed_out', 'error', 'failed', 'blocked'].includes(s)
        ? 'bad'
        : ['needs_you', 'waiting', 'pending', 'changed', 'pending_remote_cleanup'].includes(s)
          ? 'warn'
          : '',
  )
}
function input(key, placeholder, lines = 1, max = 1600) {
  const ctl = document.createElement(lines > 1 ? 'textarea' : 'input')
  if (lines > 1) ctl.rows = lines
  ctl.maxLength = max
  ctl.placeholder = placeholder
  ctl.value = drafts.get(key) || ''
  ctl.oninput = () => drafts.set(key, ctl.value)
  return ctl
}
function select(items, value, change) {
  const ctl = el('select', '')
  for (const [k, label] of items) {
    const o = el('option', '', label)
    o.value = k
    ctl.append(o)
  }
  ctl.value = value
  ctl.onchange = () => change(ctl.value)
  return ctl
}
function button(title, fn, style = '', sign, disabled = false) {
  const b = el('button', style, sign && icon(sign, 15), title)
  b.type = 'button'
  b.disabled = !!disabled
  b.onclick = async () => {
    if (b.disabled || saving) return
    b.disabled = true
    try {
      await fn()
    } catch (err) {
      alertText(err.message, true)
    } finally {
      b.disabled = !!disabled
    }
  }
  return b
}
function alertText(text = '', error = false) {
  const a = $('alert')
  a.hidden = !text
  a.className = error ? 'bad' : ''
  a.textContent = text
  if (text) a.scrollIntoView({ block: 'nearest' })
}
function call(op, args = {}) {
  return new Promise((resolve, reject) => {
    if (!host)
      return reject(Error(tr('未连接到 Kettu，请从插件页打开。', 'Open this view inside Kettu.')))
    const id = 'bs-' + ++sequence
    const timeout = setTimeout(() => {
      requests.delete(id)
      reject(
        Error(
          tr(
            '等待超时。请刷新核对状态后再决定是否重试。',
            'Timed out. Refresh to check the outcome before retrying.',
          ),
        ),
      )
    }, 116000)
    requests.set(id, { resolve, reject, timeout })
    try {
      host.postMessage({ id, op, args })
    } catch (err) {
      clearTimeout(timeout)
      requests.delete(id)
      reject(err)
    }
  })
}
host?.onMessage((msg) => {
  const req = requests.get(msg?.id)
  if (!req) return
  clearTimeout(req.timeout)
  requests.delete(msg.id)
  if (msg.ok) req.resolve(msg.data)
  else req.reject(Error(show(msg.error || tr('请求未成功', 'Request failed'))))
})

const navItems = () => [
  ['inbox', tr('收件箱', 'Inbox')],
  ['team', tr('团队派单', 'Team')],
  ['board', tr('项目黑板', 'Projects')],
  ['memory', tr('记忆管理', 'Memory')],
  ['flow', tr('工作流程', 'Workflows')],
  ['plan', tr('分析计划', 'Analysis')],
]
function chrome() {
  root.lang = zh ? 'zh-CN' : 'en'
  $('nav').replaceChildren(
    ...navItems().map(([key, title]) => {
      const b = button(title, () => go(key), '', key)
      if (page === key) b.setAttribute('aria-current', 'page')
      return b
    }),
  )
  $('nav').setAttribute('aria-label', tr('工作台', 'Workbench'))
  $('page').textContent = navItems().find(([k]) => page === k)[1]
  $('time').textContent = loading ? tr('读取中…', 'Loading…') : loadedAt ? date(loadedAt) : ''
  $('refresh').replaceChildren(icon('refresh'), tr('刷新', 'Refresh'))
  $('refresh').disabled = loading || saving
  $('refresh').onclick = refresh
  $('system').replaceChildren(
    box('', tr('策略', 'Policy'), code(dashboard?.policyHash?.slice(0, 12))),
    box('', tr('项目', 'Projects'), el('span', '', String(array(dashboard?.projects).length))),
  )
}
function render() {
  chrome()
  if (!dashboard) return
  const views = { inbox, team, board, memory, flow, plan }
  $('body').replaceChildren(
    ...[dashboard.error && note(show(dashboard.error), 'bad'), views[page]()].filter(Boolean),
  )
}
function go(next, id = currentProject) {
  if (loading || saving) return
  if (id !== currentProject) {
    currentProject = id
    detail = undefined
    documentFilter = ''
    pageIndex = 0
  }
  page = next
  alertText()
  window.scrollTo(0, 0)
  if (needsProject() && !detail && currentProject) return loadProject()
  render()
}
const needsProject = () => ['board', 'team', 'memory'].includes(page)
const project = () => array(dashboard.projects).find((p) => p.id === currentProject)
const active = () => ({ id: currentProject, stamp: detail?.stamp })
function projectSelector() {
  const projects = array(dashboard.projects)
  if (!projects.length)
    return empty(
      tr('尚未发现含 plan/STATE.json 的项目', 'No projects with plan/STATE.json found'),
      'board',
    )
  const s = select(
    projects.map((p) => [p.id, show(p.label) + ' · ' + rev(p.rev) + ' · ' + show(p.currentGate)]),
    currentProject,
    (v) => go(page, v),
  )
  s.disabled = loading
  return field(tr('当前项目', 'Current project'), s)
}
async function refresh() {
  if (loading || saving) return
  loading = true
  alertText()
  chrome()
  try {
    const next = await call('dashboard')
    if (!next || typeof next !== 'object') throw Error(tr('无概览数据', 'Missing overview data'))
    dashboard = next
    const participants = new Set(array(next.bots).map((b) => b.id))
    dashboard.routines = array(next.routines).filter((r) => !r.botId || participants.has(r.botId))
    loadedAt = Date.now()
    detail = undefined
    const projects = array(next.projects)
    if (!project()) currentProject = (projects.find((p) => p.status === 'active') || projects[0])?.id
    if (needsProject() && currentProject) await loadProject()
    else render()
  } catch (err) {
    dashboard = undefined
    $('body').replaceChildren(
      empty(
        tr('无法读取工作台，请刷新。', 'Unable to open the workbench. Refresh to retry.'),
        'refresh',
      ),
    )
    alertText(err.message, true)
  } finally {
    loading = false
    chrome()
  }
}
async function loadProject() {
  loading = true
  detail = undefined
  try {
    chrome()
    $('body').replaceChildren(
      projectSelector(),
      empty(tr('正在核对版本和策略…', 'Checking revision and policy…'), 'board'),
    )
    detail = await call('project', { id: currentProject })
    if (!detail?.state || !detail.stamp)
      throw Error(show(detail?.error || tr('项目数据不完整', 'Project data unavailable')))
  } catch (err) {
    detail = undefined
    alertText(err.message, true)
  } finally {
    loading = false
    render()
  }
}

function confirmAction(title, text, risk = false) {
  const d = $('dialog')
  if (d.open) return Promise.resolve(false)
  const h = el('h2', '', title)
  h.id = 'modal-heading'
  const cancel = button(tr('取消', 'Cancel'), () => d.close('cancel'))
  cancel.autofocus = true
  d.replaceChildren(
    stack(
      h,
      el('p', '', text),
      box(
        'actions',
        cancel,
        button(tr('确认', 'Confirm'), () => d.close('yes'), risk ? 'danger' : 'primary'),
      ),
    ),
  )
  return new Promise((resolve) => {
    d.returnValue = ''
    d.onclose = () => resolve(d.returnValue === 'yes')
    d.showModal()
  })
}
async function mutate(op, args, title, description, risk = false, forget = []) {
  if (loading || saving || !(await confirmAction(title, description, risk))) return
  saving = true
  chrome()
  const main = $('body')
  main.inert = true
  alertText(tr('正在处理，请勿重复提交…', 'Processing. Do not resubmit.'))
  let answer
  try {
    answer = await call(op, { ...args, confirmed: true })
  } finally {
    main.inert = false
    saving = false
    chrome()
  }
  if (answer?.error) throw Error(show(answer.error))
  for (const key of forget) drafts.delete(key)
  await refresh()
  if (!dashboard || (!$('alert').hidden && $('alert').classList.contains('bad'))) return
  const skipped = answer?.submitted === false
  alertText(
    skipped
      ? tr('未启动任务', 'No task started') + ' · ' + show(answer.reason)
      : answer?.submitted
        ? tr('已提交，等待任务回报。', 'Submitted. Waiting for the result.') +
          ' ' +
          (answer.requestId || '')
        : tr('操作完成，数据已刷新。', 'Completed. Data refreshed.'),
  )
  if (answer?.pendingRemoteCleanup || answer?.pendingCleanup || answer?.readbackOk === false) {
    alertText(
      tr(
        '远端处理或回读尚未完成，请核对后再继续。',
        'Remote cleanup or readback incomplete. Check status before continuing.',
      ),
      true,
    )
  }
  if (answer?.submitted && answer?.saved === false)
    alertText(
      tr(
        '已提交，但未能保存回执。请打开任务核对，勿重复派单。',
        'Submitted, but receipt storage failed. Check Tasks before retrying.',
      ),
      true,
    )
  if (answer?.session && typeof answer.session === 'string')
    $('alert').append(session(answer.session))
}
function session(id) {
  return id
    ? button(tr('打开会话', 'Open session'), () => call('session', { session: id }), 'plain', 'open')
    : null
}
function projectAction(op, args, title, description, risk = false, forget = []) {
  const p = project()
  return mutate(
    op,
    { ...active(), ...args },
    title,
    show(p.label) + ' · ' + rev(detail.state.rev) + '\n\n' + description,
    risk,
    forget,
  )
}
function projectFlags(p) {
  return row(
    status(p.status),
    p.policyStale && tag(tr('策略过期', 'Stale policy'), 'warn'),
    p.consistent === false && tag(tr('决策不一致', 'Out of sync'), 'bad'),
  )
}
function compactResult(data) {
  return pre(data)
}
async function displayResult(target, op, args, format = compactResult) {
  const ticket = Symbol()
  queries.set(target, ticket)
  target.replaceChildren(small(tr('正在读取…', 'Loading…')))
  try {
    const response = await call(op, args)
    if (queries.get(target) === ticket) target.replaceChildren(format(response))
  } catch (err) {
    if (queries.get(target) === ticket) target.replaceChildren(note(err.message, 'bad'))
  }
}

function inbox() {
  const bots = array(dashboard.bots)
  const tasks = array(dashboard.tasks).filter((t) => !t.archived)
  const pending = bots.filter((b) => b.needsUser || b.state === 'needs_you')
  const activeTasks = tasks.filter((t) => t.state === 'running' || t.failed || t.needsUser)
  const results = box('stack')
  const search = input('inbox', tr('搜索任务、Bot 或项目', 'Search tasks, Bots or projects'))
  search.type = 'search'
  search.setAttribute('aria-label', search.placeholder)
  const tabs = box('filter')
  function filter() {
    const match = (...v) => v.join(' ').toLowerCase().includes(search.value.trim().toLowerCase())
    const filtered = (
      tab === 'all'
        ? tasks
        : tab === 'needs'
          ? tasks.filter((t) => t.needsUser || t.failed)
          : activeTasks
    )
      .filter((t) => match(t.title, t.projectName, t.workflow, t.id))
      .sort(
        (a, b) =>
          Number(!!b.needsUser) - Number(!!a.needsUser) ||
          Number(!!b.failed) - Number(!!a.failed) ||
          b.updatedAt - a.updatedAt,
      )
    const team = (
      tab === 'needs'
        ? pending
        : tab === 'all'
          ? bots
          : bots.filter((b) => pending.includes(b) || b.working)
    ).filter((b) => match(b.name, b.handle, b.agent))
    tabs.replaceChildren(
      ...[
        ['active', tr('进行中', 'Active')],
        ['needs', tr('待处理', 'Attention')],
        ['all', tr('全部', 'All')],
      ].map(([k, s]) =>
        button(
          s,
          () => {
            tab = k
            filter()
          },
          tab === k ? 'selected' : '',
        ),
      ),
    )
    results.replaceChildren(
      box(
        'split',
        panel(
          tr('任务', 'Tasks') + ' · ' + filtered.length,
          list(
            filtered,
            (t) => {
              const steps = array(t.steps),
                step =
                  steps.find((s) => s.state === 'needs_you' || s.state === 'error') ||
                  steps[t.step - 1]
              return item(
                lead(
                  heading(t.title),
                  status(t.failed ? 'failed' : t.needsUser ? 'needs_you' : t.state),
                ),
                meta(t.projectName, t.workflow, date(t.updatedAt)),
                step &&
                  lead(
                    row(small(show(t.step) + ' / ' + steps.length), show(step.name)),
                    session(step.sessionId),
                  ),
                steps.length
                  ? fold(
                      tr('步骤', 'Steps'),
                      list(steps, (s) =>
                        item(lead(row(status(s.state), s.name), session(s.sessionId))),
                      ),
                    )
                  : null,
              )
            },
            tr('没有符合条件的任务', 'No matching tasks'),
          ),
        ),
        panel(
          tr('Bot 动态', 'Bot activity') + ' · ' + team.length,
          list(
            team,
            (b) =>
              item(
                lead(heading(b.name), status(b.state)),
                lead(
                  meta('@' + b.handle, tr('待决定 ', 'Waiting ') + count(b.needsUser)),
                  session(b.sessionId),
                ),
              ),
            tr('没有符合条件的 Bot', 'No matching Bots'),
          ),
        ),
      ),
    )
  }
  search.addEventListener('input', filter)
  filter()
  const pendingReviews = array(dashboard.projects).filter((p) => p.pendingProposals)
  const mem = dashboard.memory?.totals
  return stack(
    metrics(
      [tr('待决定', 'Decisions'), count(bots.reduce((n, b) => n + (b.needsUser || 0), 0))],
      [tr('活跃任务', 'Active tasks'), activeTasks.length],
      [tr('工作中 Bot', 'Working Bots'), bots.filter((b) => b.working).length],
      [tr('待审记忆', 'Proposals'), count(mem?.pendingProposals)],
    ),
    pendingReviews.length
      ? panel(
          tr('待审记忆', 'Review proposals'),
          list(pendingReviews, (p) =>
            lead(
              heading(p.label),
              button(
                tr('审阅', 'Review') + ' · ' + p.pendingProposals,
                () => go('memory', p.id),
                'plain',
                'open',
              ),
            ),
          ),
        )
      : null,
    lead(search, tabs),
    results,
    array(dashboard.context).length > 0 &&
      panel(
        tr('会话上下文', 'Session context'),
        small(
          tr(
            '最近一轮的输入峰值。仅按已知 token 阈值提醒，未知窗口比例不做推算。',
            'Peak input in the last turn. Absolute thresholds only when window size is unknown.',
          ),
        ),
        list(dashboard.context, (r) =>
          item(
            lead(heading(r.name), session(r.id)),
            meta(count(r.tokens) + ' tokens', date(r.at)),
            r.action &&
              note(
                r.action === 'handoff'
                  ? tr('建议换新会话交接', 'Hand off to a fresh session')
                  : tr('建议预存检查点', 'Prepare a checkpoint'),
              ),
          ),
        ),
      ),
    panel(
      tr('工作台派单记录 · 最近 40 次', 'Workbench handoffs · last 40'),
      list(
        array(dashboard.handoffs),
        (r) =>
          item(
            lead(heading(bots.find((b) => b.id === r.bot)?.name), status(r.state || 'submitted')),
            meta(
              array(dashboard.projects).find((p) => p.id === r.project)?.label,
              date(r.at),
              count(r.bytes) + ' B',
            ),
            lead(
              meta(
                r.requestId,
                r.waiting ? count(r.waiting) + tr(' 项待处理', ' waiting') : '',
                Number.isFinite(r.duration) ? Math.ceil(r.duration / 1000) + ' s' : '',
              ),
              session(r.session),
            ),
          ),
        tr('尚未从工作台派单', 'No handoffs sent from this workbench'),
      ),
    ),
  )
}

function dispatchBox() {
  const bots = array(dashboard.bots)
  const p = project()
  const target = select(
    [['', tr('选择责任人', 'Select a Bot')], ...bots.map((b) => [b.id, b.name + ' · @' + b.handle])],
    targetBot,
    (v) => {
      targetBot = v
      render()
    },
  )
  const b = bots.find((b) => b.id === targetBot)
  const key = 'task-' + currentProject + '-' + targetBot + '-' + detail?.state.rev
  const draft = input(
    key,
    tr('目标、允许的改动、交付证据、停止条件', 'Goal, scope, evidence and stop conditions'),
    4,
  )
  const length = small()
  const allowed =
    !detail?.lab &&
    dashboard.permissions?.dispatch &&
    b &&
    b.state !== 'paused' &&
    !array(b.issues).length &&
    detail?.consistent &&
    detail?.policyStale === false
  const send = button(
    tr('预览派单', 'Review handoff'),
    () =>
      projectAction(
        'dispatch',
        { bot: b.id, text: draft.value.trim() },
        tr('确认派单', 'Confirm handoff'),
        '@' +
          b.handle +
          ' · ' +
          show(b.model) +
          ' / ' +
          show(b.effort) +
          '\n' +
          draft.value.trim() +
          '\n\n' +
          tr('发送后将在目标 Bot 中新建工作任务。', 'The receiving Bot will start a new job.'),
        false,
        [key],
      ),
    'primary',
  )
  const validate = () => {
    const n = textBytes(draft.value.trim())
    length.textContent =
      n + tr(' B · 增量限 500 字，完整交接限 1,600 B', ' B · 500 characters, 1,600 B incl. envelope')
    send.disabled = !allowed || n === 0 || n > 1600 || draft.value.trim().length > 500
  }
  draft.addEventListener('input', validate)
  validate()
  return panel(
    tr('派发新任务', 'New handoff'),
    projectSelector(),
    p && projectFlags({ ...p, ...detail }),
    field(tr('接收 Bot', 'Recipient'), target),
    detail?.lab
      ? note(tr('LAB 项目不提供通用派单。', 'Generic handoff is unavailable for LAB projects.'))
      : !dashboard.permissions?.dispatch
        ? note(tr('该插件没有派单权限。', 'This plugin lacks dispatch access.'))
        : null,
    detail && (!detail.consistent || detail.policyStale)
      ? note(tr('需先核对项目决策和策略。', 'Reconcile the decision log and policy first.'))
      : null,
    field(tr('本轮增量', 'Change request'), draft),
    small(
      tr(
        '总计含版本指针不超过 1,600 B。盲审任务只给匿名成品，请移除作者和源码信息。',
        'Limit includes the revision pointer. Keep source and author details out of blind review.',
      ),
    ),
    lead(length, send),
  )
}
function team() {
  const bots = array(dashboard.bots),
    workers = array(dashboard.workers),
    routes = array(dashboard.routes)
  return stack(
    box(
      'split',
      panel(
        tr('团队与工具', 'Team and tools'),
        list(bots, (b) =>
          item(
            lead(row(heading(b.name), small('@' + b.handle)), status(b.state)),
            meta(b.agent, b.model, b.effort),
            row(
              array(b.tools).map((t) => tag(t, 'good')),
              array(b.skills).map((t) => tag(t)),
            ),
            array(b.issues).map((i) => note(show(i))),
            lead(
              session(b.sessionId),
              button(
                tr('选为接收人', 'Choose recipient'),
                () => {
                  targetBot = b.id
                  render()
                  $('dispatch').scrollIntoView({ block: 'start' })
                },
                'plain',
                'open',
              ),
            ),
          ),
        ),
      ),
      Object.assign(dispatchBox(), { id: 'dispatch' }),
    ),
    box(
      'grid',
      panel(
        'Worker · ' + workers.length,
        list(workers, (w) =>
          item(
            lead(code(w.id), tag(bots.find((b) => b.id === w.owner)?.name || w.owner)),
            meta(w.agent, w.model, w.effort),
          ),
        ),
      ),
      panel(
        tr('路由', 'Routing') + ' · ' + routes.length,
        list(routes, (r) =>
          item(
            lead(heading(r.name), tag(r.stage)),
            pairs([
              [tr('流程', 'Pipeline'), r.pipeline],
              ['Skill', r.skill],
              [tr('自动化', 'Automation'), array(r.auto).join(' · ')],
            ]),
          ),
        ),
      ),
    ),
  )
}

function contextBox() {
  const out = box('stack')
  const q = input(
    'query-' + currentProject,
    tr('输入问题或关键词', 'Enter a question or keyword'),
    1,
    512,
  )
  const run = (query) =>
    displayResult(out, 'context', { ...active(), ...(query ? { query } : {}) }, (r) =>
      stack(
        row(
          tag(r.coverage, r.coverage === 'full' ? 'good' : 'warn'),
          small(array(r.snippets).length + tr(' 条片段', ' snippets')),
          r.budget && small(r.budget.usedTokens + ' / ' + r.budget.maxTokens + ' tokens'),
        ),
        r.reason && note(show(r.reason)),
        r.state && fold(tr('状态摘要', 'State'), pre(r.state)),
        list(
          array(r.snippets),
          (s) =>
            item(lead(code(s.relPath || s.documentId), small(rev(s.sourceRev))), el('p', '', s.text)),
          tr('没有匹配的已确认片段', 'No matching confirmed snippets'),
        ),
      ),
    )
  const query = button(tr('检索', 'Search'), () => run(q.value.trim()), 'primary', 'search')
  const enable = () => (query.disabled = !q.value.trim())
  q.addEventListener('input', enable)
  enable()
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) query.click()
  })
  return panel(
    tr('项目上下文', 'Project context'),
    field(tr('在当前项目检索', 'Search this project'), q),
    row(
      query,
      button(tr('续办摘要', 'Resume'), () => run()),
      button(
        tr('生成交接点', 'Checkpoint'),
        () => displayResult(out, 'checkpoint', active()),
        '',
        null,
        detail.lab || !detail.consistent || detail.policyStale,
      ),
      button(tr('服务健康', 'Health'), () => displayResult(out, 'health', active())),
    ),
    out,
  )
}
function board() {
  const p = project()
  if (!detail || !p) return projectSelector()
  const s = detail.state
  const decisions = Array.isArray(s.activeDecisions)
    ? s.activeDecisions
    : Object.entries(s.activeDecisions || {}).map(([id, d]) =>
        typeof d === 'object' ? { ...d, decisionId: id } : { decisionId: id, derivedRule: d },
      )
  const locks = Object.entries(s.lockedAssetHashes || {})
  return stack(
    projectSelector(),
    panel(
      lead(heading(p.label), projectFlags({ ...p, ...detail })),
      code(p.dir),
      metrics(
        [tr('当前门禁', 'Gate'), s.currentGate],
        [tr('版本', 'Revision'), s.rev],
        [tr('有效决策', 'Decisions'), decisions.length],
        [tr('锁定资产', 'Locks'), locks.length],
      ),
      pairs([
        [tr('下一步', 'Next'), s.nextAction],
        [tr('待确认', 'Approval'), s.pendingGate],
        [tr('当前轮次', 'Round'), s.currentRound],
        [tr('策略', 'Policy'), code(s.policyHash)],
      ]),
      row(
        button(tr('管理记忆', 'Manage memory'), () => go('memory')),
        button(tr('进入派单', 'Prepare handoff'), () => go('team')),
      ),
    ),
    detail.lab && panel('LAB', pre(s.labState), pre(s.labDecisions)),
    box(
      'split',
      stack(
        panel(
          tr('决策记录', 'Decision log'),
          list(decisions, (d) =>
            typeof d === 'string'
              ? item(code(d))
              : item(
                  code(d.decisionId || d.id),
                  d.rawOwnerQuote && el('p', '', show(d.rawOwnerQuote)),
                  d.derivedRule && el('p', '', show(d.derivedRule)),
                  d.doNotRepeat && note(show(d.doNotRepeat)),
                  !d.rawOwnerQuote && !d.derivedRule && pre(d),
                ),
          ),
        ),
        panel(
          tr('锁定与交付', 'Locks and delivery'),
          locks.length
            ? pairs(locks.map(([k, v]) => [k, code(v)]))
            : small(tr('无锁定资产', 'No locks')),
          fold(tr('最新交付物', 'Latest artifacts'), pre(s.latestArtifacts)),
          fold(
            tr('撤销与禁止重复项', 'Revoked and excluded'),
            pre({ revoked: s.revokedDecisionIds, doNotRepeat: s.doNotRepeat }),
          ),
        ),
      ),
      contextBox(),
    ),
  )
}

function sourcesPanel(p) {
  const sources = array(detail.sources)
  const options = Array.from(new Set([...sources, ...array(detail.candidates)]))
  const selected = new Set(sources)
  const submit = button(
    tr('确认来源范围', 'Review sources'),
    () =>
      projectAction(
        'register',
        { sources: [...selected] },
        tr('登记项目来源', 'Register project sources'),
        tr(
          '替换当前索引白名单。下次同步只采用以下文件。',
          'Replace the allowlist. Only these files will be eligible for sync.',
        ) +
          '\n' +
          [...selected].join('\n'),
      ),
    '',
    null,
    !selected.size,
  )
  const rows = options.map((s) => {
    const c = el('input')
    c.type = 'checkbox'
    c.checked = selected.has(s)
    c.onchange = () => {
      if (c.checked) selected.add(s)
      else selected.delete(s)
      submit.disabled = !selected.size
    }
    return el('label', 'check', c, code(s))
  })
  const mode = p.status === 'paused' ? 'resume' : 'pause'
  const title =
    mode === 'pause' ? tr('暂停索引', 'Pause indexing') : tr('恢复索引', 'Resume indexing')
  const syncout = box('stack')
  const preview = () =>
    displayResult(syncout, 'preview', active(), (r) => {
      const summary = [
        [tr('保留', 'Unchanged'), r.unchanged],
        [tr('新增', 'Add'), r.toRetain],
        [tr('替换', 'Replace'), r.toReplace],
        [tr('移除', 'Remove'), r.toRemove],
      ]
      return stack(
        metrics(...summary),
        button(
          tr('应用同步计划', 'Apply sync plan'),
          () =>
            projectAction(
              'sync',
              { planId: r.planId },
              tr('执行同步', 'Run sync'),
              summary.map((e) => e.join(' · ')).join('\n') +
                '\n' +
                tr('替换和移除会修改远端记忆。', 'Replacements and removals change remote memory.'),
              !!r.toRemove || !!r.toReplace,
            ),
          'primary',
          null,
          !r.planId,
        ),
      )
    })
  return panel(
    tr('索引与来源', 'Index and sources'),
    row(projectFlags({ ...p, ...detail }), detail.bankId && code(detail.bankId)),
    rows.length ? stack(...rows) : small(tr('没有可登记的来源', 'No eligible sources')),
    row(
      submit,
      ['paused', 'active'].includes(p.status)
        ? button(title, () => projectAction(mode, {}, title, show(p.label)))
        : null,
    ),
    button(
      tr('预览同步差异', 'Preview sync'),
      preview,
      'primary',
      'refresh',
      p.status !== 'active' || (!detail.lab && (!detail.consistent || detail.policyStale)),
    ),
    syncout,
  )
}
function proposalsPanel(p) {
  const id = 'proposal-' + p.id + '-' + detail.state.rev
  const summary = input(id, tr('只填写已核实的事实', 'Verified facts only'), 3, 1200)
  const evidence = input(
    id + '-ref',
    tr('相对路径或证据标识', 'Relative path or evidence ID'),
    1,
    240,
  )
  const send = button(
    tr('提交提案', 'Submit proposal'),
    () =>
      projectAction(
        'propose',
        { summary: summary.value.trim(), evidenceRef: evidence.value.trim() },
        tr('提交待审记忆', 'Submit for review'),
        summary.value.trim() + '\n' + evidence.value.trim(),
        false,
        [id, id + '-ref'],
      ),
    'primary',
    'plus',
  )
  const enable = () =>
    (send.disabled =
      p.status !== 'active' ||
      !summary.value.trim() ||
      !evidence.value.trim() ||
      !detail.consistent ||
      detail.policyStale)
  summary.addEventListener('input', enable)
  evidence.addEventListener('input', enable)
  enable()
  const all = array(detail.proposals)
  const entries = list(
    all.slice().sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending')),
    (v) => {
      const pending = v.status === 'pending'
      const stale = v.sourceRev !== detail.state.rev
      const action = (op, title) =>
        button(
          title,
          () =>
            projectAction(
              op,
              { proposalId: v.proposalId },
              title,
              [
                v.proposalId,
                v.summary,
                v.evidenceRef,
                op === 'approve'
                  ? tr('批准后写入长期记忆。', 'Approval writes to long-term memory.')
                  : tr('拒绝后结束本次审批。', 'Reject and close review.'),
              ].join('\n'),
              op === 'reject',
            ),
          op === 'approve' ? 'primary' : 'danger',
          null,
          op === 'approve' &&
            (p.status !== 'active' || stale || !detail.consistent || detail.policyStale),
        )
      return item(
        lead(heading(v.summary), status(v.status)),
        meta(v.authorRole, rev(v.sourceRev), v.evidenceRef),
        pending &&
          stale &&
          note(tr('版本已变化，请重新核对。', 'Revision changed. Recheck the proposal.')),
        pending &&
          row(action('approve', tr('批准入库', 'Approve')), action('reject', tr('拒绝', 'Reject'))),
      )
    },
    tr('暂无提案', 'No proposals'),
  )
  return panel(
    tr('记忆提案', 'Proposals') + ' · ' + all.length,
    field(tr('提案内容', 'Proposed memory'), summary),
    field(tr('证据', 'Evidence'), evidence),
    row(send),
    entries,
  )
}
function documentsPanel() {
  const all = array(detail.documents),
    out = box('stack')
  const s = el('input')
  s.type = 'search'
  s.value = documentFilter
  s.placeholder = tr('按来源、文档 ID 或状态筛选', 'Filter by source, ID or state')
  s.setAttribute('aria-label', s.placeholder)
  function draw() {
    const entries = all.filter((d) =>
      [d.relPath, d.documentId, d.status]
        .join(' ')
        .toLowerCase()
        .includes(documentFilter.toLowerCase()),
    )
    const size = 12,
      pages = Math.max(1, Math.ceil(entries.length / size))
    pageIndex = Math.min(pageIndex, pages - 1)
    out.replaceChildren(
      list(entries.slice(pageIndex * size, (pageIndex + 1) * size), (d) =>
        item(
          lead(heading(d.relPath || d.documentId), row(status(d.status), small(rev(d.sourceRev)))),
          code(d.documentId),
          d.status === 'active' &&
            row(
              button(
                tr('撤回文档', 'Revoke document'),
                () =>
                  projectAction(
                    'revoke',
                    { documentId: d.documentId },
                    tr('撤回这条记忆？', 'Revoke this memory?'),
                    show(d.relPath) +
                      '\n' +
                      d.documentId +
                      '\n\n' +
                      tr(
                        '撤回后将立即阻止本地召回，并请求删除远端索引。',
                        'Block local recall immediately and request removal of the remote index.',
                      ),
                    true,
                  ),
                'danger',
              ),
            ),
        ),
      ),
      lead(
        small(entries.length + tr(' 条', ' entries')),
        row(
          button(
            tr('上一页', 'Back'),
            () => {
              pageIndex--
              draw()
            },
            '',
            null,
            !pageIndex,
          ),
          small(pageIndex + 1 + ' / ' + pages),
          button(
            tr('下一页', 'Next'),
            () => {
              pageIndex++
              draw()
            },
            '',
            null,
            pageIndex >= pages - 1,
          ),
        ),
      ),
    )
  }
  s.oninput = () => {
    documentFilter = s.value
    pageIndex = 0
    draw()
  }
  draw()
  return panel(tr('索引文档', 'Documents'), s, out)
}
function memory() {
  const totals = dashboard.memory?.totals || {},
    last = dashboard.memory?.last
  return stack(
    metrics(
      [tr('已索引', 'Indexed'), count(totals.activeBlocks)],
      [tr('待审批', 'Pending'), count(totals.pendingProposals)],
      [tr('已撤回', 'Revoked'), count(totals.revokedBlocks)],
      [tr('待清理', 'Cleanup'), count(totals.pendingCleanup)],
    ),
    last &&
      meta(
        'Hindsight',
        date(last.at),
        last.projects === 0
          ? tr('空批次', 'Empty batch')
          : count(last.projects) + tr(' 个项目', ' projects'),
        tr('失败 ', 'Failed ') + count(last.failed),
      ),
    projectSelector(),
    detail && box('grid', sourcesPanel(project()), proposalsPanel(project())),
    detail && documentsPanel(),
    fold(
      tr('Bot 记忆迁移核对', 'Bot memory migration'),
      dashboard.coverage
        ? list(array(dashboard.bots), (b) => {
            const c = dashboard.coverage[b.id]
            if (!c) return note(b.name + ' · ' + tr('未核验', 'Unverified'))
            return item(
              lead(
                heading(b.name),
                tag(count(c.lines - c.missing) + ' / ' + count(c.lines), c.missing ? 'bad' : 'good'),
              ),
              meta(
                count(c.links) + tr(' 个索引链接', ' links'),
                tr('索引大小 ', 'Index ') + count(c.indexBytes) + ' B',
              ),
              c.missing > 0 &&
                note(
                  tr(
                    '有迁移内容已变更，请核对。',
                    'Migrated content changed. Review the differences.',
                  ),
                ),
            )
          })
        : note(
            tr(
              '无法读取迁移基线或角色绑定已变化。',
              'Migration baseline unavailable or role bindings changed.',
            ),
          ),
      small(
        tr(
          '仅核对迁移时的非空去重行。Bot 私有记忆正文留在对应 Bot。',
          'Checks unique nonempty lines at migration. Private notes stay with each Bot.',
        ),
      ),
    ),
  )
}

function flow() {
  const routines = array(dashboard.routines),
    workflows = array(dashboard.workflows)
  const failed = routines.filter(
    (r) =>
      ['error', 'blocked'].includes(r.lastCheck?.status) ||
      ['failed', 'timed_out', 'interrupted'].includes(r.lastRun?.state),
  )
  const routineItem = (r) => {
    const owner = array(dashboard.bots).find((b) => b.id === r.botId)
    const managed = r.check && r.state === 'off'
    const title = managed ? tr('重新预检', 'Check again') : tr('运行一次', 'Run once')
    const description = managed
      ? tr('预检有待办才启动原任务。', 'The Routine runs only if the precheck finds pending work.')
      : tr('立即启动一次，保持现有排期。', 'Start one run and leave the schedule unchanged.')
    return item(
      lead(
        heading(r.name),
        row(
          r.running && status(r.running),
          managed ? tag(tr('独立预检', 'Precheck'), 'good') : status(r.state),
        ),
      ),
      meta(owner?.name || r.agent, r.projectName, r.check),
      r.lastCheck &&
        lead(
          small(tr('最近预检', 'Last check') + ' · ' + date(r.lastCheck.time)),
          status(r.lastCheck.status),
        ),
      r.nextRunAt && small(tr('下次触发', 'Next run') + ' · ' + date(r.nextRunAt)),
      r.lastRun &&
        lead(
          small(tr('最近运行', 'Last run') + ' · ' + date(r.lastRun.startedAt)),
          status(r.lastRun.state),
        ),
      lead(
        session(r.lastRun?.sessionId),
        button(
          title,
          () => mutate('retry', { routine: r.id }, title, r.name + '\n' + description),
          '',
          'refresh',
          r.running || (!managed && r.state !== 'on'),
        ),
      ),
    )
  }
  return stack(
    metrics(
      [tr('原生流程', 'Workflows'), workflows.length],
      [tr('独立预检', 'Managed checks'), routines.filter((r) => r.check && r.state === 'off').length],
      [tr('原生排期', 'Scheduled'), routines.filter((r) => r.state === 'on').length],
      [tr('需检查', 'Attention'), failed.length],
    ),
    box(
      'grid',
      panel(
        tr('工作流', 'Workflows'),
        list(
          workflows,
          (w) =>
            item(
              lead(heading(w.name), status(w.approval)),
              meta(w.source, w.enabled ? tr('已启用', 'On') : tr('已停用', 'Off')),
              !w.usable && note(tr('工作流所需资源不完整', 'Some resources are missing.')),
              row(
                button(
                  tr('打开草稿', 'Open draft'),
                  () => call('workflow', { workflow: w.id }),
                  '',
                  'open',
                  !w.enabled || !w.usable || w.approval !== 'approved',
                ),
              ),
            ),
          tr('尚未登记原生工作流', 'No workflows registered'),
        ),
      ),
      panel(
        tr('定时任务', 'Routines'),
        list(
          routines.slice().sort((a, b) => Number(failed.includes(b)) - Number(failed.includes(a))),
          routineItem,
        ),
      ),
    ),
  )
}

const sample = { device: '', endpoint: '', mode: 'warm', unit: 'ms', statistic: 'p95', samples: [] }
const trial = { protocol: '', author: '', order: [], runs: [], rounds: [] }
const media = {
  width: null,
  height: null,
  fps: null,
  durationSec: null,
  fileSizeBytes: null,
  hasAudio: null,
}
const tools = {
  route: ['任务路由', 'Route'],
  sharpen: ['重写任务', 'Reframe'],
  brief: ['简报', 'Brief'],
  delivery: [
    '交接增量',
    'Delivery delta',
    {
      role: '',
      revision: null,
      policyHash: '',
      state: '',
      change: '',
      scope: '',
      locks: '',
      evidence: '',
      stop: '',
    },
  ],
  returnNote: [
    '交付回报',
    'Return note',
    {
      role: '',
      revision: null,
      expectedRevision: null,
      artifact: '',
      expectedArtifact: '',
      status: '',
      change: '',
      observed: null,
      evidence: '',
      blocker: null,
      next: '',
    },
  ],
  batchDecisions: [
    '合并选择题',
    'Group choices',
    {
      choices: [
        {
          project: '',
          revision: null,
          owner: '',
          gate: '',
          kind: 'choice',
          question: '',
          recommendation: '',
        },
      ],
    },
  ],
  routeDecisionReply: [
    '分发决定',
    'Route decision',
    {
      kind: 'choice',
      project: '',
      owner: '',
      gate: '',
      revision: null,
      policyHash: '',
      expectedRevision: null,
      expectedPolicyHash: '',
      decisions: [{ decisionId: '', chosen: '', targets: [] }],
    },
  ],
  checkpoint: [
    '交接检查点',
    'Handoff checkpoint',
    { goal: '', scope: '', proof: '', next: '', stop: '' },
  ],
  returnRequest: [
    '回报要求',
    'Return request',
    { kind: 'copy', limits: { variants: null, lines: null, beats: null, forbidden: [] } },
  ],
  checkReturn: [
    '回报验收',
    'Verify return',
    {
      kind: 'copy',
      limits: { variants: null, lines: null, beats: null, forbidden: [] },
      reply: { variants: [] },
    },
  ],
  retime: ['时间轴调整', 'Retime', { fps: null, edits: [{ frame: null, delta: null }], anchors: [] }],
  measurements: [
    '媒体测量',
    'Media measurements',
    {
      expected: { ...media, revision: null, artifact: '', probeHash: '', minimumFrames: null },
      observed: {
        revision: null,
        artifactBefore: '',
        artifactAfter: '',
        probeHash: '',
        exit: null,
        report: { schemaVersion: '1.0', media, tonal: { sampledFrames: null } },
      },
    },
  ],
  screen: [
    '成片审查',
    'Screen export',
    { revision: null, author: '', reviewer: '', blind: true, artifact: '', required: [], probes: [] },
  ],
  coordinate: [
    '团队分工',
    'Coordinate',
    { goal: '', shards: [{ id: '', task: '', scope: '' }], constraints: [] },
  ],
  benchmark: [
    '延迟对比',
    'Benchmark',
    { attempts: null, reductionPct: null, baseline: sample, candidate: sample },
  ],
  verify: [
    '证据核对',
    'Verify evidence',
    {
      claim: 'runtime',
      map: [{ feature: '', path: '', drive: '', expected: '', evidence: '', negative: '' }],
    },
  ],
  budget: ['预算', 'Budget', trial],
  assess: ['质量评估', 'Assessment', trial],
  dispatch_validate: [
    '派单校验',
    'Validate dispatch',
    { prompt: '', role: '', model: '', effort: '' },
  ],
  policy_check: ['策略校验', 'Policy check', { text: '' }],
  compareOutcomes: ['同任务质量对照', 'Compare matched work', { baseline: [], candidate: [] }],
}
function plan() {
  const options = array(dashboard.tools).filter((t) => Object.hasOwn(tools, t))
  if (!options.includes(tool)) tool = options[0]
  const usage = array(dashboard.usage)
  const max = Math.max(1, ...usage.map((x) => Number(x.tokens) || 0))
  const editor = box('stack')
  const selector = select(
    options.map((k) => [k, tr(...tools[k]) + ' · ' + k]),
    tool,
    (v) => {
      tool = v
      draw()
    },
  )
  function draw() {
    const simple = !tools[tool][2]
    const key = simple ? 'goal' : 'plan-' + tool
    const text = input(
      key,
      simple ? tr('描述任务、范围和验收标准', 'Task, scope and acceptance criteria') : 'JSON',
      simple ? 5 : 12,
      simple ? 16384 : 120000,
    )
    if (!simple) {
      text.className = 'mono'
      if (!drafts.has(key)) text.value = show(tools[tool][2])
    }
    const result = box('stack')
    const run = button(
      tr('生成预览', 'Preview'),
      async () => {
        let payload
        try {
          payload = simple ? { goal: text.value.trim() } : JSON.parse(text.value)
          if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw Error()
        } catch {
          result.replaceChildren(
            note(tr('请输入一个有效的 JSON 对象。', 'Enter a valid JSON object.'), 'bad'),
          )
          return
        }
        await displayResult(result, 'plan', { tool, input: payload }, (v) =>
          stack(heading(tr('计算结果', 'Result')), pre(v)),
        )
      },
      'primary',
    )
    const enable = () => {
      run.disabled = !text.value.trim()
    }
    text.addEventListener('input', enable)
    enable()
    const reset = button(
      tr('重置输入', 'Reset input'),
      async () => {
        if (
          text.value.trim() &&
          !(await confirmAction(
            tr('重置输入', 'Reset input'),
            tr('丢弃当前输入。', 'Discard current input.'),
          ))
        )
          return
        drafts.delete(key)
        draw()
      },
      'plain',
    )
    editor.replaceChildren(
      field(simple ? tr('目标', 'Goal') : tr('高级参数 · JSON', 'Advanced input · JSON'), text),
      small(tr('仅计算预览，不派单或写入。', 'Preview only. No dispatch or write.')),
      row(run, reset),
      result,
    )
  }
  if (options.length) draw()
  else editor.append(note(tr('没有可用的计算工具。', 'No calculation tools available.')))
  return box(
    'split',
    panel(
      tr('计划工具箱', 'Planning tools') + ' · ' + options.length,
      field(tr('选择工具', 'Select tool'), selector),
      editor,
    ),
    stack(
      panel(
        tr('项目模型用量 · 近 7 天', 'Project usage · 7 days'),
        list(
          usage.slice().sort((a, b) => b.tokens - a.tokens),
          (u) => {
            const bar = el('i')
            bar.style.width = 100 * (Math.max(0, +u.tokens || 0) / max) + '%'
            return item(
              lead(heading(u.model), small(count(u.turns) + tr(' 轮', ' turns'))),
              box('bar', bar),
              code(count(u.tokens) + ' tokens'),
              Number.isFinite(u.usd) &&
                small(
                  u.unpriced
                    ? tr('部分记录缺少定价，费用不完整', 'Some rows have no price')
                    : tr('估算费用 ', 'Estimated cost ') + '$' + u.usd.toFixed(3),
                ),
            )
          },
          tr('尚未收到模型用量记录', 'No usage reports yet'),
        ),
      ),
      panel(
        tr('MCP 使用情况 · 近 7 天', 'MCP usage · 7 days'),
        small(
          tr(
            '按工具权限组统计，包含验收调用。仅记录工具名、时间和结果状态。',
            'By profile, including verification calls. No payloads collected.',
          ),
        ),
        list(array(dashboard.activity), (a) =>
          item(
            lead(heading(a.profile), small(date(a.last))),
            meta(
              tr('发现 ', 'Discovery ') + count(a.lists),
              tr('调用 ', 'Calls ') + count(a.calls),
              tr('失败 ', 'Failed ') + count(a.failures),
              tr('回执 ', 'Receipts ') + count(a.receipts),
            ),
          ),
        ),
      ),
      panel(
        tr('工作台概览', 'Overview'),
        pairs([
          [tr('策略指纹', 'Policy'), code(dashboard.policyHash)],
          ['Bots', array(dashboard.bots).length],
          ['MCP', new Set(array(dashboard.bots).flatMap((b) => array(b.tools))).size],
          [
            tr('注册项目', 'Registered'),
            array(dashboard.projects).filter((p) => p.status === 'active').length,
          ],
          [tr('最近同步', 'Last sync'), date(dashboard.memory?.last?.at)],
        ]),
      ),
    ),
  )
}

host?.onLocale?.((locale) => {
  zh = !locale.startsWith('en')
  render()
})
const theme = (t) => {
  if (t?.mode) root.dataset.theme = t.mode
}
theme(host?.theme)
host?.onTheme?.(theme)
if (navItems().some(([k]) => host?.params?.page === k)) page = host.params.page
refresh()
