import type { Cell } from './importParse'

/** Read a PDF's text locally in the browser (pdf.js). Nothing is uploaded. Scanned PDFs (images) have no text. */
export async function pdfToText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist')
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const out: string[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const content = await page.getTextContent()
    const lines = new Map<number, { x: number; s: string }[]>()
    for (const it of content.items as { str: string; transform: number[] }[]) {
      if (!('str' in it)) continue
      const y = Math.round(it.transform[5] / 3) * 3
      lines.set(y, [...(lines.get(y) ?? []), { x: it.transform[4], s: it.str }])
    }
    ;[...lines.entries()].sort((a, b) => b[0] - a[0]).forEach(([, parts]) => out.push(parts.sort((a, b) => a.x - b.x).map((p) => p.s).join(' ')))
  }
  return out.join('\n')
}

export async function excelToRows(file: File): Promise<{ sheet: string; rows: Cell[][] }[]> {
  const { default: read } = await import('read-excel-file/browser')
  const sheets = await read(file)
  return sheets.map((s: { sheet: string; data: unknown[][] }) => ({ sheet: s.sheet, rows: s.data as Cell[][] }))
}
