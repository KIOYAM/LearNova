import { useEffect, useMemo, useState } from 'react';
import { api, auth, image, notifications } from '@appdeploy/client';
import mammoth from 'mammoth';
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Brain,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  CloudUpload,
  FileText,
  Filter,
  Flame,
  GraduationCap,
  LayoutDashboard,
  Library,
  ListChecks,
  LogOut,
  Menu,
  MessageCircle,
  WandSparkles,
  Plus,
  Search,
  Settings,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

type User = { userId: string; email?: string; name?: string };
type Profile = {
  name: string;
  grade: string;
  exam: string;
  language: string;
  subjects: string[];
};
type Book = {
  id: string;
  title: string;
  subject: string;
  exam: string;
  grade: string;
  language: string;
  text: string;
  chapters: string[];
  createdAt: string;
};
type Question = {
  id: string;
  chapter: string;
  question: string;
  options: string[];
  answer: number;
  explanation: string;
  difficulty: string;
  sourceRef?: string;
  skill?: string;
  batchId?: string;
  createdAt?: string;
};
type Attempt = {
  id: string;
  bookId: string;
  title: string;
  total: number;
  correct: number;
  accuracy: number;
  difficulty: string;
  createdAt: string;
  chapterBreakdown?: Record<string, { total: number; correct: number }>;
  questionIds?: string[];
};
type Screen =
  | 'overview'
  | 'library'
  | 'practice'
  | 'analytics'
  | 'tutor'
  | 'coach'
  | 'review'
  | 'settings'
  | 'onboarding';

const blankProfile: Profile = {
  name: '',
  grade: '',
  exam: 'TNPSC Group IV',
  language: 'English',
  subjects: ['General Science'],
};
const providerLabels: Record<string, string> = {
  managed: 'AppDeploy managed AI',
  gemini: 'Google Gemini',
  openai: 'OpenAI',
  grok: 'xAI Grok',
  claude: 'Anthropic Claude',
};
const nav = [
  { id: 'overview' as Screen, label: 'Overview', icon: LayoutDashboard },
  { id: 'library' as Screen, label: 'My library', icon: Library },
  { id: 'practice' as Screen, label: 'Practice', icon: Brain },
  { id: 'analytics' as Screen, label: 'Analytics', icon: Activity },
  { id: 'tutor' as Screen, label: 'AI Tutor', icon: MessageCircle },
  { id: 'coach' as Screen, label: 'Study Coach', icon: WandSparkles },
  { id: 'review' as Screen, label: 'Smart review', icon: CalendarClock },
  { id: 'settings' as Screen, label: 'Settings', icon: Settings },
];

async function extractText(file: File, onProgress?: (message: string, percent: number) => void): Promise<string> {
  const name = file.name.toLowerCase();
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) {
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const pages: string[] = [];
    let readablePages = 0;
    for (let pageNo = 1; pageNo <= pdf.numPages; pageNo += 1) {
      const page = await pdf.getPage(pageNo);
      const content = await page.getTextContent();
      const text = content.items.map(item => ('str' in item ? item.str : '')).join(' ').trim();
      if (text) readablePages += 1;
      pages.push('[Page ' + pageNo + ']\n' + text);
    }
    if (readablePages < Math.max(1, Math.ceil(pdf.numPages * 0.2))) {
      const fingerprint = [file.name, file.size, file.lastModified, pdf.numPages].join('|');
      const started = await api.post('/api/ocr/start', { fingerprint, fileName: file.name, pageCount: pdf.numPages });
      const jobId = started.data.jobId as string;
      let nextPage = Number(started.data.nextPage) || 1;
      const batchCount = Math.ceil(pdf.numPages / 5);
      const ocrPages: string[] = [];
      for (let batchIndex = 0; batchIndex < batchCount; batchIndex += 1) {
        const firstPage = batchIndex * 5 + 1;
        const lastPage = Math.min(firstPage + 4, pdf.numPages);
        if (firstPage < nextPage) {
          const saved = await api.get('/api/ocr/result?jobId=' + encodeURIComponent(jobId) + '&batchIndex=' + batchIndex);
          ocrPages.push(saved.data.text as string);
          onProgress?.('Restoring saved OCR pages…', Math.round(lastPage / pdf.numPages * 100));
          continue;
        }
        const images: Array<{ data: string; mimeType: string }> = [];
        for (let pageNo = firstPage; pageNo <= lastPage; pageNo += 1) {
          const page = await pdf.getPage(pageNo);
          const viewport = page.getViewport({ scale: 1.2 });
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Could not prepare a scanned page for OCR.');
          await page.render({ canvasContext: context, viewport }).promise;
          const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('Could not render scanned page.')), 'image/jpeg', 0.76));
          const prepared = await image.resizeIfNeeded(blob);
          images.push({ data: prepared.data, mimeType: prepared.mimeType });
        }
        let savedBatch = false;
        for (let attempt = 0; attempt < 3 && !savedBatch; attempt += 1) {
          try {
            const result = await api.post('/api/ocr/batch', { jobId, firstPage, images });
            nextPage = Number(result.data.nextPage);
            savedBatch = true;
          } catch (batchError) {
            const state = await api.get('/api/ocr/status?jobId=' + encodeURIComponent(jobId));
            nextPage = Number(state.data.nextPage) || firstPage;
            if (nextPage > firstPage) savedBatch = true;
            else if (attempt === 2) throw batchError;
          }
        }
        const saved = await api.get('/api/ocr/result?jobId=' + encodeURIComponent(jobId) + '&batchIndex=' + batchIndex);
        ocrPages.push(saved.data.text as string);
        onProgress?.('OCR checkpoint saved: pages ' + firstPage + '–' + lastPage + ' of ' + pdf.numPages, Math.round(lastPage / pdf.numPages * 100));
      }
      return ocrPages.join('\n\n');
    }
    if (readablePages < Math.max(1, Math.ceil(pdf.numPages * 0.2))) {
      
      const ocrPages: string[] = [];
      for (let first = 1; first <= pdf.numPages; first += 5) {
        const images: Array<{ data: string; mimeType: string }> = [];
        for (let pageNo = first; pageNo <= Math.min(first + 4, pdf.numPages); pageNo += 1) {
          const page = await pdf.getPage(pageNo);
          const viewport = page.getViewport({ scale: 1.2 });
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Could not prepare a scanned page for OCR.');
          await page.render({ canvasContext: context, viewport }).promise;
          const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('Could not render scanned page.')), 'image/jpeg', 0.76));
          const prepared = await image.resizeIfNeeded(blob);
          images.push({ data: prepared.data, mimeType: prepared.mimeType });
        }
        const result = await api.post('/api/ocr', { images });
        (result.data.pages as string[]).forEach((text, index) => ocrPages.push('[Page ' + (first + index) + ']\n' + text));
      }
      return ocrPages.join('\n\n');
    }
    return pages.join('\n\n');
  }
  if (name.endsWith('.docx') || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    return (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
  }
  if (file.type === 'text/plain' || name.endsWith('.txt') || name.endsWith('.md')) return file.text();
  throw new Error('Supported formats: PDF, DOCX, TXT and Markdown.');
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [screen, setScreen] = useState<Screen>('overview');
  const [profile, setProfile] = useState<Profile>(blankProfile);
  const [books, setBooks] = useState<Book[]>([]);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [activeBook, setActiveBook] = useState<Book | null>(null);  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [range, setRange] = useState(10);
  const [difficulty, setDifficulty] = useState('Medium');
  const [chapterIndex, setChapterIndex] = useState(-1);
  const [bookModal, setBookModal] = useState(false);
  const [bookTitle, setBookTitle] = useState('');
  const [subject, setSubject] = useState('General Science');
  const [exam, setExam] = useState('TNPSC Group IV');
  const [grade, setGrade] = useState('Not applicable');
  const [bookLanguage, setBookLanguage] = useState('English');
  const [bookText, setBookText] = useState('');
  const [importJobId, setImportJobId] = useState('');
  const [importProgress, setImportProgress] = useState(0);
  const [aiProvider, setAiProvider] = useState('managed');
  const [aiModel, setAiModel] = useState('');
  const [aiKey, setAiKey] = useState('');
  const [aiInfo, setAiInfo] = useState<{ provider?: string; hasKey: boolean; keyProvider: string | null; keyLast4: string | null; keyLast4ByProvider?: Record<string, string>; vaultReady: boolean; defaultModels: Record<string, string>; configuredProviders?: string[]; models?: Record<string, string> } | null>(null);
  const [aiStatus, setAiStatus] = useState('');
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [reminder, setReminder] = useState('Daily');
  const [reminderTime, setReminderTime] = useState('19:00');
  const [pushEnabled, setPushEnabled] = useState(false);
  const [reviews, setReviews] = useState<Array<Question & { id: string; dueAt: string; repetitions: number; intervalDays: number }>>([]);
  const [reviewRevealed, setReviewRevealed] = useState(false);
  const [lastAchievement, setLastAchievement] = useState<{ kind: string; title: string; detail: string; score?: number } | null>(null);
  const [lastShareId, setLastShareId] = useState('');
  const [mobileNav, setMobileNav] = useState(false);
  const [testTitle, setTestTitle] = useState('Chapter practice');
  const [selectedQuestions, setSelectedQuestions] = useState<Question[]>([]);
  const [savedQuestions, setSavedQuestions] = useState<Question[]>([]);
  const [tutorPrompt, setTutorPrompt] = useState('');
  const [tutorMessages, setTutorMessages] = useState<Array<{ role: 'user' | 'assistant'; content: string }>>([]);
  const [coachPlan, setCoachPlan] = useState<{ headline: string; encouragement: string; missions: Array<{ id: string; title: string; bookId: string; chapter: string; task: string; minutes: number; difficulty: string; reason: string; goal: string; status: string }> } | null>(null);

  useEffect(() => {
    auth
      .getUser()      .then(async current => {
        setUser(current as User | null);
        setAuthReady(true);
        if (current) await loadData();
      })
      .catch(() => setAuthReady(true));
  }, []);

  async function loadData() {
    try {
      const result = await api.get('/api/data');
      setProfile(result.data.profile ?? blankProfile);
      setBooks(result.data.books ?? []);
      setAttempts(result.data.attempts ?? []);
      void loadAiSettings();
      void loadReviews();
      void loadCoachMissions();
      void loadReminderSettings();
    } catch (err) {
      setNotice(
        'Could not load your saved learning data. Please refresh and try again.'
      );
    }
  }
  async function loadReviews() {
    try { const result = await api.get('/api/reviews'); setReviews(result.data.reviews ?? []); }
    catch { setReviews([]); }
  }
  async function loadCoachMissions() {
    try {
      const result = await api.get('/api/missions');
      const missions = result.data.missions ?? [];
      if (missions.length) setCoachPlan({ headline: 'Your saved study missions', encouragement: 'Your progress is saved across sessions.', missions });
    } catch { /* The coach can still generate a fresh plan. */ }
  }
  async function loadReminderSettings() {
    try {
      const result = await api.get('/api/reminders');
      setReminder(result.data.frequency ?? 'Daily');
      setReminderTime(result.data.time ?? '19:00');
      setPushEnabled(Boolean(result.data.pushEnabled));
    } catch { /* Keep local defaults until settings are available. */ }
  }
  async function loadAiSettings() {
    try {
      const result = await api.get('/api/ai/settings');
      setAiInfo(result.data);
      setAiProvider(result.data.provider ?? 'managed');
      setAiModel(result.data.model ?? '');
    } catch {
      setAiStatus('Could not load AI settings.');
    }
  }
  async function saveAiSettings() {
    setBusy(true);
    setAiStatus('');
    try {
      await api.put('/api/ai/settings', { provider: aiProvider, model: aiModel, apiKey: aiKey });
      setAiKey('');
      await loadAiSettings();
      setAiStatus('AI settings saved. Press Test connection to confirm they work.');
    } catch (err) {
      setAiStatus(err instanceof Error ? err.message : 'AI settings could not be saved.');
    } finally {
      setBusy(false);
    }
  }
  async function testAi() {
    setBusy(true);
    setAiStatus('Testing the connection…');
    try {
      const result = await api.post('/api/ai/test', {});
      setAiStatus('Connection works ✓ (' + (providerLabels[result.data.provider] ?? result.data.provider) + ')');
    } catch (err) {
      setAiStatus(err instanceof Error ? err.message : 'The connection test failed.');
    } finally {
      setBusy(false);
    }
  }
  async function removeAiKey() {
    setBusy(true);
    try {
      await api.delete('/api/ai/settings', { provider: aiProvider });
      setAiKey('');
      await loadAiSettings();
      setAiStatus('Your saved key was removed. Managed AI is active.');
    } catch (err) {
      setAiStatus(err instanceof Error ? err.message : 'Could not remove the key.');
    } finally {
      setBusy(false);
    }
  }
  async function saveReminderSettings(nextPushEnabled = pushEnabled) {
    setBusy(true);
    try {
      await api.put('/api/reminders', { frequency: reminder, time: reminderTime, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata', pushEnabled: nextPushEnabled });
      setPushEnabled(nextPushEnabled);
      setNotice('Your reminder schedule has been saved.');
    } catch (err) { setNotice(err instanceof Error ? err.message : 'Reminder settings could not be saved.'); }
    finally { setBusy(false); }
  }
  async function enablePushNotifications() {
    setBusy(true);
    try {
      await notifications.subscribe();
      await api.put('/api/reminders', { frequency: reminder, time: reminderTime, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata', pushEnabled: true });
      setPushEnabled(true);
      setNotice('Study notifications are enabled on this device.');
    } catch (err) { setNotice(err instanceof Error ? err.message : 'Notifications could not be enabled.'); }
    finally { setBusy(false); }
  }
  async function answerReview(quality: number) {
    const current = reviews[0];
    if (!current) return;
    setBusy(true);
    try { await api.post('/api/reviews/answer', { reviewId: current.id, quality }); setReviewRevealed(false); await loadReviews(); }
    catch (err) { setNotice(err instanceof Error ? err.message : 'Your review rating could not be saved.'); }
    finally { setBusy(false); }
  }
  async function completeMission(missionId: string) {
    setBusy(true);
    try {
      const result = await api.post('/api/missions/' + encodeURIComponent(missionId) + '/complete', {});
      setCoachPlan(old => old ? { ...old, missions: old.missions.map(item => item.id === missionId ? { ...item, status: 'completed' } : item) } : old);
      setLastAchievement({ kind: 'mission', title: result.data.mission.title, detail: 'Completed a Learnova study mission: ' + result.data.mission.title });
      setNotice('Mission completed and saved to your learning history.');
    } catch (err) { setNotice(err instanceof Error ? err.message : 'Mission completion could not be saved.'); }
    finally { setBusy(false); }
  }
  async function shareAchievement(payload = lastAchievement) {
    if (!payload) return;
    try {
      const result = await api.post('/api/achievements/share', payload);
      const url = window.location.origin + result.data.path;
      setLastShareId(result.data.id);
      if (navigator.share) await navigator.share({ title: payload.title, text: payload.detail, url });
      else if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(url); setNotice('Public achievement link copied. Anyone with the link can view it.'); }
      else setNotice('Share link: ' + url);
    } catch (err) { setNotice(err instanceof Error ? err.message : 'The achievement link could not be created.'); }
  }
  async function revokeShare() {
    if (!lastShareId) return;
    try { await api.delete('/api/achievements/share/' + encodeURIComponent(lastShareId)); setLastShareId(''); setNotice('The public achievement link has been revoked.'); }
    catch (err) { setNotice(err instanceof Error ? err.message : 'The share link could not be revoked.'); }
  }
  async function signIn() {
    try {
      await auth.signInWithRedirect();
    } catch (err) {
      setNotice(
        err instanceof Error
          ? err.message
          : 'Sign-in could not start. Please retry.'
      );
    }
  }

  async function saveProfile(next: Profile) {
    setBusy(true);
    try {
      await api.put('/api/profile', next);
      setProfile(next);
      setScreen('overview');
      setNotice('Your learning profile has been saved.');
    } catch {
      setNotice('Profile could not be saved. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleFile(file?: File) {
    if (!file) return;
    setBusy(true);
    setNotice('Reading your document…');
    try {
      const text = await extractText(file, (message, percent) => { setImportProgress(percent); setNotice(message + ' (' + percent + '%)'); });
      if (!text.trim())
        throw new Error(
          'No selectable text was found. Scanned PDFs need OCR before they can be used.'
        );
      setBookText(text);
      setFileName(file.name);
      if (!bookTitle) setBookTitle(file.name.replace(/\.[^.]+$/, ''));
      setNotice(
        'Document text extracted. Add the subject and exam, then import the book.'
      );
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : 'Could not read this file.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function importBook() {
    if (!bookTitle.trim() || !subject.trim() || !bookText.trim()) {
      setNotice('Add a book title, subject and a supported PDF, DOCX, TXT or Markdown file first.');
      return;
    }
    setBusy(true);
    try {
      let jobId = importJobId;
      let nextIndex = 0;
      const startJob = async () => {
        const started = await api.post('/api/books/import-start', {
          title: bookTitle, subject, exam, grade, language: bookLanguage,
          totalCharacters: bookText.length,
        });
        jobId = started.data.jobId as string;
        nextIndex = 0;
        setImportJobId(jobId);
      };
      if (!jobId) {
        await startJob();
      } else {
        try {
          const state = await api.get('/api/books/import-status?jobId=' + encodeURIComponent(jobId));
          nextIndex = Number(state.data.nextIndex) || 0;
        } catch {
          // The saved job no longer exists (for example after an earlier failed import): start a fresh one.
          await startJob();
        }
      }
      const sections: string[] = [];
      for (let offset = 0; offset < bookText.length; offset += 8500) sections.push(bookText.slice(offset, offset + 8500));
      const total = sections.length;
      setImportProgress(Math.round(nextIndex / Math.max(total, 1) * 100));
      while (nextIndex < total) {
        const before = nextIndex;
        const batch = sections.slice(nextIndex, nextIndex + 8);
        const result = await api.post('/api/books/import-batch', { jobId, startIndex: nextIndex, sections: batch });
        nextIndex = Number(result.data.nextIndex);
        if (!(nextIndex > before)) throw new Error('Import stopped making progress.');
        setImportProgress(Math.round(nextIndex / total * 100));
        setNotice('Importing and saving book sections… ' + Math.round(nextIndex / total * 100) + '% complete. Your progress is checkpointed.');
      }
      const completed = await api.post('/api/books/import-finish', { jobId });
      const book = completed.data.book as Book;
      setBooks(old => [book, ...old.filter(item => item.id !== book.id)]);
      setBookModal(false);
      setBookTitle('');
      setBookText('');
      setFileName('');
      setImportJobId('');
      setImportProgress(0);
      setNotice('Book imported successfully. All saved sections are ready for chapter-wise learning.');
    } catch (err) {
      setNotice((err instanceof Error ? err.message : 'Book import paused.') + ' Your saved batches are retained. Press Import again to resume.');
    } finally {
      setBusy(false);
    }
  }

  async function loadBookQuestions(book: Book) {
    setActiveBook(book);
    setScreen('practice');
    try {
      const result = await api.get('/api/books/' + encodeURIComponent(book.id) + '/questions');
      setSavedQuestions(result.data.questions ?? []);
    } catch (err) {
      setSavedQuestions([]);
      setNotice(err instanceof Error ? err.message : 'Saved questions could not be loaded.');
    }
  }

  async function openAttempt(item: Attempt) {
    const book = books.find(candidate => candidate.id === item.bookId);
    if (!book) { setNotice('The book linked to this test is no longer in your library.'); return; }
    setBusy(true);
    try {
      const result = await api.get('/api/books/' + encodeURIComponent(book.id) + '/questions');
      const allQuestions = (result.data.questions ?? []) as Question[];
      const testQuestions = item.questionIds?.length ? allQuestions.filter(question => item.questionIds?.includes(question.id)) : allQuestions;
      setActiveBook(book);
      setSavedQuestions(allQuestions);
      setSelectedQuestions(testQuestions);
      setAnswers({});
      setTestTitle(item.title + ' · saved test review');
      setScreen('practice');
      setNotice(item.questionIds?.length ? 'Opened the exact questions from this completed test. You can attempt them again.' : 'This older test predates exact question links; showing the saved questions from its book.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'This test could not be reopened.');
    } finally { setBusy(false); }
  }

  async function generate(book: Book, mode: 'questions' | 'summary', append = false) {
    setBusy(true);
    setActiveBook(book);
    setNotice(
      mode === 'questions'
        ? 'Analysing chapters and building your question set…'
        : 'Extracting key points…'
    );
    try {
      const result = await api.post('/api/generate', {
        bookId: book.id,
        mode,
        difficulty,
        count: range,
        language: book.language,
        chapterIndex: chapterIndex >= 0 ? chapterIndex : undefined,
      });
      if (mode === 'questions') {
        const generated = (result.data.questions ?? []) as Question[];
        setQuestions(generated);
        setSelectedQuestions(old => append ? [...old, ...generated] : generated);
        setTestTitle(old => append ? old : book.title + ' · ' + difficulty + ' practice');
        if (!append) setAnswers({});
        setSavedQuestions(old => [...old, ...generated]);
        setScreen('practice');
        setNotice(append ? generated.length + ' new questions added. Your existing answers are preserved.' : generated.length + ' questions saved as a reusable question batch.');
      } else {
        setNotice((result.data.keyPoints ?? []).join('\n• '));
      }
    } catch (err) {
      setNotice(
        err instanceof Error
          ? err.message
          : 'AI generation failed. Please retry.'
      );
    } finally {      setBusy(false);
    }
  }

  async function submitTest() {
    if (!activeBook || !selectedQuestions.length) return;
    setBusy(true);
    const correct = selectedQuestions.filter(
      q => answers[q.id] === q.answer
    ).length;
    const accuracy = Math.round((correct / selectedQuestions.length) * 100);
    try {
      const result = await api.post('/api/attempts', {
        bookId: activeBook.id,
        title: testTitle,
        total: selectedQuestions.length,
        correct,
        accuracy,
        difficulty,
        questionIds: selectedQuestions.map(q => q.id),
        answers,
      });
      setAttempts(old => [result.data.attempt, ...old]);
      setLastAchievement({ kind: 'test', title: testTitle, detail: 'Scored ' + result.data.attempt.correct + '/' + result.data.attempt.total + ' correct with ' + result.data.attempt.accuracy + '% accuracy in Learnova.', score: result.data.attempt.accuracy });
      await loadReviews();
      setNotice('Great work! ' + result.data.attempt.correct + '/' + result.data.attempt.total + ' correct · ' + result.data.attempt.accuracy + '% accuracy · +' + result.data.xpEarned + ' XP. Your next mission is waiting in Study Coach.');
      setScreen('analytics');
    } catch {
      setNotice('Your result could not be saved. Please submit again.');
    } finally {
      setBusy(false);
    }
  }

  async function askTutor() {
    if (!tutorPrompt.trim()) return;
    const question = tutorPrompt.trim();
    const history = [...tutorMessages, { role: 'user' as const, content: question }];
    setTutorMessages(history);
    setTutorPrompt('');
    setBusy(true);
    try {
      const result = await api.post('/api/tutor', { prompt: question, language: profile.language || 'English', history: history.slice(-8) });
      setTutorMessages(old => [...old, { role: 'assistant', content: result.data.reply }]);
    } catch (err) {
      setTutorMessages(old => [...old, { role: 'assistant', content: err instanceof Error ? err.message : 'The tutor could not answer. Please retry.' }]);
    } finally { setBusy(false); }
  }
  async function loadCoachPlan() {
    setBusy(true);
    try {
      const result = await api.post('/api/coach', {});
      setCoachPlan(result.data);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Your study plan could not be created yet.');
    } finally { setBusy(false); }
  }
  const totalQuestions = attempts.reduce((sum, item) => sum + item.total, 0);
  const totalCorrect = attempts.reduce((sum, item) => sum + item.correct, 0);
  const accuracy = totalQuestions
    ? Math.round((totalCorrect / totalQuestions) * 100)
    : 0;
  const filteredBooks = useMemo(
    () =>
      books.filter(book =>
        book.title.toLowerCase().includes(search.toLowerCase())
      ),    [books, search]
  );

  const publicAchievementId = window.location.pathname.match(/^\/achievement\/([a-f0-9]{40})$/)?.[1];
  if (publicAchievementId) return <PublicAchievement id={publicAchievementId} />;

  if (!authReady)
    return (
      <div className="boot">
        <div className="brand-mark">
          <Brain size={24} />
        </div>
        <span>Preparing your learning space…</span>
      </div>
    );
  if (!user)
    return (
      <main className="login-shell">
        <div className="login-art">
          <div className="login-brand">
            <div className="brand-mark">
              <Brain size={25} />
            </div>
            <span>Learnova</span>          </div>
          <div className="login-copy">
            <span className="eyebrow">YOUR PERSONAL LEARNING OS</span>
            <h1>
              Learn deeper.
              <br />
              <em>Go further.</em>
            </h1>
            <p>
              Turn every book into a learning path built around your goals, your
              pace and your progress.
            </p>
            <div className="login-proof">
              <div className="proof-icon">
                <Sparkles size={18} />
              </div>
              <div>
                <strong>Built around how you learn</strong>
                <span>
                  Practice, measure and improve — one chapter at a time.
                </span>
              </div>
            </div>
          </div>
          <div className="login-foot">A quieter, smarter way to prepare.</div>
        </div>
        <div className="login-panel">
          <div className="login-panel-inner">
            <span className="eyebrow">WELCOME TO Learnova</span>
            <h2>
              Your next chapter
              <br />
              starts here.
            </h2>
            <p>Sign in to access your private learning library and progress.</p>
            <button className="primary-btn wide" onClick={signIn}>
              Continue with AppDeploy <ArrowRight size={17} />
            </button>
            <div className="secure-note">
              <CheckCircle2 size={15} /> Secure account access · Private by
              design
            </div>
            <div className="login-bottom">
              By continuing, you agree to use Learnova for your personal learning
              journey.
            </div>
          </div>
        </div>
        {notice && <div className="toast">{notice}</div>}
      </main>
    );

  return (
    <div className="app-shell">
      <aside className={'sidebar ' + (mobileNav ? 'sidebar-open' : '')}>
        <div className="sidebar-brand">
          <div className="brand-mark">
            <Brain size={21} />
          </div>
          <span>Learnova</span>
          <button className="mobile-close" onClick={() => setMobileNav(false)}>
            <X size={18} />
          </button>
        </div>
        <div className="workspace-label">YOUR WORKSPACE</div>
        <nav>
          {nav.map(item => (
            <button
              key={item.id}
              className={'nav-item ' + (screen === item.id ? 'active' : '')}
              onClick={() => {
                setScreen(item.id);
                setMobileNav(false);
              }}
            >
              <item.icon size={18} />
              <span>{item.label}</span>
              {item.id === 'library' && <small>{books.length}</small>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="streak-card">
            <div className="streak-icon">
              <Flame size={17} />
            </div>
            <div>
              <strong>Keep your rhythm</strong>
              <span>Small steps add up.</span>
            </div>          </div>
          <div className="user-card">
            <div className="avatar">
              {(profile.name || user.name || user.email || 'L')
                .slice(0, 1)
                .toUpperCase()}
            </div>
            <div className="user-meta">              <strong>{profile.name || user.name || 'Learner'}</strong>
              <span>{user.email}</span>
            </div>
            <button
              title="Sign out"
              onClick={async () => {
                await auth.signOut();
                setUser(null);
              }}
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
      {mobileNav && (
        <button
          className="scrim"
          onClick={() => setMobileNav(false)}
          aria-label="Close menu"
        />
      )}
      <main className="main-area">
        <header className="topbar">
          <button className="mobile-menu" onClick={() => setMobileNav(true)}>
            <Menu size={20} />
          </button>
          <div className="breadcrumb">
            Workspace <ChevronRight size={14} />{' '}
            <strong>
              {nav.find(item => item.id === screen)?.label ?? 'Your profile'}
            </strong>
          </div>
          <div className="top-actions">
            <span className="today-label">YOUR LEARNING SPACE</span>
            <div className="top-avatar">
              {(profile.name || user.name || 'L').slice(0, 1).toUpperCase()}
            </div>
          </div>
        </header>
        <div className="page-content">
          {notice && (
            <div className="notice">
              <span>{notice}</span>
              <button onClick={() => setNotice('')}>
                <X size={15} />
              </button>
            </div>
          )}
          {screen === 'onboarding' && (
            <section className="content-narrow">
              <div className="page-heading">
                <span className="eyebrow">LET'S MAKE IT YOURS</span>
                <h1>Your learning profile</h1>
                <p>
                  A few details help Learnova shape a more relevant study plan.
                </p>
              </div>
              <ProfileForm initial={profile} busy={busy} onSave={saveProfile} />
            </section>
          )}
          {screen === 'overview' && (
            <>              <div className="welcome-row">
                <div>
                  <span className="eyebrow">YOUR LEARNING JOURNEY</span>
                  <h1>
                    Good to see you, {profile.name || user.name || 'learner'}.
                  </h1>
                  <p>
                    Every focused session moves you forward. Pick up where you
                    left off.
                  </p>
                </div>
                <button
                  className="primary-btn"
                  onClick={() => setBookModal(true)}
                >
                  <Plus size={17} /> Add a book
                </button>
              </div>
              {!profile.name && (
                <div className="profile-prompt">                  <div className="prompt-icon">
                    <GraduationCap size={20} />
                  </div>
                  <div>
                    <strong>Set up your learning profile</strong>
                    <span>
                      Tell us your grade, exam goal and preferred language.
                    </span>
                  </div>
                  <button
                    className="text-btn"
                    onClick={() => setScreen('onboarding')}
                  >
                    Complete profile <ArrowRight size={15} />
                  </button>
                </div>
              )}
              <div className="metric-grid">
                <Metric
                  icon={BookOpen}
                  label="Books in library"
                  value={String(books.length)}
                  note="Your study collection"
                  tone="lavender"
                />
                <Metric
                  icon={ListChecks}
                  label="Questions answered"
                  value={String(totalQuestions)}
                  note="Across all practice sets"
                  tone="mint"
                />
                <Metric
                  icon={Target}
                  label="Overall accuracy"
                  value={accuracy + '%'}
                  note={
                    attempts.length
                      ? 'Based on your attempts'
                      : 'Your score will appear here'
                  }
                  tone="peach"
                />
                <Metric
                  icon={TrendingUp}
                  label="Tests completed"
                  value={String(attempts.length)}
                  note="Keep building consistency"
                  tone="blue"
                />
              </div>
              <div className="dashboard-grid">
                <section className="panel library-panel">
                  <div className="panel-head">
                    <div>
                      <span className="eyebrow">YOUR MATERIALS</span>
                      <h2>Continue learning</h2>
                    </div>
                    <button
                      className="subtle-btn"
                      onClick={() => setScreen('library')}
                    >
                      View library <ArrowRight size={14} />
                    </button>
                  </div>
                  {books.length ? (
                    books.slice(0, 3).map(book => (
                      <BookRow
                        key={book.id}
                        book={book}
                        onPractice={() => {
                          setActiveBook(book);
                          setScreen('practice');
                        }}
                        onGenerate={() => generate(book, 'questions')}
                        busy={busy}
                      />
                    ))
                  ) : (                    <Empty
                      icon={BookOpen}
                      title="Your library starts here"
                      text="Import a book or study document to create your first learning path."
                      action="Import your first book"
                      onClick={() => setBookModal(true)}
                    />
                  )}
                </section>
                <section className="panel activity-panel">
                  <div className="panel-head">
                    <div>
                      <span className="eyebrow">YOUR MOMENTUM</span>
                      <h2>Recent activity</h2>
                    </div>
                    <Activity size={18} className="muted-icon" />
                  </div>
                  {attempts.length ? (
                    attempts.slice(0, 4).map(item => (
                      <div className="activity-row" key={item.id}>
                        <div className="activity-dot">
                          <Check size={14} />
                        </div>
                        <div className="activity-copy">
                          <strong>{item.title}</strong>
                          <span>
                            {item.correct}/{item.total} correct ·{' '}
                            {item.difficulty}
                          </span>
                        </div>
                        <b>{item.accuracy}%</b>
                      </div>
                    ))
                  ) : (
                    <div className="quiet-empty">
                      <div className="quiet-icon">
                        <Clock3 size={20} />
                      </div>
                      <strong>Your activity will appear here</strong>
                      <span>
                        Complete a practice set to start tracking your progress.
                      </span>
                    </div>
                  )}
                </section>
              </div>
              <section className="focus-banner">
                <div className="focus-symbol">
                  <Sparkles size={22} />
                </div>
                <div>
                  <span className="eyebrow">A GOOD NEXT STEP</span>
                  <h3>Make progress measurable.</h3>
                  <p>
                    Choose a chapter, take a short practice set and learn from
                    every answer.
                  </p>
                </div>
                <button
                  className="light-btn"
                  onClick={() => setScreen('library')}
                >
                  Explore your books <ArrowRight size={15} />
                </button>
              </section>
            </>
          )}
          {screen === 'library' && (
            <>
              <div className="welcome-row">
                <div>
                  <span className="eyebrow">YOUR STUDY COLLECTION</span>
                  <h1>My library</h1>
                  <p>
                    Bring your study material together and turn it into
                    practice.
                  </p>
                </div>
                <button
                  className="primary-btn"
                  onClick={() => setBookModal(true)}
                >                  <Plus size={17} /> Import a book
                </button>
              </div>
              <div className="toolbar">
                <div className="searchbox">
                  <Search size={16} />
                  <input
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Search your books"
                  />
                </div>
                <span className="result-count">
                  {filteredBooks.length}{' '}
                  {filteredBooks.length === 1 ? 'book' : 'books'}
                </span>
              </div>
              <div className="book-grid">
                {filteredBooks.map(book => (                  <article className="book-card" key={book.id}>
                    <div className="book-cover">
                      <BookOpen size={25} />
                      <span>{book.subject}</span>
                    </div>
                    <div className="book-card-body">
                      <span className="book-tag">{book.exam}</span>
                      <h3>{book.title}</h3>
                      <p>
                        {book.chapters.length} chapters · {book.grade}
                      </p>
                      <div className="book-card-actions">
                        <button
                          className="primary-btn small"
                          onClick={() => generate(book, 'questions')}
                          disabled={busy}
                        >
                          <Sparkles size={14} /> Generate questions
                        </button>
                        <button className="secondary-btn small" onClick={() => void loadBookQuestions(book)} disabled={busy}>
                          <BookOpen size={14} /> Open book & history
                        </button>
                        <button
                          className="icon-btn"
                          title="Key points"
                          onClick={() => generate(book, 'summary')}
                          disabled={busy}
                        >
                          <ListChecks size={17} />
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
                {!filteredBooks.length && (
                  <div className="wide-empty">
                    <Empty
                      icon={Library}
                      title="No books found"
                      text="Import a PDF or TXT document to get started."
                      action="Add a book"
                      onClick={() => setBookModal(true)}
                    />
                  </div>
                )}
              </div>
            </>
          )}
          {screen === 'practice' && (
            <>
              <div className="welcome-row">
                <div>
                  <span className="eyebrow">ACTIVE LEARNING</span>
                  <h1>{activeBook ? activeBook.title : 'Practice centre'}</h1>
                  <p>
                    {activeBook
                      ? activeBook.subject + ' · ' + activeBook.exam
                      : 'Select a book from your library to generate a question set.'}
                  </p>
                </div>
                {activeBook && (
                  <button
                    className="subtle-btn"
                    onClick={() => generate(activeBook, 'questions')}                    disabled={busy}
                  >
                    <Sparkles size={15} /> New question set
                  </button>
                )}
              </div>
              {activeBook && (
                <div className="practice-controls panel">
                  <div>
                    <label>Question range</label>
                    <select
                      value={range}
                      onChange={e => setRange(Number(e.target.value))}
                    >
                      <option value={5}>5 questions</option>
                      <option value={10}>10 questions</option>
                      <option value={20}>20 questions</option>
                      <option value={30}>30 questions</option>
                    </select>
                  </div>
                  <div>
                    <label>Difficulty</label>
                    <select
                      value={difficulty}
                      onChange={e => setDifficulty(e.target.value)}
                    >
                      <option>Easy</option>
                      <option>Medium</option>
                      <option>Hard</option>
                      <option>Expert</option>
                    </select>
                  </div>
                  <div>
                    <label>Chapter / section</label>
                    <select value={chapterIndex} onChange={e => setChapterIndex(Number(e.target.value))}>
                      <option value={-1}>Auto rotate chapters</option>
                      {activeBook.chapters.map((chapter, index) => <option value={index} key={index}>{index + 1}. {chapter}</option>)}
                    </select>
                  </div>
                  <button
                    className="primary-btn"
                    onClick={() => generate(activeBook, 'questions')}
                    disabled={busy}
                  >
                    <Sparkles size={16} /> Generate practice
                  </button>
                </div>
              )}
              {savedQuestions.length > 0 && (
                <section className="panel saved-question-history">
                  <div className="panel-head"><div><span className="eyebrow">YOUR BOOK · SAVED QUESTION LOG</span><h2>Previous question batches</h2></div><span className="result-count">{savedQuestions.length} saved</span></div>
                  <div className="saved-batch-list">
                    {Object.entries(savedQuestions.reduce<Record<string, Question[]>>((groups, question) => {
                      const key = question.batchId || (question.createdAt ? question.createdAt.slice(0, 16) : 'Earlier questions');
                      (groups[key] ??= []).push(question);
                      return groups;
                    }, {})).reverse().map(([batchId, batch], index) => (
                      <div className="saved-batch-row" key={batchId}>
                        <div><strong>Batch {index + 1}</strong><span>{batch.length} questions · {batch[0]?.difficulty || 'Mixed'} · {batch[0]?.createdAt ? new Date(batch[0].createdAt).toLocaleString() : 'Previously generated'}</span></div>
                        <button className="secondary-btn small" onClick={() => { setSelectedQuestions(batch); setAnswers({}); setTestTitle(activeBook.title + ' · saved batch review'); setNotice('Saved questions reopened. You can answer and submit this set again.'); }}>Open questions <ArrowRight size={14}/></button>
                      </div>
                    ))}
                  </div>
                </section>
              )}
              {selectedQuestions.length ? (
                <div className="question-layout">
                  <div className="question-list">
                    {selectedQuestions.map((q, index) => (
                      <article className="question-card panel" key={q.id}>
                        <div className="question-top">
                          <span>
                            QUESTION {String(index + 1).padStart(2, '0')}
                          </span>
                          <span className="difficulty-chip">
                            {q.difficulty}
                          </span>
                        </div>
                        <h3>{q.question}</h3>
                        <div className="option-list">
                          {q.options.map((option, idx) => (
                            <button
                              key={idx}
                              className={
                                'option ' +
                                (answers[q.id] === idx ? 'chosen' : '')
                              }
                              onClick={() =>
                                setAnswers(old => ({ ...old, [q.id]: idx }))
                              }
                            >
                              <span className="option-letter">
                                {String.fromCharCode(65 + idx)}
                              </span>
                              {option}
                              {answers[q.id] === idx && <Check size={16} />}
                            </button>
                          ))}
                        </div>
                        <div className="question-foot">
                          <span>{q.chapter} · Source: {q.sourceRef || 'section reference'} · {q.skill || 'Conceptual'}</span>
                          <span>
                            {answers[q.id] !== undefined
                              ? 'Answer selected'
                              : 'Choose one answer'}
                          </span>
                        </div>
                      </article>
                    ))}
                    <button
                      className="primary-btn submit-btn"
                      disabled={
                        busy ||
                        Object.keys(answers).length !== selectedQuestions.length
                      }
                      onClick={submitTest}
                    >
                      Submit test <ArrowRight size={16} />
                    </button>
                  </div>
                  <aside className="test-sidebar panel">
                    <span className="eyebrow">YOUR SESSION</span>
                    <h3>
                      {Object.keys(answers).length}{' '}
                      <span>/ {selectedQuestions.length}</span>                    </h3>
                    <p>Questions answered</p>
                    <div className="progress-track">
                      <i
                        style={{
                          width:
                            (Object.keys(answers).length /
                              selectedQuestions.length) *
                              100 +
                            '%',
                        }}
                      />
                    </div>
                    <button className="secondary-btn small add-questions-btn" disabled={busy || selectedQuestions.length >= 100} onClick={() => activeBook && generate(activeBook, 'questions', true)}><Plus size={14}/> Add more questions</button>
                    <div className="test-tip">
                      <Brain size={17} />
                      <span>
                        Take your time. Understanding matters more than speed.                      </span>
                    </div>                  </aside>
                </div>
              ) : activeBook ? (
                <div className="panel practice-empty">
                  <div className="prompt-icon">
                    <Brain size={22} />
                  </div>
                  <h2>Ready when you are</h2>
                  <p>
                    Choose your question range and difficulty, then generate a
                    chapter-aware practice set.
                  </p>
                  <button
                    className="primary-btn"
                    onClick={() => generate(activeBook, 'questions')}
                    disabled={busy}
                  >
                    <Sparkles size={16} /> Generate questions
                  </button>
                </div>
              ) : (
                <div className="panel practice-empty">
                  <BookOpen size={28} />
                  <h2>Choose a book to begin</h2>
                  <button
                    className="primary-btn"
                    onClick={() => setScreen('library')}
                  >
                    Open my library <ArrowRight size={15} />
                  </button>
                </div>
              )}
            </>
          )}
          {screen === 'review' && (
            <section className="ai-workspace">
              <div className="page-heading"><span className="eyebrow">REMEMBER WHAT YOU LEARN</span><h1>Smart review</h1><p>Spaced repetition brings questions back at the right time and adapts to your recall rating.</p></div>
              {reviews.length ? <article className="panel review-card"><div className="mission-top"><span>REVIEW DUE · {reviews.length} IN THIS QUEUE</span><b>{reviews[0].repetitions} successful reviews</b></div><h2>{reviews[0].question}</h2><p className="helper-text">{reviews[0].chapter} · {reviews[0].sourceRef || 'Your saved book'}</p>{!reviewRevealed ? <button className="primary-btn" onClick={() => setReviewRevealed(true)}>Reveal answer</button> : <><div className="review-answer"><strong>Correct answer: {reviews[0].options?.[reviews[0].answer]}</strong><p>{reviews[0].explanation}</p></div><p className="helper-text">How well did you remember?</p><div className="review-ratings"><button className="secondary-btn" onClick={() => answerReview(1)} disabled={busy}>Again</button><button className="secondary-btn" onClick={() => answerReview(3)} disabled={busy}>Hard</button><button className="primary-btn" onClick={() => answerReview(4)} disabled={busy}>Good</button><button className="primary-btn" onClick={() => answerReview(5)} disabled={busy}>Easy</button></div></>}</article> : <div className="panel ai-empty"><CheckCircle2 size={30}/><h2>You are all caught up</h2><p>No review cards are due right now. Complete a practice test to add questions to your spaced-repetition queue.</p><button className="primary-btn" onClick={() => setScreen('library')}>Go to my library</button></div>}
            </section>
          )}
          {screen === 'analytics' && (
            <>              <div className="page-heading">
                <span className="eyebrow">YOUR PROGRESS, IN PERSPECTIVE</span>
                <h1>Learning analytics</h1>
                <p>
                  See what is improving, what needs practice and how far you
                  have come.
                </p>
                {lastAchievement && <div className="review-ratings"><button className="secondary-btn" onClick={() => shareAchievement()}>Share this achievement <ArrowRight size={15}/></button>{lastShareId && <button className="secondary-btn" onClick={revokeShare}>Revoke public link</button>}</div>}
              </div>
              <div className="metric-grid">
                <Metric
                  icon={ListChecks}
                  label="Questions attempted"
                  value={String(totalQuestions)}
                  note="All completed sessions"
                  tone="lavender"
                />
                <Metric
                  icon={CheckCircle2}
                  label="Correct answers"
                  value={String(totalCorrect)}
                  note="Across all books"
                  tone="mint"
                />
                <Metric
                  icon={Target}
                  label="Accuracy"
                  value={accuracy + '%'}
                  note="Weighted by questions"
                  tone="peach"
                />
                <Metric
                  icon={Trophy}
                  label="Practice sessions"
                  value={String(attempts.length)}
                  note="Completed tests"
                  tone="blue"
                />
              </div>
              <section className="panel analytics-panel">
                <div className="insight-strip">
                  <div><span className="eyebrow">LEARNING POINTS</span><strong>{attempts.reduce((sum,item) => sum + item.correct * 10 + (item.accuracy === 100 ? 25 : 0),0)} XP</strong><small>10 points for every correct answer, plus a perfect-test bonus.</small></div>
                  <div><span className="eyebrow">PERSONAL BEST</span><strong>{attempts.length ? Math.max(...attempts.map(item => item.accuracy)) : 0}%</strong><small>Your highest recorded test accuracy.</small></div>
                  <div><span className="eyebrow">YOUR NEXT STEP</span><strong>{accuracy < 60 ? 'Rebuild the basics' : accuracy < 80 ? 'Strengthen recall' : 'Try a harder set'}</strong><small>{accuracy < 60 ? 'Short focused sessions build confidence.' : accuracy < 80 ? 'Review missed questions and try again.' : 'You are ready to stretch your skills.'}</small></div>
                </div>
                <div className="panel-head">
                  <div>
                    <span className="eyebrow">RECENT PERFORMANCE</span>
                    <h2>Your test history</h2>
                  </div>
                  <TrendingUp size={18} className="muted-icon" />
                </div>
                {attempts.length ? (
                  <div className="attempt-table">
                    <div className="attempt-header">
                      <span>SESSION</span>
                      <span>LEVEL</span>
                      <span>SCORE</span>
                      <span>ACCURACY</span>
                    </div>
                    {attempts.map(item => (
                      <button className="attempt-row attempt-open" key={item.id} onClick={() => void openAttempt(item)} title="Open this test's saved questions">
                        <strong>{item.title}</strong>
                        <span>{item.difficulty}</span>
                        <span>{item.correct}/{item.total}</span>
                        <b>{item.accuracy}% <ArrowRight size={12}/></b>
                      </button>
                    ))}
                  </div>
                ) : (
                  <Empty
                    icon={TrendingUp}
                    title="Your progress starts with one test"
                    text="Complete a practice session to see your accuracy and learning history."
                    action="Go to my library"
                    onClick={() => setScreen('library')}
                  />
                )}
              </section>
              <section className="panel subject-progress">
                <div className="panel-head">
                  <div>
                    <span className="eyebrow">TOPIC-LEVEL PERFORMANCE</span>
                    <h2>Chapter accuracy</h2>
                  </div>
                </div>
                {(() => {
                  const stats: Record<string, { total: number; correct: number }> = {};
                  attempts.forEach(attempt => Object.entries(attempt.chapterBreakdown || {}).forEach(([chapter, values]) => {
                    stats[chapter] ??= { total: 0, correct: 0 };
                    stats[chapter].total += values.total;
                    stats[chapter].correct += values.correct;
                  }));
                  const entries = Object.entries(stats).sort((a, b) => (a[1].correct / a[1].total) - (b[1].correct / b[1].total));
                  return entries.length ? entries.map(([chapter, values]) => {
                    const score = Math.round(values.correct / values.total * 100);
                    return <div className="coverage-row" key={chapter}>
                      <div><strong>{chapter}</strong><span>{values.correct} correct of {values.total} questions</span><div className="progress-track"><i style={{ width: score + '%' }} /></div></div>
                      <span className="coverage-count">{score}%</span>
                    </div>;
                  }) : <p className="helper-text">Chapter-level performance will appear after your next submitted test.</p>;
                })()}
              </section>
              <section className="panel subject-progress">
                <div className="panel-head">
                  <div>
                    <span className="eyebrow">STUDY COVERAGE</span>
                    <h2>Books in progress</h2>
                  </div>
                </div>
                {books.map(book => (
                  <button className="coverage-row book-analytics-link" key={book.id} onClick={() => void loadBookQuestions(book)}>
                    <div>
                      <strong>{book.title}</strong>
                      <span>
                        {book.subject} · {book.chapters.length} chapters
                        identified
                      </span>
                    </div>
                    <span className="coverage-count">
                      {attempts.filter(a => a.bookId === book.id).length} tests · Open book <ArrowRight size={13}/>
                    </span>
                  </button>
                ))}
              </section>
            </>
          )}
          {screen === 'tutor' && (
            <section className="ai-workspace">
              <div className="page-heading"><span className="eyebrow">LEARN FROM YOUR OWN LIBRARY</span><h1>Cross-book AI Tutor</h1><p>Ask questions and connect ideas across your uploaded study books with source-aware explanations.</p></div>
              {!books.length ? <div className="panel ai-empty"><BookOpen size={30}/><h2>Your tutor needs a book to begin</h2><p>Import study material, then ask anything from its content.</p><button className="primary-btn" onClick={() => setBookModal(true)}>Import a book <ArrowRight size={16}/></button></div> : <>
                <div className="tutor-hero"><div className="ai-orb"><Brain size={24}/></div><div><span className="eyebrow">YOUR LIBRARY, CONNECTED</span><h2>Curiosity is a great place to start.</h2><p>Ask for a simple explanation, compare concepts, or prepare for exam questions.</p></div></div>
                <div className="tutor-thread panel">
                  {tutorMessages.length ? tutorMessages.map((message,index) => <article className={'chat-message ' + message.role} key={index}><span>{message.role === 'user' ? 'YOU' : 'LEARNOVA TUTOR'}</span><p>{message.content}</p></article>) : <div className="starter-prompts"><strong>Try asking</strong><button onClick={() => setTutorPrompt('Explain the most important concepts in my books in simple steps.')}>Explain key concepts simply</button><button onClick={() => setTutorPrompt('Compare related ideas across my uploaded books.')}>Compare concepts across books</button><button onClick={() => setTutorPrompt('Create an exam-focused revision of important facts.')}>Give me an exam-focused revision</button></div>}
                  <form className="tutor-composer" onSubmit={event => { event.preventDefault(); void askTutor(); }}><textarea value={tutorPrompt} onChange={event => setTutorPrompt(event.target.value)} placeholder="Ask your books anything…" rows={3}/><button className="primary-btn" disabled={busy || !tutorPrompt.trim()}><MessageCircle size={16}/>{busy ? 'Thinking…' : 'Ask tutor'}</button></form>
                </div>
              </>}
            </section>
          )}
          {screen === 'coach' && (
            <section className="ai-workspace">
              <div className="page-heading"><span className="eyebrow">SMALL WINS, REAL PROGRESS</span><h1>Your Adaptive Study Coach</h1><p>Your mission plan adapts to test scores, difficult chapters and learning momentum.</p></div>
              <div className="coach-banner"><div><span className="eyebrow">TODAY'S CHALLENGE</span><h2>Every answer is a step forward.</h2><p>Focus on what needs attention and celebrate what is improving.</p></div><button className="light-btn" onClick={loadCoachPlan} disabled={busy}><WandSparkles size={16}/>{busy ? 'Building your plan…' : 'Build my missions'}</button></div>
              {coachPlan ? <><div className="coach-intro"><h2>{coachPlan.headline}</h2><p>{coachPlan.encouragement}</p></div><div className="mission-grid">{coachPlan.missions.map((mission,index) => <article className="mission-card panel" key={mission.id}><div className="mission-top"><span>MISSION {String(index+1).padStart(2,'0')}</span><b>{mission.minutes} min · {mission.status === 'completed' ? 'Completed' : 'Pending'}</b></div><h3>{mission.title}</h3><p>{mission.task}</p><div className="mission-detail"><strong>{mission.chapter}</strong><span>{mission.difficulty} · {mission.reason}</span></div><div className="mission-goal"><Target size={16}/>{mission.goal}</div><div className="review-ratings"><button className="primary-btn small" disabled={mission.status === 'completed'} onClick={() => completeMission(mission.id)}>{mission.status === 'completed' ? 'Completed' : 'Mark complete'}</button><button className="secondary-btn small" onClick={() => shareAchievement({kind:'mission',title:mission.title,detail:'Completed a Learnova study mission: '+mission.title})}>Share</button><button className="secondary-btn small" onClick={() => { const book=books.find(item=>item.id===mission.bookId); if(book){setActiveBook(book);setChapterIndex(Math.max(0,book.chapters.findIndex(ch=>ch.toLowerCase().includes(mission.chapter.toLowerCase()))));setScreen('practice');} }}>Start mission <ArrowRight size={14}/></button></div></article>)}</div></> : <div className="panel ai-empty"><Trophy size={30}/><h2>Your next win is waiting</h2><p>Build a plan for short, achievable tasks based on your learning history.</p><button className="primary-btn" onClick={loadCoachPlan} disabled={busy}><Sparkles size={16}/> Create my study missions</button></div>}
            </section>
          )}
          {screen === 'settings' && (
            <>
              <div className="page-heading">
                <span className="eyebrow">MAKE Learnova WORK YOUR WAY</span>
                <h1>Settings</h1>
                <p>Personalise your learning experience and reminders.</p>
              </div>
              <div className="settings-grid">
                <section className="panel settings-panel">
                  <div className="settings-title">
                    <div className="settings-icon">
                      <GraduationCap size={18} />
                    </div>
                    <div>
                      <h2>Learning profile</h2>
                      <p>Your goals and study preferences</p>
                    </div>
                  </div>
                  <ProfileForm
                    initial={profile}
                    busy={busy}
                    onSave={saveProfile}
                  />
                </section>
                <section className="panel settings-panel">
                  <div className="settings-title">
                    <div className="settings-icon">
                      <CalendarClock size={18} />                    </div>
                    <div>
                      <h2>Study reminders</h2>
                      <p>Choose how often Learnova should nudge you</p>
                    </div>
                  </div>
                  <label>Reminder frequency</label>
                  <select
                    value={reminder}
                    onChange={e => setReminder(e.target.value)}                  >
                    <option>Off</option>
                    <option>Daily</option>
                    <option>Weekdays</option>
                    <option>Weekly</option>
                  </select>
                  <label>Preferred time</label>                  <input
                    type="time"
                    value={reminderTime}
                    onChange={e => setReminderTime(e.target.value)}
                  />
                  <p className="helper-text">Your schedule is saved to your account. Enable push on this device to receive a reminder at the selected local time.</p>
                  <button className="secondary-btn" onClick={() => saveReminderSettings()} disabled={busy}>Save reminder schedule</button>
                  <button className="primary-btn" onClick={enablePushNotifications} disabled={busy || pushEnabled}>{pushEnabled ? 'Notifications enabled' : 'Enable notifications on this device'}</button>
                </section>
                <section className="panel settings-panel provider-panel">
                  <div className="settings-title">
                    <div className="settings-icon">
                      <Sparkles size={18} />
                    </div>
                    <div>
                      <h2>AI engine</h2>
                      <p>Choose a provider for your study tools. Each learner's keys are private to their account.</p>
                    </div>
                  </div>
                  <div className="provider-active">
                    <span className="status-dot" />
                    <div>
                      <strong>{providerLabels[aiProvider !== 'managed' && (aiInfo?.configuredProviders?.includes(aiProvider) || (aiInfo?.hasKey && aiInfo.provider === aiProvider)) ? aiProvider : 'managed']}</strong>
                    <span>{aiProvider !== 'managed' && (aiInfo?.configuredProviders?.includes(aiProvider) || (aiInfo?.hasKey && aiInfo.provider === aiProvider)) ? 'Using your personal key ending ' + (aiInfo?.keyLast4ByProvider?.[aiProvider] ?? aiInfo?.keyLast4 ?? '••••') : 'Managed AI is active unless you select a saved personal key'}</span>
                    </div>
                    <CheckCircle2 size={17} />
                  </div>
                  <label>AI provider</label>
                  <select value={aiProvider} onChange={e => { const next = e.target.value; setAiProvider(next); setAiModel(aiInfo?.models?.[next] ?? aiInfo?.defaultModels?.[next] ?? ''); setAiKey(''); setAiStatus(''); }}>
                    <option value="managed">AppDeploy managed AI (no key needed)</option>
                    <option value="gemini">Google Gemini</option>
                    <option value="openai">OpenAI</option>
                    <option value="grok">xAI Grok</option>
                    <option value="claude">Anthropic Claude</option>
                  </select>
                  {aiProvider !== 'managed' && (
                    <>
                      <label>Model</label>
                      <input value={aiModel} onChange={e => setAiModel(e.target.value)} placeholder={aiInfo?.defaultModels?.[aiProvider] ?? 'model name'} />
                      <label>API key</label>
                      <input type="password" autoComplete="off" value={aiKey} onChange={e => setAiKey(e.target.value)} placeholder={aiInfo?.configuredProviders?.includes(aiProvider) ? 'Saved key · paste a new one to replace' : 'Paste your ' + providerLabels[aiProvider] + ' API key'} />
                    </>
                  )}
                  {aiInfo && !aiInfo.vaultReady && aiProvider !== 'managed' && (
                    <p className="helper-text ai-warning">The secure key vault is not active yet. Personal keys cannot be saved until the app owner completes the one-time vault setup. Managed AI still works without a key.</p>
                  )}
                  {aiInfo?.configuredProviders?.length ? <p className="helper-text">Saved providers for this account: {aiInfo.configuredProviders.map(provider => providerLabels[provider] ?? provider).join(', ')}. Switching providers keeps these keys saved separately.</p> : null}
                  <p className="helper-text">
                    Personal API keys are encrypted on the server (AES-256-GCM), stored in a separate record for each signed-in account, and never returned to the browser after saving. You can save a different key for each provider.
                  </p>
                  {aiStatus && <p className="helper-text">{aiStatus}</p>}
                  <button className="primary-btn" onClick={saveAiSettings} disabled={busy}>Save AI settings</button>
                  <button className="secondary-btn" onClick={testAi} disabled={busy}>Test connection</button>
                  {aiProvider !== 'managed' && (aiInfo?.configuredProviders?.includes(aiProvider) || (aiInfo?.hasKey && aiInfo.provider === aiProvider)) && <button className="secondary-btn" onClick={removeAiKey} disabled={busy}>Remove this provider key</button>}
                </section>
              </div>
            </>
          )}
        </div>
        <footer className="footer">
          <span>Learnova · YOUR PERSONAL LEARNING COMPANION</span>
          <span>Built for steady progress.</span>
        </footer>
      </main>
      {bookModal && (
        <div className="modal-backdrop" onClick={() => setBookModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <span className="eyebrow">ADD TO YOUR LIBRARY</span>
                <h2>Import a study book</h2>
                <p>
                  Bring your material. We'll turn it into a chapter-wise
                  learning path.
                </p>
              </div>
              <button className="icon-btn" onClick={() => setBookModal(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="dropzone">
              <CloudUpload size={25} />
              <strong>{fileName || 'Choose PDF, DOCX, TXT or Markdown'}</strong>
              <span>
                Text PDFs, scanned PDFs (OCR), DOCX, TXT and Markdown · Long books are stored in sections
              </span>
              <label className="file-pick">
                Browse files
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
                  onChange={e => handleFile(e.target.files?.[0])}
                />
              </label>
            </div>
            <div className="form-grid">
              <div className="field full">
                <label>Book title</label>
                <input
                  value={bookTitle}
                  onChange={e => setBookTitle(e.target.value)}
                  placeholder="e.g. General Science — Volume 1"
                />
              </div>
              <div className="field">
                <label>Subject</label>
                <input
                  value={subject}
                  onChange={e => setSubject(e.target.value)}
                  placeholder="General Science"
                />
              </div>
              <div className="field">
                <label>Competitive exam</label>
                <select value={exam} onChange={e => setExam(e.target.value)}>
                  <option>TNPSC Group I</option>
                  <option>TNPSC Group II</option>
                  <option>TNPSC Group IIA</option>
                  <option>TNPSC Group IV</option>
                  <option>UPSC</option>
                  <option>SSC</option>
                  <option>Banking</option>
                  <option>Other</option>
                </select>
              </div>
              <div className="field">
                <label>Class / grade (optional)</label>
                <input
                  value={grade}
                  onChange={e => setGrade(e.target.value)}
                  placeholder="Not applicable"
                />
              </div>
              <div className="field">
                <label>Content language</label>
                <select
                  value={bookLanguage}
                  onChange={e => setBookLanguage(e.target.value)}
                >
                  <option>English</option>
                  <option>Tamil</option>
                  <option>Hindi</option>
                  <option>Malayalam</option>
                  <option>Telugu</option>
                  <option>Kannada</option>
                  <option>Other</option>
                </select>
              </div>
            </div>
            <div className="modal-actions">
              <button
                className="secondary-btn"
                onClick={() => setBookModal(false)}
              >
                Cancel
              </button>
              <button
                className="primary-btn"
                disabled={busy || !bookText}
                onClick={importBook}
              >
                {busy ? 'Working…' : 'Import book'} <ArrowRight size={15} />
              </button>
            </div>
          </div>        </div>
      )}
      {busy && (
        <div className="busy-pill">
          <span className="spinner" /> Processing your learning material…
        </div>
      )}
    </div>
  );}

function PublicAchievement({ id }: { id: string }) {
  const [achievement, setAchievement] = useState<{ kind: string; title: string; detail: string; score: number | null; createdAt: string } | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  useEffect(() => { api.get('/api/public/achievements/' + encodeURIComponent(id)).then(result => setAchievement(result.data.achievement)).catch(() => setErrorMessage('This achievement link is unavailable or has been revoked.')); }, [id]);
  return <main className="public-achievement"><article className="public-achievement-card"><div className="brand-mark"><Brain size={24}/></div><span className="eyebrow">LEARNOVA · LEARNING ACHIEVEMENT</span>{achievement ? <><h1>{achievement.title}</h1><p>{achievement.detail}</p>{achievement.score !== null && <div className="public-achievement-score">{achievement.score}%</div>}<p>Shared from a personal Learnova learning journey.</p></> : <><h1>{errorMessage ? 'Link unavailable' : 'Loading achievement…'}</h1><p>{errorMessage || 'Please wait while we load this achievement.'}</p></>}</article></main>;
}

function Metric({
  icon: Icon,
  label,
  value,
  note,
  tone,
}: {
  icon: typeof BookOpen;
  label: string;
  value: string;
  note: string;
  tone: string;
}) {
  return (    <article className="metric-card">
      <div className={'metric-icon ' + tone}>
        <Icon size={18} />
      </div>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </article>
  );
}
function BookRow({
  book,
  onPractice,
  onGenerate,
  busy,
}: {
  book: Book;
  onPractice: () => void;
  onGenerate: () => void;
  busy: boolean;
}) {
  return (
    <div className="book-row">
      <div className="book-mini">
        <BookOpen size={19} />
      </div>
      <div className="book-row-info">
        <strong>{book.title}</strong>
        <span>
          {book.subject} · {book.chapters.length} chapters · {book.exam}
        </span>
      </div>
      <button className="text-btn" onClick={onGenerate} disabled={busy}>
        Generate <Sparkles size={14} />
      </button>
      <button className="icon-btn" title="Open practice" onClick={onPractice}>
        <ChevronRight size={17} />
      </button>
    </div>
  );
}
function Empty({
  icon: Icon,
  title,
  text,
  action,
  onClick,
}: {
  icon: typeof BookOpen;
  title: string;
  text: string;
  action: string;
  onClick: () => void;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <Icon size={22} />
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
      <button className="secondary-btn" onClick={onClick}>
        {action} <ArrowRight size={14} />
      </button>
    </div>
  );
}
function ProfileForm({
  initial,
  busy,
  onSave,
}: {
  initial: Profile;
  busy: boolean;
  onSave: (p: Profile) => void;
}) {
  const [form, setForm] = useState(initial);
  useEffect(() => setForm(initial), [initial]);
  return (
    <div className="profile-form">
      <div className="field">
        <label>Your name</label>
        <input
          value={form.name}
          onChange={e => setForm({ ...form, name: e.target.value })}
          placeholder="How should we call you?"
        />
      </div>      <div className="field">
        <label>Highest grade / qualification</label>
        <select
          value={form.grade}
          onChange={e => setForm({ ...form, grade: e.target.value })}
        >
          <option value="">Select qualification</option>
          <option>Below 10th</option>
          <option>10th standard</option>
          <option>12th standard</option>
          <option>Diploma</option>
          <option>Undergraduate</option>
          <option>Postgraduate</option>
          <option>Other</option>
        </select>
      </div>
      <div className="field">
        <label>Primary learning goal</label>
        <select
          value={form.exam}
          onChange={e => setForm({ ...form, exam: e.target.value })}
        >
          <option>TNPSC Group I</option>
          <option>TNPSC Group II</option>
          <option>TNPSC Group IIA</option>
          <option>TNPSC Group IV</option>
          <option>UPSC</option>
          <option>SSC</option>
          <option>Banking</option>
          <option>Personal learning</option>
        </select>
      </div>
      <div className="field">
        <label>Preferred language</label>
        <select
          value={form.language}
          onChange={e => setForm({ ...form, language: e.target.value })}
        >
          <option>English</option>
          <option>Tamil</option>
          <option>Hindi</option>
          <option>Malayalam</option>
          <option>Telugu</option>
          <option>Kannada</option>
        </select>
      </div>
      <button
        className="primary-btn"
        disabled={busy || !form.name.trim()}
        onClick={() => onSave(form)}      >
        {busy ? 'Saving…' : 'Save learning profile'} <ArrowRight size={15} />
      </button>
    </div>
  );
}

export default App;
