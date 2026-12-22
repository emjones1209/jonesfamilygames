// Things to draw in Draw and Guess, by how hard they are to draw (and guess)
const list = text => text.split(',').map(w => w.trim()).filter(Boolean);

export const DRAW_WORDS = {
  easy: list(`apple, ball, balloon, banana, bed, bee, bird, boat, book, bridge, bus, butterfly, cake, candle, car, cat, chair, cheese, church, clock, cloud, cookie, cow, crown, cup,
    dog, door, dragon, drum, duck, egg, elephant, eye, fence, fire, fish, flag, flower, frog, ghost, giraffe, glasses, guitar, hammer, hand, hat, heart, horse, house, ice cream, igloo, island,
    kite, ladder, lamp, leaf, lion, mitten, monkey, moon, mountain, mouse, mushroom, nose, octopus, owl, pencil, penguin, piano, pig, pizza, rabbit, rain, rainbow, ring, robot, rocket, sandwich,
    scissors, sheep, ship, shoe, snail, snake, snowflake, snowman, sock, spider, spoon, star, strawberry, sun, table, teapot, tent, tooth, tractor, train, tree, turtle, umbrella, whale, window`),
  medium: list(`airport, anchor, angel, astronaut, backpack, barn, baseball, basket, bathtub, beach, beehive, birthday, blanket, bow and arrow, broom, bubble, cactus, camel, camera, campfire,
    castle, cheerleader, chimney, compass, cowboy, crab, desert, dinosaur, doctor, dolphin, doughnut, eagle, earring, envelope, farmer, ferris wheel, firefighter, fireworks, fishing, flashlight, football,
    fountain, garden, golf, gorilla, haircut, hamburger, harp, helicopter, helmet, jellyfish, jungle, kangaroo, kettle, king, kitchen, knight, lighthouse, lightning, lobster, mailbox, map, mermaid,
    microphone, mummy, necklace, nest, orchestra, palm tree, parachute, parrot, peacock, picnic, pirate, playground, popcorn, porcupine, pumpkin, puppet, pyramid, queen, roller coaster, sailor,
    sandcastle, scarecrow, school bus, seahorse, shark, skateboard, skeleton, sleeping bag, snorkel, spaghetti, stethoscope, submarine, suitcase, sunflower, swing, telescope, toaster, toothbrush,
    trampoline, treasure chest, tornado, trumpet, unicorn, vacuum cleaner, volcano, waterfall, wedding, windmill, wizard, zipper`),
  hard: list(`allergy, applause, archaeologist, autumn, babysitter, balance, bargain, blizzard, brainstorm, breakfast in bed, camouflage, carpool, celebration, chess, coach, commercial, conductor,
    crossword, dentist, detective, dream, earthquake, echo, eclipse, electricity, emergency, exercise, fairy tale, family tree, fast food, forgetful, friendship, frostbite, garage sale, gravity, grocery store,
    guard dog, gymnastics, harvest, haunted house, heartbreak, hibernate, hide and seek, hiccups, high five, hitchhiker, homework, honeymoon, inventor, invisible, jealous, jet lag, journey, karate, landscape,
    laundry, leftovers, library, lullaby, magic trick, magnet, marathon, midnight, migration, mirror, museum, nightmare, noisy, optical illusion, parade, password, patience, photographer, plumber,
    pollution, prank, quicksand, recycle, referee, reflection, retirement, road trip, rush hour, science fair, season, secret, shadow, shipwreck, shy, sleepwalking, slow motion, sneeze, snow day, solar system,
    souvenir, speed limit, stage fright, sunburn, surprise party, talent show, teamwork, telephone, thunderstorm, tightrope, time machine, traffic jam, translate, treasure map, tug of war, vacation, vegetarian,
    ventriloquist, weather forecast, weightlifter, whisper, wrestling, yard sale, yoga`),
};
