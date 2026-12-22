/**
 * The pictures hidden in the nonograms, all drawn by us. Each letter is a
 * filled square and its colour once the picture's solved; a dot is empty.
 * Every one can be solved a line at a time, without guessing (the tests check).
 */
export const COLOURS = {
  k: '#1f2937', r: '#dc2626', o: '#f97316', y: '#facc15', g: '#16a34a', b: '#2563eb', p: '#f472b6',
  n: '#92400e', w: '#f8fafc', s: '#94a3b8', v: '#7c3aed', t: '#14b8a6', l: '#84cc16', c: '#7dd3fc', d: '#fcd9b6',
};

const small = {
  Heart: '.r.r. rrrrr rrrrr .rrr. ..r..',
  House: '..r.. .rrr. rrrrr .yny. .yny.',
  Sailboat: '..w.. ..ww. ..www ..n.. nnnnn',
  Mushroom: '.rrr. rrwrr rrrrr ..w.. ..w..',
  Tree: '..g.. .ggg. ggggg ..n.. ..n..',
  Duck: '.yy.. okyy. .yy.. .yyyy yyyyy',
  Cup: 'bbbb. bbbbb bbb.b bbbbb bbb..',
  Umbrella: '.vvv. vvvvv ..n.. ..n.. .nn..',
  Flower: '.p.p. ppypp .p.p. ..g.. .gg..',
  Fish: '.oo.o okooo ooooo .oo.o .....',
  Key: '.yyy. .y.y. .yyy. ..y.. ..yy.',
  Cat: 'k...k kkkkk kykyk kkpkk kkkkk',
  Rocket: '..r.. .www. .wbw. .www. r.o.r',
  Snail: '.nn.. nyyn. nyyn. .nn.d ddddd',
  Anchor: '..s.. .sss. ..s.. s.s.s .sss.',
  Crown: 'y...y y.y.y yyyyy yryry yyyyy',
};

const medium = {
  Heart: '.rrr..rrr. rrrrrrrrrr rrwrrrrrrr rrwrrrrrrr rrrrrrrrrr .rrrrrrrr. ..rrrrrr.. ...rrrr... ....rr.... ..........',
  Cat: 'k........k kk......kk kkkkkkkkkk kkkkkkkkkk kgykkkkgyk kgykkkkgyk kkkkppkkkk kkkkkkkkkk kkkkkkkkkk ..kkkkkk..',
  House: '....rr.... ...rrrr.s. ..rrrrrrs. .rrrrrrrr. rrrrrrrrrr .yyyyyyyy. .ybbyynny. .ybbyynny. .yyyyynny. .yyyyynny.',
  Sailboat: '....n..... ....nw.... ....nww... .w..nwww.. ww..nwwww. ww..nwwwww ....n..... rrrrrrrrrr .rrrrrrrr. ..rrrrrr..',
  Mushroom: '...rrrr... ..rrwwrr.. .rrrwwrrr. rrrrrrrrrr rwwrrrrwwr rwwrrrrwwr rrrrrrrrrr ...dddd... ...dddd... ..dddddd..',
  Tree: '....gg.... ...gggg... ..gggggg.. ...gggg... ..gggggg.. .gggggggg. ..gggggg.. gggggggggg ....nn.... ....nn....',
  Fish: '....oo.... ..ooooo..o .ooooooooo okoowwoooo ooooowwooo ooooowwooo .ooowwoooo ..ooooo..o ....oo.... ..........',
  Apple: '.....n.... .....nggg. ....nn.gg. .rrrnnrrr. rrrrrrrrrr rwrrrrrrrr rwrrrrrrrr rrrrrrrrrr .rrrrrrrr. ..rrr.rr..',
  Umbrella: '....n..... ..vvvvvv.. .vvvppvvv. vvvvppvvvv vvvvppvvvv ....n..... ....n..... ....n..... ....n.n... ....nnn...',
  Rocket: '....rr.... ...rrrr... ...wwww... ...wbbw... ...wbbw... ...wwww... ..rwwwwr.. rrrwwwwrrr rr..oo..rr r...yy...r',
  Ghost: '...wwww... ..wwwwww.. .wwwwwwww. .wkkwwkkw. .wkkwwkkw. .wwwwwwww. .wwwkkwww. .wwwkkwww. .wwwwwwww. .w.ww.ww..',
  Key: '..yyyy.... .yyyyyy... .yy..yy... .yy..yy... .yyyyyy... ..yyyy.... ...yy..... ...yyyy... ...yy..... ...yyyyy..',
  Duck: '...yyy.... ..yykyy... oooyyyy... ..yyyyy... ...yyy...y ...yyyyyyy ..yyyoooyy ..yyyyyyyy ...yyyyyy. ....o.o...',
  Snowman: '...kkkk... ...kkkk... ..rrrrrr.. ...wkwk... ...woww... ...wwww... ..wwkwww.. .wwwwwwww. .wwwkwwww. ..wwwwww..',
  Crown: '....yy.... y...yy...y yy..yy..yy yyy.yy.yyy yyyyyyyyyy yyyyyyyyyy yryybbyyry yyyyyyyyyy yyyyyyyyyy ..........',
  Car: '.......... ..rrrrr... ..rccrcr.. .rrccrccr. rrrrrrrrrr rrrrrrrrry rrrrrrrrrr .kkk..kkk. .ksk..ksk. ..k....k..',
  Turtle: '.......... ...gggg... ..glglgg.. .gglgglgg. .glgglggll ggggggggkl llllllllll .ll....ll. .ll....ll. ..........',
  Flower: '...ppp.... .pppppp... .ppyyypp.. pppyyyppp. .ppyyypp.. .pppppp... ...pgp.... .gg.g.gg.. ..ggggg... ....g.....',
  Teacup: '...s..s... ..s..s.... ...s..s... .......... bbbbbbbb.. bwwbwwbbbb bbbbbbbb.b bbbbbbbbbb .bbbbbb... ssssssssss',
  Butterfly: 'k........k .oo.kk.oo. ooookkoooo oywokkowyo ooookkoooo .oookkooo. ..oykkyo.. .oookkooo. .ooo..ooo. ..o....o..',
  Whale: '.....c.c.. ......c... ...bbbbb.. .bbbbbbbb. bbbbbbbkbb bbbbbbbbbb wwwwwwwww. .wwwwwww.. b.b....... bbb.......',
  Bell: '....yy.... ...yyyy... ..yyyyyy.. ..ywyyyy.. ..ywyyyy.. ..ywyyyy.. .yyyyyyyy. yyyyyyyyyy ....nn.... ....nn....',
  Gift: '..yy..yy.. .y..yy..y. ..yyyyyy.. rrrryyrrrr rrrryyrrrr .rrryyrrr. .rrryyrrr. .rrryyrrr. .rrryyrrr. .rrryyrrr.',
  Robot: '....y..... ....s..... .ssssssss. .sbbssbbs. .sbbssbbs. .ssssssss. .ssrrrrss. .ssssssss. ...ssss... ..ssssss..',
  'Ice cream': '...pppp... ..pppppp.. .ppwppppp. .pwpppppp. .pppppppp. .nnnnnnnn. ..nonono.. ...onon... ....no.... ....n.....',
  Cactus: '....gg.... ....gg..gg gg..gg..gg gg..gg..gg gg..gggggg gggggg.... ....gg.... ....gg.... ..nnnnnn.. ...nnnn...',
};

const large = {
  Owl: 'n.............n nn...........nn nnnnnnnnnnnnnnn nnwwwnnnnnwwwnn nwwwwwnnnwwwwwn nwwkkwnonwkkwwn nwwkkwnonwkkwwn nnwwwnnonnwwwnn nnnnnnnnnnnnnnn nnndnndnndnndnn nnnnndnndnnnnnn nnnndnndnndnnnn ..nnnnnnnnnnn.. ...ooo...ooo... sssssssssssssss',
  Rocket: '.......r....... ......rrr...... .....rrrrr..... .....wwwww..... .....wbbbw..... .....wbcbw..... .....wbbbw..... .....wwwww..... ....rwwwwwr.... ...rrwwwwwrr... ..rrrwwwwwrrr.. ..rr.wwwww.rr.. ..rr.sssss.rr.. ......ooo...... .......y.......',
  Castle: '...r.......r... ...rr......rr.. ...n.......n... s.s.s.....s.s.s sssss.....sssss sssss.s.s.sssss skksssssssskkss skksssssssskkss sssssssssssssss ssssssnnnssssss sssssnnnnnsssss sssssnnnnnsssss sssssnnnnnsssss sssssnnnnnsssss ggggggggggggggg',
  Penguin: '.....kkkkk..... ....kkkkkkk.... ....kwwkwwk.... ....kwkkkwk.... ....kwoooww.... ....kkwowkk.... ...kkwwwwwkk... ..kkwwwwwwwkk.. .kkkwwwwwwwkkk. .kkkwwwwwwwkkk. .kk.wwwwwww.kk. ....wwwwwww.... ....kwwwwwk.... ....kkkkkkk.... ...oooo.oooo...',
  Sailboat: '.......n....... .......nw...... ......wnww..... .....wwnwww.... ....wwwnwwww... ...wwwwnwwwww.. ..wwwwwnwwwwww. .wwwwwwnwwwwwww .......n....... rrrrrrrnrrrrrrr rrrrrrrrrrrrrrr .rrrrrrrrrrrrr. ..rrrrrrrrrrr.. bbbbbbbbbbbbbbb cbbcbbcbbcbbcbb',
  Elephant: '...sssssss..... ..sssssssssss.. .sssssssssssss. .ssssssssssssss sssssssssskssss ssssssssspsssss sssssssssppssss sssssssssppssss sssssssssssssss sssssssss.wssss .ssssssss.ww.ss .sss..sss....ss .sss..sss....ss .sss..sss...sss .kkk..kkk...ss.',
  Train: '...sss......... ..sssss........ ....ss......... ...kk.....rrrrr ...kk.....rrrrr ...kk..k..rcccr .rrrrrrrrrrcccr .rrrrrrrrrrcccr .rryyyyyrrrrrrr .rrrrrrrrrrrrrr yrrrrrrrrrrrrrr .kkkkkkkkkkkkkk .kkk.kkk..kkkk. .ksk.ksk..kssk. .kkk.kkk..kkkk.',
  Pineapple: '...g...g...g... ...gg..g..gg... ....gg.g.gg.... .g...ggggg...g. .ggg..ggg..ggg. ...ggggggggg... .....yyyyy..... ....yoyyyoy.... ...yyyoyoyyy... ...yyyyoyyyy... ...yyoyyyoyy... ...yoyyyyyoy... ...yyoyyyoyy... ....yyoyoyy.... .....yyyyy.....',
  Teapot: '......yy....... ......bb....... ....bbbbbb..... ...bbbbbbbb.... .............bb bbbbbbbbbbbbb.b bbwwbbwwbbwwb.b .bwwbbwwbbwwb.b .bbbbbbbbbbbb.b ..bbbbbbbbbbbbb ..byybbyybbybb. ..byybbyybbyb.. ...bbbbbbbbb... ....bbbbbbb.... ...sssssssss...',
  Guitar: '............nn. ............nnn ...........nnn. ..........nn... .........nn.... ...ooo..nn..... ..oooooonn..... .ooooooono..... .oooookkoo..... .ooookkkko..... oooookkkko..... oonoookkoo..... ooonoooooo..... .ooonooo....... ..ooooo........',
};

const read = (set, size) => Object.entries(set).map(([name, rows]) => ({ name, size, rows: rows.split(' ') }));
export const PICTURES = { easy: read(small, 5), medium: read(medium, 10), hard: read(large, 15) };
