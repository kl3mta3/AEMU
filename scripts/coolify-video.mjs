import { by, caption, card, go, hold, makeVideo, open, write } from './video-kit.mjs';
import { board, boardAway } from './video-demo.mjs';
import { runnerForm, runnerPair, runnerSecret, runnerSignIn, runnerStage } from './video-runner.mjs';

const stage = runnerStage(4830);

async function perform(page) {
  const panel = page.locator('#settings');
  await card(page, 'Put an AEMU runner on Coolify', 'The settings to use, step by step.', 3400);
  await open(page);
  await caption(page, 'Start in AEMU: Settings, Runners, and the + button.');
  await runnerForm(page, 'Coolify runner');
  await caption(page, 'Use the address you will give it in Coolify.');
  await write(page, by(panel, 'Address'), 'runner.example.com');
  await caption(page, 'Generate makes the line Coolify needs.');
  const hash = await runnerSecret(page);
  await go(page, panel.getByRole('button', { name: 'Copy only the value' }));
  await caption(page, 'Copy the value from step 1. The secret in step 2 stays here.', 3800);
  await caption(page, '');

  const rows = [
    { head: 'Add a new resource from the public repository', values: [['Repository', 'https://github.com/kl3mta3/AEMU-Runner']], note: 'In your Coolify project, choose to add a resource, then a public repository.' },
    { head: 'Choose how it is built', values: [['Build Pack', 'Dockerfile'], ['Ports Exposes', '4790']] },
    { head: 'Give it a domain', values: [['Domains', 'https://runner.example.com']], note: 'It must start with https://. Coolify gets the certificate for you.' },
    { head: 'Add Persistent Storage', values: [['Type', 'Volume'], ['Mounted at', '/data']], note: 'Without this, the runner forgets its pairing and sign-in on every deploy.' },
    { head: 'Add the Environment Variables', values: [['AEMU_SECRET_HASH', hash], ['AEMU_NAME', 'Coolify runner']], note: 'Paste the value you copied from AEMU. The name is optional.' },
    { head: 'Optional: Ports Mappings for direct phone connections', values: [['Ports Mappings', '3478:3478/udp']], note: 'Phones still connect without it, through a relay. Two runners on one server cannot share this port.' },
    { head: 'Deploy', note: 'The first build takes several minutes on a small server. Wait until Coolify says it is running.' }
  ];
  const times = [5200, 4400, 4800, 5000, 6200, 5600, 4600];
  for (let at = 0; at < rows.length; at++) {
    await board(page, 'In Coolify', rows, at);
    await hold(times[at]);
  }
  await stage.start(hash, 'Coolify runner');
  await boardAway(page, hold);

  await caption(page, 'Back in AEMU, click Pair.');
  await runnerPair(page);
  await caption(page, 'AEMU reached the runner and paired with it.', 3400);
  await runnerSignIn(page);
  await caption(page, 'Done. Your runner is on Coolify and ready for your Scheduled Tasks.', 4200);
  await card(page, 'AEMU', 'Build, run and watch GitHub actions from one place.', 3200);
}

await makeVideo(perform, 'AEMU-runner-on-coolify', { demo: true, before: stage.before, after: stage.after });
