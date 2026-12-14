import { alertEvents, pushSubscriptions, sql, type Db } from "@poketrack/db"
import { eq, inArray } from "drizzle-orm"
import { describeEvent, listAlertEvents, type AlertEvent } from "./alerts"

// Alerts go out once a morning as one digest: an email and a push to each subscribed device.
// Only alerts from the last 3 days are sent, so turning a channel on later doesn't replay old ones.
const SEND_WINDOW_DAYS = 3

type Subscription = { endpoint: string; p256dh: string; auth: string }
type Digest = { subject: string; text: string; html: string; push: { title: string; body: string; url: string } }
type EmailConfig = { apiKey: string; from: string; to: string }
type PushConfig = { publicKey: string; privateKey: string; subject: string }

type Senders = {
  email: (config: EmailConfig, digest: Digest) => Promise<void>
  push: (config: PushConfig, subscription: Subscription, payload: string) => Promise<{ gone: boolean }>
}

type NotifyResult = { alerts: number; email: "sent" | "off" | "failed" | "nothing to send"; push: { sent: number; failed: number; removed: number } | "off" | "nothing to send" }

function emailConfig(env: Record<string, string | undefined> = process.env): EmailConfig | null {
  const apiKey = env.RESEND_API_KEY?.trim()
  const to = env.ALERT_EMAIL_TO?.trim()
  if (!apiKey || !to) return null
  return { apiKey, to, from: env.ALERT_EMAIL_FROM?.trim() || "Poketrack <onboarding@resend.dev>" }
}

function pushConfig(env: Record<string, string | undefined> = process.env): PushConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim()
  const privateKey = env.VAPID_PRIVATE_KEY?.trim()
  if (!publicKey || !privateKey) return null
  return { publicKey, privateKey, subject: env.VAPID_SUBJECT?.trim() || "mailto:alerts@poketrack.invalid" }
}

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)

function buildDigest(events: AlertEvent[], appUrl: string | null): Digest {
  const described = events.map(describeEvent)
  const count = events.length
  const subject = count === 1 ? `Poketrack: ${described[0]!.title}` : `Poketrack: ${count} alerts`
  const lines = described.map((d) => `${d.label}: ${d.title}. ${d.detail}`)
  const link = appUrl ? `\n\nOpen Poketrack: ${appUrl}` : ""
  const text = `${lines.join("\n")}${link}`
  const html = `<div style="font-family:system-ui,sans-serif;color:#14213d">${described
    .map(
      (d) =>
        `<p style="margin:0 0 14px"><span style="font-size:12px;font-weight:600;text-transform:uppercase;color:#56627a">${escapeHtml(d.label)}</span><br><strong>${escapeHtml(d.title)}</strong><br><span style="color:#56627a">${escapeHtml(d.detail)}</span></p>`,
    )
    .join("")}${appUrl ? `<p><a href="${escapeHtml(appUrl)}" style="color:#14213d;font-weight:600">Open Poketrack</a></p>` : ""}</div>`
  const pushBody = count === 1 ? described[0]!.detail : `${described[0]!.title}, and ${count - 1} more`
  return { subject, text, html, push: { title: count === 1 ? described[0]!.title : `${count} Poketrack alerts`, body: pushBody, url: "/" } }
}

async function pendingEvents(db: Db): Promise<AlertEvent[]> {
  const all = await listAlertEvents(db, { limit: 50 })
  const unsent = await db.execute(sql`
    select id from alert_events where notified_at is null and created_at > now() - make_interval(days => ${SEND_WINDOW_DAYS})`)
  const ids = new Set(((unsent as unknown as { rows: { id: number }[] }).rows).map((r) => r.id))
  return all.filter((e) => ids.has(e.id)).reverse()
}

type SendResult = { email: "sent" | "off" | "failed"; push: { sent: number; failed: number; removed: number } | "off" }

async function sendDigest(db: Db, digest: Digest, senders: Senders, env: Record<string, string | undefined>): Promise<SendResult> {
  const mail = emailConfig(env)
  let email: SendResult["email"] = "off"
  if (mail) {
    try {
      await senders.email(mail, digest)
      email = "sent"
    } catch (error) {
      console.error("Alert email failed", error)
      email = "failed"
    }
  }

  const keys = pushConfig(env)
  let push: SendResult["push"] = "off"
  if (keys) {
    const subs = await db.select().from(pushSubscriptions)
    const payload = JSON.stringify(digest.push)
    const gone: number[] = []
    let sent = 0
    let failed = 0
    for (const sub of subs) {
      try {
        if ((await senders.push(keys, sub, payload)).gone) gone.push(sub.id)
        else sent++
      } catch (error) {
        console.error("Alert push failed", error)
        failed++
      }
    }
    if (gone.length > 0) await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, gone))
    push = { sent, failed, removed: gone.length }
  }
  return { email, push }
}

// Sends what's new since the last digest. Alerts are marked sent when any channel took them, so a channel
// that is down today doesn't hold them back from the one that worked.
async function notifyAlerts(db: Db, senders: Senders, env: Record<string, string | undefined> = process.env): Promise<NotifyResult> {
  const events = await pendingEvents(db)
  if (events.length === 0) return { alerts: 0, email: "nothing to send", push: "nothing to send" }
  const result = await sendDigest(db, buildDigest(events, env.APP_URL?.trim() || null), senders, env)
  const delivered = result.email === "sent" || (typeof result.push === "object" && result.push.sent > 0)
  if (delivered) {
    await db.update(alertEvents).set({ notifiedAt: new Date() }).where(inArray(alertEvents.id, events.map((e) => e.id)))
  }
  return { alerts: events.length, ...result }
}

async function sendTest(db: Db, senders: Senders, env: Record<string, string | undefined> = process.env): Promise<SendResult> {
  const digest: Digest = {
    subject: "Poketrack: test alert",
    text: "This is a test. Real alerts arrive each morning after the nightly price update.",
    html: "<p>This is a test. Real alerts arrive each morning after the nightly price update.</p>",
    push: { title: "Poketrack test", body: "Alerts will arrive here each morning.", url: "/settings#alerts" },
  }
  return sendDigest(db, digest, senders, env)
}

async function saveSubscription(db: Db, sub: Subscription & { device?: string | null }): Promise<void> {
  const valid = (text: unknown, max: number) => typeof text === "string" && text.length > 0 && text.length <= max
  if (!valid(sub.endpoint, 2000) || !sub.endpoint.startsWith("https://") || !valid(sub.p256dh, 200) || !valid(sub.auth, 100)) {
    throw new Error("That isn't a push subscription.")
  }
  await db
    .insert(pushSubscriptions)
    .values({ endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth, device: sub.device?.slice(0, 200) ?? null })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { p256dh: sub.p256dh, auth: sub.auth } })
}

async function removeSubscription(db: Db, endpoint: string): Promise<void> {
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint))
}

async function deviceCount(db: Db): Promise<number> {
  return (await db.select({ id: pushSubscriptions.id }).from(pushSubscriptions)).length
}

export { buildDigest, deviceCount, emailConfig, notifyAlerts, pushConfig, removeSubscription, saveSubscription, sendTest }
export type { Digest, EmailConfig, NotifyResult, PushConfig, Senders, SendResult, Subscription }
