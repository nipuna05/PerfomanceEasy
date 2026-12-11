export const dynamic = "force-dynamic";

// For hosting platforms' health checks. Public on purpose (also when PE_PASSWORD is set): it reveals nothing.
export const GET = () => Response.json({ ok: true });
