import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen, Briefcase, ChevronLeft, ChevronRight, FlaskConical, FolderPlus, Globe2, GraduationCap, Laptop, Library, Lock, Palette, Search as SearchIcon, Sparkles, Users,
} from 'lucide-react';
import { BookCover, coverVariant } from '../components/covers';
import { SectionTitle } from '../components/kit';
import { api, errorMessage } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useRouter } from '../lib/router';
import { useUser } from '../lib/user';
import type { Assessment, Book, ClassroomSummary, LibraryItem } from '../lib/types';
import { Modal, Spinner, cx, useToast } from '../ui';
import { openRazorpayCheckout } from '../lib/razorpay';

/** Marketplace price pill: free listings, owned copies and prices all read from the API. */
function priceBadge(book: Book): { text: string; tone: 'free' | 'paid' | 'owned' } | undefined {
  if (book.unlocked && book.pricing_type === 'paid') return { text: 'Owned', tone: 'owned' };
  if (book.pricing_type !== 'paid') return { text: 'Free', tone: 'free' };
  const amount = Number(book.price_amount ?? 0);
  return { text: amount > 0 ? book.currency + ' ' + amount : 'Paid', tone: 'paid' };
}

const TOPICS = [
  { label: 'All', icon: Sparkles },
  { label: 'Mathematics', icon: GraduationCap },
  { label: 'Science', icon: FlaskConical },
  { label: 'Languages', icon: Globe2 },
  { label: 'Business', icon: Briefcase },
  { label: 'Computer science', icon: Laptop },
  { label: 'Arts', icon: Palette },
];

type Section = { idx: number; title: string; page_no: number | null; length: number; preview: string };

export default function ExplorePage() {
  const user = useUser();
  const { navigate } = useRouter();
  const [topic, setTopic] = useState('All');
  const [search, setSearch] = useState('');
  const [book, setBook] = useState<Book | null>(null);
  const { notify } = useToast();
  const [busy, setBusy] = useState(false);
  const [unlockNote, setUnlockNote] = useState<string | null>(null);
  const [folderId, setFolderId] = useState('');
  const [newFolder, setNewFolder] = useState('');
  const [libraryFilter, setLibraryFilter] = useState('all');
  // Owner-only marketplace controls: price and AI blurb.
  const [priceType, setPriceType] = useState<'free' | 'paid'>('free');
  const [priceValue, setPriceValue] = useState('0');
  const [descBusy, setDescBusy] = useState(false);

  useEffect(() => {
    if (!book) return;
    setPriceType(book.pricing_type === 'paid' ? 'paid' : 'free');
    setPriceValue(String(book.price_amount ?? 0));
  }, [book?.id]);

  const classrooms = useAsync(() => api.get<{ classrooms: ClassroomSummary[] }>('/api/classrooms'), []);
  // The catalogue endpoint only returns books that were published to this role, so
  // unpublished books never appear here.
  const books = useAsync(() => api.get<{ books: Book[] }>('/api/books/catalog'), []);
  const assessments = useAsync(
    () => user.role === 'student'
      ? api.get<{ assessments: Assessment[] }>('/api/student/assessments')
      : Promise.resolve({ assessments: [] as Assessment[] }),
    [user.role],
  );
  const detail = useAsync(
    () => (book
      ? api.get<{ book: Book; sections: Section[]; locked?: boolean; stats?: { difficulty: Array<{ difficulty: string; n: number }>; questions: number } }>('/api/books/' + book.id)
      : Promise.resolve(null)),
    [book?.id],
  );
  // Personal library (collected books + private folders) for every signed-in role.
  const libraryData = useAsync(() => api.get<{ folders: Array<{ id: string; name: string }>; items: LibraryItem[] }>('/api/library'), []);

  async function unlock(course: Book) {
    setBusy(true);
    setUnlockNote(null);
    try {
      const result = await api.post<{
        unlocked: boolean; checkout?: { provider: 'razorpay' | 'manual'; keyId?: string; orderId?: string; amount: number; currency: string };
        manual?: { reference: string; instructions: string } | null;
      }>('/api/books/' + course.id + '/unlock');
      if (result.unlocked) {
        notify('Book unlocked.', 'success');
        await detail.reload();
        await books.reload();
      } else if (result.manual) {
        setUnlockNote(result.manual.instructions + ' Reference: ' + result.manual.reference);
      } else if (result.checkout?.provider === 'razorpay' && result.checkout.keyId && result.checkout.orderId) {
        await openRazorpayCheckout({
          keyId: result.checkout.keyId,
          orderId: result.checkout.orderId,
          amount: result.checkout.amount,
          currency: result.checkout.currency,
          name: course.title,
          description: 'Unlock this book',
          onPaid: () => {
            notify('Payment received. The book unlocks once the provider confirms it.', 'success');
            void detail.reload();
          },
        });
      }
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function savePricing(course: Book) {
    setBusy(true);
    try {
      await api.patch('/api/books/' + course.id, {
        pricingType: priceType,
        priceAmount: priceType === 'paid' ? Number(priceValue) : 0,
      });
      notify('Marketplace listing updated.', 'success');
      await books.reload();
      await detail.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function generateDescription(course: Book) {
    setDescBusy(true);
    try {
      await api.post('/api/books/' + course.id + '/description');
      notify('Description written. Review it before publishing.', 'success');
      await detail.reload();
      await books.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setDescBusy(false);
    }
  }

  async function saveToLibrary(course: Book) {
    setBusy(true);
    try {
      await api.post('/api/library/items', { bookId: course.id, folderId: folderId || undefined });
      notify('Saved to your library.', 'success');
      await libraryData.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function createFolder() {
    if (!newFolder.trim()) return;
    try {
      await api.post('/api/library/folders', { name: newFolder.trim() });
      setNewFolder('');
      await libraryData.reload();
      notify('Folder created.', 'success');
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  }

  const rooms = classrooms.data?.classrooms ?? [];
  const library = books.data?.books ?? [];
  const courses = assessments.data?.assessments ?? [];

  const matcher = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (text: string) => {
      const byTopic = topic === 'All' || text.toLowerCase().includes(topic.toLowerCase());
      const bySearch = !needle || text.toLowerCase().includes(needle);
      return byTopic && bySearch;
    };
  }, [topic, search]);

  const filteredRooms = rooms.filter(room => matcher(`${room.name} ${room.subject} ${room.description ?? ''}`));
  const filteredBooks = library.filter(course => matcher(`${course.title} ${course.subject} ${course.exam} ${course.grade}`));

  return (
    <div className="pb-28">
      <header className="space-y-4">
        <div className="flex items-center justify-end gap-3">
          {/* The former "Switch catalogue" button had no destination; the topics and
              search below already filter the catalogue, so it was removed. */}
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-soft text-[11px] font-extrabold text-brand">
            {user.name.slice(0, 2).toUpperCase()}
          </span>
        </div>
        <h1 className="text-[34px] font-extrabold leading-none tracking-[-0.04em] sm:text-[40px]">Explore</h1>
        <label className="flex items-center gap-2.5 rounded-2xl bg-white px-3.5 py-3 ring-1 ring-ink/[0.07]">
          <SearchIcon className="h-4 w-4 text-ink-400" aria-hidden />
          <input
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="What do you want to learn?"
            aria-label="Search the catalogue"
            className="w-full bg-transparent text-[15px] outline-none placeholder:text-ink-400"
          />
        </label>
      </header>

      <section className="mt-6">
        <div className="flex items-center justify-between">
          <h2 className="text-[19px] font-extrabold">Topics</h2>
          <button onClick={() => setTopic('All')} className="text-[13px] font-bold text-ink-500">See all</button>
        </div>
        <div className="snap-row -mx-4 mt-3 px-4 sm:-mx-1 sm:px-1">
          {TOPICS.map(item => {
            const active = topic === item.label;
            return (
              <button
                key={item.label}
                onClick={() => setTopic(item.label)}
                aria-pressed={active}
                className={cx(
                  'flex shrink-0 items-center gap-2 rounded-[14px] border bg-white px-3.5 py-3 text-[13px] font-bold transition',
                  active ? 'border-brand text-brand shadow-blue' : 'border-ink/15 text-ink hover:border-ink/30',
                )}
              >
                <item.icon className="h-4 w-4" aria-hidden />
                {item.label}
              </button>
            );
          })}
        </div>
      </section>

      <section className="mt-7">
        <div className="flex items-center justify-between">
          <h2 className="text-[19px] font-extrabold">Your classrooms</h2>
          <button onClick={() => navigate('/classrooms')} className="inline-flex items-center text-[13px] font-bold text-ink-500">
            See all <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
        {classrooms.loading && !classrooms.data ? (
          <Spinner label="Loading classrooms…" />
        ) : filteredRooms.length === 0 ? (
          <div className="mt-3 rounded-xl2 border border-dashed border-ink/15 bg-white/60 p-5 text-sm text-ink-500">
            No classrooms match this filter yet.
          </div>
        ) : (
          <div className="snap-row -mx-4 mt-3 px-4 sm:-mx-1 sm:px-1">
            {filteredRooms.map((room, index) => (
              <button
                key={room.id}
                onClick={() => navigate('/classrooms/' + room.id)}
                className="group w-[210px] shrink-0 text-left"
              >
                <span
                  className={cx(
                    'flex h-[116px] items-end rounded-xl2 p-3 text-white',
                    index % 3 === 0 && 'bg-gradient-to-br from-[#0B57FF] to-[#0639A6]',
                    index % 3 === 1 && 'bg-gradient-to-br from-[#7A3FF2] to-[#3B1B8C]',
                    index % 3 === 2 && 'bg-gradient-to-br from-[#0F9D58] to-[#075E36]',
                  )}
                >
                  <BookOpen className="h-7 w-7 opacity-90" aria-hidden />
                </span>
                <p className="mt-2 line-clamp-2 text-[15px] font-bold leading-snug text-ink">{room.name}</p>
                <p className="text-[12px] text-ink-500">{room.subject || 'General'} · {room.students} students</p>
                <p className="text-[12px] font-semibold text-ink-400">{room.materials} materials · {room.tests} assessments</p>
              </button>
            ))}
          </div>
        )}
      </section>

      {library.length > 0 && (
        <section className="mt-7">
          <SectionTitle title="Study library" subtitle={user.role === 'student' ? 'Books your teachers published' : 'Published by the platform and your peers'} />
          {books.loading && !books.data ? (
            <Spinner />
          ) : (
            <div className="snap-row -mx-4 mt-3 px-4 sm:-mx-1 sm:px-1">
              {filteredBooks.map((course, index) => (
                <button key={course.id} onClick={() => { setBook(course); setUnlockNote(null); }} className="w-[152px] shrink-0 text-left">
                  <BookCover
                    title={course.title}
                    eyebrow={course.subject}
                    footer={`${course.section_count} sections`}
                    variant={coverVariant(index + 1)}
                    badge={priceBadge(course)?.text}
                    badgeTone={priceBadge(course)?.tone}
                  />
                  <p className="mt-2 line-clamp-2 text-[13px] font-bold leading-snug">{course.title}</p>
                  <p className="text-[11px] text-ink-500">{course.subject} · {course.grade}</p>
                  <p className="text-[11px] font-semibold text-ink-400">{course.questions ?? 0} questions</p>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {user.role === 'student' && (
        <section className="mt-7">
          <SectionTitle title="Assigned to you" subtitle="From your classrooms" action="See all" onAction={() => navigate('/assessments')} />
          {courses.length === 0 ? (
            <div className="mt-3 rounded-xl2 border border-dashed border-ink/15 bg-white/60 p-5 text-sm text-ink-500">
              Nothing assigned yet. Your teacher&apos;s assessments appear here.
            </div>
          ) : (
            <div className="snap-row -mx-4 mt-3 px-4 sm:-mx-1 sm:px-1">
              {courses.slice(0, 8).map((course, index) => (
                <button key={course.id} onClick={() => navigate('/assessments')} className="w-[210px] shrink-0 rounded-xl2 bg-white p-3 text-left shadow-card">
                  <BookCover
                    title={course.title}
                    eyebrow={course.classroom}
                    footer={`${course.questionCount} questions · ${course.durationMinutes} min`}
                    variant={coverVariant(index)}
                    className="w-full"
                  />
                  <p className="mt-2 line-clamp-2 text-[13px] font-bold leading-snug">{course.title}</p>
                  <p className="text-[11px] text-ink-500">{course.phase === 'live' ? 'Open now' : course.phase === 'scheduled' ? 'Scheduled' : 'Closed'}</p>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="mt-7">
        <SectionTitle title="My library" subtitle="Books you collected, organised in your own folders" />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            onClick={() => setLibraryFilter('all')}
            aria-pressed={libraryFilter === 'all'}
            className={cx('rounded-[10px] border px-3 py-1.5 text-[12px] font-bold', libraryFilter === 'all' ? 'border-brand text-brand' : 'border-ink/15 text-ink-500')}
          >
            All
          </button>
          {(libraryData.data?.folders ?? []).map(folder => (
            <button
              key={folder.id}
              onClick={() => setLibraryFilter(folder.id)}
              aria-pressed={libraryFilter === folder.id}
              className={cx('rounded-[10px] border px-3 py-1.5 text-[12px] font-bold', libraryFilter === folder.id ? 'border-brand text-brand' : 'border-ink/15 text-ink-500')}
            >
              {folder.name}
            </button>
          ))}
          <div className="ml-auto flex items-center gap-1.5">
            <input
              value={newFolder}
              onChange={event => setNewFolder(event.target.value)}
              placeholder="New folder"
              aria-label="New library folder"
              className="h-8 w-[132px] rounded-[10px] border border-ink/15 bg-white px-2 text-[12px] outline-none focus:border-brand"
            />
            <button onClick={() => void createFolder()} className="btn btn-sm" aria-label="Create folder">
              <FolderPlus className="h-3.5 w-3.5" aria-hidden /> Add
            </button>
          </div>
        </div>
        {(() => {
          const items = (libraryData.data?.items ?? []).filter(item => libraryFilter === 'all' || item.folder_id === libraryFilter);
          if (!items.length) {
            return (
              <div className="mt-3 rounded-xl2 border border-dashed border-ink/15 bg-white/60 p-5 text-sm text-ink-500">
                Nothing saved yet. Open any book in the catalogue and choose “Save to library”.
              </div>
            );
          }
          return (
            <div className="snap-row -mx-4 mt-3 px-4 sm:-mx-1 sm:px-1">
              {items.map((item, index) => (
                <button
                  key={item.id}
                  onClick={() => setBook({ id: item.book_id, material_id: null, title: item.title, subject: item.subject, exam: item.exam, grade: item.grade, language: item.language, section_count: item.section_count, created_at: item.created_at, pricing_type: item.pricing_type, price_amount: Number(item.price_amount), currency: item.currency, description: item.description, unlocked: true })}
                  className="w-[152px] shrink-0 text-left"
                >
                  <BookCover
                    title={item.title}
                    eyebrow={item.subject || item.owner}
                    footer={item.folder_id ? (libraryData.data?.folders.find(folder => folder.id === item.folder_id)?.name ?? '') : 'Unfiled'}
                    variant={coverVariant(index + 1)}
                    badge={priceBadge({ pricing_type: item.pricing_type, price_amount: Number(item.price_amount), currency: item.currency, unlocked: true } as Book)?.text}
                    badgeTone="owned"
                  />
                  <p className="mt-2 line-clamp-2 text-[13px] font-bold leading-snug">{item.title}</p>
                  <p className="text-[11px] text-ink-500">{item.owner}</p>
                </button>
              ))}
            </div>
          );
        })()}
      </section>

      <section className="mt-7">
        <SectionTitle title="Learning paths" subtitle="Structured routes through a subject" />
        <div className="snap-row -mx-4 mt-3 px-4 sm:-mx-1 sm:px-1">
          {[
            { title: 'Exam readiness', blurb: 'Practise, review, then test', tone: 'from-[#FF7A1A] to-[#B33F00]', icon: GraduationCap },
            { title: 'Daily reading', blurb: 'Ten minutes, every day', tone: 'from-[#0B57FF] to-[#062C86]', icon: Library },
            { title: 'Study circles', blurb: 'Learn with your classroom', tone: 'from-[#0F9D58] to-[#05512F]', icon: Users },
          ].map(path => (
            <button
              key={path.title}
              onClick={() => navigate('/tools')}
              className={cx('relative flex h-[132px] w-[230px] shrink-0 flex-col justify-end overflow-hidden rounded-xl2 bg-gradient-to-br p-4 text-left text-white', path.tone)}
            >
              <path.icon className="absolute right-3 top-3 h-9 w-9 opacity-30" aria-hidden />
              <p className="text-[16px] font-extrabold">{path.title}</p>
              <p className="text-[12px] text-white/80">{path.blurb}</p>
            </button>
          ))}
        </div>
      </section>

      <Modal
        open={Boolean(book)}
        onClose={() => setBook(null)}
        wide
        title={book?.title ?? 'Book'}
        footer={book && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {libraryData.data?.items.some(item => item.book_id === book.id) ? (
              <span className="text-[12px] font-semibold text-ink-400">Saved to your library</span>
            ) : (
              <>
                <select
                  aria-label="Library folder"
                  value={folderId}
                  onChange={event => setFolderId(event.target.value)}
                  className="h-9 rounded-[10px] border border-ink/15 bg-white px-2 text-[12px]"
                >
                  <option value="">No folder</option>
                  {(libraryData.data?.folders ?? []).map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
                </select>
                <button onClick={() => void saveToLibrary(book)} disabled={busy} className="btn">Save to library</button>
              </>
            )}
            {user.role !== 'student' && (
              <button onClick={() => navigate('/library')} className="btn btn-primary">Open in the question bank</button>
            )}
            <button onClick={() => setBook(null)} className="btn">Close</button>
          </div>
        )}
      >
        {book && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[15px] font-extrabold">{book.title}</p>
                <p className="text-[12px] font-semibold text-ink-500">{book.subject} · {book.grade}</p>
                <p className="mt-1 text-[12px] text-ink-400">{book.exam} · {book.language}</p>
              </div>
              <BookCover title={book.title} eyebrow={book.subject} variant="gems" compact className="w-[76px] shrink-0" badge={priceBadge(book)?.text} badgeTone={priceBadge(book)?.tone} />
            </div>
            {book.description && (
              <p className="text-[13px] leading-relaxed text-ink-600">{book.description}</p>
            )}
            {(detail.data?.stats?.difficulty.length ?? 0) > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {detail.data!.stats!.difficulty.map(row => (
                  <span key={row.difficulty} className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-ink-500 ring-1 ring-ink/[0.06]">
                    {row.difficulty}: {row.n}
                  </span>
                ))}
                <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-ink-500 ring-1 ring-ink/[0.06]">
                  {detail.data!.stats!.questions} questions in total
                </span>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-paper px-3 py-2.5">
              <span className="text-[13px] font-extrabold text-ink">
                {book.pricing_type === 'paid' ? book.currency + ' ' + Number(book.price_amount ?? 0) : 'Free'}
              </span>
              <span className="text-[12px] text-ink-500">
                {book.unlocked === false ? 'Unlock to read the full text and sections.' : 'You have full access to this book.'}
              </span>
              {book.unlocked === false && (
                <button onClick={() => void unlock(book)} disabled={busy} className="ml-auto btn btn-primary btn-sm">
                  <Lock className="h-3.5 w-3.5" aria-hidden /> Unlock
                </button>
              )}
            </div>
            {unlockNote && <p className="rounded-xl bg-sun/20 px-3 py-2 text-[12px] leading-relaxed text-[#5A4308]">{unlockNote}</p>}
            {(book.owner_id === user.id || user.role === 'admin') && (
              <div className="rounded-xl border border-ink/10 bg-white p-3">
                <p className="text-[12px] font-extrabold text-ink-500">Marketplace listing</p>
                <div className="mt-2 flex flex-wrap items-end gap-2">
                  <label className="text-[11px] font-bold text-ink-500">Access
                    <select value={priceType} onChange={event => setPriceType(event.target.value as 'free' | 'paid')} className="mt-1 block h-8 rounded-[8px] border border-ink/15 bg-white px-2 text-[12px]">
                      <option value="free">Free</option>
                      <option value="paid">Paid</option>
                    </select>
                  </label>
                  {priceType === 'paid' && (
                    <label className="text-[11px] font-bold text-ink-500">Price ({book.currency ?? 'INR'})
                      <input type="number" min={1} value={priceValue} onChange={event => setPriceValue(event.target.value)} className="mt-1 block h-8 w-[100px] rounded-[8px] border border-ink/15 bg-white px-2 text-[12px]" />
                    </label>
                  )}
                  <button onClick={() => void savePricing(book)} disabled={busy} className="btn btn-sm">Save pricing</button>
                  <button onClick={() => void generateDescription(book)} disabled={descBusy} className="btn btn-sm">
                    {descBusy ? 'Writing…' : book.description ? 'Rewrite description' : 'AI description'}
                  </button>
                </div>
              </div>
            )}
            <p className="text-[15px] font-extrabold">Chapters and sections</p>
            {detail.loading && !detail.data ? (
              <Spinner label="Loading sections…" />
            ) : detail.error ? (
              <p className="rounded-xl bg-paper px-3 py-2 text-sm text-ink-500">{detail.error}</p>
            ) : detail.data?.locked ? (
              <p className="rounded-xl border border-dashed border-ink/15 bg-white/60 px-3 py-4 text-[13px] text-ink-500">
                This is a paid book. Unlock it to preview the chapters and read the full text.
              </p>
            ) : (
              <ul className="space-y-2">
                {(detail.data?.sections ?? []).map(section => (
                  <li key={section.idx} className="flex items-start gap-2 rounded-xl border border-ink/[0.07] bg-white px-3.5 py-3">
                    <span className="text-[13px] font-bold text-ink-400">{section.idx + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-semibold leading-snug">{section.title}</p>
                      {section.page_no ? <p className="text-[11px] text-ink-400">Page {section.page_no}</p> : null}
                    </div>
                    <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-ink-300" aria-hidden />
                  </li>
                ))}
              </ul>
            )}
            <button onClick={() => setBook(null)} className="inline-flex items-center gap-1 text-[13px] font-bold text-ink-500">
              <ChevronLeft className="h-4 w-4" aria-hidden /> Back to explore
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}
