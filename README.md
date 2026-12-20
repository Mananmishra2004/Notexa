<div align="center">
  <img src="frontend/assets/images/logo.jpg" alt="Notexa Logo" width="88" height="88" style="border-radius: 18px;" />
  <h1>Notexa</h1>
  <p><strong>Think. Write. Understand.</strong></p>
  <p>
    A full-stack study and productivity workspace combining a layered PDF reader &amp; annotator,
    multi-page rich-text &amp; handwritten notebooks, and a Gemini-powered AI assistant.
  </p>
  <p>
    <a href="https://notexa-1.web.app"><strong>Live App (Firebase)</strong></a>
    &nbsp;·&nbsp;
    <a href="https://notexa-8knh.onrender.com/api/health"><strong>API Health (Render)</strong></a>
  </p>
</div>

---

## Features

### PDF Library & Layered Reader
- Upload up to 10 PDFs at once (25 MB per file), with automatic background text extraction and indexing for AI search.
- Real PDF text selection layer (`pdfjs-dist`), search, bookmarks, favorites, recents, and Trash with **Delete All**.
- Non-destructive annotation layer (pen, highlighter, shapes, text, move/edit) with smooth GPU-accelerated zoom (`50%`–`200%`, Fit to Page, `Ctrl + Wheel`, `Ctrl + +/-/0`).
- Download original PDFs or export flattened **annotated PDFs** (`pdf-lib`).

### Rich-Text & Handwritten Notes
- Multi-page notebooks with typing, freehand ink, shapes, sticky notes, embedded images, page background images, and paper patterns (`grid`, `lined`, `dots`, `none`).
- Smooth zoom controls matching the PDF reader, full selection preservation, undo support, and note duplication.
- **Improve Writing** supports both typed text and rendered handwriting/sticky notes (via Gemini Vision), applying improvements directly to the note page.
- Live global search across both **Notes** and **PDFs** with instant suggestions and keyboard navigation.

### AI Assistant (Gemini + LangGraph + RAG)
- **Context-aware streaming chat** (Server-Sent Events) across current PDF, selected pages, all PDFs, saved notes, or general chat.
- Embedded **Chat with AI** and **Tools & Quiz** panels inside both the PDF Reader and Note Editor, plus a dedicated AI Assistant workspace.
- **RAG & PDF Tools**: semantic search across indexed chunks, exact PDF stats (page/word/character counts), full-document summarization, and user-confirmed actions (rename PDF, categorize PDF, save generated note).
- **Note Actions**: generate notes from PDFs, improve writing, summarize notes, explain selected text, generate examples, and interview prep.
- **Quiz & Interview Prep**: generate MCQ, interview, coding, or mixed quizzes with automated evaluation and independently scrollable question view.
- **Study Planner**: generate multi-day study plans with progress tracking and topic toggles.
- Full AI conversation history management in **Settings** (delete individual conversations or delete all).

### Workspace, Auth & Storage
- Multi-user authentication using `bcrypt`, JWT (`httpOnly` `SameSite=None` cookie **and** `Authorization: Bearer` token fallback so cross-origin browsers with third-party cookie restrictions stay signed in).
- **Plum, Sage & Parchment** light/dark theme persisted per user and in `localStorage`, mobile-responsive layout.
- MongoDB Atlas storage with an automatic local JSON fallback (`.data/`) when `MONGODB_URI` is not set.
- Cloudinary storage for PDFs, note snapshots, embedded/background images, and avatars (with local disk fallback under `uploads/`).
- **Permanent account deletion** wipes user records, AI history, local files, **and** all associated Cloudinary assets (PDFs, note snapshots, note images, avatars, and user-scoped folders).

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS 4, React Router 7, Axios, Lucide Icons, Konva, `pdfjs-dist`, `react-markdown`, `highlight.js`, `zod` |
| **Backend** | Node.js, Express 4, TypeScript (`tsx`), Mongoose (MongoDB), Multer, `pdf-lib`, `jsonwebtoken`, `bcryptjs`, `cookie-parser`, `zod` |
| **AI** | Google GenAI SDK (`@google/genai`), LangGraph (`@langchain/langgraph`), LangChain Core (`@langchain/core`) |
| **Storage & Hosting** | Cloudinary, MongoDB Atlas, Firebase Hosting (frontend), Render (backend) |

---

## Project Structure

```text
notespace/
├── frontend/
│   ├── assets/images/        # App logo and auth background artwork
│   ├── components/           # Shared UI, GlobalSearchBar, PdfAnnotationLayer, ai/
│   ├── context/              # AuthContext, ThemeContext, ToastContext
│   ├── layouts/              # WorkspaceLayout (sidebar, topbar, search, theme toggle)
│   ├── pages/                # Dashboard, PDFs, PdfReader, Notes, NoteEditor, AI, Trash, Settings, Profile, Auth
│   ├── services/             # api.ts (Axios, Bearer auth, blob downloads), aiApi.ts (SSE streaming)
│   ├── types/                # Shared TypeScript interfaces
│   ├── App.tsx               # Route definitions and auth guards
│   └── index.css             # Tailwind v4 theme tokens, textLayer CSS, utilities
├── server/
│   ├── ai/
│   │   ├── agents/           # Note, quiz, and study plan workflows
│   │   ├── graphs/           # LangGraph agent orchestration & streaming tool loop
│   │   ├── memory/           # Conversation history & summarization
│   │   ├── prompts/          # System prompts
│   │   ├── retrieval/        # PDF text extraction & RAG chunking/search
│   │   ├── services/         # geminiClient.js, aiStore.js
│   │   ├── tools/            # PDF & question tools
│   │   └── validators/       # Zod schemas & rate limiter
│   ├── config/               # env.ts, database.ts, cloudinary.ts
│   ├── controllers/          # auth, pdf, note, dashboard, ai controllers
│   ├── middleware/           # CORS origin check, CSRF protection, JWT requireAuth
│   ├── models/               # Mongoose schemas
│   ├── routes/               # Express route definitions
│   └── utils/                # Sanitization & safe path helpers
├── server.ts                 # Express server entrypoint (serves Vite in dev, API/dist in prod)
├── firebase.json             # Firebase Hosting config (SPA rewrites & caching headers)
├── vite.config.ts            # Vite configuration
└── .env.production           # Public VITE_API_URL for Firebase Hosting builds
```

---

## Local Development

### Prerequisites
- Node.js 18+ (20+ recommended)
- A Google Gemini API key
- *(Optional)* MongoDB connection URI — falls back to `.data/` JSON files if omitted
- *(Optional)* Cloudinary credentials — falls back to local `uploads/` directory if omitted

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Create `server/.env`:
```env
PORT=5000
NODE_ENV=development
JWT_SECRET=replace-with-a-long-random-secret

# Gemini AI (use GEMINI_API_KEY, or comma-separated GEMINI_API_KEYS)
GEMINI_API_KEY=your-gemini-api-key

# Optional: MongoDB Atlas (falls back to .data/ JSON storage if omitted)
MONGODB_URI=mongodb+srv://...

# Optional: Cloudinary (falls back to local uploads/ if omitted)
CLOUDINARY_CLOUD_NAME=your-cloud-name
CLOUDINARY_API_KEY=your-api-key
CLOUDINARY_API_SECRET=your-api-secret
# Or use CLOUDINARY_URL=cloudinary://...

# Optional: extra comma-separated CORS origins
ALLOWED_ORIGINS=http://localhost:5173
```

### 3. Start the app
```bash
npm run dev
```
This runs the Express API and Vite middleware together on `http://localhost:5000`.

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start backend + Vite dev middleware with `nodemon` & `tsx` |
| `npm run start` | Run `server.ts` directly with Node |
| `npm run build` | Build the production frontend into `dist/` |
| `npm run preview` | Preview the built frontend locally |
| `npm run lint` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm run clean` | Remove `dist` and compiled `server.js` |

---

## API Overview

Base URL in production: `https://notexa-8knh.onrender.com/api`

| Area | Endpoints |
| --- | --- |
| **Health** | `GET /api/health` |
| **Auth** | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `PATCH /auth/profile`, `PUT /auth/password`, `POST /auth/avatar`, `GET /auth/avatar/:fileName`, `DELETE /auth/account` |
| **Dashboard** | `GET /dashboard/summary` |
| **PDFs** | `GET /pdfs`, `POST /pdfs/upload`, `GET /pdfs/:id`, `GET /pdfs/:id/file`, `GET /pdfs/:id/export`, `PATCH /pdfs/:id`, `DELETE /pdfs/:id`, `GET /pdfs/:id/annotations`, `PUT /pdfs/:id/annotations`, `GET /pdfs/:id/bookmarks`, `POST /pdfs/:id/bookmarks`, `DELETE /pdfs/bookmarks/:bookmarkId` |
| **Notes** | `GET /notes`, `POST /notes`, `POST /notes/images`, `GET /notes/images/:fileName`, `GET /notes/:id`, `PATCH /notes/:id`, `POST /notes/:id/duplicate`, `DELETE /notes/:id` |
| **AI** | `POST /ai/chat` (SSE), `GET/POST /ai/conversations`, `GET/PATCH/DELETE /ai/conversations/:id`, `POST /ai/documents/index`, `POST /ai/pdf/search`, `POST /ai/notes/generate`, `POST /ai/quiz/generate`, `GET /ai/quizzes`, `POST /ai/quizzes/:id/evaluate`, `POST /ai/study-plan/generate`, `GET /ai/study-plans`, `PATCH /ai/study-plans/:id/topic`, `DELETE /ai/study-plans/:id`, `POST /ai/actions/confirm` |

---

## Deployment

### Backend (Render)
1. Push your repository to GitHub and create a **Web Service** on Render.
2. Set the start command to run `server.ts` (e.g. `npx tsx server.ts`).
3. Configure environment variables in Render:
   - `NODE_ENV=production`
   - `JWT_SECRET` (fixed secret so sessions survive restarts)
   - `MONGODB_URI`
   - `GEMINI_API_KEY` (or `GEMINI_API_KEYS`)
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (or `CLOUDINARY_URL`)
   - `ALLOWED_ORIGINS` (optional — `https://notexa-1.web.app` and `https://notexa-1.firebaseapp.com` are already allowlisted by default; add any custom domains comma-separated)

### Frontend (Firebase Hosting)
`.env.production` sets `VITE_API_URL=https://notexa-8knh.onrender.com`, and `firebase.json` serves `dist/` with SPA rewrites and asset caching.

```powershell
firebase login
firebase use --add
npm run build
firebase deploy --only hosting
```

---

## Security Highlights
- Strict CORS allowlist with `Access-Control-Allow-Credentials: true` and `Vary: Origin` (never wildcard `*` with credentials).
- CSRF validation on mutating requests (`X-Requested-With`, `Authorization: Bearer`, and origin checks).
- HTML sanitization for rich-text notes and safe upload path resolution to prevent path traversal.
- Rate limiting on AI endpoints and validated inputs via `zod`.
- Complete Cloudinary & database cleanup on permanent account deletion.
