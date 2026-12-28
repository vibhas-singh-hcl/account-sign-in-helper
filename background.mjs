import {
  DISCOVERY_PERMISSIONS, LOGIN_HOSTS, InputError, defaultPreferences, readPreferences,
  writePreferences, migratePreferences, applyUpdates, hasDiscoveryPermissions
} from "./core/preferences.mjs";
import { applyRules, updateActionStatus } from "./core/rules.mjs";
import { discoverAccounts } from "./core/discovery.mjs";

let work = Promise.resolve();
let cookieEventsBound = false;
let profileEventsBound = false;
let discoveryTimer;
let ready;

function enqueue(operation) {
  const result = work.then(operation, operation);
  work = result;
  return result;
}

async function reportFailure(error) {
  const diagnostic = String(error?.message || "Unknown runtime error")
    .replace(/[a-z0-9_+.-]+@[a-z0-9.-]+\.[a-z0-9.-]+/gi, "[email]")
    .replace(/https?:\/\/\S+/gi, "[URL]")
    .slice(0, 320);
  const message = error instanceof InputError ? error.message :
    `Could not apply sign-in settings: ${diagnostic}`;
  console.error("Account Sign-In Helper: operation failed.", diagnostic);
  try {
    await chrome.storage.local.set({ operationError: message });
    await updateActionStatus(undefined, message);
  } catch (statusError) {
    console.error("Account Sign-In Helper: could not report operation status.", statusError?.name || "UnknownError");
  }
  return message;
}

function runEvent(operation) {
  void enqueue(operation).catch(reportFailure);
}

async function revokeDiscovery() {
  clearTimeout(discoveryTimer);
  await chrome.permissions.remove({ permissions: DISCOVERY_PERMISSIONS });
}

async function refreshSuggestions() {
  const before = await readPreferences();
  if (!before.suggestionsEnabled) return before;
  if (!await hasDiscoveryPermissions()) {
    const disabled = await writePreferences({ ...before, suggestionsEnabled: false, accounts: [] });
    return disabled;
  }
  const accounts = await discoverAccounts();
  const latest = await readPreferences();
  if (!latest.suggestionsEnabled) return latest;
  if (!await hasDiscoveryPermissions()) {
    return writePreferences({ ...latest, suggestionsEnabled: false, accounts: [] });
  }
  return writePreferences({ ...latest, accounts });
}

async function synchronize(preferences) {
  await applyRules(preferences);
  await chrome.storage.local.set({ operationError: "" });
  return preferences;
}

async function uiState() {
  const preferences = await readPreferences();
  const status = await chrome.storage.local.get("operationError");
  return { preferences, error: status.operationError || "" };
}

async function updatePreferences(updates) {
  const current = await readPreferences();
  let next = applyUpdates(current, updates);
  if (next.suggestionsEnabled && !await hasDiscoveryPermissions()) {
    throw new InputError("Account suggestions need your permission. Enable them again to grant access.");
  }
  await writePreferences(next);
  if (next.suggestionsEnabled && !current.suggestionsEnabled) {
    bindDiscoveryEvents();
    next = await refreshSuggestions();
  } else if (!next.suggestionsEnabled) {
    await revokeDiscovery();
  }
  await synchronize(next);
  return uiState();
}

async function clearData() {
  clearTimeout(discoveryTimer);
  await chrome.storage.local.clear();
  const preferences = await writePreferences(defaultPreferences());
  await revokeDiscovery();
  await synchronize(preferences);
  ready = Promise.resolve();
  return uiState();
}

function isPopup(sender) {
  return sender.id === chrome.runtime.id && sender.url === chrome.runtime.getURL("popup.html");
}

function isLoginPage(sender) {
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.url) return false;
  try {
    const url = new URL(sender.url);
    return url.protocol === "https:" && LOGIN_HOSTS.includes(url.hostname);
  } catch {
    return false;
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!message || typeof message.type !== "string") return false;
  const pickerRequest = message.type === "selection:get" && isLoginPage(sender);
  if (!pickerRequest && !isPopup(sender)) {
    respond({ ok: false, error: "Request not allowed." });
    return false;
  }
  const handle = async () => {
    if (message.type !== "data:clear") await ready;
    return enqueue(async () => {
      switch (message.type) {
        case "selection:get":
          return { email: (await readPreferences()).email };
        case "state:get":
          return uiState();
        case "preferences:update":
          return updatePreferences(message.updates);
        case "data:clear":
          return clearData();
        default:
          throw new InputError("Unsupported extension request.");
      }
    });
  };
  void handle().then(
    result => respond({ ok: true, ...result }),
    async error => respond({ ok: false, error: await reportFailure(error) })
  );
  return true;
});

function bindDiscoveryEvents() {
  if (!cookieEventsBound && chrome.cookies?.onChanged) {
    chrome.cookies.onChanged.addListener(change => {
      const { cookie, removed } = change;
      if (removed) return;
      const domain = cookie.domain.replace(/^\./, "");
      const workAccount = LOGIN_HOSTS.includes(domain) && cookie.name === "CCState";
      const personalAccount = domain === "login.live.com" && cookie.name.startsWith("JSH");
      if (!workAccount && !personalAccount) return;
      clearTimeout(discoveryTimer);
      discoveryTimer = setTimeout(() => runEvent(refreshSuggestions), 500);
    });
    cookieEventsBound = true;
  }
  if (!profileEventsBound && chrome.identity?.onSignInChanged) {
    chrome.identity.onSignInChanged.addListener(() => runEvent(refreshSuggestions));
    profileEventsBound = true;
  }
}

chrome.permissions.onAdded.addListener(() => { bindDiscoveryEvents(); });
chrome.permissions.onRemoved.addListener(removed => {
  if (!removed.permissions?.some(permission => DISCOVERY_PERMISSIONS.includes(permission))) return;
  runEvent(async () => {
    const preferences = await readPreferences();
    if (!preferences.suggestionsEnabled) return;
    await writePreferences({ ...preferences, suggestionsEnabled: false, accounts: [] });
    await revokeDiscovery();
  });
});
chrome.runtime.onInstalled.addListener(() => runEvent(async () => {
  await chrome.runtime.setUninstallURL("");
}));
chrome.runtime.onStartup.addListener(() => runEvent(refreshSuggestions));
bindDiscoveryEvents();

ready = enqueue(async () => {
  await chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
  let preferences = await migratePreferences();
  if (preferences.suggestionsEnabled) preferences = await refreshSuggestions();
  await synchronize(preferences);
});
void ready.catch(reportFailure);
