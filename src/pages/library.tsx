import { useEffect, useState } from 'react';
import { BookOpen, Check, FileText, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { extractSections, type Section } from '../lib/extract';
import { useAsync } from '../lib/hooks';
import { useUser } from '../lib/user';
import type { Book, PlatformLimits, Question } from '../lib/types';
import {
  Badge, Button, Card, CardHead, Empty, Field, Input, Modal, ProgressBar, Select, Spinner, Textarea,
  cx, formatDate, useToast,
} from '../ui';

type QuestionDraft = {
  id?: string; type: 'mcq' | 'true_false'; chapter: string; prompt: string; options: string[];
  answer: number; explanation: string; difficulty: string; sourceRef: string;
};

const blankQuestion: QuestionDraft = {
  type: 'mcq', chapter: '', prompt: '', options: ['', '', '', ''], answer: 0, explanation: '', difficulty: 'Medium', sourceRef: '',
};

export default function LibraryPage() {
  const user = useUser();
  const { notify } = useToast();
  const books = useAsync(() => api.get<{ books: Book[] }>('/api/books'), []);
  // Published catalogue (platform books for teachers) and the administrator-managed caps.
  const catalog = useAsync(() => api.get<{ books: Book[] }>('/api/books/catalog'), []);
  const limits = useAsync(() => api.get<PlatformLimits>('/api/limits'), []);
  const [selected, setSelected] = useState<Book | null>(null);
  const detail = useAsync(
    () => selected ? api.get<{ book: Book; sections: Array<{ idx: number; title: string; page_no: number | null; length: number; preview: string }> }>('/api/books/' + selected.id) : Promise.resolve(null),
    [selected?.id],
  );
  const questions = useAsync(
    () => selected ? api.get<{ questions: Question[] }>('/api/questions?bookId=' + selected.id) : Promise.resolve(null),
    [selected?.id],
  );

  const [importing, setImporting] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [sections, setSections] = useState<Section[]>([]);
  const [meta, setMeta] = useState({ title: '', subject: 'Mathematics', exam: 'Personal learning', grade: 'Grade 10', language: 'English' });
  const [progress, setProgress] = useState(0);
  const [progressNote, setProgressNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [genCount, setGenCount] = useState(8);

  // Preselect the administrator-configured batch size once the limits arrive.
  useEffect(() => {
    if (limits.data) setGenCount(limits.data.generation.defaultCount);
  }, [limits.data]);
  const [genDifficulty, setGenDifficulty] = useState('Medium');
  const [genChapter, setGenChapter] = useState(0);
  const [editing, setEditing] = useState<QuestionDraft | null>(null);
  const [showEditor, setShowEditor] = useState(false);

  if (user.role === 'student') {
    return <Empty icon={<BookOpen className="h-8 w-8" />} title="Question authoring is for teachers"
      hint="You can read materials shared with your classrooms from the classroom page. Ask your teacher for access." />;
  }

  async function readFile(next: File) {
    setFile(next);
    setSections([]);
    setProgress(4);
    try {
      // Extraction caps travel with the request so the browser never keeps its own copy.
      const caps = limits.data ? {
        maxSections: limits.data.import.maxSections,
        maxSectionChars: limits.data.import.maxSectionChars,
        ocrBatchImages: limits.data.ocr.batchImages,
        ocrPageScale: limits.data.ocr.pageScale,
        ocrJpegQuality: limits.data.ocr.jpegQuality,
        ocrScanThreshold: limits.data.ocr.scanThreshold,
      } : undefined;
      const extracted = await extractSections(next, (message, percent) => { setProgressNote(message); setProgress(percent); }, caps);
      setSections(extracted);
      setMeta(old => ({ ...old, title: old.title || next.name.replace(/\.[^.]+$/, '') }));
      setProgressNote(extracted.length + ' sections ready to import.');
      setProgress(100);
    } catch (err) {
      notify(errorMessage(err), 'error');
      setProgress(0);
    }
  }

  async function importBook() {
    if (!sections.length) return;
    setBusy(true);
    try {
      await api.post('/api/books', { ...meta, sections });
      notify('Book imported. Generate questions from a section next.', 'success');
      setImporting(false);
      setFile(null);
      setSections([]);
      setProgress(0);
      setProgressNote('');
      await books.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function generate() {
    if (!selected) return;
    setGenerating(true);
    try {
      const result = await api.post<{ questions: Question[] }>('/api/questions/generate', {
        bookId: selected.id, count: genCount, difficulty: genDifficulty, chapterIndex: genChapter,
      });
      notify(result.questions.length + ' draft questions generated. Review and approve them before publishing.', 'success');
      await questions.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setGenerating(false);
    }
  }

  /**
   * Publish / unpublish this book. Students only ever see books published to the
   * `students` audience, and teachers see admin books published to `teachers`.
   */
  async function togglePublish(book: Book, published: boolean, visibility?: string) {
    try {
      const result = await api.post<{ published: boolean; visibility: 'teachers' | 'students' }>('/api/books/' + book.id + '/publish', {
        published,
        visibility: visibility ?? book.visibility,
      });
      notify(result.published ? 'Published to ' + result.visibility + '.' : 'Book unpublished.', 'success');
      // Keep the open detail panel in sync with the saved state.
      setSelected(current => current && current.id === book.id
        ? { ...current, publish_status: result.published ? 'published' : 'draft', visibility: result.visibility }
        : current);
      await books.reload();
      await catalog.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  }

  async function setStatus(question: Question, status: 'approved' | 'rejected' | 'draft') {
    try {
      await api.patch('/api/questions/' + question.id, { status });
      await questions.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  }

  async function saveQuestion() {
    if (!editing) return;
    setBusy(true);
    try {
      const payload = {
        type: editing.type,
        chapter: editing.chapter,
        prompt: editing.prompt,
        options: editing.type === 'true_false' ? ['True', 'False'] : editing.options,
        answer: editing.answer,
        explanation: editing.explanation,
        difficulty: editing.difficulty,
        sourceRef: editing.sourceRef,
        bookId: selected?.id ?? null,
      };
      if (editing.id) await api.patch('/api/questions/' + editing.id, payload);
      else await api.post('/api/questions', payload);
      notify(editing.id ? 'Question updated.' : 'Question added to the bank.', 'success');
      setShowEditor(false);
      setEditing(null);
      await questions.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  const list = questions.data?.questions ?? [];
  const drafts = list.filter(question => question.status === 'draft');

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-400">Authoring</p>
          <h1 className="mt-1 text-3xl">Question bank</h1>
          <p className="mt-1 text-sm text-ink-500">Import books, generate grounded questions and approve them before they reach an assessment.</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => { setEditing({ ...blankQuestion, chapter: selected?.title ?? '' }); setShowEditor(true); }}><Plus className="h-4 w-4" aria-hidden /> Custom question</Button>
          <Button variant="primary" onClick={() => setImporting(true)}><FileText className="h-4 w-4" aria-hidden /> Import book</Button>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <Card className="overflow-hidden">
          <CardHead title="Books" subtitle={(books.data?.books.length ?? 0) + ' imported'} />
          <div className="max-h-[60vh] overflow-y-auto scroll-thin p-2">
            {books.loading && !books.data ? <Spinner /> : (books.data?.books.length ?? 0) === 0 ? (
              <p className="px-2 py-6 text-sm text-ink-400">Import a PDF, DOCX, TXT or Markdown book to begin.</p>
            ) : books.data!.books.map(book => (
              <button key={book.id} onClick={() => { setSelected(book); setGenChapter(0); }}
                className={cx('mb-1 w-full rounded-lg border p-2.5 text-left transition', selected?.id === book.id ? 'border-brand bg-brand-soft' : 'border-transparent hover:border-ink/15 hover:bg-paper')}>
                <p className="truncate text-sm font-semibold">{book.title}</p>
                <p className="text-[11px] text-ink-400">{book.section_count} sections · {book.questions ?? 0} questions{book.approved ? ' · ' + book.approved + ' approved' : ''}</p>
                {book.publish_status === 'published' && (
                  <Badge tone="good" className="mt-1">Published to {book.visibility}</Badge>
                )}
              </button>
            ))}

            {(catalog.data?.books.length ?? 0) > 0 && (
              <div className="mt-2 border-t border-ink/[0.06] pt-2">
                <p className="px-2 pb-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-ink-400">Published catalogue</p>
                {catalog.data!.books.map(book => (
                  <button key={book.id} onClick={() => { setSelected(book); setGenChapter(0); }}
                    className={cx('mb-1 w-full rounded-lg border p-2.5 text-left transition', selected?.id === book.id ? 'border-brand bg-brand-soft' : 'border-transparent hover:border-ink/15 hover:bg-paper')}>
                    <p className="truncate text-sm font-semibold">{book.title}</p>
                    <p className="truncate text-[11px] text-ink-400">{book.owner ?? 'Learnova'} · {book.section_count} sections</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </Card>

        <div className="space-y-4">
          {!selected ? (
            <Empty icon={<BookOpen className="h-8 w-8" />} title="Choose a book" hint="Select a book to review its sections, generate questions and manage approvals." />
          ) : (
            <>
              <Card>
                <CardHead title={selected.title}
                  subtitle={selected.subject + ' · ' + selected.section_count + ' sections · imported ' + formatDate(selected.created_at, false) + (selected.publish_status === 'published' ? ' · published to ' + selected.visibility : ' · unpublished')}
                  action={<div className="flex flex-wrap items-center gap-1.5">
                    {selected.owner && selected.owner !== user.name && (
                      <span className="text-[11px] font-semibold text-ink-400">by {selected.owner}</span>
                    )}
                    <Select aria-label="Publish audience" value={selected.visibility ?? 'students'} className="h-8 w-auto py-1 text-xs"
                      onChange={event => void togglePublish(selected, true, event.target.value)}>
                      <option value="students">Students</option>
                      <option value="teachers">Teachers</option>
                    </Select>
                    <Button size="sm" variant={selected.publish_status === 'published' ? 'danger' : 'primary'}
                      onClick={() => void togglePublish(selected, selected.publish_status !== 'published')}>
                      {selected.publish_status === 'published'
                        ? <><X className="h-3.5 w-3.5" aria-hidden /> Unpublish</>
                        : <><Check className="h-3.5 w-3.5" aria-hidden /> Publish</>}
                    </Button>
                    <Button size="sm" variant="primary" loading={generating} onClick={generate}><Sparkles className="h-3.5 w-3.5" aria-hidden /> Generate</Button>
                  </div>} />
                <div className="grid gap-3 p-4 sm:grid-cols-3 sm:p-5">
                  <Field label="Questions to generate" htmlFor="gen-count" hint="Range set by the platform administrator.">
                    <Input id="gen-count" type="number" min={limits.data?.generation.min ?? 3} max={limits.data?.generation.max ?? 20} value={genCount} onChange={event => setGenCount(Number(event.target.value))} />
                  </Field>
                  <Field label="Difficulty" htmlFor="gen-diff">
                    <Select id="gen-diff" value={genDifficulty} onChange={event => setGenDifficulty(event.target.value)}>
                      {['Easy', 'Medium', 'Hard'].map(level => <option key={level}>{level}</option>)}
                    </Select>
                  </Field>
                  <Field label="Source section" htmlFor="gen-chapter">
                    <Select id="gen-chapter" value={genChapter} onChange={event => setGenChapter(Number(event.target.value))}>
                      {(detail.data?.sections ?? []).map(section => <option key={section.idx} value={section.idx}>{section.idx + 1}. {section.title}</option>)}
                    </Select>
                  </Field>
                </div>
                {drafts.length > 0 && (
                  <p className="mx-4 mb-3 rounded-lg bg-accent-soft px-3 py-2 text-xs text-accent sm:mx-5">{drafts.length} generated draft{drafts.length > 1 ? 's' : ''} waiting for review. Students never see drafts.</p>
                )}
              </Card>

              <Card>
                <CardHead title="Questions" subtitle={list.length + ' in this book'} action={<Button size="sm" onClick={() => { setEditing({ ...blankQuestion, chapter: selected.title }); setShowEditor(true); }}>Add custom</Button>} />
                <div className="p-4 sm:p-5">
                  {questions.loading && !questions.data ? <Spinner /> : list.length === 0 ? (
                    <p className="text-sm text-ink-400">No questions yet. Generate a batch or add a custom question.</p>
                  ) : (
                    <ul className="space-y-2">
                      {list.map(question => (
                        <li key={question.id} className="rounded-lg border border-ink/10 p-3">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium">{question.prompt}</p>
                              <p className="mt-1 text-[11px] text-ink-400">{question.chapter} · {question.difficulty} · {question.sourceRef || 'no source reference'}</p>
                              <p className="mt-1 text-xs text-good">Answer: {question.options[question.answer]}</p>
                            </div>
                            <Badge tone={question.status === 'approved' ? 'good' : question.status === 'rejected' ? 'bad' : 'warn'}>{question.status}</Badge>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1">
                            {question.status !== 'approved' && <Button size="sm" variant="primary" onClick={() => void setStatus(question, 'approved')}><Check className="h-3.5 w-3.5" aria-hidden /> Approve</Button>}
                            {question.status !== 'rejected' && <Button size="sm" onClick={() => void setStatus(question, 'rejected')}><X className="h-3.5 w-3.5" aria-hidden /> Reject</Button>}
                            <Button size="sm" onClick={() => {
                              setEditing({
                                id: question.id, type: question.type, chapter: question.chapter, prompt: question.prompt,
                                options: question.options, answer: question.answer, explanation: question.explanation,
                                difficulty: question.difficulty, sourceRef: question.sourceRef,
                              });
                              setShowEditor(true);
                            }}>Edit</Button>
                            <Button size="sm" variant="danger" onClick={async () => {
                              if (!window.confirm('Delete this question?')) return;
                              try { await api.delete('/api/questions/' + question.id); await questions.reload(); }
                              catch (err) { notify(errorMessage(err), 'error'); }
                            }}><Trash2 className="h-3.5 w-3.5" aria-hidden /></Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Card>

              <Card>
                <CardHead title="Sections" subtitle="Source text used for grounded generation" />
                <div className="max-h-72 overflow-y-auto scroll-thin p-4 sm:p-5">
                  {(detail.data?.sections ?? []).length === 0 ? <p className="text-sm text-ink-400">No sections.</p> : (
                    <ul className="space-y-2">
                      {detail.data!.sections.map(section => (
                        <li key={section.idx} className="rounded-lg border border-ink/10 p-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-sm font-medium">{section.idx + 1}. {section.title}</p>
                            <span className="shrink-0 text-[11px] text-ink-400">{section.length} chars{section.page_no ? ' · page ' + section.page_no : ''}</span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs text-ink-500">{section.preview}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Card>
            </>
          )}
        </div>
      </div>

      <Modal open={importing} onClose={() => setImporting(false)} title="Import a book" wide
        footer={<><Button onClick={() => setImporting(false)}>Cancel</Button><Button variant="primary" loading={busy} onClick={importBook} disabled={!sections.length || !meta.title.trim()}>Import {sections.length ? sections.length + ' sections' : ''}</Button></>}>
        <div className="space-y-3">
          <Field label="Source file" htmlFor="book-file" hint="PDF (digital or scanned), DOCX, TXT or Markdown. Scanned PDFs use your AI provider for OCR.">
            <Input id="book-file" type="file" accept=".pdf,.docx,.txt,.md" onChange={event => { const next = event.target.files?.[0]; if (next) void readFile(next); }} />
          </Field>
          {progress > 0 && (
            <div>
              <ProgressBar value={progress} label="Extraction progress" />
              <p className="mt-1 text-xs text-ink-500">{progressNote}</p>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Book title" htmlFor="book-title"><Input id="book-title" value={meta.title} onChange={event => setMeta(old => ({ ...old, title: event.target.value }))} placeholder="Algebra Basics" /></Field>
            <Field label="Subject" htmlFor="book-subject"><Input id="book-subject" value={meta.subject} onChange={event => setMeta(old => ({ ...old, subject: event.target.value }))} /></Field>
            <Field label="Exam / goal" htmlFor="book-exam"><Input id="book-exam" value={meta.exam} onChange={event => setMeta(old => ({ ...old, exam: event.target.value }))} /></Field>
            <Field label="Grade" htmlFor="book-grade"><Input id="book-grade" value={meta.grade} onChange={event => setMeta(old => ({ ...old, grade: event.target.value }))} /></Field>
          </div>
          {file && <p className="text-xs text-ink-400">{file.name} · {sections.length} sections extracted and ready.</p>}
        </div>
      </Modal>

      <Modal open={showEditor} onClose={() => setShowEditor(false)} title={editing?.id ? 'Edit question' : 'Custom question'} wide
        footer={<><Button onClick={() => setShowEditor(false)}>Cancel</Button><Button variant="primary" loading={busy} onClick={saveQuestion} disabled={!editing?.prompt.trim()}>Save question</Button></>}>
        {editing && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Type" htmlFor="q-type">
                <Select id="q-type" value={editing.type} onChange={event => {
                  const type = event.target.value as 'mcq' | 'true_false';
                  setEditing(old => old ? { ...old, type, options: type === 'true_false' ? ['True', 'False'] : old.options.length === 4 ? old.options : ['', '', '', ''], answer: 0 } : old);
                }}>
                  <option value="mcq">Multiple choice</option>
                  <option value="true_false">True / False</option>
                </Select>
              </Field>
              <Field label="Difficulty" htmlFor="q-difficulty">
                <Select id="q-difficulty" value={editing.difficulty} onChange={event => setEditing(old => old ? { ...old, difficulty: event.target.value } : old)}>
                  {['Easy', 'Medium', 'Hard'].map(level => <option key={level}>{level}</option>)}
                </Select>
              </Field>
              <Field label="Chapter / topic" htmlFor="q-chapter"><Input id="q-chapter" value={editing.chapter} onChange={event => setEditing(old => old ? { ...old, chapter: event.target.value } : old)} /></Field>
            </div>
            <Field label="Question" htmlFor="q-prompt"><Textarea id="q-prompt" value={editing.prompt} onChange={event => setEditing(old => old ? { ...old, prompt: event.target.value } : old)} /></Field>
            <div className="space-y-2">
              {editing.options.map((option, index) => (
                <div key={index} className="flex items-center gap-2">
                  <input type="radio" name="q-answer" checked={editing.answer === index} onChange={() => setEditing(old => old ? { ...old, answer: index } : old)} aria-label={'Mark option ' + (index + 1) + ' correct'} className="h-4 w-4" />
                  <Input value={option} disabled={editing.type === 'true_false'}
                    onChange={event => setEditing(old => old ? { ...old, options: old.options.map((value, i) => i === index ? event.target.value : value) } : old)}
                    placeholder={'Option ' + String.fromCharCode(65 + index)} aria-label={'Option ' + String.fromCharCode(65 + index)} />
                </div>
              ))}
            </div>
            <Field label="Explanation" htmlFor="q-explanation"><Textarea id="q-explanation" value={editing.explanation} onChange={event => setEditing(old => old ? { ...old, explanation: event.target.value } : old)} /></Field>
            <Field label="Source reference" htmlFor="q-source"><Input id="q-source" value={editing.sourceRef} onChange={event => setEditing(old => old ? { ...old, sourceRef: event.target.value } : old)} placeholder="Section title or page" /></Field>
          </div>
        )}
      </Modal>
    </div>
  );
}
