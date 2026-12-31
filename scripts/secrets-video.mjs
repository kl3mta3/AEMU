import { by, caption, card, go, hold, makeVideo, open, pick, tap, write } from './video-kit.mjs';

async function perform(page) {
  const vault = page.locator('.modal.vault .panel');
  await card(page, 'Secrets and variables in AEMU', 'Give your actions keys and settings without putting them in the code.', 3200);
  await open(page);

  await caption(page, 'Pick a repository, then open Secrets and variables.', 1400);
  await tap(page, page.locator('#open-vault'));
  await vault.getByText('DEPLOY_KEY').waitFor();
  await caption(page, 'Secrets are for passwords and keys. Variables are for settings anyone may see.', 4000);

  await caption(page, 'Add a secret: a name, and its value.');
  await tap(page, vault.getByRole('button', { name: 'Add a secret' }));
  await write(page, by(vault, 'Name'), 'API_TOKEN');
  await write(page, by(vault, 'Value'), 'demo-value-1234');
  await caption(page, 'AEMU encrypts it on your PC before it is sent to GitHub.', 2600);
  await tap(page, vault.getByRole('button', { name: 'Save', exact: true }));
  await vault.getByText('API_TOKEN').waitFor();
  await caption(page, 'Once saved, nobody can read it again, not even you. Keep your own copy.');
  await go(page, vault.getByText('API_TOKEN').first());
  await hold(3000);

  await caption(page, 'Copy for an action gives you the exact text to paste into a workflow.');
  const row = vault.locator('li', { hasText: 'API_TOKEN' });
  await go(page, row.getByRole('button', { name: 'Copy for an action' }));
  await hold(1200);
  await caption(page, '${{ secrets.API_TOKEN }}', 2600);
  await caption(page, 'Replace the value any time. The name stays the same, so your actions keep working.');
  await go(page, row.getByRole('button', { name: 'Replace the value' }));
  await hold(2800);

  await caption(page, 'Variables work the same way, but you can always see and change them.');
  await tap(page, vault.getByRole('button', { name: 'Add a variable' }));
  await write(page, by(vault, 'Name'), 'APP_NAME');
  await write(page, by(vault, 'Value'), 'Weather App');
  await tap(page, vault.getByRole('button', { name: 'Save', exact: true }));
  await vault.getByText('APP_NAME').waitFor();
  await go(page, vault.getByText('APP_NAME').first());
  await hold(2200);

  await caption(page, 'An environment holds its own values, such as different keys for production.');
  await pick(page, by(vault, 'Where'), 'production');
  await vault.getByText('jobs that use the environment production').waitFor();
  await hold(2200);
  await caption(page, 'Here, a value wins over the same name in the repository, but only for jobs that use this environment.', 4200);
  await pick(page, by(vault, 'Where'), '');
  await vault.getByText('APP_NAME').waitFor();
  await caption(page, 'The action builder lists them too, so you can pick one instead of typing it.', 3600);
  await tap(page, vault.getByRole('button', { name: 'Close' }));
  await card(page, 'AEMU', 'Build, run and watch GitHub actions from one place.', 3200);
}

await makeVideo(perform, 'AEMU-secrets-and-variables', { demo: true });
