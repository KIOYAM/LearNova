export type Role = 'admin' | 'teacher' | 'student';

export type User = { id: string; email: string; name: string; role: Role; status: 'active' | 'suspended' };

export type Profile = {
  grade: string; exam: string; language: string; subjects: string[];
  /** Optional contact details for email/SMS reminders (in-app is always on). */
  phone?: string; emailOptIn?: boolean; smsOptIn?: boolean;
};

export type StudentCapacity = {
  limit: number; override: number | null; used: number; pending: number; remaining: number;
  source: 'override' | 'default' | 'plan' | 'trial';
  /** Per-classroom seat cap from the active plan (0 = unlimited). */
  perClassroom?: number;
  /** Classroom allowance from the plan (0 = unlimited). */
  maxClassrooms?: number;
  plan?: string | null;
};

/** A purchasable plan, exactly as stored in subscription_plans. */
export type Plan = {
  id: string; code: string; name: string; tagline: string; price: number; currency: string;
  billingPeriod: 'monthly' | 'quarterly' | 'yearly';
  maxClassrooms: number; maxStudentsPerClassroom: number; maxBooks: number; aiCreditsPerMonth: number;
  features: string[]; highlight: boolean; sortOrder: number; active: boolean;
};

/** Server-resolved limits and usage for the signed-in account. */
export type Entitlements = {
  role: Role;
  source: 'admin' | 'subscription' | 'trial';
  status: 'active' | 'trial' | 'pending_payment' | 'expired' | 'past_due' | 'cancelled';
  planId: string | null; planCode: string | null; planName: string | null; endsAt: string | null;
  limits: { maxClassrooms: number; maxStudentsPerClassroom: number; maxBooks: number; aiCreditsPerMonth: number };
  usage: { classrooms: number; students: number; books: number };
  seats: {
    limit: number; perClassroom: number; used: number; pending: number; remaining: number;
    classrooms: number; maxClassrooms: number; source: 'plan' | 'trial';
  };
  upgradeSuggested: boolean;
};

export type SubscriptionResponse = {
  entitlements: Entitlements;
  history: Array<{ id: string; status: string; provider: string; starts_at: string | null; ends_at: string | null; plan: string; price_amount: number; currency: string }>;
};

export type Bootstrap = {
  user: User;
  profile: Profile | null;
  unreadNotifications: number;
  pendingInvitations: number;
  classroomCount: number;
  studentCapacity: StudentCapacity | null;
  entitlements?: Entitlements | null;
};

/** Administrator-controlled caps exposed to the browser through GET /api/limits. */
export type PlatformLimits = {
  import: { maxSections: number; maxSectionChars: number; maxChars: number };
  ocr: { batchImages: number; pageScale: number; jpegQuality: number; scanThreshold: number };
  generation: { min: number; max: number; defaultCount: number; sourceSections: number; sourceChars: number };
  admin: { pageSize: number; auditPageSize: number };
  professions: string[];
  defaultStudentLimit: number;
  students: StudentCapacity | null;
};

export type AdminSetting = {
  key: string; label: string; description: string; kind: 'number' | 'text' | 'boolean' | 'json';
  min: number | null; max: number | null; value: string; fallback: string;
};

export type AdminBook = {
  id: string; title: string; subject: string; grade: string; language: string; section_count: number;
  created_at: string; publish_status: 'draft' | 'published'; visibility: 'private' | 'teachers' | 'students';
  published_at: string | null; owner_id: string; owner: string; owner_role: string; questions: number;
};

/** Teacher-facing review of a single submitted attempt. */
export type TeacherAttemptDetail = {
  attempt: {
    id: string; studentId: string; name: string; email: string; attemptNumber: number; status: string;
    score: number; maxScore: number; correct: number; wrong: number; unanswered: number; accuracy: number;
    startedAt: string; submittedAt: string | null;
  };
  test: { id: string; title: string; mode: string; passMark: number; phase: string };
  questions: Array<{
    id: string; position: number; marks: number; chapter: string; prompt: string; options: string[];
    correctAnswer: number; explanation: string; difficulty: string; sourceRef: string;
    chosenAnswer: number | null; isCorrect: boolean | null; marksAwarded: number;
  }>;
};

export type ClassroomSummary = {
  id: string; name: string; description: string; subject: string; archived: number;
  ownerName: string; role: string; students: number; rooms: number; materials: number; tests: number; created_at: string;
};

export type Room = { id: string; name: string; description: string; members: number; created_at: string };

export type Member = { id: string; user_id: string; name: string; email: string; role: string; room_id: string | null; room: string | null; joined_at: string };

export type Invitation = { id: string; email: string; room_id: string | null; status: string; token: string; expires_at: string; created_at: string; accepted_at: string | null };

export type ClassroomMaterial = { share_id: string; id: string; title: string; file_name: string; mime_type: string; size: number; shared_at: string; shared_by?: string };

export type ClassroomTest = {
  id: string; title: string; mode: 'learning' | 'test'; start_at: string | null; end_at: string | null;
  duration_minutes: number; attempt_limit: number; published_at: string | null; closed_at: string | null;
  answers_released_at: string | null; questions: number; submissions: number;
};

export type ClassroomDetail = {
  classroom: {
    id: string; owner_id: string; name: string; description: string; subject: string; archived: number;
    created_at: string; updated_at: string; isOwner: boolean; canManage: boolean;
  };
  rooms: Room[];
  members: Member[];
  invitations: Invitation[];
  materials: ClassroomMaterial[];
  tests: ClassroomTest[];
  /** Live seat usage for the owner; null for students and co-teachers. */
  studentCapacity: StudentCapacity | null;
};

export type Folder = { id: string; name: string; parent_id: string | null; created_at: string };

export type MaterialItem = {
  id: string; title: string; fileName: string; mimeType: string; size: number; status: string;
  folderId: string | null; createdAt: string; sharedWith: string[];
};

export type MaterialsResponse = {
  folders: Folder[];
  materials: MaterialItem[];
  breadcrumb: Array<{ id: string; name: string }>;
  usage: { bytes: number; count: number; limitBytes: number };
};

export type Book = {
  id: string; title: string; subject: string; exam: string; grade: string; language: string;
  section_count: number; created_at: string; material_id: string | null; questions?: number; approved?: number;
  publish_status?: 'draft' | 'published';
  visibility?: 'private' | 'teachers' | 'students' | 'all';
  published_at?: string | null;
  owner?: string;
  owner_id?: string;
  owner_role?: string;
  description?: string;
  pricing_type?: 'free' | 'paid';
  price_amount?: number;
  currency?: string;
  ai_description_at?: string | null;
  /** Whether the current viewer may read the sections (paid books need an unlock). */
  unlocked?: boolean;
};

export type LibraryFolder = { id: string; name: string; created_at: string };

export type LibraryItem = {
  id: string; folder_id: string | null; created_at: string; book_id: string; title: string; subject: string;
  exam: string; grade: string; language: string; section_count: number; publish_status: string; visibility: string;
  pricing_type: 'free' | 'paid'; price_amount: number; currency: string; description: string; owner: string; questions: number;
};

export type Question = {
  id: string; bookId: string | null; type: 'mcq' | 'true_false'; chapter: string; prompt: string;
  options: string[]; answer: number; explanation: string; difficulty: string; sourceRef: string;
  status: 'draft' | 'approved' | 'rejected'; createdAt: string;
};

export type TestRow = {
  id: string; classroom_id: string; title: string; description: string; mode: 'learning' | 'test';
  start_at: string | null; end_at: string | null; duration_minutes: number; attempt_limit: number;
  pass_mark: number; reveal_policy: 'immediate' | 'after_end' | 'manual' | 'never'; show_review: number;
  shuffle: number; late_entry: number; published_at: string | null; closed_at: string | null;
  recurrence?: 'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly';
  recurrence_until?: string | null;
  difficulty_mix?: string;
  randomize_options?: number;
  series_id?: string | null;
  answers_released_at: string | null; created_at: string; updated_at: string;
  phase?: 'draft' | 'scheduled' | 'live' | 'closed'; classroom?: string; questions?: number; submissions?: number;
};

export type BuilderQuestion = {
  id: string; position: number; marks: number; type: string; chapter: string; prompt: string;
  options: string[]; answer: number; explanation: string; difficulty: string; sourceRef: string; status: string;
};

export type BuilderTest = {
  test: TestRow;
  classroom: { id: string; name: string } | null;
  questions: BuilderQuestion[];
  attempts: Array<{ student_id: string; status: string }>;
};

export type Assessment = {
  id: string; title: string; description: string; classroom: string; teacher: string; mode: 'learning' | 'test';
  phase: 'draft' | 'scheduled' | 'live' | 'closed'; startAt: string | null; endAt: string | null;
  durationMinutes: number; attemptsUsed: number; attemptLimit: number; bestScore: number | null;
  questionCount: number; lastAttemptId: string | null; lastAttemptStatus: string | null; passMark: number;
};

export type SafeQuestion = { id: string; position: number; marks: number; type: string; chapter: string; prompt: string; options: string[]; difficulty: string };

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
    id: string; testId: string; title: string; mode: 'learning' | 'test'; status: string;
    score: number; maxScore: number; correct: number; wrong: number; unanswered: number; accuracy: number;
    passed: boolean; startedAt: string; submittedAt: string | null; durationSeconds: number;
  };
  released: boolean;
  review: Array<{ id: string; prompt: string; options: string[]; correctAnswer: number; yourAnswer: number | null; explanation: string; chapter: string }> | null;
  releaseHint: string | null;
};

export type ProgressResponse = {
  attempts: Array<{ id: string; test_id: string; score: number; max_score: number; accuracy: number; correct_count: number; total: number; submitted_at: string; title: string; mode: string }>;
  topics: Array<{ chapter: string; total: number; correct: number }>;
  summary: {
    tests: number; average: number; best: number; correctAnswers: number; xp: number; dueReviews: number;
    activeDays: number; recommended: Array<{ chapter: string; accuracy: number }>;
  };
};

export type Mission = {
  id: string; title: string; book_id: string | null; chapter: string; task: string; minutes: number;
  difficulty: string; reason: string; goal: string; status: string; created_at: string; completed_at: string | null;
};

export type ReviewCard = {
  id: string; questionId: string; prompt: string; options: string[]; answer: number;
  explanation: string; chapter: string; difficulty: string; dueAt: string; repetitions: number;
};

export type AiSettings = {
  provider: 'gemini' | 'openai' | 'grok' | 'claude';
  model: string;
  hasKey: boolean;
  configuredProviders: string[];
  keyLast4: Record<string, string>;
  models: Record<string, string>;
  vaultReady: boolean;
  defaultModels: Record<string, string>;
  labels: Record<string, string>;
};

export type NotificationItem = { id: string; kind: string; title: string; body: string; link?: string; channel?: string; is_read: number; created_at: string };
