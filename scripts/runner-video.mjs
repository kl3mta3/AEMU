import { by, caption, card, go, hold, makeVideo, open, pick, tap, write } from './video-kit.mjs';
import { runnerForm, runnerPair, runnerSecret, runnerSignIn, runnerStage } from './video-runner.mjs';

const stage = runnerStage(4810);

async function perform(page) {
  const panel = page.locator('#settings');
  await card(page, 'Add a runner to AEMU', 'Keep your tasks going when your PC is off.', 3200);
  await open(page);
  await caption(page, 'A runner is a small copy of AEMU that you host yourself. It is optional.', 3400);
  await caption(page, 'Add one in Settings, under Runners.');
  await runnerForm(page, 'Home server');
  await caption(page, 'Type the address where your runner answers.');
  await write(page, by(panel, 'Address'), 'runner.example.com');
  await caption(page, 'Click Generate. It makes a matching pair of values.');
  const hash = await runnerSecret(page);
  await caption(page, 'The first line goes on the runner. It is safe there.');
  await go(page, panel.getByRole('button', { name: 'Copy line' }));
  await hold(3200);
  await caption(page, 'The second is the secret. It stays here in AEMU, so never put it on the runner.');
  await go(page, panel.getByRole('button', { name: 'Copy secret' }));
  await hold(3600);
  await caption(page, 'Add that first line to your runner\'s settings and start it. Then click Pair.', 2600);
  await stage.start(hash, 'Home server');
  await runnerPair(page);
  await caption(page, 'AEMU checks each step, and says what is wrong if one fails.', 4200);
  await runnerSignIn(page);
  await caption(page, 'The runner is online and signed in.', 3200);
  await tap(page, panel.getByRole('button', { name: 'Close', exact: true }));

  await caption(page, 'Now use it in a Scheduled Task. Add a Runner event.');
  await tap(page, page.locator('#tab-schedule'));
  await tap(page, page.locator('#task-add-top'));
  const editor = page.locator('.panel.editor');
  await editor.locator('.add-node .plus').first().waitFor();
  await write(page, editor.getByLabel('Name', { exact: true }).first(), 'Nightly build');
  await tap(page, editor.locator('.add-node .plus').first());
  await tap(page, page.locator('#menu button').getByText(/runner/i).first());
  const node = editor.locator('.node').first();
  await pick(page, by(node, 'Runner'), 'Home server');
  await caption(page, 'Put your events inside it.');
  await tap(page, node.getByLabel('Add an event on the runner'));
  await tap(page, page.locator('#menu button').getByText('Session', { exact: true }));
  await caption(page, 'When everything is inside the runner, the whole task lives there, and your PC can be off.', 5000);
  await card(page, 'AEMU', 'Build, run and watch GitHub actions from one place.', 3200);
}

await makeVideo(perform, 'AEMU-add-a-runner', { demo: true, before: stage.before, after: stage.after });
