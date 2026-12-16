/**
 * Tycoon Town: the board, the streets and the cards.
 *
 * Forty spaces round a square, starting at Payday (collect $200 each time you
 * pass it). Streets come in eight colour sets; own a whole set and you can
 * build houses on it (four, then a tower). There are four bus stations and two
 * utilities, two card piles (🍀 Lucky and 💌 Town Fund), two taxes and four
 * corners: Payday, Time Out (just visiting, or stuck there), Picnic Park (a
 * free rest) and "Go to Time Out".
 */

export const START_MONEY = 1500;
export const PAYDAY = 200;
export const BAIL = 50;
export const TIME_OUT = 10;              // the Time Out corner
export const MAX_HOUSES = 5;             // 4 houses, then a tower (5)

/** The colour sets: name, colour on the board, and what a house costs there. */
export const GROUPS = {
  mud:    { name: 'Mud',       color: '#92400e', house: 50 },
  sky:    { name: 'Sky',       color: '#38bdf8', house: 50 },
  candy:  { name: 'Candy',     color: '#ec4899', house: 100 },
  pumpkin:{ name: 'Pumpkin',   color: '#f97316', house: 100 },
  berry:  { name: 'Berry',     color: '#dc2626', house: 150 },
  sunny:  { name: 'Sunny',     color: '#eab308', house: 150 },
  forest: { name: 'Forest',    color: '#16a34a', house: 200 },
  night:  { name: 'Night Sky', color: '#1e3a8a', house: 200 },
};

const street = (name, group, price, rent) => ({ kind: 'street', name, group, price, rent });
const bus = name => ({ kind: 'bus', name, price: 200 });
const utility = (name, emoji) => ({ kind: 'utility', name, price: 150, emoji });

/** rent: [no houses, 1, 2, 3, 4 houses, tower]. */
export const SPACES = [
  { kind: 'payday', name: 'Payday' },
  street('Mudpie Lane', 'mud', 60, [2, 10, 30, 90, 160, 250]),
  { kind: 'card', deck: 'fund', name: 'Town Fund' },
  street('Puddle Row', 'mud', 60, [4, 20, 60, 180, 320, 450]),
  { kind: 'tax', name: 'Property Tax', amount: 200 },
  bus('North Station'),
  street('Kite Hill', 'sky', 100, [6, 30, 90, 270, 400, 550]),
  { kind: 'card', deck: 'lucky', name: 'Lucky' },
  street('Bubble Street', 'sky', 100, [6, 30, 90, 270, 400, 550]),
  street('Lemonade Avenue', 'sky', 120, [8, 40, 100, 300, 450, 600]),
  { kind: 'timeout', name: 'Time Out' },
  street('Cupcake Court', 'candy', 140, [10, 50, 150, 450, 625, 750]),
  utility('Power Company', '💡'),
  street('Sprinkle Street', 'candy', 140, [10, 50, 150, 450, 625, 750]),
  street('Frosting Way', 'candy', 160, [12, 60, 180, 500, 700, 900]),
  bus('East Station'),
  street('Pumpkin Patch', 'pumpkin', 180, [14, 70, 200, 550, 750, 950]),
  { kind: 'card', deck: 'fund', name: 'Town Fund' },
  street('Hayride Road', 'pumpkin', 180, [14, 70, 200, 550, 750, 950]),
  street('Apple Orchard', 'pumpkin', 200, [16, 80, 220, 600, 800, 1000]),
  { kind: 'park', name: 'Picnic Park' },
  street('Ladybug Lane', 'berry', 220, [18, 90, 250, 700, 875, 1050]),
  { kind: 'card', deck: 'lucky', name: 'Lucky' },
  street('Cherry Boulevard', 'berry', 220, [18, 90, 250, 700, 875, 1050]),
  street('Strawberry Square', 'berry', 240, [20, 100, 300, 750, 925, 1100]),
  bus('South Station'),
  street('Sunflower Street', 'sunny', 260, [22, 110, 330, 800, 975, 1150]),
  street('Honeybee Avenue', 'sunny', 260, [22, 110, 330, 800, 975, 1150]),
  utility('Water Company', '🚰'),
  street('Buttercup Hill', 'sunny', 280, [24, 120, 360, 850, 1025, 1200]),
  { kind: 'gotimeout', name: 'Go to Time Out' },
  street('Pine Forest Drive', 'forest', 300, [26, 130, 390, 900, 1100, 1275]),
  street('Clover Court', 'forest', 300, [26, 130, 390, 900, 1100, 1275]),
  { kind: 'card', deck: 'fund', name: 'Town Fund' },
  street('Evergreen Parkway', 'forest', 320, [28, 150, 450, 1000, 1200, 1400]),
  bus('West Station'),
  { kind: 'card', deck: 'lucky', name: 'Lucky' },
  street('Starlight Avenue', 'night', 350, [35, 175, 500, 1100, 1300, 1500]),
  { kind: 'tax', name: 'Gadget Tax', amount: 100 },
  street('Moonbeam Heights', 'night', 400, [50, 200, 600, 1400, 1700, 2000]),
];

export const BUYABLE = SPACES.map((sp, i) => (sp.price ? i : -1)).filter(i => i >= 0);
export const isBuyable = i => !!SPACES[i]?.price;
/** The spaces in a colour set (or all the bus stations, or both utilities). */
export const groupOf = i => {
  const sp = SPACES[i];
  if (sp.kind === 'street') return SPACES.map((x, k) => (x.group === sp.group ? k : -1)).filter(k => k >= 0);
  return SPACES.map((x, k) => (x.kind === sp.kind ? k : -1)).filter(k => k >= 0);
};
export const houseCost = i => GROUPS[SPACES[i].group]?.house ?? 0;
export const mortgageValue = i => SPACES[i].price / 2;
export const unmortgageCost = i => Math.ceil(SPACES[i].price * 0.55);
export const spaceColor = i => (SPACES[i].kind === 'street' ? GROUPS[SPACES[i].group].color : null);

// ── The cards ────────────────────────────────────────────────────────────────
// do: { money } (+ collect, - pay) · { goto, collect? } · { back } · { timeout } · { free } ·
//     { nearest: 'bus' | 'utility' } · { repairs: [per house, per tower] } · { each } (+ from each, - to each)
export const CARDS = {
  lucky: [
    { text: 'Hop on your bike and ride to Payday!', do: { goto: 0 } },
    { text: 'Strawberry picking! Go to Strawberry Square.', do: { goto: 24 } },
    { text: 'Birthday party at Cupcake Court — go there now.', do: { goto: 11 } },
    { text: 'Catch the next bus! Go to the nearest station and pay the owner double.', do: { nearest: 'bus' } },
    { text: 'Catch the next bus! Go to the nearest station and pay the owner double.', do: { nearest: 'bus' } },
    { text: 'Your phone needs charging. Go to the nearest utility and pay the owner 10× your roll.', do: { nearest: 'utility' } },
    { text: 'Your lemonade stand had a great day! Collect $50.', do: { money: 50 } },
    { text: 'Get out of Time Out free. Keep this card until you need it.', do: { free: true } },
    { text: 'Oops, you forgot your lunch. Go back 3 spaces.', do: { back: 3 } },
    { text: 'You drew on the walls! Go straight to Time Out (no Payday).', do: { timeout: true } },
    { text: 'Spring cleaning: pay $25 for each house and $100 for each tower you own.', do: { repairs: [25, 100] } },
    { text: 'Library book overdue. Pay $15.', do: { money: -15 } },
    { text: 'Field trip! Ride to North Station.', do: { goto: 5 } },
    { text: 'Stargazing tonight — go to Moonbeam Heights.', do: { goto: 39 } },
    { text: 'You\'re in charge of the class party. Pay each player $50.', do: { each: -50 } },
    { text: 'Your science fair project won first prize! Collect $150.', do: { money: 150 } },
  ],
  fund: [
    { text: 'Payday came early! Go to Payday.', do: { goto: 0 } },
    { text: 'The town bank made a mistake in your favour. Collect $200.', do: { money: 200 } },
    { text: 'Your dog ate something odd. Vet bill: pay $50.', do: { money: -50 } },
    { text: 'You sold your old toys at the yard sale. Collect $50.', do: { money: 50 } },
    { text: 'Get out of Time Out free. Keep this card until you need it.', do: { free: true } },
    { text: 'You tracked mud through the house! Go straight to Time Out (no Payday).', do: { timeout: true } },
    { text: 'Your piggy bank is full! Collect $100.', do: { money: 100 } },
    { text: 'Tooth fairy visit. Collect $20.', do: { money: 20 } },
    { text: 'It\'s your birthday! Collect $10 from each player.', do: { each: 10 } },
    { text: 'Grandma sent you a card with money in it. Collect $100.', do: { money: 100 } },
    { text: 'Broken window from a stray baseball. Pay $100.', do: { money: -100 } },
    { text: 'Swimming lessons. Pay $50.', do: { money: -50 } },
    { text: 'You helped your neighbour rake leaves. Collect $25.', do: { money: 25 } },
    { text: 'Fix-up time: pay $40 for each house and $115 for each tower you own.', do: { repairs: [40, 115] } },
    { text: 'You won second prize in the pie contest! Collect $10.', do: { money: 10 } },
    { text: 'Your snow-shovelling business is booming. Collect $100.', do: { money: 100 } },
  ],
};
export const DECK_NAME = { lucky: '🍀 Lucky', fund: '💌 Town Fund' };
