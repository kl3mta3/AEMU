import { addIt, card, caption, front, go, hold, makeVideo, pace, pick, reveal, tap, write } from './video-kit.mjs';

async function perform(page, full) {
  const builder = page.locator('.panel.builder');
  const short = full.split('/').pop();
  const node = index => builder.locator('.node').nth(index);
  const step = async (find, name) => {
    await tap(page, builder.locator('.add-node .plus').last());
    const box = page.locator('.builder-pick-panel');
    await write(page, box.locator('input[type=search]'), find);
    await tap(page, box.locator('.builder-pick', { has: page.locator('strong', { hasText: new RegExp(`^${name}$`) }) }));
  };

  await card(page, 'Build a GitHub action in AEMU', 'Pick the steps. AEMU writes the file.', 3200);
  await page.evaluate(() => { document.getElementById('demo-card').style.opacity = '0'; });
  await hold(700);

  await caption(page, `This is ${short} in AEMU. Create action opens the builder.`, 1800);
  await tap(page, page.locator('#create-action'));
  await builder.locator('.node').first().waitFor({ timeout: 60000 });
  await page.waitForFunction(() => builders[0] && builders[0].info && !builders[0].loading, null, { timeout: 60000 });
  const known = await page.evaluate(() => !!(builders[0].found && builders[0].found.lang));
  await caption(page, known ? 'AEMU looks at the repository and sets up the first steps for it.' : 'AEMU looks at the repository and starts you off with the basics.', 3200);

  await write(page, builder.getByLabel('Name', { exact: true }).first(), 'Build and share');
  await caption(page, 'The file name follows the name you type.', 2200);

  await caption(page, 'Choose when it runs: by hand, on a push, on a timer and more.');
  await tap(page, builder.getByLabel('When someone pushes commits').first());
  await tap(page, builder.getByLabel('On a timer').first());
  await hold(1500);
  await tap(page, builder.getByLabel('On a timer').first());

  await caption(page, 'And where it runs: Linux, Windows, a Mac or your own machine.');
  await pick(page, builder.getByLabel('Machine').first(), 'windows-latest');
  await hold(900);

  await caption(page, 'Each step is a node. Open one to change it, drag it to move it.');
  await go(page, node(0));
  await hold(1800);

  const commands = builder.getByLabel('Commands', { exact: true });
  for (let at = 0; at < await commands.count(); at++) {
    if ((await commands.nth(at).inputValue()).trim()) continue;
    await caption(page, 'Run commands takes the same lines you would type yourself.');
    await write(page, commands.nth(at), 'npm ci\nnpm run build');
    await hold(1200);
  }

  await tap(page, builder.locator('.add-node .plus').last());
  const picker = page.locator('.builder-pick-panel');
  const groups = await picker.locator('section').count();
  const total = await picker.locator('.builder-pick').count();
  await caption(page, `The + button has ${total} steps, in groups.`, 2200);
  const said = {
    'Code and setup': 'Code and setup: get the code, set up a language, Android, Xcode or Docker.',
    'Build and test': 'Build and test: run commands, or build an app for Android, iPhone, Mac, Tauri, Electron or Unity.',
    'Builds and releases': 'Builds and releases: save what was built, or publish it as a release.',
    'Publish and deploy': 'Publish and deploy: package registries, app stores, cloud hosts and your own server.',
    'Signing': 'Signing: sign Windows, Mac and Android apps.',
    'Tell people': 'Tell people: Slack, Discord, Teams, email, or a comment on the pull request.',
    'Security and checks': 'Security and checks: scan the code, its dependencies, and for leaked secrets.',
    'Flow': 'Flow: start another action when this one is done.',
    "AEMU's own": 'AEMU\'s own: an Android emulator or an iPhone simulator to test on.',
    'Anything else': 'Anything else: any action from GitHub, or a step you write yourself.'
  };
  for (let at = 0; at < groups; at++) {
    const group = picker.locator('section').nth(at);
    const name = (await group.locator('h3').textContent()).trim();
    await caption(page, said[name] || name);
    await reveal(group, 0.02);
    await group.evaluate(node => { node.style.outline = '2px solid #4f8cff'; node.style.outlineOffset = '-1px'; node.style.borderRadius = '8px'; });
    await hold(2700);
    await group.evaluate(node => { node.style.outline = ''; });
  }
  await tap(page, picker.locator('button', { hasText: 'Close' }));

  await caption(page, 'Search finds a step by what it does. This one builds a desktop app.');
  await step('tauri', 'Build a Tauri app');
  await hold(900);

  await caption(page, 'Save a build keeps the files so you can download them.');
  await step('save a build', 'Save a build');
  const save = node(await builder.locator('.node').count() - 1);
  await go(page, save.locator('textarea'));
  await caption(page, 'It already knows where the build above puts its files.', 3000);
  await caption(page, 'Want a different build? Every build step above is in the list.');
  await pick(page, save.getByLabel('Which build'), '3.');
  const chosen = await save.getByLabel('Which build').evaluate(node => node.selectedOptions[0].textContent);
  if (!chosen.startsWith('3.')) throw new Error(`Which build shows "${chosen}" after picking step 3.`);
  await hold(1500);
  await pick(page, save.getByLabel('Which build'), 'near');
  await hold(700);

  await caption(page, 'Add a message for the team, sent even if the build fails.');
  await step('webhook', 'Call a webhook');
  const hook = node(await builder.locator('.node').count() - 1);
  await pick(page, hook.getByLabel('Send it as').first(), 'slack');
  await caption(page, 'Its address stays in a secret, never in the file.');
  await go(page, hook.getByLabel('Secret that holds the address').first());
  await hold(2200);

  await caption(page, 'Insert a value adds things like the branch or a link to the run.');
  await tap(page, hook.getByRole('button', { name: 'Insert a value' }));
  await hold(900);
  await tap(page, page.locator('#menu button', { hasText: 'Branch or tag' }));
  await hold(1200);

  await caption(page, 'A switch turns a step off without removing it.');
  await tap(page, hook.locator('.node-on input'));
  await hold(900);
  await tap(page, hook.locator('.node-on input'));

  await caption(page, 'Add more jobs to build first and deploy after, or to use several machines at once.');
  await go(page, builder.getByRole('button', { name: 'Add another job' }));
  await hold(2200);

  await caption(page, 'The same action can go to several repositories in one go.');
  await go(page, builder.getByRole('button', { name: '+ Copy to other repositories' }));
  await hold(2400);

  await caption(page, 'See the file AEMU will write at any time.');
  await tap(page, builder.getByRole('button', { name: 'Show the action file AEMU will write' }));
  const file = builder.locator('.builder-file');
  await reveal(file, 0.05);
  await hold(900);
  await file.evaluate((box, ms) => window.demoScroll(box, box.scrollHeight, ms), 4200 / pace);
  await hold(900);

  await caption(page, addIt ? 'AEMU checks the file, then adds it to the repository.' : 'AEMU checks the file and asks before it adds anything.');
  await tap(page, builder.locator('button.primary').last());
  const secrets = page.locator('.builder-copy-panel', { hasText: 'Secrets the action needs' });
  const asked = page.locator('#ask[open]');
  await secrets.or(asked).first().waitFor({ timeout: 20000 });
  if (await secrets.count()) {
    await caption(page, 'It spots a secret the repository does not have, and offers to set it.', 3000);
    await tap(page, secrets.getByRole('button', { name: 'Skip all and carry on' }));
    await asked.waitFor({ timeout: 60000 });
  }
  await front(page, '#ask');
  await caption(page, addIt ? 'One click, and the action is in the repository.' : 'One click would add it to the repository.', 2600);
  if (addIt) {
    await tap(page, page.locator('#ask-yes'));
    await front(page, 'html');
    await page.waitForFunction(() => document.querySelectorAll('.panel.builder').length === 0 || builders.some(each => each.results), null, { timeout: 60000 });
    const refused = await page.evaluate(() => builders.flatMap(each => each.results || []).filter(each => !each.ok).map(each => each.text).join('; '));
    if (refused) throw new Error(`The action was not added: ${refused}`);
    await caption(page, 'Done. It is ready to start from the Action list.', 3200);
  } else {
    await go(page, page.locator('#ask-yes'));
    await hold(1200);
  }
  await card(page, 'AEMU', 'Build, run and watch GitHub actions from one place.', 3200);
}

await makeVideo(perform, 'AEMU-action-builder');
