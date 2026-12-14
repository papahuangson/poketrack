import { collectionItems, priceSnapshots, type Db } from "@poketrack/db"
import { createTestDb } from "@poketrack/db/testing"
import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, expect, test, vi } from "vitest"
import { addItem } from "@/lib/collection"
import { seedCards } from "@/lib/scan-fixtures"

let db: Db
const priceIfMissing = vi.fn()
vi.mock("@/lib/db", () => ({ getDb: () => db }))
vi.mock("@/lib/price-on-add", () => ({ priceIfMissing: (id: string) => priceIfMissing(id) }))
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND")
  },
}))

const { default: CardPage } = await import("./page")

beforeEach(async () => {
  db = await createTestDb()
  await seedCards(db)
  priceIfMissing.mockReset()
}, 30_000)

const open = async (id: string, variant?: string) =>
  renderToStaticMarkup(await CardPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve(variant ? { variant } : {}) }))

test("an owned card shows its price, the chart with what you paid, and where each copy is", async () => {
  await addItem(db, { cardId: "sv3pt5-199", variant: "holofoil", condition: "NM", quantity: 1, binder: "Main" })
  await db.update(collectionItems).set({ paidUsd: 182 })
  await db.insert(priceSnapshots).values([
    { cardId: "sv3pt5-199", variant: "holofoil", date: "2026-12-01", marketUsd: 255.7 },
    { cardId: "sv3pt5-199", variant: "holofoil", date: "2026-12-08", marketUsd: 268.1 },
  ])
  const html = await open("sv3pt5-199")
  expect(html).toContain("Charizard ex")
  expect(html).toContain("$268.10")
  expect(html).toContain("▲ $12.40 this week")
  expect(html).toContain("Dashed line: what you paid ($182.00)")
  expect(html).toContain("Your copy")
  expect(html).toContain("Main · not on a page yet")
  expect(html).toContain("+$86.10 each")
  expect(priceIfMissing).not.toHaveBeenCalled()
})

test("a card with no price at all fetches one before showing", async () => {
  const html = await open("sv3pt5-151")
  expect(priceIfMissing).toHaveBeenCalledWith("sv3pt5-151")
  expect(html).toContain("You don&#x27;t own this")
  expect(html).toContain("No price history yet.")
})

test("an unknown card is a 404", async () => {
  await expect(open("nope-1")).rejects.toThrow("NOT_FOUND")
})
