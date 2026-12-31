import { caption, card, front, go, hold, makeVideo, open, tap, write } from './video-kit.mjs';
import { fake } from './video-demo.mjs';

const now = Math.floor(Date.now() / 1000);
const PLACE = 'C:\\Users\\Alex\\Code\\weather-app';
const DIFFS = {
  'src/forecast.js': [['@', '@@ -8,6 +8,11 @@ export async function forecast(city) {'], [' ', '  const found = await load(city);'], ['-', '  return found.days;'], ['+', '  return {'], ['+', '    days: found.days,'], ['+', '    hours: found.hours.slice(0, 24)'], ['+', '  };'], [' ', '}']],
  'src/hourly.js': [['@', '@@ -0,0 +1,5 @@'], ['+', 'export function hourly(hours) {'], ['+', '  return hours.map(hour => `${hour.at}: ${hour.degrees}`);'], ['+', '}']],
  'notes.txt': [['@', '@@ -1,2 +1,3 @@'], [' ', 'Things to try'], ['+', 'Ask about the radar map']]
};
const state = {
  here: false,
  branch: 'main',
  ahead: 0,
  files: [],
  locals: ['main', 'forecast'],
  commits: [
    { sha: 'c41d9a7e02b85f6613d0', summary: 'Fix the icons', author: 'Alex', time: now - 26 * 3600, unpushed: false },
    { sha: '9b02f71c4ad3e8850c1f', summary: 'Show the wind speed', author: 'Alex', time: now - 50 * 3600, unpushed: false },
    { sha: '1fe6d3085a9bc27740e2', summary: 'First version', author: 'Alex', time: now - 190 * 3600, unpushed: false }
  ]
};

async function before(page, full) {
  const status = () => !state.here ? { local: false } : {
    local: true, path: PLACE, branch: state.branch, upstream: state.branch === 'main' ? 'origin/main' : null, ahead: state.ahead, behind: 0, files: state.files, more: false,
    busy: false, merging: false, conflicts: [], last: { ...state.commits[0], parents: 1 }, stashes: 0, locals: state.locals, remotes: ['main', 'forecast'], needs: [], hasGit: true, canGit: true, usingGit: false
  };
  await fake(page, {
    gitStatus: () => status(),
    gitLocal: () => state.here ? [{ repo: full.toLowerCase(), path: PLACE, changes: state.files.length, ahead: state.ahead, behind: 0 }] : [],
    gitClone: () => { state.here = true; return { picked: true, path: PLACE }; },
    gitDiff: body => ({ lines: DIFFS[body.path] || [], binary: false, cut: false }),
    gitHistory: () => ({ commits: state.commits, more: false }),
    gitCommit: body => {
      state.files = state.files.filter(file => !body.paths.includes(file.path));
      state.commits.unshift({ sha: '7ac05be91d3f42e8b6aa', summary: body.summary, author: 'Alex', time: Math.floor(Date.now() / 1000), unpushed: true, body: body.description });
      state.ahead = 1;
      return {};
    },
    gitPush: () => { state.ahead = 0; state.commits[0].unpushed = false; return {}; },
    gitCommitDiff: body => {
      const found = state.commits.find(each => each.sha === body.sha);
      const files = [{ path: 'src/forecast.js', status: 'modified' }, { path: 'src/hourly.js', status: 'new' }];
      return body.path ? { lines: DIFFS[body.path], binary: false, cut: false } : { ...found, body: found.body || '', parents: 1, files };
    },
    gitBranchNew: body => { state.locals.push(body.name); state.branch = body.name; return {}; },
    gitFetch: () => ({}),
    gitOpen: () => ({})
  });
}

async function perform(page) {
  await card(page, 'Your repositories in AEMU', 'Bring one in, commit your work, and push it to GitHub.', 3200);
  await open(page);
  await caption(page, 'The Repo tab works with the copy of a repository that is on your PC.', 1400);
  await tap(page, page.locator('#tab-repo'));
  await page.locator('#clone-here').waitFor();
  await hold(1200);
  await caption(page, 'This one is not here yet. Clone it, and choose where it goes.');
  await go(page, page.locator('#locate-here'));
  await caption(page, 'Already have the folder? Point AEMU at it instead.', 2800);
  await tap(page, page.locator('#clone-here'));
  await page.locator('#sync-text').getByText('up to date').waitFor();
  await caption(page, 'Now it is on your PC and up to date.', 2800);

  await caption(page, 'Starting something new? Add can also make a brand new repository.');
  await tap(page, page.locator('[data-menu="add"]'));
  await hold(1600);
  await tap(page, page.locator('#menu button').getByText('New repository', { exact: true }));
  await write(page, page.locator('#new-repo-name'), 'my-next-idea');
  await caption(page, 'Name it, choose private or public, and AEMU makes it on GitHub for you.', 3800);
  await tap(page, page.locator('#new-repo-cancel'));

  state.files = [{ path: 'notes.txt', status: 'modified' }, { path: 'src/forecast.js', status: 'modified' }, { path: 'src/hourly.js', status: 'new' }];
  await page.evaluate(() => loadLocal());
  await caption(page, 'Work on your files in any editor. What you change shows up here.', 3400);
  await caption(page, 'Click a file to see exactly what changed.');
  await tap(page, page.locator('#change-list .path').getByText('src/forecast.js'));
  await hold(3000);
  await caption(page, 'Untick anything you do not want to include yet.');
  await tap(page, page.getByLabel('Include notes.txt'));
  await hold(1400);
  await caption(page, 'Say what you did, then commit.');
  await write(page, page.locator('#commit-summary'), 'Add the hourly forecast');
  await write(page, page.locator('#commit-description'), 'Shows the next 24 hours.');
  await tap(page, page.locator('#commit'));
  await page.locator('#last-commit').getByText('Committed, not pushed').waitFor();
  await caption(page, 'A commit is saved on your PC. Nothing is on GitHub until you push.', 3600);
  await caption(page, 'Changed your mind? Undo takes it back and keeps your work.');
  await go(page, page.locator('#undo-commit'));
  await hold(2600);
  await caption(page, 'Push sends it to GitHub. AEMU asks first.');
  await tap(page, page.locator('#push-now'));
  await front(page, '#ask');
  await hold(1500);
  await tap(page, page.locator('#ask-yes'));
  await front(page, 'html');
  await page.locator('#sync-text').getByText('up to date').waitFor();
  await caption(page, 'Done. If your actions run on a push, they start now.', 3400);

  await caption(page, 'History shows every commit and what was in it.');
  await tap(page, page.locator('#sub-history'));
  await tap(page, page.locator('#history-list').getByText('Add the hourly forecast'));
  await hold(3200);
  await caption(page, 'The Branch menu makes, renames, compares and merges branches.');
  await tap(page, page.locator('[data-menu="branch"]'));
  await hold(2600);
  await tap(page, page.locator('#menu button').getByText('New branch', { exact: true }));
  await front(page, '#ask');
  await write(page, page.locator('#ask-input'), 'radar-map');
  await tap(page, page.locator('#ask-yes'));
  await front(page, 'html');
  await page.locator('#sync-text').getByText('radar-map').waitFor();
  await caption(page, 'You are on the new branch, ready to work.', 3000);
  await card(page, 'AEMU', 'Build, run and watch GitHub actions from one place.', 3200);
}


await makeVideo(perform, 'AEMU-repositories', { demo: true, before });
