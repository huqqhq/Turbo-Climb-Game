export type StudentMode = 'explain' | 'exam' | 'check';

export interface ExplainResult {
  topicTitle: string;
  examDefinition: string;
  desiAnalogy: string;
  memoryTrick: string;
  stepByStep: string[];
  flashcards: Array<{ question: string; answer: string }>;
}

export interface ExamResult {
  subjectTitle: string;
  passStrategy: string;
  mustDoTopics: Array<{
    topic: string;
    chancePercent: number;
    whyImportant: string;
    quickAnswer: string;
  }>;
  safeToSkip: string[];
  hourPlan: string[];
}

export interface CheckResult {
  verdict: 'Correct' | 'Mistake Found' | 'Needs Improvement';
  mistakeStep: string;
  whyWrong: string;
  fixedSolution: string;
  examTip: string;
}

export type StudentResultData =
  | { mode: 'explain'; data: ExplainResult }
  | { mode: 'exam'; data: ExamResult }
  | { mode: 'check'; data: CheckResult };

export interface StudentHistoryItem {
  id: string;
  mode: StudentMode;
  title: string;
  createdAt: string;
  result: StudentResultData;
}
