# PocketTile
A web-based level editor for [Pocket Dash](https://github.com/ElAngel378/POCKET_DASH), a Geometry Dash demake for the Game Boy and Game Boy Color. It's designed to look like the regular Geometry Dash editor. It is made for a laptop or PC but a phone should be able to run it in some capacity.

This is a fork of **[FamiTile](https://github.com/nerdboy628/famidash-editor)** by **Nerdboy**, the level editor for [Famidash](https://github.com/tfdsoft/famidash), made with Nerdboy's permission. The interface and most of the tools are Nerdboy's work; the objects, the level format, the ROM building and the emulation are Pocket Dash's.

## How to use
### Basic Interactions
 - Left-click to place something. You can drag to place several things at once.
 - Right-click to select whatever's under the mouse. Right-click and drag to make a rectangular selection. Escape lets go of it, Delete removes what's in it, Ctrl+C and Ctrl+V copy and paste it.
 - With a trackpad, swipe with two fingers to move around. With a mouse, you can either middle-click and drag, or use the scroll wheel to move horizontally and hold shift while scrolling to move vertically.
 - With a trackpad, pinch to zoom. With a mouse, use the scroll wheel while holding Control.
### UI
 - The objects are organized into tabs. Click the blue arrows to scroll through more objects if they don't all fit on the screen at once. Hover over an object (or tap it) to see its name: some look the same but work differently.
 - ↻ and ↺ (or E and Q) rotate and ↔︎ and ↕︎ flip: the selection if there is one, otherwise the object you're about to place.
 - ½→ and ½↓ place objects half a block to the right or down.
 - You can place objects up to 3 blocks below the floor, for example a saw that sticks out of it. The game only shows the part above the floor, except for orbs, portals and other sprites: those are in front of the ground.
 - The list next to them is the layer you build on. Each layer has one object per spot, and later layers are in front of earlier ones.
 - The Tools button shows the pen, line, rectangle, fill, move and structure tools, and the level's size. Structure turns connected blocks into one shape with the right edges. Hold shift while moving a sprite to move it with pixel precision.
 - Start Pos: a block you can put anywhere, also in the air. Playtests start there, with the gamemode, gravity, size and colors the player would have, and with the song at that point. Click the block again to take it away. It is saved with the level but isn't in an exported ROM.
 - Game Sprites (in the options): orbs, portals, pads, coins and decorations look and move as in the game. Without it they are small icons. While playtesting they always look like in the game.
 - Colors: pick a trigger in the last tab and set its color and fade next to it. Right-click a placed one to copy its color. Changing the color also changes the triggers in the selection.
 - The download icon has the save, load and export buttons, and the game's own levels to look at.
 - When playtesting, press X, Space or the up arrow to jump (or tap on mobile), Escape to stop, `.` for double and `,` for half speed.
 - You can drop a GMD file (Geometry Dash level) onto the map to show it behind yours as a reference.
### Files
Levels are TMX files, the same ones [Tiled](https://www.mapeditor.org) uses for Pocket Dash: a level can go back and forth between the two. To put it in the game, save it in `levels/chr_data/tmx/`.
### Limitations
 - The level can be 57 blocks high.
 - About 200 different combinations of overlapping objects per level. The editor tells you when there are too many.
 - Your own audio file only plays in the editor, it doesn't get into the ROM.

## Running it on your computer
It needs a web server, for example `python -m http.server` in this folder, and an internet connection: Python ([Pyodide](https://pyodide.org)) and the emulator ([binjgb](https://github.com/binji/binjgb), MIT, by Ben Smith) are loaded from a CDN.

The `pocketdash` folder comes from the game. After a change to the game, make it again in the game's folder:
```
python tools/slot/make_kit.py
python tools/slot/make_web.py ../pocketdash-editor
```
