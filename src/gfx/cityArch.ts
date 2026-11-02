// Real-world city streetscape & skyline generator: raised granite boulevard sidewalks,
// city-specific overhead viaducts/skybridges/historic gates spanning the circuit,
// and detailed architectural street-front facades + iconic city landmarks.
import * as THREE from 'three';
import type { Track } from '../game/track';
import { SAMPLES } from '../game/track';
import { textTexture } from './textures';

export interface CityArchSpec {
  cityTitle: string;
  districtTag: string;
  overpassStyle: 'viaduct' | 'stone-arch' | 'imperial-gate' | 'suspension' | 'truss-gantry';
  roofStyle: 'mansard' | 'stepped-spire' | 'terracotta' | 'dome-terrace' | 'pagoda' | 'modern-glass' | 'chalet';
  wallPalette: number[];
  trimColor: number;
  glassColor: number;
  glowColor: number;
  sidewalkColor: number;
  tallDensity: number;
  minStories: number;
  maxStories: number;
}

export const ARCH_SPECS: Record<string, CityArchSpec> = {
  algiers: {
    cityTitle: 'ALGIERS',
    districtTag: 'CASBAH · ZIGHOUD YOUCEF SEAFRONT',
    overpassStyle: 'stone-arch',
    roofStyle: 'dome-terrace',
    wallPalette: [0xf8fafc, 0xf1f5f9, 0xe2e8f0, 0xebf2f7],
    trimColor: 0x0284c7,
    glassColor: 0x1e3a5f,
    glowColor: 0x38bdf8,
    sidewalkColor: 0xcbd5e1,
    tallDensity: 0.35,
    minStories: 4,
    maxStories: 11,
  },
  tokyo: {
    cityTitle: 'TOKYO',
    districtTag: 'SHIBUYA · ROPPONGI EXPRESSWAY',
    overpassStyle: 'viaduct',
    roofStyle: 'modern-glass',
    wallPalette: [0x1e293b, 0x334155, 0x0f172a, 0x475569],
    trimColor: 0xf43f5e,
    glassColor: 0x0ea5e9,
    glowColor: 0x06b6d4,
    sidewalkColor: 0x64748b,
    tallDensity: 0.85,
    minStories: 7,
    maxStories: 26,
  },
  london: {
    cityTitle: 'LONDON',
    districtTag: 'WESTMINSTER · THAMES EMBANKMENT',
    overpassStyle: 'suspension',
    roofStyle: 'mansard',
    wallPalette: [0x9a4a38, 0xb8624a, 0xd6cfc2, 0xc4baa8],
    trimColor: 0x334155,
    glassColor: 0x1e293b,
    glowColor: 0x38bdf8,
    sidewalkColor: 0x94a3b8,
    tallDensity: 0.55,
    minStories: 5,
    maxStories: 18,
  },
  monaco: {
    cityTitle: 'MONTE CARLO',
    districtTag: 'CASINO SQUARE · PORT HERCULE',
    overpassStyle: 'viaduct',
    roofStyle: 'terracotta',
    wallPalette: [0xf5ebe0, 0xede0d4, 0xe6ccb2, 0xf8f4ef],
    trimColor: 0xe11d48,
    glassColor: 0x0284c7,
    glowColor: 0x38bdf8,
    sidewalkColor: 0xd6d3d1,
    tallDensity: 0.65,
    minStories: 6,
    maxStories: 18,
  },
  'new-york': {
    cityTitle: 'NEW YORK',
    districtTag: 'MIDTOWN MANHATTAN · 5TH AVE',
    overpassStyle: 'viaduct',
    roofStyle: 'stepped-spire',
    wallPalette: [0x94a3b8, 0x64748b, 0x78716c, 0xa8a29e],
    trimColor: 0x38bdf8,
    glassColor: 0x0f172a,
    glowColor: 0x06b6d4,
    sidewalkColor: 0x71717a,
    tallDensity: 0.92,
    minStories: 10,
    maxStories: 34,
  },
  riviera: {
    cityTitle: 'PARIS',
    districtTag: 'CHAMPS-ELYSEES · PONT DE LA SEINE',
    overpassStyle: 'stone-arch',
    roofStyle: 'mansard',
    wallPalette: [0xe7e0d2, 0xdcd3c2, 0xf0eae1, 0xd4c9b8],
    trimColor: 0x334155,
    glassColor: 0x1e293b,
    glowColor: 0x38bdf8,
    sidewalkColor: 0xbdb5a7,
    tallDensity: 0.4,
    minStories: 5,
    maxStories: 9,
  },
  dubai: {
    cityTitle: 'DUBAI',
    districtTag: 'DOWNTOWN BOULEVARD · MARINA',
    overpassStyle: 'viaduct',
    roofStyle: 'stepped-spire',
    wallPalette: [0xe2e8f0, 0xcbd5e1, 0x94a3b8, 0xf1f5f9],
    trimColor: 0x06b6d4,
    glassColor: 0x0284c7,
    glowColor: 0x38bdf8,
    sidewalkColor: 0xd6d3d1,
    tallDensity: 0.9,
    minStories: 9,
    maxStories: 36,
  },
  colosseum: {
    cityTitle: 'ROMA',
    districtTag: 'VIA DEI FORI IMPERIALI · COLOSSEO',
    overpassStyle: 'stone-arch',
    roofStyle: 'terracotta',
    wallPalette: [0xd99b66, 0xc87d4b, 0xe3b788, 0xd4a373],
    trimColor: 0x9a3412,
    glassColor: 0x292524,
    glowColor: 0xf43f5e,
    sidewalkColor: 0xa8a29e,
    tallDensity: 0.25,
    minStories: 4,
    maxStories: 7,
  },
  marrakech: {
    cityTitle: 'MARRAKECH',
    districtTag: 'MEDINA RAMPARTS · KOUTOUBIA',
    overpassStyle: 'imperial-gate',
    roofStyle: 'dome-terrace',
    wallPalette: [0xd97757, 0xc86446, 0xe08a6c, 0xbf5b3d],
    trimColor: 0x0d9488,
    glassColor: 0x134e4a,
    glowColor: 0x10b981,
    sidewalkColor: 0xc2957a,
    tallDensity: 0.15,
    minStories: 2,
    maxStories: 5,
  },
  singapore: {
    cityTitle: 'SINGAPORE',
    districtTag: 'MARINA BAY STREET CIRCUIT',
    overpassStyle: 'viaduct',
    roofStyle: 'modern-glass',
    wallPalette: [0xcbd5e1, 0x94a3b8, 0xe2e8f0, 0x475569],
    trimColor: 0x10b981,
    glassColor: 0x0369a1,
    glowColor: 0x06b6d4,
    sidewalkColor: 0x94a3b8,
    tallDensity: 0.88,
    minStories: 8,
    maxStories: 30,
  },
  seoul: {
    cityTitle: 'SEOUL',
    districtTag: 'GANGNAM · GWANGHWAMUN BLVD',
    overpassStyle: 'viaduct',
    roofStyle: 'modern-glass',
    wallPalette: [0x334155, 0x475569, 0x94a3b8, 0x1e293b],
    trimColor: 0x06b6d4,
    glassColor: 0x0284c7,
    glowColor: 0xf43f5e,
    sidewalkColor: 0x64748b,
    tallDensity: 0.85,
    minStories: 8,
    maxStories: 28,
  },
  istanbul: {
    cityTitle: 'ISTANBUL',
    districtTag: 'SULTANAHMET · BOSPHORUS QUAY',
    overpassStyle: 'suspension',
    roofStyle: 'dome-terrace',
    wallPalette: [0xe7d8c5, 0xd8c3a5, 0xccb494, 0xf2e9dc],
    trimColor: 0xe11d48,
    glassColor: 0x1e3a5f,
    glowColor: 0x38bdf8,
    sidewalkColor: 0xb8afa3,
    tallDensity: 0.4,
    minStories: 4,
    maxStories: 10,
  },
  rio: {
    cityTitle: 'RIO DE JANEIRO',
    districtTag: 'COPACABANA · SAMBADROME',
    overpassStyle: 'viaduct',
    roofStyle: 'modern-glass',
    wallPalette: [0xf1f5f9, 0xe2e8f0, 0xbae6fd, 0xfecdd3],
    trimColor: 0x10b981,
    glassColor: 0x0369a1,
    glowColor: 0x06b6d4,
    sidewalkColor: 0xd6d3d1,
    tallDensity: 0.6,
    minStories: 5,
    maxStories: 16,
  },
  pharaohs: {
    cityTitle: 'GIZA · CAIRO',
    districtTag: 'PYRAMIDS PLATEAU · NILE CORNICHE',
    overpassStyle: 'imperial-gate',
    roofStyle: 'dome-terrace',
    wallPalette: [0xd4b483, 0xc2a170, 0xe0c599, 0xb5925f],
    trimColor: 0x0284c7,
    glassColor: 0x1e293b,
    glowColor: 0x38bdf8,
    sidewalkColor: 0xc2a882,
    tallDensity: 0.25,
    minStories: 3,
    maxStories: 7,
  },
  santorini: {
    cityTitle: 'SANTORINI',
    districtTag: 'OIA CALDERA CLIFFSIDE',
    overpassStyle: 'stone-arch',
    roofStyle: 'dome-terrace',
    wallPalette: [0xffffff, 0xf8fafc, 0xf1f5f9],
    trimColor: 0x0284c7,
    glassColor: 0x0369a1,
    glowColor: 0x38bdf8,
    sidewalkColor: 0xe2e8f0,
    tallDensity: 0.1,
    minStories: 2,
    maxStories: 4,
  },
  'costa-brava': {
    cityTitle: 'COSTA BRAVA',
    districtTag: 'LLORET DE MAR PROMENADE',
    overpassStyle: 'stone-arch',
    roofStyle: 'terracotta',
    wallPalette: [0xf8fafc, 0xf1e8dc, 0xe7d8c5],
    trimColor: 0xe11d48,
    glassColor: 0x0369a1,
    glowColor: 0x38bdf8,
    sidewalkColor: 0xd6cfc2,
    tallDensity: 0.35,
    minStories: 4,
    maxStories: 9,
  },
  autobahn: {
    cityTitle: 'MUNICH',
    districtTag: 'BAVARIAN AUTOBAHN · OLYMPIAPARK',
    overpassStyle: 'truss-gantry',
    roofStyle: 'mansard',
    wallPalette: [0xe2e8f0, 0xcbd5e1, 0xd6cfc2],
    trimColor: 0x0284c7,
    glassColor: 0x1e293b,
    glowColor: 0x38bdf8,
    sidewalkColor: 0x94a3b8,
    tallDensity: 0.45,
    minStories: 4,
    maxStories: 12,
  },
  rocky: {
    cityTitle: 'BANFF',
    districtTag: 'CANADIAN ROCKIES · BANFF AVE',
    overpassStyle: 'truss-gantry',
    roofStyle: 'chalet',
    wallPalette: [0x8c6239, 0xa67c52, 0xc4b5a6, 0x735135],
    trimColor: 0xef4444,
    glassColor: 0x1e293b,
    glowColor: 0x38bdf8,
    sidewalkColor: 0x94a3b8,
    tallDensity: 0.1,
    minStories: 2,
    maxStories: 4,
  },
  mumbai: {
    cityTitle: 'MUMBAI',
    districtTag: 'MARINE DRIVE · NARIMAN POINT',
    overpassStyle: 'viaduct',
    roofStyle: 'stepped-spire',
    wallPalette: [0xe2d9c8, 0xcbd5e1, 0xd6cfc2, 0x94a3b8],
    trimColor: 0x10b981,
    glassColor: 0x0f172a,
    glowColor: 0x38bdf8,
    sidewalkColor: 0x94a3b8,
    tallDensity: 0.72,
    minStories: 6,
    maxStories: 22,
  },
  'buenos-aires': {
    cityTitle: 'BUENOS AIRES',
    districtTag: 'AVENIDA 9 DE JULIO · OBELISCO',
    overpassStyle: 'stone-arch',
    roofStyle: 'mansard',
    wallPalette: [0xe5dfd5, 0xd6cfc2, 0xcbd5e1, 0xf1f5f9],
    trimColor: 0x38bdf8,
    glassColor: 0x1e293b,
    glowColor: 0x38bdf8,
    sidewalkColor: 0x94a3b8,
    tallDensity: 0.6,
    minStories: 6,
    maxStories: 16,
  },
  queenstown: {
    cityTitle: 'QUEENSTOWN',
    districtTag: 'LAKE WAKATIPU · REMARKABLES',
    overpassStyle: 'truss-gantry',
    roofStyle: 'chalet',
    wallPalette: [0x94a3b8, 0xcbd5e1, 0x78716c],
    trimColor: 0x06b6d4,
    glassColor: 0x0f172a,
    glowColor: 0x38bdf8,
    sidewalkColor: 0x94a3b8,
    tallDensity: 0.15,
    minStories: 2,
    maxStories: 5,
  },
  bergen: {
    cityTitle: 'BERGEN',
    districtTag: 'BRYGGEN WHARF · VAGEN FJORD',
    overpassStyle: 'stone-arch',
    roofStyle: 'chalet',
    wallPalette: [0xb91c1c, 0xd97757, 0xf1f5f9, 0x991b1b],
    trimColor: 0x0284c7,
    glassColor: 0x1e293b,
    glowColor: 0x38bdf8,
    sidewalkColor: 0x64748b,
    tallDensity: 0.2,
    minStories: 3,
    maxStories: 6,
  },
  bejaia: {
    cityTitle: 'BEJAIA',
    districtTag: 'CAP CARBON · GOURAYA CORNICHE',
    overpassStyle: 'stone-arch',
    roofStyle: 'terracotta',
    wallPalette: [0xf8fafc, 0xf1f5f9, 0xe2e8f0],
    trimColor: 0x10b981,
    glassColor: 0x0369a1,
    glowColor: 0x38bdf8,
    sidewalkColor: 0xcbd5e1,
    tallDensity: 0.3,
    minStories: 3,
    maxStories: 8,
  },
  cape: {
    cityTitle: 'CAPE TOWN',
    districtTag: 'VICTORIA BASIN · TABLE BAY',
    overpassStyle: 'viaduct',
    roofStyle: 'modern-glass',
    wallPalette: [0xf1f5f9, 0xe2e8f0, 0xbae6fd, 0xd6cfc2],
    trimColor: 0x10b981,
    glassColor: 0x0369a1,
    glowColor: 0x38bdf8,
    sidewalkColor: 0xcbd5e1,
    tallDensity: 0.45,
    minStories: 4,
    maxStories: 14,
  },
  riyadh: {
    cityTitle: 'RIYADH',
    districtTag: 'KING FAHAD ROAD · OLAYA TOWERS',
    overpassStyle: 'viaduct',
    roofStyle: 'stepped-spire',
    wallPalette: [0xd6c7b2, 0xe5dac9, 0xcbd5e1, 0x94a3b8],
    trimColor: 0x10b981,
    glassColor: 0x0284c7,
    glowColor: 0x10b981,
    sidewalkColor: 0xc4b5a6,
    tallDensity: 0.78,
    minStories: 6,
    maxStories: 28,
  },
  fiesta: {
    cityTitle: 'OAXACA',
    districtTag: 'SANTO DOMINGO · ALCALA COLONIAL',
    overpassStyle: 'stone-arch',
    roofStyle: 'terracotta',
    wallPalette: [0xe11d48, 0x06b6d4, 0x8b5cf6, 0x10b981, 0xf1f5f9],
    trimColor: 0xf43f5e,
    glassColor: 0x1e293b,
    glowColor: 0x06b6d4,
    sidewalkColor: 0xb8afa3,
    tallDensity: 0.15,
    minStories: 2,
    maxStories: 4,
  },
  'great-wall': {
    cityTitle: 'BADALING',
    districtTag: 'MING FORTRESS · JUYONGGUAN PASS',
    overpassStyle: 'imperial-gate',
    roofStyle: 'pagoda',
    wallPalette: [0x94a3b8, 0x78716c, 0xa8a29e],
    trimColor: 0xdc2626,
    glassColor: 0x1e293b,
    glowColor: 0xf43f5e,
    sidewalkColor: 0x78716c,
    tallDensity: 0.15,
    minStories: 2,
    maxStories: 5,
  },
  steppe: {
    cityTitle: 'ULAANBAATAR',
    districtTag: 'SUKHBAATAR SQUARE · STEPPE',
    overpassStyle: 'imperial-gate',
    roofStyle: 'pagoda',
    wallPalette: [0xe2e8f0, 0xcbd5e1, 0xbae6fd],
    trimColor: 0x0284c7,
    glassColor: 0x1e293b,
    glowColor: 0x38bdf8,
    sidewalkColor: 0x94a3b8,
    tallDensity: 0.4,
    minStories: 4,
    maxStories: 12,
  },
  simien: {
    cityTitle: 'GONDAR',
    districtTag: 'FASIL GHEBBI IMPERIAL CITADEL',
    overpassStyle: 'stone-arch',
    roofStyle: 'dome-terrace',
    wallPalette: [0xb8a99a, 0xc4b5a6, 0x9c8c7c],
    trimColor: 0x10b981,
    glassColor: 0x1e293b,
    glowColor: 0x10b981,
    sidewalkColor: 0x9c8c7c,
    tallDensity: 0.15,
    minStories: 2,
    maxStories: 4,
  },
  jungle: {
    cityTitle: 'MANAUS',
    districtTag: 'TEATRO AMAZONAS · RIO NEGRO HARBOUR',
    overpassStyle: 'truss-gantry',
    roofStyle: 'terracotta',
    wallPalette: [0xe2d4c2, 0xd4c2aa, 0xf1e8db, 0xc4b098],
    trimColor: 0x10b981,
    glassColor: 0x1e293b,
    glowColor: 0x10b981,
    sidewalkColor: 0xb8a99a,
    tallDensity: 0.3,
    minStories: 3,
    maxStories: 8,
  },
  outback: {
    cityTitle: 'ALICE SPRINGS',
    districtTag: 'TODD MALL · ANZAC HILL CIRCUIT',
    overpassStyle: 'truss-gantry',
    roofStyle: 'dome-terrace',
    wallPalette: [0xd6c4b0, 0xc4ae96, 0xe5d6c5],
    trimColor: 0xe11d48,
    glassColor: 0x1e293b,
    glowColor: 0x38bdf8,
    sidewalkColor: 0xb8a38c,
    tallDensity: 0.2,
    minStories: 2,
    maxStories: 6,
  },
};

export function specForCity(trackId: string): CityArchSpec {
  return ARCH_SPECS[trackId] ?? ARCH_SPECS.algiers;
}

/**
 * Builds raised granite sidewalks outside the barriers, track-spanning city overpasses/gates,
 * and rich architectural landmarks along the circuit using ultra-fast batched meshes.
 */
export function buildCityArchitecture(
  track: Track,
  groundAt: (x: number, z: number) => number,
  night: boolean,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'city-architecture';
  const spec = specForCity(track.def.id);

  // 1. Raised Urban Granite Sidewalks & Curbstones along both sides of the circuit
  group.add(buildBoulevardSidewalks(track, spec));

  // 2. Track-Spanning City Overpasses / Viaducts / Historic Gates (3 per lap at key sectors)
  group.add(buildCityOverpasses(track, spec, night));

  // 3. Trackside Hero Skyline Towers & Architectural Landmarks (batched into 2 draw calls)
  group.add(buildHeroSkylineTowers(track, spec, groundAt, night));

  return group;
}

/** Sweeps a raised granite sidewalk promenade + bevelled curb right outside the track barriers. */
function buildBoulevardSidewalks(track: Track, spec: CityArchSpec): THREE.Group {
  const g = new THREE.Group();
  const profile: [number, number][] = [
    [0.25, 0.01],
    [0.42, 0.22],
    [7.5, 0.24],
    [8.2, 0.01],
  ];
  const P = profile.length;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const baseC = new THREE.Color(spec.sidewalkColor);
  const curbA = new THREE.Color(0xf8fafc);
  const curbB = new THREE.Color(spec.trimColor);

  const step = 2; // Every 2nd sample for low vertex count and crisp silhouette
  const count = Math.floor(SAMPLES / step);

  for (const side of [-1, 1]) {
    const startVert = pos.length / 3;
    for (let j = 0; j <= count; j++) {
      const i = (j * step) % SAMPLES;
      const p = track.points[i];
      const r = track.rights[i];
      const wall = track.wallAt(i);
      const stripe = Math.floor(track.dist[i] / 6) % 2 === 0;
      for (let k = 0; k < P; k++) {
        const [dx, dy] = profile[k];
        const lat = side * (wall + dx);
        pos.push(p.x + r.x * lat, p.y + dy, p.z + r.z * lat);
        const c = k <= 1 ? (stripe ? curbA : curbB) : baseC;
        const shade = k === 1 ? 1.05 : k === 2 ? 0.92 : 0.78;
        col.push(c.r * shade, c.g * shade, c.b * shade);
      }
      if (j < count) {
        const row0 = startVert + j * P;
        const row1 = row0 + P;
        for (let k = 0; k < P - 1; k++) {
          const a = row0 + k, b = row1 + k;
          if (side > 0) idx.push(a, a + 1, b, a + 1, b + 1, b);
          else idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.08,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  g.add(mesh);
  return g;
}

/** Places 3 monumental city-specific overpasses, viaducts, or historic arches spanning the track. */
function buildCityOverpasses(track: Track, spec: CityArchSpec, night: boolean): THREE.Group {
  const g = new THREE.Group();
  const L = track.length;
  const fractions = [0.24, 0.56, 0.82];

  const concreteMat = new THREE.MeshStandardMaterial({
    color: spec.wallPalette[0],
    roughness: 0.65,
    metalness: 0.15,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: spec.trimColor,
    roughness: 0.35,
    metalness: 0.55,
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(spec.glowColor).multiplyScalar(night ? 2.4 : 1.4),
    toneMapped: false,
  });

  fractions.forEach((f, idx) => {
    const s = f * L;
    // Skip if too close to a jump ramp
    if (track.jumpsS.some((js) => Math.abs(track.deltaS(js, s)) < 50)) return;

    const i = track.indexAt(s);
    const p = track.points[i];
    const t = track.tangents[i];
    const spanHalf = track.wallAt(i) + 2.8;
    const totalSpan = spanHalf * 2 + 2.4;

    const holder = new THREE.Group();
    holder.position.copy(p);
    holder.rotation.y = Math.atan2(t.x, t.z);

    const sectorName = track.sectors[track.sectorAt[i]]?.name ?? spec.districtTag;
    const bannerTex = textTexture(
      `${spec.cityTitle} // ${sectorName.slice(0, 26).toUpperCase()}`,
      '#07090e',
      '#f8fafc',
      1024,
      128,
      spec.districtTag,
    );
    const signMat = new THREE.MeshStandardMaterial({
      map: bannerTex,
      emissive: 0xffffff,
      emissiveMap: bannerTex,
      emissiveIntensity: night ? 0.85 : 0.45,
      roughness: 0.25,
    });

    if (spec.overpassStyle === 'imperial-gate') {
      // Monumental Horseshoe / Pagoda / Pylon Gate
      for (const side of [-1, 1]) {
        const tower = new THREE.Mesh(new THREE.BoxGeometry(3.6, 12.5, 4.2), concreteMat);
        tower.position.set(side * (spanHalf + 1.2), 6.25, 0);
        tower.castShadow = true;
        holder.add(tower);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.4, 5.0), trimMat);
        cap.position.set(side * (spanHalf + 1.2), 12.8, 0);
        holder.add(cap);
      }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(totalSpan + 3.2, 2.8, 3.8), concreteMat);
      lintel.position.set(0, 10.6, 0);
      lintel.castShadow = true;
      holder.add(lintel);

      const crest = new THREE.Mesh(new THREE.BoxGeometry(totalSpan + 4.4, 0.9, 4.4), trimMat);
      crest.position.set(0, 12.4, 0);
      holder.add(crest);
    } else if (spec.overpassStyle === 'stone-arch' || spec.overpassStyle === 'suspension') {
      // Classic Stone / Suspension Bridge Overpass with twin piers & balustrade
      for (const side of [-1, 1]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(2.8, 10.5, 3.6), concreteMat);
        pier.position.set(side * (spanHalf + 0.8), 5.25, 0);
        pier.castShadow = true;
        holder.add(pier);

        if (spec.overpassStyle === 'suspension') {
          const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.4, 22, 1.4), trimMat);
          pylon.position.set(side * (spanHalf + 0.8), 11, 0);
          holder.add(pylon);
        }
      }
      const deck = new THREE.Mesh(new THREE.BoxGeometry(totalSpan + 2, 1.8, 3.4), concreteMat);
      deck.position.set(0, 9.4, 0);
      deck.castShadow = true;
      holder.add(deck);

      const fascia = new THREE.Mesh(new THREE.PlaneGeometry(totalSpan * 0.75, 1.3), signMat);
      fascia.position.set(0, 9.4, -1.75);
      fascia.rotation.y = Math.PI;
      holder.add(fascia);
      const fasciaBack = fascia.clone();
      fasciaBack.position.z = 1.75;
      fasciaBack.rotation.y = 0;
      holder.add(fasciaBack);
    } else {
      // Modern Double-Deck Highway Viaduct / Neon Skybridge
      for (const side of [-1, 1]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.8, 10.2, 10), concreteMat);
        col.position.set(side * (spanHalf + 0.6), 5.1, 0);
        col.castShadow = true;
        holder.add(col);
      }
      const mats = [concreteMat, concreteMat, concreteMat, concreteMat, signMat, signMat];
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(totalSpan + 2, 2.1, 2.8), mats);
      bridge.position.set(0, 9.5, 0);
      bridge.castShadow = true;
      holder.add(bridge);
    }

    // Underside LED racing light bars so driving under the overpass feels fast & dramatic
    for (const zOff of [-0.9, 0.9]) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(totalSpan - 2, 0.14, 0.18), glowMat);
      led.position.set(0, 8.38, zOff);
      holder.add(led);
    }

    // Alternating left/right vertical neon tower beacons flanking the overpass
    if (idx === 0 || night) {
      for (const side of [-1, 1]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 8.2, 0.18), glowMat);
        strip.position.set(side * (spanHalf - 0.35), 4.2, -1.5);
        holder.add(strip);
      }
    }

    g.add(holder);
  });

  return g;
}

/**
 * Generates batched multi-tiered architectural towers, stepped skyscrapers, domes, and spires
 * along the circuit corridor so every city has a rich, authentic 3D skyline with minimal draw calls.
 */
function buildHeroSkylineTowers(
  track: Track,
  spec: CityArchSpec,
  groundAt: (x: number, z: number) => number,
  night: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];

  const glowPos: number[] = [];
  const glowCol: number[] = [];

  const pushBox = (
    cx: number,
    y0: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    yaw: number,
    c: THREE.Color,
    isGlow = false,
  ) => {
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const hw = w * 0.5, hd = d * 0.5;
    const pts = [
      [-hw, 0, -hd],
      [hw, 0, -hd],
      [hw, 0, hd],
      [-hw, 0, hd],
      [-hw, h, -hd],
      [hw, h, -hd],
      [hw, h, hd],
      [-hw, h, hd],
    ].map(([lx, ly, lz]) => [cx + lx * cos + lz * sin, y0 + ly, cz - lx * sin + lz * cos]);

    const faces: [number, number, number, number, number, number, number, number][] = [
      [0, 1, 5, 4, 0, 0, -1, 0.92],
      [1, 2, 6, 5, 1, 0, 0, 0.84],
      [2, 3, 7, 6, 0, 0, 1, 0.96],
      [3, 0, 4, 7, -1, 0, 0, 0.80],
      [4, 5, 6, 7, 0, 1, 0, 1.05],
    ];

    for (const [a, b, cc, dd, nx, ny, nz, shade] of faces) {
      const rnx = nx * cos + nz * sin;
      const rnz = -nx * sin + nz * cos;
      const triIndices = [a, b, cc, a, cc, dd];
      for (const ti of triIndices) {
        const p = pts[ti];
        if (isGlow) {
          glowPos.push(p[0], p[1], p[2]);
          glowCol.push(c.r, c.g, c.b);
        } else {
          pos.push(p[0], p[1], p[2]);
          nrm.push(rnx, ny, rnz);
          // Subtle vertical ambient occlusion gradient (darker near street level, brighter at crown)
          const ao = p[1] <= y0 + 0.5 ? 0.72 : 1.0;
          col.push(c.r * shade * ao, c.g * shade * ao, c.b * shade * ao);
        }
      }
    }
  };

  let seed = track.def.id.length * 4999 + 31;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const L = track.length;
  const stepS = 38;
  const glowColor = new THREE.Color(spec.glowColor);
  const trimColor = new THREE.Color(spec.trimColor);
  const glassColor = new THREE.Color(spec.glassColor);

  for (let s = 45; s < L - 45; s += stepS) {
    const idx = track.indexAt(s);
    const tang = track.tangents[idx];
    const baseYaw = Math.atan2(tang.x, tang.z);
    const wall = track.wallAt(idx);

    for (const side of [-1, 1]) {
      if (rand() < 0.22) continue;
      const isTall = rand() < spec.tallDensity;
      const stories = Math.round(spec.minStories + Math.pow(rand(), isTall ? 0.75 : 1.6) * (spec.maxStories - spec.minStories));
      const h = stories * 3.4;
      const w = 11 + rand() * 12;
      const d = 10 + rand() * 10;
      const offset = wall + 12 + d * 0.5 + (isTall ? rand() * 18 : rand() * 6);
      const pt = track.sample(s, side * offset);

      // Ensure clear of all other loop segments
      const check = track.query(pt.x, pt.z);
      if (Math.abs(check.lateral) < track.wallAt(check.index) + w * 0.55 + 4) continue;

      const y0 = groundAt(pt.x, pt.z) - 1.0;
      const wallHex = spec.wallPalette[Math.floor(rand() * spec.wallPalette.length)];
      const wallCol = new THREE.Color(isTall && stories > 12 ? spec.glassColor : wallHex);
      if (isTall && stories > 12) wallCol.lerp(new THREE.Color(0xcbd5e1), 0.35);

      // Base podium
      const podiumH = Math.min(h * 0.28, 10.5);
      pushBox(pt.x, y0, pt.z, w * 1.08, podiumH, d * 1.08, baseYaw, wallCol);

      // Main architectural shaft
      pushBox(pt.x, y0 + podiumH, pt.z, w, h - podiumH, d, baseYaw, wallCol);

      // Horizontal cornice / balcony bands every 3 stories
      for (let sy = podiumH; sy < h - 2; sy += 10.2) {
        pushBox(pt.x, y0 + sy, pt.z, w + 0.65, 0.55, d + 0.65, baseYaw, trimColor);
      }

      // Stepped upper crown + spire on skyscrapers or mansard/terracotta roof on mid-rises
      if (stories >= 10 || spec.roofStyle === 'stepped-spire' || spec.roofStyle === 'modern-glass') {
        const crownH = 5 + rand() * 9;
        pushBox(pt.x, y0 + h, pt.z, w * 0.72, crownH, d * 0.72, baseYaw, glassColor);
        // Illuminated crown LED collar
        pushBox(pt.x, y0 + h + crownH - 0.8, pt.z, w * 0.75, 0.75, d * 0.75, baseYaw, glowColor, true);
        if (stories >= 14) {
          const spireH = 10 + rand() * 18;
          pushBox(pt.x, y0 + h + crownH, pt.z, 0.7, spireH, 0.7, baseYaw, trimColor);
          pushBox(pt.x, y0 + h + crownH + spireH, pt.z, 1.1, 1.1, 1.1, baseYaw, glowColor, true);
        }
      } else {
        // Architectural cornice & penthouse
        pushBox(pt.x, y0 + h, pt.z, w + 0.9, 0.9, d + 0.9, baseYaw, trimColor);
        pushBox(pt.x, y0 + h + 0.9, pt.z, w * 0.55, 2.6, d * 0.55, baseYaw, wallCol);
      }

      // Illuminated storefront / window bands at night or dusk
      if (night || spec.tallDensity > 0.7) {
        const bandY = y0 + 3.2;
        pushBox(pt.x, bandY, pt.z, w * 1.1, 0.65, d * 1.1, baseYaw, glowColor, true);
      }
    }
  }

  if (pos.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.42,
      metalness: 0.35,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false; // Keeps shadow map pass ultra-fast
    g.add(mesh);
  }

  if (glowPos.length) {
    const gGeo = new THREE.BufferGeometry();
    gGeo.setAttribute('position', new THREE.Float32BufferAttribute(glowPos, 3));
    gGeo.setAttribute('color', new THREE.Float32BufferAttribute(glowCol, 3));
    const gMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      toneMapped: false,
    });
    const gMesh = new THREE.Mesh(gGeo, gMat);
    g.add(gMesh);
  }

  return g;
}
