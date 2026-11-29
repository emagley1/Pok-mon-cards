#!/usr/bin/env python3
"""Builds data/cards.json from a checkout of github.com/PokemonTCG/pokemon-tcg-data.

    git clone --depth 1 https://github.com/PokemonTCG/pokemon-tcg-data /tmp/ptcg
    python3 tools/build-data.py /tmp/ptcg

Images are not copied: each card keeps a short image key and the site loads the
high-res scans (733 x 1024) straight from images.pokemontcg.io / images.scrydex.com.
"""
import json, re, sys
from pathlib import Path

src = Path(sys.argv[1] if len(sys.argv) > 1 else 'pokemon-tcg-data')
out = Path(__file__).resolve().parent.parent / 'data' / 'cards.json'

sets = {s['id']: s for s in json.loads((src / 'sets' / 'en.json').read_text())}
# Newest set first, so the site opens on the latest cards.
set_order = sorted(sets, key=lambda i: (sets[i]['releaseDate'], i), reverse=True)

RARITY_FIX = {'MEGA_ATTACK_RARE': 'Mega Attack Rare', 'Rare Holo ex': 'Rare Holo EX',
              'Holo Rare V': 'Rare Holo V', 'Holo Rare VMAX': 'Rare Holo VMAX', 'Holo Rare VSTAR': 'Rare Holo VSTAR'}


def num_key(n):
    m = re.match(r'([A-Za-z]*)(\d+)(.*)', n)
    return (m.group(1), int(m.group(2)), m.group(3)) if m else (n, 0, '')


def image_key(c):
    small = c['images']['small']
    m = re.match(r'https://images\.pokemontcg\.io/(.+)\.png$', small)
    if m and c['images']['large'] == small[:-4] + '_hires.png':
        return 'p:' + m.group(1)
    m = re.match(r'https://images\.scrydex\.com/pokemon/(.+)/small$', small)
    if m and c['images']['large'].endswith('/large'):
        return 's:' + m.group(1)
    raise SystemExit(f"unknown image url for {c['id']}: {c['images']}")


def squash(s):
    return re.sub(r'[^a-z0-9]', '', str(s).lower().replace('é', 'e'))


# Reminder text that changed wording between eras without changing how the card plays.
REMINDER = re.compile(r"^(you may play (only 1|as many|any number)|this (card|stadium) stays in play|"
                      r"you may attach any number of pok.mon tools|attach a pok.mon tool to 1|"
                      r"(ace spec: )?you can.t have more than 1 ace spec|.*prism star\) rule)", re.I)


def game_text(c):
    """Everything that makes two printings play the same, so the deck tool can swap in a fancier one."""
    if c['supertype'] == 'Energy' and 'Basic' in c.get('subtypes', []):
        return 'basicenergy|' + squash(re.sub(r'^Basic ', '', c['name']))
    parts = [c['name'], c['supertype'], c.get('hp', ''), ' '.join(sorted(c.get('subtypes', [])))]
    for a in c.get('abilities', []):
        parts += [a.get('name', ''), a.get('text', '')]
    for a in c.get('attacks', []):
        parts += [a.get('name', ''), ''.join(a.get('cost', [])), a.get('damage', ''), a.get('text', '')]
    if c['supertype'] != 'Pokémon':
        rules = c.get('rules', [])
        parts += rules[:1] + [r for r in rules[1:] if not REMINDER.match(r)]
    return squash('|'.join(parts))


cards, groups = [], {}
for sid in set_order:
    f = src / 'cards' / 'en' / f'{sid}.json'
    if not f.exists():
        continue
    s = sets[sid]
    code = s.get('ptcgoCode') or sid.upper()
    for c in sorted(json.loads(f.read_text()), key=lambda c: num_key(c['number'])):
        rarity = RARITY_FIX.get(c.get('rarity'), c.get('rarity') or '')
        legal = [k.capitalize() for k in ('standard', 'expanded', 'unlimited') if c.get('legalities', {}).get(k) == 'Legal']
        fields = {
            'Name': c['name'],
            'Set': s['name'],
            'Set Code': code,
            'Number': c['number'],
            'Rarity': rarity,
            'Card Type': c['supertype'],
            'Subtypes': ', '.join(c.get('subtypes', [])),
            'Energy Type': ', '.join(c.get('types', [])),
            'HP': c.get('hp', ''),
            'Abilities': ', '.join(a['name'] for a in c.get('abilities', [])),
            'Attacks': ', '.join(a['name'] for a in c.get('attacks', [])),
            'Evolves From': c.get('evolvesFrom', ''),
            'Regulation Mark': c.get('regulationMark', ''),
            'Format': ', '.join(legal),
            'Artist': c.get('artist', ''),
            'Series': s['series'],
            'Released': s['releaseDate'].replace('/', '-'),
        }
        fields = {k: v for k, v in fields.items() if v}
        g = groups.setdefault(game_text(c), len(groups))
        cards.append({
            'id': c['id'],
            'fields': fields,
            'fileName': f"{c['name']} - {code} - {c['number']}",
            'img': image_key(c),
            'g': g,
        })

present = {c['fields']['Set'] for c in cards}
rarities = sorted({c['fields'].get('Rarity') for c in cards} - {None, ''})
catalog = {
    'titleField': 'Name',
    'subtitleFields': ['Set', 'Number'],
    'columns': ['Name', 'Set', 'Set Code', 'Number', 'Rarity', 'Card Type', 'Subtypes', 'Energy Type', 'HP',
                'Abilities', 'Attacks', 'Evolves From', 'Regulation Mark', 'Format', 'Artist', 'Series', 'Released'],
    'filters': [
        {'column': 'Set', 'values': [sets[i]['name'] for i in set_order if sets[i]['name'] in present]},
        {'column': 'Rarity', 'values': rarities},
        {'column': 'Card Type', 'values': ['Pokémon', 'Trainer', 'Energy']},
        {'column': 'Energy Type', 'values': ['Grass', 'Fire', 'Water', 'Lightning', 'Psychic', 'Fighting',
                                             'Darkness', 'Metal', 'Fairy', 'Dragon', 'Colorless'], 'multi': True},
        {'column': 'Format', 'values': ['Standard', 'Expanded', 'Unlimited'], 'multi': True},
    ],
    # Set codes as deck lists write them (PTCG Live / Limitless), mapped to set names.
    'setCodes': {**{(s.get('ptcgoCode') or i.upper()): [] for i, s in sets.items()}},
    'cards': cards,
}
for i in set_order:
    s = sets[i]
    for k in {s.get('ptcgoCode') or i.upper(), i.upper()}:
        catalog['setCodes'].setdefault(k, []).append(s['name'])
catalog['setCodes'] = {k: v for k, v in catalog['setCodes'].items() if v}
# PTCG Live writes the Scarlet & Violet promos and energies with these codes.
for alias, sid in {'PR-SV': 'svp', 'SVP': 'svp', 'SVE': 'sve', 'PR-SW': 'swshp', 'MEP': 'mep'}.items():
    if sid in sets:
        catalog['setCodes'].setdefault(alias, [sets[sid]['name']])

out.parent.mkdir(exist_ok=True)
out.write_text(json.dumps(catalog, ensure_ascii=False, separators=(',', ':')))
print(f'{len(cards)} cards, {len(groups)} distinct cards, {len(present)} sets -> {out} ({out.stat().st_size // 1024} KB)')
