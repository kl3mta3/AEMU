const builders = [];

const BUILDER_MACHINES = [
  ['ubuntu-latest', 'Linux (ubuntu-latest)'],
  ['windows-latest', 'Windows (windows-latest)'],
  ['macos-latest', 'Mac, Apple chip (macos-latest)'],
  ['macos-15-intel', 'Mac, Intel (macos-15-intel)'],
  ['@self', 'A runner of my own (self-hosted)']
];
const BUILDER_WHEN = [['ok', 'Only if the steps before it worked'], ['always', 'Always, even after a failure'], ['failed', 'Only if a step before it failed'], ['branch', 'Only on one branch'], ['input', 'Only if an option is ticked'], ['custom', 'Only if my own condition is true']];
const BUILDER_FAIL = [['stop', 'Stop the action'], ['continue', 'Carry on with the next step']];
const BUILDER_DAYS = [[0, 'Sunday'], [1, 'Monday'], [2, 'Tuesday'], [3, 'Wednesday'], [4, 'Thursday'], [5, 'Friday'], [6, 'Saturday']];
const BUILDER_KNOWN = ['actions/cache@v4', 'actions/download-artifact@v4', 'actions/github-script@v7', 'docker/setup-buildx-action@v3', 'docker/login-action@v3', 'docker/build-push-action@v6', 'android-actions/setup-android@v3', 'maxim-lobanov/setup-xcode@v1', 'ruby/setup-ruby@v1', 'shivammathur/setup-php@v2', 'peaceiris/actions-gh-pages@v4', 'tauri-apps/tauri-action@v0'];
const BUILDER_ABOUT = {
  checkout: 'Copies the repository onto the machine. Almost every action starts with this.',
  setup: 'Installs a programming language at the version you choose.',
  run: 'Runs your own commands or a script from the repository.',
  upload: 'Keeps files from the machine so you can download them from the run.',
  release: 'Makes a release on GitHub, with files and a change log.',
  webhook: 'Tells Slack, Discord, Teams or any other system, or calls a deploy webhook.',
  uses: 'Any action published on GitHub, by its name.',
  yaml: 'One step written as plain YAML.'
};

function builderNewJob(doc) {
  return { id: newId(), key: '', name: doc.jobs && doc.jobs.length ? `Job ${doc.jobs.length + 1}` : '', machine: 'ubuntu-latest', labels: '', minutes: 30, needs: [], environment: '', matrix: [], failFast: false, extra: '', steps: [], collapsed: false };
}

function builderNewStep(type, b) {
  const step = { id: newId(), type, title: '', when: 'ok', whenValue: '', onFail: 'stop', off: false, collapsed: false };
  if (type === 'checkout') Object.assign(step, { history: false, submodules: false });
  if (type === 'setup') Object.assign(step, builderLang(b, (b && b.found && b.found.lang) || 'node'));
  if (type === 'run') Object.assign(step, { shell: 'bash', text: '', folder: '', file: '', source: 'text' });
  if (type === 'upload') Object.assign(step, { name: b && b.doc ? builderFreeName(b) : 'build', path: '', days: 14 });
  if (type === 'release') Object.assign(step, { tag: '', releaseName: '', files: '', prerelease: false });
  if (type === 'webhook') Object.assign(step, { format: 'json', from: 'secret', secret: 'WEBHOOK_URL', url: '', message: '', token: '', when: 'always' });
  if (type === 'uses') Object.assign(step, { action: '', with: [] });
  if (type === 'yaml') Object.assign(step, { text: '- name: My step\n  run: echo hello' });
  const spec = BUILDER_MORE[type];
  for (const [key, , kind, more] of spec ? spec.fields : []) {
    const def = more && more.def !== undefined ? more.def : kind === 'tick' ? false : kind === 'choice' ? more.options[0][0] : '';
    step[key] = def;
  }
  if (type === 'codeql' && b && b.found && b.found.lang) step.languages = { node: 'javascript', python: 'python', java: 'java', dotnet: 'csharp', go: 'go', ruby: 'ruby' }[b.found.lang] || '';
  if (['testreport', 'email'].includes(type)) step.when = 'always';
  return step;
}

function builderLang(b, lang) {
  const names = new Set(((b && b.files) || []).map(file => file.name));
  const known = BUILDER_LANGS[lang] || BUILDER_LANGS.node;
  const versionFile = known.file.find(name => names.has(name)) || '';
  let manager = '';
  if (lang === 'node') manager = names.has('pnpm-lock.yaml') ? 'pnpm' : names.has('yarn.lock') ? 'yarn' : 'npm';
  if (lang === 'java') manager = names.has('pom.xml') ? 'maven' : 'gradle';
  return { lang, version: '', versionFile, cache: true, manager };
}

function builderFind(files) {
  const names = new Set(files.map(file => file.name));
  const any = test => files.some(file => test.test(file.name));
  let lang = '';
  if (names.has('pubspec.yaml')) lang = 'flutter';
  else if (names.has('package.json')) lang = 'node';
  else if (names.has('pyproject.toml') || names.has('requirements.txt') || names.has('setup.py')) lang = 'python';
  else if (names.has('Cargo.toml')) lang = 'rust';
  else if (names.has('go.mod')) lang = 'go';
  else if (any(/\.(sln|csproj|fsproj)$/i)) lang = 'dotnet';
  else if (names.has('pom.xml') || names.has('build.gradle') || names.has('build.gradle.kts')) lang = 'java';
  else if (names.has('Gemfile')) lang = 'ruby';
  else if (names.has('composer.json')) lang = 'php';
  const fills = { install: '', build: '', test: '' };
  if (lang === 'node') {
    const manager = names.has('pnpm-lock.yaml') ? 'pnpm' : names.has('yarn.lock') ? 'yarn' : 'npm';
    fills.install = manager === 'pnpm' ? 'pnpm install --frozen-lockfile' : manager === 'yarn' ? 'yarn install --frozen-lockfile' : names.has('package-lock.json') ? 'npm ci' : 'npm install';
    fills.build = manager === 'npm' ? 'npm run build --if-present' : `${manager} run build`;
    fills.test = manager === 'npm' ? 'npm test --if-present' : `${manager} test`;
  } else if (lang === 'python') {
    fills.install = `python -m pip install --upgrade pip\n${names.has('requirements.txt') ? 'pip install -r requirements.txt' : 'pip install .'}`;
    fills.test = 'python -m pytest';
  } else if (lang === 'rust') {
    fills.build = 'cargo build --release';
    fills.test = 'cargo test';
  } else if (lang === 'go') {
    fills.build = 'go build ./...';
    fills.test = 'go test ./...';
  } else if (lang === 'dotnet') {
    fills.install = 'dotnet restore';
    fills.build = 'dotnet build --configuration Release --no-restore';
    fills.test = 'dotnet test --configuration Release --no-build';
  } else if (lang === 'java') {
    fills.build = names.has('pom.xml') ? 'mvn -B package' : './gradlew build';
  } else if (lang === 'flutter') {
    fills.install = 'flutter pub get';
    fills.test = 'flutter test';
  } else if (lang === 'ruby') {
    fills.install = 'bundle install';
    fills.test = 'bundle exec rake';
  } else if (lang === 'php') {
    fills.install = 'composer install --no-interaction --prefer-dist';
    fills.test = 'composer test';
  }
  return { lang, fills };
}

function builderSuggest(b) {
  b.found = builderFind(b.files || []);
  const steps = [builderNewStep('checkout', b)];
  if (b.found.lang) {
    steps.push(builderNewStep('setup', b));
    const lines = [b.found.fills.install, b.found.fills.build, b.found.fills.test].filter(Boolean).join('\n');
    if (lines) steps.push({ ...builderNewStep('run', b), text: lines });
  } else {
    steps.push(builderNewStep('run', b));
  }
  b.doc.jobs = [{ ...builderNewJob({ jobs: [] }), steps }];
}

function builderSummary(step) {
  if (step.type === 'checkout') return [step.history ? 'full history' : '', step.submodules ? 'with submodules' : ''].filter(Boolean).join(', ');
  if (step.type === 'setup') return `${(BUILDER_LANGS[step.lang] || BUILDER_LANGS.node).name} ${step.versionFile ? `from ${step.versionFile}` : step.version || (BUILDER_LANGS[step.lang] || BUILDER_LANGS.node).version}`;
  if (step.type === 'run') return step.file ? step.file : String(step.text || '').split('\n').map(line => line.trim()).filter(Boolean).join('; ');
  if (step.type === 'upload') return `${step.name || 'build'}: ${builderList(step.path).join(', ')}`;
  if (step.type === 'release') return step.tag || 'a new tag for each run';
  if (step.type === 'webhook') return step.from === 'text' ? step.url : `address in the secret ${step.secret || 'WEBHOOK_URL'}`;
  if (step.type === 'uses') return step.action || '';
  const spec = BUILDER_MORE[step.type];
  if (spec) {
    const first = spec.fields.find(([, , kind]) => kind === 'text' || kind === 'area');
    return first ? String(step[first[0]] || '').split('\n').filter(Boolean).join(', ') : '';
  }
  return String(step.text || '').split('\n')[0];
}

function builderText(value, placeholder, onchange, props) {
  return h('input', { ...(props || {}), value: value === undefined || value === null ? '' : value, placeholder: placeholder || '', spellcheck: 'false', autocomplete: 'off', oninput: event => onchange(event.target.value) });
}

function builderArea(value, placeholder, rows, onchange) {
  const area = h('textarea', { rows: String(rows), placeholder: placeholder || '', spellcheck: 'false', oninput: event => onchange(event.target.value) });
  area.value = value || '';
  return area;
}

function builderTick(label, value, onchange, title) {
  return h('label', { class: 'check', title: title || '' }, h('input', { type: 'checkbox', checked: !!value, onchange: event => onchange(event.target.checked) }), label);
}

function builderSecretPick(b, value, onchange) {
  const names = [...new Set([...(b.secrets || []), value].filter(Boolean))].sort();
  return h('select', { onchange: event => {
    if (event.target.value === '@new') {
      ask('Name for the new secret (letters, numbers and underscores):', 'Use this name', { input: '' }).then(name => {
        const clean = String(name || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
        if (clean) onchange(clean);
        builderDraw(b);
      });
      return;
    }
    onchange(event.target.value);
    builderDraw(b);
  } },
    names.length ? null : h('option', { value: '' }, 'No secrets in this repository yet'),
    names.map(name => h('option', { value: name, selected: name === value }, (b.secrets || []).includes(name) ? name : `${name} (not in this repository yet)`)),
    h('option', { value: '@new' }, 'A new secret name...')
  );
}

function builderFields(b, step, spec) {
  const redraw = () => builderDraw(b);
  const set = (key, again) => value => {
    step[key] = value;
    b.touched = true;
    if (again) redraw();
  };
  const watched = new Set();
  for (const [, , , more] of spec.fields) if (more && more.show) watched.add(true);
  const again = watched.size > 0;
  const made = [];
  let pair = [];
  const flush = () => {
    if (pair.length === 2) made.push(h('div', { class: 'pair' }, pair));
    else made.push(...pair);
    pair = [];
  };
  for (const [key, label, kind, more] of spec.fields) {
    const opts = more || {};
    if (opts.show && !opts.show(step)) continue;
    if (kind === 'tick') {
      flush();
      made.push(builderTick(label, step[key], set(key, again), opts.hint));
    } else if (builderPathKey(step) === key) {
      flush();
      const [area, note, which] = builderPathBox(b, step, key, opts.ph);
      made.push(...(which ? [which] : []), field(label, area), note);
    } else if (kind === 'area') {
      flush();
      made.push(field(label, builderMark(builderArea(step[key], opts.ph, 3, set(key)), step, key), opts.hint));
      if ((BUILDER_INSERTS[step.type] || []).includes(key)) made.push(builderInsert(b, step, key));
    } else {
      const control = kind === 'choice' ? choice(opts.options, step[key], set(key, again))
        : kind === 'secret' ? builderSecretPick(b, step[key], set(key))
          : kind === 'number' ? h('input', { type: 'number', value: step[key], oninput: event => set(key)(event.target.value) })
            : builderKnownField(b, step, key, opts.ph || (opts.def !== undefined ? String(opts.def) : ''));
      pair.push(field(label, control, opts.hint));
      if (pair.length === 2) flush();
    }
  }
  flush();
  return made;
}

function builderBody(b, step) {
  const redraw = () => builderDraw(b);
  const set = (key, again) => value => {
    step[key] = value;
    b.touched = true;
    if (again) redraw();
  };
  const parts = [];
  const spec = BUILDER_MORE[step.type];
  if (spec) {
    parts.push(h('p', { class: 'muted' }, spec.about));
    parts.push(...builderFields(b, step, spec));
  } else if (step.type === 'checkout') {
    parts.push(h('p', { class: 'muted' }, `Copies ${b.repo || 'the repository'} onto the machine. Almost every action starts with this.`));
    parts.push(builderTick('Get the full history, not just the newest commit', step.history, set('history'), 'Needed for change logs, version numbers taken from tags, and some build tools. It is slower on a large repository.'));
    parts.push(builderTick('Get its submodules too', step.submodules, set('submodules')));
  } else if (step.type === 'setup') {
    const known = BUILDER_LANGS[step.lang] || BUILDER_LANGS.node;
    const names = new Set((b.files || []).map(file => file.name));
    const file = known.file.find(name => names.has(name)) || '';
    parts.push(h('div', { class: 'pair' },
      field('Language', choice(Object.entries(BUILDER_LANGS).map(([id, lang]) => [id, lang.name]), step.lang, value => { Object.assign(step, builderLang(b, value)); b.touched = true; redraw(); })),
      step.versionFile ? field('Version', h('input', { value: `From ${step.versionFile}`, disabled: true })) : field('Version', builderKnownField(b, step, 'version', known.version), `Leave empty for ${known.version}. To use a list of versions from the job, type \${{ matrix.name }}.`)
    ));
    if (file) parts.push(builderTick(`Use the version named in ${file}`, !!step.versionFile, value => { step.versionFile = value ? file : ''; b.touched = true; redraw(); }, 'The repository already says which version it wants, so the action follows it.'));
    if (step.lang === 'node') parts.push(field('Package manager', choice([['npm', 'npm'], ['yarn', 'Yarn'], ['pnpm', 'pnpm']], step.manager || 'npm', set('manager'))));
    if (step.lang === 'java') parts.push(field('Build tool', choice([['gradle', 'Gradle'], ['maven', 'Maven']], step.manager || 'gradle', set('manager'))));
    if (!['dotnet', 'php'].includes(step.lang)) parts.push(builderTick('Keep downloaded packages between runs, so later runs are faster', step.cache, set('cache')));
  } else if (step.type === 'run') {
    const fills = (b.found && b.found.fills) || {};
    const offered = [['install', 'Install what it needs'], ['build', 'Build it'], ['test', 'Run its tests']].filter(([key]) => fills[key]);
    const fromFile = step.source === 'file' || (!!step.file && step.source !== 'text');
    parts.push(field('What to run', choice([['text', 'Commands typed here'], ['file', 'A script file in the repository']], fromFile ? 'file' : 'text', value => { step.source = value; if (value === 'text') step.file = ''; b.touched = true; redraw(); })));
    if (fromFile) {
      parts.push(field('Script file', builderKnownField(b, step, 'file', 'scripts/build.sh'), 'Its path from the top of the repository.'));
    } else {
      parts.push(field('Commands', builderMark(builderArea(step.text, 'One command per line, such as\nnpm ci\nnpm test', 5, set('text')), step, 'text')), builderInsert(b, step, 'text'));
      if (offered.length) {
        parts.push(h('div', { class: 'row builder-fills' }, h('span', { class: 'muted' }, 'Add for me:'), offered.map(([key, label]) => h('button', { type: 'button', class: 'quiet', title: fills[key], onclick: () => {
          step.text = [String(step.text || '').replace(/\s+$/, ''), fills[key]].filter(Boolean).join('\n');
          b.touched = true;
          redraw();
        } }, label))));
      }
    }
    parts.push(h('div', { class: 'pair' },
      field('Run it with', choice([['bash', 'Bash (works on every machine)'], ['pwsh', 'PowerShell'], ['python', 'Python']], step.shell || 'bash', set('shell'))),
      field('In this folder (optional)', builderText(step.folder, 'the top of the repository', set('folder')))
    ));
  } else if (step.type === 'upload') {
    parts.push(h('p', { class: 'muted' }, 'Keeps files from the machine so you can download them from the run. AEMU shows them as builds.'));
    parts.push(h('div', { class: 'pair' },
      field('Name of the build', builderText(step.name, 'build', set('name'))),
      field('Keep it for (days)', h('input', { type: 'number', min: '1', max: '90', value: step.days, oninput: event => set('days')(event.target.value) }))
    ));
    const [area, note, which] = builderPathBox(b, step, 'path', 'One per line, such as\ndist\nout/*.zip');
    parts.push(which, field('Folders or files to save', area), note);
  } else if (step.type === 'release') {
    parts.push(h('p', { class: 'muted' }, 'Makes a release on GitHub with a change log written from the commits. AEMU gives the action permission to write to the repository for this.'));
    parts.push(h('div', { class: 'pair' },
      field('Tag', builderKnownField(b, step, 'tag', 'v${{ github.run_number }}'), 'Leave empty for a new tag on every run, such as v42.'),
      field('Title (optional)', builderText(step.releaseName, 'the tag', set('releaseName')))
    ));
    const [area, note, which] = builderPathBox(b, step, 'files', 'One per line, such as\ndist/*.exe');
    parts.push(which, field('Files to attach', area), note);
    parts.push(builderTick('Mark it as a pre-release', step.prerelease, set('prerelease')));
  } else if (step.type === 'webhook') {
    parts.push(h('div', { class: 'pair' },
      field('Send it as', choice([['json', 'Plain JSON'], ['slack', 'A Slack message'], ['discord', 'A Discord message'], ['teams', 'A Microsoft Teams message'], ['deploy', 'A deploy webhook (Coolify, Render and others)']], step.format || 'json', set('format', true))),
      field('The address is', choice([['secret', 'Kept in a secret (safer)'], ['text', 'Typed here']], step.from || 'secret', set('from', true)))
    ));
    parts.push(step.from === 'text'
      ? field('Address', builderText(step.url, 'https://', set('url')), 'Anyone who can read the repository can read an address typed here.')
      : field('Secret that holds the address', builderSecretPick(b, step.secret || 'WEBHOOK_URL', set('secret'))));
    if (step.format === 'deploy') {
      parts.push(field('Secret with its API key or token (optional)', choice([['', 'It does not need one'], ...[...new Set([...(b.secrets || []), step.token].filter(Boolean))].sort().map(name => [name, name]), ['@new', 'A new secret name...']], step.token || '', value => {
        if (value !== '@new') return set('token', true)(value);
        ask('Name for the new secret (letters, numbers and underscores):', 'Use this name', { input: 'DEPLOY_TOKEN' }).then(name => {
          const clean = String(name || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
          if (clean) step.token = clean;
          b.touched = true;
          redraw();
        });
      }), 'Sent as "Authorization: Bearer" followed by the key, which is what Coolify expects.'));
    } else {
      parts.push(field('Message (optional)', builderMark(builderText(step.message, 'the action, the repository and how it ended', set('message')), step, 'message'), 'Leave empty and it says which action ran, in which repository, and whether it worked.'), builderInsert(b, step, 'message'));
    }
  } else if (step.type === 'uses') {
    const listId = `known-${step.id}`;
    parts.push(field('Action, as owner/name@version', h('input', { value: step.action || '', placeholder: 'actions/cache@v4', list: listId, spellcheck: 'false', oninput: event => set('action')(event.target.value.trim()) })));
    parts.push(h('datalist', { id: listId }, BUILDER_KNOWN.map(name => h('option', { value: name }))));
    parts.push(h('p', { class: 'muted' }, 'Its settings. Each action lists the ones it takes on its GitHub page.'));
    parts.push(h('div', { class: 'builder-pairs' }, (step.with || []).map((pair, at) => h('div', { class: 'builder-pair' },
      builderText(pair.key, 'setting', value => { pair.key = value; b.touched = true; }, { 'aria-label': 'Setting name' }),
      builderText(pair.value, 'value', value => { pair.value = value; b.touched = true; }, { 'aria-label': 'Setting value' }),
      h('button', { type: 'button', class: 'quiet', 'aria-label': 'Remove this setting', onclick: () => { step.with.splice(at, 1); b.touched = true; redraw(); } }, 'Remove')
    ))));
    parts.push(h('button', { type: 'button', onclick: () => { step.with = [...(step.with || []), { key: '', value: '' }]; b.touched = true; redraw(); } }, 'Add a setting'));
  } else {
    parts.push(h('p', { class: 'muted' }, step.was ? `This step was changed by hand in the file, so AEMU shows it as written instead of as ${BUILDER_NODES[step.was] || 'its original step'}. It goes into the action exactly as typed.` : 'One step written as plain YAML, for anything the other steps do not cover. AEMU puts it into the action exactly as typed.'));
    parts.push(builderArea(step.text, '- name: My step\n  run: echo hello', 6, set('text')));
  }
  if (step.type !== 'yaml') {
    parts.push(h('div', { class: 'pair builder-common' },
      field('Run this step', choice(BUILDER_WHEN, step.when || 'ok', set('when', true))),
      field('If it fails', choice(BUILDER_FAIL, step.onFail || 'stop', set('onFail')))
    ));
    if (step.when === 'branch') parts.push(field('Branch', builderKnownField(b, step, 'whenValue', b.branch || 'main')));
    if (step.when === 'input') {
      const ticks = (b.doc.on.inputs || []).filter(input => input.kind === 'tick' && input.name);
      parts.push(ticks.length
        ? field('Option', choice([['', 'Choose an option'], ...ticks.map(input => [input.name, input.about ? `${input.name}: ${input.about}` : input.name])], step.whenValue || '', set('whenValue')))
        : h('p', { class: 'note' }, 'Add a tick-box option under "When I start it by hand" first.'));
    }
    if (step.when === 'custom') parts.push(field('Condition', builderText(step.whenValue, "github.event_name == 'push'", set('whenValue')), 'A GitHub expression, without the ${{ }} around it.'));
    parts.push(field('Label (optional)', builderText(step.title, builderStepName({ ...step, title: '' }), set('title')), 'What the step is called in the run. Leave empty for the name shown.'));
  }
  return parts;
}

function builderNode(b, job, step, index) {
  const list = job.steps;
  const redraw = () => builderDraw(b);
  const node = h('li', { class: `node${step.collapsed ? ' closed' : ''}${step.off ? ' off' : ''}` });
  const others = b.doc.jobs.filter(other => other !== job);
  const head = h('div', { class: 'node-head', draggable: 'true', title: 'Drag to reorder' },
    h('span', { class: 'grip', 'aria-hidden': 'true' }, '\u22ee\u22ee'),
    h('span', { class: 'node-type' }, `${index + 1}. ${BUILDER_NODES[step.type] || step.type}`),
    h('span', { class: 'node-sum muted' }, builderSummary(step)),
    step.was ? h('span', { class: 'badge warn' }, 'Changed by hand') : null,
    step.off ? h('span', { class: 'badge off' }, 'Off') : null,
    h('label', { class: 'node-on', title: step.off ? 'Switched off: the action skips this step. Tick to switch it on.' : 'Switched on. Untick to have the action skip this step without removing it.' },
      h('input', { type: 'checkbox', checked: !step.off, 'aria-label': 'This step is switched on', onclick: event => event.stopPropagation(), onchange: event => { step.off = !event.target.checked; b.touched = true; redraw(); } })),
    h('button', { class: 'more', 'aria-label': 'Step options', onclick: click => popMenu(click, [
      ['Duplicate', () => { list.splice(index + 1, 0, { ...JSON.parse(JSON.stringify(step)), id: newId(), ...(step.type === 'upload' ? { name: builderFreeName(b) } : {}) }); b.touched = true; redraw(); }],
      ['Move up', () => { list.splice(index - 1, 0, list.splice(index, 1)[0]); b.touched = true; redraw(); }, index === 0],
      ['Move down', () => { list.splice(index + 1, 0, list.splice(index, 1)[0]); b.touched = true; redraw(); }, index === list.length - 1],
      ...others.map(other => [`Move to ${other.name || 'the other job'}`, () => { list.splice(index, 1); other.steps.push(step); b.touched = true; redraw(); }]),
      null,
      ['Delete', async () => {
        if (!(await ask(`Delete the step "${BUILDER_NODES[step.type] || step.type}"?`, 'Delete'))) return;
        list.splice(index, 1);
        b.touched = true;
        redraw();
      }]
    ]) }, '...'),
    h('button', { class: `fold${step.collapsed ? ' closed' : ''}`, title: step.collapsed ? 'Show this step\'s settings again.' : 'Minimise this step to its top line.', 'aria-label': step.collapsed ? 'Expand' : 'Minimise', 'aria-expanded': String(!step.collapsed), onclick: () => { step.collapsed = !step.collapsed; redraw(); } }, step.collapsed ? '\u25bc' : '\u25b2')
  );
  head.addEventListener('dragstart', drag => { b.dragging = index; b.dragJob = job; drag.dataTransfer.effectAllowed = 'move'; drag.dataTransfer.setData('text/plain', String(index)); });
  node.addEventListener('dragover', over => { if (b.dragging === undefined || b.dragJob !== job) return; over.preventDefault(); node.classList.add('target'); });
  node.addEventListener('dragleave', () => node.classList.remove('target'));
  node.addEventListener('drop', dropped => {
    if (b.dragJob !== job) return;
    dropped.preventDefault();
    node.classList.remove('target');
    const from = b.dragging;
    b.dragging = undefined;
    if (from === undefined || from === index) return;
    list.splice(index, 0, list.splice(from, 1)[0]);
    b.touched = true;
    redraw();
  });
  head.addEventListener('dragend', () => { b.dragging = undefined; });
  node.append(head);
  if (!step.collapsed) node.append(h('div', { class: 'node-body' }, builderBody(b, step)));
  return node;
}

function builderPathNote(b, step) {
  const job = b.doc.jobs.find(each => each.steps.includes(step));
  const builds = job ? builderBuilds(job, step) : [];
  const lost = step.buildLost ? 'The build chosen before is no longer above this step, so AEMU went back to the nearest one. ' : '';
  if (step.buildFrom === 'own') return 'Paths start from the top of the repository.';
  if (!builds.length) return `${lost}AEMU cannot tell where the steps before this one put their files. Type the folder or files here, starting from the top of the repository.`;
  const chosen = step.buildFrom === 'all' ? builds : step.buildFrom === 'near' ? builds.slice(-1) : builds.filter(each => each.id === step.buildFrom);
  return lost + (chosen.every(each => each.sure)
    ? 'This is where that step puts what it builds. It changes if you change that step.'
    : 'This is the usual place, but projects differ, so check it.');
}

function builderPathBox(b, step, key, placeholder) {
  builderFillPaths(b.doc);
  const job = b.doc.jobs.find(each => each.steps.includes(step));
  const builds = job ? builderBuilds(job, step) : [];
  const many = ['upload', 'release', 'releasefiles'].includes(step.type);
  const typed = value => {
    step[key] = value;
    step.buildFrom = 'own';
    step.buildLost = false;
    b.touched = true;
  };
  const area = many ? builderArea(step[key], placeholder, 3, typed) : builderText(step[key], placeholder, typed);
  area.dataset.pathStep = step.id;
  area.dataset.pathKey = key;
  const near = builds[builds.length - 1];
  const pick = builds.length ? choice([
    ['near', `The build above: ${near.name}`],
    ...builds.map(each => [each.id, each.name]),
    ...(many && builds.length > 1 ? [['all', `All ${builds.length} builds above`]] : step.buildFrom === 'all' ? [['all', 'Every build above']] : []),
    ['own', 'I will type the path']
  ], step.buildFrom, value => {
    step.buildFrom = value;
    step.buildLost = false;
    b.touched = true;
    builderDraw(b);
  }, { 'data-build-step': step.id }) : null;
  return [area, h('p', { class: 'muted', 'data-path-note': step.id }, builderPathNote(b, step)), pick ? field('Which build', pick) : null];
}

function builderSyncPaths(b) {
  builderFillPaths(b.doc);
  const steps = builderAllSteps(b.doc);
  for (const area of b.panel.querySelectorAll('[data-path-step]')) {
    const step = steps.find(each => each.id === area.dataset.pathStep);
    if (!step) continue;
    if (area !== document.activeElement && area.value !== step[area.dataset.pathKey]) area.value = step[area.dataset.pathKey] || '';
    const pick = b.panel.querySelector(`[data-build-step="${step.id}"]`);
    if (pick && pick.value !== step.buildFrom) pick.value = step.buildFrom;
    const note = b.panel.querySelector(`[data-path-note="${step.id}"]`);
    if (note) note.textContent = builderPathNote(b, step);
  }
}

function builderTags(b, job) {
  const ready = builderBefore(b.doc, job);
  const found = [];
  for (const other of b.doc.jobs) {
    if (other !== job && !ready.has(other.id)) continue;
    for (const step of other.steps) {
      if (step.off || !['tag', 'release'].includes(step.type)) continue;
      found.push([step.tag || 'v${{ github.run_number }}', `The tag from ${BUILDER_NODES[step.type]}${step.tag ? ` (${step.tag})` : ' (a new one each run)'}`, step.type]);
    }
  }
  return found;
}

function builderKnown(b, step, key) {
  const doc = b.doc;
  const job = doc.jobs.find(each => each.steps.includes(step));
  if (!job) return [];
  const info = b.info || {};
  const branches = (info.branches || []).map(name => [name, name]);
  const root = b.files || [];
  const lists = (job.matrix || []).filter(part => part.name && part.values && part.name !== 'os');
  const once = list => list.filter(([value], at) => list.findIndex(each => each[0] === value) === at);
  if (step.type === 'setup' && key === 'version') return lists.length ? [['', `The usual one (${(BUILDER_LANGS[step.lang] || BUILDER_LANGS.node).version})`], ...lists.map(part => [`\${{ matrix.${part.name} }}`, `Each version in the list "${part.name}"`])] : [];
  if (step.type === 'download' && key === 'name') {
    const saves = builderSaves(doc, job);
    return saves.length ? [['', 'Every build saved so far'], ...once(saves.map(each => [each.name, `${each.name}, from ${each.job.name || 'another job'}`]))] : [];
  }
  if (step.type === 'release' && key === 'tag') {
    const tags = builderTags(b, job).filter(([, , type]) => type === 'tag').map(([value, name]) => [value, name]);
    const started = doc.on.tags ? [['${{ github.ref_name }}', 'The tag that started the action']] : [];
    return tags.length || started.length ? once([['', 'A new tag on every run, such as v42'], ...started, ...tags]) : [];
  }
  if (step.type === 'releasefiles' && key === 'tag') {
    const list = [];
    if (doc.on.release) list.push(['${{ github.event.release.tag_name }}', 'The release that started the action']);
    if (doc.on.tags) list.push(['${{ github.ref_name }}', 'The tag that started the action']);
    return once([...list, ...builderTags(b, job).filter(([, , type]) => type === 'release').map(([value, name]) => [value, name])]);
  }
  if (step.type === 'dispatch' && key === 'file') return (info.workflows || []).filter(each => each.file !== doc.file).map(each => [each.file, `${each.name} (${each.file})`]);
  if (step.type === 'dispatch' && key === 'branch') return branches.length ? [['', 'The branch this run is on'], ...branches] : [];
  if (key === 'whenValue' && step.when === 'branch') return branches;
  if (step.type === 'docker' && key === 'file') return root.filter(file => !file.folder && /dockerfile/i.test(file.name)).map(file => [file.name, file.name]);
  if (step.type === 'xcodebuild' && key === 'file') return root.filter(file => /\.xc(workspace|odeproj)$/.test(file.name)).sort((a, z) => z.name.length - a.name.length).map(file => [file.name, file.name]);
  if (step.type === 'run' && key === 'file') return root.filter(file => !file.folder && /\.(sh|ps1|py)$/i.test(file.name)).map(file => [file.name, file.name]);
  if (step.type === 'aemutask' && key === 'task') return (b.tasks || []).map(task => [task.id, `${task.name}, on ${task.runner}`]);
  return [];
}

function builderKnownBox(options, value, placeholder, typed, onchange, ontype) {
  if (!options.length) return builderText(value, placeholder, onchange);
  const blank = options.some(([each]) => each === '');
  const own = typed || (value && !options.some(([each]) => each === value));
  return h('span', { class: 'builder-known' },
    choice([...(blank || value || own ? [] : [['', 'Choose one']]), ...options, ['@own', 'I will type it']], own ? '@own' : value || '', next => {
      ontype(next === '@own');
      if (next !== '@own') onchange(next);
    }),
    own ? builderText(value, placeholder, onchange, { 'aria-label': 'Typed value' }) : null
  );
}

function builderKnownField(b, step, key, placeholder) {
  return builderKnownBox(builderKnown(b, step, key), step[key], placeholder, (step.typed || {})[key], value => {
    step[key] = value;
    b.touched = true;
    if (step.type === 'download' && key === 'name') builderWaitFor(b, step);
  }, own => {
    step.typed = { ...(step.typed || {}), [key]: own };
    b.touched = true;
    setTimeout(() => builderDraw(b), 0);
  });
}

function builderWaitFor(b, step) {
  const job = b.doc.jobs.find(each => each.steps.includes(step));
  if (!job) return;
  const ready = builderBefore(b.doc, job);
  for (const save of builderSaves(b.doc, job)) {
    if ((step.name ? save.name === step.name : true) && !ready.has(save.job.id)) job.needs = [...new Set([...(job.needs || []), save.job.id])];
  }
}

function builderPreset(b, job, step) {
  const first = key => {
    const found = builderKnown(b, step, key).find(([value]) => value);
    if (found && !step[key]) step[key] = found[0];
  };
  if (step.type === 'download') {
    const saves = builderSaves(b.doc, job);
    if (saves.length) step.name = saves[saves.length - 1].name;
    builderWaitFor(b, step);
  }
  if (step.type === 'upload') {
    for (const part of job.matrix || []) if (part.name && builderList(part.values).length > 1) step.name += `-\${{ matrix.${part.name} }}`;
  }
  if (step.type === 'releasefiles') first('tag');
  if (step.type === 'xcodebuild') first('file');
  if (step.type === 'docker' && b.repo) {
    const signed = job.steps.filter(each => each.type === 'registry' && !each.off).pop();
    if (signed && (!signed.where || signed.where === 'ghcr')) {
      step.tags = `ghcr.io/${b.repo.toLowerCase()}:latest`;
      step.push = true;
    }
  }
}

function builderInsert(b, step, key) {
  const items = [];
  const job = b.doc.jobs.find(each => each.steps.includes(step));
  if (!job) return null;
  const put = value => () => {
    const box = b.panel.querySelector(`[data-insert="${step.id}-${key}"]`);
    if (!box) return;
    const from = box.selectionStart === null || box.dataset.used !== 'yes' ? box.value.length : box.selectionStart;
    const to = box.dataset.used !== 'yes' ? box.value.length : box.selectionEnd;
    box.setRangeText(value, from, to, 'end');
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.focus();
  };
  for (const input of b.doc.on.manual ? b.doc.on.inputs || [] : []) if (input.name) items.push([`Option: ${input.name}`, put(`\${{ inputs.${input.name} }}`)]);
  for (const part of job.matrix || []) if (part.name) items.push([`List: ${part.name}`, put(`\${{ matrix.${part.name} }}`)]);
  for (const item of b.doc.env || []) if (item.name) items.push([`Setting: ${item.name}`, put(`\${{ env.${item.name} }}`)]);
  if (items.length) items.push(null);
  items.push(
    ['Repository', put('${{ github.repository }}')],
    ['Branch or tag', put('${{ github.ref_name }}')],
    ['Commit', put('${{ github.sha }}')],
    ['Run number', put('${{ github.run_number }}')],
    ['Link to this run', put('${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}')],
    ['How it went so far', put('${{ job.status }}')]
  );
  return h('div', { class: 'builder-insert' }, h('button', { type: 'button', class: 'quiet', onmousedown: event => {
    const box = b.panel.querySelector(`[data-insert="${step.id}-${key}"]`);
    if (box) box.dataset.used = box === document.activeElement ? 'yes' : 'no';
    event.preventDefault();
  }, onclick: click => popMenu(click, items) }, 'Insert a value'));
}

function builderMark(control, step, key) {
  control.dataset.insert = `${step.id}-${key}`;
  return control;
}

const BUILDER_INSERTS = { email: ['subject', 'body'], comment: ['text'], summary: ['text'], ssh: ['script'], emulator: ['script'] };

function builderCopyName(b, copy, step) {
  const taken = [...builderAllSteps(b.doc), ...copy.steps.filter(each => each !== step)].filter(each => each.type === 'upload').map(each => each.name);
  for (let n = 2; ; n++) if (!taken.includes(`${step.name}-${n}`)) return `${step.name}-${n}`;
}

function builderFreeName(b) {
  const taken = builderAllSteps(b.doc).filter(step => step.type === 'upload').map(step => step.name);
  let name = 'build';
  for (let n = 2; taken.includes(name); n++) name = `build-${n}`;
  return name;
}

function builderPick(b, job) {
  const box = h('div', { class: 'modal builder-picker' });
  const find = h('input', { type: 'search', placeholder: 'Find a step, such as docker or slack', 'aria-label': 'Find a step', autocomplete: 'off', spellcheck: 'false' });
  const list = h('div', { class: 'builder-picks' });
  const close = () => box.remove();
  const draw = () => {
    const want = find.value.trim().toLowerCase();
    const shown = Object.entries(BUILDER_NODES).filter(([type, name]) => {
      const about = (BUILDER_MORE[type] ? BUILDER_MORE[type].about : BUILDER_ABOUT[type]) || '';
      return !want || `${name} ${about} ${type}`.toLowerCase().includes(want);
    });
    fill(list, shown.length ? BUILDER_GROUPS.map(group => {
      const mine = shown.filter(([type]) => BUILDER_GROUP_OF[type] === group);
      if (!mine.length) return null;
      return h('section', null, h('h3', null, group), h('div', { class: 'builder-pick-grid' }, mine.map(([type, name]) => h('button', { type: 'button', class: 'builder-pick', onclick: () => {
        const step = builderNewStep(type, b);
        job.steps.push(step);
        builderPreset(b, job, step);
        b.touched = true;
        close();
        builderDraw(b);
      } }, h('strong', null, name), h('span', { class: 'muted' }, (BUILDER_MORE[type] ? BUILDER_MORE[type].about : BUILDER_ABOUT[type]) || '')))));
    }) : h('p', { class: 'muted' }, 'No step matches. "Use an action from GitHub" and "Custom step" cover anything else.'));
  };
  find.addEventListener('input', draw);
  box.append(h('div', { class: 'panel builder-pick-panel', role: 'dialog', 'aria-label': 'Add a step' },
    h('div', { class: 'spread' }, h('h2', null, 'Add a step'), h('button', { onclick: close }, 'Close')),
    find,
    list
  ));
  box.addEventListener('click', event => { if (event.target === box) close(); });
  box.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } });
  b.root.append(box);
  draw();
  find.focus();
}

function builderJob(b, job, index) {
  const doc = b.doc;
  const redraw = () => builderDraw(b);
  const many = doc.jobs.length > 1;
  const others = doc.jobs.filter(other => other !== job);
  const hasOs = (job.matrix || []).some(part => part.name === 'os');
  const machines = [...BUILDER_MACHINES, ...(hasOs ? [['@matrix', 'Each machine in the list named os']] : []), ...(job.machine === '@raw' ? [['@raw', `As written: ${job.machineRaw}`]] : [])];
  if (!machines.some(([value]) => value === job.machine)) machines.push([job.machine, job.machine]);
  const body = [
    h('div', { class: 'pair' },
      field('Machine', choice(machines, job.machine, value => { job.machine = value; b.touched = true; redraw(); })),
      field('Stop it if it runs longer than (minutes)', h('input', { type: 'number', min: '1', max: '360', value: job.minutes, oninput: event => { job.minutes = event.target.value; b.touched = true; } }))
    ),
    job.machine === '@self' ? field('Its labels (optional)', builderText(job.labels, 'linux, x64', value => { job.labels = value; b.touched = true; }), 'Separate several with commas. The job goes to a runner of yours that has all of them.') : null,
    b.info && b.info.private && /^macos|^windows/.test(job.machine) ? h('p', { class: 'muted' }, `This repository is private, so ${/^macos/.test(job.machine) ? 'a Mac uses your minutes ten times as fast as Linux' : 'Windows uses your minutes twice as fast as Linux'}.`) : null,
    many && others.length ? h('div', { class: 'builder-needs' }, h('span', { class: 'muted' }, 'Wait for these jobs to finish first:'), others.map(other => builderTick(other.name || 'Unnamed job', (job.needs || []).includes(other.id), value => {
      job.needs = value ? [...new Set([...(job.needs || []), other.id])] : (job.needs || []).filter(id => id !== other.id);
      b.touched = true;
    }))) : null,
    h('details', { class: 'builder-more', open: !!((job.matrix || []).length || job.environment || job.extra) },
      h('summary', null, 'Several versions at once, and approval'),
      h('p', { class: 'muted' }, 'To run the job once for each value in a list, add the list here and use it in a step as ${{ matrix.name }}. A list named os can be used as the machine.'),
      (job.matrix || []).map((part, at) => h('div', { class: 'builder-pair' },
        builderText(part.name, 'name, such as node', value => { part.name = value.trim(); b.touched = true; }, { 'aria-label': 'List name', onchange: redraw }),
        builderText(part.values, 'values, separated by commas, such as 20, 22', value => { part.values = value; b.touched = true; }, { 'aria-label': 'Values' }),
        h('button', { type: 'button', class: 'quiet', onclick: () => { job.matrix.splice(at, 1); if (job.machine === '@matrix') job.machine = 'ubuntu-latest'; b.touched = true; redraw(); } }, 'Remove')
      )),
      h('div', { class: 'row' },
        h('button', { type: 'button', onclick: () => { job.matrix = [...(job.matrix || []), { name: '', values: '' }]; b.touched = true; redraw(); } }, 'Add a list'),
        h('button', { type: 'button', class: 'quiet', disabled: hasOs, onclick: () => { job.matrix = [...(job.matrix || []), { name: 'os', values: 'ubuntu-latest, windows-latest, macos-latest' }]; job.machine = '@matrix'; b.touched = true; redraw(); } }, 'Run on several machines')
      ),
      (job.matrix || []).length ? builderTick('If one of them fails, stop the others', job.failFast, value => { job.failFast = value; b.touched = true; }) : null,
      field('Wait for approval in this environment (optional)', builderKnownBox((b.environments || []).length ? [['', 'No approval needed'], ...b.environments.map(name => [name, name])] : [], job.environment, 'production', job.environmentTyped, value => { job.environment = value; b.touched = true; }, own => { job.environmentTyped = own; setTimeout(() => builderDraw(b), 0); }), 'The job waits until someone approves it, if that environment has required reviewers. Set those up in the repository\'s Settings, Environments.'),
      String(job.extra || '').trim() ? field('Other settings from the file, kept as written', builderArea(job.extra, '', 4, value => { job.extra = value; b.touched = true; })) : null
    ),
    h('h3', null, 'Steps'),
    job.steps.length ? null : h('p', { class: 'muted' }, 'No steps yet. Click + to add the first one. They run in order, top to bottom.'),
    h('ul', { class: 'nodes' }, job.steps.map((step, at) => builderNode(b, job, step, at))),
    h('div', { class: 'add-node' }, h('button', { class: 'plus', 'aria-label': 'Add a step', title: 'Add a step', onclick: () => builderPick(b, job) }, '+'))
  ];
  if (!many) return h('div', { class: 'builder-job single' }, h('fieldset', { class: 'when' }, h('legend', null, 'Where it runs'), body.slice(0, 5)), body.slice(5));
  return h('section', { class: `builder-job${job.collapsed ? ' closed' : ''}` },
    h('div', { class: 'builder-job-head' },
      h('span', { class: 'node-type' }, `Job ${index + 1}`),
      builderText(job.name, 'Name, such as Build or Deploy', value => { job.name = value; b.touched = true; }, { 'aria-label': 'Job name' }),
      h('button', { type: 'button', class: 'more', 'aria-label': 'Job options', onclick: click => popMenu(click, [
        ['Move up', () => { doc.jobs.splice(index - 1, 0, doc.jobs.splice(index, 1)[0]); b.touched = true; redraw(); }, index === 0],
        ['Move down', () => { doc.jobs.splice(index + 1, 0, doc.jobs.splice(index, 1)[0]); b.touched = true; redraw(); }, index === doc.jobs.length - 1],
        ['Duplicate', () => { const copy = JSON.parse(JSON.stringify(job)); copy.id = newId(); copy.key = ''; copy.name = `${job.name || 'Job'} copy`; const ids = new Map(); copy.steps.forEach(step => { const old = step.id; step.id = newId(); ids.set(old, step.id); }); copy.steps.forEach(step => { if (ids.has(step.buildFrom)) step.buildFrom = ids.get(step.buildFrom); if (step.type === 'upload') { step.name = builderCopyName(b, copy, step); } }); doc.jobs.splice(index + 1, 0, copy); b.touched = true; redraw(); }],
        null,
        ['Delete', async () => {
          if (!(await ask(`Delete the job "${job.name || `Job ${index + 1}`}" and its ${job.steps.length} step${job.steps.length === 1 ? '' : 's'}?`, 'Delete'))) return;
          doc.jobs.splice(index, 1);
          for (const other of doc.jobs) other.needs = (other.needs || []).filter(id => id !== job.id);
          b.touched = true;
          redraw();
        }]
      ]) }, '...'),
      h('button', { class: `fold${job.collapsed ? ' closed' : ''}`, 'aria-label': job.collapsed ? 'Expand' : 'Minimise', 'aria-expanded': String(!job.collapsed), onclick: () => { job.collapsed = !job.collapsed; redraw(); } }, job.collapsed ? '\u25bc' : '\u25b2')
    ),
    job.collapsed ? null : h('div', { class: 'builder-job-body' }, body)
  );
}

function builderStarts(b) {
  const on = b.doc.on;
  const redraw = () => builderDraw(b);
  const flip = key => value => { on[key] = value; b.touched = true; redraw(); };
  const note = key => value => { on[key] = value; b.touched = true; };
  const rows = [];
  rows.push(builderTick('When I start it by hand, from AEMU or GitHub', on.manual, flip('manual')));
  if (on.manual) {
    rows.push(h('div', { class: 'builder-sub' },
      (on.inputs || []).length ? h('p', { class: 'muted' }, 'Options you fill in when you start it. A step reads one as ${{ inputs.name }}.') : null,
      (on.inputs || []).map((input, at) => h('div', { class: 'builder-input' },
        builderText(input.name, 'name', value => { input.name = value.trim(); b.touched = true; }, { 'aria-label': 'Option name' }),
        builderText(input.about, 'what it is for', value => { input.about = value; b.touched = true; }, { 'aria-label': 'What the option is for' }),
        choice([['text', 'Text'], ['tick', 'Tick box'], ['choice', 'Choice']], input.kind || 'text', value => { input.kind = value; input.value = value === 'tick' ? false : ''; b.touched = true; redraw(); }, { 'aria-label': 'Kind of option' }),
        input.kind === 'tick'
          ? builderTick('Ticked to begin with', input.value === true, value => { input.value = value; b.touched = true; })
          : input.kind === 'choice'
            ? builderText(input.options, 'choices, separated by commas', value => { input.options = value; b.touched = true; }, { 'aria-label': 'Choices' })
            : builderText(input.value, 'starting value', value => { input.value = value; b.touched = true; }, { 'aria-label': 'Starting value' }),
        h('button', { type: 'button', class: 'quiet', onclick: () => { on.inputs.splice(at, 1); b.touched = true; redraw(); } }, 'Remove')
      )),
      h('button', { type: 'button', onclick: () => { on.inputs = [...(on.inputs || []), { name: '', about: '', kind: 'text', value: '' }]; b.touched = true; redraw(); } }, 'Add an option')
    ));
  }
  rows.push(builderTick('When someone pushes commits', on.push, flip('push')));
  if (on.push) {
    rows.push(h('div', { class: 'builder-sub pair' },
      field('Only on these branches (optional)', builderText(on.pushBranches, `every branch; for one, type ${b.branch || 'main'}`, note('pushBranches')), 'Separate several with commas. Leave empty for every branch.'),
      field('Only when these change (optional)', builderText(on.pushPaths, 'everything; for a folder, type src/**', note('pushPaths')), 'Separate several with commas.')
    ));
  }
  rows.push(builderTick('When a tag is pushed', on.tags, flip('tags')));
  if (on.tags) rows.push(h('div', { class: 'builder-sub' }, field('Only tags like (optional)', builderText(on.tagNames, 'every tag; for versions, type v*', note('tagNames')))));
  rows.push(builderTick('When a pull request is opened or updated', on.pr, flip('pr')));
  rows.push(builderTick('On a timer', on.timer, flip('timer')));
  if (on.timer) {
    rows.push(h('div', { class: 'builder-sub' },
      h('div', { class: 'pair' },
        field('How often', choice([['daily', 'Every day'], ['weekly', 'Every week'], ['cron', 'My own cron line']], on.timerKind || 'daily', value => { on.timerKind = value; b.touched = true; redraw(); })),
        on.timerKind === 'cron'
          ? field('Cron line, in UTC', builderText(on.cron, '0 6 * * 1', note('cron')))
          : field('At this time on this PC\'s clock', h('input', { type: 'time', value: on.timerTime || '02:00', oninput: event => { on.timerTime = event.target.value; b.touched = true; } }))
      ),
      on.timerKind === 'weekly' ? field('On', choice(BUILDER_DAYS, on.timerDay || 0, value => { on.timerDay = Number(value); b.touched = true; })) : null,
      on.timerKind === 'cron' ? null : h('p', { class: 'muted' }, 'GitHub keeps time in UTC, so AEMU converts from this PC\'s clock. It shifts by an hour when the clocks change, and GitHub can start a timed run several minutes late.')
    ));
  }
  rows.push(builderTick('When a release is published', on.release, flip('release')));
  rows.push(builderTick('When another action finishes', on.after, flip('after')));
  if (on.after) {
    const names = b.info ? (b.info.workflows || []).map(workflow => workflow.name).filter(name => name !== b.doc.name) : [];
    rows.push(h('div', { class: 'builder-sub pair' },
      field('Which action', h('input', { value: on.afterNames || '', placeholder: 'its name, such as Build', list: `after-${b.doc.id}`, oninput: event => note('afterNames')(event.target.value) }), 'The action\'s name, not its file. Separate several with commas.'),
      field('And it', choice([['any', 'Finished, whatever the result'], ['success', 'Succeeded'], ['failure', 'Failed']], on.afterResult || 'any', note('afterResult')))
    ), h('datalist', { id: `after-${b.doc.id}` }, names.map(name => h('option', { value: name }))));
  }
  rows.push(builderTick('When another action calls it', on.called, flip('called'), 'Makes this a reusable action that others can run as one of their jobs.'));
  if (String(on.extra || '').trim()) rows.push(field('Other ways to start, kept as written', builderArea(on.extra, '', 3, note('extra'))));
  return h('fieldset', { class: 'when' }, h('legend', null, 'When it runs'), rows);
}

function builderSettings(b) {
  const doc = b.doc;
  const redraw = () => builderDraw(b);
  const from = item => item.from === 'variable' ? b.variables || [] : b.secrets || [];
  return h('fieldset', { class: 'when' },
    h('legend', null, 'Secrets and settings every step can use'),
    (doc.env || []).length ? null : h('p', { class: 'muted' }, 'Nothing yet. Add one to hand a secret, a variable or a fixed value to every step, as an environment variable.'),
    (doc.env || []).map((item, at) => h('div', { class: 'builder-input' },
      builderText(item.name, 'NAME_IN_THE_STEPS', value => { item.name = value.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_'); b.touched = true; }, { 'aria-label': 'Name the steps see' }),
      choice([['secret', 'From a secret'], ['variable', 'From a variable'], ['text', 'A fixed value']], item.from, value => { item.from = value; item.value = ''; b.touched = true; redraw(); }, { 'aria-label': 'Where the value comes from' }),
      item.from === 'text'
        ? builderText(item.value, 'value', value => { item.value = value; b.touched = true; }, { 'aria-label': 'Value' })
        : item.from === 'secret'
          ? builderSecretPick(b, item.value, value => { item.value = value; if (!item.name) item.name = value; b.touched = true; })
          : choice([['', from(item).length ? 'Choose a variable' : 'No variables in this repository yet'], ...from(item).map(name => [name, name])], item.value, value => { item.value = value; if (!item.name) item.name = value; b.touched = true; redraw(); }, { 'aria-label': 'Which variable' }),
      h('button', { type: 'button', class: 'quiet', onclick: () => { doc.env.splice(at, 1); b.touched = true; redraw(); } }, 'Remove')
    )),
    h('button', { type: 'button', onclick: () => { const value = (b.secrets || [])[0] || ''; doc.env = [...(doc.env || []), { name: value, from: 'secret', value }]; b.touched = true; redraw(); } }, 'Add one'),
    String(doc.extraTop || '').trim() ? field('Other settings from the file, kept as written', builderArea(doc.extraTop, '', 4, value => { doc.extraTop = value; b.touched = true; })) : null,
    String(doc.rawPermissions || '').trim() ? field('Permissions from the file, kept as written', builderArea(doc.rawPermissions, '', 3, value => { doc.rawPermissions = value; b.touched = true; }), 'Clear this box to let AEMU work out the permissions from the steps.') : null
  );
}

function builderOwners() {
  const me = app.state && app.state.user ? app.state.user.login : '';
  return [...new Set((app.repos || []).map(repo => repo.owner))].sort((a, z) => a.localeCompare(z)).map(name => [name, name === me ? 'Personal Account (No Organization)' : name]);
}

function builderPlace(b) {
  const me = app.state && app.state.user ? app.state.user.login : '';
  const owner = b.owner || (b.repo ? b.repo.split('/')[0] : me);
  const repos = (app.repos || []).filter(repo => repo.owner === owner).sort((a, z) => a.name.localeCompare(z.name));
  const branches = b.info ? b.info.branches : [];
  const locked = !!b.editing;
  return h('div', { class: 'builder-place' },
    field('Organization', choice(builderOwners(), owner, value => { b.owner = value; b.repo = ''; b.info = null; b.files = []; builderDraw(b); }, { disabled: locked })),
    field('Repository', choice([['', repos.length ? 'Choose a repository' : 'No repositories here'], ...repos.map(repo => [repo.full, repo.name])], b.repo, value => { b.repo = value; b.branch = ''; builderLoad(b); }, { disabled: locked })),
    field('Branch', choice(branches.length ? branches.map(name => [name, name]) : [['', b.repo ? 'Loading' : 'Pick a repository']], b.branch, value => { b.branch = value; builderLoad(b, true); }, { disabled: locked }))
  );
}

function builderCopies(b) {
  const doc = b.doc;
  const others = (doc.copies || []).filter(copy => copy.repo !== b.repo);
  return h('fieldset', { class: 'when' },
    h('legend', null, 'Other repositories that get the same action'),
    others.length ? null : h('p', { class: 'muted' }, 'None. Add repositories here to put the same action in each of them when you save. AEMU remembers them, so editing the action later updates every copy.'),
    others.length ? h('ul', { class: 'builder-copies' }, others.map(copy => h('li', null,
      h('span', null, copy.repo), h('span', { class: 'muted' }, ` on ${copy.branch || 'its default branch'}`),
      h('button', { type: 'button', class: 'quiet', onclick: () => { doc.copies = doc.copies.filter(each => each !== copy); b.touched = true; builderDraw(b); } }, 'Remove')
    ))) : null,
    h('button', { type: 'button', onclick: () => builderCopyBox(b) }, '+ Copy to other repositories')
  );
}

function builderCopyBox(b) {
  const doc = b.doc;
  const box = h('div', { class: 'modal builder-picker' });
  const state = { owner: b.owner || (b.repo ? b.repo.split('/')[0] : ''), repo: '', branch: '', branches: [], busy: false };
  const panel = h('div', { class: 'panel builder-copy-panel', role: 'dialog', 'aria-label': 'Copy to other repositories' });
  const close = () => { box.remove(); builderDraw(b); };
  const draw = () => {
    const repos = (app.repos || []).filter(repo => repo.owner === state.owner && repo.full !== b.repo && !(doc.copies || []).some(copy => copy.repo === repo.full)).sort((a, z) => a.name.localeCompare(z.name));
    const others = (doc.copies || []).filter(copy => copy.repo !== b.repo);
    fill(panel,
      h('div', { class: 'spread' }, h('h2', null, 'Copy to other repositories'), h('button', { onclick: close }, 'Close')),
      h('p', { class: 'muted' }, `Pick a repository and press Add. The action is written to each of them when you save, along with ${b.repo || 'the one at the top'}.`),
      h('div', { class: 'builder-place' },
        field('Organization', choice(builderOwners(), state.owner, value => { state.owner = value; state.repo = ''; state.branch = ''; state.branches = []; draw(); })),
        field('Repository', choice([['', repos.length ? 'Choose a repository' : 'No more repositories here'], ...repos.map(repo => [repo.full, repo.name])], state.repo, async value => {
          state.repo = value;
          state.branch = '';
          state.branches = [];
          draw();
          if (!value) return;
          const info = await api('repo', { repo: value }).catch(() => null);
          if (state.repo !== value) return;
          state.branches = info ? info.branches : [];
          state.branch = info ? info.defaultBranch : '';
          state.canPush = info ? info.canPush : true;
          draw();
        })),
        field('Branch', choice(state.branches.length ? state.branches.map(name => [name, name]) : [['', state.repo ? 'Loading' : 'Pick a repository']], state.branch, value => { state.branch = value; }))
      ),
      state.repo && state.canPush === false ? h('p', { class: 'error' }, 'You do not have permission to add files to that repository.') : null,
      h('div', { class: 'row end' }, h('button', { class: 'primary', disabled: !state.repo || !state.branch || state.canPush === false, onclick: () => {
        doc.copies = [...(doc.copies || []), { repo: state.repo, branch: state.branch }];
        b.touched = true;
        state.added = state.repo;
        state.repo = '';
        state.branch = '';
        state.branches = [];
        draw();
      } }, 'Add')),
      state.added ? h('p', { class: 'note', role: 'status' }, `Added ${state.added}. Pick another, or press Close.`) : null,
      others.length ? h('ul', { class: 'builder-copies' }, others.map(copy => h('li', null,
        h('span', null, copy.repo), h('span', { class: 'muted' }, ` on ${copy.branch}`),
        h('button', { type: 'button', class: 'quiet', onclick: () => { doc.copies = doc.copies.filter(each => each !== copy); b.touched = true; draw(); } }, 'Remove')
      ))) : h('p', { class: 'muted' }, 'Nothing added yet.')
    );
  };
  box.append(panel);
  box.addEventListener('click', event => { if (event.target === box) close(); });
  box.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } });
  b.root.append(box);
  draw();
}

function builderFile(b) {
  const doc = b.doc;
  if (!b.fileTouched && !b.editing) doc.file = `${builderSlug(doc.name)}.yml`;
  return doc.file;
}

function builderRender(b) {
  const doc = b.doc;
  const redraw = () => builderDraw(b);
  const fileBox = builderText(builderFile(b), 'build.yml', value => { doc.file = value.trim(); b.fileTouched = true; b.touched = true; }, { 'aria-label': 'File name', disabled: !!b.editing });
  const taken = !b.editing && b.info && (b.info.workflows || []).some(workflow => workflow.file === doc.file);
  const problem = builderCheck(doc);
  let text = '';
  if (b.showFile) {
    try {
      text = builderCompile(JSON.parse(JSON.stringify(doc)));
    } catch (error) {
      text = error.message;
    }
  }
  const lang = b.found && b.found.lang ? BUILDER_LANGS[b.found.lang].name : '';
  const targets = 1 + (doc.copies || []).filter(copy => copy.repo !== b.repo).length;
  return [
    h('div', { class: 'spread' }, h('h2', null, b.editing ? `Edit ${b.editing}` : 'Create an action'), h('button', { onclick: () => builderClose(b) }, 'Close')),
    builderPlace(b),
    !b.repo ? h('p', { class: 'note' }, 'Choose the repository the action is for.')
      : b.loading ? h('p', { class: 'muted' }, `Looking at ${b.repo}`)
        : b.error ? h('p', { class: 'error' }, b.error)
          : b.editing ? null
            : h('p', { class: 'muted' }, b.touched ? `The steps you set up were kept for ${b.repo}.` : lang ? `AEMU looked at ${b.repo} and found a ${lang} project, so it set up the steps below for it. Change anything you like.` : `AEMU did not recognise the kind of project in ${b.repo}, so it started with the basics. Add the steps it needs.`),
    (b.notes || []).length ? h('div', { class: 'note' }, h('ul', null, b.notes.map(line => h('li', null, line)))) : null,
    b.info && !b.info.canPush ? h('p', { class: 'error' }, 'You do not have permission to add files to this repository.') : null,
    h('div', { class: 'pair' },
      field('Name', h('input', { value: doc.name, placeholder: 'Build and test', oninput: event => { doc.name = event.target.value; b.touched = true; if (!b.fileTouched && !b.editing) fileBox.value = builderFile(b); } })),
      field('File name', fileBox, b.editing ? 'The file being edited.' : 'Where it is saved, in .github/workflows.')
    ),
    taken ? h('p', { class: 'note' }, `${doc.file} is already an action in this repository. Adding this one replaces it.`) : null,
    builderStarts(b),
    doc.jobs.map((job, index) => builderJob(b, job, index)),
    h('div', { class: 'row' }, h('button', { type: 'button', title: 'Jobs run on their own machines, side by side unless one waits for another. Use them to build on several systems, or to build first and deploy after.', onclick: () => { if (doc.jobs.length === 1 && !doc.jobs[0].name) doc.jobs[0].name = 'Build'; doc.jobs.push(builderNewJob(doc)); b.touched = true; redraw(); } }, 'Add another job')),
    builderSettings(b),
    builderCopies(b),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'quiet', onclick: () => { b.showFile = !b.showFile; redraw(); } }, b.showFile ? 'Hide the action file' : 'Show the action file AEMU will write')),
    b.showFile ? h('pre', { class: 'builder-file', tabindex: '0', 'aria-label': 'The action file' }, problem ? `${problem}\n\n${text}` : text) : null,
    b.results ? h('div', { class: 'builder-results', role: 'status' }, h('h3', null, 'What happened'), h('ul', null, b.results.map(result => h('li', { class: result.ok ? 'good' : 'bad' }, h('strong', null, result.repo), `: ${result.text}`)))) : null,
    h('div', { class: 'row end' },
      h('button', { onclick: () => builderClose(b) }, b.results ? 'Close' : 'Cancel'),
      h('button', { class: 'primary', disabled: !b.repo || b.loading || (b.info && !b.info.canPush), onclick: click => guard(click.target, () => builderSave(b)) }, !b.repo ? 'Add to the repository' : targets > 1 ? `${b.editing ? 'Update' : 'Add to'} ${targets} repositories` : b.editing ? `Update in ${b.repo.split('/').pop()}` : `Add to ${b.repo.split('/').pop()}`)
    )
  ];
}

function builderDraw(b) {
  builderFillPaths(b.doc);
  const keep = b.panel.scrollTop;
  fill(b.panel, builderRender(b));
  b.panel.scrollTop = keep;
}

function builderClose(b) {
  const at = builders.indexOf(b);
  if (at >= 0) builders.splice(at, 1);
  if (b.isWindow) {
    const current = window.__TAURI__ && window.__TAURI__.window && window.__TAURI__.window.getCurrentWindow();
    if (current) return void current.close();
  }
  b.root.remove();
}

function builderAdopt(b, found) {
  const doc = b.doc;
  doc.name = found.name || b.editing.replace(/\.ya?ml$/i, '');
  doc.on = { ...doc.on, ...found.on };
  doc.rawPermissions = found.rawPermissions || '';
  doc.extraTop = found.extraTop || '';
  doc.env = [];
  const ids = new Map();
  doc.jobs = found.jobs.map(job => {
    const made = { ...builderNewJob({ jobs: [] }), ...job, id: newId() };
    ids.set(job.key, made.id);
    made.steps = job.steps.map(step => ({ ...builderNewStep(step.type, b), ...step, id: newId() }));
    return made;
  });
  for (const job of doc.jobs) job.needs = (job.needs || []).map(key => ids.get(key)).filter(Boolean);
  b.notes = found.notes || [];
}

async function builderOpenFile(b) {
  const got = await api('workflowText', { repo: b.repo, file: b.editing, ref: b.branch });
  const read = builderRead(got.content);
  b.notes = [];
  if (read) {
    b.doc = read.doc;
    b.doc.file = b.editing;
    if (read.edited.length) b.notes.push(`${read.edited.length === 1 ? 'One step was' : `${read.edited.length} steps were`} changed by hand in the file. ${read.edited.length === 1 ? 'It is' : 'They are'} shown as written, marked "Changed by hand", so nothing is lost.`);
    if (read.changed) b.notes.push('Something outside the steps was also changed by hand in the file, such as its name or when it runs. The builder shows what it last saved there; saving now replaces those hand changes.');
  } else {
    builderAdopt(b, await api('workflowImport', { content: got.content }));
    b.doc.file = b.editing;
  }
  for (const step of builderAllSteps(b.doc)) step.collapsed = true;
  b.touched = true;
  b.fileTouched = true;
}

async function builderLoad(b, branchOnly) {
  const repo = b.repo;
  b.error = '';
  if (!repo) {
    b.info = null;
    b.files = [];
    return builderDraw(b);
  }
  b.loading = true;
  builderDraw(b);
  try {
    if (!branchOnly || !b.info) {
      b.info = await api('repo', { repo });
      if (b.repo !== repo) return;
      if (!b.branch || !b.info.branches.includes(b.branch)) b.branch = b.info.defaultBranch;
      const vault = await api('vaultList', { repo }).catch(() => null);
      b.secrets = vault ? (vault.secrets || []).map(item => item.name) : [];
      b.vaultKnown = !!vault;
      b.variables = vault ? (vault.variables || []).map(item => item.name) : [];
      b.environments = vault ? (vault.environments || []).filter(Boolean) : [];
    }
    b.files = await api('repoFiles', { repo, ref: b.branch }).catch(() => []);
    if (b.repo !== repo) return;
    if (b.editing && !b.opened) {
      b.opened = true;
      await builderOpenFile(b);
    }
    if (!b.touched) builderSuggest(b);
    else b.found = builderFind(b.files);
  } catch (error) {
    b.error = error.message;
  } finally {
    if (b.repo === repo) b.loading = false;
  }
  builderDraw(b);
}

function builderSecretBox(b, missing) {
  return new Promise(resolve => {
    const box = h('div', { class: 'modal builder-picker' });
    const inputs = new Map();
    const done = answer => { box.remove(); resolve(answer); };
    const rows = [...missing.entries()].map(([name, repos]) => {
      const input = h('input', { type: 'password', autocomplete: 'new-password', spellcheck: 'false', placeholder: 'Leave empty to skip it for now', 'aria-label': `Value for ${name}` });
      inputs.set(name, input);
      return h('div', { class: 'builder-secret' },
        h('strong', null, name),
        h('span', { class: 'muted' }, `Missing in ${repos.join(', ')}`),
        input
      );
    });
    box.append(h('div', { class: 'panel builder-copy-panel', role: 'dialog', 'aria-label': 'Secrets the action needs' },
      h('h2', null, 'Secrets the action needs'),
      h('p', { class: 'muted' }, 'The action uses these secrets, and some repositories do not have them. Type a value and AEMU sets it on every repository listed beside it. GitHub never shows a secret again, so AEMU cannot copy the value from a repository that already has it.'),
      rows,
      h('div', { class: 'row end' },
        h('button', { onclick: () => done(null) }, 'Cancel'),
        h('button', { onclick: () => done(new Map()) }, 'Skip all and carry on'),
        h('button', { class: 'primary', onclick: () => done(new Map([...inputs.entries()].map(([name, input]) => [name, input.value]).filter(([, value]) => value))) }, 'Set them and carry on')
      )
    ));
    b.root.append(box);
    const first = box.querySelector('input');
    if (first) first.focus();
  });
}

async function builderSave(b) {
  const doc = b.doc;
  builderFile(b);
  const here = { repo: b.repo, branch: b.branch };
  doc.copies = [here, ...(doc.copies || []).filter(copy => copy.repo !== b.repo)];
  builderFillPaths(doc);
  const problem = builderCheck(doc);
  if (problem) throw new Error(problem);
  const content = builderCompile(JSON.parse(JSON.stringify(doc)));
  const checked = await api('workflowCheck', { content });
  if (!checked.ok) throw new Error(checked.text);
  const targets = doc.copies;
  const needed = builderSecrets(doc);
  const missing = new Map();
  const unknown = [];
  for (const target of targets) {
    let have = target.repo === b.repo && b.vaultKnown ? b.secrets : null;
    if (target.repo !== b.repo || !have) {
      const vault = await api('vaultList', { repo: target.repo }).catch(() => null);
      have = vault ? (vault.secrets || []).map(item => item.name) : null;
    }
    if (!have) {
      if (needed.length) unknown.push(target.repo);
      continue;
    }
    for (const name of needed) {
      if (have.includes(name)) continue;
      missing.set(name, [...(missing.get(name) || []), target.repo]);
    }
  }
  let values = new Map();
  if (missing.size) {
    values = await builderSecretBox(b, missing);
    if (!values) return;
  }
  const taken = !b.editing && (b.info.workflows || []).some(workflow => workflow.file === doc.file);
  const lines = [targets.length > 1 ? `Write .github/workflows/${doc.file} to ${targets.length} repositories: ${targets.map(target => `${target.repo} (${target.branch})`).join(', ')}?` : `${b.editing || taken ? 'Replace' : 'Add'} .github/workflows/${doc.file} on ${b.branch} of ${b.repo}?`];
  const still = [...missing.keys()].filter(name => !values.has(name));
  if (still.length) lines.push(`${still.length === 1 ? 'This secret is' : 'These secrets are'} still missing somewhere and must be added before the action can use ${still.length === 1 ? 'it' : 'them'}: ${still.join(', ')}.`);
  if (unknown.length) lines.push(`AEMU could not read the secrets of ${unknown.join(', ')}, so check those yourself.`);
  if (b.branch !== b.info.defaultBranch && doc.on.manual) lines.push(`GitHub only lets you start an action by hand once its file is on ${b.info.defaultBranch}.`);
  if (!(await ask(lines.join(' '), targets.length > 1 ? 'Write them' : b.editing || taken ? 'Replace it' : 'Add it'))) return;
  const results = [];
  for (const target of targets) {
    const said = [];
    let ok = true;
    for (const [name, value] of values) {
      if (!(missing.get(name) || []).includes(target.repo)) continue;
      try {
        await api('vaultSecretSave', { repo: target.repo, name, value });
        said.push(`set the secret ${name}`);
      } catch (error) {
        ok = false;
        said.push(`could not set the secret ${name} (${error.message})`);
      }
    }
    try {
      const result = await api('install', { repo: target.repo, name: doc.file, content, branch: target.branch });
      said.unshift(`${result.updated ? 'updated' : 'added'} ${result.file} on ${result.branch}`);
    } catch (error) {
      ok = false;
      said.unshift(`the action was not written (${error.message})`);
    }
    results.push({ repo: target.repo, ok, text: said.join('; ') });
  }
  b.results = results;
  if (window.__TAURI__ && window.__TAURI__.core) window.__TAURI__.core.invoke('changed', { what: 'workflow' }).catch(() => {});
  if (!b.isWindow && typeof builderAdded === 'function' && results[0] && results[0].ok) builderAdded(b.repo, doc.file);
  const failed = results.filter(result => !result.ok).length;
  toast(failed ? `${results.length - failed} of ${results.length} repositories were written. See what happened at the bottom.` : results.length > 1 ? `Written to ${results.length} repositories.` : `${b.editing || taken ? 'Updated' : 'Added'} ${doc.file} on ${b.branch}.`, !!failed);
  if (results[0] && results[0].ok) {
    b.editing = doc.file;
    b.opened = true;
    b.secrets = [...new Set([...(b.secrets || []), ...[...values.keys()].filter(name => (missing.get(name) || []).includes(b.repo))])];
    b.info = await api('repo', { repo: b.repo }).catch(() => b.info);
  }
  builderDraw(b);
  if (!b.isWindow && !failed && results.length === 1) builderClose(b);
}

async function builderTasks(b) {
  const runners = await api('runnerList').catch(() => []);
  const found = await Promise.all((runners || []).map(runner => api('runnerCall', { id: runner.id, op: 'taskList' }).then(list => (list.tasks || []).map(task => ({ id: task.id, name: task.name, runner: runner.name }))).catch(() => [])));
  b.tasks = found.flat();
}

async function startBuilder(repo, branch, isWindow, file) {
  const panel = h('div', { class: 'panel editor builder', role: 'dialog', 'aria-label': file ? 'Edit an action' : 'Create an action' }, h('p', { class: 'muted' }, 'Loading'));
  const root = h('div', { class: isWindow ? 'window-page' : 'modal' }, panel);
  document.body.append(root);
  const doc = builderUpgrade({ id: newId(), name: file ? '' : 'Build', file: file || 'build.yml', on: { manual: true, inputs: [], push: false, pushBranches: '', pushPaths: '', tags: false, tagNames: '', pr: false, timer: false, timerKind: 'daily', timerTime: '02:00', timerDay: 1, cron: '', release: false, after: false, afterNames: '', afterResult: 'any', called: false, extra: '' }, env: [], copies: [], jobs: [builderNewJob({ jobs: [] })] });
  const b = { repo: repo || '', branch: branch || '', owner: repo ? repo.split('/')[0] : '', root, panel, isWindow, doc, editing: file || '', opened: false, info: null, files: [], secrets: [], variables: [], notes: [], touched: false, fileTouched: !!file, showFile: false, loading: false, error: '', results: null };
  builders.push(b);
  builderTasks(b);
  panel.addEventListener('input', event => { if (event.target.tagName !== 'SELECT') builderSyncPaths(b); });
  panel.addEventListener('change', () => builderSyncPaths(b));
  for (let attempt = 0; attempt < 80 && !app.repos; attempt++) await sleep(250);
  if (!b.repo) builderSuggest(b);
  await builderLoad(b);
}

function openBuilder(file) {
  const repo = app.repo || '';
  const branch = $('branch').value || '';
  const name = file || '';
  if (name && !repo) return void toast('Pick a repository first.', true);
  if (tauri && !windowMode) {
    return void window.__TAURI__.core.invoke('open_window', { kind: 'builder', id: name, repo, branch, runner: '' }).catch(() => startBuilder(repo, branch, false, name));
  }
  startBuilder(repo, branch, false, name);
}

if (windowMode === 'builder') {
  document.body.classList.add('window-mode');
  const query = new URLSearchParams(location.search);
  (async () => {
    for (let attempt = 0; attempt < 40; attempt++) {
      if (app.state) break;
      await sleep(250);
    }
    if (!app.state || !app.state.signedIn) {
      document.body.append(h('div', { class: 'window-page' }, h('div', { class: 'panel' }, h('p', { class: 'error' }, 'Sign in to GitHub in the main AEMU window first.'))));
      return;
    }
    startBuilder(query.get('repo') || '', query.get('branch') || '', true, query.get('id') || '');
  })();
}
