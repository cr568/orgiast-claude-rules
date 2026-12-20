/**
 * Invoice export module
 *
 * バグ: 顧客名にカンマが含まれるとCSVが壊れる
 * 例: "Smith, John" → "Smith, John,1000,2027-01-15"（カンマで列がずれる）
 *
 * 正しいCSV: "Smith, John",1000,2027-01-15（引用符で囲む必要あり）
 */

/**
 * CSVセル値をエスケープする
 * カンマ・改行・引用符を含む場合は引用符で囲み、内部の引用符は二重にする
 */
function escapeCSVCell(value) {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * 請求書一覧をCSV形式にエクスポートする
 * @param {Array<{customerName: string, amount: number, dueDate: string}>} invoices
 * @returns {string} CSV形式の文字列
 */
export function exportInvoicesToCSV(invoices) {
  const header = 'CustomerName,Amount,DueDate';
  const rows = invoices.map(inv => {
    // ★ FIXED: 顧客名にカンマが含まれていても引用符で適切にエスケープする
    return `${escapeCSVCell(inv.customerName)},${inv.amount},${inv.dueDate}`;
  });
  return [header, ...rows].join('\n');
}

/**
 * 簡易CSV行パース（引用符対応）
 * @param {string} line
 * @returns {string[]}
 */
function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++; // skip escaped quote
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        result.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
  }
  result.push(current);
  return result;
}

/**
 * CSVパースして請求書配列に戻す（検証用）
 * @param {string} csv
 * @returns {Array<{customerName: string, amount: number, dueDate: string}>}
 */
export function parseCSV(csv) {
  const lines = csv.trim().split('\n');
  // ヘッダー行をスキップ
  const dataLines = lines.slice(1);
  return dataLines.map(line => {
    const parts = parseCSVLine(line);
    return {
      customerName: parts[0],
      amount: Number(parts[1]),
      dueDate: parts[2]
    };
  });
}
