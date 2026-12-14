import { collectionItems, priceSnapshots, valueSnapshots, type Db } from "@poketrack/db"
import { createTestDb } from "@poketrack/db/testing"
import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, expect, test, vi } from "vitest"
import { seedCards } from "@/lib/scan-fixtures"

let db: Db
vi.mock("@/lib/db", () => ({ getDb: () => db }))

const { default: TodayPage } = await import("./page")

beforeEach(async () => {
  db = await createTestDb()
  await seedCards(db)
}, 30_000)

const open = async (params: Record<string, string> = {}) =>
  renderToStaticMarkup(await TodayPage({ searchParams: Promise.resolve(params) }))

test("an empty collection renders every section with its empty state", async () => {
  const html = await open()
  expect(html).toContain("Collection value")
  expect(html).toContain("Your value history starts with tonight&#x27;s price update.")
  expect(html).toContain("No price updates yet")
  expect(html).toContain("Nothing you own has a week of prices to compare yet.")
  expect(html).toContain("Nothing to tidy")
})

test("the page totals the collection and draws the chosen range", async () => {
  await db.insert(collectionItems).values({ cardId: "sv3pt5-199", variant: "holofoil", quantity: 2, paidUsd: 100 })
  await db.insert(priceSnapshots).values({ cardId: "sv3pt5-199", variant: "holofoil", date: "2026-12-13", marketUsd: 150 })
  const today = new Date()
  const iso = (daysAgo: number) => new Date(today.getTime() - daysAgo * 86_400_000).toISOString().slice(0, 10)
  await db.insert(valueSnapshots).values([
    { date: iso(20), totalCents: 25000, pricedCopies: 2, unpricedCopies: 0 },
    { date: iso(3), totalCents: 28000, pricedCopies: 2, unpricedCopies: 0 },
    { date: iso(2), totalCents: 30000, pricedCopies: 2, unpricedCopies: 0 },
  ])
  const html = await open({ range: "30d" })
  expect(html).toContain("$300.00")
  expect(html).toContain("+$100.00")
  expect(html).toContain("in 30 days")
  expect(html).toContain('aria-label="Collection value from $250.00')
  const week = await open({ range: "7d" })
  expect(week).toContain('aria-label="Collection value from $280.00')
})
