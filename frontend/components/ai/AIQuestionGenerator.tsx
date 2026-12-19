import { useEffect, useState, type FormEvent } from 'react';
import { HelpCircle, Loader2, Send, CheckCircle2, X, AlertCircle } from 'lucide-react';
import { aiApi } from '../../services/aiApi';
import { useToast } from '../../context/ToastContext';
import { getErrorMessage } from '../../utils/format';
import type { PdfDocument, QuizDocument } from '../../types';

interface AIQuestionGeneratorProps {
  pdfs?: PdfDocument[];
  defaultPdfId?: string;
  onClose?: () => void;
}

export function AIQuestionGenerator({
  pdfs = [],
  defaultPdfId = '',
  onClose,
}: AIQuestionGeneratorProps) {
  const { showToast } = useToast();

  const [quizzes, setQuizzes] = useState<QuizDocument[]>([]);
  const [activeQuiz, setActiveQuiz] = useState<QuizDocument | null>(null);
  const [pdfId, setPdfId] = useState(defaultPdfId);
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState<'beginner' | 'intermediate' | 'advanced'>('intermediate');
  const [questionType, setQuestionType] = useState<'mcq' | 'interview' | 'coding' | 'mixed'>('mixed');
  const [count, setCount] = useState(5);
  const [generating, setGenerating] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});

  useEffect(() => {
    if (defaultPdfId) setPdfId(defaultPdfId);
  }, [defaultPdfId]);

  useEffect(() => {
    let cancelled = false;
    aiApi
      .listQuizzes()
      .then((list) => {
        if (cancelled) return;
        setQuizzes(list || []);
        if (list.length > 0) {
          setActiveQuiz(list[0]);
          const initial: Record<string, string> = {};
          for (const q of list[0].questions) {
            if (q.userAnswer) initial[q.id] = q.userAnswer;
          }
          setAnswers(initial);
        }
      })
      .catch(() => {});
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
    setAnswers(map);
  };

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    if (!pdfId && !topic.trim()) {
      showToast('Select a PDF or enter a topic first.', 'info');
      return;
    }
    setGenerating(true);
    try {
      const { quiz } = await aiApi.generateQuiz({
        pdfId: pdfId || undefined,
        topic: topic.trim() || undefined,
        difficulty,
        questionType,
        count,
      });
      setQuizzes((prev) => [quiz, ...prev]);
      selectQuiz(quiz);
      showToast('Questions generated.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Unable to generate questions.'), 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleEvaluate = async () => {
    if (!activeQuiz) return;
    setEvaluating(true);
    try {
      const payload = activeQuiz.questions.map((q) => ({
        questionId: q.id,
        userAnswer: answers[q.id] || '',
      }));
      const evaluated = await aiApi.evaluateQuiz(activeQuiz.id, payload);
      setActiveQuiz(evaluated);
      setQuizzes((prev) => prev.map((qz) => (qz.id === evaluated.id ? evaluated : qz)));
      showToast(`Scored ${evaluated.score} / ${evaluated.totalQuestions}`, 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to evaluate answers.'), 'error');
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 overflow-hidden bg-[#F7EEDB] dark:bg-[#1A161C]">
      {onClose && (
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 shrink-0">
          <div className="flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Generate Questions
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to chat"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <X className="h-3.5 w-3.5" />
            <span>Back to Chat</span>
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 space-y-4">
          <form
            onSubmit={handleGenerate}
            className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-xs"
          >
            <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Question Settings
            </h4>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Source PDF (optional)
              </label>
              <select
                value={pdfId}
                onChange={(e) => setPdfId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">All / Topic Only</option>
                {pdfs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Topic Focus (optional)
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Neural Networks, Chapter 2"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Difficulty
                </label>
                <select
                  value={difficulty}
                  onChange={(e) =>
                    setDifficulty(e.target.value as 'beginner' | 'intermediate' | 'advanced')
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100"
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
                  value={questionType}
                  onChange={(e) =>
                    setQuestionType(e.target.value as 'mcq' | 'interview' | 'coding' | 'mixed')
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="mixed">Mixed</option>
                  <option value="mcq">MCQ</option>
                  <option value="interview">Short / Interview</option>
                  <option value="coding">Coding</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Count
                </label>
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={count}
                  onChange={(e) => setCount(Math.max(1, Math.min(15, Number(e.target.value))))}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={generating}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <HelpCircle className="h-3.5 w-3.5" />}
              <span>{generating ? 'Generating...' : 'Generate Questions'}</span>
            </button>
          </form>

          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
            <h4 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2.5">
              Generated Sets ({quizzes.length})
            </h4>
            {quizzes.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No question sets yet. Generate one from your PDF or topic.
              </p>
            ) : (
              <ul className="space-y-1.5 max-h-60 overflow-y-auto">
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

        <div className="lg:col-span-8">
          {!activeQuiz ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
              <HelpCircle className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                Generate study questions from any PDF or topic
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Practice with MCQs, short-answer, or coding prompts and check your answers instantly.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
                <div>
                  <h4 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {activeQuiz.title}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    {activeQuiz.topic} · {activeQuiz.difficulty} · {activeQuiz.totalQuestions} questions
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Score</p>
                  <p className="font-display text-lg font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                    {activeQuiz.score} / {activeQuiz.totalQuestions}
                  </p>
                </div>
              </div>

              {activeQuiz.weakTopics && activeQuiz.weakTopics.length > 0 && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/60 dark:bg-amber-950/20 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">Topics to review: </span>
                    <span>{activeQuiz.weakTopics.join(' · ')}</span>
                  </div>
                </div>
              )}

              <div className="space-y-3.5">
                {activeQuiz.questions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5"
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
                          const selected = (answers[q.id] || '') === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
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
                        value={answers[q.id] || ''}
                        onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                        placeholder="Write your answer..."
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
                      />
                    )}

                    {q.feedback && (
                      <div
                        className={`rounded-xl border px-3 py-2 text-xs flex items-start gap-2 ${
                          q.isCorrect
                            ? 'border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                            : 'border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>{q.feedback}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  disabled={evaluating}
                  onClick={handleEvaluate}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {evaluating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  <span>{evaluating ? 'Checking...' : 'Check Answers'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
