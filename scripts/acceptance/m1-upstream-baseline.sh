#!/usr/bin/env bash
set -euo pipefail

readonly BASELINE_SHA="bc9eba3677777bb76c320633c131477ff53afeb1"

fail() {
    printf 'M1 FAIL: %s\n' "$1" >&2
    exit 1
}

rtk git rev-parse --is-inside-work-tree >/dev/null 2>&1 \
    || fail "当前目录不是 Git 仓库"
rtk git cat-file -e "$BASELINE_SHA^{commit}" 2>/dev/null \
    || fail "缺少锁定上游提交 $BASELINE_SHA"
rtk git merge-base --is-ancestor "$BASELINE_SHA" HEAD 2>/dev/null \
    || fail "尚未导入锁定上游基线：fork HEAD 不包含 $BASELINE_SHA"

for path in package.json pnpm-lock.yaml Extension/src tools tests; do
    [[ -e "$path" ]] || fail "缺少上游关键结构：$path"
done

for legacy_path in \
    background.js \
    content.js \
    popup.js \
    manifest.json \
    rules/rules.json; do
    [[ ! -e "$legacy_path" ]] \
        || fail "旧原型根运行文件仍在工作树：$legacy_path"
done

find_manifest() {
    local browser_pattern="$1"
    local expected_version="$2"
    local candidate

    while IFS= read -r candidate; do
        case "$candidate" in
            *"$browser_pattern"*) ;;
            *) continue ;;
        esac

        if rtk node -e \
            'const fs=require("node:fs"); const m=JSON.parse(fs.readFileSync(process.argv[1], "utf8")); if (m.manifest_version !== Number(process.argv[2])) process.exit(1);' \
            "$candidate" "$expected_version" >/dev/null 2>&1; then
            printf '%s\n' "$candidate"
            return 0
        fi
    done < <(find build -type f -name manifest.json -print 2>/dev/null)

    return 1
}

chrome_manifest="$(find_manifest 'chrome-mv3' 3)" \
    || fail "缺少可解析的 Chrome MV3 dev manifest"
edge_manifest="$(find_manifest 'edge' 2)" \
    || fail "缺少可解析的 Edge MV2 dev manifest"

printf 'M1 PASS: baseline=%s chrome=%s edge=%s\n' \
    "$BASELINE_SHA" "$chrome_manifest" "$edge_manifest"
