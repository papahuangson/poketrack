import { alertEvents, appSettings, cards, collectionItems, sets, watchlist, type Db } from "@poketrack/db"
import { createTestDb } from "@poketrack/db/testing"
import { beforeEach, expect, test } from "vitest"
import { describeEvent, listAlertEvents, markAlertsSeen, readAlertSettings, saveAlertSettings, type AlertEvent } from "./alerts"
import { seedCards } from "./scan-fixtures"

let db: Db

beforeEach(async () => {
  db = await createTestDb()
  await seedCards(db)
}, 30_000)

const base: AlertEvent = {
  id: 1, kind: "below", runDate: "2026-12-14", cardId: "a", variant: "holofoil", name: "Mew ex", number: "232",
  printedTotal: 91, setName: "Paldean Fates", priceCents: 9640, previousCents: 10400, thresholdCents: 10000,
  seen: false, owned: 0, watched: true, matchingOwned: 0,
}

test("each kind of alert reads as a sentence", () => {
  expect(describeEvent(base)).toEqual({
    label: "Under your target",
    tone: "warn",
    title: "Mew ex 232/91 (Holo) is $96.40",
    detail: "You wanted it under $100.00. It's on your watchlist.",
  })
  expect(describeEvent({ ...base, kind: "above", thresholdCents: 9000, owned: 1, watched: false })).toMatchObject({
    tone: "up",
    detail: "You asked to hear when it passed $90.00. You own 1.",
  })
  expect(describeEvent({ ...base, kind: "move", variant: "normal", priceCents: 118400, previousCents: 113740, owned: 2 })).toEqual({
    label: "Big move",
    tone: "up",
    title: "Mew ex 232/91 up 4.1%",
    detail: "Now $1,184.00, was $1,137.40. You own 2.",
  })
  expect(describeEvent({ ...base, kind: "new_set", cardId: null, setName: "Ascended", matchingOwned: 7 })).toMatchObject({
    title: "New set: Ascended",
    detail: "7 of its cards are new printings of cards you own.",
  })
})

test("events list newest first with card details, and marking seen clears the unseen list", async () => {
  await db.insert(watchlist).values({ cardId: "sv3pt5-151", variant: "holofoil" })
  await db.insert(collectionItems).values({ cardId: "sv3pt5-199", variant: "holofoil", quantity: 2 })
  await db.insert(alertEvents).values([
    { kind: "below", runDate: "2026-12-13", cardId: "sv3pt5-151", variant: "holofoil", priceUsd: 40, thresholdUsd: 45 },
    { kind: "move", runDate: "2026-12-14", cardId: "sv3pt5-199", variant: "holofoil", priceUsd: 260, previousUsd: 240 },
  ])
  const found = await listAlertEvents(db, { unseenOnly: true })
  expect(found).toMatchObject([
    { kind: "move", name: "Charizard ex", setName: "151", priceCents: 26000, previousCents: 24000, owned: 2, watched: false },
    { kind: "below", name: "Mew ex", thresholdCents: 4500, watched: true },
  ])
  await markAlertsSeen(db)
  expect(await listAlertEvents(db, { unseenOnly: true })).toEqual([])
  expect(await listAlertEvents(db)).toHaveLength(2)
})

test("a new-set alert counts its reprints of cards you own", async () => {
  await db.insert(sets).values({ id: "new", name: "New Set", series: "S", printedTotal: 10, releaseDate: "2026-12-01" })
  const [owned] = await db.select({ key: cards.reprintKey }).from(cards).limit(1)
  const ownedId = (await db.select({ id: cards.id, key: cards.reprintKey }).from(cards)).find((c) => c.key === owned!.key)!.id
  await db.insert(collectionItems).values({ cardId: ownedId, variant: "normal" })
  await db.insert(cards).values([
    { id: "new-1", name: "x", nameSearch: "x", setId: "new", number: "1", printedTotal: 10, reprintKey: owned!.key },
    { id: "new-2", name: "y", nameSearch: "y", setId: "new", number: "2", printedTotal: 10, reprintKey: "other" },
  ])
  await db.insert(alertEvents).values({ kind: "new_set", runDate: "2026-12-14", setId: "new" })
  expect(await listAlertEvents(db)).toMatchObject([{ kind: "new_set", setName: "New Set", matchingOwned: 1 }])
})

test("alert settings save and read back, and bad values are refused", async () => {
  await saveAlertSettings(db, { moveMinCents: 5000, movePercent: 7.5 })
  expect(await readAlertSettings(db)).toEqual({ moveMinCents: 5000, movePercent: 7.5 })
  await saveAlertSettings(db, { moveMinCents: 1000, movePercent: 10 })
  expect(await db.select().from(appSettings)).toHaveLength(1)
  await expect(saveAlertSettings(db, { moveMinCents: 1000, movePercent: 0 })).rejects.toMatchObject({ field: "movePercent" })
  await expect(saveAlertSettings(db, { moveMinCents: -1, movePercent: 5 })).rejects.toMatchObject({ field: "moveMinCents" })
})
