# How a premium racing game is built: notes from Forza Motorsport 6, and what Raserz takes from it

## How this study was done

These notes come only from public sources: developer talks, interviews and press coverage, listed at the end. We did not open, decompile or copy any part of the game. There is no copy to analyse here, and Raserz has to stay its own game. Raserz uses the same general techniques (they are common to the genre) but none of Forza's code, data, art, tracks or names.

## What the game does, and where Raserz stands

| Area | What Forza Motorsport 6 is reported to do | Raserz |
|---|---|---|
| Physics rate | One contact point per tyre, updated about 60 times a second. The 2023 game moved to 8 points at 360 Hz. | Physics runs in 120 Hz substeps, separate from the frame rate, so a slow frame never changes how the car drives. |
| Wet tracks | Puddles sit where water really collects on each circuit, mapped from laser scans of the wet track. Aquaplaning comes from a physical model: speed, tyre and angle all matter. Rain does not change during a race. | **New:** puddles on every rainy track (Tokyo, Shanghai, London, New York, the Autobahn and Bejaia). Deep water cuts grip and steering and drags the car, and it can twitch the car sideways at speed. Most AI drivers read the water and steer round it. Puddles are dark mirror pools with soft, uneven edges and rain rings. On Ultra they show the live reflection of the street. Cars throw spray and you hear a hiss when they hit one. |
| Lighting and materials | A physically based lighting and material engine (built for Forza 5, carried into 6). Car paint has a clear coat over the base layer. | Physically based materials, clear-coat car paint, AgX tone mapping, ambient occlusion, soft fitted shadows, wet-road mirror and a live reflection probe on the player's car (Ultra). |
| Global illumination | Later Forza games place dynamic light probes automatically (GDC 2020). | Not yet. Next step: baked irradiance probes per track. |
| Driver AI | "Drivatars": rivals modelled on how real players drive, trained in the cloud. | Rivals follow a racing line with a personal lane, brake for corners, overtake, avoid hazards and now puddles, with a difficulty band. **New:** a shadow rival. Raserz learns where you sit on the road and how fast you take each part of every track you finish. In quick races, one rival, shown as Shadow, drives that line back at you. |
| Assists | Braking line, rewind, and switchable driving aids. | **New:** a driving-line assist. Chevrons on the racing line turn red where you must lift or brake. Choose Off, Braking zones (the default) or Full line in Settings. **New:** rewind. Hold Backspace, or View / Share on a controller, to roll the whole race back up to 10 seconds: cars, pods and timers. Each race allows 3 rewinds, and none online. |
| Presentation | Night racing, rain, career, mod cards, photo mode. | Night and storm tracks, story mode, cups and tournaments. **New:** photo mode, from the pause menu. |

## Decisions

- **Puddles only where it rains.** A damp sunset street such as Algiers stays a mirror and gets no standing water. This keeps the story boss race in Algiers at the balance the tests require.
- **The braking line uses Raserz's own corner speeds.** Each sample of the track has a corner speed based on its radius (about 30 m/s² of lateral grip). A chevron turns red when the deceleration needed to reach it, (v² − v_corner²) / 2d, goes past about 4 m/s². It is fully red at about 18 m/s².
- **The UI keeps the Raserz palette.** White means keep going, light red means lift, deep red means brake. There is no yellow.

## Sources

- [Lighting and Materials in Forza (GDC Vault)](https://gdcvault.com/play/1020556/Lighting-and-Materials-in-Forza)
- [Forza Motorsport 6 Visual Analysis (GamingBolt)](https://gamingbolt.com/forza-motorsport-6-visual-analysis-weather-comparison-with-driveclub-graphical-details-and-more)
- [Forza Motorsport 6's Rain Racing Is Like the Real Thing (GameRevolution)](https://www.gamerevolution.com/?p=11872)
- [Forza Motorsport 6 review (Wccftech)](https://wccftech.com/review/forza-motorsport-6-review)
- [Forza 6 interview with Dan Greenawalt (evo)](https://www.evo.co.uk/interviews/16150/forza-motorsport-6-exclusive-interview-with-dan-greenawalt)
- [Forza Motorsport to feature a brand new tire model (GTPlanet)](https://www.gtplanet.net/forza-motorsport-new-tire-model-20210528/)
- [Forza Motorsport is a huge generational leap (TechRadar)](https://www.techradar.com/news/forza-motorsport-is-a-huge-generational-leap-from-previous-games-heres-why)
- [Expect a huge generational leap (Gamereactor)](https://www.gamereactor.eu/expect-a-huge-generational-leap-for-next-forza-motorsport/)
- [Forza Motorsport: adaptive placement of probes for global illumination](https://www.bsimracing.com/?p=82318)
- [Turn 10 talks Drivatars in Forza 5 (Game Informer)](https://www.gameinformer.com/games/forza_motorsport_5/b/xboxone/archive/2013/06/12/turn-10-talks-drivatars-cars-and-cloud-power-in-forza-5.aspx)
