import { useEffect, useState, type FormEvent } from 'react';
import {
  Bot,
  GraduationCap,
  CalendarCheck2,
  CheckCircle2,
  Circle,
  Loader2,
  Trash2,
  Send,
  AlertCircle,
} from 'lucide-react';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout';
import { AIAssistant } from '../components/ai/AIAssistant';
import { aiApi } from '../services/aiApi';
import { noteApi, pdfApi } from '../services/api';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../utils/format';
import type {
  NoteDocument,
  PdfDocument,
  QuizDocument,
  StudyPlanDocument,
} from '../types';

type AiWorkspaceTab = 'chat' | 'quizzes' | 'planner';

export function AiAssistantPage() {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<AiWorkspaceTab>('chat');

  const [pdfs, setPdfs] = useState<PdfDocument[]>([]);
  const [notes, setNotes] = useState<NoteDocument[]>([]);

  // Quiz state
  const [quizzes, setQuizzes] = useState<QuizDocument[]>([]);
  const [activeQuiz, setActiveQuiz] = useState<QuizDocument | null>(null);
  const [quizPdfId, setQuizPdfId] = useState('');
  const [quizNoteId, setQuizNoteId] = useState('');
  const [quizTopic, setQuizTopic] = useState('');
  const [quizDifficulty, setQuizDifficulty] = useState<'beginner' | 'intermediate' | 'advanced'>('intermediate');
  const [quizType, setQuizType] = useState<'mcq' | 'interview' | 'coding' | 'mixed'>('mixed');
  const [quizCount, setQuizCount] = useState(5);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [evaluatingQuiz, setEvaluatingQuiz] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});

  // Study Planner state
  const [studyPlans, setStudyPlans] = useState<StudyPlanDocument[]>([]);
  const [activePlan, setActivePlan] = useState<StudyPlanDocument | null>(null);
  const [planGoal, setPlanGoal] = useState('');
  const [planDays, setPlanDays] = useState(7);
  const [selectedPlanPdfIds, setSelectedPlanPdfIds] = useState<string[]>([]);
  const [selectedPlanNoteIds, setSelectedPlanNoteIds] = useState<string[]>([]);
  const [generatingPlan, setGeneratingPlan] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadData() {
      try {
        const [pdfRes, noteRes, quizList, planList] = await Promise.all([
          pdfApi.list({ filter: 'active', limit: 50 }),
          noteApi.list({ filter: 'active', limit: 50 }),
          aiApi.listQuizzes(),
          aiApi.listStudyPlans(),
        ]);
        if (cancelled) return;
        setPdfs(pdfRes.pdfs || []);
        setNotes(noteRes.notes || []);
        setQuizzes(quizList || []);
        if (quizList.length > 0) {
          setActiveQuiz(quizList[0]);
          const initialAnswers: Record<string, string> = {};
          for (const q of quizList[0].questions) {
            if (q.userAnswer) initialAnswers[q.id] = q.userAnswer;
          }
          setQuizAnswers(initialAnswers);
        }
        setStudyPlans(planList || []);
        if (planList.length > 0) {
          setActivePlan(planList[0]);
        }
      } catch {
        // non-blocking initial fetch
      }
    }
    void loadData();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectQuiz = (quiz: QuizDocument) => {
    setActiveQuiz(quiz);
    const map: Record<string, string> = {};
    for (const q of quiz.questions) {
      if (q.userAnswer) map[q.id] = q.userAnswer;
    }
    setQuizAnswers(map);
  };

  const handleGenerateQuiz = async (e: FormEvent) => {
    e.preventDefault();
    if (!quizPdfId && !quizNoteId && !quizTopic.trim()) {
      showToast('Select a PDF, note, or enter a topic first.', 'info');
      return;
    }
    setGeneratingQuiz(true);
    try {
      const { quiz } = await aiApi.generateQuiz({
        pdfId: quizPdfId || undefined,
        noteId: quizNoteId || undefined,
        topic: quizTopic.trim() || undefined,
        difficulty: quizDifficulty,
        questionType: quizType,
        count: quizCount,
      });
      setQuizzes((prev) => [quiz, ...prev]);
      selectQuiz(quiz);
      showToast('Quiz generated.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Unable to generate quiz.'), 'error');
    } finally {
      setGeneratingQuiz(false);
    }
  };

  const handleEvaluateQuiz = async () => {
    if (!activeQuiz) return;
    setEvaluatingQuiz(true);
    try {
      const answersPayload = activeQuiz.questions.map((q) => ({
        questionId: q.id,
        userAnswer: quizAnswers[q.id] || '',
      }));
      const evaluated = await aiApi.evaluateQuiz(activeQuiz.id, answersPayload);
      setActiveQuiz(evaluated);
      setQuizzes((prev) => prev.map((qz) => (qz.id === evaluated.id ? evaluated : qz)));
      showToast(`Scored ${evaluated.score} / ${evaluated.totalQuestions}`, 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to evaluate quiz answers.'), 'error');
    } finally {
      setEvaluatingQuiz(false);
    }
  };

  const handleGenerateStudyPlan = async (e: FormEvent) => {
    e.preventDefault();
    if (!planGoal.trim()) {
      showToast('Describe your study goal first.', 'info');
      return;
    }
    setGeneratingPlan(true);
    try {
      const created = await aiApi.generateStudyPlan({
        goal: planGoal.trim(),
        durationDays: planDays,
        pdfIds: selectedPlanPdfIds,
        noteIds: selectedPlanNoteIds,
      });
      setStudyPlans((prev) => [created, ...prev]);
      setActivePlan(created);
      setPlanGoal('');
      showToast('Study plan created.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to create study plan.'), 'error');
    } finally {
      setGeneratingPlan(false);
    }
  };

  const handleToggleTopic = async (topicId: string, completed: boolean) => {
    if (!activePlan) return;
    try {
      const updated = await aiApi.toggleStudyTopic(activePlan.id, topicId, completed);
      setActivePlan(updated);
      setStudyPlans((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    } catch (err) {
      showToast(getErrorMessage(err, 'Unable to update topic progress.'), 'error');
    }
  };

  const handleDeletePlan = async (planId: string) => {
    try {
      await aiApi.deleteStudyPlan(planId);
      const remaining = studyPlans.filter((p) => p.id !== planId);
      setStudyPlans(remaining);
      if (activePlan?.id === planId) {
        setActivePlan(remaining[0] || null);
      }
      showToast('Study plan removed.', 'info');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to delete study plan.'), 'error');
    }
  };

  return (
    <WorkspaceLayout
      title="AI Study Studio"
      subtitle="Chat with your PDFs & notes, practice interview quizzes, and track personalized study plans"
    >
      {/* Top Section Tabs */}
      <div className="mb-4 flex items-center gap-2 overflow-x-auto no-scrollbar flex-nowrap sm:flex-wrap pb-0.5">
        <button
          type="button"
          onClick={() => setActiveTab('chat')}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
            activeTab === 'chat'
              ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <Bot className="h-4 w-4" />
          <span>AI Chat &amp; Research</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('quizzes')}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
            activeTab === 'quizzes'
              ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <GraduationCap className="h-4 w-4" />
          <span>Quiz &amp; Interview Prep</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('planner')}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
            activeTab === 'planner'
              ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <CalendarCheck2 className="h-4 w-4" />
          <span>Study Planner</span>
        </button>
      </div>

      {/* Tab 1: Full Agentic Chat */}
      {activeTab === 'chat' && (
        <div className="h-[calc(100dvh-12.5rem)] min-h-[420px] sm:min-h-[560px] overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-[#FDFAF3] dark:bg-slate-900 shadow-xs">
          <AIAssistant pdfs={pdfs} defaultContextMode="all_pdfs" />
        </div>
      )}

      {/* Tab 2: Quiz & Interview Evaluator */}
      {activeTab === 'quizzes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:h-[calc(100dvh-12.5rem)] lg:min-h-[540px] lg:overflow-hidden">
          <div className="lg:col-span-4 flex flex-col gap-4 lg:h-full lg:min-h-0">
            <form
              onSubmit={handleGenerateQuiz}
              className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3.5 shadow-xs shrink-0"
            >
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Generate Quiz or Interview Set
              </h2>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Source PDF (optional)
                </label>
                <select
                  value={quizPdfId}
                  onChange={(e) => setQuizPdfId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">Any / None</option>
                  {pdfs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Source Note (optional)
                </label>
                <select
                  value={quizNoteId}
                  onChange={(e) => setQuizNoteId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">Any / None</option>
                  {notes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Topic Focus
                </label>
                <input
                  type="text"
                  value={quizTopic}
                  onChange={(e) => setQuizTopic(e.target.value)}
                  placeholder="e.g. Distributed Consensus, React Hooks"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Difficulty
                  </label>
                  <select
                    value={quizDifficulty}
                    onChange={(e) =>
                      setQuizDifficulty(e.target.value as 'beginner' | 'intermediate' | 'advanced')
                    }
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1.5 text-xs"
                  >
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Format
                  </label>
                  <select
                    value={quizType}
                    onChange={(e) =>
                      setQuizType(e.target.value as 'mcq' | 'interview' | 'coding' | 'mixed')
                    }
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1.5 text-xs"
                  >
                    <option value="mixed">Mixed</option>
                    <option value="mcq">MCQ</option>
                    <option value="interview">Interview</option>
                    <option value="coding">Coding</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Questions
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={quizCount}
                    onChange={(e) => setQuizCount(Math.max(1, Math.min(15, Number(e.target.value))))}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={generatingQuiz}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {generatingQuiz ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <GraduationCap className="h-3.5 w-3.5" />}
                <span>{generatingQuiz ? 'Generating...' : 'Generate Quiz'}</span>
              </button>
            </form>

            {/* Past Quizzes */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs flex flex-col lg:flex-1 lg:min-h-0">
              <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-3 shrink-0">
                Saved Quizzes ({quizzes.length})
              </h3>
              {quizzes.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No quizzes yet. Generate one above from your notes or PDFs.
                </p>
              ) : (
                <ul className="space-y-1.5 max-h-60 lg:max-h-none lg:flex-1 overflow-y-auto pr-1">
                  {quizzes.map((qz) => (
                    <li key={qz.id}>
                      <button
                        type="button"
                        onClick={() => selectQuiz(qz)}
                        className={`w-full rounded-xl border px-3 py-2 text-left transition-colors ${
                          activeQuiz?.id === qz.id
                            ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
                            : 'border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {qz.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                          {qz.difficulty} · {qz.score}/{qz.totalQuestions} scored
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="lg:col-span-8 lg:h-full lg:min-h-0 flex flex-col">
            {!activeQuiz ? (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center lg:h-full flex flex-col items-center justify-center">
                <GraduationCap className="mx-auto h-8 w-8 text-slate-400" />
                <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                  Select or generate a quiz to begin practicing
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Receive instant grading, explanations, and weak-topic diagnostics.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs flex flex-col lg:h-full lg:min-h-0 overflow-hidden">
                {/* Pinned Quiz Header */}
                <div className="px-5 pt-4 pb-3.5 border-b border-slate-100 dark:border-slate-800 shrink-0 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                        {activeQuiz.title}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {activeQuiz.topic} · {activeQuiz.difficulty} · {activeQuiz.totalQuestions} questions
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Current Score</p>
                      <p className="font-display text-lg font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                        {activeQuiz.score} / {activeQuiz.totalQuestions}
                      </p>
                    </div>
                  </div>

                  {activeQuiz.weakTopics && activeQuiz.weakTopics.length > 0 && (
                    <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/60 dark:bg-amber-950/20 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold">Topics to review: </span>
                        <span>{activeQuiz.weakTopics.join(' · ')}</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Independently Scrollable Questions Section */}
                <div className="flex-1 min-h-0 lg:overflow-y-auto px-5 py-4 space-y-4">
                  {activeQuiz.questions.map((q, idx) => (
                    <div
                      key={q.id}
                      className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          <span className="font-mono text-indigo-600 dark:text-indigo-400 mr-2">
                            Q{idx + 1}.
                          </span>
                          {q.question}
                        </p>
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 uppercase shrink-0">
                          {q.type}
                        </span>
                      </div>

                      {q.type === 'mcq' && q.options.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {q.options.map((opt) => {
                            const selected = (quizAnswers[q.id] || '') === opt;
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() =>
                                  setQuizAnswers((prev) => ({ ...prev, [q.id]: opt }))
                                }
                                className={`rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                                  selected
                                    ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-200 font-medium'
                                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <textarea
                          rows={3}
                          value={quizAnswers[q.id] || ''}
                          onChange={(e) =>
                            setQuizAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                          }
                          placeholder="Write your answer or code explanation..."
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
                        />
                      )}

                      {q.feedback && (
                        <div
                          className={`rounded-xl border px-3 py-2 text-xs ${
                            q.isCorrect
                              ? 'border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                              : 'border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
                          }`}
                        >
                          {q.feedback}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Pinned Submit Bar */}
                <div className="flex justify-end px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shrink-0">
                  <button
                    type="button"
                    disabled={evaluatingQuiz}
                    onClick={handleEvaluateQuiz}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {evaluatingQuiz ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                    <span>{evaluatingQuiz ? 'Evaluating...' : 'Submit & Evaluate Answers'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Study Planner */}
      {activeTab === 'planner' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:h-[calc(100dvh-12.5rem)] lg:min-h-[540px] lg:overflow-hidden">
          <div className="lg:col-span-4 flex flex-col gap-4 lg:h-full lg:min-h-0">
            <form
              onSubmit={handleGenerateStudyPlan}
              className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3.5 shadow-xs shrink-0"
            >
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Create Study &amp; Revision Plan
              </h2>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Learning Goal
                </label>
                <input
                  type="text"
                  value={planGoal}
                  onChange={(e) => setPlanGoal(e.target.value)}
                  placeholder="e.g. Master Operating Systems exam syllabus"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Duration (Days)
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={planDays}
                  onChange={(e) => setPlanDays(Math.max(1, Math.min(30, Number(e.target.value))))}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums focus:border-indigo-500 focus:outline-none"
                />
              </div>

              {pdfs.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Include PDFs (optional)
                  </p>
                  <div className="max-h-28 overflow-y-auto space-y-1 rounded-xl border border-slate-200 dark:border-slate-800 p-2">
                    {pdfs.map((p) => {
                      const checked = selectedPlanPdfIds.includes(p.id);
                      return (
                        <label key={p.id} className="flex items-center gap-2 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedPlanPdfIds((prev) =>
                                e.target.checked ? [...prev, p.id] : prev.filter((x) => x !== p.id)
                              )
                            }
                            className="accent-indigo-600"
                          />
                          <span className="truncate">{p.title}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {notes.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Include Notes (optional)
                  </p>
                  <div className="max-h-28 overflow-y-auto space-y-1 rounded-xl border border-slate-200 dark:border-slate-800 p-2">
                    {notes.map((n) => {
                      const checked = selectedPlanNoteIds.includes(n.id);
                      return (
                        <label key={n.id} className="flex items-center gap-2 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedPlanNoteIds((prev) =>
                                e.target.checked ? [...prev, n.id] : prev.filter((x) => x !== n.id)
                              )
                            }
                            className="accent-indigo-600"
                          />
                          <span className="truncate">{n.title}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={generatingPlan}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {generatingPlan ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarCheck2 className="h-3.5 w-3.5" />}
                <span>{generatingPlan ? 'Building Plan...' : 'Build Study Plan'}</span>
              </button>
            </form>

            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs flex flex-col lg:flex-1 lg:min-h-0">
              <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-3 shrink-0">
                Your Study Plans ({studyPlans.length})
              </h3>
              {studyPlans.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No study plans created yet.
                </p>
              ) : (
                <ul className="space-y-2 max-h-60 lg:max-h-none lg:flex-1 overflow-y-auto pr-1">
                  {studyPlans.map((plan) => (
                    <li
                      key={plan.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-colors ${
                        activePlan?.id === plan.id
                          ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
                          : 'border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActivePlan(plan)}
                        className="flex-1 min-w-0 text-left"
                      >
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {plan.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                          {plan.durationDays} days · {plan.progress}% complete
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeletePlan(plan.id)}
                        aria-label="Delete study plan"
                        className="p-1 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="lg:col-span-8 lg:h-full lg:min-h-0 flex flex-col">
            {!activePlan ? (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center lg:h-full flex flex-col items-center justify-center">
                <CalendarCheck2 className="mx-auto h-8 w-8 text-slate-400" />
                <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                  Create a personalized study plan
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Your plan automatically maps topics and daily tasks from your PDFs and notes.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-4 lg:h-full lg:min-h-0">
                {/* Pinned Plan Progress Header */}
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs shrink-0">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                        {activePlan.title}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {activePlan.goal}
                      </p>
                    </div>
                    <span className="font-display text-lg font-bold text-indigo-600 dark:text-indigo-400 tabular-nums shrink-0">
                      {activePlan.progress}%
                    </span>
                  </div>
                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-indigo-600 transition-all"
                      style={{ width: `${activePlan.progress}%` }}
                    />
                  </div>
                </div>

                {/* Independently Scrollable Checklist & Daily Schedule */}
                <div className="flex-1 min-h-0 lg:overflow-y-auto space-y-5 pr-1">

                {/* Trackable Topics */}
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
                    Topic Checklist
                  </h3>
                  <ul className="space-y-2">
                    {activePlan.topics.map((topic) => (
                      <li key={topic.id}>
                        <button
                          type="button"
                          onClick={() => void handleToggleTopic(topic.id, !topic.completed)}
                          className="flex w-full items-start gap-3 rounded-xl border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          {topic.completed ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                          ) : (
                            <Circle className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p
                              className={`text-xs font-semibold ${
                                topic.completed
                                  ? 'line-through text-slate-400'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {topic.title}
                            </p>
                            {topic.description && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                {topic.description}
                              </p>
                            )}
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Daily Schedule */}
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
                    Daily Schedule
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {activePlan.schedule.map((day) => (
                      <div
                        key={day.day}
                        className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">
                            Day {day.day}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            ~{day.estimatedMinutes} min
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
                          {day.title}
                        </p>
                        <ul className="list-disc pl-4 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                          {day.tasks.map((task, idx) => (
                            <li key={idx}>{task}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </WorkspaceLayout>
  );
}
