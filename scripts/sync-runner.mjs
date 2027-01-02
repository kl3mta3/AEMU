import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const check = args.includes('--check');
const given = args.find((a) => !a.startsWith('--')) || process.env.AEMU_RUNNER_DIR || 'runner';
const target = resolve(root, given);

const files = [
    ['src-tauri/src/core.rs', 'engine/src/core.rs'],
    ['src-tauri/src/db.rs', 'engine/src/db.rs'],
    ['src-tauri/src/dialogs.rs', 'engine/src/dialogs.rs'],
    ['src-tauri/src/git.rs', 'engine/src/git.rs'],
    ['src-tauri/src/notify.rs', 'engine/src/notify.rs'],
    ['src-tauri/src/remote.rs', 'engine/src/remote.rs'],
    ['src-tauri/src/schedule.rs', 'engine/src/schedule.rs'],
    ['workflows/aemu-session.yml', 'workflows/aemu-session.yml'],
    ['workflows/aemu_stream.py', 'workflows/aemu_stream.py'],
    ['assets/email-banner.jpg', 'assets/email-banner.jpg'],
];

if (!existsSync(join(target, 'Cargo.toml'))) {
    console.log(`No AEMU runner folder at ${target}. Nothing copied.`);
    process.exit(check ? 1 : 0);
}

const secretLine = /const OAUTH_SECRET: &str = env!\("AEMU_OAUTH_SECRET"\);/;

function forRunner(from, bytes) {
    if (from !== 'src-tauri/src/core.rs') return bytes;
    const text = bytes.toString('utf8');
    if (!secretLine.test(text)) {
        console.log('The client secret line was not found in core.rs, so nothing was copied. Fix scripts/sync-runner.mjs first.');
        process.exit(1);
    }
    return Buffer.from(text.replace(secretLine, 'const OAUTH_SECRET: &str = "";'), 'utf8');
}

let stale = 0;
for (const [from, to] of files) {
    const copy = join(target, to);
    const wanted = forRunner(from, readFileSync(join(root, from)));
    const same = existsSync(copy) && wanted.equals(readFileSync(copy));
    if (same) continue;
    stale += 1;
    if (check) {
        console.log(`Out of date: ${to}`);
    } else {
        mkdirSync(dirname(copy), { recursive: true });
        writeFileSync(copy, wanted);
        console.log(`Copied ${from} to ${to}`);
    }
}

if (check && stale) {
    console.log(`${stale} file(s) in ${target} differ from the app. Run: npm run sync-runner`);
    process.exit(1);
}
console.log(check ? `The runner folder at ${target} matches the app.` : `The runner folder at ${target} is up to date.`);
