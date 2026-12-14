import { AlertsCard } from "@/components/alerts/alert-list"
import { MoversList } from "@/components/today/movers-list"
import { OvernightBar } from "@/components/today/overnight-bar"
import { TidyUpList } from "@/components/today/tidy-up"
import { ValueCard } from "@/components/today/value-card"
import { collectionTotals, listCollection } from "@/lib/collection"
import { listAlertEvents } from "@/lib/alerts"
import { getDb } from "@/lib/db"
import { costBasis, movers, overnight, parseRange, tidyUp, valueHistory } from "@/lib/today"

export const dynamic = "force-dynamic"

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function TodayPage({ searchParams }: Props) {
  const db = getDb()
  const range = parseRange((await searchParams).range)
  const [totals, history, basis, moved, night, tidy, rows, alerts] = await Promise.all([
    collectionTotals(db),
    valueHistory(db, range),
    costBasis(db),
    movers(db),
    overnight(db),
    tidyUp(db),
    listCollection(db, { sort: "value" }),
    listAlertEvents(db, { unseenOnly: true, limit: 5 }),
  ])
  const copies = rows.reduce((sum, row) => sum + row.quantity, 0)
  const topTen = rows.slice(0, 10).reduce((sum, row) => sum + (row.rowTotalCents ?? 0), 0)
  const topTenShare = totals.totalCents > 0 && rows.length > 10 ? topTen / totals.totalCents : null

  return (
    <div className="space-y-6">
      <OvernightBar overnight={night} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <ValueCard
          totalCents={totals.totalCents}
          changeCents={totals.changeCents}
          range={range}
          history={history}
          basis={basis}
          copies={copies}
          topTenShare={topTenShare}
        />
        <AlertsCard events={alerts} />
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <MoversList movers={moved} />
        <TidyUpList tidy={tidy} />
      </div>
    </div>
  )
}
