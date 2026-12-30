import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [version, updates] = process.argv.slice(2);

if (!/^\d+\.\d+\.\d+$/.test(version || '')) {
  console.error('Give the version as three numbers, such as 0.1.42.');
  process.exit(1);
}

const file = join(root, 'src-tauri', 'tauri.conf.json');
const config = JSON.parse(readFileSync(file, 'utf8'));
config.version = version;
config.bundle = config.bundle || {};
if (updates === 'true') config.bundle.createUpdaterArtifacts = true;
else delete config.bundle.createUpdaterArtifacts;
writeFileSync(file, JSON.stringify(config, null, 2) + '\n');
console.log(`AEMU ${version}${updates === 'true' ? ', with signed update files' : ''}`);
