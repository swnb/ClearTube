#!/usr/bin/env bash
set -euo pipefail

readonly M2_BASE_SHA="440d441ecce782c6553ec6d51e780466a1c5a68b"
readonly FIRST_ACCEPTANCE_SHA="7c9241c57d415bab6c8d3cf287a7969d7639da30"
readonly EXPECTED_BRANCH="main"
readonly EXPECTED_NODE_VERSION="v22.14.0"
readonly EXPECTED_PNPM_VERSION="10.7.1"
readonly CONTRACT_FIXTURE="scripts/acceptance/fixtures/m3-product-shell.mjs"
readonly PRODUCT_TEST_DIR="tests/src/pages/product-shell"
readonly ALLOW_DIRTY="${M3_ACCEPTANCE_ALLOW_DIRTY:-0}"

fail() {
    printf 'M3 FAIL: %s\n' "$1" >&2
    exit 1
}

is_acceptance_executable_path() {
    case "$1" in
        scripts/acceptance/m3-product-shell.sh \
        | scripts/acceptance/fixtures/m3-product-shell.mjs \
        | tests/src/pages/product-shell/*)
            return 0
            ;;
        *)
            return 1
            ;;
    esac
}

is_m3_documentation_path() {
    case "$1" in
        docs/specs/2026-07-14-adguard-fork-rebaseline.md \
        | docs/specs/evidence/m3-*.txt \
        | docs/specs/evidence/m3-browser-qa.json \
        | docs/specs/evidence/m3-browser-qa/*)
            return 0
            ;;
        *)
            return 1
            ;;
    esac
}

# M3 production ownership is deliberately exact. The product shell may change
# identity, page entry branding, active promo render roots, and generated icon
# assets, but not store protocols, background/filtering code, or broad component
# and style subtrees.
is_allowed_m3_path() {
    case "$1" in
        tools/bundle/manifest.common.ts \
        | tools/bundle/rspack.common.ts \
        | Extension/_locales/en/messages.json \
        | Extension/_locales/zh_CN/messages.json \
        | Extension/assets/css/style.css \
        | Extension/assets/icons/cleartube-mark.svg \
        | Extension/assets/icons/on-16.png \
        | Extension/assets/icons/on-128.png \
        | Extension/assets/icons/on-19.png \
        | Extension/assets/icons/off-19.png \
        | Extension/assets/icons/warning-19.png \
        | Extension/assets/icons/loading-19.png \
        | Extension/assets/icons/update-available-19.png \
        | Extension/assets/icons/on-38.png \
        | Extension/assets/icons/off-38.png \
        | Extension/assets/icons/warning-38.png \
        | Extension/assets/icons/loading-38.png \
        | Extension/assets/icons/update-available-38.png \
        | Extension/pages/popup/index.html \
        | Extension/pages/options/index.html \
        | Extension/src/pages/popup/components/Popup/Popup.tsx \
        | Extension/src/pages/options/components/Options/Options-layout.tsx \
        | Extension/src/pages/options/components/Sidebar/Sidebar.tsx \
        | Extension/src/pages/options/components/General/General.tsx \
        | Extension/src/pages/options/components/About/About.jsx \
        | scripts/acceptance/m3-product-shell.sh \
        | scripts/acceptance/fixtures/m3-product-shell.mjs \
        | tests/src/pages/product-shell/* \
        | docs/specs/2026-07-14-adguard-fork-rebaseline.md \
        | docs/specs/evidence/m3-*.txt \
        | docs/specs/evidence/m3-browser-qa.json \
        | docs/specs/evidence/m3-browser-qa/*)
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
        | package.json \
        | pnpm-lock.yaml)
            fail "$context 修改了 M3 明确禁止的 background、过滤内核、messenger、package 或 lockfile 路径：$path"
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

commit_contains_path() {
    local commit="$1"
    local expected="$2"
    local path

    while IFS= read -r path; do
        [[ "$path" == "$expected" ]] && return 0
    done < <(rtk proxy git diff-tree --no-commit-id --name-only -r "$commit")

    return 1
}

commit_contains_product_test() {
    local commit="$1"
    local path

    while IFS= read -r path; do
        case "$path" in
            tests/src/pages/product-shell/*)
                return 0
                ;;
        esac
    done < <(rtk proxy git diff-tree --no-commit-id --name-only -r "$commit")

    return 1
}

[[ "$ALLOW_DIRTY" == "0" || "$ALLOW_DIRTY" == "1" ]] \
    || fail "M3_ACCEPTANCE_ALLOW_DIRTY 只能为 0 或 1"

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

m3_commits=()
while IFS= read -r commit; do
    [[ -z "$commit" ]] && continue
    m3_commits+=("$commit")
done < <(rtk proxy git rev-list --reverse "${M2_BASE_SHA}..HEAD")

commit_count="${#m3_commits[@]}"
[[ "$commit_count" -ge 1 ]] || fail "M2 基线后缺少 M3 acceptance commit"
[[ "${m3_commits[0]}" == "$FIRST_ACCEPTANCE_SHA" ]] \
    || fail "首个 M3 acceptance commit 应为 ${FIRST_ACCEPTANCE_SHA}，实际为 ${m3_commits[0]}"

acceptance_commit_count=0
commit_index=0
for commit in "${m3_commits[@]}"; do
    has_acceptance=0
    has_production=0
    commit_paths=()

    while IFS= read -r path; do
        [[ -z "$path" ]] && continue
        commit_paths+=("$path")
    done < <(rtk proxy git diff-tree --no-commit-id --name-only -r "$commit")

    for path in "${commit_paths[@]}"; do
        validate_m3_path "$path" "提交 $commit"
        if is_acceptance_executable_path "$path"; then
            has_acceptance=1
        elif ! is_m3_documentation_path "$path"; then
            has_production=1
        fi
    done

    [[ "$has_acceptance" == "0" || "$has_production" == "0" ]] \
        || fail "提交 $commit 混合了 acceptance executable 与 production 路径"

    if [[ "$commit_index" -lt 2 ]]; then
        [[ "$has_acceptance" == "1" ]] \
            || fail "M3 前两个 commit 必须是 acceptance-only；提交 $commit 未修改 acceptance executable"
        [[ "$has_production" == "0" ]] \
            || fail "M3 acceptance commit $commit 不得修改 production 路径"
        acceptance_commit_count=$((acceptance_commit_count + 1))
    else
        [[ "$has_acceptance" == "0" ]] \
            || fail "acceptance executable 已由前两个 commit 冻结；后续提交 $commit 不得修改"
    fi

    commit_index=$((commit_index + 1))
done

if [[ "$commit_count" -ge 2 ]]; then
    second_acceptance_commit="${m3_commits[1]}"
    commit_contains_path "$second_acceptance_commit" "scripts/acceptance/m3-product-shell.sh" \
        || fail "第二个 acceptance commit 必须修正 m3-product-shell.sh"
    commit_contains_path "$second_acceptance_commit" "$CONTRACT_FIXTURE" \
        || fail "第二个 acceptance commit 必须提交产品合同 fixture"
    commit_contains_product_test "$second_acceptance_commit" \
        || fail "第二个 acceptance commit 必须提交定向 product-shell Vitest"
    [[ "$acceptance_commit_count" == "2" ]] \
        || fail "M2 基线后必须恰有两个 acceptance commit"
fi

validate_path_stream "M3 最终 diff" < <(
    rtk proxy git diff --name-only "$M2_BASE_SHA" HEAD --
)

worktree_status="$(rtk proxy git status --porcelain=v1 --untracked-files=all)"
if [[ -n "$worktree_status" ]]; then
    [[ "$ALLOW_DIRTY" == "1" ]] \
        || fail "工作树不干净；仅里程碑开发可显式设置 M3_ACCEPTANCE_ALLOW_DIRTY=1"

    dirty_acceptance_count=0
    while IFS= read -r status_line; do
        [[ -z "$status_line" ]] && continue
        dirty_path="${status_line:3}"
        dirty_path="${dirty_path##* -> }"
        validate_m3_path "$dirty_path" "未提交改动"

        if is_acceptance_executable_path "$dirty_path"; then
            dirty_acceptance_count=$((dirty_acceptance_count + 1))
            [[ "$commit_count" == "1" ]] \
                || fail "acceptance executable 已冻结；第二个 acceptance commit 后不得再有未提交修改：$dirty_path"
        elif [[ "$commit_count" == "1" ]] && ! is_m3_documentation_path "$dirty_path"; then
            fail "committed-red 修正阶段不得混入 production 路径：$dirty_path"
        fi
    done <<< "$worktree_status"

    if [[ "$commit_count" == "1" ]]; then
        [[ "$dirty_acceptance_count" -gt 0 ]] \
            || fail "committed-red 修正阶段必须包含未提交 acceptance executable"
    fi
elif [[ "$commit_count" -lt 2 ]]; then
    fail "默认 clean checkpoint 要求前两个 acceptance commit 均已提交；当前只有 ${commit_count} 个"
fi

node_version="$(rtk node --version 2>/dev/null)" \
    || fail "无法执行 Node.js；要求 ${EXPECTED_NODE_VERSION}"
[[ "$node_version" == "$EXPECTED_NODE_VERSION" ]] \
    || fail "Node.js 版本应为 ${EXPECTED_NODE_VERSION}，实际为 ${node_version}"

pnpm_version="$(rtk pnpm --version 2>/dev/null)" \
    || fail "无法执行 pnpm；要求 ${EXPECTED_PNPM_VERSION}"
[[ "$pnpm_version" == "$EXPECTED_PNPM_VERSION" ]] \
    || fail "pnpm 版本应为 ${EXPECTED_PNPM_VERSION}，实际为 ${pnpm_version}"

printf 'M3 toolchain: node=%s pnpm=%s\n' "$node_version" "$pnpm_version"

[[ -f "$CONTRACT_FIXTURE" ]] \
    || fail "缺少已冻结的产品契约 fixture ${CONTRACT_FIXTURE}"
[[ -d "$PRODUCT_TEST_DIR" ]] \
    || fail "缺少已冻结的定向测试目录 ${PRODUCT_TEST_DIR}"

# The repository's typed ESLint project intentionally enumerates accepted M2
# fixtures and does not include this M3 .mjs path. Node owns this self-contained
# fixture's syntax check; the later full ESLint pass excludes only this file.
rtk node --check "$CONTRACT_FIXTURE" \
    || fail "M3 产品契约 fixture 语法检查失败"

rtk pnpm exec vitest run "$PRODUCT_TEST_DIR" \
    || fail "M3 定向 product-shell Vitest 失败"

# The source fixture aggregates the complete product contract before any full
# lint, test, or build. The committed-red checkpoint must fail here because the
# source still has the upstream AdGuard identity, not because an asset is absent.
rtk node "$CONTRACT_FIXTURE" source \
    || fail "M3 源码产品契约未通过"

rtk pnpm exec eslint \
    --cache \
    --max-warnings=0 \
    --ext .jsx,.js,.cjs,.mjs,.tsx,.ts \
    --ignore-pattern "$CONTRACT_FIXTURE" \
    . \
    || fail "全仓 ESLint 失败"
rtk pnpm lint:types || fail "全量 TypeScript lint 失败"
rtk pnpm test || fail "pnpm test 失败"
rtk pnpm dev chrome-mv3 || fail "Chrome MV3 dev build 失败"
rtk pnpm dev edge || fail "Edge MV2 dev build 失败"

# Build checks are static. Runtime keyboard/layout, console, and network proof
# must come from the independently generated m3-browser-qa evidence and cannot
# be substituted by this fixture.
rtk node "$CONTRACT_FIXTURE" build \
    || fail "M3 构建产物或独立浏览器证据契约未通过"

printf 'M3 PASS: branch=%s base=%s node=%s pnpm=%s acceptance_commits=%s\n' \
    "$current_branch" "$M2_BASE_SHA" "$node_version" "$pnpm_version" "$acceptance_commit_count"
