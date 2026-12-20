# 失敗テスト先行の再現可能AIコーディングプロンプト

> AIニュース提案 X-0157 — 2026-12-21

| 項目 | 内容 |
|------|------|
| 記事ID | X-0157 |
| タイトル | 失敗テスト先行の再現可能AIコーディングプロンプト |
| メディア | note |
| 状態 | 作成中 |

## コンセプト

AIに「コードを読んで、テストを書いて、直す前に失敗テストを見せて」と指示するだけで、
再現可能なバグ修正フローが回せることを実演する。

**使用するプロンプト:**
> "Find the code that exports my invoices. Write a test for a customer with a comma in their name. Show me the failing test before you change anything."

## パーツ一覧

- [01-intro](parts/01-intro.md) — 導入
- [02-problem](parts/02-problem.md) — 問題：CSVエクスポートのカンマ問題
- [03-solution](parts/03-solution.md) — 解決：TDDで赤→緑
- [04-case](parts/04-case.md) — 実測：オージャストでの適用
- [05-action](parts/05-action.md) — アクション：今すぐ試せるテンプレート

## 実験コード

- `experiments/x0157-test-first-coding/` — デモコード（invoice-export.mjs + テスト）

## スクリプト

- [note投稿](scripts/note/post-note.mjs)
- [viewmodel](viewmodels/note.vm.mjs)

## 進捗

- [x] 構成の作成
- [x] 実験コード（Red→Green実証済み）
- [x] 初稿パーツ作成
- [ ] 校正
- [ ] 配信
- [ ] アーカイブ
