# ClearTube M2 网络端点策略

[`docs/network-endpoints.json`](network-endpoints.json) 是本策略的结构化事实源；本文件只提供便于人工审阅的说明。四个类别分别是
`automatic-filter-data`、`explicit-custom-subscription`、`disabled-vendor-service` 和
`user-navigation-or-documentation`。

## automatic-filter-data

只有 Edge MV2 内置过滤更新可自动访问 `filters.adtidy.org`：

| ID | 方法 | 路径 | 查询策略 |
| --- | --- | --- | --- |
| `builtin-metadata` | `GET` | `/extension/edge/filters.js` | 只允许 `v`、`lang`、`id`；禁止 `cid` |
| `builtin-i18n` | `GET` | `/extension/edge/filters_i18n.js` | 只允许 `v`、`lang`、`id`；禁止 `cid` |
| `builtin-rules` | `GET` | `/extension/edge/filters/{filter_id}.txt` | 不允许查询键；禁止 `cid` |
| `builtin-optimized-rules` | `GET` | `/extension/edge/filters/{filter_id}_optimized.txt` | 不允许查询键；禁止 `cid` |
| `builtin-same-origin-patch` | `GET` | `/extension/edge/patches/{filter_id_or_filter_id_optimized}/{same_variant_prefix}-s-{timestamp}-{period}.patch` | 不允许查询键；禁止 `cid` |
| `builtin-rules-last-modified` | `HEAD` | `/extension/edge/filters/{filter_id_or_filter_id_optimized}.txt` | 不允许查询键；禁止 `cid` |

Diff-Path patch 的目录和文件名前缀必须引用同一个已批准 ID/variant：普通 ID 两处都不含 `_optimized`，optimized ID 两处都包含它。
patch 成功后，上游 downloader 会对对应的完整普通或 optimized rules URL 发送一次 best-effort `HEAD`，只读取
`Last-Modified`。该请求没有 body，不得指向其他路径。

## explicit-custom-subscription

`custom-subscription` 表示用户明确添加的 HTTPS 文本过滤订阅，适用于 MV2 和 MV3。它不是自动厂商端点。实现拒绝 userinfo、本地/私网/
保留 IP literal、任何重定向、非过滤文本、超过 `20 MiB` 的响应以及任何活动 `!#include`。请求使用
`redirect: 'error'`；响应流逐 chunk 计数，超限时取消 reader 并中止底层 fetch。

浏览器 `fetch` 不提供请求前 DNS 解析地址，因而域名解析到私网和 DNS rebinding 仍是已记录的残余风险；不能把 IP literal 校验误述为
解决了该风险。

## disabled-vendor-service

以下服务在 MV2 与 MV3 都使用 `method=NONE`、`trigger=never`，不是可调用 allowlist：

- `api.agrd-tm.com` 和 `telemetry.service.agrd.dev` 的事件与 session start；
- `sb.adtidy.org` 的安全浏览查询；
- `chrome.adtidy.org` 的 rule statistics 与扩展 update check；
- `link.adtidy.org` 的厂商 forward；
- `reports.adguard.com`、`reports.adguard.info`、`reports.adguard.app` 的内容脚本作用域；
- `adguard.com`、`adguard.info`、`adguard.app` thank-you 页的内容脚本作用域。

所有禁用项都禁止 `cid` 和未知查询参数。JSON 保留旧端点的精确 origin/path，是为了让扫描器能证明它们在源码和构建产物中不可达，
并不表示仍会请求这些地址。

## user-navigation-or-documentation

`upstream-source-documentation` 是用户主动打开上游源码仓库的 HTTPS 导航，使用 `NAVIGATION` 和 `user-action`。文档链接不应被误分类
为自动遥测或后台请求。

本清单是静态策略与构建扫描的验收边界，不声称能观测浏览器自身、用户打开的网站或未来尚未审计的代码所产生的全部网络流量。
