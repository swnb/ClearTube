# ClearTube M3 品牌资产

## 来源声明

ClearTube 的 M3 标志由矩形、三角形和曲线等几何基元从零创建。设计与生成过程未复用 `legacy/cleartube-prototype`
中的图标、logo 或图片，也未直接复用当前上游目录中的 legacy 品牌资产。

仓库原生矢量主源为 `Extension/assets/icons/cleartube-mark.svg`。PNG 均由该 SVG 派生；状态图标只在主标志之上增加本节声明的状态色和简单几何标记，不包含外部资源。

## 配色

- 石墨黑 `#20262D`：主标志底色。
- 白色 `#FFFFFF`：播放三角与状态前景。
- 青色 `#25C7D9`：主标志扫线与加载状态。
- 中性灰 `#7B858F`：停用状态。
- 琥珀色 `#F2A51A`：警告状态。
- 绿色 `#27A96B`：有更新状态。

## 资产清单

- `Extension/assets/icons/cleartube-mark.svg`
- `Extension/assets/icons/on-16.png`
- `Extension/assets/icons/on-128.png`
- `Extension/assets/icons/on-19.png`
- `Extension/assets/icons/off-19.png`
- `Extension/assets/icons/warning-19.png`
- `Extension/assets/icons/loading-19.png`
- `Extension/assets/icons/update-available-19.png`
- `Extension/assets/icons/on-38.png`
- `Extension/assets/icons/off-38.png`
- `Extension/assets/icons/warning-38.png`
- `Extension/assets/icons/loading-38.png`
- `Extension/assets/icons/update-available-38.png`

## 生成与派生方法

以下命令在仓库根目录执行，使用 ImageMagick 7。所有输出都强制为 8-bit RGBA、非交错 PNG。
`on` 是 SVG 的直接缩放；其余状态从同一主源缩放后再叠加状态几何。

```bash
rtk /opt/homebrew/bin/magick -background none Extension/assets/icons/cleartube-mark.svg -resize 16x16 -alpha on -depth 8 -interlace none PNG32:Extension/assets/icons/on-16.png
rtk /opt/homebrew/bin/magick -background none Extension/assets/icons/cleartube-mark.svg -resize 128x128 -alpha on -depth 8 -interlace none PNG32:Extension/assets/icons/on-128.png
rtk /opt/homebrew/bin/magick -background none Extension/assets/icons/cleartube-mark.svg -resize 19x19 -alpha on -depth 8 -interlace none PNG32:Extension/assets/icons/on-19.png
rtk /opt/homebrew/bin/magick -background none Extension/assets/icons/cleartube-mark.svg -resize 38x38 -alpha on -depth 8 -interlace none PNG32:Extension/assets/icons/on-38.png

rtk /opt/homebrew/bin/magick -background none Extension/assets/icons/cleartube-mark.svg -resize 19x19 -colorspace Gray -fill '#7B858F' -colorize 35 -stroke '#7B858F' -strokewidth 2 -draw 'line 4,4 15,15' -alpha on -depth 8 -interlace none PNG32:Extension/assets/icons/off-19.png
rtk /opt/homebrew/bin/magick -background none Extension/assets/icons/cleartube-mark.svg -resize 38x38 -colorspace Gray -fill '#7B858F' -colorize 35 -stroke '#7B858F' -strokewidth 4 -draw 'line 8,8 30,30' -alpha on -depth 8 -interlace none PNG32:Extension/assets/icons/off-38.png

rtk /opt/homebrew/bin/magick -background none Extension/assets/icons/cleartube-mark.svg -resize 19x19 -fill '#F2A51A' -stroke '#FFFFFF' -strokewidth 1 -draw 'polygon 9,2 17,16 2,16' -fill '#20262D' -stroke none -draw 'circle 9,12 9,11' -depth 8 -interlace none PNG32:Extension/assets/icons/warning-19.png
rtk /opt/homebrew/bin/magick -background none Extension/assets/icons/cleartube-mark.svg -resize 38x38 -fill '#F2A51A' -stroke '#FFFFFF' -strokewidth 2 -draw 'polygon 19,4 34,32 4,32' -fill '#20262D' -stroke none -draw 'circle 19,25 19,23' -depth 8 -interlace none PNG32:Extension/assets/icons/warning-38.png

rtk /opt/homebrew/bin/magick -background none Extension/assets/icons/cleartube-mark.svg -resize 19x19 -fill 'rgba(32,38,45,0.35)' -colorize 45 -fill none -stroke '#25C7D9' -strokewidth 2 -draw 'arc 2,2 17,17 210,500' -depth 8 -interlace none PNG32:Extension/assets/icons/loading-19.png
rtk /opt/homebrew/bin/magick -background none Extension/assets/icons/cleartube-mark.svg -resize 38x38 -fill 'rgba(32,38,45,0.35)' -colorize 45 -fill none -stroke '#25C7D9' -strokewidth 4 -draw 'arc 4,4 34,34 210,500' -depth 8 -interlace none PNG32:Extension/assets/icons/loading-38.png

rtk /opt/homebrew/bin/magick -background none Extension/assets/icons/cleartube-mark.svg -resize 19x19 -fill '#27A96B' -stroke '#FFFFFF' -strokewidth 1 -draw 'circle 14,14 14,9' -fill '#FFFFFF' -stroke none -draw 'rectangle 13,11 15,17 rectangle 11,13 17,15' -depth 8 -interlace none PNG32:Extension/assets/icons/update-available-19.png
rtk /opt/homebrew/bin/magick -background none Extension/assets/icons/cleartube-mark.svg -resize 38x38 -fill '#27A96B' -stroke '#FFFFFF' -strokewidth 2 -draw 'circle 28,28 28,19' -fill '#FFFFFF' -stroke none -draw 'rectangle 26,21 30,35 rectangle 21,26 35,30' -depth 8 -interlace none PNG32:Extension/assets/icons/update-available-38.png
```
