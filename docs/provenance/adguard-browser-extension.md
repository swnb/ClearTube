# AdGuard Browser Extension 来源记录

## 锁定基线

- 官方仓库：`https://github.com/AdguardTeam/AdguardBrowserExtension.git`
- 查询日期：`2026-07-14`
- 正式版本：`v5.4.3.1`
- 完整 commit SHA：`bc9eba3677777bb76c320633c131477ff53afeb1`
- 许可证：`GPL-3.0`
- 固定工具链：Node.js `22.14.0`、pnpm `10.7.1`

ClearTube fork 的可复现起点固定为上述 tag 与完整 SHA，不以会继续漂移的 `master` 分支作为基线。源码导入、修改和分发必须继续履行 GPL-3.0、上游版权声明及对应源码义务；本记录不替代法律审查。

## 调研快照与构建边界

- `master` 在 `2026-07-14` 的调研快照为 `3db0d614806984803cc4d5976fd64d78917999f2`。该 SHA 只用于记录调研时点，不属于本次 fork 基线，也不得被 M1 隐式导入。
- `v5.4.3.1` 的 `chrome-mv3` target 在 `tools/bundle/chrome-mv3/manifest.chrome.mv3.ts` 明确覆盖 `manifest_version: 3`。
- 同一 tag 的 `edge` target 在 `tools/bundle/edge/rspack.edge.ts` 合并 `tools/bundle/manifest.common.ts` 与 Edge 专属配置；common manifest 明确为 `manifest_version: 2`。因此本基线能验证的是 Chrome MV3 与 Edge MV2，不能声称 Edge MV3。

## 本地 Git 关系

- 只读上游 remote 名：`upstream`
- 恢复分支：`legacy/cleartube-prototype`
- 原型 checkpoint：`f1e4f836c`

M1 只有在 fork HEAD 包含锁定 SHA、真实上游结构存在、旧原型根运行文件消失，并且构建产物中的 Chrome manifest 为 MV3、Edge manifest 为 MV2 时才允许通过。
