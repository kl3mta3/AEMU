import { by, caption, card, go, hold, makeVideo, open, pace, pick, reveal, tap, write } from './video-kit.mjs';
import { fake, terminal, terminalAway } from './video-demo.mjs';

const PORT = 4797;

async function before(page, full) {
  await page.evaluate(async ([repo, port]) => {
    await api('hookSet', { port });
    const wait = (title, amount) => ({ type: 'wait', how: 'for', amount, unit: 'sec', onFail: 'stop', title });
    await api('taskSave', { task: { name: 'Nightly build', repo, branch: 'main', timed: false, enabled: true, events: [wait('Get ready', 2), wait('Finish up', 2)] } });
  }, [full, PORT]);
  await fake(page, { hostGet: () => ({ on: false, local: ['192.168.1.20'], phones: [], live: [] }) });
}

async function perform(page) {
  const panel = page.locator('#settings');
  await card(page, 'Webhooks in AEMU', 'Let other tools start your tasks with a simple web call.', 3200);
  await open(page);

  await caption(page, 'Webhooks live in Settings.', 1200);
  await tap(page, page.locator('#open-settings'));
  await tap(page, page.locator('#settings-tab-webhooks'));
  await hold(900);
  await caption(page, 'Tick this, and AEMU listens for calls.');
  await tap(page, by(panel, 'Listen for webhook'));
  await panel.getByText(`http://localhost:${PORT}/hook`).waitFor();
  await caption(page, 'These are the addresses. This PC answers on your own network. A runner can answer from anywhere.', 4600);

  await caption(page, 'Every caller needs a key. Add one, and say what it is for.');
  await tap(page, panel.getByRole('button', { name: 'Add a key' }));
  await write(page, by(panel, 'Label'), 'Build box');
  await caption(page, 'Choose where the key works, and which tasks it may start.');
  await tap(page, by(panel, 'Only these tasks'));
  await write(page, by(panel, 'Task names or IDs'), 'Nightly build');
  await hold(900);
  await tap(page, panel.getByRole('button', { name: 'Make the key' }));
  const key = (await panel.locator('.hook-made .hook-code').first().innerText()).trim();
  await reveal(panel.locator('.hook-made'), 0.1);
  await caption(page, 'The key is shown once, so copy it now.');
  await go(page, panel.getByRole('button', { name: 'Copy the key' }));
  await hold(2400);
  await caption(page, 'Below it is a ready-made example you can paste into a script or another tool.');
  await go(page, panel.getByRole('button', { name: 'Copy the example' }));
  await hold(3000);

  let answer = '';
  const shown = `curl -X POST http://localhost:${PORT}/hook/run -H "X-AEMU-Key: ${key}" -H "Content-Type: application/json" -d "{\\"task\\":\\"Nightly build\\"}"`;
  await caption(page, 'Here is that call, made from a terminal.');
  await terminal(page, 'Terminal', [{ type: shown }, { say: async () => {
    const made = await fetch(`http://127.0.0.1:${PORT}/hook/run`, { method: 'POST', headers: { 'X-AEMU-Key': key, 'Content-Type': 'application/json' }, body: '{"task":"Nightly build"}' });
    answer = await made.text();
    if (made.status !== 202) throw new Error(`The webhook call was refused: ${answer}`);
  } }], pace * 2, hold);
  await terminalLine(page, answer);
  await caption(page, 'AEMU answers with a run number. The task has started.', 3600);
  await terminalAway(page, hold);

  await tap(page, panel.getByRole('button', { name: 'Done', exact: true }));
  await caption(page, 'You can change a key, or revoke it, without touching the others.');
  await go(page, panel.getByRole('button', { name: 'Revoke' }));
  await hold(2600);
  await caption(page, 'A call can also stop a task, check on a run, and more.');
  await tap(page, panel.getByRole('button', { name: 'Show the list of calls' }));
  await reveal(panel.locator('.hook-table'), 0.1);
  await hold(3600);
  await tap(page, panel.getByRole('button', { name: 'Close', exact: true }));

  await caption(page, 'The run shows up with the rest of your tasks.');
  await tap(page, page.locator('#tab-schedule'));
  await tap(page, page.locator('#task-tabs button', { hasText: 'Saved tasks' }));
  const row = page.locator('#task-list li', { hasText: 'Nightly build' });
  await tap(page, row.locator('button').last());
  await tap(page, page.locator('#menu button').getByText('Show past runs', { exact: true }));
  const past = page.locator('.panel', { hasText: 'Past runs' });
  await past.getByText(/webhook call/i).first().waitFor();
  await hold(3000);
  await tap(page, past.getByRole('button', { name: 'Close' }));

  await caption(page, 'A task can also wait for a call. Add a Webhook event to it.');
  await tap(page, row.locator('button').last());
  await tap(page, page.locator('#menu button').getByText('Edit', { exact: true }));
  const editor = page.locator('.panel.editor');
  await tap(page, editor.locator('.add-node .plus'));
  await tap(page, page.locator('#menu button').getByText('Webhook', { exact: true }));
  const node = editor.locator('.node').last();
  await pick(page, by(node, 'Listen for'), 'name');
  await write(page, by(node, 'Name'), 'tested-ok');
  await caption(page, 'The task pauses here until that call arrives, then carries on.', 4200);
  await card(page, 'AEMU', 'Build, run and watch GitHub actions from one place.', 3200);
}

async function terminalLine(page, text) {
  await page.evaluate(words => {
    const row = document.createElement('div');
    row.textContent = words;
    row.style.color = '#8fe0b4';
    document.querySelector('#demo-term pre').append(row);
  }, text);
}

await makeVideo(perform, 'AEMU-webhooks', { demo: true, before });
