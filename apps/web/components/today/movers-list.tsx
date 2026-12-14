import { formatUsd } from "@/lib/money"
import type { Mover } from "@/lib/today"
import { variantLabel } from "@/lib/variants"

function MoversList({ movers }: { movers: Mover[] }) {
  return (
    <section aria-labelledby="movers-heading" className="space-y-3 rounded-lg border border-line bg-surface p-6">
      <h2 id="movers-heading" className="font-display text-2xl font-semibold">
        Movers this week
      </h2>
      {movers.length === 0 ? (
        <p className="text-sm text-ink-soft">Nothing you own has a week of prices to compare yet.</p>
      ) : (
        <ul className="divide-y divide-paper">
          {movers.map((m) => (
            <li key={`${m.cardId}|${m.variant}`} className="flex items-center gap-3 py-2">
              {m.imageSmall ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.imageSmall} alt="" width={34} height={47} loading="lazy" className="aspect-[63/88] w-[34px] rounded-[3px] bg-paper object-cover" />
              ) : (
                <span className="aspect-[63/88] w-[34px] rounded-[3px] bg-paper" />
              )}
              <div className="min-w-0 flex-1">
                <a href={`/cards/${encodeURIComponent(m.cardId)}?variant=${encodeURIComponent(m.variant)}`} className="block truncate font-semibold no-underline hover:underline">
                  {m.name} {m.number}/{m.printedTotal}
                </a>
                <p className="truncate text-xs text-ink-soft">
                  {m.setName} · {variantLabel(m.variant)}
                  {m.copies > 1 ? ` · ×${m.copies}` : ""}
                </p>
              </div>
              <div className="tabular text-right">
                <p className="font-semibold">{formatUsd(m.nowCents)}</p>
                <p className={`text-xs font-semibold ${m.changeCents > 0 ? "text-up" : "text-down"}`}>
                  {m.changeCents > 0 ? "▲" : "▼"} {formatUsd(Math.abs(m.changeCents))}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export { MoversList }
