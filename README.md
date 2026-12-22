# ShoppingMall_Tag
# https://h1ro223.github.io/ShoppingMall_Tag/

## 中央の吹き抜け広場パック（assets/plaza）

中央の吹き抜け広場と、1階北側の4店（無地良品・Atelier Mimosa・PETIT CLOVER・Tiny Parade）は、Blender で形を作って光を焼き込んだデータを読みこんで表示しています。
当たり判定・マップの形・遊び方は `script.js` のままで、見た目だけを差しかえています。読みこめない時は、もとの見た目で遊べます。

| ファイル | 中身 |
|---|---|
| `all.bin` / `green.bin` / `xmas.bin` | 形（共通／「緑の庭」の飾り／「クリスマス」の飾り） |
| `light_*.bin` / `lm_*.webp` | 焼き込んだ光（頂点ごと／床や壁の画像） |
| `tex/` | 床・石・木・布・葉・絵の画像 |

### 使った素材

| 使った所 | 素材 | 入手元・ライセンス |
|---|---|---|
| 木の模様 | oak_veneer_01、laminate_floor_02 | [Poly Haven](https://polyhaven.com/)（CC0） |
| 植物 | pachira_aquatica_01、calathea_orbifolia_01、potted_plant_02、anthurium_botany_01、wicker_basket_01（葉の画像の中にだけ残っています） | [Poly Haven](https://polyhaven.com/)（CC0） |
| 看板・ポスターの文字 | Zen Kaku Gothic New、Cormorant Garamond | [Google Fonts](https://fonts.google.com/)（SIL Open Font License 1.1） |

そのほかの形・模様・絵は、`assets/src/` のプログラムで作った物です。

### 広場パックの作り直し方

ゲームを遊ぶだけなら不要です。形や光を変えたい時だけ使います（Python 3.13 と `pip install bpy==5.3.1 numpy pillow scipy`）。

1. 素材を `素材フォルダ/mdl/<名前>/` と `素材フォルダ/tex/<名前>/` に、フォントを `フォントフォルダ/` に置く
2. 環境変数 `PLAZA_SRC=素材フォルダ`、`PLAZA_FONT=フォントフォルダ` を設定する
3. 木目・布・葉などの画像を変えた時は `python tex.py <素材フォルダ>`、看板やポスターの絵を変えた時は `python art.py` を `assets/src/` で実行する
4. `assets/src/` で、テーマ（green・xmas）ごとに `python build.py bake <テーマ> <d|l|v> <作業フォルダ>` を3種類とも実行する（1テーマ30〜40分くらい）
5. `python build.py export <作業フォルダ>` で `assets/plaza/` に書き出す

形を変えた時は、両方のテーマを焼き直してください。

## モール全体のパック（assets/mall）

広場の外（通路・コート・入口・お店245軒の外がわと殻・トイレ・大型施設）も、同じ作り方のデータを読みこんで表示しています。中身と名前は広場パックと同じで、画像（`tex/`）と植物・商品のひな形は広場パックの物を一緒に使います。
お店の中の什器は、もとの置き場所と当たり判定のまま、材質と商品だけを `script.js` の「17c」で差しかえています。

- 読みこめない時は、広場の外だけ、もとの見た目になります
- 配置は `assets/src/mall_layout.json`（ゲームの設計図から書き出した物）。マップを変えたら、これも作り直しが必要です

作り直し方は、広場パックの 1〜3 の準備のあと、`assets/src/` で次を実行します。

1. テーマ（green・xmas）ごとに `python mall_build.py bake <テーマ> <d|l|v> <作業フォルダ>` を3種類とも実行する
2. `python mall_build.py export <作業フォルダ>` で `assets/mall/` に書き出す
