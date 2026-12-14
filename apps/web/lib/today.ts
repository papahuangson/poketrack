import { chicagoDate, jobRuns, sql, valueSnapshots, type Db, type SQL } from "@poketrack/db"
import { and, asc, desc, eq, gt, lte } from "drizzle-orm"
import { LIVE_POCKETS } from "./binder-view"
import type { JobRun } from "./job-runs"

const RANGES = { "7d": 7, "30d": 30, "90d": 90, "1y": 365 } as const
type Range = keyof typeof RANGES
const DEFAULT_RANGE: Range = "90d"

type ValuePoint = { date: string; cents: number }
type CostBasis = { paidCents: number; valueCents: number; gainCents: number; copiesWithPaid: number; copiesWithoutPaid: number }
type Mover = {
  cardId: string
  variant: string
  name: string
  setName: string
  number: string
  printedTotal: number
  imageSmall: string | null
  copies: number
  nowCents: number
  thenCents: number
  changeCents: number
}
type Overnight = { run: JobRun | null; pricedCopies: number; unpricedCopies: number; readyScans: number }
type TidyUp = {
  readyScans: { id: number; binder: string; page: number; toPick: number }[]
  unpricedCopies: number
  unplacedCopies: number
  spareCopies: number
  spareCents: number
}

async function rows<T>(db: Db, query: SQL): Promise<T[]> {
  const result = (await db.execute(query)) as unknown as { rows: T[] }
  return result.rows
}

function parseRange(raw: unknown): Range {
  return typeof raw === "string" && raw in RANGES ? (raw as Range) : DEFAULT_RANGE
}

function daysBefore(date: string, days: number): string {
  const at = new Date(`${date}T00:00:00Z`)
  at.setUTCDate(at.getUTCDate() - days)
  return at.toISOString().slice(0, 10)
}

// The nightly totals for the range, oldest first. History starts on the first night after the Today page shipped.
async function valueHistory(db: Db, range: Range, today = chicagoDate()): Promise<ValuePoint[]> {
  const found = await db
    .select({ date: valueSnapshots.date, cents: valueSnapshots.totalCents })
    .from(valueSnapshots)
    .where(and(gt(valueSnapshots.date, daysBefore(today, RANGES[range])), lte(valueSnapshots.date, today)))
    .orderBy(asc(valueSnapshots.date))
  return found
}

const LATEST_CENTS = sql`(
  select round(p.market_usd * 100)::int from price_snapshots p
  where p.card_id = ci.card_id and p.variant = ci.variant and p.market_usd is not null
  order by p.date desc limit 1
)`

// Gain compares only copies that have both a paid price and a market price, so missing data can't fake a gain.
async function costBasis(db: Db): Promise<CostBasis> {
  const [row] = await rows<{ paidCents: number; valueCents: number; copiesWithPaid: number; copiesWithoutPaid: number }>(
    db,
    sql`
      select coalesce(sum(round(ci.paid_usd * 100) * ci.quantity) filter (where ci.paid_usd is not null and l.cents is not null), 0)::int as "paidCents",
             coalesce(sum(l.cents * ci.quantity) filter (where ci.paid_usd is not null and l.cents is not null), 0)::int as "valueCents",
             coalesce(sum(ci.quantity) filter (where ci.paid_usd is not null), 0)::int as "copiesWithPaid",
             coalesce(sum(ci.quantity) filter (where ci.paid_usd is null), 0)::int as "copiesWithoutPaid"
      from collection_items ci
      left join lateral (select ${LATEST_CENTS} as cents) l on true
    `,
  )
  const basis = row ?? { paidCents: 0, valueCents: 0, copiesWithPaid: 0, copiesWithoutPaid: 0 }
  return { ...basis, gainCents: basis.valueCents - basis.paidCents }
}

// Owned cards whose market price moved the most over `days`, by the change times the copies you own.
// "Then" is the newest price at least `days` before the latest one, so a missed night doesn't hide a move.
async function movers(db: Db, { days = 7, limit = 5 }: { days?: number; limit?: number } = {}): Promise<Mover[]> {
  return rows<Mover>(
    db,
    sql`
      with owned as (
        select card_id, variant, sum(quantity)::int as copies from collection_items group by card_id, variant
      ),
      latest as (
        select distinct on (p.card_id, p.variant) p.card_id, p.variant, p.date, round(p.market_usd * 100)::int as cents
        from price_snapshots p join owned o on o.card_id = p.card_id and o.variant = p.variant
        where p.market_usd is not null
        order by p.card_id, p.variant, p.date desc
      ),
      earlier as (
        select distinct on (p.card_id, p.variant) p.card_id, p.variant, round(p.market_usd * 100)::int as cents
        from price_snapshots p join latest l on l.card_id = p.card_id and l.variant = p.variant
        where p.market_usd is not null and p.date <= l.date - ${days}::int
        order by p.card_id, p.variant, p.date desc
      )
      select o.card_id as "cardId", o.variant, c.name, s.name as "setName", c.number, c.printed_total as "printedTotal",
             c.image_small as "imageSmall", o.copies, l.cents as "nowCents", e.cents as "thenCents",
             (l.cents - e.cents)::int as "changeCents"
      from owned o
      join latest l on l.card_id = o.card_id and l.variant = o.variant
      join earlier e on e.card_id = o.card_id and e.variant = o.variant
      join cards c on c.id = o.card_id
      join sets s on s.id = c.set_id
      where l.cents <> e.cents
      order by abs(l.cents - e.cents) * o.copies desc, c.name
      limit ${limit}
    `,
  )
}

async function readyScans(db: Db): Promise<TidyUp["readyScans"]> {
  return rows<TidyUp["readyScans"][number]>(
    db,
    sql`
      select s.id, trim(s.binder) as binder, s.page,
             (select count(*)::int from scan_results r where r.scan_id = s.id and not r.empty and r.decision = 'pending') as "toPick"
      from scans s where s.status = 'ready'
      order by s.created_at desc, s.id desc
    `,
  )
}

async function copyCounts(db: Db): Promise<{ pricedCopies: number; unpricedCopies: number }> {
  const [row] = await rows<{ pricedCopies: number; unpricedCopies: number }>(
    db,
    sql`
      select coalesce(sum(ci.quantity) filter (where l.cents is not null), 0)::int as "pricedCopies",
             coalesce(sum(ci.quantity) filter (where l.cents is null), 0)::int as "unpricedCopies"
      from collection_items ci
      left join lateral (select ${LATEST_CENTS} as cents) l on true
    `,
  )
  return row ?? { pricedCopies: 0, unpricedCopies: 0 }
}

async function overnight(db: Db): Promise<Overnight> {
  const [run] = await db.select().from(jobRuns).where(eq(jobRuns.job, "nightly")).orderBy(desc(jobRuns.runDate), desc(jobRuns.id)).limit(1)
  const [counts, scans] = await Promise.all([copyCounts(db), readyScans(db)])
  return { run: run ?? null, ...counts, readyScans: scans.length }
}

async function tidyUp(db: Db): Promise<TidyUp> {
  const [scans, counts, [unplaced], [spares]] = await Promise.all([
    readyScans(db),
    copyCounts(db),
    rows<{ copies: number }>(
      db,
      sql`
        select coalesce(sum(ci.quantity - coalesce(n.pockets, 0)), 0)::int as copies
        from collection_items ci
        left join (select lot_id, count(*)::int as pockets from (${LIVE_POCKETS}) l group by lot_id) n on n.lot_id = ci.id
        where nullif(trim(ci.binder), '') is not null and ci.quantity - coalesce(n.pockets, 0) > 0
      `,
    ),
    // A spare is every copy past the first of the same card and variant, whatever its condition or binder.
    rows<{ copies: number; cents: number }>(
      db,
      sql`
        select coalesce(sum(o.copies - 1), 0)::int as copies,
               coalesce(sum((o.copies - 1) * l.cents) filter (where l.cents is not null), 0)::int as cents
        from (select card_id, variant, sum(quantity)::int as copies from collection_items group by card_id, variant) o
        left join lateral (
          select round(p.market_usd * 100)::int as cents from price_snapshots p
          where p.card_id = o.card_id and p.variant = o.variant and p.market_usd is not null
          order by p.date desc limit 1
        ) l on true
        where o.copies > 1
      `,
    ),
  ])
  return {
    readyScans: scans,
    unpricedCopies: counts.unpricedCopies,
    unplacedCopies: unplaced?.copies ?? 0,
    spareCopies: spares?.copies ?? 0,
    spareCents: spares?.cents ?? 0,
  }
}

export { costBasis, daysBefore, DEFAULT_RANGE, movers, overnight, parseRange, RANGES, tidyUp, valueHistory }
export type { CostBasis, Mover, Overnight, Range, TidyUp, ValuePoint }
