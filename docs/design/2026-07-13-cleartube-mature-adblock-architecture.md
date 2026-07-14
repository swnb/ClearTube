# ClearTube 成熟广告拦截器软件架构设计

状态：待确认（存在阻塞决策，未授权实现）  
最后更新：2026-07-13  
工作目录：`/Users/asyncrustacean/projects/adblock`  
Profiles：`architecture-heavy`、`api-contract`、`ui-browser`

## 背景与目标

将当前 YouTube 定点原型演进为一个面向 Chrome / Edge Manifest V3 的成熟内容拦截器：支持通用网络过滤、页面 cosmetic filtering、过滤列表、按站点停用、可诊断命中信息和 YouTube 专项兼容，同时保持本地处理、无遥测、可回归验证。

这里的“成熟”指具备可维护的规则与运行时体系，不承诺永久绕过任何网站的反拦截机制。YouTube 等站点会持续改变广告投放方式，真实兼容性必须由持续回归证据而不是宣传语证明。

## 非目标

- 不复制 AdBlock、Adblock Plus 或 uBlock Origin 的源码和品牌。
- 不在首个版本实现 uBO 高级动态防火墙的全部能力。
- 不依赖远程 JavaScript、WASM 或远端下发的任意可执行逻辑。
- 不上传浏览历史、页面内容、规则命中详情或用户自定义规则。
- 不在当前架构阶段修改生产代码。

## 现状证据

### Fact

- 当前扩展只匹配 YouTube / YouTube NoCookie，见 `manifest.json:46-59`。
- 网络层只有 8 条静态 DNR 规则，页面层由单一 `content.js` 负责选择器扫描、播放器处理、调度和统计。
- 当前视频广告在 `.ad-showing` 出现后才被静音、设为 16 倍速并跳到末尾，见 `content.js:83-132`；真实 Chrome 复现与此一致，广告仍可能短暂可见。
- `npm run check` 只验证 manifest/资源/JS 语法和三项 DNR 约束，没有浏览器运行、订阅、例外、cosmetic filtering、性能或真实广告回归。
- 当前目录不是 Git 仓库，没有可恢复检查点，也无法满足后续“验收脚本先红后绿并提交证据”的流程要求。

### Inference

- 当前实现适合作为 YouTube 兼容实验，不适合作为通用过滤内核继续扩张。
- 网络规则、页面选择器、站点开关、统计和 Chrome API 需要独立责任边界，否则无法分别测试和升级。

### Unknown

- 最终产品是全网通用还是 YouTube 专用。
- 项目能否采用 GPL-3.0 兼容许可证。
- 是否允许在当前目录初始化 Git。
- 首发渠道是本地侧载还是 Chrome Web Store；本文默认“先侧载验收，但不违反商店约束”。

## 官方能力边界与开源调研

| 能力 | 官方/原始证据 | 结论 |
| --- | --- | --- |
| MV3 网络过滤 | [Chrome DNR API](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest) | DNR 支持静态、动态、session 规则；静态规则保底 30,000，安全动态规则上限 30,000，每类正则规则最多 1,000。DNR 不能表达成熟过滤语法的全部语义。 |
| MV3 后台生命周期 | [Extension service worker lifecycle](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle) | service worker 可能随时休眠，不能依赖全局内存作为事实源；配置、订阅和编译状态必须持久化并可幂等恢复。 |
| 页面执行世界 | [chrome.scripting](https://developer.chrome.com/docs/extensions/reference/api/scripting)、[Content scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts) | 通用 DOM/cosmetic filtering 默认在 `ISOLATED` world；只有受信任、打包随扩展发布的站点适配逻辑才可进入 `MAIN` world。 |
| 远程代码 | [MV3 requirements](https://developer.chrome.com/docs/webstore/program-policies/mv3-requirements)、[Remote hosted code](https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code) | 远程规则可以作为数据，但不能成为任意逻辑解释器或远程可执行代码；snippet 能力必须随扩展打包并做允许列表。 |
| 成熟 MV3 引擎 | [eyeo Web Extensions monorepo](https://gitlab.com/eyeo/browser-extensions-and-premium/extensions/extensions)、[2026-06 releases](https://gitlab.com/eyeo/browser-extensions-and-premium/extensions/extensions/-/releases) | 当前 AdBlock / Adblock Plus Chrome MV3 构建仍由该仓库维护；其 WebExtension 过滤 SDK覆盖 DNR、内容过滤、订阅和 snippets 等核心能力。 |
| SDK 许可 | [WebExt Ad-Filtering Solution package metadata](https://gitlab.com/eyeo/adblockplus/abc/webext-ad-filtering-solution/-/blob/master/package.json?ref_type=heads) | `@eyeo/webext-ad-filtering-solution` 为 GPL-3.0；直接集成会把项目许可选择变成阻塞决策。旧独立仓库已归档并迁入 monorepo，不能锁定旧归档版本作为长期方案。 |
| uBO / uBO Lite | [uBlock Origin repository](https://github.com/gorhill/ublock)、[static filter syntax](https://github.com/gorhill/ublock/wiki/static-filter-syntax) | uBO 是 GPL-3.0 且拥有更广语法；完整 uBO 的 Chrome MV2 路线已结束，MV3 应参考 uBO Lite 的构建期规则转换思想，而不是复制其代码或假定语法完全可移植。 |
| 过滤列表 | [EasyList license](https://easylist.to/pages/licence.html)、[EasyList policy](https://easylist.to/pages/policy.html) | EasyList / EasyPrivacy 是成熟上游数据，采用 GPL-3.0 或 CC BY-SA 双许可；需保留归属、版本、更新时间和单独的第三方许可清单。 |

### 候选方案

| 方案 | 选择 | 好处 | 代价 | 适用边界 |
| --- | --- | --- | --- | --- |
| A. 集成 eyeo WebExtension 过滤 SDK | 推荐，待许可确认 | 复用当前仍在生产使用的 MV3 规则引擎、订阅、内容过滤和例外语义；最快形成可靠基线 | GPL-3.0；依赖升级与 SDK 适配成本；不能把 SDK 内部实现当成本项目公共 API | 开源、GPL 兼容的通用拦截器 |
| B. 自研 ABP/EasyList 子集编译器与运行时 | 仅在拒绝 GPL 时考虑 | 许可与产品边界可控 | 规则语法、DNR 转换、cosmetic filtering、例外和更新都要长期维护；高误拦截风险 | 需要闭源或宽松许可证，且愿意承担长期内核成本 |
| C. fork uBO/uBO Lite | 不推荐 | 功能面成熟 | GPL-3.0；品牌和上游同步成本高；与“演进当前产品”不匹配 | 明确要维护上游派生发行版时才适合 |

推荐采用 A，并把第三方 SDK 封装在窄适配器后；ClearTube 自有代码只拥有策略、产品状态、UI、诊断、站点适配和验收。

## 模块边界与源码组织

```mermaid
flowchart LR
  U["用户 / Popup / Options"] --> P["Policy Service"]
  P --> S["State Repository"]
  P --> E["Filtering Engine Adapter"]
  R["Bundled Rules + Subscription Metadata"] --> E
  E --> D["Chrome DNR"]
  E --> C["Cosmetic Content Runtime"]
  P --> C
  A["Packaged Site Adapters"] --> C
  C --> W["Web Page / YouTube"]
  E --> X["Local Diagnostics"]
  C --> X
  X --> U
```

| 模块 | 职责 | 状态所有权 | 允许依赖 | 禁止依赖 |
| --- | --- | --- | --- | --- |
| `src/background/` | 薄 service worker 入口、事件注册、恢复编排 | 无长期内存事实源 | policy、engine adapter、repository | DOM、具体站点选择器 |
| `src/engine/` | 封装第三方过滤 SDK；提供稳定本地接口 | SDK 运行态与编译状态的适配 | SDK、Chrome adapter | popup DOM、站点业务 |
| `src/policy/` | 全局/站点启停、订阅选择、例外优先级 | 规则策略事实模型 | repository、engine interface | 直接调用页面 DOM |
| `src/storage/` | schema 版本、迁移、原子读写、恢复 | 持久配置与本地统计 | Chrome storage / IndexedDB adapter | UI、站点规则 |
| `src/content/` | 通用 cosmetic filtering 与消息边界 | 每 frame 瞬时状态 | engine content runtime、policy snapshot | 持久化写入、远程代码 |
| `src/site-adapters/youtube/` | YouTube 专项、打包受信任的兼容逻辑 | 每页面广告会话 | 明确的 content/site-adapter interface | 通用规则编译、任意远程脚本 |
| `src/ui/` | popup/options/诊断视图 | UI 镜像状态 | application commands/queries | 直接写 DNR、直接改 SDK 状态 |
| `tools/rules/` | 构建期规则获取、校验、归属和 DNR 产物 | 构建 artifact | 固定上游、校验器 | 浏览器运行态、用户浏览数据 |
| `tests/` | unit/contract/browser/fixture/real-smoke 验收 | 测试证据 | 公共接口和固定样本 | 未记录的线上手工结论 |

依赖方向：入口和 UI 依赖本地稳定接口；本地接口适配第三方 SDK 与 Chrome API；站点适配不能反向成为通用内核依赖。

## 软件接口说明

### 接口：`PolicyService.resolveForUrl`

职责：把全局开关、站点例外、订阅状态和临时 session 选择解析为一个页面可执行策略。

| 项 | 说明 |
| --- | --- |
| 调用形式 | async function / message query |
| 输入 | `url: string`（必须为浏览器提供或已验证 URL）；`tabId?: number`；`frameId?: number` |
| 输出 | `{ enabled, networkMode, cosmeticMode, siteAdapter, revision }` |
| 默认 | 未匹配例外时继承全局启用；无可用 adapter 时 `siteAdapter=null` |
| 错误 | 非法 URL 返回 typed error；存储不可用时 fail-safe 为“不改变现有浏览器规则”，并记录本地诊断 |
| 兼容性 | 新字段只能可选添加；`revision` 单调递增，消费者忽略旧 revision |

不变量：显式站点停用优先于订阅和 adapter；旧异步结果不能覆盖新策略。

### 接口：`FilteringEngineAdapter.applyPolicy`

职责：把产品策略映射到 SDK/DNR/content runtime，隔离第三方 API。

| 项 | 说明 |
| --- | --- |
| 输入 | `ResolvedPolicy`、当前 `engineRevision` |
| 输出 | `{ appliedRevision, enabledRulesets, warnings }` |
| 同步性 | async、同一作用域串行、重复调用幂等 |
| 错误 | 配额不足、规则无效、SDK 初始化失败必须结构化返回；不得静默吞错 |
| 恢复 | service worker 重启后从持久状态重建；不得依赖模块全局变量 |

不变量：只有最后一个 revision 生效；停用站点不得继续执行 cosmetic/site adapter 动作。

### 接口：`SiteAdapter`

职责：隔离快速变化站点的专项兼容逻辑，首个实现为 YouTube。

| 字段 | 类型 | 含义与约束 |
| --- | --- | --- |
| `id` | string | 稳定 ID，例如 `youtube` |
| `matches` | bundled match patterns | 随扩展打包；不得远程修改为可执行逻辑 |
| `world` | `ISOLATED` 或 `MAIN` | 默认 `ISOLATED`；`MAIN` 必须有明确安全评审和固定代码 |
| `revision` | integer | 与回归样本、诊断记录绑定 |
| `activate/deactivate` | lifecycle methods | 可重复调用；必须恢复扩展改动的瞬时页面状态 |
| `diagnostics` | bounded local events | 不含完整 URL 查询参数、页面文本或用户身份信息 |

错误语义：adapter 失效应退化为通用过滤并给出本地可诊断状态，不得阻断正文播放。

## 数据与状态所有权

```mermaid
erDiagram
  USER_POLICY ||--o{ SITE_EXCEPTION : contains
  USER_POLICY ||--o{ SUBSCRIPTION_STATE : enables
  SUBSCRIPTION_STATE ||--o{ RULESET_ARTIFACT : materializes
  RULESET_ARTIFACT ||--o{ RULESET_DIAGNOSTIC : reports
  SITE_ADAPTER ||--o{ ADAPTER_DIAGNOSTIC : reports
```

- `USER_POLICY`：本地唯一；由 UI command 修改，policy service 校验。
- `SITE_EXCEPTION`：按 registrable domain 或明确 URL scope；删除即恢复继承，不级联删除规则资产。
- `SUBSCRIPTION_STATE`：记录源、许可、版本/时间、启用状态和最后成功更新；更新失败保留最后一个已验证版本。
- `RULESET_ARTIFACT`：构建期静态产物与运行时动态例外分开；不可用产物不得替换当前有效产物。
- `DIAGNOSTIC`：有界、本地、可清除；不得包含页面正文或完整浏览历史。

## 关键运行时流程

```mermaid
sequenceDiagram
  participant Chrome
  participant SW as Service Worker
  participant Policy
  participant Engine
  participant Content
  participant Page

  Chrome->>SW: install/start/navigation event
  SW->>Policy: load versioned state
  Policy-->>SW: resolved policy + revision
  SW->>Engine: start/applyPolicy(revision)
  Engine->>Chrome: enable static + dynamic exception rules
  Chrome->>Content: document_start
  Content->>Policy: request page snapshot
  Policy-->>Content: cosmetic/adapter policy
  Content->>Page: apply cosmetic rules / packaged adapter
  Content-->>SW: bounded diagnostic event
```

更新规则时采用“下载数据 → 校验格式/许可元数据 → 编译/转换 → 配额检查 → 原子切换 → 保留上一版本”的流程；任何一步失败都不得清空当前有效规则。

## 质量属性与验收输入

| 属性 | 场景与通过标准 | 证据 |
| --- | --- | --- |
| 拦截正确性 | 固定网络 fixture 中所有应拦截/应放行样本均匹配预期；至少一个负向误拦截集 | unit/contract test、规则映射报告 |
| 页面正确性 | cosmetic fixture 中广告节点在首个可绘制验收点前不可见；正文节点不被隐藏 | browser test screenshot + DOM assertions |
| YouTube | 前贴/中插/连续广告样本不可见、不可听；正文视频的声音、倍速、暂停状态不被破坏；真实线上结果单独标记为 smoke 而非确定性单测 | 可重放 fixture + Chrome browser smoke 证据 |
| 状态一致性 | 全局/站点开关在 service worker 重启、快速切换、多标签下最终只应用最新 revision | integration tests |
| 规则更新 | 损坏、超配额、超时更新均保留最后有效规则；成功更新可追溯到源与许可 | fault-injection tests + artifact manifest |
| 性能 | 在约定 fixture 上记录 content CPU、DOM 扫描次数、规则编译时间和包体；阈值在 Plan Gate 确认，未确认前不得宣称“轻量” | benchmark report |
| 隐私 | 静态扫描和浏览器测试确认无遥测 endpoint；诊断不记录页面正文/完整 URL；权限有逐项理由 | privacy/permission report |
| 可维护性 | 第三方 SDK 只经 adapter 访问；站点选择器只存在于对应 adapter/asset | dependency-boundary test |

## 风险矩阵

| 风险 | 影响 | 缓解 | 剩余风险 |
| --- | --- | --- | --- |
| GPL 许可与产品意图冲突 | 无法合法采用推荐引擎 | Plan Gate 前明确项目许可；拒绝 GPL 则切换自研路线 | 自研路线显著增加成本 |
| MV3 规则配额/语义损失 | 部分过滤规则无法表达 | 构建报告列出 accepted/dropped/degraded；分层静态与动态规则 | 无法达到 MV2 完整能力 |
| 远程列表被视为逻辑 | 商店拒审或安全风险 | 只允许声明式过滤数据；所有 snippet/adapter 代码打包并审查 | 商店解释仍需发布前审查 |
| YouTube 私有结构变化 | 广告漏过或正文破坏 | 站点 adapter 隔离、fail-open、真实 smoke、可回滚 revision | 无法保证永久有效 |
| service worker 休眠 | 状态丢失或重复注册 | versioned repository、幂等启动、故障注入 | Chrome 版本差异 |
| 误拦截 | 网站功能损坏 | 例外优先级、负向 fixture、站点快速停用 | 上游列表错误仍可能发生 |

## 待确认问题

### 必须现在确认

1. **产品范围**
   - A：Chrome/Edge 全网通用拦截器，YouTube 为优先专项场景。
   - B：只做 YouTube，但达到更高稳定性。
   - 推荐 A；否则没有必要引入完整过滤订阅和通用 cosmetic engine。

2. **许可证与内核路线**
   - A：接受 GPL-3.0 兼容开源项目，集成 eyeo SDK 与 EasyList/EasyPrivacy。
   - B：保持自有代码可闭源/宽松许可，自研内核，只把公开实现作为架构参考。
   - 推荐 A；B 需要把规则编译器、运行时、兼容矩阵和长期维护全部纳入范围。

3. **版本管理**
   - A：允许在当前目录初始化 Git，并从当前文件建立基线检查点。
   - B：不初始化 Git；则无法按项目要求进行提交式红→绿验收与高风险回滚，执行阶段保持阻塞。
   - 推荐 A。

### 可带假设推进

- 首发先支持 Chrome / Edge，最低 Chrome 版本在 SDK POC 后确定；Firefox/Safari 不进入首轮。
- 首发先侧载验收，但代码、权限和远程资源策略按 Chrome Web Store 要求设计。
- 默认无 Acceptable Ads 商业白名单；只有用户明确的站点例外。
- 默认启用 EasyList + EasyPrivacy；其他地区/烦扰列表由用户选择。
- 首轮 UI 包含全局开关、当前站点停用、列表状态、基础诊断；元素选择器和高级规则编辑后置。

## 对后续里程碑的输入

| 架构项 | 建议 owner milestone | 必须触及 | 禁止触及 | 必须验收 |
| --- | --- | --- | --- | --- |
| 仓库、许可、构建基线 | M0-bootstrap | Git/许可证/依赖锁定/构建产物边界 | 广告行为改动 | clean build + license inventory |
| SDK 可行性与 adapter | M1-engine-poc | engine adapter、固定网络/cosmetic fixtures | UI 重做、YouTube 私有字段 | 验收脚本先红后绿；DNR+cosmetic 正反例 |
| 规则资产与订阅 | M2-rules | 构建期静态规则、元数据、配额/降级报告 | 远程可执行逻辑 | 损坏/超配额保留旧版本 |
| 策略与站点例外 | M3-policy | versioned state、revision、service worker 恢复 | YouTube 专项 | 重启/竞态/多标签集成测试 |
| YouTube adapter | M4-youtube | 打包 adapter、fixture、真实 smoke | 通用内核特殊化 | 广告不可见/不可听且正文状态保持 |
| Popup/options/diagnostics | M5-ui | commands/queries、站点停用、规则状态 | UI 直接写 SDK/DNR | 浏览器关键用户旅程 |
| 发布质量 | M6-release | 性能、隐私、权限、包体、升级/回滚 | 未验收功能 | 可复跑发布报告 |

## 架构验收状态

- 已完成：现有代码证据、MV3 官方边界、开源候选、模块/接口/状态/流程、风险与验收输入。
- 阻塞：产品范围、GPL 路线、Git 初始化尚未获得用户确认。
- 未授权：生产代码、依赖安装、`git init`、许可证变更、manifest 权限扩大。
- 下一步：用户确认阻塞问题后更新本文为“已确认”，再由 `spec-driven-development` 生成带可运行验收命令的 milestone spec，并提交 Plan Gate。
