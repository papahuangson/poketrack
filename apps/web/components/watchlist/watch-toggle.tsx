"use client"

import { useState } from "react"
import { unwatchAction, watchAction } from "@/app/watchlist/actions"

function WatchToggle({ cardId, variant, watched }: { cardId: string; variant: string; watched: boolean }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  async function toggle() {
    setBusy(true)
    setFailed(false)
    try {
      const result = watched ? await unwatchAction(cardId, variant) : await watchAction({ cardId, variant, below: "", above: "" })
      if (!result.ok) setFailed(true)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <span className="inline-flex items-center gap-3">
      <button
        type="button"
        aria-pressed={watched}
        disabled={busy}
        onClick={toggle}
        className={`inline-flex min-h-11 items-center gap-2 rounded-md border px-4 font-semibold disabled:opacity-60 ${watched ? "border-ink bg-energy" : "border-ink bg-surface"}`}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill={watched ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M12 4l2.5 5.1 5.5.8-4 3.9.9 5.5L12 16.7 7.1 19.3 8 13.8 4 9.9l5.5-.8z" />
        </svg>
        {watched ? "On your watchlist" : "Watch"}
      </button>
      {failed && (
        <span role="alert" className="text-sm font-semibold text-down">
          Could not save. Try again.
        </span>
      )}
    </span>
  )
}

export { WatchToggle }
