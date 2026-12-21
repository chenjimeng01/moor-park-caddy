/* Moor Park · High Course — course and club data.
   Yardages, pars and stroke indexes are from the club's published High Course
   scorecard. Hole notes are a short summary of the club's hole guide. */

const TEES = [
  { id: 'blue',   name: 'Blue',   colour: '#2f5d9b', card: 0 },
  { id: 'white',  name: 'White',  colour: '#f6f3ea', card: 0 },
  { id: 'yellow', name: 'Yellow', colour: '#e3b62f', card: 0 },
  { id: 'red',    name: 'Red',    colour: '#b8433f', card: 1 },
];

/* card 0 = Blue / White / Yellow, card 1 = Red */
const PARS = [
  [4, 4, 3, 4, 4, 5, 4, 4, 5, 3, 4, 3, 5, 4, 4, 5, 4, 3],
  [4, 5, 3, 5, 4, 5, 4, 4, 4, 3, 4, 3, 5, 4, 4, 5, 4, 3],
];
const STROKE_INDEX = [
  [7, 3, 15, 5, 9, 11, 13, 1, 17, 18, 8, 4, 12, 2, 6, 16, 10, 14],
  [9, 11, 17, 5, 13, 3, 15, 1, 7, 16, 4, 10, 14, 2, 8, 12, 6, 18],
];
const YARDS = {
  blue:   [399, 447, 188, 445, 332, 528, 384, 494, 483, 143, 392, 207, 537, 453, 468, 519, 466, 151],
  white:  [371, 414, 163, 428, 332, 494, 365, 469, 474, 143, 392, 207, 504, 431, 446, 519, 404, 151],
  yellow: [364, 401, 153, 423, 324, 484, 351, 452, 459, 132, 373, 191, 468, 413, 422, 488, 389, 140],
  red:    [300, 390, 143, 418, 282, 471, 272, 381, 390, 122, 339, 138, 432, 367, 367, 446, 349, 122],
};

/* slope: default slope of the shot into the green, in steps (+1 = uphill).
   position: a hole where placement off the tee matters more than length. */
const HOLES = [
  { tee: 'Favour the right side, clear of the fairway bunkers.',
    approach: 'Slightly uphill, and the green is deeper than it looks. Short is the common miss, so take enough club.',
    slope: 1 },
  { tee: 'Start it just right of the far bunker to open up the green.',
    approach: 'The green falls away on the left. Favour the right half.' },
  { tee: 'The only short hole going out, and the wind gets at it.',
    approach: 'Aim for the middle of the green and ignore a tucked flag.' },
  { tee: 'Right half of the fairway gives the best angle in.',
    approach: 'The green slopes left to right with big swings. Leave it below the hole.' },
  { tee: 'A breather after a tough start, but stay clear of the left fairway bunker.',
    approach: 'The second shot is deceptive. Make sure you get it all the way up.' },
  { tee: 'Out of bounds all the way up the right. The left half is the line.',
    approach: 'Bunkers are scattered through the lay-up area, so pick a number and commit. The green is bunkered left with room on the right.' },
  { tee: 'Position over power. The large tree is your line, and too much club runs out of room.',
    approach: 'The green runs away from front to back. Land it short of the flag.',
    position: true },
  { tee: 'Down the left side for the best approach.',
    approach: 'You will be hitting from a downslope, so expect a lower flight with run. The green moves left to right.',
    note: 'Stroke index 1 from every tee. A par here is a very good score.' },
  { tee: 'Just right of the left-hand fairway bunker.',
    approach: 'Out of bounds on the right for the second shot. Bunkers left and right guard the green.' },
  { tee: 'A short hole where missing either side is costly, so take your time over the club.',
    approach: 'The green slopes from front to back. Just left of centre is ideal.' },
  { tee: 'The fairway tilts left to right and downhill, so aim left of centre. It need not be a driver.',
    approach: 'Ball below your feet, downhill, across a valley to a two-tier green. Find the right tier.',
    slope: -1, position: true },
  { tee: 'Uphill, so it plays longer than the card says.',
    approach: 'The green has a large step in it. Being on the right level matters as much as being on.',
    slope: 1 },
  { tee: 'The highest point on the course. Left of centre, because the fairway slopes left to right.',
    approach: 'Keep the second left of centre too. Out of bounds sits just right of the green, so going for it in two carries real risk.' },
  { tee: 'A tough par four with a tee shot shaped for a slight draw.',
    approach: 'Uphill, over a ditch that catches anything weak. The green slopes right to left.',
    slope: 1 },
  { tee: 'Up the left side for the best line into the green.',
    approach: 'The approach works from right to left.' },
  { tee: 'The trees up the right pull the eye. Pick a line away from them.',
    approach: 'Two straight shots leave very little. The entrance to the green is generous, so have a go.' },
  { tee: 'A narrow tee shot. Longer hitters can run out of fairway on the wrong line.',
    approach: 'The green is further away than it looks and bunkers guard the front. Take enough club.' },
  { tee: 'A short finish that needs your full attention. Bunkers sit either side.',
    approach: 'The green slopes front to back and right to left, so the right club is everything.' },
];

/* Reference carries are for roughly a 12 handicap; m (0 = driver … 12 = lob
   wedge) sets how much a club's distance changes with handicap. */
const CLUBS = [
  { id: 'd',   name: 'Driver',         short: 'Dr',  group: 'Driver',  carry: 230, m: 0 },
  { id: '3w',  name: '3 Wood',         short: '3W',  group: 'Woods',   carry: 213, m: 1 },
  { id: '4w',  name: '4 Wood',         short: '4W',  group: 'Woods',   carry: 208, m: 1 },
  { id: '5w',  name: '5 Wood',         short: '5W',  group: 'Woods',   carry: 204, m: 2 },
  { id: '7w',  name: '7 Wood',         short: '7W',  group: 'Woods',   carry: 198, m: 2 },
  { id: '9w',  name: '9 Wood',         short: '9W',  group: 'Woods',   carry: 185, m: 2 },
  { id: '2h',  name: '2 Hybrid',       short: '2H',  group: 'Hybrids', carry: 202, m: 3 },
  { id: '3h',  name: '3 Hybrid',       short: '3H',  group: 'Hybrids', carry: 195, m: 3 },
  { id: '4h',  name: '4 Hybrid',       short: '4H',  group: 'Hybrids', carry: 187, m: 3 },
  { id: '5h',  name: '5 Hybrid',       short: '5H',  group: 'Hybrids', carry: 177, m: 3 },
  { id: '6h',  name: '6 Hybrid',       short: '6H',  group: 'Hybrids', carry: 167, m: 3 },
  { id: '2i',  name: '2 Iron',         short: '2i',  group: 'Irons',   carry: 200, m: 4 },
  { id: '3i',  name: '3 Iron',         short: '3i',  group: 'Irons',   carry: 189, m: 4 },
  { id: '4i',  name: '4 Iron',         short: '4i',  group: 'Irons',   carry: 180, m: 4 },
  { id: '5i',  name: '5 Iron',         short: '5i',  group: 'Irons',   carry: 170, m: 4 },
  { id: '6i',  name: '6 Iron',         short: '6i',  group: 'Irons',   carry: 160, m: 5 },
  { id: '7i',  name: '7 Iron',         short: '7i',  group: 'Irons',   carry: 150, m: 6 },
  { id: '8i',  name: '8 Iron',         short: '8i',  group: 'Irons',   carry: 140, m: 7 },
  { id: '9i',  name: '9 Iron',         short: '9i',  group: 'Irons',   carry: 132, m: 8 },
  { id: 'pw',  name: 'Pitching wedge', short: 'PW',  group: 'Wedges',  carry: 119, m: 9 },
  { id: '48',  name: '48° Wedge',      short: '48°', group: 'Wedges',  carry: 107, m: 10 },
  { id: '50',  name: '50° Wedge',      short: '50°', group: 'Wedges',  carry: 98,  m: 10 },
  { id: '52',  name: '52° Wedge',      short: '52°', group: 'Wedges',  carry: 92,  m: 10 },
  { id: '54',  name: '54° Wedge',      short: '54°', group: 'Wedges',  carry: 86,  m: 11 },
  { id: '56',  name: '56° Wedge',      short: '56°', group: 'Wedges',  carry: 80,  m: 11 },
  { id: '58',  name: '58° Wedge',      short: '58°', group: 'Wedges',  carry: 71,  m: 11 },
  { id: '60',  name: '60° Wedge',      short: '60°', group: 'Wedges',  carry: 62,  m: 12 },
];
const DEFAULT_BAG = ['d', '3w', '7w', '4h', '5i', '6i', '7i', '8i', '9i', 'pw', '50', '56', '60'];
const MAX_CLUBS = 13; /* fourteen with the putter */
