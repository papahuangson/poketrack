import { formatUsd } from "@/lib/money"
import type { ValuePoint } from "@/lib/today"

const WIDTH = 760
const HEIGHT = 200
const PAD_TOP = 12
const PAD_BOTTOM = 12

const SHORT_DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
const shortDate = (date: string) => SHORT_DATE.format(new Date(`${date}T00:00:00Z`))

// The collection's nightly value as a line over a light fill. Points are spaced by date, so a missed night shows as a longer segment.
function ValueChart({ points }: { points: ValuePoint[] }) {
  if (points.length < 2) {
    return (
      <p className="flex h-[200px] items-center justify-center rounded-md border border-dashed border-line px-4 text-center text-sm text-ink-soft">
        {points.length === 0
          ? "Your value history starts with tonight's price update."
          : `Value history started ${shortDate(points[0]!.date)}. The line appears after the next price update.`}
      </p>
    )
  }
  const times = points.map((p) => Date.parse(p.date))
  const first = times[0]!
  const span = times.at(-1)! - first
  const low = Math.min(...points.map((p) => p.cents))
  const range = Math.max(...points.map((p) => p.cents)) - low
  const coords = points.map((p, i) => {
    const x = span > 0 ? ((times[i]! - first) / span) * WIDTH : (i / (points.length - 1)) * WIDTH
    const y = range > 0 ? HEIGHT - PAD_BOTTOM - ((p.cents - low) / range) * (HEIGHT - PAD_TOP - PAD_BOTTOM) : HEIGHT / 2
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  const line = `M${coords.join(" L")}`
  const start = points[0]!
  const end = points.at(-1)!
  return (
    <figure className="space-y-1">
      <svg
        role="img"
        aria-label={`Collection value from ${formatUsd(start.cents)} on ${shortDate(start.date)} to ${formatUsd(end.cents)} on ${shortDate(end.date)}`}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        className="block h-[200px] w-full"
      >
        <path d={`M0,50 H${WIDTH} M0,100 H${WIDTH} M0,150 H${WIDTH}`} stroke="#e3e9f1" strokeWidth="1" fill="none" />
        <path d={`${line} L${WIDTH},${HEIGHT} L0,${HEIGHT} Z`} fill="#fdf3d0" />
        <path d={line} fill="none" stroke="var(--color-ink)" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="tabular flex justify-between text-xs text-ink-soft">
        <span>{shortDate(start.date)}</span>
        <span>
          Low {formatUsd(low)} · High {formatUsd(low + range)}
        </span>
        <span>{shortDate(end.date)}</span>
      </figcaption>
    </figure>
  )
}

export { ValueChart }
