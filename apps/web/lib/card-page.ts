import { sql, type Condition, type Db } from "@poketrack/db"
import { LIVE_POCKETS } from "./binder-view"
import { getTargets, isWatched, type Targets } from "./watchlist"

type CardPlace =
  | { kind: "pocket"; binder: string; page: number; slot: number; resultId: number }
  | { kind: "unplaced"; binder: string; lotId: number; copies: number }
  | { kind: "loose"; lotId: number; copies: number }

type CardCopy = {
  lotId: number
  variant: string
  condition: Condition
  quantity: number
  paidCents: number | null
  binder: string | null
  places: CardPlace[]
}

type CardPage = {
  cardId: string
  name: string
  setName: string
  number: string
  printedTotal: number
  rarity: string | null
  imageLarge: string | null
  imageSmall: string | null
  variants: string[]
  variant: string
  price: {
    marketCents: number | null
    weekAgoCents: number | null
    eurCents: number | null
    priceDate: string | null
    history: { date: string; cents: number }[]
  }
  copies: CardCopy[]
  otherVariantCopies: number
  avgPaidCents: number | null
  watched: boolean
  targets: Targets
}

const HISTORY_DAYS = 90
const DAY_MS = 24 * 60 * 60 * 1000

async function rows<T>(db: Db, query: ReturnType<typeof sql>): Promise<T[]> {
  return ((await db.execute(query)) as unknown as { rows: T[] }).rows
}

async function hasAnyPrice(db: Db, cardId: string): Promise<boolean> {
  const [found] = await rows<{ one: number }>(db, sql`select 1 as one from price_snapshots where card_id = ${cardId} limit 1`)
  return Boolean(found)
}

// Everything the card page shows for one card and variant. The variant falls back to the one you own most,
// then the card's first listed variant.
async function loadCardPage(db: Db, cardId: string, requestedVariant?: string | null): Promise<CardPage | null> {
  const [card] = await rows<Omit<CardPage, "variant" | "price" | "copies" | "otherVariantCopies" | "avgPaidCents" | "watched" | "targets">>(
    db,
    sql`select c.id as "cardId", c.name, s.name as "setName", c.number, c.printed_total as "printedTotal", c.rarity,
               c.image_large as "imageLarge", c.image_small as "imageSmall", c.variants
        from cards c join sets s on s.id = c.set_id where c.id = ${cardId}`,
  )
  if (!card) return null

  const lots = await rows<Omit<CardCopy, "places">>(
    db,
    sql`select id as "lotId", variant, condition, quantity, round(paid_usd * 100)::int as "paidCents", nullif(trim(binder), '') as binder
        from collection_items where card_id = ${cardId} order by lower(binder) nulls last, id`,
  )
  const ownedVariants = [...new Set(lots.map((l) => l.variant))]
  const choices = [...new Set([...card.variants, ...ownedVariants])]
  const variant =
    requestedVariant && choices.includes(requestedVariant)
      ? requestedVariant
      : (ownedVariants.sort((a, b) => sumOf(lots, b) - sumOf(lots, a))[0] ?? card.variants[0] ?? "normal")

  const snapshots = await rows<{ date: string; cents: number; eurCents: number | null }>(
    db,
    sql`select date::text as date, round(market_usd * 100)::int as cents, round(cardmarket_trend_eur * 100)::int as "eurCents"
        from price_snapshots where card_id = ${cardId} and variant = ${variant} and market_usd is not null
        order by date desc`,
  )
  const newest = snapshots[0]
  const history = newest ? snapshots.filter((s) => Date.parse(newest.date) - Date.parse(s.date) <= HISTORY_DAYS * DAY_MS).reverse() : []
  const weekAgo = newest ? snapshots.find((s) => Date.parse(newest.date) - Date.parse(s.date) >= 7 * DAY_MS) : undefined

  const pockets = await rows<{ lotId: number; binder: string; page: number; slot: number; resultId: number }>(
    db,
    sql`select l.lot_id as "lotId", l.binder, l.page, l.slot, l.result_id as "resultId"
        from (${LIVE_POCKETS}) l where l.present and l.card_id = ${cardId} order by l.page, l.slot`,
  )

  const variantLots = lots.filter((l) => l.variant === variant)
  const copies: CardCopy[] = variantLots.map((lot) => {
    const inPockets = pockets.filter((p) => p.lotId === lot.lotId)
    const rest = lot.quantity - inPockets.length
    const places: CardPlace[] = inPockets.map((p) => ({ kind: "pocket", binder: p.binder, page: p.page, slot: p.slot, resultId: p.resultId }))
    if (rest > 0) places.push(lot.binder ? { kind: "unplaced", binder: lot.binder, lotId: lot.lotId, copies: rest } : { kind: "loose", lotId: lot.lotId, copies: rest })
    return { ...lot, places }
  })

  const paid = variantLots.filter((l) => l.paidCents !== null)
  const paidCopies = paid.reduce((n, l) => n + l.quantity, 0)
  const avgPaidCents = paidCopies > 0 ? Math.round(paid.reduce((n, l) => n + l.paidCents! * l.quantity, 0) / paidCopies) : null

  return {
    ...card,
    variants: choices.length > 0 ? choices : ["normal"],
    variant,
    price: {
      marketCents: newest?.cents ?? null,
      weekAgoCents: weekAgo?.cents ?? null,
      eurCents: newest?.eurCents ?? null,
      priceDate: newest?.date ?? null,
      history,
    },
    copies,
    otherVariantCopies: lots.filter((l) => l.variant !== variant).reduce((n, l) => n + l.quantity, 0),
    avgPaidCents,
    watched: await isWatched(db, cardId, variant),
    targets: await getTargets(db, cardId, variant),
  }
}

function sumOf(lots: { variant: string; quantity: number }[], variant: string): number {
  return lots.filter((l) => l.variant === variant).reduce((n, l) => n + l.quantity, 0)
}

export { hasAnyPrice, loadCardPage }
export type { CardCopy, CardPage, CardPlace }
