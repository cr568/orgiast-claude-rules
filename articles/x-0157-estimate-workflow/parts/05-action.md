# 今すぐ試せるテンプレート

## テンプレートプロンプト

以下のプロンプトをコピーして、自分のコードベースで試す：

```
Find the code that [エクスポート機能の説明].
Write a test for [問題になるケース].
Show me the failing test before you change anything.
```

### 実例

```
Find the code that exports my invoices.
Write a test for a customer with a comma in their name.
Show me the failing test before you change anything.
```

```
Find the code that generates my PDF reports.
Write a test for a product name containing special characters (&, <, >).
Show me the failing test before you change anything.
```

```
Find the code that formats currency amounts.
Write a test for an amount of 0.001 (less than 1 yen).
Show me the failing test before you change anything.
```

## 3ステップで始める

### Step 1: バグの種を見つける

自分のコードベースで、以下のような「境界ケース」を探す：

- 文字列にカンマが入る可能性（名前、住所、備考）
- 特殊文字が入る可能性（HTMLタグ、制御文字）
- 数値の境界（0、負数、小数、非常に大きな値）
- 空の値（null、undefined、空文字）

### Step 2: プロンプトをカスタマイズ

「Find the code that [機能]」と「Write a test for [ケース]」を
自分の状況に合わせて書き換える。

重要なのは **「Show me the failing test before you change anything」**
の部分は変えないこと。この1行が再現性を担保する。

### Step 3: 結果を検証

AIが出力した結果を確認する：

- [ ] テストが最初に失敗したか（赤）
- [ ] コードが修正されたか
- [ ] テストが通ったか（緑）
- [ ] テストが仕様として残っているか（再発防止）

## まとめ

- **AIに「直す前に失敗テストを見せて」と指示するだけで、TDDが強制できる**
- **テストは「バグの再現証明」と「再発防止」の2つの役割を果たす**
- **このプロンプトは1行追加するだけで使える**
- **プロンプトとテストが残れば、修正内容は再現可能になる**

AIコーディングの最大の課題は「再現性」と「検証可能性」だ。
このプロンプト1行で、その両方を手に入れられる。

---

*この記事のデモコードは `experiments/x0157-test-first-coding/` で公開しています。
Node.js v24 以上で `node --test experiments/x0157-test-first-coding/invoice-export.test.mjs` を実行すると、
Red→Greenの遷移を再現できます。*
