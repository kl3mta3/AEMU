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
  tab: 'sessions',
  branch: null,
  filter: '',
  status: '',
  more: null,
  allOrgs: false,
  allRound: 0,
  local: null,
  sub: 'changes',
  sel: null,
  unchecked: new Set(),
  history: [],
  historyMore: false,
  commitSha: null,
  commit: null,
  commitFile: null,
  warned: new Set(),
  active: new Set(),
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
      const failure = new Error((error && error.message) || String(error));
      failure.status = error && error.status;
      throw failure;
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
    const failure = new Error(data.error || 'Request failed');
    failure.status = res.status;
    throw failure;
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

const UPDATE_WHY = {
  portable: 'This is the no-install copy of AEMU, so it cannot replace itself.',
  msi: 'This copy was installed with the MSI, so it cannot replace itself.',
  package: 'This copy was installed from a package, so it cannot replace itself.',
  test: 'This is a test copy, so it cannot replace itself.'
};
const updater = { state: null, busy: false, asked: '' };

function updatePrefs() {
  return { auto: localStorage.getItem('aemu-update-auto') !== 'off', pre: localStorage.getItem('aemu-update-pre') === 'on' };
}

async function updateOffer(state) {
  if (updater.busy || !state || !state.found || !$('ask') || $('ask').open) return;
  const version = state.found.version;
  updater.asked = version;
  if (!state.can) {
    if (await ask(`AEMU ${version} is available. You have ${state.current}. ${UPDATE_WHY[state.kind] || 'This copy cannot replace itself.'} Download the new version from GitHub.`, 'Open the download page', { no: 'Later' })) openExternal(state.found.page);
    return;
  }
  if (!(await ask(`AEMU ${version} is ready. You have ${state.current}. Updating closes AEMU for a moment and opens it again. A Scheduled Task or session watch that is running now will be interrupted.`, 'Update and restart', { no: 'Later' }))) return;
  updater.busy = true;
  toast(`Downloading AEMU ${version}. It will restart when it is ready.`);
  try {
    await tauri.invoke('update_install', { pre: updatePrefs().pre });
  } catch (error) {
    toast(typeof error === 'string' ? error : error.message || 'The update could not be installed.', true);
  } finally {
    updater.busy = false;
  }
}

async function updateCheck(offer) {
  if (!tauri) return null;
  try {
    updater.state = await tauri.invoke('update_check', { pre: updatePrefs().pre });
  } catch (error) {
    throw new Error(typeof error === 'string' ? error : error.message || 'The check for updates failed.');
  }
  updater.checked = Date.now();
  window.dispatchEvent(new CustomEvent('aemu-update-checked'));
  if (offer && updater.state && updater.state.found && updater.asked !== updater.state.found.version) await updateOffer(updater.state);
  return updater.state;
}

if (tauri && !new URLSearchParams(location.search).get('window')) {
  const look = () => {
    if (updatePrefs().auto) updateCheck(true).catch(() => {});
  };
  setTimeout(look, 5000);
  setInterval(look, 60 * 60 * 1000);
}

function ask(message, yes, extra) {
  const dialog = $('ask');
  const input = $('ask-input');
  const select = $('ask-select');
  const list = (extra && extra.list) || null;
  const picked = new Set(list || []);
  const count = () => {
    $('ask-text').textContent = typeof message === 'function' ? message([...picked]) : message;
    $('ask-yes').disabled = !!list && !picked.size;
  };
  count();
  $('ask-list').hidden = !list;
  fill($('ask-list'), (list || []).map(item => {
    const row = h('label', {},
      h('input', {
        type: 'checkbox',
        checked: true,
        onchange: event => {
          if (event.target.checked) picked.add(item);
          else picked.delete(item);
          row.classList.toggle('off', !event.target.checked);
          count();
        }
      }),
      h('span', {}, extra.label(item)));
    return row;
  }));
  $('ask-more').hidden = !(extra && extra.more);
  $('ask-more').textContent = (extra && extra.more) || '';
  $('ask-yes').textContent = yes || 'Continue';
  dialog.classList.toggle('danger', !!(extra && extra.danger));
  $('ask-no').hidden = !!(extra && extra.only);
  $('ask-no').textContent = (extra && extra.no) || 'Cancel';
  input.hidden = !(extra && extra.input !== undefined);
  select.hidden = !(extra && extra.options);
  if (!input.hidden) input.value = extra.input;
  if (!select.hidden) fill(select, extra.options.map(option => h('option', { value: option }, option)));
  return new Promise(resolve => {
    const done = answer => {
      $('ask-yes').onclick = null;
      $('ask-no').onclick = null;
      input.onkeydown = null;
      dialog.oncancel = null;
      dialog.close();
      $('ask-yes').disabled = false;
      resolve(answer);
    };
    $('ask-yes').onclick = () => done(list ? list.filter(item => picked.has(item)) : !input.hidden ? input.value.trim() || false : !select.hidden ? select.value || false : true);
    $('ask-no').onclick = () => done(false);
    input.onkeydown = event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      $('ask-yes').click();
    };
    dialog.oncancel = event => {
      event.preventDefault();
      done(false);
    };
    dialog.showModal();
    if (!input.hidden) input.select();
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
  if (typeof settingsSignedIn === 'function') settingsSignedIn(app.state.signedIn);
  $('signin').hidden = app.state.signedIn;
  $('work').hidden = !app.state.signedIn;
  clearTimeout(app.loginTimer);
  if (!app.state.signedIn) {
    app.repos = null;
    app.repo = null;
    renderSignin();
    const waiting = app.state.login && !app.state.login.error;
    if (app.state.retrying && !waiting && !app.state.pending) {
      app.loginTimer = setTimeout(() => refreshState().catch(() => {}), 3000);
    } else if (waiting || app.state.pending) {
      app.loginTimer = setTimeout(async () => {
        if (waiting) await api('devicePoll').catch(() => {});
        refreshState().catch(() => {});
      }, 2000);
    }
  } else if (!app.repos) {
    loadPrices();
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
  const web = !!app.state.web && !waiting;
  $('signin-code').hidden = !waiting;
  $('web-wait').hidden = !web;
  const hold = !!app.state.retrying && !waiting && !app.state.pending;
  $('signin-hold').hidden = !hold;
  const gone = app.state.signedOut;
  $('signin-why').hidden = hold || !!waiting || web || !(gone && gone.at);
  if (gone && gone.at) $('signin-why').textContent = `You were signed out on ${new Date(gone.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}. ${gone.why}`;
  $('signin-form').hidden = !!waiting || web || hold;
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
    : 'Run the first-time setup below once. After that, use the button here to sign in.';
  $('pending-note').hidden = !app.state.pending || web;
  if (app.state.pending && !web) $('setup-block').open = true;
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

function keptList(key) {
  try {
    const all = JSON.parse(localStorage.getItem(key) || '{}');
    const mine = all[app.state.user.login];
    return Array.isArray(mine) ? mine : [];
  } catch (error) {
    return [];
  }
}

function keepIn(key, name, on) {
  let all = {};
  try {
    all = JSON.parse(localStorage.getItem(key) || '{}') || {};
  } catch (error) {}
  const mine = keptList(key).filter(each => each !== name);
  if (on) mine.push(name);
  all[app.state.user.login] = mine;
  localStorage.setItem(key, JSON.stringify(all));
}

const ownerHidden = () => keptList('aemu-hidden-orgs');
const ownerHide = (owner, hide) => keepIn('aemu-hidden-orgs', owner, hide);
const ownerStarred = () => keptList('aemu-starred-orgs');
const ownerStar = (owner, star) => keepIn('aemu-starred-orgs', owner, star);
const repoHidden = () => keptList('aemu-hidden-repos');
const repoHide = (full, hide) => keepIn('aemu-hidden-repos', full, hide);
const repoStarred = () => keptList('aemu-starred-repos');
const repoStar = (full, star) => keepIn('aemu-starred-repos', full, star);

function menuUnder(menu, button, keep) {
  menu.hidden = false;
  const box = button.getBoundingClientRect();
  menu.style.minWidth = `${box.width}px`;
  menu.style.left = `${Math.max(8, Math.min(box.left, window.innerWidth - menu.offsetWidth - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(box.bottom + 4, window.innerHeight - menu.offsetHeight - 8))}px`;
  if (keep !== null) menu.scrollTop = keep;
  else {
    const current = menu.querySelector('button.selected');
    if (current) current.scrollIntoView({ block: 'nearest' });
  }
}

function ownerSync() {
  const button = $('owner-button');
  if (!button) return;
  const select = $('owner-filter');
  const chosen = select.options[select.selectedIndex];
  fill(button, h('span', {}, chosen ? chosen.textContent : ''));
  button.hidden = false;
  button.disabled = !chosen || !chosen.value;
  select.classList.add('swapped');
  newRepoNote();
}

function ownerPick(owner) {
  const select = $('owner-filter');
  if (select.value === owner) return ownerSync();
  select.value = owner;
  select.dispatchEvent(new Event('change'));
}

function ownerOpen(keep) {
  const menu = $('menu');
  const button = $('owner-button');
  if (!keep && !menu.hidden && menu.dataset.name === 'owners') return closeMenu();
  const scrolled = keep && !menu.hidden && menu.dataset.name === 'owners' ? menu.scrollTop : null;
  closeMenu();
  const select = $('owner-filter');
  const me = app.state.user.login;
  const hidden = ownerHidden();
  const starred = ownerStarred();
  const names = [...select.options].filter(option => option.value).sort((a, b) => Number(starred.includes(b.value)) - Number(starred.includes(a.value)));
  const gone = names.filter(option => option.value !== me && hidden.includes(option.value));
  const rows = names.filter(option => app.ownerShowHidden || !gone.includes(option)).map(option => {
    const isHidden = gone.includes(option);
    const isStar = starred.includes(option.value);
    const short = option.value === me ? 'Personal Account' : option.value;
    const row = h('button', {
      role: 'menuitem',
      class: [option.value === select.value ? 'selected' : '', isHidden ? 'dim' : ''].filter(Boolean).join(' '),
      title: option.value === me ? 'Right-click to star it' : 'Right-click to star it or hide it',
      onclick: () => { closeMenu(); ownerPick(option.value); }
    }, isStar ? h('span', { class: 'star', 'aria-label': 'Starred' }, '\u2605') : null, option.textContent, isHidden ? ' (hidden)' : null);
    row.addEventListener('contextmenu', event => popMenu(event, [
      [isStar ? `Remove the star from ${short}` : `Star ${short} to keep it at the top`, () => {
        ownerStar(option.value, !isStar);
        ownerOpen(true);
      }],
      option.value !== me && [isHidden ? `Show ${short} in this list` : `Hide ${short} from this list`, () => {
        ownerHide(option.value, !isHidden);
        if (app.allOrgs) {
          if (!isHidden && select.value === option.value) {
            select.value = me;
            ownerSync();
            renderRepos();
            loadMinutes();
            remember();
          }
          allChanged();
        } else if (!isHidden && select.value === option.value) ownerPick(me);
        ownerOpen(true);
      }]
    ], true));
    return row;
  });
  const toggle = h('button', {
    role: 'menuitem',
    class: 'toggle',
    disabled: !gone.length,
    onclick: event => { event.stopPropagation(); app.ownerShowHidden = !app.ownerShowHidden; ownerOpen(true); }
  }, !gone.length ? 'No hidden organizations' : app.ownerShowHidden ? 'Hide hidden' : `View hidden (${gone.length})`);
  if (!gone.length) app.ownerShowHidden = false;
  menu.dataset.name = 'owners';
  menu.classList.add('owners');
  fill(menu, rows, h('hr'), toggle);
  menuUnder(menu, button, scrolled);
}

const ALL_REPOS = '@all';
const ALL_ORGS = '@orgs';

function allRepos() {
  const owner = $('owner-filter').value;
  const hidden = repoHidden();
  const away = app.allOrgs ? ownerHidden().filter(name => name !== app.state.user.login) : [];
  return (app.repos || [])
    .filter(repo => (app.allOrgs ? !away.includes(repo.owner) : repo.owner === owner) && !hidden.includes(repo.full) && !/\.wiki$/i.test(repo.full))
    .sort((a, b) => (app.allOrgs ? String(b.pushed || '').localeCompare(String(a.pushed || '')) : 0))
    .map(repo => repo.full);
}

function allChanged() {
  loadRuns().catch(error => toast(error.message, true));
  loadFlowsAll().catch(() => {});
}

function starredElsewhere() {
  const owner = $('owner-filter').value;
  const starred = repoStarred();
  return (app.repos || []).filter(repo => repo.owner !== owner && starred.includes(repo.full));
}

function starredPlace(full) {
  const found = (app.repos || []).find(repo => repo.full === full);
  const owner = found ? found.owner : full.split('/')[0];
  return owner === app.state.user.login ? 'Personal Account' : owner;
}

function repoSync() {
  const button = $('repo-button');
  if (!button) return;
  const select = $('repo-select');
  const chosen = select.options[select.selectedIndex];
  fill(button, h('span', {}, chosen ? chosen.textContent : ''));
  button.hidden = false;
  button.disabled = ![...select.options].some(option => option.value) && !(app.repos && app.state && app.state.user && starredElsewhere().length);
  select.classList.add('swapped');
}

function repoPick(full) {
  const select = $('repo-select');
  if (select.value === full) return repoSync();
  const other = full && full !== ALL_REPOS && full !== ALL_ORGS && starredElsewhere().find(repo => repo.full === full);
  if (other) return void pcPick(other).catch(error => toast(error.message, true));
  select.value = full;
  select.dispatchEvent(new Event('change'));
  repoSync();
}

function repoOpen(keep) {
  const menu = $('menu');
  const button = $('repo-button');
  if (!keep && !menu.hidden && menu.dataset.name === 'repos') return closeMenu();
  const scrolled = keep && !menu.hidden && menu.dataset.name === 'repos' ? menu.scrollTop : null;
  closeMenu();
  const select = $('repo-select');
  const hidden = repoHidden();
  const starred = repoStarred();
  const every = [...select.options].filter(option => option.value === ALL_REPOS || option.value === ALL_ORGS);
  const names = [...select.options].filter(option => option.value && !every.includes(option)).map(option => ({ value: option.value, text: option.textContent }));
  for (const repo of starredElsewhere()) names.push({ value: repo.full, text: `${repo.name}${repo.private ? '  (private)' : ''}` });
  names.sort((a, b) => Number(starred.includes(b.value)) - Number(starred.includes(a.value)) || (starred.includes(a.value) ? a.text.localeCompare(b.text) : 0));
  const gone = names.filter(option => hidden.includes(option.value));
  const rows = names.filter(option => app.repoShowHidden || !gone.includes(option)).map(option => {
    const isHidden = gone.includes(option);
    const isStar = starred.includes(option.value);
    const short = option.value.split('/').pop();
    const row = h('button', {
      role: 'menuitem',
      class: [option.value === select.value ? 'selected' : '', isHidden ? 'dim' : ''].filter(Boolean).join(' '),
      title: 'Right-click to star it or hide it',
      onclick: () => { closeMenu(); repoPick(option.value); }
    }, isStar ? h('span', { class: 'star', 'aria-label': 'Starred' }, '\u2605') : null, isStar ? [short, h('span', { class: 'place' }, ` (${starredPlace(option.value)})`), option.text.slice(short.length)] : option.text, isHidden ? ' (hidden)' : null);
    row.addEventListener('contextmenu', event => {
      popMenu(event, [
        [isStar ? `Remove the star from ${short}` : `Star ${short} to keep it at the top in every organization`, () => {
          repoStar(option.value, !isStar);
          repoOpen(true);
        }],
        [isHidden ? `Show ${short} in this list` : `Hide ${short} from this list`, () => {
          repoHide(option.value, !isHidden);
          if (!isHidden && select.value === option.value) repoPick('');
          else if (app.all) allChanged();
          repoOpen(true);
        }]
      ], true);
    });
    return row;
  });
  const blank = !rows.length;
  if (every.length) {
    rows.unshift(
      ...every.map(option => h('button', {
        role: 'menuitem',
        class: select.value === option.value ? 'selected all' : 'all',
        title: option.value === ALL_ORGS
          ? 'Shows the runs, builds and actions of every repository in every organization together. Hidden organizations and repositories are left out.'
          : 'Shows the runs, builds and actions of every repository in this organization together. Hidden repositories are left out.',
        onclick: () => { closeMenu(); repoPick(option.value); }
      }, option.textContent)),
      h('hr')
    );
  }
  const toggle = h('button', {
    role: 'menuitem',
    class: 'toggle',
    disabled: !gone.length,
    onclick: event => { event.stopPropagation(); app.repoShowHidden = !app.repoShowHidden; repoOpen(true); }
  }, !gone.length ? 'No hidden repositories' : app.repoShowHidden ? 'Hide hidden' : `View hidden (${gone.length})`);
  if (!gone.length) app.repoShowHidden = false;
  menu.dataset.name = 'repos';
  menu.classList.add('owners');
  fill(menu, rows, blank ? h('button', { role: 'menuitem', disabled: true }, gone.length ? 'Every repository here is hidden' : 'No repositories here') : null, h('hr'), toggle);
  menuUnder(menu, button, scrolled);
}

async function loadRepos() {
  const error = $('repo-error');
  error.hidden = true;
  fill($('owner-filter'), h('option', { value: '' }, 'Loading'));
  ownerSync();
  fill($('repo-select'), h('option', { value: '' }, 'Loading'));
  $('repo-select').disabled = true;
  repoSync();
  let result;
  try {
    result = await api('repos');
  } catch (failure) {
    fill($('owner-filter'), h('option', { value: '' }, 'Could not load'));
    ownerSync();
    fill($('repo-select'), h('option', { value: '' }, 'Could not load'));
    repoSync();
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
  const last = lastPicks();
  const known = result.orgs || [];
  const orgs = [...new Set([...known.map(org => org.login), ...app.repos.map(repo => repo.owner)])].filter(owner => owner !== me).sort((a, b) => a.localeCompare(b));
  fill($('owner-filter'), h('option', { value: me }, 'Personal Account (No Organization)'), orgs.map(owner => h('option', { value: owner }, owner)));
  const connected = new Set((result.connected || []).map(name => String(name).toLowerCase()));
  const missing = known.filter(org => !connected.has(String(org.login).toLowerCase()));
  $('add-org').hidden = !(result.appMode && result.manageUrl);
  fill($('org-add'),
    missing.map(org => h('option', { value: `${result.manageUrl}/permissions?target_id=${org.id}` }, org.login)),
    h('option', { value: result.pickUrl || result.manageUrl || '' }, missing.length ? 'Another account (choose on GitHub)' : 'Choose the account on GitHub')
  );
  if (last.owner && (last.owner === me || orgs.includes(last.owner))) $('owner-filter').value = last.owner;
  ownerSync();
  renderRepos();
  loadMinutes();
  app.allOrgs = !!last.allOrgs;
  const reopen = last.all && allRepos().length;
  app.allOrgs = false;
  if (reopen) {
    enterAll(!!last.allOrgs);
  } else if (last.repo && app.repos.some(repo => repo.full === last.repo && repo.owner === $('owner-filter').value)) {
    $('repo-select').value = last.repo;
    repoSync();
    selectRepo(last.repo, last.branch);
  }
}

function minutesView(found, owner) {
  if (!found) return { text: 'Checking minutes', tone: 'muted', title: '' };
  if (found.error) return { text: 'Minutes left: not available', tone: 'muted', title: found.error };
  if (found.left === null || found.left === undefined) {
    return {
      text: `${found.used.toLocaleString()} minutes used this month`,
      tone: 'muted',
      title: 'GitHub did not say which plan this account is on, so AEMU cannot work out what is left.'
    };
  }
  const left = found.left;
  const tone = left <= 0 ? 'red' : left <= 60 ? 'orange' : left <= 120 ? 'yellow' : 'green';
  const text = left > 0 || !(found.charged > 0)
    ? `${left.toLocaleString()} minutes left this month`
    : `${left.toLocaleString()} minutes ($${found.charged.toFixed(2)})`;
  const title = [
    `${owner}: GitHub ${found.plan} plan, ${found.includedMinutes.toLocaleString()} base minutes included each month.`,
    `Counted against the plan: ${found.used.toLocaleString()} minutes on private repositories ($${found.spent.toFixed(2)} of $${found.included.toFixed(2)}).`,
    `Ignored as free: ${(found.ignored || 0).toLocaleString()} minutes on public repositories.`,
    found.unnamed ? `${found.unnamed.toLocaleString()} of the counted minutes came with no repository name, so AEMU could not tell if they were free.` : '',
    found.charged > 0 ? `Over the plan: GitHub has charged $${found.charged.toFixed(2)} so far this month.` : '',
    `Shown in base (Linux) minutes. A Windows minute uses ${multiplier('windows-2025')} of these and a macOS minute ${multiplier('macos-26')}.`,
    'Resets on the 1st.'
  ].filter(Boolean).join('\n');
  return { text, tone, title };
}

function renderMinutes(found) {
  const box = $('quota');
  const owner = $('owner-filter').value;
  box.hidden = !owner;
  if (!owner) return;
  const view = minutesView(found, owner);
  box.className = view.tone;
  box.textContent = view.text;
  box.title = view.title;
}

async function loadMinutes() {
  const owner = $('owner-filter').value;
  if (!owner || !app.repos) return renderMinutes(null);
  if (app.minutesFor !== owner) renderMinutes(null);
  app.minutesFor = owner;
  const today = new Date();
  const open = app.repos.filter(repo => repo.owner === owner && !repo.private).map(repo => repo.name);
  let found;
  try {
    found = await api('minutes', { owner, year: today.getUTCFullYear(), month: today.getUTCMonth() + 1, public: open });
  } catch (error) {
    found = { error: error.message };
  }
  if ($('owner-filter').value === owner) renderMinutes(found);
}

function lastPicks() {
  try {
    const saved = JSON.parse(localStorage.getItem('aemu-last') || '{}');
    return saved && app.state.user && saved.login === app.state.user.login ? saved : {};
  } catch (error) {
    return {};
  }
}

function remember() {
  if (!app.repos || !app.state || !app.state.user) return;
  const last = lastPicks();
  const branch = app.branch || (last.repo === app.repo ? last.branch : '') || '';
  localStorage.setItem('aemu-last', JSON.stringify({ login: app.state.user.login, owner: $('owner-filter').value, repo: app.all ? '' : app.repo || '', all: !!app.all, allOrgs: !!app.allOrgs, branch }));
}

function renderRepos() {
  const owner = $('owner-filter').value;
  const list = (app.repos || []).filter(repo => repo.owner === owner).sort((a, b) => a.name.localeCompare(b.name));
  const several = new Set((app.repos || []).map(repo => repo.owner)).size > 1;
  const empty = app.appMode ? 'Not connected yet: use the link below' : 'No repositories here';
  fill($('repo-select'),
    h('option', { value: '' }, list.length ? 'Choose a repository' : empty),
    list.length ? h('option', { value: ALL_REPOS, selected: !!app.all && !app.allOrgs }, '(Show all - this account)') : null,
    several ? h('option', { value: ALL_ORGS, selected: !!app.allOrgs }, '(Show all - all orgs)') : null,
    list.map(repo => h('option', { value: repo.full, selected: !app.all && repo.full === app.repo }, `${repo.name}${repo.private ? '  (private)' : ''}`))
  );
  $('repo-select').disabled = !list.length;
  repoSync();
}

function resetRepo(full) {
  app.repo = full;
  app.info = null;
  app.specs.clear();
  app.local = null;
  app.branch = null;
  app.filter = '';
  if (!app.all) {
    app.runs = [];
    app.active = new Set();
    app.open.clear();
    app.details.clear();
  }
  app.sel = null;
  app.unchecked.clear();
  app.history = [];
  app.historyMore = false;
  app.commitSha = null;
  app.commit = null;
  app.commitFile = null;
  if (!app.all) app.more = null;
  renderSession();
  renderRuns();
  renderRepo();
}

function clearRepo() {
  resetRepo(null);
}

async function selectRepo(full, branch) {
  resetRepo(full);
  app.want = branch || null;
  loadLocal();
  try {
    const info = await api('repo', { repo: full });
    if (app.repo !== full) return;
    app.info = info;
    renderSession();
    if (!app.all) await loadRuns();
  } catch (error) {
    toast(error.message, true);
  }
}

function enterAll(orgs) {
  app.all = app.allOrgs = false;
  resetRepo(null);
  app.all = true;
  app.allOrgs = !!orgs;
  app.allRound = (app.allRound || 0) + 1;
  app.allRuns = new Map();
  app.allFlows = null;
  renderRepos();
  renderSession();
  renderRuns();
  remember();
  loadRuns().catch(error => toast(error.message, true));
  loadFlowsAll().catch(() => {});
}

function leaveAll() {
  app.all = app.allOrgs = false;
  app.allRound = (app.allRound || 0) + 1;
  app.more = null;
  app.allRuns = new Map();
  app.allFlows = null;
  app.runs = [];
  app.active = new Set();
  app.open.clear();
  app.details.clear();
}

async function loadFlowsAll() {
  const round = app.allRound;
  const list = allRepos();
  const found = new Map();
  for (let at = 0; at < list.length; at += ALL_BATCH) {
    for (const [repo, flows] of Object.entries(await api('workflowsAll', { repos: list.slice(at, at + ALL_BATCH) }))) found.set(repo, flows);
    if (!app.all || app.allRound !== round) return;
  }
  if (!app.all || app.allRound !== round) return;
  app.allFlows = found;
  renderSession();
}

const ALL_BATCH = 24;

const RUN_STATES = [
  ['queued', 'Queued', run => ['queued', 'waiting', 'pending', 'requested'].includes(run.status)],
  ['running', 'Running', run => run.status === 'in_progress'],
  ['succeeded', 'Succeeded', run => run.status === 'completed' && run.conclusion === 'success'],
  ['cancelled', 'Cancelled', run => run.status === 'completed' && run.conclusion === 'cancelled'],
  ['failed', 'Failed', run => run.status === 'completed' && ['failure', 'timed_out', 'startup_failure'].includes(run.conclusion)]
];

const newestFirst = (a, b) => String(b.created).localeCompare(String(a.created));

function runState() {
  return RUN_STATES.find(each => each[0] === app.status);
}

function shownRuns() {
  const state = runState();
  if (!state) return app.runs;
  const recent = app.all ? [...app.allRuns.values()].flat() : app.runs;
  const known = new Set(recent.map(run => run.id));
  const wanted = app.all ? new Set(allRepos()) : null;
  const older = (app.more && app.more.key === moreKey() ? app.more.runs : []).filter(run => !known.has(run.id) && (!wanted || wanted.has(run.repo)));
  return [...recent, ...older].filter(state[2]).sort(newestFirst).slice(0, 100);
}

function moreKey() {
  return [app.status, app.all ? `all ${app.allRound}` : app.repo, app.filter].join('|');
}

async function loadMore(force) {
  if (!runState() || (!app.all && !app.repo)) return;
  const key = moreKey();
  const age = Date.now() < app.watchUntil ? 7000 : 60000;
  if (!force && app.more && app.more.key === key && (app.more.busy || app.all || Date.now() - app.more.at < age)) return;
  const old = app.more && app.more.key === key ? app.more.runs : [];
  const more = { key, at: Date.now(), busy: true, runs: old };
  app.more = more;
  renderRuns();
  try {
    if (app.all) {
      const list = allRepos();
      const found = [];
      for (let at = 0; at < list.length; at += ALL_BATCH) {
        const result = await api('runsAll', { repos: list.slice(at, at + ALL_BATCH), status: app.status });
        if (app.more !== more || moreKey() !== key) return;
        found.push(...Object.values(result.runs).flat());
        if (!old.length) more.runs = [...found];
        renderRuns();
      }
      more.runs = found;
    } else {
      const found = await api('runs', { repo: app.repo, workflow: Number(app.filter) || 0, status: app.status });
      if (app.more !== more || moreKey() !== key) return;
      more.runs = found;
    }
  } finally {
    more.busy = false;
    if (app.more === more) renderRuns();
  }
}

function tookRuns(runs) {
  const before = app.active;
  app.runs = runs;
  app.active = new Set(runs.filter(run => run.status !== 'completed').map(run => run.id));
  if ($('auto-download').checked) {
    for (const run of runs) {
      if (before.has(run.id) && run.status === 'completed' && waiting(run).length) autoSave(run);
    }
  }
  return Promise.all(
    runs.filter(run => app.open.has(run.id) && (run.status !== 'completed' || !app.details.has(run.id) || app.details.get(run.id).live)).map(run => loadDetail(run))
  );
}

function allTicks() {
  const calls = allRepos().length * (2 + (runState() ? 1 + ({ queued: 4, failed: 3 }[app.status] || 1) : 0));
  return Math.max(15, Math.ceil((calls * 3600) / 1500 / 8));
}

function allRecent() {
  const since = Date.now() - 3 * 24 * 3600 * 1000;
  return allRepos()
    .map(repo => ({ repo, at: Math.max(0, ...(app.allRuns.get(repo) || []).map(run => Date.parse(run.created) || 0)) }))
    .filter(each => each.at > since)
    .sort((a, b) => b.at - a.at)
    .slice(0, 15)
    .map(each => each.repo);
}

async function loadRunsAll(only) {
  const round = app.allRound;
  const wanted = allRepos();
  const list = only ? only.filter(repo => wanted.includes(repo)) : wanted;
  const current = () => app.all && app.allRound === round;
  if (!only) {
    app.allLoading = app.allRuns.size === 0;
    app.allRead = 0;
  }
  if (app.allLoading) renderRuns();
  try {
    let at = 0;
    do {
      const part = list.slice(at, at + ALL_BATCH);
      const result = part.length ? await api('runsAll', { repos: part }) : { runs: {}, failed: {} };
      if (!current()) return;
      for (const [repo, runs] of Object.entries(result.runs)) app.allRuns.set(repo, runs);
      const now = allRepos();
      for (const repo of [...app.allRuns.keys()]) if (!now.includes(repo)) app.allRuns.delete(repo);
      at += ALL_BATCH;
      if (!only) app.allRead = Math.min(at, list.length);
      await tookRuns([...app.allRuns.values()].flat().sort(newestFirst).slice(0, 100));
      if (!current()) return;
      renderRuns();
    } while (at < list.length);
  } finally {
    if (current() && !only) app.allLoading = false;
  }
  if (!current()) return;
  renderRuns();
  if (!only) await loadMore(true);
}

async function reloadRepo() {
  const full = app.repo;
  const info = await api('repo', { repo: full });
  if (app.repo !== full) return;
  app.info = info;
  renderSession();
}

function renderBranches() {
  const info = app.info;
  const local = app.local && app.local.local ? app.local : null;
  const remote = info ? info.branches : [];
  const all = [...new Set([...remote, ...(local ? local.locals : [])])];
  if (info && app.want) {
    if (all.includes(app.want)) app.branch = app.want;
    app.want = null;
  }
  if (!app.branch || !all.includes(app.branch)) app.branch = info && all.includes(info.defaultBranch) ? info.defaultBranch : all[0] || null;
  if (info && app.branch) remember();
  const select = $('branch');
  fill(select, all.length
    ? all.map(name => h('option', { value: name, selected: name === app.branch }, !info || remote.includes(name) ? name : `${name} (not on GitHub yet)`))
    : h('option', { value: '' }, app.repo ? 'Loading' : 'Pick a repository'));
  select.disabled = !all.length;
}

function renderRunFilter() {
  const list = app.info && !app.all ? app.info.workflows : [];
  if (!list.some(workflow => String(workflow.id) === app.filter)) app.filter = '';
  const select = $('run-filter');
  fill(select,
    h('option', { value: '' }, 'All actions'),
    [...list].sort((a, b) => a.name.localeCompare(b.name)).map(workflow => h('option', { value: workflow.id, selected: String(workflow.id) === app.filter }, workflow.name))
  );
  select.disabled = !list.length;
}

function renderUnpushed() {
  const note = $('unpushed-note');
  const local = app.local && app.local.local ? app.local : null;
  const bits = [];
  if (local && local.ahead) bits.push(`${local.ahead} commit${local.ahead === 1 ? '' : 's'} not pushed`);
  if (local && local.files.length) bits.push(`${local.files.length}${local.more ? '+' : ''} changed file${local.files.length === 1 ? '' : 's'} not committed`);
  note.hidden = !bits.length;
  if (bits.length) note.textContent = `This PC has ${bits.join(' and ')} on ${local.branch || 'this copy'}. Runs use what is on GitHub, so push first if the run needs them.`;
}

function renderSession() {
  const info = app.info;
  fill($('repo-title'), app.repo
    ? [app.repo, info ? h('span', { class: 'tag' + (info.private ? '' : ' public') }, info.private ? 'Private: uses your Actions minutes' : 'Public: free minutes') : h('span', { class: 'muted' }, 'Loading')]
    : h('span', { class: 'muted' }, app.all ? 'Showing every repository. Choose an action below to start one.' : 'Pick a repository above.'));
  const session = app.state ? app.state.sessionWorkflow : '';
  const wanted = app.select || $('workflow').value || session;
  if (info || !app.repo) app.select = null;
  const others = info ? info.workflows.filter(workflow => workflow.file !== session).sort((a, b) => a.name.localeCompare(b.name)) : [];
  const elsewhere = app.all && app.allFlows
    ? [...app.allFlows.entries()].filter(([repo, list]) => repo !== app.repo && list.length).sort((a, b) => a[0].localeCompare(b[0])).map(([repo, list]) =>
        h('optgroup', { label: repo }, [...list].sort((a, b) => a.name.localeCompare(b.name)).map(workflow => h('option', { value: `${repo}::${workflow.file}` }, `${workflow.name} (${workflow.file})`))))
    : [];
  if (app.all && !app.repo) {
    fill($('workflow'), h('option', { value: '' }, app.allFlows ? (elsewhere.length ? 'Choose an action from any repository' : 'These repositories have no actions') : 'Reading every repository\'s actions'), elsewhere);
    renderBranches();
    renderRunFilter();
    renderUnpushed();
    renderInputs();
    return;
  }
  fill($('workflow'),
    h('option', { value: session, selected: wanted === session }, 'AEMU session (pick a platform below)'),
    others.length
      ? h('optgroup', { label: 'Already in this repository' }, others.map(workflow => h('option', { value: workflow.file, selected: wanted === workflow.file }, `${workflow.name} (${workflow.file})`)))
      : null,
    h('optgroup', { label: 'New' },
      h('option', { value: NEW_TEMPLATE, selected: wanted === NEW_TEMPLATE }, 'New action from a template'),
      h('option', { value: NEW_CODE, selected: wanted === NEW_CODE }, 'New action from code')
    ),
    elsewhere
  );
  renderBranches();
  renderRunFilter();
  renderUnpushed();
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
  const times = multiplier(version.runner);
  const cost = times > 1 ? ` On private repositories each minute here counts as ${times} base minutes.` : '';
  $('machine-note').textContent = `${where} a GitHub ${version.runner} machine.${cost}`;
  renderCost();
}

const RATES = { actions_linux: 0.006, actions_linux_arm: 0.005, actions_windows: 0.01, actions_windows_arm: 0.01, actions_macos: 0.062 };

function multiplier(runner) {
  const rates = (app.prices && app.prices.rates) || RATES;
  const arm = runner.endsWith('-arm');
  const sku = runner.startsWith('macos') ? 'actions_macos' : runner.startsWith('windows') ? (arm ? 'actions_windows_arm' : 'actions_windows') : arm ? 'actions_linux_arm' : 'actions_linux';
  const base = rates.actions_linux || RATES.actions_linux;
  return Math.round(((rates[sku] || RATES[sku]) / base) * 10) / 10;
}

function renderCost() {
  const box = $('cost');
  const choice = $('workflow').value;
  const session = app.state ? app.state.sessionWorkflow : '';
  let runner = '';
  if (choice === session) {
    const platform = PLATFORMS.find(item => item.id === $('platform').value);
    const version = platform && (platform.versions[$('version').selectedIndex] || platform.versions[0]);
    runner = version ? version.runner : '';
  } else if (choice === NEW_TEMPLATE) {
    runner = $('template-runner').value;
  }
  box.hidden = !runner;
  if (!runner) return;
  box.textContent = `Cost: ${multiplier(runner)}x`;
  const when = app.prices && app.prices.current && app.prices.fetched ? `GitHub's prices were last checked ${ago(new Date(app.prices.fetched).toISOString())}.` : "Using AEMU's built-in prices: GitHub's price list could not be read.";
  box.title = `Platform Cost Multiplier is the multiplier for additional cost of some platforms.\nOne minute on ${runner} uses ${multiplier(runner)} base (Linux) minutes.\n${when}`;
}

async function loadPrices() {
  try {
    app.prices = await api('prices');
  } catch (error) {
    return;
  }
  renderCost();
  const version = $('version');
  if (version.options.length) renderDevices();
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

async function freshSpec() {
  const file = $('workflow').value;
  const id = specKey(file);
  const had = app.specs.get(id);
  if (!had || !app.repo || !/\.ya?ml$/i.test(file)) return;
  let now;
  try {
    now = await api('workflow', { repo: app.repo, file, ref: $('branch').value });
  } catch {
    return;
  }
  if (app.specs.get(id) !== had || JSON.stringify(now) === JSON.stringify(had)) return;
  app.specs.set(id, now);
  if ($('workflow').value === file && specKey(file) === id) renderInputs();
}

const QUALITY_KBPS = { 360: 700, 480: 1200, 720: 2500, 1080: 5000 };

function liveWarning(family) {
  const fps = Number($('fps').value);
  const quality = Number($('quality').value);
  const notes = [];
  if (family === 'apple' && fps > 5) notes.push('Apple simulators can only be captured about 2 to 4 times a second for now, so a higher setting will not look smoother.');
  if (quality >= 1080 && fps > 10) notes.push('1080p above 10 frames a second is likely to stutter: GitHub\'s standard machines have no graphics card.');
  else if (quality >= 720 && fps >= 18) notes.push('720p at this rate is near the limit of GitHub\'s standard machines and may not hold.');
  if (quality >= 1080) notes.push('1080p needs a connection of about 5 Mbps.');
  return notes.join(' ');
}

function livePacked(spec) {
  return !!spec && !!spec.inputs && spec.inputs.some(input => input.name === 'aemu');
}

function liveCapable(spec) {
  return livePacked(spec) || (!!spec && !!spec.inputs && ['offer', 'session'].every(name => spec.inputs.some(input => input.name === name)));
}

const LIVE_BOXES = { 'live-on': ['live', 'Video of the screen'], 'shots-on': ['shots', 'Screenshots'], 'headless-on': ['headless', 'Headless recording'] };

async function liveAddWanted(id) {
  const file = $('workflow').value;
  const [key, label] = LIVE_BOXES[id];
  if (!(await liveAddAsk(file, label))) return;
  const pushed = await liveAddOpen(app.repo, file, $('branch').value);
  if (!pushed) return;
  if (!pushed.fresh && app.liveKeep) {
    app.liveKeep[key] = true;
    if (key === 'headless') app.liveKeep.live = true;
  }
  app.specs.clear();
  renderInputs();
  if (!pushed.fresh) for (const box of Object.keys(LIVE_BOXES)) $(box).dispatchEvent(new Event('change'));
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
  if ($('edit-action')) $('edit-action').disabled = !app.repo || !/\.ya?ml$/i.test(choice) || choice.includes('::') || choice === (app.state ? app.state.sessionWorkflow : '');
  const session = app.state ? app.state.sessionWorkflow : '';
  const isSession = choice === session;
  const isNew = choice === NEW_TEMPLATE || choice === NEW_CODE;
  const start = $('start');
  let message = '';

  $('session-inputs').hidden = !isSession;
  $('platform-block').hidden = !isSession;
  $('install-note').hidden = !(isSession && info && !info.sessionInstalled);
  $('new-template').hidden = choice !== NEW_TEMPLATE;
  $('new-code').hidden = choice !== NEW_CODE;
  $('workflow-inputs').hidden = isSession || isNew;
  const picked = isSession || isNew ? null : app.specs.get(specKey(choice));
  const canLive = isSession || liveCapable(picked);
  const liveBox = $('live-on');
  const needsAdd = !canLive && !isNew && !!picked && !!picked.startable && !!info && !!info.canPush;
  app.needsAdd = needsAdd;
  if (needsAdd && !app.liveKeep) {
    app.liveKeep = { live: liveBox.checked, shots: $('shots-on').checked, headless: $('headless-on').checked };
    for (const box of Object.keys(LIVE_BOXES)) $(box).checked = false;
  } else if (!needsAdd && app.liveKeep) {
    for (const [box, [key]] of Object.entries(LIVE_BOXES)) $(box).checked = app.liveKeep[key];
    app.liveKeep = null;
  }
  const locked = !canLive && !needsAdd;
  liveBox.disabled = locked;
  $('options-locked').hidden = canLive || isNew || (app.all && !app.repo);
  $('options-locked').textContent = needsAdd
    ? 'This action does not have AEMU\'s steps yet. Tick an option and AEMU shows you exactly what it would add to the action. Nothing changes until you commit and push it there.'
    : 'AEMU cannot show, record or photograph this action\'s screen, because it cannot add its steps to it: the action cannot be started by hand, or you may not change files in this repository. Downloading builds still works.';
  $('live-on-label').title = canLive
    ? 'Live video of the machine\'s screen. After Start, click Open screen to watch it and to tap and type. With Headless ticked it is recorded to the build instead.'
    : 'This action has no AEMU live view step, so its screen cannot be shown. The AEMU session and actions made for AEMU live view support it.';
  $('live-on-label').classList.toggle('off', locked);
  const showLive = canLive && liveBox.checked;
  $('live-settings').hidden = !showLive;
  $('quality-label').hidden = !showLive;
  const warning = showLive ? liveWarning(isSession ? pickedPlatform().family : /android/i.test(choice) ? 'android' : /ios|apple/i.test(choice) ? 'apple' : 'desktop') : '';
  $('live-warning').hidden = !warning;
  $('live-warning').textContent = warning;
  $('headless-on').disabled = locked;
  $('headless-label').classList.toggle('off', locked);
  const shotsBox = $('shots-on');
  shotsBox.disabled = locked;
  $('shots-on-label').classList.toggle('off', locked);
  $('shots-on-label').title = canLive
    ? 'Saves pictures of the screen while the action runs and returns them as a build. It works with or without the live video, and costs the machine very little.'
    : 'This action has no AEMU step, so AEMU cannot take pictures of its screen.';
  $('shots-every-label').hidden = !canLive || !shotsBox.checked;
  $('minutes').closest('label').hidden = livePacked(picked);
  $('live-settings').hidden = !canLive || !(liveBox.checked || shotsBox.checked);
  $('fps').closest('label').hidden = !showLive;
  $('app-options').hidden = isNew;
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
      const shown = liveCapable(spec) ? spec.inputs.filter(input => !['aemu', 'offer', 'session', 'minutes', 'fps', 'quality', 'shots', 'record', 'every_ms'].includes(input.name)) : spec.inputs;
      fill(box, shown.length ? shown.map(inputField) : h('p', { class: 'muted' }, 'This action has no options of its own.'));
    }
  }
  $('session-message').textContent = message;
  renderCost();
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

const STUN = ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'];
const lives = new Map();
let liveShown = null;

function liveFor(run) {
  for (const item of lives.values()) if (item.run === run) return item;
  return null;
}

function liveDraw() {
  const item = liveShown;
  if (!item) return;
  $('live-title').textContent = item.label;
  $('live-back').hidden = item.family !== 'android';
  $('live-home').hidden = item.family !== 'android';
  $('live-status').textContent = item.status;
  $('live-note').textContent = item.note;
  $('live-wait').textContent = item.wait;
  $('live-wait').hidden = item.playing;
  const screen = $('live-screen');
  if (screen.srcObject !== (item.stream || null)) screen.srcObject = item.stream || null;
  screen.hidden = !item.playing;
}

function screenState(item) {
  if (item.playing) return { text: 'Open screen', cls: 'screen-ready', title: 'The screen is up. Click to watch it.' };
  if (item.failed) return { text: 'Screen not available', cls: 'screen-failed', title: 'The screen could not be shown. Click to see why.' };
  return { text: 'Screen Starting', cls: 'screen-starting', title: 'The machine is still starting. You can open the screen now and wait there.' };
}

function screenPaint(button, state) {
  button.classList.remove('screen-ready', 'screen-starting', 'screen-failed', 'primary');
  button.classList.add(state.cls);
  button.title = state.title;
}

function liveSet(item, changes) {
  const before = screenState(item).cls;
  Object.assign(item, changes);
  if (liveShown === item) liveDraw();
  if (screenState(item).cls !== before && lives.has(item.session)) {
    renderOpenScreen();
    renderRuns();
  }
}

function liveEnd(item) {
  if (!item) return;
  clearTimeout(item.timer);
  if (item.dc) item.dc.onmessage = null;
  if (item.pc) item.pc.close();
  item.pc = null;
  item.dc = null;
  lives.delete(item.session);
  if (liveShown === item) {
    liveShown = null;
    $('live').hidden = true;
    $('live-screen').srcObject = null;
  }
  renderOpenScreen();
  renderRuns();
}

function liveSend(message, item) {
  const target = item || liveShown;
  if (target && target.dc && target.dc.readyState === 'open') target.dc.send(JSON.stringify(message));
}

async function liveOffer() {
  const video = await Promise.race([api('runnerTurn').catch(() => ({ servers: [] })), new Promise(done => setTimeout(() => done({ servers: [] }), 7000))]);
  const relays = (video.servers || []).map(each => ({ urls: each.urls, username: each.username, credential: each.credential }));
  const pc = new RTCPeerConnection({ iceServers: [{ urls: STUN }, ...relays] });
  const dc = pc.createDataChannel('aemu');
  dc.binaryType = 'arraybuffer';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const item = {
    session: [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join(''),
    repo: app.repo,
    pc,
    dc,
    run: 0,
    label: 'session',
    family: 'other',
    status: 'Starting',
    note: '',
    wait: 'Waiting for GitHub to start the machine. This usually takes under a minute.',
    playing: false,
    failed: false,
    relay: relays.length ? video.servers[0].runner : '',
    stream: null,
    quality: Number($('quality').value),
    mbps: 0,
    probe: null,
    timer: null,
    since: Date.now()
  };
  lives.set(item.session, item);
  pc.addTransceiver('video', { direction: 'recvonly' });
  pc.ontrack = event => {
    if (!lives.has(item.session)) return;
    liveSet(item, { stream: event.streams[0] || new MediaStream([event.track]) });
  };
  dc.onopen = () => liveSet(item, { status: 'Connected. Waiting for the first picture.', wait: 'Connected. The screen appears as soon as the device is up.' });
  dc.onclose = () => {
    if (!lives.has(item.session)) return;
    liveSet(item, { status: 'Disconnected.' });
    if (liveShown !== item || $('live').hidden) liveEnd(item);
  };
  dc.onmessage = event => liveMessage(item, event);
  pc.onconnectionstatechange = () => {
    if (!lives.has(item.session)) return;
    if (pc.connectionState === 'failed') {
      liveSet(item, { status: 'Could not connect.', playing: false, failed: true, wait: item.relay ? `No connection to the machine could be made from this network, even through the video relay on ${item.relay}. Check that the relay's ports are open on that server. The run continues and its pictures are saved as a build.` : 'A direct connection to the machine could not be made from this network. This is common on mobile data. To watch from networks like this one, turn on the video relay on a runner of your own: in AEMU open Settings, Runners, Monitor. The run continues and its pictures are saved as a build.' });
    }
  };
  await pc.setLocalDescription(await pc.createOffer());
  await new Promise(resolve => {
    if (pc.iceGatheringState === 'complete') return resolve();
    const timer = setTimeout(resolve, 4000);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(timer);
        resolve();
      }
    });
  });
  return { item, session: item.session, offer: btoa(JSON.stringify({ type: pc.localDescription.type, sdp: pc.localDescription.sdp, stun: STUN })) };
}

function liveOpen(item, label, family) {
  item.label = label;
  item.family = family;
  item.since = Date.now();
  liveWatch(item);
  renderOpenScreen();
}

function liveShow(item) {
  const target = item || [...lives.values()].pop();
  if (!target || !lives.has(target.session)) return;
  liveShown = target;
  liveDraw();
  $('live').hidden = false;
  $('live').focus();
}

function renderOpenScreen() {
  const button = $('open-screen');
  const open = [...lives.values()];
  button.hidden = !open.length;
  if (!open.length) return;
  if (open.length === 1) {
    const state = screenState(open[0]);
    button.textContent = `${state.text}: ${open[0].label}`;
    return void screenPaint(button, state);
  }
  const ready = open.filter(item => item.playing).length;
  const starting = open.filter(item => !item.playing && !item.failed).length;
  if (ready) {
    button.textContent = `Open a screen (${ready} of ${open.length} ready)`;
    screenPaint(button, { cls: 'screen-ready', title: 'At least one screen is up. Click to choose one.' });
  } else if (starting) {
    button.textContent = `Screens Starting (${open.length})`;
    screenPaint(button, { cls: 'screen-starting', title: 'The machines are still starting. You can open a screen now and wait there.' });
  } else {
    button.textContent = `Screens not available (${open.length})`;
    screenPaint(button, { cls: 'screen-failed', title: 'The screens could not be shown. Click to see why.' });
  }
}

function liveWatch(item) {
  clearTimeout(item.timer);
  item.timer = setTimeout(async () => {
    if (!lives.has(item.session) || !item.pc) return;
    if (Date.now() - item.since > 15 * 60 * 1000) {
      return void liveSet(item, { status: 'The machine never answered.', failed: true, wait: 'The machine did not answer within 15 minutes. Check the run in the list.' });
    }
    let found = null;
    try {
      found = await api('answer', { repo: item.repo, session: item.session });
    } catch (error) {
      found = null;
    }
    if (!lives.has(item.session) || !item.pc) return;
    if (found && found.ready && found.answer) {
      item.run = found.run || 0;
      renderRuns();
      liveSet(item, { status: 'Connecting', wait: 'The machine is up. Connecting to it.' });
      try {
        await item.pc.setRemoteDescription(found.answer);
      } catch (error) {
        liveSet(item, { status: 'Could not connect.', failed: true, wait: `The connection details were not accepted: ${error.message}` });
      }
      return;
    }
    if (found && found.ready && found.failed) {
      return void liveSet(item, { status: 'Live view is off for this run.', failed: true, wait: 'The machine could not set up the live view. The run continues and its pictures are saved as a build.' });
    }
    liveWatch(item);
  }, 4000);
}

function liveMessage(item, event) {
  if (typeof event.data !== 'string') {
    const probe = item.probe;
    if (!probe) return;
    probe.got += event.data.byteLength;
    if (probe.got < probe.want) return;
    item.probe = null;
    const seconds = Math.max(0.02, (performance.now() - probe.at) / 1000);
    item.mbps = (probe.want * 8) / seconds / 1e6;
    const need = QUALITY_KBPS[item.quality] || 2500;
    const room = Math.floor(item.mbps * 700);
    if (room < need) {
      liveSend({ t: 'cap', kbps: Math.max(150, room) }, item);
      liveSet(item, { note: `Your connection to this machine measured about ${item.mbps.toFixed(1)} Mbps, so AEMU lowered the picture bitrate to fit. A lower Quality setting will look cleaner.` });
    }
    return;
  }
  let message;
  try {
    message = JSON.parse(event.data);
  } catch (error) {
    return;
  }
  if (message.t === 'probe') {
    item.probe = { want: message.n, got: 0, at: performance.now() };
  } else if (message.t === 'stats') {
    const left = Math.max(0, message.left || 0);
    const speed = item.mbps ? ` · link about ${item.mbps >= 20 ? 'over 20' : item.mbps.toFixed(1)} Mbps` : '';
    liveSet(item, {
      status: `Live · ${message.fps} of ${message.want} fps · ${message.w}×${message.h}${speed} · ${left > 2700 ? 'until the action ends' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left`}`,
      note: item.note.startsWith('Waiting for the screen') ? '' : item.note,
      playing: true,
      failed: false
    });
  } else if (message.t === 'note') {
    liveSet(item, { note: message.s });
  }
}

function livePoint(event) {
  const box = $('live-screen').getBoundingClientRect();
  return { x: Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)), y: Math.min(1, Math.max(0, (event.clientY - box.top) / box.height)) };
}

let liveDown = null;
$('live-screen').addEventListener('pointerdown', event => {
  event.preventDefault();
  $('live').focus();
  liveDown = { ...livePoint(event), at: Date.now() };
  $('live-screen').setPointerCapture(event.pointerId);
});
$('live-screen').addEventListener('pointerup', event => {
  if (!liveDown) return;
  const from = liveDown;
  const to = livePoint(event);
  liveDown = null;
  if (Math.hypot(to.x - from.x, to.y - from.y) < 0.02) liveSend({ t: 'tap', x: from.x, y: from.y });
  else liveSend({ t: 'swipe', x: from.x, y: from.y, x2: to.x, y2: to.y, ms: Math.min(3000, Math.max(80, Date.now() - from.at)) });
});
$('live').addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const named = { Enter: 'enter', Backspace: 'backspace', Tab: 'tab', Escape: 'escape' }[event.key];
  if (named) {
    event.preventDefault();
    liveSend({ t: 'key', k: named });
  } else if (event.key.length === 1) {
    event.preventDefault();
    liveSend({ t: 'text', s: event.key });
  }
});
$('live-back').addEventListener('click', () => liveSend({ t: 'key', k: 'back' }));
$('live-home').addEventListener('click', () => liveSend({ t: 'key', k: 'home' }));
$('live-stop').addEventListener('click', async () => {
  if (!(await ask('Stop this session now? The machine shuts down and stops using minutes.', 'Stop session'))) return;
  liveSend({ t: 'stop' });
  if (liveShown) liveSet(liveShown, { status: 'Stopping' });
});
$('live-close').addEventListener('click', () => {
  const item = liveShown;
  $('live').hidden = true;
  if (item && (!item.dc || item.dc.readyState !== 'open')) liveEnd(item);
  else liveShown = null;
});
$('open-screen').addEventListener('click', event => {
  const open = [...lives.values()];
  if (open.length <= 1) return void liveShow(open[0]);
  popMenu(event, open.map(item => [item.label, () => liveShow(item)]));
});

async function start(button) {
  await guard(button, async () => {
    const choice = $('workflow').value;
    if (choice === NEW_TEMPLATE) return void (await addAction(templateAction()));
    if (choice === NEW_CODE) return void (await addAction(codeAction()));

    const inputs = {};
    let tries = 1;
    const chosen = choice === app.state.sessionWorkflow ? null : app.specs.get(specKey(choice));
    const packed = livePacked(chosen);
    if (choice === app.state.sessionWorkflow) {
      Object.assign(inputs, sessionInputs());
      inputs.mode = $('live-on').checked || $('shots-on').checked ? 'stream' : 'headless';
      inputs.record = $('live-on').checked && $('headless-on').checked ? '1' : '0';
      inputs.shots = $('shots-on').checked ? $('shots-every').value : '0';
      inputs.minutes = String(Math.min(30, Math.max(1, parseInt($('minutes').value, 10) || 1)));
      inputs.script_b64 = app.script ? encodeScript(app.script.text) : '';
      inputs.script_kind = app.script && /\.ps1$/i.test(app.script.name) ? 'ps1' : 'sh';
      inputs.fps = $('fps').value;
      inputs.quality = $('quality').value;
      if (!app.info.sessionInstalled) {
        const verb = app.info.sessionOutdated ? 'update' : 'add';
        if (!(await ask(`AEMU will ${verb} .github/workflows/${choice} on ${app.info.defaultBranch} of ${app.repo}, then start the session.`, app.info.sessionOutdated ? 'Update and start' : 'Add and start'))) return;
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
    const other = choice !== app.state.sessionWorkflow && liveCapable(app.specs.get(specKey(choice)));
    if (packed) {
      inputs.fps = $('fps').value;
      inputs.quality = $('quality').value;
      inputs.shots = $('shots-on').checked ? $('shots-every').value : '0';
      inputs.record = $('live-on').checked && $('headless-on').checked ? '1' : '0';
      tries = 4;
    } else if (other) {
      const names = app.specs.get(specKey(choice)).inputs.map(input => input.name);
      if (names.includes('minutes')) inputs.minutes = String(Math.min(30, Math.max(1, parseInt($('minutes').value, 10) || 1)));
      if (names.includes('fps')) inputs.fps = $('fps').value;
      if (names.includes('quality')) inputs.quality = $('quality').value;
      if (names.includes('shots')) inputs.shots = $('shots-on').checked ? $('shots-every').value : '0';
      if (names.includes('record')) inputs.record = $('live-on').checked && $('headless-on').checked ? '1' : '0';
    }
    const watch = $('live-on').checked && !$('headless-on').checked && (other || choice === app.state.sessionWorkflow);
    let made = null;
    if (watch) {
      made = await liveOffer();
      inputs.session = made.session;
      inputs.offer = made.offer;
    }
    try {
      await dispatch({ repo: app.repo, workflow: choice, ref: $('branch').value, inputs, pack: packed }, tries);
    } catch (error) {
      if (made) liveEnd(made.item);
      throw error;
    }
    const shownName = $('workflow').selectedOptions[0] ? $('workflow').selectedOptions[0].textContent : choice;
    if (made) liveOpen(made.item, other ? shownName : inputs.label, other ? (/android/i.test(choice) ? 'android' : 'other') : inputs.family);
    toast(watch ? 'Started. The screen button turns green when the screen is up; you can click it before then to wait there.' : 'Started. The run appears in the list within a few seconds.');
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
  if (app.all) return loadRunsAll();
  if (!app.repo) return;
  const full = app.repo;
  const runs = await api('runs', { repo: full, workflow: Number(app.filter) || 0 });
  if (app.repo !== full || app.all) return;
  await tookRuns(runs);
  renderRuns();
  await loadMore();
}

async function loadDetail(run) {
  const detail = await api('run', { repo: run.repo || app.repo, id: run.id });
  detail.live = run.status !== 'completed';
  for (const job of detail.jobs || []) job.repo = run.repo || app.repo;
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

function waiting(run) {
  return (run.artifacts || []).filter(artifact => !artifact.expired && !app.saved.has(artifact.id));
}

async function saveRun(run) {
  let total = 0;
  for (const artifact of waiting(run)) {
    const result = await api('download', { repo: run.repo || app.repo, id: artifact.id, name: artifact.name });
    app.saved.set(artifact.id, result.file);
    total += result.size;
  }
  return total;
}

function autoSave(run) {
  const count = waiting(run).length;
  saveRun(run)
    .then(total => toast(`Downloaded ${count === 1 ? 'the build' : `${count} builds`} from ${run.name} (${size(total)}).`))
    .catch(error => toast(`Could not download the build from ${run.name}: ${error.message}`, true))
    .finally(renderRuns);
}

function runButton(run) {
  const list = run.artifacts || [];
  if (!list.length) return null;
  const live = list.filter(artifact => !artifact.expired);
  if (!live.length) return h('button', { disabled: true, title: 'GitHub has deleted this build' }, 'Build expired');
  const left = waiting(run);
  if (list.length > 1) {
    return h('button', {
      class: left.length ? 'primary' : '',
      'aria-haspopup': 'menu',
      onclick: event => {
        event.stopPropagation();
        openBuilds(event.target, run);
      }
    }, `Builds (${list.length}) \u25BE`);
  }
  if (!left.length) {
    return h('button', {
      onclick: event => {
        event.stopPropagation();
        guard(event.target, () => api('reveal', { file: app.saved.get(live[0].id) }));
      }
    }, 'Show in folder');
  }
  return h('button', {
    class: 'primary',
    title: left.map(artifact => `${artifact.name} (${size(artifact.size)})`).join('\n'),
    onclick: event => {
      event.stopPropagation();
      guard(event.target, async () => {
        event.target.textContent = 'Downloading';
        try {
          const total = await saveRun(run);
          toast(`Saved ${left.length === 1 ? left[0].name : `${left.length} builds`} (${size(total)}).`);
        } finally {
          renderRuns();
        }
      });
    }
  }, left.length > 1 ? `Download ${left.length} builds` : 'Download build');
}

function drawBuilds() {
  const menu = $('menu');
  const run = shownRuns().find(item => `builds-${item.id}` === menu.dataset.name);
  if (!run) return closeMenu();
  const left = waiting(run);
  fill(menu,
    h('button', {
      class: 'all',
      disabled: !left.length,
      onclick: event =>
        guard(event.target, async () => {
          event.target.textContent = 'Downloading';
          try {
            const total = await saveRun(run);
            toast(`Saved ${plural(left.length, 'build')} (${size(total)}).`);
          } finally {
            renderRuns();
          }
        })
    }, left.length ? 'Download all' : 'All downloaded'),
    h('hr'),
    run.artifacts.map(renderArtifact)
  );
}

function openBuilds(button, run) {
  const menu = $('menu');
  const name = `builds-${run.id}`;
  if (!menu.hidden && menu.dataset.name === name) return closeMenu();
  closeMenu();
  menu.dataset.name = name;
  menu.classList.add('builds');
  drawBuilds();
  menu.hidden = false;
  const box = button.getBoundingClientRect();
  const width = menu.offsetWidth;
  const height = menu.offsetHeight;
  menu.style.left = `${Math.max(8, Math.min(box.right - width, window.innerWidth - width - 8))}px`;
  menu.style.top = `${box.bottom + height + 12 > window.innerHeight ? Math.max(8, box.top - height - 4) : box.bottom + 4}px`;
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
              const result = await api('download', { repo: artifact.repo || app.repo, id: artifact.id, name: artifact.name });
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

function stepLogs(job, text) {
  const steps = job.steps.filter(step => step.started && step.conclusion !== 'skipped');
  const parts = new Map(steps.map(step => [step.number, []]));
  if (!steps.length) return parts;
  let at = 0;
  for (const line of text.split('\n')) {
    const stamp = /^\uFEFF?(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)[\d.]*Z /.exec(line);
    if (stamp) {
      const second = Date.parse(`${stamp[1]}Z`);
      const body = line.slice(stamp[0].length);
      let marked = /^##\[group\]Run |^Post job cleanup|^Cleaning up orphan processes/.test(body);
      while (at + 1 < steps.length) {
        const next = Date.parse(steps[at + 1].started);
        const ended = steps[at].ended ? Date.parse(steps[at].ended) : next;
        if (second < next) break;
        if (second > ended) at++;
        else if (marked) {
          at++;
          marked = false;
        } else break;
      }
    }
    parts.get(steps[at].number).push(line);
  }
  return parts;
}

async function loadStepLog(job) {
  if (app.jobLogs.has(job.id)) return;
  app.jobLogs.set(job.id, { loading: true });
  try {
    const log = await api('jobLog', { repo: job.repo || app.repo, job: job.id });
    if (log.ready) app.jobLogs.set(job.id, { parts: stepLogs(job, log.text), cut: log.cut });
    else app.jobLogs.set(job.id, { none: true });
  } catch (error) {
    app.jobLogs.set(job.id, { failed: error.message });
  }
  renderRuns();
}

function renderStep(run, job, step) {
  if (!app.stepOpen) Object.assign(app, { stepOpen: new Set(), jobLogs: new Map() });
  const key = `${job.id}|${step.number}`;
  const open = app.stepOpen.has(key);
  const skipped = step.conclusion === 'skipped';
  const head = h('button', {
    class: 'step-head',
    disabled: skipped,
    'aria-expanded': String(open),
    title: skipped ? 'This step was skipped, so it has no output.' : open ? 'Hide this step\'s output.' : 'Show this step\'s output.',
    onclick: () => {
      if (open) app.stepOpen.delete(key); else app.stepOpen.add(key);
      if (app.stepScroll) app.stepScroll.delete(key);
      if (!open && job.status === 'completed') loadStepLog(job);
      renderRuns();
    }
  }, h('span', { class: 'step-fold' }, skipped ? '' : open ? '▾' : '▸'), dot(step), h('span', { class: 'step-name' }, step.name), h('span', { class: 'muted step-time' }, step.started && step.ended && !skipped ? consoleSpan(step.started, step.ended) : ''));
  if (!open) return h('li', { class: 'step' }, head);
  const log = app.jobLogs.get(job.id);
  let body;
  if (job.status !== 'completed') body = h('div', { class: 'muted step-note' }, 'GitHub hands over a job\'s output only when the whole job has finished. It appears here then.');
  else if (!log || log.loading) {
    if (!log) loadStepLog(job);
    body = h('div', { class: 'muted step-note' }, 'Loading the output');
  } else if (log.failed) body = h('div', { class: 'error step-note' }, log.failed);
  else if (log.none) body = h('div', { class: 'muted step-note' }, 'GitHub has no output for this job. That happens when a job is cancelled or skipped before it does anything.');
  else {
    const lines = log.parts.get(step.number) || [];
    const kept = app.stepScroll || (app.stepScroll = new Map());
    const box = lines.length ? h('pre', { class: 'console-log step-log', onscroll: event => kept.set(key, event.target.scrollTop) }, consoleLines(lines.join('\n'))) : null;
    if (box && kept.get(key)) requestAnimationFrame(() => { box.scrollTop = kept.get(key); });
    body = box
      ? box
      : h('div', { class: 'muted step-note' }, log.cut ? 'This step\'s output is not shown: the job\'s log is very long, and AEMU keeps only the last part. Open the run on GitHub to see it.' : 'This step wrote no output.');
  }
  return h('li', { class: 'step open' }, head, body);
}

function renderRunBody(run) {
  const detail = app.details.get(run.id);
  if (!detail) return h('div', { class: 'run-body muted' }, 'Loading');
  return h('div', { class: 'run-body' },
    detail.jobs.map(job =>
      h('ul', { class: 'steps' },
        h('li', null, dot(job), h('strong', null, job.name), h('span', { class: 'muted' }, job.runner || '')),
        job.steps.map(step => renderStep(run, job, step))
      )
    ),
    detail.artifacts.length
      ? detail.artifacts.map(renderArtifact)
      : h('div', { class: 'muted' }, run.status === 'completed' ? 'This run produced no builds.' : 'Builds appear here when the run finishes.')
  );
}

function trayText() {
  if (!app.state || !app.state.signedIn) return 'AEMU\nNot signed in';
  if (!app.repo) return 'AEMU\nNo repository chosen';
  const done = app.runs.filter(run => run.status === 'completed');
  const good = done.filter(run => run.conclusion === 'success').length;
  const bad = done.filter(run => ['failure', 'timed_out', 'startup_failure'].includes(run.conclusion)).length;
  const name = app.repo.split('/')[1].slice(0, 40);
  return `AEMU: ${name}\nRunning: ${app.runs.length - done.length}\nDone: ${done.length} (${good} ok, ${bad} failed)`;
}

function updateTray() {
  if (!tauri) return;
  const text = trayText();
  if (text === app.trayText) return;
  app.trayText = text;
  tauri.invoke('tray', { text }).catch(() => {});
}

async function cancelRun(run) {
  if (!(await ask(`Cancel "${run.name}"? It stops on GitHub and cannot be resumed.`, 'Cancel run'))) return;
  await api('cancel', { repo: run.repo || app.repo, id: run.id });
  toast('Cancelling. GitHub takes a few seconds to stop the run.');
  app.watchUntil = Date.now() + 60000;
  setTimeout(() => loadRuns().catch(() => {}), 3000);
}

async function rerunRun(run, failed) {
  await api('rerun', { repo: run.repo || app.repo, id: run.id, failed });
  toast(failed ? 'Running the failed jobs again.' : 'Running it again.');
  app.watchUntil = Date.now() + 60000;
  setTimeout(() => loadRuns().catch(() => {}), 3000);
}

function popMenu(event, items, over) {
  event.preventDefault();
  event.stopPropagation();
  if (over) closeSubmenu();
  else closeMenu();
  const menu = $(over ? 'submenu' : 'menu');
  menu.dataset.name = 'context';
  fill(menu, items.filter(item => item !== false).map(item =>
    item
      ? h('button', { role: 'menuitem', disabled: !!item[2], onclick: () => { if (over) closeSubmenu(); else closeMenu(); guard(null, item[1]); } }, item[0])
      : h('hr')
  ));
  menu.hidden = false;
  menu.style.left = `${Math.max(8, Math.min(event.clientX, window.innerWidth - menu.offsetWidth - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(event.clientY, window.innerHeight - menu.offsetHeight - 8))}px`;
}

async function copyText(text, what) {
  try {
    await navigator.clipboard.writeText(text);
    toast(`${what} copied.`);
  } catch (error) {
    toast('Could not copy.', true);
  }
}

function runMenu(event, run) {
  const left = waiting(run);
  const saved = (run.artifacts || []).find(artifact => app.saved.has(artifact.id));
  popMenu(event, [
    liveFor(run.id) ? [screenState(liveFor(run.id)).text, () => liveShow(liveFor(run.id))] : false,
    ['Download builds', async () => { const total = await saveRun(run); toast(`Saved ${plural(left.length, 'build')} (${size(total)}).`); renderRuns(); }, !left.length],
    ['Show downloaded build in folder', () => api('reveal', { file: app.saved.get(saved.id) }), !saved],
    null,
    ['Console', () => openConsole(run)],
    ['View on GitHub', () => openExternal(run.url)],
    ['Copy link', () => copyText(run.url, 'Link')],
    null,
    ['Run again', () => rerunRun(run, false), run.status !== 'completed'],
    ['Run failed jobs again', () => rerunRun(run, true), run.status !== 'completed' || !['failure', 'timed_out', 'cancelled'].includes(run.conclusion)],
    ['Cancel run', () => cancelRun(run), run.status === 'completed']
  ]);
}

function fileMenu(event, file) {
  const open = what => () => api('gitOpen', { repo: app.repo, what, file: file.path });
  const gone = file.status === 'deleted';
  popMenu(event, [
    ['Open in default editor', open('file'), gone],
    app.state.notepadPlus ? ['Open in Notepad++', open('npp'), gone] : false,
    ['Show in Explorer', open('reveal'), gone],
    ['Copy path', () => copyText(file.path, 'Path')],
    ['Copy full path', () => copyText(`${localCopy().path.replace(/[\\/]$/, '')}/${file.path}`, 'Path'), !localCopy()],
    null,
    ['Add to .gitignore', async () => { await api('gitOpen', { repo: app.repo, what: 'ignore', file: file.path }); await afterGit(); }],
    /\.[^./\\]+$/.test(file.path) ? [`Ignore all ${file.path.match(/\.[^./\\]+$/)[0]} files`, async () => { await api('gitOpen', { repo: app.repo, what: 'ignoreExt', file: file.path }); await afterGit(); }] : false,
    ['Discard changes', () => discard([file.path]), localCopy() && localCopy().busy]
  ]);
}

function commitMenu(event, commit) {
  const local = localCopy();
  const latest = app.history.length && app.history[0].sha === commit.sha;
  const others = local ? local.locals.filter(name => name !== local.branch) : [];
  const done = async text => { toast(text); await afterGit(); await loadHistory(false); };
  popMenu(event, [
    ['Revert this commit', () => revertCommit(commit)],
    ['Cherry-pick onto another branch', async () => {
      const target = await ask(`Copy "${commit.summary}" onto which branch? AEMU switches to that branch first.`, 'Cherry-pick', { options: others });
      if (!target) return;
      await switchBranch(target);
      if (localCopy() && localCopy().branch !== target) return;
      merged(await api('gitCherryPick', { repo: app.repo, sha: commit.sha }), `Copied onto ${target}.`);
      await afterGit();
    }, !others.length],
    null,
    ['Create a branch from this commit', async () => {
      const name = await ask('Name for the new branch:', 'Create branch', { input: '' });
      if (!name) return;
      await api('gitBranchAt', { repo: app.repo, sha: commit.sha, name });
      await done(`Created and switched to ${name}.`);
    }],
    ['Create a tag', async () => {
      const name = await ask('Name for the tag:', 'Create tag', { input: '' });
      if (!name) return;
      await api('gitTag', { repo: app.repo, sha: commit.sha, name });
      toast(`Tagged as ${name}. Tags are not pushed by AEMU yet.`);
    }],
    ['Check out this commit', async () => {
      if (!(await ask(`Look at the files as they were at "${commit.summary}"? You leave the branch until you pick one again in the Branch dropdown.`, 'Check out'))) return;
      await api('gitCheckoutCommit', { repo: app.repo, sha: commit.sha });
      await done('Checked out that commit. Pick a branch to go back.');
    }],
    ['Reset to this commit', async () => {
      if (!(await ask(`Take back every commit after "${commit.summary}"? Their changes stay in your files as uncommitted changes. Only works for commits that are not on GitHub yet.`, 'Reset'))) return;
      await api('gitReset', { repo: app.repo, sha: commit.sha });
      await done('Reset. The later changes are now uncommitted.');
    }, latest],
    latest ? ['Change this commit\'s message', async () => {
      const summary = await ask('New summary for the latest commit:', 'Change', { input: commit.summary });
      if (!summary) return;
      await api('gitAmend', { repo: app.repo, summary });
      await done('Message changed.');
    }, !commit.unpushed] : false,
    latest ? ['Squash into the commit before it', async () => {
      if (!(await ask('Combine the latest commit with the one before it into a single commit? Both must not be on GitHub yet.', 'Squash'))) return;
      await api('gitSquash', { repo: app.repo });
      await done('Squashed into one commit.');
    }, !commit.unpushed || app.history.length < 2] : false,
    null,
    ['Copy commit ID', () => copyText(commit.sha, 'Commit ID')],
    ['View on GitHub', () => openExternal(`${app.info.url}/commit/${commit.sha}`), !app.info || commit.unpushed]
  ]);
}

function renderRuns() {
  updateTray();
  if (!$('menu').hidden && ($('menu').dataset.name || '').startsWith('builds-')) drawBuilds();
  const list = $('run-list');
  if (!app.repo && !app.all) return fill(list, h('li', { class: 'muted plain' }, 'Pick a repository to see its runs.'));
  const shown = shownRuns();
  const state = runState();
  const total = app.all ? allRepos().length : 0;
  const reading = app.all && app.allLoading
    ? `Reading the runs of ${plural(total, 'repository').replace(/ys$/, 'ies')}${app.allRead ? ` (${app.allRead} done)` : ''}`
    : state && app.more && app.more.busy && !shown.length ? `Looking for ${state[1].toLowerCase()} runs` : '';
  if (!shown.length) {
    const where = app.all ? ' in any of these repositories' : app.filter ? ' of this action' : '';
    return fill(list, h('li', { class: 'muted plain' }, reading || (state ? `No ${state[1].toLowerCase()} runs${where}.` : `No runs${app.all ? ' yet' : ''}${where}${app.all ? '' : ' yet'}.`)));
  }
  fill(list,
    reading ? h('li', { class: 'muted plain' }, reading) : null,
    shown.map(run =>
      h('li', null,
        h('div', { class: 'run-head', onclick: () => toggleRun(run), oncontextmenu: event => runMenu(event, run) },
          dot(run),
          h('div', { class: 'run-title' },
            h('div', null, run.name),
            h('div', { class: 'muted' }, `${app.all && run.repo ? `${app.allOrgs ? run.repo : run.repo.split('/').pop()} · ` : ''}${statusWord(run)} · ${run.workflow} · ${run.branch || ''} · ${ago(run.created)}`)
          ),
          runButton(run),
          liveFor(run.id)
            ? h('button', { class: screenState(liveFor(run.id)).cls, title: screenState(liveFor(run.id)).title, onclick: event => { event.stopPropagation(); liveShow(liveFor(run.id)); } }, screenState(liveFor(run.id)).text)
            : null,
          h('button', { title: 'Shows this run\'s jobs and steps as they happen, and each job\'s console text when it finishes. Works with any action.', onclick: event => { event.stopPropagation(); openConsole(run); } }, 'Console'),
          run.status !== 'completed'
            ? h('button', {
                title: 'Stops this run on GitHub so it stops using minutes.',
                onclick: event => {
                  event.stopPropagation();
                  guard(event.target, () => cancelRun(run));
                }
              }, 'Cancel')
            : null,
          h('a', { class: 'button', href: run.url, target: '_blank', rel: 'noopener', onclick: event => event.stopPropagation() }, 'GitHub')
        ),
        app.open.has(run.id) ? renderRunBody(run) : null
      )
    )
  );
}

const MARKS = { new: ['A', 'New file'], modified: ['M', 'Changed'], deleted: ['D', 'Deleted'], conflicted: ['!', 'Has conflicts'] };

function localCopy() {
  return app.local && app.local.local ? app.local : null;
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function mark(file) {
  const [letter, title] = MARKS[file.status] || MARKS.modified;
  return h('span', { class: 'mark ' + file.status, title }, letter);
}

function setTab(tab) {
  app.tab = tab;
  for (const name of ['sessions', 'schedule', 'repo']) {
    $(`tab-${name}`).classList.toggle('on', tab === name);
    $(`tab-${name}`).setAttribute('aria-selected', String(tab === name));
    $(`${name}-view`).hidden = tab !== name;
  }
  $('action-buttons').hidden = tab !== 'sessions';
  if (tab === 'repo') return void loadLocal();
  if (tab === 'schedule') scheduleShow();
  if (app.info && !app.info.branches.includes(app.branch)) app.branch = null;
  renderBranches();
  renderInputs();
}

function pcKnown() {
  return (app.pcRepos || [])
    .map(item => ({ ...item, found: (app.repos || []).find(repo => repo.full.toLowerCase() === item.repo) }))
    .filter(item => item.found)
    .sort((a, b) => a.found.full.localeCompare(b.found.full));
}

function pcMarks(item) {
  return h('span', { class: 'pc-marks' },
    item.changes ? h('span', { class: 'pc-dot', title: `${item.changes} changed ${item.changes === 1 ? 'file' : 'files'} not committed`, 'aria-label': 'Has changes' }) : null,
    item.ahead ? h('span', { class: 'pc-arrow', title: `${item.ahead} to push` }, `\u2191${item.ahead}`) : null,
    item.behind ? h('span', { class: 'pc-arrow', title: `${item.behind} to pull` }, `\u2193${item.behind}`) : null
  );
}

function pcSync() {
  const button = $('pc-repos');
  if (!button) return;
  const known = pcKnown();
  const current = known.find(item => item.found.full === app.repo);
  fill(button,
    h('span', { class: 'pc-name' }, current ? current.found.full : !app.pcRepos ? 'Looking on this PC' : known.length ? 'Choose a repository on this PC' : 'No repositories on this PC yet'),
    current ? pcMarks(current) : null
  );
  button.disabled = !known.length;
  for (const id of ['commit-all', 'push-all', 'pull-all']) $(id).disabled = !known.length || !!app.allGit;
  if (!$('menu').hidden && $('menu').dataset.name === 'pc') pcOpen(true);
}

async function loadPcRepos(refresh) {
  if (!app.state || !app.state.signedIn) return;
  if (refresh) {
    if (app.pcBusy) return;
    app.pcBusy = true;
    app.pcFetched = Date.now();
  }
  try {
    app.pcRepos = await api('gitLocal', { refresh: !!refresh });
  } catch (error) {
    app.pcRepos = app.pcRepos || [];
  } finally {
    if (refresh) app.pcBusy = false;
  }
  pcSync();
}

const ALL_GIT = {
  commit: {
    button: 'commit-all', name: 'Commit', one: 'commit', done: 'Committed', none: 'Nothing to commit in any repository on this PC.',
    skip: item => item.changes && item.busy ? 'a merge is waiting' : item.changes && !item.branch ? 'not on a branch' : '',
    wants: item => item.changes > 0,
    note: item => plural(item.changes, 'file'),
    run: (item, summary) => api('gitCommit', { repo: item.found.full, summary, all: true })
  },
  push: {
    button: 'push-all', name: 'Push', one: 'push', done: 'Pushed', none: 'Nothing to push in any repository on this PC.',
    skip: item => !item.ahead ? '' : !item.branch ? 'not on a branch' : item.found.canPush === false ? 'you cannot push to it' : item.unread ? `GitHub could not be checked: ${item.unread}` : item.gone ? `${item.branch} was deleted on GitHub` : item.behind ? 'pull it first' : '',
    wants: item => item.ahead > 0,
    note: item => `${plural(item.ahead, 'commit')} on ${item.branch}${item.upstream ? '' : ', a new branch on GitHub'}`,
    run: item => api('gitPush', { repo: item.found.full })
  },
  pull: {
    button: 'pull-all', name: 'Pull', one: 'pull', done: 'Pulled', none: 'Nothing to pull in any repository on this PC.',
    skip: item => item.unread ? `GitHub could not be checked: ${item.unread}` : item.behind && item.busy ? 'a merge is waiting' : '',
    wants: item => item.behind > 0,
    note: item => `${plural(item.behind, 'commit')} on ${item.branch}${item.ahead ? `, merged with your ${item.ahead}` : ''}`,
    run: item => api('gitPull', { repo: item.found.full })
  }
};

const repositories = count => `${count} ${count === 1 ? 'repository' : 'repositories'}`;

async function allGit(kind) {
  const act = ALL_GIT[kind];
  const summary = $('all-summary').value.trim();
  if (app.allGit) return;
  if (kind === 'commit' && !summary) {
    $('all-summary').focus();
    toast('Write a summary first. Commit all uses it for every repository.', true);
    return;
  }
  const button = $(act.button);
  app.allGit = kind;
  pcSync();
  try {
    button.textContent = 'Checking';
    app.pcRepos = await api('gitLocal', { refresh: kind !== 'commit', exact: kind === 'commit' });
    button.textContent = `${act.name} all`;
    if (kind !== 'commit') app.pcFetched = Date.now();
    pcSync();
    const known = pcKnown();
    const left = known.map(item => [item, act.skip(item)]).filter(each => each[1]);
    const ready = known.filter(item => act.wants(item) && !act.skip(item));
    const skipped = left.length ? `Left out:\n${left.map(([item, why]) => `${item.found.full}: ${why}`).join('\n')}` : '';
    if (!ready.length) {
      if (skipped) await ask(`Nothing to ${act.one} now.\n\n${skipped}`, 'OK', { only: true });
      else toast(act.none);
      return;
    }
    const count = items => `${items.length} ${act.one}${items.length === 1 ? '' : kind === 'push' ? 'es' : 's'} to ${repositories(items.length)}`;
    const accounts = items => plural(new Set(items.map(item => item.found.owner)).size, 'account');
    const said = kind === 'commit' ? `\n\nSummary: ${summary}` : '';
    const chosen = await ask(items => (items.length ? `Make ${count(items)} across ${accounts(items)}?${said}` : `Tick at least one repository to ${act.one}.${said}`), act.name, {
      list: ready,
      label: item => `${item.found.full}: ${act.note(item)}`,
      more: skipped
    });
    if (!chosen) return;
    if (!(await ask(`Are you sure? This makes ${count(chosen)} now.`, `Yes, ${act.one} ${chosen.length === ready.length ? 'all' : chosen.length}`))) return;
    const failed = [];
    const waiting = [...chosen];
    let finished = 0;
    const show = () => (button.textContent = `${finished} of ${chosen.length}`);
    show();
    await Promise.all([1, 2, 3].map(async () => {
      while (waiting.length) {
        const item = waiting.shift();
        try {
          const result = await act.run(item, summary);
          if (result && result.result === 'conflicts') failed.push([item, `conflicts in ${plural(result.files.length, 'file')}. Fix them in the Repo tab, then commit to finish.`]);
        } catch (error) {
          failed.push([item, error.message]);
        }
        finished += 1;
        show();
      }
    }));
    const good = chosen.length - failed.length;
    if (failed.length) await ask(`${act.done} ${good} of ${repositories(chosen.length)}.\n\nNeeds a look:\n${failed.map(([item, why]) => `${item.found.full}: ${why}`).join('\n')}`, 'OK', { only: true });
    else toast(`${act.done} ${repositories(good)}.`);
    await afterGit(kind === 'push' && chosen.some(item => item.found.full === app.repo));
  } finally {
    app.allGit = null;
    button.textContent = `${act.name} all`;
    pcSync();
    await loadPcRepos();
  }
}

async function pcPick(found) {
  if (app.all) leaveAll();
  if ($('owner-filter').value !== found.owner) {
    $('owner-filter').value = found.owner;
    ownerSync();
    loadMinutes();
  }
  app.repo = found.full;
  renderRepos();
  await selectRepo(found.full);
  remember();
}

function pcOpen(keep) {
  const menu = $('menu');
  const button = $('pc-repos');
  if (!keep && !menu.hidden && menu.dataset.name === 'pc') return closeMenu();
  closeMenu();
  const rows = pcKnown().map(item => h('button', {
    role: 'menuitem',
    class: item.found.full === app.repo ? 'selected pc' : 'pc',
    title: item.path,
    onclick: () => { closeMenu(); pcPick(item.found).catch(error => toast(error.message, true)); }
  }, h('span', { class: 'pc-name' }, item.found.full), pcMarks(item)));
  const again = h('button', {
    role: 'menuitem',
    class: 'toggle',
    disabled: !!app.pcBusy,
    title: 'Asks GitHub what is new for every repository in this list, so the arrows are right. Nothing is pulled.',
    onclick: event => { event.stopPropagation(); loadPcRepos(true); pcOpen(true); }
  }, app.pcBusy ? 'Checking GitHub' : 'Check GitHub for changes');
  menu.dataset.name = 'pc';
  menu.classList.add('owners');
  fill(menu, rows, h('hr'), again);
  menu.hidden = false;
  const box = button.getBoundingClientRect();
  menu.style.minWidth = `${box.width}px`;
  menu.style.left = `${Math.max(8, Math.min(box.left, window.innerWidth - menu.offsetWidth - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(box.bottom + 4, window.innerHeight - menu.offsetHeight - 8))}px`;
}

async function loadLocal() {
  loadPcRepos(app.tab === 'repo' && Date.now() - (app.pcFetched || 0) > 5 * 60 * 1000);
  const full = app.repo;
  if (!full) {
    app.local = null;
    renderRepo();
    return;
  }
  try {
    const local = await api('gitStatus', { repo: full });
    if (app.repo !== full) return;
    app.local = local;
  } catch (error) {
    if (app.repo !== full) return;
    app.local = { local: false, error: error.message };
  }
  const local = localCopy();
  if (app.tab === 'repo' && local && local.branch) app.branch = local.branch;
  if (local && !local.files.some(file => file.path === app.sel)) app.sel = local.files[0] ? local.files[0].path : null;
  renderBranches();
  renderUnpushed();
  renderRepo();
  if (local && app.tab === 'repo' && app.sub === 'changes') showDiff();
}

function renderRepo() {
  pcSync();
  const local = localCopy();
  $('repo-empty').hidden = !!local;
  $('repo-body').hidden = !local;
  if (!local) {
    const waiting = app.repo && app.local === null;
    const lost = app.repo && app.local && app.local.lost;
    $('repo-empty-text').textContent = !app.repo
      ? 'Pick a repository above, clone one from its web address, or use Add to bring in a folder that is already on this PC.'
      : waiting
        ? 'Looking for this repository on this PC'
        : (app.local && app.local.error) || (lost ? `The folder for ${app.repo} is no longer at ${lost}. Clone again puts it back there.` : `${app.repo} is not on this PC yet.`);
    $('clone-again').hidden = !lost;
    $('clone-again').title = lost || '';
    $('clone-here').textContent = lost ? 'Clone somewhere else' : 'Clone to this PC';
    $('clone-here').classList.toggle('primary', !lost);
    $('clone-here').hidden = !app.repo || waiting;
    $('locate-here').hidden = !app.repo || waiting;
    fill($('diff-head'));
    fill($('diff'));
    $('commit-files').hidden = true;
    return;
  }
  const parts = [local.branch || 'No branch'];
  if (!local.upstream) parts.push('not on GitHub yet');
  else if (!local.ahead && !local.behind) parts.push('up to date');
  if (local.upstream && local.ahead) parts.push(`${local.ahead} to push`);
  if (local.behind) parts.push(`${local.behind} to pull`);
  if (local.usingGit) parts.push('using installed Git');
  $('sync-text').textContent = parts.join(' · ');
  $('sync-text').title = local.path;
  const act = !local.upstream ? 'push' : local.behind ? 'pull' : local.ahead ? 'push' : 'fetch';
  const sync = $('sync-button');
  sync.dataset.act = act;
  sync.textContent = !local.upstream ? 'Publish branch' : local.behind ? `Pull ${local.behind}` : local.ahead ? `Push ${local.ahead}` : 'Fetch';
  const note = $('merge-note');
  note.hidden = !local.busy;
  if (local.busy) {
    note.textContent = local.conflicts.length
      ? `Fix the conflicts in ${plural(local.conflicts.length, 'file')}, then commit to finish. Branch, then Abort the merge, cancels it.`
      : 'A merge is waiting. Commit to finish it, or use Branch, then Abort the merge.';
  }
  $('sub-changes').textContent = `Changes${local.files.length ? ` (${local.files.length}${local.more ? '+' : ''})` : ''}`;
  $('sub-changes').classList.toggle('on', app.sub === 'changes');
  $('sub-history').classList.toggle('on', app.sub === 'history');
  $('changes-pane').hidden = app.sub !== 'changes';
  $('history-pane').hidden = app.sub !== 'history';
  renderChanges();
  renderHistory();
  warnGit();
}

function renderChanges() {
  const local = localCopy();
  if (!local) return;
  const files = local.files;
  const names = new Set(files.map(file => file.path));
  for (const path of [...app.unchecked]) if (!names.has(path)) app.unchecked.delete(path);
  const picked = files.filter(file => !app.unchecked.has(file.path));
  const all = $('check-all');
  all.checked = files.length > 0 && picked.length === files.length;
  all.indeterminate = picked.length > 0 && picked.length < files.length;
  all.disabled = local.busy;
  $('check-all-label').hidden = !files.length;
  $('changes-count').textContent = `${picked.length} of ${plural(files.length, 'file')} ticked`;
  fill($('change-list'), files.length
    ? files.map(file =>
        h('li', { class: file.path === app.sel ? 'selected' : '', onclick: () => pickFile(file.path), oncontextmenu: event => fileMenu(event, file) },
          h('input', {
            type: 'checkbox',
            checked: local.busy || !app.unchecked.has(file.path),
            disabled: local.busy,
            'aria-label': `Include ${file.path}`,
            onclick: event => {
              event.stopPropagation();
              if (event.target.checked) app.unchecked.delete(file.path);
              else app.unchecked.add(file.path);
              renderChanges();
            }
          }),
          h('span', { class: 'path', title: file.path }, file.path),
          mark(file),
          h('button', {
            class: 'tiny',
            title: 'Discard changes',
            'aria-label': `Discard changes to ${file.path}`,
            onclick: event => {
              event.stopPropagation();
              guard(event.target, () => discard([file.path]));
            }
          }, '×')
        ))
    : h('li', { class: 'muted plain' }, 'No changes on this PC.'));
  const can = files.length > 0 || local.busy;
  $('commit-summary').hidden = !can;
  $('commit-description').hidden = !can;
  const commit = $('commit');
  commit.hidden = !can;
  commit.textContent = local.busy ? `Commit the merge to ${local.branch || 'this branch'}` : `Commit to ${local.branch || 'this branch'}`;
  commit.disabled = !local.busy && !picked.length;
  const last = local.last;
  const fresh = !!(last && last.unpushed);
  $('after-commit').hidden = !fresh;
  if (fresh) {
    $('last-commit').textContent = `Committed, not pushed: ${last.summary}`;
    $('last-commit').title = last.summary;
    $('push-now').textContent = local.upstream ? (local.ahead > 1 ? `Push ${local.ahead} commits` : 'Push') : 'Publish branch';
    $('undo-commit').hidden = last.parents !== 1;
  }
}

function pickFile(path) {
  app.sel = path;
  renderChanges();
  showDiff();
}

function drawDiff(result) {
  const box = $('diff');
  if (result.binary && !result.lines.length) return fill(box, h('p', { class: 'muted' }, 'This is a binary file, so there is no text to compare.'));
  if (!result.lines.length) return fill(box, h('p', { class: 'muted' }, 'No text changes to show.'));
  const classes = { '+': 'add', '-': 'del', '@': 'hunk' };
  fill(box,
    result.lines.map(([kind, text]) => h('div', { class: 'line ' + (classes[kind] || '') }, kind === '@' ? text : kind + text)),
    result.cut ? h('p', { class: 'muted' }, 'Only the first 4000 lines are shown.') : null
  );
  box.scrollTop = 0;
}

async function showDiff() {
  const path = app.sel;
  $('commit-files').hidden = true;
  if (!path) {
    fill($('diff-head'));
    fill($('diff'), h('p', { class: 'muted' }, localCopy() && localCopy().files.length ? 'Pick a file to see its changes.' : 'Nothing has changed on this PC.'));
    return;
  }
  fill($('diff-head'), h('strong', null, path));
  try {
    const result = await api('gitDiff', { repo: app.repo, path });
    if (app.sel !== path || app.sub !== 'changes') return;
    drawDiff(result);
  } catch (error) {
    fill($('diff'), h('p', { class: 'error' }, error.message));
  }
}

async function loadHistory(more) {
  const full = app.repo;
  const result = await api('gitHistory', { repo: full, skip: more ? app.history.length : 0 });
  if (app.repo !== full) return;
  app.history = more ? app.history.concat(result.commits) : result.commits;
  app.historyMore = result.more;
  renderHistory();
}

function renderHistory() {
  fill($('history-list'), app.history.length
    ? app.history.map(commit =>
        h('li', { class: commit.sha === app.commitSha ? 'selected' : '', onclick: () => guard(null, () => pickCommit(commit.sha)), oncontextmenu: event => commitMenu(event, commit) },
          h('div', { class: 'stack' },
            h('div', { class: 'path' }, commit.summary),
            h('div', { class: 'muted' }, `${commit.author} · ${ago(commit.time * 1000)}${commit.unpushed ? ' · not pushed' : ''}`)
          )
        ))
    : h('li', { class: 'muted plain' }, 'No commits yet.'));
  $('history-more').hidden = !app.historyMore;
}

async function pickCommit(sha) {
  app.commitSha = sha;
  app.commit = null;
  app.commitFile = null;
  renderHistory();
  fill($('diff-head'), h('span', { class: 'muted' }, 'Loading'));
  fill($('diff'));
  $('commit-files').hidden = true;
  const detail = await api('gitCommitDiff', { repo: app.repo, sha });
  if (app.commitSha !== sha) return;
  app.commit = detail;
  app.commitFile = detail.files[0] ? detail.files[0].path : null;
  renderCommit();
}

function renderCommit() {
  const detail = app.commit;
  if (!detail) return;
  fill($('diff-head'),
    h('div', { class: 'stack' },
      h('strong', null, detail.summary),
      h('div', { class: 'muted' }, `${detail.author} · ${ago(detail.time * 1000)} · ${detail.sha.slice(0, 7)}`),
      detail.body ? h('div', { class: 'body' }, detail.body) : null
    ),
    h('button', { disabled: detail.parents > 1, onclick: event => guard(event.target, () => revertCommit(detail)) }, 'Revert')
  );
  const list = $('commit-files');
  list.hidden = false;
  fill(list, detail.files.length
    ? detail.files.map(file =>
        h('li', { class: file.path === app.commitFile ? 'selected' : '', onclick: () => { app.commitFile = file.path; renderCommit(); } },
          h('span', { class: 'path', title: file.path }, file.path),
          mark(file)
        ))
    : h('li', { class: 'muted plain' }, 'This commit changed no files.'));
  showCommitFile();
}

async function showCommitFile() {
  const sha = app.commitSha;
  const path = app.commitFile;
  if (!path) return fill($('diff'));
  try {
    const result = await api('gitCommitDiff', { repo: app.repo, sha, path });
    if (app.commitSha !== sha || app.commitFile !== path || app.sub !== 'history') return;
    drawDiff(result);
  } catch (error) {
    fill($('diff'), h('p', { class: 'error' }, error.message));
  }
}

function setSub(sub) {
  app.sub = sub;
  renderRepo();
  if (sub === 'changes') return void showDiff();
  fill($('diff-head'));
  fill($('diff'), h('p', { class: 'muted' }, 'Pick a commit to see what it changed.'));
  $('commit-files').hidden = true;
  guard(null, async () => {
    await loadHistory();
    if (app.commitSha && app.history.some(commit => commit.sha === app.commitSha)) await pickCommit(app.commitSha);
  });
}

async function afterGit(pushed) {
  await loadLocal();
  if (app.sub === 'history') await loadHistory().catch(() => {});
  if (pushed && app.repo) {
    app.specs.clear();
    await reloadRepo().catch(() => {});
    setTimeout(() => loadRuns().catch(() => {}), 3000);
  }
}

function merged(result, done) {
  if (result.result === 'conflicts') toast(`Conflicts in ${plural(result.files.length, 'file')}. Fix them, then commit to finish.`, true);
  else if (result.result === 'current') toast('Already up to date.');
  else toast(done);
}

async function doCommit() {
  const local = localCopy();
  if (!local) return;
  const paths = local.files.filter(file => !app.unchecked.has(file.path)).map(file => file.path);
  await api('gitCommit', { repo: app.repo, summary: $('commit-summary').value, description: $('commit-description').value, paths });
  $('commit-summary').value = '';
  $('commit-description').value = '';
  toast('Committed on this PC. Push to send it to GitHub.');
  await afterGit();
}

async function doPush() {
  const local = localCopy();
  if (!local) return;
  const what = local.upstream ? `Push ${plural(local.ahead, 'commit')} on ${local.branch} to GitHub?` : `Publish ${local.branch} to GitHub?`;
  if (!(await ask(what, local.upstream ? 'Push' : 'Publish'))) return;
  await api('gitPush', { repo: app.repo });
  toast(`Pushed ${local.branch} to GitHub.`);
  await afterGit(true);
}

async function doUndo() {
  const local = localCopy();
  if (!local || !local.last) return;
  if (!(await ask(`Undo the commit "${local.last.summary}"? Its changes stay on this PC as uncommitted changes.`, 'Undo'))) return;
  const result = await api('gitUndo', { repo: app.repo });
  if (!$('commit-summary').value) {
    $('commit-summary').value = result.summary;
    $('commit-description').value = result.description;
  }
  await afterGit();
}

async function doPull() {
  merged(await api('gitPull', { repo: app.repo }), 'Pulled the latest from GitHub.');
  await afterGit();
}

async function doFetch() {
  await api('gitFetch', { repo: app.repo });
  toast('Checked GitHub for new commits.');
  await afterGit();
}

async function discard(paths) {
  const what = paths.length === 1 ? paths[0] : plural(paths.length, 'file');
  if (!(await ask(`Discard the changes to ${what}? This cannot be undone.`, 'Discard'))) return;
  await api('gitDiscard', { repo: app.repo, paths });
  await afterGit();
}

async function switchBranch(name) {
  try {
    try {
      await api('gitCheckout', { repo: app.repo, name });
    } catch (error) {
      if (error.status !== 409) throw error;
      if (!(await ask(`Your uncommitted changes overlap with ${name}. Set them aside and switch? Repository, then Restore set-aside changes, brings them back.`, 'Set aside and switch'))) return;
      await api('gitCheckout', { repo: app.repo, name, stash: true });
    }
    app.branch = name;
    toast(`Switched to ${name}.`);
  } finally {
    await afterGit();
  }
}

async function cloneAgain() {
  toast('Cloning. A large repository can take a while.');
  const result = await api('gitClone', { repo: app.repo, again: true });
  toast(`Cloned to ${result.path}.`);
  await afterGit();
}

async function cloneRepo() {
  if (!app.repo) return;
  toast('Choose where to put it. Cloning a large repository can take a while.');
  const result = await api('gitClone', { repo: app.repo });
  if (!result.picked) return;
  toast(`Cloned to ${result.path}.`);
  await afterGit();
}

function repoBring(repo) {
  const known = (app.repos || []).find(each => each.full.toLowerCase() === repo.full.toLowerCase());
  if (known) return known;
  app.repos = [...(app.repos || []), repo];
  const select = $('owner-filter');
  if (![...select.options].some(option => option.value === repo.owner)) {
    const later = [...select.options].slice(1).find(option => option.value.localeCompare(repo.owner) > 0);
    select.insertBefore(h('option', { value: repo.owner }, repo.owner), later || null);
  }
  return repo;
}

async function cloneUrl() {
  const url = await ask('Paste the address of a repository on GitHub, such as https://github.com/owner/name. It can be anyone\'s public repository, or a private one you can open. A wiki\'s address works too.', 'Next', { input: '' });
  if (!url) return;
  const { repo, path } = await api('gitFind', { url });
  if (!path) {
    toast(`Choose where to put ${repo.full}. Cloning a large repository can take a while.`);
    const result = await api('gitClone', { repo: repo.full });
    if (!result.picked) return;
    toast(`Cloned to ${result.path}.`);
  } else {
    toast(`${repo.full} is already on this PC, in ${path}.`);
  }
  await pcPick(repoBring(repo));
  await loadPcRepos();
}

async function locate() {
  const result = await api('gitLocate', {});
  if (!result.picked) return;
  if (result.unpublished) return showNewRepo(result);
  const listed = (app.repos || []).find(repo => repo.full.toLowerCase() === result.repo.toLowerCase());
  const found = listed || repoBring((await api('gitFind', { url: result.repo })).repo);
  setTab('repo');
  await pcPick(found);
  toast(`Using ${result.path} for ${found.full}.`);
}

function otherBranches() {
  const local = localCopy();
  return local ? [...new Set([...local.locals, ...local.remotes])].filter(name => name !== local.branch).sort((a, b) => a.localeCompare(b)) : [];
}

async function newBranch() {
  const local = localCopy();
  const name = await ask(`Name the new branch. It starts from ${local.branch || 'the current commit'} and AEMU switches to it.`, 'Create branch', { input: '' });
  if (!name) return;
  await api('gitBranchNew', { repo: app.repo, name });
  app.branch = name;
  toast(`Created ${name}.`);
  await afterGit();
}

async function renameBranch() {
  const local = localCopy();
  const note = local.upstream ? ' This renames it on this PC only. On GitHub the old name stays until you publish the new one.' : '';
  const to = await ask(`New name for ${local.branch}.${note}`, 'Rename', { input: local.branch });
  if (!to || to === local.branch) return;
  await api('gitBranchRename', { repo: app.repo, name: local.branch, to });
  app.branch = to;
  await afterGit();
}

async function deleteBranch() {
  const local = localCopy();
  const options = local.locals.filter(name => name !== local.branch);
  const name = await ask('Delete which branch from this PC? Commits that exist only on that branch are lost. The branch on GitHub is not touched.', 'Delete', { options });
  if (!name) return;
  await api('gitBranchDelete', { repo: app.repo, name });
  toast(`Deleted ${name} from this PC.`);
  await afterGit();
}

async function mergeBranch(given) {
  const local = localCopy();
  const from = given || (await ask(`Merge which branch into ${local.branch}?`, 'Merge', { options: otherBranches() }));
  if (!from) return;
  merged(await api('gitMerge', { repo: app.repo, from }), `Merged ${from} into ${local.branch}.`);
  await afterGit();
}

async function compareBranch() {
  const local = localCopy();
  const other = await ask(`Compare ${local.branch} with which branch?`, 'Compare', { options: otherBranches() });
  if (!other) return;
  const result = await api('gitCompare', { repo: app.repo, with: other });
  const lines = [`${local.branch} has ${plural(result.ahead, 'commit')} that ${other} does not have, and is missing ${plural(result.behind, 'commit')} from it.`];
  if (!result.behind) return toast(lines[0]);
  lines.push('', `Missing from ${local.branch}:`, ...result.incoming.map(summary => `• ${summary}`));
  if (result.behind > result.incoming.length) lines.push(`and ${result.behind - result.incoming.length} more`);
  if (await ask(lines.join('\n'), `Merge into ${local.branch}`)) await mergeBranch(other);
}

async function abortMerge() {
  if (!(await ask('Abort the merge? Every uncommitted change on this PC is thrown away. This cannot be undone.', 'Abort the merge'))) return;
  await api('gitAbort', { repo: app.repo });
  await afterGit();
}

async function revertCommit(detail) {
  if (!(await ask(`Revert "${detail.summary}"? This adds a new commit that undoes it.`, 'Revert'))) return;
  const result = await api('gitRevert', { repo: app.repo, sha: detail.sha });
  merged(result, 'Reverted. Push to send it to GitHub.');
  await afterGit();
}

async function unstash() {
  await api('gitUnstash', { repo: app.repo });
  toast('Your set-aside changes are back.');
  await afterGit();
}

async function forget() {
  const local = localCopy();
  if (!(await ask(`Stop using ${local.path} for ${app.repo}? The folder and its files stay on this PC.`, 'Stop using it'))) return;
  await api('gitForget', { repo: app.repo });
  await afterGit();
}

function showNewRepo(folder) {
  app.newFolder = folder && folder.path ? folder : null;
  $('new-repo-folder').hidden = !app.newFolder;
  if (app.newFolder) {
    $('new-repo-folder').textContent = `${app.newFolder.path} is not on GitHub yet. AEMU makes it a repository and commits the files in it. The folder stays where it is and keeps its name.`;
    $('new-repo-name').value = app.newFolder.name;
    $('new-repo-private').checked = true;
  }
  newRepoNote();
  $('new-repo').hidden = false;
  $('new-repo-name').focus();
}

function warnGit() {
  const local = localCopy();
  if (app.tab !== 'repo' || !local || !local.needs.length || local.hasGit || !local.canGit || app.warned.has(app.repo)) return;
  app.warned.add(app.repo);
  const words = { lfs: 'large file storage (Git LFS)', hooks: 'commit hooks', ssh: 'an SSH connection to GitHub' };
  const list = local.needs.map(need => words[need] || need).join(' and ');
  ask(`This repository uses ${list}. The git built into AEMU cannot do that. Install Git and AEMU uses it for this repository automatically.`, 'Get Git').then(yes => {
    if (yes) openExternal('https://git-scm.com/downloads');
  });
}

function menuItems(name) {
  const local = localCopy();
  const repo = app.repo;
  const folder = /mac/i.test(navigator.platform) ? 'Show in Finder' : /win/i.test(navigator.platform) ? 'Show in Explorer' : 'Show in file manager';
  if (name === 'add') {
    return [
      ['New repository', () => showNewRepo()],
      ['Add a folder on this PC', locate],
      ['Clone this repository', cloneRepo, !repo || !!local],
      ['Clone from a web address (URL)', cloneUrl]
    ];
  }
  if (name === 'repository') {
    return [
      ['Push', doPush, !local],
      ['Pull', doPull, !local || !local.upstream],
      ['Fetch', doFetch, !local],
      null,
      ['View on GitHub', () => openExternal(/\.wiki$/i.test(repo) ? `https://github.com/${repo.slice(0, -5)}/wiki` : `https://github.com/${repo}${app.branch ? `/tree/${app.branch}` : ''}`), !repo],
      [folder, () => api('gitOpen', { repo, what: 'folder' }), !local],
      ['Open in Visual Studio Code', () => api('gitOpen', { repo, what: 'editor' }), !local],
      ['Open in terminal', () => api('gitOpen', { repo, what: 'terminal' }), !local],
      null,
      ['Restore set-aside changes', unstash, !local || !local.stashes],
      ['Stop using this folder', forget, !local]
    ];
  }
  return [
    ['New branch', newBranch, !local || !local.last],
    ['Rename this branch', renameBranch, !local || !local.branch],
    ['Delete a branch', deleteBranch, !local || local.locals.length < 2],
    null,
    ['Compare with another branch', compareBranch, !local || !otherBranches().length],
    ['Merge another branch into this one', () => mergeBranch(), !local || !otherBranches().length],
    ['Publish this branch', doPush, !local || local.upstream],
    null,
    ['Discard all changes', () => discard(local.files.map(file => file.path)), !local || !local.files.length || local.busy],
    ['Abort the merge', abortMerge, !local || !local.busy]
  ];
}

function closeSubmenu() {
  $('submenu').hidden = true;
}

function closeMenu() {
  closeSubmenu();
  $('menu').hidden = true;
  $('menu').classList.remove('builds', 'owners');
  $('menu').style.minWidth = '';
  $('menu').dataset.name = '';
  document.querySelectorAll('.menubar button').forEach(button => button.setAttribute('aria-expanded', 'false'));
}

function openMenu(button) {
  const menu = $('menu');
  if (!menu.hidden && menu.dataset.name === button.dataset.menu) return closeMenu();
  closeMenu();
  menu.dataset.name = button.dataset.menu;
  fill(menu, menuItems(button.dataset.menu).map(item =>
    item
      ? h('button', { role: 'menuitem', disabled: !!item[2], onclick: () => { closeMenu(); guard(null, item[1]); } }, item[0])
      : h('hr')
  ));
  const box = button.getBoundingClientRect();
  menu.style.left = `${box.left}px`;
  menu.style.top = `${box.bottom + 4}px`;
  menu.hidden = false;
  button.setAttribute('aria-expanded', 'true');
  const first = menu.querySelector('button:not(:disabled)');
  if (first) first.focus();
}

document.querySelectorAll('.menubar button').forEach(button => {
  button.setAttribute('aria-haspopup', 'menu');
  button.addEventListener('click', event => {
    event.stopPropagation();
    openMenu(button);
  });
});
$('menu').setAttribute('role', 'menu');
$('submenu').setAttribute('role', 'menu');
$('menu').addEventListener('scroll', closeSubmenu);
document.addEventListener('click', event => {
  if (event.target.closest('#submenu')) return;
  closeSubmenu();
  if (!$('menu').hidden && !event.target.closest('#menu')) closeMenu();
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (!$('submenu').hidden) closeSubmenu();
  else if (!$('menu').hidden) closeMenu();
});
$('tab-sessions').addEventListener('click', () => setTab('sessions'));
$('tab-repo').addEventListener('click', () => setTab('repo'));
$('tab-schedule').addEventListener('click', () => setTab('schedule'));
$('sub-changes').addEventListener('click', () => setSub('changes'));
$('sub-history').addEventListener('click', () => setSub('history'));
$('history-more').addEventListener('click', event => guard(event.target, () => loadHistory(true)));
$('clone-again').addEventListener('click', event => guard(event.target, cloneAgain));
$('clone-here').addEventListener('click', event => guard(event.target, cloneRepo));
$('clone-url').addEventListener('click', event => guard(event.target, cloneUrl));
$('locate-here').addEventListener('click', event => guard(event.target, locate));
$('check-all').addEventListener('change', event => {
  const local = localCopy();
  if (!local) return;
  app.unchecked = new Set(event.target.checked ? [] : local.files.map(file => file.path));
  renderChanges();
});
$('commit').addEventListener('click', event => guard(event.target, doCommit).then(renderChanges));
$('push-now').addEventListener('click', event => guard(event.target, doPush).then(renderChanges));
$('undo-commit').addEventListener('click', event => guard(event.target, doUndo).then(renderChanges));
$('sync-button').addEventListener('click', event =>
  guard(event.target, () => ({ push: doPush, pull: doPull, fetch: doFetch }[event.target.dataset.act] || doFetch)())
);

document.addEventListener('click', event => {
  const link = event.target.closest && event.target.closest('a[target="_blank"]');
  if (!link || !tauri) return;
  event.preventDefault();
  openExternal(link.href);
}, true);

async function loginWeb() {
  const result = await api('loginWeb');
  app.webUrl = result.url;
  openExternal(result.url);
  await refreshState();
}

$('login-main').addEventListener('click', event => guard(event.target, loginWeb));
$('web-again').addEventListener('click', () => app.webUrl ? openExternal(app.webUrl) : guard(null, loginWeb));
$('hold-again').addEventListener('click', event => guard(event.target, async () => { await api('logout'); await refreshState(); }));
$('web-cancel').addEventListener('click', event => guard(event.target, async () => { await api('logout'); await refreshState(); }));
$('web-code').addEventListener('click', () => $('login-code').click());
$('login-code').addEventListener('click', event =>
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
async function publishFolder(owner) {
  const result = await api('gitPublish', { owner, name: $('new-repo-name').value, private: $('new-repo-private').checked });
  const made = result.repo;
  $('new-repo').hidden = true;
  $('new-repo-name').value = '';
  app.newFolder = null;
  await loadRepos();
  await pcPick(repoBring(made));
  await loadLocal();
  const start = result.existed ? `${made.full} was already on GitHub and empty, so AEMU used it.` : `Created ${made.full} on GitHub.`;
  const listed = files => files.slice(0, 10).join('\n') + (files.length > 10 ? `\nand ${files.length - 10} more` : '');
  if (result.large.length) {
    await ask(`${start}\n\nNothing is committed yet, because GitHub refuses files over 100 MB:\n${listed(result.large)}\n\nMove them out or add them to .gitignore, then commit in the Repo tab.`, 'OK', { only: true });
    return;
  }
  if (result.problem) {
    await ask(`${start}\n\nThe files could not be committed: ${result.problem}\n\nThey are in the Repo tab, ready to commit.`, 'OK', { only: true });
    return;
  }
  if (!result.commits) return void toast(start);
  const secret = result.secret.length ? `\n\nThese look like keys or passwords:\n${listed(result.secret)}` : '';
  const files = result.files ? `${plural(result.files, 'file')} committed as "Initial commit". ` : '';
  if (!(await ask(`${start}\n\n${files}Push to GitHub now? Any action that runs on a push will start.${secret}`, 'Push', { no: 'Not yet', danger: !!secret }))) return;
  await api('gitPush', { repo: made.full });
  toast(`Pushed to ${made.full}.`);
  await afterGit(true);
}

function newRepoNote() {
  const given = $('new-repo-name').value.trim();
  const name = given.replace(/[^A-Za-z0-9._-]+/g, '-');
  const where = $('owner-filter').value || 'your account';
  const after = app.newFolder ? '. Nothing in the folder is sent until you push' : ', with a starter README so actions can run right away';
  $('new-repo-note').textContent = `${name === given ? `It is created under ${where}` : `It is created as ${name} under ${where}, because GitHub does not allow spaces or other symbols`}${after}.`;
}

$('new-repo-name').addEventListener('input', newRepoNote);
$('new-repo-cancel').addEventListener('click', () => ($('new-repo').hidden = true));
$('new-repo-create').addEventListener('click', event =>
  guard(event.target, async () => {
    const owner = $('owner-filter').value;
    if (app.newFolder) return publishFolder(owner);
    const result = await api('createRepo', { owner, name: $('new-repo-name').value, private: $('new-repo-private').checked });
    const made = result.repo;
    toast(`Created ${made.full}.`);
    $('new-repo').hidden = true;
    $('new-repo-name').value = '';
    await loadRepos();
    if (!app.repos.some(repo => repo.full === made.full)) app.repos.push(made);
    $('owner-filter').value = made.owner;
    ownerSync();
    app.repo = made.full;
    renderRepos();
    await selectRepo(made.full);
    if (await ask(`Clone ${made.full} to this PC now?`, 'Clone')) await cloneRepo();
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
$('owner-filter').addEventListener('change', () => { ownerSync(); if (app.all) leaveAll(); clearRepo(); renderRepos(); remember(); loadMinutes(); });
if ($('owner-button')) $('owner-button').addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); ownerOpen(); });
$('repo-select').addEventListener('change', event => {
  if (event.target.value === ALL_REPOS || event.target.value === ALL_ORGS) {
    enterAll(event.target.value === ALL_ORGS);
    repoSync();
    return;
  }
  if (app.all) leaveAll();
  if (event.target.value) selectRepo(event.target.value);
  else clearRepo();
  remember();
  repoSync();
});
function builderAdded(repo, file) {
  if (app.repo !== repo) return;
  app.select = file;
  app.specs.clear();
  reloadRepo().catch(() => {});
}

if ($('create-action')) $('create-action').addEventListener('click', () => openBuilder());
if ($('edit-action')) $('edit-action').addEventListener('click', () => openBuilder($('workflow').value));
if (window.__TAURI__ && window.__TAURI__.event && !new URLSearchParams(location.search).get('window')) {
  window.__TAURI__.event.listen('aemu-changed', event => {
    if (event.payload !== 'workflow' || !app.repo) return;
    app.specs.clear();
    reloadRepo().catch(() => {});
    if (app.all) loadFlowsAll().catch(() => {});
  });
}
$('all-summary').value = localStorage.getItem('aemu-all-summary') || '';
$('all-summary').addEventListener('input', event => localStorage.setItem('aemu-all-summary', event.target.value));
for (const [kind, act] of Object.entries(ALL_GIT)) $(act.button).addEventListener('click', () => allGit(kind).catch(error => toast(error.message, true)));
if ($('pc-repos')) $('pc-repos').addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); pcOpen(); });
if ($('repo-button')) $('repo-button').addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); repoOpen(); });
$('reload-repos').addEventListener('click', event => guard(event.target, async () => { clearRepo(); await loadRepos(); }));
$('org-connect').addEventListener('click', () => {
  const url = $('org-add').value;
  if (!url) return;
  app.connecting = true;
  openExternal(url);
});
window.addEventListener('focus', () => {
  if (!app.state || !app.state.signedIn) return;
  if (app.tab === 'repo' && app.local && app.local.local) loadLocal();
  if (!app.connecting) return;
  app.connecting = false;
  loadRepos().catch(() => {});
});
$('platform').addEventListener('change', renderVersions);
$('platform').addEventListener('change', () => renderInputs());
$('version').addEventListener('change', renderDevices);
$('workflow').addEventListener('change', () => {
  const picked = $('workflow').value;
  if (picked.includes('::')) {
    const [repo, file] = picked.split('::');
    app.select = file;
    selectRepo(repo);
    return;
  }
  renderInputs();
  freshSpec();
});
$('branch').addEventListener('change', event => {
  const name = event.target.value;
  const local = app.local && app.local.local ? app.local : null;
  if (app.tab === 'repo' && local && local.branch !== name) return void guard(event.target, () => switchBranch(name));
  app.branch = name;
  remember();
  renderInputs();
});
$('run-filter').addEventListener('change', event => {
  app.filter = event.target.value;
  app.runs = [];
  renderRuns();
  loadRuns().catch(error => toast(error.message, true));
});
fill($('run-status'), h('option', { value: '' }, 'All statuses'), RUN_STATES.map(([value, name]) => h('option', { value }, name)));
$('run-status').addEventListener('change', event => {
  app.status = event.target.value;
  renderRuns();
  loadMore(true).catch(error => toast(error.message, true));
});
$('template-artifacts').addEventListener('change', renderInputs);
$('live-on').checked = localStorage.getItem('aemu-live') !== '0';
$('fps').value = localStorage.getItem('aemu-fps') || '10';
$('quality').value = localStorage.getItem('aemu-quality') || '720';
$('fps').addEventListener('change', event => { localStorage.setItem('aemu-fps', event.target.value); renderInputs(); });
$('quality').addEventListener('change', event => { localStorage.setItem('aemu-quality', event.target.value); renderInputs(); });
$('headless-on').checked = localStorage.getItem('aemu-headless') === '1';
$('headless-on').addEventListener('change', event => { localStorage.setItem('aemu-headless', event.target.checked ? '1' : '0'); renderInputs(); });
$('shots-on').checked = localStorage.getItem('aemu-shots') !== '0';
$('shots-every').value = localStorage.getItem('aemu-shots-every') || '5';
$('shots-on').addEventListener('change', event => { localStorage.setItem('aemu-shots', event.target.checked ? '1' : '0'); renderInputs(); });
$('shots-every').addEventListener('change', event => localStorage.setItem('aemu-shots-every', event.target.value));
$('live-on').addEventListener('change', event => { localStorage.setItem('aemu-live', event.target.checked ? '1' : '0'); renderInputs(); });
$('start').addEventListener('click', event => start(event.target));
for (const box of Object.keys(LIVE_BOXES)) {
  $(box).addEventListener('click', event => {
    if (!app.needsAdd) return;
    event.preventDefault();
    liveAddWanted(box).catch(error => toast(error.message, true));
  }, true);
}
$('template-runner').addEventListener('change', renderCost);
$('auto-download').checked = localStorage.getItem('aemu-auto-download') === '1';
$('auto-download').addEventListener('change', event => localStorage.setItem('aemu-auto-download', event.target.checked ? '1' : '0'));
$('refresh-runs').addEventListener('click', event => guard(event.target, async () => { await loadRuns(); if (!app.all) await loadMore(true); }));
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

let ticks = 0;
setInterval(() => {
  if ((!app.repo && !app.all) || !app.state || !app.state.signedIn) return;
  ticks += 1;
  const active = app.runs.some(run => run.status !== 'completed');
  if (app.all) {
    const busy = new Set(app.runs.filter(run => run.status !== 'completed').map(run => run.repo));
    if (app.repo && Date.now() < app.watchUntil) busy.add(app.repo);
    if (ticks % allTicks() === 0) loadRunsAll().catch(() => {});
    else if (ticks % 15 === 0) loadRunsAll([...new Set([...busy, ...allRecent()])]).catch(() => {});
    else if (busy.size && ticks % Math.ceil(busy.size / 2) === 0) loadRunsAll([...busy]).catch(() => {});
  } else if (active || Date.now() < app.watchUntil || ticks % 8 === 0) loadRuns().catch(() => {});
  if (app.tab === 'repo' && Date.now() - (app.pcFetched || 0) > 5 * 60 * 1000) loadPcRepos(true);
  if (ticks % 40 === 0) loadMinutes();
  if (ticks % 450 === 0) loadPrices();
}, 8000);

renderPlatforms();
renderSession();
renderRepo();
refreshState().catch(error => toast(error.message, true));
renderRuns();
