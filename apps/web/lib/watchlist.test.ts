import { alertRules, collectionItems, priceSnapshots, watchlist, type Db } from "@poketrack/db"
import { createTestDb } from "@poketrack/db/testing"
import { beforeEach, expect, test } from "vitest"
import { seedCards } from "./scan-fixtures"
import { fillAddedPrice, getTargets, isWatched, listWatchlist, setTargets, unwatchCard, watchCard } from "./watchlist"

let db: Db

beforeEach(async () => {
  db = await createTestDb()
  await seedCards(db)
}, 30_000)

const price = (cardId: string, variant: string, date: string, marketUsd: number) =>
  db.insert(priceSnapshots).values({ cardId, variant, date, marketUsd })

test("watching remembers today's price, and the list shows the change, targets and copies owned", async () => {
  await price("sv3pt5-151", "holofoil", "2026-12-01", 100)
  await watchCard(db, "sv3pt5-151", "holofoil")
  await price("sv3pt5-151", "holofoil", "2026-12-02", 96.4)
  await setTargets(db, "sv3pt5-151", "holofoil", { belowCents: 9000, aboveCents: null })
  await db.insert(collectionItems).values({ cardId: "sv3pt5-151", variant: "holofoil", quantity: 2 })
  expect(await listWatchlist(db)).toMatchObject([
    { cardId: "sv3pt5-151", name: "Mew ex", setName: "151", addedCents: 10000, nowCents: 9640, belowCents: 9000, aboveCents: null, owned: 2 },
  ])
  expect(await isWatched(db, "sv3pt5-151", "holofoil")).toBe(true)
})

test("watching twice keeps the first price", async () => {
  await price("base1-58", "normal", "2026-12-01", 2)
  await watchCard(db, "base1-58", "normal")
  await price("base1-58", "normal", "2026-12-02", 3)
  await watchCard(db, "base1-58", "normal")
  expect(await db.select().from(watchlist)).toMatchObject([{ addedUsd: 2 }])
})

test("an unpriced card gets its starting price once one arrives", async () => {
  await watchCard(db, "base1-58", "normal")
  await price("base1-58", "normal", "2026-12-02", 3)
  await fillAddedPrice(db, "base1-58")
  expect(await db.select().from(watchlist)).toMatchObject([{ addedUsd: 3 }])
})

test("a variant the card doesn't come in, or an unknown card, is refused", async () => {
  await expect(watchCard(db, "base1-58", "holofoil")).rejects.toMatchObject({ field: "variant" })
  await expect(watchCard(db, "nope-1", "normal")).rejects.toMatchObject({ field: "cardId" })
})

test("targets save, change, and clear", async () => {
  await setTargets(db, "sv3pt5-199", "holofoil", { belowCents: 20000, aboveCents: 30000 })
  expect(await getTargets(db, "sv3pt5-199", "holofoil")).toEqual({ belowCents: 20000, aboveCents: 30000 })
  await setTargets(db, "sv3pt5-199", "holofoil", { belowCents: 21050, aboveCents: null })
  expect(await getTargets(db, "sv3pt5-199", "holofoil")).toEqual({ belowCents: 21050, aboveCents: null })
  expect(await db.select().from(alertRules)).toHaveLength(1)
})

test("targets must be above zero, and under must be lower than over", async () => {
  await expect(setTargets(db, "sv3pt5-199", "holofoil", { belowCents: 0, aboveCents: null })).rejects.toMatchObject({ field: "belowCents" })
  await expect(setTargets(db, "sv3pt5-199", "holofoil", { belowCents: 300, aboveCents: 200 })).rejects.toMatchObject({ field: "belowCents" })
})

test("stopping watching removes the card and its targets", async () => {
  await watchCard(db, "sv3pt5-151", "holofoil")
  await setTargets(db, "sv3pt5-151", "holofoil", { belowCents: 100, aboveCents: null })
  await unwatchCard(db, "sv3pt5-151", "holofoil")
  expect(await listWatchlist(db)).toEqual([])
  expect(await db.select().from(alertRules)).toEqual([])
})
