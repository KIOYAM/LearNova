/**
 * Dependency-free text chunking used by book import.
 *
 * It lives in its own module (instead of inside extract.ts) so the data-preservation
 * behaviour can be exercised directly without pulling in pdf.js or mammoth.
 */

export type ChunkSection = { title: string; text: string; pageNo?: number };

/** Uses the first short, punctuation-free line as a heading, otherwise the fallback. */
export function headingOf(text: string, fallback: string): string {
  const line = text.split('\n').map(value => value.trim()).find(Boolean);
  if (line && line.length >= 3 && line.length <= 80 && !/[.!?]$/.test(line)) return line;
  return fallback;
}

/**
 * Splits text into pieces no longer than `maxChars` without dropping anything.
 * A word boundary near the limit is preferred so sentences are not cut mid-word; a hard
 * cut is used only when no usable boundary exists (for example one unbroken token).
 */
export function splitAt(text: string, maxChars: number): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];
  const parts: string[] = [];
  let rest = clean;
  while (rest.length > maxChars) {
    let cut = rest.lastIndexOf(' ', maxChars);
    if (cut < Math.floor(maxChars * 0.4)) cut = maxChars;
    const head = rest.slice(0, cut).trim();
    if (head) parts.push(head);
    rest = rest.slice(cut).trimStart();
  }
  if (rest) parts.push(rest);
  return parts;
}

/**
 * Paragraph-aware chunking that keeps every character.
 *
 * The previous implementation flushed only when the *next* paragraph overflowed and then
 * called `buffer.slice(0, MAX_SECTION_CHARS)`, silently discarding the tail of any single
 * long paragraph (a 1,000,000-character document kept 11,000). Long paragraphs are now
 * split first, and each buffer is flushed at the cap instead of being truncated.
 */
export function chunkText(text: string, fallbackTitle: string, maxChars: number): ChunkSection[] {
  const paragraphs = text.split(/\n{2,}/).map(value => value.trim()).filter(Boolean);
  const pieces = paragraphs.length ? paragraphs : splitAt(text, maxChars);
  const sections: ChunkSection[] = [];
  let buffer = '';

  const flush = () => {
    if (!buffer.trim()) return;
    const chunk = buffer.trim();
    sections.push({ title: headingOf(chunk, fallbackTitle + ' ' + (sections.length + 1)), text: chunk });
    buffer = '';
  };

  for (const paragraph of pieces) {
    for (const part of splitAt(paragraph, maxChars)) {
      if (buffer && buffer.length + 2 + part.length > maxChars) flush();
      buffer = buffer ? buffer + '\n\n' + part : part;
      if (buffer.length >= maxChars) flush();
    }
  }
  flush();
  return sections.length ? sections : [{ title: fallbackTitle, text }];
}
