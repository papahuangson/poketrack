import Link from "next/link"
import type { Overnight } from "@/lib/today"

const RUNNER_NAMES = { nas: "the NAS", vercel: "Vercel" } as const
const TIME = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" })

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`

function headline(run: Overnight["run"]): { text: string; ok: boolean } {
  if (!run) return { text: "No price updates yet. The first runs at 2:00 AM Central.", ok: false }
  if (run.status === "running") return { text: `Prices are updating now on ${RUNNER_NAMES[run.runner]}`, ok: true }
  if (run.status === "failed") return { text: `Last night's price update failed on ${RUNNER_NAMES[run.runner]}`, ok: false }
  const at = run.finishedAt ? ` ${TIME.format(run.finishedAt)}` : ""
  return { text: `Prices updated${at} by ${RUNNER_NAMES[run.runner]}`, ok: true }
}

function OvernightBar({ overnight }: { overnight: Overnight }) {
  const { text, ok } = headline(overnight.run)
  const details = [
    plural(overnight.pricedCopies, "card priced", "cards priced"),
    `${overnight.unpricedCopies.toLocaleString("en-US")} unpriced`,
    overnight.readyScans > 0 ? plural(overnight.readyScans, "scan waiting for review", "scans waiting for review") : null,
  ].filter(Boolean)
  return (
    <section aria-label="Overnight" className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-line bg-surface px-4 py-3 text-sm">
      <span className="inline-flex items-center gap-2 font-semibold">
        <span aria-hidden="true" className={`size-2 rounded-full ${ok ? "bg-up" : "bg-down"}`} />
        {text}
      </span>
      <span className="text-ink-soft">{details.join(" · ")}</span>
      <span className="ml-auto flex flex-wrap items-center gap-4">
        {overnight.run?.status === "failed" && (
          <Link href="/settings" className="font-semibold">
            See what went wrong
          </Link>
        )}
        <Link href="/scan" className="inline-flex h-10 items-center rounded border border-ink px-4 font-semibold no-underline">
          Scan a page
        </Link>
      </span>
    </section>
  )
}

export { OvernightBar }
