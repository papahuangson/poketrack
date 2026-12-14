// @vitest-environment jsdom
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, expect, test, vi } from "vitest"

const setTargetsAction = vi.fn()
vi.mock("@/app/watchlist/actions", () => ({ setTargetsAction: (...a: unknown[]) => setTargetsAction(...a) }))
const { TargetsForm } = await import("./targets-form")

beforeEach(() => setTargetsAction.mockReset())

test("starts from the saved targets and sends what was typed", async () => {
  setTargetsAction.mockResolvedValue({ ok: true })
  render(<TargetsForm cardId="sv3pt5-199" variant="holofoil" belowCents={20000} aboveCents={null} />)
  expect(screen.getByLabelText("Under")).toHaveValue("200.00")
  await userEvent.type(screen.getByLabelText("Over"), "300")
  await userEvent.click(screen.getByRole("button", { name: "Save" }))
  expect(setTargetsAction).toHaveBeenCalledWith({ cardId: "sv3pt5-199", variant: "holofoil", below: "200.00", above: "300" })
  expect(await screen.findByText(/Saved/)).toBeInTheDocument()
})

test("a refused target shows the message and marks its field", async () => {
  setTargetsAction.mockResolvedValue({ ok: false, field: "belowCents", message: "The \"under\" price must be lower than the \"over\" price." })
  render(<TargetsForm cardId="a" variant="normal" belowCents={null} aboveCents={null} />)
  await userEvent.click(screen.getByRole("button", { name: "Save" }))
  expect(await screen.findByText(/must be lower/)).toBeInTheDocument()
  expect(screen.getByLabelText("Under")).toHaveAttribute("aria-invalid", "true")
})
