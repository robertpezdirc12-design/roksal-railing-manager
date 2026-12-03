import type { Metadata } from 'next'
import { RecoveryForm } from '@/components/roksal/recovery-form'

// /obnovitev — R584: obnovitev gesla ADMIN-a v produkciji (izven prijavnega
// ogrodja). Stran ne vsebuje nobene skrivnosti; vse odloča strežnik
// (/api/auth/recovery) — brez `ADMIN_RECOVERY_TOKEN` vrne 503.
//
// NOINDEX: stran je namenjena lastniku in ne sme pristati v iskalnikih.

export const metadata: Metadata = {
  title: 'Obnovitev gesla — ROKSAL',
  description: 'Ponastavitev administratorskega gesla v produkcijskem okolju.',
  robots: { index: false, follow: false },
}

export default function ObnovitevPage () {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <RecoveryForm />
    </main>
  )
}
