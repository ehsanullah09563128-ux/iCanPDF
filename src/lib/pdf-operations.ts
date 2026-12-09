import { degrees, PDFDocument } from "pdf-lib";

export type OperationOptions = {
  pageRange?: string;
  angle?: number;
  onProgress?: (progress: number) => void;
};

export type OperationResult = {
  blob: Blob;
  name: string;
  text?: string;
};

function parsePageRange(input: string, pageCount: number): number[] {
  if (!input.trim()) return Array.from({ length: pageCount }, (_, index) => index);

  const selected = new Set<number>();
  for (const part of input.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if (/^\d+$/.test(trimmed)) {
      const page = Number(trimmed) - 1;
      if (page >= 0 && page < pageCount) selected.add(page);
      continue;
    }
    const match = trimmed.match(/^([0-9]+)\s*-\s*([0-9]+)$/);
    if (!match) throw new Error(`Invalid page range: "${trimmed}"`);
    const start = Number(match[1]);
    const end = Number(match[2]);
    if (start < 1 || end < start || end > pageCount) throw new Error(`Page range must be between 1 and ${pageCount}.`);
    for (let page = start - 1; page < end; page += 1) selected.add(page);
  }
  if (!selected.size) throw new Error("No valid pages were selected.");
  return [...selected].sort((a, b) => a - b);
}

async function loadPdf(file: File): Promise<PDFDocument> {
  if (file.type && file.type !== "application/pdf") throw new Error(`${file.name} is not a PDF file.`);
  return PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
}

async function mergePdfs(files: File[], onProgress?: (progress: number) => void): Promise<OperationResult> {
  if (files.length < 2) throw new Error("Select at least two PDF files to merge.");
  const output = await PDFDocument.create();
  for (let index = 0; index < files.length; index += 1) {
    const source = await loadPdf(files[index]);
    const copied = await output.copyPages(source, source.getPageIndices());
    copied.forEach((page) => output.addPage(page));
    onProgress?.(35 + Math.round(((index + 1) / files.length) * 55));
  }
  const bytes = await output.save();
  return { blob: new Blob([bytes], { type: "application/pdf" }), name: "merged-document.pdf" };
}

async function splitPdf(file: File, pageRange: string, onProgress?: (progress: number) => void): Promise<OperationResult> {
  const source = await loadPdf(file);
  const pages = parsePageRange(pageRange, source.getPageCount());
  const output = await PDFDocument.create();
  const copied = await output.copyPages(source, pages);
  copied.forEach((page) => output.addPage(page));
  onProgress?.(85);
  const bytes = await output.save();
  return { blob: new Blob([bytes], { type: "application/pdf" }), name: `${file.name.replace(/\.pdf$/i, "")}-selected-pages.pdf` };
}

async function rotatePdf(file: File, angle: number, onProgress?: (progress: number) => void): Promise<OperationResult> {
  const source = await loadPdf(file);
  const normalized = ([90, 180, 270].includes(angle) ? angle : 90);
  source.getPages().forEach((page) => page.setRotation(degrees(normalized + page.getRotation().angle)));
  onProgress?.(75);
  const bytes = await source.save();
  return { blob: new Blob([bytes], { type: "application/pdf" }), name: `${file.name.replace(/\.pdf$/i, "")}-rotated.pdf` };
}

async function imagesToPdf(files: File[], onProgress?: (progress: number) => void): Promise<OperationResult> {
  if (!files.length) throw new Error("Select at least one image.");
  const output = await PDFDocument.create();
  for (let index = 0; index < files.length; index += 1) {
    const bytes = await files[index].arrayBuffer();
    const image = files[index].type === "image/png"
      ? await output.embedPng(bytes)
      : await output.embedJpg(bytes);
    const page = output.addPage([image.width, image.height]);
    page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
    onProgress?.(35 + Math.round(((index + 1) / files.length) * 55));
  }
  const pdfBytes = await output.save();
  return { blob: new Blob([pdfBytes], { type: "application/pdf" }), name: "images.pdf" };
}

async function extractText(file: File, onProgress?: (progress: number) => void): Promise<OperationResult> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.mjs";
  const document = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const chunks: string[] = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    chunks.push(`Page ${pageNumber}\n${content.items.map((item) => ("str" in item ? item.str : "")).join(" ")}`);
    onProgress?.(35 + Math.round((pageNumber / document.numPages) * 55));
  }
  const text = chunks.join("\n\n");
  return { blob: new Blob([text], { type: "text/plain;charset=utf-8" }), name: `${file.name.replace(/\.pdf$/i, "")}.txt`, text };
}

async function pdfToImages(file: File, format: "png" | "jpg", onProgress?: (progress: number) => void): Promise<OperationResult> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.mjs";
  const document = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;

  const parts = await import("jszip");
  const zip = new parts.default();
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = window.document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas rendering is unavailable in this browser.");
    await page.render({ canvasContext: context, viewport }).promise;
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Could not render page.")), format === "png" ? "image/png" : "image/jpeg", 0.92));
    zip.file(`page-${pageNumber}.${format}`, await blob.arrayBuffer());
    onProgress?.(35 + Math.round((pageNumber / document.numPages) * 55));
  }
  const bytes = await zip.generateAsync({ type: "uint8array" });
  return { blob: new Blob([bytes], { type: "application/zip" }), name: `${file.name.replace(/\.pdf$/i, "")}-${format}-pages.zip` };
}

export async function executePdfOperation(slug: string, files: File[], options: OperationOptions): Promise<OperationResult> {
  if (!files.length) throw new Error("Please select a file.");
  if (slug === "merge-pdf") return mergePdfs(files, options.onProgress);
  if (slug === "split-pdf") return splitPdf(files[0], options.pageRange ?? "", options.onProgress);
  if (slug === "rotate-pdf") return rotatePdf(files[0], options.angle ?? 90, options.onProgress);
  if (slug === "jpg-to-pdf" || slug === "png-to-pdf" || slug === "scan-to-pdf") return imagesToPdf(files, options.onProgress);
  if (slug === "pdf-to-text" || slug === "extract-text") return extractText(files[0], options.onProgress);
  if (slug === "pdf-to-png") return pdfToImages(files[0], "png", options.onProgress);
  if (slug === "pdf-to-jpg") return pdfToImages(files[0], "jpg", options.onProgress);
  throw new Error("This operation is not implemented yet.");
}
