// @vitest-environment jsdom
import { render, screen } from "@testing-library/react"
import { expect, test } from "vitest"
import type { Overnight, TidyUp } from "@/lib/today"
import { MoversList } from "./movers-list"
import { OvernightBar } from "./overnight-bar"
import { TidyUpList } from "./tidy-up"
import { ValueCard } from "./value-card"
import { ValueChart } from "./value-chart"

const basis = { paidCents: 10000, valueCents: 15000, gainCents: 5000, copiesWithPaid: 2, copiesWithoutPaid: 0 }
const run = (over: Partial<NonNullable<Overnight["run"]>>): NonNullable<Overnight["run"]> => ({
  id: 1,
  job: "nightly",
  runDate: "2026-12-14",
  runner: "nas",
  gitSha: "abc",
  status: "ok",
  startedAt: new Date("2026-12-14T08:00:00Z"),
  finishedAt: new Date("2026-12-14T08:02:00Z"),
  error: null,
  ...over,
})

test("the chart says when history starts instead of drawing one point", () => {
  const { rerender } = render(<ValueChart points={[]} />)
  expect(screen.getByText("Your value history starts with tonight's price update.")).toBeInTheDocument()
  rerender(<ValueChart points={[{ date: "2026-12-14", cents: 100 }]} />)
  expect(screen.getByText(/Value history started Dec 14/)).toBeInTheDocument()
  expect(screen.queryByRole("img")).not.toBeInTheDocument()
})

test("the chart states its start and end values for screen readers", () => {
  render(
    <ValueChart
      points={[
        { date: "2026-12-01", cents: 441100 },
        { date: "2026-12-14", cents: 472638 },
      ]}
    />,
  )
  expect(screen.getByRole("img")).toHaveAccessibleName("Collection value from $4,411.00 on Dec 1 to $4,726.38 on Dec 14")
})

test("the value card shows total, change over the range, paid and gain", () => {
  render(
    <ValueCard
      totalCents={472638}
      changeCents={6215}
      range="90d"
      history={[
        { date: "2026-10-01", cents: 441118 },
        { date: "2026-12-14", cents: 472638 },
      ]}
      basis={basis}
      copies={1284}
      topTenShare={0.61}
    />,
  )
  expect(screen.getByText("$4,726.38")).toBeInTheDocument()
  expect(screen.getByText("▲ $62.15 since last update")).toBeInTheDocument()
  expect(screen.getByText("▲ $315.20 in 90 days")).toBeInTheDocument()
  expect(screen.getByText("+$50.00")).toHaveClass("text-up")
  expect(screen.getByText("1,284")).toBeInTheDocument()
  expect(screen.getByText("61% of value")).toBeInTheDocument()
  expect(screen.getByRole("link", { name: "90D" })).toHaveAttribute("aria-current", "page")
  expect(screen.getByRole("link", { name: "7D" })).toHaveAttribute("href", "/?range=7d")
})

test("with no paid prices the value card shows dashes, and says what gain covers when some are missing", () => {
  const { rerender } = render(
    <ValueCard totalCents={100} changeCents={null} range="7d" history={[]} basis={{ ...basis, copiesWithPaid: 0 }} copies={1} topTenShare={null} />,
  )
  expect(screen.getAllByText("—")).toHaveLength(3)
  rerender(
    <ValueCard totalCents={100} changeCents={null} range="7d" history={[]} basis={{ ...basis, copiesWithoutPaid: 5 }} copies={7} topTenShare={null} />,
  )
  expect(screen.getByText(/cover the 2 cards with a paid price/)).toBeInTheDocument()
})

test("the overnight bar names the runner and flags a failed run", () => {
  const night: Overnight = { run: run({}), pricedCopies: 318, unpricedCopies: 3, readyScans: 1 }
  const { rerender } = render(<OvernightBar overnight={night} />)
  expect(screen.getByText("Prices updated 2:02 AM by the NAS")).toBeInTheDocument()
  expect(screen.getByText("318 cards priced · 3 unpriced · 1 scan waiting for review")).toBeInTheDocument()
  rerender(<OvernightBar overnight={{ ...night, run: run({ status: "failed", runner: "vercel" }) }} />)
  expect(screen.getByText("Last night's price update failed on Vercel")).toBeInTheDocument()
  expect(screen.getByRole("link", { name: "See what went wrong" })).toHaveAttribute("href", "/settings")
  rerender(<OvernightBar overnight={{ ...night, run: null }} />)
  expect(screen.getByText(/No price updates yet/)).toBeInTheDocument()
})

test("movers show the price and the week's change", () => {
  render(
    <MoversList
      movers={[
        { cardId: "a", variant: "holofoil", name: "Umbreon ex", setName: "Prismatic Evolutions", number: "161", printedTotal: 131, imageSmall: null, copies: 1, nowCents: 118400, thenCents: 113780, changeCents: 4620 },
        { cardId: "b", variant: "normal", name: "Mew ex", setName: "151", number: "205", printedTotal: 165, imageSmall: null, copies: 2, nowCents: 5820, thenCents: 6130, changeCents: -310 },
      ]}
    />,
  )
  expect(screen.getByText("▲ $46.20")).toHaveClass("text-up")
  expect(screen.getByText("▼ $3.10")).toHaveClass("text-down")
  expect(screen.getByText(/151 · Normal · ×2/)).toBeInTheDocument()
})

test("tidy up lists only what needs doing, linking a single scan straight to its review", () => {
  const tidy: TidyUp = { readyScans: [{ id: 9, binder: "Trade", page: 4, toPick: 2 }], unpricedCopies: 3, unplacedCopies: 0, spareCopies: 37, spareCents: 21200 }
  const { rerender } = render(<TidyUpList tidy={tidy} />)
  expect(screen.getByRole("link", { name: /Scan waiting for review/ })).toHaveAttribute("href", "/scans/9")
  expect(screen.getByText("Trade · page 4 · 2 pockets need a pick")).toBeInTheDocument()
  expect(screen.getByText("Duplicates worth $212.00 you could trade")).toBeInTheDocument()
  expect(screen.queryByText("Not on a page yet")).not.toBeInTheDocument()
  rerender(<TidyUpList tidy={{ readyScans: [], unpricedCopies: 0, unplacedCopies: 0, spareCopies: 0, spareCents: 0 }} />)
  expect(screen.getByText(/Nothing to tidy/)).toBeInTheDocument()
})
