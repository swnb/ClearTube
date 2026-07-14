// A source reference to a JavaScript file is documentation, not execution.
export const sourceReference = 'https://github.com/example/project/blob/main/source.js';

// Local update listeners and local hit counters are required product capabilities.
ExtensionUpdateService.init();
HitStatsApi.init();
chrome.runtime.onUpdateAvailable.addListener(onUpdateAvailable);
