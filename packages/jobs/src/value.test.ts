import { cards, collectionItems, priceSnapshots, sets, valueSnapshots, type Db } from "@poketrack/db"
import { createTestDb } from "@poketrack/db/testing"
import { beforeEach, expect, test } from "vitest"
import { snapshotValue, valueOn } from "./value"

let db: Db

beforeEach(async () => {
  db = await createTestDb()
  await db.insert(sets).values({ id: "s", name: "Set", series: "S", printedTotal: 10, releaseDate: "2023-01-01" })
  await db.insert(cards).values(
    ["s-1", "s-2", "s-3"].map((id) => ({ id, name: id, nameSearch: id, setId: "s", number: id.slice(2), printedTotal: 10 })),
  )
}, 30_000)

const price = (cardId: string, variant: string, date: string, marketUsd: number | null) =>
  db.insert(priceSnapshots).values({ cardId, variant, date, marketUsd })

test("each lot counts at its latest price on or before the date, times its quantity", async () => {
  await db.insert(collectionItems).values([
    { cardId: "s-1", variant: "normal", quantity: 2 },
    { cardId: "s-2", variant: "holofoil", quantity: 1 },
  ])
  await price("s-1", "normal", "2026-11-01", 1.5)
  await price("s-1", "normal", "2026-11-03", 2)
  await price("s-1", "normal", "2026-11-09", 99)
  await price("s-2", "holofoil", "2026-11-02", 10.25)
  expect(await valueOn(db, "2026-11-05")).toEqual({ totalCents: 400 + 1025, pricedCopies: 3, unpricedCopies: 0 })
})

test("copies with no price are counted as unpriced, and a price for another variant doesn't count", async () => {
  await db.insert(collectionItems).values([
    { cardId: "s-1", variant: "normal", quantity: 1 },
    { cardId: "s-3", variant: "reverse", quantity: 4 },
  ])
  await price("s-1", "normal", "2026-11-01", 3)
  await price("s-3", "normal", "2026-11-01", 50)
  await price("s-3", "reverse", "2026-11-01", null)
  expect(await valueOn(db, "2026-11-05")).toEqual({ totalCents: 300, pricedCopies: 1, unpricedCopies: 4 })
})

test("an empty collection is worth nothing", async () => {
  expect(await valueOn(db, "2026-11-05")).toEqual({ totalCents: 0, pricedCopies: 0, unpricedCopies: 0 })
})

test("snapshotting the same date twice keeps one row with the newer totals", async () => {
  await db.insert(collectionItems).values({ cardId: "s-1", variant: "normal", quantity: 1 })
  await price("s-1", "normal", "2026-11-01", 3)
  await snapshotValue(db, "2026-11-05")
  await db.insert(collectionItems).values({ cardId: "s-2", variant: "normal", quantity: 1 })
  await snapshotValue(db, "2026-11-05")
  expect(await db.select().from(valueSnapshots)).toMatchObject([{ date: "2026-11-05", totalCents: 300, pricedCopies: 1, unpricedCopies: 1 }])
})
