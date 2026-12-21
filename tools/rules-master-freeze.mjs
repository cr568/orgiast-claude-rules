#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { isEntry } from './is-entry.mjs';

const repoRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const file = 'RULES-MASTER.md';

export function getDiff({ cwd = repoRoot, env = process.env, git = execFileSync } = {}) {
  const run = args => git('git', args, {
    cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 32 * 1024 * 1024,
  });
  // push イベントの origin/ は参照ではなく、base_ref が空の印。
  const requested = env.FREEZE_BASE_REF?.trim();
  const refs = [...new Set([requested === 'origin/' ? '' : requested, 'origin/main', 'HEAD~1'].filter(Boolean))];
  for (const base of refs) {
    try { run(['rev-parse', '--verify', '--end-of-options', `${base}^{commit}`]); }
    catch { continue; }
    return { base, diff: run(['diff', '--unified=0', `${base}...HEAD`, '--', file]) };
  }
  throw new Error('比較元を解決できません');
}

export function checkAddedSections(diff, text) {
  const lines = text.split(/\r?\n/);
  const violations = [];
  let line = 0;
  let added = 0;
  for (const entry of diff.split(/\r?\n/)) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(entry);
    if (hunk) { line = Number(hunk[1]); continue; }
    if (!line || entry.startsWith('\\')) continue;
    if (entry.startsWith('+')) {
      const heading = /^(#{2,})\s+(.*)$/.exec(entry.slice(1));
      if (heading) {
        added++;
        // 差分の行番号を使い、同名見出しの別の節を誤って参照しない。
        if (lines[line - 1] !== entry.slice(1)) throw new Error('差分と正本の行が一致しません');
        let end = line;
        while (end < lines.length) {
          const next = /^(#+)\s/.exec(lines[end]);
          if (next && next[1].length <= heading[1].length) break;
          end++;
        }
        if (!/R-\d{3}/.test(lines.slice(line, end).join('\n'))) {
          violations.push({ file, line, heading: heading[2] });
        }
      }
      line++;
    } else if (entry.startsWith(' ')) line++;
  }
  return { added, violations };
}

export async function main(args = process.argv.slice(2), {
  cwd = repoRoot, env = process.env, diff = getDiff,
  read = fs.readFileSync, log = console.log,
} = {}) {
  if (!args.includes('--check') || args.some(arg => !['--check', '--json'].includes(arg))) {
    log('使い方: node tools/rules-master-freeze.mjs --check [--json]');
    return 1;
  }
  const output = result => log(args.includes('--json') ? JSON.stringify(result) : result.message);
  let comparison;
  try { comparison = await diff({ cwd, env }); }
  catch {
    output({ skipped: true, violations: [], message: '比較できないため検査を省略' });
    return 0;
  }
  try {
    const result = checkAddedSections(comparison.diff, await read(path.join(cwd, file), 'utf8'));
    output({ ...result, base: comparison.base, skipped: false,
      message: result.violations.length
        ? `作戦ボードのR番号がない追加節: ${result.violations.length}件\n` + result.violations.map(v => `${v.file}:${v.line}: ${v.heading}`).join('\n')
        : `正本の凍結検査: 合格（追加見出し${result.added}件、違反0件）`,
    });
    return result.violations.length ? 2 : 0;
  } catch {
    output({ error: true, message: '正本の読み取りまたは差分との照合に失敗しました' });
    return 1;
  }
}

if (isEntry(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
