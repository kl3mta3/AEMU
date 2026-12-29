const hookPage = { panel: null, data: null, runners: [], local: [], form: null, made: null, help: false };

function hookWhen(at) {
  return at ? new Date(at).toLocaleString() : 'never';
}

function hookAddresses() {
  const found = [];
  const data = hookPage.data;
  if (data.on) {
    found.push([`http://localhost:${data.port}/hook`, 'this PC only']);
    for (const ip of hookPage.local) found.push([`http://${ip.includes(':') ? `[${ip}]` : ip}:${data.port}/hook`, 'your own network']);
  }
  for (const runner of hookPage.runners) found.push([`${runner.url}/hook`, `the runner ${runner.name}`, runner.id]);
  return found;
}

function hookAddressFor(doc) {
  const all = hookAddresses();
  const places = doc.places || {};
  const runner = all.find(([, , id]) => id && (places.runners || []).includes(id));
  if (runner) return runner[0];
  const local = all.find(([, , id]) => !id);
  return local && places.pc !== false ? local[0] : 'https://your-runner.example.com/hook';
}

function hookExample(doc, key) {
  const address = hookAddressFor(doc);
  if (doc.github) {
    return [
      h('p', null, 'On GitHub, open the repository, then Settings, Webhooks, Add webhook, and enter:'),
      h('ul', { class: 'hook-list' },
        h('li', null, 'Payload URL: ', h('code', null, `${address}/github`)),
        h('li', null, 'Content type: ', h('code', null, 'application/json')),
        h('li', null, 'Secret: the key above'),
        h('li', null, 'Events: the ones your tasks listen for, such as pushes and releases')),
      h('p', { class: 'muted' }, 'GitHub can only reach an address on the internet, so use a runner\'s address for this.')
    ];
  }
  const command = `curl -X POST ${address}/run -H "X-AEMU-Key: ${key || 'YOUR_KEY'}" -H "Content-Type: application/json" -d "{\\"task\\":\\"Nightly build\\"}"`;
  return [
    h('p', null, 'The caller sends the key in a header named ', h('code', null, 'X-AEMU-Key'), '. For example, to run a task by its name:'),
    h('pre', { class: 'hook-code' }, command),
    h('div', { class: 'row' }, h('button', { onclick: () => copyText(command, 'Example') }, 'Copy the example'))
  ];
}

function hookForm() {
  const form = hookPage.form;
  const all = h('input', { type: 'radio', name: 'hook-reach', checked: form.all, onchange: () => { form.all = true; drawHooks(); } });
  const some = h('input', { type: 'radio', name: 'hook-reach', checked: !form.all, onchange: () => { form.all = false; drawHooks(); } });
  return h('section', { class: 'card runner-node' },
    h('div', { class: 'runner-head' }, h('strong', null, form.id ? 'Change this key' : 'New key')),
    h('label', null, 'Label', h('input', { value: form.label, placeholder: 'Build box', oninput: box => { form.label = box.target.value; } })),
    form.id ? null : h('label', { class: 'check', title: 'GitHub cannot send a key in a header. It signs each call with a secret instead, and this key is used as that secret.' },
      h('input', { type: 'checkbox', checked: form.github, onchange: box => { form.github = box.target.checked; drawHooks(); } }), 'This key is for GitHub\'s own webhooks'),
    h('fieldset', null,
      h('legend', null, 'Where it is valid'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: form.pc, onchange: box => { form.pc = box.target.checked; } }), 'This PC'),
      hookPage.runners.map(runner => h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: form.runners.includes(runner.id), onchange: box => { form.runners = box.target.checked ? [...new Set([...form.runners, runner.id])] : form.runners.filter(id => id !== runner.id); } }),
        `The runner ${runner.name}`)),
      hookPage.runners.length ? null : h('p', { class: 'muted' }, 'You have no runners you manage. A key valid on this PC only works from this PC and your own network.')),
    h('fieldset', null,
      h('legend', null, 'Which tasks it may use'),
      h('label', { class: 'check' }, all, 'Any task'),
      h('label', { class: 'check' }, some, 'Only these tasks'),
      form.all ? null : h('label', null, 'Task names or IDs, separated by commas', h('input', { value: form.tasks, placeholder: 'Nightly build, 3fa9c1d2e8b7a601', oninput: box => { form.tasks = box.target.value; } }))),
    form.github ? null : h('fieldset', null,
      h('legend', null, 'Sending its own tasks'),
      h('label', { class: 'check', title: 'Lets a caller with this key send a whole task to be run, made of session, repository, wait, notify and webhook events.' },
        h('input', { type: 'checkbox', checked: form.send, onchange: box => { form.send = box.target.checked; if (!form.send) form.scripts = false; drawHooks(); } }), 'May send its own tasks to be run'),
      form.send ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: form.scripts, onchange: box => { form.scripts = box.target.checked; drawHooks(); } }), 'Those tasks may include scripts') : null,
      form.scripts ? h('p', { class: 'note' }, 'A script runs commands on the PC or runner that receives it. Anyone holding this key could then run any command there. Only tick this for a key you keep as safe as a password.') : null),
    h('div', { class: 'row' },
      h('button', { class: 'primary', onclick: click => guard(click.target, async () => {
        const body = { id: form.id, label: form.label.trim(), github: form.github, pc: form.pc, runners: form.runners, tasks: form.all ? 'all' : form.tasks.split(',').map(part => part.trim()).filter(Boolean), send: form.send, scripts: form.scripts };
        if (!body.pc && !body.runners.length) throw new Error('Tick at least one place where the key is valid.');
        if (!form.all && !body.tasks.length) throw new Error('Type at least one task, or choose "Any task".');
        const done = await api(form.id ? 'hookKeyUpdate' : 'hookKeyCreate', body);
        hookPage.made = done.key ? { key: done.key, doc: done.doc } : null;
        hookPage.form = null;
        if (done.waiting && done.waiting.length) toast(`Saved. Not yet sent to ${done.waiting.join(', ')}: AEMU will keep trying.`, true);
        else toast(form.id ? 'Key changed.' : 'Key made.');
        await loadHooks();
      }) }, form.id ? 'Save' : 'Make the key'),
      h('button', { onclick: () => { hookPage.form = null; drawHooks(); } }, 'Cancel')));
}

function hookKeyCard(doc) {
  const places = doc.places || {};
  const where = [places.pc !== false ? 'this PC' : '', ...hookPage.runners.filter(runner => (places.runners || []).includes(runner.id)).map(runner => runner.name)].filter(Boolean);
  const reach = doc.tasks === 'all' ? 'any task' : `only ${(doc.tasks || []).join(', ')}`;
  const extras = [doc.github ? 'for GitHub' : '', doc.send ? 'may send its own tasks' : '', doc.scripts ? 'including scripts' : ''].filter(Boolean);
  return h('section', { class: 'card runner-node' },
    h('div', { class: 'runner-head' }, h('strong', null, doc.label), extras.map(text => h('span', { class: 'badge' }, text))),
    h('p', { class: 'muted' }, `Valid on ${where.length ? where.join(', ') : 'nothing'} · may use ${reach}`),
    h('p', { class: 'muted' }, `Last used: ${hookWhen(doc.last)}${doc.lastFrom ? ` from ${doc.lastFrom}` : ''}. Use on a runner is recorded on that runner.`),
    h('div', { class: 'row' },
      h('button', { onclick: () => {
        hookPage.made = null;
        hookPage.form = { id: doc.id, label: doc.label, github: !!doc.github, pc: places.pc !== false, runners: [...(places.runners || [])], all: doc.tasks === 'all', tasks: doc.tasks === 'all' ? '' : (doc.tasks || []).join(', '), send: !!doc.send, scripts: !!doc.scripts };
        drawHooks();
      } }, 'Change'),
      h('button', { onclick: click => guard(click.target, async () => {
        if (!(await ask(`Revoke the key "${doc.label}"? Anything still using it will be refused.`, 'Revoke'))) return;
        const done = await api('hookKeyRevoke', { id: doc.id });
        if (done.waiting && done.waiting.length) toast(`Revoked here. ${done.waiting.join(', ')} could not be reached: AEMU will keep trying to remove it there.`, true);
        else toast('Key revoked.');
        await loadHooks();
      }) }, 'Revoke')));
}

function hookHelp() {
  const rows = [
    ['POST /run', '{"task": "name or ID", "values": {...}}', 'Runs a task. Answers with a run number.'],
    ['GET /run/NUMBER', '', 'Says whether that run is running, waiting or done, and whether it worked.'],
    ['POST /stop', '{"task": "name or ID"} or {"run": "NUMBER"}', 'Stops a running task after its current event.'],
    ['GET /tasks', '', 'Lists the tasks this key may use.'],
    ['POST /enable', '{"task": "name or ID", "on": true}', 'Turns a task on or off.'],
    ['POST /event', '{"event": "name", "values": {...}}', 'Starts every task whose first Webhook event listens for that name, and lets waiting ones carry on.'],
    ['POST /send', '{"task": {"name", "repo", "events": [...]}, "save": false}', 'Runs a task sent in the call. Only for keys allowed to send their own tasks.'],
    ['POST /github', 'GitHub\'s own format', 'For GitHub\'s webhooks, signed with a key made for GitHub.']
  ];
  return h('section', { class: 'card runner-node' },
    h('p', null, 'Add one of these to the end of an address above. Every call except GitHub\'s needs the key in the ', h('code', null, 'X-AEMU-Key'), ' header.'),
    h('table', { class: 'hook-table' },
      rows.map(([call, body, what]) => h('tr', null, h('td', null, h('code', null, call), body ? h('div', { class: 'muted' }, h('code', null, body)) : null), h('td', null, what)))),
    h('p', { class: 'muted' }, 'A task only receives the values its Webhook event lists. Anything else a caller sends is dropped.'));
}

function drawHooks() {
  const panel = hookPage.panel;
  if (!panel || !hookPage.data) return;
  const data = hookPage.data;
  const port = h('input', { type: 'number', min: 1024, max: 65535, value: data.port, class: 'hook-port' });
  const addresses = hookAddresses();
  const made = hookPage.made;
  fill(panel,
    h('p', { class: 'muted' }, 'Webhooks let other systems start, stop and check your Scheduled Tasks. Each caller gets its own key, which you can revoke on its own. Tasks decide what they listen for with a Webhook event.'),
    h('h3', null, 'Where calls arrive'),
    h('section', { class: 'card runner-node' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: data.on, onchange: box => guard(box.target, async () => { await api('hookSet', { on: box.target.checked }); await loadHooks(); }) }), 'Listen for webhook calls on this PC'),
      h('div', { class: 'row' }, h('span', null, 'Port'), port, h('button', { onclick: click => guard(click.target, async () => { await api('hookSet', { port: Number(port.value) }); toast('Port changed.'); await loadHooks(); }) }, 'Change port')),
      h('p', { class: 'muted' }, 'This PC cannot be reached from the internet, so its address only works from this PC and your own network, and only while AEMU is running. For calls from anywhere, use a runner.'),
      addresses.length
        ? h('ul', { class: 'hook-list' }, addresses.map(([address, where]) => h('li', null, h('code', null, address), ` (${where}) `, h('button', { class: 'quiet', onclick: () => copyText(address, 'Address') }, 'Copy'))))
        : h('p', { class: 'muted' }, 'No address yet: turn listening on, or pair a runner.')),
    h('h3', null, 'Keys'),
    made ? h('section', { class: 'card runner-node hook-made' },
      h('div', { class: 'runner-head' }, h('strong', null, `Key for ${made.doc.label}`)),
      h('p', null, 'Copy it now. AEMU does not show it again.'),
      h('pre', { class: 'hook-code' }, made.key),
      h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => copyText(made.key, 'Key') }, 'Copy the key'), h('button', { onclick: () => { hookPage.made = null; drawHooks(); } }, 'Done')),
      hookExample(made.doc, made.key)) : null,
    data.keys.length ? data.keys.map(hookKeyCard) : (hookPage.form ? null : h('p', { class: 'muted' }, 'No keys yet. Without a key, every call is refused.')),
    data.waiting.length ? h('section', { class: 'card runner-node' },
      h('p', { class: 'error' }, 'Some changes have not reached a runner yet. AEMU retries every two minutes.'),
      h('ul', { class: 'hook-list' }, data.waiting.map(item => h('li', null, `${item.put ? 'Send' : 'Remove'} "${item.label}" ${item.put ? 'to' : 'from'} ${item.runnerName}: ${item.why}`))),
      h('div', { class: 'row' }, h('button', { onclick: click => guard(click.target, async () => { await api('hookSyncFlush'); await loadHooks(); }) }, 'Try again now'))) : null,
    hookPage.form ? hookForm() : h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => {
      hookPage.made = null;
      hookPage.form = { id: '', label: '', github: false, pc: true, runners: [], all: true, tasks: '', send: false, scripts: false };
      drawHooks();
    } }, 'Add a key')),
    h('h3', null, 'What a call can do'),
    hookPage.help ? hookHelp() : h('div', { class: 'row' }, h('button', { onclick: () => { hookPage.help = true; drawHooks(); } }, 'Show the list of calls')));
}

async function loadHooks() {
  const panel = hookPage.panel;
  const [data, runners, host] = await Promise.all([api('hookKeyList'), api('runnerList'), api('hostGet').catch(() => ({ local: [] }))]);
  if (hookPage.panel !== panel) return;
  hookPage.data = data;
  hookPage.runners = runners.filter(runner => runner.owner !== false);
  hookPage.local = host.local || [];
  drawHooks();
}

async function renderHooks(panel) {
  Object.assign(hookPage, { panel, data: null, form: null, made: null });
  fill(panel, h('p', { class: 'muted settings-wait', role: 'status' }, 'Loading...'));
  try {
    await loadHooks();
  } catch (error) {
    fill(panel, h('p', { class: 'error' }, error.message));
  }
}

function hooksLeave() {
  hookPage.panel = null;
  hookPage.made = null;
  hookPage.form = null;
}
