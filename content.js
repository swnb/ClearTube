(() => {
  const ROOT_ATTRIBUTE = "data-cleartube-enabled";
  const PLAYER_SELECTOR = "#movie_player.ad-showing, .html5-video-player.ad-showing";
  const AD_CONTAINER_SELECTOR = [
    "#masthead-ad",
    "#player-ads",
    "ytd-action-companion-ad-renderer",
    "ytd-ad-slot-renderer",
    "ytd-banner-promo-renderer",
    "ytd-companion-slot-renderer",
    "ytd-display-ad-renderer",
    "ytd-in-feed-ad-layout-renderer",
    "ytd-player-legacy-desktop-watch-ads-renderer",
    "ytd-promoted-sparkles-web-renderer",
    "ytd-promoted-video-renderer",
    "ytd-statement-banner-renderer",
  ].join(",");
  const SKIP_BUTTON_SELECTOR = [
    ".ytp-ad-skip-button",
    ".ytp-ad-skip-button-modern",
    ".ytp-skip-ad-button",
    "button[class*='ytp-ad-skip-button']",
    "[id^='skip-button'] button",
  ].join(",");
  const CLOSE_BUTTON_SELECTOR = [
    ".ytp-ad-overlay-close-button",
    ".ytp-ad-overlay-close-container button",
  ].join(",");

  const seenAdNodes = new WeakSet();
  const clickedControls = new WeakSet();
  let enabled = true;
  let adSession = null;
  let sweepScheduled = false;
  let pendingBlocked = 0;
  let statsTimer = null;

  function setDocumentState(nextEnabled) {
    enabled = nextEnabled;
    document.documentElement?.setAttribute(ROOT_ATTRIBUTE, String(enabled));
    if (!enabled) restoreVideoState();
  }

  function recordBlocked(count = 1) {
    pendingBlocked += count;
    if (statsTimer !== null) return;

    statsTimer = window.setTimeout(() => {
      const countToSend = pendingBlocked;
      pendingBlocked = 0;
      statsTimer = null;
      void chrome.runtime
        .sendMessage({ type: "CLEARTUBE_RECORD_BLOCKED", count: countToSend })
        .catch(() => {});
    }, 500);
  }

  function processAdContainers() {
    let newAds = 0;

    for (const element of document.querySelectorAll(AD_CONTAINER_SELECTOR)) {
      if (seenAdNodes.has(element)) continue;
      seenAdNodes.add(element);

      if (element.childElementCount > 0 || element.textContent?.trim()) {
        newAds += 1;
      }
    }

    if (newAds > 0) recordBlocked(newAds);
  }

  function clickFirst(selector) {
    for (const control of document.querySelectorAll(selector)) {
      if (clickedControls.has(control) || control.disabled) continue;
      clickedControls.add(control);
      control.click();
      return true;
    }
    return false;
  }

  function restoreVideoState() {
    if (!adSession) return;

    const { video, muted, playbackRate } = adSession;
    if (video.isConnected) {
      video.muted = muted;
      video.playbackRate = playbackRate;
    }
    adSession = null;
  }

  function processVideoAd() {
    const player = document.querySelector(PLAYER_SELECTOR);
    if (!player) {
      restoreVideoState();
      return;
    }

    const video = player.querySelector("video");
    if (!video) return;

    if (!adSession || adSession.video !== video) {
      restoreVideoState();
      adSession = {
        video,
        muted: video.muted,
        playbackRate: video.playbackRate,
      };
      recordBlocked();
    }

    clickFirst(SKIP_BUTTON_SELECTOR);
    video.muted = true;
    video.playbackRate = 16;

    if (Number.isFinite(video.duration) && video.duration > 0) {
      try {
        video.currentTime = Math.max(video.currentTime, video.duration - 0.05);
      } catch {
        // Some streams are not seekable; accelerated playback remains active.
      }
    }

    const playResult = video.play();
    if (playResult && typeof playResult.catch === "function") {
      void playResult.catch(() => {});
    }
  }

  function sweep() {
    sweepScheduled = false;
    if (!enabled) return;

    processAdContainers();
    processVideoAd();
    if (clickFirst(CLOSE_BUTTON_SELECTOR)) recordBlocked();
  }

  function scheduleSweep() {
    if (sweepScheduled || !enabled) return;
    sweepScheduled = true;
    window.requestAnimationFrame(sweep);
  }

  setDocumentState(true);

  void chrome.storage.local.get({ enabled: true }).then(({ enabled: storedEnabled }) => {
    setDocumentState(storedEnabled !== false);
    scheduleSweep();
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !changes.enabled) return;
    setDocumentState(changes.enabled.newValue !== false);
    scheduleSweep();
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type !== "CLEARTUBE_SET_ENABLED") return;
    setDocumentState(message.enabled !== false);
    scheduleSweep();
  });

  const observer = new MutationObserver(scheduleSweep);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  window.setInterval(sweep, 500);
  window.addEventListener("pagehide", restoreVideoState, { once: true });
})();
