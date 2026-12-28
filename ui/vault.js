const vaultPage = { root: null, repo: '', env: '', data: null, error: '', adding: '' };

function vaultWhen(at) {
  return at ? new Date(at).toLocaleDateString() : '';
}

async function vaultLoad() {
  try {
    vaultPage.data = await api('vaultList', { repo: vaultPage.repo, env: vaultPage.env });
    vaultPage.error = '';
  } catch (error) {
    vaultPage.data = null;
    vaultPage.error = error.message;
  }
  drawVault();
}

function vaultUse(kind, name) {
  const said = `\${{ ${kind}.${name} }}`;
  return h('button', { class: 'quiet', title: `Copy ${said} to paste into an action`, onclick: () => copyText(said, 'The reference') }, 'Copy for an action');
}

function vaultForm(kind, existing) {
  const secret = kind === 'secret';
  const name = h('input', { placeholder: secret ? 'APPLE_API_KEY_ID' : 'IOS_BUNDLE_ID', spellcheck: 'false', autocomplete: 'off', value: existing ? existing.name : '', disabled: !!existing });
  const value = h('textarea', { rows: '3', spellcheck: 'false', autocomplete: 'off', placeholder: secret ? 'Paste the value. It is encrypted on this PC before it is sent.' : 'The value' });
  if (!secret && existing) value.value = existing.value || '';
  const close = () => { vaultPage.adding = ''; drawVault(); };
  return h('div', { class: 'card vault-form' },
    h('strong', null, existing ? (secret ? `Replace the value of ${existing.name}` : `Change ${existing.name}`) : (secret ? 'New secret' : 'New variable')),
    h('label', null, 'Name', name),
    h('label', null, 'Value', value),
    secret ? h('p', { class: 'muted' }, 'GitHub never shows a secret again after it is saved, and neither can AEMU. Keep your own copy if you will need it.') : null,
    h('div', { class: 'row' },
      h('button', { class: 'primary', onclick: click => guard(click.target, async () => {
        const made = await api(secret ? 'vaultSecretSave' : 'vaultVarSave', { repo: vaultPage.repo, env: vaultPage.env, name: name.value.trim(), value: value.value });
        value.value = '';
        vaultPage.adding = '';
        toast(`${made.name} was saved.`);
        await vaultLoad();
      }) }, 'Save'),
      h('button', { onclick: close }, 'Cancel')
    )
  );
}

function drawVault() {
  const root = vaultPage.root;
  if (!root || !root.isConnected) return;
  const data = vaultPage.data;
  const close = () => { root.remove(); vaultPage.root = null; };
  const places = data ? data.environments : [];
  const where = h('select', { 'aria-label': 'Where', onchange: box => { vaultPage.env = box.target.value; vaultPage.adding = ''; vaultPage.data = null; drawVault(); vaultLoad(); } },
    h('option', { value: '', selected: !vaultPage.env }, 'The whole repository'),
    [...new Set([...places, vaultPage.env].filter(Boolean))].map(name => h('option', { value: name, selected: name === vaultPage.env }, `Environment: ${name}`))
  );
  const head = h('div', { class: 'spread' }, h('h2', null, `Secrets and variables: ${vaultPage.repo}`), h('button', { onclick: close }, 'Close'));
  const picker = h('div', { class: 'pair' },
    h('label', null, 'Where', where),
    h('label', null, 'Environments', h('button', { onclick: click => guard(click.target, async () => {
      const name = await ask('Name the new environment. Actions use it with "environment: NAME" in a job.', 'Create', { input: '' });
      if (!name) return;
      await api('vaultEnvCreate', { repo: vaultPage.repo, env: name });
      vaultPage.env = name;
      vaultPage.data = null;
      drawVault();
      await vaultLoad();
      toast(`The environment ${name} was created.`);
    }) }, 'New environment'))
  );
  if (!data) {
    return void fill(root, h('div', { class: 'panel', role: 'dialog', 'aria-label': 'Secrets and variables' }, head, picker,
      vaultPage.error ? h('p', { class: 'error', role: 'alert' }, vaultPage.error) : h('p', { class: 'muted', role: 'status' }, 'Loading...')));
  }
  const scope = vaultPage.env ? `jobs that use the environment ${vaultPage.env}` : 'every action in this repository';
  fill(root, h('div', { class: 'panel', role: 'dialog', 'aria-label': 'Secrets and variables' },
    head,
    picker,
    !data.environmentsOk ? h('p', { class: 'muted' }, 'GitHub did not list environments for this repository. On private repositories they need a paid GitHub plan.') : null,
    h('p', { class: 'muted' }, `What you save here is available to ${scope}. A value in an environment wins over the same name in the repository.`),

    h('div', { class: 'spread' }, h('h3', null, 'Secrets'), h('button', { class: 'primary', onclick: () => { vaultPage.adding = 'secret'; drawVault(); } }, 'Add a secret')),
    h('p', { class: 'muted' }, 'For passwords, keys and tokens. Hidden in logs, and never shown again once saved.'),
    vaultPage.adding === 'secret' ? vaultForm('secret', null) : null,
    h('ul', { class: 'history' },
      data.secrets.map(each => vaultPage.adding === `secret:${each.name}` ? h('li', null, vaultForm('secret', each)) : h('li', null, h('div', { class: 'spread' },
        h('span', null, h('strong', null, each.name), h('span', { class: 'muted' }, ` · changed ${vaultWhen(each.updated)}`)),
        h('div', { class: 'row' },
          vaultUse('secrets', each.name),
          h('button', { onclick: () => { vaultPage.adding = `secret:${each.name}`; drawVault(); } }, 'Replace the value'),
          h('button', { onclick: click => guard(click.target, async () => {
            if (!(await ask(`Delete the secret ${each.name}? Actions that use it will fail until it is added again. This cannot be undone.`, 'Delete'))) return;
            await api('vaultSecretDelete', { repo: vaultPage.repo, env: vaultPage.env, name: each.name });
            await vaultLoad();
          }) }, 'Delete')
        )
      ))),
      !data.secrets.length ? h('li', { class: 'muted' }, 'No secrets here yet.') : null
    ),

    h('div', { class: 'spread' }, h('h3', null, 'Variables'), h('button', { class: 'primary', onclick: () => { vaultPage.adding = 'var'; drawVault(); } }, 'Add a variable')),
    h('p', { class: 'muted' }, 'For settings that are not secret, such as a bundle ID. Anyone who can see the repository\'s settings can read them.'),
    vaultPage.adding === 'var' ? vaultForm('var', null) : null,
    h('ul', { class: 'history' },
      data.variables.map(each => vaultPage.adding === `var:${each.name}` ? h('li', null, vaultForm('var', each)) : h('li', null,
        h('div', { class: 'spread' },
          h('span', null, h('strong', null, each.name), h('span', { class: 'muted' }, ` · changed ${vaultWhen(each.updated)}`)),
          h('div', { class: 'row' },
            vaultUse('vars', each.name),
            h('button', { onclick: () => { vaultPage.adding = `var:${each.name}`; drawVault(); } }, 'Change'),
            h('button', { onclick: click => guard(click.target, async () => {
              if (!(await ask(`Delete the variable ${each.name}? This cannot be undone.`, 'Delete'))) return;
              await api('vaultVarDelete', { repo: vaultPage.repo, env: vaultPage.env, name: each.name });
              await vaultLoad();
            }) }, 'Delete')
          )
        ),
        h('div', { class: 'muted vault-value' }, each.value)
      )),
      !data.variables.length ? h('li', { class: 'muted' }, 'No variables here yet.') : null
    )
  ));
}

function openVault() {
  if (!app.repo) return void toast('Pick a repository at the top first.', true);
  if (vaultPage.root) vaultPage.root.remove();
  vaultPage.root = h('div', { class: 'modal vault' });
  vaultPage.repo = app.repo;
  vaultPage.env = '';
  vaultPage.data = null;
  vaultPage.error = '';
  vaultPage.adding = '';
  document.body.append(vaultPage.root);
  drawVault();
  vaultLoad();
}

$('open-vault').addEventListener('click', openVault);
