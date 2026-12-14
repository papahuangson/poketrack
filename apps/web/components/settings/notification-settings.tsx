"use client"

import { useEffect, useState } from "react"
import { sendTestAction, subscribePushAction, unsubscribePushAction } from "@/app/settings/actions"

type Props = { emailTo: string | null; pushPublicKey: string | null; devices: number }

type PushState = "checking" | "unsupported" | "blocked" | "off" | "on" | "busy"

function urlBase64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = `${base64}${"=".repeat((4 - (base64.length % 4)) % 4)}`.replace(/-/g, "+").replace(/_/g, "/")
  const raw = atob(padded)
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

const supported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window

function NotificationSettings({ emailTo, pushPublicKey, devices }: Props) {
  const [push, setPush] = useState<PushState>("checking")
  const [message, setMessage] = useState<string | null>(null)
  const [testing, setTesting] = useState(false)

  useEffect(() => {
    if (!pushPublicKey) return
    if (!supported()) {
      setPush("unsupported")
      return
    }
    if (Notification.permission === "denied") {
      setPush("blocked")
      return
    }
    navigator.serviceWorker
      .getRegistration("/")
      .then((reg) => reg?.pushManager.getSubscription())
      .then((sub) => setPush(sub ? "on" : "off"))
      .catch(() => setPush("off"))
  }, [pushPublicKey])

  async function turnOn() {
    if (!pushPublicKey) return
    setPush("busy")
    setMessage(null)
    try {
      const permission = await Notification.requestPermission()
      if (permission !== "granted") {
        setPush(permission === "denied" ? "blocked" : "off")
        return
      }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" })
      await navigator.serviceWorker.ready
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToBytes(pushPublicKey) })
      const json = sub.toJSON()
      const result = await subscribePushAction({ endpoint: sub.endpoint, p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "", device: navigator.userAgent })
      if (!result.ok) throw new Error("save failed")
      setPush("on")
    } catch {
      setPush("off")
      setMessage("Could not turn on notifications here. Try again.")
    }
  }

  async function turnOff() {
    setPush("busy")
    try {
      const reg = await navigator.serviceWorker.getRegistration("/")
      const sub = await reg?.pushManager.getSubscription()
      if (sub) {
        await unsubscribePushAction(sub.endpoint)
        await sub.unsubscribe()
      }
      setPush("off")
    } catch {
      setPush("on")
      setMessage("Could not turn off notifications here. Try again.")
    }
  }

  async function test() {
    setTesting(true)
    setMessage(null)
    try {
      const result = await sendTestAction()
      setMessage(`Test finished. Email: ${result.email}. Push: ${result.push}.`)
    } catch {
      setMessage("The test could not be sent. Try again.")
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="space-y-3 rounded-md border border-line bg-surface p-4">
      <p className="font-semibold">Morning digest</p>
      <p className="text-sm text-ink-soft">New alerts are sent once a morning, after the nightly price update, by email and to each device you turn on here.</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-ink-soft">Email</dt>
        <dd>{emailTo ? `On, to ${emailTo}` : "Off. Set RESEND_API_KEY and ALERT_EMAIL_TO on Vercel to turn it on."}</dd>
        <dt className="text-ink-soft">Push</dt>
        <dd className="space-y-2">
          {!pushPublicKey ? (
            <p>Off. Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY on Vercel to turn it on.</p>
          ) : (
            <>
              <p>
                {devices === 1 ? "1 device gets notifications." : `${devices} devices get notifications.`}{" "}
                {push === "on" && "This one does."}
                {push === "unsupported" && "This browser can't. On an iPhone, add Poketrack to your Home Screen first, then open it from there."}
                {push === "blocked" && "Notifications are blocked for this site in this browser's settings."}
              </p>
              {(push === "off" || push === "busy" || push === "on") && (
                <button
                  type="button"
                  disabled={push === "busy"}
                  onClick={push === "on" ? turnOff : turnOn}
                  className="min-h-10 rounded border border-ink px-4 font-semibold disabled:opacity-60"
                >
                  {push === "on" ? "Turn off on this device" : "Turn on for this device"}
                </button>
              )}
            </>
          )}
        </dd>
      </dl>
      {(emailTo || pushPublicKey) && (
        <button type="button" onClick={test} disabled={testing} className="min-h-10 rounded bg-ink px-4 font-semibold text-white disabled:opacity-60">
          Send a test
        </button>
      )}
      <p role="status" className="text-sm text-ink-soft">
        {message}
      </p>
    </div>
  )
}

export { NotificationSettings }
