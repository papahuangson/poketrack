"use client"

import { useState, type FormEvent } from "react"
import { setTargetsAction } from "@/app/watchlist/actions"

type Props = { cardId: string; variant: string; belowCents: number | null; aboveCents: number | null; compact?: boolean }

const asText = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(2))

function PriceField({ id, label, value, onChange, invalid }: { id: string; label: string; value: string; onChange: (v: string) => void; invalid: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-sm text-ink-soft">
        {label}
      </label>
      <div className="flex h-11 items-center rounded-md border border-[#8491a6] bg-surface px-2 focus-within:outline-2 focus-within:outline-ink" data-invalid={invalid || undefined}>
        <span aria-hidden="true" className="text-ink-soft">
          $
        </span>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={value}
          aria-invalid={invalid || undefined}
          onChange={(e) => onChange(e.target.value)}
          className="tabular w-full min-w-0 bg-transparent px-1 outline-none"
        />
      </div>
    </div>
  )
}

// "Tell me when" for one card and variant: an under price, an over price, or both. Leave one empty to turn it off.
function TargetsForm({ cardId, variant, belowCents, aboveCents, compact }: Props) {
  const [below, setBelow] = useState(asText(belowCents))
  const [above, setAbove] = useState(asText(aboveCents))
  const [state, setState] = useState<{ kind: "idle" | "saving" | "saved" } | { kind: "failed"; field: string; message: string }>({ kind: "idle" })
  const idBase = `${cardId}-${variant}`.replace(/[^a-zA-Z0-9-]/g, "-")

  async function submit(event: FormEvent) {
    event.preventDefault()
    setState({ kind: "saving" })
    try {
      const result = await setTargetsAction({ cardId, variant, below, above })
      setState(result.ok ? { kind: "saved" } : { kind: "failed", field: result.field, message: result.message })
    } catch {
      setState({ kind: "failed", field: "form", message: "Could not save. Try again." })
    }
  }

  const failedField = state.kind === "failed" ? state.field : null
  return (
    <form onSubmit={submit} className="space-y-2" aria-label="Tell me when">
      <div className={`grid items-end gap-2 ${compact ? "grid-cols-[1fr_1fr_auto]" : "grid-cols-2 sm:grid-cols-[1fr_1fr_auto]"}`}>
        <PriceField id={`${idBase}-below`} label="Under" value={below} onChange={setBelow} invalid={failedField === "belowCents"} />
        <PriceField id={`${idBase}-above`} label="Over" value={above} onChange={setAbove} invalid={failedField === "aboveCents"} />
        <button
          type="submit"
          disabled={state.kind === "saving"}
          className={`h-11 rounded-md bg-ink px-4 font-semibold text-white disabled:opacity-60 ${compact ? "" : "col-span-2 sm:col-span-1"}`}
        >
          Save
        </button>
      </div>
      <p role="status" className={`text-sm ${state.kind === "failed" ? "font-semibold text-down" : "text-ink-soft"}`}>
        {state.kind === "failed" ? state.message : state.kind === "saved" ? "Saved. Checked after each nightly price update." : ""}
      </p>
    </form>
  )
}

export { TargetsForm }
