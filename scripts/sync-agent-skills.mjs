#!/usr/bin/env node
/**
 * Mirror the canonical agent skills in `.agents/skills/` into `.claude/skills/`, so
 * Claude Code reads exactly the same skills as OpenCode, Freebuff, Codex and Cursor.
 *
 * `.agents/skills/` is the single source of truth; nothing here edits a skill.
 * On Windows a directory junction needs no administrator rights (a plain symlink
 * can), so links are created as junctions, falling back to a recursive copy when
 * the filesystem refuses links at all.
 *
 * Every SKILL.md is validated before mirroring: each agent reads the frontmatter
 * `name` and `description` to decide when to load a skill, so a broken one is
 * skipped silently by the agent instead of failing loudly. The `name` must be
 * lowercase and hyphenated and must match its folder, and `description` must not
 * be empty.
 *
 * Usage:
 *   npm run sync:skills                        create or refresh the mirror
 *   node scripts/sync-agent-skills.mjs --check verify only, write nothing
 */
import {
  cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync,
  realpathSync, rmSync, symlinkSync, unlinkSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = join(root, '.agents', 'skills');
const targetDir = join(root, '.claude', 'skills');
const checkOnly = process.argv.includes('--check');
const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Read the YAML frontmatter fields this script cares about, without a YAML parser. */
function readFrontmatter(file) {
  const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!match) return null;
  const field = key => {
    const found = new RegExp('^' + key + ':\\s*(.+)$', 'm').exec(match[1]);
    return found ? found[1].trim().replace(/^["']|["']$/g, '') : '';
  };
  return { name: field('name'), description: field('description') };
}

/** True for a junction or symlink; false for a real directory or a missing path. */
function isLink(path) {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

/** Remove a mirror entry without ever following a link into the canonical folder. */
function remove(path) {
  if (isLink(path)) unlinkSync(path);
  else rmSync(path, { recursive: true, force: true });
}

function samePath(left, right) {
  const normalize = value => (process.platform === 'win32' ? value.toLowerCase() : value);
  return normalize(resolve(left)) === normalize(resolve(right));
}

if (!existsSync(sourceDir)) {
  console.error('No .agents/skills directory — nothing to mirror.');
  process.exit(1);
}

const skills = readdirSync(sourceDir, { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => entry.name)
  .sort();

if (skills.length === 0) {
  console.error('.agents/skills is empty — nothing to mirror.');
  process.exit(1);
}

/* --------------------------- validate frontmatter --------------------------- */

const problems = [];
const names = new Map();
for (const skill of skills) {
  const meta = readFrontmatter(join(sourceDir, skill, 'SKILL.md'));
  if (!meta) {
    problems.push(skill + ': SKILL.md is missing a YAML frontmatter block');
    continue;
  }
  if (!NAME_PATTERN.test(meta.name)) {
    problems.push(skill + ': name "' + meta.name + '" must be lowercase and hyphenated, and match its folder');
  } else if (meta.name !== skill) {
    problems.push(skill + ': name "' + meta.name + '" must match its folder name');
  }
  if (!meta.description) problems.push(skill + ': description is empty');
  if (meta.name) {
    const other = names.get(meta.name);
    if (other && other !== skill) problems.push(skill + ': name "' + meta.name + '" is also used by ' + other);
    names.set(meta.name, skill);
  }
}

if (problems.length) {
  console.error('Skill validation failed:\n  ' + problems.join('\n  '));
  process.exit(1);
}

/* ------------------------------- mirror ----------------------------------- */

if (!checkOnly) mkdirSync(targetDir, { recursive: true });

const rows = [];

// Drop mirrors whose source skill no longer exists, so no agent loads a ghost.
if (existsSync(targetDir)) {
  for (const entry of readdirSync(targetDir, { withFileTypes: true })) {
    if (skills.includes(entry.name)) continue;
    if (checkOnly) {
      rows.push([entry.name, 'stale (no source skill)']);
      continue;
    }
    remove(join(targetDir, entry.name));
    rows.push([entry.name, 'removed (skill deleted)']);
  }
}

for (const skill of skills) {
  const source = join(sourceDir, skill);
  const destination = join(targetDir, skill);
  let state = 'missing';
  if (existsSync(destination)) {
    if (isLink(destination)) {
      try {
        state = samePath(realpathSync(destination), source) ? 'linked' : 'wrong-link';
      } catch {
        state = 'broken-link';
      }
    } else {
      state = 'copy';
    }
  }

  if (state === 'linked') {
    rows.push([skill, 'ok']);
    continue;
  }
  if (checkOnly) {
    rows.push([skill, state === 'missing' ? 'missing mirror' : state === 'copy' ? 'copy, not a link' : state]);
    continue;
  }

  if (state !== 'missing') remove(destination);
  try {
    symlinkSync(source, destination, process.platform === 'win32' ? 'junction' : 'dir');
    rows.push([skill, 'linked']);
  } catch (err) {
    cpSync(source, destination, { recursive: true });
    rows.push([skill, 'copied (links unavailable: ' + err.code + ')']);
  }
}

const width = Math.max(2, ...rows.map(row => row[0].length));
for (const [skill, status] of rows) console.log('  ' + skill.padEnd(width) + '  ' + status);
console.log('\n' + String(skills.length) + ' skills' + (checkOnly ? ' checked, nothing written.' : ' mirrored into .claude/skills/.'));

const unfinished = rows.filter(([, status]) => status !== 'ok' && status !== 'linked' && !status.startsWith('removed'));
if (checkOnly && unfinished.length) {
  console.error('Mirror is out of date — run `npm run sync:skills`.');
  process.exit(1);
}
