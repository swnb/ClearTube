#!/usr/bin/env bash
set -euo pipefail

readonly M2_BASE_SHA="440d441ecce782c6553ec6d51e780466a1c5a68b"
readonly EXPECTED_BRANCH="main"
readonly EXPECTED_NODE_VERSION="v22.14.0"
readonly EXPECTED_PNPM_VERSION="10.7.1"
readonly CONTRACT_FIXTURE="scripts/acceptance/fixtures/m3-product-shell.mjs"
readonly ALLOW_DIRTY="${M3_ACCEPTANCE_ALLOW_DIRTY:-0}"

fail() {
    printf 'M3 FAIL: %s\n' "$1" >&2
    exit 1
}

# M3 may change only product identity, page presentation, focused contract tests,
# and acceptance evidence. Filtering, background state, messenger protocols, and
# the lockfile remain owned by their existing modules and milestones.
is_allowed_m3_path() {
    case "$1" in
        package.json \
        | tools/bundle/manifest.common.ts \
        | tools/bundle/rspack.common.ts \
        | Extension/_locales/en/messages.json \
        | Extension/_locales/zh_CN/messages.json \
        | Extension/assets/css/style.css \
        | Extension/assets/icons/* \
        | Extension/assets/images/logo.svg \
        | Extension/assets/images/logo-dark.svg \
        | Extension/assets/images/logo-shield.svg \
        | Extension/assets/images/cleartube-* \
        | Extension/pages/popup/index.html \
        | Extension/pages/options/index.html \
        | Extension/src/pages/popup/index.tsx \
        | Extension/src/pages/popup/components/* \
        | Extension/src/pages/popup/styles/* \
        | Extension/src/pages/options/index.tsx \
        | Extension/src/pages/options/components/* \
        | Extension/src/pages/options/styles/* \
        | tests/src/pages/product-shell/* \
        | tests/src/pages/popup/* \
        | tests/src/pages/options/product-shell/* \
        | tests/src/common/translators/* \
        | scripts/acceptance/m3-product-shell.sh \
        | scripts/acceptance/fixtures/m3-product-shell.mjs \
        | docs/provenance/adguard-browser-extension.md \
        | docs/specs/2026-07-14-adguard-fork-rebaseline.md \
        | docs/specs/evidence/m3-*)
            return 0
            ;;
        *)
            return 1
            ;;
    esac
}

validate_m3_path() {
    local path="$1"
    local context="$2"

    case "$path" in
        Extension/src/background/* \
        | Extension/src/content-script/* \
        | Extension/src/pages/services/messenger/* \
        | Extension/filters/* \
        | Extension/web-accessible-resources/* \
        | pnpm-lock.yaml)
            fail "$context 修改了 M3 明确禁止的 background、过滤内核、messenger 或 lockfile 路径：$path"
            ;;
    esac

    is_allowed_m3_path "$path" \
        || fail "$context 修改了 M3 白名单外路径：$path"
}

validate_path_stream() {
    local context="$1"
    local path

    while IFS= read -r path; do
        [[ -z "$path" ]] && continue
        validate_m3_path "$path" "$context"
    done
}

rtk proxy git rev-parse --is-inside-work-tree >/dev/null 2>&1 \
    || fail "当前目录不是 Git 仓库"

current_branch="$(rtk proxy git symbolic-ref --quiet --short HEAD 2>/dev/null)" \
    || fail "HEAD 未指向本地分支"
[[ "$current_branch" == "$EXPECTED_BRANCH" ]] \
    || fail "当前分支应为 ${EXPECTED_BRANCH}，实际为 ${current_branch}"

rtk proxy git cat-file -e "${M2_BASE_SHA}^{commit}" 2>/dev/null \
    || fail "缺少 M2 已验证基线 ${M2_BASE_SHA}"
rtk proxy git merge-base --is-ancestor "$M2_BASE_SHA" HEAD 2>/dev/null \
    || fail "当前 HEAD 不包含 M2 已验证基线 ${M2_BASE_SHA}"

while IFS= read -r commit; do
    [[ -z "$commit" ]] && continue
    validate_path_stream "提交 $commit" < <(
        rtk proxy git diff-tree --no-commit-id --name-only -r "$commit"
    )
done < <(rtk proxy git rev-list --reverse "${M2_BASE_SHA}..HEAD")

validate_path_stream "M3 最终 diff" < <(
    rtk proxy git diff --name-only "$M2_BASE_SHA" HEAD --
)

worktree_status="$(rtk proxy git status --porcelain=v1 --untracked-files=all)"
if [[ -n "$worktree_status" ]]; then
    [[ "$ALLOW_DIRTY" == "1" ]] \
        || fail "工作树不干净；仅红门禁开发可显式设置 M3_ACCEPTANCE_ALLOW_DIRTY=1"

    while IFS= read -r status_line; do
        [[ -z "$status_line" ]] && continue
        dirty_path="${status_line:3}"
        dirty_path="${dirty_path##* -> }"
        validate_m3_path "$dirty_path" "未提交改动"
    done <<< "$worktree_status"
fi

# Fixture phase "source" owns the complete product contract: ClearTube manifest
# and en/zh fallback, original multi-state icons, removal of vendor promotions,
# retained global/site/filter-list messenger flows, no direct DNR/storage/core
# writes, keyboard/focus/skip-link semantics, local diagnostics, and no statistics.
[[ -f "$CONTRACT_FIXTURE" ]] \
    || fail "缺少产品契约 fixture ${CONTRACT_FIXTURE}；M3 实现尚未开始"
rtk node "$CONTRACT_FIXTURE" source \
    || fail "M3 源码产品契约未通过"

node_version="$(rtk node --version 2>/dev/null)" \
    || fail "无法执行 Node.js；要求 ${EXPECTED_NODE_VERSION}"
[[ "$node_version" == "$EXPECTED_NODE_VERSION" ]] \
    || fail "Node.js 版本应为 ${EXPECTED_NODE_VERSION}，实际为 ${node_version}"

pnpm_version="$(rtk pnpm --version 2>/dev/null)" \
    || fail "无法执行 pnpm；要求 ${EXPECTED_PNPM_VERSION}"
[[ "$pnpm_version" == "$EXPECTED_PNPM_VERSION" ]] \
    || fail "pnpm 版本应为 ${EXPECTED_PNPM_VERSION}，实际为 ${pnpm_version}"

rtk pnpm lint || fail "pnpm lint 失败"
rtk pnpm test || fail "pnpm test 失败"
rtk pnpm dev chrome-mv3 || fail "Chrome MV3 dev build 失败"
rtk pnpm dev edge || fail "Edge MV2 dev build 失败"

# Fixture phase "build" parses both manifests and emitted locale/page/assets.
# It must prove manifest versions 3/2, ClearTube identity, en/zh-only fallback,
# exact icon dimensions, popup/options entries, and absence of vendor UI strings.
rtk node "$CONTRACT_FIXTURE" build \
    || fail "M3 构建产物契约未通过"

printf 'M3 PASS: branch=%s base=%s node=%s pnpm=%s\n' \
    "$current_branch" "$M2_BASE_SHA" "$node_version" "$pnpm_version"
