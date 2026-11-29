# Pokémon Card Finder (web)

Static site: open index.html from any web server. No build step. A Pokémon TCG twin of the Lorcana Card Finder.

- data/cards.json: every English Pokémon TCG card (20,776 printings, Base Set through Delta Reign), built by
  `tools/build-data.py` from [PokemonTCG/pokemon-tcg-data](https://github.com/PokemonTCG/pokemon-tcg-data).
  To update after a new set: `git clone --depth 1 https://github.com/PokemonTCG/pokemon-tcg-data /tmp/ptcg && python3 tools/build-data.py /tmp/ptcg`.
- Card images are not stored in the repo (20k scans would be well over GitHub Pages' 1 GB limit). The site loads the
  733 x 1024 high-res scans from images.pokemontcg.io and images.scrydex.com, which allow cross-origin reads, so the
  PDF and image download features work. The grid uses the 245 x 342 small scans so pages load fast.
- vendor/: jsPDF 2.5.2 and JSZip 3.10.1, copied from npm.
- deck.js: "Deck to PDF". Paste a PTCG Live / Limitless list like `4 Charizard ex OBF 125` (or just `4 Ultra Ball`).
  Each line picks the highest-rarity printing with the same game text (any reprint of that exact card): Mega Hyper / Hyper /
  Special Illustration / Secret / Illustration / Ultra and other special arts first, then Promo, then the rest by rarity;
  ties go to the newest set. PDF is 300 x 225 mm, 3x3 cards of 88 x 63 mm turned sideways, 3 mm gaps, R3 corners, grid centred.
- data/card-back.png: the card back used for double-sided printing. Swap in your own 734 x 1024 PNG if you like.
- Cart downloads a zip of full-size JPEGs.

Local test: `python3 -m http.server` then open http://localhost:8000.
