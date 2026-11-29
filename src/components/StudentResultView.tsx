import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  CheckSquare,
  Copy,
  Download,
  Eye,
  EyeOff,
  Lightbulb,
  Loader2,
  Send,
  Sparkles,
  Square,
} from 'lucide-react';
import type { StudentMode, StudentResultData } from '../types/aiTools';

interface StudentResultViewProps {
  activeMode: StudentMode;
  result: StudentResultData | null;
  loading: boolean;
  error: string | null;
  onExportText: () => void;
}

export function serializeStudentResult(result: StudentResultData): string {
  if (result.mode === 'explain') {
    const d = result.data;
    return [
      `TOPIC: ${d.topicTitle}`,
      '',
      `EXAM DEFINITION:\n${d.examDefinition}`,
      '',
      `SIMPLE ANALOGY:\n${d.desiAnalogy}`,
      '',
      `MEMORY TRICK:\n${d.memoryTrick}`,
      '',
      'STEP-BY-STEP:',
      ...d.stepByStep.map((s, i) => `${i + 1}. ${s}`),
      '',
      'QUICK QUIZ:',
      ...d.flashcards.map((f, i) => `Q${i + 1}: ${f.question}\nA${i + 1}: ${f.answer}`),
    ].join('\n');
  }

  if (result.mode === 'exam') {
    const d = result.data;
    return [
      `SUBJECT: ${d.subjectTitle}`,
      `STRATEGY: ${d.passStrategy}`,
      '',
      'HIGH-PROBABILITY MUST-DO TOPICS:',
      ...d.mustDoTopics.map(
        (t, i) =>
          `${i + 1}. ${t.topic} (${t.chancePercent}% chance)\n   Why: ${t.whyImportant}\n   Exam Answer: ${t.quickAnswer}`,
      ),
      '',
      'HOUR-BY-HOUR PLAN:',
      ...d.hourPlan.map((h, i) => `[ ] ${i + 1}. ${h}`),
      '',
      'SAFE TO SKIM / LEAVE FOR LAST:',
      ...d.safeToSkip.map((s) => `- ${s}`),
    ].join('\n');
  }

  const d = result.data;
  return [
    `VERDICT: ${d.verdict}`,
    '',
    `STEP CHECKED / MISTAKE SPOTLIGHT:\n${d.mistakeStep}`,
    '',
    `WHY IT HAPPENED:\n${d.whyWrong}`,
    '',
    `FIXED SOLUTION:\n${d.fixedSolution}`,
    '',
    `EXAM TIP:\n${d.examTip}`,
  ].join('\n');
}

function CopyButton({
  text,
  label = 'Copy',
  size = 'sm',
}: {
  text: string;
  label?: string;
  size?: 'sm' | 'xs';
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 ${
        size === 'xs' ? 'px-2 py-1 text-xs' : 'px-2.5 py-1.5 text-xs'
      }`}
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-emerald-600" />
          <span className="text-emerald-700">Copied</span>
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5 text-slate-500" />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}

export const StudentResultView: React.FC<StudentResultViewProps> = ({
  activeMode,
  result,
  loading,
  error,
  onExportText,
}) => {
  const [revealedCards, setRevealedCards] = useState<Record<number, boolean>>({});
  const [checkedHours, setCheckedHours] = useState<Record<number, boolean>>({});
  const [followUpInput, setFollowUpInput] = useState('');
  const [refining, setRefining] = useState(false);
  const [refineError, setRefineError] = useState<string | null>(null);
  const [followUps, setFollowUps] = useState<Array<{ question: string; answer: string }>>([]);

  useEffect(() => {
    setRevealedCards({});
    setCheckedHours({});
    setFollowUps([]);
    setRefineError(null);
    setFollowUpInput('');
  }, [result]);

  const handleFollowUp = async (preset?: string) => {
    const instruction = (preset ?? followUpInput).trim();
    if (!instruction || !result || refining) return;

    setRefining(true);
    setRefineError(null);
    try {
      const context =
        followUps.length > 0
          ? followUps[followUps.length - 1].answer
          : serializeStudentResult(result);

      const res = await fetch('/api/ai/refine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentResult: context, instruction }),
      });
      const json = (await res.json()) as { text?: string; error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Could not refine answer.');
      }
      setFollowUps((prev) => [...prev, { question: instruction, answer: json.text || '' }]);
      if (!preset) setFollowUpInput('');
    } catch (err) {
      setRefineError(err instanceof Error ? err.message : 'Unable to process follow-up.');
    } finally {
      setRefining(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
          <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
          <div>
            <p className="text-sm font-semibold text-slate-900">Solving your request...</p>
            <p className="text-xs text-slate-500">Reading text & image carefully</p>
          </div>
        </div>
        <div className="mt-5 space-y-3">
          <div className="h-5 w-2/5 animate-pulse rounded bg-slate-100" />
          <div className="h-24 w-full animate-pulse rounded-xl bg-slate-100" />
          <div className="h-24 w-full animate-pulse rounded-xl bg-slate-100" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-5">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <h3 className="text-sm font-semibold text-rose-900">Something went wrong</h3>
            <p className="mt-1 text-sm text-rose-800">{error}</p>
          </div>
        </div>
      </div>
    );
  }

  if (!result || result.mode !== activeMode) {
    const emptyCopy: Record<StudentMode, { title: string; subtitle: string; points: string[] }> = {
      explain: {
        title: 'Boring topic ko 10 second me samjho',
        subtitle: 'Koi bhi chapter, concept ya textbook page ki photo paste karo.',
        points: [
          'Exam me likhne layak crisp 2-line definition',
          'Cricket / hostel / everyday life wali easy analogy',
          'Memory trick + 3 interactive check flashcards',
        ],
      },
      exam: {
        title: 'Kal paper hai? 80/20 Survival Map banao',
        subtitle: 'Apna syllabus ya pichle saal ke questions (photo/text) daalo.',
        points: [
          'High-chance topics jahan se sabse zyada marks aate hain',
          'Har important topic ka ready-to-write short answer',
          'Bache hue time ke hisaab se panic-free sprint plan',
        ],
      },
      check: {
        title: 'Solution me galti kahan hui? Turant pakdo',
        subtitle: 'Apni rough copy ki photo ya code/math solution paste karo.',
        points: [
          'Exact line/step spotlight jahan sign ya formula galat hua',
          'Simple reason ki kyun galat hua',
          'Clean step-by-step corrected solution',
        ],
      },
    };

    const guide = emptyCopy[activeMode];

    return (
      <div className="flex min-h-[340px] flex-col justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-7">
        <div className="mx-auto max-w-md space-y-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-blue-600">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900">{guide.title}</h3>
            <p className="mt-1 text-sm text-slate-500">{guide.subtitle}</p>
          </div>
          <ul className="space-y-2 border-t border-slate-100 pt-4 text-sm text-slate-600">
            {guide.points.map((pt) => (
              <li key={pt} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                <span>{pt}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  const exportString = serializeStudentResult(result);

  return (
    <div className="space-y-4">
      {/* Output Header Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <BookOpen className="h-4 w-4 text-blue-600" />
          <span className="font-display text-base font-bold text-slate-900">
            {result.mode === 'explain'
              ? result.data.topicTitle
              : result.mode === 'exam'
                ? result.data.subjectTitle
                : `Solution Check: ${result.data.verdict}`}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <CopyButton text={exportString} label="Copy Notes" />
          <button
            type="button"
            onClick={onExportText}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5 text-slate-500" />
            <span>Save .txt</span>
          </button>
        </div>
      </div>

      {/* MODE 1: SAMJHAO EASY */}
      {result.mode === 'explain' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-blue-700">
                Exam-Ready Definition
              </span>
              <CopyButton text={result.data.examDefinition} size="xs" />
            </div>
            <p className="mt-2 text-[15px] font-medium leading-relaxed text-slate-900">
              {result.data.examDefinition}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Real-Life Desi Example
              </span>
              <p className="mt-2 text-sm leading-relaxed text-slate-800">
                {result.data.desiAnalogy}
              </p>
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-800">
                <Lightbulb className="h-3.5 w-3.5" />
                <span>Yaad Rakhne Ki Trick</span>
              </div>
              <p className="mt-2 text-sm font-medium leading-relaxed text-slate-900">
                {result.data.memoryTrick}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Step-by-Step Breakdown
            </h4>
            <ol className="mt-3 space-y-2.5 text-sm text-slate-700">
              {result.data.stepByStep.map((step, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="font-mono-tabular mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-slate-100 text-xs font-semibold text-slate-700">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </div>

          {result.data.flashcards.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Quick Self-Test ({result.data.flashcards.length})
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    const allOpen = result.data.flashcards.every((_, i) => revealedCards[i]);
                    if (allOpen) {
                      setRevealedCards({});
                    } else {
                      const next: Record<number, boolean> = {};
                      result.data.flashcards.forEach((_, i) => {
                        next[i] = true;
                      });
                      setRevealedCards(next);
                    }
                  }}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                >
                  {result.data.flashcards.every((_, i) => revealedCards[i])
                    ? 'Hide All'
                    : 'Reveal All'}
                </button>
              </div>
              <div className="mt-3 space-y-2.5">
                {result.data.flashcards.map((card, idx) => {
                  const open = !!revealedCards[idx];
                  return (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-sm font-semibold text-slate-900">
                          <span className="font-mono-tabular mr-2 text-blue-600">Q{idx + 1}.</span>
                          {card.question}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedCards((prev) => ({ ...prev, [idx]: !prev[idx] }))
                          }
                          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          {open ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5" />
                              <span>Hide</span>
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5" />
                              <span>Answer</span>
                            </>
                          )}
                        </button>
                      </div>
                      {open && (
                        <p className="mt-2.5 border-t border-slate-200/80 pt-2.5 text-sm leading-relaxed text-slate-700">
                          {card.answer}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODE 2: KAL PAPER HAI */}
      {result.mode === 'exam' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-5">
            <span className="text-xs font-semibold uppercase tracking-wider text-blue-700">
              Survival Gameplan
            </span>
            <p className="mt-1.5 text-sm font-medium leading-relaxed text-slate-900">
              {result.data.passStrategy}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Must-Do High-Chance Topics (80/20 Radar)
            </h4>
            <div className="mt-3 space-y-3">
              {result.data.mustDoTopics.map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h5 className="font-display text-base font-bold text-slate-900">
                      {idx + 1}. {item.topic}
                    </h5>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-xs font-bold text-emerald-700">
                        {item.chancePercent}% chance
                      </span>
                      <CopyButton text={item.quickAnswer} label="Copy Answer" size="xs" />
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-emerald-600"
                      style={{
                        width: `${Math.min(100, Math.max(10, item.chancePercent))}%`,
                      }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-slate-500">{item.whyImportant}</p>
                  <p className="mt-2.5 rounded-lg border border-slate-200 bg-white p-3 text-sm leading-relaxed text-slate-800">
                    {item.quickAnswer}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Hour-by-Hour Sprint Checklist
              </h4>
              <div className="mt-3 space-y-2.5">
                {result.data.hourPlan.map((step, idx) => {
                  const done = !!checkedHours[idx];
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        setCheckedHours((prev) => ({ ...prev, [idx]: !prev[idx] }))
                      }
                      className="flex w-full items-start gap-2.5 text-left text-sm text-slate-700 hover:text-slate-900"
                    >
                      {done ? (
                        <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                      ) : (
                        <Square className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                      )}
                      <span className={done ? 'text-slate-400 line-through' : ''}>{step}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Low-ROI Topics (End Me Dekhna / Skip Safe)
              </h4>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                {result.data.safeToSkip.map((skip, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
                    <span>{skip}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* MODE 3: GALTI PAKDO */}
      {result.mode === 'check' && (
        <div className="space-y-4">
          <div
            className={`rounded-2xl border p-5 ${
              result.data.verdict === 'Correct'
                ? 'border-emerald-200 bg-emerald-50/60'
                : 'border-amber-200 bg-amber-50/60'
            }`}
          >
            <div className="flex items-start gap-3">
              {result.data.verdict === 'Correct' ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              ) : (
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              )}
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Mistake Spotlight — {result.data.verdict}
                </p>
                <p className="font-mono-tabular mt-1.5 rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-xs font-semibold text-slate-900">
                  {result.data.mistakeStep}
                </p>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-800">
                  {result.data.whyWrong}
                </p>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-[#0F172A]">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Clean Corrected Solution
              </span>
              <CopyButton text={result.data.fixedSolution} label="Copy Solution" size="xs" />
            </div>
            <pre className="whitespace-pre-wrap p-4 font-mono text-xs leading-relaxed text-slate-100">
              {result.data.fixedSolution}
            </pre>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-start gap-2.5">
              <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
              <p className="text-sm text-slate-700">
                <span className="font-semibold text-slate-900">Exam Rule: </span>
                {result.data.examTip}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Follow-up answers */}
      {followUps.length > 0 && (
        <div className="space-y-3">
          {followUps.map((f, idx) => (
            <div key={idx} className="rounded-2xl border border-blue-200 bg-blue-50/40 p-5">
              <div className="flex items-center justify-between gap-2 border-b border-blue-100 pb-2">
                <p className="text-xs font-semibold text-blue-900">Follow-up: {f.question}</p>
                <CopyButton text={f.answer} size="xs" />
              </div>
              <div className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                {f.answer}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Quick Follow-Up Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Kuch Aur Puchhna Hai?
          </span>
          <div className="flex flex-wrap gap-1.5">
            {['Aur simple banao', '5-mark exam answer likho', 'Ek aur example do'].map((q) => (
              <button
                key={q}
                type="button"
                disabled={refining}
                onClick={() => handleFollowUp(q)}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleFollowUp();
          }}
          className="mt-3 flex gap-2"
        >
          <input
            type="text"
            value={followUpInput}
            onChange={(e) => setFollowUpInput(e.target.value)}
            placeholder="e.g., Ispe ek viva question batao, ya isko Hindi me translate karo..."
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={refining || !followUpInput.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {refining ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span>Ask</span>
          </button>
        </form>
        {refineError && <p className="mt-2 text-xs text-rose-600">{refineError}</p>}
      </div>
    </div>
  );
};
