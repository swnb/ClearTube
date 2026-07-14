#!/usr/bin/env bash
set -euo pipefail

readonly BASELINE_SHA="bc9eba3677777bb76c320633c131477ff53afeb1"
readonly EXPECTED_NODE_VERSION="v22.14.0"
readonly EXPECTED_PNPM_VERSION="10.7.1"
readonly CHROME_MANIFEST="build/dev/chrome-mv3/manifest.json"
readonly EDGE_MANIFEST="build/dev/edge/manifest.json"

fail() {
    printf 'M1 FAIL: %s\n' "$1" >&2
    exit 1
}

rtk git rev-parse --is-inside-work-tree >/dev/null 2>&1 \
    || fail "当前目录不是 Git 仓库"
rtk git cat-file -e "${BASELINE_SHA}^{commit}" 2>/dev/null \
    || fail "缺少锁定上游提交 ${BASELINE_SHA}"
rtk git merge-base --is-ancestor "$BASELINE_SHA" HEAD 2>/dev/null \
    || fail "尚未导入锁定上游基线：fork HEAD 不包含 ${BASELINE_SHA}"

for path in AGENTS.md LICENSE package.json pnpm-lock.yaml Extension/src tools tests; do
    [[ -e "$path" ]] || fail "缺少上游关键结构：$path"
done

is_allowed_fork_path() {
    case "$1" in
        docs/provenance/adguard-browser-extension.md \
            | docs/specs/2026-07-14-adguard-fork-rebaseline.md \
            | docs/specs/evidence/* \
            | scripts/acceptance/*)
            return 0
            ;;
        *)
            return 1
            ;;
    esac
}

# 每个提交和最终树差异都必须受白名单约束，防止先混入上游源码再回滚来绕过最终 diff。
while IFS= read -r commit; do
    [[ -n "$commit" ]] || continue
    while IFS= read -r path; do
        [[ -n "$path" ]] || continue
        is_allowed_fork_path "$path" \
            || fail "提交 ${commit} 修改了 M1 禁止路径：${path}"
    done < <(rtk proxy git diff-tree --root -m --no-commit-id --name-only -r "$commit")
done < <(rtk proxy git rev-list --reverse "${BASELINE_SHA}..HEAD")

while IFS= read -r path; do
    [[ -n "$path" ]] || continue
    is_allowed_fork_path "$path" \
        || fail "fork 最终树偏离锁定基线的禁止路径：${path}"
done < <(rtk proxy git diff --name-only "$BASELINE_SHA" HEAD --)

worktree_status="$(rtk proxy git status --porcelain --untracked-files=all)" \
    || fail "无法检查 M1 工作树状态"
[[ -z "$worktree_status" ]] \
    || fail "M1 要求 tracked 与 untracked 工作树均 clean；检测到：${worktree_status}"

for legacy_path in \
    _metadata \
    background.js \
    content.css \
    content.js \
    icons \
    manifest.json \
    popup.css \
    popup.html \
    popup.js \
    rules \
    scripts/validate.mjs \
    tests/rules.test.mjs \
    docs/design/2026-07-13-cleartube-mature-adblock-architecture.md; do
    [[ ! -e "$legacy_path" ]] \
        || fail "旧原型根运行文件仍在工作树：$legacy_path"
done

node_version="$(rtk node --version 2>/dev/null)" \
    || fail "无法执行 Node.js；要求 ${EXPECTED_NODE_VERSION}"
[[ "$node_version" == "$EXPECTED_NODE_VERSION" ]] \
    || fail "Node.js 版本应为 ${EXPECTED_NODE_VERSION}，实际为 ${node_version}"

pnpm_version="$(rtk pnpm --version 2>/dev/null)" \
    || fail "无法执行 pnpm；要求 ${EXPECTED_PNPM_VERSION}"
[[ "$pnpm_version" == "$EXPECTED_PNPM_VERSION" ]] \
    || fail "pnpm 版本应为 ${EXPECTED_PNPM_VERSION}，实际为 ${pnpm_version}"

rtk pnpm install --frozen-lockfile \
    || fail "pnpm frozen-lockfile 安装失败"
rtk pnpm lint \
    || fail "上游 lint 失败"
rtk pnpm test \
    || fail "上游 unit tests 失败"

clean_dev_target() {
    local target="$1"

    case "$target" in
        build/dev/chrome-mv3 | build/dev/edge) ;;
        *) fail "拒绝清理非白名单构建目录：${target}" ;;
    esac

    # Node 再次核对精确相对路径后删除，避免宽泛 rm 误伤其他 build 产物。
    rtk node -e '
        const fs = require("node:fs");
        const target = process.argv[1];
        const allowed = new Set(["build/dev/chrome-mv3", "build/dev/edge"]);
        if (!allowed.has(target)) process.exit(2);
        fs.rmSync(target, { recursive: true, force: true });
    ' "$target" \
        || fail "清理构建目录失败：${target}"
}

clean_dev_target "build/dev/chrome-mv3"
clean_dev_target "build/dev/edge"

rtk pnpm dev chrome-mv3 \
    || fail "Chrome MV3 dev build 失败"
rtk pnpm dev edge \
    || fail "Edge MV2 dev build 失败"

validate_manifest() {
    local manifest_path="$1"
    local expected_version="$2"

    [[ -f "$manifest_path" ]] \
        || fail "缺少精确构建产物：${manifest_path}"
    rtk node -e '
        const fs = require("node:fs");
        const manifest = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
        if (manifest.manifest_version !== Number(process.argv[2])) process.exit(1);
    ' "$manifest_path" "$expected_version" >/dev/null 2>&1 \
        || fail "manifest_version 不匹配：${manifest_path} 应为 ${expected_version}"
}

validate_manifest "$CHROME_MANIFEST" 3
validate_manifest "$EDGE_MANIFEST" 2

printf 'M1 PASS: baseline=%s node=%s pnpm=%s chrome=%s edge=%s\n' \
    "$BASELINE_SHA" \
    "$node_version" \
    "$pnpm_version" \
    "$CHROME_MANIFEST" \
    "$EDGE_MANIFEST"
