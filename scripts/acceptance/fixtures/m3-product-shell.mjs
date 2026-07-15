import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const phase = process.argv[2];
const failures = [];

const SOURCE_DISCLOSURE = {
    key: 'options_about_upstream_disclosure',
    en: 'Based on AdGuard Browser Extension',
    zh_CN: '\u57fa\u4e8e AdGuard Browser Extension',
};

const EXPECTED_ICONS = new Map([
    ['on-16.png', 16],
    ['on-128.png', 128],
    ['on-19.png', 19],
    ['off-19.png', 19],
    ['warning-19.png', 19],
    ['loading-19.png', 19],
    ['update-available-19.png', 19],
    ['on-38.png', 38],
    ['off-38.png', 38],
    ['warning-38.png', 38],
    ['loading-38.png', 38],
    ['update-available-38.png', 38],
]);

const FILTER_METADATA_PATHS = [
    'Extension/filters/chromium/filters.json',
    'Extension/filters/edge/filters.json',
    'Extension/filters/firefox/filters.json',
    'Extension/filters/opera/filters.json',
];

const BRAND_ASSET_PROVENANCE = 'docs/brand/cleartube-assets.md';
const RSPACK_CONFIG = 'tools/bundle/rspack.common.ts';

const EXPECTED_BACKGROUND_ALIASES = new Set([
    'tswebextension',
    'app',
    'engine',
    'scripting-service',
    'settings-service',
    'filters-service',
    'custom-filters-service',
    'allowlist-service',
    'network-api',
    'network-api-settings',
    'filters-update-api',
    'common-filter-api',
    'settings-api',
    'filter-update-service',
    'browser-action',
    'context-menu-api',
    'icons-api',
    'metadata-schema',
    'metadata-storage',
    'filters-api-main',
    'keep-alive-api',
    'popup-service',
    'pages',
    'userrules',
    'filters-adapter',
    'prefs',
    'settings-types',
    'categories-api',
    'search-page-access-service',
    'rules-limits-service',
    'configuration-import-api',
    'configuration-export-api',
]);

const PRODUCT_PAGE_ROOTS = [
    'Extension/src/pages/popup',
    'Extension/src/pages/options',
];

const resolveRepoPath = (relativePath) => path.join(repoRoot, relativePath);

const assert = (condition, message) => {
    if (!condition) {
        throw new Error(message);
    }
};

const readText = (relativePath) => fs.readFileSync(resolveRepoPath(relativePath), 'utf8');

const readJson = (relativePath) => JSON.parse(readText(relativePath));

const check = (name, callback) => {
    try {
        callback();
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failures.push(`[${name}] ${message}`);
    }
};

const listFiles = (relativeDirectory, predicate = () => true) => {
    const absoluteDirectory = resolveRepoPath(relativeDirectory);
    const result = [];

    const visit = (directory) => {
        for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
            const absolutePath = path.join(directory, entry.name);
            if (entry.isDirectory()) {
                visit(absolutePath);
            } else if (entry.isFile() && predicate(absolutePath)) {
                result.push(absolutePath);
            }
        }
    };

    visit(absoluteDirectory);
    return result;
};

const relativeToRepo = (absolutePath) => path.relative(repoRoot, absolutePath).split(path.sep).join('/');

const localeMessage = (messages, key) => {
    const entry = messages[key];
    return entry && typeof entry.message === 'string' ? entry.message : undefined;
};

const readBuiltinFilterNameAllowlist = () => {
    const names = new Set();

    for (const metadataPath of FILTER_METADATA_PATHS) {
        const metadata = readJson(metadataPath);
        assert(Array.isArray(metadata.filters), `${metadataPath}: filters must be an array`);
        for (const filter of metadata.filters) {
            assert(typeof filter?.name === 'string' && filter.name.length > 0, `${metadataPath}: filter name is invalid`);
            names.add(filter.name);
        }
    }

    return names;
};

const assertFilterMetadataContract = () => {
    const exactFilterNames = readBuiltinFilterNameAllowlist();
    for (const requiredName of [
        'AdGuard URL Tracking filter',
        'AdGuard Tracking Protection filter',
    ]) {
        assert(exactFilterNames.has(requiredName), `built-in filter metadata lost exact name: ${requiredName}`);
    }

    // Product locale text remains independently restricted to the exact fork
    // disclosure. This allowlist applies only to the structured filter.name
    // field and must never become an arbitrary substring exemption.
    for (const metadataPath of FILTER_METADATA_PATHS) {
        for (const filter of readJson(metadataPath).filters) {
            if (/adguard/i.test(filter.name)) {
                assert(
                    exactFilterNames.has(filter.name),
                    `${metadataPath}: unapproved built-in filter name ${filter.name}`,
                );
            }
        }
    }
};

const assertLocaleContract = (en, zhCN, context) => {
    const enKeys = Object.keys(en).sort();
    const zhKeys = Object.keys(zhCN).sort();
    assert(
        JSON.stringify(enKeys) === JSON.stringify(zhKeys),
        `${context}: en and zh_CN locale key sets differ`,
    );

    for (const [locale, messages] of Object.entries({ en, zh_CN: zhCN })) {
        assert(localeMessage(messages, 'name') === 'ClearTube', `${context}: ${locale}.name must be ClearTube`);
        assert(
            localeMessage(messages, 'short_name') === 'ClearTube',
            `${context}: ${locale}.short_name must be ClearTube`,
        );
        assert(
            localeMessage(messages, SOURCE_DISCLOSURE.key) === SOURCE_DISCLOSURE[locale],
            `${context}: ${locale}.${SOURCE_DISCLOSURE.key} must use the approved exact disclosure`,
        );

        const vendorMessages = Object.entries(messages)
            .filter(([, value]) => typeof value?.message === 'string' && /adguard/i.test(value.message));
        assert(
            vendorMessages.length === 1
                && vendorMessages[0][0] === SOURCE_DISCLOSURE.key
                && vendorMessages[0][1].message === SOURCE_DISCLOSURE[locale],
            `${context}: ${locale} contains AdGuard outside the approved disclosure key/text: ${vendorMessages
                .map(([key]) => key)
                .join(', ')}`,
        );
    }
};

const paethPredictor = (left, above, upperLeft) => {
    const prediction = left + above - upperLeft;
    const leftDistance = Math.abs(prediction - left);
    const aboveDistance = Math.abs(prediction - above);
    const upperLeftDistance = Math.abs(prediction - upperLeft);

    if (leftDistance <= aboveDistance && leftDistance <= upperLeftDistance) {
        return left;
    }
    if (aboveDistance <= upperLeftDistance) {
        return above;
    }
    return upperLeft;
};

const decodeRgbaPngBuffer = (buffer, context) => {
    const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    assert(buffer.length >= signature.length, `${context} is truncated before the PNG signature`);
    assert(buffer.subarray(0, 8).equals(signature), `${context} is not a PNG`);

    let offset = 8;
    let width;
    let height;
    let bitDepth;
    let colorType;
    let interlace;
    let foundIend = false;
    const idat = [];

    while (offset < buffer.length) {
        assert(offset + 8 <= buffer.length, `${context} has a truncated chunk header`);
        const length = buffer.readUInt32BE(offset);
        const type = buffer.toString('ascii', offset + 4, offset + 8);
        const dataStart = offset + 8;
        const dataEnd = dataStart + length;
        assert(dataEnd + 4 <= buffer.length, `${context} has a truncated ${type} chunk`);

        if (type === 'IHDR') {
            assert(length === 13, `${context} has an invalid IHDR length`);
            width = buffer.readUInt32BE(dataStart);
            height = buffer.readUInt32BE(dataStart + 4);
            bitDepth = buffer[dataStart + 8];
            colorType = buffer[dataStart + 9];
            interlace = buffer[dataStart + 12];
        } else if (type === 'IDAT') {
            idat.push(buffer.subarray(dataStart, dataEnd));
        } else if (type === 'IEND') {
            assert(length === 0, `${context} has an invalid IEND length`);
            foundIend = true;
            break;
        }

        offset = dataEnd + 4;
    }

    assert(foundIend, `${context} is missing IEND`);
    assert(width && height, `${context} is missing IHDR`);
    assert(idat.length > 0, `${context} is missing IDAT`);
    assert(bitDepth === 8, `${context} must use PNG bit depth 8`);
    assert(colorType === 6, `${context} must use RGBA PNG color type 6`);
    assert(interlace === 0, `${context} must be non-interlaced`);

    const bytesPerPixel = 4;
    const rowBytes = width * bytesPerPixel;
    const inflated = zlib.inflateSync(Buffer.concat(idat));
    assert(
        inflated.length === height * (rowBytes + 1),
        `${context} has unexpected decompressed length`,
    );

    const pixels = Buffer.alloc(width * height * bytesPerPixel);
    let inputOffset = 0;
    for (let row = 0; row < height; row += 1) {
        const filter = inflated[inputOffset];
        inputOffset += 1;
        assert(filter <= 4, `${context} uses unsupported PNG filter ${filter}`);

        const rowOffset = row * rowBytes;
        for (let column = 0; column < rowBytes; column += 1) {
            const raw = inflated[inputOffset + column];
            const left = column >= bytesPerPixel ? pixels[rowOffset + column - bytesPerPixel] : 0;
            const above = row > 0 ? pixels[rowOffset - rowBytes + column] : 0;
            const upperLeft = row > 0 && column >= bytesPerPixel
                ? pixels[rowOffset - rowBytes + column - bytesPerPixel]
                : 0;
            let reconstructed;

            switch (filter) {
                case 0:
                    reconstructed = raw;
                    break;
                case 1:
                    reconstructed = raw + left;
                    break;
                case 2:
                    reconstructed = raw + above;
                    break;
                case 3:
                    reconstructed = raw + Math.floor((left + above) / 2);
                    break;
                case 4:
                    reconstructed = raw + paethPredictor(left, above, upperLeft);
                    break;
                default:
                    reconstructed = raw;
            }
            pixels[rowOffset + column] = reconstructed & 0xff;
        }
        inputOffset += rowBytes;
    }

    let transparentPixels = 0;
    let opaquePixels = 0;
    let visiblePixels = 0;
    let firstPixel;
    let previousPixel;
    let hasMultipleColors = false;
    let colorTransitions = 0;
    for (let offsetIndex = 0; offsetIndex < pixels.length; offsetIndex += bytesPerPixel) {
        const alpha = pixels[offsetIndex + 3];
        if (alpha === 0) {
            transparentPixels += 1;
        }
        if (alpha === 255) {
            opaquePixels += 1;
        }
        if (alpha > 0) {
            visiblePixels += 1;
        }

        const pixel = pixels.readUInt32BE(offsetIndex);
        if (typeof firstPixel === 'undefined') {
            firstPixel = pixel;
        } else if (pixel !== firstPixel) {
            hasMultipleColors = true;
        }
        if (typeof previousPixel !== 'undefined' && pixel !== previousPixel) {
            colorTransitions += 1;
        }
        previousPixel = pixel;
    }

    return {
        width,
        height,
        transparentPixels,
        opaquePixels,
        visiblePixels,
        hasMultipleColors,
        colorTransitions,
        pixelHash: crypto.createHash('sha256').update(pixels).digest('hex'),
    };
};

const decodeRgbaPng = (absolutePath) => decodeRgbaPngBuffer(
    fs.readFileSync(absolutePath),
    relativeToRepo(absolutePath),
);

const assertIconSet = (relativeDirectory) => {
    const hashesBySize = new Map();

    for (const [fileName, expectedSize] of EXPECTED_ICONS) {
        const absolutePath = resolveRepoPath(path.join(relativeDirectory, fileName));
        assert(fs.existsSync(absolutePath), `${relativeDirectory}/${fileName} is missing`);
        const decoded = decodeRgbaPng(absolutePath);
        assert(
            decoded.width === expectedSize && decoded.height === expectedSize,
            `${relativeDirectory}/${fileName} must be ${expectedSize}x${expectedSize}`,
        );
        assert(decoded.transparentPixels > 0, `${relativeDirectory}/${fileName} must contain transparent pixels`);
        assert(decoded.opaquePixels > 0, `${relativeDirectory}/${fileName} must contain opaque pixels`);
        assert(decoded.visiblePixels > 0, `${relativeDirectory}/${fileName} has no visible pixels`);

        if (expectedSize === 19 || expectedSize === 38) {
            const hashes = hashesBySize.get(expectedSize) ?? [];
            hashes.push(decoded.pixelHash);
            hashesBySize.set(expectedSize, hashes);
        }
    }

    for (const [size, hashes] of hashesBySize) {
        assert(
            new Set(hashes).size === hashes.length,
            `${relativeDirectory}: on/off/warning/loading/update ${size}px pixel hashes must all differ`,
        );
    }
};

const assertNoLegacyLogoReference = (relativePaths, context) => {
    const references = relativePaths
        .map((relativePath) => `${relativePath}\n${readText(relativePath)}`)
        .join('\n');
    assert(
        !/logo(?:-dark|-shield)?\.svg|desktop-app-promo\.svg/i.test(references),
        `${context} still references a legacy vendor logo asset`,
    );
};

const assertAssetProvenanceDocument = () => {
    assert(fs.existsSync(resolveRepoPath(BRAND_ASSET_PROVENANCE)), `${BRAND_ASSET_PROVENANCE} is missing`);
    const provenance = readText(BRAND_ASSET_PROVENANCE);
    assert(/M3/.test(provenance) && /几何基元/.test(provenance) && /从零创建/.test(provenance), `${BRAND_ASSET_PROVENANCE} must state that M3 geometry primitives were created from scratch`);
    assert(/生成/.test(provenance) && /派生/.test(provenance), `${BRAND_ASSET_PROVENANCE} must document generation and derivation methods`);
    assert(/未复用[^\n]*legacy\/cleartube-prototype/.test(provenance), `${BRAND_ASSET_PROVENANCE} must state that legacy assets were not reused`);
    assert(
        provenance.includes('Extension/assets/icons/cleartube-mark.svg'),
        `${BRAND_ASSET_PROVENANCE} must name the SVG source path`,
    );
    for (const fileName of EXPECTED_ICONS.keys()) {
        assert(
            provenance.includes(`Extension/assets/icons/${fileName}`),
            `${BRAND_ASSET_PROVENANCE} must name Extension/assets/icons/${fileName}`,
        );
    }
};

const isTypeOnlyImport = (clause) => {
    const normalized = clause.trim();
    if (normalized.startsWith('type ')) {
        return true;
    }
    if (!normalized.startsWith('{') || !normalized.endsWith('}')) {
        return false;
    }
    return normalized
        .slice(1, -1)
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
        .every((item) => item.startsWith('type '));
};

const readBackgroundAliasDenyset = () => {
    const config = readText(RSPACK_CONFIG);
    const aliasBlock = /const alias:\s*Record<string, string>\s*=\s*\{([\s\S]*?)\n\s*\};/.exec(config);
    assert(aliasBlock, `${RSPACK_CONFIG}: alias map is missing`);

    const aliases = new Set();
    const aliasEntry = /['"]([^'"]+)['"]\s*:\s*path\.resolve\(\s*__dirname,\s*[`'"]([^`'"]+)[`'"]\s*\)/g;
    for (const match of aliasBlock[1].matchAll(aliasEntry)) {
        const [, aliasName, target] = match;
        if (target.includes('Extension/src/background/')) {
            aliases.add(aliasName);
        }
    }

    const actualAliases = [...aliases].sort();
    const expectedAliases = [...EXPECTED_BACKGROUND_ALIASES].sort();
    assert(
        JSON.stringify(actualAliases) === JSON.stringify(expectedAliases),
        `${RSPACK_CONFIG}: background alias denyset changed; expected ${expectedAliases.join(', ')}, got ${actualAliases.join(', ')}`,
    );

    return aliases;
};

const assertRuntimeModuleAllowed = (specifier, relativePath, forbiddenCoreAliases) => {
    const backgroundCoreImport = specifier.includes('/background/')
        && !specifier.includes('/background/utils/');
    assert(!backgroundCoreImport, `${relativePath} directly imports background core module ${specifier}`);
    assert(
        !forbiddenCoreAliases.has(specifier),
        `${relativePath} directly imports core alias ${specifier}`,
    );
};

const assertModuleBoundaryForSource = (source, relativePath, forbiddenCoreAliases) => {
    const importFromPattern = /^\s*import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/gm;
    for (const match of source.matchAll(importFromPattern)) {
        const [, clause, specifier] = match;
        if (!isTypeOnlyImport(clause)) {
            assertRuntimeModuleAllowed(specifier, relativePath, forbiddenCoreAliases);
        }
    }

    const exportFromPattern = /^\s*export\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/gm;
    for (const match of source.matchAll(exportFromPattern)) {
        const [, clause, specifier] = match;
        if (!isTypeOnlyImport(clause)) {
            assertRuntimeModuleAllowed(specifier, relativePath, forbiddenCoreAliases);
        }
    }

    for (const pattern of [
        /\bimport\s*['"]([^'"]+)['"]/g,
        /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
        /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    ]) {
        for (const match of source.matchAll(pattern)) {
            assertRuntimeModuleAllowed(match[1], relativePath, forbiddenCoreAliases);
        }
    }
};

const assertProductBoundary = () => {
    const sourceFiles = PRODUCT_PAGE_ROOTS.flatMap((root) => listFiles(
        root,
        (absolutePath) => /\.[cm]?[jt]sx?$/.test(absolutePath),
    ));
    const forbiddenCoreAliases = readBackgroundAliasDenyset();

    for (const absolutePath of sourceFiles) {
        const relativePath = relativeToRepo(absolutePath);
        const source = fs.readFileSync(absolutePath, 'utf8');
        for (const [pattern, label] of [
            [/declarativeNetRequest/, 'declarativeNetRequest'],
            [/\bchrome\.storage\b/, 'chrome.storage'],
            [/\bbrowser\.storage\b/, 'browser.storage'],
        ]) {
            assert(!pattern.test(source), `${relativePath} directly uses ${label}`);
        }

        assertModuleBoundaryForSource(source, relativePath, forbiddenCoreAliases);
    }
};

const assertSourcePhase = () => {
    check('built-in filter metadata exact names', assertFilterMetadataContract);

    check('locale key parity', () => {
        const en = readJson('Extension/_locales/en/messages.json');
        const zhCN = readJson('Extension/_locales/zh_CN/messages.json');
        assert(
            JSON.stringify(Object.keys(en).sort()) === JSON.stringify(Object.keys(zhCN).sort()),
            'source locales: en and zh_CN locale key sets differ',
        );
    });

    for (const locale of ['en', 'zh_CN']) {
        check(`${locale} ClearTube identity`, () => {
            const messages = readJson(`Extension/_locales/${locale}/messages.json`);
            assert(localeMessage(messages, 'name') === 'ClearTube', `${locale}.name must be ClearTube`);
            assert(localeMessage(messages, 'short_name') === 'ClearTube', `${locale}.short_name must be ClearTube`);
        });

        check(`${locale} exact provenance disclosure`, () => {
            const messages = readJson(`Extension/_locales/${locale}/messages.json`);
            assert(
                localeMessage(messages, SOURCE_DISCLOSURE.key) === SOURCE_DISCLOSURE[locale],
                `${locale}.${SOURCE_DISCLOSURE.key} must use the approved exact disclosure`,
            );
        });

        check(`${locale} user-visible vendor string boundary`, () => {
            const messages = readJson(`Extension/_locales/${locale}/messages.json`);
            const vendorMessages = Object.entries(messages)
                .filter(([, value]) => typeof value?.message === 'string' && /adguard/i.test(value.message));
            assert(
                vendorMessages.length === 1
                    && vendorMessages[0][0] === SOURCE_DISCLOSURE.key
                    && vendorMessages[0][1].message === SOURCE_DISCLOSURE[locale],
                `${locale} has ${vendorMessages.length} AdGuard messages outside the approved disclosure; sample keys: ${vendorMessages
                    .map(([key]) => key)
                    .slice(0, 12)
                    .join(', ')}`,
            );
        });
    }

    check('en/zh_CN-only packaging', () => {
        const bundleSource = readText('tools/bundle/rspack.common.ts');
        assert(
            !/from:\s*['"]_locales['"]/.test(bundleSource),
            'rspack still copies every source locale instead of only en and zh_CN',
        );
        assert(/en/.test(bundleSource) && /zh_CN/.test(bundleSource), 'rspack locale packaging must name en and zh_CN');
    });

    check('English manifest fallback', () => {
        assert(/default_locale['"]?:\s*['"]en['"]/.test(readText('tools/bundle/manifest.common.ts')), 'default_locale must be en');
    });

    check('manifest identity and author source contract', () => {
        const commonManifest = readText('tools/bundle/manifest.common.ts');
        assert(!/['"]author['"]\s*:/.test(commonManifest), 'manifest author must be omitted until an owner is approved');
        assert(/['"]name['"]\s*:\s*['"]__MSG_name__['"]/.test(commonManifest), 'manifest name must resolve through locale');
        assert(/['"]short_name['"]\s*:\s*['"]__MSG_short_name__['"]/.test(commonManifest), 'manifest short_name must resolve through locale');
    });

    check('manifest icon source paths', () => {
        const commonManifest = readText('tools/bundle/manifest.common.ts');
        assert(/['"]16['"]\s*:\s*['"]assets\/icons\/on-16\.png['"]/.test(commonManifest), 'manifest 16px icon path is wrong');
        assert(/['"]128['"]\s*:\s*['"]assets\/icons\/on-128\.png['"]/.test(commonManifest), 'manifest 128px icon path is wrong');
    });

    check('Chrome MV3 source entries', () => {
        const chromeMv3Manifest = readText('tools/bundle/chrome-mv3/manifest.chrome.mv3.ts');
        assert(/manifest_version['"]?\s*:\s*3/.test(chromeMv3Manifest), 'Chrome MV3 source manifest must declare version 3');
        assert(/default_popup/.test(chromeMv3Manifest) && /options_page/.test(chromeMv3Manifest), 'Chrome MV3 popup/options entries are missing');
    });

    check('Edge MV2 source entries', () => {
        const edgeManifest = readText('tools/bundle/edge/manifest.edge.ts');
        assert(/browser_action/.test(edgeManifest) && /default_popup/.test(edgeManifest) && /options_page/.test(edgeManifest), 'Edge MV2 popup/options entries are missing');
    });

    check('repo-native vector icon source', () => {
        const vectorPath = resolveRepoPath('Extension/assets/icons/cleartube-mark.svg');
        assert(fs.existsSync(vectorPath), 'Extension/assets/icons/cleartube-mark.svg is missing');
        assert(fs.lstatSync(vectorPath).isFile() && !fs.lstatSync(vectorPath).isSymbolicLink(), 'cleartube-mark.svg must be a repo-native regular file');
        const vector = fs.readFileSync(vectorPath, 'utf8');
        assert(/<svg\b/.test(vector) && /viewBox=/.test(vector), 'cleartube-mark.svg must be a viewBox-based SVG');
        assert(!/adguard/i.test(vector), 'cleartube-mark.svg contains a vendor reference');
        assert(!/<(?:script|foreignObject)\b/i.test(vector), 'cleartube-mark.svg contains executable or foreign content');
        assert(!/\b(?:href|xlink:href)\s*=\s*['"](?!#)[^'"]+/i.test(vector), 'cleartube-mark.svg contains an external href reference');
        assert(!/url\(\s*['"]?(?:https?:|data:)/i.test(vector), 'cleartube-mark.svg contains an external CSS URL');
        assert(!/\bdata:/i.test(vector), 'cleartube-mark.svg contains embedded data');
    });

    check('asset provenance document', assertAssetProvenanceDocument);

    check('raster icon pixels and state hashes', () => {
        assertIconSet('Extension/assets/icons');
    });

    check('popup document title', () => {
        const popupHtml = readText('Extension/pages/popup/index.html');
        assert(/<title>ClearTube<\/title>/.test(popupHtml), 'popup title must be ClearTube');
    });

    check('options favicon', () => {
        const optionsHtml = readText('Extension/pages/options/index.html');
        assert(/cleartube-mark\.svg/.test(optionsHtml), 'options favicon must reference cleartube-mark.svg');
    });

    check('product logo CSS', () => {
        const globalCss = readText('Extension/assets/css/style.css');
        assert(/cleartube-mark\.svg/.test(globalCss), 'product logo CSS must reference cleartube-mark.svg');
    });

    check('legacy logo references', () => {
        assertNoLegacyLogoReference([
            'Extension/pages/popup/index.html',
            'Extension/pages/options/index.html',
            'Extension/assets/css/style.css',
        ], 'page branding');
    });

    check('popup vendor promotions are absent from render entry', () => {
        const popup = readText('Extension/src/pages/popup/components/Popup/Popup.tsx');
        assert(!/\bFooter\b|\bPromoNotification\b/.test(popup), 'popup still renders vendor footer or promo notification');
    });

    check('options rate promotion is absent from layout', () => {
        const optionsLayout = readText('Extension/src/pages/options/components/Options/Options-layout.tsx');
        assert(!/\bRateNotification\b/.test(optionsLayout), 'options layout still renders rate promotion');
    });

    check('options sidebar promotions are absent', () => {
        const sidebar = readText('Extension/src/pages/options/components/Sidebar/Sidebar.tsx');
        assert(!/\bRateNotification\b|\bCompare\b|openComparePage/.test(sidebar), 'options sidebar still renders rate/compare promotion');
    });

    check('general options vendor promotions are absent', () => {
        const general = readText('Extension/src/pages/options/components/General/General.tsx');
        assert(!/\bDesktopAppPromo\b|openExtensionStore|BUG_REPORT(?:_MV3)?_URL/.test(general), 'general options still renders vendor desktop/store promotion');
    });

    check('popup/options pseudo-links are absent', () => {
        const pageSources = PRODUCT_PAGE_ROOTS.flatMap((root) => listFiles(
            root,
            (absolutePath) => /\.[cm]?[jt]sx?$/.test(absolutePath),
        )).map((absolutePath) => fs.readFileSync(absolutePath, 'utf8')).join('\n');
        assert(!/about:blank/i.test(pageSources), 'popup/options source contains about:blank pseudo-link');
    });

    check('About local diagnostics', () => {
        const about = readText('Extension/src/pages/options/components/About/About.jsx');
        for (const token of [
            'appVersion',
            'libVersions',
            'tswebextension',
            'tsurlfilter',
            'scriptlets',
            'extendedCss',
        ]) {
            assert(about.includes(token), `About must retain ${token}`);
        }
    });

    check('About exact source disclosure', () => {
        const about = readText('Extension/src/pages/options/components/About/About.jsx');
        assert(about.includes(SOURCE_DISCLOSURE.key), `About must render ${SOURCE_DISCLOSURE.key}`);
    });

    check('About unapproved URL boundary', () => {
        const about = readText('Extension/src/pages/options/components/About/About.jsx');
        assert(!/AboutLink|href=|\b[A-Z_]+_URL\b/.test(about), 'About contains an unapproved external link');
    });

    check('popup/options direct-write boundary', assertProductBoundary);

    check('existing messenger flows remain wired', () => {
        const popupStore = readText('Extension/src/pages/popup/stores/PopupStore/PopupStore-common.ts');
        const settingsStore = readText('Extension/src/pages/options/stores/SettingsStore/SettingsStore-common.ts');
        for (const token of [
            'messenger.changeApplicationFilteringPaused',
            'messenger.addAllowlistDomainForTabId',
            'messenger.removeAllowlistDomain',
        ]) {
            assert(popupStore.includes(token), `PopupStore lost ${token}`);
        }
        for (const token of ['messenger.enableFilter', 'messenger.disableFilter']) {
            assert(settingsStore.includes(token), `SettingsStore lost ${token}`);
        }
    });

    check('keyboard, focus, skip-link, and native controls', () => {
        const tab = readText('Extension/src/pages/popup/components/Tabs/Tab.tsx');
        const tabs = readText('Extension/src/pages/popup/components/Tabs/Tabs.tsx');
        const skip = readText('Extension/src/pages/options/components/SkipToContentButton/SkipToContentButton.tsx');
        const checkbox = readText('Extension/src/pages/common/components/ui/Checkbox/Checkbox.tsx');
        assert(/<button/.test(tab) && /role="tab"/.test(tab) && /type="button"/.test(tab), 'popup tabs must remain native buttons');
        for (const [key, enumMember] of [
            ['ArrowLeft', 'TabKey.Left'],
            ['ArrowRight', 'TabKey.Right'],
            ['Home', 'TabKey.Home'],
            ['End', 'TabKey.End'],
        ]) {
            assert(tab.includes(key) && tabs.includes(enumMember), `popup tabs lost ${key} navigation`);
        }
        assert(/<button/.test(skip) && /skip-to-content-btn/.test(skip) && /\.focus\(\)/.test(skip), 'options skip-link focus contract is missing');
        assert(/type="checkbox"/.test(checkbox), 'filter/settings control must retain a native checkbox');
    });

    check('no new undefined product statistics', () => {
        const pageSources = PRODUCT_PAGE_ROOTS.flatMap((root) => listFiles(
            root,
            (absolutePath) => /\.[cm]?[jt]sx?$/.test(absolutePath),
        )).map((absolutePath) => fs.readFileSync(absolutePath, 'utf8')).join('\n');
        assert(
            !/todayBlocked|cosmeticHits|adapterHits|siteAdapterHits/.test(pageSources),
            'product shell introduced an undefined today/cosmetic/adapter statistic',
        );
    });
};

const resolveManifestMessage = (manifestValue, messages) => {
    const match = /^__MSG_(.+)__$/.exec(manifestValue ?? '');
    return match ? localeMessage(messages, match[1]) : manifestValue;
};

const readPageHtml = (buildDirectory, htmlFile) => {
    const htmlPath = path.join(buildDirectory, htmlFile);
    const html = fs.readFileSync(htmlPath, 'utf8');
    const referencePattern = /(?:src|href)=["']([^"']+\.(?:js|css))["']/g;
    let referenceCount = 0;

    for (const match of html.matchAll(referencePattern)) {
        const assetPath = path.resolve(path.dirname(htmlPath), match[1]);
        assert(assetPath.startsWith(buildDirectory + path.sep), `${htmlFile} references asset outside build directory`);
        assert(fs.existsSync(assetPath), `${htmlFile} references missing asset ${match[1]}`);
        assert(fs.statSync(assetPath).size > 0, `${htmlFile} references empty asset ${match[1]}`);
        referenceCount += 1;
    }

    assert(referenceCount > 0, `${htmlFile} must reference at least one linked JS or CSS asset`);
    return { html, htmlPath };
};

const assertPageAsset = (buildDirectory, htmlPath, reference, context) => {
    const assetPath = path.resolve(path.dirname(htmlPath), reference);
    assert(assetPath.startsWith(buildDirectory + path.sep), `${context} is outside build directory`);
    assert(fs.existsSync(assetPath), `${context} is missing: ${reference}`);
    assert(fs.statSync(assetPath).size > 0, `${context} is empty: ${reference}`);
};

const assertBuildManifest = (buildRelativeDirectory, expectedManifestVersion) => {
    const manifest = readJson(`${buildRelativeDirectory}/manifest.json`);
    const en = readJson(`${buildRelativeDirectory}/_locales/en/messages.json`);
    const zhCN = readJson(`${buildRelativeDirectory}/_locales/zh_CN/messages.json`);
    assertLocaleContract(en, zhCN, `${buildRelativeDirectory} locales`);
    assert(manifest.manifest_version === expectedManifestVersion, `${buildRelativeDirectory} manifest version is wrong`);
    assert(manifest.default_locale === 'en', `${buildRelativeDirectory} default_locale must be en`);
    assert(manifest.author === undefined, `${buildRelativeDirectory} author must be omitted`);
    assert(resolveManifestMessage(manifest.name, en) === 'ClearTube', `${buildRelativeDirectory} name must resolve to ClearTube`);
    assert(resolveManifestMessage(manifest.short_name, en) === 'ClearTube', `${buildRelativeDirectory} short_name must resolve to ClearTube`);
    assert(manifest.icons?.['16'] === 'assets/icons/on-16.png', `${buildRelativeDirectory} 16px icon path is wrong`);
    assert(manifest.icons?.['128'] === 'assets/icons/on-128.png', `${buildRelativeDirectory} 128px icon path is wrong`);

    const action = expectedManifestVersion === 3 ? manifest.action : manifest.browser_action;
    assert(action?.default_popup === 'pages/popup.html', `${buildRelativeDirectory} popup entry is wrong`);
    assert(action?.default_icon?.['19'] === 'assets/icons/on-19.png', `${buildRelativeDirectory} 19px action icon is wrong`);
    assert(action?.default_icon?.['38'] === 'assets/icons/on-38.png', `${buildRelativeDirectory} 38px action icon is wrong`);
    assert(manifest.options_page === 'pages/options.html', `${buildRelativeDirectory} options entry is wrong`);

    const localeDirectories = fs.readdirSync(resolveRepoPath(`${buildRelativeDirectory}/_locales`), {
        withFileTypes: true,
    }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
    assert(
        JSON.stringify(localeDirectories) === JSON.stringify(['en', 'zh_CN']),
        `${buildRelativeDirectory} must package only en and zh_CN locales`,
    );

    assertIconSet(`${buildRelativeDirectory}/assets/icons`);

    const buildDirectory = resolveRepoPath(buildRelativeDirectory);
    const popupPage = readPageHtml(buildDirectory, 'pages/popup.html');
    const optionsPage = readPageHtml(buildDirectory, 'pages/options.html');
    assert(
        /<title>\s*ClearTube\s*<\/title>/i.test(popupPage.html),
        `${buildRelativeDirectory} popup title must be ClearTube`,
    );

    const optionsLinkTags = optionsPage.html.match(/<link\b[^>]*>/gi) ?? [];
    const faviconTag = optionsLinkTags.find((tag) => /\brel=["']icon["']/i.test(tag));
    assert(faviconTag, `${buildRelativeDirectory} options favicon link is missing`);
    const faviconHref = /\bhref=["']([^"']+)["']/i.exec(faviconTag)?.[1];
    assert(
        faviconHref?.endsWith('assets/icons/cleartube-mark.svg'),
        `${buildRelativeDirectory} options favicon must reference cleartube-mark.svg`,
    );
    assertPageAsset(buildDirectory, optionsPage.htmlPath, faviconHref, `${buildRelativeDirectory} options favicon`);

    const markPath = resolveRepoPath(`${buildRelativeDirectory}/assets/icons/cleartube-mark.svg`);
    assert(fs.existsSync(markPath), `${buildRelativeDirectory} ClearTube SVG mark is missing`);
    const markSource = fs.readFileSync(markPath, 'utf8');
    assert(markSource.length > 0 && /<svg\b/i.test(markSource), `${buildRelativeDirectory} ClearTube SVG mark is invalid`);

    // Dev chunks contain shared protocol enums and dormant upstream styles.
    // Their raw strings do not prove that a vendor surface is rendered; source
    // render-root checks and the real MV2/MV3 surface tests own that contract.
};

const assertFinding = (finding, context, kind) => {
    assert(finding && typeof finding === 'object' && !Array.isArray(finding), `${context} must be an object`);
    assert(
        JSON.stringify(Object.keys(finding).sort())
            === JSON.stringify(['blocking', 'category', 'message', 'severity']),
        `${context} must contain exactly severity, category, message, and blocking`,
    );
    assert(
        ['debug', 'info', 'warning', 'error'].includes(finding.severity),
        `${context}.severity is invalid`,
    );
    assert(typeof finding.category === 'string' && finding.category.length > 0, `${context}.category is invalid`);
    assert(typeof finding.message === 'string' && finding.message.length > 0, `${context}.message is invalid`);
    assert(finding.blocking === false, `${context}.blocking must be false`);

    if (kind === 'console') {
        assert(finding.severity !== 'error', `${context} contains a console error`);
    } else {
        assert(
            finding.category === 'unexpected' || finding.category === 'blocked',
            `${context}.category must express unexpected or blocked network behavior`,
        );
    }
};

const assertKeyboardStep = (step, context) => {
    assert(
        typeof step?.key === 'string'
            && typeof step?.expected === 'string'
            && typeof step?.actual === 'string'
            && step.expected === step.actual
            && step.passed === true,
        `${context} must have matching expected/actual text and passed: true`,
    );
};

const assertScreenshot = (screenshotPath, viewport, context) => {
    assert(
        typeof screenshotPath === 'string'
            && screenshotPath.startsWith('docs/specs/evidence/m3-browser-qa/')
            && screenshotPath.endsWith('.png'),
        `${context}.screenshot_path is outside the approved evidence directory`,
    );
    const screenshot = resolveRepoPath(screenshotPath);
    assert(fs.existsSync(screenshot), `${screenshotPath} is missing`);
    const decoded = decodeRgbaPng(screenshot);
    assert(
        decoded.width === viewport.width && decoded.height === viewport.height,
        `${screenshotPath} dimensions must equal the recorded viewport`,
    );
    const minimumVisiblePixels = Math.min(decoded.width * decoded.height, 256);
    assert(decoded.visiblePixels >= minimumVisiblePixels, `${screenshotPath} does not contain enough visible pixels`);
    assert(decoded.hasMultipleColors, `${screenshotPath} is monochrome`);
    const minimumColorTransitions = Math.min((decoded.width * decoded.height) - 1, 64);
    assert(
        decoded.colorTransitions >= minimumColorTransitions,
        `${screenshotPath} does not contain enough non-monochrome pixel transitions`,
    );
};

const assertBrowserEvidence = () => {
    const evidencePath = 'docs/specs/evidence/m3-browser-qa.json';
    const evidence = readJson(evidencePath);
    assert(evidence.schema_version === 1, 'browser QA schema_version must be 1');
    assert(evidence.verifier === 'independent', 'browser QA verifier must be independent');
    assert(
        typeof evidence.captured_at === 'string'
            && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2})$/.test(evidence.captured_at)
            && Number.isFinite(Date.parse(evidence.captured_at)),
        'browser QA captured_at must be an ISO timestamp',
    );

    const targets = evidence.targets;
    assert(targets && typeof targets === 'object', 'browser QA targets object is missing');
    assert(
        JSON.stringify(Object.keys(targets).sort()) === JSON.stringify(['chrome_mv3', 'edge_mv2']),
        'browser QA targets must be exactly chrome_mv3 and edge_mv2',
    );

    for (const [targetName, target] of Object.entries(targets)) {
        assert(typeof target.browser_version === 'string' && target.browser_version.length > 0, `${targetName}.browser_version is missing`);
        assert(/^[a-p]{32}$/.test(target.extension_id), `${targetName}.extension_id is invalid`);
        assert(Array.isArray(target.console_findings), `${targetName}.console_findings must be an array`);
        assert(Array.isArray(target.network_findings), `${targetName}.network_findings must be an array`);
        target.console_findings.forEach((finding, index) => {
            assertFinding(finding, `${targetName}.console_findings[${index}]`, 'console');
        });
        target.network_findings.forEach((finding, index) => {
            assertFinding(finding, `${targetName}.network_findings[${index}]`, 'network');
        });

        const observedKeys = new Set();
        for (const pageName of ['popup', 'options']) {
            const pageEvidence = target[pageName];
            assert(pageEvidence && typeof pageEvidence === 'object', `${targetName}.${pageName} is missing`);
            assert(
                Number.isInteger(pageEvidence.viewport?.width)
                    && pageEvidence.viewport.width > 0
                    && Number.isInteger(pageEvidence.viewport?.height)
                    && pageEvidence.viewport.height > 0,
                `${targetName}.${pageName}.viewport is invalid`,
            );
            assert(Array.isArray(pageEvidence.keyboard_steps) && pageEvidence.keyboard_steps.length > 0, `${targetName}.${pageName}.keyboard_steps is empty`);
            for (const [index, step] of pageEvidence.keyboard_steps.entries()) {
                assertKeyboardStep(step, `${targetName}.${pageName}.keyboard_steps[${index}]`);
                observedKeys.add(step.key);
            }

            const screenshotPath = pageEvidence.screenshot_path;
            assertScreenshot(screenshotPath, pageEvidence.viewport, `${targetName}.${pageName}`);
        }

        for (const key of ['Tab', 'ArrowLeft', 'ArrowRight', 'Home', 'End']) {
            assert(observedKeys.has(key), `${targetName} browser QA did not exercise ${key}`);
        }
    }
};

const assertBuildPhase = () => {
    check('Chrome MV3 build contract', () => assertBuildManifest('build/dev/chrome-mv3', 3));
    check('Edge MV2 build contract', () => assertBuildManifest('build/dev/edge', 2));
    check('independent browser QA evidence', assertBrowserEvidence);
};

const expectAssertionFailure = (callback, context) => {
    let rejected = false;
    try {
        callback();
    } catch {
        rejected = true;
    }
    assert(rejected, `${context} negative probe was unexpectedly accepted`);
};

const assertSelfTestPhase = () => {
    check('direct-write alias scanner negative matrix', () => {
        const aliases = readBackgroundAliasDenyset();
        for (const alias of aliases) {
            expectAssertionFailure(
                () => assertModuleBoundaryForSource(`import runtime from '${alias}';`, 'alias-probe.ts', aliases),
                `static import of ${alias}`,
            );
        }
        for (const source of [
            "export { runtime } from 'allowlist-service';",
            "const runtime = require('custom-filters-service');",
            "const runtime = import('metadata-storage');",
        ]) {
            expectAssertionFailure(
                () => assertModuleBoundaryForSource(source, 'module-form-probe.ts', aliases),
                source,
            );
        }

        assertModuleBoundaryForSource(
            "import type { Metadata } from 'metadata-storage';\nexport { type Metadata } from 'metadata-storage';",
            'type-only-probe.ts',
            aliases,
        );
    });

    check('browser evidence schema negative matrix', () => {
        expectAssertionFailure(
            () => assertKeyboardStep({ key: 'Tab', expected: 'first', actual: 'second', passed: true }, 'keyboard-probe'),
            'keyboard expected/actual mismatch',
        );
        expectAssertionFailure(
            () => assertFinding({ severity: 'error', category: 'runtime', message: 'boom', blocking: false }, 'console-probe', 'console'),
            'console error',
        );
        expectAssertionFailure(
            () => assertFinding({ severity: 'warning', category: 'other', message: 'request', blocking: false }, 'network-probe', 'network'),
            'network finding without unexpected/blocked semantics',
        );
    });

    check('PNG decoder rejects signature-only payload', () => {
        const nineBytePng = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
        expectAssertionFailure(
            () => decodeRgbaPngBuffer(nineBytePng, 'nine-byte-probe.png'),
            'nine-byte PNG',
        );
    });
};

if (phase === 'source') {
    assertSourcePhase();
} else if (phase === 'build') {
    assertBuildPhase();
} else if (phase === 'self-test') {
    assertSelfTestPhase();
} else {
    failures.push('[usage] expected phase "self-test", "source", or "build"');
}

if (failures.length > 0) {
    process.stderr.write(`M3 ${phase ?? 'unknown'} FAIL: ${failures.length} contract violation(s)\n`);
    for (const failure of failures) {
        process.stderr.write(` - ${failure}\n`);
    }
    process.exitCode = 1;
} else {
    process.stdout.write(`M3 ${phase} PASS\n`);
}
