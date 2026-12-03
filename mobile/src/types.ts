export type Role = 'admin' | 'teacher' | 'student';

export type User = { id: string; email: string; name: string; role: Role; status: string };

export type Bootstrap = {
  user: User;
  profile: { grade: string; exam: string; language: string; subjects: string[] } | null;
  unreadNotifications: number;
  classroomCount: number;
};

export type Assessment = {
  id: string;
  title: string;
  description: string;
  classroom: string;
  teacher: string;
  mode: 'learning' | 'test';
  phase: 'draft' | 'scheduled' | 'live' | 'closed';
  startAt: string | null;
  endAt: string | null;
  durationMinutes: number;
  attemptsUsed: number;
  attemptLimit: number;
  bestScore: number | null;
  questionCount: number;
  lastAttemptId: string | null;
  lastAttemptStatus: string | null;
  passMark: number;
};

export type SafeQuestion = {
  id: string;
  position: number;
  marks: number;
  type: string;
  chapter: string;
  prompt: string;
  options: string[];
  difficulty: string;
};

export type AttemptPayload = {
  attempt: { id: string; testId: string; status: string; attemptNumber: number; startedAt: string; expiresAt: string; submittedAt: string | null };
  test: { id: string; title: string; description: string; mode: 'learning' | 'test'; durationMinutes: number; endAt: string | null; showReview: boolean; revealPolicy: string };
  questions: SafeQuestion[];
  answers: Record<string, number>;
  feedback: Record<string, { correct: boolean; correctAnswer: number; explanation: string }>;
  remainingSeconds: number;
};

export type ResultPayload = {
  attempt: {
    id: string;
    testId: string;
    title: string;
    mode: 'learning' | 'test';
    score: number;
    maxScore: number;
    correct: number;
    wrong: number;
    unanswered: number;
    accuracy: number;
    passed: boolean;
    submittedAt: string | null;
    durationSeconds: number;
  };
  released: boolean;
  review: Array<{ id: string; prompt: string; options: string[]; correctAnswer: number; yourAnswer: number | null; explanation: string; chapter: string }> | null;
  releaseHint: string | null;
};

export type ProgressResponse = {
  attempts: Array<{ id: string; test_id: string; accuracy: number; correct_count: number; total: number; submitted_at: string; title: string }>;
  topics: Array<{ chapter: string; total: number; correct: number }>;
  summary: { tests: number; average: number; best: number; xp: number; dueReviews: number; activeDays: number; recommended: Array<{ chapter: string; accuracy: number }> };
};

export type ClassroomSummary = {
  id: string;
  name: string;
  description: string;
  subject: string;
  archived: number;
  ownerName: string;
  role: string;
  students: number;
  rooms: number;
  materials: number;
  tests: number;
};

export type ClassroomDetail = {
  classroom: { id: string; name: string; description: string; subject: string; archived: number; canManage: boolean; isOwner: boolean };
  rooms: Array<{ id: string; name: string; description: string; members: number }>;
  members: Array<{ id: string; user_id: string; name: string; email: string; role: string; room: string | null }>;
  invitations: Array<{ id: string; email: string; status: string; token: string; expires_at: string }>;
  materials: Array<{ share_id: string; id: string; title: string; file_name: string; mime_type: string; size: number; shared_at: string }>;
  tests: Array<{ id: string; title: string; mode: 'learning' | 'test'; start_at: string | null; end_at: string | null; published_at: string | null; closed_at: string | null; questions: number; submissions: number }>;
};

export type ReviewCard = {
  id: string;
  prompt: string;
  options: string[];
  answer: number;
  explanation: string;
  chapter: string;
  difficulty: string;
  dueAt: string;
};

export type TestRow = {
  id: string;
  title: string;
  mode: 'learning' | 'test';
  phase: 'draft' | 'scheduled' | 'live' | 'closed';
  classroom: string;
  questions: number;
  submissions: number;
  updated_at: string;
};

export type TestResults = {
  test: { id: string; title: string; mode: string; pass_mark: number };
  attempts: Array<{ id: string; name: string; email: string; status: string; score: number; max_score: number; accuracy: number; correct_count: number; wrong_count: number; unanswered_count: number; submitted_at: string | null }>;
  notAttempted: Array<{ id: string; name: string; email: string }>;
};

export type AdminOverview = {
  users: { total: number; admins: number; teachers: number; students: number; suspended: number };
  classrooms: number;
  materials: { count: number };
  tests: number;
  submissions: number;
  submissionsToday: number;
  topClassrooms: Array<{ id: string; name: string; owner: string; students: number; attempts: number }>;
};

export type AdminUser = { id: string; name: string; email: string; role: string; status: string; classrooms: number; attempts: number; student_limit: number | null };

export type Book = { id: string; title: string; subject: string; grade: string; section_count: number; questions: number; publish_status: string; visibility: string };

export type BookSection = { idx: number; title: string; page_no: number | null; length: number; preview: string };

export type BookSectionFull = { idx: number; title: string; text: string; page_no: number | null };
