"use server"

import { revalidatePath } from "next/cache"
import { getDb } from "@/lib/db"
import { ValidationError } from "@/lib/errors"
import { parseUsd } from "@/lib/money"
import { priceIfMissing } from "@/lib/price-on-add"
import { fillAddedPrice, setTargets, unwatchCard, watchCard } from "@/lib/watchlist"

type ActionResult = { ok: true } | { ok: false; field: string; message: string }
type TargetsInput = { cardId: string; variant: string; below: string; above: string }

async function run(work: () => Promise<void>): Promise<ActionResult> {
  try {
    await work()
  } catch (error) {
    if (error instanceof ValidationError) return { ok: false, field: error.field, message: error.message }
    throw error
  }
  revalidatePath("/watchlist")
  revalidatePath("/")
  revalidatePath("/cards/[id]", "page")
  return { ok: true }
}

function targetCents(text: string, field: "belowCents" | "aboveCents"): number | null {
  try {
    return parseUsd(text)
  } catch (error) {
    if (error instanceof ValidationError) throw new ValidationError(field, error.message)
    throw error
  }
}

async function watchAction(input: TargetsInput): Promise<ActionResult> {
  return run(async () => {
    const db = getDb()
    const targets = { belowCents: targetCents(input.below, "belowCents"), aboveCents: targetCents(input.above, "aboveCents") }
    await watchCard(db, input.cardId, input.variant)
    await setTargets(db, input.cardId, input.variant, targets)
    await priceIfMissing(input.cardId)
    await fillAddedPrice(db, input.cardId)
  })
}

async function unwatchAction(cardId: string, variant: string): Promise<ActionResult> {
  return run(() => unwatchCard(getDb(), cardId, variant))
}

async function setTargetsAction(input: TargetsInput): Promise<ActionResult> {
  return run(() =>
    setTargets(getDb(), input.cardId, input.variant, {
      belowCents: targetCents(input.below, "belowCents"),
      aboveCents: targetCents(input.above, "aboveCents"),
    }),
  )
}

export { setTargetsAction, unwatchAction, watchAction }
export type { ActionResult, TargetsInput }
