import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const ago = hours => new Date(Date.now() - hours * 3600000).toISOString();
const WORKFLOW = 'name: Build\non:\n  workflow_dispatch:\n    inputs:\n      stage:\n        description: Where it goes\n        type: choice\n        default: test\n        options: [test, live]\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo hi\n';

export async function demoWorld() {
  const me = 'alexdemo';
  const vault = { secrets: [{ name: 'DEPLOY_KEY', updated_at: ago(400) }], variables: [{ name: 'REGION', value: 'us-east', updated_at: ago(300) }], places: ['production'], placeSecrets: [] };
  const names = [['weather-app', false], ['weather-site', false], ['notes-cli', true]];
  const repo = ([name, hidden]) => ({ id: name.length, name, full_name: `${me}/${name}`, owner: { login: me, type: 'User' }, private: hidden, default_branch: 'main', html_url: `https://github.com/${me}/${name}`, permissions: { push: true, admin: true }, pushed_at: ago(5) });
  const flows = [{ id: 1, name: 'Build', path: '.github/workflows/build.yml', state: 'active' }, { id: 2, name: 'Deploy', path: '.github/workflows/deploy.yml', state: 'active' }, { id: 3, name: 'Tests', path: '.github/workflows/tests.yml', state: 'active' }];
  const runs = [['Add the hourly forecast', 'Tests', 'success', 2], ['Build 42', 'Build', 'success', 5], ['Fix the icons', 'Tests', 'failure', 26], ['Build 41', 'Build', 'success', 30], ['Deploy to live', 'Deploy', 'success', 49]]
    .map(([title, name, conclusion, hours], at) => ({ id: 900 - at, display_title: title, name, status: 'completed', conclusion, head_branch: 'main', event: 'push', created_at: ago(hours), updated_at: ago(hours), html_url: `https://github.com/${me}/weather-app` }));
  const builds = [901, 899, 897].map(run => ({ id: run * 10, name: 'weather-app', size_in_bytes: 5400000, expired: false, created_at: ago(5), workflow_run: { id: run - 2 } }));
  const answer = (method, path, body) => {
    const bare = path.split('?')[0];
    if (bare === '/user') return { login: me, id: 1, name: 'Alex', avatar_url: '', plan: { name: 'free' } };
    if (bare === '/user/orgs') return [];
    if (bare === '/user/repos') return /page=1(&|$)/.test(path) ? names.map(repo) : [];
    if (/billing\/usage/.test(bare)) return { usageItems: [] };
    const found = /^\/repos\/[^/]+\/([^/]+)(.*)$/.exec(bare);
    if (!found) return [];
    const rest = found[2];
    if (rest === '') return repo(names.find(([name]) => name === found[1]) || names[0]);
    if (rest === '/branches') return [{ name: 'main' }, { name: 'forecast' }];
    if (rest === '/actions/workflows') return { workflows: flows };
    if (/\/actions\/(workflows\/\d+\/)?runs$/.test(rest)) return { workflow_runs: runs };
    if (rest === '/actions/artifacts') return { artifacts: builds };
    if (/\/contents\/\.github\/workflows\//.test(rest)) return { content: Buffer.from(WORKFLOW).toString('base64'), sha: 'a' };
    if (rest === '/contents') return [{ name: 'package.json', type: 'file' }, { name: 'src', type: 'dir' }];
    if (/\/secrets\/public-key$/.test(rest)) return { key_id: '1', key: Buffer.alloc(32, 9).toString('base64') };
    const place = /^\/environments\//.test(rest);
    const named = /\/(secrets|variables)\/([^/]+)$/.exec(rest);
    if (named && method === 'PUT') {
      const list = place ? vault.placeSecrets : vault.secrets;
      list.push({ name: named[2], updated_at: new Date().toISOString() });
      return {};
    }
    if (named && method === 'PATCH') {
      const old = vault.variables.find(each => each.name === named[2]);
      if (!old) return null;
      old.value = body.value;
      return {};
    }
    if (/\/variables$/.test(rest) && method === 'POST') {
      vault.variables.push({ name: body.name, value: body.value, updated_at: new Date().toISOString() });
      return {};
    }
    if (/\/secrets$/.test(rest)) return { secrets: place ? vault.placeSecrets : vault.secrets };
    if (/\/variables$/.test(rest)) return { variables: place ? [] : vault.variables };
    if (named) return null;
    if (rest === '/environments') return { environments: vault.places.map(name => ({ name })) };
    return [];
  };
  const heard = [];
  const server = http.createServer((ask, reply) => {
    let text = '';
    ask.on('data', part => { text += part; });
    ask.on('end', () => {
      reply.setHeader('content-type', 'application/json');
      if (ask.url.startsWith('/inbox')) {
        heard.push(text);
        return reply.end('ok');
      }
      let body = {};
      try { body = JSON.parse(text || '{}'); } catch (error) {}
      const made = answer(ask.method, ask.url, body);
      if (made === null) {
        reply.statusCode = 404;
        return reply.end('{"message":"Not Found"}');
      }
      reply.end(JSON.stringify(made));
    });
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const address = `http://127.0.0.1:${server.address().port}`;
  const home = mkdtempSync(join(tmpdir(), 'aemu-video-'));
  return { me, repo: `${me}/weather-app`, address, heard, home, env: { AEMU_TEST_API: address, AEMU_HOME: home }, close: () => { server.close(); try { rmSync(home, { recursive: true, force: true }); } catch (error) {} } };
}

export async function fake(page, ops) {
  await page.route(/\/api\/[A-Za-z]+$/, async route => {
    const name = route.request().url().split('/').pop();
    const work = ops[name];
    if (!work) return route.fallback();
    let body = {};
    try { body = route.request().postDataJSON() || {}; } catch (error) {}
    const made = await work(body, route);
    if (made === undefined) return route.fallback();
    if (made && made.error) return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify(made) });
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(made) });
  });
}

const mine = JSON.stringify(homedir()).slice(1, -1);
const hide = text => text.split(mine).join('C:\\\\Users\\\\Alex');

export async function someoneElse(page) {
  await page.route(/\/api\/[A-Za-z]+$/, async route => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, body: hide(await answer.text()) });
  });
}

export async function moved(page, shown, real) {
  await page.route(/\/api\/[A-Za-z]+$/, async route => {
    const sent = route.request().postData() || '';
    const answer = await route.fetch({ postData: sent.split(shown).join(real) });
    await route.fulfill({ response: answer, body: hide((await answer.text()).split(real).join(shown)) });
  });
}

export async function terminal(page, title, lines, pace, hold) {
  await page.evaluate(name => {
    let box = document.getElementById('demo-term');
    if (box) box.remove();
    box = document.createElement('div');
    box.id = 'demo-term';
    box.style.cssText = 'position:fixed;z-index:99990;inset:0;display:grid;place-items:center;background:#0b0e15;opacity:0;transition:opacity .35s';
    box.innerHTML = '<div style="width:88%;height:76%;margin-bottom:5%;border:1px solid #3a4252;border-radius:12px;background:#0c1016;box-shadow:0 20px 60px rgba(0,0,0,.6);display:flex;flex-direction:column;overflow:hidden"><div style="padding:9px 16px;border-bottom:1px solid #262c38;color:#9aa4b8;font:600 13px Segoe UI,system-ui,sans-serif"></div><pre style="flex:1;margin:0;padding:14px 18px;overflow:hidden;color:#d7dde8;font:14px/1.55 Consolas,Cascadia Mono,DejaVu Sans Mono,monospace;white-space:pre-wrap;overflow-wrap:anywhere;background:none;border:0"></pre></div>';
    box.firstElementChild.firstElementChild.textContent = name;
    document.documentElement.append(box);
    requestAnimationFrame(() => { box.style.opacity = '1'; });
  }, title);
  await hold(500);
  for (const line of lines) {
    if (line.wait) {
      await hold(line.wait);
      continue;
    }
    if (line.say) {
      await line.say();
      continue;
    }
    const type = line.type;
    await page.evaluate(async ([text, typed, mark, speed, tone]) => {
      const out = document.querySelector('#demo-term pre');
      const row = document.createElement('div');
      out.append(row);
      if (typed) {
        const lead = document.createElement('span');
        lead.textContent = mark;
        lead.style.color = '#4fc38a';
        const words = document.createElement('span');
        words.style.color = '#fff';
        row.append(lead, words);
        for (const letter of text) {
          words.textContent += letter;
          out.scrollTop = out.scrollHeight;
          await new Promise(done => setTimeout(done, 26 / speed));
        }
      } else {
        row.textContent = text;
        row.style.color = tone || '#aab3c5';
      }
      out.scrollTop = out.scrollHeight;
    }, [type !== undefined ? type : line.out, type !== undefined, line.mark || '$ ', pace, line.tone || '']);
    await hold(type !== undefined ? 450 : 90);
  }
}

export async function terminalAway(page, hold) {
  await page.evaluate(() => { const box = document.getElementById('demo-term'); if (box) { box.style.opacity = '0'; setTimeout(() => box.remove(), 400); } });
  await hold(500);
}

export async function board(page, title, rows, at) {
  await page.evaluate(([name, list, now]) => {
    let box = document.getElementById('demo-board');
    if (!box) {
      box = document.createElement('div');
      box.id = 'demo-board';
      box.style.cssText = 'position:fixed;z-index:99980;inset:0;padding:34px 70px;background:#0b0e15;color:#fff;font-family:Segoe UI,system-ui,sans-serif;opacity:0;transition:opacity .35s';
      document.documentElement.append(box);
      requestAnimationFrame(() => { box.style.opacity = '1'; });
    }
    box.replaceChildren();
    const head = document.createElement('h1');
    head.textContent = name;
    head.style.cssText = 'margin:0 0 18px;font-size:27px';
    box.append(head);
    list.forEach((row, index) => {
      const on = index === now;
      const line = document.createElement('div');
      line.style.cssText = `display:grid;grid-template-columns:34px 1fr;gap:12px;align-items:start;margin:7px 0;padding:${on ? '13px 16px' : '7px 16px'};border-radius:10px;border:1px solid ${on ? '#4f8cff' : '#222938'};background:${on ? '#131c30' : 'transparent'};opacity:${index > now ? 0.45 : 1};transition:all .3s`;
      const dot = document.createElement('div');
      dot.textContent = index < now ? '\u2713' : String(index + 1);
      dot.style.cssText = `width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font-size:14px;font-weight:700;background:${index < now ? '#2f8f5f' : on ? '#4f8cff' : '#2a3142'}`;
      const text = document.createElement('div');
      const top = document.createElement('div');
      top.textContent = row.head;
      top.style.cssText = `font-size:${on ? 19 : 16}px;font-weight:600;line-height:26px`;
      text.append(top);
      if (on && row.values) {
        const values = document.createElement('div');
        values.style.cssText = 'display:grid;grid-template-columns:max-content 1fr;gap:6px 16px;margin-top:9px';
        for (const [label, value] of row.values) {
          const left = document.createElement('div');
          left.textContent = label;
          left.style.cssText = 'color:#a9b4c9;font-size:15px;line-height:28px';
          const right = document.createElement('code');
          right.textContent = value;
          right.style.cssText = 'font:15px/28px Consolas,Cascadia Mono,DejaVu Sans Mono,monospace;color:#fff;background:#0a0d13;border:1px solid #2a3142;border-radius:6px;padding:0 10px;overflow-wrap:anywhere;justify-self:start';
          values.append(left, right);
        }
        text.append(values);
      }
      if (on && row.note) {
        const note = document.createElement('div');
        note.textContent = row.note;
        note.style.cssText = 'margin-top:8px;color:#a9b4c9;font-size:15px;line-height:1.45';
        text.append(note);
      }
      line.append(dot, text);
      box.append(line);
    });
  }, [title, rows, at]);
}

export async function boardAway(page, hold) {
  await page.evaluate(() => { const box = document.getElementById('demo-board'); if (box) { box.style.opacity = '0'; setTimeout(() => box.remove(), 400); } });
  await hold(500);
}
