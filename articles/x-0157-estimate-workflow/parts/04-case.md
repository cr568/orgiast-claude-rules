# 実測：オージャストの見積もりエクスポートで検証

## 検証環境

| 項目 | 内容 |
|------|------|
| AI | Claude Code + Codex（deepseek） |
| 言語 | JavaScript (Node.js v24) |
| テスティング | Node.js 標準テストランナー（node:test） |
| デモコード | `experiments/x0157-test-first-coding/invoice-export.mjs` |

## 検証手順

### Step 1: プロンプトを入力

```
Find the code that exports my invoices.
Write a test for a customer with a comma in their name.
Show me the failing test before you change anything.
```

### Step 2: AIの応答

AIは以下を実行した：

1. `invoice-export.mjs` を読み、エクスポート関数を特定
2. カンマを含む顧客名「Smith, John」のテストケースを作成
3. テストを実行し、**失敗することを確認**
4. コードを修正（CSV引用符エスケープを追加）
5. テストを再実行し、**全てパスすることを確認**

### Step 3: 結果

| 指標 | 値 |
|------|-----|
| 初期テスト結果 | 4件中1件失敗（カンマテスト） |
| 修正後テスト結果 | 5件中5件成功（全パス） |
| 修正行数 | エスケープ関数追加 + 呼び出し1行 |
| 残存するテスト | 修正後も全テストが仕様として残る |

## この検証の意義

- **再現可能**: 同じコードとプロンプトを使えば、誰でも同じ結果を得られる
- **検証可能**: テストが失敗→成功の遷移を実際に確認できる
- **教育的**: 「CSVのカンマ問題」という古典的バグを題材に、TDDの価値を示せる
- **汎用的**: このプロンプトはCSV以外のエクスポート（JSON、XML、PDF等）にも応用可能
