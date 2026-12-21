import type { PracticeMode, WordAnswer, WordProgress, WordStats, WrongItem } from '../storage/types.ts';

const DAY = 86_400_000;
const RETRY = 10 * 60_000;

/** 同一轮内重打、回退或补题不会抵消首次失误，也不会重复提升熟练度。 */
export function gradeOnce(answers: WordAnswer[]): WordAnswer[] {
  const graded = new Map<string, WordAnswer>();
  for (const a of answers) {
    const key = a.target.toLowerCase();
    const prev = graded.get(key);
    if (!prev) graded.set(key, { ...a });
    else {
      const bestEvidence = prev.correct && (!a.correct || a.outcome === 'independent') ? a : prev;
      graded.set(key, { ...bestEvidence, tested: prev.tested || a.tested, review: prev.review || a.review });
    }
  }
  return [...graded.values()];
}

export function summarizeAnswers(answers: WordAnswer[]): WordStats {
  const tested = answers.filter(a => a.tested);
  const reviewed = tested.filter(a => a.review);
  const correct = (a: WordAnswer) => a.outcome === 'independent';
  return {
    total: answers.length, tested: tested.length, independent: tested.filter(correct).length,
    reviewed: reviewed.length, recalled: reviewed.filter(correct).length,
  };
}

export function applyReview(
  items: WrongItem[], progress: WordProgress[], mode: PracticeMode,
  answers: WordAnswer[], now: number, createId: () => string,
) {
  const key = (type: PracticeMode, target: string) => type + ':' + target.toLowerCase();
  const book = new Map(items.map(item => [key(item.type, item.target), item]));
  const learned = new Map(progress.map(p => [p.target.toLowerCase(), p]));

  for (const answer of gradeOnce(answers)) {
    const { target, label } = answer;
    const id = key(mode, target);
    const previous = book.get(id);
    const word = target.toLowerCase();
    const state = learned.get(word);
    const due = previous?.nextReviewAt ?? state?.due ?? 0;
    if (!answer.correct) {
      const nextReviewAt = now + RETRY;
      learned.set(word, { target, updatedAt: now, stage: 0, due: nextReviewAt });
      book.set(id, {
        id: previous?.id ?? createId(), type: mode, target, label: label || previous?.label || '',
        lastWrongAt: now, wrongCount: (previous?.wrongCount ?? 0) + 1, nextReviewAt,
        ...(answer.mistake && { mistake: answer.mistake }),
        ...((answer.outcome === 'wrong' || answer.outcome === 'revealed' || answer.outcome === 'skipped') &&
          { lastOutcome: answer.outcome }),
      });
    } else if (answer.outcome === 'independent' && due <= now) {
      // 第一次独立拼对后，需间隔 1 天、3 天各通过一次，才算掌握。
      const stage = state?.stage === 1 ? 2 : (state?.stage ?? 0) >= 2 ? 3 : 1;
      const next = stage === 3 ? undefined : now + (stage === 1 ? DAY : DAY * 3);
      learned.set(word, { target, updatedAt: now, stage, due: next });
      if (next === undefined) book.delete(id);
      else if (previous) book.set(id, { ...previous, nextReviewAt: next });
    } else if (!state) {
      learned.set(word, { target, updatedAt: now, stage: 0, due: previous?.nextReviewAt });
    }
  }
  return { book: [...book.values()], progress: [...learned.values()] };
}
