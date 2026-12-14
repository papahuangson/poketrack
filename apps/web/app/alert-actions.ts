"use server"

import { revalidatePath } from "next/cache"
import { markAlertsSeen } from "@/lib/alerts"
import { getDb } from "@/lib/db"

async function markAlertsSeenAction(): Promise<void> {
  await markAlertsSeen(getDb())
  revalidatePath("/")
}

export { markAlertsSeenAction }
