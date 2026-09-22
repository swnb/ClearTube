# 基于 AdGuard Browser Extension 重建 ClearTube Spec

状态：M1 已验证；M2 已验证；M3 已实现但未完成独立浏览器验收；M4 待 Plan Gate
最后更新：2026-07-15
工作目录：`/Users/asyncrustacean/projects/adblock`

## 目标

以 AdGuard Browser Extension 的可复现正式版本为代码基线，替换当前不完整的 YouTube 定点原型，形成一个可持续跟踪上游的 ClearTube 通用内容拦截器；首轮以 Chrome / Edge 和 YouTube 正文不受损为重点，并用可复跑的构建、测试、浏览器验收和许可证证据证明结果。

## 已验证事实

### 本地现状

- M0 前当前目录不是 Git 仓库，没有 commit、branch 或 remote；直接删除无法恢复。现已用本地 Git checkpoint 和恢复分支消除这一直接风险，但仍没有异地备份。
- 当前实现是约 100 KiB 的 Chrome / Edge Manifest V3 YouTube 定点原型，只有 8 条静态 DNR 规则和单文件 content script。
- 当前唯一自动验收命令是 `rtk npm run check`；2026-07-14 实跑结果为 3/3 测试通过，但不覆盖浏览器运行、真实广告、订阅、站点例外、隐私或性能。
- 当前产品契约包括：本地处理、无遥测、不上传浏览数据、可按站点停用、YouTube 专项兼容，以及不得粗暴阻断 `googlevideo.com` 导致正文视频损坏。

### 官方上游

- 官方仓库：`https://github.com/AdguardTeam/AdguardBrowserExtension.git`。
- 默认分支：`master`；2026-07-14 查询到的 HEAD 为 `3db0d614806984803cc4d5976fd64d78917999f2`。
- 最新正式 GitHub Release：`v5.4.3.1`；tag commit 为 `bc9eba3677777bb76c320633c131477ff53afeb1`。该 tag 是本方案推荐的可复现基线。
- 上游 `package.json` 与 `LICENSE` 均声明 GPL-3.0；fork、修改和分发必须保留许可证、版权和对应源码义务。
- 上游开发前置为 Node.js 22、pnpm 10、Git；GitHub Actions 固定 Node.js `22.14.0` 与 pnpm `10.7.1`。
- 上游支持 TypeScript、React、MobX、Rspack、Vitest 与 Playwright，包含 MV2 / MV3、多浏览器构建、过滤引擎、订阅、cosmetic filtering、站点例外、设置页和过滤日志等成熟能力。

## 非目标

- 本轮不创建、push 或发布 GitHub fork，不创建 PR，不上传浏览器商店。
- 不沿用 AdGuard 商标作为 ClearTube 的产品品牌，也不假定 GPL-3.0 自动授予商标使用权。
- 不逐文件重写 AdGuard 内核，也不把当前原型的单文件运行时直接混入上游核心。
- 不承诺永久或 100% 拦截 YouTube 广告；真实线上验证只能作为时效性 smoke 证据。
- 首轮不扩展到 Safari；Firefox / Opera 的上游能力保留，但不是 ClearTube 首轮发布门槛。
- 未经审计，不宣称上游默认设置满足 ClearTube 的“无遥测”与隐私承诺。

## 约束

- 任何删除或工作树替换前，必须先建立可恢复 Git checkpoint，并保留 `legacy/cleartube-prototype` 分支。
- 上游 remote 命名为 `upstream`；fetch URL 必须精确为官方 HTTPS URL，push URL 必须为不可用值 `DISABLED`；基线必须同时记录 tag 与完整 commit SHA，不得用漂移的 `master` 充当发布基线。
- fork 主线从 `v5.4.3.1` / `bc9eba3677777bb76c320633c131477ff53afeb1` 派生；后续上游同步使用独立 merge/rebase 里程碑，不在产品改动中隐式更新依赖或基线。
- 项目采用 GPL-3.0 兼容分发，保留上游 LICENSE、版权头、修改说明和第三方 notices；本 spec 不替代法律审查。
- ClearTube 自有需求通过配置、窄适配层、产品 UI 和测试实现，避免无必要改动过滤内核，降低上游同步成本。
- 过滤列表更新可以是远程数据，但不得引入远程任意 JavaScript / WASM / 可执行逻辑。
- 默认不上传浏览历史、页面正文、完整 URL、规则命中详情或自定义规则；任何外连端点必须分类、说明用途并有测试覆盖。
- YouTube 兼容必须 fail-open：专项逻辑失效时允许漏拦截，不得破坏正文视频、声音、倍速、暂停或播放状态。
- 每个执行里程碑必须先提交验收脚本并跑红，再实施到绿；`已实现`、`已验证`、`可发布` 分别记录。
- 所有 shell 命令遵守 `~/.codex/RTK.md`，使用 `rtk` 前缀。
- 上游导入后遵守其 `AGENTS.md`：源文件 GPL 版权头、MV2/MV3 文件分层、logger/JSDoc/import 规则，以及 `pnpm lint`、`pnpm test` 门禁。

## 迁移边界

| 分类 | 内容 | 处理方式 |
| --- | --- | --- |
| 保留为历史证据 | 当前全部原型文件、设计文档、中文文案、ClearTube 图标 | 完整提交到 `legacy/cleartube-prototype`，不在 fork 主线照搬文件结构 |
| 迁移为行为契约 | 无遥测、本地存储、站点停用、YouTube 正文安全、DNR 不粗暴阻断正文资源 | 在上游测试体系中重写验收，不复用脆弱实现 |
| 由上游替换 | `manifest.json`、`package.json`、background/content runtime、8 条手写规则、简易 popup 与校验脚本 | 以锁定 tag 的对应模块整体替换 |
| 必须重写 | README、架构路线、来源说明、LICENSE / NOTICE、品牌与版本信息 | 如实声明 AdGuard fork 与修改关系 |
| 默认删除 | `_metadata/generated_indexed_rulesets/_ruleset1` | 浏览器生成缓存，不进入源码基线 |

## 未决问题

### 已确认（2026-07-14，均采用推荐 A）

- Q1：是否接受 GPL-3.0 fork 与分发义务？
  - 决定：接受 A，继续使用 AdGuard 源码并履行 GPL-3.0 义务。
  - A：接受，继续使用 AdGuard 源码（推荐，且与本次 fork 指令一致）。
  - B：不接受，停止 AdGuard fork，改回自研或选择兼容许可证的内核。
  - 不决定的后果：不能合法确定代码导入与后续分发方式。
- Q2：产品范围是什么？
  - 决定：接受 A，ClearTube 为通用内容拦截器，YouTube 是首要专项场景。
  - A：ClearTube 通用内容拦截器，YouTube 是首要专项场景（推荐，复用上游成熟能力）。
  - B：仍只做 YouTube，但使用 AdGuard 内核。
  - 不决定的后果：无法确定应保留的上游页面、权限、过滤列表和 UI 范围。
- Q3：产品身份如何处理？
  - 决定：接受 A，保留 ClearTube 独立品牌并披露基于 AdGuard Browser Extension。
  - A：保留 ClearTube 独立品牌并明确“基于 AdGuard Browser Extension”（推荐）。
  - B：采用新的独立品牌。
  - C：继续使用 AdGuard 品牌；不推荐，除非另有明确商标授权。
  - 不决定的后果：manifest、UI、本地化、图标、商店元数据均无法收口。
- Q4：“fork”是否包含立即创建远端 GitHub 仓库？
  - 决定：接受 A，先完成本地可追溯 fork；不创建远端仓库、不 push、不发布。
  - A：先完成本地可追溯 fork，只配置只读 `upstream`，远端发布后置（推荐）。
  - B：立即创建远端 fork；需要用户指定 GitHub owner/org，并单独授权外部写操作。
  - 不决定的后果：若选 B，当前缺少目标 owner/org；若选 A，不阻塞本地执行。
- Q5：上游基线选择？
  - 决定：接受 A，锁定 `v5.4.3.1` / `bc9eba3677777bb76c320633c131477ff53afeb1`。
  - A：正式版 `v5.4.3.1` / `bc9eba3677777bb76c320633c131477ff53afeb1`（推荐）。
  - B：2026-07-14 的 `master` HEAD `3db0d614806984803cc4d5976fd64d78917999f2`。
  - 不决定的后果：无法建立可复现构建和后续差异基准。

### 可带假设推进

- A1：首轮只做本地侧载验收，不发布 Chrome Web Store；若错误，影响发布材料和商店政策检查，不影响基线导入。
- A2：保留上游完整功能结构，但 ClearTube 首轮发布门槛只覆盖 Chrome MV3 与上游 Edge target；已验证 `v5.4.3.1` 的 Edge target 为 MV2。若目标要求 Edge MV3，需要另立升级里程碑，不能由当前 tag 的构建结果证明。
- A3：过滤列表更新作为声明式数据保留；同步、遥测、崩溃上报、推广和支持上报已在 M2 逐项审计，并按产品承诺关闭或移除相应 vendor runtime 路径。
- A4：现有“今日/累计处理统计”不直接迁移；M2 隐私边界不把 cosmetic、网络和站点 adapter 命中合并为未经定义的统一统计，后续如需恢复统计能力必须先单独确认口径。
- A5：现有 YouTube 加速/跳过脚本只作为回归参考；仅在可复现证明上游能力不足后，才以隔离 adapter 方式引入最小专项逻辑。

## Milestones

| # | 类型 | 范围 | 范围外 | 验收检查（可运行） | 高风险 |
| --- | --- | --- | --- | --- | --- |
| M0 | 恢复与来源锁定 | 初始化 Git；提交当前原型；建立 `legacy/cleartube-prototype`；配置 `upstream`；fetch 并校验 tag/SHA；建立许可证与来源清单；为 M1 准备已提交且已跑红的验收脚本 | 不切换当前运行代码；不安装上游依赖；不改广告行为 | `rtk bash scripts/acceptance/m0-repository-baseline.sh` | 否；完成后必须为 M1 再次停下确认 |
| M1 | 原样上游基线 | 从锁定 tag 建立 fork 主线并替换工作树；保留 spec/验收资产；安装锁定依赖；跑通 Chrome MV3 与上游 Edge target（该 tag 为 MV2）的 dev build、lint、unit tests；记录原始上游结果 | 不做品牌、隐私策略或 YouTube 自定义 | `rtk bash scripts/acceptance/m1-upstream-baseline.sh` | 是：替换现有工作树 |
| M2 | Fork 策略与隐私边界 | 审计所有外连端点、默认设置、过滤源、更新、同步、遥测、上报与推广；按确认策略禁用或隔离；补齐来源、LICENSE、NOTICE、修改说明和隐私测试 | 不做视觉重设计；不加 YouTube 私有选择器 | `rtk bash scripts/acceptance/m2-privacy-and-license.sh` | 是：隐私/安全边界 |
| M3 | ClearTube 产品壳 | 按已确认品牌修改 manifest、中文本地化、图标、popup/options；保留全局开关、当前站点停用、列表状态和基础诊断；统计仅在口径确认后实现 | 不修改通用过滤内核；不发布商店 | `rtk bash scripts/acceptance/m3-product-shell.sh` | 否 |
| M4 | YouTube 回归与最小专项 | 先修复会阻断已打开 YouTube 标签完整注入的通用 bootstrap 可靠性；建立固定网络/DOM fixture、正文负向样本和 Playwright 回归；先验证上游；只有确有失败时才增加隔离的 YouTube adapter；真实站点另跑 smoke | 不承诺永久绕过；不把站点私有逻辑塞进通用内核；不把线上样本替代确定性测试 | `rtk bash scripts/acceptance/m4-youtube-regression.sh` | 否；真实站点结果有时效性 |
| M5 | 发布就绪（不发布） | 全量 lint/test/build/integration、包体、权限、隐私、许可证、升级/回滚与浏览器人工清单；生成验收报告 | 不 push、不建 PR、不上传商店 | `rtk bash scripts/acceptance/m5-release-readiness.sh` | 否；`可发布`仍需商店和法律确认 |

## 验收检查设计

### M0：恢复点与来源

验收脚本至少断言：

- 当前目录是 Git 仓库且当前分支为 `legacy/cleartube-prototype`。
- 原型 checkpoint 精确为无父根提交 `f1e4f836caca4841d84a839885e48f0490c0f053`，完整 tree SHA 精确为 `12b102c3e7ba7e29123071b052cce907f9060b9f`，且 checkpoint 是当前恢复分支 HEAD 的祖先。
- `upstream` fetch URL 精确为官方仓库，push URL 精确为不可用值 `DISABLED`。
- `refs/tags/v5.4.3.1^{commit}` 精确解析为 `bc9eba3677777bb76c320633c131477ff53afeb1`。
- provenance 记录官方 URL、禁用 push、tag、SHA、checkpoint/tree、查询日期、GPL-3.0 和工具链版本。
- 负向检查：脚本在错误 branch、缺失/错误 upstream、未禁用 push、缺失 tag 或 provenance 时非零退出并输出清晰 `M0 FAIL`。

### M1：无本地功能改动的上游基线

底层命令至少包括：

```bash
rtk pnpm install --frozen-lockfile
rtk pnpm lint
rtk pnpm test
rtk pnpm dev chrome-mv3
rtk pnpm dev edge
```

验收脚本还要断言：fork 起点可追溯到锁定 SHA；锁定 SHA 后的每个 commit 与最终树只能修改 provenance、指定 spec/evidence 和 acceptance 脚本；tracked 与 untracked 工作树均 clean；旧原型路径完整消失；真实上游结构存在。所有按行参与控制流的 Git 输出必须通过 `rtk proxy git` 获取原始内容，不能让 RTK 的展示性摘要进入路径判断。只有这些前置条件通过后，脚本才校验 Node.js `22.14.0`、pnpm `10.7.1`，实际执行 frozen-lockfile 安装、lint、unit tests、Chrome MV3/Edge MV2 dev build，并验证精确 manifest 路径。负向检查：不得把 `master` 的新 commit、未提交源码或本地原型运行时代码混入基线。

### M2：隐私与许可证

验收脚本必须基于审计生成的端点 allowlist，扫描源码与产物，并运行默认设置/升级状态测试；过滤列表数据更新与遥测、同步、上报分别判定，不得用字符串全禁代替语义审计。负向检查至少覆盖：关闭的能力在 service worker 重启后不能恢复启用，且诊断中不出现完整 URL 或页面正文。

显式添加的自定义订阅只允许 HTTPS，并拒绝 userinfo、本地/私网/保留 IP literal、任何 HTTP 重定向、非过滤文本、超过 `20 * 1024 * 1024` 字节的响应和任何活动 `!#include`。原计划允许同源重定向，但浏览器标准 `fetch` 在 `redirect: 'follow'` 下会先访问重定向目标，调用方只能在最终响应返回后检查 URL，无法在访问前可靠校验每一跳；因此 M2 改用 `redirect: 'error'` 拒绝全部重定向。该策略会拒绝合法的同源迁移，代价是用户必须填写最终订阅 URL，但能保证自定义订阅不会在校验前访问未批准目标。20 MiB 上限高于仓库内已验证的最大内置列表（约 6.5 MiB），避免 5 MiB 门槛误伤合法列表；无可信 `Content-Length` 时必须流式计数，超限立即取消读取，超时必须中止底层请求。自定义订阅与允许同源 `Diff-Path` 的内置过滤更新必须分开处理。浏览器标准 `fetch` 不暴露请求前 DNS 解析结果，因此域名解析到私网和 DNS rebinding 不能用虚假的前置断言声称已解决，属于 M2 实现后的明确残余风险。

Reviewer 复核历史发现（2026-07-14；以下均已在 M2 最终门禁前关闭，并由 reviewer final PASS 确认）：

- **已关闭**：自定义订阅必须以可观察测试锁定 `redirect: 'error'`，且 3xx 响应体不得被读取。
- **已关闭**：Edge MV2 的 `Diff-Path` 预检必须与 `@adguard/filters-downloader` 的前 50 行、大小写敏感、精确 `! Diff-Path: ` 语义一致，并拒绝重复 header，避免预检与实际请求选择不同目标。
- **已关闭**：schema 13 的 malformed settings 可在 v15 清理前失败；隐私标识符/缓存清理必须作为幂等前置步骤，schema 版本只能在迁移成功后提交，并覆盖失败后的重启重试。
- **已关闭**：无可信 `Content-Length` 的自定义订阅必须在超过 20 MiB 时取消流，不得读到 EOF；3 秒下载超时必须 abort 底层 fetch。
- **已关闭**：被 downloader 忽略的 noncanonical `Diff-Path` 和第 51 行 canonical `Diff-Path` 都必须回退到完整 rules
  `GET`，且继续执行 strict checksum 校验；显式添加的 custom subscription 允许缺省 checksum，属于独立合同。
- **已关闭**：3 秒下载超时必须覆盖响应头已经返回、但 response body 持续 stall 的场景；底层请求必须 abort，且对调用方统一报告
  `Fetch timeout is over`，不得泄漏底层 `AbortError`。
- **已关闭**：Edge MV2 patch 成功后保留 `@adguard/filters-downloader` 对对应完整 rules URL 的一次 best-effort
  `HEAD`，用于读取 `Last-Modified`。该请求属于 `automatic-filter-data`，目标只能是
  `https://filters.adtidy.org/extension/edge/filters/{filter_id}.txt` 或同 ID 的
  `{filter_id}_optimized.txt`，不得携带 `cid` 或其他 query，且不得发送 body。不得通过临时覆盖
  `globalThis.fetch` 消除或改写该请求，因为全局 monkeypatch 会影响并发中的其他网络请求，破坏请求隔离。

### M3：产品壳

#### 体验方向

- **Visual thesis**：安静工作型、高对比，沿用上游成熟布局和信息密度；以 ClearTube 中性品牌替换产品标识，不做营销式视觉重设计。
- **Content plan**：popup 负责当前状态、全局与站点动作和诊断入口；options 负责过滤列表与设置；About 负责本地版本/库诊断，并明确披露“基于 AdGuard Browser Extension”。作者、官网、隐私页和 GitHub 地址尚未批准，不得编造，也不得展示指向 `about:blank` 的伪外链。
- **Interaction thesis**：保留原生键盘、焦点、skip-link 和现有成功/失败反馈，只保留短促状态过渡；产品写操作只能经现有 messenger 进入 background service，不得直接写 DNR、storage 或过滤内核状态。

统计仍为范围外：不得把网络、cosmetic 或站点 adapter 命中拼成未经定义的“今日/累计”口径。

#### 产品契约矩阵

| 契约 | Source fixture | Build fixture / 行为验收 |
| --- | --- | --- |
| 分支与范围 | `main` 包含 M2 基线 `440d441ecce782c6553ec6d51e780466a1c5a68b`；逐 commit 与最终 diff 仅含精确 M3 白名单 | 固定三个 acceptance checkpoint `7c9241c57...`、`b100ad0e0...`、`87f149e83...` 及 docs-only clean red receipt `e30cae671...`；fresh full gate 暴露验收自身缺陷后，M2 后第 5 个 commit 允许且必须是最后一次 acceptance-only correction；其后 executable 冻结；每个 M3 commit 恰有一个 parent，默认要求 clean |
| 品牌与来源 | manifest、popup/options、About 的产品身份为 ClearTube；源码 GPL 版权头不改写 | 产品 locale 中 `AdGuard` 只允许精确的“基于 AdGuard Browser Extension”来源披露；`Extension/filters/**/filters.json` 的真实内置过滤器名称由结构化解析得到的精确名称集合单独保护，不得把任意含 `AdGuard` 的 locale 文案作为过滤器名放行 |
| Locale | `en` 与 `zh_CN` key 集一致；英文为 base locale | 产物只打包已审定的英文与简体中文，其他 UI 语言回退英文，不得继续显示旧 AdGuard 产品文案 |
| Manifest | author 只能省略或使用以后明确批准的主体；popup/options 入口保留 | Chrome manifest 为 MV3、Edge 为 MV2；名称、描述、locale、图标与入口可解析 |
| 图标与 logo | `Extension/assets/icons/cleartube-mark.svg` 是 repo-native 主源；legacy 资产权属未知，本里程碑不得直接复用；production 必须新增 `docs/brand/cleartube-assets.md`，声明 M3 几何基元从零创建、SVG/PNG 路径、生成/派生方法及未复用 legacy | Git 必须证明 SVG 在 M2 不存在，且现有 SVG/PNG blob 与 `legacy/cleartube-prototype` 的全部 icon/logo/image blob 均不相同；16/128 主图标及 19/38 多状态 PNG 必须完整解码并验证尺寸、alpha/有效像素与状态 hash；SVG 允许标准 `xmlns`，但禁止外部 `href`、CSS `url(http/data)`、`script`、`foreignObject` 和 embedded data |
| Vendor promo | popup footer/CTA、options compare/desktop/rate promo 不再展示 AdGuard 产品或死链接；source fixture 精确检查实际 render root | MV2/MV3 定向测试真实 render 产品 surface；build fixture 验证 popup/options HTML 品牌、favicon、ClearTube mark 与 linked asset 可解析，不再把 dev shared bundle 中未渲染的 messenger enum、M2 Forward 常量或公共样式字符串误当成可见 UI 证据 |
| 全局与站点动作 | 保留 PopupStore → messenger 的全局暂停和当前站点 allowlist 流程 | MV2/MV3 定向 Vitest 实际 render 真实 `ProtectionSwitch` 与 `Main` subtree，并实际调用现有 store/messenger，证明全局和站点控制同时可见、状态可读且产品层不直接改状态后端 |
| 列表状态 | 保留 SettingsStore → messenger 的过滤列表读取、版本/更新时间和启停流程 | MV2/MV3 定向 Vitest render 真实过滤列表导航入口，并覆盖 enable/disable messenger 调用与失败回滚；不修改过滤内核 |
| 基础诊断 | About 保留本地 app/lib 版本；popup 保留过滤日志入口 | MV2/MV3 定向 Vitest render 真实过滤日志 action 与 About subtree，验证 messenger wiring 及 app/lib 版本文本；不新增未经批准的网络诊断或完整 URL/页面正文输出 |
| 边界负测 | popup/options 禁止直接 DNR 更新、storage write、background core 写入或 messenger 协议改动；只读解析 `rspack.common.ts` 中所有指向 `Extension/src/background/**` 的 alias | 扫描 static import、export-from、require 与动态 import literal；type-only import/export 保持允许；任一禁止模式或完整显式 alias denyset 命中必须清晰 `M3 FAIL` |
| 键盘与布局 | 原生 button/checkbox、Tab 原生遍历、ArrowLeft/ArrowRight/Home/End、焦点和 skip-link 契约由定向 Vitest 锁定 | Chrome MV3 与 Edge MV2 的 popup/options 仍须由独立 verifier 做真实键盘、viewport、console/network 与截图验收；keyboard step 必须 `expected === actual` 且 `passed: true`，截图必须完整解码、尺寸等于 viewport、含足够有效且非单色像素 |
| 工具链与构建 | repo/range/clean → Node/pnpm 精确 probe → fixture 自检 → 定向 Vitest → fixture `source`；只有 source green 才运行昂贵命令 | Node `22.14.0`、pnpm `10.7.1` 下 lint、全量 test、Chrome MV3/Edge MV2 build 后，先验证 production/evidence Git history，再运行 fixture `build` 并解析独立浏览器证据 |

门禁入口为 `rtk bash scripts/acceptance/m3-product-shell.sh`。M2 后提交序列固定以三个 acceptance-only checkpoint 开头：`7c9241c57d415bab6c8d3cf287a7969d7639da30`、`b100ad0e00bcc05b4b2908faac8fadce020237a1`、`87f149e83131af1b5127d6d51682fc8411ec969d`，随后是 docs-only clean red receipt `e30cae671da6aec191968d73a5c9cb9c89c0c613`。production 首次 full gate 证明第三个 checkpoint 仍有 TypeScript 收窄和 shared bundle 证据归属缺陷，因此 M2 后第 5 个 commit 必须是最后一次 acceptance-only correction，并同时包含 gate、fixture 与 `surface-presence.test.tsx`；当前 dirty correction 只允许上述 executable 与 M3 spec/evidence，不得混入 production。第 5 个 commit 形成后 executable 永久冻结，后续才允许 production 与独立 evidence。每个 M3 commit 必须恰有一个 parent，merge commit 直接失败。

本次 correction 的事实边界：production 实现曾以 dirty worktree 运行并通过 source、全量 ESLint、全量 test 和 Chrome/Edge build，但随后由 supervisor 完整保存到 `stash@{0}`，当前 acceptance correction 基于 clean `e30cae671...`，不恢复、不修改也不声称 production 已提交或已实现。fresh full gate 暴露的 TS2345 来自测试数组索引未在 `noUncheckedIndexedAccess` 下收窄；build substring 误报来自 dev 页面 chunk 包含必须保留但未渲染的 messenger enum/class、M2 `Forward.url` 与公共 logo CSS。可见 vendor absence 继续由 source render-root 合同和 28 项真实 surface 测试负责，build fixture 只验证构建入口、品牌资源与链接完整性。

第三轮修正已由 `87f149e83131af1b5127d6d51682fc8411ec969d` 提交实际 fixture 与真实 surface render 测试，不再以“缺 fixture”或只读源码字符串自证 red。当前最终 correction 保留这些 source 与行为标准：锁定工具链 probe、fixture self-test 与 MV2/MV3 定向 Vitest 先通过，fixture `source` 随后聚合报告现有 AdGuard/ClearTube 的真实 locale、manifest、图标、资产来源文档、页面品牌、vendor promo 与 About 差异，并在全量 lint/test/build 前失败；这证明 red 来自产品合同，不代表 M3 已实现。

仓库的 typed ESLint project 当前只显式枚举已纳入的 M2 acceptance `.mjs`，且 M3 不得修改 `tsconfig.eslint.json`。因此 gate 先用锁定 Node `--check` 验证自包含 M3 fixture；source green 后的全量 lint 以与 `lint:code` 相同的 ESLint 参数扫描全仓，只排除该 fixture，再完整运行 `pnpm lint:types`。这不会跳过任何 production 或 test 文件，也避免把 TypeScript project 配置边界误报为 fixture 语法错误。

M3 green 还必须由独立 verifier 生成并独占 `docs/specs/evidence/m3-browser-qa.json` 和 `docs/specs/evidence/m3-browser-qa/*.png`。fixture `build` 解析的 schema 固定为：顶层 `schema_version: 1`、`verifier: "independent"`、ISO `captured_at`，以及精确的 `targets.chrome_mv3` / `targets.edge_mv2`；每个 target 必须包含 `browser_version`、32 位 extension `extension_id`、`popup` / `options` 的正整数 viewport、`keyboard_steps[{ key, expected, actual, passed: true }]`、仓库内 screenshot path，并包含结构化 `console_findings` / `network_findings`。finding 固定为 `{ severity, category, message, blocking }` 且 `blocking: false`；console `severity: "error"` 一律拒绝，network 非空项的 `category` 只能为 `unexpected` 或 `blocked`。每个 target 的步骤集合必须覆盖 Tab、ArrowLeft、ArrowRight、Home、End；每步必须 `expected === actual`；PNG 必须经过完整 IHDR/IDAT/IEND、zlib 和 filter 解码，宽高等于 viewport，且不能只是 signature、空白或单色像素。

浏览器 QA JSON/PNG 必须位于独立 evidence-owned commit，不得与 production 或 acceptance executable 混合；它必须晚于至少一个 production commit，且最终 evidence commit 必须晚于最后一个 production commit。若 evidence 后又有 production，必须重新执行浏览器验收并形成新的后置 evidence commit。该 history 在 fixture `build` 前强制验证；当前 red checkpoint 不创建、伪造或认领独立 verifier 的浏览器证据。

### M4：YouTube

固定 fixture 必须分别验证广告请求/节点被处理以及正文请求/节点被保留；正文视频的 `muted`、`volume`、`playbackRate`、暂停和当前播放状态不得被专项逻辑篡改。真实 YouTube 结果单独记录日期、浏览器版本、样本和截图，不替代确定性测试。

#### 2026-07-15 运行时诊断事实

- Chrome 扩展错误页在 `2026-07-15T14:07:27+08:00` 记录了大量
  `[ext.ContentScriptInjector.init]` 注入超时。错误文本中的 `1s` timeout 来自
  `ContentScriptInjector.INJECTION_LIMIT_MS`，不是 Chrome 原生错误结论。
- `ContentScriptInjector` 对全部 eligible 标签无界并发执行注入；timeout 只通过
  `Promise.race` 提前 reject，不会取消底层 `chrome.scripting.executeScript()`。因此当前日志只能证明
  “一秒内没有完成”，不能证明最终一定没有注入。
- `ContentScriptInjector.init()` 用 `Promise.allSettled()` 消化单标签失败，调用方随后仍无条件执行
  `setInjected()` 写入全局 session 标记。真实失败的标签不会在同一 session 的后续 service worker
  唤醒中自动重试；简单改成“任一失败都不写标记”又会让成功标签重复注入，必须用可幂等的失败标签重试合同解决。
- Chrome 132+ 的 `tabs.Tab.frozen` 表示标签仍在内存中但不能执行任务，并会在激活时解冻。当前
  `canInjectJs()` 只排除 `discarded`、非 `complete` 和受限 URL，没有排除或延迟处理 `frozen` 标签。
- manifest 静态声明的 `content-script-start` 在 `document_start` 运行，`content-script-end` 与
  `subscribe` 在 `document_end` 运行。扩展 reload 后对已完成页面的 programmatic injection 不能恢复
  `document_start` 时序，所以完整 YouTube 验收必须包含页面 reload 或新导航。
- 错误页中的 tab id `772339537` 与本轮从 YouTube 弹窗打开的过滤日志目标一致；已确认该 YouTube
  标签出现在错误集合中，但它在错误发生瞬间是否 active/frozen 以及底层注入后来是否成功仍未知。
- 当前 Chrome MV3 build manifest 默认启用 Base filter `ruleset_2`；其预置规则包含 YouTube
  `playerResponse` 广告字段清理、广告节点隐藏、广告 endpoint 规则和正文资源例外。已有规则不等于流程已验证；
  当前仓库没有 M4 fixture、正文负向样本或 `m4-youtube-regression.sh`。
- fresh install 代码默认启用 Base filter `2` 与 Search/self-promo filter `10`，MV3 engine 会装载打包的
  `localScriptRules` 并把 enabled common filter ids 传给过滤引擎；因此当前问题不是“完全没有规则”，而是
  缺少对这条 shipped-default 链路的确定性验证。
- 现有 `tools/browser-test` 从外部测试站拉取用例并逐条注入 user rules，其默认
  `staticFiltersIds` 为空。它能验证引擎用例兼容性，但不能证明打包的 Base filter、默认初始化和 YouTube
  实际页面组合可用。
- 当前 Base filter 的 YouTube JS 规则会代理 JSON/XHR/Promise；部分规则可调整 `video.currentTime`、删除
  `muteOnStart` 或修改播放速率配置。规则意图是绕过广告路径，但没有正文媒体状态负向测试，故“只影响广告、
  不影响正文”目前仍是未验证合同，而不是已验证事实。
- 本地产物记录的过滤 metadata 版本为 `2.4.66.59`，更新时间为 `2026-05-14`，且 MV3 使用本地打包规则；
  规则时效性必须用 dated live smoke 补充，但不能替代固定 fixture。
- YouTube 弹窗显示“当前网站拦截 0”，过滤日志暂只观察到普通图片请求。该计数由 basic network rule
  命中更新，不覆盖 cosmetic/scriptlet 的全部效果，因此它既不能证明广告屏蔽失败，也不能证明成功。

#### 当前未知项与边界

- 尚未确认 Chrome 当前侧载目录是否精确为仓库的 `build/dev/chrome-mv3`；产物时间与错误时间相符，
  但这只是推断，正式 smoke 必须记录侧载路径、commit、浏览器版本和扩展 ID。
- 当前播放样本没有可确定复现的 preroll/midroll 广告，不能用“视频正常播放且没有看到广告”作为通过证据。
- 尚未获得某条具体 YouTube scriptlet/cosmetic/network 规则在真实页面命中的结构化证据。
- 线上 YouTube 与过滤列表会变化，线上 smoke 只记录时效性结果；确定性通过必须来自固定 fixture。

#### M4 执行子里程碑（本轮 Plan Gate）

| # | 范围 | 范围外 | 验收检查（实现前必须先提交并跑红） |
| --- | --- | --- | --- |
| M3-QA | 先补齐现有 M3 production 的独立 Chrome MV3 / Edge MV2 浏览器 QA evidence，并复跑冻结的 M3 gate | 不改 production；不借 QA 变更 M3 合同 | `rtk bash scripts/acceptance/m3-product-shell.sh` |
| M4.0 | 为 `ContentScriptInjector` 建立直接单测；覆盖 frozen/discarded/loading/受限页面、活动标签优先、有界并发、timeout 后复核、失败标签幂等重试和可定位日志 | 不增加 YouTube 私有选择器；不删除 watchdog；不让成功标签在 service worker 唤醒时重复注入 | `rtk bash scripts/acceptance/m4-youtube-regression.sh bootstrap` |
| M4.1 | 建立本地固定网络/DOM fixture 与 fresh-profile Playwright 回归，使用实际 build、默认 Base filter 和默认初始化；证明广告请求/节点被处理，`googlevideo` 正文资源与正文 DOM 保留，且 `muted`、`volume`、`playbackRate`、暂停、`currentTime` 不被错误改写 | 不使用外部 userrules 测试替代 shipped-default 链路；不使用真实 YouTube 结果替代 fixture；无上游失败证据时不新增 adapter | `rtk bash scripts/acceptance/m4-youtube-regression.sh fixture` |
| M4.2 | 重新构建并明确侧载路径；扩展 reload 后对 YouTube 做 reload/new navigation；记录过滤日志、扩展错误、视频正文状态、样本、Chrome 版本、commit 与截图 | 不承诺永久或 100% 拦截；不发布商店 | `rtk bash scripts/acceptance/m4-youtube-regression.sh smoke` |

推荐顺序为 `M3-QA -> M4.0 -> M4.1 -> M4.2`。原因是现有 M3 gate 已要求浏览器 evidence 且 production
已经提交；跳过该收据直接进入 M4 会把“产品壳未验收”和“YouTube 链路缺陷”混在同一结果中，无法判断回归来源。
M4.0 与 M4.1 均为普通本地代码变更，不涉及发布、远端写入或破坏性迁移；M4.2 只操作用户已授权分析的本地
Chrome 侧载扩展和测试页面，不上传数据、不发布。

### M5：发布就绪

底层门禁至少包括：

```bash
rtk pnpm lint
rtk pnpm test
rtk pnpm dev chrome-mv3
rtk pnpm dev edge
rtk pnpm test:integration dev
```

此外检查 bundle size、权限理由、LICENSE / NOTICE、provenance、修改说明、无密钥/上游内部发布凭证、全新安装与升级/回滚。任何线上发布仍需单独授权。

## 风险与权衡

| 风险 | 已验证/推断 | 缓解 | 剩余风险 |
| --- | --- | --- | --- |
| 当前目录无 Git，删除不可恢复 | 已验证 | M0 先提交完整原型并建立 legacy 分支 | Git 不替代异地备份 |
| GPL-3.0 与未来闭源/商业分发意图冲突 | 已验证许可证；产品意图未知 | Plan Gate 明确接受与披露；发布前法律复核 | 本 spec 不构成法律意见 |
| AdGuard 商标与素材不能因源码 GPL 自动假定可用 | 合理风险，授权范围未核实 | 使用 ClearTube 独立品牌；M2 清点并替换产品标识 | 商店素材和翻译归属仍需逐项核实 |
| 上游体量和复杂度显著增加 | 已验证 | 尽量配置/适配，不改内核；固定工具链；保持上游同步记录 | 构建时间、依赖供应链和维护成本增加 |
| 上游默认网络服务可能不符合“无遥测”承诺 | M2 已审计并验证默认状态、端点策略、源码与构建产物 | 保留 M2 端点/默认状态/产物三层门禁 | 静态扫描不能替代真实浏览器运行时网络观测 |
| YouTube 行为持续变化 | 已验证的领域事实 | fixture + 正文负向样本 + 时效性 smoke；fail-open | 真实广告样本不可完全确定复现 |
| 锁定 release 落后于 master 修复 | 合理推断 | 基线稳定优先；后续单独同步并重跑全套验收 | 安全修复需建立持续跟踪流程 |
| Edge target 仍是 MV2 | 已验证：`v5.4.3.1` 的 Edge 构建合并 `manifest_version: 2` 的 common manifest | M1 如实验证 Edge MV2，不把浏览器名等同于 MV3 | 若发布目标要求 Edge MV3，需要评估上游新版本或新增迁移里程碑 |

## 进度日志

| # | 状态 | 完成时间 | 证据 | 意外与发现 |
| --- | --- | --- | --- | --- |
| 发现 | 已验证 | 2026-07-14 | `rtk npm run check`：3/3 通过；本地文件与设计文档只读审计 | 当前目录不是 Git 仓库 |
| 上游调研 | 已验证 | 2026-07-14 | 官方 URL、tag/SHA、GPL-3.0、`DEVELOPMENT.md`、GitHub Actions 工具链 | release tag 与 master 均可取，推荐稳定 release |
| Plan Gate | 已批准 | 2026-07-14 | 用户明确回复“我批准”并要求继续 | Q1-Q5 均采用推荐 A |
| M0 | 已验证（reviewer/verifier 修正） | 2026-07-14 | [`m0-green.txt`](evidence/m0-green.txt)、[`m0-negative.txt`](evidence/m0-negative.txt)、[`m1-red.txt`](evidence/m1-red.txt)、[`m1-gate-dry-run.txt`](evidence/m1-gate-dry-run.txt)、[`adguard-browser-extension.md`](../provenance/adguard-browser-extension.md) | 锁定 checkpoint 全树身份；修复错误分支诊断与 RTK 路径摘要污染；禁用 upstream push；补强 M1 差异、clean-worktree 与真实构建门禁 |
| M1 | 已验证 | 2026-07-14 | [`m1-branch-red.txt`](evidence/m1-branch-red.txt)、[`m1-green.txt`](evidence/m1-green.txt) | `main` 从锁定 tag 派生；上游源码零差异；隔离 Node `22.14.0` / pnpm `10.7.1` 下 install/lint/test/Chrome MV3/Edge MV2 build 全部通过 |
| M2 | 已验证（independent verifier / reviewer PASS） | 2026-07-15 | [`m2-green.txt`](evidence/m2-green.txt) | Node `22.14.0` / pnpm `10.7.1` 下 18/18 M2 门禁、lint、全量测试与 diff-check 通过；此前 reviewer findings 均已关闭；已验证不等于可发布 |
| M3 | 已实现、未验证 | 2026-07-15 | production commits `c1268baee`、`4a5d3685c`；[`m3-red.txt`](evidence/m3-red.txt) | 产品壳与空 `matches` manifest 修复已提交；独立 `m3-browser-qa.json` / PNG evidence 不存在，冻结的 M3 gate 尚不能形成 green receipt |
| M4 | Plan Gate 待批准 | 2026-07-15 | Chrome 扩展错误页、YouTube popup/过滤日志、源码与 build manifest 只读诊断 | 已确认 bootstrap 完整性缺口与 M4 自动验收缺失；尚未修改 production，尚未创建 M4 acceptance executable |
| M5 | 未开始 | - | - | - |

## Plan Gate 已批准项

用户已于 `2026-07-14` 批准以下组合并要求继续：

1. 接受 GPL-3.0 fork 与分发义务。
2. 产品定位为 ClearTube 通用内容拦截器，YouTube 为首要专项场景。
3. 保留 ClearTube 独立品牌，并明确披露基于 AdGuard Browser Extension。
4. 先做本地可追溯 fork，不创建远端仓库、不 push、不发布。
5. 锁定 `v5.4.3.1` / `bc9eba3677777bb76c320633c131477ff53afeb1`。

M0 完成后，用户已明确授权执行 M1 工作树替换；M1 已按锁定 tag 完成。M2 生产实现与 reviewer 历史发现均已闭环，independent verifier 与 reviewer 最终结论均为 PASS；M2 已验证但不代表可发布。第 5 个 final acceptance correction 待独立 reviewer 复审；M3 production 仍在 supervisor stash，尚未提交或验收。

## M0 验收报告

**成功标准**：原型 checkpoint 的根提交、完整 tree 与恢复分支血缘可机器校验，upstream 只允许官方 fetch 且 push 明确禁用，来源与锁定 tag/SHA 完整，正负门禁和原型回归通过，且 M1 在未导入基线时先于安装/构建明确失败。

**检查结果**

| 检查 | 命令 | 结果 | 证据 |
| --- | --- | --- | --- |
| 恢复点与来源锁定 | `rtk bash scripts/acceptance/m0-repository-baseline.sh` | ✅ exit 0；checkpoint/tree/ancestor、fetch=`official HTTPS`、push=`DISABLED`、tag/SHA 均通过 | [`m0-green.txt`](evidence/m0-green.txt) |
| 原型行为回归 | `rtk npm run check` | ✅ 3/3 tests passed | [`m0-green.txt`](evidence/m0-green.txt) |
| M0 负向矩阵 | `/tmp` 独立 clone 中分别运行同一 M0 脚本 | ✅ 6/6 均 exit 1；错误 branch、缺失 upstream、错误 fetch、未禁用 push、缺失 tag、缺失 provenance 均输出清晰 `M0 FAIL` | [`m0-negative.txt`](evidence/m0-negative.txt) |
| M1 负向门禁 | `rtk bash scripts/acceptance/m1-upstream-baseline.sh` | ✅ 验收预期为 red；exit 1，明确报告 fork HEAD 尚不包含锁定 SHA | [`m1-red.txt`](evidence/m1-red.txt) |
| M1 raw diff/白名单 dry-run | `/tmp` 锁定 tag 分支运行 M1 脚本 | ✅ 允许路径通过 raw diff 与 clean gate 后在 Node 版本处 red；禁止 `Extension/` 路径在逐 commit 白名单处 red；均未安装或构建 | [`m1-gate-dry-run.txt`](evidence/m1-gate-dry-run.txt) |

**复跑方式**：在 `/Users/asyncrustacean/projects/adblock` 的 `legacy/cleartube-prototype` 分支依次运行：

```bash
rtk bash scripts/acceptance/m0-repository-baseline.sh
rtk npm run check
rtk bash scripts/acceptance/m1-upstream-baseline.sh
```

前两项应退出 0；第三项在 M1 开始前应退出 1，并报告尚未导入锁定上游基线。

M0 负向矩阵的独立 clone 设置、命令和预期输出见 [`m0-negative.txt`](evidence/m0-negative.txt)；所有变体只修改 `/tmp` clone 的 branch、remote、tag 或 provenance，不修改项目 Git。

M1 门禁 dry-run 的允许/禁止路径临时 commit、raw diff 输出与未安装证明见 [`m1-gate-dry-run.txt`](evidence/m1-gate-dry-run.txt)。该 dry-run 不代表 M1 已执行。

**范围外**：M0 未切换、删除、移动或替换任何原型运行代码，未 checkout 上游工作树，未安装上游依赖，未创建远端 fork，未 push、发布或启动 M1。

**残余风险**：Git 恢复分支不是异地备份；`DISABLED` 通过无效 push URL 防止常规误操作，但不构成操作系统级网络隔离；GPL-3.0 与商标仍需发布前法律复核；锁定 release 可能落后于 `master` 的修复；该 tag 的 Edge target 是 MV2，不能作为 Edge MV3 证据。M0 验收时记录的工具链与工作树替换风险已由 M1 的隔离工具链和锁定 tag 分支闭环，后续里程碑仍须继续使用明确门禁。

## M1 验收报告

**成功标准**：`main` 从锁定 SHA 派生且仅增加治理资产，上游源码与 tag 一致，旧原型路径消失，并在 Node `22.14.0` / pnpm `10.7.1` 下真实通过 frozen install、lint、unit tests、Chrome MV3 与 Edge MV2 build 及精确 manifest 验证。

**检查结果**

| 检查 | 命令 | 结果 | 证据 |
| --- | --- | --- | --- |
| main branch red | `rtk bash scripts/acceptance/m1-upstream-baseline.sh` | ✅ 预期 exit 1；默认 Node `v25.9.0` 在安装前被拒绝 | [`m1-branch-red.txt`](evidence/m1-branch-red.txt) |
| 隔离工具链 | Volta Node 22 + `/tmp` pnpm 10.7.1 PATH | ✅ `node=v22.14.0`、`pnpm=10.7.1`；未改全局配置或 `package.json` | [`m1-green.txt`](evidence/m1-green.txt) |
| 完整 M1 门禁 | `rtk volta run --node 22.14.0 --no-pnpm ... rtk bash scripts/acceptance/m1-upstream-baseline.sh` | ✅ exit 0；frozen install、lint、1216 tests、Chrome MV3/Edge MV2 build、manifest 3/2 全部通过 | [`m1-green.txt`](evidence/m1-green.txt) |
| 上游原样基线 | `rtk proxy git diff --quiet v5.4.3.1 HEAD -- Extension tools package.json pnpm-lock.yaml LICENSE AGENTS.md` | ✅ exit 0；上游源码与锁定 tag 一致 | [`m1-green.txt`](evidence/m1-green.txt) |
| 恢复与 remote | `rtk git rev-parse legacy/cleartube-prototype`；`rtk git remote -v` | ✅ legacy/checkpoint/tag 保留；upstream official fetch / `DISABLED` push | [`m1-green.txt`](evidence/m1-green.txt) |

**复跑方式**：先在唯一临时目录准备 pnpm `10.7.1`，再把临时 pnpm bin 与 Volta Node 22 bin 置于内层 PATH：

```bash
rtk mktemp -d /tmp/cleartube-m1-toolchain.XXXXXX
rtk volta run --node 22.14.0 --no-pnpm rtk npm install --prefix <toolchain-dir> pnpm@10.7.1
rtk volta run --node 22.14.0 --no-pnpm rtk env PATH=<toolchain-dir>/node_modules/.bin:/Users/asyncrustacean/.volta/tools/image/node/22.14.0/bin:$PATH rtk node --version
rtk volta run --node 22.14.0 --no-pnpm rtk env PATH=<toolchain-dir>/node_modules/.bin:/Users/asyncrustacean/.volta/tools/image/node/22.14.0/bin:$PATH rtk pnpm --version
rtk volta run --node 22.14.0 --no-pnpm rtk env PATH=<toolchain-dir>/node_modules/.bin:/Users/asyncrustacean/.volta/tools/image/node/22.14.0/bin:$PATH rtk bash scripts/acceptance/m1-upstream-baseline.sh
```

版本输出必须精确为 `v22.14.0` 与 `10.7.1`，最终脚本必须输出 `M1 PASS`。

**范围外**：M1 未修改任何 `Extension/**`、`tools/**`、package/lockfile、LICENSE、AGENTS.md 或产品行为；未做品牌、隐私、遥测、YouTube 适配、集成测试、浏览器人工侧载、push、PR、发布或 M2 工作。

**残余风险**：本机 Volta 2.0.2 虽接受 `--pnpm 10.7.1`，却仍解析全局 pnpm `10.17.1`，因此复跑依赖 `/tmp` 隔离 pnpm；`node_modules` 与 dev build 是 ignored 本地产物，不是可移植制品；单元测试和构建通过不等于浏览器人工行为、隐私边界或商店发布验收；Edge target 在该 tag 仍是 MV2。

## M2 验收报告

**成功标准**：在 Node `22.14.0` / pnpm `10.7.1` 下，隐私语义、端点策略、许可证清单、分发文档、源码与 Chrome MV3 / Edge MV2 产物扫描必须全部通过；两类目标必须真实构建且 manifest 版本正确；lint、全量测试与 diff-check 必须通过；reviewer 历史发现必须全部关闭，并取得 independent verifier 与 reviewer 的最终 PASS。达到这些标准只表示 M2 已验证，不表示产品可发布。

**检查结果**

| 检查 | 命令或证据来源 | 结果 |
| --- | --- | --- |
| 锁定工具链 | 下文 Volta wrapper 分别执行 `rtk node --version`、`rtk pnpm --version` | ✅ `v22.14.0`；`10.7.1` |
| M2 完整门禁 | 下文 Volta wrapper 执行 `rtk bash scripts/acceptance/m2-privacy-and-license.sh` | ✅ exit 0；18/18 `M2 PASS`；包含 Chrome MV3 / Edge MV2 真实构建、manifest 校验以及源码/构建产物 scanner |
| 隐私语义 | 下文 Volta wrapper 执行 `rtk pnpm exec vitest run tests/src/background/privacy` | ✅ 8 test files passed；98 passed、22 skipped |
| 端点策略 | 下文 Volta wrapper 分别执行 endpoint fixture 与 `docs/network-endpoints.json` validator | ✅ fixture 与 product policy 均通过 |
| 许可证清单 | M2 门禁的 production inventory 子检查 | ✅ 本地 pnpm store index 缺失时启用确定性 fallback；生成结果 `cmp` 通过；validator 接受 230 个 production package versions |
| 静态质量 | 下文 Volta wrapper 执行 `rtk pnpm lint` | ✅ exit 0 |
| 全量单元测试 | 下文 Volta wrapper 执行 `rtk pnpm test` | ✅ 124 test files passed、4 skipped；1251 tests passed、91 skipped（1342 total） |
| 补丁格式 | `rtk proxy git diff --check` | ✅ exit 0 |
| 独立复核 | independent verifier；reviewer final | ✅ `VERIFIED PASS`；`PASS`，此前 findings 全部关闭 |

验收 checkpoint 为 `476947222`、`8e49d75c4`、`1c099566d`、`f3cb1cb9c`、`17e4d6da2`、`4002fc8a6`、`d3122a318`、`48bdf7bc2`。完整结构化收据见 [`m2-green.txt`](evidence/m2-green.txt)；该文件明确不是原始 stdout/stderr 日志。

**复跑方式**：先创建唯一临时目录，在 Volta Node `22.14.0` 下安装隔离的 pnpm `10.7.1`，再将临时 pnpm bin 与 Volta Node bin 置于每条 Node/pnpm 命令的内层 PATH。`<toolchain-dir>` 必须替换为第一条命令输出的实际目录：

```bash
rtk mktemp -d /tmp/cleartube-m2-toolchain.XXXXXX
rtk volta run --node 22.14.0 --no-pnpm rtk npm install --prefix <toolchain-dir> pnpm@10.7.1
rtk volta run --node 22.14.0 --no-pnpm rtk env PATH=<toolchain-dir>/node_modules/.bin:/Users/asyncrustacean/.volta/tools/image/node/22.14.0/bin:$PATH rtk node --version
rtk volta run --node 22.14.0 --no-pnpm rtk env PATH=<toolchain-dir>/node_modules/.bin:/Users/asyncrustacean/.volta/tools/image/node/22.14.0/bin:$PATH rtk pnpm --version
rtk volta run --node 22.14.0 --no-pnpm rtk env PATH=<toolchain-dir>/node_modules/.bin:/Users/asyncrustacean/.volta/tools/image/node/22.14.0/bin:$PATH rtk pnpm exec vitest run tests/src/background/privacy
rtk volta run --node 22.14.0 --no-pnpm rtk env PATH=<toolchain-dir>/node_modules/.bin:/Users/asyncrustacean/.volta/tools/image/node/22.14.0/bin:$PATH rtk node scripts/acceptance/fixtures/validate-m2-network-endpoints.mjs scripts/acceptance/fixtures/m2-network-endpoints.valid.json
rtk volta run --node 22.14.0 --no-pnpm rtk env PATH=<toolchain-dir>/node_modules/.bin:/Users/asyncrustacean/.volta/tools/image/node/22.14.0/bin:$PATH rtk node scripts/acceptance/fixtures/validate-m2-network-endpoints.mjs docs/network-endpoints.json
rtk volta run --node 22.14.0 --no-pnpm rtk env PATH=<toolchain-dir>/node_modules/.bin:/Users/asyncrustacean/.volta/tools/image/node/22.14.0/bin:$PATH rtk bash scripts/acceptance/m2-privacy-and-license.sh
rtk volta run --node 22.14.0 --no-pnpm rtk env PATH=<toolchain-dir>/node_modules/.bin:/Users/asyncrustacean/.volta/tools/image/node/22.14.0/bin:$PATH rtk pnpm lint
rtk volta run --node 22.14.0 --no-pnpm rtk env PATH=<toolchain-dir>/node_modules/.bin:/Users/asyncrustacean/.volta/tools/image/node/22.14.0/bin:$PATH rtk pnpm test
rtk proxy git diff --check
```

版本必须精确输出 `v22.14.0` 与 `10.7.1`；M2 脚本必须 exit 0、报告 18/18 检查通过并输出 `M2 PASS: privacy, endpoint, build artifact, and license policy verified`，其余命令也必须 exit 0。

**范围外**：M2 未做 ClearTube 产品壳或视觉重设计，未加入 YouTube 私有选择器，未开始 M3/M4/M5，未以真实浏览器网络抓包替代后续运行时验收，未创建远端 fork，未 push、创建 PR、生成商店包或发布，也未给出法律或商标许可结论。

**残余风险**：浏览器标准 `fetch` 不暴露请求前 DNS 解析结果，DNS rebinding 仍未被前置阻断；当前机器的 pnpm 本地 store index 缺失，许可证清单依赖已验证的 lockfile + installed manifests 确定性 fallback；源码与构建产物静态扫描不能证明真实浏览器中的全部网络行为；GPL-3.0 履约、第三方素材和 ClearTube / AdGuard 商标仍须在发布前由法律与品牌责任人复核。因此 M2 已验证不等于可发布。
