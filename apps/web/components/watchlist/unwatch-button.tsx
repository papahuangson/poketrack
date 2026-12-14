"use client"

import { useState } from "react"
import { unwatchAction } from "@/app/watchlist/actions"

function UnwatchButton({ cardId, variant, name }: { cardId: string; variant: string; name: string }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={busy}
        aria-label={`Stop watching ${name}`}
        onClick={async () => {
          setBusy(true)
          setFailed(false)
          try {
            const result = await unwatchAction(cardId, variant)
            if (!result.ok) setFailed(true)
          } catch {
            setFailed(true)
          } finally {
            setBusy(false)
          }
        }}
        className="min-h-10 rounded border border-line px-3 text-sm hover:border-ink disabled:opacity-60"
      >
        Stop watching
      </button>
      {failed && (
        <span role="alert" className="text-sm font-semibold text-down">
          Try again
        </span>
      )}
    </span>
  )
}

export { UnwatchButton }
