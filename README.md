# Moor Park · High Course · Virtual Caddy

A hole-by-hole virtual caddy for the High Course at Moor Park, built as a companion
to the Moor Park High Course mini game. It uses the same pars, stroke indexes, tees
and club set as the game.

Open `index.html` in a browser. There is no build step and no server; everything is
saved in the browser on the device.

## What it does

- **Caddy** – for each hole: par, yardage, stroke index and the shots you receive;
  notes on the tee shot and the green; a game plan with a club for every shot; and a
  shot calculator that turns a distance, lie, slope and wind into a club.
- **Scorecard** – enter strokes per hole and see gross, net and Stableford totals.
- **Bag** – set your handicap and tees, choose up to 14 clubs and enter your own
  carry distances. Blank distances are estimated from your handicap.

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
per mph downwind, 4% per step of slope, 5–15% from rough and 3% on a cold day. The
site has no map or GPS, so it does not know distances to bunkers or other hazards.
This is an unofficial guide.
