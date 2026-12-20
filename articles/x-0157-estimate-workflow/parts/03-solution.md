# 解決：TDDで赤→緑——AIに失敗テストを先に書かせる

## 使うプロンプト

```
Find the code that exports my invoices.
Write a test for a customer with a comma in their name.
Show me the failing test before you change anything.
```

この3行のプロンプトがAIに対して行うことは：

1. **コードを読め** — まずエクスポートコードの場所を特定させる
2. **テストを書け** — カンマを含む顧客名のテストケースを書かせる
3. **直す前に失敗テストを見せろ** — これが最重要。修正に入る前に、現状のコードが壊れていることをテストで証明させる

## 実演結果

### RED（失敗テスト）

AIは以下のテストを書く：

```javascript
it('should handle customer names with commas', () => {
  const invoices = [
    { customerName: 'Smith, John', amount: 1000, dueDate: '2027-01-15' }
  ];
  const csv = exportInvoicesToCSV(invoices);
  // カンマを含む顧客名は引用符で囲まれているべき
  assert.match(csv, /"Smith, John"/);
});
```

実行結果：**FAILED**（赤）

```
AssertionError: カンマを含む顧客名は引用符で囲まれなければならない
  actual: 'CustomerName,Amount,DueDate\nSmith, John,1000,2027-01-15'
  expected: /"Smith, John"/
```

期待通り、現状のコードではテストが失敗する。これが**バグの存在を再現可能に証明**している。

### GREEN（修正後）

AIはコードを修正し、引用符で顧客名を適切にエスケープする：

```javascript
function escapeCSVCell(value) {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
```

修正後のCSV出力：

```
CustomerName,Amount,DueDate
"Smith, John",1000,2027-01-15
```

テスト再実行：**PASS**（緑）—— 全5テスト通過。

## なぜこのプロンプトが効果的なのか

| 要素 | 効果 |
|------|------|
| **コードを特定させる** | AIが漠然と修正するのを防ぐ。読むべきコードを明示 |
| **テストを先に書かせる** | 期待値を明確にする。「正しい状態」を定義してから直させる |
| **失敗を先に見せる** | 「問題がある」という事実をAI自身の実行結果で証明させる。あとで「何を直したか」がテストとして残る |
