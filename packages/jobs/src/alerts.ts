import { alertEvents, appSettings, type AlertKind, type Db } from "@poketrack/db"
import { eq, sql } from "drizzle-orm"

type AlertSettings = { moveMinCents: number; movePercent: number }

const ALERT_SETTINGS_KEY = "alerts"
const DEFAULT_ALERT_SETTINGS: AlertSettings = { moveMinCents: 2000, movePercent: 5 }

async function readAlertSettings(db: Db): Promise<AlertSettings> {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, ALERT_SETTINGS_KEY))
  const stored = (row?.value ?? {}) as Partial<AlertSettings>
  return {
    moveMinCents: Number.isInteger(stored.moveMinCents) && stored.moveMinCents! >= 0 ? stored.moveMinCents! : DEFAULT_ALERT_SETTINGS.moveMinCents,
    movePercent:
      typeof stored.movePercent === "number" && stored.movePercent > 0 ? stored.movePercent : DEFAULT_ALERT_SETTINGS.movePercent,
  }
}

type NewEvent = {
  kind: AlertKind
  runDate: string
  cardId?: string
  variant?: string
  setId?: string
  priceUsd?: number | null
  previousUsd?: number | null
  thresholdUsd?: number | null
}

async function rows<T>(db: Db, query: ReturnType<typeof sql>): Promise<T[]> {
  return ((await db.execute(query)) as unknown as { rows: T[] }).rows
}

// Tonight's price and the one before it, for each card and variant priced tonight.
const PRICES = (runDate: string) => sql`
  select t.card_id, t.variant, t.market_usd::float8 as now,
         (select p.market_usd::float8 from price_snapshots p
           where p.card_id = t.card_id and p.variant = t.variant and p.market_usd is not null and p.date < ${runDate}
           order by p.date desc limit 1) as before
  from price_snapshots t
  where t.date = ${runDate} and t.market_usd is not null`

// Price targets fire when tonight's price crosses them, so a card that stays under its target alerts once, not every night.
// A card priced for the first time counts as a crossing.
async function ruleEvents(db: Db, runDate: string): Promise<NewEvent[]> {
  const found = await rows<{ kind: "above" | "below"; card_id: string; variant: string; threshold: number; now: number; before: number | null }>(
    db,
    sql`
      select r.kind, r.card_id, r.variant, r.threshold_usd::float8 as threshold, p.now, p.before
      from alert_rules r
      join (${PRICES(runDate)}) p on p.card_id = r.card_id and p.variant = r.variant
      where (r.kind = 'above' and p.now >= r.threshold_usd and (p.before is null or p.before < r.threshold_usd))
         or (r.kind = 'below' and p.now <= r.threshold_usd and (p.before is null or p.before > r.threshold_usd))
    `,
  )
  return found.map((r) => ({
    kind: r.kind,
    runDate,
    cardId: r.card_id,
    variant: r.variant,
    priceUsd: r.now,
    previousUsd: r.before,
    thresholdUsd: r.threshold,
  }))
}

// The built-in rule: an owned card worth at least the minimum that moved by at least the percentage since its last price.
async function moveEvents(db: Db, runDate: string, settings: AlertSettings): Promise<NewEvent[]> {
  const found = await rows<{ card_id: string; variant: string; now: number; before: number }>(
    db,
    sql`
      select p.card_id, p.variant, p.now, p.before
      from (${PRICES(runDate)}) p
      where p.before is not null and p.before > 0
        and exists (select 1 from collection_items ci where ci.card_id = p.card_id and ci.variant = p.variant)
        and p.now * 100 >= ${settings.moveMinCents}
        and abs(p.now - p.before) / p.before * 100 >= ${settings.movePercent}
    `,
  )
  return found.map((r) => ({ kind: "move", runDate, cardId: r.card_id, variant: r.variant, priceUsd: r.now, previousUsd: r.before }))
}

async function checkAlerts(db: Db, runDate: string, { newSetIds = [] }: { newSetIds?: string[] } = {}): Promise<number> {
  const settings = await readAlertSettings(db)
  const events: NewEvent[] = [
    ...(await ruleEvents(db, runDate)),
    ...(await moveEvents(db, runDate, settings)),
    ...newSetIds.map((setId) => ({ kind: "new_set" as const, runDate, setId })),
  ]
  if (events.length === 0) return 0
  const inserted = await db.insert(alertEvents).values(events).onConflictDoNothing().returning({ id: alertEvents.id })
  return inserted.length
}

export { ALERT_SETTINGS_KEY, checkAlerts, DEFAULT_ALERT_SETTINGS, readAlertSettings }
export type { AlertSettings }
