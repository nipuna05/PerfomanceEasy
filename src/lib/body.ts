// Reads a request's JSON body without throwing: returns null when it is missing or not a JSON object.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function readJson(req: Request): Promise<Record<string, any> | null> {
  try {
    const v = await req.json();
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

export const BAD_JSON = { error: "Send a JSON object in the request body." };
