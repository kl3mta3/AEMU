const monitorPage = { open: new Map() };
const RUNS_KEPT = 200;

function openMonitor(runner) {
  if (tauri && !windowMode) {
    return void window.__TAURI__.core.invoke('open_window', { kind: 'monitor', id: runner.id, repo: '', branch: '', runner: '' }).catch(() => startMonitor(runner, false));
  }
  startMonitor(runner, false);
}

function startMonitor(runner, asWindow) {
  if (monitorPage.open.has(runner.id)) return;
  const root = h('div', { class: asWindow ? 'window-page monitor' : 'modal monitor' });
  const panel = h('div', { class: 'panel', role: 'dialog', 'aria-label': `Monitor for ${runner.name}` });
  root.append(panel);
  document.body.append(root);
  const view = { runner, root, panel, data: null, cache: null, error: '', asWindow, timer: 0, runs: new Map(), status: '', result: '' };
  monitorPage.open.set(runner.id, view);
  view.close = () => {
    clearInterval(view.timer);
    monitorPage.open.delete(runner.id);
    root.remove();
    if (asWindow && window.__TAURI__ && window.__TAURI__.window) window.__TAURI__.window.getCurrentWindow().close();
  };
  view.call = (op, body) => api('runnerCall', { id: runner.id, op, body: body || {} });
  view.load = async withCache => {
    try {
      view.data = await view.call('monitor');
      if (withCache || !view.runs.size) {
        const rows = await view.call('historyList', { limit: RUNS_KEPT }).catch(() => []);
        view.runs = new Map(rows.map(row => [row.id, row]));
      }
      view.data.history.forEach(row => view.runs.set(row.id, row));
      if (withCache || !view.cache) view.cache = await view.call('cacheInfo');
      view.error = '';
    } catch (error) {
      view.error = error.message;
    }
    if (root.isConnected) drawMonitor(view);
  };
  view.act = (button, work) => guard(button, async () => { await work(); await view.load(false); });
  drawMonitor(view);
  view.load(true);
  view.timer = setInterval(() => {
    if (!root.isConnected) return void clearInterval(view.timer);
    if (!document.querySelector('.runner-dialog') && !$('ask').open) view.load(false);
  }, 5000);
}

function monitorHistory(view, task) {
  return guard(null, async () => {
    const rows = await view.call('historyList', { task: task.id, limit: 50 });
    runnerDialog(`Past runs: ${task.name}`, h('ul', { class: 'history' }, rows.length ? rows.map(row => monitorRow(row)) : h('li', { class: 'muted' }, 'This task has not run yet.')));
  });
}

function runResult(row) {
  if (row.ok) return 'Succeeded';
  if (row.body && row.body.kind === 'missed') return 'Missed';
  return row.body && row.body.text === 'Stopped by hand.' ? 'Stopped' : 'Failed';
}

function monitorRuns(view) {
  const pick = (label, options, changed) => h('select', { 'aria-label': label, onchange: event => { changed(event.target.value); drawRuns(view, true); } },
    options.map(([value, text]) => h('option', { value }, text)));
  const result = pick('Filter recent runs by result', [['', 'Any result'], ['Succeeded', 'Succeeded'], ['Failed', 'Failed'], ['Missed', 'Missed'], ['Stopped', 'Stopped']], value => { view.result = value; });
  const status = pick('Filter recent runs by status', [['', 'Any status'], ['running', 'Running'], ['finished', 'Finished']], value => {
    view.status = value;
    result.disabled = value === 'running';
    if (result.disabled) result.value = view.result = '';
  });
  const list = h('ul', { class: 'history runs-box', tabindex: '0', 'aria-label': 'Recent runs' });
  const count = h('span', { class: 'muted', role: 'status' });
  return { list, count, key: '', node: h('div', null,
    h('div', { class: 'spread' }, h('h3', null, 'Recent runs'), h('div', { class: 'row runs-filter' }, count, status, result)),
    list
  ) };
}

function drawRuns(view, toTop) {
  const { data, runsPart } = view;
  const names = new Map(data.tasks.map(task => [task.id, task.name]));
  const going = view.status === 'finished' || view.result ? [] : [
    ...data.running.map(id => [names.get(id) || 'A task', 'Scheduled Task']),
    ...data.jobs.map(job => [job.label || 'An event', `sent by ${job.name || 'a task'} on a paired computer`])
  ];
  const all = [...view.runs.values()].sort((a, b) => b.id - a.id).slice(0, RUNS_KEPT);
  const done = view.status === 'running' ? [] : all.filter(row => !view.result || runResult(row) === view.result);
  const key = JSON.stringify([view.status, view.result, going, done.map(row => [row.id, names.get(row.task)])]);
  if (key === runsPart.key) return;
  runsPart.key = key;
  const { list, count } = runsPart;
  const fromEnd = list.scrollHeight - list.scrollTop;
  const moved = list.scrollTop > 0;
  const total = all.length + data.running.length + data.jobs.length;
  const filtered = view.status || view.result;
  count.textContent = filtered ? `${going.length + done.length} of ${total}` : '';
  fill(list,
    going.map(([name, from]) => h('li', null, h('div', { class: 'spread' },
      h('span', null, h('strong', null, name), h('span', { class: 'muted' }, ` · ${from}`)),
      h('span', { class: 'going' }, 'Running')
    ))),
    done.map(row => monitorRow(row, names)),
    going.length + done.length ? null : h('li', { class: 'muted' }, total ? 'No recent runs match these filters.' : 'Nothing has run yet.')
  );
  if (toTop) list.scrollTop = 0;
  else if (moved) list.scrollTop = list.scrollHeight - fromEnd;
}

function monitorRow(row, names) {
  const name = names && (names.get(row.task) || (row.body && row.body.name));
  const result = runResult(row);
  return h('li', null,
    h('div', { class: 'spread' },
      h('strong', null, `${new Date(row.at).toLocaleString()}${name ? ` · ${name}` : ''}`),
      h('span', { class: row.ok ? 'good' : 'bad' }, result)
    ),
    h('div', { class: 'muted' }, `${(row.body && row.body.reason) || ''} ${(row.body && row.body.text) || ''}`.trim()),
    ((row.body && row.body.steps) || []).map(step => h('div', { class: `step ${step.ok ? 'good' : 'bad'}` }, `${step.ok ? 'OK' : 'Failed'}: ${step.label} — ${step.text}`))
  );
}

function drawMonitor(view) {
  const { runner, data, panel } = view;
  const head = h('div', { class: 'spread' },
    h('h2', null, `Runner: ${runner.name}`),
    h('div', { class: 'row' },
      h('button', { onclick: click => guard(click.target, () => view.load(true)) }, 'Refresh'),
      h('button', { onclick: view.close }, 'Close')
    )
  );
  if (!data) {
    view.runsPart = null;
    return void fill(panel, head, view.error ? h('p', { class: 'error' }, view.error) : h('p', { class: 'muted', role: 'status' }, 'Loading...'));
  }
  const about = data.about;
  const owner = about.owner !== false;
  const names = new Map(data.tasks.map(task => [task.id, task.name]));
  const tasks = [...data.tasks].sort((a, b) => (a.next || Infinity) - (b.next || Infinity));
  const running = data.running.map(id => ({ id, name: names.get(id) || 'A task' }));
  if (!view.runsPart) {
    view.runsPart = monitorRuns(view);
    view.above = h('div', { class: 'part' });
    view.below = h('div', { class: 'part' });
    fill(panel, view.above, view.runsPart.node, view.below);
  }
  fill(view.above,
    head,
    view.error ? h('p', { class: 'error' }, `Could not reach the runner just now: ${view.error}`) : null,
    h('p', { class: 'runner-status' },
      h('span', { class: 'good' }, 'Online'), ` · ${runner.url} · version ${about.version} · `,
      about.signedIn ? `GitHub: signed in as ${about.user ? about.user.login : 'someone'}` : runnerSignedOut(about),
      ` · pairing by ${about.pairing === 'secret' ? 'secret' : 'log code'}`,
      about.spareRefused ? ' · backup token refused, it needs a new one' : about.spare ? ' · backup token set' : '',
      about.checks ? ' · sign-in checks on' : ''
    ),

    h('h3', null, 'Running now'),
    h('ul', { class: 'history' },
      running.map(item => h('li', null, h('div', { class: 'spread' },
        h('span', null, h('strong', null, item.name), h('span', { class: 'muted' }, ' · Scheduled Task')),
        h('button', { onclick: click => view.act(click.target, async () => { await view.call('taskStop', { id: item.id }); toast('Stopping after the current event.'); }) }, 'Stop')
      ))),
      data.jobs.map(job => h('li', null, h('div', { class: 'spread' },
        h('span', null, h('strong', null, job.label || 'An event'), h('span', { class: 'muted' }, ` · sent by ${job.name || 'a task'} on a paired computer`)),
        h('button', { onclick: click => view.act(click.target, async () => { await view.call('jobStop', { task: job.task }); toast('Stopping.'); }) }, 'Stop')
      ))),
      !running.length && !data.jobs.length ? h('li', { class: 'muted' }, 'Nothing is running.') : null
    ),

    h('h3', null, 'Schedule'),
    h('ul', { class: 'history' },
      tasks.map(task => {
        const busy = data.running.includes(task.id);
        return h('li', { class: task.enabled ? '' : 'off' },
          h('div', { class: 'spread' },
            h('span', null, h('strong', null, task.name), h('span', { class: 'muted' }, ` · ${task.repo}${task.branch ? ` · ${task.branch}` : ''} · ${busy ? 'Running' : nextText(task)}`)),
            h('div', { class: 'row' },
              h('button', { onclick: click => view.act(click.target, () => view.call('taskSave', { task: { ...task, enabled: !task.enabled } })) }, task.enabled ? 'Turn off' : 'Turn on'),
              busy
                ? h('button', { onclick: click => view.act(click.target, async () => { await view.call('taskStop', { id: task.id }); toast('Stopping after the current event.'); }) }, 'Stop')
                : h('button', { onclick: click => view.act(click.target, async () => { await view.call('taskRun', { id: task.id }); toast('Started.'); }) }, 'Run now'),
              h('button', { onclick: () => monitorHistory(view, task) }, 'Past runs'),
              h('button', { onclick: click => view.act(click.target, async () => {
                if (!(await ask(`Remove the Scheduled Task "${task.name}" from ${runner.name}? This cannot be undone.`, 'Remove'))) return;
                await view.call('taskDelete', { id: task.id });
                window.dispatchEvent(new CustomEvent('aemu-runners-changed'));
              }) }, 'Remove')
            )
          )
        );
      }),
      !tasks.length ? h('li', { class: 'muted' }, 'No Scheduled Tasks live on this runner. To put one here, right-click a task in the Schedule tab and choose "Send to" this runner, or put its events under a Runner node.') : null
    )
  );
  drawRuns(view);
  fill(view.below,
    h('div', { class: 'spread' },
      h('h3', null, 'Paired devices'),
      owner ? h('button', { onclick: click => guard(click.target, () => runnerAddDevice(runner, () => view.load(false))) }, 'Add a device') : null
    ),
    h('ul', { class: 'history' },
      data.devices.map(device => h('li', null,
        h('div', { class: 'spread' },
          h('strong', null, `${device.name}${device.id === about.device ? ' (this computer)' : ''}`),
          owner && device.id !== about.device ? h('button', { onclick: click => view.act(click.target, async () => {
            if (!(await ask(`Stop "${device.name}" from using ${runner.name}?`, 'Revoke'))) return;
            await view.call('deviceRevoke', { id: device.id });
          }) }, 'Revoke on this runner') : null
        ),
        h('div', { class: 'muted' }, `${device.owner === false ? 'Added with a device key' : 'Paired with the secret or pairing code'} · paired ${new Date(device.added).toLocaleString()} · last used ${new Date(device.last).toLocaleString()}`)
      )),
      data.invites.map(invite => h('li', null, h('div', { class: 'spread' },
        h('span', { class: 'muted' }, `A key for "${invite.name}" is waiting to be used. It stops working at ${new Date(invite.ends).toLocaleTimeString()}.`),
        owner && invite.tag ? h('button', { onclick: click => view.act(click.target, () => view.call('deviceRevokeTag', { tag: invite.tag })) }, 'Cancel the key') : null
      )))
    ),
    owner ? null : h('p', { class: 'muted' }, 'This computer was added with a device key, so it cannot add or remove devices or change the secret.'),

    h('h3', null, 'Upkeep'),
    h('div', { class: 'spread' },
      h('span', null, view.cache ? `Cache: ${view.cache.repos} repository ${view.cache.repos === 1 ? 'copy' : 'copies'}, ${size(view.cache.bytes)}` : 'Cache: checking'),
      h('button', { disabled: !view.cache || !view.cache.repos, onclick: click => guard(click.target, async () => {
        if (!(await ask(`Clear the cache on ${runner.name}? It deletes the runner's own copies of your repositories. Nothing on GitHub is touched, and the runner downloads a copy again the next time a Repository event needs it.`, 'Clear the cache'))) return;
        const found = await view.call('cacheClear');
        toast(`Cleared ${size(found.freed)}.`);
        await view.load(true);
      }) }, 'Clear the cache')
    ),
    data.ports ? h('p', { class: 'runner-ports' }, h('strong', null, 'Ports: '), [
      data.ports.host && data.ports.host !== data.ports.web ? `web ${data.ports.host} on the server (${data.ports.web} inside the container)` : `web ${data.ports.web}`,
      data.ports.stun ? `direct-connection checks UDP ${data.ports.stun}` : 'direct-connection checks none',
      `video relay UDP ${data.ports.video} and UDP ${data.ports.low} to ${data.ports.high}`
    ].join(' · ')) : null,
    data.relay ? h('div', { class: 'spread' },
      h('span', null, data.relay.on
        ? `Relay: on · ${data.relay.computers} computer${data.relay.computers === 1 ? '' : 's'} waiting for a phone · ${data.relay.links} link${data.relay.links === 1 ? '' : 's'} open · ${size(data.relay.moved)} passed since the runner started`
        : 'Relay: off. Phones cannot reach a PC through this runner.'),
      owner ? h('button', { onclick: click => view.act(click.target, async () => {
        if (data.relay.on && !(await ask(`Turn the relay off on ${runner.name}? Phones connected through it are cut off straight away.`, 'Turn it off'))) return;
        await view.call('relaySet', { on: !data.relay.on });
      }) }, data.relay.on ? 'Turn the relay off' : 'Turn the relay on') : null
    ) : null,
    data.video && data.video.on ? h('div', { class: 'spread' },
      h('span', null, `Video relay: on · ${data.video.host}, UDP port ${data.video.port} and ports ${data.video.low} to ${data.video.high}. Video that passes through it uses this server's data.`),
      owner ? h('button', { onclick: click => view.act(click.target, async () => {
        if (!(await ask(`Turn the video relay off on ${runner.name}? New live screens can no longer use it from this moment. Ones already passing through it end within about 10 minutes.`, 'Turn it off'))) return;
        await view.call('turnSet', { on: false });
      }) }, 'Turn the video relay off') : null
    ) : null,
    data.video && !data.video.on ? h('div', { class: 'spread' },
      h('span', null, 'Video relay: off. It lets you watch a live screen from networks where a direct connection fails, such as mobile data.'),
      owner ? h('span', { class: 'video-set' },
        h('input', { type: 'text', class: 'video-host', value: view.videoHost === undefined ? (data.video.host || data.video.guess || '') : view.videoHost, placeholder: 'turn.example.com or 203.0.113.10', spellcheck: 'false', 'aria-label': 'Address of this server for the video relay', oninput: box => { view.videoHost = box.target.value; } }),
        h('button', { onclick: click => view.act(click.target, async () => {
          const host = (view.videoHost === undefined ? (data.video.host || data.video.guess || '') : view.videoHost).trim();
          if (!host) throw new Error('Enter an address that points straight at this server first.');
          if (!(await ask(`Turn the video relay on for ${runner.name} at ${host}? Live screens that cannot connect directly will pass their video through this server, which uses its data allowance.`, 'Turn it on'))) return;
          await view.call('turnSet', { on: true, host });
          view.videoHost = undefined;
        }) }, 'Turn the video relay on')
      ) : null
    ) : null,
    data.video && !data.video.on && owner ? h('p', { class: 'muted' }, `The address must point straight at the server, not through a proxy such as Cloudflare. The server must also let in UDP port ${data.video.port} and UDP ports ${data.video.low} to ${data.video.high}; on Coolify or Docker, publish them to the runner. AEMU cannot open them for you.`) : null,
    ...(data.services ? [
      ['ntfy', data.services.ntfy, 'ntfy server', 'on. Notifications set to this runner can be read in the ntfy app.', 'off. ntfy notifications sent through this runner fail until it is on again.', `Turn the ntfy server off on ${runner.name}? Notifications that use this runner as their ntfy server stop arriving.`],
      ['hooks', data.services.hooks, 'Webhooks', 'on. Calls to this runner\'s /hook address are accepted with a valid key.', 'off. Every webhook call to this runner is refused.', `Turn webhooks off on ${runner.name}? Outside systems can no longer start or continue tasks on this runner.`],
      data.services.stunPort ? ['stun', data.services.stun, 'Direct-connection checks', `on, UDP port ${data.services.stunPort}. They let a phone and a PC try a direct connection before using the relay.`, 'off. Phones using this runner as their relay always go through the relay.', `Turn direct-connection checks off on ${runner.name}? Phones will always go through the relay, which is slower.`] : null
    ].filter(Boolean).map(([name, on, label, onText, offText, question]) => h('div', { class: 'spread' },
      h('span', null, `${label}: ${on ? onText : offText}`),
      owner ? h('button', { onclick: click => view.act(click.target, async () => {
        if (on && !(await ask(question, 'Turn it off'))) return;
        await view.call('serviceSet', { name, on: !on });
      }) }, on ? 'Turn it off' : 'Turn it on') : null
    )) : []),
    (data.blocked || []).length ? h('p', { class: 'muted' }, 'Addresses blocked from pairing after too many wrong tries:') : h('p', { class: 'muted' }, 'No addresses are blocked from pairing.'),
    h('ul', { class: 'history' }, (data.blocked || []).map(item => h('li', null, h('div', { class: 'spread' },
      h('span', null, h('strong', null, item.ip), h('span', { class: 'muted' }, ` · ${item.long ? 'blocked for 6 hours' : 'blocked for 15 minutes'}, until ${new Date(item.until).toLocaleTimeString()}`)),
      owner ? h('button', { onclick: click => view.act(click.target, () => view.call('blockClear', { ip: item.ip })) }, 'Unblock') : null
    )))),
    owner && about.pairing !== 'secret' ? h('div', { class: 'spread' },
      h('span', null, 'Secret: not set. This runner pairs with a code from its log.'),
      h('button', { onclick: click => runnerRefreshSecret(runner, click.target, () => view.load(false), about) }, 'Give it a secret')
    ) : null,
    owner && about.pairing === 'secret' ? h('div', { class: 'danger-zone', role: 'group', 'aria-label': 'Danger zone' },
      h('strong', null, 'Danger zone'),
      h('div', { class: 'spread' },
        h('span', null, 'Secret: set. New computers need it to pair. Refreshing it stops the old one working; devices that are already paired stay paired.'),
        h('button', { class: 'danger', onclick: click => runnerRefreshSecret(runner, click.target, () => view.load(false), about) }, 'Refresh the secret')
      )
    ) : null
  );
}

if (windowMode === 'monitor') {
  document.body.classList.add('window-mode');
  const wanted = new URLSearchParams(location.search).get('id') || '';
  (async () => {
    let found = null;
    for (let attempt = 0; attempt < 40 && !found; attempt++) {
      found = await api('runnerList').then(list => list.find(each => each.id === wanted)).catch(() => null);
      if (!found) await sleep(250);
    }
    if (!found) {
      document.body.append(h('div', { class: 'window-page' }, h('div', { class: 'panel' }, h('p', { class: 'error' }, 'That runner is no longer paired with this computer.'))));
      return;
    }
    startMonitor(found, true);
  })();
}
