import Link from "next/link"
import { formatUsd } from "@/lib/money"
import type { TidyUp } from "@/lib/today"

function Item({ href, count, title, detail }: { href: string; count: number; title: string; detail: string }) {
  return (
    <li>
      <Link href={href} className="flex items-center gap-3 rounded-md border border-line p-3 no-underline hover:border-ink">
        <span className="tabular font-display w-12 shrink-0 text-3xl font-semibold">{count.toLocaleString("en-US")}</span>
        <span>
          <span className="block font-semibold">{title}</span>
          <span className="block text-sm text-ink-soft">{detail}</span>
        </span>
      </Link>
    </li>
  )
}

function TidyUpList({ tidy }: { tidy: TidyUp }) {
  const scan = tidy.readyScans[0]
  const items = [
    scan && {
      href: tidy.readyScans.length === 1 ? `/scans/${scan.id}` : "/scans",
      count: tidy.readyScans.length,
      title: tidy.readyScans.length === 1 ? "Scan waiting for review" : "Scans waiting for review",
      detail:
        tidy.readyScans.length === 1
          ? `${scan.binder} · page ${scan.page}${scan.toPick > 0 ? ` · ${scan.toPick} ${scan.toPick === 1 ? "pocket needs" : "pockets need"} a pick` : ""}`
          : "Finish them to add their cards",
    },
    tidy.unpricedCopies > 0 && {
      href: "/collection",
      count: tidy.unpricedCopies,
      title: tidy.unpricedCopies === 1 ? "Card with no price" : "Cards with no price",
      detail: "They aren't in the total. Check the variant on each.",
    },
    tidy.unplacedCopies > 0 && {
      href: "/binders",
      count: tidy.unplacedCopies,
      title: "Not on a page yet",
      detail: "Typed into a binder but not in a scanned pocket",
    },
    tidy.spareCopies > 0 && {
      href: "/collection?sort=name",
      count: tidy.spareCopies,
      title: tidy.spareCopies === 1 ? "Spare copy" : "Spare copies",
      detail: `Duplicates worth ${formatUsd(tidy.spareCents)} you could trade`,
    },
  ].filter((item) => !!item)

  return (
    <section aria-labelledby="tidy-heading" className="space-y-3 rounded-lg border border-line bg-surface p-6">
      <h2 id="tidy-heading" className="font-display text-2xl font-semibold">
        Tidy up
      </h2>
      {items.length === 0 ? (
        <p className="text-sm text-ink-soft">Nothing to tidy. Every card is priced, placed and reviewed.</p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <Item key={item.title} {...item} />
          ))}
        </ul>
      )}
    </section>
  )
}

export { TidyUpList }
