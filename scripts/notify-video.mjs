import { caption, card, go, hold, makeVideo, open, pick, reveal, tap, write, by } from './video-kit.mjs';

async function perform(page, full, world) {
  const node = page.locator('#settings .settings-node').last();
  await card(page, 'Notifications in AEMU', 'Hear about builds, failures and tasks wherever you are.', 3200);
  await open(page);

  await caption(page, 'Notifications live in Settings.', 1200);
  await tap(page, page.locator('#open-settings'));
  await tap(page, page.locator('#settings-tab-notifications'));
  await hold(900);

  await caption(page, 'The + button adds one. Pick where it should go.');
  await tap(page, page.locator('#settings .settings-add'));
  await caption(page, 'Email, Slack, Discord, Teams, a text message, your phone, this computer and more.', 4200);
  await tap(page, page.locator('#menu button').getByText('Slack', { exact: true }));

  await caption(page, 'Give it a name you will recognise.');
  await write(page, node.locator('.settings-name input'), 'Build channel');

  await caption(page, 'Tick what it should tell you about.');
  await tap(page, by(node, 'Workflow errors'));
  await tap(page, by(node, 'Build success'));
  await hold(1200);
  await caption(page, 'Use in Scheduled Tasks lets a task send its own message through it.');
  await tap(page, by(node, 'Use in Scheduled Tasks'));
  await hold(2200);

  await caption(page, 'It covers every repository. Flip the switch to choose only some.');
  await tap(page, node.locator('.settings-switch input'));
  await tap(page, node.locator('.settings-repo-button'));
  await hold(700);
  await tap(page, node.locator('.settings-repo', { hasText: 'weather-app' }));
  await tap(page, node.locator('.settings-repo', { hasText: 'weather-site' }));
  await caption(page, 'Now it only speaks up for the two you ticked.', 2200);
  await tap(page, node.locator('.settings-repos legend'));
  await hold(500);

  await caption(page, 'Paste the webhook address Slack gives you. AEMU keeps it in your computer\'s secure store.');
  await write(page, by(node, 'Webhook address'), `${world.address}/inbox/slack`);
  await hold(1600);

  await caption(page, 'Save it, then press Test to make sure it works.');
  await tap(page, node.getByRole('button', { name: 'Save', exact: true }));
  await hold(600);
  await tap(page, node.getByRole('button', { name: 'Test', exact: true }));
  await node.locator('.settings-tested.good').waitFor({ timeout: 20000 });
  await reveal(node.locator('.settings-tested'), 0.2);
  if (!world.heard.length) throw new Error('The test message did not arrive.');
  await caption(page, 'The result shows right here. If it fails, it says why.', 3800);

  await caption(page, 'Untick On to silence it for a while without losing its settings.');
  await go(page, node.locator('.settings-node-head').getByLabel('On', { exact: true }));
  await hold(2600);
  await caption(page, 'Add as many as you like, each with its own rules.', 2800);
  await card(page, 'AEMU', 'Build, run and watch GitHub actions from one place.', 3200);
}

await makeVideo(perform, 'AEMU-notifications', { demo: true });
