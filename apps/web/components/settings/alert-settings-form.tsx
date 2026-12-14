"use client"

import { useState, type FormEvent } from "react"
import { saveAlertSettingsAction } from "@/app/settings/actions"

type Props = { moveMinCents: number; movePercent: number }

function AlertSettingsForm({ moveMinCents, movePercent }: Props) {
  const [minPrice, setMinPrice] = useState((moveMinCents / 100).toFixed(2))
  const [percent, setPercent] = useState(String(movePercent))
  const [state, setState] = useState<{ kind: "idle" | "saving" | "saved" } | { kind: "failed"; field: string; message: string }>({ kind: "idle" })

  async function submit(event: FormEvent) {
    event.preventDefault()
    setState({ kind: "saving" })
    try {
      const result = await saveAlertSettingsAction({ minPrice, percent })
      setState(result.ok ? { kind: "saved" } : { kind: "failed", field: result.field, message: result.message })
    } catch {
      setState({ kind: "failed", field: "form", message: "Could not save. Try again." })
    }
  }

  const failed = state.kind === "failed" ? state.field : null
  return (
    <form onSubmit={submit} className="space-y-3 rounded-md border border-line bg-surface p-4">
      <p className="font-semibold">Big-move alert</p>
      <p className="text-sm text-ink-soft">Tell me when a card I own moves this much overnight, if it's worth at least this.</p>
      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <div className="flex flex-col gap-1">
          <label htmlFor="move-min" className="text-sm text-ink-soft">
            Worth at least ($)
          </label>
          <input id="move-min" inputMode="decimal" value={minPrice} aria-invalid={failed === "moveMinCents" || undefined} onChange={(e) => setMinPrice(e.target.value)} className="tabular h-11 rounded-md border border-[#8491a6] px-3" />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="move-percent" className="text-sm text-ink-soft">
            Moves at least (%)
          </label>
          <input id="move-percent" inputMode="decimal" value={percent} aria-invalid={failed === "movePercent" || undefined} onChange={(e) => setPercent(e.target.value)} className="tabular h-11 rounded-md border border-[#8491a6] px-3" />
        </div>
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={state.kind === "saving"} className="h-11 rounded-md bg-ink px-4 font-semibold text-white disabled:opacity-60">
          Save
        </button>
        <p role="status" className={`text-sm ${state.kind === "failed" ? "font-semibold text-down" : "text-ink-soft"}`}>
          {state.kind === "failed" ? state.message : state.kind === "saved" ? "Saved. Used from the next nightly run." : ""}
        </p>
      </div>
    </form>
  )
}

export { AlertSettingsForm }
