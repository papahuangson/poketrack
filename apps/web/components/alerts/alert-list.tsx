import { markAlertsSeenAction } from "@/app/alert-actions"
import { describeEvent, type AlertEvent, type Described } from "@/lib/alerts"

const TONES: Record<Described["tone"], string> = {
  warn: "text-[#8a5a00]",
  up: "text-up",
  down: "text-down",
  info: "text-[#1f4fa3]",
}

const SHORT_DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" })

function AlertItem({ event, showDate }: { event: AlertEvent; showDate?: boolean }) {
  const { label, tone, title, detail } = describeEvent(event)
  const body = (
    <>
      <p className={`text-xs font-semibold tracking-wide uppercase ${TONES[tone]}`}>
        {label}
        {showDate && <span className="ml-2 font-normal text-ink-soft normal-case">{SHORT_DATE.format(new Date(`${event.runDate}T00:00:00Z`))}</span>}
      </p>
      <p className="font-semibold">{title}</p>
      <p className="text-sm text-ink-soft">{detail}</p>
    </>
  )
  return (
    <li>
      {event.cardId ? (
        <a href={`/cards/${encodeURIComponent(event.cardId)}?variant=${encodeURIComponent(event.variant ?? "")}`} className="block space-y-0.5 rounded-md border border-line p-3 no-underline hover:border-ink">
          {body}
        </a>
      ) : (
        <div className="space-y-0.5 rounded-md border border-line p-3">{body}</div>
      )}
    </li>
  )
}

// Today's alerts card: what fired since you last cleared it.
function AlertsCard({ events }: { events: AlertEvent[] }) {
  return (
    <section aria-labelledby="alerts-heading" className="space-y-3 rounded-lg border border-line bg-surface p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="alerts-heading" className="font-display text-2xl font-semibold">
          Alerts
        </h2>
        <a href="/watchlist" className="text-sm">
          Set targets
        </a>
      </div>
      {events.length === 0 ? (
        <p className="text-sm text-ink-soft">No new alerts. Past ones are on the Settings page.</p>
      ) : (
        <>
          <ul className="space-y-3">
            {events.map((event) => (
              <AlertItem key={event.id} event={event} />
            ))}
          </ul>
          <form action={markAlertsSeenAction}>
            <button type="submit" className="min-h-10 rounded border border-ink px-4 text-sm font-semibold">
              Mark all read
            </button>
          </form>
        </>
      )}
    </section>
  )
}

function AlertHistory({ events }: { events: AlertEvent[] }) {
  if (events.length === 0) return <p className="text-ink-soft">No alerts yet. They are checked after each nightly price update.</p>
  return (
    <ul className="space-y-3">
      {events.map((event) => (
        <AlertItem key={event.id} event={event} showDate />
      ))}
    </ul>
  )
}

export { AlertHistory, AlertsCard }
