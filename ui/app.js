const key = document.querySelector('meta[name="aemu-key"]').content;
const tauri = window.__TAURI__ && window.__TAURI__.core;
const $ = id => document.getElementById(id);
const NEW_TEMPLATE = '@template';
const NEW_CODE = '@code';
const STARTER = `name: My action

on:
  workflow_dispatch:

jobs:
  run:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: echo hello
`;

const NEW_PHONES = ['iPhone 17 Pro Max', 'iPhone 17 Pro', 'iPhone 17', 'iPhone Air', 'iPhone 17e'];
const OLD_PHONES = ['iPhone 16 Pro Max', 'iPhone 16 Pro', 'iPhone 16 Plus', 'iPhone 16', 'iPhone 16e', 'iPhone SE (3rd generation)'];
const NEW_PADS = ['iPad Pro 13-inch (M5)', 'iPad Pro 11-inch (M5)', 'iPad Air 13-inch (M4)', 'iPad Air 11-inch (M4)', 'iPad mini (A17 Pro)', 'iPad (A16)'];
const OLD_PADS = ['iPad Pro 13-inch (M4)', 'iPad Pro 11-inch (M4)', 'iPad Air 13-inch (M3)', 'iPad Air 11-inch (M3)', 'iPad mini (A17 Pro)', 'iPad (A16)', 'iPad (10th generation)'];
const TVS = ['Apple TV 4K (3rd generation)', 'Apple TV'];
const NEW_WATCHES = ['Apple Watch Ultra 3 (49mm)', 'Apple Watch Series 11 (46mm)', 'Apple Watch Series 11 (42mm)', 'Apple Watch SE 3 (44mm)', 'Apple Watch SE 3 (40mm)'];
const OLD_WATCHES = ['Apple Watch Ultra 2 (49mm)', 'Apple Watch Series 10 (46mm)', 'Apple Watch Series 10 (42mm)', 'Apple Watch SE (44mm) (2nd generation)', 'Apple Watch SE (40mm) (2nd generation)'];
const PIXELS = [['Pixel 9 Pro', 'pixel_9_pro'], ['Pixel 9', 'pixel_9'], ['Pixel 8', 'pixel_8'], ['Pixel 7', 'pixel_7'], ['Pixel Fold', 'pixel_fold'], ['Pixel Tablet', 'pixel_tablet']];

function sims(system, newer, older, oldVersions, newDevices, oldDevices) {
  return [
    ...newer.map(number => ({ name: `${system} ${number}`, runner: 'macos-26', os: `${system} ${number}`, devices: newDevices })),
    ...oldVersions.map(number => ({ name: `${system} ${number}`, runner: 'macos-15', os: `${system} ${number}`, devices: oldDevices }))
  ];
}

const PLATFORMS = [
  { id: 'ios', name: 'iOS (iPhone)', family: 'apple', versions: sims('iOS', ['26.5', '26.4', '26.2'], null, ['18.6', '18.5'], NEW_PHONES, OLD_PHONES) },
  { id: 'ipados', name: 'iPadOS (iPad)', family: 'apple', versions: sims('iOS', ['26.5', '26.4', '26.2'], null, ['18.6', '18.5'], NEW_PADS, OLD_PADS).map(version => ({ ...version, name: version.name.replace('iOS', 'iPadOS') })) },
  { id: 'android', name: 'Android', family: 'android', versions: [['16', '36'], ['15', '35'], ['14', '34'], ['13', '33'], ['12', '31'], ['11', '30']].map(([number, level]) => ({ name: `Android ${number} (API ${level})`, runner: 'ubuntu-latest', api: level, devices: PIXELS })) },
  { id: 'windows', name: 'Windows', family: 'desktop', versions: [
    { name: 'Windows Server 2025', runner: 'windows-2025' },
    { name: 'Windows Server 2022', runner: 'windows-2022' },
    { name: 'Windows 11 (Arm)', runner: 'windows-11-arm' }
  ] },
  { id: 'macos', name: 'macOS', family: 'desktop', versions: [
    { name: 'macOS 26 (Apple silicon)', runner: 'macos-26' },
    { name: 'macOS 26 (Intel)', runner: 'macos-26-intel' },
    { name: 'macOS 15 (Apple silicon)', runner: 'macos-15' },
    { name: 'macOS 15 (Intel)', runner: 'macos-15-intel' }
  ] },
  { id: 'linux', name: 'Linux (Ubuntu)', family: 'desktop', versions: [
    { name: 'Ubuntu 26.04', runner: 'ubuntu-26.04' },
    { name: 'Ubuntu 24.04', runner: 'ubuntu-24.04' },
    { name: 'Ubuntu 22.04', runner: 'ubuntu-22.04' },
    { name: 'Ubuntu 26.04 (Arm)', runner: 'ubuntu-26.04-arm' },
    { name: 'Ubuntu 24.04 (Arm)', runner: 'ubuntu-24.04-arm' },
    { name: 'Ubuntu 22.04 (Arm)', runner: 'ubuntu-22.04-arm' }
  ] },
  { id: 'tvos', name: 'tvOS (Apple TV)', family: 'apple', versions: sims('tvOS', ['26.5', '26.4', '26.2'], null, ['18.5'], TVS, TVS) },
  { id: 'watchos', name: 'watchOS (Apple Watch)', family: 'apple', versions: sims('watchOS', ['26.5', '26.4', '26.2'], null, ['11.5'], NEW_WATCHES, OLD_WATCHES) },
  { id: 'visionos', name: 'visionOS (Vision Pro)', family: 'apple', versions: sims('visionOS', ['26.5', '26.4', '26.2'], null, ['2.5'], ['Apple Vision Pro'], ['Apple Vision Pro']) }
];

const app = {
  state: null,
  repos: null,
  appMode: false,
  repo: null,
  info: null,
  script: null,
  runs: [],
  open: new Set(),
  details: new Map(),
  saved: new Map(),
  specs: new Map(),
  select: null,
  watchUntil: 0,
  loginTimer: null,
  toastTimer: null
};

async function api(name, body) {
  if (tauri) {
    try {
      return await tauri.invoke('api', { name, body: body || {} });
    } catch (error) {
      if (error && error.status === 401) refreshState().catch(() => {});
      throw new Error((error && error.message) || String(error));
    }
  }
  const res = await fetch('/api/' + name, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-AEMU-Key': key },
    body: JSON.stringify(body || {})
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) refreshState().catch(() => {});
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

function openExternal(url) {
  if (tauri) return api('open', { url }).catch(error => toast(error.message, true));
  window.open(url, '_blank', 'noopener');
}

function h(tag, props, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (name === 'class') node.className = value;
    else if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (name === 'disabled' || name === 'selected' || name === 'hidden' || name === 'checked') node[name] = !!value;
    else node.setAttribute(name, value);
  }
  for (const child of children.flat(Infinity)) {
    if (child === undefined || child === null || child === false) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

function fill(node, ...children) {
  node.replaceChildren(...children.flat(Infinity).filter(child => child !== undefined && child !== null && child !== false));
}

function toast(message, bad) {
  const box = $('toast');
  box.textContent = message;
  box.className = bad ? 'bad' : '';
  box.hidden = false;
  clearTimeout(app.toastTimer);
  app.toastTimer = setTimeout(() => (box.hidden = true), bad ? 8000 : 4000);
}

function ask(message, yes) {
  const dialog = $('ask');
  $('ask-text').textContent = message;
  $('ask-yes').textContent = yes || 'Continue';
  return new Promise(resolve => {
    const done = answer => {
      $('ask-yes').onclick = null;
      $('ask-no').onclick = null;
      dialog.oncancel = null;
      dialog.close();
      resolve(answer);
    };
    $('ask-yes').onclick = () => done(true);
    $('ask-no').onclick = () => done(false);
    dialog.oncancel = event => {
      event.preventDefault();
      done(false);
    };
    dialog.showModal();
  });
}

async function guard(button, work) {
  if (button) button.disabled = true;
  try {
    await work();
  } catch (error) {
    toast(error.message, true);
  } finally {
    if (button) button.disabled = false;
  }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function ago(iso) {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return `${Math.floor(seconds / 86400)} d ago`;
}

function size(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function statusWord(item) {
  if (item.status !== 'completed') return { queued: 'Queued', in_progress: 'Running', waiting: 'Waiting', pending: 'Pending', requested: 'Requested' }[item.status] || item.status;
  return { success: 'Succeeded', failure: 'Failed', cancelled: 'Cancelled', skipped: 'Skipped', timed_out: 'Timed out', startup_failure: 'Failed to start' }[item.conclusion] || item.conclusion || 'Done';
}

function dot(item) {
  return h('span', { class: 'dot ' + (item.status === 'completed' ? item.conclusion || '' : 'active'), title: statusWord(item) });
}

async function refreshState() {
  app.state = await api('state');
  renderAccount();
  $('signin').hidden = app.state.signedIn;
  $('work').hidden = !app.state.signedIn;
  clearTimeout(app.loginTimer);
  if (!app.state.signedIn) {
    app.repos = null;
    app.repo = null;
    renderSignin();
    const waiting = app.state.login && !app.state.login.error;
    if (waiting || app.state.pending) {
      app.loginTimer = setTimeout(async () => {
        if (waiting) await api('devicePoll').catch(() => {});
        refreshState().catch(() => {});
      }, 2000);
    }
  } else if (!app.repos) {
    await loadRepos();
  }
}

function renderAccount() {
  const box = $('account');
  fill(box);
  const user = app.state.user;
  if (!user) return;
  box.append(
    h('img', { src: user.avatar, alt: '' }),
    h('span', null, user.name || user.login),
    h('button', { onclick: event => guard(event.target, async () => { await api('logout'); await refreshState(); }) }, 'Sign out')
  );
}

function renderSignin() {
  const login = app.state.login;
  const waiting = login && !login.error;
  $('signin-code').hidden = !waiting;
  $('signin-form').hidden = !!waiting;
  if (waiting) {
    $('user-code').textContent = login.userCode;
    $('verify-link').href = login.verifyUrl;
  }
  const error = $('signin-error');
  error.hidden = !(login && login.error);
  error.textContent = login && login.error ? login.error : '';
  const ready = app.state.appReady;
  $('login-app').disabled = !ready;
  $('app-note').textContent = ready
    ? `Connected through your GitHub App ${app.state.appName}.`
    : 'Run the first-time setup below once. After that, use the button here each time.';
  $('pending-note').hidden = !app.state.pending;
  if (app.state.pending) $('setup-block').open = true;
}

async function copyCode() {
  const code = app.state && app.state.login ? app.state.login.userCode : '';
  if (!code) return false;
  try {
    await navigator.clipboard.writeText(code);
    return true;
  } catch (error) {
    return false;
  }
}

async function loadRepos() {
  const error = $('repo-error');
  error.hidden = true;
  fill($('owner-filter'), h('option', { value: '' }, 'Loading'));
  fill($('repo-select'), h('option', { value: '' }, 'Loading'));
  $('repo-select').disabled = true;
  let result;
  try {
    result = await api('repos');
  } catch (failure) {
    fill($('owner-filter'), h('option', { value: '' }, 'Could not load'));
    fill($('repo-select'), h('option', { value: '' }, 'Could not load'));
    error.textContent = `GitHub did not return your repositories: ${failure.message}`;
    error.hidden = false;
    return;
  }
  app.repos = result.repos;
  app.appMode = result.appMode;
  const manage = $('manage-repos');
  manage.hidden = !result.manageUrl;
  if (result.manageUrl) manage.href = result.manageUrl;
  const me = app.state.user.login;
  const known = result.orgs || [];
  const orgs = [...new Set([...known.map(org => org.login), ...app.repos.map(repo => repo.owner)])].filter(owner => owner !== me).sort((a, b) => a.localeCompare(b));
  fill($('owner-filter'), h('option', { value: me }, 'None (my account)'), orgs.map(owner => h('option', { value: owner }, owner)));
  const connected = new Set((result.connected || []).map(name => String(name).toLowerCase()));
  const missing = known.filter(org => !connected.has(String(org.login).toLowerCase()));
  $('add-org').hidden = !(result.appMode && result.manageUrl);
  fill($('org-add'),
    missing.map(org => h('option', { value: `${result.manageUrl}/permissions?target_id=${org.id}` }, org.login)),
    h('option', { value: result.pickUrl || result.manageUrl || '' }, missing.length ? 'Another account (choose on GitHub)' : 'Choose the account on GitHub')
  );
  renderRepos();
}

function renderRepos() {
  const owner = $('owner-filter').value;
  const list = (app.repos || []).filter(repo => repo.owner === owner).sort((a, b) => a.name.localeCompare(b.name));
  const empty = app.appMode ? 'Not connected yet: use the link below' : 'No repositories here';
  fill($('repo-select'),
    h('option', { value: '' }, list.length ? 'Choose a repository' : empty),
    list.map(repo => h('option', { value: repo.full, selected: repo.full === app.repo }, `${repo.name}${repo.private ? '  (private)' : ''}`))
  );
  $('repo-select').disabled = !list.length;
}

function clearRepo() {
  app.repo = null;
  app.info = null;
  app.runs = [];
  app.open.clear();
  app.details.clear();
  renderSession();
  renderRuns();
}

async function selectRepo(full) {
  app.repo = full;
  app.info = null;
  app.runs = [];
  app.open.clear();
  app.details.clear();
  renderSession();
  renderRuns();
  try {
    const info = await api('repo', { repo: full });
    if (app.repo !== full) return;
    app.info = info;
    renderSession();
    await loadRuns();
  } catch (error) {
    toast(error.message, true);
  }
}

async function reloadRepo() {
  const full = app.repo;
  const info = await api('repo', { repo: full });
  if (app.repo !== full) return;
  app.info = info;
  renderSession();
}

function renderSession() {
  $('session-body').hidden = !app.repo;
  if (!app.repo) {
    $('platform-block').hidden = false;
    return;
  }
  const info = app.info;
  fill($('repo-title'),
    app.repo,
    info ? h('span', { class: 'tag' + (info.private ? '' : ' public') }, info.private ? 'Private: uses your Actions minutes' : 'Public: free minutes') : h('span', { class: 'muted' }, 'Loading')
  );
  const session = app.state.sessionWorkflow;
  const wanted = app.select || $('workflow').value || session;
  app.select = null;
  const others = info ? info.workflows.filter(workflow => workflow.file !== session).sort((a, b) => a.name.localeCompare(b.name)) : [];
  fill($('workflow'),
    h('option', { value: session, selected: wanted === session }, 'AEMU session (pick a platform below)'),
    others.length
      ? h('optgroup', { label: 'Already in this repository' }, others.map(workflow => h('option', { value: workflow.file, selected: wanted === workflow.file }, `${workflow.name} (${workflow.file})`)))
      : null,
    h('optgroup', { label: 'New' },
      h('option', { value: NEW_TEMPLATE, selected: wanted === NEW_TEMPLATE }, 'New action from a template'),
      h('option', { value: NEW_CODE, selected: wanted === NEW_CODE }, 'New action from code')
    )
  );
  fill($('branch'), (info ? info.branches : []).map(branch => h('option', { value: branch, selected: branch === info.defaultBranch }, branch)));
  renderInputs();
}

function pickedPlatform() {
  return PLATFORMS.find(platform => platform.id === $('platform').value) || PLATFORMS[0];
}

function pickedVersion() {
  const platform = pickedPlatform();
  return platform.versions[$('version').selectedIndex] || platform.versions[0];
}

function renderPlatforms() {
  fill($('platform'), PLATFORMS.map(platform => h('option', { value: platform.id }, platform.name)));
  const runners = [['ubuntu-latest', 'Linux, newest (ubuntu-latest)'], ['windows-latest', 'Windows, newest (windows-latest)'], ['macos-latest', 'macOS, newest (macos-latest)']];
  for (const platform of PLATFORMS.filter(platform => platform.family === 'desktop')) {
    for (const version of platform.versions) runners.push([version.runner, `${version.name} (${version.runner})`]);
  }
  fill($('template-runner'), runners.map(([value, name]) => h('option', { value }, name)));
  renderVersions();
}

function renderVersions() {
  fill($('version'), pickedPlatform().versions.map(version => h('option', null, version.name)));
  renderDevices();
}

function renderDevices() {
  const platform = pickedPlatform();
  const version = pickedVersion();
  const devices = version.devices || [];
  const before = $('device').value;
  fill($('device'), devices.map(device => {
    const [name, value] = Array.isArray(device) ? device : [device, device];
    return h('option', { value, selected: value === before }, name);
  }));
  $('device-label').hidden = !devices.length;
  const where = { apple: 'A simulator on', android: 'An emulator on', desktop: 'The desktop of' }[platform.family];
  const cost = version.runner.startsWith('macos') ? ' On private repositories macOS minutes count ten-fold.' : version.runner.startsWith('windows') ? ' On private repositories Windows minutes count double.' : '';
  $('machine-note').textContent = `${where} a GitHub ${version.runner} machine.${cost}`;
}

function sessionInputs() {
  const platform = pickedPlatform();
  const version = pickedVersion();
  const device = $('device').value;
  const shown = $('device').selectedOptions[0] ? $('device').selectedOptions[0].textContent : '';
  return {
    family: platform.family,
    runner: version.runner,
    label: shown ? `${shown}, ${version.name}` : version.name,
    os: version.os || '',
    device: version.devices ? device : '',
    api: version.api || '35'
  };
}

function specKey(file) {
  return `${app.repo}|${file}|${$('branch').value}`;
}

async function loadSpec(file) {
  const id = specKey(file);
  if (app.specs.has(id)) return;
  app.specs.set(id, null);
  try {
    app.specs.set(id, await api('workflow', { repo: app.repo, file, ref: $('branch').value }));
  } catch (error) {
    app.specs.set(id, { startable: false, inputs: [], error: error.message });
  }
  if ($('workflow').value === file) renderInputs();
}

function inputField(input) {
  const title = input.description ? `${input.name}: ${input.description}` : input.name;
  let control;
  if (input.type === 'boolean') {
    return h('label', { class: 'check' }, h('input', { type: 'checkbox', 'data-input': input.name, checked: input.default === 'true' }), title);
  }
  if (input.type === 'choice' && input.options.length) {
    control = h('select', { 'data-input': input.name }, input.options.map(option => h('option', { value: option, selected: option === input.default }, option)));
  } else {
    control = h('input', { 'data-input': input.name, type: input.type === 'number' ? 'number' : 'text', value: input.default, spellcheck: 'false' });
  }
  return h('label', null, title + (input.required ? ' (required)' : ''), control);
}

function renderInputs() {
  const info = app.info;
  const choice = $('workflow').value;
  const session = app.state.sessionWorkflow;
  const isSession = choice === session;
  const isNew = choice === NEW_TEMPLATE || choice === NEW_CODE;
  const start = $('start');
  let message = '';

  $('session-inputs').hidden = !isSession;
  $('platform-block').hidden = !isSession;
  $('install-note').hidden = !(isSession && info && !info.sessionInstalled);
  $('new-template').hidden = choice !== NEW_TEMPLATE;
  $('new-code').hidden = choice !== NEW_CODE;
  $('branch-label').hidden = isNew;
  $('workflow-inputs').hidden = isSession || isNew;
  $('minutes').closest('label').hidden = document.querySelector('input[name="mode"]:checked').value !== 'stream';
  $('template-path-label').hidden = !$('template-artifacts').checked;
  if (choice === NEW_CODE && !$('code-text').value) $('code-text').value = STARTER;

  const chip = $('script-chip');
  chip.hidden = !app.script;
  if (app.script) {
    fill(chip, h('span', null, `Script: ${app.script.name}`), h('button', { onclick: () => { app.script = null; renderInputs(); } }, 'Remove'));
  }

  start.textContent = isNew ? 'Add to repository' : 'Start';
  start.disabled = !info;
  if (info && !info.canPush && (isNew || (isSession && !info.sessionInstalled))) {
    start.disabled = true;
    message = 'You do not have permission to add files to this repository.';
  }

  if (!isSession && !isNew && info) {
    const spec = app.specs.get(specKey(choice));
    const box = $('workflow-inputs');
    if (spec === undefined) {
      loadSpec(choice);
      fill(box, h('p', { class: 'muted' }, 'Reading the action'));
      start.disabled = true;
    } else if (spec === null) {
      fill(box, h('p', { class: 'muted' }, 'Reading the action'));
      start.disabled = true;
    } else if (!info.canPush) {
      fill(box);
      start.disabled = true;
      message = 'You do not have permission to start actions in this repository.';
    } else if (!spec.startable) {
      fill(box);
      start.disabled = true;
      message = spec.error || 'This action cannot be started by hand. Its file needs a "workflow_dispatch" trigger.';
    } else {
      fill(box, spec.inputs.length ? spec.inputs.map(inputField) : h('p', { class: 'muted' }, 'This action has no options.'));
    }
  }
  $('session-message').textContent = message;
}

function encodeScript(text) {
  const bytes = new TextEncoder().encode(text.replace(/\r\n/g, '\n'));
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

function templateAction() {
  const name = $('template-name').value.trim();
  const runner = $('template-runner').value || 'ubuntu-latest';
  const commands = $('template-commands').value.replace(/\r\n/g, '\n').split('\n').map(line => line.replace(/\s+$/, ''));
  if (!name) throw new Error('Give the action a name.');
  if (!commands.some(line => line.trim())) throw new Error('Add at least one command to run.');
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'action';
  let text = `name: ${JSON.stringify(name)}\n\non:\n  workflow_dispatch:\n\npermissions:\n  contents: read\n\njobs:\n  run:\n    runs-on: ${JSON.stringify(runner)}\n    steps:\n      - name: Check out\n        uses: actions/checkout@v4\n\n      - name: Run commands\n        run: |\n`;
  text += commands.map(line => (line ? '          ' + line : '')).join('\n') + '\n';
  if ($('template-artifacts').checked) {
    const folder = $('template-path').value.trim();
    if (!folder) throw new Error('Say which folder to save as a build.');
    text += `\n      - name: Save build\n        if: \${{ always() }}\n        uses: actions/upload-artifact@v4\n        with:\n          name: ${slug}-\${{ github.run_id }}\n          path: ${JSON.stringify(folder)}\n          if-no-files-found: warn\n`;
  }
  return { name: `${slug}.yml`, content: text };
}

function codeAction() {
  let name = $('code-name').value.trim();
  const content = $('code-text').value;
  if (!name) throw new Error('Give the file a name.');
  if (!/\.ya?ml$/i.test(name)) name += '.yml';
  if (!/^[\w.-]+$/.test(name)) throw new Error('Use only letters, numbers, dots, dashes and underscores in the file name.');
  if (!content.trim()) throw new Error('The action is empty.');
  return { name, content };
}

async function addAction(action) {
  const branch = app.info ? app.info.defaultBranch : 'the default branch';
  if (!(await ask(`Add .github/workflows/${action.name} to ${branch} of ${app.repo}?`, 'Add it'))) return false;
  const result = await api('install', { repo: app.repo, name: action.name, content: action.content });
  toast(`${result.updated ? 'Updated' : 'Added'} ${result.file} on ${result.branch}.`);
  app.select = result.file;
  app.specs.clear();
  await sleep(2500);
  await reloadRepo();
  return true;
}

async function dispatch(payload, tries) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await api('start', payload);
    } catch (error) {
      if (attempt >= tries) throw error;
      await sleep(3000);
    }
  }
}

async function start(button) {
  await guard(button, async () => {
    const choice = $('workflow').value;
    if (choice === NEW_TEMPLATE) return void (await addAction(templateAction()));
    if (choice === NEW_CODE) return void (await addAction(codeAction()));

    const inputs = {};
    let tries = 1;
    if (choice === app.state.sessionWorkflow) {
      Object.assign(inputs, sessionInputs());
      inputs.mode = document.querySelector('input[name="mode"]:checked').value;
      inputs.minutes = String(Math.min(30, Math.max(1, parseInt($('minutes').value, 10) || 1)));
      inputs.script_b64 = app.script ? encodeScript(app.script.text) : '';
      inputs.script_kind = app.script && /\.ps1$/i.test(app.script.name) ? 'ps1' : 'sh';
      if (!app.info.sessionInstalled) {
        if (!(await ask(`AEMU will add .github/workflows/${choice} to ${app.info.defaultBranch} of ${app.repo}, then start the session.`, 'Add and start'))) return;
        await api('install', { repo: app.repo });
        app.info.sessionInstalled = true;
        renderInputs();
        tries = 6;
      }
    } else {
      for (const field of $('workflow-inputs').querySelectorAll('[data-input]')) {
        inputs[field.dataset.input] = field.type === 'checkbox' ? String(field.checked) : field.value;
      }
    }
    await dispatch({ repo: app.repo, workflow: choice, ref: $('branch').value, inputs }, tries);
    toast('Started. The run appears in the list within a few seconds.');
    app.watchUntil = Date.now() + 90000;
    setTimeout(() => loadRuns().catch(() => {}), 3000);
  });
}

async function takeFiles(files) {
  if (!app.repo) return toast('Pick a repository first.', true);
  for (const file of files) {
    const lower = file.name.toLowerCase();
    if (file.size > 40000) {
      toast(`${file.name} is too large (40 KB at most).`, true);
      continue;
    }
    const content = await file.text();
    if (lower.endsWith('.yml') || lower.endsWith('.yaml')) {
      try {
        await addAction({ name: file.name, content });
      } catch (error) {
        toast(error.message, true);
      }
    } else if (/\.(sh|bash|command|txt|ps1)$/.test(lower)) {
      app.script = { name: file.name, text: content };
      renderInputs();
    } else {
      toast(`${file.name}: drop a .sh or .ps1 script, or a .yml action.`, true);
    }
  }
}

async function loadRuns() {
  if (!app.repo) return;
  const full = app.repo;
  const runs = await api('runs', { repo: full });
  if (app.repo !== full) return;
  app.runs = runs;
  await Promise.all(
    runs.filter(run => app.open.has(run.id) && (run.status !== 'completed' || !app.details.has(run.id) || app.details.get(run.id).live)).map(run => loadDetail(run))
  );
  renderRuns();
}

async function loadDetail(run) {
  const detail = await api('run', { repo: app.repo, id: run.id });
  detail.live = run.status !== 'completed';
  app.details.set(run.id, detail);
}

async function toggleRun(run) {
  if (app.open.has(run.id)) {
    app.open.delete(run.id);
    renderRuns();
    return;
  }
  app.open.add(run.id);
  renderRuns();
  try {
    await loadDetail(run);
  } catch (error) {
    toast(error.message, true);
  }
  renderRuns();
}

function renderArtifact(artifact) {
  const saved = app.saved.get(artifact.id);
  const button = saved
    ? h('button', { onclick: event => guard(event.target, () => api('reveal', { file: saved })) }, 'Show in folder')
    : h('button', {
        class: 'primary',
        disabled: artifact.expired,
        onclick: event =>
          guard(event.target, async () => {
            event.target.textContent = 'Downloading';
            try {
              const result = await api('download', { repo: app.repo, id: artifact.id, name: artifact.name });
              app.saved.set(artifact.id, result.file);
              toast(`Saved ${artifact.name} (${size(result.size)}).`);
            } finally {
              renderRuns();
            }
          })
      }, artifact.expired ? 'Expired' : 'Download');
  return h('div', { class: 'artifact' },
    h('div', null, h('div', { class: 'name' }, artifact.name), h('div', { class: 'muted' }, `${size(artifact.size)} · ${ago(artifact.created)}`)),
    button
  );
}

function renderRunBody(run) {
  const detail = app.details.get(run.id);
  if (!detail) return h('div', { class: 'run-body muted' }, 'Loading');
  return h('div', { class: 'run-body' },
    detail.jobs.map(job =>
      h('ul', { class: 'steps' },
        h('li', null, dot(job), h('strong', null, job.name), h('span', { class: 'muted' }, job.runner || '')),
        job.steps.map(step => h('li', null, dot(step), step.name))
      )
    ),
    detail.artifacts.length
      ? detail.artifacts.map(renderArtifact)
      : h('div', { class: 'muted' }, run.status === 'completed' ? 'This run produced no builds.' : 'Builds appear here when the run finishes.')
  );
}

function renderRuns() {
  const list = $('run-list');
  if (!app.repo) return fill(list, h('li', { class: 'muted plain' }, 'Pick a repository to see its runs.'));
  if (!app.runs.length) return fill(list, h('li', { class: 'muted plain' }, 'No runs yet.'));
  fill(list,
    app.runs.map(run =>
      h('li', null,
        h('div', { class: 'run-head', onclick: () => toggleRun(run) },
          dot(run),
          h('div', { class: 'run-title' },
            h('div', null, run.name),
            h('div', { class: 'muted' }, `${statusWord(run)} · ${run.workflow} · ${run.branch || ''} · ${ago(run.created)}`)
          ),
          h('a', { class: 'button', href: run.url, target: '_blank', rel: 'noopener', onclick: event => event.stopPropagation() }, 'GitHub')
        ),
        app.open.has(run.id) ? renderRunBody(run) : null
      )
    )
  );
}

document.addEventListener('click', event => {
  const link = event.target.closest && event.target.closest('a[target="_blank"]');
  if (!link || !tauri) return;
  event.preventDefault();
  openExternal(link.href);
}, true);

$('login-main').addEventListener('click', event =>
  guard(event.target, async () => {
    await api('loginDevice', {});
    await refreshState();
    const login = app.state.login;
    if (!login || login.error) return;
    const copied = await copyCode();
    $('code-note').textContent = copied
      ? 'This code is copied. Paste it on the GitHub page that just opened:'
      : 'Enter this code on the GitHub page that just opened:';
    openExternal(login.verifyUrl);
  })
);
$('copy-code').addEventListener('click', async () => toast((await copyCode()) ? 'Code copied.' : 'Could not copy. Type the code instead.'));
$('new-repo-toggle').addEventListener('click', () => {
  const box = $('new-repo');
  box.hidden = !box.hidden;
  const owner = $('owner-filter').value;
  $('new-repo-note').textContent = `It is created under ${owner || 'your account'}, with a starter README so actions can run right away.`;
  if (!box.hidden) $('new-repo-name').focus();
});
$('new-repo-create').addEventListener('click', event =>
  guard(event.target, async () => {
    const owner = $('owner-filter').value;
    const result = await api('createRepo', { owner, name: $('new-repo-name').value, private: $('new-repo-private').checked });
    const made = result.repo;
    toast(`Created ${made.full}.`);
    $('new-repo').hidden = true;
    $('new-repo-name').value = '';
    await loadRepos();
    if (!app.repos.some(repo => repo.full === made.full)) app.repos.push(made);
    $('owner-filter').value = made.owner;
    app.repo = made.full;
    renderRepos();
    await selectRepo(made.full);
  })
);
$('pick-folder').addEventListener('click', event =>
  guard(event.target, async () => {
    const result = await api('pickFolder');
    if (!result.picked) return;
    app.folder = result;
    const note = $('folder-note');
    const left = result.skipped.length ? ` ${result.skipped.length} left out for being over 40 MB.` : '';
    note.textContent = `${result.path}: ${result.files} files, ${size(result.bytes)}.${left}`;
    note.hidden = false;
    $('push').disabled = false;
  })
);
$('push').addEventListener('click', event =>
  guard(event.target, async () => {
    if (!app.folder) return;
    const branch = $('branch').value;
    const prune = $('push-prune').checked;
    const warn = prune ? ' Files on GitHub that are not in the folder will be deleted.' : ' Files on GitHub that are not in the folder stay as they are.';
    if (!(await ask(`Upload ${app.folder.path} to ${branch} of ${app.repo}?${warn}`, 'Upload'))) return;
    event.target.textContent = 'Uploading';
    try {
      const result = await api('push', { repo: app.repo, ref: branch, message: $('push-message').value, prune });
      if (!result.changed && !result.deleted) toast('Nothing to upload: GitHub already has these files.');
      else toast(`Uploaded ${result.changed} new or changed files${result.deleted ? `, deleted ${result.deleted}` : ''}.`);
      app.specs.clear();
      await reloadRepo();
      setTimeout(() => loadRuns().catch(() => {}), 3000);
    } finally {
      event.target.textContent = 'Upload';
    }
  })
);
$('login-device').addEventListener('click', event =>
  guard(event.target, async () => {
    if (!$('client-id').value.trim()) throw new Error('Enter the GitHub App client ID first');
    await api('loginDevice', { clientId: $('client-id').value });
    await refreshState();
  })
);
$('cancel-device').addEventListener('click', event =>
  guard(event.target, async () => {
    await api('logout');
    await refreshState();
  })
);
$('connect').addEventListener('click', event =>
  guard(event.target, async () => {
    if (app.state.appReady && !(await ask(`Replace the saved connection to ${app.state.appName} with a new GitHub App? The old one stays on GitHub until you delete it there.`, 'Replace it'))) return;
    const result = await api('setupStart', { org: $('org').value });
    openExternal(result.url);
    await refreshState();
  })
);
$('login-app').addEventListener('click', event =>
  guard(event.target, async () => {
    const result = await api('loginStart');
    openExternal(result.url);
    await refreshState();
  })
);
$('login-token').addEventListener('click', event =>
  guard(event.target, async () => {
    await api('loginToken', { token: $('token').value });
    $('token').value = '';
    await refreshState();
  })
);
$('owner-filter').addEventListener('change', () => { clearRepo(); renderRepos(); });
$('repo-select').addEventListener('change', event => (event.target.value ? selectRepo(event.target.value) : clearRepo()));
$('reload-repos').addEventListener('click', event => guard(event.target, async () => { clearRepo(); await loadRepos(); }));
$('org-connect').addEventListener('click', () => {
  const url = $('org-add').value;
  if (!url) return;
  app.connecting = true;
  openExternal(url);
});
window.addEventListener('focus', () => {
  if (!app.connecting || !app.state || !app.state.signedIn) return;
  app.connecting = false;
  loadRepos().catch(() => {});
});
$('platform').addEventListener('change', renderVersions);
$('version').addEventListener('change', renderDevices);
$('workflow').addEventListener('change', renderInputs);
$('branch').addEventListener('change', renderInputs);
$('template-artifacts').addEventListener('change', renderInputs);
document.querySelectorAll('input[name="mode"]').forEach(radio => radio.addEventListener('change', renderInputs));
$('start').addEventListener('click', event => start(event.target));
$('refresh-runs').addEventListener('click', event => guard(event.target, loadRuns));
$('open-downloads').addEventListener('click', event => guard(event.target, () => api('reveal', {})));

const drop = $('drop');
const picker = h('input', { type: 'file', accept: '.sh,.bash,.command,.txt,.ps1,.yml,.yaml', multiple: '', hidden: true });
document.body.append(picker);
picker.addEventListener('change', () => { takeFiles([...picker.files]); picker.value = ''; });
drop.addEventListener('click', () => picker.click());
drop.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); picker.click(); } });
window.addEventListener('dragover', event => event.preventDefault());
window.addEventListener('drop', event => event.preventDefault());
drop.addEventListener('dragover', event => { event.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', event => {
  event.preventDefault();
  drop.classList.remove('over');
  takeFiles([...event.dataTransfer.files]);
});

setInterval(() => {
  if (document.hidden || !app.repo) return;
  const active = app.runs.some(run => run.status !== 'completed');
  if (active || Date.now() < app.watchUntil) loadRuns().catch(() => {});
}, 8000);

renderPlatforms();
refreshState().catch(error => toast(error.message, true));
renderRuns();
