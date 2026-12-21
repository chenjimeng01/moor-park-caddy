# Moor Park · High Course · Virtual Caddy

A hole-by-hole virtual caddy for the High Course at Moor Park, built as a companion
to the Moor Park High Course mini game. It uses the same pars, stroke indexes, tees
and club set as the game.

Open `index.html` in a browser. There is no build step and no server. Handicap,
clubs, distances and scores are saved in the browser on the device as you enter
them, so they do not follow you to another phone or browser.

## What it does

Built for a phone on the course. The Caddy screen puts the numbers you need for the
next shot at the top (front, middle and back of the green, the flag, the club) and
folds everything else away under one-line headings.

- **Caddy** – for each hole: par, yardage, stroke index and the shots you receive;
  notes on the tee shot and the green; a game plan with a club for every shot; and a
  shot calculator that turns a distance, lie, slope and conditions into a club.
- **Flag colour** – pick the flag on each green (red front, yellow middle, blue back)
  and the pin distance moves a third of that green's depth short or long of the
  middle (9–12 yards).
- **GPS** – live yardage to the front, middle and back of the green on every hole.
  *Measure a shot* shows how far you have walked from where you hit.
- **Hole map** – every hole drawn from OpenStreetMap (fairway, bunkers, water,
  tees, green) with the game plan's landing spots. Drag the ring or tap the map to
  measure to any spot: distance from the tee (or from you with GPS on), distance
  left, and the club that fits.
- **Yardage book** – front, middle and back of the green, and the reach and carry
  yardage for each bunker and water hazard, from the tee or from your GPS position.
- **Conditions against your stock numbers** – club distances are your stock
  carries on a calm, dry 22°C day. Every shot shows what today adds or takes off,
  line by line in yards: wind, temperature, rain, slope, lie and ground (muddy,
  soft, normal, firm, tight). The Conditions card also lists what each club
  carries in today's air.
- **Live weather** – fetched from Open-Meteo for Moor Park when the page opens
  and again when the phone wakes, at most every 30 minutes. It sets wind,
  temperature and rain and suggests the ground from the last three days of rain.
  The compass wind is turned into head and cross wind for each hole from the hole
  map, or from your line to the green with GPS on. Changing a number by hand
  switches the weather to *By hand* until you switch back to *Live*.
- **Competition mode** – a switch in Bag that leaves distances only (GPS, flag,
  map, yardage book) and hides club advice, the game plan, plays-like numbers and
  conditions, in line with Rule 4.3 of the Rules of Golf. A competition's local
  rules can still ban distance devices altogether.
- **Game plan at the centre** – the main card is the plan for the hole as a row of
  shots (for example Driver 233 → 7 Iron 131) with the score it sets up. Tap a shot
  to see it: the caddy's note for that shot, any bunker or water its landing
  distance can reach, the club, and what today's conditions add or take off.
  Change the distance or lie, pick a spot on the map, or turn on GPS, and the plan
  restarts from where you are.
- **Swipe between holes** – swipe left for the next hole and right for the
  previous one (not on the hole map, where the ring is dragged). Once the hole
  panel scrolls out of sight, a slim bar under the header keeps the hole number,
  par and yardage on screen, with arrows to change hole and a tap to go back up.
- **English and Chinese** – the whole guide, including the hole notes, is in
  English and Simplified Chinese. Switch with the button in the header (中文 / EN)
  or in Bag. A phone set to Chinese starts in Chinese; the choice is remembered.
- **Scorecard** – enter strokes per hole and see gross, net and Stableford totals.
- **Bag** – set your handicap and tees, choose up to 14 clubs and enter your own
  carry distances. Blank distances are estimated from your handicap.

GPS needs the site to be served over https (GitHub Pages is).

## Files

| File | Contents |
| --- | --- |
| `index.html` | Page shell |
| `styles.css` | Styling |
| `data.js` | Scorecard, hole notes and the club list. Edit this when the card changes. |
| `zh.js` | Chinese hole notes, in the same order as `data.js`. Other Chinese wording sits beside the English in `app.js`. |
| `greens.js` | Centre, front and back of each green, from OpenStreetMap |
| `holemaps.js` | Centre line and map shapes for each hole, from OpenStreetMap |
| `app.js` | Advice logic, rendering and saved state |

## Sources and limits

Yardages, pars and stroke indexes come from the club's published High Course
scorecard (Blue 7,036 / White 6,707 / Yellow 6,427 / Red 5,729 yards). Hole notes
summarise the club's hole guide.

The distance adjustments are rules of thumb: about 1% per mph into the wind, 0.5%
per mph downwind, 1% per 5°C away from 22°C (capped at 6% longer and 3% shorter), 2% in rain, 4% per step of slope and
5–15% from rough. Ground changes how far the ball runs: none in mud, most on tight
turf. Green positions and depths come from OpenStreetMap (© OpenStreetMap contributors,
ODbL) and have not been checked on the ground. GPS gives the green, not the pin. The tee marker on the map is placed the card yardage back from the green along the
hole's centre line, so tee-based hazard numbers are approximate; GPS numbers are
not. Out of bounds and trees are not mapped. This is an unofficial guide.
