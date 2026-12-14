import { sendNotification, WebPushError } from "web-push"
import type { Senders } from "./notify"

// The real delivery: Resend's HTTP API for email, and the Web Push protocol for devices.
const senders: Senders = {
  async email(config, digest) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: config.from, to: [config.to], subject: digest.subject, text: digest.text, html: digest.html }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) throw new Error(`Resend responded ${response.status}: ${(await response.text()).slice(0, 200)}`)
  },
  async push(config, subscription, payload) {
    try {
      await sendNotification({ endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } }, payload, {
        vapidDetails: { subject: config.subject, publicKey: config.publicKey, privateKey: config.privateKey },
        TTL: 12 * 60 * 60,
        timeout: 10_000,
      })
      return { gone: false }
    } catch (error) {
      if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) return { gone: true }
      throw error
    }
  },
}

export { senders }
