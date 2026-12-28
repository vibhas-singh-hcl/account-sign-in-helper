export const DISCOVERY_PERMISSIONS = ["cookies", "identity", "identity.email"];
export const LOGIN_HOSTS = [
  "login.microsoftonline.com", "login.microsoftonline.de",
  "login.microsoftonline.us", "login.partner.microsoftonline.cn"
];
export const STORAGE_KEY = "preferences";

export class InputError extends Error {
  constructor(message) {
    super(message);
    this.name = "InputError";
  }
}

export function describeStatus(preferences, error = "") {
  if (error) return { kind: "error", label: "Needs attention", badge: "!", color: "#b42318", message: error };
  if (preferences?.email) {
    const [localPart, domain] = preferences.email.split("@");
    return {
      kind: "enabled", label: "Enabled",
      badge: `${localPart.slice(0, 2)}@${domain.slice(0, 2)}`, color: "#087b80",
      message: "Your preferred account will be selected when a matching sign-in tile appears."
    };
  }
  return {
    kind: "off", label: "Off", badge: "OFF", color: "#526379",
    message: "Choose a preferred account in the extension to enable account selection."
  };
}

export function normalizeEmail(value) {
  if (typeof value !== "string") return "";
  const email = value.trim().toLowerCase();
  return /^[a-z0-9_+.-]+@[a-z0-9.-]+\.[a-z0-9.-]+$/.test(email) ? email : "";
}

export function uniqueEmails(values) {
  return [...new Set(values.map(normalizeEmail).filter(Boolean))];
}

export function defaultPreferences() {
  return { email: "", customEmail: "", silent: false, suggestionsEnabled: false, accounts: [] };
}

export function validatePreferences(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      typeof value.email !== "string" || (value.email && normalizeEmail(value.email) !== value.email) ||
      typeof value.customEmail !== "string" || (value.customEmail && normalizeEmail(value.customEmail) !== value.customEmail) ||
      typeof value.silent !== "boolean" || typeof value.suggestionsEnabled !== "boolean" ||
      !Array.isArray(value.accounts) ||
      value.accounts.some(email => !normalizeEmail(email) || normalizeEmail(email) !== email)) {
    throw new InputError("Stored preferences are invalid. Use Clear saved account data to reset them.");
  }
  return { ...value, accounts: uniqueEmails(value.accounts) };
}

export async function readPreferences() {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  return stored[STORAGE_KEY] === undefined ? defaultPreferences() : validatePreferences(stored[STORAGE_KEY]);
}

export async function writePreferences(value) {
  const preferences = validatePreferences(value);
  await chrome.storage.local.set({ [STORAGE_KEY]: preferences });
  return preferences;
}

export function applyUpdates(current, updates) {
  const allowed = ["email", "customEmail", "silent", "suggestionsEnabled"];
  if (!updates || typeof updates !== "object" || Array.isArray(updates) ||
      Object.keys(updates).some(key => !allowed.includes(key))) {
    throw new InputError("Invalid preference update.");
  }
  const next = { ...current, ...updates };
  validatePreferences(next);
  if (!next.email) next.silent = false;
  if (!next.suggestionsEnabled) next.accounts = [];
  return next;
}

export async function hasDiscoveryPermissions() {
  return chrome.permissions.contains({ permissions: DISCOVERY_PERMISSIONS });
}

export async function migratePreferences() {
  const stored = await chrome.storage.local.get();
  if (stored[STORAGE_KEY] !== undefined) return readPreferences();
  const suggestionsEnabled = stored.suggestAccounts === true && await hasDiscoveryPermissions();
  const next = {
    email: normalizeEmail(stored.chosenLoginHint),
    customEmail: normalizeEmail(stored.customLoginHint),
    silent: stored.chosenPrompt === "none" && Boolean(normalizeEmail(stored.chosenLoginHint)),
    suggestionsEnabled,
    accounts: suggestionsEnabled ? uniqueEmails([
      ...(Array.isArray(stored.listAccounts) ? stored.listAccounts : []), stored.browserProfile
    ]) : []
  };
  await writePreferences(next);
  await chrome.storage.local.remove([
    "chosenLoginHint", "customLoginHint", "chosenPrompt", "suggestAccounts",
    "listAccounts", "browserProfile", "ruleError", "version", "tickStartup",
    "lastUsedAccount", "pendingLandingPage", "extID", "wsName"
  ]);
  return next;
}
