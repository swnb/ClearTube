#!/usr/bin/env bash
set -uo pipefail

readonly BASELINE_SHA="bc9eba3677777bb76c320633c131477ff53afeb1"
readonly EXPECTED_NODE_VERSION="v22.14.0"
readonly EXPECTED_PNPM_VERSION="10.7.1"
readonly CHROME_BUILD="build/dev/chrome-mv3"
readonly EDGE_BUILD="build/dev/edge"

readonly -a AUTOMATIC_FILTER_HOSTS=(
    "filters.adtidy.org"
)
readonly -a DISABLED_VENDOR_ENDPOINTS=(
    "api.agrd-tm.com"
    "telemetry.service.agrd.dev"
    "sb.adtidy.org"
    "chrome.adtidy.org"
    "link.adtidy.org/forward.html"
    "reports.adguard.com"
    "reports.adguard.info"
    "reports.adguard.app"
)
readonly -a REQUIRED_DISTRIBUTION_DOCS=(
    "NOTICE"
    "THIRD_PARTY_NOTICES.md"
    "FORK_CHANGES.md"
    "PRIVACY.md"
    "docs/network-endpoints.md"
)

failures=0

run_check() {
    local label="$1"
    shift

    printf '\n[M2 CHECK] %s\n' "$label"
    if "$@"; then
        printf '[M2 PASS] %s\n' "$label"
    else
        local status=$?
        failures=$((failures + 1))
        printf '[M2 FAIL] %s (exit %s)\n' "$label" "$status" >&2
    fi
}

check_toolchain() {
    local node_version
    local pnpm_version

    node_version="$(rtk node --version 2>/dev/null)" || return 1
    pnpm_version="$(rtk pnpm --version 2>/dev/null)" || return 1
    [[ "$node_version" == "$EXPECTED_NODE_VERSION" ]] || return 1
    [[ "$pnpm_version" == "$EXPECTED_PNPM_VERSION" ]] || return 1
}

check_license_contract() {
    rtk git cat-file -e "${BASELINE_SHA}^{commit}" 2>/dev/null || return 1
    rtk git diff --quiet "$BASELINE_SHA" -- LICENSE || return 1
    rtk node -e '
        const pkg = require("./package.json");
        if (pkg.license !== "GPL-3.0") process.exit(1);
    '
}

check_distribution_docs() {
    local path
    for path in "${REQUIRED_DISTRIBUTION_DOCS[@]}"; do
        if [[ ! -s "$path" ]]; then
            printf '缺少 M2 分发文档：%s\n' "$path" >&2
            return 1
        fi
    done
}

check_endpoint_policy_doc() {
    local path="docs/network-endpoints.md"
    local marker

    [[ -s "$path" ]] || return 1
    for marker in \
        "automatic-filter-data" \
        "explicit-custom-subscription" \
        "disabled-vendor-service" \
        "user-navigation-or-documentation" \
        "20 MiB" \
        "!#include" \
        "DNS rebinding" \
        "${AUTOMATIC_FILTER_HOSTS[@]}" \
        "${DISABLED_VENDOR_ENDPOINTS[@]}"; do
        rtk proxy rg -F -q "$marker" "$path" || {
            printf '端点策略文档缺少标记：%s\n' "$marker" >&2
            return 1
        }
    done
}

clean_build_target() {
    local target="$1"
    rtk node -e '
        const fs = require("node:fs");
        const target = process.argv[1];
        const allowed = new Set(["build/dev/chrome-mv3", "build/dev/edge"]);
        if (!allowed.has(target)) process.exit(2);
        fs.rmSync(target, { recursive: true, force: true });
    ' "$target"
}

build_chrome() {
    clean_build_target "$CHROME_BUILD" || return 1
    rtk pnpm dev chrome-mv3
}

build_edge() {
    clean_build_target "$EDGE_BUILD" || return 1
    rtk pnpm dev edge
}

scan_disabled_vendor_endpoints() {
    local marker
    local hits
    local found=0

    [[ -d "$CHROME_BUILD" && -d "$EDGE_BUILD" ]] || return 1
    for marker in "${DISABLED_VENDOR_ENDPOINTS[@]}"; do
        hits="$(rtk proxy rg -a -n -o -F -m 3 \
            -g '*.js' -g '*.json' -g '*.html' \
            "$marker" "$CHROME_BUILD" "$EDGE_BUILD" 2>/dev/null || true)"
        if [[ -n "$hits" ]]; then
            printf '禁用端点仍存在于构建产物：%s\n%s\n' "$marker" "$hits" >&2
            found=1
        fi
    done

    return "$found"
}

run_check "精确 Node/pnpm 工具链" check_toolchain
run_check "GPL-3.0 与上游 LICENSE 保留" check_license_contract
run_check "NOTICE/第三方/修改/隐私/端点文档齐备" check_distribution_docs
run_check "结构化端点策略覆盖" check_endpoint_policy_doc
run_check "M2 隐私语义测试（MV2 + MV3）" rtk pnpm test tests/src/background/privacy
run_check "Chrome MV3 dev build" build_chrome
run_check "Edge MV2 dev build" build_edge
run_check "Chrome/Edge 产物不含禁用 vendor 端点" scan_disabled_vendor_endpoints

if (( failures > 0 )); then
    printf '\nM2 FAIL: %s 个检查组失败\n' "$failures" >&2
    exit 1
fi

printf '\nM2 PASS: privacy, endpoint, build artifact, and license policy verified\n'
