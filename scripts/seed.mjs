import { readFileSync } from 'node:fs';

const base = process.env.LEARNOVA_URL ?? 'http://127.0.0.1:8787';

function readVars(path = '.dev.vars') {
  try {
    return Object.fromEntries(readFileSync(path, 'utf8')
      .split(/\r?\n/)
      .filter(line => line && !line.trim().startsWith('#') && line.includes('='))
      .map(line => [line.slice(0, line.indexOf('=')).trim(), line.slice(line.indexOf('=') + 1).trim()]));
  } catch {
    return {};
  }
}

const vars = { ...readVars(), ...process.env };
if (!vars.SEED_TOKEN) {
  console.error('SEED_TOKEN is missing. Add it to .dev.vars or the environment.');
  process.exit(1);
}

const response = await fetch(base + '/api/dev/seed', { method: 'POST', headers: { 'x-seed-token': vars.SEED_TOKEN } });
const text = await response.text();
console.log(response.status, text);
process.exit(response.ok ? 0 : 1);
