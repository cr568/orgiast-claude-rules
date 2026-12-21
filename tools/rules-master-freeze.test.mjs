import test from 'node:test';
import assert from 'node:assert/strict';
import { main } from './rules-master-freeze.mjs';

function fixture({ diff = '', master = '', failGit = false } = {}) {
  const output = [], errors = [];
  const options = {
    env: { FREEZE_BASE_REF: 'test-base' },
    getDiff: async () => {
      if (failGit) throw new Error('git unavailable');
      return diff;
    },
    readFile: () => master,
    log: value => output.push(value),
    error: value => errors.push(value),
  };
  return { output, errors, run: (...args) => main(['--check', ...args], options) };
}

test('R番号の引用がある追加節は合格', async () => {
  const f = fixture({
    diff: '@@ -0,0 +1,2 @@\n+## 新しい決まり\n+> 作戦ボード「決まり」R-050 を参照',
    master: '## 新しい決まり\n> 作戦ボード「決まり」R-050 を参照\n',
  });
  assert.equal(await f.run(), 0);
  assert.match(f.output[0], /OK/);
});

test('R番号の引用がない追加節は見出し名を出して不合格', async () => {
  const f = fixture({
    diff: '@@ -0,0 +1,2 @@\n+## 引用なしの決まり\n+本文',
    master: '## 引用なしの決まり\n本文\n',
  });
  assert.equal(await f.run(), 2);
  assert.match(f.errors.join('\n'), /引用なしの決まり/);
});

test('追加節がない差分は合格', async () => {
  const f = fixture({ diff: '@@ -1 +1 @@\n-本文\n+修正文', master: '# 正本\n修正文\n' });
  assert.equal(await f.run(), 0);
});

test('gitが使えない場合は省略メッセージを出して合格', async () => {
  const f = fixture({ failGit: true });
  assert.equal(await f.run(), 0);
  assert.match(f.output[0], /比較できないため検査を省略/);
});
