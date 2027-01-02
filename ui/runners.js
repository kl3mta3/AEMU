const runnerPage = { panel: null, list: [], about: new Map(), adding: false, polls: new Map(), devices: [], waiting: [] };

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

function runnerDialog(title, ...children) {
  const root = h('div', { class: 'modal runner-dialog' });
  const close = () => root.remove();
  fill(root, h('div', { class: 'panel', role: 'dialog', 'aria-label': title },
    h('div', { class: 'spread' }, h('h2', null, title), h('button', { onclick: close }, 'Close')),
    children
  ));
  document.body.append(root);
  return { root, close };
}

function keyText(key) {
  return (String(key).match(/.{1,5}/g) || []).join('-');
}

function secretNote(found, where) {
  const line = `AEMU_SECRET_HASH=${found.hash}`;
  return h('div', { class: 'note secret-note' },
    h('p', null, h('strong', null, '1. Put this on the runner'), ` (${where}). This is the hash. It is safe there: it cannot be turned back into the secret.`),
    h('p', null, h('code', null, line), ' ', h('button', { class: 'quiet', onclick: () => copyText(line, 'Line') }, 'Copy line'), ' ', h('button', { class: 'quiet', onclick: () => copyText(found.hash, 'Hash') }, 'Copy only the value')),
    h('p', null, h('strong', null, '2. This stays in AEMU'), '. This is the secret. Never put it on the runner. You only need it again to pair another computer.'),
    h('p', null, h('code', null, found.secret), ' ', h('button', { class: 'quiet', onclick: () => copyText(found.secret, 'Secret') }, 'Copy secret'))
  );
}

async function loadRunnerDevices() {
  try {
    const found = await api('runnerDeviceList');
    runnerPage.devices = found.devices;
    runnerPage.waiting = found.waiting;
  } catch (error) {
    runnerPage.devices = [];
    runnerPage.waiting = [];
  }
}

async function runnerAddDevice(runner, after) {
  await loadRunnerDevices();
  const pick = h('select', { 'aria-label': 'Device' }, h('option', { value: '' }, 'A new device'), runnerPage.devices.map(device => h('option', { value: device.id }, device.name)));
  const name = h('input', { placeholder: 'My phone' });
  const nameRow = h('label', null, 'Name for the device', name);
  const out = h('div', null);
  pick.onchange = () => { nameRow.hidden = !!pick.value; };
  const dialog = runnerDialog(`Add a device to ${runner.name}`,
    h('p', { class: 'muted' }, 'This makes a key for another device, so it can use this runner without knowing the secret. A device added this way can use the runner but cannot add or remove devices or change the secret.'),
    runnerPage.devices.length ? h('label', null, 'Device', pick) : null,
    nameRow,
    h('div', { class: 'row' }, h('button', { class: 'primary', onclick: click => guard(click.target, async () => {
      const made = await api('runnerDeviceAdd', { runner: runner.id, device: pick.value, name: name.value.trim() });
      fill(out, h('div', { class: 'note' },
        h('p', null, `Key for ${made.device.name}: `, h('strong', { class: 'runner-code' }, keyText(made.key)), ' ', h('button', { class: 'quiet', onclick: () => copyText(keyText(made.key), 'Key') }, 'Copy key')),
        h('p', null, `It works once and stops working at ${new Date(made.ends).toLocaleTimeString()}.`),
        h('p', null, 'On that device open AEMU, then Settings, Runners, +. Choose "A device key", and enter this address and the key:'),
        h('p', null, h('code', null, runner.url), ' ', h('button', { class: 'quiet', onclick: () => copyText(runner.url, 'Address') }, 'Copy address'))
      ));
      await loadRunnerDevices();
      drawRunners();
      if (after) after();
    }) }, 'Make a key')),
    out
  );
  return dialog;
}

function runnerShowSecret(runner, button) {
  return guard(button, async () => {
    const found = await api('runnerSecretShow', { id: runner.id });
    runnerDialog(`Secret of ${runner.name}`,
      h('p', { class: 'muted' }, 'Use the secret to pair another computer with this runner. That computer will be able to add and remove devices too.'),
      secretNote(found, 'in the runner\'s settings')
    );
  });
}

function runnerSignedOut(found) {
  const gone = found.signedOut && found.signedOut.at ? found.signedOut : null;
  if (found.retrying) return h('span', { class: 'bad' }, 'GitHub: cannot be reached. The sign-in is kept, and the runner keeps trying');
  if (found.spareRefused) return h('span', { class: 'bad' }, 'GitHub: signed out. GitHub refused the token in the runner\'s settings, so it needs a new one (AEMU_GITHUB_TOKEN). Until then, sign the runner in with a code using the button below');
  if (found.spare) return h('span', { class: 'bad' }, `GitHub: signed out${gone ? `. ${gone.why}` : '.'} The runner keeps trying the token in its settings, so it signs itself in again without you`);
  return h('span', { class: 'bad' }, gone ? `GitHub: signed out since ${new Date(gone.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}. ${gone.why}` : 'GitHub: not signed in');
}

function runnerRefreshSecret(runner, button, after, about) {
  return guard(button, async () => {
    const had = !about || about.pairing === 'secret';
    if (!had) {
      if (!(await ask(`Give ${runner.name} a secret? New computers will need it to pair. Devices that are already paired stay paired.`, 'Make a secret'))) return;
    } else if (!(await ask(`Refresh the secret on ${runner.name}? The old secret stops working straight away, and any new computer needs the new one to pair. Devices that are already paired stay paired.`, 'Refresh the secret', { danger: true }))) return;
    const found = await api('runnerSecretRefresh', { id: runner.id });
    runnerDialog(`New secret for ${runner.name}`,
      h('p', null, 'The runner is already using the new secret. You do not need to restart it.'),
      secretNote(found, 'in the runner\'s settings if you want it to match'),
      h('p', { class: 'muted' }, 'The runner remembers the new secret itself. If you later change AEMU_SECRET_HASH in its settings, that new value takes over.')
    );
    if (after) after();
  });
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
        h('strong', null, `${device.name}${device.id === mine ? ' (this computer)' : ''}${device.owner === false ? ' · added with a device key' : ' · paired with the secret or pairing code'}`),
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
  else status = h('span', null, h('span', { class: 'good' }, 'Online'), ` · version ${found.version} · `, found.signedIn ? `GitHub: signed in as ${found.user ? found.user.login : 'someone'}` : runnerSignedOut(found));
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
      found && !found.error && !found.signedIn && !found.retrying ? h('button', { class: 'primary', onclick: click => runnerSignIn(runner, click.target) }, 'Sign the runner in to GitHub') : null,
      found && found.signedIn ? h('button', { onclick: click => guard(click.target, async () => {
        if (!(await ask(`Sign ${runner.name} out of GitHub? Its Scheduled Tasks will stop working until it is signed in again.`, 'Sign out'))) return;
        await api('runnerCall', { id: runner.id, op: 'logout', body: {} });
        await runnerAbout(runner);
        drawRunners();
      }) }, 'Sign out of GitHub') : null,
      found && !found.error ? h('button', { onclick: () => openMonitor(runner) }, 'Monitor') : null,
      found && !found.error ? h('button', { onclick: click => guard(click.target, () => runnerDevices(runner)) }, 'Paired devices') : null,
      found && !found.error && found.owner !== false ? h('button', { onclick: click => guard(click.target, () => runnerAddDevice(runner)) }, 'Add a device') : null,
      found && !found.error && found.owner !== false && found.pairing === 'secret' ? h('button', { onclick: click => runnerShowSecret(runner, click.target) }, 'Show the secret') : null,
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
  const address = h('input', { placeholder: 'runner.example.com or 192.168.1.20:4790', spellcheck: 'false' });
  const how = h('select', { 'aria-label': 'Pair with' },
    h('option', { value: 'secret' }, 'The runner\'s secret'),
    h('option', { value: 'key' }, 'A device key from an AEMU that is already paired'),
    h('option', { value: 'code' }, 'The pairing code from the runner\'s log')
  );
  const code = h('input', { spellcheck: 'false', autocomplete: 'off' });
  const codeLabel = h('span', null);
  const help = h('p', { class: 'muted' });
  const made = h('div', null);
  const where = 'in its .env file, or in its Environment Variables on Coolify';
  const showMade = (found, kept) => {
    fill(made,
      kept ? h('p', { class: 'muted' }, 'AEMU kept the secret you generated earlier, because no runner has been paired with it yet. ', h('button', { class: 'quiet', onclick: () => { code.value = found.secret; } }, 'Use this secret')) : null,
      secretNote(found, where),
      h('p', { class: 'muted' }, 'Add the line from step 1 to the runner, start or restart it, then click Pair. You can close this and come back: AEMU keeps the secret until a runner is paired with it.')
    );
  };
  const generate = h('button', { onclick: click => guard(click.target, async () => {
    if (kept.secret && !(await ask('AEMU is still keeping a secret you generated earlier that no runner is paired with yet. Replace it with a new one? The old hash on the runner will stop matching.', 'Make a new one'))) return;
    const found = await api('runnerSecret');
    kept.secret = found.secret;
    code.value = found.secret;
    showMade(found, false);
  }) }, 'Generate');
  const kept = { secret: '' };
  api('runnerSecretPending').then(found => {
    if (!found.secret || how.value !== 'secret') return;
    kept.secret = found.secret;
    if (!code.value) code.value = found.secret;
    showMade(found, true);
  }).catch(() => {});
  const sync = () => {
    const mode = how.value;
    codeLabel.textContent = mode === 'secret' ? 'Secret' : mode === 'key' ? 'Device key' : 'Pairing code';
    code.placeholder = mode === 'secret' ? 'Paste the secret, or click Generate' : mode === 'key' ? 'ABCDE-12345-ABCDE-12345' : 'ABCD-1234';
    code.type = mode === 'secret' ? 'password' : 'text';
    generate.hidden = mode !== 'secret';
    made.hidden = mode !== 'secret';
    help.textContent = mode === 'secret'
      ? 'Click Generate for a new runner. It makes two values: a hash that goes on the runner, and a secret that stays here. To pair with a runner that already has its hash, paste the secret that was made with it. Do not paste the hash here.'
      : mode === 'key'
        ? 'On an AEMU that is already paired with the runner, open Settings, Runners, and click Add a device. It shows a key that works once.'
        : 'A runner with no secret set prints a pairing code in its log when it starts. It works once and for 30 minutes.';
  };
  how.onchange = () => { code.value = how.value === 'secret' ? kept.secret : ''; sync(); };
  sync();
  return h('section', { class: 'card runner-node' },
    h('div', { class: 'runner-head' }, h('strong', null, 'New runner')),
    h('p', { class: 'muted' }, 'A runner is an always-on copy of AEMU\'s engine that you host yourself, usually in Docker.'),
    h('label', null, 'Name', name),
    h('label', null, 'Address', address),
    h('p', { class: 'muted' }, 'AEMU uses https:// unless the runner is on this computer or your own network. Add the port after a colon if it has one.'),
    h('label', null, 'Pair with', how),
    h('label', null, codeLabel, h('div', { class: 'row secret-row' }, code, generate)),
    help,
    made,
    h('div', { class: 'row' },
      h('button', { class: 'primary', onclick: () => runnerPairing(() => ({ name: name.value.trim(), url: address.value.trim(), how: how.value, code: code.value.trim() })) }, 'Pair'),
      h('button', { onclick: () => { runnerPage.adding = false; drawRunners(); } }, 'Cancel')
    )
  );
}

function runnerPairing(read) {
  let given = read();
  let what = '';
  const steps = [
    { label: 'Check the address', state: 'wait', text: '' },
    { label: 'Reach the runner', state: 'wait', text: '' },
    { label: 'Send the secret', state: 'wait', text: '' },
    { label: 'Save the pairing on this computer', state: 'wait', text: '' }
  ];
  const run = { cancelled: false, busy: false, done: false, failed: '' };
  const root = h('div', { class: 'modal runner-dialog pairing' });
  const marks = { wait: '·', busy: '…', ok: '✓', bad: '✕' };
  const words = { wait: 'Waiting', busy: 'Working', ok: 'Done', bad: 'Failed' };
  const close = () => { run.cancelled = !run.done; root.remove(); };
  const draw = () => fill(root, h('div', { class: 'panel', role: 'dialog', 'aria-label': 'Pairing with the runner' },
    h('div', { class: 'spread' },
      h('h2', null, run.done ? 'Paired' : run.failed ? 'Pairing failed' : 'Pairing with the runner'),
      h('button', { class: 'quiet pairing-x', 'aria-label': run.busy ? 'Cancel pairing' : 'Close', title: run.busy ? 'Cancel pairing' : 'Close', onclick: close }, '✕')
    ),
    h('ul', { class: 'history pairing-steps', role: 'status' }, steps.map(step => h('li', { class: `pairing-${step.state}` },
      h('div', { class: 'spread' },
        h('span', null, h('span', { class: 'pairing-mark', 'aria-hidden': 'true' }, marks[step.state]), ' ', h('strong', null, step.label)),
        h('span', { class: step.state === 'ok' ? 'good' : step.state === 'bad' ? 'bad' : 'muted' }, words[step.state])
      ),
      step.text ? h('div', { class: step.state === 'bad' ? 'error' : 'muted' }, step.text) : null
    ))),
    run.failed ? h('p', { class: 'error', role: 'alert' }, run.failed) : null,
    run.done ? h('p', { class: 'good' }, run.done) : null,
    h('div', { class: 'row end' },
      run.failed ? h('button', { class: 'primary', onclick: start }, 'Retry') : null,
      run.busy ? h('button', { onclick: close }, 'Cancel') : h('button', { class: run.done ? 'primary' : '', onclick: close }, 'Close')
    )
  ));
  const step = async (index, work) => {
    steps[index].state = 'busy';
    steps[index].text = '';
    draw();
    try {
      steps[index].text = (await work()) || '';
      steps[index].state = 'ok';
    } catch (error) {
      steps[index].state = 'bad';
      throw error;
    } finally {
      draw();
    }
    if (run.cancelled) throw new Error('cancelled');
  };
  async function start() {
    given = read();
    what = given.how === 'secret' ? 'secret' : given.how === 'key' ? 'device key' : 'pairing code';
    steps[2].label = `Send the ${what}`;
    for (const each of steps) { each.state = 'wait'; each.text = ''; }
    run.failed = '';
    run.busy = true;
    draw();
    let paired = null;
    try {
      let url = given.url;
      await step(0, async () => {
        if (!given.code) throw new Error(`Enter the ${what} first.`);
        url = (await api('runnerAddress', { url: given.url })).url;
        return url;
      });
      await step(1, async () => {
        const found = await api('runnerProbe', { url });
        const about = found.about;
        if (given.how === 'code' && about.pairing === 'secret') throw new Error('This runner has a secret set, so it does not use a pairing code. Choose "The runner\'s secret" or "A device key".');
        if (given.how === 'secret' && about.pairing !== 'secret') throw new Error('The runner answered, but it has no secret set. Put the AEMU_SECRET_HASH line on the runner and restart it, or pair with the code from its log.');
        return `"${about.name}" answered · version ${about.version} · ${about.devices} device${about.devices === 1 ? '' : 's'} paired · pairs by ${about.pairing === 'secret' ? 'secret' : 'log code'}`;
      });
      await step(2, async () => {
        paired = await api('runnerPair', { ...given, url });
        return `The runner accepted the ${what}.`;
      }).catch(async error => {
        if (paired && run.cancelled) await api('runnerDelete', { id: paired.id }).catch(() => {});
        throw error;
      });
      await step(3, async () => {
        runnerPage.adding = false;
        runnerPage.list = await api('runnerList');
        await runnerAbout(paired);
        runnersChanged();
        drawRunners();
        return paired.owner === false ? 'Saved. This computer can use the runner.' : 'Saved. This computer can use and manage the runner.';
      });
      run.done = `Paired with ${paired.name}. Next, click "Sign the runner in to GitHub" on its card if it is not signed in yet.`;
    } catch (error) {
      if (error.message !== 'cancelled') run.failed = error.message;
    }
    run.busy = false;
    if (root.isConnected) draw();
  }
  document.body.append(root);
  start();
}

function runnerDeviceCard() {
  if (!runnerPage.devices.length && !runnerPage.waiting.length) return null;
  return h('section', { class: 'card runner-node' },
    h('div', { class: 'runner-head' }, h('strong', null, 'Devices you added')),
    h('p', { class: 'muted' }, 'Revoking a device here removes it from every runner. If a runner cannot be reached, AEMU keeps trying until it can.'),
    h('ul', { class: 'history' },
      runnerPage.devices.map(device => h('li', null, h('div', { class: 'spread' },
        h('span', null, h('strong', null, device.name), h('span', { class: 'muted' }, ` · added ${new Date(device.added).toLocaleDateString()}`)),
        h('button', { onclick: click => guard(click.target, async () => {
          if (!(await ask(`Stop "${device.name}" from using any of your runners?`, 'Revoke'))) return;
          const found = await api('runnerDeviceRevoke', { id: device.id });
          await loadRunnerDevices();
          drawRunners();
          toast(found.waiting.length ? `Revoked. Still waiting to reach: ${found.waiting.join(', ')}.` : `"${device.name}" was removed from every runner.`, found.waiting.length > 0);
        }) }, 'Revoke everywhere')
      ))),
      runnerPage.waiting.map(item => h('li', null, h('div', { class: 'spread' },
        h('span', { class: 'bad' }, `The revoke of "${item.name}" is waiting for ${item.runnerName} to be reachable.`),
        h('button', { onclick: click => guard(click.target, async () => {
          const found = await api('runnerRevokeFlush');
          await loadRunnerDevices();
          drawRunners();
          toast(found.waiting ? 'Still could not reach the runner.' : 'Done. The device was removed.', found.waiting > 0);
        }) }, 'Try now')
      )))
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
      runnerDeviceCard(),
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
  await loadRunnerDevices();
  drawRunners();
  await Promise.all(runnerPage.list.map(runnerAbout));
  if (runnerPage.waiting.length) {
    await api('runnerRevokeFlush').catch(() => {});
    await loadRunnerDevices();
  }
  drawRunners();
}
