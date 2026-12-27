const runnerPage = { panel: null, list: [], about: new Map(), adding: false, polls: new Map() };

function runnersChanged() {
  window.dispatchEvent(new CustomEvent('aemu-runners-changed'));
}

async function runnerAbout(runner) {
  try {
    runnerPage.about.set(runner.id, await api('runnerCall', { id: runner.id, op: 'about' }));
  } catch (error) {
    runnerPage.about.set(runner.id, { error: error.message });
  }
}

function runnerSignIn(runner, button) {
  return guard(button, async () => {
    await api('runnerCall', { id: runner.id, op: 'loginDevice', body: {} });
    await runnerAbout(runner);
    drawRunners();
    const found = runnerPage.about.get(runner.id);
    if (found && found.login && found.login.verifyUrl) openExternal(found.login.verifyUrl);
    clearInterval(runnerPage.polls.get(runner.id));
    let tries = 0;
    runnerPage.polls.set(runner.id, setInterval(async () => {
      tries += 1;
      await api('runnerCall', { id: runner.id, op: 'devicePoll', body: {} }).catch(() => {});
      await runnerAbout(runner);
      const now = runnerPage.about.get(runner.id) || {};
      if (now.signedIn || tries > 300 || !runnerPage.panel || !runnerPage.panel.isConnected) {
        clearInterval(runnerPage.polls.get(runner.id));
        runnerPage.polls.delete(runner.id);
        if (now.signedIn) toast(`${runner.name} is signed in to GitHub.`);
      }
      if (runnerPage.panel && runnerPage.panel.isConnected) drawRunners();
    }, 3000));
  });
}

async function runnerDevices(runner) {
  const list = await api('runnerCall', { id: runner.id, op: 'deviceList' });
  const mine = (runnerPage.about.get(runner.id) || {}).device;
  const root = h('div', { class: 'modal' });
  const close = () => root.remove();
  const draw = rows => fill(root, h('div', { class: 'panel', role: 'dialog', 'aria-label': `Devices paired with ${runner.name}` },
    h('div', { class: 'spread' }, h('h2', null, `Devices paired with ${runner.name}`), h('button', { onclick: close }, 'Close')),
    h('ul', { class: 'history' }, rows.map(device => h('li', null,
      h('div', { class: 'spread' },
        h('strong', null, `${device.name}${device.id === mine ? ' (this computer)' : ''}`),
        h('button', { disabled: device.id === mine, title: device.id === mine ? 'Use Remove on the runner to unpair this computer' : '', onclick: click => guard(click.target, async () => {
          if (!(await ask(`Stop "${device.name}" from using ${runner.name}?`, 'Revoke'))) return;
          await api('runnerCall', { id: runner.id, op: 'deviceRevoke', body: { id: device.id } });
          draw(await api('runnerCall', { id: runner.id, op: 'deviceList' }));
        }) }, 'Revoke')
      ),
      h('div', { class: 'muted' }, `Paired ${new Date(device.added).toLocaleString()} · last used ${new Date(device.last).toLocaleString()}`)
    )))
  ));
  draw(list);
  document.body.append(root);
}

function runnerNode(runner) {
  const found = runnerPage.about.get(runner.id);
  const login = found && found.login && !found.login.error && !found.signedIn ? found.login : null;
  let status;
  if (!found) status = h('span', { class: 'muted' }, 'Checking');
  else if (found.error) status = h('span', { class: 'bad' }, found.error);
  else status = h('span', null, h('span', { class: 'good' }, 'Online'), ` · version ${found.version} · `, found.signedIn ? `GitHub: signed in as ${found.user ? found.user.login : 'someone'}` : h('span', { class: 'bad' }, 'GitHub: not signed in'));
  const nameBox = h('input', { value: runner.name, 'aria-label': 'Runner name', onchange: box => guard(null, async () => {
    await api('runnerRename', { id: runner.id, name: box.target.value.trim() });
    runner.name = box.target.value.trim();
    runnersChanged();
  }) });
  return h('section', { class: 'card runner-node' },
    h('div', { class: 'runner-head' },
      h('strong', null, 'Runner'),
      nameBox,
      h('span', { class: 'muted runner-url' }, runner.url)
    ),
    h('p', { class: 'runner-status' }, status),
    login ? h('p', { class: 'note' }, 'Enter this code on GitHub to sign the runner in: ', h('strong', { class: 'runner-code' }, login.userCode), ' ', h('button', { class: 'quiet', onclick: () => openExternal(login.verifyUrl) }, 'Open GitHub'), ' ', h('button', { class: 'quiet', onclick: () => copyText(login.userCode, 'Code') }, 'Copy code')) : null,
    h('div', { class: 'row' },
      h('button', { onclick: click => guard(click.target, async () => { await runnerAbout(runner); drawRunners(); }) }, 'Check'),
      found && !found.error && !found.signedIn ? h('button', { class: 'primary', onclick: click => runnerSignIn(runner, click.target) }, 'Sign the runner in to GitHub') : null,
      found && found.signedIn ? h('button', { onclick: click => guard(click.target, async () => {
        if (!(await ask(`Sign ${runner.name} out of GitHub? Its Scheduled Tasks will stop working until it is signed in again.`, 'Sign out'))) return;
        await api('runnerCall', { id: runner.id, op: 'logout', body: {} });
        await runnerAbout(runner);
        drawRunners();
      }) }, 'Sign out of GitHub') : null,
      found && !found.error ? h('button', { onclick: click => guard(click.target, () => runnerDevices(runner)) }, 'Paired devices') : null,
      h('button', { onclick: click => guard(click.target, async () => {
        if (!(await ask(`Remove ${runner.name} from this computer? Tasks that live on the runner keep running there. Events in local tasks that use it will fail.`, 'Remove'))) return;
        await api('runnerDelete', { id: runner.id });
        runnerPage.list = runnerPage.list.filter(each => each.id !== runner.id);
        runnersChanged();
        drawRunners();
      }) }, 'Remove')
    )
  );
}

function runnerForm() {
  const name = h('input', { placeholder: 'Home server' });
  const address = h('input', { placeholder: 'https://runner.example.com', spellcheck: 'false' });
  const code = h('input', { placeholder: 'ABCD-1234', spellcheck: 'false', autocomplete: 'off' });
  return h('section', { class: 'card runner-node' },
    h('div', { class: 'runner-head' }, h('strong', null, 'New runner')),
    h('p', { class: 'muted' }, 'A runner is an always-on copy of AEMU\'s engine that you host yourself, usually in Docker. It prints a pairing code when it starts. Enter its address and that code here.'),
    h('label', null, 'Name', name),
    h('label', null, 'Address', address),
    h('label', null, 'Pairing code', code),
    h('p', { class: 'muted' }, 'The address must start with https:// unless the runner is on this computer or your own network.'),
    h('div', { class: 'row' },
      h('button', { class: 'primary', onclick: click => guard(click.target, async () => {
        const made = await api('runnerPair', { name: name.value.trim(), url: address.value.trim(), code: code.value.trim() });
        runnerPage.adding = false;
        runnerPage.list = await api('runnerList');
        await runnerAbout(made);
        runnersChanged();
        drawRunners();
        toast(`Paired with ${made.name}.`);
      }) }, 'Pair'),
      h('button', { onclick: () => { runnerPage.adding = false; drawRunners(); } }, 'Cancel')
    )
  );
}

function drawRunners() {
  const panel = runnerPage.panel;
  if (!panel || !panel.isConnected) return;
  fill(panel,
    h('div', { class: 'settings-head' },
      h('div', null,
        h('h2', null, 'Runners'),
        h('p', { class: 'muted' }, 'Optional. AEMU runs everything on this computer unless you add a runner and choose it in a Scheduled Task.')
      ),
      h('button', { class: 'primary settings-add', 'aria-label': 'Add a runner', title: 'Add a runner', onclick: () => { runnerPage.adding = true; drawRunners(); } }, '+')
    ),
    h('div', { class: 'settings-nodes' },
      runnerPage.adding ? runnerForm() : null,
      runnerPage.list.map(runnerNode),
      !runnerPage.list.length && !runnerPage.adding ? h('p', { class: 'muted' }, 'No runners yet. Click + to pair one.') : null
    )
  );
}

async function renderRunners(panel) {
  runnerPage.panel = panel;
  fill(panel, h('p', { class: 'muted settings-wait', role: 'status' }, 'Loading...'));
  try {
    runnerPage.list = await api('runnerList');
  } catch (error) {
    return void fill(panel, h('p', { class: 'error' }, error.message));
  }
  drawRunners();
  await Promise.all(runnerPage.list.map(runnerAbout));
  drawRunners();
}
