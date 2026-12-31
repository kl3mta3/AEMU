import { card, caption, go, hold, makeVideo, pick, reveal, tap, write } from './video-kit.mjs';

const by = (scope, words) => scope.locator('label', { hasText: new RegExp(`^${words}`) }).locator('select, input, textarea').first();

async function prepare(page, full) {
  await page.evaluate(async repo => {
    await api('notifySave', { dest: { type: 'desktop', name: 'This PC', enabled: true, triggers: { tasks: true, fault: true } } });
    const wait = (title, amount) => ({ type: 'wait', how: 'for', amount, unit: 'sec', onFail: 'stop', title });
    await api('taskSave', { task: { name: 'Quick check', repo, branch: 'main', timed: false, enabled: true, events: [wait('Get ready', 2), wait('Finish up', 1)] } });
    const day = new Date();
    day.setDate(day.getDate() + 1);
    day.setHours(9, 0, 0, 0);
    await api('taskSave', { task: { name: 'Weekday pull', repo, branch: 'main', timed: true, enabled: true, when: whenValue(day), repeat: { on: true, kind: 'days', days: [1, 2, 3, 4, 5] }, events: [{ type: 'repo', op: 'pull', repo: '', branch: '', onFail: 'stop', title: '' }] } });
  }, full);
}

async function perform(page, full) {
  await prepare(page, full);
  const panel = page.locator('.panel.editor');
  const node = index => panel.locator('.node').nth(index);
  const add = async name => {
    await tap(page, panel.locator('.add-node .plus'));
    await tap(page, page.locator('#menu button').getByText(name, { exact: true }));
  };
  const flows = await page.evaluate(() => app.info.workflows.filter(each => each.file !== app.state.sessionWorkflow).map(each => each.file));
  const build = flows.find(file => /windows/.test(file)) || flows.find(file => /build/.test(file)) || flows[0];

  await card(page, 'Schedule your work in AEMU', 'Pull, build, wait and get told, all by itself.', 3200);
  await page.evaluate(() => { document.getElementById('demo-card').style.opacity = '0'; });
  await hold(700);

  await caption(page, 'The Schedule tab holds everything AEMU does for you on its own.', 1500);
  await tap(page, page.locator('#tab-schedule'));
  await page.locator('#task-list li').first().waitFor({ timeout: 20000 });
  await hold(1600);

  await caption(page, 'Add makes a Scheduled Task for the repository you have open.');
  await tap(page, page.locator('#task-add-top'));
  await panel.waitFor();
  await panel.locator('.add-node .plus').waitFor({ timeout: 30000 });
  await write(page, panel.getByLabel('Name', { exact: true }).first(), 'Nightly build');

  await caption(page, 'A task is a list of events. They run in order, top to bottom.', 1400);
  await tap(page, panel.locator('.add-node .plus'));
  await caption(page, 'Run an action, work on the repository, run a script, wait, send a message, or use a webhook.', 4200);
  await tap(page, page.locator('#menu button').getByText('Repository', { exact: true }));
  await caption(page, 'A Repository event can pull, push, merge, or make a branch.');
  await pick(page, by(node(0), 'What to do'), 'pull');

  await caption(page, 'A Session event starts one of your actions on GitHub.');
  await add('Session');
  await pick(page, by(node(1), 'Action'), build);
  await page.waitForFunction(() => !/Reading the action/.test(document.querySelector('.panel.editor').textContent), null, { timeout: 30000 });
  await caption(page, 'It shows that action\'s own options, and can download the build when it is done.');
  await go(page, by(node(1), 'Download the builds when it finishes'));
  await hold(2600);

  await caption(page, 'A Notify event sends you a message, by email, Slack, text and more.');
  await add('Notify');
  await pick(page, by(node(2), 'Send to'), 'This PC');
  await write(page, by(node(2), 'Message'), 'The nightly build is ready.');

  await caption(page, 'If an event fails, stop the task or carry on. You choose for each one.');
  await go(page, by(node(2), 'If this event fails'));
  await hold(2200);

  await caption(page, 'Switch an event off to skip it without removing it.');
  await tap(page, node(0).locator('.node-on input'));
  await hold(1100);
  await tap(page, node(0).locator('.node-on input'));

  const when = panel.locator('fieldset.when');
  await caption(page, 'Choose when it runs, and whether it repeats.');
  await reveal(when, 0.2);
  const night = await page.evaluate(() => {
    const day = new Date();
    day.setDate(day.getDate() + 1);
    day.setHours(2, 0, 0, 0);
    return whenValue(day);
  });
  await go(page, when.locator('input[type=datetime-local]'));
  await when.locator('input[type=datetime-local]').fill(night);
  await hold(1200);
  await tap(page, by(when, 'Repeat'));
  await pick(page, when.getByLabel('How it repeats'), 'days');
  for (const day of [1, 2, 3, 4, 5]) await tap(page, when.locator('.weekdays input').nth(day));
  await hold(1200);

  await caption(page, 'It can also start when something happens on GitHub, such as a new commit or release.');
  await tap(page, by(when, 'When something happens on GitHub'));
  await pick(page, by(when, 'WhatA'), 'release');
  await hold(1600);
  await tap(page, by(when, 'When something happens on GitHub'));

  await caption(page, 'Save it, and it is on the calendar.');
  await tap(page, panel.getByRole('button', { name: 'Save task' }));
  await panel.waitFor({ state: 'detached', timeout: 30000 });
  await page.locator('#task-list').getByText('Nightly build').first().waitFor();
  await go(page, page.locator('#schedule-body').getByText('Nightly build').first());
  await hold(2600);

  await caption(page, 'List view shows what is coming up next.');
  await tap(page, page.locator('#view-list'));
  await hold(2400);
  await tap(page, page.locator('#view-calendar'));

  await caption(page, 'Saved tasks have no time. Keep them ready and run them when you like.');
  await tap(page, page.locator('#task-tabs button', { hasText: 'Saved tasks' }));
  await hold(1500);
  const quick = page.locator('#task-list li', { hasText: 'Quick check' });
  await caption(page, 'The menu runs, copies, exports or edits a task, or shows its past runs.');
  await tap(page, quick.locator('button').last());
  await hold(2200);
  await tap(page, page.locator('#menu button').getByText('Run now', { exact: true }));
  await caption(page, 'Run now starts it straight away.', 4200);
  for (let tries = 0; ; tries++) {
    const ran = await page.evaluate(async () => (await api('historyList', { limit: 5 })).some(each => /Quick check/.test(JSON.stringify(each))));
    if (ran) break;
    if (tries > 60) throw new Error('The quick check did not finish.');
    await page.waitForTimeout(250);
  }
  await hold(800);
  await tap(page, quick.locator('button').last());
  await tap(page, page.locator('#menu button').getByText('Show past runs', { exact: true }));
  await caption(page, 'Past runs keep every step, how long it took, and what went wrong if it failed.', 1200);
  const past = page.locator('.panel', { hasText: 'Past runs' });
  if (/has not run yet/.test(await past.innerText())) throw new Error('The past run is missing.');
  if (await past.locator('details, summary, li button').count()) await tap(page, past.locator('summary, li button').first()).catch(() => {});
  await hold(3600);
  await tap(page, past.getByRole('button', { name: 'Close' }));
  await tap(page, page.locator('#task-tabs button', { hasText: 'On the schedule' }));

  await caption(page, 'Tasks run while AEMU is open. Put them on a runner to have them run with your PC off.', 4600);
  await card(page, 'AEMU', 'Build, run and watch GitHub actions from one place.', 3200);
}

await makeVideo(perform, 'AEMU-scheduling');
