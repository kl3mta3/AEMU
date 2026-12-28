const monitorPage = { open: new Map() };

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
  const view = { runner, root, panel, data: null, cache: null, error: '', asWindow, timer: 0 };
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

function monitorRow(row, names) {
  const name = names && names.get(row.task);
  return h('li', null,
    h('div', { class: 'spread' },
      h('strong', null, `${new Date(row.at).toLocaleString()}${name ? ` · ${name}` : ''}`),
      h('span', { class: row.ok ? 'good' : 'bad' }, row.ok ? 'Worked' : row.body && row.body.kind === 'missed' ? 'Missed' : 'Failed')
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
    return void fill(panel, head, view.error ? h('p', { class: 'error' }, view.error) : h('p', { class: 'muted', role: 'status' }, 'Loading...'));
  }
  const about = data.about;
  const owner = about.owner !== false;
  const names = new Map(data.tasks.map(task => [task.id, task.name]));
  const tasks = [...data.tasks].sort((a, b) => (a.next || Infinity) - (b.next || Infinity));
  const running = data.running.map(id => ({ id, name: names.get(id) || 'A task' }));
  fill(panel,
    head,
    view.error ? h('p', { class: 'error' }, `Could not reach the runner just now: ${view.error}`) : null,
    h('p', { class: 'runner-status' },
      h('span', { class: 'good' }, 'Online'), ` · ${runner.url} · version ${about.version} · `,
      about.signedIn ? `GitHub: signed in as ${about.user ? about.user.login : 'someone'}` : h('span', { class: 'bad' }, 'GitHub: not signed in'),
      ` · pairing by ${about.pairing === 'secret' ? 'secret' : 'log code'}`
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
      !tasks.length ? h('li', { class: 'muted' }, 'No Scheduled Tasks live on this runner. To put one here, make it in the Schedule tab with its events under a Runner node.') : null
    ),

    h('h3', null, 'Recent runs'),
    h('ul', { class: 'history' }, data.history.length ? data.history.map(row => monitorRow(row, names)) : h('li', { class: 'muted' }, 'Nothing has run yet.')),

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
    data.relay ? h('div', { class: 'spread' },
      h('span', null, data.relay.on
        ? `Relay: on · ${data.relay.computers} computer${data.relay.computers === 1 ? '' : 's'} waiting for a phone · ${data.relay.links} link${data.relay.links === 1 ? '' : 's'} open · ${size(data.relay.moved)} passed since the runner started`
        : 'Relay: off. Phones cannot reach a PC through this runner.'),
      owner ? h('button', { onclick: click => view.act(click.target, async () => {
        if (data.relay.on && !(await ask(`Turn the relay off on ${runner.name}? Phones connected through it are cut off straight away.`, 'Turn it off'))) return;
        await view.call('relaySet', { on: !data.relay.on });
      }) }, data.relay.on ? 'Turn the relay off' : 'Turn the relay on') : null
    ) : null,
    data.video ? h('div', { class: 'spread' },
      h('span', null, !data.video.ready
        ? 'Video relay: not set up. It lets you watch a live screen from networks where a direct connection fails, such as mobile data. See the runner\'s README.'
        : data.video.on
          ? `Video relay: on · ${data.video.host}, UDP port ${data.video.port} and ports ${data.video.low} to ${data.video.high}. Video that passes through it uses this server\'s data.`
          : 'Video relay: off. Live screens can only connect directly.'),
      owner && data.video.ready ? h('button', { onclick: click => view.act(click.target, async () => {
        if (!data.video.on && !(await ask(`Turn the video relay on for ${runner.name}? Live screens that cannot connect directly will pass their video through this server, which uses its data allowance.`, 'Turn it on'))) return;
        if (data.video.on && !(await ask(`Turn the video relay off on ${runner.name}? New live screens can no longer use it from this moment. Ones already passing through it end within about 10 minutes.`, 'Turn it off'))) return;
        await view.call('turnSet', { on: !data.video.on });
      }) }, data.video.on ? 'Turn the video relay off' : 'Turn the video relay on') : null
    ) : null,
    (data.blocked || []).length ? h('p', { class: 'muted' }, 'Addresses blocked from pairing after too many wrong tries:') : h('p', { class: 'muted' }, 'No addresses are blocked from pairing.'),
    h('ul', { class: 'history' }, (data.blocked || []).map(item => h('li', null, h('div', { class: 'spread' },
      h('span', null, h('strong', null, item.ip), h('span', { class: 'muted' }, ` · ${item.long ? 'blocked for 6 hours' : 'blocked for 15 minutes'}, until ${new Date(item.until).toLocaleTimeString()}`)),
      owner ? h('button', { onclick: click => view.act(click.target, () => view.call('blockClear', { ip: item.ip })) }, 'Unblock') : null
    )))),
    owner ? h('div', { class: 'spread' },
      h('span', null, about.pairing === 'secret' ? 'Secret: set. New computers need it to pair.' : 'Secret: not set. This runner pairs with a code from its log.'),
      h('button', { onclick: click => runnerRefreshSecret(runner, click.target, () => view.load(false)) }, about.pairing === 'secret' ? 'Refresh the secret' : 'Give it a secret')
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
