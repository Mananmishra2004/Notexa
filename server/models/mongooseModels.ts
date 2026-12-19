import mongoose, { Schema } from 'mongoose';

const UserSchema = new Schema(
  {
    username: { type: String, required: true, unique: true, trim: true, minlength: 3, maxlength: 32 },
    usernameLower: { type: String, required: true, unique: true, lowercase: true, trim: true },
    email: { type: String, default: '', trim: true, lowercase: true },
    passwordHash: { type: String, required: true },
    avatar: { type: String, default: '' },
    avatarPublicId: { type: String, default: '' },
    theme: { type: String, enum: ['light', 'dark'], default: 'light' },
  },
  { timestamps: true }
);

const PdfSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true },
    originalFileName: { type: String, required: true },
    fileUrl: { type: String, required: true },
    cloudinaryPublicId: { type: String, default: '' },
    storageProvider: { type: String, enum: ['cloudinary', 'local'], default: 'local' },
    fileSize: { type: Number, required: true },
    pageCount: { type: Number, default: 1 },
    category: { type: String, default: '' },
    tags: { type: [String], default: [] },
    aiDescription: { type: String, default: '' },
    indexedAt: { type: Date, default: null },
    chunkCount: { type: Number, default: 0 },
    isFavorite: { type: Boolean, default: false },
    isDeleted: { type: Boolean, default: false },
    lastOpenedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const AnnotationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    pdfId: { type: Schema.Types.ObjectId, ref: 'PdfDocument', required: true, index: true },
    pageNumber: { type: Number, required: true, min: 1 },
    annotationType: {
      type: String,
      enum: ['pen', 'highlighter', 'text', 'underline', 'strikethrough', 'rectangle', 'circle', 'arrow', 'stamp'],
      required: true,
    },
    coordinates: { type: Schema.Types.Mixed, required: true },
    color: { type: String, required: true, default: '#2563eb' },
    thickness: { type: Number, required: true, default: 2 },
    opacity: { type: Number, required: true, default: 1 },
    textContent: { type: String, default: '' },
    fontSize: { type: Number, default: 16 },
  },
  { timestamps: true }
);

const NotePageSchema = new Schema(
  {
    id: { type: String, required: true },
    title: { type: String, default: 'Page 1' },
    htmlContent: { type: String, default: '' },
    strokes: { type: [Schema.Types.Mixed], default: [] },
    shapes: { type: [Schema.Types.Mixed], default: [] },
    images: { type: [Schema.Types.Mixed], default: [] },
    backgroundColor: { type: String, default: '#ffffff' },
    backgroundImage: { type: String, default: '' },
    backgroundOpacity: { type: Number, default: 0.35 },
    paperPattern: { type: String, enum: ['none', 'grid', 'lined', 'dots'], default: 'grid' },
  },
  { _id: false }
);

const NoteSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, default: 'Untitled Note' },
    content: { type: String, default: '' },
    mode: { type: String, enum: ['typing', 'handwriting', 'mixed'], default: 'mixed' },
    coverPattern: { type: String, default: 'none' },
    pages: { type: [NotePageSchema], default: [] },
    cloudinaryPublicId: { type: String, default: '' },
    cloudinaryNoteUrl: { type: String, default: '' },
    storageProvider: { type: String, enum: ['cloudinary', 'local'], default: 'local' },
    storageSizeBytes: { type: Number, default: 0 },
    isFavorite: { type: Boolean, default: false },
    isDeleted: { type: Boolean, default: false },
    lastOpenedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const BookmarkSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    pdfId: { type: Schema.Types.ObjectId, ref: 'PdfDocument', required: true, index: true },
    pageNumber: { type: Number, required: true, min: 1 },
    title: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

const AIConversationMessageSchema = new Schema(
  {
    id: { type: String, required: true },
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, default: '' },
    sources: { type: [Schema.Types.Mixed], default: [] },
    toolSteps: { type: [String], default: [] },
    pendingActions: { type: [Schema.Types.Mixed], default: [] },
    createdAt: { type: String, required: true },
  },
  { _id: false }
);

const AIConversationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, default: 'New Conversation' },
    summary: { type: String, default: '' },
    contextMode: {
      type: String,
      enum: ['current_pdf', 'selected_pages', 'all_pdfs', 'saved_notes', 'general'],
      default: 'all_pdfs',
    },
    activePdfId: { type: String, default: '' },
    messages: { type: [AIConversationMessageSchema], default: [] },
  },
  { timestamps: true }
);

const DocumentChunkSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    pdfId: { type: Schema.Types.ObjectId, ref: 'PdfDocument', required: true, index: true },
    pdfTitle: { type: String, default: '' },
    pageNumber: { type: Number, required: true, min: 1 },
    chunkIndex: { type: Number, required: true, min: 0 },
    content: { type: String, required: true },
    embedding: { type: [Number], default: [] },
  },
  { timestamps: true }
);
DocumentChunkSchema.index({ userId: 1, pdfId: 1, pageNumber: 1, chunkIndex: 1 });

const StudyPlanSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true },
    goal: { type: String, default: '' },
    durationDays: { type: Number, default: 7 },
    topics: { type: [Schema.Types.Mixed], default: [] },
    schedule: { type: [Schema.Types.Mixed], default: [] },
    progress: { type: Number, default: 0 },
    sourcePdfIds: { type: [String], default: [] },
    sourceNoteIds: { type: [String], default: [] },
  },
  { timestamps: true }
);

const QuizSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true },
    difficulty: { type: String, enum: ['beginner', 'intermediate', 'advanced'], default: 'intermediate' },
    topic: { type: String, default: '' },
    sourcePdfIds: { type: [String], default: [] },
    sourceNoteIds: { type: [String], default: [] },
    questions: { type: [Schema.Types.Mixed], default: [] },
    score: { type: Number, default: 0 },
    totalQuestions: { type: Number, default: 0 },
    weakTopics: { type: [String], default: [] },
  },
  { timestamps: true }
);

export const UserModel = mongoose.models.User || mongoose.model('User', UserSchema);
export const PdfModel = mongoose.models.PdfDocument || mongoose.model('PdfDocument', PdfSchema);
export const AnnotationModel = mongoose.models.Annotation || mongoose.model('Annotation', AnnotationSchema);
export const NoteModel = mongoose.models.Note || mongoose.model('Note', NoteSchema);
export const BookmarkModel = mongoose.models.Bookmark || mongoose.model('Bookmark', BookmarkSchema);
export const AIConversationModel =
  mongoose.models.AIConversation || mongoose.model('AIConversation', AIConversationSchema);
export const DocumentChunkModel =
  mongoose.models.DocumentChunk || mongoose.model('DocumentChunk', DocumentChunkSchema);
export const StudyPlanModel =
  mongoose.models.StudyPlan || mongoose.model('StudyPlan', StudyPlanSchema);
export const QuizModel = mongoose.models.Quiz || mongoose.model('Quiz', QuizSchema);

