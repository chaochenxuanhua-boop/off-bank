# OFF BANK Notion 同期中継 Worker（Cloudflare Workers）

GitHub Pages 上の公開 PWA（OFF BANK）から、Notion データベース「OFF BANK記録」へ安全に 1 日 1 行で upsert するための Cloudflare Worker です。

- Notion API トークン・合言葉・DB ID はすべて Cloudflare Workers のシークレットにのみ保持します。
- **重要**: トークン・合言葉・DB ID の実際の値は、チャット・Git リポジトリ・この README・ログのいずれにも絶対に貼り付けないでください。

---

## 事前準備

1. [Cloudflare](https://dash.cloudflare.com/) の無料アカウントを作成する。
2. [Notion 内部インテグレーション](https://www.notion.so/my-integrations) を作成し、内部インテグレーショントークンを控える（アクセス権限：コンテンツの読み取り・更新・挿入）。
3. Notion 上にデータベース **「OFF BANK記録」** を以下のプロパティ構成で作成し、右上の「接続」から手順 2 のインテグレーションを追加する。DB の URL から Database ID を控える。

| プロパティ名 | 型 |
|---|---|
| 日付 | タイトル |
| スクリーンタイムh | 数値 |
| ボーナス分 | 数値 |
| 集中分合計 | 数値 |
| 研究分 | 数値 |
| インターン分 | 数値 |
| DTM分 | 数値 |
| その他分 | 数値 |
| セッション回数 | 数値 |
| ストリーク日数 | 数値 |
| ゲーム枠宣言分 | 数値 |
| ゲーム枠超過分 | 数値 |
| 週目標h | 数値 |

---

## デプロイ手順（Windows PowerShell）

```powershell
cd worker

# 初回のみ Cloudflare へログイン
npx wrangler login

# Worker をデプロイ
npx wrangler deploy

# シークレット 3 つを対話入力で登録（値は画面に出ず暗号化保存されます）
npx wrangler secret put NOTION_TOKEN
npx wrangler secret put OFFBANK_SECRET
npx wrangler secret put NOTION_DB_ID
```

デプロイ完了後に表示される Worker の URL（例：`https://off-bank-notion-sync.<ここに入力>.workers.dev`）と、自分で設定した合言葉（`OFFBANK_SECRET`）を、iPhone の OFF BANK アプリ内「設定・手順 → 目標・データ設定 → Notion同期」へ入力して保存してください。

---

## セキュリティ仕様

- **CORS**: `https://chaochenxuanhua-boop.github.io` のみ許可。他の Origin には許可ヘッダーを返しません。
- **認証**: `X-OFFBANK-SECRET` ヘッダーと `OFFBANK_SECRET` を定数時間比較（SHA-256 + 全バイト XOR）。不一致は `401`。
- **サイズ上限**: リクエストボディ 4KB 超は `413`。
- **バリデーション**: `date` は実在する `YYYY-MM-DD` のみ。数値項目は有限の非負数（`screenTimeH` のみ `null` 許容）。不正は `400`。未知キーは無視。
- **Notion API**: `Notion-Version: 2026-03-11`（Data Sources API 対応。Database ID から自動解決し、`日付` タイトルで検索 → PATCH 更新または POST 作成）。
