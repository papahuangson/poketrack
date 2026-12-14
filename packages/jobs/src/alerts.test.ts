import { alertEvents, alertRules, appSettings, cards, collectionItems, priceSnapshots, sets, type Db } from "@poketrack/db"
import { createTestDb } from "@poketrack/db/testing"
import { beforeEach, expect, test } from "vitest"
import { ALERT_SETTINGS_KEY, checkAlerts, readAlertSettings } from "./alerts"

let db: Db

beforeEach(async () => {
  db = await createTestDb()
  await db.insert(sets).values([
    { id: "s", name: "Set", series: "S", printedTotal: 10, releaseDate: "2023-01-01" },
    { id: "n", name: "New", series: "S", printedTotal: 10, releaseDate: "2026-12-01" },
  ])
  await db.insert(cards).values(
    ["s-1", "s-2"].map((id) => ({ id, name: id, nameSearch: id, setId: "s", number: id.slice(2), printedTotal: 10 })),
  )
}, 30_000)

const price = (cardId: string, date: string, marketUsd: number, variant = "normal") =>
  db.insert(priceSnapshots).values({ cardId, variant, date, marketUsd })
const events = () => db.select().from(alertEvents).orderBy(alertEvents.kind, alertEvents.runDate)

test("a below target fires on the night the price crosses under it, then not again while it stays under", async () => {
  await db.insert(alertRules).values({ cardId: "s-1", variant: "normal", kind: "below", thresholdUsd: 100 })
  await price("s-1", "2026-12-01", 104)
  await price("s-1", "2026-12-02", 96.4)
  await price("s-1", "2026-12-03", 95)
  expect(await checkAlerts(db, "2026-12-02")).toBe(1)
  expect(await checkAlerts(db, "2026-12-03")).toBe(0)
  expect(await events()).toMatchObject([
    { kind: "below", runDate: "2026-12-02", cardId: "s-1", priceUsd: 96.4, previousUsd: 104, thresholdUsd: 100 },
  ])
})

test("a target re-arms after the price crosses back", async () => {
  await db.insert(alertRules).values({ cardId: "s-1", variant: "normal", kind: "above", thresholdUsd: 300 })
  await price("s-1", "2026-12-01", 290)
  await price("s-1", "2026-12-02", 305)
  await price("s-1", "2026-12-03", 280)
  await price("s-1", "2026-12-04", 310)
  for (const day of ["2026-12-02", "2026-12-03", "2026-12-04"]) await checkAlerts(db, day)
  expect((await events()).map((e) => e.runDate)).toEqual(["2026-12-02", "2026-12-04"])
})

test("a card's first price counts as a crossing, and a target on another variant doesn't fire", async () => {
  await db.insert(alertRules).values([
    { cardId: "s-1", variant: "normal", kind: "below", thresholdUsd: 10 },
    { cardId: "s-1", variant: "holofoil", kind: "below", thresholdUsd: 10 },
  ])
  await price("s-1", "2026-12-02", 8)
  await checkAlerts(db, "2026-12-02")
  expect(await events()).toMatchObject([{ kind: "below", variant: "normal", previousUsd: null }])
})

test("no event without a price tonight", async () => {
  await db.insert(alertRules).values({ cardId: "s-1", variant: "normal", kind: "below", thresholdUsd: 100 })
  await price("s-1", "2026-12-01", 50)
  expect(await checkAlerts(db, "2026-12-02")).toBe(0)
})

test("the built-in rule catches owned cards above the minimum that moved by the percentage, either way", async () => {
  await db.insert(collectionItems).values([
    { cardId: "s-1", variant: "normal" },
    { cardId: "s-2", variant: "normal" },
  ])
  await price("s-1", "2026-12-01", 100)
  await price("s-1", "2026-12-02", 94)
  await price("s-2", "2026-12-01", 10)
  await price("s-2", "2026-12-02", 15)
  await checkAlerts(db, "2026-12-02")
  // s-2 moved 50% but is worth $15, under the $20 default.
  expect(await events()).toMatchObject([{ kind: "move", cardId: "s-1", priceUsd: 94, previousUsd: 100 }])
})

test("the built-in rule reads its numbers from settings, and ignores cards you only watch", async () => {
  await db.insert(appSettings).values({ key: ALERT_SETTINGS_KEY, value: { moveMinCents: 1000, movePercent: 40 } })
  await db.insert(collectionItems).values({ cardId: "s-2", variant: "normal" })
  await price("s-1", "2026-12-01", 100)
  await price("s-1", "2026-12-02", 200)
  await price("s-2", "2026-12-01", 10)
  await price("s-2", "2026-12-02", 15)
  await checkAlerts(db, "2026-12-02")
  expect(await events()).toMatchObject([{ kind: "move", cardId: "s-2" }])
})

test("settings fall back to $20 and 5% when missing or broken", async () => {
  expect(await readAlertSettings(db)).toEqual({ moveMinCents: 2000, movePercent: 5 })
  await db.insert(appSettings).values({ key: ALERT_SETTINGS_KEY, value: { moveMinCents: -4, movePercent: "x" } })
  expect(await readAlertSettings(db)).toEqual({ moveMinCents: 2000, movePercent: 5 })
})

test("running the same night twice adds nothing the second time", async () => {
  await db.insert(alertRules).values({ cardId: "s-1", variant: "normal", kind: "below", thresholdUsd: 100 })
  await price("s-1", "2026-12-02", 50)
  expect(await checkAlerts(db, "2026-12-02", { newSetIds: ["n"] })).toBe(2)
  expect(await checkAlerts(db, "2026-12-02", { newSetIds: ["n"] })).toBe(0)
  expect(await events()).toMatchObject([{ kind: "below" }, { kind: "new_set", setId: "n" }])
})
