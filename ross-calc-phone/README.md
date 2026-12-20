# Ross Calc Phone

Ross Calc for the phone: the same tiny spreadsheet, with a calculator keypad instead of the phone's keyboard.
Open `ross-calc-phone/` on this site in Chrome on the phone, then ⋮ ▸ Add to home screen. On the home screen it is
**RcPhone**, with its own icon (Ross Calc's tile with a phone in the corner), so it isn't confused with Ross Calc. It works offline once opened.

From the top:

- **Ross Calc**, the name.
- **The formula bar**: where you are (B5), what's in the cell (`40+50`), the search button, and ⋮.
  - Search opens Find, with the name filter beside it (show only Amazon's rows, with their total).
  - ⋮ has Bold and the shades at the top, then Ross Calc's own menu: Lists, Save, Open a File, Print, Undo,
    Fill, Clear, Dark Mode, text size.
- **The cells**: two columns across the screen; swipe sideways for the rest. A column you've sized yourself keeps
  its size. Tap a cell to choose it, tap again (or an empty one once) to type in it.
- **Choosing cells, Cut, Copy, Paste, Move** (1.3.0): press and hold a cell, then drag to choose more, or let go
  and tap the last one. A bar comes up: Cut, Copy, Paste, Move, ✕.
  - Cut or Copy, then tap where they should go and Paste. Bold, shade and % go with them.
  - Move: the keys slide away and the cells are marked in orange; tap where they should go (their top-left cell).
    Formulas pointing at them follow, so a total stays right. One Undo puts it all back; Cancel stops it.
  - These are Ross Calc's own (1.9.0), so Ross Calc has them too, on its cell menu.
- **Freeze Top Row** (1.4.0, ⋮): the headings in row 1 stay in place, with a blue line under them, while the figures
  scroll beneath. To keep more rows, choose the first row that should scroll, press and hold it, and Freeze Rows
  Above Here from Ross Calc's cell menu (on the tablet or laptop). It's kept with the list, and in XLSX files.
- **The line** above the keys: drag it up for bigger keys, down for more rows. It stays where you leave it;
  double-tap it to put it back.
- **Hide keys** (on the line), or dragging the line all the way down, slides the keys away and the cells fill the
  screen. **Show keys**, or a swipe up, brings them back, as does starting to type in a number cell (in column A
  the phone's keyboard does the typing, so they stay away). It remembers which way you left them (1.1.0).
- **The keys** (1.2.0): `+ − × ÷ =` on the first row, `Σ ( ) % ↵` on the second, then `1–9 0 .` and ⌫.
  - `+ − × ÷` as in Ross Calc (40 becomes 40+, an empty cell starts with =).
  - `=` always types an = sign; in a chosen cell it starts a formula (under numbers it offers their SUM).
  - Σ adds up the column above; % shows the cell as a percentage, as Ross Calc's % does.
  - ↵ finishes the cell and goes down, ready for the next.
  - ⌫ takes off the last character (hold it to keep going).
- **The status bar**: the list's name (tap it for Lists), what the chosen cells add up to, and **ABC**.
  - The phone's own keyboard comes up only for words: in column A, where the names go, or after tapping ABC.

## The same sheets as Ross Calc

- On the same phone and browser, Ross Calc Phone and Ross Calc (`ross-calc/`) show the same lists: they are kept
  under Ross Calc's own names.
- Between devices, use files: Save (⋮ ▸ Save, or Save As for XLSX or CSV) to a folder that syncs, such as Google
  Drive, and Open a File on the other device. XLSX keeps formulas, bold, shading and column widths.

## How it's made

It runs Ross Calc's own code from `../ross-calc/`, unchanged: `app.js`, `engine.js` (the sums) and `xlsx.js` (the
files), with Ross Calc's `calc.css`. This folder adds only the phone's layout (`index.html`, `phone.css`), the keys,
keyboard, two columns, the line and search (`phone.js`), and its own offline copy (`sw.js`, cache `rcphone-`).
Nothing here changes Ross Calc; a fix to the sums in `engine.js` reaches both.

When Ross Calc's version changes (its `?v=1.10.0`), change it here too, in `index.html`, `phone.js` and `sw.js`,
and raise this folder's own version, so the phone fetches the new code.
