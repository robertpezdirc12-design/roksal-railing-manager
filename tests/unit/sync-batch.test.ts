import { describe, it, expect } from 'vitest'
import {
  MAX_PHOTO_BYTES,
  SYNC_BATCH_MAX_BYTES,
  SYNC_BATCH_MAX_OPS,
  estimateItemBytes,
  planSyncBatches,
  type SyncBatchItem,
} from '../../src/lib/sync-batch'

// R583 (analiza 2026-12-03, P0-1/P0-2): sinhronizacija je pred tem pošiljala
// VSE operacije v enem zahtevku. Strežnik paket > 50 operacij zavrne s 400,
// platforma pa telo > ~4,5 MB s 413 — vrsta se je po tem trajno zagozdila.
// Ti testi so pogodba, da se to ne more več zgoditi.

function op (i: number, size = 100): SyncBatchItem {
  return {
    opId: `op-${i}`,
    kind: 'meritev',
    payload: { pad: 'x'.repeat(size) },
    clientTs: '2026-12-03T00:00:00.000Z',
  }
}

describe('planSyncBatches — število operacij', () => {
  it('prazna vrsta vrne noben paket', () => {
    expect(planSyncBatches([])).toEqual([])
  })

  it('en paket ostane en paket', () => {
    expect(planSyncBatches([op(1)])).toHaveLength(1)
  })

  it('51 majhnih operacij se razdeli in NOBEN paket ni večji od meje', () => {
    const items = Array.from({ length: 51 }, (_, i) => op(i))
    const batches = planSyncBatches(items)
    expect(batches.length).toBe(Math.ceil(51 / SYNC_BATCH_MAX_OPS))
    for (const b of batches) expect(b.length).toBeLessThanOrEqual(SYNC_BATCH_MAX_OPS)
    expect(batches.flat().map((b) => b.opId)).toEqual(items.map((i) => i.opId))
  })

  it('vrstni red se ohrani (strežnik izvaja zaporedno)', () => {
    const items = Array.from({ length: 40 }, (_, i) => op(i))
    const flat = planSyncBatches(items, { maxOps: 7 }).flat()
    expect(flat.map((i) => i.opId)).toEqual(items.map((i) => i.opId))
  })

  it('brez izgube ali podvajanja pri poljubni meji', () => {
    const items = Array.from({ length: 33 }, (_, i) => op(i))
    for (const maxOps of [1, 2, 5, 20, 50]) {
      const flat = planSyncBatches(items, { maxOps }).flat()
      expect(flat).toHaveLength(items.length)
      expect(new Set(flat.map((i) => i.opId)).size).toBe(items.length)
    }
  })
})

describe('planSyncBatches — velikost telesa', () => {
  it('paket ne preseže proračuna v bajtih', () => {
    // vsaka operacija ~400 KB → v 3 MB gredo največ 7 (JSON ovoj doda nekaj)
    const items = Array.from({ length: 20 }, (_, i) => op(i, 400_000))
    const batches = planSyncBatches(items)
    for (const b of batches) {
      const vsota = b.reduce((s, it) => s + estimateItemBytes(it), 0)
      expect(vsota).toBeLessThanOrEqual(SYNC_BATCH_MAX_BYTES)
    }
    expect(batches.flat()).toHaveLength(items.length)
  })

  it('fotografija, večja od proračuna, gre V SVOJ paket (vrsta se ne ustavi)', () => {
    const velika = op(99, SYNC_BATCH_MAX_BYTES + 1000)
    const batches = planSyncBatches([op(1), velika, op(2)])
    const sFotografijo = batches.find((b) => b.some((i) => i.opId === 'op-99'))
    expect(sFotografijo).toHaveLength(1)
    expect(batches.flat().map((i) => i.opId)).toEqual(['op-1', 'op-99', 'op-2'])
  })

  it('ocena velikosti je pozitivna in narašča z vsebino', () => {
    expect(estimateItemBytes(op(1, 10))).toBeGreaterThan(0)
    expect(estimateItemBytes(op(1, 10_000))).toBeGreaterThan(estimateItemBytes(op(1, 10)))
  })

  it('ne-serijalizirajoče payload ne vrze (cikel → največja ocena)', () => {
    const cikel: Record<string, unknown> = {}
    cikel.self = cikel
    expect(estimateItemBytes({ opId: 'x', kind: 'meritev', payload: cikel })).toBe(SYNC_BATCH_MAX_BYTES)
  })
})

describe('meje so pod strežniškimi in platformskimi', () => {
  it('proračun paketa je pod 4,5 MB (Vercel) in fotografija pod njim', () => {
    expect(SYNC_BATCH_MAX_BYTES).toBeLessThan(4.5 * 1024 * 1024)
    expect(MAX_PHOTO_BYTES).toBeLessThanOrEqual(SYNC_BATCH_MAX_BYTES)
    expect(MAX_PHOTO_BYTES).toBe(3 * 1024 * 1024)
  })

  it('število operacij na paket je pod strežniško mejo 50', () => {
    expect(SYNC_BATCH_MAX_OPS).toBeLessThanOrEqual(50)
    expect(SYNC_BATCH_MAX_OPS).toBeGreaterThan(0)
  })
})
