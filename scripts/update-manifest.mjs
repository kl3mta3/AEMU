import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const given = name => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : '';
};
const every = name => args.flatMap((arg, at) => (arg === `--${name}` ? [args[at + 1]] : []));

const version = given('version');
const base = given('base').replace(/\/+$/, '');
const file = given('file');
const notes = given('notes');
const check = args.includes('--check');

if (!/^\d+\.\d+\.\d+$/.test(version) || !base || !file) {
  console.error('Usage: update-manifest.mjs --version 0.1.42 --base <release download address> --file latest.json [--notes changelog.md] --add <keys>=<asset name>=<signature file> [--check]');
  process.exit(1);
}

let manifest = {};
if (existsSync(file)) {
  try {
    manifest = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    manifest = {};
  }
}
if (manifest.version !== version) manifest = { version, platforms: {} };
manifest.platforms = manifest.platforms || {};
if (!manifest.pub_date) manifest.pub_date = new Date().toISOString();
if (notes && existsSync(notes)) manifest.notes = readFileSync(notes, 'utf8').slice(0, 6000);
if (manifest.notes === undefined) manifest.notes = '';

let missing = false;
for (const entry of every('add')) {
  const [keys, asset, signatureFile] = entry.split('=');
  if (!keys || !asset || !signatureFile || !existsSync(signatureFile)) {
    console.error(`The signature file for ${asset || entry} was not found.`);
    process.exit(1);
  }
  const signature = readFileSync(signatureFile, 'utf8').trim();
  const url = `${base}/${asset}`;
  for (const key of keys.split(',')) {
    const had = manifest.platforms[key];
    if (!had || had.signature !== signature || had.url !== url) missing = true;
    if (!check) manifest.platforms[key] = { signature, url };
  }
}

if (check) process.exit(missing ? 1 : 0);
writeFileSync(file, JSON.stringify(manifest, null, 2) + '\n');
console.log(`latest.json is for AEMU ${version}: ${Object.keys(manifest.platforms).join(', ')}`);
