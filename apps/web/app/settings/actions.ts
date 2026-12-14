"use server"

import { revalidatePath } from "next/cache"
import { saveAlertSettings } from "@/lib/alerts"
import { getDb } from "@/lib/db"
import { ValidationError } from "@/lib/errors"
import { parseUsd } from "@/lib/money"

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
