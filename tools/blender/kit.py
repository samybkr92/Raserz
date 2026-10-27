"""Shared facade-kit constants for tools/blender/facades.py (atlas render) and city.py (building meshes)."""
BAY = 3.4       # one window bay, metres
STOREY = 3.2    # upper storey height
GROUND = 4.4    # ground floor (shops, arcades)
TILE_PX = 256
ATLAS_COLS, ATLAS_ROWS = 8, 4

# (col, row) -> (module kind, lit window/shop)
FACADE_TILES = {
    (0, 0): ('window', False), (1, 0): ('window_balcony', False), (2, 0): ('window_closed', False), (3, 0): ('window_small', False),
    (4, 0): ('window_top', False), (5, 0): ('blank', False), (6, 0): ('window', True), (7, 0): ('window_balcony', True),
    (0, 1): ('window_small', True), (1, 1): ('window_top', True), (2, 1): ('arcade', False), (3, 1): ('arcade', True),
    (4, 1): ('shop', False), (5, 1): ('shop', True), (6, 1): ('shop_awning', False), (7, 1): ('shop_awning', True),
    (0, 2): ('door', False), (1, 2): ('window', True), (2, 2): ('window_balcony', True), (3, 2): ('window_closed', False),
    (4, 2): ('shop_awning', True), (5, 2): ('window_top', True), (6, 2): ('window_small', False), (7, 2): ('window', False),
    (0, 3): ('curtain', False), (1, 3): ('curtain', True), (2, 3): ('office', False), (3, 3): ('office', True),
    (4, 3): ('curtain_top', False), (5, 3): ('curtain_top', True), (6, 3): ('office_top', False), (7, 3): ('office_top', True),
}

# Roof terraces / roofing per city (flat roofs seen from hills and from above).
ROOFS = {
    'algiers': [0xe8e4dc, 0xd8d2c6, 0xf0ece4], 'tokyo': [0x8a9098, 0x6e747c, 0x9aa0a8], 'rocky': [0x4a5a4a, 0x5a4434, 0x50555c],
    'london': [0x50555c, 0x5e5a56, 0x6a6e74], 'marrakech': [0xc9784f, 0xb86a44, 0xd08a60], 'autobahn': [0xa8483a, 0x8a3a30, 0x707880],
    'jungle': [0xb0453a, 0x8a9096, 0x6a7a8a], 'outback': [0xb0b5b8, 0x8e3a2a, 0xc8ccd0], 'cape': [0x8a9096, 0xb05a3a, 0xd8d8d0],
    'steppe': [0x5a7a8a, 0x6a8a5a, 0x8a3a30], 'riyadh': [0xd0bc98, 0xc0aa86, 0xd8c8a8], 'simien': [0x9a9ea2, 0x7a5a40, 0xa8acb0],
    'fiesta': [0xc0603a, 0xb05a3a, 0xd8c8b0], 'rio': [0x9aa0a6, 0xb05a3a, 0xe0e0d8], 'great-wall': [0x4a4e56, 0x5a5e66, 0x8a3a30],
    'riviera': [0x7d8a96, 0x6a7682, 0x8a96a2], 'dubai': [0xc8ccd0, 0xb8bcc0, 0xd8d4cc], 'grand-canyon': [0x5a4a40, 0x707880, 0x8a6a50],
    'colosseum': [0xb05a3a, 0xa04a30, 0xc06a48], 'santorini': [0xffffff, 0xf2f2ee, 0x1f5fd9], 'costa-brava': [0xb85a3a, 0xa84a30, 0xc87050],
    'pharaohs': [0xb8a080, 0xa08868, 0xc8b090],
}

# Facade kit per city. Walls render near-white in the atlas and take each building's tint from `tints`
# in game (an atlas mask keeps shutters, frames, trims and shops their own colour).
S = dict
STYLES = {
    'algiers': S(trim=0xffffff, frame=0xf8f8f4, shutter=0x2f6bd9, sign=0x1f8a4c, awning=0x2f6bd9, arcades=True, iron=True,
                 tints=[0xffffff, 0xfbf8f0, 0xf6f1e4, 0xf2f4f8, 0xfff6e8, 0xf0ece0]),
    'tokyo': S(trim=0xbfc3c8, frame=0x3a3f46, shutter=None, sign=0xff3a6a, awning=0x2a2f3a, arcades=False, iron=False,
               tints=[0xe6e4de, 0xd4d6d8, 0xc8ccd0, 0xeeeae0, 0xb8bec6, 0xdcd4c8]),
    'rocky': S(trim=0x5a3a2a, frame=0xf0ece0, shutter=0x3d5a3a, sign=0x8a2a2a, awning=0x8a2a2a, arcades=False, iron=False,
               tints=[0xa8774a, 0x8a5a3c, 0xcab89c, 0xb08a60, 0xd8ccb4]),
    'london': S(trim=0xeee6d2, frame=0xf4f2ec, shutter=None, sign=0x1a3a6a, awning=0x0a2a5a, arcades=False, iron=True,
                tints=[0xd8cdb4, 0xe4dac4, 0xb5523b, 0xa8604a, 0xcfc4ae, 0xeae2d0]),
    'marrakech': S(trim=0xc96f4a, frame=0x6a3a1a, shutter=0x2f8a5a, sign=0x2f8a5a, awning=0xe8c050, arcades=True, iron=False,
                   tints=[0xd9805a, 0xe39a6e, 0xcf7c55, 0xdb8c62, 0xe8a07a]),
    'autobahn': S(trim=0xfaf6ea, frame=0xf4f2ec, shutter=None, sign=0x1a4a8a, awning=0x1a4a8a, arcades=False, iron=True,
                  tints=[0xefe4cc, 0xf4ecd8, 0xe8d8b8, 0xf2eee4, 0xe0d0b0]),
    'jungle': S(trim=0xffffff, frame=0xffffff, shutter=None, sign=0xe86a5a, awning=0xe86a5a, arcades=False, iron=False,
                tints=[0x7fc8a0, 0xf2c14e, 0xe86a5a, 0x5aa9e6, 0xf5f0e1]),
    'outback': S(trim=0x9fb7a8, frame=0xffffff, shutter=0x4a7a6a, sign=0x8e3a2a, awning=0x8e3a2a, arcades=False, iron=False,
                 tints=[0xe8d8c0, 0xf0e6d2, 0xd8c8a8, 0xc9e0d8]),
    'cape': S(trim=0xffffff, frame=0xffffff, shutter=None, sign=0x2a6a9a, awning=0x2a6a9a, arcades=False, iron=True,
              tints=[0xf2ece0, 0xa8c8e0, 0xf2d0a0, 0xd8e8d0, 0xf6f2ea]),
    'steppe': S(trim=0xf4ece0, frame=0xf0f0ea, shutter=None, sign=0xc4272f, awning=0xc4272f, arcades=False, iron=False,
                tints=[0xe8d0b0, 0xd8c8a8, 0xb8c8d0, 0xe0b8a0, 0xf0ece0]),
    'riyadh': S(trim=0xe8dcc0, frame=0x5a5040, shutter=None, sign=0x006c35, awning=0x006c35, arcades=True, iron=False,
                tints=[0xd8c4a0, 0xe4d4b4, 0xc8b08a, 0xeee2c8]),
    'simien': S(trim=0xb0a088, frame=0x5a7a9a, shutter=0x3a6a9a, sign=0x078930, awning=0x078930, arcades=False, iron=False,
                tints=[0xd0c0a0, 0xe0d8c8, 0xb8c8d8, 0xe8dcc4]),
    'fiesta': S(trim=0xffffff, frame=0x6a3a1a, shutter=None, sign=0xe85d75, awning=0xe85d75, arcades=True, iron=True,
                tints=[0xf2a541, 0x5bc0be, 0xe85d75, 0x9b5de5, 0xf6d55c, 0x77c66e, 0xf4efe6]),
    'rio': S(trim=0xffffff, frame=0xc8c8c8, shutter=None, sign=0x009c3b, awning=0x009c3b, arcades=False, iron=True,
             tints=[0xf2ede4, 0xf7d6a8, 0xa8d8e8, 0xf0b8a8, 0xffffff]),
    'great-wall': S(trim=0x8a2a20, frame=0x8a2a20, shutter=None, sign=0xde2910, awning=0xde2910, arcades=False, iron=False,
                    tints=[0x9a9690, 0xb0aaa0, 0xc8c0b0]),
    'riviera': S(trim=0xf8f2e4, frame=0xf4f2ec, shutter=None, sign=0x1a2a4a, awning=0xa8282a, arcades=False, iron=True,
                 tints=[0xeee3cf, 0xe6d8bf, 0xf2e9d8, 0xe0d4bc]),
    'dubai': S(trim=0xc8ccd0, frame=0x8a9aa8, shutter=None, sign=0xc8a050, awning=0xc8a050, arcades=True, iron=False,
               tints=[0xe8e4dc, 0xdce8f0, 0xf0ece4, 0xe8dcc8]),
    'grand-canyon': S(trim=0xe0d0b0, frame=0xf0ece0, shutter=None, sign=0xb22234, awning=0xb22234, arcades=False, iron=False,
                      tints=[0xa0583c, 0xc8a070, 0x8c6e50, 0xe0d0b0, 0xd8d0c0]),
    'colosseum': S(trim=0xf0d8b0, frame=0x6a4a2a, shutter=0x3a5a3a, sign=0xc87048, awning=0xc87048, arcades=True, iron=True,
                   tints=[0xe0a060, 0xd88850, 0xe8c090, 0xc87048, 0xf0d8b0]),
    'santorini': S(trim=0xffffff, frame=0x1f5fd9, shutter=0x1f5fd9, sign=0x1f5fd9, awning=0x1f5fd9, arcades=False, iron=False,
                   tints=[0xffffff, 0xfafaf6, 0xf4f0e8]),
    'costa-brava': S(trim=0xe8c8a0, frame=0x5a3a2a, shutter=0x3a7a4a, sign=0xaa151b, awning=0xaa151b, arcades=False, iron=True,
                     tints=[0xf8f4ec, 0xf0e4d0, 0xe8c8a0, 0xfaf6ee]),
    'pharaohs': S(trim=0xb89868, frame=0x5a4a3a, shutter=0x8a6a4a, sign=0xce1126, awning=0xce1126, arcades=False, iron=False,
                  tints=[0xc8a878, 0xb89868, 0xd8c098, 0xb06a48]),
}

# Plots cleared for landmarks modelled separately (metres around the landmark point).
LANDMARK_CLEAR = {
    'eiffel-tower': 70, 'colosseum': 110, 'big-ben': 14, 'tokyo-tower': 55, 'siegestor': 20, 'kingdom-centre': 50,
    'al-faisaliah': 40, 'burj-khalifa': 70, 'koutoubia': 12, 'fasil-ghebbi': 45, 'great-pyramid': 140, 'sphinx': 40,
    'maqam-echahid': 45, 'first-pass': 25, 'london-eye': 30, 'olympic-tower': 20,
}

# Dome colour on churches, mosques and temples (None: no domes); minarets on mosques where True.
DOMES = {
    'algiers': (0xf6f4ee, True), 'marrakech': (0x2f8a5a, True), 'santorini': (0x1f5fd9, False), 'colosseum': (0x9aa0a0, False),
    'fiesta': (0xf0c860, False), 'riyadh': (0xe8dcc0, True), 'dubai': (0xe8dcc0, True), 'pharaohs': (0xe8dcc8, True),
    'riviera': (0x8a96a2, False), 'london': (0x8a8e94, False), 'simien': (0xd8c8a0, False), 'costa-brava': (0xc87050, False),
    'rio': (0xe0e0d8, False), 'cape': (0xe8e4dc, False), 'steppe': (0xe0c060, False),
}
