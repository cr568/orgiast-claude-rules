/**
 * Invoice export test — TDD Red Phase
 *
 * 最初に失敗テストを書く：
 * 「顧客名にカンマが含まれるケース」でCSVが正しくエスケープされることを検証
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { exportInvoicesToCSV, parseCSV } from './invoice-export.mjs';

describe('exportInvoicesToCSV', () => {
  it('should handle customer names with commas (RED: will fail with current buggy code)', () => {
    const invoices = [
      { customerName: 'Smith, John', amount: 1000, dueDate: '2027-01-15' }
    ];
    const csv = exportInvoicesToCSV(invoices);
    // カンマを含む顧客名はCSV引用符で囲まれているべき
    assert.match(csv, /"Smith, John"/,
      'カンマを含む顧客名は引用符で囲まれなければならない');
  });

  it('should handle customer names without commas (normal case)', () => {
    const invoices = [
      { customerName: 'Tanaka Taro', amount: 5000, dueDate: '2027-02-28' }
    ];
    const csv = exportInvoicesToCSV(invoices);
    assert.doesNotMatch(csv, /"Tanaka Taro"/,
      'カンマのない顧客名は引用符で囲まれなくてもよい');
  });

  it('should produce correct CSV with multiple invoices', () => {
    const invoices = [
      { customerName: 'Alice', amount: 100, dueDate: '2027-01-01' },
      { customerName: 'Smith, John', amount: 1000, dueDate: '2027-01-15' },
      { customerName: 'Bob', amount: 200, dueDate: '2027-02-01' }
    ];
    const csv = exportInvoicesToCSV(invoices);
    const lines = csv.trim().split('\n');
    assert.equal(lines[0], 'CustomerName,Amount,DueDate');
    assert.equal(lines.length, 4, 'ヘッダー + 3行のデータ');
  });
});

describe('parseCSV', () => {
  it('should parse CSV back to invoice objects', () => {
    const csv = 'CustomerName,Amount,DueDate\nAlice,100,2027-01-01\nBob,200,2027-02-01';
    const invoices = parseCSV(csv);
    assert.equal(invoices.length, 2);
    assert.equal(invoices[0].customerName, 'Alice');
    assert.equal(invoices[0].amount, 100);
  });

  it('should round-trip invoices with comma in name (GREEN)', () => {
    const invoices = [
      { customerName: 'Smith, John', amount: 1000, dueDate: '2027-01-15' }
    ];
    const csv = exportInvoicesToCSV(invoices);
    const parsed = parseCSV(csv);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].customerName, 'Smith, John',
      'カンマを含む顧客名がラウンドトリップで正しく復元されること');
    assert.equal(parsed[0].amount, 1000);
    assert.equal(parsed[0].dueDate, '2027-01-15');
  });
});
