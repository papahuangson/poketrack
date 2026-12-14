"use client"

import { Button } from "@ui-sdk/react/button"
import { useState, type FormEvent } from "react"
import { watchAction } from "@/app/watchlist/actions"
import { CardSearch } from "@/components/collection/card-search"
import { variantOptions } from "@/components/collection/lot-fields"
import { Modal } from "@/components/ui/modal"
import { LabeledSelect } from "@/components/ui/select"
import type { CardHit } from "@/lib/collection"

type Failure = { field: string; message: string }

function WatchForm({ card, onClose }: { card: CardHit; onClose: () => void }) {
  const [variant, setVariant] = useState(card.variants[0] ?? "normal")
  const [below, setBelow] = useState("")
  const [above, setAbove] = useState("")
  const [failure, setFailure] = useState<Failure | null>(null)
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    try {
      const result = await watchAction({ cardId: card.id, variant, below, above })
      if (result.ok) onClose()
      else setFailure(result)
    } catch {
      setFailure({ field: "form", message: "Could not watch the card. Try again." })
    } finally {
      setSaving(false)
    }
  }

  const field = (id: string, label: string, value: string, set: (v: string) => void, name: string) => (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm text-ink-soft">
        {label}
      </label>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        placeholder="Optional"
        value={value}
        aria-invalid={failure?.field === name || undefined}
        onChange={(e) => set(e.target.value)}
        className="tabular h-11 rounded-md border border-[#8491a6] px-3"
      />
    </div>
  )

  return (
    <form onSubmit={submit} className="space-y-4">
      <LabeledSelect label="Variant" value={variant} options={variantOptions(card.variants, variant)} onValueChange={setVariant} />
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Tell me when the price goes</legend>
        <div className="grid grid-cols-2 gap-3">
          {field("watch-below", "Under ($)", below, setBelow, "belowCents")}
          {field("watch-above", "Over ($)", above, setAbove, "aboveCents")}
        </div>
      </fieldset>
      {failure && (
        <p role="alert" className="text-sm font-semibold text-down">
          {failure.message}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" data-variant="solid" disabled={saving}>
          Watch
        </Button>
      </div>
    </form>
  )
}

function WatchCard() {
  const [picked, setPicked] = useState<CardHit | null>(null)
  return (
    <div>
      <CardSearch label="Watch a card" placeholder="Search any card to watch…" onPick={setPicked} />
      <Modal
        open={picked !== null}
        onClose={() => setPicked(null)}
        title={picked?.name ?? ""}
        description={picked ? `${picked.setName}, ${picked.number}/${picked.printedTotal}` : undefined}
      >
        {picked && <WatchForm key={picked.id} card={picked} onClose={() => setPicked(null)} />}
      </Modal>
    </div>
  )
}

export { WatchCard }
