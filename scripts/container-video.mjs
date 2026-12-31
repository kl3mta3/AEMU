import { by, caption, card, go, hold, makeVideo, open, pace, tap, write } from './video-kit.mjs';
import { terminal, terminalAway } from './video-demo.mjs';
import { runnerForm, runnerPair, runnerSecret, runnerSignIn, runnerStage } from './video-runner.mjs';

const stage = runnerStage(4820);

async function perform(page) {
  const panel = page.locator('#settings');
  await card(page, 'Set up an AEMU runner with Docker', 'On any computer or server that can run a container.', 3400);
  await open(page);
  await caption(page, 'You need a machine with Docker and Git. A small server or a spare PC is plenty.', 3800);
  await caption(page, 'Start in AEMU: Settings, Runners, and the + button.');
  await runnerForm(page, 'Home server');
  await write(page, by(panel, 'Address'), 'runner.example.com');
  await caption(page, 'Generate makes the line your container needs.');
  const hash = await runnerSecret(page);
  await go(page, panel.getByRole('button', { name: 'Copy line' }));
  await caption(page, 'Copy the first line. The second one stays here.', 3400);

  const say = (text, ms) => ({ say: () => caption(page, text, ms) });
  await terminal(page, 'Your server', [
    say('On the server, get the runner.'),
    { type: 'git clone https://github.com/kl3mta3/AEMU-Runner' },
    { out: 'Cloning into \'AEMU-Runner\'...' },
    { type: 'cd AEMU-Runner' },
    { wait: 900 },
    say('Put the line from AEMU in a file named .env.'),
    { type: `echo "AEMU_SECRET_HASH=${hash}" > .env` },
    { wait: 1400 },
    say('A name is optional. It is what the runner calls itself.'),
    { type: 'echo "AEMU_NAME=Home server" >> .env' },
    { wait: 1200 },
    say('Build it and start it. The first build takes a few minutes.'),
    { type: 'docker compose up -d --build' },
    { wait: 1500 },
    { out: ' Volume aemu-runner_aemu-runner-data Created' },
    { out: ' Network aemu-runner_default Created' },
    { out: ' Container aemu-runner-aemu-runner-1 Created' },
    { out: ' Container aemu-runner-aemu-runner-1 Started', tone: '#8fe0b4' },
    { wait: 1600 },
    say('Check that it is up.'),
    { type: 'docker compose logs --no-log-prefix' },
    { out: 'AEMU runner "Home server" is listening on port 4790.', tone: '#8fe0b4' },
    { out: 'Signed in to GitHub: not yet (sign it in from AEMU after pairing).' },
    { out: 'Paired devices: 0.' },
    { out: 'Pairing: with this runner\'s secret.' },
    { wait: 3200 },
    say('To reach it over the internet, put it behind HTTPS. Caddy does it in one line.'),
    { type: 'caddy reverse-proxy --from runner.example.com --to localhost:4790' },
    { wait: 3400 },
    say('Only using it at home? Skip that, and use its network address with :4790 instead.', 4200)
  ], pace, hold);
  await stage.start(hash, 'Home server');
  await terminalAway(page, hold);

  await caption(page, 'Back in AEMU, click Pair.');
  await runnerPair(page);
  await caption(page, 'AEMU reached the runner and paired with it.', 3400);
  await runnerSignIn(page);
  await caption(page, 'Your runner is ready. It starts again by itself if the server restarts.', 4200);
  await card(page, 'AEMU', 'Build, run and watch GitHub actions from one place.', 3200);
}

await makeVideo(perform, 'AEMU-runner-with-docker', { demo: true, before: stage.before, after: stage.after });
