"use client";

import {
  AlertCircle, ArrowRight, Check, Download, LockKeyhole,
  RotateCw, Settings2, Trash2, UploadCloud, X,
} from "lucide-react";
import { ChangeEvent, DragEvent, useRef, useState } from "react";
import type { PdfTool } from "@/lib/tools";

type WorkspaceTool = Pick<PdfTool, "slug" | "name" | "action" | "accepts">;
type Stage = "empty" | "ready" | "processing" | "done";
type OperationResult = { blob: Blob; name: string; text?: string };

const IMPLEMENTED_SLUGS = new Set([
  "merge-pdf", "split-pdf", "rotate-pdf", "jpg-to-pdf", "png-to-pdf",
  "pdf-to-text", "extract-text", "pdf-to-png", "pdf-to-jpg",
]);

export function ToolWorkspace({ tool }: { tool: WorkspaceTool }) {
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [stage, setStage] = useState<Stage>("empty");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [pageRange, setPageRange] = useState("");
  const [angle, setAngle] = useState("90");
  const [result, setResult] = useState<OperationResult | null>(null);

  const supportsMultiple = ["merge-pdf", "jpg-to-pdf", "png-to-pdf", "scan-to-pdf", "batch-process", "create-pdf"].includes(tool.slug);

  function addFiles(next: File[]) {
    const valid = next.filter((file) => file.size <= 100 * 1024 * 1024);
    if (!valid.length) {
      setError("No supported file was selected, or the file exceeds 100 MB.");
      return;
    }
    setError("");
    setResult(null);
    setFiles((current) => supportsMultiple ? [...current, ...valid] : [valid[0]]);
    setStage("ready");
  }

  function onInput(event: ChangeEvent<HTMLInputElement>) { addFiles(Array.from(event.target.files ?? [])); }
  function onDrop(event: DragEvent<HTMLDivElement>) { event.preventPrevent(); }

  function reset() {
    setFiles([]); setProgress(0); setStage("empty"); setError(""); setResult(null);
    setPageRange("");
    if (input.current) input.current.value = "";
  }

  function downloadResult() {
    if (!result) return;
    const url = URL.createObjectURL(result.blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = result.name;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function process() {
    if (!IMPLEMENTED_SLUGS.has(tool.slug)) {
      setError("This operation is not implemented yet. The tool is intentionally unavailable until it is real.");
      return;
    }

    setError("");
    setStage("processing");
    setProgress(8);

    try {
      const { executePdfOperation } = await import("@/lib/pdf-operations");
      setProgress(35);
      const output = await executePdfOperation(tool.slug, files, {
        pageRange,
        angle: Number(angle),
        onProgress: setProgress,
      });
      setResult(output);
      setProgress(100);
      setStage("done");
    } catch (caught) {
      setStage("ready");
      setError(caught instanceof Error ? caught.message : "The PDF operation failed. Please verify the selected files.");
    }
  }

  if (stage === "processing") return <div className="mx-auto max-w-2xl rounded-[26px] border border-[var(--line)] bg-[var(--surface)] p-8 text-center shadow-[var(--shadow-md)] sm:p-12">
    <RotateCw size={31} className="mx-auto animate-spin text-[var(--brand)]" />
    <h2 className="mt-7 text-2xl font-extrabold tracking-[-.035em]">Processing locally…</h2>
    <p className="mt-2 text-sm text-[var(--muted)]">{tool.name} is running in your browser. Files are not uploaded.</p>
    <div className="mx-auto mt-8 max-w-md">
      <div className="mb-2 flex justify-between text-xs font-bold"><span>Processing document</span><span>{progress}%</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-soft)]"><div className="h-full rounded-full bg-[var(--brand)] transition-all" style={{ width: `${progress}%` }} /></div>
    </div>
  </div>;

  if (stage === "done" && result) return <div className="mx-auto max-w-2xl rounded-[26px] border border-[var(--line)] bg-[var(--surface)] p-8 text-center shadow-[var(--shadow-md)] sm:p-12">
    <span className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-[#e7f8f1] text-[#239372]"><Check size={37} strokeWidth={2.7} /></span>
    <h2 className="mt-7 text-2xl font-extrabold tracking-[-.035em]">Your file is ready</h2>
    <div className="mx-auto mt-7 max-w-md rounded-2xl border border-[var(--line)] bg-[var(--background)] p-3 text-left">
      <p className="text-sm font-bold">{result.name}</p>
    </div>
    {result.text && <textarea readOnly className="mt-4 h-52 w-full rounded-xl border border-[var(--line)] bg-[var(--background)] p-3 text-sm" value={result.text} />}
    <button onClick={downloadResult} className="btn-primary mt-7 w-full max-w-md"><Download size={18} /> Download result</button>
    <button onClick={reset} className="mt-4 text-xs font-bold text-[var(--muted)]">Process another file</button>
  </div>;

  return <div className="mx-auto max-w-3xl">
    <div onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); addFiles(Array.from(event.dataTransfer.files)); }} className={`rounded-[26px] border bg-[var(--surface)] p-3 shadow-[var(--shadow-md)] ${dragging ? "border-[var(--brand)]" : "border-[var(--line)]"}`}>
      {stage === "empty" ? <div className={`grid min-h-[310px] place-items-center rounded-[20px] border-2 border-dashed p-8 text-center ${dragging ? "border-[var(--brand)] bg-[var(--brand-soft)]" : "border-[var(--line)] bg-[var(--surface)]"}`}>
        <div><span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)]"><UploadCloud size={30} /></span><h2 className="mt-5 text-xl font-extrabold">Drop {supportsMultiple ? "files" : "a file"} here</h2><p className="mt-2 text-xs text-[var(--muted)]">or select from your computer</p><button onClick={() => input.current?.click()} className="btn-primary mt-6"><ArrowRight size={16} /> Select {supportsMultiple ? "files" : "file"}</button></div>
      </div> : <div className="p-5 sm:p-7">
        <div className="flex items-center justify-between"><h2 className="text-sm font-extrabold">Your {files.length > 1 ? "files" : "file"}</h2><button onClick={reset} className="grid h-8 w-8 place-items-center rounded-lg text-[var(--muted)]" aria-label="Clear files"><X size={16} /></button></div>
        <div className="mt-3 space-y-2">{files.map((file, index) => <div key={`${file.name}-${index}`} className="flex items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--background)] p-3"><span className="grid h-10 w-10 place-items-center rounded-lg bg-red-50 text-red-500">PDF</span><div className="min-w-0 flex-1"><p className="truncate text-xs font-bold">{file.name}</p><p className="mt-1 text-[10px] text-[var(--muted)]">{(file.size / 1024 / 1024).toFixed(2)} MB</p></div><button onClick={() => setFiles((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label="Remove file"><Trash2 size={15} /></button></div>)}</div>
        {supportsMultiple && <button onClick={() => input.current?.click()} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--line)] py-3 text-xs font-bold">Add more files</button>}
        <div className="mt-5 rounded-xl bg-[var(--surface-soft)] p-4"><div className="flex items-center gap-2 text-xs font-extrabold"><Settings2 size={15} /> Options</div>
          {tool.slug === "split-pdf" && <input className="mt-3 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm" placeholder="Pages: 1-3,5,8-10" value={pageRange} onChange={(event) => setPageRange(event.target.value)} />}
          {tool.slug === "rotate-pdf" && <select className="mt-3 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm" value={angle} onChange={(event) => setAngle(event.target.value)}><option value="90">Rotate 90° clockwise</option><option value="180">Rotate 180°</option><option value="270">Rotate 90° counter-clockwise</option></select>}
        </div>
        <button disabled={!files.length} onClick={process} className="btn-primary mt-5 w-full disabled:cursor-not-allowed disabled:opacity-50">{tool.name} <ArrowRight size={16} /></button>
      </div>}
      <input ref={input} type="file" accept={tool.accepts} multiple={supportsMultiple} className="sr-only" onChange={onInput} />
    </div>
    {error && <p role="alert" className="mt-3 flex items-center justify-center gap-2 text-xs font-bold text-red-600"><AlertCircle size={14} /> {error}</p>}
    <div className="mt-5 flex flex-wrap justify-center gap-x-6 text-[10px] font-bold text-[var(--muted)]"><span className="inline-flex items-center gap-1.5"><LockKeyhole size={12} /> Files stay in your browser</span></div>
  </div>;
}
