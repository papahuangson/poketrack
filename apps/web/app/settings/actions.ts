"use server"

import { revalidatePath } from "next/cache"
import { saveAlertSettings } from "@/lib/alerts"
import { getDb } from "@/lib/db"
import { ValidationError } from "@/lib/errors"
import { parseUsd } from "@/lib/money"
import { removeSubscription, saveSubscription, sendTest } from "@/lib/notify"
import { senders } from "@/lib/senders"

type ActionResult = { ok: true } | { ok: false; field: string; message: string }

async function saveAlertSettingsAction(input: { minPrice: string; percent: string }): Promise<ActionResult> {
  try {
    let moveMinCents: number | null
    try {
      moveMinCents = parseUsd(input.minPrice)
    } catch (error) {
      if (error instanceof ValidationError) throw new ValidationError("moveMinCents", error.message)
      throw error
    }
    const percentText = input.percent.trim().replace(/%$/, "")
    const movePercent = /^\d+(\.\d+)?$/.test(percentText) ? Number(percentText) : Number.NaN
    await saveAlertSettings(getDb(), { moveMinCents: moveMinCents ?? 0, movePercent })
  } catch (error) {
    if (error instanceof ValidationError) return { ok: false, field: error.field, message: error.message }
    throw error
  }
  revalidatePath("/settings")
  return { ok: true }
}

export { saveAlertSettingsAction }

type Sub = { endpoint: string; p256dh: string; auth: string; device?: string | null }

async function subscribePushAction(sub: Sub): Promise<{ ok: boolean }> {
  try {
    await saveSubscription(getDb(), sub)
  } catch {
    return { ok: false }
  }
  revalidatePath("/settings")
  return { ok: true }
}

async function unsubscribePushAction(endpoint: string): Promise<{ ok: boolean }> {
  await removeSubscription(getDb(), endpoint)
  revalidatePath("/settings")
  return { ok: true }
}

async function sendTestAction(): Promise<{ email: string; push: string }> {
  const result = await sendTest(getDb(), senders)
  const push = typeof result.push === "string" ? result.push : result.push.failed > 0 ? `${result.push.sent} sent, ${result.push.failed} failed` : `${result.push.sent} sent`
  return { email: result.email, push }
}

export { sendTestAction, subscribePushAction, unsubscribePushAction }
