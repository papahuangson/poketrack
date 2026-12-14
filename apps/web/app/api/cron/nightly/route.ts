import { createTcgdex, runNightly } from "@poketrack/jobs"
import { cronAuthorized } from "@/lib/cron-auth"
import { getDb } from "@/lib/db"

export const maxDuration = 300
export const dynamic = "force-dynamic"

export async function GET(request: Request): Promise<Response> {
  if (!cronAuthorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401 })

  const provider = createTcgdex()
  const result = await runNightly(getDb(), provider, {
    runner: "vercel",
    gitSha: process.env.VERCEL_GIT_COMMIT_SHA || "unknown",
  })
  return Response.json(result, { status: result.claimed && result.status === "failed" ? 500 : 200 })
}
