# Engine export

Real-city building sets rebuilt in Blender from OpenStreetMap footprints (`tools/blender/city.py`, facade kits from
`tools/blender/facades.py`). The web game draws its buildings with the facade shader (`src/gfx/facade.ts`) instead, so
these GLBs are not part of the web build; they are kept here for importing the cities into a native engine
(Unity / Unreal), together with `public/maps/<id>.json` (terrain, roads, areas) and `src/data/realTracks.ts` (circuits).

Map data © OpenStreetMap contributors (ODbL); facade surfaces Poly Haven CC0.
