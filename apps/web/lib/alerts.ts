import { ALERT_SETTINGS_KEY, readAlertSettings, type AlertSettings } from "@poketrack/jobs"
import { alertEvents, appSettings, sql, type AlertKind, type Db } from "@poketrack/db"
import { isNull } from "drizzle-orm"
import { ValidationError } from "./errors"
import { formatUsd } from "./money"
import { variantLabel } from "./variants"

type AlertEvent = {
  id: number
  kind: AlertKind
  runDate: string
  cardId: string | null
  variant: string | null
  name: string | null
  number: string | null
  printedTotal: number | null
  setName: string | null
  priceCents: number | null
  previousCents: number | null
  thresholdCents: number | null
  seen: boolean
  owned: number
  watched: boolean
  matchingOwned: number
}

type Described = { label: string; tone: "warn" | "up" | "down" | "info"; title: string; detail: string }

async function rows<T>(db: Db, query: ReturnType<typeof sql>): Promise<T[]> {
  return ((await db.execute(query)) as unknown as { rows: T[] }).rows
}

async function listAlertEvents(db: Db, { unseenOnly = false, limit = 30 }: { unseenOnly?: boolean; limit?: number } = {}): Promise<AlertEvent[]> {
  return rows<AlertEvent>(
    db,
    sql`
      select e.id, e.kind, e.run_date::text as "runDate", e.card_id as "cardId", e.variant, c.name, c.number,
             c.printed_total as "printedTotal", coalesce(cs.name, ns.name) as "setName",
             round(e.price_usd * 100)::int as "priceCents", round(e.previous_usd * 100)::int as "previousCents",
             round(e.threshold_usd * 100)::int as "thresholdCents", e.seen_at is not null as seen,
             (select coalesce(sum(ci.quantity), 0)::int from collection_items ci
               where ci.card_id = e.card_id and ci.variant = e.variant) as owned,
             exists (select 1 from watchlist w where w.card_id = e.card_id and w.variant = e.variant) as watched,
             (select count(distinct nc.id)::int from cards nc
               where nc.set_id = e.set_id and nc.reprint_key <> ''
                 and nc.reprint_key in (select oc.reprint_key from collection_items ci join cards oc on oc.id = ci.card_id)) as "matchingOwned"
      from alert_events e
      left join cards c on c.id = e.card_id
      left join sets cs on cs.id = c.set_id
      left join sets ns on ns.id = e.set_id
      where ${unseenOnly ? sql`e.seen_at is null` : sql`true`}
      order by e.run_date desc, e.id desc
      limit ${limit}
    `,
  )
}

async function markAlertsSeen(db: Db): Promise<void> {
  await db.update(alertEvents).set({ seenAt: new Date() }).where(isNull(alertEvents.seenAt))
}

function cardTitle(e: AlertEvent): string {
  const variant = e.variant && e.variant !== "normal" ? ` (${variantLabel(e.variant)})` : ""
  return `${e.name ?? e.cardId} ${e.number ?? ""}/${e.printedTotal ?? ""}${variant}`
}

function whose(e: AlertEvent): string {
  if (e.owned > 0) return e.owned === 1 ? "You own 1." : `You own ${e.owned}.`
  return e.watched ? "It's on your watchlist." : ""
}

function describeEvent(e: AlertEvent): Described {
  const price = formatUsd(e.priceCents)
  switch (e.kind) {
    case "below":
      return { label: "Under your target", tone: "warn", title: `${cardTitle(e)} is ${price}`, detail: `You wanted it under ${formatUsd(e.thresholdCents)}. ${whose(e)}`.trim() }
    case "above":
      return { label: "Over your target", tone: "up", title: `${cardTitle(e)} is ${price}`, detail: `You asked to hear when it passed ${formatUsd(e.thresholdCents)}. ${whose(e)}`.trim() }
    case "move": {
      const change = (e.priceCents ?? 0) - (e.previousCents ?? 0)
      const percent = e.previousCents ? Math.abs((change / e.previousCents) * 100).toFixed(1) : "?"
      return {
        label: "Big move",
        tone: change >= 0 ? "up" : "down",
        title: `${cardTitle(e)} ${change >= 0 ? "up" : "down"} ${percent}%`,
        detail: `Now ${price}, was ${formatUsd(e.previousCents)}. ${whose(e)}`.trim(),
      }
    }
    case "new_set":
      return {
        label: "New in the catalog",
        tone: "info",
        title: `New set: ${e.setName ?? "unknown"}`,
        detail:
          e.matchingOwned > 0
            ? `${e.matchingOwned} of its cards are new printings of cards you own.`
            : "None of its cards are new printings of cards you own.",
      }
  }
}

async function saveAlertSettings(db: Db, settings: AlertSettings): Promise<void> {
  if (!Number.isInteger(settings.moveMinCents) || settings.moveMinCents < 0 || settings.moveMinCents > 99_999_999) {
    throw new ValidationError("moveMinCents", "Enter a price of $0 or more.")
  }
  if (!Number.isFinite(settings.movePercent) || settings.movePercent <= 0 || settings.movePercent > 1000) {
    throw new ValidationError("movePercent", "Enter a percentage above 0, like 5.")
  }
  await db
    .insert(appSettings)
    .values({ key: ALERT_SETTINGS_KEY, value: settings })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: settings, updatedAt: new Date() } })
}

export { describeEvent, listAlertEvents, markAlertsSeen, readAlertSettings, saveAlertSettings }
export type { AlertEvent, AlertSettings, Described }
