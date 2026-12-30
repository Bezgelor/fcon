# Sample pages for the run analysis site

Open the HTML files in a browser. Every player and number in them is made up. The bar at the top switches between the
front page, a run, a comparison, and the DRED plugin screen, light and dark, desktop and phone.

- `d-fcon.html`: FCON, the Free Companies of Nexus. An earlier layout, with attack arrows over a printed health line.
- `e-fcon-health.html`: the same pages with a tall health graph drawn in grease pencil under the attack arrows. Built from
  the same source.
- `f-fcon-field.html`: **the chosen layout.** FCON drawn by hand. The run is a field map under grease pencil: hollow arrows for failed attempts,
  shaded ones for wins, a red cross for each death. Exact numbers wait behind one button. The map and its contours are
  invented. The handwritten remarks are fixed sentences filled in from the run's data.
- `a-the-bill.html`, `b-the-chart.html`, `c-fight-night.html`: three earlier directions under the working name Reckoning.

The sources are in `src`. `python3 src/build.py FONT_FOLDER` puts each page together with its fonts, which are the Latin
woff2 files from Fontsource (all under the SIL Open Font License).

Wording: plain words players already use (players, runs, deaths, attempts). The army is in the look, not the vocabulary.
