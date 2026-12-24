# Gomoku Helper

1. Go here: https://bracketdash.github.io/gomoku/
2. Play the game as normal: tap a point to place a stone there. Black goes first. The last stone played has a small mark.
3. See the best next move: it's the ringed point. The hint says how the game will go: who should win (and how soon), when MinnieMax can see that far. It says "should" because it only looks at the most promising points.
4. Five or more in a row wins (freestyle). Turn on *Only exactly five wins* to play standard Gomoku, where six or more doesn't count; switching starts a new game, and Undo brings the old one back.
5. To match a game already in progress, tap Edit board, tap points to change them (black, white, empty), then tap Done. Switch whose turn it is at any time and undo moves (on a phone, with the arrow beside whose turn it is).
6. Or play against MinnieMax: the control bar has a row for each player: P1 for Black (who moves first) and P2 for White. Choose Low, Mid or High in one row and MinnieMax plays that side by itself, thinking that hard; Manual, the default, is you. *Highlight best move*, under the rows, shows you the best move on your turns; untick it to play on your own. Choose an effort in both rows to watch MinnieMax play itself.

## How it works

The board has 15 × 15 points, so a player has up to 225 places to go: far too many to look at each one several moves deep. So [MinnieMax](https://github.com/bracketdash/minnie-max) only looks at empty points within two of a stone, and only the dozen most promising of those, judged by every run of five points through them that either player could still fill. A point that wins, or stops a win, is always looked at, however many there are.

MinnieMax assumes both players play their best. It gets about 1 second to think over a suggestion; when it plays a side, Low, Mid or High gives it about half a second, 1 second or 4.6 seconds. That's usually 4 to 6 moves ahead: enough to see fours, open threes and most double threats coming. Beyond that it judges a board by the runs of five each player could still fill, by how many of their stones are already in each.

## Built with

[MinnieMax](https://bracketdash.github.io/minnie-max/) does the thinking and draws the control bar, and [Playset](https://bracketdash.github.io/playset/) draws the page: its stylesheet, the stones, the switch, the help window and the light / dark / system switch. Playset's utils plugin moves between points with the arrow keys and finds every run of five. All of it loads from jsDelivr, so the folder is just the page, `app.js` (the page's code), `gomoku.js` (the rules and scoring) and `styles.css`. Open `index.html` straight from disk, or see it live.

Tests: `npm install`, then `npm test`. `tests/gomoku.test.js` checks five in a row each way, gaps and edges, the exactly-five rule, which moves are looked at, old saves and the scoring, checks MinnieMax takes wins, blocks fours and open threes, and finds every win a full search finds within 3 moves, and plays random games to the end. `tests/page.test.js` checks that `index.html` asks for the newest copy of each file. Run `npm run stamp` after changing one, so nobody's browser mixes the new page with an old file it had saved.
