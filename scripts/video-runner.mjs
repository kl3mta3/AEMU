import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { by, caption, go, hold, pick, reveal, tap, write } from './video-kit.mjs';
import { fake, moved } from './video-demo.mjs';

const exe = process.env.VIDEO_RUNNER || join(dirname(process.env.AEMU_TEST_COPY || '.'), '../../../runner/target/debug/aemu-runner.exe');

export function runnerStage(port) {
  const real = `http://127.0.0.1:${port}`;
  const shown = 'https://runner.example.com';
  const home = mkdtempSync(join(tmpdir(), 'aemu-video-runner-'));
  const at = { child: null, asked: false, polls: 0, signed: false };

  const before = async page => {
    await moved(page, shown, real);
    await fake(page, {
      runnerAddress: () => ({ url: shown }),
      runnerCall: async (body, route) => {
        if (body.op === 'loginDevice') {
          at.asked = true;
          return {};
        }
        if (body.op === 'devicePoll') {
          at.polls += 1;
          at.signed = at.polls > 1;
          return {};
        }
        if (body.op !== 'about') return undefined;
        const found = await (await route.fetch()).json();
        if (at.signed) return { ...found, signedIn: true, login: null, user: { login: 'alexdemo' } };
        return { ...found, login: at.asked ? { userCode: 'DEMO-1234', verifyUrl: 'https://github.com/login/device' } : null };
      }
    });
  };

  const start = async (hash, name) => {
    at.child = spawn(exe, [], { stdio: 'ignore', env: { ...process.env, AEMU_HOME: home, AEMU_NAME: name, AEMU_PORT: String(port), AEMU_STUN_PORT: '0', AEMU_TURN_PORT: String(port + 1), AEMU_SECRET_HASH: hash } });
    for (let tries = 0; tries < 60; tries++) {
      if (await fetch(`${real}/health`).then(found => found.ok, () => false)) return;
      await new Promise(done => setTimeout(done, 200));
    }
    throw new Error('The runner for the video did not start.');
  };

  const after = async () => {
    if (at.child) at.child.kill();
    await new Promise(done => setTimeout(done, 400));
    try { rmSync(home, { recursive: true, force: true }); } catch (error) {}
  };

  return { before, start, after };
}

export async function runnerForm(page, name) {
  const panel = page.locator('#settings');
  await tap(page, page.locator('#open-settings'));
  await tap(page, page.locator('#settings-tab-runners'));
  await hold(900);
  await tap(page, panel.locator('.settings-add'));
  await write(page, by(panel, 'Name'), name);
}

export async function runnerSecret(page) {
  const panel = page.locator('#settings');
  await tap(page, panel.getByRole('button', { name: 'Generate', exact: true }));
  const line = panel.locator('.secret-note code').first();
  await line.waitFor();
  await reveal(panel.locator('.secret-note'), 0.3);
  return (await line.innerText()).trim().split('=')[1];
}

export async function runnerPair(page) {
  const panel = page.locator('#settings');
  await tap(page, panel.getByRole('button', { name: 'Pair', exact: true }));
  const dialog = page.locator('.pairing .panel');
  await dialog.getByText('Paired', { exact: true }).waitFor({ timeout: 20000 });
}

export async function runnerSignIn(page) {
  const panel = page.locator('#settings');
  await tap(page, page.locator('.pairing').getByRole('button', { name: 'Close', exact: true }).last());
  await caption(page, 'One last step: sign the runner in to GitHub.');
  await tap(page, panel.getByRole('button', { name: 'Sign the runner in to GitHub' }));
  await panel.getByText('DEMO-1234').waitFor();
  await caption(page, 'Your browser opens GitHub. Type in this code and approve it.');
  await go(page, panel.getByText('DEMO-1234'));
  await panel.getByText(/signed in as alexdemo/).waitFor({ timeout: 20000 });
  await go(page, panel.getByText(/signed in as alexdemo/));
}
