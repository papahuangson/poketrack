import { cronAuthorized } from "@/lib/cron-auth"
import { getDb } from "@/lib/db"
import { notifyAlerts } from "@/lib/notify"
import { senders } from "@/lib/senders"

export const maxDuration = 60
export const dynamic = "force-dynamic"

// The morning digest: runs after the nightly price update and sends any new alerts by email and push.
export async function GET(request: Request): Promise<Response> {
  if (!cronAuthorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401 })
  return Response.json(await notifyAlerts(getDb(), senders))
}
