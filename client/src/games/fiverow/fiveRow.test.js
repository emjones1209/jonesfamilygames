import { describe, it, expect } from 'vitest';
import {
  BOARD, SQUARES, SIZE, isCorner, jackKind, buildDecks, emptyChips, spotsFor, isDead, newLines, choosePlay, judgeAll,
} from './fiveRowRules';
import { newGame, act, waitingFor, robotAction, viewFor, rotate, playable, swappable, canPass, linesOf, sideOf } from './fiveRowEngine';

const card = (rank, suit, n = 1) => ({ rank, suit, id: `${rank}-${suit}-${n}` });
// A board from a picture: rows top to bottom; '.' empty, 'a' seat 0's chip, 'b' seat 1's
const chipsFrom = rows => rows.map(row => [...row].map(ch => (ch === 'a' ? 0 : ch === 'b' ? 1 : null)));
const EMPTY = Array(10).fill('..........');
const withRow = (r, text, base = EMPTY) => base.map((row, i) => (i === r ? text : row));

describe('the board', () => {
  it('has four free corners and every card but the Jacks twice', () => {
    expect([[0, 0], [0, 9], [9, 0], [9, 9]].every(([r, c]) => isCorner(r, c))).toBe(true);
    const keys = Object.keys(SQUARES);
    expect(keys).toHaveLength(48);
    expect(keys.some(k => k.startsWith('J-'))).toBe(false);
    for (const k of keys) expect(SQUARES[k]).toHaveLength(2);
    expect(BOARD.flat().filter(Boolean)).toHaveLength(96);
  });

  it('keeps the two squares of each card well apart', () => {
    for (const [[r1, c1], [r2, c2]] of Object.values(SQUARES)) {
      expect(r1 === r2 || c1 === c2).toBe(false);
      expect(Math.max(Math.abs(r1 - r2), Math.abs(c1 - c2))).toBeGreaterThanOrEqual(4);
    }
  });

  it('plays with two decks: 104 cards, 8 Jacks', () => {
    const deck = buildDecks();
    expect(deck).toHaveLength(104);
    expect(new Set(deck.map(c => c.id)).size).toBe(104);
    expect(deck.filter(c => jackKind(c) === 'wild')).toHaveLength(4);
    expect(deck.filter(c => jackKind(c) === 'remove')).toHaveLength(4);
  });
});

describe('where cards go', () => {
  it('an ordinary card goes on its own empty squares', () => {
    const c = card('7', 'hearts');
    const [a, b] = SQUARES['7-hearts'];
    const chips = emptyChips();
    expect(spotsFor(chips, [], c, 0)).toEqual([a, b]);
    chips[a[0]][a[1]] = 1;
    expect(spotsFor(chips, [], c, 0)).toEqual([b]);
    chips[b[0]][b[1]] = 0;
    expect(isDead(chips, c)).toBe(true);
  });

  it('a wild Jack goes on any empty square but a corner', () => {
    const spots = spotsFor(emptyChips(), [], card('J', 'diamonds'), 0);
    expect(spots).toHaveLength(96);
    expect(spots.some(([r, c]) => isCorner(r, c))).toBe(false);
  });

  it('a ♠/♥ Jack takes off an opponent\'s chip, but not one in a finished line', () => {
    const chips = chipsFrom(withRow(4, 'bbbbb.a.b.'));
    const lines = [{ side: 1, squares: [[4, 0], [4, 1], [4, 2], [4, 3], [4, 4]] }];
    expect(spotsFor(chips, lines, card('J', 'spades'), 0)).toEqual([[4, 8]]);
  });
});

describe('lines', () => {
  it('five in a row across, down or diagonally make a line', () => {
    let chips = chipsFrom(withRow(3, '.aaaaa....'));
    expect(newLines(chips, [], 0, 3, 3)).toHaveLength(1);
    chips = chipsFrom(EMPTY);
    for (let i = 0; i < 5; i++) chips[2 + i][5] = 0;
    expect(newLines(chips, [], 0, 4, 5)).toHaveLength(1);
    chips = chipsFrom(EMPTY);
    for (let i = 0; i < 5; i++) chips[1 + i][1 + i] = 0;
    expect(newLines(chips, [], 0, 5, 5)).toHaveLength(1);
    expect(newLines(chips, [], 1, 5, 5)).toHaveLength(0);
  });

  it('the corners count for everyone', () => {
    const chips = chipsFrom(withRow(0, '.aaaa.....'));
    expect(newLines(chips, [], 0, 0, 4)).toEqual([{ side: 0, squares: [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]] }]);
  });

  it('a second line may share one chip with the first, but no more', () => {
    const first = { side: 0, squares: [[5, 0], [5, 1], [5, 2], [5, 3], [5, 4]] };
    let chips = chipsFrom(withRow(5, 'aaaaaaaaa.'));
    expect(newLines(chips, [first], 0, 5, 8)).toEqual([{ side: 0, squares: [[5, 4], [5, 5], [5, 6], [5, 7], [5, 8]] }]);
    chips = chipsFrom(withRow(5, 'aaaaaa....'));
    expect(newLines(chips, [first], 0, 5, 5)).toHaveLength(0);
  });

  it('one chip can finish two lines at once', () => {
    const chips = chipsFrom(EMPTY);
    for (let i = 0; i < 5; i++) { chips[4][2 + i] = 0; chips[2 + i][4] = 0; }
    expect(newLines(chips, [], 0, 4, 4)).toHaveLength(2);
  });
});

describe('playing a game', () => {
  const deckWith = (hand0, hand1, rest = buildDecks()) => {
    const used = new Set([...hand0, ...hand1].map(c => c.id));
    return [...hand0, ...hand1, ...rest.filter(c => !used.has(c.id))];
  };

  it('deals 7 each; you play a card, place a chip and draw', () => {
    let s = newGame();
    expect(s.hands[0]).toHaveLength(7);
    expect(s.hands[1]).toHaveLength(7);
    expect(s.deck).toHaveLength(90);
    expect(waitingFor(s)).toBe(0);
    const c = playable(s, 0)[0];
    const [[r, col]] = spotsFor(s.chips, s.lines, c, 0);
    s = act(s, { type: 'play', seat: 0, cardId: c.id, row: r, col });
    expect(s.chips[r][col]).toBe(jackKind(c) === 'remove' ? null : 0);
    expect(s.hands[0]).toHaveLength(7);
    expect(s.hands[0].some(x => x.id === c.id)).toBe(false);
    expect(s.discard).toEqual([c]);
    expect(waitingFor(s)).toBe(1);
  });

  it('refuses a card on the wrong square, or out of turn', () => {
    const hand0 = ['A', '2', '3', '4', '5', '6', '7'].map(r => card(r, 'hearts'));
    const s = newGame({ deck: deckWith(hand0, ['A', '2', '3', '4', '5', '6', '7'].map(r => card(r, 'spades'))) });
    const [sq] = SQUARES['2-hearts'];
    expect(() => act(s, { type: 'play', seat: 0, cardId: 'A-hearts-1', row: sq[0], col: sq[1] })).toThrow(/own squares/);
    expect(() => act(s, { type: 'play', seat: 1, cardId: 'A-spades-1', row: 0, col: 1 })).toThrow(/not your turn/);
  });

  it('lets you swap one dead card a turn', () => {
    const hand0 = ['A', '2', '3', '4', '5', '6', '7'].map(r => card(r, 'hearts'));
    let s = newGame({ deck: deckWith(hand0, ['A', '2', '3', '4', '5', '6', '7'].map(r => card(r, 'clubs'))) });
    for (const [r, c] of SQUARES['A-hearts']) s.chips[r][c] = 1;
    for (const [r, c] of SQUARES['2-hearts']) s.chips[r][c] = 1;
    expect(swappable(s, 0).map(c => c.id)).toEqual(['A-hearts-1', '2-hearts-1']);
    expect(() => act(s, { type: 'swapDead', seat: 0, cardId: '3-hearts-1' })).toThrow(/still be played/);
    s = act(s, { type: 'swapDead', seat: 0, cardId: 'A-hearts-1' });
    expect(s.hands[0]).toHaveLength(7);
    expect(waitingFor(s)).toBe(0);
    expect(() => act(s, { type: 'swapDead', seat: 0, cardId: '2-hearts-1' })).toThrow(/one dead card/);
    expect(canPass(s, 0)).toBe(false);
  });

  it('two lines win', () => {
    const hand0 = [card('J', 'diamonds'), ...['A', '2', '3', '4', '5', '6'].map(r => card(r, 'hearts'))];
    let s = newGame({ deck: deckWith(hand0, ['A', '2', '3', '4', '5', '6', '7'].map(r => card(r, 'clubs'))) });
    s.chips = chipsFrom(withRow(5, 'aaaa.aaaa.'));
    s.lines = [{ side: 0, squares: [[5, 5], [5, 6], [5, 7], [5, 8], [5, 9]] }];
    s.chips[5][9] = 0;
    s = act(s, { type: 'play', seat: 0, cardId: 'J-diamonds-1', row: 5, col: 4 });
    expect(linesOf(s, 0)).toBe(2);
    expect(s.phase).toBe('gameOver');
    expect(s.winner).toBe(0);
    expect(s.wins).toEqual([1, 0]);
    s = act(s, { type: 'newGame' });
    expect(s.turn).toBe(1);
    expect(s.wins).toEqual([1, 0]);
  });

  it('hides the other hand and the deck, and turns the game round', () => {
    const s = newGame();
    s.chips[3][3] = 1;
    const v = viewFor(s, 1);
    expect(v.hands[0].every(c => c === null)).toBe(true);
    expect(v.hands[1]).toEqual(s.hands[1]);
    expect(v.deck.every(c => c === null)).toBe(true);
    const r = rotate(v, 1);
    expect(r.chips[3][3]).toBe(0);
    expect(r.hands[0]).toEqual(s.hands[1]);
    expect(r.colors).toEqual([s.colors[1], s.colors[0]]);
    expect(r.turn).toBe(1);
  });
});

describe('three players', () => {
  it('deal 6 cards each, take turns in order, and one line wins', () => {
    let s = newGame({ players: 3 });
    expect(s.hands.map(h => h.length)).toEqual([6, 6, 6]);
    expect(s.deck).toHaveLength(104 - 18);
    expect(s.colors).toEqual(['blue', 'green', 'purple']);
    expect(s.toWin).toBe(1);
    for (const seat of [0, 1, 2, 0]) {
      expect(waitingFor(s)).toBe(seat);
      s = act(s, robotAction(s, seat, 'hard'));
    }
  });

  it('a single line wins with three players', () => {
    const hand0 = [card('J', 'diamonds'), ...['A', '2', '3', '4', '5'].map(r => card(r, 'hearts'))];
    const rest = buildDecks().filter(c => !hand0.some(h => h.id === c.id));
    let s = newGame({ players: 3, deck: [...hand0, ...rest] });
    s.chips = chipsFrom(withRow(2, '.aaaa.....'));
    s = act(s, { type: 'play', seat: 0, cardId: 'J-diamonds-1', row: 2, col: 5 });
    expect(s.phase).toBe('gameOver');
    expect(s.winner).toBe(0);
    expect(s.wins).toEqual([1, 0, 0]);
    s = act(s, { type: 'newGame' });
    expect(s.turn).toBe(1);
    expect(s.players).toBe(3);
  });

  it('a ♠/♥ Jack can take off either opponent\'s chip', () => {
    const chips = chipsFrom(withRow(3, 'a.b.......'));
    chips[3][4] = 2;
    expect(spotsFor(chips, [], card('J', 'hearts'), 0)).toEqual([[3, 2], [3, 4]]);
  });

  it('blocks whichever opponent is about to finish a line', () => {
    const chips = chipsFrom(EMPTY);
    for (let c = 2; c < 6; c++) chips[7][c] = 2;      // the third player has four in a row
    chips[1][1] = 1; chips[1][2] = 1;
    const play = choosePlay(chips, [], [card('J', 'clubs')], 0, 'hard');
    expect([[7, 1], [7, 6]]).toContainEqual([play.row, play.col]);
  });

  it('hide both other hands, and turn the table round for each seat', () => {
    const s = newGame({ players: 3 });
    s.chips[0][1] = 2;
    const v = viewFor(s, 2);
    expect(v.hands[0].every(c => c === null) && v.hands[1].every(c => c === null)).toBe(true);
    const r = rotate(v, 2);
    expect(r.hands[0]).toEqual(s.hands[2]);
    expect(r.chips[0][1]).toBe(0);
    expect(r.colors).toEqual(['purple', 'blue', 'green']);
    expect(r.turn).toBe(1);                          // seat 0 (to play) comes after you
  });

  it('when the board locks up, the most chips on it wins', () => {
    const hand = ['A', '2', '3', '4', '5', '6'].map(r => card(r, 'hearts'));
    let s = newGame({ players: 3 });
    s.chips = s.chips.map((row, r) => row.map((_, c) => (isCorner(r, c) ? null : r < 4 ? 1 : (r + c) % 2)));   // seat 1 has the most
    s.chips[9][5] = 2;
    s.hands = [hand, hand, hand];
    s = { ...s, swapped: true };
    s = act(s, { type: 'pass', seat: 0 });
    s = act({ ...s, swapped: true }, { type: 'pass', seat: 1 });
    expect(s.phase).toBe('playing');
    s = act({ ...s, swapped: true }, { type: 'pass', seat: 2 });
    expect(s.phase).toBe('gameOver');
    expect(s.reason).toBe('stuck');
    expect(s.winner).toBe(1);
  });

  for (const level of ['easy', 'hard']) {
    it(`robots play whole three-player games (${level})`, () => {
      for (let g = 0; g < 5; g++) {
        let s = newGame({ players: 3, first: g % 3 });
        for (let n = 0; n < 900 && s.phase === 'playing'; n++) {
          const seat = waitingFor(s);
          s = act(s, robotAction(viewFor(s, seat), seat, level));
          expect(s.hands.flat().length + s.deck.length + s.discard.length).toBe(104);
        }
        expect(s.phase).toBe('gameOver');
      }
    });
  }
});

describe('four players: two teams of partners', () => {
  const deckFor = hands => {
    const used = new Set(hands.flat().map(c => c.id));
    return [...hands.flat(), ...buildDecks().filter(c => !used.has(c.id))];
  };

  it('deal 6 each; partners sit opposite and share a colour', () => {
    const s = newGame({ players: 4 });
    expect(s.hands.map(h => h.length)).toEqual([6, 6, 6, 6]);
    expect(s.sides).toBe(2);
    expect(s.toWin).toBe(2);
    expect(s.colors).toEqual(['blue', 'green']);
    expect([0, 1, 2, 3].map(seat => sideOf(s, seat))).toEqual([0, 1, 0, 1]);
    expect(s.wins).toEqual([0, 0]);
  });

  it('partners build the same lines, and two of them win for the team', () => {
    const hand = r => ['2', '3', '4', '5', '6'].map(x => card(x, r));
    const hands = [[card('J', 'diamonds'), ...hand('spades')], hand('hearts').concat(card('7', 'hearts')),
      [card('J', 'clubs'), ...hand('clubs')], hand('diamonds').concat(card('7', 'diamonds'))];
    let s = newGame({ players: 4, deck: deckFor(hands) });
    s.chips = chipsFrom(withRow(6, '.aaaa.....', withRow(3, 'aaaa......')));
    s = act(s, { type: 'play', seat: 0, cardId: 'J-diamonds-1', row: 3, col: 4 });
    expect(linesOf(s, 0)).toBe(1);
    expect(s.chips[3][4]).toBe(0);
    // seat 1 (the other team) plays anything; then seat 2, the partner, finishes the team's second line
    s = act(s, robotAction(s, 1, 'easy'));
    s = act(s, { type: 'play', seat: 2, cardId: 'J-clubs-1', row: 6, col: s.chips[6][5] == null ? 5 : 0 });
    expect(s.phase).toBe('gameOver');
    expect(s.winner).toBe(0);
    expect(s.winners).toEqual([0, 2]);
    expect(s.wins).toEqual([1, 0]);
  });

  it('a ♠/♥ Jack can\'t take off a partner\'s chip', () => {
    const hands = [[card('J', 'spades'), ...['2', '3', '4', '5', '6'].map(x => card(x, 'clubs'))],
      ...[1, 2, 3].map(() => [])];
    let s = newGame({ players: 4, deck: deckFor(hands.map((h, i) => (h.length ? h : buildDecks().slice(i * 6 + 30, i * 6 + 36)))) });
    s.chips[2][2] = 0;                                 // the team's own chip (the partner's)
    s.chips[2][3] = 1;
    expect(spotsFor(s.chips, s.lines, card('J', 'spades'), sideOf(s, 0))).toEqual([[2, 3]]);
    expect(() => act(s, { type: 'play', seat: 0, cardId: 'J-spades-1', row: 2, col: 2 })).toThrow(/your team/);
  });

  it('hide the partner\'s hand too, and turn the table round for each seat', () => {
    const s = newGame({ players: 4 });
    s.chips[1][1] = 0;
    s.chips[1][2] = 1;
    s.lines = [{ side: 1, squares: [[8, 1], [8, 2], [8, 3], [8, 4], [8, 5]] }];
    const v = viewFor(s, 1);
    expect([0, 2, 3].every(seat => v.hands[seat].every(c => c === null))).toBe(true);
    const r = rotate(v, 1);
    expect(r.hands[0]).toEqual(s.hands[1]);
    expect(r.chips[1][1]).toBe(1);                     // seat 1's team is now side 0
    expect(r.chips[1][2]).toBe(0);
    expect(r.lines[0].side).toBe(0);
    expect(r.colors).toEqual(['green', 'blue']);
    expect(r.turn).toBe(3);                            // seat 0 plays last of the four, seen from seat 1
    const r2 = rotate(viewFor(s, 2), 2);               // the partner sees the same sides
    expect(r2.chips[1][1]).toBe(0);
    expect(r2.colors).toEqual(['blue', 'green']);
  });

  it('robots play whole partnership games', () => {
    for (let g = 0; g < 5; g++) {
      let s = newGame({ players: 4, first: g % 4 });
      for (let n = 0; n < 900 && s.phase === 'playing'; n++) {
        const seat = waitingFor(s);
        s = act(s, robotAction(viewFor(s, seat), seat, g % 2 ? 'hard' : 'medium'));
        expect(s.hands.flat().length + s.deck.length + s.discard.length).toBe(104);
      }
      expect(s.phase).toBe('gameOver');
    }
  });
});

describe('the computer players', () => {
  it('finish a line when they can', () => {
    const chips = chipsFrom(withRow(6, '..aaaa....'));
    const hand = [card('J', 'clubs'), card('9', 'hearts')];
    const play = choosePlay(chips, [], hand, 0, 'hard');
    expect(play.made).toBe(1);
  });

  it('block four in a row', () => {
    const chips = chipsFrom(withRow(6, '..bbbb....'));
    const play = choosePlay(chips, [], [card('J', 'diamonds')], 0, 'hard');
    expect([[6, 1], [6, 6]]).toContainEqual([play.row, play.col]);
  });

  it('take a chip out of four in a row with a ♠/♥ Jack', () => {
    const chips = chipsFrom(withRow(6, '..bbbb....').map((row, i) => (i === 1 ? '.b........' : row)));
    const play = choosePlay(chips, [], [card('J', 'hearts')], 0, 'hard');
    expect(play.row).toBe(6);
  });

  it('save a wild Jack for later on the hard level', () => {
    const hand = [card('J', 'diamonds'), card('5', 'clubs')];
    expect(judgeAll(emptyChips(), [], hand, 0, 'hard')[0].card.rank).toBe('5');
  });

  for (const level of ['easy', 'medium', 'hard']) {
    it(`play whole games against each other (${level})`, () => {
      for (let g = 0; g < 6; g++) {
        let s = newGame({ first: g % 2 });
        for (let n = 0; n < 600 && s.phase === 'playing'; n++) {
          const seat = waitingFor(s);
          s = act(s, robotAction(viewFor(s, seat), seat, level));
          // nothing lost or doubled: 104 cards in hands, deck, discards
          expect(s.hands.flat().length + s.deck.length + s.discard.length).toBe(104);
        }
        expect(s.phase).toBe('gameOver');
      }
    });
  }

  it('hard beats easy most of the time', { timeout: 30000 }, () => {
    let hard = 0;
    for (let g = 0; g < 40; g++) {
      let s = newGame({ first: g % 2 });
      while (s.phase === 'playing') {
        const seat = waitingFor(s);
        s = act(s, robotAction(s, seat, seat === 0 ? 'hard' : 'easy'));
      }
      if (s.winner === 0) hard++;
    }
    expect(hard).toBeGreaterThanOrEqual(24);   // (about 80% in practice; there is luck in the cards)
  });
});

it('the board is 10 by 10', () => {
  expect(BOARD).toHaveLength(SIZE);
  expect(BOARD.every(row => row.length === SIZE)).toBe(true);
});
