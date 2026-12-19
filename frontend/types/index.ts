export interface User {
  id: string;
  username: string;
  email: string;
  avatar: string;
  theme: 'light' | 'dark';
  createdAt: string;
  updatedAt: string;
}

export interface PdfDocument {
  id: string;
  userId: string;
  title: string;
  originalFileName: string;
  fileUrl: string;
  fileSize: number;
  pageCount: number;
  category?: string;
  tags?: string[];
  aiDescription?: string;
  chunkCount?: number;
  isFavorite: boolean;
  isDeleted: boolean;
  lastOpenedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AnnotationType =
  | 'pen'
  | 'highlighter'
  | 'text'
  | 'underline'
  | 'strikethrough'
  | 'rectangle'
  | 'circle'
  | 'arrow'
  | 'stamp';

export interface AnnotationCoordinates {
  points?: number[];
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  endX?: number;
  endY?: number;
}

export interface AnnotationItem {
  id: string;
  userId?: string;
  pdfId?: string;
  pageNumber: number;
  annotationType: AnnotationType;
  coordinates: AnnotationCoordinates;
  color: string;
  thickness: number;
  opacity: number;
  textContent: string;
  fontSize: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface NoteStroke {
  id: string;
  tool: 'pen' | 'highlighter';
  points: number[];
  color: string;
  thickness: number;
  opacity: number;
}

export interface NoteShape {
  id: string;
  kind: 'rectangle' | 'circle' | 'arrow' | 'line' | 'sticky';
  x: number;
  y: number;
  width?: number;
  height?: number;
  endX?: number;
  endY?: number;
  color: string;
  fillColor?: string;
  thickness: number;
  opacity: number;
  text?: string;
}

export interface NoteImageItem {
  id: string;
  src: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface NotePage {
  id: string;
  title: string;
  htmlContent: string;
  strokes: NoteStroke[];
  shapes?: NoteShape[];
  images: NoteImageItem[];
  backgroundColor?: string;
  backgroundImage?: string;
  backgroundOpacity?: number;
  paperPattern?: 'none' | 'grid' | 'lined' | 'dots';
}

export interface NoteDocument {
  id: string;
  userId: string;
  title: string;
  content: string;
  mode: 'typing' | 'handwriting' | 'mixed';
  coverPattern?: string;
  pages: NotePage[];
  isFavorite: boolean;
  isDeleted: boolean;
  lastOpenedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BookmarkItem {
  id: string;
  userId: string;
  pdfId: string;
  pageNumber: number;
  title: string;
  createdAt: string;
}

export interface DashboardSummary {
  stats: {
    totalPdfs: number;
    totalNotes: number;
    totalFavorites: number;
    trashCount: number;
    storageUsedBytes: number;
    storageQuotaBytes: number;
  };
  recentlyOpenedPdfs: PdfDocument[];
  recentNotes: NoteDocument[];
  favoritePdfs: PdfDocument[];
  favoriteNotes: NoteDocument[];
}

export type AIContextMode =
  | 'current_pdf'
  | 'selected_pages'
  | 'all_pdfs'
  | 'saved_notes'
  | 'general';

export interface AISourceReference {
  pdfId: string;
  pdfTitle: string;
  pageNumber: number;
  snippet?: string;
}

export interface AIPendingAction {
  id: string;
  type: 'rename_pdf' | 'categorize_pdf' | 'save_note';
  label: string;
  pdfId?: string;
  title?: string;
  category?: string;
  tags?: string[];
  aiDescription?: string;
  reason?: string;
  htmlContent?: string;
  applied?: boolean;
  dismissed?: boolean;
}

export interface AIChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: AISourceReference[];
  toolSteps?: string[];
  pendingActions?: AIPendingAction[];
  createdAt: string;
}

export interface AIConversationSummary {
  id: string;
  title: string;
  contextMode: AIContextMode;
  activePdfId?: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AIConversation {
  id: string;
  userId: string;
  title: string;
  summary?: string;
  contextMode: AIContextMode;
  activePdfId?: string;
  messages: AIChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface QuizQuestion {
  id: string;
  type: 'mcq' | 'interview' | 'coding';
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  topic: string;
  userAnswer?: string;
  isCorrect?: boolean | null;
  feedback?: string;
}

export interface QuizDocument {
  id: string;
  userId: string;
  title: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  topic: string;
  questions: QuizQuestion[];
  score: number;
  totalQuestions: number;
  weakTopics: string[];
  createdAt: string;
  updatedAt: string;
}

export interface StudyPlanTopic {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  completedAt?: string | null;
}

export interface StudyPlanDay {
  day: number;
  title: string;
  tasks: string[];
  estimatedMinutes: number;
}

export interface StudyPlanDocument {
  id: string;
  userId: string;
  title: string;
  goal: string;
  durationDays: number;
  topics: StudyPlanTopic[];
  schedule: StudyPlanDay[];
  progress: number;
  createdAt: string;
  updatedAt: string;
}

