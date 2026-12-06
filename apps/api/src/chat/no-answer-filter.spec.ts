import { NO_ANSWER_MARKER } from '../ai/prompt-format';
import { NoAnswerFilter } from './no-answer-filter';

const run = (pieces: string[]) => {
  const filter = new NoAnswerFilter();
  const sent = pieces.map((piece) => filter.push(piece));
  return { sent, ...filter.end() };
};

describe('NoAnswerFilter', () => {
  it('swallows the marker even when split across pieces and padded', () => {
    const { sent, noAnswer, answer } = run([' [[', 'NO_AN', 'SWER]', ']', '\n']);

    expect(sent.join('')).toBe('');
    expect(noAnswer).toBe(true);
    expect(answer).toBe('');
  });

  it('treats an empty or whitespace-only reply as no answer', () => {
    expect(run([]).noAnswer).toBe(true);
    expect(run([' ', '\n']).noAnswer).toBe(true);
  });

  it('treats a cut-off marker prefix as no answer', () => {
    expect(run(['[[NO_']).noAnswer).toBe(true);
  });

  it('streams a normal answer immediately', () => {
    const { sent, noAnswer, answer } = run(['The ', 'check-up ', 'is 300 EGP.']);

    expect(sent).toEqual(['The ', 'check-up ', 'is 300 EGP.']);
    expect(noAnswer).toBe(false);
    expect(answer).toBe('The check-up is 300 EGP.');
  });

  it('holds a bracket only until it can no longer be the marker', () => {
    const { sent, answer } = run(['[', '[Note', '] text']);

    expect(sent).toEqual(['', '[[Note', '] text']);
    expect(answer).toBe('[[Note] text');
  });

  it('ignores text after a leading marker', () => {
    expect(run([`${NO_ANSWER_MARKER} sorry`]).noAnswer).toBe(true);
  });
});
