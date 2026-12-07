# Hold the Rank

A small 2D lane-defense web game in chibi medieval pixel art. Deploy whole squads, one column at a time, and stop the horde before it reaches your wall.

## Play

Play online: https://mohittwork-prog.github.io/hold-the-rank/

Or open `index.html` in a browser. There's nothing to install and no build step. It works with mouse or touch.

`hold-the-rank.html` is the same game in a single file.

## How it works

- Tap a squad card, then tap a glowing deployment column. The squad puts one defender in every lane.
- Defenders hold their tiles and fight in their own lane. A column can be reused only once its whole squad has fallen.
- Knights hold the front, and their broad shields turn most arrows. Archers shoot down the lane from range. Spearmen strike two tiles ahead, past an ally.
- There are five levels, from 5 lanes and 2 columns up to 10 lanes and 6 columns. In the last battle a tenth lane opens halfway through.

## Files

| File | Contents |
|---|---|
| `index.html`, `style.css` | Screens and layout |
| `js/sprites.js` | All pixel art, drawn in code |
| `js/levels.js` | Levels and waves |
| `js/game.js` | Rules, rendering and input |
