// sync-batch — R583: RAZDELITEV VRSTE NA PAKETE za POST /api/sync.
//
// ZAKAJ (napaka iz analize 2026-12-03, P0-1 in P0-2):
//   • `syncNow()` (lib/offline.ts) in `swSync()` (public/sw.js) sta poslala VSE
//     čakajoče operacije v ENEM zahtevku. Strežnik paket z več kot MAX_OPS (50)
//     operacij zavrne s 400 — in ker se vrsta nikoli ne skrči, je sinhronizacija
//     po 51. operaciji TRAJNO zagozdena.
//   • Fotografije so do 8 MB dataURL-a, strežnik mejo preverja ŠELE po branju
//     telesa, platforma (Vercel) pa telo nad ~4,5 MB zavrne s 413 — preden koda
//     teče. Ena velika slika je tako blokirala cel paket.
//
// Rešitev: čista funkcija, ki vrsto razreže po DVEH mejah hkrati — številu
// operacij IN ocenjeni velikosti telesa. Čista (brez DOM/IndexedDB/fetch), zato
// jo je mogoče testirati brez brskalnika; uporablja jo odjemalec (offline.ts),
// enaka logika pa je ZRCALJENA v public/sw.js (SW ne sme uvažati iz src/).
//
// Meji sta NAMENO pod strežniškimi: strežnik ostaja trda meja (50 / 4 MB),
// odjemalec pa se drži konservativnega proračuna, da paket nikoli ne pade na
// platformski 413 ali na strežniški 400.

/** Največ operacij v enem paketu (strežniška trda meja je 50 — glej sync/route.ts). */
export const SYNC_BATCH_MAX_OPS = 20

/**
 * Proračun velikosti telesa enega paketa: 3 MB.
 * Platformski limit telesa na Vercelu je ~4,5 MB; 3 MB pusti rezervo za ovoj
 * JSON, glave in merilne podatke ob fotografiji.
 */
export const SYNC_BATCH_MAX_BYTES = 3 * 1024 * 1024

/** Največja dovoljena fotografija (dataURL) — pod proračunom paketa. */
export const MAX_PHOTO_BYTES = 3 * 1024 * 1024

export interface SyncBatchItem {
  opId: string
  kind: string
  payload: Record<string, unknown>
  clientTs?: string
}

/**
 * Ocena velikosti ene operacije v bajtih telesa zahteve.
 * base64 dataURL je ASCII, zato je dolžina niza ≈ število bajtov; za polja s
 * šumniki (UTF-8 večbajtni znaki) je ocena NAMENO pesimistična (UTF-16 dolžina
 * je manjša ali enaka UTF-8 velikosti le za ASCII, za šumnike pa večja) —
 * konservativnost je tu pravilna smer: raje več manjših paketov.
 */
export function estimateItemBytes (item: SyncBatchItem): number {
  try {
    return JSON.stringify({
      opId: item.opId,
      kind: item.kind,
      payload: item.payload,
      clientTs: item.clientTs ?? '',
    }).length
  } catch {
    // ne-serijalizirajoča vrednost (cikel) — štejemo kot največjo možno, da
    // operacija ne združi drugih v isti paket
    return SYNC_BATCH_MAX_BYTES
  }
}

/**
 * Razreže operacije v pakete, ki spoštujejo obe meji in OHRANIJO vrstni red.
 *
 * Pravila:
 *  • vrstni red se nikoli ne spremeni (strežnik operacije izvaja zaporedno);
 *  • paket nikoli ne preseže `maxOps` operacij niti `maxBytes` ocenjenih bajtov;
 *  • posamezna operacija, ki je večja od proračuna, gre V SVOJ paket — brez tega
 *    bi se vrsta ustavila za vedno (strežnik naj o njej pove svojo napako, ostale
 *    operacije pa se sinhronizirajo naprej). Fotografije so na odjemalcu omejene
 *    na MAX_PHOTO_BYTES, zato do te veje v praksi ne pride.
 */
export function planSyncBatches (
  items: readonly SyncBatchItem[],
  opts: { maxOps?: number; maxBytes?: number } = {}
): SyncBatchItem[][] {
  const maxOps = Math.max(1, Math.floor(opts.maxOps ?? SYNC_BATCH_MAX_OPS))
  const maxBytes = Math.max(1, Math.floor(opts.maxBytes ?? SYNC_BATCH_MAX_BYTES))

  const batches: SyncBatchItem[][] = []
  let current: SyncBatchItem[] = []
  let currentBytes = 0

  for (const item of items) {
    const size = estimateItemBytes(item)
    const niKajDodati = current.length === 0
    const biPreseglo = current.length + 1 > maxOps || currentBytes + size > maxBytes
    if (!niKajDodati && biPreseglo) {
      batches.push(current)
      current = []
      currentBytes = 0
    }
    current.push(item)
    currentBytes += size
  }
  if (current.length > 0) batches.push(current)
  return batches
}
