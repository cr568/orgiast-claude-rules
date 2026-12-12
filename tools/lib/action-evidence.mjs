import { getDriveToken, driveApi } from './drive-auth.mjs';
import { listChats, listMessages } from '../beeper-api.mjs';

const TAG_RE = /\[証跡\s*[：:]\s*(order-(\d{3})#([^\]\s]+)|beeper#([^\]\s]+)|drive#([^\]\s]+))\]/g;

export function parseEvidenceTags(text) {
  return [...String(text ?? '').matchAll(TAG_RE)].map(m => m[2] ? { type: 'order', pc: m[2], id: m[3], raw: m[1] }
    : m[4] ? { type: 'beeper', id: m[4], raw: m[1] } : { type: 'drive', id: m[5], raw: m[1] });
}
export function stripEvidenceTags(text) { return String(text ?? '').replace(TAG_RE, '').replace(/[ \t]+(?=\n|$)/g, '').replace(/ {2,}/g, ' ').trim(); }

function timeOf(message) { return Date.parse(message?.timestamp || message?.at || message?.createdAt || message?.date || 0); }
function instructionTimes(body, pc) {
  const values = [];
  for (const m of String(body).matchAll(new RegExp(`(\\d{8})-(\\d{4})-${pc}-[A-Za-z0-9_-]+`, 'g'))) {
    const [, d, hm] = m; values.push(Date.parse(`${d.slice(0,4)}-${d.slice(4,6)}-${d.slice(6,8)}T${hm.slice(0,2)}:${hm.slice(2)}:00+09:00`));
  }
  for (const m of String(body).matchAll(/（(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/g)) values.push(Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+09:00`));
  return values.filter(Number.isFinite);
}

export async function verifyClaim(claim, { at, tags = [], deps = {} } = {}) {
  const atMs = Date.parse(at instanceof Date ? at.toISOString() : at);
  try {
    const target = claim.targets?.[0];
    if (!target || !Number.isFinite(atMs)) return { status: 'UNKNOWN', evidence: null, reason: '対象または時刻を特定できません' };
    if (target.type === 'pc') {
      if (!deps.readOrder) return { status: 'UNKNOWN', evidence: null, reason: 'order 読み取り依存がありません' };
      const body = await deps.readOrder(target.id);
      const tag = tags.find(t => t.type === 'order' && t.pc === target.id);
      if (tag) return String(body).includes(tag.id) ? { status: 'VERIFIED', evidence: tag.raw, reason: '指示IDを読み戻しました' }
        : { status: 'MISSING', evidence: tag.raw, reason: '指示IDが order にありません' };
      const found = instructionTimes(body, target.id).some(ms => ms >= atMs - 90 * 60_000 && ms <= atMs + 5 * 60_000);
      return found ? { status: 'VERIFIED', evidence: 'order time window', reason: '時刻範囲内の指示を読み戻しました' }
        : { status: 'MISSING', evidence: null, reason: '時刻範囲内の指示が order にありません' };
    }
    if (target.type === 'chat') {
      const tag = tags.find(t => t.type === 'beeper');
      if (tag) {
        if (!deps.getMessage) return { status: 'UNKNOWN', evidence: tag.raw, reason: 'Beeper 読み取り依存がありません' };
        const message = await deps.getMessage(tag.id);
        return message?.isSender === true && timeOf(message) <= atMs + 2 * 60_000 ? { status: 'VERIFIED', evidence: tag.raw, reason: '送信実物を読み戻しました' }
          : { status: 'MISSING', evidence: tag.raw, reason: '送信実物が条件を満たしません' };
      }
      if (!deps.searchSent) return { status: 'UNKNOWN', evidence: null, reason: 'Beeper 検索依存がありません' };
      const messages = await deps.searchSent({ name: target.name, since: new Date(atMs - 90 * 60_000), until: new Date(atMs + 2 * 60_000) });
      return messages?.some(m => m.isSender === true) ? { status: 'VERIFIED', evidence: messages[0]?.id, reason: '送信実物を検索しました' }
        : { status: 'MISSING', evidence: null, reason: '送信実物がありません' };
    }
    return { status: 'UNKNOWN', evidence: null, reason: '未対応の対象です' };
  } catch { return { status: 'UNKNOWN', evidence: null, reason: '証跡照合に失敗しました' }; }
}

export function defaultEvidenceDeps() {
  return {
    async readOrder(pc) {
      const token = await getDriveToken();
      const folderQ = encodeURIComponent(`name = 'gb-reports' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`);
      const folders = await (await driveApi(token, `https://www.googleapis.com/drive/v3/files?q=${folderQ}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc&pageSize=10`)).json();
      if (!folders.files?.length) return '';
      const parents = folders.files.map(file => `'${file.id}' in parents`).join(' or ');
      const q = encodeURIComponent(`name = 'order-${pc}.md' and trashed = false and (${parents})`);
      const data = await (await driveApi(token, `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc&pageSize=1`)).json();
      if (!data.files?.[0]) return '';
      return await (await driveApi(token, `https://www.googleapis.com/drive/v3/files/${data.files[0].id}?alt=media`)).text();
    },
    async getMessage(id) {
      for (const chat of (await listChats({ limit: 100 })).items || []) {
        const found = ((await listMessages(chat.id, { limit: 100 })).items || []).find(m => String(m.id) === String(id)); if (found) return found;
      }
      return null;
    },
    async searchSent({ name, since, until }) {
      const chats = ((await listChats({ limit: 100 })).items || []).filter(c => String(c.title || c.name || '').includes(name));
      const out = [];
      for (const chat of chats) out.push(...((await listMessages(chat.id, { limit: 100 })).items || []).filter(m => m.isSender === true && timeOf(m) >= since.getTime() && timeOf(m) <= until.getTime()));
      return out;
    },
  };
}
