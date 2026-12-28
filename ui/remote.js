const remotePage = { panel: null, state: null, runners: [], adding: false, invite: null, timer: 0 };

async function remoteSet(change) {
  remotePage.state = await api('hostSet', change);
  drawRemote();
}

function remoteWhen(at) {
  return at ? new Date(at).toLocaleString() : 'never';
}

function remoteInvite() {
  const name = h('input', { placeholder: 'My iPhone' });
  const out = h('div', null);
  if (remotePage.invite) {
    const made = remotePage.invite;
    const picture = h('div', { class: 'remote-qr', role: 'img', 'aria-label': 'Pairing code as a QR code' });
    picture.innerHTML = made.svg;
    fill(out,
      h('p', null, `Open AEMU on ${made.name}, choose to connect to a PC, and scan this code. It works once and stops working at ${new Date(made.expires).toLocaleTimeString()}.`),
      picture,
      h('p', { class: 'muted' }, 'Cannot scan it? Copy the code and paste it into the phone app instead. Treat it like a password until it is used.'),
      h('div', { class: 'row' },
        h('button', { onclick: () => copyText(made.code, 'Pairing code') }, 'Copy the code'),
        h('button', { onclick: () => { remotePage.invite = null; remotePage.adding = false; drawRemote(); } }, 'Done')
      )
    );
  }
  return h('section', { class: 'card runner-node' },
    h('div', { class: 'runner-head' }, h('strong', null, 'New phone')),
    remotePage.invite ? out : [
      h('label', null, 'Name for the phone', name),
      h('div', { class: 'row' },
        h('button', { class: 'primary', onclick: click => guard(click.target, async () => {
          remotePage.invite = await api('hostInvite', { name: name.value.trim() });
          remotePage.state = await api('hostGet');
          drawRemote();
        }) }, 'Show the pairing code'),
        h('button', { onclick: () => { remotePage.adding = false; drawRemote(); } }, 'Cancel')
      )
    ]
  );
}

function drawRemote() {
  const panel = remotePage.panel;
  const state = remotePage.state;
  if (!panel || !panel.isConnected || !state) return;
  const owned = remotePage.runners.filter(runner => runner.owner !== false);
  const on = h('input', { type: 'checkbox', checked: state.on, onchange: box => guard(box.target, () => remoteSet({ on: box.target.checked })) });
  const port = h('input', { type: 'number', min: '1024', max: '65535', value: String(state.port), onchange: box => guard(box.target, () => remoteSet({ port: Number(box.target.value) })) });
  const relay = h('select', { 'aria-label': 'Relay', onchange: box => guard(box.target, () => remoteSet(box.target.value === 'private' ? { relay: 'private', runner: state.runner || (owned[0] && owned[0].id) || '' } : { relay: 'public' })) },
    h('option', { value: 'public', selected: state.relay !== 'private' }, 'Public relay'),
    owned.length ? h('option', { value: 'private', selected: state.relay === 'private' }, 'Private relay (one of my runners)') : null
  );
  const runner = h('select', { 'aria-label': 'Runner to use as the relay', onchange: box => guard(box.target, () => remoteSet({ runner: box.target.value })) },
    owned.map(each => h('option', { value: each.id, selected: each.id === state.runner }, each.name))
  );
  const always = h('input', { type: 'checkbox', checked: state.always, onchange: box => guard(box.target, () => remoteSet({ always: box.target.checked })) });
  const live = new Map();
  for (const each of state.live) live.set(each.phone, [...(live.get(each.phone) || []), each.via]);
  const viaWords = { local: 'the local network', direct: 'a direct connection', relay: 'the relay' };
  let relayLine;
  if (state.relay !== 'private' && !state.publicReady) relayLine = h('span', { class: 'bad' }, 'The public relay is not set up in this copy of AEMU yet. Phones can still connect on the local network, or choose a private relay.');
  else if (state.relayState === 'connected') relayLine = h('span', { class: 'good' }, 'Connected to the relay.');
  else if (state.relayState === 'idle') relayLine = h('span', { class: 'muted' }, 'The relay is used once a phone is paired.');
  else relayLine = h('span', { class: 'bad' }, `Not connected to the relay${state.relayProblem ? `: ${state.relayProblem}` : ' yet'}`);
  fill(panel,
    h('div', { class: 'settings-head' },
      h('div', null,
        h('h2', null, 'Remote control'),
        h('p', { class: 'muted' }, 'Off unless you turn it on. When it is on, phones you pair here can use AEMU on this PC from anywhere: start and schedule actions, work with the repositories on this PC, edit their files, and clone new ones.')
      ),
      state.on ? h('button', { class: 'primary settings-add', 'aria-label': 'Add a phone', title: 'Add a phone', onclick: () => { remotePage.adding = true; remotePage.invite = null; drawRemote(); } }, '+') : null
    ),
    h('div', { class: 'settings-nodes' },
      h('section', { class: 'card runner-node' },
        h('label', { class: 'remote-check' }, on, h('span', null, 'Let paired phones control AEMU on this PC')),
        h('p', { class: 'note' }, 'A paired phone can do what you can do in AEMU, including running Scheduled Tasks with scripts on this PC. Only pair phones that are yours. Everything a phone sends is encrypted between the phone and this PC; a relay cannot read it.'),
        state.on ? [
          h('p', { class: 'runner-status' }, state.listening
            ? [h('span', { class: 'good' }, 'Listening on the local network'), ` · port ${state.listening}${state.local.length ? ` · this PC is ${state.local.join(' and ')}` : ''}`]
            : h('span', { class: 'bad' }, `Could not listen on port ${state.port}. Another program may be using it; pick another port.`)),
          h('p', { class: 'muted' }, 'Windows may ask once whether AEMU may accept connections. Allow it on private networks so a phone on your Wi-Fi can connect directly.'),
          h('div', { class: 'pair' },
            h('label', null, 'Port on this PC', port),
            h('label', null, 'When a phone cannot connect directly, go through', relay)
          ),
          state.relay === 'private' && owned.length ? h('div', { class: 'pair' },
            h('label', null, 'Runner to use as the relay', runner),
            h('label', { class: 'remote-check' }, always, h('span', null, 'Always use my private relay (skip the local and direct tries)'))
          ) : null,
          !owned.length ? h('p', { class: 'muted' }, 'To use your own relay, pair a runner with its secret in the Runners tab. Every runner can act as a relay.') : null,
          state.relay !== 'private' && state.publicReady ? h('label', null, 'Access key for the public relay (leave empty unless you were given one)',
            h('div', { class: 'row secret-row' },
              h('input', { type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: state.hasRelayKey ? 'A key is saved. Type a new one to replace it.' : 'No key', 'aria-label': 'Access key for the public relay' }),
              h('button', { onclick: click => guard(click.target, async () => { const box = click.target.parentElement.querySelector('input'); await remoteSet({ relayKey: box.value.trim() }); toast(box.value.trim() ? 'Access key saved.' : 'Access key removed.'); }) }, 'Save'),
              state.hasRelayKey ? h('button', { onclick: click => guard(click.target, async () => { await remoteSet({ relayKey: '' }); toast('Access key removed.'); }) }, 'Remove') : null
            )
          ) : null,
          h('p', { class: 'runner-status' }, relayLine),
          h('p', { class: 'muted' }, 'A phone tries the local network first, then a direct connection. If that has not worked after 3 seconds it also connects through the relay, and moves to the direct connection if that comes up later.'),
          h('label', null, 'Folder where phones may put newly cloned repositories',
            h('div', { class: 'row secret-row' }, h('input', { value: state.folder, readonly: true }), h('button', { onclick: click => guard(click.target, async () => { remotePage.state = await api('hostPickFolder'); drawRemote(); }) }, 'Choose'))
          )
        ] : null
      ),
      state.on && remotePage.adding ? remoteInvite() : null,
      state.on ? h('section', { class: 'card runner-node' },
        h('div', { class: 'runner-head' }, h('strong', null, 'Paired phones')),
        h('ul', { class: 'history' },
          state.phones.map(phone => h('li', null,
            h('div', { class: 'spread' },
              h('strong', null, phone.name),
              h('button', { onclick: click => guard(click.target, async () => {
                if (!(await ask(`Stop "${phone.name}" from controlling this PC? Its connection is cut straight away.`, 'Revoke'))) return;
                remotePage.state = await api('hostRevoke', { id: phone.id });
                drawRemote();
              }) }, 'Revoke')
            ),
            h('div', { class: 'muted' }, phone.state === 'waiting'
              ? `Waiting for the phone to scan its code. The code stops working at ${new Date(phone.expires).toLocaleTimeString()}.`
              : `${live.has(phone.id) ? `Connected now through ${[...new Set(live.get(phone.id))].map(via => viaWords[via] || via).join(' and ')}` : 'Not connected'} · paired ${remoteWhen(phone.added)} · last used ${remoteWhen(phone.last)}`)
          )),
          !state.phones.length ? h('li', { class: 'muted' }, 'No phones yet. Click + to pair one.') : null
        )
      ) : null
    )
  );
}

function remoteLeave() {
  clearInterval(remotePage.timer);
  remotePage.timer = 0;
  remotePage.panel = null;
  remotePage.adding = false;
  remotePage.invite = null;
}

async function renderRemote(panel) {
  remotePage.panel = panel;
  fill(panel, h('p', { class: 'muted settings-wait', role: 'status' }, 'Loading...'));
  try {
    [remotePage.state, remotePage.runners] = await Promise.all([api('hostGet'), api('runnerList')]);
  } catch (error) {
    return void fill(panel, h('p', { class: 'error' }, error.message));
  }
  drawRemote();
  clearInterval(remotePage.timer);
  remotePage.timer = setInterval(async () => {
    if (!panel.isConnected || remotePage.panel !== panel) return void clearInterval(remotePage.timer);
    if (document.activeElement && panel.contains(document.activeElement) && ['INPUT', 'SELECT'].includes(document.activeElement.tagName)) return;
    try {
      const found = await api('hostGet');
      if (remotePage.panel !== panel) return;
      remotePage.state = found;
      drawRemote();
    } catch (error) {}
  }, 4000);
}
