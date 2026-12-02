import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { chunkText, headingOf, splitAt } from './chunk';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

export type Section = { title: string; text: string; pageNo?: number };

/**
 * Client-side caps. The authoritative numbers live in `platform_settings` and arrive
 * from `GET /api/limits`; these fallbacks only cover the case where that request fails,
 * so extraction can still run. Nothing here is a business rule.
 */
export type ExtractLimits = {
  maxSections?: number;
  maxSectionChars?: number;
  ocrBatchImages?: number;
  ocrPageScale?: number;
  ocrJpegQuality?: number;
  ocrScanThreshold?: number;
};

const FALLBACK_LIMITS: Required<ExtractLimits> = {
  maxSections: 500,
  maxSectionChars: 11_000,
  ocrBatchImages: 5,
  ocrPageScale: 1.4,
  ocrJpegQuality: 0.78,
  ocrScanThreshold: 0.2,
};

// chunkText, splitAt and headingOf live in ./chunk so they can be tested without pdf.js.

async function ocrPage(page: any, scale: number, quality: number): Promise<string> {
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not prepare the page for OCR.');
  await page.render({ canvasContext: context, viewport }).promise;
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return dataUrl.split(',')[1];
}

export async function extractSections(file: File, onProgress?: (message: string, percent: number) => void, limits?: ExtractLimits): Promise<Section[]> {
  // Clamp the incoming limits so a malformed response cannot produce a zero-length chunk.
  const maxSections = Math.max(1, Math.round(limits?.maxSections ?? FALLBACK_LIMITS.maxSections));
  const maxSectionChars = Math.max(500, Math.round(limits?.maxSectionChars ?? FALLBACK_LIMITS.maxSectionChars));
  const ocrBatchImages = Math.max(1, Math.round(limits?.ocrBatchImages ?? FALLBACK_LIMITS.ocrBatchImages));
  const pageScale = Math.max(0.5, Number(limits?.ocrPageScale ?? FALLBACK_LIMITS.ocrPageScale));
  const jpegQuality = Math.min(1, Math.max(0.3, Number(limits?.ocrJpegQuality ?? FALLBACK_LIMITS.ocrJpegQuality)));
  const scanThreshold = Math.min(1, Math.max(0, Number(limits?.ocrScanThreshold ?? FALLBACK_LIMITS.ocrScanThreshold)));

  const name = file.name.toLowerCase();
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) {
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    if (pdf.numPages > maxSections) {
      throw new Error('This PDF has ' + pdf.numPages + ' pages; the import limit is ' + maxSections + '. Split the file into volumes.');
    }
    const pages: string[] = [];
    let readable = 0;
    for (let pageNo = 1; pageNo <= pdf.numPages; pageNo += 1) {
      const page = await pdf.getPage(pageNo);
      const content = await page.getTextContent();
      const text = content.items.map(item => ('str' in item ? item.str : '')).join(' ').replace(/\s+/g, ' ').trim();
      if (text.length > 20) readable += 1;
      pages.push(text);
      onProgress?.('Reading page ' + pageNo + ' of ' + pdf.numPages, Math.round((pageNo / pdf.numPages) * 60));
    }

    if (readable < Math.max(1, Math.ceil(pdf.numPages * scanThreshold))) {
      onProgress?.('Scanned pages detected — running OCR with your AI provider…', 62);
      const results: string[] = [];
      for (let index = 0; index < pdf.numPages; index += ocrBatchImages) {
        const batch: string[] = [];
        const count = Math.min(ocrBatchImages, pdf.numPages - index);
        for (let offset = 0; offset < count; offset += 1) {
          batch.push(await ocrPage(await pdf.getPage(index + offset + 1), pageScale, jpegQuality));
        }
        try {
          const response = await fetch('/api/ocr', {
            method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ images: batch.map(data => ({ data, mimeType: 'image/jpeg' })) }),
          });
          const payload = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(payload.error ?? 'OCR failed.');
          const pagesOut = (payload.pages ?? []) as string[];
          for (let offset = 0; offset < batch.length; offset += 1) results.push(pagesOut[offset] ?? '');
        } catch (err) {
          throw new Error('This PDF looks scanned and OCR could not read it: ' + (err instanceof Error ? err.message : 'unknown error'));
        }
        const done = Math.min(index + ocrBatchImages, pdf.numPages);
        onProgress?.('OCR saved pages ' + done + ' of ' + pdf.numPages, 62 + Math.round((done / pdf.numPages) * 35));
      }
      // OCR text can be longer than one section, so split it instead of truncating.
      const sections: Section[] = [];
      results.forEach((text, index) => {
        const parts = splitAt(text, maxSectionChars);
        if (!parts.length) {
          sections.push({ title: 'Page ' + (index + 1), text: '[no text detected]', pageNo: index + 1 });
          return;
        }
        parts.forEach((part, partIndex) => sections.push({
          title: partIndex === 0 ? 'Page ' + (index + 1) : 'Page ' + (index + 1) + ' (cont.)',
          text: part, pageNo: index + 1,
        }));
      });
      return sections.slice(0, maxSections);
    }

    const sections: Section[] = [];
    pages.forEach((text, index) => {
      // A single PDF page is often longer than the section cap; split rather than slice.
      splitAt(text, maxSectionChars).forEach((part, partIndex) => sections.push({
        title: partIndex === 0 ? headingOf(text, 'Page ' + (index + 1)) : 'Page ' + (index + 1) + ' (cont.)',
        text: part, pageNo: index + 1,
      }));
    });
    const nonEmpty = sections.filter(section => section.text.trim().length > 20);
    return (nonEmpty.length ? nonEmpty : sections).slice(0, maxSections);
  }

  if (name.endsWith('.docx') || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    onProgress?.('Reading the DOCX document…', 40);
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return chunkText(result.value, file.name.replace(/\.[^.]+$/, ''), maxSectionChars).slice(0, maxSections);
  }
  if (file.type === 'text/plain' || name.endsWith('.txt') || name.endsWith('.md')) {
    onProgress?.('Reading the text file…', 50);
    return chunkText(await file.text(), file.name.replace(/\.[^.]+$/, ''), maxSectionChars).slice(0, maxSections);
  }
  throw new Error('Supported formats: PDF, DOCX, TXT and Markdown.');
}
