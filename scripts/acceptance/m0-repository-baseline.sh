#!/usr/bin/env bash
set -euo pipefail

readonly EXPECTED_BRANCH="legacy/cleartube-prototype"
readonly EXPECTED_UPSTREAM="https://github.com/AdguardTeam/AdguardBrowserExtension.git"
readonly EXPECTED_TAG="v5.4.3.1"
readonly EXPECTED_SHA="bc9eba3677777bb76c320633c131477ff53afeb1"
readonly RESEARCHED_MASTER_SHA="3db0d614806984803cc4d5976fd64d78917999f2"
readonly PROVENANCE="docs/provenance/adguard-browser-extension.md"

fail() {
    printf 'M0 FAIL: %s\n' "$1" >&2
    exit 1
}

rtk git rev-parse --is-inside-work-tree >/dev/null 2>&1 \
    || fail "当前目录不是 Git 仓库"

current_branch="$(rtk git symbolic-ref --quiet --short HEAD 2>/dev/null)" \
    || fail "HEAD 未指向本地分支"
[[ "$current_branch" == "$EXPECTED_BRANCH" ]] \
    || fail "当前分支应为 $EXPECTED_BRANCH，实际为 $current_branch"

legacy_commit="$(rtk git rev-parse --verify "refs/heads/$EXPECTED_BRANCH^{commit}" 2>/dev/null)" \
    || fail "缺少可解析的恢复分支 $EXPECTED_BRANCH"

for path in \
    README.md \
    docs/design/2026-07-13-cleartube-mature-adblock-architecture.md \
    docs/specs/2026-07-14-adguard-fork-rebaseline.md \
    tests/rules.test.mjs \
    icons/icon-128.png \
    icons/icon.svg; do
    rtk git cat-file -e "$legacy_commit:$path" 2>/dev/null \
        || fail "恢复 commit $legacy_commit 缺少 $path"
done

upstream_url="$(rtk git remote get-url upstream 2>/dev/null)" \
    || fail "缺少 upstream remote"
[[ "$upstream_url" == "$EXPECTED_UPSTREAM" ]] \
    || fail "upstream URL 不匹配：$upstream_url"

tag_commit="$(rtk git rev-parse --verify "refs/tags/$EXPECTED_TAG^{commit}" 2>/dev/null)" \
    || fail "缺少可解析 tag $EXPECTED_TAG"
[[ "$tag_commit" == "$EXPECTED_SHA" ]] \
    || fail "$EXPECTED_TAG 应解析为 $EXPECTED_SHA，实际为 $tag_commit"

[[ -f "$PROVENANCE" ]] || fail "缺少来源文档 $PROVENANCE"
for fact in \
    "$EXPECTED_UPSTREAM" \
    "$EXPECTED_TAG" \
    "$EXPECTED_SHA" \
    "2026-07-14" \
    "GPL-3.0" \
    "22.14.0" \
    "10.7.1" \
    "$RESEARCHED_MASTER_SHA" \
    "Chrome MV3" \
    "Edge MV2"; do
    rtk rg --fixed-strings --quiet "$fact" "$PROVENANCE" \
        || fail "$PROVENANCE 未记录：$fact"
done

printf 'M0 PASS: branch=%s legacy=%s tag=%s\n' \
    "$current_branch" "$legacy_commit" "$tag_commit"
