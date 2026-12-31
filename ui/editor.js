const LIVE_INPUTS = ['aemu', 'offer', 'session', 'minutes', 'fps', 'quality', 'shots', 'record', 'every_ms'];
const REPEATS = [['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['days', 'Days of the week']];
const REPO_OPS = [['pull', 'Pull from GitHub'], ['push', 'Push to GitHub'], ['merge', 'Merge another branch into this one'], ['branch', 'Create a branch']];
const UNITS = [['ms', 'milliseconds'], ['sec', 'seconds'], ['min', 'minutes'], ['hour', 'hours']];

function newId() {
  return [...crypto.getRandomValues(new Uint8Array(6))].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function field(label, control, title) {
  return h('label', title ? { title } : null, label, control);
}

function choice(options, value, onchange, props) {
  return h('select', { ...(props || {}), onchange: event => onchange(event.target.value) }, options.map(([id, name]) => h('option', { value: id, selected: String(id) === String(value) }, name)));
}

function newEvent(type) {
  const event = { id: newId(), type, onFail: 'stop', collapsed: false, title: '' };
  if (type === 'session') Object.assign(event, { workflow: '', inputs: {}, platform: 'android', version: 0, device: '', scriptText: '', scriptKind: 'sh', repo: '', branch: '', video: true, fps: localStorage.getItem('aemu-fps') || '10', quality: localStorage.getItem('aemu-quality') || '720', shots: true, shotsEvery: '5', minutes: 2, download: true, timeoutMin: 60 });
  if (type === 'repo') Object.assign(event, { op: 'pull', from: '', name: '', repo: '', branch: '' });
  if (type === 'script') Object.assign(event, { path: '', timeoutMin: 30 });
  if (type === 'wait') Object.assign(event, { how: 'for', amount: 1, unit: 'min', at: '' });
  if (type === 'saved') Object.assign(event, { saved: '' });
  if (type === 'notify') Object.assign(event, { dest: '', text: '' });
  if (type === 'hook') Object.assign(event, { listen: 'any', name: '', ghEvent: 'any', ghBranch: '', anyRepo: false, keys: [], accept: '', scripts: false, timeoutMin: 120, early: false });
  if (type === 'hookout') Object.assign(event, { url: '', format: 'json', message: '', body: '', headerName: '', headerValue: '' });
  if (type === 'runner') Object.assign(event, { runner: sched.runners.length ? sched.runners[0].id : '', events: [] });
  return event;
}

function eventSummary(ed, event) {
  if (event.title) return event.title;
  if (event.type === 'session') {
    if (!event.workflow) return 'Choose an action';
    if (event.workflow === app.state.sessionWorkflow) {
      const platform = PLATFORMS.find(item => item.id === event.platform);
      const version = platform && platform.versions[event.version];
      return `AEMU session: ${version ? version.name : ''}${placeNote(event)}`;
    }
    const found = ((placeOf(ed, event).info || {}).workflows || []).find(item => item.file === event.workflow);
    return `${found ? found.name : event.workflow}${placeNote(event)}`;
  }
  if (event.type === 'repo') return `${(REPO_OPS.find(([id]) => id === event.op) || ['', ''])[1]}${placeNote(event)}`;
  if (event.type === 'script') return event.path ? event.path.split(/[\\/]/).pop() : 'Choose a script';
  if (event.type === 'wait') return event.how === 'till' ? `till ${event.at ? clockText(event.at) : 'a time you choose'}` : `for ${event.amount} ${(UNITS.find(([id]) => id === event.unit) || ['', ''])[1]}`;
  if (event.type === 'saved') return (sched.saved.find(item => item.id === event.saved) || { name: 'Choose a Saved Event' }).name;
  if (event.type === 'notify') return (sched.notify.find(item => item.id === event.dest) || { name: 'Choose a notification' }).name || 'Notification';
  if (event.type === 'hook') return event.listen === 'github' ? `GitHub: ${(HOOK_GITHUB.find(([id]) => id === event.ghEvent) || ['', 'anything'])[1].toLowerCase()}${event.ghBranch ? ` on ${event.ghBranch}` : ''}` : event.listen === 'name' ? `a call named "${event.name || '...'}"` : 'any call';
  if (event.type === 'hookout') {
    try { return event.url ? new URL(event.url).host : 'Choose an address'; } catch (error) { return 'Choose an address'; }
  }
  if (event.type === 'runner') return `${runnerName(event.runner)}: ${plural((event.events || []).length, 'event')} run there`;
  return '';
}

function placeOf(ed, event) {
  const own = !event.repo || event.repo === ed.repo;
  const repo = own ? (ed.repo || '') : event.repo;
  const info = sched.repos.get(repo) || null;
  const branch = event.branch || (own ? ed.branch : '') || (info ? info.defaultBranch : '');
  return { repo, own, info, branch };
}

function placeNote(event) {
  if (event.repo) return ` in ${event.repo}${event.branch ? ` on ${event.branch}` : ''}`;
  return event.branch ? ` on ${event.branch}` : '';
}

function clockText(at) {
  const [hour, minute] = String(at).split(':').map(Number);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return at;
  return new Date(2000, 0, 1, hour, minute).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

async function loadAllRepos() {
  if (sched.all) return sched.all;
  if (!sched.allLoading) {
    sched.allLoading = (app.repos ? Promise.resolve({ repos: app.repos }) : api('repos'))
      .then(result => { sched.all = result.repos || []; })
      .catch(error => { sched.all = []; sched.allError = error.message; });
  }
  await sched.allLoading;
  return sched.all;
}

async function loadPlace(repo) {
  if (!repo || sched.repos.has(repo)) return;
  sched.placeLoading = sched.placeLoading || new Map();
  if (!sched.placeLoading.has(repo)) {
    sched.placeLoading.set(repo, api('repo', { repo })
      .then(info => { sched.repos.set(repo, info); })
      .catch(error => { sched.repos.set(repo, { failed: error.message, branches: [], workflows: [], defaultBranch: '' }); }));
  }
  await sched.placeLoading.get(repo);
}

function placeFields(ed, event, redraw, kind) {
  const place = placeOf(ed, event);
  const saved = ed.kind === 'saved';
  const follows = saved && !event.repo;
  if (!app.repos && !sched.all) loadAllRepos().then(redraw);
  if (place.repo && !place.info) loadPlace(place.repo).then(redraw);
  const all = app.repos || sched.all || [];
  const me = app.state && app.state.user ? app.state.user.login : '';
  const ownerOf = full => String(full).split('/')[0];
  const owners = [...new Set([...all.map(repo => repo.owner), place.repo ? ownerOf(place.repo) : null].filter(Boolean))].sort((a, b) => (a === me ? -1 : b === me ? 1 : a.localeCompare(b)));
  const owner = follows ? '' : ownerOf(place.repo);
  const inOwner = name => all.filter(repo => repo.owner === name).sort((a, b) => a.name.localeCompare(b.name));
  const setRepo = full => {
    event.repo = full && full !== ed.repo ? full : (saved ? full : '');
    event.branch = '';
    if (kind === 'session' && event.workflow !== app.state.sessionWorkflow) { event.workflow = ''; event.inputs = {}; }
    if (kind === 'repo') event.from = '';
    redraw();
  };
  const ownerOptions = [...(saved ? [['', 'The repository of the task that uses it']] : []), ...owners.map(name => [name, name === me ? 'Personal Account (No Organization)' : name])];
  const repos = follows ? [] : inOwner(owner);
  const repoOptions = repos.map(repo => [repo.full, repo.name]);
  if (!follows && place.repo && !repos.some(repo => repo.full === place.repo)) repoOptions.unshift([place.repo, place.repo.split('/')[1]]);
  const branches = (place.info && place.info.branches) || [];
  const branchOptions = kind === 'repo'
    ? [['', 'The branch that is checked out'], ...branches.map(name => [name, name])]
    : (follows ? [['', 'The task\'s branch']] : (branches.length ? branches : [place.branch].filter(Boolean)).map(name => [name, name]));
  if (event.branch && !branchOptions.some(([id]) => id === event.branch)) branchOptions.push([event.branch, event.branch]);
  const parts = [h('div', { class: 'pair three' },
    field('Organization', choice(ownerOptions, owner, value => {
      if (!value) return setRepo('');
      const first = value === ownerOf(ed.repo || '') ? ed.repo : (inOwner(value)[0] || {}).full;
      setRepo(first || '');
    }), 'Which account or organization this event works in. It starts as the one this task belongs to.'),
    field('Repository', choice(repoOptions.length ? repoOptions : [['', follows ? 'The task\'s repository' : 'Loading']], follows ? '' : place.repo, value => setRepo(value), { disabled: follows || !repoOptions.length }), 'Which repository this event works in.'),
    field('Branch', choice(branchOptions.length ? branchOptions : [['', 'Loading']], kind === 'repo' ? (event.branch || '') : (follows ? '' : place.branch), value => {
      event.branch = kind === 'session' && place.own && !saved && value === ed.branch ? '' : value;
      redraw();
    }, { disabled: !branchOptions.length || (follows && kind !== 'repo') }), kind === 'repo'
      ? 'Which branch the repository event works on. If the copy on the machine is on another branch, AEMU switches to this one, does the work and switches back. It refuses if there are changes that are not committed.'
      : 'Which branch the action runs from.')
  )];
  if (sched.allError) parts.push(h('p', { class: 'error' }, `GitHub did not return your repositories: ${sched.allError}`));
  if (place.info && place.info.failed) parts.push(h('p', { class: 'error' }, `Could not read ${place.repo}: ${place.info.failed}`));
  return parts;
}

async function loadSpecFor(place, file) {
  const key = `${place.repo}@${place.branch}@${file}`;
  if (sched.specs.has(key)) return sched.specs.get(key);
  let spec;
  try {
    spec = await api('workflow', { repo: place.repo, file, ref: place.branch });
  } catch (error) {
    spec = { startable: false, inputs: [], error: error.message };
  }
  sched.specs.set(key, spec);
  return spec;
}

function specFor(place, file) {
  return sched.specs.get(`${place.repo}@${place.branch}@${file}`);
}

function runnerName(id) {
  const found = sched.runners.find(item => item.id === id);
  return found ? found.name : 'a runner that was removed';
}

function runnerBody(ed, event, redraw) {
  event.events = event.events || [];
  const inner = event.events;
  return [
    field('Runner', choice([['', 'Choose a runner'], ...sched.runners.map(item => [item.id, item.name])], event.runner, value => { event.runner = value; redraw(); }), 'The events under this node run on that runner, not on this PC.'),
    h('p', { class: 'muted' }, ed.task && ed.task.events.length === 1
      ? 'Everything in this task is under the runner, so the whole task is sent to it and scheduled from there. This PC can be off.'
      : 'Only the events under this node are sent to the runner. The task itself stays on this PC, which must be on when it runs.'),
    h('ul', { class: 'nodes nested' }, inner.map((child, index) => renderNode(ed, child, index, inner, event.runner))),
    inner.length ? null : h('p', { class: 'muted' }, 'No events under this runner yet. Click the small + to add one.'),
    h('div', { class: 'add-node' }, h('button', { class: 'plus small', 'aria-label': 'Add an event on the runner', title: 'Add an event on the runner', onclick: click => addMenu(ed, click, inner, true) }, '+'))
  ];
}

function sessionBody(ed, event, redraw) {
  const session = app.state.sessionWorkflow;
  const place = placeOf(ed, event);
  const flows = ((place.info && place.info.workflows) || []).filter(item => item.file !== session);
  const parts = [
    ...placeFields(ed, event, redraw, 'session'),
    field('Action', choice([['', 'Choose an action'], [session, 'AEMU session (pick a platform below)'], ...flows.map(item => [item.file, `${item.name} (${item.file})`])], event.workflow, value => {
      event.workflow = value;
      event.inputs = {};
      redraw();
    }), 'What to run on GitHub\'s machines: the AEMU session, or one of this repository\'s own actions.')
  ];
  let canRecord = false;
  if (event.workflow === session) {
    canRecord = true;
    const platform = PLATFORMS.find(item => item.id === event.platform) || PLATFORMS[0];
    const version = platform.versions[event.version] || platform.versions[0];
    const devices = version.devices || [];
    parts.push(h('div', { class: 'pair' },
      field('Platform', choice(PLATFORMS.map(item => [item.id, item.name]), platform.id, value => { event.platform = value; event.version = 0; event.device = ''; redraw(); })),
      field('Version', choice(platform.versions.map((item, index) => [index, item.name]), event.version, value => { event.version = Number(value); event.device = ''; redraw(); }))
    ));
    if (devices.length) {
      parts.push(field('Device', choice(devices.map(device => (Array.isArray(device) ? [device[1], device[0]] : [device, device])), event.device, value => { event.device = value; })));
    }
    parts.push(field('Script to run on the machine (optional)', h('textarea', { rows: 3, spellcheck: 'false', placeholder: 'echo hello', oninput: input => { event.scriptText = input.target.value; } }, event.scriptText || ''), 'Runs on GitHub\'s machine inside the session, not on this PC.'));
    parts.push(field('Script type', choice([['sh', 'Shell (.sh)'], ['ps1', 'PowerShell (.ps1)']], event.scriptKind, value => { event.scriptKind = value; })));
  } else if (event.workflow) {
    const spec = specFor(place, event.workflow);
    if (!spec) {
      loadSpecFor(place, event.workflow).then(redraw);
      parts.push(h('p', { class: 'muted' }, 'Reading the action'));
    } else if (!spec.startable) {
      parts.push(h('p', { class: 'error' }, spec.error || 'This action cannot be started by AEMU. Its file needs a "workflow_dispatch" trigger.'));
    } else {
      canRecord = liveCapable(spec);
      const shown = spec.inputs.filter(input => !(canRecord && LIVE_INPUTS.includes(input.name)));
      for (const input of shown) {
        if (event.inputs[input.name] === undefined) event.inputs[input.name] = input.default || (input.type === 'boolean' ? 'false' : '');
        const title = input.description ? `${input.name}: ${input.description}` : input.name;
        if (input.type === 'boolean') {
          parts.push(h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: event.inputs[input.name] === 'true', onchange: box => { event.inputs[input.name] = String(box.target.checked); } }), title));
        } else if (input.type === 'choice' && input.options.length) {
          parts.push(field(title, choice(input.options.map(option => [option, option]), event.inputs[input.name], value => { event.inputs[input.name] = value; })));
        } else {
          parts.push(field(title, h('input', { type: input.type === 'number' ? 'number' : 'text', value: event.inputs[input.name], spellcheck: 'false', oninput: box => { event.inputs[input.name] = box.target.value; } })));
        }
      }
    }
  }
  if (canRecord) {
    parts.push(h('fieldset', null,
      h('legend', { title: 'A scheduled session is not watched live. What you tick here is recorded on the machine and comes back with the build.' }, 'Recorded with the build'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!event.video, onchange: box => { event.video = box.target.checked; redraw(); } }), 'Video of the screen'),
      event.video ? h('div', { class: 'pair' },
        field('Frames per second', choice(['1', '2', '5', '8', '10', '12', '15', '18', '20'].map(value => [value, value]), event.fps, value => { event.fps = value; })),
        field('Quality', choice([['360', '360p'], ['480', '480p'], ['720', '720p'], ['1080', '1080p']], event.quality, value => { event.quality = value; }))
      ) : null,
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!event.shots, onchange: box => { event.shots = box.target.checked; redraw(); } }), 'Screenshots'),
      event.shots ? field('Screenshot every', choice([['1', '1 second'], ['2', '2 seconds'], ['5', '5 seconds'], ['10', '10 seconds'], ['30', '30 seconds'], ['60', '1 minute']], event.shotsEvery, value => { event.shotsEvery = value; })) : null,
      event.video || event.shots ? field('Keep open (minutes)', h('input', { type: 'number', min: 1, max: 30, value: event.minutes, oninput: box => { event.minutes = Math.min(30, Math.max(1, parseInt(box.target.value, 10) || 1)); } })) : null
    ));
  }
  parts.push(h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!event.download, onchange: box => { event.download = box.target.checked; } }), 'Download the builds when it finishes'));
  parts.push(field('Stop waiting for the run after (minutes)', h('input', { type: 'number', min: 1, max: 360, value: event.timeoutMin, oninput: box => { event.timeoutMin = Math.min(360, Math.max(1, parseInt(box.target.value, 10) || 60)); } }), 'The next event starts when this run finishes. If it is still going after this long, the event counts as failed.'));
  return parts;
}

function repoBody(ed, event, redraw, where) {
  const place = placeOf(ed, event);
  const branches = ((place.info && place.info.branches) || []).filter(name => name !== event.branch);
  const parts = [...placeFields(ed, event, redraw, 'repo'), field('What to do', choice(REPO_OPS, event.op, value => { event.op = value; redraw(); }), where ? 'Works on the runner\'s own copy of the repository, which it clones the first time. It never forces: a conflict stops the task and leaves the copy as it was.' : 'Works on the copy of the repository on this PC. AEMU never forces: a conflict stops the task and leaves the repository as it was.')];
  if (event.op === 'merge') parts.push(field('Merge from', choice([['', 'Choose a branch'], ...branches.map(name => [name, name])], event.from, value => { event.from = value; })));
  if (event.op === 'branch') parts.push(field('Branch name (optional)', h('input', { value: event.name || '', placeholder: 'aemu-20261227', spellcheck: 'false', oninput: box => { event.name = box.target.value.trim(); } }), 'Leave empty to use aemu- and the date. If the name is taken, a number is added.'));
  return parts;
}

async function editScript(event, redraw, fresh) {
  let name = '';
  let text = '';
  let path = '';
  if (!fresh && event.path) {
    const found = await api('scriptRead', { path: event.path });
    if (!found.editable) return void toast('AEMU only edits scripts in its own scripts folder. Open this one in your editor.', true);
    text = found.text;
    path = found.path;
    name = path.split(/[\\/]/).pop();
  }
  const root = h('div', { class: 'modal' });
  const close = () => root.remove();
  const nameBox = h('input', { value: name, placeholder: 'build.ps1', spellcheck: 'false', disabled: !!path });
  const textBox = h('textarea', { rows: 16, spellcheck: 'false', placeholder: 'Write-Host "hello"' }, text);
  root.append(h('div', { class: 'panel', role: 'dialog', 'aria-label': 'Script' },
    h('div', { class: 'spread' }, h('h2', null, path ? 'Edit script' : 'Create a script'), h('button', { onclick: close }, 'Cancel')),
    h('p', { class: 'note' }, 'This script runs on this PC, not on GitHub. The file ending decides how: .ps1 PowerShell, .bat or .cmd Command Prompt, .sh Bash, .py Python, .js Node.'),
    field('File name', nameBox),
    field('Script', textBox),
    h('div', { class: 'row end' }, h('button', { class: 'primary', onclick: click => guard(click.target, async () => {
      const saved = await api('scriptSave', { name: nameBox.value.trim(), text: textBox.value, path });
      event.path = saved.path;
      close();
      redraw();
    }) }, 'Save script'))
  ));
  document.body.append(root);
  (path ? textBox : nameBox).focus();
}

function scriptBody(ed, event, redraw, where) {
  const drop = h('div', { class: 'dropzone', tabindex: 0 }, h('strong', null, 'Drop a script here'), h('span', null, 'AEMU keeps a copy in its scripts folder and runs that copy.'));
  drop.addEventListener('dragover', over => { over.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', dropped => {
    dropped.preventDefault();
    drop.classList.remove('over');
    const file = dropped.dataTransfer.files[0];
    if (!file) return;
    guard(null, async () => {
      if (file.size > 400000) throw new Error('That script is too long.');
      const saved = await api('scriptSave', { name: file.name, text: await file.text() });
      event.path = saved.path;
      redraw();
    });
  });
  return [
    h('p', { class: 'badge-line' }, h('span', { class: 'badge warn' }, where ? `Runs on ${runnerName(where)}` : 'Runs on this PC'), h('span', { class: 'muted' }, event.path || 'No script chosen yet')),
    where ? h('p', { class: 'muted' }, 'AEMU sends a copy of this script to the runner when the task is saved or run. It runs there with whatever that server has installed.') : null,
    field('Script path', h('input', { value: event.path || '', spellcheck: 'false', placeholder: 'C:\\scripts\\build.ps1', oninput: box => { event.path = box.target.value.trim(); }, onchange: redraw })),
    h('div', { class: 'row' },
      h('button', { onclick: click => guard(click.target, async () => { const picked = await api('scriptPick'); if (picked.path) { event.path = picked.path; redraw(); } }) }, 'Browse'),
      h('button', { onclick: click => guard(click.target, () => editScript(event, redraw, true)) }, 'Create'),
      h('button', { disabled: !event.path, onclick: click => guard(click.target, () => editScript(event, redraw, false)) }, 'Edit')
    ),
    drop,
    field('Stop the script after (minutes)', h('input', { type: 'number', min: 1, max: 720, value: event.timeoutMin, oninput: box => { event.timeoutMin = Math.min(720, Math.max(1, parseInt(box.target.value, 10) || 30)); } }))
  ];
}

function waitBody(ed, event, redraw, where) {
  const how = choice([['for', 'for'], ['till', 'till']], event.how === 'till' ? 'till' : 'for', value => { event.how = value; redraw(); }, { 'aria-label': 'Wait for a length of time, or till a time of day' });
  if (event.how === 'till') {
    return [
      h('div', { class: 'pair' },
        field('Wait', how),
        field('Time', h('input', { type: 'time', value: event.at || '', oninput: box => { event.at = box.target.value; }, onchange: redraw }))
      ),
      h('p', { class: 'muted' }, `The task waits here until the clock reaches this time${where ? ' in this PC\'s time zone' : ''}, then carries on. If that time has already passed today, it waits until that time tomorrow.`)
    ];
  }
  return [h('div', { class: 'pair three' },
    field('Wait', how),
    field('Amount', h('input', { type: 'number', min: 0, step: 'any', value: event.amount, oninput: box => { event.amount = Math.max(0, Number(box.target.value) || 0); } })),
    field('Unit', choice(UNITS, event.unit, value => { event.unit = value; }))
  )];
}

function savedBody(ed, event, redraw) {
  if (!sched.saved.length) return [h('p', { class: 'muted' }, 'There are no Saved Events yet. Use "Save as Saved Event" in the ... menu of any event to make one.')];
  const parts = [field('Saved Event', choice([['', 'Choose a Saved Event'], ...sched.saved.map(item => [item.id, `${item.name} (${EVENT_NAMES[item.event.type]})`])], event.saved, value => { event.saved = value; redraw(); }))];
  if (event.saved) parts.push(h('p', null, h('button', { class: 'quiet', onclick: () => openSaved(event.saved) }, 'edit')));
  return parts;
}

function notifyBody(ed, event, redraw) {
  const usable = sched.notify.filter(item => item.triggers && item.triggers.tasks);
  const link = h('button', { class: 'quiet', onclick: () => (typeof openSettings === 'function' ? openSettings('notifications') : toast('Open Settings from the main AEMU window.')) }, 'Notification settings');
  if (!usable.length) return [h('p', { class: 'note' }, 'There is no notification ticked "Use in Scheduled Tasks" yet. Add one in Settings, then come back.'), h('p', null, link)];
  return [
    field('Send to', choice([['', 'Choose a notification'], ...usable.map(item => [item.id, `${item.name || item.type} (${item.type})`])], event.dest, value => { event.dest = value; redraw(); })),
    h('p', null, link),
    field('Message', h('input', { value: event.text || '', placeholder: 'The nightly build finished.', oninput: box => { event.text = box.target.value; } }))
  ];
}

const HOOK_GITHUB = [['any', 'Anything'], ['push', 'A commit is pushed'], ['release', 'A release'], ['pull_request', 'A pull request'], ['create', 'A branch or tag is created'], ['workflow_run', 'An action run']];
const HOOK_FORMATS = [['json', 'AEMU\'s own message'], ['slack', 'Slack'], ['discord', 'Discord'], ['custom', 'A body I write']];

function hookBody(ed, event, redraw, where, first) {
  const keys = sched.hookKeys || [];
  const usable = keys.filter(key => event.listen === 'github' ? key.github : !key.github);
  const picked = event.keys || [];
  const parts = [
    h('p', { class: 'note' }, first
      ? 'First in the task: a matching webhook call starts the task from here. The task can still be started by its date and time, by GitHub activity, or by hand.'
      : 'The task pauses here until a matching webhook call arrives, then carries on with the events below.'),
    field('Listen for', choice([['any', 'Any call made with an allowed key'], ['name', 'A call with a name I choose'], ['github', 'GitHub\'s own webhooks']], event.listen || 'any', value => { event.listen = value; event.keys = []; redraw(); }))
  ];
  if (event.listen === 'name') parts.push(field('Name', h('input', { value: event.name || '', placeholder: 'tested-ok', oninput: box => { event.name = box.target.value.trim(); }, onchange: redraw }), 'The caller sends this as "event" to the /event address. Capital letters do not matter.'));
  if (event.listen === 'github') {
    parts.push(h('div', { class: 'pair' },
      field('When', choice(HOOK_GITHUB, event.ghEvent || 'any', value => { event.ghEvent = value; redraw(); })),
      field('Branch (optional)', h('input', { value: event.ghBranch || '', placeholder: 'any branch', oninput: box => { event.ghBranch = box.target.value.trim(); }, onchange: redraw }))));
    parts.push(h('label', { class: 'check', title: 'Normally only calls about this task\'s own repository count.' }, h('input', { type: 'checkbox', checked: !!event.anyRepo, onchange: box => { event.anyRepo = box.target.checked; } }), 'Also count calls about other repositories'));
  }
  parts.push(h('fieldset', null,
    h('legend', null, 'Keys that may do this'),
    usable.length
      ? [h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !picked.length, onchange: box => { event.keys = box.target.checked ? [] : usable.map(key => key.id); redraw(); } }), event.listen === 'github' ? 'Any key made for GitHub' : 'Any key'),
        picked.length ? usable.map(key => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: picked.includes(key.id), onchange: box => { event.keys = box.target.checked ? [...new Set([...picked, key.id])] : picked.filter(id => id !== key.id); redraw(); } }), key.label)) : null]
      : h('p', { class: 'muted' }, event.listen === 'github' ? 'There is no key made for GitHub yet.' : 'There are no keys yet. Without one, no call is accepted.'),
    h('p', null, h('button', { class: 'quiet', onclick: () => (typeof openSettings === 'function' ? openSettings('webhooks') : toast('Open Settings from the main AEMU window.')) }, 'Webhook settings'))));
  if (event.listen !== 'github') {
    parts.push(field('Values to accept (optional)', h('input', { value: event.accept || '', placeholder: 'version, stage', oninput: box => { event.accept = box.target.value; } }), 'Names the caller may send in "values". Later events can use them by writing {{name}} in a session option, a notify message or a webhook message. Anything not listed is dropped.'));
  } else {
    parts.push(h('p', { class: 'muted' }, 'Later events can use {{repo}}, {{branch}}, {{tag}}, {{sha}}, {{event}}, {{action}} and {{number}} from GitHub\'s call.'));
  }
  parts.push(h('label', { class: 'check', title: 'Each value becomes an environment variable named AEMU_VALUE_ and the name in capitals. Leave this off unless you trust every caller with these keys.' }, h('input', { type: 'checkbox', checked: !!event.scripts, onchange: box => { event.scripts = box.target.checked; } }), 'Also hand the values to this task\'s scripts'));
  if (!first) {
    parts.push(h('div', { class: 'pair' },
      field('Give up after (minutes)', h('input', { type: 'number', min: 1, max: 10080, value: event.timeoutMin || 120, oninput: box => { event.timeoutMin = Math.max(1, Math.min(10080, parseInt(box.target.value, 10) || 120)); } }), 'If no matching call arrives in this time, this event counts as failed.'),
      h('label', { class: 'check', title: 'Without this, a call that arrives before the task reaches this event is ignored.' }, h('input', { type: 'checkbox', checked: !!event.early, onchange: box => { event.early = box.target.checked; } }), 'Count a call that arrived earlier in this run')));
  }
  return parts;
}

function hookoutBody(ed, event, redraw) {
  const format = event.format || 'json';
  return [
    field('Address', h('input', { value: event.url || '', placeholder: 'https://hooks.example.com/build-done', spellcheck: 'false', oninput: box => { event.url = box.target.value.trim(); }, onchange: redraw })),
    field('Send as', choice(HOOK_FORMATS, format, value => { event.format = value; redraw(); })),
    format === 'custom'
      ? field('Body (JSON)', h('textarea', { rows: 5, spellcheck: 'false', placeholder: '{"status": "done", "version": "{{version}}"}', oninput: box => { event.body = box.target.value; } }, event.body || ''))
      : field('Message', h('input', { value: event.message || '', placeholder: 'The nightly build finished.', oninput: box => { event.message = box.target.value; } })),
    h('p', { class: 'muted' }, format === 'json' ? 'Sends the task\'s name, repository, branch, the time and your message as JSON.' : format === 'custom' ? 'Sent exactly as written. Values from a webhook call can be used as {{name}}.' : `Sends your message in the form ${format === 'slack' ? 'Slack' : 'Discord'} expects.`),
    h('div', { class: 'pair' },
      field('Header name (optional)', h('input', { value: event.headerName || '', placeholder: 'Authorization', spellcheck: 'false', oninput: box => { event.headerName = box.target.value.trim(); } }), 'For a system that wants a key or token with the call.'),
      field('Header value', h('input', { type: 'password', value: event.headerValue || '', oninput: box => { event.headerValue = box.target.value; } }), 'Stored with the task on this PC, and on the runner if the task runs there.'))
  ];
}

function eventBody(ed, event, redraw, where, first) {
  const body = { session: sessionBody, repo: repoBody, script: scriptBody, wait: waitBody, saved: savedBody, notify: notifyBody, runner: runnerBody, hook: hookBody, hookout: hookoutBody }[event.type](ed, event, redraw, where, first);
  return [
    field('Label (optional)', h('input', { value: event.title || '', placeholder: EVENT_NAMES[event.type], oninput: box => { event.title = box.target.value; }, onchange: redraw })),
    body,
    field('If this event fails', choice([['stop', 'Stop the task'], ['continue', 'Carry on with the next event']], event.onFail, value => { event.onFail = value; }))
  ];
}

function prepareEvent(ed, event) {
  const made = { ...event, inputs: { ...(event.inputs || {}) } };
  if (made.type === 'runner') {
    made.events = (event.events || []).map(child => prepareEvent(ed, child));
    delete made.inputs;
    return made;
  }
  if (made.type !== 'session') return made;
  if (made.workflow === app.state.sessionWorkflow) {
    const platform = PLATFORMS.find(item => item.id === made.platform) || PLATFORMS[0];
    const version = platform.versions[made.version] || platform.versions[0];
    const devices = version.devices || [];
    const picked = devices.find(device => (Array.isArray(device) ? device[1] : device) === made.device) || devices[0];
    const shown = picked ? (Array.isArray(picked) ? picked[0] : picked) : '';
    made.inputs = {
      family: platform.family,
      runner: version.runner,
      label: shown ? `${shown}, ${version.name}` : version.name,
      os: version.os || '',
      device: picked ? (Array.isArray(picked) ? picked[1] : picked) : '',
      api: version.api || '35',
      script_b64: made.scriptText ? encodeScript(made.scriptText) : '',
      script_kind: made.scriptKind || 'sh'
    };
    made.supports = ['mode', 'minutes', 'fps', 'quality', 'shots', 'record'];
  } else {
    const spec = specFor(placeOf(ed, made), made.workflow);
    made.supports = spec && livePacked(spec) ? ['fps', 'quality', 'shots', 'record', 'aemu'] : spec && liveCapable(spec) ? spec.inputs.map(input => input.name).filter(name => ['minutes', 'fps', 'quality', 'shots', 'record'].includes(name)) : (event.supports || []);
    if (spec && liveCapable(spec)) for (const name of LIVE_INPUTS) delete made.inputs[name];
  }
  return made;
}

function checkEvent(event) {
  if (event.type === 'session' && !event.workflow) return 'Choose an action for the session event.';
  if (event.type === 'repo' && event.op === 'merge' && !event.from) return 'Choose the branch to merge from.';
  if (event.type === 'wait' && event.how === 'till' && !/^\d{2}:\d{2}$/.test(event.at || '')) return 'Set the time for the wait event.';
  if (event.type === 'script' && !event.path) return 'Choose or create the script for the script event.';
  if (event.type === 'saved' && !event.saved) return 'Choose the Saved Event.';
  if (event.type === 'notify' && (!event.dest || !event.text)) return 'Choose the notification and type its message.';
  if (event.type === 'hook' && event.listen === 'name' && !event.name) return 'Type the name the webhook event listens for.';
  if (event.type === 'hookout') {
    if (!/^https?:\/\/\S+$/i.test(event.url || '')) return 'Type the address for the send webhook event, starting with https://.';
    if (event.format === 'custom') {
      try { JSON.parse(event.body || ''); } catch (error) { return 'The body of the send webhook event is not valid JSON.'; }
    } else if (!event.message) return 'Type the message for the send webhook event.';
  }
  if (event.type === 'runner') {
    if (!event.runner || !sched.runners.some(item => item.id === event.runner)) return 'Choose the runner for the runner node.';
    if (!(event.events || []).length) return 'Add at least one event under the runner node.';
    for (const child of event.events) {
      const problem = checkEvent(child);
      if (problem) return problem;
    }
  }
  return '';
}

function nodeMenu(ed, click, index, list) {
  const events = list;
  const event = events[index];
  popMenu(click, [
    ['Duplicate', () => { events.splice(index + 1, 0, { ...JSON.parse(JSON.stringify(event)), id: newId() }); renderEditor(ed); }],
    ['Move up', () => { events.splice(index - 1, 0, events.splice(index, 1)[0]); renderEditor(ed); }, index === 0],
    ['Move down', () => { events.splice(index + 1, 0, events.splice(index, 1)[0]); renderEditor(ed); }, index === events.length - 1],
    ['Save as Saved Event', async () => {
      if (event.type === 'saved' || event.type === 'runner') return void toast('That kind of node cannot be a Saved Event.', true);
      const problem = checkEvent(event);
      if (problem) return void toast(problem, true);
      const name = await ask('Name for this Saved Event:', 'Save', { input: event.title || eventSummary(ed, event) });
      if (!name) return;
      await api('savedSave', { saved: { name, event: prepareEvent(ed, event) } });
      sched.saved = await api('savedList');
      toast('Saved. Add it to any task with a Saved Event node.');
      renderEditor(ed);
    }, event.type === 'saved' || event.type === 'runner'],
    null,
    ['Delete', async () => {
      if (!(await ask(`Delete the event "${eventSummary(ed, event) || EVENT_NAMES[event.type]}"?`, 'Delete'))) return;
      events.splice(index, 1);
      renderEditor(ed);
    }]
  ]);
}

function firstOn(task) {
  return (task.events || []).find(event => !event.off);
}

function renderNode(ed, event, index, list, where) {
  const redraw = () => renderEditor(ed);
  const node = h('li', { class: `node${event.collapsed ? ' closed' : ''}${event.type === 'runner' ? ' runner' : ''}${event.off ? ' off' : ''}` });
  const head = h('div', { class: 'node-head', draggable: 'true', title: 'Drag to reorder' },
    h('span', { class: 'grip', 'aria-hidden': 'true' }, '⋮⋮'),
    h('span', { class: 'node-type' }, `${index + 1}. ${EVENT_NAMES[event.type]}`),
    h('span', { class: 'node-sum muted' }, eventSummary(ed, event)),
    event.type === 'script' ? h('span', { class: 'badge warn' }, where ? 'Runner' : 'This PC') : null,
    event.type === 'runner' ? h('span', { class: 'badge' }, 'Runner') : null,
    event.off ? h('span', { class: 'badge off' }, 'Off') : null,
    h('label', { class: 'node-on', title: event.off ? 'Switched off: the task skips this event. Tick to switch it on.' : 'Switched on. Untick to have the task skip this event without removing it.' }, h('input', { type: 'checkbox', checked: !event.off, 'aria-label': 'Run this event', onchange: box => { if (box.target.checked) delete event.off; else event.off = true; redraw(); } })),
    h('button', { class: 'more', 'aria-label': 'Event options', onclick: click => nodeMenu(ed, click, index, list) }, '...'),
    h('button', { class: `fold${event.collapsed ? ' closed' : ''}`, title: event.collapsed ? 'Show this event\'s settings again.' : 'Minimise this event to its top line.', 'aria-label': event.collapsed ? 'Expand' : 'Minimise', 'aria-expanded': String(!event.collapsed), onclick: () => { event.collapsed = !event.collapsed; redraw(); } }, event.collapsed ? '▾' : '▴')
  );
  head.addEventListener('dragstart', drag => { drag.stopPropagation(); ed.dragging = index; ed.dragList = list; drag.dataTransfer.effectAllowed = 'move'; drag.dataTransfer.setData('text/plain', String(index)); });
  node.addEventListener('dragover', over => { if (ed.dragging === undefined || ed.dragList !== list) return; over.preventDefault(); over.stopPropagation(); node.classList.add('target'); });
  node.addEventListener('dragleave', () => node.classList.remove('target'));
  node.addEventListener('drop', dropped => {
    if (ed.dragList !== list) return;
    dropped.preventDefault();
    dropped.stopPropagation();
    node.classList.remove('target');
    const from = ed.dragging;
    ed.dragging = undefined;
    if (from === undefined || from === index) return;
    list.splice(index, 0, list.splice(from, 1)[0]);
    redraw();
  });
  head.addEventListener('dragend', () => { ed.dragging = undefined; });
  node.append(head);
  const whole = !!ed.task && ed.task.events.length === 1 && ed.task.events[0].type === 'runner' && ed.task.events[0].events === list;
  const first = !event.off && list.findIndex(each => !each.off) === index && !!ed.task && (list === ed.task.events || whole);
  if (!event.collapsed) node.append(h('div', { class: 'node-body' }, eventBody(ed, event, redraw, where, first)));
  return node;
}

function addMenu(ed, click, list, nested) {
  const target = list || ed.task.events;
  const kinds = Object.keys(EVENT_NAMES).filter(type => type !== 'runner' || (!nested && sched.runners.length));
  popMenu(click, kinds.map(type => [EVENT_NAMES[type], () => { target.push(newEvent(type)); renderEditor(ed); }]));
}

async function saveTask(ed) {
  const task = ed.task;
  if (!task.name.trim()) throw new Error('Give the task a name.');
  if (!task.events.length) throw new Error('Add at least one event.');
  for (const event of task.events) {
    const problem = checkEvent(event);
    if (problem) throw new Error(problem);
  }
  if (task.timed !== false && !parseWhen(task.when)) throw new Error('Pick the date and time.');
  const blocks = task.events.filter(event => event.type === 'runner');
  if (task.events.length > 1 && blocks.some(block => (block.events || []).some(child => child.type === 'hook'))) throw new Error('A Webhook event inside a runner block only works when that block is the whole task. Move it out of the block, or make the block the only event.');
  if (task.repeat.on && task.repeat.kind === 'days' && !task.repeat.days.length) throw new Error('Tick at least one day of the week.');
  const sessions = task.events.filter(event => event.type === 'session' && event.workflow === app.state.sessionWorkflow);
  for (const repo of [...new Set(sessions.map(event => placeOf(ed, event).repo))]) {
    await loadPlace(repo);
    const info = sched.repos.get(repo);
    if (!info || info.failed || info.sessionInstalled) continue;
    const verb = info.sessionOutdated ? 'update' : 'add';
    if (!(await ask(`This task uses the AEMU session. AEMU will ${verb} .github/workflows/${app.state.sessionWorkflow} on ${info.defaultBranch} of ${repo} now, and keep it up to date when the task runs.`, 'Continue'))) return;
    await api('install', { repo });
    info.sessionInstalled = true;
  }
  const ready = task.events.map(event => prepareEvent(ed, event));
  const whole = ready.length === 1 && ready[0].type === 'runner';
  if (whole) {
    const target = ready[0].runner;
    const moved = ed.runnerId !== target;
    await api('runnerSend', { id: target, task: { ...task, id: moved ? '' : task.id, name: task.name.trim(), events: ready[0].events } });
    if (moved && task.id) {
      if (ed.runnerId) await api('runnerCall', { id: ed.runnerId, op: 'taskDelete', body: { id: task.id } }).catch(() => {});
      else await api('taskDelete', { id: task.id }).catch(() => {});
    }
  } else {
    await api('taskSave', { task: { ...task, id: ed.runnerId ? '' : task.id, name: task.name.trim(), events: ready } });
    if (ed.runnerId && task.id) await api('runnerCall', { id: ed.runnerId, op: 'taskDelete', body: { id: task.id } }).catch(() => {});
  }
  taskChanged();
  closeEditor(ed);
  if (!windowMode && app.tab === 'schedule') await scheduleLoad();
  if (!windowMode) toast('Scheduled Task saved.');
}

function renderTaskEditor(ed) {
  const task = ed.task;
  const redraw = () => renderEditor(ed);
  const days = h('div', { class: 'weekdays', hidden: !(task.repeat.on && task.repeat.kind === 'days') }, SHORT_DAYS.map((name, day) =>
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: task.repeat.days.includes(day), onchange: box => {
      task.repeat.days = box.target.checked ? [...new Set([...task.repeat.days, day])].sort() : task.repeat.days.filter(each => each !== day);
      redraw();
    } }), name)
  ));
  return [
    h('div', { class: 'spread' },
      h('h2', null, task.id ? 'Scheduled Task' : ed.imported ? 'Imported Scheduled Task' : 'New Scheduled Task'),
      h('button', { onclick: () => closeEditor(ed) }, 'Close')
    ),
    field('Name', h('input', { value: task.name, placeholder: 'Nightly build', oninput: box => { task.name = box.target.value; } })),
    h('p', { class: 'muted' }, `Repository: ${task.repo}${task.branch ? ` · branch ${task.branch}` : ''}`),
    ed.imported ? h('div', { class: 'note import-notes' },
      h('strong', null, 'This task came from a file. Nothing is added until you press Save.'),
      (ed.notes || []).length ? h('ul', null, ed.notes.map(line => h('li', null, line))) : null
    ) : null,
    task.id ? h('p', { class: 'muted' }, 'Task ID for webhook calls: ', h('code', null, task.id), ' ', h('button', { class: 'quiet', onclick: () => copyText(task.id, 'Task ID') }, 'Copy')) : null,
    h('h3', null, 'Scheduled Events'),
    task.events.length ? null : h('p', { class: 'muted' }, 'No events yet. Click + to add the first one. They run in order, top to bottom.'),
    h('ul', { class: 'nodes' }, task.events.map((event, index) => renderNode(ed, event, index, task.events, ''))),
    h('div', { class: 'add-node' }, h('button', { class: 'plus', 'aria-label': 'Add an event', title: 'Add an event', onclick: click => addMenu(ed, click) }, '+')),
    h('fieldset', { class: 'when' },
      h('legend', null, 'When it runs'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: task.timed !== false, onchange: box => { task.timed = box.target.checked; redraw(); } }), 'At a date and time'),
      task.timed === false ? null : field('Date and time', h('input', { type: 'datetime-local', value: task.when, oninput: box => { task.when = box.target.value; } })),
      task.timed === false ? null : h('div', { class: 'repeat-row' },
        h('label', { class: 'check round' }, h('input', { type: 'checkbox', checked: task.repeat.on, onchange: box => { task.repeat.on = box.target.checked; if (!task.repeat.kind) task.repeat.kind = 'daily'; redraw(); } }), 'Repeat'),
        task.repeat.on ? choice(REPEATS, task.repeat.kind || 'daily', value => { task.repeat.kind = value; redraw(); }, { 'aria-label': 'How it repeats' }) : null
      ),
      task.timed === false ? null : days,
      task.timed !== false && task.repeat.on ? h('p', { class: 'muted' }, repeatText(task)) : null,
      h('label', { class: 'check', title: 'AEMU looks at GitHub about once a minute, so the task starts within a minute or so of it happening. It needs AEMU, or the runner holding the task, to be running.' },
        h('input', { type: 'checkbox', checked: task.watch.on, onchange: box => { task.watch.on = box.target.checked; redraw(); } }), 'When something happens on GitHub'),
      task.watch.on ? h('div', { class: 'pair' },
        field('What', choice(WATCHES, task.watch.what, value => { task.watch.what = value; redraw(); })),
        task.watch.what === 'run_done'
          ? field('Which action file (optional)', h('input', { value: task.watch.workflow || '', placeholder: 'any action', spellcheck: 'false', oninput: box => { task.watch.workflow = box.target.value.trim(); } }), 'Such as release-windows.yml. Leave empty for any action in the repository.')
          : task.watch.what === 'push' ? field('Branch (optional)', h('input', { value: task.watch.branch || '', placeholder: task.branch || 'the default branch', spellcheck: 'false', oninput: box => { task.watch.branch = box.target.value.trim(); } })) : h('span', null)) : null,
      task.watch.on && task.watch.what === 'run_done' ? field('With this result', choice([['any', 'Any result'], ['success', 'It succeeded'], ['failure', 'It failed']], task.watch.result || 'any', value => { task.watch.result = value; })) : null,
      task.watch.on && task.watch.what === 'run_done' ? h('p', { class: 'note' }, 'If this task itself starts an action in this repository, name a different action file here, or the task will start itself again each time it finishes.') : null,
      task.watch.on ? h('p', { class: 'muted' }, `Watches ${task.repo}. Only things that happen after you save the task count.`) : null,
      firstOn(task) && firstOn(task).type === 'hook' ? h('p', { class: 'muted' }, 'This task also starts when a webhook call matches its first event.') : null,
      task.timed === false && !task.watch.on && !(firstOn(task) && firstOn(task).type === 'hook') ? h('p', { class: 'muted' }, 'With nothing ticked, the task only runs when you start it by hand or a webhook call runs it by name or ID.') : null
    ),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: task.enabled, onchange: box => { task.enabled = box.target.checked; } }), 'This task is turned on'),
    h('div', { class: 'row end' },
      h('button', { onclick: () => closeEditor(ed) }, 'Cancel'),
      h('button', { class: 'primary', onclick: click => guard(click.target, () => saveTask(ed)) }, 'Save task')
    )
  ];
}

function savedMenu(ed, click) {
  const saved = ed.saved;
  popMenu(click, [
    ['Copy', async () => {
      const made = await api('savedSave', { saved: { name: `${saved.name} (copy)`, event: prepareEvent(ed, saved.event) }, copy: true });
      sched.saved = await api('savedList');
      taskChanged();
      toast(`Copied as "${made.name}".`);
    }],
    ['Back up to a file', async () => {
      const result = await api('savedExport', { id: saved.id });
      if (result.text) {
        const link = h('a', { href: URL.createObjectURL(new Blob([result.text], { type: 'application/json' })), download: `${saved.name}.aemu-event.json` });
        link.click();
      } else if (result.file) {
        toast(`Backed up to ${result.file}.`);
      }
    }, !saved.id],
    null,
    ['Delete', async () => {
      if (!(await ask(`Delete the Saved Event "${saved.name}"? Tasks that use it will fail at that event until you change them.`, 'Delete'))) return;
      await api('savedDelete', { id: saved.id });
      sched.saved = await api('savedList');
      taskChanged();
      closeEditor(ed);
    }, !saved.id]
  ]);
}

function renderSavedEditor(ed) {
  const saved = ed.saved;
  const redraw = () => renderEditor(ed);
  return [
    h('div', { class: 'spread' },
      h('h2', null, `Saved Event: ${EVENT_NAMES[saved.event.type]}`),
      h('span', { class: 'row' },
        h('button', { class: 'more', 'aria-label': 'Saved Event options', onclick: click => savedMenu(ed, click) }, '...'),
        h('button', { onclick: () => closeEditor(ed) }, 'Close')
      )
    ),
    field('Name', h('input', { value: saved.name, oninput: box => { saved.name = box.target.value; } })),
    ed.repo ? h('p', { class: 'muted' }, `Shown for ${ed.repo}. A Saved Event runs in whichever repository its task belongs to, unless you pick a repository in it.`) : null,
    h('div', { class: 'node-body' }, eventBody(ed, saved.event, redraw)),
    h('div', { class: 'row end' },
      h('button', { onclick: () => closeEditor(ed) }, 'Cancel'),
      h('button', { class: 'primary', onclick: click => guard(click.target, async () => {
        if (!saved.name.trim()) throw new Error('Give the Saved Event a name.');
        const problem = checkEvent(saved.event);
        if (problem) throw new Error(problem);
        await api('savedSave', { saved: { id: saved.id, name: saved.name.trim(), event: prepareEvent(ed, saved.event) } });
        sched.saved = await api('savedList');
        taskChanged();
        closeEditor(ed);
        for (const open of sched.editors) renderEditor(open);
      }) }, 'Save')
    )
  ];
}

function renderEditor(ed) {
  const keep = ed.panel.scrollTop;
  fill(ed.panel, ed.kind === 'task' ? renderTaskEditor(ed) : renderSavedEditor(ed));
  ed.panel.scrollTop = keep;
}

function closeEditor(ed) {
  sched.editors = sched.editors.filter(open => open !== ed);
  if (ed.isWindow) {
    const current = window.__TAURI__ && window.__TAURI__.window && window.__TAURI__.window.getCurrentWindow();
    if (current) return void current.close();
  }
  ed.root.remove();
}

async function startEditor(kind, id, repo, branch, isWindow, runnerId, draft) {
  const panel = h('div', { class: 'panel editor', role: 'dialog', 'aria-label': kind === 'task' ? 'Scheduled Task' : 'Saved Event' }, h('p', { class: 'muted' }, 'Loading'));
  const root = h('div', { class: isWindow ? 'window-page' : 'modal' }, panel);
  document.body.append(root);
  const ed = { kind, repo, branch, root, panel, isWindow, info: null, task: null, saved: null, runnerId: runnerId || '' };
  sched.editors.push(ed);
  try {
    const [saved, notify, runners] = await Promise.all([api('savedList'), api('notifyList'), api('runnerList')]);
    sched.saved = saved;
    sched.notify = notify;
    sched.runners = runners;
    if (kind === 'task') {
      if (id) {
        const list = ed.runnerId ? await api('runnerCall', { id: ed.runnerId, op: 'taskList' }) : await api('taskList');
        const found = list.tasks.find(task => task.id === id);
        if (!found) throw new Error('That Scheduled Task was removed.');
        ed.task = JSON.parse(JSON.stringify(found));
        if (ed.runnerId) ed.task.events = [{ id: newId(), type: 'runner', runner: ed.runnerId, onFail: 'stop', collapsed: false, title: '', events: ed.task.events }];
        ed.repo = found.repo;
        ed.branch = found.branch;
      } else if (draft) {
        ed.task = JSON.parse(JSON.stringify(draft.task));
        ed.notes = [...(draft.notes || [])];
        ed.imported = true;
        const set = parseWhen(ed.task.when);
        if (ed.task.timed !== false && (!set || (!(ed.task.repeat && ed.task.repeat.on) && set.getTime() < Date.now()))) {
          const soon = new Date(Date.now() + 3600000);
          soon.setMinutes(0, 0, 0);
          ed.task.when = whenValue(soon);
          ed.notes.push('The date and time in the file had passed or was missing, so it is set to the next hour. Pick the one you want under "When it runs".');
        }
      } else {
        const soon = new Date(Date.now() + 3600000);
        soon.setMinutes(0, 0, 0);
        ed.task = { id: '', name: '', repo, branch, when: whenValue(soon), repeat: { on: false, kind: 'daily', days: [] }, enabled: true, events: [] };
      }
      ed.task.repeat = { on: !!ed.task.repeat.on, kind: ed.task.repeat.kind || 'daily', days: ed.task.repeat.days || [] };
      ed.task.watch = { on: false, what: 'push', branch: '', workflow: '', result: 'any', ...(ed.task.watch || {}) };
      if (ed.task.timed === false && !parseWhen(ed.task.when)) {
        const later = new Date(Date.now() + 3600000);
        later.setMinutes(0, 0, 0);
        ed.task.when = whenValue(later);
      }
      sched.hookKeys = await api('hookKeyList').then(found => found.keys).catch(() => []);
      if (id && localStorage.getItem('aemu-task-schedule') === id) {
        localStorage.removeItem('aemu-task-schedule');
        ed.task.timed = true;
        ed.toWhen = true;
      }
    } else {
      const found = saved.find(item => item.id === id);
      if (!found) throw new Error('That Saved Event was removed.');
      ed.saved = JSON.parse(JSON.stringify(found));
      ed.saved.event.collapsed = false;
    }
    if (ed.repo) {
      if (!sched.repos.has(ed.repo)) sched.repos.set(ed.repo, await api('repo', { repo: ed.repo }));
      ed.info = sched.repos.get(ed.repo);
      if (!ed.branch) ed.branch = ed.info.defaultBranch;
      if (ed.task && !ed.task.branch) ed.task.branch = ed.branch;
    }
    renderEditor(ed);
    if (ed.toWhen) {
      const when = panel.querySelector('fieldset.when');
      if (when) requestAnimationFrame(() => { when.scrollIntoView({ block: 'center' }); when.classList.add('flash'); const first = when.querySelector('input[type="datetime-local"]'); if (first) first.focus({ preventScroll: true }); });
    }
  } catch (error) {
    fill(panel, h('p', { class: 'error' }, error.message), h('div', { class: 'row end' }, h('button', { onclick: () => closeEditor(ed) }, 'Close')));
  }
}

function openTask(id, asWindow, runnerId) {
  if (!id && !app.repo) return void toast('Pick a repository at the top first. A Scheduled Task belongs to one repository.', true);
  const branch = $('branch').value || '';
  const runner = runnerId || '';
  if (asWindow && tauri && !windowMode) {
    return void window.__TAURI__.core.invoke('open_window', { kind: 'task', id, repo: app.repo || '', branch, runner }).catch(() => startEditor('task', id, app.repo || '', branch, false, runner));
  }
  startEditor('task', id, app.repo || '', branch, false, runner);
}

function openSaved(id) {
  const context = sched.editors[sched.editors.length - 1];
  const repo = (context && context.repo) || app.repo || '';
  const branch = (context && context.branch) || '';
  if (tauri) {
    return void window.__TAURI__.core.invoke('open_window', { kind: 'saved', id, repo, branch, runner: '' }).catch(() => startEditor('saved', id, repo, branch, false));
  }
  startEditor('saved', id, repo, branch, false);
}

window.addEventListener('aemu-notify-changed', () => {
  api('notifyList').then(list => { sched.notify = list; for (const ed of sched.editors) renderEditor(ed); }).catch(() => {});
});

if (window.__TAURI__ && window.__TAURI__.event) {
  window.__TAURI__.event.listen('aemu-changed', () => {
    api('savedList').then(list => { sched.saved = list; for (const ed of sched.editors) if (ed.kind === 'task') renderEditor(ed); }).catch(() => {});
  });
}

if (windowMode && windowMode !== 'monitor' && windowMode !== 'builder') {
  document.body.classList.add('window-mode');
  const query = new URLSearchParams(location.search);
  (async () => {
    for (let attempt = 0; attempt < 40; attempt++) {
      if (app.state) break;
      await sleep(250);
    }
    if (!app.state || !app.state.signedIn) {
      document.body.append(h('div', { class: 'window-page' }, h('div', { class: 'panel' }, h('p', { class: 'error' }, 'Sign in to GitHub in the main AEMU window first.'))));
      return;
    }
    startEditor(windowMode === 'saved' ? 'saved' : 'task', query.get('id') || '', query.get('repo') || '', query.get('branch') || '', true, query.get('runner') || '');
  })();
}
