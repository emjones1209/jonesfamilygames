// The words dealt onto a Word Spies board: everyday, family-friendly nouns, most
// with more than one meaning (that's what makes the clues fun).
export const WORDS = `
acorn airport alarm alien anchor angel ant apple arm arrow astronaut avocado
baby back badge bag ball balloon banana band bank bark barn bat bath battery beach bean bear bed bee bell belt bench berry bicycle bill bird blanket blade block boat bolt bone book boot bottle bow bowl box brain branch bread brick bridge broom brush bubble bucket bug bulb bus butter button
cabin cactus cake calendar camel camera camp candle candy cannon canoe cap captain car card carpet carrot castle cat cave cell chain chair chalk check cheese chef cherry chest chicken chimney chip chocolate church circle circus city clock cloud clown club coach coal coast coat code coin cold comb comet compass cook copper corn cotton court cow crab crane crown crystal cup curtain cycle
dance date deck desert diamond dinosaur dish doctor dog doll dolphin door dragon drain dress drill drop drum duck dust
eagle ear earth egg elephant engine eraser eye
face fair fall fan farm feather fence field file fire fish flag flame flash flute fly fog foot forest fork fountain fox frog frost fruit
game garden gas gate ghost giant gift giraffe glass glove glue goat gold goose grape grass gum
hair hammer hand harp hat hawk heart helmet hero hill hole honey hook horn horse hose hospital hotel house
ice igloo iron island ivory
jacket jam jar jelly jet jewel jungle
kangaroo kettle key king kitchen kite knee knife knight knot
ladder lake lamp land lap laser leaf lemon letter library light line lion lock log
magnet mail map marble mask match maze medal milk mine mint mirror mole money monkey moon mouse mouth mud mug museum
nail needle nest net night ninja note nurse
oak ocean octopus office oil olive onion orange organ owl
paint palm pan pancake paper parachute park parrot party pass pea peach peanut pearl pen pencil penguin piano pie pig pilot pin pine pipe pirate pit pizza plane planet plant plate play pocket point pole pool popcorn post pot potato press prince princess pumpkin puppet purse pyramid
queen quilt
rabbit race radio rain rainbow ranch ring river road robin robot rock rocket roll roof root rope rose ruler
sail salt sand saw scale school scissors seal shadow shark sheep shell ship shoe shop shower sink skate ski skirt sky slide slipper snake snow soap sock soldier soup space spider spine spoon spot spring spy square squash squirrel stable stage stamp star station steam stick storm straw string submarine sugar suit sun swan swing sword
table tail tank tape tea teacher teeth telescope tent thread throne thumb ticket tie tiger tire toast toe tomato tooth torch tower town toy track tractor train trap tree triangle truck trumpet trunk tube turkey turtle
umbrella unicorn
van vase violin volcano
wagon wall wand watch water wave web well whale wheel whip whistle wind window wing wire witch wolf wood worm
yard yarn yo-yo
zebra zipper zoo
`.trim().split(/\s+/);

// Words with an emoji that simply IS that thing (APPLE 🍎, CAT 🐱, KEY 🔑): too easy to
// clue with emoji, so emoji games leave them out. The words left need cleverer clues.
export const EMOJI_EASY = new Set(`
alarm alien anchor angel ant apple arm arrow astronaut avocado
baby bag ball balloon banana bank bat bath battery beach bean bear bed bee bell berry bicycle bird boat bone book boot bottle bow bowl box brain bread brick bridge broom bubble bucket bug bulb bus butter
cactus cake calendar camel camera camp candle candy canoe cap car card carrot castle cat chain chair cheese chef cherry chicken chocolate church circle circus city clock cloud clown coat coin cold comet compass cook corn cow crab crown cup
dance desert diamond dinosaur doctor dog dolphin door dragon dress drop drum duck
eagle ear earth egg elephant eye
face fan feather file fire fish flag flame flute fly fog foot fork fountain fox frog
game gas ghost gift giraffe glove goat goose grape
hammer hand hat heart helmet hero hole honey hook horse hospital hotel house
ice island
jacket jar jewel
kangaroo key king kite knife knot
ladder leaf lemon letter light lion lock log
magnet mail map mask medal milk mirror money monkey moon mouse mouth
nest night ninja note nurse
ocean octopus oil olive onion orange owl
paint palm pancake parachute parrot party pea peach peanut pen pencil penguin piano pie pig pilot pin pine pirate pizza plane planet plant plate popcorn potato prince princess pumpkin purse
queen
rabbit race radio rain rainbow ring robot rock rocket rose ruler
sail salt saw scale school scissors seal shark sheep shell ship shoe shower skate ski slide snake snow soap sock soup spider spoon spy squirrel star storm sun swan sword
tea teacher teeth telescope tent thread thumb ticket tie tiger tomato tooth torch tractor train tree truck trumpet turkey turtle
umbrella unicorn
van violin volcano
wand watch water wave web whale wheel wind window wing witch wolf wood worm
yarn yo-yo
zebra
`.trim().split(/\s+/));

/** The words for an emoji game: the ones without an obvious emoji of their own. */
export const EMOJI_WORDS = WORDS.filter(w => !EMOJI_EASY.has(w));
