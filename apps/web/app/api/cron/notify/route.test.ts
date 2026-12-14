import { type Db } from "@poketrack/db"
import { createTestDb } from "@poketrack/db/testing"
import { beforeEach, expect, test, vi } from "vitest"

let db: Db
vi.mock("@/lib/db", () => ({ getDb: () => db }))
vi.mock("@/lib/senders", () => ({ senders: { email: vi.fn(), push: vi.fn() } }))
const { GET } = await import("./route")

beforeEach(async () => {
  db = await createTestDb()
  vi.stubEnv("CRON_SECRET", "s3cret")
}, 30_000)

const call = (auth?: string) => GET(new Request("https://x/api/cron/notify", { headers: auth ? { authorization: auth } : {} }))

test("refuses calls without the cron secret", async () => {
  expect((await call()).status).toBe(401)
  expect((await call("Bearer wrong")).status).toBe(401)
})

test("with the secret it reports what it sent", async () => {
  const response = await call("Bearer s3cret")
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ alerts: 0, email: "nothing to send", push: "nothing to send" })
})
