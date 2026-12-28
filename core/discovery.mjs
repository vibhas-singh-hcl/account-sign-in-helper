import { uniqueEmails } from "./preferences.mjs";

function extractEmails(text) {
  return String(text).toLowerCase().match(/[a-z0-9_+.-]+@[a-z0-9.-]+\.[a-z0-9.-]+/g) || [];
}

function decodeWorkCookie(value) {
  try {
    return atob(atob(value));
  } catch (error) {
    if (error.name !== "InvalidCharacterError") throw error;
    console.warn("Account Sign-In Helper: an unsupported account-cookie format was skipped.");
    return "";
  }
}

export async function discoverAccounts() {
  const [profile, workCookies, personalCookies] = await Promise.all([
    chrome.identity.getProfileUserInfo({ accountStatus: "ANY" }),
    chrome.cookies.getAll({ name: "CCState" }),
    chrome.cookies.getAll({ domain: ".login.live.com" })
  ]);
  const emails = [profile.email];
  for (const cookie of workCookies) emails.push(...extractEmails(decodeWorkCookie(cookie.value)));
  for (const cookie of personalCookies) {
    if (!cookie.name.startsWith("JSH")) continue;
    try {
      emails.push(...extractEmails(decodeURIComponent(cookie.value)));
    } catch (error) {
      if (!(error instanceof URIError)) throw error;
      console.warn("Account Sign-In Helper: an unsupported personal-account cookie was skipped.");
    }
  }
  return uniqueEmails(emails);
}
