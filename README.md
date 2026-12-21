# Moor Park · High Course · Virtual Caddy

A hole-by-hole virtual caddy for the High Course at Moor Park, built as a companion
to the Moor Park High Course mini game. It uses the same pars, stroke indexes, tees
and club set as the game.

Open `index.html` in a browser. There is no build step and no server; everything is
saved in the browser on the device.

## What it does

- **Caddy** – for each hole: par, yardage, stroke index and the shots you receive;
  notes on the tee shot and the green; a game plan with a club for every shot; and a
  shot calculator that turns a distance, lie, slope and conditions into a club.
- **Flag colour** – pick the flag on each green (red front, yellow middle, blue back)
  and the pin distance moves 10 yards short or long of the middle.
- **GPS** – live yardage to the middle of the green. Green positions are not built
  in: stand in the middle of each green once and press *Mark green here*; the
  position is saved on that device. *Measure a shot* shows how far you have walked
  from where you hit.
- **Conditions** – wind, temperature, rain and ground (muddy, soft, normal, firm,
  tight). *Get live weather* fills these in from Open-Meteo for Moor Park and
  suggests the ground from the last three days of rain. With GPS on, the compass
  wind is worked out against your line to the green.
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
| `app.js` | Advice logic, rendering and saved state |

## Sources and limits

Yardages, pars and stroke indexes come from the club's published High Course
scorecard (Blue 7,036 / White 6,707 / Yellow 6,427 / Red 5,729 yards). Hole notes
summarise the club's hole guide.

The distance adjustments are rules of thumb: about 1% per mph into the wind, 0.5%
per mph downwind, 1% per 5°C away from 20°C, 2% in rain, 4% per step of slope and
5–15% from rough. Ground changes how far the ball runs: none in mud, most on tight
turf. The flag offset is a flat 10 yards, not each green's real depth. GPS gives the
middle of the green, not the pin. The site has no course map, so it does not know
distances to bunkers or other hazards. This is an unofficial guide.
