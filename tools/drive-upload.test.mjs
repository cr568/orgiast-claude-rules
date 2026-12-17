import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs, driveViewUrl, mimeFor, buildMultipartBody, resolveAs, uploadPlan, uploadedFileUrl, upload } from './drive-upload.mjs';

test('parseArgs: 必須と任意引数', () => {
  assert.deepEqual(parseArgs(['--file', 'a.pdf', '--folder', 'F1', '--name', 'x.pdf', '--as', 'u@e.jp']), { file: 'a.pdf', folder: 'F1', name: 'x.pdf', as: 'u@e.jp' });
  assert.throws(() => parseArgs(['--folder', 'F1']), /--file/);
  assert.throws(() => parseArgs(['--file', 'a']), /--folder.*--file-id/);
  assert.throws(() => parseArgs(['--file', 'a', '--folder']), /missing value/);
  assert.throws(() => parseArgs(['--bogus', '1']), /unknown option/);
  assert.equal(parseArgs(['--file', 'a.xlsx', '--folder', 'F1', '--keep-format'])['keep-format'], true);
  // --file-id があれば --folder 不要
  assert.deepEqual(parseArgs(['--file', 'a.pdf', '--file-id', 'F1']), { file: 'a.pdf', 'file-id': 'F1' });
  assert.throws(() => parseArgs(['--file', 'a.pdf', '--bogus', 'x']), /unknown option/);
});

test('uploadPlan: Office/CSV は Google 形式へ変換し、拡張子を外す', () => {
  const cases = [
    ['a.xlsx', 'application/vnd.google-apps.spreadsheet'], ['a.xls', 'application/vnd.google-apps.spreadsheet'], ['a.csv', 'application/vnd.google-apps.spreadsheet'],
    ['a.docx', 'application/vnd.google-apps.document'], ['a.doc', 'application/vnd.google-apps.document'],
    ['a.pptx', 'application/vnd.google-apps.presentation'], ['a.ppt', 'application/vnd.google-apps.presentation'],
  ];
  for (const [file, expected] of cases) {
    const plan = uploadPlan(file);
    assert.equal(plan.metadata.mimeType, expected, file);
    assert.equal(plan.metadata.name, 'a', file);
    assert.equal(plan.converted, true, file);
  }
});

test('uploadPlan: --keep-format と非 Office は変換しない', () => {
  const kept = uploadPlan('a.xlsx', '納品.xlsx', true);
  assert.deepEqual(kept.metadata, { name: '納品.xlsx' });
  assert.equal(kept.converted, false);
  const pdf = uploadPlan('a.pdf');
  assert.deepEqual(pdf.metadata, { name: 'a.pdf' });
  assert.equal(pdf.converted, false);
});

test('uploadedFileUrl: Google 形式ごとの編集 URL に authuser を付ける', () => {
  assert.equal(uploadedFileUrl('ID1', 'application/vnd.google-apps.spreadsheet', 'u@e.jp'), 'https://docs.google.com/spreadsheets/d/ID1/edit?authuser=u%40e.jp');
  assert.equal(uploadedFileUrl('ID2', 'application/vnd.google-apps.document', 'u@e.jp'), 'https://docs.google.com/document/d/ID2/edit?authuser=u%40e.jp');
  assert.equal(uploadedFileUrl('ID3', 'application/vnd.google-apps.presentation', 'u@e.jp'), 'https://docs.google.com/presentation/d/ID3/edit?authuser=u%40e.jp');
});

test('driveViewUrl: authuser 付き', () => {
  assert.equal(driveViewUrl('ID1', 'u@e.jp'), 'https://drive.google.com/file/d/ID1/view?authuser=u%40e.jp');
});

test('mimeFor と multipart 本文', () => {
  assert.equal(mimeFor('a.PDF'), 'application/pdf');
  assert.equal(mimeFor('a.unknown'), 'application/octet-stream');
  const body = buildMultipartBody({ metadata: { name: 'a', parents: ['F'] }, content: Buffer.from('xyz'), mimeType: 'text/plain', boundary: 'B' }).toString();
  assert.match(body, /^--B\r\nContent-Type: application\/json/);
  assert.match(body, /xyz\r\n--B--$/);
});

test('resolveAs: --as > 環境変数 > git config、全部無ければエラー', () => {
  assert.equal(resolveAs({ as: 'a@x.jp' }, {}, () => 'g@x.jp'), 'a@x.jp');
  assert.equal(resolveAs({}, { GOOGLE_IMPERSONATE: 'e@x.jp' }, () => 'g@x.jp'), 'e@x.jp');
  assert.equal(resolveAs({}, {}, () => 'g@x.jp'), 'g@x.jp');
  assert.throws(() => resolveAs({}, {}, () => ''), /impersonate/);
});

// upload の結合テスト — 依存注入した driveApi/findByTitle でモックする
const GBR_FOLDER = '1EP6VG3SCbL8ftslzV4079OHhFzpP-OVi';

test('(a) gb-reports: 同名0件→POST作成', async () => {
  const apiCalls = [];
  const mockApi = async (_token, url, opts) => {
    apiCalls.push({ method: opts?.method, url });
    return { json: async () => ({ id: 'new-id', name: 'test.md', mimeType: 'text/plain' }) };
  };
  const mockFind = async () => [];

  const result = await upload({
    file: 'test.md', folder: GBR_FOLDER, as: 'u@e.jp',
    _driveApi: mockApi, _findByTitle: mockFind,
    _readFileSync: () => Buffer.from('content'),
    _getDriveToken: async () => 'mock-token',
    _ensureKimEditor: async () => {},
    _workspaceUrl: (url) => url,
  });

  assert.equal(result.mode, 'created');
  assert.equal(result.id, 'new-id');
  assert.equal(apiCalls.length, 1);
  assert.equal(apiCalls[0].method, 'POST');
});

test('(b) gb-reports: 同名1件→PATCH・POSTしない', async () => {
  const apiCalls = [];
  const mockApi = async (_token, url, opts) => {
    apiCalls.push({ method: opts?.method, url });
    return { json: async () => ({ id: 'existing-id', name: 'test.md', mimeType: 'text/plain' }) };
  };
  const mockFind = async () => [{ id: 'existing-id', name: 'test.md' }];

  const result = await upload({
    file: 'test.md', folder: GBR_FOLDER, as: 'u@e.jp',
    _driveApi: mockApi, _findByTitle: mockFind,
    _readFileSync: () => Buffer.from('content'),
    _getDriveToken: async () => 'mock-token',
    _ensureKimEditor: async () => {},
    _workspaceUrl: (url) => url,
  });

  assert.equal(result.mode, 'updated');
  assert.equal(result.id, 'existing-id');
  assert.equal(apiCalls.length, 1);
  assert.equal(apiCalls[0].method, 'PATCH');
  assert.match(apiCalls[0].url, /existing-id/);
  assert.equal(result.duplicates, undefined);
});

test('(c) gb-reports: 同名3件→最新をPATCH・duplicatesに3件・削除系呼び出しなし', async () => {
  const apiCalls = [];
  const mockApi = async (_token, url, opts) => {
    apiCalls.push({ method: opts?.method, url });
    return { json: async () => ({ id: 'latest-id', name: 'test.md', mimeType: 'text/plain' }) };
  };
  const mockFind = async () => [
    { id: 'latest-id', name: 'test.md', modifiedTime: '2026-12-18T10:00:00Z' },
    { id: 'mid-id', name: 'test.md', modifiedTime: '2026-12-17T10:00:00Z' },
    { id: 'old-id', name: 'test.md', modifiedTime: '2026-12-16T10:00:00Z' },
  ];

  const result = await upload({
    file: 'test.md', folder: GBR_FOLDER, as: 'u@e.jp',
    _driveApi: mockApi, _findByTitle: mockFind,
    _readFileSync: () => Buffer.from('content'),
    _getDriveToken: async () => 'mock-token',
    _ensureKimEditor: async () => {},
    _workspaceUrl: (url) => url,
  });

  assert.equal(result.mode, 'updated');
  assert.equal(result.id, 'latest-id');
  assert.deepEqual(result.duplicates, ['latest-id', 'mid-id', 'old-id']);
  assert.equal(apiCalls.length, 1);
  assert.equal(apiCalls[0].method, 'PATCH');
  assert.match(apiCalls[0].url, /latest-id/);
  // 削除系 API 呼び出しがないことを確認
  assert.equal(apiCalls.some(c => c.method === 'DELETE'), false);
});

test('(d) --file-id 指定→PATCH、フォルダ不問', async () => {
  const apiCalls = [];
  const mockApi = async (_token, url, opts) => {
    apiCalls.push({ method: opts?.method, url });
    return { json: async () => ({ id: 'direct-id', name: 'test.md', mimeType: 'text/plain' }) };
  };

  const result = await upload({
    file: 'test.md', folder: 'OTHER_FOLDER', 'file-id': 'direct-id', as: 'u@e.jp',
    _driveApi: mockApi,
    _readFileSync: () => Buffer.from('content'),
    _getDriveToken: async () => 'mock-token',
    _ensureKimEditor: async () => {},
    _workspaceUrl: (url) => url,
  });

  assert.equal(result.mode, 'updated');
  assert.equal(result.id, 'direct-id');
  assert.equal(apiCalls.length, 1);
  assert.equal(apiCalls[0].method, 'PATCH');
  assert.match(apiCalls[0].url, /direct-id/);
});

test('(e) gb-reports 検索失敗→例外でPOSTしない', async () => {
  const apiCalls = [];
  const mockApi = async (_token, url, opts) => {
    apiCalls.push({ method: opts?.method, url });
    return { json: async () => ({ id: 'never-called' }) };
  };
  const mockFind = async () => { throw new Error('network error'); };

  await assert.rejects(
    () => upload({
      file: 'test.md', folder: GBR_FOLDER, as: 'u@e.jp',
      _driveApi: mockApi, _findByTitle: mockFind,
      _readFileSync: () => Buffer.from('content'),
      _getDriveToken: async () => 'mock-token',
      _ensureKimEditor: async () => {},
      _workspaceUrl: (url) => url,
    }),
    /Drive 検索失敗/,
  );
  // POST が呼ばれていないことを確認
  assert.equal(apiCalls.filter(c => c.method === 'POST').length, 0);
});

test('(f) gb-reports 以外のフォルダは従来どおり POST', async () => {
  const apiCalls = [];
  const mockApi = async (_token, url, opts) => {
    apiCalls.push({ method: opts?.method, url });
    return { json: async () => ({ id: 'new-id', name: 'test.md', mimeType: 'text/plain' }) };
  };

  const result = await upload({
    file: 'test.md', folder: 'OTHER_FOLDER', as: 'u@e.jp',
    _driveApi: mockApi,
    _readFileSync: () => Buffer.from('content'),
    _getDriveToken: async () => 'mock-token',
    _ensureKimEditor: async () => {},
    _workspaceUrl: (url) => url,
  });

  assert.equal(result.mode, 'created');
  assert.equal(result.id, 'new-id');
  assert.equal(apiCalls.length, 1);
  assert.equal(apiCalls[0].method, 'POST');
  assert.match(apiCalls[0].url, /uploadType=multipart/);
});
