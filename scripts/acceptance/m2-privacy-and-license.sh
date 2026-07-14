#!/usr/bin/env bash
set -uo pipefail

readonly BASELINE_SHA="bc9eba3677777bb76c320633c131477ff53afeb1"
readonly EXPECTED_NODE_VERSION="v22.14.0"
readonly EXPECTED_PNPM_VERSION="10.7.1"
readonly CHROME_BUILD="build/dev/chrome-mv3"
readonly EDGE_BUILD="build/dev/edge"
readonly ENDPOINT_VALIDATOR="scripts/acceptance/fixtures/validate-m2-network-endpoints.mjs"
readonly ENDPOINT_SCHEMA="scripts/acceptance/fixtures/m2-network-endpoints.schema.json"
readonly ENDPOINT_FIXTURE="scripts/acceptance/fixtures/m2-network-endpoints.valid.json"
readonly LICENSE_VALIDATOR="scripts/acceptance/fixtures/validate-m2-license-inventory.mjs"
readonly LICENSE_GENERATOR="tools/licenses/generate-production-inventory.mjs"
readonly LICENSE_INVENTORY="docs/production-license-inventory.json"
readonly -a REQUIRED_DISTRIBUTION_DOCS=(
    "NOTICE"
    "THIRD_PARTY_NOTICES.md"
    "FORK_CHANGES.md"
    "PRIVACY.md"
    "docs/network-endpoints.md"
    "docs/network-endpoints.json"
    "$LICENSE_INVENTORY"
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

require_markers() {
    local path="$1"
    shift
    local marker
    local missing=0

    if [[ ! -s "$path" ]]; then
        printf '缺少或为空：%s\n' "$path" >&2
        return 1
    fi
    for marker in "$@"; do
        if ! rtk proxy rg -F -q "$marker" "$path"; then
            printf '%s 缺少必需标记：%s\n' "$path" "$marker" >&2
            missing=1
        fi
    done
    return "$missing"
}

check_distribution_docs() {
    local path
    local missing=0

    for path in "${REQUIRED_DISTRIBUTION_DOCS[@]}"; do
        if [[ ! -s "$path" ]]; then
            printf '缺少 M2 分发文档：%s\n' "$path" >&2
            missing=1
        fi
    done
    return "$missing"
}

check_notice_contract() {
    require_markers NOTICE \
        "ClearTube" \
        "AdGuard Browser Extension" \
        "Adguard Software Ltd" \
        "https://github.com/AdguardTeam/AdguardBrowserExtension" \
        "v5.4.3.1" \
        "$BASELINE_SHA" \
        "GPL-3.0" \
        "LICENSE" \
        "FORK_CHANGES.md" \
        "THIRD_PARTY_NOTICES.md"
}

check_third_party_notices() {
    require_markers THIRD_PARTY_NOTICES.md \
        "Extension/assets/css/devtools/elementsPanel.css" \
        "Extension/assets/css/devtools/inspectorStyle.css" \
        "Extension/assets/css/devtools/inspectorCommon.css" \
        "Apple Inc." \
        "Anthony Ricaud" \
        "The Chromium Authors" \
        "Redistribution and use in source and binary forms" \
        "BSD" \
        "$LICENSE_INVENTORY"
}

check_fork_changes() {
    require_markers FORK_CHANGES.md \
        "ClearTube" \
        "AdGuard Browser Extension" \
        "2026-07-14" \
        "v5.4.3.1" \
        "$BASELINE_SHA" \
        "privacy" \
        "telemetry" \
        "custom subscription"
}

check_privacy_doc() {
    require_markers PRIVACY.md \
        "ClearTube" \
        "local" \
        "telemetry" \
        "full URL" \
        "page body" \
        "rule hit" \
        "custom rules" \
        "custom subscription" \
        "HTTPS" \
        "20 MiB" \
        "!#include" \
        "DNS rebinding" \
        "filters.adtidy.org" \
        "/extension/edge/patches/{filter_id_or_filter_id_optimized}/{same_variant_prefix}-s-{timestamp}-{period}.patch"
}

check_endpoint_policy_doc() {
    require_markers docs/network-endpoints.md \
        "docs/network-endpoints.json" \
        "automatic-filter-data" \
        "explicit-custom-subscription" \
        "disabled-vendor-service" \
        "user-navigation-or-documentation" \
        "20 MiB" \
        "!#include" \
        "DNS rebinding" \
        "filters.adtidy.org"
}

check_endpoint_validator_fixture() {
    rtk node -e '
        const fs = require("node:fs");
        const schema = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
        if (schema.$schema !== "https://json-schema.org/draft/2020-12/schema"
            || schema.type !== "object"
            || schema.additionalProperties !== false) {
            process.exit(1);
        }
    ' "$ENDPOINT_SCHEMA" || return 1
    rtk node "$ENDPOINT_VALIDATOR" "$ENDPOINT_FIXTURE"
}

check_product_endpoint_policy() {
    rtk node "$ENDPOINT_VALIDATOR" docs/network-endpoints.json
}

check_license_validator_fixture() {
    rtk node "$LICENSE_VALIDATOR" \
        scripts/acceptance/fixtures/m2-license-inventory.valid.generated.json \
        scripts/acceptance/fixtures/m2-license-inventory.valid.json \
        scripts/acceptance/fixtures/m2-license-inventory.valid-notices.md
}

check_production_license_inventory() {
    local generated_inventory
    local inventory_status
    local validation_status

    generated_inventory="$(rtk mktemp /tmp/cleartube-m2-licenses.XXXXXX.json)" || return 1
    rtk pnpm licenses list --prod --json > "$generated_inventory"
    inventory_status=$?

    if (( inventory_status != 0 )); then
        printf 'pnpm production license inventory failed (exit %s)\n' "$inventory_status" >&2
        rtk cat "$generated_inventory" >&2
        if [[ ! -s "$LICENSE_GENERATOR" ]]; then
            printf '缺少确定性许可证 inventory fallback：%s\n' "$LICENSE_GENERATOR" >&2
            rtk rm -f "$generated_inventory"
            return "$inventory_status"
        fi

        # The fallback interface deliberately fixes both evidence sources: the
        # lockfile supplies the graph and installed manifests supply license data.
        rtk node "$LICENSE_GENERATOR" \
            --lockfile pnpm-lock.yaml \
            --modules-dir node_modules > "$generated_inventory"
        inventory_status=$?
        if (( inventory_status != 0 )); then
            printf '确定性许可证 inventory generator 失败 (exit %s)\n' "$inventory_status" >&2
            rtk cat "$generated_inventory" >&2
            rtk rm -f "$generated_inventory"
            return "$inventory_status"
        fi
    fi

    rtk node "$LICENSE_VALIDATOR" \
        "$generated_inventory" \
        "$LICENSE_INVENTORY" \
        THIRD_PARTY_NOTICES.md
    validation_status=$?
    rtk rm -f "$generated_inventory"
    return "$validation_status"
}

scan_source_runtime() {
    rtk node scripts/acceptance/fixtures/scan-m2-runtime.mjs source Extension/src
}

check_runtime_scanner_fixtures() {
    local invalid_output
    local invalid_status

    rtk node scripts/acceptance/fixtures/scan-m2-runtime.mjs source \
        scripts/acceptance/fixtures/m2-runtime-valid-source || return 1
    rtk node scripts/acceptance/fixtures/scan-m2-runtime.mjs build \
        scripts/acceptance/fixtures/m2-runtime-valid-build || return 1

    invalid_output="$(rtk node scripts/acceptance/fixtures/scan-m2-runtime.mjs source \
        scripts/acceptance/fixtures/m2-runtime-invalid-source 2>&1)"
    invalid_status=$?
    if (( invalid_status == 0 )); then
        printf 'runtime scanner 未拒绝远程 Worker fixture\n' >&2
        return 1
    fi
    if [[ "$invalid_output" != *"direct remote execution entrypoint (remote worker)"* ]]; then
        printf 'runtime scanner 负向诊断不精确：\n%s\n' "$invalid_output" >&2
        return 1
    fi
}

verify_manifest_version() {
    local manifest="$1"
    local expected="$2"

    rtk node -e '
        const fs = require("node:fs");
        const manifest = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
        if (manifest.manifest_version !== Number(process.argv[2])) {
            process.exit(1);
        }
    ' "$manifest" "$expected"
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
    rtk pnpm dev chrome-mv3 || return 1
    verify_manifest_version "$CHROME_BUILD/manifest.json" 3
}

build_edge() {
    clean_build_target "$EDGE_BUILD" || return 1
    rtk pnpm dev edge || return 1
    verify_manifest_version "$EDGE_BUILD/manifest.json" 2
}

scan_build_runtime() {
    [[ -d "$CHROME_BUILD" && -d "$EDGE_BUILD" ]] || return 1
    rtk node scripts/acceptance/fixtures/scan-m2-runtime.mjs build "$CHROME_BUILD" "$EDGE_BUILD"
}

run_check "精确 Node/pnpm 工具链" check_toolchain
run_check "GPL-3.0 与上游 LICENSE 保留" check_license_contract
run_check "许可证 inventory validator fixture" check_license_validator_fixture
run_check "生产依赖许可证 inventory 可复现且与 notices 一致" check_production_license_inventory
run_check "NOTICE/第三方/修改/隐私/端点文档齐备" check_distribution_docs
run_check "NOTICE fork 来源与 GPL 内容" check_notice_contract
run_check "THIRD_PARTY Apple/WebKit/Chromium 与依赖 inventory 内容" check_third_party_notices
run_check "FORK_CHANGES 基线、日期与隐私变更内容" check_fork_changes
run_check "PRIVACY 本地处理、敏感数据与订阅边界内容" check_privacy_doc
run_check "端点 JSON schema 与 positive fixture" check_endpoint_validator_fixture
run_check "结构化端点 JSON 策略" check_product_endpoint_policy
run_check "端点策略人类可读文档" check_endpoint_policy_doc
run_check "runtime scanner 正负 fixture" check_runtime_scanner_fixtures
run_check "源码 vendor runtime 与远程执行入口扫描" scan_source_runtime
run_check "M2 隐私语义测试（MV2 + MV3）" rtk pnpm exec vitest run tests/src/background/privacy
run_check "Chrome MV3 dev build" build_chrome
run_check "Edge MV2 dev build" build_edge
run_check "Chrome/Edge 产物 vendor runtime 与远程执行入口扫描" scan_build_runtime

if (( failures > 0 )); then
    printf '\nM2 FAIL: %s 个检查组失败\n' "$failures" >&2
    exit 1
fi

printf '\nM2 PASS: privacy, endpoint, build artifact, and license policy verified\n'
