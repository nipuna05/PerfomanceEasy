import dns from "dns/promises";

// A short list of throwaway-mail domains. Not complete, but it stops the laziest fake sign-ups.
const DISPOSABLE = new Set(["mailinator.com", "10minutemail.com", "guerrillamail.com", "tempmail.com", "temp-mail.org", "yopmail.com",
  "trashmail.com", "sharklasers.com", "getnada.com", "dispostable.com", "maildrop.cc", "throwawaymail.com", "fakeinbox.com", "mailnesia.com"]);

/** null = looks valid, otherwise a message for the user. Gmail, Yahoo, Outlook and company addresses are all accepted. */
export async function checkEmail(raw: string): Promise<string | null> {
  const email = raw.trim().toLowerCase();
  if (email.length > 120 || !/^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email)) return "That email address does not look right. Please check it.";
  const domain = email.split("@")[1];
  if (DISPOSABLE.has(domain)) return "Please use a real email address, not a temporary one.";
  try {
    const mx = await dns.resolveMx(domain);
    if (mx.length) return null;
  } catch { /* fall through to the A-record check */ }
  try {
    if ((await dns.resolve4(domain)).length) return null; // a domain without MX can still receive mail on its A record
  } catch { /* nothing found */ }
  return `The email domain "${domain}" cannot receive mail. Please check the address.`;
}
