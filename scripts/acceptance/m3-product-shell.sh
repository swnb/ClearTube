#!/usr/bin/env bash
set -euo pipefail

readonly M2_BASE_SHA="440d441ecce782c6553ec6d51e780466a1c5a68b"
readonly FIRST_ACCEPTANCE_SHA="7c9241c57d415bab6c8d3cf287a7969d7639da30"
readonly SECOND_ACCEPTANCE_SHA="b100ad0e00bcc05b4b2908faac8fadce020237a1"
readonly THIRD_ACCEPTANCE_SHA="87f149e83131af1b5127d6d51682fc8411ec969d"
readonly CLEAN_RED_RECEIPT_SHA="e30cae671da6aec191968d73a5c9cb9c89c0c613"
readonly EXPECTED_BRANCH="main"
readonly EXPECTED_NODE_VERSION="v22.14.0"
readonly EXPECTED_PNPM_VERSION="10.7.1"
readonly CONTRACT_FIXTURE="scripts/acceptance/fixtures/m3-product-shell.mjs"
readonly PRODUCT_TEST_DIR="tests/src/pages/product-shell"
readonly BRAND_ASSET_PROVENANCE="docs/brand/cleartube-assets.md"
readonly LEGACY_BRANCH="legacy/cleartube-prototype"
readonly ALLOW_DIRTY="${M3_ACCEPTANCE_ALLOW_DIRTY:-0}"

readonly -a M3_ASSET_PATHS=(
    "Extension/assets/icons/cleartube-mark.svg"
    "Extension/assets/icons/on-16.png"
    "Extension/assets/icons/on-128.png"
    "Extension/assets/icons/on-19.png"
    "Extension/assets/icons/off-19.png"
    "Extension/assets/icons/warning-19.png"
    "Extension/assets/icons/loading-19.png"
    "Extension/assets/icons/update-available-19.png"
    "Extension/assets/icons/on-38.png"
    "Extension/assets/icons/off-38.png"
    "Extension/assets/icons/warning-38.png"
    "Extension/assets/icons/loading-38.png"
    "Extension/assets/icons/update-available-38.png"
)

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

is_browser_evidence_path() {
    case "$1" in
        docs/specs/evidence/m3-browser-qa.json \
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
        | docs/brand/cleartube-assets.md \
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

has_single_parent_commit() {
    local commit="$1"
    local -a revision_line

    read -r -a revision_line <<< "$(rtk proxy git rev-list --parents -n 1 "$commit")"
    [[ "${#revision_line[@]}" == "2" ]]
}

assert_single_parent_commit() {
    local commit="$1"

    has_single_parent_commit "$commit" \
        || fail "M3 提交 $commit 必须恰有一个 parent；merge commit 不允许进入里程碑历史"
}

assert_git_history_primitives() {
    local merge_probe

    merge_probe="$(rtk proxy git rev-list --min-parents=2 -1 "$M2_BASE_SHA")"
    [[ -n "$merge_probe" ]] || fail "无法从 M2 历史取得 merge commit 负测样本"
    ! has_single_parent_commit "$merge_probe" \
        || fail "single-parent 判定错误接受了真实 merge commit $merge_probe"
}

assert_repo_native_asset_history() {
    local asset_path
    local current_blob
    local legacy_blob
    local legacy_path
    local metadata
    local -a legacy_asset_blobs=()

    if rtk proxy git cat-file -e "${M2_BASE_SHA}:Extension/assets/icons/cleartube-mark.svg" 2>/dev/null; then
        fail "cleartube-mark.svg 必须在 M2 后从零创建，M2 基线中不应存在"
    fi

    rtk proxy git cat-file -e "refs/heads/${LEGACY_BRANCH}^{commit}" 2>/dev/null \
        || fail "缺少 legacy 资产对比基线 ${LEGACY_BRANCH}"

    while IFS=$'\t' read -r metadata legacy_path; do
        [[ -z "$legacy_path" ]] && continue
        case "$legacy_path" in
            *.png | *.svg | *.jpg | *.jpeg | *.webp | *.gif | *.ico | *icon* | *logo* | *image*)
                read -r _ _ legacy_blob <<< "$metadata"
                legacy_asset_blobs+=("$legacy_blob")
                ;;
        esac
    done < <(rtk proxy git ls-tree -r "$LEGACY_BRANCH")

    for asset_path in "${M3_ASSET_PATHS[@]}"; do
        [[ -f "$asset_path" ]] || continue
        current_blob="$(rtk proxy git hash-object "$asset_path")"
        for legacy_blob in "${legacy_asset_blobs[@]}"; do
            [[ "$current_blob" != "$legacy_blob" ]] \
                || fail "$asset_path 与 ${LEGACY_BRANCH} 中的 legacy 图像 blob 完全相同，不得复用"
        done
    done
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

assert_git_history_primitives
assert_repo_native_asset_history

m3_commits=()
while IFS= read -r commit; do
    [[ -z "$commit" ]] && continue
    m3_commits+=("$commit")
done < <(rtk proxy git rev-list --reverse "${M2_BASE_SHA}..HEAD")

commit_count="${#m3_commits[@]}"
[[ "$commit_count" -ge 4 ]] || fail "M2 基线后缺少三个 acceptance checkpoint 或 clean red receipt"
[[ "${m3_commits[0]}" == "$FIRST_ACCEPTANCE_SHA" ]] \
    || fail "首个 M3 acceptance commit 应为 ${FIRST_ACCEPTANCE_SHA}，实际为 ${m3_commits[0]}"
[[ "${m3_commits[1]}" == "$SECOND_ACCEPTANCE_SHA" ]] \
    || fail "第二个 M3 acceptance commit 应为 ${SECOND_ACCEPTANCE_SHA}，实际为 ${m3_commits[1]}"
[[ "${m3_commits[2]}" == "$THIRD_ACCEPTANCE_SHA" ]] \
    || fail "第三个 M3 acceptance commit 应为 ${THIRD_ACCEPTANCE_SHA}，实际为 ${m3_commits[2]}"
[[ "${m3_commits[3]}" == "$CLEAN_RED_RECEIPT_SHA" ]] \
    || fail "M3 clean red receipt commit 应为 ${CLEAN_RED_RECEIPT_SHA}，实际为 ${m3_commits[3]}"

acceptance_commit_count=0
commit_index=0
production_commit_count=0
browser_evidence_commit_count=0
last_production_index=-1
last_browser_evidence_index=-1
for commit in "${m3_commits[@]}"; do
    assert_single_parent_commit "$commit"

    has_acceptance=0
    has_production=0
    has_browser_evidence=0
    commit_paths=()

    while IFS= read -r path; do
        [[ -z "$path" ]] && continue
        commit_paths+=("$path")
    done < <(rtk proxy git diff-tree --no-commit-id --name-only -r "$commit")

    for path in "${commit_paths[@]}"; do
        validate_m3_path "$path" "提交 $commit"
        if is_acceptance_executable_path "$path"; then
            has_acceptance=1
        elif is_browser_evidence_path "$path"; then
            has_browser_evidence=1
        elif ! is_m3_documentation_path "$path"; then
            has_production=1
        fi
    done

    [[ "$has_acceptance" == "0" || "$has_production" == "0" ]] \
        || fail "提交 $commit 混合了 acceptance executable 与 production 路径"
    if [[ "$has_browser_evidence" == "1" ]]; then
        [[ "$has_acceptance" == "0" && "$has_production" == "0" ]] \
            || fail "浏览器 QA evidence 提交 $commit 不得混入 production 或 acceptance executable"
        [[ "$last_production_index" -ge 0 ]] \
            || fail "浏览器 QA evidence 提交 $commit 必须晚于至少一个 M3 production commit"
        browser_evidence_commit_count=$((browser_evidence_commit_count + 1))
        last_browser_evidence_index="$commit_index"
    fi

    if [[ "$has_production" == "1" ]]; then
        production_commit_count=$((production_commit_count + 1))
        last_production_index="$commit_index"
    fi

    if [[ "$commit_index" -lt 3 ]]; then
        [[ "$has_acceptance" == "1" ]] \
            || fail "M3 前三个 commit 必须是 acceptance-only；提交 $commit 未修改 acceptance executable"
        [[ "$has_production" == "0" ]] \
            || fail "M3 acceptance commit $commit 不得修改 production 路径"
        [[ "$has_browser_evidence" == "0" ]] \
            || fail "M3 acceptance commit $commit 不得包含浏览器 QA evidence"
        acceptance_commit_count=$((acceptance_commit_count + 1))
    elif [[ "$commit_index" == "3" ]]; then
        [[ "$has_acceptance" == "0" && "$has_production" == "0" && "$has_browser_evidence" == "0" ]] \
            || fail "M3 clean red receipt $commit 必须是 docs-only"
    elif [[ "$commit_index" == "4" ]]; then
        [[ "$has_acceptance" == "1" ]] \
            || fail "M3 第五个 commit 必须是最终 acceptance-only correction"
        [[ "$has_production" == "0" ]] \
            || fail "M3 最终 acceptance correction $commit 不得修改 production 路径"
        [[ "$has_browser_evidence" == "0" ]] \
            || fail "M3 最终 acceptance correction $commit 不得包含浏览器 QA evidence"
        acceptance_commit_count=$((acceptance_commit_count + 1))
    else
        [[ "$has_acceptance" == "0" ]] \
            || fail "acceptance executable 已由最终 correction 冻结；后续提交 $commit 不得修改"
    fi

    commit_index=$((commit_index + 1))
done

if [[ "$commit_count" -ge 3 ]]; then
    third_acceptance_commit="${m3_commits[2]}"
    commit_contains_path "$third_acceptance_commit" "scripts/acceptance/m3-product-shell.sh" \
        || fail "第三个 acceptance commit 必须修正 m3-product-shell.sh"
    commit_contains_path "$third_acceptance_commit" "$CONTRACT_FIXTURE" \
        || fail "第三个 acceptance commit 必须提交产品合同 fixture"
    commit_contains_product_test "$third_acceptance_commit" \
        || fail "第三个 acceptance commit 必须提交或修正定向 product-shell Vitest"
fi

if [[ "$commit_count" -ge 5 ]]; then
    final_acceptance_commit="${m3_commits[4]}"
    commit_contains_path "$final_acceptance_commit" "scripts/acceptance/m3-product-shell.sh" \
        || fail "最终 acceptance correction 必须修正 m3-product-shell.sh"
    commit_contains_path "$final_acceptance_commit" "$CONTRACT_FIXTURE" \
        || fail "最终 acceptance correction 必须修正产品合同 fixture"
    commit_contains_path "$final_acceptance_commit" "tests/src/pages/product-shell/surface-presence.test.tsx" \
        || fail "最终 acceptance correction 必须修正 surface presence test"
    [[ "$acceptance_commit_count" == "4" ]] \
        || fail "M2 基线后必须恰有四个 acceptance-only commit"
fi

validate_path_stream "M3 最终 diff" < <(
    rtk proxy git diff --name-only "$M2_BASE_SHA" HEAD --
)

worktree_status="$(rtk proxy git status --porcelain=v1 --untracked-files=all)"
if [[ -n "$worktree_status" ]]; then
    [[ "$ALLOW_DIRTY" == "1" ]] \
        || fail "工作树不干净；仅里程碑开发可显式设置 M3_ACCEPTANCE_ALLOW_DIRTY=1"

    dirty_acceptance_count=0
    dirty_gate=0
    dirty_fixture=0
    dirty_surface_test=0
    while IFS= read -r status_line; do
        [[ -z "$status_line" ]] && continue
        dirty_path="${status_line:3}"
        dirty_path="${dirty_path##* -> }"
        validate_m3_path "$dirty_path" "未提交改动"

        if is_acceptance_executable_path "$dirty_path"; then
            dirty_acceptance_count=$((dirty_acceptance_count + 1))
            [[ "$commit_count" == "4" ]] \
                || fail "acceptance executable 已冻结；最终 correction 后不得再有未提交修改：$dirty_path"
            case "$dirty_path" in
                scripts/acceptance/m3-product-shell.sh) dirty_gate=1 ;;
                "$CONTRACT_FIXTURE") dirty_fixture=1 ;;
                tests/src/pages/product-shell/surface-presence.test.tsx) dirty_surface_test=1 ;;
            esac
        elif [[ "$commit_count" == "4" ]] && ! is_m3_documentation_path "$dirty_path"; then
            fail "最终 acceptance correction 阶段不得混入 production 路径：$dirty_path"
        fi
    done <<< "$worktree_status"

    if [[ "$commit_count" == "4" ]]; then
        [[ "$dirty_acceptance_count" -gt 0 ]] \
            || fail "最终 correction 阶段必须包含未提交 acceptance executable"
        [[ "$dirty_gate" == "1" && "$dirty_fixture" == "1" && "$dirty_surface_test" == "1" ]] \
            || fail "最终 correction 必须同时修改 gate、fixture 与 surface presence test"
    fi
elif [[ "$commit_count" -lt 5 ]]; then
    fail "默认 clean checkpoint 要求最终 acceptance correction 已提交；当前只有 ${commit_count} 个 M3 commit"
fi

validate_browser_evidence_history() {
    [[ "$production_commit_count" -ge 1 ]] \
        || fail "浏览器 QA evidence 前必须至少有一个独立 M3 production commit"
    [[ "$browser_evidence_commit_count" -ge 1 ]] \
        || fail "缺少独立 verifier 所有的后置浏览器 QA evidence commit"
    [[ "$last_browser_evidence_index" -gt "$last_production_index" ]] \
        || fail "最终浏览器 QA evidence commit 必须晚于最后一个 M3 production commit"
}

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

rtk node "$CONTRACT_FIXTURE" self-test \
    || fail "M3 产品契约 fixture 自检失败"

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
validate_browser_evidence_history
rtk node "$CONTRACT_FIXTURE" build \
    || fail "M3 构建产物或独立浏览器证据契约未通过"

printf 'M3 PASS: branch=%s base=%s node=%s pnpm=%s acceptance_commits=%s\n' \
    "$current_branch" "$M2_BASE_SHA" "$node_version" "$pnpm_version" "$acceptance_commit_count"
