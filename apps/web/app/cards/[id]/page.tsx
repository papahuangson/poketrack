import { notFound } from "next/navigation"
import { CardTile } from "@/components/binder/card-tile"
import { ValueChart } from "@/components/today/value-chart"
import { TargetsForm } from "@/components/watchlist/targets-form"
import { WatchToggle } from "@/components/watchlist/watch-toggle"
import { binderHref } from "@/lib/binder-params"
import { hasAnyPrice, loadCardPage, type CardCopy, type CardPlace } from "@/lib/card-page"
import { getDb } from "@/lib/db"
import { formatUsd } from "@/lib/money"
import { priceIfMissing } from "@/lib/price-on-add"
import { variantLabel } from "@/lib/variants"

export const dynamic = "force-dynamic"

type Props = {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

const EUR = new Intl.NumberFormat("en-US", { style: "currency", currency: "EUR" })

function placeLink(place: CardPlace): { href: string; text: string } {
  switch (place.kind) {
    case "pocket":
      return { href: binderHref({ binder: place.binder, page: place.page, card: { resultId: place.resultId } }), text: `${place.binder} · page ${place.page} · pocket ${place.slot}` }
    case "unplaced":
      return { href: binderHref({ binder: place.binder, page: "last", card: { lotId: place.lotId } }), text: `${place.binder} · not on a page yet${place.copies > 1 ? ` · ×${place.copies}` : ""}` }
    case "loose":
      return { href: "/collection", text: `No binder${place.copies > 1 ? ` · ×${place.copies}` : ""}` }
  }
}

function Copy({ copy, marketCents }: { copy: CardCopy; marketCents: number | null }) {
  const gain = copy.paidCents !== null && marketCents !== null ? marketCents - copy.paidCents : null
  return (
    <li className="space-y-1 border-b border-paper py-2 last:border-b-0">
      <div className="flex justify-between gap-3">
        <p className="text-sm text-ink-soft">
          {copy.condition} · ×{copy.quantity} · {copy.paidCents === null ? "no price paid" : `paid ${formatUsd(copy.paidCents)} each`}
        </p>
        {gain !== null && (
          <p className={`tabular text-sm font-semibold ${gain >= 0 ? "text-up" : "text-down"}`}>
            {gain >= 0 ? "+" : "−"}
            {formatUsd(Math.abs(gain))} each
          </p>
        )}
      </div>
      <ul className="space-y-1">
        {copy.places.map((place, i) => {
          const { href, text } = placeLink(place)
          return (
            <li key={i}>
              <a href={href} className="font-semibold">
                {text}
              </a>
            </li>
          )
        })}
      </ul>
    </li>
  )
}

export default async function CardPage({ params, searchParams }: Props) {
  const db = getDb()
  const { id } = await params
  const raw = (await searchParams).variant
  const cardId = decodeURIComponent(id)
  // A card nobody owns or watches has no price history. Fetch today's price once so the page isn't blank.
  if (!(await hasAnyPrice(db, cardId))) await priceIfMissing(cardId)
  const card = await loadCardPage(db, cardId, typeof raw === "string" ? raw : null)
  if (!card) notFound()

  const { price } = card
  const week = price.marketCents !== null && price.weekAgoCents !== null ? price.marketCents - price.weekAgoCents : null
  const owned = card.copies.reduce((n, c) => n + c.quantity, 0)

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-6 sm:flex-row">
        <div className="aspect-[63/88] w-40 shrink-0 sm:w-56">
          <CardTile name={card.name} number={card.number} printedTotal={card.printedTotal} imageSmall={card.imageLarge ?? card.imageSmall} />
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <h1 className="font-display text-4xl leading-tight font-semibold">{card.name}</h1>
            <p className="text-ink-soft">
              {card.setName} · {card.number}/{card.printedTotal}
              {card.rarity ? ` · ${card.rarity}` : ""}
            </p>
          </div>
          {card.variants.length > 1 && (
            <nav aria-label="Variant" className="flex flex-wrap gap-2">
              {card.variants.map((v) => (
                <a
                  key={v}
                  href={`/cards/${encodeURIComponent(card.cardId)}?variant=${encodeURIComponent(v)}`}
                  aria-current={v === card.variant ? "page" : undefined}
                  className={`inline-flex min-h-10 items-center rounded-md border px-3 text-sm no-underline ${v === card.variant ? "border-ink bg-ink font-semibold text-white" : "border-line bg-surface"}`}
                >
                  {variantLabel(v)}
                </a>
              ))}
            </nav>
          )}
          <div>
            <p className="tabular font-display text-5xl leading-none font-semibold">{formatUsd(price.marketCents)}</p>
            {price.marketCents === null && <p className="text-sm text-ink-soft">No price yet for {variantLabel(card.variant)}.</p>}
            {week !== null && week !== 0 && (
              <p className={`tabular mt-1 font-semibold ${week > 0 ? "text-up" : "text-down"}`}>
                {week > 0 ? "▲" : "▼"} {formatUsd(Math.abs(week))} this week
              </p>
            )}
            {price.eurCents !== null && <p className="tabular text-sm text-ink-soft">Cardmarket trend {EUR.format(price.eurCents / 100)}</p>}
          </div>
          <WatchToggle cardId={card.cardId} variant={card.variant} watched={card.watched} />
        </div>
      </div>

      <section aria-labelledby="price-heading" className="space-y-2 rounded-lg border border-line bg-surface p-6">
        <h2 id="price-heading" className="font-display text-2xl font-semibold">
          Market price, 90 days
        </h2>
        <ValueChart
          points={price.history}
          subject="Price"
          reference={card.avgPaidCents === null ? null : { cents: card.avgPaidCents, label: `what you paid (${formatUsd(card.avgPaidCents)}${owned > 1 ? " on average" : ""})` }}
          empty={{ none: "No price history yet.", one: (date) => `Price history started ${date}. The line appears after the next price update.` }}
        />
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section aria-labelledby="copies-heading" className="space-y-2 rounded-lg border border-line bg-surface p-6">
          <h2 id="copies-heading" className="font-display text-2xl font-semibold">
            {owned === 0 ? "You don't own this" : owned === 1 ? "Your copy" : `Your ${owned} copies`}
          </h2>
          {owned > 0 && (
            <ul>
              {card.copies.map((copy) => (
                <Copy key={copy.lotId} copy={copy} marketCents={price.marketCents} />
              ))}
            </ul>
          )}
          {card.otherVariantCopies > 0 && (
            <p className="text-sm text-ink-soft">
              You also own {card.otherVariantCopies} in {card.otherVariantCopies === 1 ? "another variant" : "other variants"}.
            </p>
          )}
          {owned > 0 && <p className="text-sm text-ink-soft">Tap where a copy is to edit or remove it there.</p>}
        </section>
        <section aria-labelledby="alert-heading" className="space-y-2 rounded-lg border border-line bg-surface p-6">
          <h2 id="alert-heading" className="font-display text-2xl font-semibold">
            Tell me when
          </h2>
          <TargetsForm cardId={card.cardId} variant={card.variant} belowCents={card.targets.belowCents} aboveCents={card.targets.aboveCents} />
          <p className="text-sm text-ink-soft">Owned cards also show in the big-move alert set in Settings.</p>
        </section>
      </div>
    </div>
  )
}
