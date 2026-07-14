const RULESET_ID = "youtube_ads";

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

async function setRulesetEnabled(enabled) {
  await chrome.declarativeNetRequest.updateEnabledRulesets({
    enableRulesetIds: enabled ? [RULESET_ID] : [],
    disableRulesetIds: enabled ? [] : [RULESET_ID],
  });
}

async function initialise() {
  const stored = await chrome.storage.local.get([
    "enabled",
    "blockedTotal",
    "blockedToday",
    "statsDate",
  ]);
  const updates = {};
  const date = todayKey();

  if (typeof stored.enabled !== "boolean") updates.enabled = true;
  if (!Number.isFinite(stored.blockedTotal)) updates.blockedTotal = 0;
  if (!Number.isFinite(stored.blockedToday)) updates.blockedToday = 0;
  if (stored.statsDate !== date) {
    updates.blockedToday = 0;
    updates.statsDate = date;
  }

  if (Object.keys(updates).length > 0) {
    await chrome.storage.local.set(updates);
  }

  await setRulesetEnabled(updates.enabled ?? stored.enabled ?? true);
}

let statsQueue = Promise.resolve();

function recordBlocked(rawCount) {
  const count = Math.min(Math.max(Math.floor(Number(rawCount) || 1), 1), 100);

  statsQueue = statsQueue.then(async () => {
    const date = todayKey();
    const stored = await chrome.storage.local.get({
      blockedTotal: 0,
      blockedToday: 0,
      statsDate: date,
    });
    const blockedToday = stored.statsDate === date ? stored.blockedToday : 0;

    await chrome.storage.local.set({
      blockedTotal: stored.blockedTotal + count,
      blockedToday: blockedToday + count,
      statsDate: date,
    });
  });

  return statsQueue;
}

chrome.runtime.onInstalled.addListener(() => {
  void initialise();
});

chrome.runtime.onStartup.addListener(() => {
  void initialise();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local" || !changes.enabled) return;
  void setRulesetEnabled(changes.enabled.newValue !== false);
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "CLEARTUBE_RECORD_BLOCKED") return undefined;

  recordBlocked(message.count).then(
    () => sendResponse({ ok: true }),
    (error) => sendResponse({ ok: false, error: String(error) }),
  );
  return true;
});

void initialise();
