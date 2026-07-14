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
- fetch URL：`https://github.com/AdguardTeam/AdguardBrowserExtension.git`
- push URL：`DISABLED`；这是有意设置的不可用地址，用于阻止误 push，本流程不会尝试连接它。
- 恢复分支：`legacy/cleartube-prototype`
- 原型 checkpoint：`f1e4f836caca4841d84a839885e48f0490c0f053`
- 原型 checkpoint tree：`12b102c3e7ba7e29123071b052cce907f9060b9f`

该 checkpoint 已验证为无父根提交，恢复分支 HEAD 必须以它为祖先。M0 同时硬锁完整 tree SHA，并保留 README、设计文档、原型测试和图标的关键路径抽查；因此恢复身份不再仅依赖少量文件存在性。

M1 只有在 fork HEAD 包含锁定 SHA、真实上游结构存在、旧原型路径完整消失，且锁定 SHA 后每个 commit 与最终树都只修改 ClearTube provenance/spec/evidence/acceptance 白名单路径时，才会进入工具链门禁。门禁还要求 tracked 与 untracked 工作树均 clean，避免未提交源码绕过 Git 差异检查。工具链必须精确为 Node.js `22.14.0` 与 pnpm `10.7.1`，随后实际执行 frozen-lockfile 安装、lint、unit tests、Chrome MV3 与 Edge MV2 dev build，并只接受 `build/dev/chrome-mv3/manifest.json` 为 MV3、`build/dev/edge/manifest.json` 为 MV2。
