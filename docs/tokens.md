# デザイントークンの実測

Netflix と Apple Music から**数値だけ**を取り出して、Jellyfin の既定値との差分を見るための表。

**他社の CSS / JS は持ち込まない。** どちらも React SPA でクラス名はハッシュ化されており、
`.card` や `#musicPage` にマッピングできないので読んでも移植先が無い。加えてこのリポジトリは
public なので、再配布はライセンス上の問題になる。欲しいのは以下の十数個の値だけ。

空欄は未実測。**推測値を書かない。** 埋めるときは必ず測った値を入れ、測り方が特殊なら備考に残す。

## 測り方

Playwright で実ページを開き、`getComputedStyle` を読むのが最も確実。スクリーンショットの
目視は色が sRGB 変換や JPEG 圧縮でずれるので、補助にとどめる。

**クラス名ではなく形と役割で要素を拾う。** どちらのサイトもクラス名はハッシュなので、
「200px 前後の正方形」「h1」「赤い背景のボタン」のように条件で絞ると再現性がある。

```js
// 対象要素を選んでから
const el = document.querySelector(SELECTOR);
const s = getComputedStyle(el);
({
  bg:       s.backgroundColor,
  color:    s.color,
  radius:   s.borderRadius,
  font:     `${s.fontSize}/${s.lineHeight} ${s.fontWeight} ${s.fontFamily}`,
  gap:      s.gap,
  ratio:    `${el.clientWidth}x${el.clientHeight}`,
  duration: s.transitionDuration,
  easing:   s.transitionTimingFunction,
})
```

hover の拡大率は `transform` を hover 前後で読むか、`getBoundingClientRect()` の差で出す。

### 注意

- **Netflix のブラウズ画面はログインが要る。** 認証情報をこのリポジトリに置かない。
  Playwright で開くなら既存のログイン済みプロファイルを使うか、手元のブラウザで測る
- **Apple Music は music.apple.com がログイン無しでもある程度見える。** アルバムページと
  ブラウズは測れる
- Apple 側は Human Interface Guidelines という一次資料があるので、実測と突き合わせる。
  この環境には `apple-hig-review` スキルがある
- Netflix にはデザインシステムの公開が無いので実測のみ

## 配色

Jellyfin の既定は [research/jellyfin-12-web.md](research/jellyfin-12-web.md) の実測値。

| 軸 | Netflix | Apple Music (dark) | Apple Music (light) | Jellyfin 既定 |
| --- | --- | --- | --- | --- |
| 背景 | `#000` | `#1f1f1f` | `#fff` | `#101010` |
| 面（カード・パネル） | | | | `#202020` |
| アクセント | `#e50914` | `#fa586a`（リンク） | | `#00a4dc` |
| 主 CTA の背景 | `#e50914` / 文字 `#fff` | `#d60017` / 文字 `#fff` | | |
| 本文 | `#fff` | `rgba(255,255,255,.92)` | `rgba(0,0,0,.88)` | `rgba(255,255,255,.7)` |
| 副次テキスト | | `rgba(255,255,255,.64)` | `rgba(0,0,0,.56)` | |
| 罫・境界 | | 行自体には無し（内側の要素に引く） | | |
| hover の重ね | | | | |

**Apple Music の赤は 1 つではない。** アイコンの `#fa243c` は Web UI には出てこない。
リンクは `#fa586a`、購読ボタンは `#d60017`。ダーク基調も純黒ではなく `#1f1f1f`。

Jellyfin 側の対応変数は `--jf-palette-background-default` / `-background-paper` /
`-primary-main` / `-text-primary` / `-text-secondary` / `-divider` / `-action-hover`。

## 形状・余白

### ブラウズ画面の棚（Netflix、iPad Pro 13 = CSS 1376px、2026-09-13）

ユーザー提供のスクリーンショットから実測。**ここが一番効いた**。

| 軸 | Netflix | 実装後 |
| --- | --- | --- |
| タイルの縦横比 | **16:9**（250x138） | 16:9（227x128） |
| 1 行の枚数 | **5.5 枚**（端が見切れる） | 5.9 枚 |
| タイル間隔 | **約 10px** | 約 7px |
| 行のピッチ | **約 220px** | 216px |
| キャプション | **無し**（タイトルは絵の中） | 無し |
| 見出し | 白・太字、タイルと同じ左端 | 22.32px/500 |

縦長ポスターのままだと同じ幅で行の高さが 3.4 倍になり、1 画面に 1 行しか入らない。
「壁のように積まれている」感じは**タイルの縦横比だけで決まる**。

| 軸 | Netflix | Apple Music | Jellyfin 既定 |
| --- | --- | --- | --- |
| 角丸（カード） | | `7px` | |
| 角丸（ボタン） | `4px` | `1000px`（主 CTA）/ `24px`（副） | |
| 影 | | **ほぼ無し**（`rgba(0,0,0,.01) 0 1px 1px`） | |
| カードの縦横比 | | 正方形 204x204 | `.portraitCard` = 2:3 |
| ボタンの高さ | `56px`（主 CTA）/ `32px`（ヘッダ） | `36px` | |
| トラック行の高さ | — | `46px` | |
| カード間の間隔 | | | |
| セクション間の余白 | | | |
| 行の左右パディング | | | |

**影を付けすぎない。** Apple Music のアートワークには実質的に影が無い。
「浮かせる」表現は Netflix 側（hover 時）だけの持ち物。

`--jf-shape-borderRadius` / `--jf-shadows-*` / `--jf-spacing` が対応。

## タイポグラフィ

| 軸 | Netflix | Apple Music | Jellyfin 既定 |
| --- | --- | --- | --- |
| 書体スタック | `"Netflix Sans", "Helvetica Neue", "Segoe UI", Roboto` | `-apple-system, BlinkMacSystemFont, "SF Pro"` | `"Noto Sans", sans-serif` |
| ヒーロー見出し | `56px/70px 700` | アルバム名 `26px/30px 700` | |
| セクション見出し | `24px/normal 500` | `17px/22px 400` | |
| カードのタイトル | | `13px/16px 400` | |
| 本文 | | `12px/15px 400`（トラック行） | |
| 字間 | `normal` | `normal` | |

**両者とも字間はいじっていない。** `letter-spacing` を詰めるのは「それらしさ」ではなく
単なる癖なので入れない。見出しの重みは Netflix が 500〜700、Apple Music は 400〜700。

Jellyfin には書体ファミリ単体の変数が無い（`--jf-font-fontFamily` は生成されない）ので、
`--jf-font-h1` 等を個別に上書きするか、セレクタで直接当てる。

## 挙動

| 軸 | Netflix | Apple Music | Jellyfin 既定 |
| --- | --- | --- | --- |
| hover の拡大率 | | | |
| hover の遅延 | | | |
| イージング | | | |
| オーバーレイの出方 | | | |

## 測る対象

どのページのどの要素を測ったかを残す。同じ「カード」でもトップと一覧で値が違うことがある。

| # | サービス | ページ | 要素 | 測定日 |
| --- | --- | --- | --- | --- |
| 1 | Apple Music | `music.apple.com/us/album/discovery/697194953` | body / h1 / h2 / アートワーク / トラック行 / ボタン | 2026-09-13 |
| 2 | Apple Music | 同上（`colorScheme: light`） | 同上 | 2026-09-13 |
| 3 | Apple Music | `music.apple.com/us/browse` | 正方形カード / 棚見出し | 2026-09-13 |
| 4 | Netflix | `netflix.com`（未ログイン） | body / 赤ボタン / h1 / h2 | 2026-09-13 |
| 5 | Netflix | ブラウズ（iPad Pro 13 / iPhone 16 Pro Max） | 棚のタイル・行ピッチ・見出し | 2026-09-13 |
| 6 | Netflix | タイトル詳細（iPad Pro 13） | ヒーロー・ボタン・本文 | 2026-09-13 |

5 と 6 はユーザーがログイン済みの実機で撮ったスクリーンショットを計測したもの。
元画像は `media/targets/netflix/` に置いてある（**リポジトリには入れない**。
`media/` は gitignore 済み）。

**まだ未実測**: カード hover の拡大率とイージング。静止画からは取れないので、
埋めるならログイン済みのブラウザで `getComputedStyle` を読む。現在の
`scale(1.09)` は実測値ではない。
