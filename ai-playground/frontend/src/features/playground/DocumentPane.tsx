import { KeyRound, PanelLeftClose, RefreshCw, Trash2 } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Marked, Segmented, Tip } from "@/components/lab/bits"
import { Button } from "@/components/ui/button"
import { sourcePattern, sourceSpans, type SourceQuery } from "@/lib/source"
import { fmtSize } from "@/lib/format"

import { useLab } from "@/store/lab"
import { docxHtml, pdfjs } from "@/services/documents"
import { FileInput } from "./CasePicker"

export function DocumentPane() {
  const { source, focus, set, clearSource } = useLab()
  const [tab, setTab] = useState<"preview" | "text">("preview")
  if (!source) return null
  const doc = source.doc
  return (
    <section aria-label="Resume" className="flex h-full min-w-0 flex-col bg-muted">
      <div className="flex h-9 shrink-0 items-center gap-1.5 border-b px-2">
        <Segmented
          label="Document view"
          value={tab}
          onChange={setTab}
          options={[
            { value: "preview", label: "Original" },
            { value: "text", label: "Extracted text" },
          ]}
        />
        <Button
          variant="ghost"
          size="icon-xs"
          className="ml-auto"
          aria-label="Hide resume"
          title="Hide resume"
          onClick={() => set({ docOpen: false })}
        >
          <PanelLeftClose className="size-4" />
        </Button>
      </div>
      <div className="flex shrink-0 items-center gap-2 border-b px-2.5 py-1 text-xs text-muted-foreground">
        <span className="uppercase">{doc.kind}</span>
        <span className="whitespace-nowrap">{fmtSize(doc.size)}</span>
        <span className="ml-auto flex items-center gap-1">
          {doc.answer ? (
            <span className="inline-flex items-center gap-1 text-good">
              <KeyRound className="size-3" />
              Has answer key
            </span>
          ) : (
            <Tip text="Uploads have no answer key, so models are compared with each other instead.">
              <span tabIndex={0}>No answer key</span>
            </Tip>
          )}
          <FileInput>
            {(browse) => (
              <Button
                variant="ghost"
                size="icon-xs"
                title="Replace"
                aria-label="Replace document"
                onClick={browse}
              >
                <RefreshCw />
              </Button>
            )}
          </FileInput>
          <Button
            variant="ghost"
            size="icon-xs"
            title="Remove"
            aria-label="Remove document"
            onClick={clearSource}
          >
            <Trash2 />
          </Button>
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {tab === "text" ? (
          <TextView text={doc.text} find={focus?.find ?? null} />
        ) : doc.kind === "pdf" ? (
          <PdfView
            key={doc.url}
            url={doc.url}
            find={focus?.find ?? null}
            text={doc.text}
            showText={() => setTab("text")}
          />
        ) : (
          <DocxView key={doc.url} url={doc.url} find={focus?.find ?? null} />
        )}
      </div>
    </section>
  )
}

function useReveal(find: SourceQuery | null, ready: unknown) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelector("mark, [data-hit]")?.scrollIntoView({ block: "center" })
  }, [find, ready])
  return ref
}

function TextView({ text, find }: { text: string; find: SourceQuery | null }) {
  const ref = useReveal(find, text)
  return (
    <div ref={ref} className="p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
      <Marked text={text} find={find} />
    </div>
  )
}

interface Page {
  width: number
  height: number
  canvas: HTMLCanvasElement
  items: { str: string; x: number; y: number; w: number; h: number }[]
}

/** The PDF drawn page by page, with the picked value boxed where its words sit. */
function PdfView({
  url,
  find,
  text,
  showText,
}: {
  url: string
  find: SourceQuery | null
  text: string
  showText: () => void
}) {
  const [pages, setPages] = useState<Page[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    const task = pdfjs.getDocument({ url })
    void (async () => {
      try {
        const pdf = await task.promise
        const out: Page[] = []
        for (let n = 1; n <= pdf.numPages; n++) {
          const page = await pdf.getPage(n)
          const view = page.getViewport({ scale: 1 })
          const big = page.getViewport({ scale: 2 })
          const canvas = document.createElement("canvas")
          canvas.width = big.width
          canvas.height = big.height
          canvas.className = "block w-full"
          await page.render({ canvas, viewport: big }).promise
          const { items } = await page.getTextContent()
          out.push({
            width: view.width,
            height: view.height,
            canvas,
            items: items.flatMap((i) =>
              "str" in i && i.str.trim()
                ? [
                    {
                      str: i.str,
                      x: i.transform[4],
                      y: view.height - i.transform[5] - i.height * 0.85,
                      w: i.width,
                      h: i.height * 1.15,
                    },
                  ]
                : [],
            ),
          })
        }
        if (live) setPages(out)
      } catch {
        if (live) setFailed(true)
      }
    })()
    return () => {
      live = false
      void task.destroy()
    }
  }, [url])
  const ref = useReveal(find, pages)
  if (failed)
    return (
      <p className="p-4 text-xs text-muted-foreground">
        The preview could not be drawn. The extracted text still works.
      </p>
    )
  if (!pages) return <div className="m-3 aspect-[8.5/11] animate-pulse rounded-sm bg-accent" />
  const marks = pages.map((page) => hits(page.items, find))
  // The extracted text can include dates cropped by the PDF page boundary.
  const textOnly = find?.date && !marks.some((m) => m.length) && sourcePattern(find).test(text)
  return (
    <div ref={ref} className="space-y-3 p-3">
      {textOnly && (
        <div className="sticky top-0 z-10 rounded-sm border bg-background p-2 text-xs shadow-sm">
          Date not visible in the PDF preview.{" "}
          <button className="font-medium underline" onClick={showText}>
            Show date in extracted text
          </button>
        </div>
      )}
      {pages.map((p, i) => (
        <div key={i} className="relative overflow-hidden rounded-sm bg-white shadow-sm ring-1 ring-border">
          <div
            ref={(el) => {
              if (el && !el.firstChild) el.append(p.canvas)
            }}
          />
          {marks[i].map((r, n) => (
            <span
              key={n}
              data-hit
              className="absolute rounded-[2px] bg-[#ffd84d]/45 ring-1 ring-[#c79200]/70"
              style={{
                left: `${(100 * r.x) / p.width}%`,
                top: `${(100 * r.y) / p.height}%`,
                width: `${(100 * r.w) / p.width}%`,
                height: `${(100 * r.h) / p.height}%`,
              }}
            />
          ))}
        </div>
      ))}
    </div>
  )
}

/** The text runs that spell out `find`, which may cross several runs or lines. */
function hits(items: Page["items"], find: SourceQuery | null) {
  if (!find) return []
  return sourceSpans(
    items.map((i) => i.str),
    find,
    "pdf",
  ).map(({ index, from, to, length }) => {
    const item = items[index]
    return { ...item, x: item.x + (item.w * from) / length, w: (item.w * (to - from)) / length }
  })
}

function DocxView({ url, find }: { url: string; find: SourceQuery | null }) {
  const [html, setHtml] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    docxHtml(url).then(
      (h) => live && setHtml(h),
      () => live && setHtml("<p>The preview could not be drawn. The extracted text still works.</p>"),
    )
    return () => {
      live = false
    }
  }, [url])
  const ref = useReveal(find, html)
  useEffect(() => {
    const root = ref.current
    if (!root || html === null) return
    root.innerHTML = html
    if (!find) return
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    const nodes: Text[] = []
    for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text)
    for (const { index, from, to } of sourceSpans(
      nodes.map((node) => node.data),
      find,
    )) {
      const hit = nodes[index].splitText(from)
      hit.splitText(to - from)
      const mark = document.createElement("mark")
      hit.replaceWith(mark)
      mark.append(hit)
    }
    root.querySelector("mark")?.scrollIntoView({ block: "center" })
  }, [html, find, ref])
  return (
    <div className="p-3">
      <p className="pb-2 text-xs text-muted-foreground">
        Text and structure only. Word's fonts and spacing are not shown.
      </p>
      <div
        ref={ref}
        className="rounded-sm bg-white p-6 text-xs text-[#111] shadow-sm ring-1 ring-border [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:mt-2 [&_h2]:font-semibold [&_mark]:bg-[#ffe48a] [&_p]:my-0.5 [&_table]:w-full [&_td]:pr-3 [&_td]:align-top [&_ul]:list-disc [&_ul]:pl-4"
      />
    </div>
  )
}
