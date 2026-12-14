import { chicagoDate, sets, type Db, type Runner } from "@poketrack/db"
import { checkAlerts } from "./alerts"
import { syncCatalog } from "./catalog-sync"
import { refreshPrices } from "./prices"
import { claimRun, finishRun } from "./run-lock"
import { snapshotValue } from "./value"
import type { CatalogProvider, PriceProvider } from "./types"

const NIGHTLY_JOB = "nightly"

type NightlyResult = { claimed: false } | { claimed: true; status: "ok" } | { claimed: true; status: "failed"; error: string }

async function runNightly(
  db: Db,
  provider: CatalogProvider & PriceProvider,
  { runner, gitSha, now = new Date() }: { runner: Runner; gitSha: string; now?: Date },
): Promise<NightlyResult> {
  const runDate = chicagoDate(now)
  if (!(await claimRun(db, { job: NIGHTLY_JOB, runDate, runner, gitSha, now }))) return { claimed: false }

  // A new set that fails to sync must not cost the night's prices, so every step always runs.
  // The value snapshot comes after prices so it uses tonight's.
  const errors: string[] = []
  // Alerts come last so they see tonight's prices. A set counts as new only when some sets were already stored,
  // so the first full load doesn't announce every set ever printed.
  const known = new Set((await db.select({ id: sets.id }).from(sets)).map((s) => s.id))
  const newSetIds = async () =>
    known.size === 0 ? [] : (await db.select({ id: sets.id }).from(sets)).map((s) => s.id).filter((id) => !known.has(id))
  const steps = [
    () => syncCatalog(db, provider),
    () => refreshPrices(db, provider, runDate),
    () => snapshotValue(db, runDate),
    async () => checkAlerts(db, runDate, { newSetIds: await newSetIds() }),
  ]
  for (const step of steps) {
    try {
      await step()
    } catch (cause) {
      errors.push(cause instanceof Error ? cause.message : String(cause))
    }
  }
  if (errors.length > 0) {
    const error = errors.join("; ")
    await finishRun(db, { job: NIGHTLY_JOB, runDate, status: "failed", error })
    return { claimed: true, status: "failed", error }
  }
  await finishRun(db, { job: NIGHTLY_JOB, runDate, status: "ok" })
  return { claimed: true, status: "ok" }
}

export { NIGHTLY_JOB, runNightly }
export type { NightlyResult }
