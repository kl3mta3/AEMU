import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.env.AEMU_TEST_COPY || join(root, 'src-tauri', 'target', 'debug', process.platform === 'win32' ? 'aemu.exe' : 'aemu');
const token = process.env.VIDEO_TOKEN || '';
const repo = (process.env.VIDEO_REPO || '').trim();
const out = resolve(process.env.VIDEO_OUT || join(root, 'video'));
const addIt = process.env.VIDEO_ADD === 'true';
const pace = Math.min(4, Math.max(0.5, Number(process.env.VIDEO_PACE) || 1));
const WIDTH = 1920;
const HEIGHT = 1080;
const ZOOM = 1.5;

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!existsSync(exe)) fail(`The test copy was not found at ${exe}. Build it first with: cargo build --manifest-path src-tauri/Cargo.toml`);
if (!token) fail('Set VIDEO_TOKEN to a GitHub token that can read the repository to show.');
if (!/^[^/\s]+\/[^/\s]+$/.test(repo)) fail('Set VIDEO_REPO to the repository to show, as owner/name.');
if (spawnSync('ffmpeg', ['-version']).status !== 0) fail('ffmpeg was not found. Install it first.');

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

const pause = ms => new Promise(done => setTimeout(done, ms));
const hold = ms => pause(ms / pace);

async function stage(page) {
  await page.evaluate(zoom => {
    const style = document.createElement('style');
    style.textContent = `
      html { zoom: ${zoom}; }
      #demo-cursor { position: fixed; z-index: 100000; left: 0; top: 0; width: 22px; height: 22px; pointer-events: none; }
      #demo-ring { position: fixed; z-index: 99999; width: 34px; height: 34px; margin: -17px 0 0 -17px; border-radius: 50%; border: 3px solid #4f8cff; opacity: 0; pointer-events: none; }
      #demo-caption { position: fixed; z-index: 99998; left: 50%; bottom: 22px; transform: translateX(-50%); max-width: 82%; padding: 11px 20px; border-radius: 12px; background: rgba(8, 11, 18, 0.94); border: 1px solid #4f8cff; color: #fff; font: 600 17px/1.4 "Segoe UI", system-ui, sans-serif; text-align: center; opacity: 0; transition: opacity 0.25s; pointer-events: none; }
      #demo-card { position: fixed; z-index: 99997; inset: 0; display: grid; place-content: center; gap: 12px; text-align: center; background: #0b0e15; color: #fff; font-family: "Segoe UI", system-ui, sans-serif; opacity: 0; transition: opacity 0.4s; pointer-events: none; }
      #demo-card h1 { margin: 0; font-size: 40px; } #demo-card p { margin: 0; font-size: 19px; color: #a9b4c9; }
    `;
    document.head.append(style);
    const make = (id, html) => {
      const node = document.createElement('div');
      node.id = id;
      node.innerHTML = html || '';
      document.documentElement.append(node);
      return node;
    };
    make('demo-cursor', '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 2l15 11.2-6.6.8 3.8 7.2-3 1.6-3.8-7.3L4 20z" fill="#fff" stroke="#000" stroke-width="1.4"/></svg>');
    make('demo-ring');
    make('demo-caption').setAttribute('role', 'status');
    make('demo-card');
    window.demoAt = { x: 640, y: 360 };
    const place = () => {
      const box = document.getElementById('demo-caption');
      const low = demoAt.y > window.innerHeight / zoom * 0.78;
      box.style.bottom = low ? 'auto' : '22px';
      box.style.top = low ? '22px' : 'auto';
      document.getElementById('demo-cursor').style.transform = `translate(${demoAt.x}px, ${demoAt.y}px)`;
    };
    place();
    window.demoGo = (x, y, ms) => new Promise(done => {
      const from = { ...demoAt };
      const began = performance.now();
      const step = now => {
        const part = Math.min(1, (now - began) / ms);
        const ease = part < 0.5 ? 2 * part * part : 1 - ((-2 * part + 2) ** 2) / 2;
        demoAt.x = from.x + (x - from.x) * ease;
        demoAt.y = from.y + (y - from.y) * ease;
        place();
        if (part < 1) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(step);
    });
    window.demoTap = () => {
      const ring = document.getElementById('demo-ring');
      ring.style.left = `${demoAt.x}px`;
      ring.style.top = `${demoAt.y}px`;
      ring.animate([{ opacity: 0.9, transform: 'scale(0.4)' }, { opacity: 0, transform: 'scale(1.5)' }], { duration: 420 });
    };
    window.demoScroll = (box, top, ms) => new Promise(done => {
      const from = box.scrollTop;
      const began = performance.now();
      const step = now => {
        const part = Math.min(1, (now - began) / ms);
        const ease = part < 0.5 ? 2 * part * part : 1 - ((-2 * part + 2) ** 2) / 2;
        box.scrollTop = from + (top - from) * ease;
        if (part < 1) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(step);
    });
  }, ZOOM);
}

async function caption(page, text, ms) {
  await page.evaluate(words => {
    const box = document.getElementById('demo-caption');
    if (words) box.textContent = words;
    box.style.opacity = words ? '1' : '0';
  }, text);
  if (ms) await hold(ms);
}

async function front(page, where) {
  await page.evaluate(place => {
    const home = document.querySelector(place);
    for (const id of ['demo-card', 'demo-caption', 'demo-ring', 'demo-cursor']) home.append(document.getElementById(id));
  }, where);
}

async function card(page, title, text, ms) {
  await caption(page, '');
  await page.evaluate(([head, line]) => {
    const box = document.getElementById('demo-card');
    box.replaceChildren(Object.assign(document.createElement('h1'), { textContent: head }), Object.assign(document.createElement('p'), { textContent: line }));
    box.style.opacity = '1';
  }, [title, text]);
  await hold(ms);
}

async function reveal(target, where = 0.35) {
  await target.evaluate(async (node, [part, ms]) => {
    let box = node.parentElement;
    while (box && !(/(auto|scroll)/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight + 4)) box = box.parentElement;
    if (!box) return;
    const inner = node.getBoundingClientRect();
    const outer = box.getBoundingClientRect();
    const scale = outer.height / box.offsetHeight || 1;
    const top = box.scrollTop + (inner.top - outer.top - outer.height * part) / scale;
    const goal = Math.max(0, Math.min(box.scrollHeight - box.clientHeight, top));
    if (Math.abs(goal - box.scrollTop) > 8) await window.demoScroll(box, goal, ms);
  }, [where, 700 / pace]);
}

async function go(page, target) {
  await target.waitFor({ state: 'visible', timeout: 30000 });
  await reveal(target);
  const box = await target.boundingBox();
  if (!box) throw new Error('A part of the builder was not on the screen.');
  const x = box.x + Math.min(box.width / 2, 160);
  const y = box.y + box.height / 2;
  await page.evaluate(([left, top, zoom, ms]) => window.demoGo(left / zoom, top / zoom, ms), [x, y, ZOOM, 650 / pace]);
}

async function tap(page, target) {
  await go(page, target);
  await page.evaluate(() => window.demoTap());
  await hold(160);
  await target.click();
  await hold(350);
}

async function write(page, target, text) {
  await tap(page, target);
  await target.fill('');
  await target.pressSequentially(text, { delay: 55 / pace });
  await hold(300);
}

async function pick(page, target, value) {
  await go(page, target);
  await page.evaluate(() => window.demoTap());
  const box = await target.boundingBox();
  const wanted = await target.evaluate((node, given) => {
    const at = [...node.options].findIndex(option => option.value === given || option.textContent.startsWith(given));
    if (at < 0) throw new Error(`The list has no choice named ${given}.`);
    return at;
  }, value);
  const spot = await target.evaluate((node, [area, zoom, chosen]) => {
    const list = document.createElement('div');
    list.id = 'demo-list';
    const tall = node.options.length * 30 + 8;
    const below = (area.y + area.height) / zoom + 3;
    const top = below + tall > window.innerHeight / zoom - 10 ? area.y / zoom - tall - 3 : below;
    list.style.cssText = `position:fixed;z-index:99996;left:${area.x / zoom}px;top:${top}px;width:${area.width / zoom}px;padding:4px 0;box-sizing:border-box;background:#10131a;border:1px solid #4f8cff;border-radius:6px;box-shadow:0 10px 30px rgba(0,0,0,0.6);color:#e6e9ef;font:14px/30px "Segoe UI",system-ui,sans-serif;`;
    [...node.options].forEach((option, at) => {
      const row = document.createElement('div');
      row.textContent = option.textContent;
      row.style.cssText = `height:30px;padding:0 12px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;${at === node.selectedIndex ? 'background:#20304f;' : ''}`;
      list.append(row);
    });
    document.documentElement.append(list);
    return { x: area.x / zoom + 60, y: top + 4 + chosen * 30 + 15 };
  }, [box, ZOOM, wanted]);
  await hold(1500);
  await page.evaluate(([x, y, ms]) => window.demoGo(x, y, ms), [spot.x, spot.y, 450 / pace]);
  await page.evaluate(at => {
    [...document.getElementById('demo-list').children].forEach((row, index) => { row.style.background = index === at ? '#2f5fc4' : ''; });
    window.demoTap();
  }, wanted);
  await hold(350);
  await page.evaluate(() => document.getElementById('demo-list').remove());
  await target.selectOption({ index: wanted });
  await hold(450);
}

async function signIn(page, base) {
  await page.goto(base);
  await page.waitForFunction(() => typeof api === 'function');
  await page.evaluate(async secret => { await api('loginToken', { token: secret }); }, token);
  await page.reload();
  await page.waitForFunction(() => typeof app === 'object' && Array.isArray(app.repos), null, { timeout: 60000 }).catch(() => {
    throw new Error('The repository list did not load. Check that the token is a working GitHub token.');
  });
  const full = await page.evaluate(wanted => (app.repos.find(each => each.full.toLowerCase() === wanted) || {}).full || '', repo.toLowerCase());
  if (!full) throw new Error(`${repo} did not appear in the repository list. Check that the token can read it.`);
  await page.evaluate(async wanted => { await pcPick(app.repos.find(each => each.full === wanted)); }, full);
  await page.waitForFunction(() => app.info && document.querySelectorAll('.run-head').length > 0, null, { timeout: 30000 }).catch(() => {});
  return full;
}

async function perform(page, full) {
  const builder = page.locator('.panel.builder');
  const short = full.split('/').pop();
  const node = index => builder.locator('.node').nth(index);
  const step = async (find, name) => {
    await tap(page, builder.locator('.add-node .plus').last());
    const box = page.locator('.builder-pick-panel');
    await write(page, box.locator('input[type=search]'), find);
    await tap(page, box.locator('.builder-pick', { has: page.locator('strong', { hasText: new RegExp(`^${name}$`) }) }));
  };

  await card(page, 'Build a GitHub action in AEMU', 'Pick the steps. AEMU writes the file.', 3200);
  await page.evaluate(() => { document.getElementById('demo-card').style.opacity = '0'; });
  await hold(700);

  await caption(page, `This is ${short} in AEMU. Create action opens the builder.`, 1800);
  await tap(page, page.locator('#create-action'));
  await builder.locator('.node').first().waitFor({ timeout: 60000 });
  await page.waitForFunction(() => builders[0] && builders[0].info && !builders[0].loading, null, { timeout: 60000 });
  const known = await page.evaluate(() => !!(builders[0].found && builders[0].found.lang));
  await caption(page, known ? 'AEMU looks at the repository and sets up the first steps for it.' : 'AEMU looks at the repository and starts you off with the basics.', 3200);

  await write(page, builder.getByLabel('Name', { exact: true }).first(), 'Build and share');
  await caption(page, 'The file name follows the name you type.', 2200);

  await caption(page, 'Choose when it runs: by hand, on a push, on a timer and more.');
  await tap(page, builder.getByLabel('When someone pushes commits').first());
  await tap(page, builder.getByLabel('On a timer').first());
  await hold(1500);
  await tap(page, builder.getByLabel('On a timer').first());

  await caption(page, 'And where it runs: Linux, Windows, a Mac or your own machine.');
  await pick(page, builder.getByLabel('Machine').first(), 'windows-latest');
  await hold(900);

  await caption(page, 'Each step is a node. Open one to change it, drag it to move it.');
  await go(page, node(0));
  await hold(1800);

  const commands = builder.getByLabel('Commands', { exact: true });
  for (let at = 0; at < await commands.count(); at++) {
    if ((await commands.nth(at).inputValue()).trim()) continue;
    await caption(page, 'Run commands takes the same lines you would type yourself.');
    await write(page, commands.nth(at), 'npm ci\nnpm run build');
    await hold(1200);
  }

  await tap(page, builder.locator('.add-node .plus').last());
  const picker = page.locator('.builder-pick-panel');
  const groups = await picker.locator('section').count();
  const total = await picker.locator('.builder-pick').count();
  await caption(page, `The + button has ${total} steps, in groups.`, 2200);
  const said = {
    'Code and setup': 'Code and setup: get the code, set up a language, Android, Xcode or Docker.',
    'Build and test': 'Build and test: run commands, or build an app for Android, iPhone, Mac, Tauri, Electron or Unity.',
    'Builds and releases': 'Builds and releases: save what was built, or publish it as a release.',
    'Publish and deploy': 'Publish and deploy: package registries, app stores, cloud hosts and your own server.',
    'Signing': 'Signing: sign Windows, Mac and Android apps.',
    'Tell people': 'Tell people: Slack, Discord, Teams, email, or a comment on the pull request.',
    'Security and checks': 'Security and checks: scan the code, its dependencies, and for leaked secrets.',
    'Flow': 'Flow: start another action when this one is done.',
    "AEMU's own": 'AEMU\'s own: an Android emulator or an iPhone simulator to test on.',
    'Anything else': 'Anything else: any action from GitHub, or a step you write yourself.'
  };
  for (let at = 0; at < groups; at++) {
    const group = picker.locator('section').nth(at);
    const name = (await group.locator('h3').textContent()).trim();
    await caption(page, said[name] || name);
    await reveal(group, 0.02);
    await group.evaluate(node => { node.style.outline = '2px solid #4f8cff'; node.style.outlineOffset = '-1px'; node.style.borderRadius = '8px'; });
    await hold(2700);
    await group.evaluate(node => { node.style.outline = ''; });
  }
  await tap(page, picker.locator('button', { hasText: 'Close' }));

  await caption(page, 'Search finds a step by what it does. This one builds a desktop app.');
  await step('tauri', 'Build a Tauri app');
  await hold(900);

  await caption(page, 'Save a build keeps the files so you can download them.');
  await step('save a build', 'Save a build');
  const save = node(await builder.locator('.node').count() - 1);
  await go(page, save.locator('textarea'));
  await caption(page, 'It already knows where the build above puts its files.', 3000);
  await caption(page, 'Want a different build? Every build step above is in the list.');
  await pick(page, save.getByLabel('Which build'), '3.');
  const chosen = await save.getByLabel('Which build').evaluate(node => node.selectedOptions[0].textContent);
  if (!chosen.startsWith('3.')) throw new Error(`Which build shows "${chosen}" after picking step 3.`);
  await hold(1500);
  await pick(page, save.getByLabel('Which build'), 'near');
  await hold(700);

  await caption(page, 'Add a message for the team, sent even if the build fails.');
  await step('webhook', 'Call a webhook');
  const hook = node(await builder.locator('.node').count() - 1);
  await pick(page, hook.getByLabel('Send it as').first(), 'slack');
  await caption(page, 'Its address stays in a secret, never in the file.');
  await go(page, hook.getByLabel('Secret that holds the address').first());
  await hold(2200);

  await caption(page, 'Insert a value adds things like the branch or a link to the run.');
  await tap(page, hook.getByRole('button', { name: 'Insert a value' }));
  await hold(900);
  await tap(page, page.locator('#menu button', { hasText: 'Branch or tag' }));
  await hold(1200);

  await caption(page, 'A switch turns a step off without removing it.');
  await tap(page, hook.locator('.node-on input'));
  await hold(900);
  await tap(page, hook.locator('.node-on input'));

  await caption(page, 'Add more jobs to build first and deploy after, or to use several machines at once.');
  await go(page, builder.getByRole('button', { name: 'Add another job' }));
  await hold(2200);

  await caption(page, 'The same action can go to several repositories in one go.');
  await go(page, builder.getByRole('button', { name: '+ Copy to other repositories' }));
  await hold(2400);

  await caption(page, 'See the file AEMU will write at any time.');
  await tap(page, builder.getByRole('button', { name: 'Show the action file AEMU will write' }));
  const file = builder.locator('.builder-file');
  await reveal(file, 0.05);
  await hold(900);
  await file.evaluate((box, ms) => window.demoScroll(box, box.scrollHeight, ms), 4200 / pace);
  await hold(900);

  await caption(page, addIt ? 'AEMU checks the file, then adds it to the repository.' : 'AEMU checks the file and asks before it adds anything.');
  await tap(page, builder.locator('button.primary').last());
  const secrets = page.locator('.builder-copy-panel', { hasText: 'Secrets the action needs' });
  const asked = page.locator('#ask[open]');
  await secrets.or(asked).first().waitFor({ timeout: 20000 });
  if (await secrets.count()) {
    await caption(page, 'It spots a secret the repository does not have, and offers to set it.', 3000);
    await tap(page, secrets.getByRole('button', { name: 'Skip all and carry on' }));
    await asked.waitFor({ timeout: 60000 });
  }
  await front(page, '#ask');
  await caption(page, addIt ? 'One click, and the action is in the repository.' : 'One click would add it to the repository.', 2600);
  if (addIt) {
    await tap(page, page.locator('#ask-yes'));
    await front(page, 'html');
    await page.waitForFunction(() => document.querySelectorAll('.panel.builder').length === 0 || builders.some(each => each.results), null, { timeout: 60000 });
    const refused = await page.evaluate(() => builders.flatMap(each => each.results || []).filter(each => !each.ok).map(each => each.text).join('; '));
    if (refused) throw new Error(`The action was not added: ${refused}`);
    await caption(page, 'Done. It is ready to start from the Action list.', 3200);
  } else {
    await go(page, page.locator('#ask-yes'));
    await hold(1200);
  }
  await card(page, 'AEMU', 'Build, run and watch GitHub actions from one place.', 3200);
}

async function record(browser, base) {
  rmSync(join(out, 'frames'), { recursive: true, force: true });
  mkdirSync(join(out, 'frames'), { recursive: true });
  const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, colorScheme: 'dark' });
  const page = await context.newPage();
  const full = await signIn(page, base);
  await stage(page);
  await pause(1500);

  const client = await context.newCDPSession(page);
  const frames = [];
  client.on('Page.screencastFrame', event => {
    const name = `${String(frames.length).padStart(6, '0')}.jpg`;
    writeFileSync(join(out, 'frames', name), Buffer.from(event.data, 'base64'));
    frames.push({ name, at: event.metadata.timestamp });
    client.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => {});
  });
  await client.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: WIDTH, maxHeight: HEIGHT, everyNthFrame: 1 });
  let problem = null;
  try {
    await perform(page, full);
  } catch (error) {
    problem = error;
    await page.screenshot({ path: join(out, 'where-it-stopped.png') }).catch(() => {});
  }
  const ended = Date.now() / 1000;
  await client.send('Page.stopScreencast').catch(() => {});
  await context.close();
  if (problem) throw problem;
  if (frames.length < 50) throw new Error('Too few pictures were taken to make a video.');

  const lines = ['ffconcat version 1.0'];
  frames.forEach((frame, at) => {
    const next = at + 1 < frames.length ? frames[at + 1].at : Math.max(frame.at + 0.5, ended);
    lines.push(`file 'frames/${frame.name}'`, `duration ${Math.max(0.001, next - frame.at).toFixed(4)}`);
  });
  lines.push(`file 'frames/${frames[frames.length - 1].name}'`);
  writeFileSync(join(out, 'frames.txt'), `${lines.join('\n')}\n`);
  const file = join(out, 'AEMU-action-builder.mp4');
  const made = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', join(out, 'frames.txt'), '-vf', `scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=decrease,pad=${WIDTH}:${HEIGHT}:(ow-iw)/2:(oh-ih)/2,format=yuv420p`, '-r', '30', '-c:v', 'libx264', '-crf', '19', '-preset', 'medium', '-movflags', '+faststart', file], { stdio: 'inherit' });
  if (made.status !== 0) throw new Error('ffmpeg could not make the video.');
  rmSync(join(out, 'frames'), { recursive: true, force: true });
  rmSync(join(out, 'frames.txt'), { force: true });
  console.log(`Saved ${file}: ${Math.round(frames[frames.length - 1].at - frames[0].at)} seconds from ${frames.length} pictures.`);
}

const { child, base } = await startCopy();
let failed = false;
try {
  const browser = await chromium.launch({ channel: process.env.VIDEO_BROWSER || 'chrome' });
  await record(browser, base);
  await browser.close();
} catch (error) {
  failed = true;
  console.error(error.message);
} finally {
  child.removeAllListeners('exit');
  child.kill();
}
process.exit(failed ? 1 : 0);
