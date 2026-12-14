"use client"

import { useState } from "react"
import { AddCardForm } from "@/components/collection/add-card-form"
import { CardSearch } from "@/components/collection/card-search"
import type { CardHit } from "@/lib/collection"

function AddCard() {
  const [picked, setPicked] = useState<CardHit | null>(null)
  return (
    <div>
      <CardSearch label="Add a card" placeholder="Search cards to add…" onPick={setPicked} />
      <AddCardForm card={picked} onClose={() => setPicked(null)} />
    </div>
  )
}

export { AddCard }
