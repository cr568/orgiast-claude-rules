#!/usr/bin/env node
import { ensureKimEditor } from './lib/kim-editor.mjs';
// 任意のローカルファイルを Drive フォルダへ DWD でアップロードする。
// 使い方: node tools/drive-upload.mjs --file <path> --folder <folderId> [--name <name>] [--as <email>] [--authuser <開く人のメール>]
//         node tools/drive-upload.mjs --file <path> --file-id <id> [--as <email>]
// Office/CSV は既定で Google Workspace 形式へ変換する。社外から元形式を指定された場合だけ --keep-format を使う。
// 他人宛は --share <相手のメール> を付ける（--share-role で権限指定）。
// gb-reports フォルダへアップロード時は同名ファイルを検索し、あれば内容更新（PATCH）、無ければ新規作成する。--file-id を指定するとフォルダを問わずそのIDを更新する。
import { shareAndRecord, shareRecipients } from './lib/drive-share.mjs';
import { workspaceUrl } from './lib/workspace-url.mjs';
import { readFileSync, existsSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { isEntry } from './is-entry.mjs';
import { getDriveToken, driveApi, defaultDriveKeyPath } from './lib/drive-auth.mjs';
import { findByTitle } from './lib/drive-files.mjs';

const MIME = {
  '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.zip': 'application/zip', '.csv': 'text/csv', '.txt': 'text/plain', '.json': 'application/json',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.doc': 'application/msword',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xls': 'application/vnd.ms-excel',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.ppt': 'application/vnd.ms-powerpoint',
};

const GOOGLE_MIME = {
  '.xlsx': 'application/vnd.google-apps.spreadsheet', '.xls': 'application/vnd.google-apps.spreadsheet', '.csv': 'application/vnd.google-apps.spreadsheet',
  '.docx': 'application/vnd.google-apps.document', '.doc': 'application/vnd.google-apps.document',
  '.pptx': 'application/vnd.google-apps.presentation', '.ppt': 'application/vnd.google-apps.presentation',
};

export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) throw new Error(`unexpected argument: ${arg}`);
    const key = arg.slice(2);
    if (key === 'keep-format') { out[key] = true; continue; }
    if (!['file', 'folder', 'name', 'as', 'authuser', 'share', 'share-role', 'file-id'].includes(key)) throw new Error(`unknown option: ${arg}`);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`missing value for ${arg}`);
    out[key] = value;
    i += 1;
  }
  if (!out.file) throw new Error('--file is required');
  if (!out.folder && !out['file-id']) throw new Error('--folder (or --file-id) is required');
  return out;
}

export function driveViewUrl(id, as) {
  return workspaceUrl(`https://drive.google.com/file/d/${id}/view`, as);
}

export function mimeFor(file) {
  return MIME[extname(file).toLowerCase()] ?? 'application/octet-stream';
}

export function uploadPlan(file, requestedName = basename(file), keepFormat = false) {
  const extension = extname(file).toLowerCase();
  const googleMimeType = keepFormat ? undefined : GOOGLE_MIME[extension];
  const name = googleMimeType ? requestedName.slice(0, requestedName.length - extname(requestedName).length) : requestedName;
  return {
    converted: Boolean(googleMimeType),
    sourceMimeType: mimeFor(file),
    metadata: { name, ...(googleMimeType && { mimeType: googleMimeType }) },
  };
}

export function uploadedFileUrl(id, mimeType, as) {
  const base = mimeType === 'application/vnd.google-apps.spreadsheet' ? `https://docs.google.com/spreadsheets/d/${id}/edit`
    : mimeType === 'application/vnd.google-apps.document' ? `https://docs.google.com/document/d/${id}/edit`
      : mimeType === 'application/vnd.google-apps.presentation' ? `https://docs.google.com/presentation/d/${id}/edit`
        : `https://drive.google.com/file/d/${id}/view`;
  return workspaceUrl(base, as);
}

export function buildMultipartBody({ metadata, content, mimeType, boundary }) {
  const head = Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`);
  return Buffer.concat([head, content, Buffer.from(`\r\n--${boundary}--`)]);
}

export function resolveAs(args, env = process.env, gitEmail = () => execFileSync('git', ['config', 'user.email'], { encoding: 'utf8', windowsHide: true }).trim()) {
  const email = args.as || env.GOOGLE_IMPERSONATE || (() => { try { return gitEmail(); } catch { return ''; } })();
  if (!email) throw new Error('impersonate 先が不明: --as <email> か GOOGLE_IMPERSONATE か git config user.email を設定する');
  return email;
}

export async function upload({ file, folder, name, as, authuser = as, keyPath, share, 'share-role': shareRole, 'keep-format': keepFormat = false, 'file-id': fileId, _driveApi = driveApi, _findByTitle = findByTitle, _readFileSync = readFileSync, _getDriveToken = getDriveToken, _ensureKimEditor = ensureKimEditor, _workspaceUrl = workspaceUrl, _shareRecipients = shareRecipients, _shareAndRecord = shareAndRecord } = {}) {
  _workspaceUrl('https://drive.google.com/', authuser);
  if (share) _shareRecipients(share, shareRole);
  const content = _readFileSync(file);
  const token = await _getDriveToken({ impersonate: as, keyPath });
  const plan = uploadPlan(file, name || basename(file), keepFormat);

  // --file-id: 指定IDを PATCH 更新（新規作成しない）
  if (fileId) {
    return await updateFile(token, content, as, authuser, plan, fileId, _driveApi, _ensureKimEditor);
  }

  const gbReportsFolderId = process.env.GREPORTS_FOLDER_ID || '1EP6VG3SCbL8ftslzV4079OHhFzpP-OVi';
  if (folder === gbReportsFolderId) {
    let existing;
    try {
      existing = await _findByTitle(token, plan.metadata.name, folder);
    } catch (err) {
      throw new Error(`Drive 検索失敗: ${err.message}`);
    }
    if (existing.length > 0) {
      const latest = existing[0];
      const duplicates = existing.map(f => f.id);
      const result = await updateFile(token, content, as, authuser, plan, latest.id, _driveApi, _ensureKimEditor);
      if (duplicates.length > 1) {
        console.error(`重複ファイルID (${duplicates.length}件): ${duplicates.join(', ')}`);
        result.duplicates = duplicates;
      }
      return result;
    }
  }

  // 新規作成（multipart POST）
  const boundary = `drive-upload-${Date.now().toString(36)}`;
  const body = buildMultipartBody({
    metadata: { ...plan.metadata, parents: [folder] },
    content,
    mimeType: plan.sourceMimeType,
    boundary,
  });
  const res = await _driveApi(token, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name', {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  const json = await res.json();
  await _ensureKimEditor(json.id, { actingUser: as, token, created: true });
  if (share) await _shareAndRecord({ fileId: json.id, emails: share, role: shareRole, auth: token, name: json.name });
  return { id: json.id, name: json.name, converted: plan.converted, url: uploadedFileUrl(json.id, plan.metadata.mimeType, authuser), accountInstruction: `${authuser} で開いてください`, mode: 'created' };
}

async function updateFile(token, content, as, authuser, plan, fileId, _driveApi, _ensureKimEditor) {
  const res = await _driveApi(token, `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media&supportsAllDrives=true`, {
    method: 'PATCH',
    headers: { 'Content-Type': plan.sourceMimeType },
    body: content,
  });
  const json = await res.json();
  await _ensureKimEditor(json.id, { actingUser: as, token, created: false });
  return { id: json.id, name: json.name, converted: plan.converted, url: uploadedFileUrl(json.id, plan.metadata.mimeType, authuser), accountInstruction: `${authuser} で開いてください`, mode: 'updated' };
}

async function main() {
  try {
    const args = parseArgs(process.argv.slice(2));
    const as = !args.as && !process.env.GOOGLE_IMPERSONATE && !existsSync(process.env.GOOGLE_SA_KEY || defaultDriveKeyPath()) ? 'seisaku-team@orgiast.jp' : resolveAs(args);
    console.log(JSON.stringify(await upload({ ...args, as })));
  } catch (error) {
    console.error(`drive-upload: ${error.message}`);
    process.exitCode = 1;
  }
}

if (isEntry(import.meta.url)) await main();
