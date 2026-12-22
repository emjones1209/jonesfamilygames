import { describe, it, expect, beforeAll } from 'vitest';
import { newGame, act, waitingOn, viewFor, rotate, robotAction, clockOf, setQuestions } from './triviaNightEngine';

const bank = ['bible', 'history', 'geography'].flatMap(category => ['easy', 'medium', 'hard'].flatMap(difficulty =>
  Array.from({ length: 12 }, (_, i) => ({ category, difficulty, question: `${category} ${difficulty} ${i}?`, correct_answer: 'yes', wrong_answers: ['no', 'maybe', 'never'] }))));
beforeAll(() => setQuestions(bank));

const answer = (s, seat, ok = true) => act(s, { type: 'answer', seat, choice: ok ? s.questions[s.n].right : (s.questions[s.n].right + 1) % 4 });

describe('Trivia Night', () => {
  it('asks the questions chosen, spread across the categories', () => {
    const s = newGame({ players: 3, count: 15, difficulty: 'medium' });
    expect(s.questions.length).toBe(15);
    for (const c of ['bible', 'history', 'geography']) expect(s.questions.filter(q => q.category === c).length).toBe(5);
    expect(s.questions.every(q => q.difficulty === 'medium' && q.choices.length === 4 && q.choices[q.right] === 'yes')).toBe(true);
    expect(newGame({ category: 'bible', count: 10 }).questions.every(q => q.category === 'bible')).toBe(true);
  });

  it('reveals once everyone has answered, with a bonus for the first right', () => {
    let s = newGame({ players: 3 });
    s = answer(s, 2, false);
    s = answer(s, 1);
    expect(waitingOn(s)).toEqual([0]);
    expect(answer(s, 1, false)).toBe(s);                        // the first answer counts
    s = answer(s, 0);
    expect(s).toMatchObject({ phase: 'reveal', first: 1, gains: [100, 150, 0], scores: [100, 150, 0] });
    s = act(s, { type: 'next' });
    expect(s).toMatchObject({ phase: 'question', n: 1 });
    expect(act(s, { type: 'next' })).toBe(s);                   // two people tapped Next: only one counts
  });

  it('moves on when time is up, and rewards three in a row', () => {
    let s = newGame({ players: 2 });
    for (let i = 0; i < 3; i++) {
      s = answer(s, 0);
      expect(clockOf(s)).toMatchObject({ key: `q${i}`, ms: 40000 });
      s = act(s, clockOf(s).action);
      expect(s.phase).toBe('reveal');
      if (i < 2) s = act(s, clockOf(s).action);
    }
    expect(s.gains).toEqual([200, 0]);
    expect(clockOf(newGame({ seconds: 0 }))).toBe(null);
  });

  it('keeps the answer and everyone\'s choices secret until the reveal', () => {
    let s = answer(newGame({ players: 3 }), 1);
    const v = rotate(viewFor(s, 2), 2);
    expect(v.question.right).toBeUndefined();
    expect(v).not.toHaveProperty('questions');
    expect(v.answers).toEqual([null, null, null]);
    expect(v.answered).toEqual([false, false, true]);
    s = act(s, { type: 'timeUp' });
    expect(viewFor(s, 2).question.right).toBe(s.questions[0].right);
    expect(viewFor(s, 2).answers[1]).toBe(s.questions[0].right);
  });

  it('plays to the end, then asks different questions next time', () => {
    let s = newGame({ players: 2, count: 10, category: 'bible' });
    const asked = s.questions.map(q => q.question);
    while (s.phase !== 'gameOver') {
      if (s.phase === 'reveal') s = act(s, { type: 'next' });
      else for (const seat of waitingOn(s)) s = act(s, robotAction(s, seat, 'hard'));
    }
    expect(s.wins.reduce((a, b) => a + b)).toBe(s.winners.length);
    expect(clockOf(s)).toBe(null);
    const t = act(s, { type: 'newGame' });
    expect(t.questions.length).toBe(10);
    expect(t.questions.filter(q => asked.includes(q.question)).length).toBe(8);     // only 12 to ask: 2 new, then repeats
  });
});
