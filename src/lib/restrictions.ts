import type { Restrictions, Step } from "./types";

function toRegex(pattern: string): RegExp {
  const esc = pattern.trim().replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(esc, "i"); // substring match, * = wildcard
}

const matches = (list: string[], url: string) =>
  list.filter((p) => p.trim()).some((p) => toRegex(p).test(url));

export const isExcluded = (r: Restrictions, url: string) => matches(r.excludePaths, url);

/** Returns a reason when this step must NOT be sent, otherwise null. */
export function blockReason(r: Restrictions, step: Pick<Step, "method" | "url">): string | null {
  if (isExcluded(r, step.url)) return "URL matches an excluded path";
  if (step.method === "GET") return null;
  if (r.readOnly) return "project is in read-only mode";
  if (matches(r.noCrudPaths, step.url)) return "URL matches a no-CRUD path";
  return null;
}
