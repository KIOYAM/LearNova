import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

export type Section = { title: string; text: string; pageNo?: number };

const MAX_SECTIONS = 500;
const MAX_SECTION_CHARS = 11_000;

function headingOf(text: string, fallback: string): string {
  const line = text.split('\n').map(value => value.trim()).find(Boolean);
  if (line && line.length >= 3 && line.length <= 80 && !/[.!?]$/.test(line)) return line;
  return fallback;
}

function chunkText(text: string, fallbackTitle: string): Section[] {
  const paragraphs = text.split(/\n{2,}/).map(value => value.trim()).filter(Boolean);
  const sections: Section[] = [];
  let buffer = '';
  const flush = () => {
    if (!buffer.trim()) return;
    sections.push({ title: headingOf(buffer, fallbackTitle + ' ' + (sections.length + 1)), text: buffer.slice(0, MAX_SECTION_CHARS) });
    buffer = '';
  };
  for (const paragraph of paragraphs.length ? paragraphs : [text]) {
    if ((buffer + '\n\n' + paragraph).length > MAX_SECTION_CHARS) flush();
    buffer = buffer ? buffer + '\n\n' + paragraph : paragraph;
  }
  flush();
  return sections.length ? sections : [{ title: fallbackTitle, text }];
}

async function ocrPage(page: any): Promise<string> {
  const viewport = page.getViewport({ scale: 1.4 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not prepare the page for OCR.');
  await page.render({ canvasContext: context, viewport }).promise;
  const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
  return dataUrl.split(',')[1];
}

export async function extractSections(file: File, onProgress?: (message: string, percent: number) => void): Promise<Section[]> {
  const name = file.name.toLowerCase();
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) {
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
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
    if (readable < Math.max(1, Math.ceil(pdf.numPages * 0.2))) {
      onProgress?.('Scanned pages detected — running OCR with your AI provider…', 62);
      const results: string[] = [];
      for (let index = 0; index < pdf.numPages; index += 5) {
        const batch: string[] = [];
        for (let offset = index; offset < Math.min(index + 5, pdf.numPages); offset += 1) {
          batch.push(await ocrPage(await pdf.getPage(offset + 1)));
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
        onProgress?.('OCR saved pages ' + Math.min(index + 5, pdf.numPages) + ' of ' + pdf.numPages, 62 + Math.round((Math.min(index + 5, pdf.numPages) / pdf.numPages) * 35));
      }
      return results.map((text, index) => ({ title: 'Page ' + (index + 1), text: text || '[no text detected]', pageNo: index + 1 })).slice(0, MAX_SECTIONS);
    }
    const sections: Section[] = pages.map((text, index) => ({ title: headingOf(text, 'Page ' + (index + 1)), text, pageNo: index + 1 }));
    const nonEmpty = sections.filter(section => section.text.trim().length > 20);
    return (nonEmpty.length ? nonEmpty : sections).slice(0, MAX_SECTIONS);
  }
  if (name.endsWith('.docx') || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    onProgress?.('Reading the DOCX document…', 40);
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return chunkText(result.value, file.name.replace(/\.[^.]+$/, '')).slice(0, MAX_SECTIONS);
  }
  if (file.type === 'text/plain' || name.endsWith('.txt') || name.endsWith('.md')) {
    onProgress?.('Reading the text file…', 50);
    return chunkText(await file.text(), file.name.replace(/\.[^.]+$/, '')).slice(0, MAX_SECTIONS);
  }
  throw new Error('Supported formats: PDF, DOCX, TXT and Markdown.');
}
