const sched = {
  tasks: [],
  running: [],
  saved: [],
  notify: [],
  runners: [],
  offline: [],
  view: localStorage.getItem('aemu-schedule-view') === 'list' ? 'list' : 'calendar',
  month: null,
  day: '',
  search: '',
  only: localStorage.getItem('aemu-schedule-only') === '1',
  built: false,
  timer: null,
  repos: new Map(),
  specs: new Map(),
  editors: []
};

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const EVENT_NAMES = { session: 'Session', repo: 'Repository', script: 'Script', wait: 'Wait', saved: 'Saved Event', notify: 'Notify', hook: 'Webhook', hookout: 'Send webhook', runner: 'Runner' };
const WATCHES = [['push', 'A commit is pushed'], ['release', 'A release is published'], ['tag', 'A tag is added'], ['pr_opened', 'A pull request is opened'], ['pr_merged', 'A pull request is merged'], ['run_done', 'An action run finishes']];
const windowMode = new URLSearchParams(location.search).get('window') || '';

function pad2(number) {
  return String(number).padStart(2, '0');
}

function ymd(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function fromYmd(text) {
  const [year, month, day] = text.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function whenValue(date) {
  return `${ymd(date)}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function parseWhen(text) {
  const found = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(text || '');
  return found ? new Date(Number(found[1]), Number(found[2]) - 1, Number(found[3]), Number(found[4]), Number(found[5])) : null;
}

function clock(date) {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function longDay(date) {
  return `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

function monthLength(year, month) {
  return new Date(year, month + 1, 0).getDate();
}

function runsOn(task, start, day) {
  const first = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  if (day < first) return false;
  if (!task.repeat || !task.repeat.on) return day.getTime() === first.getTime();
  if (task.repeat.kind === 'weekly') return day.getDay() === first.getDay();
  if (task.repeat.kind === 'monthly') return day.getDate() === Math.min(first.getDate(), monthLength(day.getFullYear(), day.getMonth()));
  if (task.repeat.kind === 'days') return (task.repeat.days || []).includes(day.getDay());
  return true;
}

function repeatText(task) {
  const start = parseWhen(task.when);
  if (!start) return '';
  if (!task.repeat || !task.repeat.on) return `Once, ${longDay(start)} at ${clock(start)}`;
  const at = clock(start);
  if (task.repeat.kind === 'weekly') return `Every ${WEEKDAYS[start.getDay()]} at ${at}`;
  if (task.repeat.kind === 'monthly') return `Monthly on day ${start.getDate()} at ${at}`;
  if (task.repeat.kind === 'days') return `${(task.repeat.days || []).map(day => SHORT_DAYS[day]).join(', ')} at ${at}`;
  return `Every day at ${at}`;
}

function shownTasks() {
  const words = sched.search.trim().toLowerCase();
  return sched.tasks.filter(task => {
    if (sched.only && app.repo && task.repo.toLowerCase() !== app.repo.toLowerCase()) return false;
    if (!words) return true;
    const text = [task.name, task.repo, task.branch, ...task.events.map(event => `${EVENT_NAMES[event.type]} ${event.title || ''} ${event.workflow || ''} ${event.op || ''} ${event.path || ''} ${event.text || ''}`)].join(' ').toLowerCase();
    return words.split(/\s+/).every(word => text.includes(word));
  });
}

function occurrences(from, to) {
  const found = [];
  for (const task of shownTasks()) {
    const start = task.timed === false ? null : parseWhen(task.when);
    if (!start) continue;
    const day = new Date(Math.max(from.getTime(), new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime()));
    day.setHours(0, 0, 0, 0);
    while (day <= to) {
      if (runsOn(task, start, day)) found.push({ task, at: new Date(day.getFullYear(), day.getMonth(), day.getDate(), start.getHours(), start.getMinutes()) });
      if ((!task.repeat || !task.repeat.on) && day > start) break;
      day.setDate(day.getDate() + 1);
    }
  }
  return found.sort((a, b) => a.at - b.at || a.task.name.localeCompare(b.task.name));
}

async function scheduleLoad() {
  const [list, saved, notify, runners] = await Promise.all([api('taskList'), api('savedList'), api('notifyList'), api('runnerList')]);
  const tasks = list.tasks.map(task => ({ ...task, key: `:${task.id}` }));
  const running = list.running.map(id => `:${id}`);
  const waiting = (list.waiting || []).map(held => `:${held.task}`);
  const offline = [];
  await Promise.all(runners.map(async runner => {
    try {
      const remote = await api('runnerCall', { id: runner.id, op: 'taskList' });
      for (const task of remote.tasks) tasks.push({ ...task, key: `${runner.id}:${task.id}`, runnerId: runner.id, runnerName: runner.name });
      for (const id of remote.running) running.push(`${runner.id}:${id}`);
      for (const held of remote.waiting || []) waiting.push(`${runner.id}:${held.task}`);
    } catch (error) {
      offline.push(`${runner.name}: ${error.message}`);
    }
  }));
  sched.tasks = tasks;
  sched.running = running;
  sched.waiting = waiting;
  sched.saved = saved;
  sched.notify = notify;
  sched.runners = runners;
  sched.offline = offline;
  scheduleRender();
}

function scheduleShow() {
  if (!sched.built) scheduleBuild();
  if (!sched.month) {
    const today = new Date();
    sched.month = new Date(today.getFullYear(), today.getMonth(), 1);
  }
  scheduleLoad().catch(error => toast(error.message, true));
  clearInterval(sched.timer);
  sched.timer = setInterval(() => {
    if (app.tab !== 'schedule' || sched.editors.length) return;
    scheduleLoad().catch(() => {});
  }, 15000);
}

function scheduleBuild() {
  sched.built = true;
  const add = () => openTask('', false);
  fill($('schedule-view'),
    h('section', { class: 'card', id: 'task-side' },
      h('div', { class: 'spread' },
        h('h2', null, 'Scheduled Tasks'),
        h('div', { class: 'row' },
          h('button', { id: 'task-import', onclick: click => guard(click.target, importTask), title: 'Add a Scheduled Task from a file made with Export' }, 'Import'),
          h('button', { class: 'primary', id: 'task-add-top', onclick: add, title: 'Add a Scheduled Task for the repository chosen above' }, 'Add')
        )
      ),
      h('div', { id: 'task-tabs', class: 'task-tabs', role: 'tablist', 'aria-label': 'Which tasks to list' }),
      h('ul', { id: 'task-list' }),
      h('div', { id: 'task-add-bottom' }, h('button', { onclick: add }, 'Add a Scheduled Task'))
    ),
    h('section', { class: 'card', id: 'schedule-main' },
      h('div', { id: 'schedule-bar' },
        h('div', { class: 'seg', role: 'tablist' },
          h('button', { id: 'view-calendar', onclick: () => setScheduleView('calendar') }, 'Calendar'),
          h('button', { id: 'view-list', onclick: () => setScheduleView('list') }, 'List')
        ),
        h('input', { id: 'schedule-search', type: 'search', placeholder: 'Search the schedule', 'aria-label': 'Search the schedule', oninput: event => { sched.search = event.target.value; scheduleRender(); } }),
        h('label', { class: 'check' }, h('input', { type: 'radio', name: 'schedule-scope', id: 'scope-all', onchange: () => setScheduleScope(false) }), 'All repositories'),
        h('label', { class: 'check' }, h('input', { type: 'radio', name: 'schedule-scope', id: 'scope-one', onchange: () => setScheduleScope(true) }), h('span', { id: 'scope-one-text' }, 'Only this repository'))
      ),
      h('div', { id: 'schedule-body' })
    )
  );
}

function setScheduleView(view) {
  sched.view = view;
  sched.day = '';
  localStorage.setItem('aemu-schedule-view', view);
  scheduleRender();
}

function setScheduleScope(only) {
  sched.only = only;
  localStorage.setItem('aemu-schedule-only', only ? '1' : '0');
  scheduleRender();
}

function taskApi(task, op, body) {
  return task.runnerId ? api('runnerCall', { id: task.runnerId, op, body: body || {} }) : api(op, body || {});
}

function taskState(task) {
  if ((sched.waiting || []).includes(task.key)) return ['active', 'Waiting for a webhook call'];
  if (sched.running.includes(task.key)) return ['active', 'Running now'];
  if (!task.enabled) return ['', 'Turned off'];
  if (task.last && task.last.ok === false) return ['failure', task.last.text || 'The last run failed'];
  if (task.last && task.last.ok) return ['success', task.last.text || 'The last run worked'];
  return ['', 'Has not run yet'];
}

async function exportTask(task, plain) {
  const result = await api('taskExport', task.runnerId ? { task: plain } : { id: task.id });
  if (result.cancelled) return;
  if (result.text) {
    const link = h('a', { href: URL.createObjectURL(new Blob([result.text], { type: 'application/json' })), download: result.name || 'task.aemu-task.json' });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  }
  const notes = result.notes || [];
  toast(notes.length ? `Exported "${task.name}". ${notes.join(' ')}` : `Exported "${task.name}". Keys and tokens are not in the file.`, notes.length > 0);
}

function pickTaskFile() {
  return new Promise(resolve => {
    const box = h('input', { type: 'file', accept: '.json,application/json' });
    box.addEventListener('change', async () => resolve(box.files[0] ? await box.files[0].text() : null));
    box.addEventListener('cancel', () => resolve(null));
    box.click();
  });
}

async function importTask() {
  let result;
  if (tauri) {
    result = await api('taskImport', {});
  } else {
    const text = await pickTaskFile();
    if (text === null) return;
    result = await api('taskImport', { text });
  }
  if (result.cancelled) return;
  const draft = result.task;
  const notes = result.notes || [];
  const known = (app.repos || []).find(repo => repo.full.toLowerCase() === (draft.repo || '').toLowerCase());
  if (known) {
    draft.repo = known.full;
  } else {
    if (!app.repo) throw new Error(draft.repo ? `This task was made for ${draft.repo}, which is not in your repository list. Pick the repository to use at the top, then import again.` : 'Pick a repository at the top first, then import again.');
    if (!(await ask(`This task was made for ${draft.repo || 'another repository'}, which is not in your repository list. Use ${app.repo} instead?`, 'Use it'))) return;
    notes.push(`The file was made for ${draft.repo || 'another repository'}. It now uses ${app.repo}; check that each event's action and branch exist there.`);
    draft.repo = app.repo;
    draft.branch = $('branch').value || '';
  }
  if (result.scripts && !(await ask(`This file carries ${plural(result.scripts, 'script')} that would run on this PC. AEMU has put ${result.scripts === 1 ? 'it' : 'them'} in its scripts folder, and nothing runs unless you save the task. Only go on if you trust where the file came from, and read each script (Edit, on its event) before saving.`, 'Open it'))) return;
  startEditor('task', '', draft.repo, draft.branch, false, '', { task: draft, notes });
}

async function sendToRunner(task, plain, runner) {
  if (task.events.some(event => event.type === 'runner')) {
    return void toast('This task already has a Runner block in it. Open it and move the block\'s events out first, or send them from the editor.', true);
  }
  const scripts = task.events.some(event => event.type === 'script');
  if (!(await ask(`Send "${task.name}" to ${runner.name}? The task moves there: the runner keeps its schedule and runs it even when this PC is off, and it is removed from this PC.${scripts ? ' Its scripts will run on the runner, not on this PC.' : ''}`, 'Send'))) return;
  await api('runnerSend', { id: runner.id, task: { ...plain, id: '' } });
  await api('taskDelete', { id: task.id });
  toast(`"${task.name}" now runs on ${runner.name}.`);
  await scheduleLoad();
  taskChanged();
}

function taskMenu(event, task) {
  const busy = sched.running.includes(task.key);
  const where = task.runnerId ? ` on ${task.runnerName}` : '';
  const { key, runnerId, runnerName, ...plain } = task;
  popMenu(event, [
    ['Edit', () => openTask(task.id, true, task.runnerId)],
    ['Copy', async () => { const made = await taskApi(task, 'taskCopy', { id: task.id }); await scheduleLoad(); taskChanged(); openTask(made.id, true, task.runnerId); }],
    ['Export', () => exportTask(task, plain)],
    null,
    (sched.waiting || []).includes(task.key) ? ['Continue past the webhook', async () => { await taskApi(task, 'taskPass', { id: task.id }); toast('Continuing.'); await scheduleLoad(); }] : false,
    busy ? ['Stop the run', async () => { await taskApi(task, 'taskStop', { id: task.id }); toast('Stopping after the current event.'); }] : ['Run now', async () => { await taskApi(task, 'taskRun', { id: task.id }); toast(`Started${where}.`); await scheduleLoad(); }],
    task.timed === false
      ? ['Add to the schedule', () => { localStorage.setItem('aemu-task-schedule', task.id); openTask(task.id, true, task.runnerId); }]
      : ['Remove from the schedule', async () => { await taskApi(task, 'taskSave', { task: { ...plain, timed: false } }); toast(`"${task.name}" is off the schedule and kept under Saved tasks.`); await scheduleLoad(); taskChanged(); }],
    [task.enabled ? 'Turn off' : 'Turn on', async () => { await taskApi(task, 'taskSave', { task: { ...plain, enabled: !task.enabled } }); await scheduleLoad(); taskChanged(); }],
    !task.runnerId && task.origin !== 'desktop' && !task.confirmed ? ['Allow its scripts on this PC', async () => { if (await ask(`"${task.name}" was made on another device. Allow its script events to run on this PC?`, 'Allow')) { await api('taskConfirm', { id: task.id }); await scheduleLoad(); } }] : false,
    ['Show past runs', () => showHistory(task)],
    ...(!task.runnerId && (sched.runners || []).length ? [null, ...sched.runners.map(runner => [`Send to ${runner.name}`, () => sendToRunner(task, plain, runner), busy])] : []),
    null,
    [task.runnerId ? 'Remove from the runner' : 'Delete', async () => {
      if (!(await ask(`Delete the Scheduled Task "${task.name}"${where}? This cannot be undone.`, 'Delete'))) return;
      await taskApi(task, 'taskDelete', { id: task.id });
      await scheduleLoad();
      taskChanged();
    }]
  ]);
}

function nextText(task) {
  if (!task.enabled) return 'Off';
  if (!task.next && (task.timed === false || (task.watch && task.watch.on) || (task.events.find(event => !event.off) || {}).type === 'hook')) {
    return task.watch && task.watch.on ? `When: ${(WATCHES.find(([id]) => id === task.watch.what) || ['', 'GitHub activity'])[1].toLowerCase()}` : (task.events.find(event => !event.off) || {}).type === 'hook' ? 'When a webhook calls' : 'Only when started';
  }
  if (!task.next) return task.last && task.last.missed ? 'Missed' : 'No more runs';
  const at = new Date(task.next);
  const today = ymd(new Date());
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const day = ymd(at) === today ? 'Today' : ymd(at) === ymd(tomorrow) ? 'Tomorrow' : `${SHORT_DAYS[at.getDay()]} ${at.getDate()} ${MONTHS[at.getMonth()].slice(0, 3)}`;
  return `Next: ${day} ${clock(at)}`;
}

function whenText(task) {
  const first = task.events.find(event => !event.off) || {};
  const triggers = [];
  if (task.watch && task.watch.on) triggers.push((WATCHES.find(([id]) => id === task.watch.what) || ['', 'Something happens on GitHub'])[1]);
  if (first.type === 'hook') triggers.push('A webhook calls');
  const trigger = triggers.length ? `When ${triggers.map(text => text[0].toLowerCase() + text.slice(1)).join(' or ')}` : '';
  const repeats = task.timed !== false && task.repeat && task.repeat.on ? repeatText(task) : '';
  const parts = [];
  if (!task.enabled) parts.push('Off', repeats, trigger);
  else if (task.next) parts.push(nextText(task), repeats, trigger);
  else if (trigger) parts.push(trigger);
  else parts.push(task.timed === false ? 'Not on the schedule' : nextText(task));
  return parts.filter(Boolean).join(' · ');
}

function taskTip(task) {
  const lines = [task.name, whenText(task)];
  if ((sched.waiting || []).includes(task.key) || sched.running.includes(task.key)) lines.push(taskState(task)[1]);
  const at = task.last && task.last.at ? new Date(task.last.at) : null;
  if (at && !isNaN(at)) {
    const year = Date.now() - at > 300 * 864e5 ? `, ${at.getFullYear()}` : '';
    const ended = task.last.missed ? 'Missed' : task.last.ok ? 'Succeeded' : 'Failed';
    lines.push(`Last run: ${MONTHS[at.getMonth()].slice(0, 3)} ${at.getDate()}${year}, ${clock(at)} - ${ended}`);
    if (!task.last.ok && task.last.text) lines.push(task.last.text);
  }
  return lines.join('\n');
}

function taskTab() {
  const kept = localStorage.getItem('aemu-task-tab');
  if (kept === 'runner' && (sched.runners || []).length) return 'runner';
  return kept === 'saved' ? 'saved' : 'scheduled';
}

function renderTaskList() {
  const all = shownTasks();
  const tab = taskTab();
  const hasRunners = (sched.runners || []).length > 0;
  const mine = hasRunners ? all.filter(task => !task.runnerId) : all;
  const away = hasRunners ? all.filter(task => task.runnerId) : [];
  const count = { scheduled: mine.filter(task => task.timed !== false).length, saved: mine.filter(task => task.timed === false).length, runner: away.length };
  const tabs = [['scheduled', 'On the schedule', 'Tasks that run at a date and time. They appear on the calendar.'], ['saved', 'Saved tasks', 'Tasks with no date and time. They run when you start them, when a webhook calls, or when something happens on GitHub.']];
  if (hasRunners) tabs.push(['runner', sched.runners.length === 1 ? 'Runner' : 'Runners', 'Tasks that live on your runners. A runner keeps their schedule and runs them even when this PC is off. Right-click one to edit it or remove it from the runner.']);
  $('task-tabs').classList.toggle('three', hasRunners);
  fill($('task-tabs'), tabs.map(([id, label, tip]) =>
    h('button', { role: 'tab', class: tab === id ? 'on' : '', 'aria-selected': String(tab === id), title: tip, onclick: () => { localStorage.setItem('aemu-task-tab', id); renderTaskList(); } }, `${label} (${count[id]})`)));
  const tasks = (tab === 'runner' ? away : mine.filter(task => (tab === 'saved') === (task.timed === false))).sort((a, b) => (a.next || Infinity) - (b.next || Infinity) || a.name.localeCompare(b.name));
  const none = tab === 'runner'
    ? 'No tasks live on a runner yet. Right-click a task and choose "Send to" a runner, or put its events under a Runner node.'
    : tab === 'saved'
      ? 'No saved tasks. A task is saved here, off the schedule, when "At a date and time" is unticked, or when you choose "Remove from the schedule".'
      : count.saved ? 'Nothing is on the schedule. Your tasks are under Saved tasks.' : 'No Scheduled Tasks yet.';
  fill($('task-list'), tasks.length
    ? tasks.map(task => {
        const [tone] = taskState(task);
        return h('li', { class: task.enabled ? '' : 'off', onclick: () => openTask(task.id, true, task.runnerId), oncontextmenu: event => taskMenu(event, task), title: taskTip(task) },
          h('span', { class: `dot ${tone}` }),
          h('div', { class: 'stack' },
            h('div', { class: 'path named' }, h('span', { class: 'name' }, task.name), task.runnerId ? h('span', { class: 'badge' }, task.runnerName) : null),
            h('div', { class: 'muted' }, `${task.repo}${task.branch ? ` · ${task.branch}` : ''}`),
            h('div', { class: 'muted when' }, `${whenText(task)} · ${plural(task.events.length, 'event')}${task.events.some(event => event.off) ? `, ${task.events.filter(event => event.off).length} off` : ''}`)
          ),
          h('button', { class: 'more', 'aria-label': `More for ${task.name}`, onclick: event => taskMenu(event, task) }, '...')
        );
      })
    : h('li', { class: 'muted plain' }, sched.search.trim() && sched.tasks.length ? 'No tasks match.' : none),
    sched.offline.map(line => h('li', { class: 'plain bad' }, `Could not reach a runner. ${line}`)));
}

function occurrenceMenu(event, item) {
  const task = item.task;
  const where = task.runnerId ? ` on ${task.runnerName}` : '';
  popMenu(event, [
    ['Edit', () => openTask(task.id, true, task.runnerId)],
    ['Copy', async () => { const made = await taskApi(task, 'taskCopy', { id: task.id }); await scheduleLoad(); taskChanged(); openTask(made.id, true, task.runnerId); }],
    ['Run now', async () => { await taskApi(task, 'taskRun', { id: task.id }); toast(`Started${where}.`); await scheduleLoad(); }, sched.running.includes(task.key)],
    null,
    ['Delete', async () => {
      const repeats = task.repeat && task.repeat.on;
      if (!(await ask(`Delete the Scheduled Task "${task.name}"${where}?${repeats ? ' It repeats, so this removes every run of it.' : ''} This cannot be undone.`, 'Delete'))) return;
      await taskApi(task, 'taskDelete', { id: task.id });
      await scheduleLoad();
      taskChanged();
    }]
  ]);
}

function occurrenceRow(item) {
  const past = item.at < new Date();
  return h('li', { class: `occurrence${past ? ' past' : ''}${item.task.enabled ? '' : ' off'}`, onclick: () => openTask(item.task.id, true, item.task.runnerId), oncontextmenu: event => occurrenceMenu(event, item) },
    h('span', { class: 'time' }, clock(item.at)),
    h('div', { class: 'stack' },
      h('div', { class: 'path named' }, h('span', { class: 'name' }, item.task.name), item.task.runnerId ? h('span', { class: 'badge' }, item.task.runnerName) : null),
      h('div', { class: 'muted' }, `${item.task.repo} · ${item.task.events.map(event => event.title || EVENT_NAMES[event.type]).join(' → ')}`)
    )
  );
}

function dividedRows(items, plain) {
  const rows = [];
  let last = null;
  for (const item of items) {
    const at = item.at;
    if (!plain) {
      if (last && last.getFullYear() !== at.getFullYear()) rows.push(h('li', { class: 'sep year' }, String(at.getFullYear())));
      if (last && (last.getMonth() !== at.getMonth() || last.getFullYear() !== at.getFullYear())) rows.push(h('li', { class: 'sep month' }, `${MONTHS[at.getMonth()]} ${at.getFullYear()}`));
      if (!last || ymd(last) !== ymd(at)) rows.push(h('li', { class: 'sep day' }, longDay(at)));
    }
    rows.push(occurrenceRow(item));
    last = at;
  }
  return rows;
}

function renderDay() {
  const day = fromYmd(sched.day);
  const end = new Date(day);
  end.setHours(23, 59, 59, 999);
  const items = occurrences(day, end);
  fill($('schedule-body'),
    h('div', { class: 'spread', id: 'day-head' },
      h('button', { onclick: () => { sched.day = ''; scheduleRender(); } }, 'Back to the month'),
      h('strong', null, longDay(day)),
      h('span', { class: 'row' },
        h('button', { 'aria-label': 'Previous day', onclick: () => { day.setDate(day.getDate() - 1); sched.day = ymd(day); scheduleRender(); } }, '<'),
        h('button', { 'aria-label': 'Next day', onclick: () => { day.setDate(day.getDate() + 1); sched.day = ymd(day); scheduleRender(); } }, '>')
      )
    ),
    h('ul', { class: 'occurrences' }, items.length ? dividedRows(items, true) : h('li', { class: 'muted plain' }, 'Nothing is scheduled on this day.'))
  );
}

function renderCalendar() {
  const first = sched.month;
  const year = first.getFullYear();
  const month = first.getMonth();
  const start = new Date(year, month, 1 - first.getDay());
  const end = new Date(start);
  end.setDate(end.getDate() + 41);
  end.setHours(23, 59, 59, 999);
  const byDay = new Map();
  for (const item of occurrences(start, end)) {
    const key = ymd(item.at);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(item);
  }
  const today = ymd(new Date());
  const cells = [];
  for (let index = 0; index < 42; index++) {
    const day = new Date(start);
    day.setDate(start.getDate() + index);
    const key = ymd(day);
    const items = byDay.get(key) || [];
    cells.push(h('button', {
      class: `cell${day.getMonth() === month ? '' : ' other'}${key === today ? ' today' : ''}${items.length ? ' has' : ''}`,
      'aria-label': `${longDay(day)}, ${plural(items.length, 'item')}`,
      onclick: () => { sched.day = key; scheduleRender(); }
    },
      h('span', { class: 'date' }, String(day.getDate())),
      items.slice(0, 3).map(item => h('span', { class: `entry${item.task.enabled ? '' : ' off'}` }, `${clock(item.at)} ${item.task.name}`)),
      items.length > 3 ? h('span', { class: 'entry more' }, `${items.length - 3} more`) : null
    ));
  }
  const move = by => { sched.month = new Date(year, month + by, 1); scheduleRender(); };
  fill($('schedule-body'),
    h('div', { class: 'spread', id: 'month-head' },
      h('span', { class: 'row' },
        h('button', { 'aria-label': 'Previous month', onclick: () => move(-1) }, '<'),
        h('button', { onclick: () => { const now = new Date(); sched.month = new Date(now.getFullYear(), now.getMonth(), 1); scheduleRender(); } }, 'Today'),
        h('button', { 'aria-label': 'Next month', onclick: () => move(1) }, '>')
      ),
      h('strong', null, `${MONTHS[month]} ${year}`),
      h('span', { class: 'row months' }, MONTHS.map((name, index) => h('button', { class: index === month ? 'on' : '', title: `${name} ${year}`, onclick: () => { sched.month = new Date(year, index, 1); scheduleRender(); } }, name.slice(0, 3))))
    ),
    h('div', { class: 'week' }, SHORT_DAYS.map(name => h('span', null, name))),
    h('div', { class: 'grid' }, cells)
  );
}

function renderList() {
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const to = new Date(from);
  to.setDate(to.getDate() + 365);
  const items = occurrences(from, to).slice(0, 300);
  fill($('schedule-body'), h('ul', { class: 'occurrences' }, items.length ? dividedRows(items) : h('li', { class: 'muted plain' }, 'Nothing is scheduled in the next year.')));
}

function scheduleRender() {
  if (!sched.built) return;
  $('view-calendar').classList.toggle('on', sched.view === 'calendar');
  $('view-list').classList.toggle('on', sched.view === 'list');
  $('scope-all').checked = !sched.only;
  $('scope-one').checked = sched.only;
  $('scope-one').disabled = !app.repo;
  $('scope-one-text').textContent = app.repo ? `Only ${app.repo.split('/')[1]}` : 'Only this repository';
  renderTaskList();
  if (sched.view === 'list') renderList();
  else if (sched.day) renderDay();
  else renderCalendar();
}

function taskChanged() {
  if (window.__TAURI__ && window.__TAURI__.core) window.__TAURI__.core.invoke('changed', { what: 'task' }).catch(() => {});
}

async function showHistory(task) {
  const rows = await taskApi(task, 'historyList', { task: task.id, limit: 50 });
  const root = $('window-root');
  root.className = 'modal';
  root.hidden = false;
  const close = () => { root.hidden = true; fill(root); };
  fill(root, h('div', { class: 'panel', role: 'dialog', 'aria-label': `Past runs of ${task.name}` },
    h('div', { class: 'spread' }, h('h2', null, `Past runs: ${task.name}`), h('button', { onclick: close }, 'Close')),
    h('ul', { class: 'history' }, rows.length
      ? rows.map(row => h('li', null,
          h('div', { class: 'spread' },
            h('strong', null, new Date(row.at).toLocaleString()),
            h('span', { class: row.ok ? 'good' : 'bad' }, row.ok ? 'Worked' : row.body.kind === 'missed' ? 'Missed' : 'Failed')
          ),
          h('div', { class: 'muted' }, `${row.body.reason || ''} ${row.body.text || ''}`.trim()),
          (row.body.steps || []).map(step => h('div', { class: `step ${step.skipped ? 'skipped' : step.ok ? 'good' : 'bad'}` }, `${step.skipped ? 'Skipped' : step.ok ? 'OK' : 'Failed'}: ${step.label} — ${step.text}`))
        ))
      : h('li', { class: 'muted plain' }, 'This task has not run yet.'))
  ));
}

window.addEventListener('aemu-notify-changed', () => {
  api('notifyList').then(list => { sched.notify = list; }).catch(() => {});
});

window.addEventListener('aemu-runners-changed', () => {
  api('runnerList').then(list => {
    sched.runners = list;
    for (const ed of sched.editors) renderEditor(ed);
    if (app.tab === 'schedule') scheduleLoad().catch(() => {});
  }).catch(() => {});
});

if (window.__TAURI__ && window.__TAURI__.event) {
  window.__TAURI__.event.listen('aemu-changed', () => {
    if (windowMode) return;
    if (app.tab === 'schedule') scheduleLoad().catch(() => {});
  });
}
