const consolePage = { root: null, run: null, jobs: [], picked: 0, logs: new Map(), error: '', timer: 0, follow: true };

function consoleSpan(from, to) {
  if (!from) return '';
  const seconds = Math.max(0, Math.round(((to ? new Date(to) : new Date()) - new Date(from)) / 1000));
  return seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`;
}

function consoleLines(text) {
  const out = document.createDocumentFragment();
  let plain = [];
  const flush = () => {
    if (!plain.length) return;
    out.append(document.createTextNode(plain.join('\n') + '\n'));
    plain = [];
  };
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^\uFEFF?\d{4}-\d\d-\d\dT[\d:.]+Z ?/, '').replace(/\u001b\[[0-9;]*[A-Za-z]/g, '').replace(/\r$/, '');
    const mark = /^##\[(group|endgroup|error|warning|notice|command|section|debug)\](.*)$/.exec(line) || (/^\[command\](.*)$/.exec(line) ? ['', 'command', line.slice(9)] : null);
    if (!mark) {
      plain.push(line);
      continue;
    }
    if (mark[1] === 'endgroup') continue;
    flush();
    const kind = mark[1] === 'section' ? 'group' : mark[1];
    out.append(h('span', { class: `console-${kind}` }, `${kind === 'group' ? '▸ ' : kind === 'command' ? '$ ' : ''}${mark[2]}`), document.createTextNode('\n'));
  }
  flush();
  return out;
}

async function consoleLoad() {
  const page = consolePage;
  if (!page.root || !page.run) return;
  try {
    const found = await api('run', { repo: page.run.repoName, id: page.run.id });
    page.jobs = found.jobs;
    page.error = '';
    if (!page.jobs.some(job => job.id === page.picked)) {
      const best = page.jobs.find(job => job.conclusion === 'failure') || page.jobs.find(job => job.status === 'in_progress') || page.jobs[0];
      page.picked = best ? best.id : 0;
    }
  } catch (error) {
    page.error = error.message;
  }
  const job = page.jobs.find(each => each.id === page.picked);
  if (job && job.status === 'completed' && !page.logs.has(job.id)) {
    page.logs.set(job.id, { loading: true });
    drawConsole();
    try {
      const log = await api('jobLog', { repo: page.run.repoName, job: job.id });
      if (log.ready) page.logs.set(job.id, log);
      else page.logs.delete(job.id);
    } catch (error) {
      page.logs.set(job.id, { failed: error.message });
    }
  }
  drawConsole();
  if (page.jobs.length && page.jobs.every(each => each.status === 'completed') && page.jobs.every(each => page.logs.has(each.id) || each.id !== page.picked)) {
    clearInterval(page.timer);
    page.timer = 0;
  }
}

function drawConsole() {
  const page = consolePage;
  const root = page.root;
  if (!root || !root.isConnected) return;
  const close = () => { clearInterval(page.timer); page.timer = 0; root.remove(); page.root = null; };
  const job = page.jobs.find(each => each.id === page.picked);
  const log = job ? page.logs.get(job.id) : null;
  const running = page.jobs.some(each => each.status !== 'completed') || !page.jobs.length;
  const old = root.querySelector('.console-log');
  const stuck = old ? old.scrollTop + old.clientHeight >= old.scrollHeight - 30 : true;
  const kept = old ? old.scrollTop : 0;
  let body;
  if (!job) body = h('p', { class: 'muted' }, page.error || 'GitHub has not started a job for this run yet.');
  else if (log && log.text !== undefined) body = h('pre', { class: 'console-log', tabindex: '0', 'aria-label': `Console of ${job.name}` }, consoleLines(log.text));
  else if (log && log.failed) body = h('p', { class: 'error' }, log.failed);
  else if (log && log.loading) body = h('p', { class: 'muted', role: 'status' }, 'Loading the console text...');
  else if (job.status === 'completed') body = h('p', { class: 'muted' }, 'GitHub has no console text for this job. Jobs that were skipped or cancelled before they started have none.');
  else body = h('p', { class: 'muted', role: 'status' }, 'This job is still running. Its steps update here as they start and finish. GitHub releases the console text when the job ends, and it appears here by itself.');
  fill(root, h('div', { class: 'panel', role: 'dialog', 'aria-label': `Console of ${page.run.name}` },
    h('div', { class: 'spread' },
      h('h2', null, `Console: ${page.run.name}`),
      h('div', { class: 'row' },
        h('span', { class: running ? 'muted' : 'good' }, running ? 'Updating every few seconds' : 'Finished'),
        h('button', { onclick: click => guard(click.target, consoleLoad) }, 'Refresh'),
        h('button', { onclick: close }, 'Close')
      )
    ),
    page.error ? h('p', { class: 'error' }, page.error) : null,
    h('div', { class: 'console-grid' },
      h('div', { class: 'console-jobs' }, page.jobs.map(each => h('div', { class: `console-job${each.id === page.picked ? ' on' : ''}` },
        h('button', { class: 'console-pick', 'aria-pressed': String(each.id === page.picked), onclick: () => { page.picked = each.id; drawConsole(); consoleLoad(); } },
          dot(each), h('span', { class: 'console-name' }, each.name), h('span', { class: 'muted' }, ` ${statusWord(each)}${each.started ? ` · ${consoleSpan(each.started, each.ended)}` : ''}`)),
        each.id === page.picked ? h('ol', { class: 'console-steps' }, each.steps.map(step => h('li', { class: step.status === 'completed' ? step.conclusion || '' : step.status },
          dot(step), h('span', null, step.name), h('span', { class: 'muted' }, step.started ? ` ${consoleSpan(step.started, step.ended)}` : ''))))
          : null
      ))),
      h('div', { class: 'console-main' },
        job ? h('div', { class: 'spread' },
          h('strong', null, job.name, h('span', { class: 'muted' }, job.runner ? ` · ${job.runner}` : '')),
          h('div', { class: 'row' },
            log && log.text !== undefined ? h('button', { onclick: () => { const first = root.querySelector('.console-error'); if (first) first.scrollIntoView({ block: 'center' }); else toast('This job\'s console has no error lines.'); } }, 'Go to the first error') : null,
            log && log.text !== undefined ? h('button', { onclick: () => copyText(log.text, 'The console text') }, 'Copy all') : null,
            job.url ? h('a', { class: 'button', href: job.url, target: '_blank', rel: 'noopener' }, 'GitHub') : null
          )
        ) : null,
        log && log.cut ? h('p', { class: 'muted' }, `This console is long (${size(log.size)}), so only the last part is shown. Open it on GitHub for all of it.`) : null,
        body
      )
    )
  ));
  const now = root.querySelector('.console-log');
  if (now) now.scrollTop = old && !stuck ? kept : (log && log.text !== undefined && !old && root.querySelector('.console-error') ? Math.max(0, root.querySelector('.console-error').offsetTop - now.clientHeight / 2) : now.scrollHeight);
}

function openConsole(run) {
  const page = consolePage;
  if (page.root) page.root.remove();
  clearInterval(page.timer);
  page.root = h('div', { class: 'modal console' });
  page.run = { id: run.id, name: run.name, repoName: run.repo || app.repo };
  page.jobs = [];
  page.picked = 0;
  page.logs = new Map();
  page.error = '';
  document.body.append(page.root);
  drawConsole();
  consoleLoad();
  page.timer = setInterval(() => {
    if (!page.root || !page.root.isConnected) return void clearInterval(page.timer);
    consoleLoad();
  }, 4000);
}
