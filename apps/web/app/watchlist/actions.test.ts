import { alertRules, priceSnapshots, watchlist, type Db } from "@poketrack/db"
import { createTestDb } from "@poketrack/db/testing"
import { beforeEach, expect, test, vi } from "vitest"
import { seedCards } from "@/lib/scan-fixtures"

let db: Db
const priceIfMissing = vi.fn(async (cardId: string) => {
  await db.insert(priceSnapshots).values({ cardId, variant: "holofoil", date: "2026-12-14", marketUsd: 12 })
})
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/db", () => ({ getDb: () => db }))
vi.mock("@/lib/price-on-add", () => ({ priceIfMissing: (id: string) => priceIfMissing(id) }))

const { setTargetsAction, unwatchAction, watchAction } = await import("./actions")

beforeEach(async () => {
  db = await createTestDb()
  await seedCards(db)
}, 30_000)

test("watching with targets saves both, fetches a price and uses it as the starting price", async () => {
  expect(await watchAction({ cardId: "sv3pt5-151", variant: "holofoil", below: "10", above: "$15.50" })).toEqual({ ok: true })
  expect(await db.select().from(watchlist)).toMatchObject([{ cardId: "sv3pt5-151", addedUsd: 12 }])
  expect((await db.select().from(alertRules)).map((r) => [r.kind, r.thresholdUsd]).sort()).toEqual([
    ["above", 15.5],
    ["below", 10],
  ])
})

test("a badly typed price names its field and watches nothing", async () => {
  expect(await watchAction({ cardId: "sv3pt5-151", variant: "holofoil", below: "ten", above: "" })).toMatchObject({ ok: false, field: "belowCents" })
  expect(await db.select().from(watchlist)).toEqual([])
})

test("targets can be changed and cleared, and unwatching removes them", async () => {
  await watchAction({ cardId: "sv3pt5-151", variant: "holofoil", below: "", above: "" })
  expect(await setTargetsAction({ cardId: "sv3pt5-151", variant: "holofoil", below: "", above: "20" })).toEqual({ ok: true })
  expect(await db.select().from(alertRules)).toMatchObject([{ kind: "above", thresholdUsd: 20 }])
  expect(await setTargetsAction({ cardId: "sv3pt5-151", variant: "holofoil", below: "30", above: "20" })).toMatchObject({ ok: false, field: "belowCents" })
  expect(await unwatchAction("sv3pt5-151", "holofoil")).toEqual({ ok: true })
  expect(await db.select().from(alertRules)).toEqual([])
})
