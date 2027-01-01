/** Browser rendering only. The API extracts the comparison text. */
import * as pdfjs from "pdfjs-dist"
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url"

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
export { pdfjs }

const TAGS = new Set([
  "P",
  "H1",
  "H2",
  "H3",
  "H4",
  "UL",
  "OL",
  "LI",
  "STRONG",
  "EM",
  "TABLE",
  "TBODY",
  "THEAD",
  "TR",
  "TD",
  "TH",
  "BR",
  "SPAN",
])

/** A DOCX as plain formatted HTML: known tags only, no attributes, so an upload can run nothing. */
export async function docxHtml(url: string): Promise<string> {
  const mammoth = await import("mammoth")
  const { value } = await mammoth.convertToHtml({ arrayBuffer: await (await fetch(url)).arrayBuffer() })
  const doc = new DOMParser().parseFromString(value, "text/html")
  const clean = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE)
      return (node.textContent ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
    if (!(node instanceof HTMLElement)) return ""
    const inner = [...node.childNodes].map(clean).join("")
    if (node.tagName === "BR") return "<br>\n"
    if (["SCRIPT", "STYLE", "IMG"].includes(node.tagName)) return ""
    if (!TAGS.has(node.tagName)) return inner
    // Keep adjacent Word paragraphs distinct when searching across inline runs.
    const tag = node.tagName.toLowerCase()
    const boundary = /^(p|h[1-4]|li|td|th)$/.test(tag) ? "\n" : ""
    return `<${tag}>${inner}</${tag}>${boundary}`
  }
  return [...doc.body.childNodes].map(clean).join("")
}
