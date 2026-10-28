"""The 22 drivers as MakeHuman people (see human.py): body, ethnicity, skin tone, hair, eyes and the outfit for
their paddock scene. Clothes are CC0 / CC-BY MakeHuman community assets, recoloured per driver (CREDITS.md)."""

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
    # Algiers: chaabi on the mandole at a cafe terrace.
    'samy': P(1.0, NA, 'young_caucasian_male', 0xc89068, 'short02', 0x1a1210,
              [('namuhekam_male_polo_shirt', 0xf2f2f2), ('mindfront_male_trousers_1', 0x1f2a4a), M_SHOES], muscle=0.6),
    # Tokyo: kendo practice in a dojo.
    'teko': P(1.0, {'asian': 1.0}, 'young_asian_male', 0xe8c4a0, 'short04', 0x141414,
              [('mindfront_kimono', 0x1f2a5a, 0.9), ('toigo_harem_pants', 0x1f2a5a)], age=0.48, muscle=0.6),
    # Rockies: splitting logs.
    'rook': P(1.0, {'caucasian': 1.0}, 'young_caucasian_male', 0xeec2a2, 'short03', 0x7a4a24,
              [('toigo_fisherman_sweater', 0xa82a2a), ('punkduck_male_classic_jeans', 0x2a3a5a), 'culturalibre_male_boots'],
              eyes='bluegreen', muscle=0.75, weight=0.6, height=0.7, age=0.58),
    # London: pulling a pint at the pub.
    'mila': P(0.0, {'caucasian': 1.0}, 'young_caucasian_female', 0xf2d0b8, 'toigo_blunt_bob', 0xc8902a,
              [('joepal_crude_t-shirt_female', 0xf6f6f2), ('punkduck_female_tight_jeans', 0x1a1a1a), F_SHOES], eyes='blue'),
    # Marrakech: pouring mint tea.
    'amine': P(1.0, NA, 'young_caucasian_male', 0xc08a62, 'afro01', 0x1a1210,
               [('wdg_mycenaean_tunic', 0xe8dcc0), ('mindfront_male_trousers_2', 0x3a2a1e), M_SHOES], age=0.55),
    # Germany: barbell training.
    'ox': P(1.0, {'caucasian': 1.0}, 'young_caucasian_male', 0xf0c8a8, 'short01', 0xc8a060,
            [('elvs_male_athletic_tank1', 0x5a5e66), ('cortu_jeans_shorts', 0x1a1a1a), 'shoes05'],
            eyes='blue', muscle=0.95, weight=0.65, height=0.75),
    # Costa Rica: napping in a hammock.
    'gena': P(0.0, LAT, 'young_caucasian_female', 0xb07850, 'long01', 0x2a1810,
              [('toigo_keyhole_tank_top', 0x2fa84f), ('cortu_jeans_shorts', 0xc8b088)], age=0.5),
    # Australia: barbecue.
    'puck': P(1.0, {'caucasian': 1.0}, 'young_caucasian_male', 0xf0c0a0, 'short03', 0xd8a040,
              [('elvs_crude_t-shirt_male', 0xff9a1f), ('cortu_jeans_shorts', 0x2b6bff), 'shoes05'], eyes='lightblue', weight=0.6),
    # Cape Town: boxing on the heavy bag.
    'dread': P(1.0, {'african': 1.0}, 'young_african_male', 0x5a3a28, 'short01', 0x141010,
               [('elvs_male_muscle_shirt1', 0x1a1a1a), ('cortu_jeans_shorts', 0xc81a1a), 'shoes03'],
               muscle=0.9, height=0.65),
    # Mongolia: archery in a deel.
    'vera': P(0.0, {'asian': 1.0}, 'young_asian_female', 0xe0b890, 'elvs_double_mh_braid', 0x141414,
              [('mindfront_kimono', 0x2a5ab8, 0.9), ('mindfront_female_trousers_1', 0x2a2a30), 'culturalibre_heroine_boots_1']),
    # Riyadh: Arabic coffee from the dallah, in a thobe.
    'ramzi': P(1.0, NA, 'young_caucasian_male', 0xb88058, 'short02', 0x141010,
               [('wdg_mycenaean_tunic', 0xf6f6f2), ('mindfront_male_trousers_1', 0xf2f2f2), M_SHOES], age=0.6, weight=0.6),
    # Ethiopia: playing the krar.
    'echo': P(0.0, {'african': 1.0}, 'young_african_female', 0x6a4430, 'afro01', 0x141010,
              [('toigo_fisherman_sweater', 0xf2eee4), ('toigo_long_full_skirt', 0x2b8a3e), F_SHOES]),
    # Mexico: the pinata.
    'kayo': P(1.0, LAT, 'young_caucasian_male', 0xc08a62, 'short04', 0x141010,
              [('elvs_crude_t-shirt_male', 0x1a1a1a), ('mindfront_male_trousers_2', 0x2a3a5a), M_SHOES]),
    # Rio: keepy-uppy.
    'cruz': P(1.0, {'african': 0.55, 'caucasian': 0.45}, 'young_african_male', 0x8a5a3a, 'short01', 0x141010,
              [('elvs_crude_t-shirt_male', 0x1fbf6a), ('cortu_jeans_shorts', 0x1f3a8a), 'shoes05'], muscle=0.65, age=0.46),
    # China: tai chi by the Great Wall.
    'taro': P(1.0, {'asian': 1.0}, 'young_asian_male', 0xeccaa8, 'short02', 0x141414,
              [('toigo_fisherman_sweater', 0xb81a1a), ('toigo_harem_pants', 0x1a1a1a), 'toigo_mj_cloth_shoes'], age=0.62),
    # Riviera: painting at the easel.
    'skye': P(0.0, {'caucasian': 1.0}, 'young_caucasian_female2', 0xf2d0b8, 'o4saken_long01', 0x6a3a1a,
              [('toigo_fisherman_sweater', 0xe8eefc), ('mindfront_female_trousers_1', 0x1f2a4a), F_SHOES], eyes='bluegreen'),
    # Dubai: the falcon, in a kandura.
    'vali': P(1.0, NA, 'young_caucasian_male', 0xc08a62, 'short04', 0x141010,
              [('wdg_mycenaean_tunic', 0xf6f6f2), ('mindfront_male_trousers_1', 0xf2f2f2), M_SHOES], age=0.56),
    # USA: basketball.
    'zane': P(1.0, {'caucasian': 1.0}, 'young_caucasian_male', 0xe0ac86, 'short03', 0x3a2416,
              [('elvs_male_tankshirt1', 0x00a890), ('cortu_jeans_shorts', 0x1a1a1a), 'shoes05'],
              eyes='bluegreen', height=0.8, muscle=0.7, age=0.47),
    # Rome: espresso bar.
    'blitz': P(1.0, {'caucasian': 1.0}, 'young_caucasian_male', 0xe0b48a, 'short04', 0x2a1810,
               [('namuhekam_male_polo_shirt', 0xf6f6f2), ('mindfront_male_trousers_1', 0x2a2a2a), M_SHOES]),
    # Santorini: white and blue.
    'luna': P(0.0, {'caucasian': 1.0}, 'young_caucasian_female', 0xeec4a4, 'long01', 0x2a1810,
              [('toigo_basic_tucked_t-shirt', 0x3f7fff), ('mindfront_female_trousers_1', 0xf6f6f2), F_SHOES]),
    # Costa Brava: flamenco.
    'nyx': P(0.0, {'caucasian': 1.0}, 'young_caucasian_female', 0xe8bc94, 'rehmanpolanski_hair_bun_brown', 0x141010,
             [('toigo_camisole_dress_with_full_skirt', 0xb01f3a), ('toigo_ballet_flats', 0x1a1a1a)]),
    # Egypt: serving by the pyramids.
    'sol': P(1.0, {'caucasian': 0.6, 'african': 0.4}, 'young_caucasian_male', 0xa87048, 'short02', 0x141010,
             [('namuhekam_male_polo_shirt', 0x6ab0e0), ('mindfront_male_trousers_2', 0xc8b090), M_SHOES]),
}
