import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync, crc32 } from 'node:zlib';
import { webkit } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.env.AEMU_TEST_COPY || join(root, 'src-tauri', 'target', 'debug', process.platform === 'win32' ? 'aemu.exe' : 'aemu');
const token = process.env.SHOT_TOKEN || '';
const repo = (process.env.SHOT_REPO || '').trim();
const workflow = (process.env.SHOT_WORKFLOW || '').trim().split(/[?#]/)[0].split('/').pop();
const out = resolve(process.env.SHOT_OUT || join(root, 'screenshots'));
const samples = process.env.SHOT_SAMPLES !== 'false';

const SIZES = {
  '2880x1800': { width: 1440, height: 900, scale: 2 },
  '2560x1600': { width: 1280, height: 800, scale: 2 },
  '1440x900': { width: 1440, height: 900, scale: 1 },
  '1280x800': { width: 1280, height: 800, scale: 1 }
};
const sizeName = (process.env.SHOT_SIZE || '2880x1800').trim();
const size = SIZES[sizeName];

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!size) fail(`SHOT_SIZE must be one of: ${Object.keys(SIZES).join(', ')}.`);
if (!existsSync(exe)) fail(`The test copy was not found at ${exe}. Build it first with: cargo build --manifest-path src-tauri/Cargo.toml`);
if (!token) fail('Set SHOT_TOKEN to a GitHub token that can read the repository to show.');
if (!/^[^/\s]+\/[^/\s]+$/.test(repo)) fail('Set SHOT_REPO to the repository to show, as owner/name.');

function startCopy() {
  return new Promise((done, refuse) => {
    const child = spawn(exe, ['--serve'], { stdio: ['ignore', 'pipe', 'inherit'] });
    let said = '';
    const timer = setTimeout(() => refuse(new Error('The test copy did not say where it is running within 30 seconds.')), 30000);
    child.stdout.on('data', chunk => {
      said += chunk.toString();
      const match = /running at (http:\/\/127\.0\.0\.1:\d+\/)/.exec(said);
      if (match) {
        clearTimeout(timer);
        done({ child, base: match[1] });
      }
    });
    child.on('exit', code => {
      clearTimeout(timer);
      refuse(new Error(`The test copy stopped early with code ${code}.`));
    });
  });
}

function solid(file) {
  const data = readFileSync(file);
  const chunks = [];
  for (let at = 8; at < data.length;) {
    const length = data.readUInt32BE(at);
    chunks.push({ type: data.toString('latin1', at + 4, at + 8), body: data.subarray(at + 8, at + 8 + length) });
    at += length + 12;
  }
  const head = chunks.find(chunk => chunk.type === 'IHDR').body;
  if (head[8] !== 8 || head[9] !== 6 || head[12] !== 0) return;
  const width = head.readUInt32BE(0);
  const height = head.readUInt32BE(4);
  const raw = inflateSync(Buffer.concat(chunks.filter(chunk => chunk.type === 'IDAT').map(chunk => chunk.body)));
  const wide = width * 4;
  const made = Buffer.alloc(height * (1 + width * 3));
  let before = Buffer.alloc(wide);
  for (let row = 0; row < height; row++) {
    const kind = raw[row * (wide + 1)];
    const line = Buffer.from(raw.subarray(row * (wide + 1) + 1, (row + 1) * (wide + 1)));
    for (let at = 0; at < wide; at++) {
      const left = at >= 4 ? line[at - 4] : 0;
      const up = before[at];
      const corner = at >= 4 ? before[at - 4] : 0;
      let add = 0;
      if (kind === 1) add = left;
      else if (kind === 2) add = up;
      else if (kind === 3) add = (left + up) >> 1;
      else if (kind === 4) {
        const guess = left + up - corner;
        const a = Math.abs(guess - left);
        const b = Math.abs(guess - up);
        const c = Math.abs(guess - corner);
        add = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      line[at] = (line[at] + add) & 255;
    }
    const start = row * (1 + width * 3);
    for (let dot = 0; dot < width; dot++) {
      const alpha = line[dot * 4 + 3] / 255;
      for (let part = 0; part < 3; part++) made[start + 1 + dot * 3 + part] = Math.round(line[dot * 4 + part] * alpha);
    }
    before = line;
  }
  const piece = (type, body) => {
    const named = Buffer.concat([Buffer.from(type, 'latin1'), body]);
    const size = Buffer.alloc(4);
    size.writeUInt32BE(body.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc32(named) >>> 0);
    return Buffer.concat([size, named, sum]);
  };
  const header = Buffer.from(head);
  header[9] = 2;
  writeFileSync(file, Buffer.concat([data.subarray(0, 8), piece('IHDR', header), piece('IDAT', deflateSync(made, { level: 9 })), piece('IEND', Buffer.alloc(0))]));
}

const pause = ms => new Promise(done => setTimeout(done, ms));
const saved = [];

async function shoot(page, name) {
  await pause(800);
  await page.evaluate(() => {
    const note = document.getElementById('toast');
    if (note) note.hidden = true;
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  });
  const file = join(out, `${name}.png`);
  await page.screenshot({ path: file, type: 'png' });
  solid(file);
  saved.push(file);
  console.log(`Saved ${file}`);
}

async function ready(page) {
  await page.waitForFunction(() => typeof api === 'function' && typeof app === 'object' && typeof selectRepo === 'function');
}

async function pickRepo(page) {
  const owner = repo.split('/')[0].toLowerCase();
  await page.waitForFunction(() => Array.isArray(app.repos) && [...document.getElementById('owner-filter').options].some(option => option.value && option.textContent !== 'Loading'), null, { timeout: 60000 }).catch(() => {
    throw new Error('The repository list did not load. Check that SCREENSHOT_TOKEN is a working GitHub token.');
  });
  await page.evaluate(wanted => {
    const picker = document.getElementById('owner-filter');
    const found = [...picker.options].find(option => option.value.toLowerCase() === wanted);
    if (!found || picker.value === found.value) return;
    picker.value = found.value;
    picker.dispatchEvent(new Event('change'));
  }, owner);
  const full = await page.waitForFunction(wanted => {
    const found = [...document.getElementById('repo-select').options].find(option => option.value.toLowerCase() === wanted);
    return found ? found.value : false;
  }, repo.toLowerCase(), { timeout: 60000 }).then(handle => handle.jsonValue()).catch(() => {
    throw new Error(`${repo} did not appear in the repository list. Check that SCREENSHOT_TOKEN can read it.`);
  });
  await page.evaluate(wanted => {
    const picker = document.getElementById('repo-select');
    picker.value = wanted;
    picker.dispatchEvent(new Event('change'));
  }, full);
  const listed = wanted => page.waitForFunction(name => {
    const options = [...document.getElementById('workflow').options].map(option => option.value).filter(value => value && !value.startsWith('@'));
    return name ? options.includes(name) : options.length > 0;
  }, wanted, { timeout: 60000 });
  if (workflow) {
    await listed(workflow).catch(() => { throw new Error(`${workflow} is not an action in ${repo}. Give the file name only, such as build.yml.`); });
    await page.evaluate(wanted => {
      const picker = document.getElementById('workflow');
      picker.value = wanted;
      picker.dispatchEvent(new Event('change'));
    }, workflow);
  } else {
    await listed('').catch(() => {});
  }
  return full;
}

async function addSamples(page, full) {
  return page.evaluate(async ({ full, workflow }) => {
    const save = async dest => (await api('notifySave', { dest })).id;
    const on = names => Object.fromEntries(names.map(name => [name, true]));
    const desk = await save({ type: 'desktop', name: 'This Mac', enabled: true, triggers: on(['fault', 'workflow_error', 'build_success', 'tasks']) });
    await save({ type: 'slack', name: 'Team channel', enabled: true, triggers: on(['fault', 'workflow_error', 'repo_error']) });
    await save({ type: 'email', name: 'Release list', enabled: true, triggers: on(['build_success', 'run_success']), repos: [full] });
    await save({ type: 'sms', name: 'On call', enabled: true, triggers: on(['fault']), repos: [full] });
    const picker = document.getElementById('workflow');
    const actions = [...picker.options].map(option => option.value).filter(value => value && !value.startsWith('@'));
    const action = workflow || actions.find(value => value !== (app.state && app.state.sessionWorkflow)) || actions[0] || '';
    const branch = document.getElementById('branch').value || '';
    const day = (ahead, hour, minute) => {
      const date = new Date();
      date.setDate(date.getDate() + ahead);
      const two = number => String(number).padStart(2, '0');
      return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(hour)}:${two(minute)}`;
    };
    const run = { type: 'session', onFail: 'stop', title: '', workflow: action, inputs: {}, platform: 'android', version: 0, device: '', scriptText: '', scriptKind: 'sh', repo: '', branch: '', video: false, fps: '10', quality: '720', shots: true, shotsEvery: '5', minutes: 2, download: true, timeoutMin: 60 };
    const pull = { type: 'repo', onFail: 'stop', title: '', op: 'pull', from: '', name: '', repo: '', branch: '' };
    const wait = { type: 'wait', onFail: 'stop', title: '', how: 'for', amount: 5, unit: 'min', at: '' };
    const tell = text => ({ type: 'notify', onFail: 'continue', title: '', dest: desk, text });
    const tasks = [
      { name: 'Nightly build', when: day(1, 2, 0), repeat: { on: true, kind: 'daily', days: [] }, events: [pull, run, tell('The nightly build finished.')] },
      { name: 'Weekday smoke test', when: day(1, 8, 30), repeat: { on: true, kind: 'days', days: [1, 2, 3, 4, 5] }, events: [run, { ...wait, off: true }, tell('The smoke test finished.')] },
      { name: 'Weekly release build', when: day(3, 17, 0), repeat: { on: true, kind: 'weekly', days: [] }, events: [pull, run, wait, tell('The release build is ready to download.')] }
    ];
    let first = '';
    for (const task of tasks) {
      const made = await api('taskSave', { task: { ...task, repo: full, branch, timed: true, enabled: true } });
      first = first || made.id;
    }
    return first;
  }, { full, workflow });
}

async function take(browser, base) {
  mkdirSync(out, { recursive: true });
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale, colorScheme: 'dark' });
  const page = await context.newPage();
  await page.goto(base);
  await page.waitForFunction(() => typeof api === 'function');
  await page.evaluate(async secret => { await api('loginToken', { token: secret }); }, token);
  await page.reload();
  await ready(page);
  const full = await pickRepo(page);
  await page.waitForFunction(() => document.querySelectorAll('.run-head').length > 0, null, { timeout: 60000 }).catch(() => {});
  await pause(3000);
  await shoot(page, '1-runs');

  const opened = await page.evaluate(() => {
    const heads = [...document.querySelectorAll('.run-head')];
    const pick = heads.find(head => /Download build|Builds \(/.test(head.textContent)) || heads[0];
    if (!pick) return false;
    pick.click();
    return true;
  });
  if (opened) {
    await page.waitForFunction(() => {
      const body = document.querySelector('.run-body');
      return !!body && body.textContent.trim() !== 'Loading';
    }, null, { timeout: 60000 }).catch(() => {});
    await shoot(page, '2-run-details');
    await page.evaluate(() => {
      const head = [...document.querySelectorAll('.run-head')].find(each => each.parentElement.querySelector('.run-body'));
      if (head) head.click();
    });
  }

  const first = samples ? await addSamples(page, full) : '';
  await page.evaluate(() => document.getElementById('tab-schedule').click());
  await pause(3000);
  await shoot(page, '3-schedule');

  if (first) {
    await page.evaluate(id => openTask(id, false), first);
    await pause(2500);
    await shoot(page, '4-task-editor');
    await page.reload();
    await ready(page);
    await pickRepo(page);
  }

  await page.evaluate(() => document.getElementById('open-settings').click());
  await page.waitForSelector('#settings-tab-notifications', { timeout: 30000 });
  await page.evaluate(() => document.getElementById('settings-tab-notifications').click());
  await pause(1500);
  await page.evaluate(() => {
    const node = [...document.querySelectorAll('#settings .settings-node')].find(each => /Selected|Only/.test(each.textContent)) || document.querySelector('#settings .settings-node');
    const toggle = node && node.querySelector('.settings-toggle');
    if (toggle) toggle.click();
  });
  await shoot(page, '5-notifications');
  await context.close();
}

const { child, base } = await startCopy();
let failed = false;
try {
  const browser = await webkit.launch();
  await take(browser, base);
  await browser.close();
  console.log(`${saved.length} pictures at ${sizeName} are in ${out}`);
} catch (error) {
  failed = true;
  console.error(error.message);
} finally {
  child.removeAllListeners('exit');
  child.kill();
}
process.exit(failed ? 1 : 0);
