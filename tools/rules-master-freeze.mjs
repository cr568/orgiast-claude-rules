#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isEntry } from './is-entry.mjs';

const headingPattern = /^(#{2,})\s+(.+)$/;

export function addedHeadings(diff) {
  const headings = [];
  let line = 0;
  for (const raw of diff.split(/\r?\n/)) {
    const hunk = raw.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      line = Number(hunk[1]);
      continue;
    }
    if (raw.startsWith('+++')) continue;
    if (raw.startsWith('+')) {
      const match = raw.slice(1).match(headingPattern);
      if (match) headings.push({ line, level: match[1].length, title: match[2] });
      line++;
    } else if (!raw.startsWith('-') && !raw.startsWith('diff ') && !raw.startsWith('index ')) {
      line++;
    }
  }
  return headings;
}

export function inspectAddedSections(text, headings) {
  const lines = text.split(/\r?\n/);
  return headings.flatMap(heading => {
    const start = heading.line - 1;
    let end = lines.length;
    for (let i = start + 1; i < lines.length; i++) {
      const next = lines[i].match(headingPattern);
      if (next && next[1].length <= heading.level) {
        end = i;
        break;
      }
    }
    return /R-\d{3}/.test(lines.slice(start, end).join('\n')) ? [] : [heading];
  });
}

function defaultGetDiff(base, cwd) {
  return execFileSync('git', ['diff', '--unified=0', `${base}...HEAD`, '--', 'RULES-MASTER.md'], {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
}

export async function main(args = process.argv.slice(2), {
  cwd = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
  env = process.env,
  getDiff = defaultGetDiff,
  readFile = file => fs.readFileSync(file, 'utf8'),
  log = console.log,
  error = console.error,
} = {}) {
  if (!args.includes('--check') || args.some(arg => !['--check', '--json'].includes(arg))) {
    error('使い方: node tools/rules-master-freeze.mjs --check [--json]');
    return 1;
  }
  const json = args.includes('--json');
  const candidates = [...new Set([env.FREEZE_BASE_REF, 'origin/main', 'HEAD~1'].filter(Boolean))];
  let diff;
  let base;
  for (const candidate of candidates) {
    try {
      diff = await getDiff(candidate, cwd);
      base = candidate;
      break;
    } catch {}
  }
  if (diff === undefined) {
    const result = { ok: true, skipped: true, message: 'git で比較できないため検査を省略しました。' };
    log(json ? JSON.stringify(result) : result.message);
    return 0;
  }
  const headings = addedHeadings(diff);
  const violations = inspectAddedSections(readFile(path.join(cwd, 'RULES-MASTER.md')), headings);
  const result = { ok: violations.length === 0, skipped: false, base, addedHeadings: headings.length, violations };
  if (json) log(JSON.stringify(result));
  else if (!violations.length) log(`rules-master-freeze: OK（追加見出し ${headings.length}件、基準 ${base}）`);
  else {
    for (const item of violations) error(`RULES-MASTER.md:${item.line} ${item.title}（作戦ボードの R番号引用なし）`);
    error(`rules-master-freeze: 不合格（${violations.length}件）`);
  }
  return violations.length ? 2 : 0;
}

if (isEntry(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
