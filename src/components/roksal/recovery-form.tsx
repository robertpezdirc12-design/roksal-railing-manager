'use client'

// recovery-form — R584: obrazec za obnovitev gesla ADMIN-a v produkciji.
//
// ZAKAJ OBRAZEC IN NE LE curl: lastnik, ki se ne more prijaviti, pogosto nima
// pri roki terminalskega okolja z dostopom do baze (Vercel + Neon). Ta stran mu
// omogoči VSE v brskalniku: v Vercelu nastavi `ADMIN_RECOVERY_TOKEN`, odpre
// /obnovitev, vpiše skrivnost + e-pošto in (neobvezno) novo geslo.
//
// VARNOST: stran ne pozna nobene skrivnosti — vse odloča strežnik
// (/api/auth/recovery): brez nastavljene skrivnosti vrne 503, napačna
// skrivnost 401, tempomat 429. Geslo se prikaže ENKRAT in se nikamor ne shrani.

import { FormEvent, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { apiGet, apiPost, ApiError } from '@/lib/api-client'

interface RecoveryResponse {
  data: { email: string; created: boolean; sessionsRevoked: number; password?: string; notice: string }
}

export function RecoveryForm () {
  const [omogoceno, setOmogoceno] = useState<boolean | null>(null)
  const [token, setToken] = useState('')
  const [email, setEmail] = useState('admin@roksal.si')
  const [geslo, setGeslo] = useState('')
  const [busy, setBusy] = useState(false)
  const [napaka, setNapaka] = useState<string | null>(null)
  const [podrobnost, setPodrobnost] = useState<string | null>(null)
  const [rezultat, setRezultat] = useState<RecoveryResponse['data'] | null>(null)

  useEffect(() => {
    let preklicano = false
    apiGet<{ data: { enabled: boolean } }>('/api/auth/recovery')
      .then((r) => { if (!preklicano) setOmogoceno(r.data.enabled) })
      .catch(() => { if (!preklicano) setOmogoceno(false) })
    return () => { preklicano = true }
  }, [])

  async function onSubmit (e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setNapaka(null)
    setPodrobnost(null)
    setRezultat(null)
    try {
      const res = await apiPost<RecoveryResponse>('/api/auth/recovery', {
        token: token.trim(),
        email: email.trim(),
        ...(geslo ? { password: geslo } : {}),
      })
      setRezultat(res.data)
      setToken('')
      setGeslo('')
    } catch (err) {
      if (err instanceof ApiError) {
        setNapaka(err.message)
        if (err.detail) setPodrobnost(err.detail)
      } else {
        setNapaka('Zahteve ni bilo mogoče izvesti.')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="w-full max-w-lg">
      <CardHeader>
        <CardTitle>Obnovitev administratorskega gesla</CardTitle>
        <CardDescription>
          Pot je odprta samo, kadar je v okolju strežnika nastavljena skrivnost
          <code className="mx-1 rounded bg-muted px-1">ADMIN_RECOVERY_TOKEN</code>
          (vsaj 24 znakov). Po uporabi jo odstranite.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {omogoceno === false && (
          <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            Obnovitev v tem okolju <strong>ni omogočena</strong> (strežnik nima
            <code className="mx-1 rounded bg-muted px-1">ADMIN_RECOVERY_TOKEN</code>).
            Nastavite jo v Vercel → Settings → Environment Variables, znova objavite in
            osvežite to stran. Če v bazi še ni nobenega uporabnika, uporabite začetno
            namestitev na prijavnem ekranu.
          </p>
        )}

        {rezultat && (
          <div className="space-y-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm">
            <p className="font-medium">
              {rezultat.created ? 'Administrator je bil ustvarjen.' : 'Geslo je bilo ponastavljeno.'}
              {' '}Račun: {rezultat.email} · preklicanih sej: {rezultat.sessionsRevoked}
            </p>
            {rezultat.password && (
              <p>
                Novo geslo (prikaže se <strong>samo zdaj</strong>):{' '}
                <code className="rounded bg-background px-1 py-0.5 font-mono">{rezultat.password}</code>
              </p>
            )}
            <p className="text-muted-foreground">{rezultat.notice}</p>
            <p>
              Nadaljujte na <a className="underline" href="/">prijavo</a> z zgornjim geslom.
            </p>
          </div>
        )}

        {napaka && (
          <div className="space-y-1 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
            <p className="font-medium">{napaka}</p>
            {podrobnost && <p className="text-muted-foreground">{podrobnost}</p>}
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="rec-token">Skrivnost (ADMIN_RECOVERY_TOKEN)</Label>
            <Input
              id="rec-token"
              type="password"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="npr. iz ukaza: openssl rand -base64 32"
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="rec-email">E-pošta administratorja</Label>
            <Input
              id="rec-email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="rec-pass">Novo geslo (neobvezno)</Label>
            <Input
              id="rec-pass"
              type="password"
              autoComplete="new-password"
              value={geslo}
              onChange={(e) => setGeslo(e.target.value)}
              placeholder="prazno = geslo ustvari strežnik in ga prikaže enkrat"
            />
          </div>
          <Button type="submit" className="w-full" disabled={busy || omogoceno === false}>
            {busy ? 'Pošiljam…' : 'Ponastavi geslo'}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
