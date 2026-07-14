# ClearTube 隐私边界

本文记录 2026-07-14 M2 实现中已经由源码、测试和构建扫描约束的行为。结构化端点事实见
[`docs/network-endpoints.json`](docs/network-endpoints.json)。本文不构成隐私或法律保证；浏览器、用户配置及未来代码变更仍需要单独复核。

## 本地处理与敏感数据

ClearTube 在扩展进程内对浏览器请求、页面元素、过滤规则和设置进行 local 处理，并使用浏览器提供的本地存储保存配置。过滤需要在运行时
观察页面和请求，但 M2 的诊断、问题报告和共享设置不应发送或导出以下敏感内容：

- 页面或请求的 full URL；
- page body；
- 逐条 rule hit 详情；
- custom rules 文本；
- custom subscription 的 URL、标题和规则正文。

## 默认禁用的厂商服务

telemetry 事件、会话、实验分流及合成标识在运行时不可发送。厂商安全浏览、过滤命中统计、扩展自更新检查、推广通知、厂商转发与报告入口
也被禁用；导入配置、旧版本升级和 UI 更新不能恢复这些能力。浏览器自身管理的扩展更新不属于扩展发起的网络请求。

## 允许的自动过滤数据

Edge MV2 可以自动向 `filters.adtidy.org` 读取五类已审计过滤数据：metadata、i18n metadata、普通规则、optimized 规则及同源
Diff-Path patch。请求不得携带 `cid`；metadata 与 i18n 只允许 `v`、`lang`、`id` 查询键，其余三类不允许查询键。patch 模板固定为：

`/extension/edge/patches/{filter_id_or_filter_id_optimized}/{same_variant_prefix}-s-{timestamp}-{period}.patch`

目录和文件名前缀必须使用同一个 filter ID，并且同时包含或同时不包含 `_optimized`。patch 成功后，上游 downloader 会对对应完整规则 URL
发送一次无 body 的 best-effort `HEAD`，只用于读取 `Last-Modified`；目标必须是同 ID 的普通或 optimized rules URL，且不得携带 query。
Chrome MV3 的 M2 路径使用构建中打包的规则，不启用上述 Edge 更新 API。

## 用户明确添加的自定义订阅

custom subscription 只有在用户明确操作后才会获取，并必须满足以下边界：

- URL 必须为 HTTPS，不能含 userinfo；显式的本地、私网或保留 IP literal 会被拒绝；
- 请求使用 `redirect: 'error'`，任何重定向都会被拒绝，且 3xx 响应正文不会被读取；
- 响应必须是可接受的文本过滤内容，不能是 HTML 或其他非过滤文本；
- 最大响应为 `20 MiB`，即 `20 * 1024 * 1024` 字节；流式响应逐 chunk 统计原始字节数，超限时取消 reader 并中止底层 fetch；
- 任何活动 `!#include` 指令都会被拒绝。

标准浏览器 `fetch` 在请求前不公开域名解析结果。因此，域名解析到私网或在校验后发生 DNS rebinding 不能由当前实现可靠地预先阻断，
这是明确的 residual risk。用户应只订阅信任的 HTTPS 来源，并在来源异常时移除订阅。

## 用户触发的导航

上游源码、许可证或文档链接只能作为用户主动触发的页面导航；它们不属于后台 telemetry 或自动数据上报。完整分类与禁用端点清单以
`docs/network-endpoints.json` 为准。
