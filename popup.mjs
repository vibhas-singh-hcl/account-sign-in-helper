import { DISCOVERY_PERMISSIONS, describeStatus, normalizeEmail, uniqueEmails } from "./core/preferences.mjs";

const controls = {
  form: document.getElementById("settings"),
  account: document.getElementById("account-select"),
  custom: document.getElementById("custom-entry"),
  email: document.getElementById("custom-email"),
  emailError: document.getElementById("email-error"),
  applyEmail: document.getElementById("apply-email"),
  silent: document.getElementById("silent-mode"),
  suggestions: document.getElementById("suggest-accounts"),
  clear: document.getElementById("clear-data"),
  status: document.getElementById("status")
};
const CUSTOM = "__custom__";
let preferences;
let editingCustom = false;
let busy = false;
let refreshPending = false;
let refreshTask;
let viewRevision = 0;
let currentError = "";

document.getElementById("version").textContent = `v${chrome.runtime.getManifest().version}`;

function showStatus(message, error = false) {
  controls.status.textContent = message;
  controls.status.classList.toggle("error", error);
  const banner = document.getElementById("error-banner");
  banner.hidden = !error;
  banner.textContent = error ? message : "";
}

async function request(type, payload = {}) {
  const response = await chrome.runtime.sendMessage({ type, ...payload });
  if (!response?.ok) throw new Error(response?.error || "The extension did not respond. Reload it and try again.");
  return response;
}

function render() {
  renderStatus();
  controls.account.replaceChildren();
  const options = [["", "Off - choose manually"]];
  for (const email of uniqueEmails([...preferences.accounts, preferences.email])) {
    options.push([email, email]);
  }
  options.push([CUSTOM, "Use another email..."]);
  for (const [value, text] of options) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    controls.account.append(option);
  }
  controls.account.value = editingCustom ? CUSTOM : preferences.email;
  controls.custom.hidden = !editingCustom;
  controls.silent.disabled = !preferences.email;
  controls.silent.checked = preferences.silent;
  controls.suggestions.checked = preferences.suggestionsEnabled;
  controls.account.disabled = false;
  controls.suggestions.disabled = false;
  document.getElementById("account-help").textContent = preferences.email ?
    "Automatically selects this account when its sign-in tile appears." :
    "Off: account selection is left to you.";
}

function renderStatus() {
  const status = describeStatus(preferences, currentError);
  const indicator = document.getElementById("icon-status");
  indicator.textContent = status.label;
  indicator.dataset.state = status.kind;
  indicator.title = status.message;
}

function showLoadFailure() {
  controls.form.disabled = false;
  controls.account.disabled = true;
  controls.silent.disabled = true;
  controls.suggestions.disabled = true;
  controls.custom.hidden = true;
  document.querySelector("details").open = true;
}

async function perform(operation, successMessage) {
  if (busy) {
    showStatus("Please wait for the current update to finish.");
    return;
  }
  busy = true;
  viewRevision++;
  controls.form.disabled = true;
  showStatus("Saving...");
  try {
    const result = await operation();
    preferences = result.preferences;
    currentError = result.error || "";
    render();
    showStatus(result.error || successMessage, Boolean(result.error));
  } catch (error) {
    if (!preferences) currentError = error.message;
    else refreshPending = true;
    console.error("Account Sign-In Helper: popup operation failed.", error.name);
    if (preferences) render();
    else showLoadFailure();
    renderStatus();
    showStatus(error.message, true);
  } finally {
    busy = false;
    controls.form.disabled = false;
    if (refreshPending && !refreshTask) {
      refreshPending = false;
      void refresh();
    }
  }
}

async function refresh() {
  if (busy) { refreshPending = true; return; }
  if (refreshTask) return;
  const revision = viewRevision;
  refreshTask = request("state:get");
  try {
    const result = await refreshTask;
    if (revision !== viewRevision) return;
    if (busy) { refreshPending = true; return; }
    preferences = result.preferences;
    currentError = result.error || "";
    render();
    if (result.error) showStatus(result.error, true);
  } catch (error) {
    currentError = error.message;
    renderStatus();
    showStatus(error.message, true);
  } finally {
    refreshTask = undefined;
    if (refreshPending && !busy) {
      refreshPending = false;
      void refresh();
    }
  }
}

controls.account.addEventListener("change", () => {
  const value = controls.account.value;
  editingCustom = value === CUSTOM;
  controls.emailError.textContent = "";
  controls.email.removeAttribute("aria-invalid");
  if (editingCustom) {
    render();
    controls.email.value = preferences.customEmail;
    controls.email.focus();
    showStatus("Enter an email, then choose Use email.");
    return;
  }
  void perform(() => request("preferences:update", { updates: { email: value } }), "Account saved.");
});
controls.applyEmail.addEventListener("click", () => {
  const email = normalizeEmail(controls.email.value);
  if (!email) {
    controls.emailError.textContent = "Enter a valid email address. Your current account is unchanged.";
    controls.email.setAttribute("aria-invalid", "true");
    controls.email.focus();
    return;
  }
  controls.emailError.textContent = "";
  controls.email.removeAttribute("aria-invalid");
  void perform(() => request("preferences:update", { updates: { email, customEmail: email } }), "Account saved.");
});
controls.email.addEventListener("keydown", event => {
  if (event.key === "Enter") {
    event.preventDefault();
    controls.applyEmail.click();
  }
});
controls.email.addEventListener("input", () => {
  controls.emailError.textContent = "";
  controls.email.removeAttribute("aria-invalid");
  showStatus("Choose Use email to apply this address.");
});
controls.silent.addEventListener("change", () => {
  const silent = controls.silent.checked;
  void perform(() => request("preferences:update", { updates: { silent } }), "Sign-in preference saved.");
});
controls.suggestions.addEventListener("change", () => {
  const enabled = controls.suggestions.checked;
  // The permission request must start inside the checkbox's user gesture.
  const permissionRequest = enabled ?
    chrome.permissions.request({ permissions: DISCOVERY_PERMISSIONS }) : Promise.resolve(true);
  void perform(async () => {
    if (!await permissionRequest) {
      throw new Error("Permission was not granted. Account suggestions remain off.");
    }
    return request("preferences:update", { updates: { suggestionsEnabled: enabled } });
  }, enabled ? "Account suggestions enabled." : "Suggestions deleted and access removed.");
});
controls.clear.addEventListener("click", () => {
  editingCustom = false;
  controls.email.value = "";
  controls.emailError.textContent = "";
  controls.email.removeAttribute("aria-invalid");
  void perform(() => request("data:clear"), "Saved account data cleared.");
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || (!changes.preferences && !changes.operationError)) return;
  if (busy || refreshTask) refreshPending = true;
  else void refresh();
});

void perform(async () => {
  const result = await request("state:get");
  const saved = result.preferences;
  editingCustom = Boolean(saved.email && saved.email === saved.customEmail);
  controls.email.value = saved.customEmail;
  return result;
}, "Ready.");
