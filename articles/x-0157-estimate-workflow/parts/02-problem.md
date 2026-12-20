# 問題：CSVエクスポートのカンマ問題

## よくあるバグ

請求書データをCSVにエクスポートする機能は、ほぼすべての業務システムにある。
しかし、多くの実装が以下のような単純なコードになっている：

```javascript
export function exportInvoicesToCSV(invoices) {
  const header = 'CustomerName,Amount,DueDate';
  const rows = invoices.map(inv => {
    return `${inv.customerName},${inv.amount},${inv.dueDate}`;
  });
  return [header, ...rows].join('\n');
}
```

一見問題なさそうに見える。通常の顧客名なら問題ない。

しかし、**顧客名にカンマが含まれているとCSVが壊れる**。

## 実際の例

以下の顧客データをエクスポートすると：

```
{ customerName: 'Smith, John', amount: 1000, dueDate: '2027-01-15' }
```

出力されるCSVは：

```
CustomerName,Amount,DueDate
Smith, John,1000,2027-01-15
```

`Smith, John` のカンマがCSVの区切り文字と解釈され、
「Smith」「 John」「1000」「2027-01-15」の4列としてパースされてしまう。

## なぜ見過ごされるのか

- テストデータが常に「鈴木一郎」「田中太郎」のようなカンマのない名前
- 個人事業主や外国企業の名前にカンマが含まれるケースを想定していない
- 「CSVは単純だから大丈夫」と思い込んでいる

このバグは、一度発生するとデータの整合性に深刻な影響を与えるが、
単体テストで事前に検出できる典型的なケースでもある。
