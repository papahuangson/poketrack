import { valueSnapshots, type Db } from "@poketrack/db"
import { sql } from "drizzle-orm"

type ValueTotals = { totalCents: number; pricedCopies: number; unpricedCopies: number }

// What the collection is worth on `date`: each lot at its latest market price on or before that date, times its quantity.
// Condition is ignored, as on the collection screen. Copies with no price are counted, never valued at zero silently.
async function valueOn(db: Db, date: string): Promise<ValueTotals> {
  const result = (await db.execute(sql`
    select coalesce(sum(priced.cents * ci.quantity) filter (where priced.cents is not null), 0)::bigint as "totalCents",
           coalesce(sum(ci.quantity) filter (where priced.cents is not null), 0)::int as "pricedCopies",
           coalesce(sum(ci.quantity) filter (where priced.cents is null), 0)::int as "unpricedCopies"
    from collection_items ci
    left join lateral (
      select round(p.market_usd * 100)::int as cents
      from price_snapshots p
      where p.card_id = ci.card_id and p.variant = ci.variant and p.market_usd is not null and p.date <= ${date}
      order by p.date desc
      limit 1
    ) priced on true
  `)) as unknown as { rows: { totalCents: string | number; pricedCopies: number; unpricedCopies: number }[] }
  const row = result.rows[0]
  return {
    totalCents: Number(row?.totalCents ?? 0),
    pricedCopies: row?.pricedCopies ?? 0,
    unpricedCopies: row?.unpricedCopies ?? 0,
  }
}

async function snapshotValue(db: Db, date: string): Promise<ValueTotals> {
  const totals = await valueOn(db, date)
  await db
    .insert(valueSnapshots)
    .values({ date, ...totals })
    .onConflictDoUpdate({
      target: valueSnapshots.date,
      set: { totalCents: totals.totalCents, pricedCopies: totals.pricedCopies, unpricedCopies: totals.unpricedCopies },
    })
  return totals
}

export { snapshotValue, valueOn }
export type { ValueTotals }
