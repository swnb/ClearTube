# ClearTube fork 修改说明

## 基线

- 修改日期：2026-07-14
- 上游项目：AdGuard Browser Extension
- 上游版本：v5.4.3.1
- 上游提交：`bc9eba3677777bb76c320633c131477ff53afeb1`
- 上游地址：<https://github.com/AdguardTeam/AdguardBrowserExtension>

ClearTube 是基于上述锁定基线的修改版本，不是上游官方发布。

## M2 已修改范围

- 将 telemetry 事件、会话、实验分流和合成客户端标识改为不可发送，并让默认值、导入、升级和 UI 写入都无法重新启用这些远端能力。
- 禁用厂商安全浏览查询、rule hit 统计上报、扩展自更新检查、推广通知以及厂商转发/卸载/报告链接。
- 从 manifest 构建输入移除厂商报告页和 thank-you 页的内容脚本作用域。
- 保留 Edge MV2 内置过滤数据自动更新，但只允许已审计的 `filters.adtidy.org` 路径和查询参数；同源 Diff-Path
  的目录 ID 与文件名前缀必须属于同一个普通或 optimized 变体。patch 成功后的 best-effort `HEAD` 只访问对应完整规则 URL，
  不携带 query 或 body，并只用于读取 `Last-Modified`。
- 将 custom subscription 与内置更新分离：仅在用户明确添加时获取 HTTPS 文本订阅；请求使用 `redirect: 'error'` 拒绝所有重定向，
  并限制 URL、内容类型、响应大小及 `!#include`。流式响应超限时取消 reader 并中止底层 fetch。
- 对问题报告和共享配置进行 privacy 缩减，不包含完整页面 URL、页面正文、逐条 rule hit、custom rules 或自定义订阅内容。
- 增加 M2 隐私语义测试、源码与构建产物扫描、端点 inventory、生产依赖许可证 inventory 及分发说明。

## 范围外

本阶段未进行 ClearTube 品牌 UI、图标或文案重设计，未增加 YouTube 私有选择器，也未执行发布、商店上传或法律审查；这些内容不应从
本修改说明推断为已完成。
