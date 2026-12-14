import { TargetsForm } from "@/components/watchlist/targets-form"
import { UnwatchButton } from "@/components/watchlist/unwatch-button"
import { WatchCard } from "@/components/watchlist/watch-card"
import { getDb } from "@/lib/db"
import { formatUsd } from "@/lib/money"
import { variantLabel } from "@/lib/variants"
import { listWatchlist, type WatchRow } from "@/lib/watchlist"

export const dynamic = "force-dynamic"

function SinceAdded({ row }: { row: WatchRow }) {
  if (row.nowCents === null) return <span className="text-ink-soft">No price yet</span>
  if (row.addedCents === null || row.addedCents === 0 || row.nowCents === row.addedCents) {
    return <span className="text-ink-soft">No change since you started watching</span>
  }
  const change = row.nowCents - row.addedCents
  const percent = Math.abs((change / row.addedCents) * 100).toFixed(1)
  return (
    <span className={`font-semibold ${change > 0 ? "text-up" : "text-down"}`}>
      {change > 0 ? "▲" : "▼"} {percent}% since you started watching
    </span>
  )
}

export default async function WatchlistPage() {
  const rows = await listWatchlist(getDb())
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-3xl font-semibold">Watchlist</h1>
        <p className="text-ink-soft">
          Cards you want, priced every night. Set an under or over price and Today tells you the morning it crosses.
        </p>
      </div>
      <WatchCard />
      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed border-line px-4 py-10 text-center text-ink-soft">
          Nothing watched yet. Search above to watch a card.
        </p>
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => (
            <li key={`${row.cardId}|${row.variant}`} className="grid gap-4 rounded-lg border border-line bg-surface p-4 md:grid-cols-[minmax(0,1fr)_22rem]">
              <div className="flex min-w-0 gap-3">
                {row.imageSmall ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={row.imageSmall} alt="" width={56} height={78} loading="lazy" className="aspect-[63/88] w-14 shrink-0 rounded-[3px] bg-paper object-cover" />
                ) : (
                  <span className="aspect-[63/88] w-14 shrink-0 rounded-[3px] bg-paper" />
                )}
                <div className="min-w-0 space-y-0.5">
                  <a href={`/cards/${encodeURIComponent(row.cardId)}?variant=${encodeURIComponent(row.variant)}`} className="block truncate font-semibold">
                    {row.name} {row.number}/{row.printedTotal}
                  </a>
                  <p className="truncate text-sm text-ink-soft">
                    {row.setName} · {variantLabel(row.variant)}
                    {row.owned > 0 ? ` · you own ${row.owned}` : ""}
                  </p>
                  <p className="tabular font-display text-2xl font-semibold">{formatUsd(row.nowCents)}</p>
                  <p className="tabular text-sm">
                    <SinceAdded row={row} />
                  </p>
                  <UnwatchButton cardId={row.cardId} variant={row.variant} name={row.name} />
                </div>
              </div>
              <TargetsForm cardId={row.cardId} variant={row.variant} belowCents={row.belowCents} aboveCents={row.aboveCents} compact />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
