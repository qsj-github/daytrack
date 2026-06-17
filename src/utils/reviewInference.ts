import type { SM2Quality } from '../services/sm2Service';

export interface InferenceInput {
  isCorrect: boolean;
  elapsedMs: number;
  viewedExplanation: boolean;
}

export function inferChoiceQuality(input: InferenceInput): SM2Quality {
  if (!input.isCorrect) return 1;
  const seconds = input.elapsedMs / 1000;
  if (seconds < 10) return 5;
  if (seconds <= 60) return 3;
  return 2;
}

export function inferEssayQuality(input: InferenceInput): SM2Quality {
  if (!input.viewedExplanation) return 1;
  return 2;
}

export function inferQuality(
  questionType: string,
  input: InferenceInput,
): SM2Quality {
  const choiceTypes = ['choice', 'single-choice', 'multi-choice', 'judgment'];
  if (choiceTypes.includes(questionType)) {
    return inferChoiceQuality(input);
  }
  return inferEssayQuality(input);
}
