(() => {
  let email = "";
  let finished = false;
  let scheduled = false;
  let requestVersion = 0;
  const normalize = value => String(value || "").trim().toLowerCase();

  function containsEmail(tile) {
    if (normalize(tile.getAttribute("data-test-id")) === email ||
        normalize(tile.getAttribute("data-username")) === email) return true;
    for (const element of [tile, ...tile.querySelectorAll("*")]) {
      if (normalize(element.textContent) === email) return true;
    }
    return false;
  }

  function selectMatchingTile() {
    scheduled = false;
    if (!email || finished) return;
    const matches = [];
    for (const tile of document.querySelectorAll('[role="button"]')) {
      if (!tile.getClientRects().length || tile.hasAttribute("disabled") ||
          tile.getAttribute("aria-disabled") === "true") continue;
      if (containsEmail(tile)) matches.push(tile);
    }
    if (matches.length !== 1) return;
    finished = true;
    observer.disconnect();
    window.removeEventListener("focus", refreshSelection);
    document.removeEventListener("visibilitychange", handleVisibility);
    matches[0].click();
  }

  function scheduleSelection() {
    if (!email || finished || scheduled) return;
    scheduled = true;
    requestAnimationFrame(selectMatchingTile);
  }

  async function refreshSelection() {
    const version = ++requestVersion;
    try {
      const response = await chrome.runtime.sendMessage({ type: "selection:get" });
      if (version !== requestVersion || finished) return;
      if (!response?.ok || typeof response.email !== "string") {
        throw new Error("Could not read the selected account.");
      }
      email = normalize(response.email);
      scheduleSelection();
    } catch (error) {
      if (version !== requestVersion || finished) return;
      email = "";
      console.error("Account Sign-In Helper: account selection unavailable.", error.name);
    }
  }

  function handleVisibility() {
    if (document.visibilityState === "visible") void refreshSelection();
  }

  const observer = new MutationObserver(scheduleSelection);
  observer.observe(document.documentElement, {
    subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ["role", "data-test-id", "data-username", "disabled", "aria-disabled", "class", "style", "hidden"]
  });
  window.addEventListener("focus", refreshSelection);
  document.addEventListener("visibilitychange", handleVisibility);
  void refreshSelection();
})();
