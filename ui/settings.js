(() => {
  const TABS = [
    ['general', 'General'],
    ['notifications', 'Notifications'],
    ['runners', 'Runners'],
    ['remote', 'Remote control'],
    ['webhooks', 'Webhooks'],
    ['devices', 'Authorised devices']
  ];

  const TRIGGERS = [
    ['fault', 'Faults'],
    ['workflow_error', 'Workflow errors'],
    ['repo_error', 'Repository errors'],
    ['build_success', 'Build success'],
    ['run_success', 'Run success'],
    ['repo_success', 'Repository success'],
    ['log_on', 'Log on'],
    ['tasks', 'Use in Scheduled Tasks', 'Lets a Notify event in a Scheduled Task send to this one.']
  ];

  const FPS = ['1', '2', '5', '8', '10', '12', '15', '18', '20'];
  const QUALITY = [['360', '360p'], ['480', '480p'], ['720', '720p'], ['1080', '1080p']];
  const MISSED = [
    ['skip', 'Skip it'],
    ['run', 'Run it when AEMU next starts'],
    ['notify', 'Skip it and notify me']
  ];
  const BUILT_IN_EDITORS = ['default', 'npp', 'code'];

  const SECRET_TEXT = {
    keychain: 'Passwords and webhook addresses are kept in this computer\'s secure store (Windows Credential Manager, macOS Keychain or the Linux keyring).',
    file: 'This computer has no secure store available, so passwords and webhook addresses are kept in an encrypted file in your AEMU folder. Anyone who can sign in as you on this computer could still read it.',
    memory: 'This is a test copy of AEMU. Nothing is kept after it closes.'
  };

  const KINDS = [
    { type: 'email', label: 'Email', hint: 'Team inbox', fields: [
      { key: 'host', label: 'Mail server', kind: 'text', placeholder: 'smtp.example.com' },
      { key: 'port', label: 'Port', kind: 'number', value: 587 },
      { key: 'security', label: 'Security', kind: 'select', value: 'starttls', options: [['starttls', 'STARTTLS'], ['tls', 'TLS'], ['none', 'None']] },
      { key: 'user', label: 'User name', kind: 'text' },
      { key: 'secret', label: 'Password', kind: 'secret', raw: true },
      { key: 'from', label: 'From address', kind: 'text', placeholder: 'aemu@example.com' },
      { key: 'to', label: 'Send to', kind: 'text', hint: 'one or more addresses, separated by commas', wide: true }
    ] },
    { type: 'slack', label: 'Slack', hint: 'Build channel', fields: [
      { key: 'secret', label: 'Webhook address', kind: 'secret', wide: true }
    ] },
    { type: 'discord', label: 'Discord', hint: 'Build channel', fields: [
      { key: 'secret', label: 'Webhook address', kind: 'secret', wide: true }
    ] },
    { type: 'teams', label: 'Microsoft Teams', hint: 'Build channel', fields: [
      { key: 'secret', label: 'Webhook address', kind: 'secret', wide: true }
    ] },
    { type: 'zoom', label: 'Zoom Team Chat', hint: 'Build channel', note: 'In Zoom, add the Incoming Webhook app, then type /inc connect and a name in the channel. Zoom sends you the endpoint address and the verification token.', fields: [
      { key: 'secret', label: 'Endpoint address', kind: 'secret', wide: true },
      { key: 'extra', label: 'Verification token', kind: 'extra' }
    ] },
    { type: 'telegram', label: 'Telegram', hint: 'My phone', fields: [
      { key: 'secret', label: 'Bot token', kind: 'secret' },
      { key: 'chat', label: 'Chat ID', kind: 'text' }
    ] },
    { type: 'sms', label: 'Text message (SMS)', hint: 'Team phones', fields: [
      { key: 'user', label: 'Twilio Account SID', kind: 'text', placeholder: 'AC...' },
      { key: 'secret', label: 'Twilio Auth Token', kind: 'secret' },
      { key: 'from', label: 'Send from', kind: 'text', placeholder: '+15550001111', hint: 'your Twilio number, or a Messaging Service SID (MG...)' },
      { key: 'to', label: 'Text these numbers', kind: 'text', placeholder: '+15551234567, +15557654321', hint: 'one or more, separated by commas; US numbers may leave off the +1', wide: true }
    ], note: 'Sends a real text message to each number through your own Twilio account; the people receiving it need no app. Twilio charges your account for each text. In the US a new Twilio number must be registered or verified with Twilio before carriers deliver its texts. Texts are cut to 600 characters.' },
    { type: 'ntfy', label: 'ntfy', hint: 'My phone', fields: [
      { key: 'via', label: 'Server', kind: 'select', value: 'public', options: () => [['public', 'ntfy.sh (free, public)'], ...lists.runners.map(runner => [`runner:${runner.id}`, `Your runner ${runner.name}`]), ['custom', 'Another server (type its address)']] },
      { key: 'server', label: 'Address, for another server only', kind: 'text', placeholder: 'https://ntfy.example.com' },
      { key: 'topic', label: 'Topic', kind: 'text', placeholder: 'aemu-something-hard-to-guess' },
      { key: 'secret', label: 'Access token, optional', kind: 'secret', optional: true, wide: true }
    ], note: 'In the ntfy app, subscribe to the same topic. For a runner or another server, tick "Use another server" there and enter its address. Anyone who knows the topic can read its messages, so make it long and hard to guess. A runner only accepts topics that AEMU has saved to it.' },
    { type: 'pushover', label: 'Pushover', hint: 'My phone', fields: [
      { key: 'secret', label: 'Application token', kind: 'secret' },
      { key: 'user', label: 'User key', kind: 'text' }
    ] },
    { type: 'webhook', label: 'Webhook', hint: 'Build server', fields: [
      { key: 'secret', label: 'Address', kind: 'secret', wide: true },
      { key: 'method', label: 'Method', kind: 'select', value: 'POST', options: [['POST', 'POST'], ['PUT', 'PUT'], ['GET', 'GET']] },
      { key: 'extra', label: 'API key or Authorization header, optional', kind: 'extra', optional: true, placeholder: 'An API key or token' }
    ], note: 'An API key or token typed on its own is sent as "Authorization: Bearer" followed by the key. To send something else, type the whole header value, such as "Basic abc123". Test shows what the server answered. For a Coolify deploy webhook, paste the Deploy Webhook address, choose GET, and put a Coolify API token in the key box.' },
    { type: 'desktop', label: 'Desktop notice', hint: 'This computer', fields: [], note: 'Shows a notice on this computer.' },
    { type: 'device', label: 'Paired device', hint: 'My iPhone', fields: [
      { key: 'device', label: 'Device', kind: 'select', value: '', options: () => [['', lists.phones.length ? 'Choose a device' : 'No paired devices yet'], ...lists.phones.map(phone => [phone.id, phone.name || 'Phone'])] }
    ], note: 'Sends the notice to AEMU on a phone paired with this PC under Remote control. If the phone allows notifications from AEMU, it arrives as a push even when the app is closed. Otherwise the phone gets it the next time AEMU is open and connected; up to 100 wait for it.' }
  ];

  const page = { tab: 'general', built: false, seq: 0, settings: null, nodes: [], inert: [] };
  const el = {};

  const lists = { runners: [], phones: [] };
  const options = list => (typeof list === 'function' ? list() : list).map(([value, label]) => h('option', { value }, label));
  const card = (title, ...children) => h('section', { class: 'card' }, h('h2', null, title), children);
  const isOpen = () => !$('settings').hidden;
  const announce = () => window.dispatchEvent(new CustomEvent('aemu-notify-changed'));
  const when = ms => ms ? new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'never';

  const build = () => {
    if (page.built) return;
    page.built = true;
    const box = $('settings');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Settings');
    el.tabs = {};
    el.panel = h('div', { class: 'settings-body', role: 'tabpanel', id: 'settings-panel', tabindex: '-1' });
    const tabs = h('div', { class: 'settings-tabs', role: 'tablist', 'aria-label': 'Settings sections' }, TABS.map(([name, label]) => {
      const button = h('button', { type: 'button', role: 'tab', id: `settings-tab-${name}`, 'aria-controls': 'settings-panel', onclick: () => show(name) }, label);
      el.tabs[name] = button;
      return button;
    }));
    tabs.addEventListener('keydown', event => {
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      event.preventDefault();
      const index = TABS.findIndex(([name]) => name === page.tab);
      const next = TABS[(index + step + TABS.length) % TABS.length][0];
      show(next);
      el.tabs[next].focus();
    });
    fill(box,
      h('div', { class: 'settings-bar' },
        h('h1', null, 'Settings'),
        tabs,
        h('button', { type: 'button', class: 'settings-close', onclick: () => closeSettings() }, 'Close')
      ),
      el.panel
    );
  };

  const show = name => {
    page.tab = TABS.some(([id]) => id === name) ? name : 'general';
    if (typeof remoteLeave === 'function') remoteLeave();
    if (typeof hooksLeave === 'function') hooksLeave();
    if (typeof runnerPage !== 'undefined') runnerPage.panel = null;
    page.seq += 1;
    for (const [id] of TABS) {
      const on = id === page.tab;
      el.tabs[id].classList.toggle('on', on);
      el.tabs[id].setAttribute('aria-selected', String(on));
      el.tabs[id].setAttribute('tabindex', on ? '0' : '-1');
    }
    el.panel.setAttribute('aria-labelledby', `settings-tab-${page.tab}`);
    if (page.tab === 'general') load(() => api('settingsGet'), renderGeneral);
    else if (page.tab === 'devices') load(() => api('hostGet').then(found => found.phones), renderDevices);
    else if (page.tab === 'runners') renderRunners(el.panel);
    else if (page.tab === 'remote') renderRemote(el.panel);
    else if (page.tab === 'webhooks') renderHooks(el.panel);
    else if (page.nodes.some(node => node.dirty)) renderNotifications();
    else load(async () => {
      const [list, runners, host] = await Promise.all([api('notifyList'), api('runnerList').catch(() => []), api('hostGet').catch(() => ({ phones: [] }))]);
      lists.runners = Array.isArray(runners) ? runners : [];
      lists.phones = (host && host.phones) || [];
      return list;
    }, list => {
      page.nodes = (Array.isArray(list) ? list : []).map(dest => makeNode(dest, false));
      renderNotifications();
    });
  };

  const load = async (work, render) => {
    const seq = page.seq;
    fill(el.panel, h('p', { class: 'muted settings-wait', role: 'status' }, 'Loading...'));
    try {
      const data = await work();
      if (seq !== page.seq) return;
      render(data);
    } catch (error) {
      if (seq !== page.seq) return;
      fill(el.panel, h('section', { class: 'card' },
        h('p', { class: 'error', role: 'alert' }, error.message || 'Something went wrong.'),
        h('button', { type: 'button', onclick: () => show(page.tab) }, 'Try again')
      ));
    }
  };

  const mirror = (name, value) => {
    try {
      localStorage.setItem(`aemu-${name}`, value);
    } catch (error) {
      toast(error.message, true);
    }
    const target = $(name);
    if (!target) return;
    target.value = value;
    target.dispatchEvent(new Event('change', { bubbles: true }));
  };

  const renderGeneral = first => {
    let s = first || {};
    page.settings = s;

    const missed = h('select', null, options(MISSED));
    const autostart = h('input', { type: 'checkbox' });
    const startMinimized = h('input', { type: 'checkbox' });
    const editor = h('select');
    const editorPath = h('span', { class: 'muted settings-path' });
    const editorChange = h('button', { type: 'button' }, 'Change');
    const editorRow = h('div', { class: 'row settings-current' }, editorPath, editorChange);
    const folder = h('span', { class: 'settings-path' });
    const folderChange = h('button', { type: 'button' }, 'Change folder');
    const folderDefault = h('button', { type: 'button' }, 'Use the default folder');
    const keepDays = h('input', { type: 'number', min: '0', max: '3650', step: '1', inputmode: 'numeric' });
    const fps = h('select', null, options(FPS.map(value => [value, value])));
    const quality = h('select', null, options(QUALITY));
    const secrets = h('p');

    const custom = () => !BUILT_IN_EDITORS.includes(s.editor || 'default');

    const paint = () => {
      missed.value = s.missed || 'skip';
      autostart.checked = !!s.autostart;
      startMinimized.checked = !!s.startMinimized;
      startMinimized.disabled = !s.autostart;
      startMinimized.parentNode.classList.toggle('off', !s.autostart);
      fill(editor, options([
        ['default', 'The default app for the file'],
        (s.notepadPlus || s.editor === 'npp') && ['npp', 'Notepad++'],
        ['code', 'Visual Studio Code'],
        ['custom', 'Another program...']
      ].filter(Boolean)));
      editor.value = custom() ? 'custom' : s.editor || 'default';
      editorRow.hidden = !custom();
      editorPath.textContent = custom() ? s.editor : '';
      folder.textContent = s.downloadsNow || '';
      folderDefault.disabled = !s.downloadsDir;
      keepDays.value = String(Number.isFinite(Number(s.keepDays)) ? Number(s.keepDays) : 0);
      fps.value = String(s.fps || '10');
      quality.value = String(s.quality || '720');
      const mode = SECRET_TEXT[s.secrets] ? s.secrets : 'keychain';
      secrets.textContent = SECRET_TEXT[mode];
      secrets.className = mode === 'file' ? 'note' : '';
    };

    const set = async patch => {
      s = await api('settingsSet', patch);
      page.settings = s;
    };

    const run = async (control, work) => {
      const focused = document.activeElement === control;
      control.disabled = true;
      try {
        await work();
      } catch (error) {
        toast(error.message, true);
      } finally {
        control.disabled = false;
        paint();
        if (focused && isOpen() && control.isConnected && !control.disabled) control.focus();
      }
    };

    const pickEditor = control => run(control, async () => {
      const picked = await api('settingsPickEditor');
      if (!picked || picked.cancelled || !picked.path) return;
      await set({ editor: picked.path });
    });

    const updateAuto = h('input', { type: 'checkbox' });
    const updatePre = h('input', { type: 'checkbox' });
    const updateNow = h('button', { type: 'button' }, 'Check for update');
    const updateGet = h('button', { type: 'button', class: 'primary', hidden: true });
    const updateText = h('span', { class: 'update-text', role: 'status' });
    const updatePaint = () => {
      const prefs = updatePrefs();
      const state = updater.state;
      updateAuto.checked = prefs.auto;
      updatePre.checked = prefs.pre;
      updateGet.hidden = !(state && state.found);
      if (!state) {
        updateText.textContent = 'AEMU has not checked for updates yet.';
      } else if (state.kind === 'store') {
        updateText.textContent = `You have AEMU ${state.current}. The App Store keeps this copy up to date.`;
      } else if (state.found) {
        updateText.textContent = `AEMU ${state.found.version} is available. You have ${state.current}.${state.can ? '' : ` ${UPDATE_WHY[state.kind] || ''}`}`;
        updateGet.textContent = state.can ? 'Update and restart' : 'Open the download page';
      } else {
        updateText.textContent = `You have AEMU ${state.current}, the newest version. Last checked ${when(updater.checked)}.`;
      }
      const store = !!state && state.kind === 'store';
      updateText.title = updateText.textContent;
      updateAuto.disabled = updatePre.disabled = updateNow.disabled = store;
    };
    updateAuto.addEventListener('change', () => {
      localStorage.setItem('aemu-update-auto', updateAuto.checked ? 'on' : 'off');
    });
    updatePre.addEventListener('change', () => {
      localStorage.setItem('aemu-update-pre', updatePre.checked ? 'on' : 'off');
      run(updateNow, () => updateCheck(false));
    });
    updateNow.addEventListener('click', () => run(updateNow, async () => {
      updateText.textContent = 'Checking';
      try {
        const state = await updateCheck(false);
        if (state && state.found) await updateOffer(state);
      } finally {
        updatePaint();
      }
    }));
    updateGet.addEventListener('click', () => run(updateGet, () => updateOffer(updater.state)));
    window.addEventListener('aemu-update-checked', updatePaint);
    updatePaint();
    if (tauri && !updater.state) updateCheck(false).catch(() => {});

    missed.addEventListener('change', () => run(missed, () => set({ missed: missed.value })));
    autostart.addEventListener('change', () => run(autostart, () => set({ autostart: autostart.checked })));
    startMinimized.addEventListener('change', () => run(startMinimized, () => set({ startMinimized: startMinimized.checked })));
    editor.addEventListener('change', () => {
      if (editor.value === 'custom') pickEditor(editor);
      else run(editor, () => set({ editor: editor.value }));
    });
    editorChange.addEventListener('click', () => pickEditor(editorChange));
    folderChange.addEventListener('click', () => run(folderChange, async () => {
      const picked = await api('settingsPickFolder');
      if (!picked || picked.cancelled || !picked.path) return;
      await set({ downloadsDir: picked.path });
    }));
    folderDefault.addEventListener('click', () => run(folderDefault, () => set({ downloadsDir: '' })));
    keepDays.addEventListener('change', () => {
      const text = keepDays.value.trim();
      const days = Number(text);
      if (!/^\d+$/.test(text) || days > 3650) {
        toast('Enter a whole number of days from 0 to 3650.', true);
        paint();
        return;
      }
      if (days === Number(s.keepDays)) return;
      run(keepDays, () => set({ keepDays: days }));
    });
    fps.addEventListener('change', () => run(fps, async () => {
      await set({ fps: fps.value });
      mirror('fps', String(s.fps));
    }));
    quality.addEventListener('change', () => run(quality, async () => {
      await set({ quality: quality.value });
      mirror('quality', String(s.quality));
    }));

    fill(el.panel,
      tauri ? h('div', { class: 'update-row' }, updateText, updateGet, updateNow) : null,
      card('Scheduled Tasks',
        h('label', null, 'When a task was missed because this PC was off or AEMU was closed', missed)
      ),
      card('Starting up',
        h('label', { class: 'check' }, autostart, 'Start AEMU when I sign in to this computer'),
        h('label', { class: 'check' }, startMinimized, 'Start minimised to the tray when the computer starts it')
      ),
      tauri ? card('Updates',
        h('label', { class: 'check' }, updateAuto, 'Check for updates when AEMU opens, and every hour while it is running'),
        h('label', { class: 'check' }, updatePre, 'Get pre-release builds too')
      ) : null,
      card('Editor',
        h('label', null, 'Open files with', editor),
        editorRow
      ),
      card('Downloads',
        h('p', { class: 'settings-current' }, h('span', { class: 'muted' }, 'Builds and pictures are saved in '), folder),
        h('div', { class: 'row settings-actions' }, folderChange, folderDefault),
        h('label', null, 'Delete downloaded builds and pictures after this many days (0 keeps them)', keepDays)
      ),
      card('Live view defaults',
        h('div', { class: 'pair' },
          h('label', null, 'Frames per second', fps),
          h('label', null, 'Quality', quality)
        )
      ),
      card('Where secrets are kept', secrets)
    );
    paint();
  };

  const makeNode = (dest, fresh) => {
    const kind = KINDS.find(item => item.type === dest.type) || { type: dest.type, label: dest.type || 'Notification', hint: '', fields: [] };
    const node = { id: dest.id || null, dirty: !!fresh, open: !!fresh };
    let saved = dest;
    const remove = { secret: false, extra: false };
    const controls = {};
    const removers = {};
    const boxes = {};

    const toggle = h('button', { type: 'button', class: 'settings-toggle' });
    const name = h('input', { type: 'text', placeholder: kind.hint, maxlength: '80', autocomplete: 'off' });
    const nameLabel = h('label', { class: 'settings-name' }, h('span', null, 'Name'), name);
    const title = h('span', { class: 'settings-title' });
    const summary = h('span', { class: 'muted settings-summary' });
    const brief = h('div', { class: 'settings-brief' }, title, summary);
    const unsaved = h('span', { class: 'settings-unsaved' }, 'Not saved');
    const enabled = h('input', { type: 'checkbox' });
    const saveButton = h('button', { type: 'button', class: 'primary' }, 'Save');
    const testButton = h('button', { type: 'button' }, 'Test');
    const deleteButton = h('button', { type: 'button' }, 'Delete');

    const triggers = h('fieldset', { class: 'settings-triggers' },
      h('legend', null, 'Send when'),
      h('div', { class: 'settings-ticks' }, TRIGGERS.map(([key, label, tip]) => {
        boxes[key] = h('input', { type: 'checkbox' });
        return h('label', { class: 'check', title: tip }, boxes[key], label);
      }))
    );

    const picked = new Map();
    const limit = h('input', { type: 'checkbox' });
    const limitText = h('span');
    const repoButton = h('button', { type: 'button', class: 'settings-repo-button', 'aria-haspopup': 'listbox', 'aria-expanded': 'false' });
    const repoFind = h('input', { type: 'search', placeholder: 'Find a repository', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Find a repository' });
    const repoList = h('div', { class: 'settings-repo-list', role: 'listbox', 'aria-multiselectable': 'true', 'aria-label': 'Repositories' });
    const repoPanel = h('div', { class: 'settings-repo-panel', hidden: true }, repoFind, repoList);
    const repoPick = h('div', { class: 'settings-repo-pick' }, repoButton, repoPanel);
    const repoNames = () => {
      const names = new Map(((typeof app !== 'undefined' && app.repos) || []).map(repo => [repo.full.toLowerCase(), repo.full]));
      for (const [low, full] of picked) if (!names.has(low)) names.set(low, full);
      return [...names.values()].sort((a, b) => a.localeCompare(b));
    };
    const drawRepos = () => {
      const want = repoFind.value.trim().toLowerCase();
      const names = repoNames().filter(full => !want || full.toLowerCase().includes(want));
      fill(repoList, names.length ? names.map(full => {
        const on = picked.has(full.toLowerCase());
        return h('button', { type: 'button', class: `settings-repo${on ? ' on' : ''}`, role: 'option', 'aria-selected': String(on), onclick: () => {
          if (on) picked.delete(full.toLowerCase());
          else picked.set(full.toLowerCase(), full);
          node.dirty = true;
          drawRepos();
          mark();
        } }, h('span', { class: 'settings-repo-tick', 'aria-hidden': 'true' }, on ? '\u2713' : ''), h('span', { class: 'settings-repo-name' }, full));
      }) : h('p', { class: 'muted' }, want ? 'No repository matches.' : 'No repositories are loaded yet. Sign in and pick an organization first.'));
    };
    const outside = event => {
      if (!repoPick.contains(event.target)) repoShow(false);
    };
    const leave = event => {
      if (event.key !== 'Escape' || !repoPick.isConnected) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      repoShow(false);
      repoButton.focus();
    };
    const repoShow = open => {
      repoPanel.hidden = !open;
      repoButton.setAttribute('aria-expanded', String(open));
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', leave, true);
      if (!open) return;
      repoFind.value = '';
      drawRepos();
      document.addEventListener('pointerdown', outside, true);
      document.addEventListener('keydown', leave, true);
      repoFind.focus();
    };
    repoButton.addEventListener('click', () => repoShow(repoPanel.hidden));
    for (const kind of ['input', 'change']) repoFind.addEventListener(kind, event => {
      event.stopPropagation();
      drawRepos();
    });
    const repos = h('fieldset', { class: 'settings-triggers settings-repos' },
      h('legend', null, 'For'),
      h('div', { class: 'settings-repo-row' },
        h('label', { class: 'check settings-switch', title: 'Off: this notification is sent for every repository. On: only for the repositories you choose.' }, limit, limitText),
        repoPick
      ),
      h('p', { class: 'muted settings-repo-note' }, 'With selected repositories, this notification is sent only when the event happens in one of them. Log on is not about a repository, so it is still sent.')
    );

    const fields = kind.fields.map(field => {
      const wide = field.wide ? ' wide' : '';
      const text = [field.label, field.hint && h('span', { class: 'settings-hint' }, ` (${field.hint})`)];
      if (field.kind === 'select') {
        controls[field.key] = h('select', null, options(field.options));
        return h('label', { class: `settings-field${wide}` }, text, controls[field.key]);
      }
      if (field.kind === 'number') {
        controls[field.key] = h('input', { type: 'number', min: '1', max: '65535', step: '1', inputmode: 'numeric' });
        return h('label', { class: `settings-field${wide}` }, text, controls[field.key]);
      }
      if (field.kind === 'secret' || field.kind === 'extra') {
        controls[field.key] = h('input', { type: 'password', autocomplete: 'new-password', spellcheck: 'false' });
        controls[field.key].addEventListener('input', () => {
          if (controls[field.key].value) remove[field.key] = false;
        });
        if (!field.optional) return h('label', { class: `settings-field${wide}` }, text, controls[field.key]);
        removers[field.key] = h('button', { type: 'button', class: 'quiet', onclick: () => {
          remove[field.key] = true;
          controls[field.key].value = '';
          node.dirty = true;
          mark();
          controls[field.key].focus();
        } }, 'Remove the saved one');
        return h('div', { class: `settings-field${wide}` }, h('label', null, text, controls[field.key]), removers[field.key]);
      }
      controls[field.key] = h('input', { type: 'text', placeholder: field.placeholder, autocomplete: 'off', spellcheck: 'false' });
      return h('label', { class: `settings-field${wide}` }, text, controls[field.key]);
    });

    const tested = h('p', { class: 'settings-tested', role: 'status', hidden: true });
    const body = h('div', { class: 'settings-node-body' },
      tested,
      triggers,
      repos,
      fields.length ? h('div', { class: 'settings-fields' }, fields) : null,
      kind.note ? h('p', { class: 'muted' }, kind.note) : null
    );

    node.el = h('section', { class: 'card settings-node' },
      h('div', { class: 'settings-node-head' },
        toggle,
        h('strong', { class: 'settings-kind' }, kind.label),
        nameLabel,
        brief,
        unsaved,
        h('label', { class: 'check' }, enabled, 'On'),
        h('div', { class: 'row settings-node-buttons' }, saveButton, testButton, deleteButton)
      ),
      body
    );

    const mark = () => {
      const ticked = TRIGGERS.filter(([key]) => boxes[key].checked).map(([, label]) => label);
      title.textContent = name.value.trim() || 'No name';
      const scope = limit.checked ? `${picked.size} ${picked.size === 1 ? 'repository' : 'repositories'}` : '';
      summary.textContent = (ticked.length ? ticked.join(', ') : 'Nothing ticked') + (scope ? `. Only ${scope}` : '');
      limitText.textContent = limit.checked ? 'Selected repositories' : 'All repositories';
      repoPick.hidden = !limit.checked;
      if (!limit.checked && !repoPanel.hidden) repoShow(false);
      repoButton.textContent = picked.size ? `${scope} selected` : 'Choose repositories';
      repoButton.title = [...picked.values()].sort((a, b) => a.localeCompare(b)).join('\n');
      brief.hidden = node.open;
      nameLabel.hidden = !node.open;
      body.hidden = !node.open;
      toggle.textContent = node.open ? '\u25BE' : '\u25B8';
      toggle.setAttribute('aria-expanded', String(node.open));
      toggle.setAttribute('aria-label', `${node.open ? 'Hide' : 'Show'} the details of this ${kind.label} notification`);
      toggle.title = node.open ? 'Hide details' : 'Show details';
      unsaved.hidden = !node.dirty;
      node.el.classList.toggle('off', !enabled.checked);
      for (const field of kind.fields) {
        if (field.kind !== 'secret' && field.kind !== 'extra') continue;
        const has = field.kind === 'secret' ? !!saved.hasSecret : !!saved.hasExtra;
        controls[field.key].placeholder = remove[field.key] ? 'Will be removed when you save.' : has ? 'Saved. Type to replace.' : field.placeholder || '';
        if (removers[field.key]) removers[field.key].hidden = !has || remove[field.key];
      }
    };

    const put = from => {
      saved = from || {};
      node.id = saved.id || null;
      name.value = saved.name || '';
      enabled.checked = saved.enabled !== false;
      for (const [key] of TRIGGERS) boxes[key].checked = !!(saved.triggers && saved.triggers[key]);
      picked.clear();
      limit.checked = Array.isArray(saved.repos);
      for (const full of limit.checked ? saved.repos : []) picked.set(String(full).toLowerCase(), String(full));
      if (!repoPanel.hidden) repoShow(false);
      for (const field of kind.fields) {
        if (field.kind === 'secret' || field.kind === 'extra') {
          controls[field.key].value = '';
          remove[field.key] = false;
        } else {
          const value = saved[field.key];
          controls[field.key].value = value === undefined || value === null || value === '' ? (field.value === undefined ? '' : String(field.value)) : String(value);
        }
      }
    };

    const collect = () => {
      const out = { ...saved, type: kind.type, name: name.value.trim(), enabled: enabled.checked, triggers: {} };
      delete out.hasSecret;
      delete out.hasExtra;
      if (node.id) out.id = node.id;
      else delete out.id;
      for (const [key] of TRIGGERS) out.triggers[key] = boxes[key].checked;
      delete out.repos;
      if (limit.checked) {
        if (!picked.size) throw new Error('Choose at least one repository, or switch back to All repositories.');
        out.repos = [...picked.values()].sort((a, b) => a.localeCompare(b));
      }
      const request = { dest: out };
      for (const field of kind.fields) {
        const control = controls[field.key];
        if (field.kind === 'secret' || field.kind === 'extra') {
          const typed = field.raw ? control.value : control.value.trim();
          if (typed) request[field.key] = typed;
          else if (remove[field.key]) request[field.key] = false;
        } else if (field.kind === 'number') {
          const port = Number(control.value);
          if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`${field.label} must be a whole number from 1 to 65535.`);
          out[field.key] = port;
        } else {
          out[field.key] = control.value.trim();
        }
      }
      return request;
    };

    const busy = flag => {
      node.el.querySelectorAll('input, select, button').forEach(control => {
        control.disabled = flag;
      });
    };

    const act = (button, work) => guard(button, async () => {
      busy(true);
      try {
        await work();
      } finally {
        busy(false);
        mark();
      }
    });

    const save = async () => {
      const result = await api('notifySave', collect());
      put(result && typeof result === 'object' ? result : saved);
      node.dirty = false;
      announce();
    };

    toggle.addEventListener('click', () => {
      node.open = !node.open;
      mark();
    });
    const touch = () => {
      node.dirty = true;
      mark();
    };
    node.el.addEventListener('input', touch);
    node.el.addEventListener('change', touch);
    saveButton.addEventListener('click', () => act(saveButton, async () => {
      await save();
      toast('Saved.');
    }));
    testButton.addEventListener('click', () => act(testButton, async () => {
      if (node.dirty || !node.id) await save();
      tested.className = 'settings-tested muted';
      tested.textContent = 'Sending the test';
      tested.hidden = false;
      node.open = true;
      const time = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      try {
        const result = await api('notifyTest', { id: node.id });
        tested.className = 'settings-tested good';
        tested.textContent = `Test sent at ${time()}. ${(result && result.answer) || ''}`.trim();
        toast('Test sent.');
      } catch (error) {
        tested.className = 'settings-tested bad';
        tested.textContent = `Test failed at ${time()}. ${error.message}`;
        throw error;
      }
    }));
    deleteButton.addEventListener('click', () => guard(deleteButton, async () => {
      const label = name.value.trim() || kind.label;
      if (!(await ask(`Delete the notification "${label}"? This cannot be undone.`, 'Delete'))) return;
      busy(true);
      try {
        if (node.id) {
          await api('notifyDelete', { id: node.id });
          announce();
        }
        page.nodes = page.nodes.filter(item => item !== node);
        paintNodes();
        if (el.add && el.add.isConnected) el.add.focus();
      } finally {
        busy(false);
        mark();
      }
    }));

    node.focus = () => name.focus();
    put(dest);
    mark();
    return node;
  };

  const paintNodes = () => {
    if (!el.list) return;
    fill(el.list, page.nodes.map(node => node.el));
    el.empty.hidden = page.nodes.length > 0;
  };

  const addMenu = event => {
    event.stopPropagation();
    const box = el.add.getBoundingClientRect();
    popMenu(
      { preventDefault: () => {}, stopPropagation: () => {}, clientX: box.left, clientY: box.bottom + 4 },
      KINDS.map(kind => [kind.label, () => addNode(kind.type)])
    );
    const first = $('menu').querySelector('button:not(:disabled)');
    if (first) first.focus();
  };

  const addNode = type => {
    if (!isOpen() || page.tab !== 'notifications') return;
    const node = makeNode({ type, name: '', enabled: true, triggers: {} }, true);
    page.nodes.push(node);
    paintNodes();
    node.el.scrollIntoView({ block: 'nearest' });
    node.focus();
  };

  const renderNotifications = () => {
    el.list = h('div', { class: 'settings-nodes' });
    el.empty = h('p', { class: 'muted' }, 'No notifications yet. Click + to add one.');
    el.add = h('button', { type: 'button', class: 'primary settings-add', title: 'Add a notification', 'aria-label': 'Add a notification', 'aria-haspopup': 'menu', onclick: addMenu }, '+');
    fill(el.panel,
      h('div', { class: 'settings-head' },
        h('div', null,
          h('h2', null, 'Notifications'),
          h('p', { class: 'muted' }, 'Each notification sends to one place when the things you tick happen. You can add several of each kind.')
        ),
        el.add
      ),
      el.empty,
      el.list
    );
    paintNodes();
  };

  const renderDevices = list => {
    const devices = Array.isArray(list) ? list : [];
    if (!devices.length) {
      fill(el.panel, card('Authorised devices',
        h('p', { class: 'muted' }, 'No phones or tablets are paired with this computer. To pair one, open the Remote control tab, turn remote control on and click +. Devices paired with a runner are listed on that runner, in the Runners tab.')
      ));
      return;
    }
    fill(el.panel, card('Authorised devices',
      h('ul', { class: 'settings-devices' }, devices.map(device => h('li', null,
        h('div', { class: 'settings-device' },
          h('strong', null, device.name || 'Unnamed device'),
          h('span', { class: 'muted' }, device.state === 'waiting' ? `Waiting for the phone to scan its code \u00B7 Added ${when(device.added)}` : `Added ${when(device.added)} \u00B7 Last used ${device.last ? when(device.last) : 'never'}`)
        ),
        h('button', { type: 'button', onclick: event => guard(event.currentTarget, async () => {
          if (!(await ask(`Revoke "${device.name || 'this device'}"? Its connection is cut straight away, and it cannot connect to this computer until it is paired again.`, 'Revoke'))) return;
          await api('hostRevoke', { id: device.id });
          toast('Device revoked.');
          if (isOpen() && page.tab === 'devices') show('devices');
        }) }, 'Revoke')
      )))
    ));
  };

  const cover = flag => {
    if (flag) {
      page.inert = [document.querySelector('header'), $('signin'), $('work')].filter(node => node && !node.inert);
      page.inert.forEach(node => {
        node.inert = true;
      });
    } else {
      page.inert.forEach(node => {
        node.inert = false;
      });
      page.inert = [];
    }
  };

  const openSettings = tabName => {
    if (app.state && !app.state.signedIn) return;
    build();
    const box = $('settings');
    const wasOpen = !box.hidden;
    box.hidden = false;
    if (!wasOpen) cover(true);
    show(tabName || page.tab);
    box.scrollTop = 0;
    el.tabs[page.tab].focus();
  };

  const closeSettings = () => {
    const box = $('settings');
    if (box.hidden) return;
    box.hidden = true;
    page.seq += 1;
    cover(false);
    const opener = $('open-settings');
    if (opener && !opener.hidden) opener.focus();
  };

  const settingsSignedIn = isSignedIn => {
    $('open-settings').hidden = !isSignedIn;
    if (isSignedIn) return;
    closeSettings();
    page.nodes = [];
    page.settings = null;
  };

  window.openSettings = openSettings;
  window.closeSettings = closeSettings;
  window.settingsSignedIn = settingsSignedIn;

  $('open-settings').addEventListener('click', () => openSettings());

  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !isOpen()) return;
    if ($('ask') && $('ask').open) return;
    if ($('menu') && !$('menu').hidden) return;
    if (document.querySelector('.settings-repo-panel:not([hidden])')) return;
    if ($('live') && !$('live').hidden) return;
    event.preventDefault();
    closeSettings();
  }, true);

  if (app.state) settingsSignedIn(!!app.state.signedIn);
})();
