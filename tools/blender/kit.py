"""Shared facade-kit constants for tools/blender/facades.py (atlas render) and city.py (building meshes)."""
BAY = 3.4       # one window bay, metres
STOREY = 3.2    # upper storey height
GROUND = 4.4    # ground floor (shops, arcades)
TILE_PX = 256
ATLAS_COLS, ATLAS_ROWS = 8, 3

# (col, row) -> (module kind, lit window/shop)
FACADE_TILES = {
    (0, 0): ('window', False), (1, 0): ('window_balcony', False), (2, 0): ('window_closed', False), (3, 0): ('window_small', False),
    (4, 0): ('window_top', False), (5, 0): ('blank', False), (6, 0): ('window', True), (7, 0): ('window_balcony', True),
    (0, 1): ('window_small', True), (1, 1): ('window_top', True), (2, 1): ('arcade', False), (3, 1): ('arcade', True),
    (4, 1): ('shop', False), (5, 1): ('shop', True), (6, 1): ('shop_awning', False), (7, 1): ('shop_awning', True),
    (0, 2): ('door', False), (1, 2): ('window', True), (2, 2): ('window_balcony', True), (3, 2): ('window_closed', False),
    (4, 2): ('shop_awning', True), (5, 2): ('window_top', True), (6, 2): ('window_small', False), (7, 2): ('window', False),
}

# Facade colours per city (walls are tinted per building in game).
STYLES = {
    'algiers': dict(wall=0xf6f3ec, trim=0xffffff, frame=0xf8f8f4, shutter=0x2f6bd9, sign=0x1f8a4c, awning=0x2f6bd9, arcades=True),
}
