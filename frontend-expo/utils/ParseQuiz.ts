export type QuizChoice = {
  text: string;
  correct: boolean;
};

export type ParsedQuiz = {
  question: string;
  choices: QuizChoice[];
  explanation?: string;
};

/**
 * Parse a compact quiz body:
 *   ? question
 *   + correct choice
 *   - wrong choice
 *   ! optional explanation
 */
export function parseQuiz(quizText: string): ParsedQuiz {
  const lines = String(quizText ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  let question = '';
  const choices: QuizChoice[] = [];
  let explanation: string | undefined;

  for (const line of lines) {
    const prefix = line[0];
    const rest = line.slice(1).trim();
    if (!rest) continue;

    if (prefix === '?') {
      question = rest;
    } else if (prefix === '+') {
      choices.push({ text: rest, correct: true });
    } else if (prefix === '-') {
      choices.push({ text: rest, correct: false });
    } else if (prefix === '!') {
      explanation = rest;
    }
  }

  return {
    question: question || 'Quiz',
    choices,
    ...(explanation ? { explanation } : {}),
  };
}

export default parseQuiz;
