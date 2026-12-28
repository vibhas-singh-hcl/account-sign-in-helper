import { LOGIN_HOSTS, describeStatus } from "./preferences.mjs";

const microsoftHost = "https://(login[.]microsoftonline[.](com|de|us)|login[.]partner[.]microsoftonline[.]cn)";
const endpoints = [
  { id: 101, path: `^${microsoftHost}/[^/?#]+/(saml2|wsfed)`, saml: true },
  { id: 201, path: `^${microsoftHost}/[^/?#]+/oauth2(/v2[.]0)?/authorize`, saml: false },
  { id: 301, path: "^https://login[.]live[.]com/oauth20_authorize[.]srf", saml: false }
];

export const OWNED_RULE_IDS = [11, 12, 21, 22, 101, 102, 201, 202, 301, 302];

function rule(id, priority, regexFilter, action, requestDomains) {
  return {
    id, priority,
    condition: {
      regexFilter, isUrlFilterCaseSensitive: false,
      resourceTypes: ["main_frame"], requestMethods: ["get"],
      ...(requestDomains ? { requestDomains } : {})
    },
    action
  };
}

export function buildRules(preferences) {
  if (!preferences.email) return [];
  return endpoints.flatMap(endpoint => {
    const params = [{ key: "login_hint", value: preferences.email }];
    if (endpoint.saml) params.push({ key: "whr", value: preferences.email.split("@")[1] });
    else if (preferences.silent) params.push({ key: "prompt", value: "none" });
    const existingHint = endpoint.saml ? "login(_|%5f)hint" : "(sid|login(_|%5f)hint)";
    // Domain filtering keeps the loop guard below Chrome's compiled-regex limit.
    const guardPath = endpoint.path.replace(`^${microsoftHost}`, "^https://[^/]+");
    const guardDomains = endpoint.id === 301 ? ["login.live.com"] : LOGIN_HOSTS;
    return [
      rule(endpoint.id, 1, `${endpoint.path}([?]|$)`, {
        type: "redirect", redirect: { transform: { queryTransform: { addOrReplaceParams: params } } }
      }),
      rule(endpoint.id + 1, 2, `${guardPath}[?]([^#]*&)?${existingHint}=`,
        { type: "allow" }, guardDomains)
    ];
  });
}

export async function applyRules(preferences) {
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: OWNED_RULE_IDS, addRules: buildRules(preferences)
  });
  await updateActionStatus(preferences);
}

export async function updateActionStatus(preferences, error = "") {
  const status = describeStatus(preferences, error);
  await chrome.action.setBadgeBackgroundColor({ color: status.color });
  await chrome.action.setBadgeText({ text: status.badge });
  const account = status.kind === "enabled" ? `\n${preferences.email}` : "";
  await chrome.action.setTitle({
    title: `Account Sign-In Helper${account}\n${status.label}: ${status.message}`
  });
}
