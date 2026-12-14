import { collectionItems, jobRuns, priceSnapshots, valueSnapshots, type Db } from "@poketrack/db"
import { createTestDb } from "@poketrack/db/testing"
import { beforeEach, expect, test } from "vitest"
import { addItem } from "./collection"
import { commitPage, seedCards, seedScan } from "./scan-fixtures"
import { costBasis, movers, overnight, parseRange, tidyUp, valueHistory } from "./today"

let db: Db

beforeEach(async () => {
  db = await createTestDb()
  await seedCards(db)
}, 30_000)

const price = (cardId: string, variant: string, date: string, marketUsd: number | null) =>
  db.insert(priceSnapshots).values({ cardId, variant, date, marketUsd })

test("range falls back to 90 days for anything unknown", () => {
  expect(parseRange("7d")).toBe("7d")
  expect(parseRange("1y")).toBe("1y")
  expect(parseRange("5y")).toBe("90d")
  expect(parseRange(undefined)).toBe("90d")
})

test("value history returns the range's nightly totals, oldest first", async () => {
  await db.insert(valueSnapshots).values([
    { date: "2026-12-13", totalCents: 300, pricedCopies: 1, unpricedCopies: 0 },
    { date: "2026-12-01", totalCents: 100, pricedCopies: 1, unpricedCopies: 0 },
    { date: "2026-12-07", totalCents: 200, pricedCopies: 1, unpricedCopies: 0 },
    { date: "2026-12-06", totalCents: 150, pricedCopies: 1, unpricedCopies: 0 },
  ])
  expect(await valueHistory(db, "7d", "2026-12-13")).toEqual([
    { date: "2026-12-07", cents: 200 },
    { date: "2026-12-13", cents: 300 },
  ])
  expect(await valueHistory(db, "90d", "2026-12-13")).toHaveLength(4)
})

test("cost basis compares only copies with both a paid price and a market price", async () => {
  await db.insert(collectionItems).values([
    { cardId: "sv3pt5-199", variant: "holofoil", quantity: 2, paidUsd: 100 },
    { cardId: "sv3pt5-151", variant: "holofoil", quantity: 1, paidUsd: 20 },
    { cardId: "base1-58", variant: "normal", quantity: 3 },
  ])
  await price("sv3pt5-199", "holofoil", "2026-12-12", 150)
  await price("base1-58", "normal", "2026-12-12", 5)
  expect(await costBasis(db)).toEqual({
    paidCents: 20000,
    valueCents: 30000,
    gainCents: 10000,
    copiesWithPaid: 3,
    copiesWithoutPaid: 3,
  })
})

test("movers rank by the week's change times copies owned, and skip cards with no week-old price", async () => {
  await db.insert(collectionItems).values([
    { cardId: "sv3pt5-199", variant: "holofoil", quantity: 1 },
    { cardId: "base1-58", variant: "normal", quantity: 10 },
    { cardId: "sv3pt5-151", variant: "holofoil", quantity: 1 },
  ])
  await price("sv3pt5-199", "holofoil", "2026-12-05", 200)
  await price("sv3pt5-199", "holofoil", "2026-12-13", 230)
  await price("base1-58", "normal", "2026-12-04", 2)
  await price("base1-58", "normal", "2026-12-10", 9)
  await price("base1-58", "normal", "2026-12-13", 6)
  await price("sv3pt5-151", "holofoil", "2026-12-12", 40)
  await price("sv3pt5-151", "holofoil", "2026-12-13", 50)
  const found = await movers(db)
  expect(found.map((m) => [m.cardId, m.thenCents, m.nowCents, m.changeCents, m.copies])).toEqual([
    ["base1-58", 200, 600, 400, 10],
    ["sv3pt5-199", 20000, 23000, 3000, 1],
  ])
  expect(found[0]).toMatchObject({ name: "Pikachu", setName: "Base", number: "58" })
})

test("overnight shows the latest nightly run and copy counts", async () => {
  await db.insert(jobRuns).values([
    { job: "nightly", runDate: "2026-12-12", runner: "vercel", gitSha: "a", status: "ok" },
    { job: "nightly", runDate: "2026-12-13", runner: "nas", gitSha: "b", status: "ok", finishedAt: new Date("2026-12-13T08:02:00Z") },
  ])
  await db.insert(collectionItems).values([
    { cardId: "sv3pt5-199", variant: "holofoil", quantity: 2 },
    { cardId: "base1-58", variant: "normal", quantity: 1 },
  ])
  await price("sv3pt5-199", "holofoil", "2026-12-13", 150)
  await seedScan(db, { pockets: [{ card: "base1-58", decision: "pending" }] })
  expect(await overnight(db)).toMatchObject({
    run: { runDate: "2026-12-13", runner: "nas" },
    pricedCopies: 2,
    unpricedCopies: 1,
    readyScans: 1,
  })
})

test("overnight with no runs yet", async () => {
  expect(await overnight(db)).toEqual({ run: null, pricedCopies: 0, unpricedCopies: 0, readyScans: 0 })
})

test("tidy up counts scans to review, unpriced copies, copies not on a page and spares", async () => {
  await commitPage(db, { binder: "Main", page: 1, pockets: [{ card: "base1-58" }] })
  await addItem(db, { cardId: "base1-58", variant: "normal", condition: "NM", quantity: 2, binder: "Main" })
  await addItem(db, { cardId: "base1-58", variant: "normal", condition: "LP", quantity: 1, binder: null })
  await price("base1-58", "normal", "2026-12-13", 1.5)
  await addItem(db, { cardId: "sv3pt5-151", variant: "holofoil", condition: "NM", quantity: 1, binder: null })
  await seedScan(db, { binder: "Trade", page: 4, pockets: [{ card: "sv3pt5-199", decision: "pending" }, { empty: true }] })
  const tidy = await tidyUp(db)
  expect(tidy.readyScans).toMatchObject([{ binder: "Trade", page: 4, toPick: 1 }])
  expect(tidy.unpricedCopies).toBe(1)
  // Main holds 3 Pikachu (1 scanned + 2 typed in), and only 1 is in a pocket.
  expect(tidy.unplacedCopies).toBe(2)
  // 4 Pikachu in all is 3 spares at $1.50.
  expect(tidy.spareCopies).toBe(3)
  expect(tidy.spareCents).toBe(450)
})
