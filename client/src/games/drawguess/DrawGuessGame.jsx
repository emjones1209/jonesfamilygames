import { TogetherIntro } from '../TogetherIntro';

export default function DrawGuessGame() {
  return (
    <TogetherIntro game="drawguess" title="Draw and Guess" emoji="🎨" bgClass="from-game-bg to-orange-950"
      intro="One of you draws a secret word. Everyone else races to guess it, watching the picture appear on their own iPad."
      points={[
        '✏️ Take turns to draw. Pick one of three words, then draw it with your finger or a pencil.',
        '⌨️ Type as many guesses as you like. The sooner you get it, the more you score.',
        '🔡 Stuck? A letter or two is given away as time goes by.',
      ]}
      note="2 to 8 people, each on their own device. It's best with 3 or more. No robots: they can't draw!" />
  );
}
