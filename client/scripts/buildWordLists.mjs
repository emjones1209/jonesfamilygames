/**
 * Makes the word lists used by Daily Word and Word Tiles. Only needed to change them:
 *
 *   node scripts/buildWordLists.mjs <enable1.txt> <folder of wordlist-english json files>
 *
 * Words come from ENABLE (public domain: github.com/dolph/dictionary), leaving out
 * slurs and swearing. Which are everyday words (for the easier robots, and as
 * Daily Word's answers) comes from SCOWL, by way of the npm package wordlist-english.
 */
import fs from 'node:fs';
import path from 'node:path';

const [, , enablePath, scowlPath] = process.argv;
const out = new URL('../src/games/', import.meta.url);

// Left out altogether: a family game won't play them or accept them
const RUDE = new RegExp([
  '^(n[ie]gg(er|a)|negro|darky|darkie|coon|spic|wop|dago|kike|chink|gook|jap|wetback|honk(y|ie|ey)|gringo|goy|shiks[ae]|shegetz|yid|squaw|redskin|papist|paki|abo|boche|gyp|haole|jigaboo|ofay|polack|hebe|nance|poof|pouf|pansy|lez|lezzy|lezzie|lesbo|dyke|dike[ys]|queer|homo|tranny|retard|spaz|spastic|cripple)(s|es|ies|ed|ing)?$',
  '^fag(s|got|gots|goty|gotry|gotries|goted|oty|gy)?$', '^fagot(s|ed|ing|er|ers|ings?)?$', '^nigg', '^negroe?s$', '^negroid', '^dykey$', '^spick?s$', '^kikes$',
  'fuck', '^shit', 'shit$', 'shits$', '(bull|horse|chicken|bat|dip)shit', '^cunt', '^twat', '^cocksuck', '^motherf', '^piss', '^wank', '^arsehole', '^asshole', '^(dumb|jack|kick|smart|bad|hard|candy|tight|wise)ass(es|ed)?$',
  '^bitch', '^whore', '^slut', '^bastard', '^tit(s|ty|ties)$', '^dildo', '^jism', '^jizz', '^cum(s)?$', '^blowjob', '^prick(s)?$', '^clit(s)?$', '^turd', '^rap(e|es|ed|er|ers|ing|ist|ists)$', '^gangbang', '^masturbat', '^penis', '^vagina', '^porn', '^orgasm', '^ejaculat', '^boner', '^horn(y|ier|iest|ily)$', '^bugger', '^bollocks', '^pussy(ing|cat|foot)?$', '^pussies$', '^boob(s|ies|y)?$', '^orgy$', '^orgies$', '^crap', '^bimbo', '^skank', '^schmuck', '^putz', '^schlong', '^pederast', '^paedophil', '^pedophil', '^molest',
].join('|'));
// …but not these, which only look like it
const FINE = /^(spic(e|es|ed|ing)|jap(e|es|ed|ing)|crap(e|es|ed|ing|pie|pies|shoot|shooter|shooters|shoots|ulous)|niggl.*|shitt?(ake|akes|ah|ahs|im|ims|imwood|imwoods)|pansy|dikes|mishits?|pussycat|turdine|twattl.*|boob(y|ies))$/;
const allowed = w => FINE.test(w) || !RUDE.test(w);

const enable = fs.readFileSync(enablePath, 'utf8').split(/\s+/).filter(w => /^[a-z]+$/.test(w));
const words = [...new Set(enable)].filter(w => w.length >= 2 && w.length <= 15 && allowed(w)).sort();
const known = new Set(words);
const level = n => ['english', 'american'].flatMap(v => JSON.parse(fs.readFileSync(path.join(scowlPath, `${v}-words-${n}.json`), 'utf8')));

/** Each word as how many letters it shares with the one before, then the rest: "a" "aa" → 0a 1a. */
function pack(list) {
  let prev = '', text = '';
  for (const w of list) {
    let n = 0;
    while (n < prev.length && prev[n] === w[n]) n++;
    text += n.toString(36).toUpperCase() + w.slice(n);
    prev = w;
  }
  return text;
}

const common = [...new Set([10, 20, 35, 40].flatMap(level))].filter(w => known.has(w)).sort();
fs.writeFileSync(new URL('wordtiles/wordListData.js', out), `// Made by scripts/buildWordLists.mjs: every word allowed, and the everyday ones. Read them with dictionary.js.
// (Large, so the browser only fetches it when Word Tiles is played)
export const WORDS = '${pack(words)}';
export const COMMON = '${pack(common)}';
`);

// ── Daily Word ───────────────────────────────────────────────────────────────
// Everyday five-letter words, without plurals, past tenses and anything grim or obscure…
const five = w => /^[a-z]{5}$/.test(w) && known.has(w);
const inflected = w => (w.endsWith('s') && !w.endsWith('ss') && (known.has(w.slice(0, -1)) || known.has(w.slice(0, -2))))
  || (w.endsWith('ed') && (known.has(w.slice(0, -1)) || known.has(w.slice(0, -2))));
const NOT_ANSWERS = new Set(`abort abuse bigot borne circa civil crass creed cried cries crude cynic datum death debug deity devil dogma dried dries drunk dying ethic
  fatal feces fewer finer fiver flesh flied flies fried fries halve idiot inane incur infer irate libel lorry lousy lying maize metre moron naked nicer newer owing
  pence purge quota rarer riser safer slave sober spies spite spoof suing swore sworn tried tries tying unset undid vicar virus vomit wiser wound wreck wrath deter
  dense delta alias array axiom banal embed input logic realm refer suite terse vague using inner outer liver sweat bound debit`.split(/\s+/));
// …and more everyday ones from the next list up
const MORE_ANSWERS = `acorn adore aisle amaze ankle apron aroma attic bacon bagel baker banjo barge baron basil beady berry bingo bison blaze blend bloom blush brace braid bravo bride brisk brook broom
  bunny cabin camel canal candy canoe caper cargo carol carve cedar cello champ chant chick chill chime chirp chore cigar cinch clamp clasp cloak clove clown cobra cocoa comet coral couch crane crate crave
  crayon creek crepe crest crumb crust daddy dairy daisy denim diver dizzy donor dough dozen dryer dwarf easel ebony elbow ember fable feast ferry flair flake flare flask flock flora fluff foamy forge frost froth
  gauze genie glade glaze gleam glide globe gloss goose gourd grape gravy greet grill grove guild gusty haven hazel hedge heron hilly hinge hitch hoist holly hound hover husky igloo ivory jewel jiffy joker juicy
  jumbo jumpy kayak koala ladle latch leafy lemon lilac linen llama lunar lunge mango manor maple marsh melon midst milky minty misty moist moose mossy motel mound mulch muddy mural nacho navel niece ninth nylon
  oasis olive otter panda pansy pasta patch patio peach pearl perch petal piney pixie plank plaza pluck plume plump poppy porch pouch prawn prune puppy purse quail quack quake quart quilt quirk rainy rally ranch
  raven relic rhino ridge rinse roast robin rocky rodeo roost rugby salad salon salsa sandy satin sauna scarf scoop scoot scout scrub shady shark shawl shore shrub siren skate skunk sleet slope sloth smack snake
  snore snowy soggy sonic spade spark spear spice spicy spine spoon spree squid stool stork stove straw stump swift swirl swoop syrup tabby tango taper tasty tease thorn thyme tiara tidal toast topaz torch towel
  tract truce tulip tunic twirl ultra vault vivid wafer wagon waist waltz weave wedge whale wharf wheat whirl whisk windy woody yacht yearn yeast yodel zebra`.split(/\s+/);
const answers = [...new Set([
  ...[10, 20].flatMap(level).filter(w => five(w) && !inflected(w) && !NOT_ANSWERS.has(w)),
  ...MORE_ANSWERS.filter(five),
])].sort();
fs.writeFileSync(new URL('dailyword/dailyWords.js', out), `// Made by scripts/buildWordLists.mjs. ANSWERS are everyday words; any word in GUESSES can be guessed.
// (Changing ANSWERS changes which word belongs to which day)
export const ANSWERS = '${answers.join(' ')}'.split(' ');
export const GUESSES = '${words.filter(five).join('')}';
`);
console.log({ words: words.length, removed: new Set(enable).size - words.length, common: common.length, answers: answers.length, guesses: words.filter(five).length });
console.log('left out:', [...new Set(enable)].filter(w => w.length < 16 && !allowed(w)).join(' '));
