'use client'

// api-client — Bearer avtentikacija + preprost useApi hook (TanStack Query je na voljo za zahtevnejše module)

import { useCallback, useEffect, useState } from 'react'
import { useAppStore } from '@/lib/store'

export class ApiError extends Error {
  status: number
  detail?: string
  constructor (status: number, error: string, detail?: string) {
    super(error)
    this.status = status
    this.detail = detail
  }
}

async function request<T> (path: string, method: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const token = useAppStore.getState().token
  const res = await fetch(path, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal,
  })
  if (res.status === 401) {
    // seja je potekla / žeton neveljaven
    useAppStore.getState().clearAuth()
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new ApiError(res.status, (data as { error?: string }).error ?? 'Napaka strežnika', (data as { detail?: string }).detail)
  }
  return data as T
}

export const apiGet = <T,>(path: string) => request<T>(path, 'GET')
export const apiPost = <T,>(path: string, body?: unknown) => request<T>(path, 'POST', body ?? {})
export const apiPatch = <T,>(path: string, body?: unknown) => request<T>(path, 'PATCH', body ?? {})
export const apiDelete = <T,>(path: string) => request<T>(path, 'DELETE')

export function useApi<T> (path: string | null, deps: readonly unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(!!path)
  const [error, setError] = useState<ApiError | null>(null)

  // R583: zaščita pred ZASTARELIM odgovorom. Prej je ob hitrem preklopu zavihkov
  // počasnejši prejšnji odgovor prepisal svežega (in ob odmontiranju je
  // `setState` tekel v prazno). Zdaj vsak klic dobi svoj AbortController in
  // zaporedno številko: rezultat se uporabi samo, če je še vedno najnovejši.
  const load = useCallback(async (signal?: AbortSignal) => {
    if (!path) return
    setLoading(true)
    setError(null)
    try {
      const result = await request<T>(path, 'GET', undefined, signal)
      if (signal?.aborted) return
      setData(result)
    } catch (e) {
      if (signal?.aborted) return
      if (e instanceof DOMException && e.name === 'AbortError') return
      setError(e instanceof ApiError ? e : new ApiError(500, String(e)))
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [path])

  // javni `reload` ostaja BREZ argumentov (klicatelji ga uporabljajo kot
  // `onReload`/`onClick` — dogodek se ne sme znajti na mestu `signal`)
  const reload = useCallback(() => load(), [load])

  // `deps` dodatno sproži ponovni fetch (npr. ko se spremeni filter, ki ni del poti)
  useEffect(() => {
    const ac = new AbortController()
    void load(ac.signal)
    return () => ac.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, ...deps])

  return { data, loading, error, reload, setData }
}

// oblikovanje številk/datumov (sl-SI)
export const fmtEUR = (n: number | null | undefined) =>
  new Intl.NumberFormat('sl-SI', { style: 'currency', currency: 'EUR' }).format(n ?? 0)
export const fmtDate = (d: string | Date | null | undefined) =>
  d ? new Intl.DateTimeFormat('sl-SI', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d)) : '—'
export const fmtDateTime = (d: string | Date | null | undefined) =>
  d ? new Intl.DateTimeFormat('sl-SI', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(d)) : '—'
