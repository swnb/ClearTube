const toggle = document.querySelector("#enabled-toggle");
const statusText = document.querySelector("#status-text");
const todayCount = document.querySelector("#today-count");
const totalCount = document.querySelector("#total-count");
const resetButton = document.querySelector("#reset-stats");
const numberFormat = new Intl.NumberFormat("zh-CN");

let state = {
  enabled: true,
  blockedToday: 0,
  blockedTotal: 0,
};

function render() {
  toggle.checked = state.enabled;
  statusText.textContent = state.enabled ? "拦截已开启" : "拦截已暂停";
  todayCount.textContent = numberFormat.format(state.blockedToday);
  totalCount.textContent = numberFormat.format(state.blockedTotal);
}

async function loadState() {
  state = await chrome.storage.local.get({
    enabled: true,
    blockedToday: 0,
    blockedTotal: 0,
  });
  render();
}

toggle.addEventListener("change", async () => {
  const previousEnabled = state.enabled;
  const nextEnabled = toggle.checked;
  toggle.disabled = true;
  state.enabled = nextEnabled;
  render();

  try {
    await chrome.storage.local.set({ enabled: nextEnabled });
  } catch {
    state.enabled = previousEnabled;
    render();
  } finally {
    toggle.disabled = false;
  }
});

resetButton.addEventListener("click", async () => {
  await chrome.storage.local.set({
    blockedToday: 0,
    blockedTotal: 0,
    statsDate: new Date().toISOString().slice(0, 10),
  });
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;

  for (const key of ["enabled", "blockedToday", "blockedTotal"]) {
    if (changes[key]) state[key] = changes[key].newValue;
  }
  render();
});

void loadState();
