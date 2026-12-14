import { collectionItems, priceSnapshots, type Db } from "@poketrack/db"
import { createTestDb } from "@poketrack/db/testing"
import { eq } from "drizzle-orm"
import { beforeEach, expect, test } from "vitest"
import { addItem } from "./collection"
import { loadCardPage } from "./card-page"
import { commitPage, seedCards } from "./scan-fixtures"
import { setTargets, watchCard } from "./watchlist"

let db: Db

beforeEach(async () => {
  db = await createTestDb()
  await seedCards(db)
}, 30_000)

const price = (cardId: string, variant: string, date: string, marketUsd: number, eur: number | null = null) =>
  db.insert(priceSnapshots).values({ cardId, variant, date, marketUsd, cardmarketTrendEur: eur })

test("an unknown card is null", async () => {
  expect(await loadCardPage(db, "nope-1")).toBeNull()
})

test("a card you neither own nor watch shows its price and no copies", async () => {
  await price("sv3pt5-151", "holofoil", "2026-12-01", 40)
  await price("sv3pt5-151", "holofoil", "2026-12-08", 44, 39.5)
  const page = await loadCardPage(db, "sv3pt5-151")
  expect(page).toMatchObject({
    name: "Mew ex",
    variant: "holofoil",
    price: { marketCents: 4400, weekAgoCents: 4000, eurCents: 3950, priceDate: "2026-12-08" },
    copies: [],
    avgPaidCents: null,
    watched: false,
    targets: { belowCents: null, aboveCents: null },
  })
  expect(page!.price.history).toHaveLength(2)
})

test("copies list each pocket, the copies not on a page, and loose copies, with the average paid price", async () => {
  await commitPage(db, { binder: "Main", page: 3, pockets: [{ card: "sv3pt5-199", variant: "holofoil" }] })
  await addItem(db, { cardId: "sv3pt5-199", variant: "holofoil", condition: "NM", quantity: 1, binder: "Main" })
  await addItem(db, { cardId: "sv3pt5-199", variant: "holofoil", condition: "LP", quantity: 2, binder: null })
  await db.update(collectionItems).set({ paidUsd: 100 }).where(eq(collectionItems.condition, "NM"))
  await db.update(collectionItems).set({ paidUsd: 160 }).where(eq(collectionItems.condition, "LP"))
  await addItem(db, { cardId: "sv3pt5-199", variant: "normal", condition: "NM", quantity: 1, binder: null })
  const page = await loadCardPage(db, "sv3pt5-199")
  expect(page!.variant).toBe("holofoil")
  expect(page!.copies.map((c) => [c.condition, c.quantity, c.places.map((p) => p.kind)])).toEqual([
    ["NM", 2, ["pocket", "unplaced"]],
    ["LP", 2, ["loose"]],
  ])
  expect(page!.copies[0]!.places[0]).toMatchObject({ binder: "Main", page: 3, slot: 1 })
  // (2 × $100 + 2 × $160) / 4
  expect(page!.avgPaidCents).toBe(13000)
  expect(page!.otherVariantCopies).toBe(1)
  expect(page!.variants).toEqual(["normal", "holofoil"])
})

test("the variant in the URL wins when the card has it, and watching and targets are per variant", async () => {
  await watchCard(db, "sv3pt5-199", "normal")
  await setTargets(db, "sv3pt5-199", "normal", { belowCents: 500, aboveCents: null })
  expect(await loadCardPage(db, "sv3pt5-199", "normal")).toMatchObject({ variant: "normal", watched: true, targets: { belowCents: 500 } })
  expect(await loadCardPage(db, "sv3pt5-199", "holofoil")).toMatchObject({ variant: "holofoil", watched: false })
  expect((await loadCardPage(db, "sv3pt5-199", "bogus"))!.variant).toBe("normal")
})
