import { alertEvents, pushSubscriptions, sql, type Db } from "@poketrack/db"
import { createTestDb } from "@poketrack/db/testing"
import { beforeEach, expect, test, vi } from "vitest"
import { buildDigest, notifyAlerts, saveSubscription, sendTest, type Senders } from "./notify"
import { seedCards } from "./scan-fixtures"

let db: Db
let senders: Senders & { email: ReturnType<typeof vi.fn>; push: ReturnType<typeof vi.fn> }
const both = { RESEND_API_KEY: "re_x", ALERT_EMAIL_TO: "me@example.com", VAPID_PUBLIC_KEY: "pub", VAPID_PRIVATE_KEY: "priv", APP_URL: "https://poketrack.example" }

beforeEach(async () => {
  db = await createTestDb()
  await seedCards(db)
  senders = { email: vi.fn(async () => {}), push: vi.fn(async () => ({ gone: false })) }
}, 30_000)

const sub = (n: number) => ({ endpoint: `https://push.example/${n}`, p256dh: `key${n}`, auth: `auth${n}` })
const alert = (over: Partial<typeof alertEvents.$inferInsert> = {}) =>
  db.insert(alertEvents).values({ kind: "below", runDate: "2026-12-14", cardId: "sv3pt5-151", variant: "holofoil", priceUsd: 40, thresholdUsd: 45, ...over })

test("new alerts go out once by email and to every device, then are marked sent", async () => {
  await alert()
  await alert({ kind: "move", cardId: "sv3pt5-199", priceUsd: 260, previousUsd: 240, thresholdUsd: null })
  await saveSubscription(db, sub(1))
  await saveSubscription(db, sub(2))
  expect(await notifyAlerts(db, senders, both)).toEqual({ alerts: 2, email: "sent", push: { sent: 2, failed: 0, removed: 0 } })
  const [mail, digest] = senders.email.mock.calls[0]!
  expect(mail).toEqual({ apiKey: "re_x", to: "me@example.com", from: "Poketrack <onboarding@resend.dev>" })
  expect(digest.subject).toBe("Poketrack: 2 alerts")
  expect(digest.text).toContain("Under your target: Mew ex 151/165 (Holo) is $40.00.")
  expect(digest.text).toContain("Open Poketrack: https://poketrack.example")
  expect(JSON.parse(senders.push.mock.calls[0]![2])).toEqual({ title: "2 Poketrack alerts", body: "Mew ex 151/165 (Holo) is $40.00, and 1 more", url: "/" })
  expect(await notifyAlerts(db, senders, both)).toMatchObject({ alerts: 0 })
  expect(senders.email).toHaveBeenCalledTimes(1)
})

test("devices the push service says are gone are removed", async () => {
  await alert()
  await saveSubscription(db, sub(1))
  await saveSubscription(db, sub(2))
  senders.push.mockImplementation(async (_c: unknown, s: { endpoint: string }) => ({ gone: s.endpoint.endsWith("/2") }))
  expect((await notifyAlerts(db, senders, both)).push).toEqual({ sent: 1, failed: 0, removed: 1 })
  expect((await db.select().from(pushSubscriptions)).map((s) => s.endpoint)).toEqual(["https://push.example/1"])
})

test("when every channel fails, alerts stay unsent for tomorrow", async () => {
  await alert()
  await saveSubscription(db, sub(1))
  senders.email.mockRejectedValue(new Error("down"))
  senders.push.mockRejectedValue(new Error("down"))
  vi.spyOn(console, "error").mockImplementation(() => {})
  expect(await notifyAlerts(db, senders, both)).toEqual({ alerts: 1, email: "failed", push: { sent: 0, failed: 1, removed: 0 } })
  expect((await db.select().from(alertEvents))[0]!.notifiedAt).toBeNull()
})

test("with nothing set up nothing is sent or marked, and alerts older than 3 days are never sent", async () => {
  await alert()
  expect(await notifyAlerts(db, senders, {})).toEqual({ alerts: 1, email: "off", push: "off" })
  expect((await db.select().from(alertEvents))[0]!.notifiedAt).toBeNull()
  await db.execute(sql`update alert_events set created_at = now() - interval '4 days'`)
  expect(await notifyAlerts(db, senders, both)).toMatchObject({ alerts: 0 })
  expect(senders.email).not.toHaveBeenCalled()
})

test("a single alert uses its own title", () => {
  const digest = buildDigest(
    [{ id: 1, kind: "above", runDate: "2026-12-14", cardId: "a", variant: "normal", name: "Pikachu", number: "58", printedTotal: 102, setName: "Base", priceCents: 1200, previousCents: 900, thresholdCents: 1000, seen: false, owned: 0, watched: true, matchingOwned: 0 }],
    null,
  )
  expect(digest.subject).toBe("Poketrack: Pikachu 58/102 is $12.00")
  expect(digest.push.title).toBe("Pikachu 58/102 is $12.00")
  expect(digest.html).not.toContain("Open Poketrack")
})

test("a test goes to every channel without touching alerts", async () => {
  await alert()
  await saveSubscription(db, sub(1))
  expect(await sendTest(db, senders, both)).toEqual({ email: "sent", push: { sent: 1, failed: 0, removed: 0 } })
  expect((await db.select().from(alertEvents))[0]!.notifiedAt).toBeNull()
})

test("subscriptions must be https push endpoints with keys, and saving one twice updates it", async () => {
  await expect(saveSubscription(db, { ...sub(1), endpoint: "http://x" })).rejects.toThrow()
  await expect(saveSubscription(db, { ...sub(1), auth: "" })).rejects.toThrow()
  await saveSubscription(db, sub(1))
  await saveSubscription(db, { ...sub(1), auth: "new" })
  expect(await db.select().from(pushSubscriptions)).toMatchObject([{ auth: "new" }])
})
