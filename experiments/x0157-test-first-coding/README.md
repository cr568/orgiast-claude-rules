# X-0157: 失敗テスト先行の再現可能AIコーディングプロンプト

## 概要

AIコーディングに「直す前に失敗テストを見せて」と指示するだけで、
TDDのRed→Greenサイクルを強制できることを実証する実験。

## 使用するプロンプト

```
Find the code that exports my invoices.
Write a test for a customer with a comma in their name.
Show me the failing test before you change anything.
```

## ファイル

| ファイル | 説明 |
|---------|------|
| `invoice-export.mjs` | 請求書CSVエクスポートモジュール（バグあり→修正済み） |
| `invoice-export.test.mjs` | テストファイル（RED→GREEN検証） |

## 実行方法

```bash
# REDフェーズ（バグのある状態でテスト実行）
node --test experiments/x0157-test-first-coding/invoice-export.test.mjs

# 期待結果: カンマテストが1件失敗（exit code 1）
# 修正後: 全5テストがパス（exit code 0）
```

## 検証結果

- RED: カンマを含む顧客名のテストが失敗（バグを証明）
- GREEN: CSV引用符エスケープの追加で全テストパス
- 再発防止: テストが仕様として残る
