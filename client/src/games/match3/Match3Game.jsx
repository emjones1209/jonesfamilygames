import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Map as MapIcon } from 'lucide-react';
import { motion } from 'framer-motion';
import { Button } from '../../components/Button';
import { FlowerCelebration } from './FlowerCelebration';
import api from '../../utils/api';
import { RulesButton } from '../../components/RulesButton';
import { useAuth } from '../../context/AuthContext';

import {
  ROWS, COLS, FLOWERS, SPECIAL_ICON, LEVELS, CHAPTERS, EMPTY, ACORN, INTRODUCTIONS,
  initBoard, playMove, leftoverBonus, trySwapBoard, hasValidMove, reshuffleBoard, findHint,
  loadReached, saveReached, reachedFromScores,
  isFixed, countAcorns, levelGoals, levelAcorns, newProgress, addProgress, goalFraction, goalsMet,
} from './match3Logic';

// ── Helpers ───────────────────────────────────────────────────────────────────
const isAdj = (r1, c1, r2, c2) => Math.abs(r1-r2) + Math.abs(c1-c2) === 1;
const getDiff = id => id <= 7 ? 'easy' : id <= 14 ? 'medium' : 'hard';
const STEP_MS = 260;   // pause between animation stages
const HINT_MS = 5000;  // how long the player can sit still before a move is suggested
const SWIPE_PX = 18;   // how far a finger must move for a swipe

// Tile size: as big as fits (up to 72px) in both the screen's width and its
// height — about 14rem goes to the header, goal panel and hint — but never
// below 44px. 7.4 allows for the 7 tiles plus gaps and padding.
const TILE_SIZE = 'clamp(2.75rem, min(calc((100vw - 3rem) / 7.4), calc((var(--screen-h) - 14rem) / 7.4)), 4.5rem)';
const BOARD_WIDTH = `calc(var(--tile) * ${COLS} + ${(COLS - 1) * 3 + 16}px)`;   // tiles + 3px gaps + padding

function goalText(t, level) {
  if (t.type === 'score')   return `Score ${t.value.toLocaleString()} pts`;
  if (t.type === 'collect') return `Collect ${t.value} ${FLOWERS[t.flowerType]}`;
  if (t.type === 'acorns')  return `Bring down ${t.value} 🌰`;
  // Clear: show what there is to break
  const obs = level.obstacles ?? [];
  const icons = (obs.some(o => (o.hp ?? 1) === 1) ? '🟫' : '') + (obs.some(o => o.hp === 2) ? '🪨' : '')
    + (level.vines?.length ? '🌿' : '');
  return `Clear ${t.value} ${icons}`;
}

/** Overall progress: the average of the goals' progress. */
function goalProgress(level, prog) {
  const goals = levelGoals(level);
  return goals.reduce((sum, g) => sum + goalFraction(g, prog), 0) / goals.length;
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function Match3Game() {
  const navigate = useNavigate();
  const { user: authUser } = useAuth();
  // Only the id matters here, and the user object can be replaced when it's refreshed
  const userId = authUser?.id;
  const user = useMemo(() => ({ id: userId }), [userId]);
  // The furthest level reached (LEVELS.length + 1 once every level is won)
  const [reached,      setReached]      = useState(() => loadReached(user));
  const [mapOpen,      setMapOpen]      = useState(false);
  const [lvlIdx,       setLvlIdx]       = useState(0);
  const [board,        setBoard]        = useState(null);
  const [sel,          setSel]          = useState(null);  // {r,c}
  const [phase,        setPhase]        = useState('playing'); // playing|gameOver|allDone
  const [movesLeft,    setMovesLeft]    = useState(0);
  const [prog,         setProg]         = useState(newProgress);  // score, flowers, broken, acorns
  const [acornsToCome, setAcornsToCome] = useState(0);  // acorns still to drop in
  const [intro,        setIntro]        = useState(null);  // a "new!" card for this level
  const [celebrating,  setCelebrating]  = useState(false);
  // A suggested move, remembered with the board and touch it was worked out
  // for, so it disappears as soon as the board changes or the player touches it
  const [hint,         setHint]         = useState(null);  // {r1,c1,r2,c2,board,touch}
  const [touches,      setTouches]      = useState(0);     // counts presses on the board
  const [locked,       setLocked]       = useState(false); // prevent input during cascade
  const [notice,       setNotice]       = useState('');

  // Pending animation timers, cancelled when a level (re)loads or we leave
  const timers = useRef([]);
  const later = (fn, ms) => { timers.current.push(setTimeout(fn, ms)); };
  const cancelTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => cancelTimers, []);

  const level = LEVELS[lvlIdx] ?? LEVELS[LEVELS.length - 1];

  const movedYet = useRef(false);   // has a move been made since the game opened?

  const loadLevel = useCallback(idx => {
    const lv = LEVELS[idx];
    cancelTimers();
    setLvlIdx(idx);
    setMapOpen(false);
    if (!lv) { setPhase('allDone'); return; }
    const b = initBoard(lv);
    setBoard(hasValidMove(b) ? b : reshuffleBoard(b));
    setMovesLeft(lv.moves);
    setProg(newProgress());
    setAcornsToCome(levelAcorns(lv) - countAcorns(b));
    setIntro(INTRODUCTIONS[lv.id] ?? null);
    setSel(null);
    setPhase('playing');
    setLocked(false);
  }, []);

  // Carry on from the furthest level reached on this device…
  useEffect(() => { loadLevel(Math.min(loadReached(user), LEVELS.length + 1) - 1); }, [loadLevel, user]);

  // …or further, if the scores saved on the server show it was reached on
  // another device. Jump there only if no move has been made yet.
  useEffect(() => {
    let live = true;
    api.get('/scores/me', { params: { game: 'match3', limit: 500 } })
      .then(({ data }) => {
        const fromServer = reachedFromScores(data);
        if (!live || fromServer <= loadReached(user)) return;
        saveReached(user, fromServer);
        setReached(fromServer);
        if (!movedYet.current) loadLevel(fromServer - 1);
      })
      .catch(() => { /* offline: this device's progress will do */ });
    return () => { live = false; };
  }, [loadLevel, user]);

  const score = prog.score;

  // Sitting still? After a few seconds, suggest a move. The wait starts again
  // after every move, every press on the board and every change of screen.
  useEffect(() => {
    if (!board || phase !== 'playing' || locked || celebrating || mapOpen || sel || intro) return;
    const t = setTimeout(() => {
      const h = findHint(board, levelGoals(level), prog);
      if (h) setHint({ ...h, board, touch: touches });
    }, HINT_MS);
    return () => clearTimeout(t);
  }, [board, phase, locked, celebrating, mapOpen, sel, intro, level, prog, touches]);

  const showHint = hint && hint.board === board && hint.touch === touches
    && phase === 'playing' && !locked && !celebrating && !mapOpen && !sel;
  /** Which way a hinted tile should nudge (toward its partner), or null. */
  const hintNudge = (r, c) => {
    if (!showHint) return null;
    if (hint.r1 === r && hint.c1 === c) return { dr: hint.r2 - r, dc: hint.c2 - c };
    if (hint.r2 === r && hint.c2 === c) return { dr: hint.r1 - r, dc: hint.c1 - c };
    return null;
  };

  /** Show each board in turn, a beat apart. */
  const playSteps = useCallback((steps, delay = 0) => {
    steps.forEach((step, i) => later(() => setBoard(step), delay + STEP_MS * (i + 1)));
  }, []);

  /** Swap two neighbouring tiles (after a tap-tap or a swipe): they slide into
   *  each other's places, then any matches play out — or they slide back. */
  const swapTiles = useCallback((r1, c1, r2, c2) => {
    if (!board || phase !== 'playing' || locked) return;
    if (!isAdj(r1, c1, r2, c2) || isFixed(board[r1][c1]) || isFixed(board[r2][c2])) return;
    movedYet.current = true;
    setSel(null);
    setBoard(trySwapBoard(board, r1, c1, r2, c2));
    setLocked(true);

    // Swapping two specials sets off a combo; otherwise the swap must make a
    // match (or drop an acorn onto the bottom)
    const res = playMove(board, r1, c1, r2, c2, -1, acornsToCome);
    if (!res) {
      // Nothing happens: slide them back
      later(() => { setBoard(board); setLocked(false); }, STEP_MS + 80);
      return;
    }

    const newProg  = addProgress(prog, res);
    const newMoves = movesLeft - 1;

    // Play the cascade: matches sparkle away, tiles fall, new ones drop in
    playSteps(res.steps);

    later(() => {
      setProg(newProg);
      setAcornsToCome(res.acornsToCome);
      setMovesLeft(newMoves);
      if (goalsMet(level, newProg)) {
        // Won: any moves left over go off as bonus stars, then the flowers celebrate
        const bonus = leftoverBonus(res.board, newMoves);
        playSteps(bonus.steps, STEP_MS * 2);
        later(() => {
          setProg({ ...newProg, score: newProg.score + bonus.totalScore });
          setCelebrating(true);
        }, STEP_MS * (bonus.steps.length + 2) + 250);
        return;
      }
      // Never leave the player stuck with no possible move
      if (!hasValidMove(res.board)) {
        setBoard(reshuffleBoard(res.board));
        setNotice('No moves left — reshuffled!');
        later(() => setNotice(''), 1500);
      }
      setLocked(false);
      if (newMoves <= 0) later(() => setPhase('gameOver'), 250);
    }, STEP_MS * (res.steps.length + 1));
  }, [board, phase, locked, level, prog, acornsToCome, movesLeft, playSteps]);

  const handleTap = useCallback((r, c) => {
    if (!board || phase !== 'playing' || locked) return;
    const tapped = board[r][c];
    if (isFixed(tapped)) return;

    // First tap: select
    if (!sel) { setSel({ r, c }); return; }
    // Same tile: deselect
    if (sel.r === r && sel.c === c) { setSel(null); return; }
    // Non-adjacent: re-select
    if (!isAdj(sel.r, sel.c, r, c)) { setSel({ r, c }); return; }

    // Adjacent tap: swap them
    swapTiles(sel.r, sel.c, r, c);
  }, [board, phase, locked, sel, swapTiles]);

  const handleCelebrationClose = useCallback(async () => {
    setCelebrating(false);
    // Unlock the next level straight away, then save the win (with its level,
    // which is how other devices learn how far you've got)
    const next = Math.max(reached, level.id + 1);
    saveReached(user, next);
    setReached(next);
    try {
      await api.post('/scores', { game: 'match3', score, difficulty: getDiff(level.id), metadata: { level: level.id } });
    } catch { /* offline: progress is still saved on this device */ }
    loadLevel(lvlIdx + 1);
  }, [score, level, lvlIdx, loadLevel, reached, user]);

  // Swipe to swap. Remember where a press started; once the finger has moved far
  // enough, swap with the neighbour in that direction. The press's own click is
  // then ignored so it doesn't also select the tile.
  const swipe = useRef(null);       // { r, c, x, y, swiped }
  const onTilePointerDown = (e, r, c) => {
    swipe.current = { r, c, x: e.clientX, y: e.clientY, swiped: false };
    setTouches(n => n + 1);   // hides any hint and starts the wait again
    // Keep getting moves past the tile's edge (can throw if the pointer is already gone)
    try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* not essential */ }
  };
  const onTilePointerMove = e => {
    const s = swipe.current;
    // A mouse moving with no button held is just pointing, not swiping
    if (!s || s.swiped || e.buttons === 0) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
    s.swiped = true;
    const [dr, dc] = Math.abs(dx) > Math.abs(dy) ? [0, Math.sign(dx)] : [Math.sign(dy), 0];
    const r2 = s.r + dr, c2 = s.c + dc;
    if (r2 >= 0 && r2 < ROWS && c2 >= 0 && c2 < COLS) swapTiles(s.r, s.c, r2, c2);
  };
  const onTileClick = (r, c) => {
    if (swipe.current?.swiped) return;   // that press was a swipe, not a tap
    handleTap(r, c);
  };

  const cellEmoji = cl => {
    if (cl.hole)       return '';
    if (cl.isBlocker)  return cl.hp === 2 ? '🪨' : '🟫';
    if (cl.type === ACORN) return '🌰';
    if (cl.type === EMPTY) return '✨';     // just cleared
    return FLOWERS[cl.type];
  };

  // Pick any level up to the furthest reached, like a level map
  const levelMap = mapOpen && (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      onClick={() => setMapOpen(false)}>
      <div className="bg-game-card rounded-2xl p-5 w-full max-w-sm shadow-xl flex flex-col max-h-[90dvh]"
        onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-game-gold font-bold text-xl">🌱 Levels</h2>
          <button className="text-white/50 hover:text-white p-2" aria-label="Close levels"
            onClick={() => setMapOpen(false)}>✕</button>
        </div>
        {/* Scrolls when the levels don't all fit, starting at the current one */}
        <div className="overflow-y-auto -mx-2 px-2 pt-1">
          {CHAPTERS.map(ch => (
            <section key={ch.name} className="mb-3">
              <h3 className="text-white/60 text-sm font-semibold mb-2">{ch.emoji} {ch.name}</h3>
              <div className="grid grid-cols-5 gap-2">
                {LEVELS.slice(ch.from - 1, ch.to).map(lv => {
                  const i = lv.id - 1;
                  const open = lv.id <= reached;
                  const won = lv.id < reached;
                  const here = i === lvlIdx && phase !== 'allDone';
                  return (
                    <button key={lv.id} disabled={!open}
                      ref={here ? el => el?.scrollIntoView({ block: 'center' }) : undefined}
                      onClick={() => { movedYet.current = true; loadLevel(i); }}
                      aria-label={open ? `Level ${lv.id}${won ? ' (won)' : ''}` : `Level ${lv.id} (locked)`}
                      className={[
                        'relative aspect-square rounded-xl font-bold text-lg flex items-center justify-center',
                        !open ? 'bg-white/5 text-white/25 cursor-not-allowed'
                          : here ? 'bg-game-gold text-game-bg ring-2 ring-game-gold'
                          : 'bg-game-accent/50 text-white hover:bg-game-accent/70',
                      ].join(' ')}>
                      {open ? lv.id : '🔒'}
                      {won && <span className="absolute -top-1 -right-1 text-sm">🌸</span>}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
        <p className="text-white/40 text-xs text-center mt-2">
          Win a level to unlock the next one. Replay any level you've reached.
        </p>
      </div>
    </div>
  );

  // ── Loading ──────────────────────────────────────────────────────────────
  if (!board) return (
    <div className="min-h-screen bg-game-bg flex items-center justify-center">
      <span className="text-white/40 text-lg">Loading…</span>
    </div>
  );

  // ── All done ─────────────────────────────────────────────────────────────
  if (phase === 'allDone') return (
    <div className="min-h-screen bg-game-bg flex flex-col items-center justify-center gap-6 p-8">
      <div className="text-7xl">🏆</div>
      <h1 className="text-game-gold text-3xl font-bold">Garden Complete!</h1>
      <p className="text-white/60">You've mastered all {LEVELS.length} levels!</p>
      <Button variant="primary" onClick={() => loadLevel(0)}>Play Again</Button>
      <Button variant="secondary" onClick={() => setMapOpen(true)}>Levels</Button>
      <Button variant="ghost" onClick={() => navigate('/')}>Home</Button>
      {levelMap}
    </div>
  );

  // ── Game over ─────────────────────────────────────────────────────────────
  if (phase === 'gameOver') return (
    <div className="min-h-screen bg-game-bg flex flex-col items-center justify-center gap-6 p-8">
      <div className="text-7xl">🥀</div>
      <h1 className="text-game-gold text-3xl font-bold">Out of Moves!</h1>
      <p className="text-white/60">Level {level.id} · Score: {score.toLocaleString()}</p>
      <Button variant="primary" onClick={() => loadLevel(lvlIdx)}>Try Again</Button>
      <Button variant="secondary" onClick={() => setMapOpen(true)}>Levels</Button>
      <Button variant="ghost" onClick={() => navigate('/')}>Home</Button>
      {levelMap}
    </div>
  );

  const progress = goalProgress(level, prog);
  const goals = levelGoals(level);

  // ── Playing ───────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-game-bg flex flex-col items-center gap-3 p-3"
      style={{ touchAction: 'manipulation', userSelect: 'none', '--tile': TILE_SIZE }}>

      {/* Header row */}
      <div className="flex items-center justify-between w-full" style={{ maxWidth: BOARD_WIDTH }}>
        <Button variant="ghost" onClick={() => navigate('/')}><ArrowLeft size={20} /></Button>
        <div className="flex items-center gap-1">
          <button onClick={() => setMapOpen(true)} aria-label="Choose a level"
            className="text-game-gold font-bold text-lg flex items-center gap-1 hover:opacity-80">
            <MapIcon size={18} /> Level {level.id}
          </button>
          <RulesButton game="match3" title="Garden Match" className="ml-1" />
        </div>
        <span className={`font-bold text-sm ${movesLeft <= 5 ? 'text-game-red' : 'text-white/60'}`}>
          {movesLeft} moves
        </span>
      </div>

      {/* Stats card */}
      <div className="w-full bg-game-card rounded-xl px-4 py-3 flex justify-between items-center gap-2" style={{ maxWidth: BOARD_WIDTH }}>
        <div className="text-center">
          <p className="text-white/40 text-xs">Score</p>
          <p className="text-game-gold font-bold tabular-nums">{score.toLocaleString()}</p>
        </div>
        <div className="text-center flex-1">
          <p className="text-white/40 text-xs">Goal</p>
          {goals.map((g, i) => (
            <p key={i} className="text-white text-sm leading-tight">
              {goalText(g, level)}{goals.length > 1 && goalFraction(g, prog) >= 1 && ' ✓'}
            </p>
          ))}
        </div>
        <div className="text-center">
          <p className="text-white/40 text-xs">Difficulty</p>
          <p className="text-white/80 text-sm capitalize">{getDiff(level.id)}</p>
        </div>
      </div>

      {/* Progress bar */}
      <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden" style={{ maxWidth: BOARD_WIDTH }}>
        <motion.div className="h-full bg-game-gold rounded-full"
          animate={{ width: `${progress * 100}%` }} transition={{ duration: 0.3 }} />
      </div>

      {/* Board */}
      <div className="relative bg-game-card p-2 rounded-2xl shadow-xl"
        // touch-action: none stops the iPad scrolling the page during a swipe
        style={{ display: 'grid', gridTemplateColumns: `repeat(${COLS}, auto)`, gap: '3px', touchAction: 'none' }}>
        {board.map((row, r) =>
          row.map((cl, c) => {
            const isSel = sel?.r === r && sel?.c === c;
            const cleared = !cl.isBlocker && cl.type === EMPTY;
            // A hole is just a gap in the garden
            if (cl.hole) return <div key={cl.id} aria-hidden style={{ width: 'var(--tile)', height: 'var(--tile)' }} />;
            const nudge = hintNudge(r, c);
            return (
              <motion.button
                key={cl.id}
                layout
                style={{ width: 'var(--tile)', height: 'var(--tile)', fontSize: 'calc(var(--tile) * 0.56)' }}
                onPointerDown={e => onTilePointerDown(e, r, c)}
                onPointerMove={onTilePointerMove}
                onClick={() => onTileClick(r, c)}
                // New tiles drop in from above; cleared spots pop a sparkle
                initial={cleared ? { scale: 0.3, opacity: 0 } : { y: -28, opacity: 0 }}
                // A hinted pair rocks gently toward each other
                animate={nudge
                  ? { scale: [1, 1.1, 1], opacity: 1, x: [0, nudge.dc * 6, 0], y: [0, nudge.dr * 6, 0] }
                  : { scale: isSel ? 1.15 : 1, opacity: 1, x: 0, y: 0 }}
                transition={nudge
                  ? { duration: 0.8, repeat: Infinity, repeatDelay: 0.4, ease: 'easeInOut' }
                  : { type: 'spring', stiffness: 400, damping: 28 }}
                aria-description={nudge ? 'Hint: swap this flower' : undefined}
                className={[
                    'relative flex items-center justify-center rounded-lg md:rounded-xl',
                  'transition-colors duration-100 active:opacity-70',
                  cl.isBlocker
                    ? (cl.hp === 2 ? 'bg-stone-600/60 cursor-not-allowed' : 'bg-amber-900/60 cursor-not-allowed')
                    : cl.vine
                      ? 'bg-green-800/70 ring-2 ring-green-500/80 cursor-not-allowed'
                    : isSel
                      ? 'bg-game-gold/40 ring-2 ring-game-gold'
                      : nudge
                        ? 'bg-game-accent/60 ring-2 ring-white/80 cursor-pointer'
                      : cl.special
                        ? 'bg-game-accent/60 ring-2 ring-yellow-300/70 cursor-pointer'   // specials glow
                        : 'bg-game-accent/40 hover:bg-game-accent/60 cursor-pointer',
                ].join(' ')}
              >
                {/* A star shows a glowing stripe the way it clears: across its row or down its column */}
                {(cl.special === 'row' || cl.special === 'col') && !cl.isBlocker && cl.type >= 0 && (
                  <span aria-hidden className={[
                    'absolute pointer-events-none rounded-full bg-yellow-200/70 shadow-[0_0_6px_rgba(253,224,71,0.9)]',
                    cl.special === 'row' ? 'left-0.5 right-0.5 top-1/2 h-1 -translate-y-1/2' : 'top-0.5 bottom-0.5 left-1/2 w-1 -translate-x-1/2',
                  ].join(' ')} />
                )}
                <span className="relative">{cellEmoji(cl)}</span>
                {/* A vine wraps the flower: it can't move until a match cuts it free */}
                {cl.vine && (
                  <span aria-label="held by a vine" className="absolute -bottom-1 -left-1 pointer-events-none drop-shadow"
                    style={{ fontSize: 'calc(var(--tile) * 0.4)' }}>🌿</span>
                )}
                {/* A special still shows its flower (that's what it matches with), plus a badge */}
                {cl.special && !cl.isBlocker && cl.type >= 0 && (
                  <span className="absolute -top-1 -right-1 pointer-events-none drop-shadow"
                    style={{ fontSize: 'calc(var(--tile) * 0.34)' }}>
                    {SPECIAL_ICON[cl.special]}
                  </span>
                )}
              </motion.button>
            );
          })
        )}
      </div>

      <p className={`text-xs text-center ${notice ? 'text-game-gold font-semibold' : 'text-white/30'}`}>
        {notice || 'Swipe a flower toward a neighbour to swap them — or tap one, then the other'}
      </p>

      {/* Something new in this level: a short explanation before playing */}
      {intro && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={() => setIntro(null)}>
          <div className="bg-game-card rounded-2xl p-6 w-full max-w-xs shadow-xl text-center flex flex-col items-center gap-3"
            onClick={e => e.stopPropagation()}>
            <div className="text-6xl">{intro.emoji}</div>
            <p className="text-game-gold text-xs font-bold uppercase tracking-wide">New!</p>
            <h2 className="text-white font-bold text-xl">{intro.title}</h2>
            <p className="text-white/70 text-sm">{intro.text}</p>
            <Button variant="primary" onClick={() => setIntro(null)}>Got it</Button>
          </div>
        </div>
      )}

      <FlowerCelebration isOpen={celebrating} levelId={level.id} score={score} onClose={handleCelebrationClose} />
      {levelMap}
    </div>
  );
}
