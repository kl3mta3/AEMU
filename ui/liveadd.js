const LIVE_ADD_SHOWS = [['desktop', 'The machine\'s screen'], ['android', 'An Android emulator'], ['apple', 'An iOS simulator']];
const liveAdd = { dialog: null, repo: '', file: '', branch: '', plan: null, jobs: null, kinds: {}, held: false, busy: false, open: false, note: '', bad: false, refused: false, pushed: null, done: null, at: -1 };

function liveAddSkipKey(repo, file) {
  return `aemu-noadd|${repo}|${file}`;
}

function liveAddBox() {
  if (!liveAdd.dialog) {
    liveAdd.dialog = h('dialog', { id: 'live-add' });
    document.body.append(liveAdd.dialog);
  }
  return liveAdd.dialog;
}

function liveAddAsk(repo, file) {
  const dialog = liveAddBox();
  return new Promise(resolve => {
    const skip = h('input', { type: 'checkbox' });
    const done = answer => {
      if (answer === 'run' && skip.checked) localStorage.setItem(liveAddSkipKey(repo, file), '1');
      dialog.oncancel = null;
      dialog.close();
      resolve(answer);
    };
    dialog.className = 'small';
    fill(dialog,
      h('p', null, h('strong', null, `${file} does not have AEMU's options`)),
      h('p', { class: 'muted live-add-gap' }, 'AEMU cannot show, record or take pictures of this action\'s screen until its options are added to the action. You can run it as it is, or look at exactly what AEMU would add and decide then.'),
      h('label', { class: 'check live-add-gap' }, skip, ' Do not ask again for this action'),
      h('div', { class: 'row end live-add-gap' },
        h('button', { onclick: () => done(false) }, 'Cancel'),
        h('button', { onclick: () => done('run') }, 'Run without them'),
        h('button', { class: 'primary', onclick: () => done('add') }, 'Add the options')));
    dialog.oncancel = event => {
      event.preventDefault();
      done(false);
    };
    dialog.showModal();
  });
}

function liveAddRows() {
  const out = [];
  const rows = liveAdd.plan.rows;
  let line = 0;
  for (let at = 0; at < rows.length; at++) {
    const row = rows[at];
    if (row.f && !liveAdd.open) {
      let count = 0;
      while (at + count < rows.length && rows[at + count].f) count++;
      out.push(h('div', { class: 'live-add-row add fold' }, h('span', { class: 'sign' }, '+'),
        h('button', { class: 'link', onclick: () => { liveAdd.open = true; liveAddDraw(true); } }, `${count} more added lines: AEMU's screen capture program. Show them`)));
      at += count - 1;
      continue;
    }
    if (row.t !== '-') line++;
    const fresh = row.t !== ' ' && (at === 0 || rows[at - 1].t === ' ');
    out.push(h('div', { class: `live-add-row ${row.t === '+' ? 'add' : row.t === '-' ? 'del' : ''}${fresh ? ' first' : ''}` },
      h('span', { class: 'num' }, row.t === '-' ? '' : String(line)),
      h('span', { class: 'sign' }, row.t === ' ' ? '' : row.t),
      h('span', { class: 'text' }, row.s || ' ')));
  }
  return out;
}

function liveAddJump() {
  const code = liveAdd.dialog.querySelector('.live-add-code');
  const marks = [...code.querySelectorAll('.live-add-row.first')];
  if (!marks.length) return;
  liveAdd.at = (liveAdd.at + 1) % marks.length;
  code.scrollTop = Math.max(0, marks[liveAdd.at].offsetTop - code.offsetTop - 40);
}

function liveAddDraw(keep) {
  const dialog = liveAddBox();
  const state = liveAdd;
  const plan = state.plan;
  const old = dialog.querySelector('.live-add-code');
  const scroll = keep && old ? old.scrollTop : null;
  const close = () => liveAddClose();
  const head = h('div', { class: 'row live-add-head' }, h('strong', null, `Add AEMU options to ${state.file}`), h('span', { class: 'grow' }), h('button', { class: 'live-add-x', title: 'Close without changing anything', onclick: close }, '✕'));
  if (!plan) {
    fill(dialog, head, h('p', { class: state.bad ? 'error' : 'muted' }, state.note || 'Reading the action'), h('div', { class: 'row end live-add-gap' }, h('button', { onclick: close }, 'Close')));
    return;
  }
  if (state.pushed) {
    fill(dialog, head, h('p', null, state.note), h('div', { class: 'row end live-add-gap' }, h('button', { class: 'primary', onclick: close }, 'Close')));
    return;
  }
  const locked = state.held || state.busy;
  const jobs = plan.jobs.map(job => h('div', { class: 'live-add-job' },
    h('label', { class: 'check', title: job.can ? 'Tick to add AEMU\'s steps to this job.' : job.why },
      h('input', { type: 'checkbox', checked: job.picked, disabled: !job.can || locked, onchange: event => {
        const picked = new Set(plan.jobs.filter(each => each.picked).map(each => each.id));
        if (event.target.checked) picked.add(job.id); else picked.delete(job.id);
        state.jobs = [...picked];
        liveAddLoad();
      } }),
      ` ${job.name}`, h('span', { class: 'muted' }, job.runsOn ? `  ${job.runsOn}` : '')),
    job.can
      ? h('select', { disabled: locked || !job.picked, title: 'What AEMU should show from this job.', onchange: event => { state.kinds[job.id] = event.target.value; liveAddLoad(); } },
        LIVE_ADD_SHOWS.map(([value, label]) => h('option', { value, selected: value === job.kind }, label)))
      : h('span', { class: 'muted' }, job.why)));
  const count = plan.jobs.filter(job => job.picked).length;
  const where = `${state.branch} of ${state.repo}`;
  const buttons = [];
  if (!state.held) {
    buttons.push(h('button', { onclick: close }, 'Close'));
    buttons.push(h('button', { class: 'primary', disabled: !plan.ready || state.busy, title: 'Keeps this change ready here in AEMU. Nothing is sent to GitHub until you press Push.', onclick: () => {
      state.held = true;
      state.bad = false;
      state.note = `Committed here in AEMU. Nothing has been sent to GitHub yet. Push sends it to ${where}. Undo throws it away.`;
      liveAddDraw(true);
    } }, 'Commit'));
  } else {
    buttons.push(h('button', { disabled: state.busy, title: 'Throws the committed change away. Nothing was sent to GitHub.', onclick: () => {
      state.held = false;
      state.refused = false;
      state.bad = false;
      state.note = 'Undone. Nothing was sent to GitHub.';
      liveAddDraw(true);
    } }, 'Undo'));
    if (state.refused) buttons.push(h('button', { disabled: state.busy, title: 'Creates a new branch with this change, for you to merge on GitHub.', onclick: () => liveAddPush(true) }, 'Push to a new branch'));
    buttons.push(h('button', { class: 'primary', disabled: state.busy, title: `Sends this change to ${where} as one commit.`, onclick: () => liveAddPush(false) }, state.busy ? 'Pushing' : 'Push'));
  }
  fill(dialog,
    head,
    h('p', { class: 'muted' }, `AEMU adds one option to the action and four steps to each job you tick: two at the start that begin the screen capture, and two at the end that save it. Lines marked + are new. Every other line is your action as it is now on ${where}.`),
    h('div', { class: 'live-add-jobs' }, jobs),
    h('div', { class: 'row live-add-bar' },
      h('span', { class: 'muted' }, plan.ready ? `${plan.added} lines added in ${count} ${count === 1 ? 'job' : 'jobs'}, none removed or changed` : 'Tick at least one job.'),
      h('span', { class: 'grow' }),
      plan.ready ? h('button', { onclick: liveAddJump }, 'Next change') : null),
    h('div', { class: 'live-add-code' }, liveAddRows()),
    h('p', { class: state.bad ? 'error live-add-note' : 'muted live-add-note' }, state.note || 'The added steps only run when AEMU starts the action with its options on. Started any other way, they are skipped.'),
    h('div', { class: 'row end' }, buttons));
  const code = dialog.querySelector('.live-add-code');
  if (scroll !== null) code.scrollTop = scroll;
  else {
    state.at = -1;
    liveAddJump();
  }
}

async function liveAddLoad() {
  const state = liveAdd;
  state.busy = true;
  if (state.plan) liveAddDraw(true);
  try {
    const plan = await api('liveAddPlan', { repo: state.repo, file: state.file, ref: state.branch, jobs: state.jobs || undefined, kinds: state.kinds });
    if (plan.already) {
      state.plan = null;
      state.note = 'This action already has AEMU\'s options.';
    } else {
      const changed = !state.plan || state.plan.rows.length !== plan.rows.length;
      state.plan = plan;
      state.busy = false;
      liveAddDraw(!changed);
      return;
    }
  } catch (error) {
    state.plan = null;
    state.note = error.message;
    state.bad = true;
  }
  state.busy = false;
  liveAddDraw();
}

async function liveAddPush(fresh) {
  const state = liveAdd;
  const plan = state.plan;
  state.busy = true;
  state.bad = false;
  state.note = 'Sending the change to GitHub';
  liveAddDraw(true);
  try {
    const result = await api('liveAddPush', { repo: state.repo, file: state.file, ref: state.branch, sha: plan.sha, content: plan.after, jobs: plan.jobs.filter(job => job.picked).map(job => job.id), kinds: Object.fromEntries(plan.jobs.map(job => [job.id, job.kind])), fresh });
    if (result.pushed) {
      state.pushed = result;
      state.note = result.fresh
        ? `Pushed to a new branch named ${result.branch}. Merge it into ${state.branch} on GitHub, or pick ${result.branch} as the branch in AEMU to run the action from there.`
        : `Pushed to ${state.branch} of ${state.repo}. Press Start to run the action with your AEMU options.`;
    } else {
      state.refused = true;
      state.bad = true;
      state.note = `GitHub did not accept the change on ${state.branch}: ${result.refused} This usually means the branch is protected, or your sign-in may not change action files. Nothing was changed. You can push it to a new branch and merge it on GitHub.`;
    }
  } catch (error) {
    state.bad = true;
    state.note = error.message;
  }
  state.busy = false;
  liveAddDraw(true);
}

function liveAddClose() {
  const state = liveAdd;
  const done = state.done;
  state.done = null;
  state.dialog.oncancel = null;
  state.dialog.close();
  if (done) done(state.pushed);
}

function liveAddOpen(repo, file, branch) {
  const dialog = liveAddBox();
  Object.assign(liveAdd, { repo, file, branch, plan: null, jobs: null, kinds: {}, held: false, busy: false, open: false, note: '', bad: false, refused: false, pushed: null, at: -1 });
  dialog.className = 'wide';
  dialog.oncancel = event => {
    event.preventDefault();
    liveAddClose();
  };
  liveAddDraw();
  dialog.showModal();
  liveAddLoad();
  return new Promise(resolve => { liveAdd.done = resolve; });
}
