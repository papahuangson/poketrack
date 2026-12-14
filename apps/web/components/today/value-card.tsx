import Link from "next/link"
import type { CostBasis, Range, ValuePoint } from "@/lib/today"
import { formatUsd } from "@/lib/money"
import { ValueChart } from "./value-chart"

type Props = {
  totalCents: number
  changeCents: number | null
  range: Range
  history: ValuePoint[]
  basis: CostBasis
  copies: number
  topTenShare: number | null
}

const RANGE_LABELS: Record<Range, string> = { "7d": "7D", "30d": "30D", "90d": "90D", "1y": "1Y" }
const RANGE_WORDS: Record<Range, string> = { "7d": "7 days", "30d": "30 days", "90d": "90 days", "1y": "a year" }

function Change({ cents, children }: { cents: number; children: string }) {
  return (
    <span className={`font-semibold ${cents >= 0 ? "text-up" : "text-down"}`}>
      {cents >= 0 ? "▲" : "▼"} {formatUsd(Math.abs(cents))} {children}
    </span>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "up" | "down" }) {
  return (
    <div>
      <p className="text-sm text-ink-soft">{label}</p>
      <p className={`tabular font-display text-2xl font-semibold ${tone === "up" ? "text-up" : tone === "down" ? "text-down" : ""}`}>{value}</p>
    </div>
  )
}

function ValueCard({ totalCents, changeCents, range, history, basis, copies, topTenShare }: Props) {
  const first = history[0]
  const rangeChange = first && history.length > 1 ? totalCents - first.cents : null
  const gainTone = basis.gainCents > 0 ? "up" : basis.gainCents < 0 ? "down" : undefined
  return (
    <section aria-labelledby="value-heading" className="space-y-4 rounded-lg border border-line bg-surface p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 id="value-heading" className="text-sm text-ink-soft">
            Collection value
          </h1>
          <p className="tabular font-display text-6xl leading-none font-semibold tracking-tight">{formatUsd(totalCents)}</p>
          <p className="tabular mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {changeCents !== null && changeCents !== 0 && <Change cents={changeCents}>since last update</Change>}
            {rangeChange !== null && rangeChange !== 0 && <Change cents={rangeChange}>{`in ${RANGE_WORDS[range]}`}</Change>}
          </p>
        </div>
        <nav aria-label="Chart range" className="flex overflow-hidden rounded-md border border-line">
          {(Object.keys(RANGE_LABELS) as Range[]).map((key) => (
            <Link
              key={key}
              href={`/?range=${key}`}
              scroll={false}
              aria-current={key === range ? "page" : undefined}
              className={`flex min-h-10 items-center px-3 text-sm no-underline ${key === range ? "bg-ink font-semibold text-white" : ""}`}
            >
              {RANGE_LABELS[key]}
            </Link>
          ))}
        </nav>
      </div>
      <ValueChart points={history} />
      <div className="grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-4">
        <Stat label="You paid" value={basis.copiesWithPaid > 0 ? formatUsd(basis.paidCents) : "—"} />
        <Stat
          label="Gain on paper"
          value={basis.copiesWithPaid > 0 ? `${basis.gainCents >= 0 ? "+" : "−"}${formatUsd(Math.abs(basis.gainCents))}` : "—"}
          tone={gainTone}
        />
        <Stat label="Cards" value={copies.toLocaleString("en-US")} />
        <Stat label="Top 10 cards" value={topTenShare === null ? "—" : `${Math.round(topTenShare * 100)}% of value`} />
      </div>
      {basis.copiesWithoutPaid > 0 && (
        <p className="text-sm text-ink-soft">
          Paid and gain cover the {basis.copiesWithPaid.toLocaleString("en-US")} cards with a paid price. Add one from the
          Collection list to include the other {basis.copiesWithoutPaid.toLocaleString("en-US")}.
        </p>
      )}
    </section>
  )
}

export { ValueCard }
