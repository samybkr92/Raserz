"""The drivers as MakeHuman people (see human.py): body, skin tone, hair, eyes and everyday paddock clothes —
no national dress, everyone is defined by what they do. Clothes are CC0 / CC-BY MakeHuman community assets, recoloured per driver (CREDITS.md)."""

M_SHOES, F_SHOES = 'shoes04', 'toigo_ballet_flats'


def P(gender, race, skin, tone, hair, hair_c, clothes, eyes='brown', age=0.52, muscle=0.5, weight=0.5, height=0.5,
      proportions=0.65, brows=None, **extra):
    female = gender < 0.5
    d = dict(gender=gender, age=age, muscle=muscle, weight=weight, height=height, proportions=proportions, race=race,
             skin=(skin, tone), eyes=eyes, hair=(hair, hair_c), clothes=clothes,
             eyebrows=brows or ('eyebrow010' if female else 'eyebrow001'),
             eyelashes='eyelashes02' if female else 'eyelashes01')
    d.update(extra)
    return d


NA = {'caucasian': 0.75, 'african': 0.2, 'asian': 0.05}     # North Africa / Middle East
LAT = {'caucasian': 0.55, 'african': 0.15, 'asian': 0.3}     # Latin America

HUMANS = {
    # The heroes, working on the car (one career, two drivers).
    'leo': P(1.0, LAT, 'young_caucasian_male', 0xd8a882, 'short04', 0x2a1810,
             [('male_worksuit01', 0x1f4fd8), 'toigo_ankle_boots_male'], age=0.46, muscle=0.6, height=0.6),
    'eva': P(0.0, NA, 'young_caucasian_female', 0xd8a882, 'ponytail01', 0x2a1810,
             [('toigo_basic_tucked_t-shirt', 0xf2f2f2), ('punkduck_female_tight_jeans', 0x2a2d36), 'culturalibre_heroine_boots_1'], age=0.46),
    # The boss, arms folded beside his M3.
    'samy': P(1.0, NA, 'young_caucasian_male', 0xc89068, 'short02', 0x1a1210,
              [('elvs_crude_t-shirt_male', 0x141416), ('punkduck_male_classic_jeans', 0x1a1c22), M_SHOES], muscle=0.6),
    # Sim-racing rig.
    'teko': P(1.0, {'asian': 1.0}, 'young_asian_male', 0xe8c4a0, 'short04', 0x141414,
              [('elvs_crude_t-shirt_male', 0xff3b6b), ('mindfront_male_trousers_2', 0x1a1a1a), 'shoes05'], age=0.46),
    # Pushing a stack of tyres.
    'rook': P(1.0, {'caucasian': 1.0}, 'young_caucasian_male', 0xeec2a2, 'short03', 0x7a4a24,
              [('male_worksuit01', 0xa82a2a), 'toigo_ankle_boots_male'], eyes='bluegreen', muscle=0.75, weight=0.6, height=0.7, age=0.58),
    # Dancing to the DJ set.
    'mila': P(0.0, {'caucasian': 1.0}, 'young_caucasian_female', 0xf2d0b8, 'toigo_blunt_bob', 0xc8902a,
              [('punkduck_high_neck_crop_top', 0xf6f6f2), ('punkduck_female_tight_jeans', 0x1a1a1a), F_SHOES], eyes='blue'),
    # Boxing a heavy bag.
    'ox': P(1.0, {'caucasian': 1.0}, 'young_caucasian_male', 0xf0c8a8, 'short01', 0xc8a060,
            [('elvs_male_athletic_tank1', 0x5a5e66), ('cortu_jeans_shorts', 0x1a1a1a), 'shoes05'], eyes='blue', muscle=0.95, weight=0.65, height=0.75),
    # Checking tyre pressures.
    'gena': P(0.0, LAT, 'young_caucasian_female', 0xb07850, 'braid01', 0x2a1810,
              [('toigo_keyhole_tank_top', 0x2fa84f), ('cortu_cargo_pants', 0x3a3a30), 'culturalibre_heroine_boots_2'], age=0.5),
    # Chatting with the crew from a stool.
    'amine': P(1.0, NA, 'young_caucasian_male', 0xc08a62, 'afro01', 0x1a1210,
               [('namuhekam_male_polo_shirt', 0xc8442b), ('punkduck_male_classic_jeans', 0x2a3a5a), M_SHOES], age=0.55),
    # Sledgehammer workout on a truck tyre.
    'dread': P(1.0, {'african': 1.0}, 'young_african_male', 0x5a3a28, 'short01', 0x141010,
               [('elvs_male_muscle_shirt1', 0x1a1a1a), ('cortu_jeans_shorts', 0x4a4a52), 'shoes03'], muscle=0.9, height=0.65),
    # Unpacking a crate of new parts.
    'vera': P(0.0, {'asian': 1.0}, 'young_asian_female', 0xe0b890, 'elvs_double_mh_braid', 0x141414,
              [('female_sportsuit01', 0x2a5ab8), 'culturalibre_heroine_boots_1']),
    # Briefing the mechanics.
    'ramzi': P(1.0, NA, 'young_caucasian_male', 0xb88058, 'short02', 0x141010,
               [('namuhekam_male_polo_shirt', 0xe8c07a), ('mindfront_male_trousers_1', 0x2a2a30), M_SHOES], age=0.6, weight=0.6),
    # Leaning on the pit wall, watching the track.
    'echo': P(0.0, {'african': 1.0}, 'young_african_female', 0x6a4430, 'afro01', 0x141010,
              [('toigo_turtleneck_halter_top', 0x2b8a3e), ('punkduck_female_tight_jeans', 0x2a2a30), F_SHOES]),
    # Picking tools off the workbench.
    'kayo': P(1.0, LAT, 'young_caucasian_male', 0xc08a62, 'short04', 0x141010,
              [('male_worksuit01', 0x2a1446), 'toigo_ankle_boots_male']),
    # Jump drills.
    'cruz': P(1.0, {'african': 0.55, 'caucasian': 0.45}, 'young_african_male', 0x8a5a3a, 'short01', 0x141010,
              [('elvs_male_tankshirt1', 0x1fbf6a), ('cortu_jeans_shorts', 0x1f3a8a), 'shoes05'], muscle=0.65, age=0.46),
    # Fencing practice.
    'taro': P(1.0, {'asian': 1.0}, 'young_asian_male', 0xeccaa8, 'short02', 0x141414,
              [('elvs_crude_t-shirt_male', 0xf2f2f2), ('mindfront_male_trousers_1', 0xf2f2f2), 'shoes04'], age=0.52),
    # Sketching car designs.
    'skye': P(0.0, {'caucasian': 1.0}, 'young_caucasian_female2', 0xf2d0b8, 'o4saken_long01', 0x6a3a1a,
              [('toigo_fisherman_sweater', 0xe8eefc), ('mindfront_female_trousers_1', 0x1f2a4a), F_SHOES], eyes='bluegreen'),
    # Giving an interview.
    'vali': P(1.0, NA, 'young_caucasian_male', 0xc08a62, 'short04', 0x141010,
              [('toigo_male_suit_3', 0x1a1c22), M_SHOES], age=0.56),
    # Shooting hoops.
    'zane': P(1.0, {'caucasian': 1.0}, 'young_caucasian_male', 0xe0ac86, 'short03', 0x3a2416,
              [('elvs_male_tankshirt1', 0x00a890), ('cortu_jeans_shorts', 0x1a1a1a), 'shoes05'], eyes='bluegreen', height=0.8, muscle=0.7, age=0.47),
    # Coffee break.
    'blitz': P(1.0, {'caucasian': 1.0}, 'young_caucasian_male', 0xe0b48a, 'short04', 0x2a1810,
               [('namuhekam_male_polo_shirt', 0xffd21f), ('mindfront_male_trousers_1', 0x2a2a2a), M_SHOES]),
    # Taking photos of the cars.
    'luna': P(0.0, {'caucasian': 1.0}, 'young_caucasian_female', 0xeec4a4, 'long01', 0x2a1810,
              [('toigo_basic_tucked_t-shirt', 0x3f7fff), ('punkduck_female_tight_jeans', 0xf6f6f2), F_SHOES]),
    # Holding a work lamp over an engine.
    'nyx': P(0.0, {'caucasian': 1.0}, 'young_caucasian_female', 0xe8bc94, 'rehmanpolanski_hair_bun_brown', 0x141010,
             [('female_sportsuit01', 0xb01f3a), 'culturalibre_heroine_boots_2']),
    # On the phone with a sponsor.
    'sol': P(1.0, {'caucasian': 0.6, 'african': 0.4}, 'young_caucasian_male', 0xa87048, 'short02', 0x141010,
             [('toigo_male_suit_tie_and_jacket', 0x1f3a8a), M_SHOES]),
}
