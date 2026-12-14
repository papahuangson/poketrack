import { alertRules, cards, sql, watchlist, type Db, type RuleKind } from "@poketrack/db"
import { and, eq } from "drizzle-orm"
import { ValidationError } from "./errors"

type Targets = { belowCents: number | null; aboveCents: number | null }

type WatchRow = Targets & {
  cardId: string
  variant: string
  name: string
  setName: string
  number: string
  printedTotal: number
  imageSmall: string | null
  addedAt: string
  addedCents: number | null
  nowCents: number | null
  owned: number
}

const MAX_CENTS = 99_999_999

async function rows<T>(db: Db, query: ReturnType<typeof sql>): Promise<T[]> {
  return ((await db.execute(query)) as unknown as { rows: T[] }).rows
}

const latestCents = (cardId: ReturnType<typeof sql>, variant: ReturnType<typeof sql>) => sql`(
  select round(p.market_usd * 100)::int from price_snapshots p
  where p.card_id = ${cardId} and p.variant = ${variant} and p.market_usd is not null
  order by p.date desc limit 1
)`

const targetCents = (kind: RuleKind) => sql`(
  select round(r.threshold_usd * 100)::int from alert_rules r
  where r.card_id = w.card_id and r.variant = w.variant and r.kind = ${kind}
)`

async function listWatchlist(db: Db): Promise<WatchRow[]> {
  return rows<WatchRow>(
    db,
    sql`
      select w.card_id as "cardId", w.variant, c.name, s.name as "setName", c.number, c.printed_total as "printedTotal",
             c.image_small as "imageSmall", w.added_at::text as "addedAt", round(w.added_usd * 100)::int as "addedCents",
             ${latestCents(sql`w.card_id`, sql`w.variant`)} as "nowCents",
             ${targetCents("below")} as "belowCents", ${targetCents("above")} as "aboveCents",
             (select coalesce(sum(ci.quantity), 0)::int from collection_items ci
               where ci.card_id = w.card_id and ci.variant = w.variant) as owned
      from watchlist w
      join cards c on c.id = w.card_id
      join sets s on s.id = c.set_id
      order by w.added_at desc, c.name
    `,
  )
}

async function checkCardVariant(db: Db, cardId: string, variant: string): Promise<void> {
  const [card] = await db.select({ variants: cards.variants }).from(cards).where(eq(cards.id, cardId))
  if (!card) throw new ValidationError("cardId", "That card is not in the catalog.")
  if (variant.trim() === "" || (card.variants.length > 0 && !card.variants.includes(variant))) {
    throw new ValidationError("variant", "Choose a variant this card comes in.")
  }
}

// Watching remembers today's price, so the list can show how far it has moved since.
async function watchCard(db: Db, cardId: string, variant: string): Promise<void> {
  await checkCardVariant(db, cardId, variant)
  const [found] = await rows<{ cents: number | null }>(db, sql`select ${latestCents(sql`${cardId}`, sql`${variant}`)} as cents`)
  const cents = found?.cents ?? null
  await db
    .insert(watchlist)
    .values({ cardId, variant, addedUsd: cents === null ? null : cents / 100 })
    .onConflictDoNothing()
}

// A watched card that was unpriced when added gets its starting price from the first snapshot.
async function fillAddedPrice(db: Db, cardId: string): Promise<void> {
  await db.execute(sql`
    update watchlist w set added_usd = ${latestCents(sql`w.card_id`, sql`w.variant`)} / 100.0
    where w.card_id = ${cardId} and w.added_usd is null`)
}

async function unwatchCard(db: Db, cardId: string, variant: string): Promise<void> {
  await db.delete(watchlist).where(and(eq(watchlist.cardId, cardId), eq(watchlist.variant, variant)))
  await db.delete(alertRules).where(and(eq(alertRules.cardId, cardId), eq(alertRules.variant, variant)))
}

function checkTargets({ belowCents, aboveCents }: Targets): void {
  for (const [field, cents] of [
    ["belowCents", belowCents],
    ["aboveCents", aboveCents],
  ] as const) {
    if (cents !== null && (!Number.isInteger(cents) || cents <= 0 || cents > MAX_CENTS)) {
      throw new ValidationError(field, "Enter a price above $0.")
    }
  }
  if (belowCents !== null && aboveCents !== null && belowCents >= aboveCents) {
    throw new ValidationError("belowCents", "The \"under\" price must be lower than the \"over\" price.")
  }
}

async function getTargets(db: Db, cardId: string, variant: string): Promise<Targets> {
  const found = await db
    .select({ kind: alertRules.kind, threshold: alertRules.thresholdUsd })
    .from(alertRules)
    .where(and(eq(alertRules.cardId, cardId), eq(alertRules.variant, variant)))
  const cents = (kind: RuleKind) => {
    const rule = found.find((r) => r.kind === kind)
    return rule ? Math.round(rule.threshold * 100) : null
  }
  return { belowCents: cents("below"), aboveCents: cents("above") }
}

// Saves both price targets for a card and variant. A null target removes that rule.
async function setTargets(db: Db, cardId: string, variant: string, targets: Targets): Promise<void> {
  checkTargets(targets)
  await checkCardVariant(db, cardId, variant)
  for (const [kind, cents] of [
    ["below", targets.belowCents],
    ["above", targets.aboveCents],
  ] as const) {
    const match = and(eq(alertRules.cardId, cardId), eq(alertRules.variant, variant), eq(alertRules.kind, kind))
    if (cents === null) {
      await db.delete(alertRules).where(match)
      continue
    }
    await db
      .insert(alertRules)
      .values({ cardId, variant, kind, thresholdUsd: cents / 100 })
      .onConflictDoUpdate({ target: [alertRules.cardId, alertRules.variant, alertRules.kind], set: { thresholdUsd: cents / 100 } })
  }
}

async function isWatched(db: Db, cardId: string, variant: string): Promise<boolean> {
  const [found] = await db
    .select({ cardId: watchlist.cardId })
    .from(watchlist)
    .where(and(eq(watchlist.cardId, cardId), eq(watchlist.variant, variant)))
  return Boolean(found)
}

export { fillAddedPrice, getTargets, isWatched, listWatchlist, setTargets, unwatchCard, watchCard }
export type { Targets, WatchRow }
