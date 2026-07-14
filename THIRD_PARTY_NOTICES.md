# ClearTube 第三方声明

ClearTube 基于 AdGuard Browser Extension，并在运行时依赖第三方 npm 包。生产依赖的逐包、逐版本、逐许可证标识清单见
[`docs/production-license-inventory.json`](docs/production-license-inventory.json)。该清单由锁定的
`pnpm-lock.yaml`、与其字节一致的 pnpm 安装图以及每个已安装包的 `package.json` 生成，不对许可证标识作猜测。

当前清单中出现的 manifest 许可证标识为：

- `(MIT AND BSD-3-Clause)`
- `(MIT OR CC0-1.0)`
- `(Unlicense OR Apache-2.0)`
- `0BSD`
- `Apache-2.0`
- `BSD-2-Clause`
- `BSD-3-Clause`
- `GPL-3.0`
- `GPL-3.0-only`
- `ISC`
- `MIT`
- `MPL-2.0`

这些字符串是各包 manifest 提供的标识，不是 ClearTube 对许可证适用范围或兼容性的独立法律判断。各包随安装内容保留的
许可证文件和源代码声明仍是查阅具体条款的事实来源。

## WebKit / Apple 开发者工具样式

以下保留资产带有 Apple Inc. 和 Anthony Ricaud 的源文件声明：

- `Extension/assets/css/devtools/elementsPanel.css`
- `Extension/assets/css/devtools/inspectorStyle.css`
- `Extension/assets/css/devtools/sidebarPane.css`
- `Extension/assets/css/devtools/inspectorSyntaxHighlight.css`

其中前三个文件保留的声明如下：

> Copyright (C) 2006, 2007, 2008 Apple Inc. All rights reserved.
>
> Copyright (C) 2009 Anthony Ricaud <rik@webkit.org>
>
> Redistribution and use in source and binary forms, with or without modification, are permitted provided that the
> following conditions are met:
>
> 1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following
>    disclaimer.
> 2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following
>    disclaimer in the documentation and/or other materials provided with the distribution.
> 3. Neither the name of Apple Computer, Inc. ("Apple") nor the names of its contributors may be used to endorse or
>    promote products derived from this software without specific prior written permission.
>
> THIS SOFTWARE IS PROVIDED BY APPLE AND ITS CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING,
> BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED.
> IN NO EVENT SHALL APPLE OR ITS CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
> CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA,
> OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT
> LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF
> ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

`inspectorSyntaxHighlight.css` 中的 Apple Inc. 声明继续保留在源文件头部。

## Chromium 开发者工具样式

`Extension/assets/css/devtools/inspectorCommon.css` 保留以下源文件声明：

> Copyright 2015 The Chromium Authors. All rights reserved.
>
> Use of this source code is governed by a BSD-style license that can be found in the LICENSE file.

这里的 `BSD` 描述按保留源文件原文记录；不会把仓库根目录的 GPL-3.0 `LICENSE` 误述为 Chromium 的许可证文本。

本文件用于汇总已验证的来源和保留声明，不构成法律意见，也不替代发布前对实际分发包的许可证复核。
