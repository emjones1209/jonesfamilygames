import { TogetherIntro } from '../TogetherIntro';

export default function TriviaNightGame() {
  return (
    <TogetherIntro game="trivianight" title="Trivia Night" emoji="🎤" bgClass="from-game-bg to-fuchsia-950"
      intro="A quiz for the whole family at once. Everyone gets the same question, each on their own iPad."
      points={[
        '📚 Bible, history, geography, or a mix of all three. You choose how hard.',
        '⚡ Answer first and get it right for a bonus. Three in a row scores half as much again!',
        '🤫 Nobody sees your answer until everyone has answered.',
      ]}
      note="2 to 8 players. Robots can fill the empty seats, so you can play with just one or two of you." />
  );
}
