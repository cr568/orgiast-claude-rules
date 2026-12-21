import test from 'node:test';
import assert from 'node:assert/strict';
import { main, getDiff } from './rules-master-freeze.mjs';

async function check(text, patch, args = ['--check']) {
  const output = [];
  const code = await main(args, {
    diff: () => ({ base: 'origin/main', diff: patch }), read: () => text,
    log: s => output.push(s),
  });
  return { code, output: output.join('\n') };
}
const added = text => `@@ -0,0 +1,${text.split('\n').length} @@\n` + text.split('\n').map(line => '+' + line).join('\n');

test('R番号の引用がある追加節は合格', async () => {
  const text = '## 新しい節\n作戦ボード R-049 を参照';
  assert.equal((await check(text, added(text))).code, 0);
});

test('R番号のない追加節は行番号と見出し名を出してexit 2', async () => {
  const text = '## 新しい節\n引用なし';
  const result = await check(text, added(text));
  assert.equal(result.code, 2);
  assert.match(result.output, /RULES-MASTER.md:1: 新しい節/);
});

test('見出し以外の追加と削除だけの差分は合格', async () => {
  assert.equal((await check('## 既存\n追記', '@@ -2 +2 @@\n-旧本文\n+追記')).code, 0);
  assert.equal((await check('', '@@ -1,2 +0,0 @@\n-## 削除\n-本文')).code, 0);
  assert.equal((await check('## 既存', '')).code, 0);
});

test('gitが使えなければ省略して合格', async () => {
  const output = [];
  assert.equal(await main(['--check'], {
    diff: () => { throw new Error('git unavailable'); },
    read: () => assert.fail('省略時は正本を読まない'), log: s => output.push(s),
  }), 0);
  assert.match(output[0], /比較できないため検査を省略/);
});

test('子節の引用を含め、同レベル・上位見出し以降の引用は含めない', async () => {
  for (const boundary of ['## 次', '# 次']) {
    const text = `## 親\n### 子\n本文\n${boundary}\nR-001`;
    const result = await check(text, added(text), ['--check', '--json']);
    assert.equal(result.code, 2);
    assert.deepEqual(JSON.parse(result.output).violations.map(v => v.heading), ['親', '子']);
  }
  const text = '## 親\n### 子\nR-001';
  assert.equal((await check(text, added(text))).code, 0);
});

test('同名見出しを差分の行番号で区別しCRLF・複数hunkを扱う', async () => {
  const text = '## 同名\r\nR-001\r\n## 同名\r\n引用なし\r\n## 別節\r\n本文';
  const patch = '--- a/RULES-MASTER.md\n+++ b/RULES-MASTER.md\n@@ -2,0 +3,2 @@\n+## 同名\n+引用なし\n@@ -3,0 +5,2 @@\n+## 別節\n+本文\n\\ No newline at end of file';
  const result = await check(text, patch, ['--check', '--json']);
  assert.equal(result.code, 2);
  assert.deepEqual(JSON.parse(result.output).violations, [
    { file: 'RULES-MASTER.md', line: 3, heading: '同名' },
    { file: 'RULES-MASTER.md', line: 5, heading: '別節' },
  ]);
});

test('見出し自身のR番号は本文の引用の代わりにならない', async () => {
  const text = '## R-001 新設\n本文だけ';
  assert.equal((await check(text, added(text))).code, 2);
});

test('読み取り失敗と差分不一致は省略扱いにしない', async () => {
  assert.equal(await main(['--check'], {
    diff: () => ({ diff: '' }), read: () => { throw new Error('read error'); }, log: () => {},
  }), 1);
  assert.equal((await check('## 別', added('## 新設'))).code, 1);
});

test('比較元の優先順位・push時のorigin/・git diff引数', () => {
  for (const [requested, valid, expected] of [
    ['origin/release', ['origin/release'], 'origin/release'],
    ['', ['origin/main'], 'origin/main'],
    ['origin/', ['origin/main'], 'origin/main'],
    ['missing', ['HEAD~1'], 'HEAD~1'],
  ]) {
    const calls = [];
    const result = getDiff({ cwd: '/repo', env: { FREEZE_BASE_REF: requested },
      git: (command, args, options) => {
        calls.push(args);
        assert.equal(command, 'git');
        assert.equal(options.cwd, '/repo');
        if (args[0] === 'rev-parse' && !valid.some(ref => args.at(-1) === `${ref}^{commit}`)) throw new Error('bad ref');
        return args[0] === 'diff' ? 'patch' : 'sha';
      },
    });
    assert.deepEqual(result, { base: expected, diff: 'patch' });
    assert.deepEqual(calls.at(-1), ['diff', '--unified=0', `${expected}...HEAD`, '--', 'RULES-MASTER.md']);
    assert.ok(!calls.some(args => args.includes('origin/^{commit}')));
  }
});

test('参照解決またはdiffのgit失敗は呼び出し側に伝える', () => {
  assert.throws(() => getDiff({ env: {}, git: () => { throw new Error('git missing'); } }));
  assert.throws(() => getDiff({ env: {}, git: (_, args) => {
    if (args[0] === 'diff') throw new Error('no merge base');
    return 'sha';
  } }), /no merge base/);
});

test('不正な引数を拒否する', async () => {
  assert.equal(await main(['--unknown'], { log: () => {} }), 1);
});
