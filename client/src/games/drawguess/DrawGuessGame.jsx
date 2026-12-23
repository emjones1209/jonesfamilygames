import { TogetherIntro } from '../TogetherIntro';
import { TeamBoards } from './TeamBoard';

export default function DrawGuessGame() {
  return (
    <TogetherIntro game="drawguess" title="Draw and Guess" emoji="🎨" bgClass="from-game-bg to-orange-950"
      intro="One of you draws a secret word. Everyone else races to guess it, watching the picture appear on their own screen."
      points={[
        '✏️ Take turns to draw. Pick one of three words, then draw it with your finger or a pencil.',
        '⌨️ Type as many guesses as you like. The sooner you get it, the more you score.',
        '🤝 Just two of you? You\'re a team: get as many pictures as you can before the clock runs out, and make the leaderboard.',
        '🖼️ Look back at everyone\'s drawings at the end.',
      ]}
      note="2 to 8 people, each on their own device. No robots: they can't draw!">
      <TeamBoards />
    </TogetherIntro>
  );
}
