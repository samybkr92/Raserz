import { DRIVERS, driverById } from './roster';

export interface DriverMetrics {
  handling: number;
  speed: number;
  accel: number;
  racecraft: number;
  agility: number;
}

export interface MetricComparison {
  subject: string;
  driver: number;
  fieldAvg: number;
  delta: number;
  deltaPercent: string;
}

// Specialty offsets for each driver based on their role, tier and racing personality
const DRIVER_PROFILES: Record<string, Partial<DriverMetrics>> = {
  leo: { handling: 92, speed: 90, accel: 94, racecraft: 94, agility: 92 },
  eva: { handling: 94, speed: 89, accel: 93, racecraft: 95, agility: 95 },
  teko: { handling: 95, speed: 83, accel: 90, racecraft: 85, agility: 96 },
  rook: { handling: 82, speed: 92, accel: 84, racecraft: 86, agility: 80 },
  mila: { handling: 89, speed: 85, accel: 94, racecraft: 88, agility: 92 },
  ox: { handling: 80, speed: 93, accel: 86, racecraft: 88, agility: 78 },
  gena: { handling: 96, speed: 84, accel: 88, racecraft: 89, agility: 95 },
  amine: { handling: 88, speed: 90, accel: 91, racecraft: 90, agility: 88 },
  dread: { handling: 83, speed: 95, accel: 87, racecraft: 91, agility: 82 },
  vera: { handling: 94, speed: 88, accel: 92, racecraft: 92, agility: 93 },
  ramzi: { handling: 89, speed: 91, accel: 89, racecraft: 93, agility: 90 },
  echo: { handling: 88, speed: 92, accel: 95, racecraft: 93, agility: 91 },
  kayo: { handling: 87, speed: 96, accel: 90, racecraft: 94, agility: 89 },
  cruz: { handling: 95, speed: 92, accel: 92, racecraft: 94, agility: 94 },
  taro: { handling: 97, speed: 93, accel: 91, racecraft: 95, agility: 97 },
  skye: { handling: 93, speed: 94, accel: 93, racecraft: 95, agility: 94 },
  vali: { handling: 91, speed: 98, accel: 96, racecraft: 96, agility: 93 },
  zane: { handling: 96, speed: 95, accel: 94, racecraft: 96, agility: 96 },
  blitz: { handling: 90, speed: 96, accel: 99, racecraft: 96, agility: 92 },
  luna: { handling: 98, speed: 94, accel: 93, racecraft: 97, agility: 99 },
  sol: { handling: 92, speed: 97, accel: 95, racecraft: 97, agility: 94 },
  samy: { handling: 98, speed: 99, accel: 98, racecraft: 99, agility: 97 },
};

/** Compute base metrics for a driver from their stat and individual racing profile */
export function getDriverMetrics(driverId: string): DriverMetrics {
  const driver = driverById(driverId);
  const baseStat = driver?.stat ?? 360;
  // Base index 70..95 based on stat (350..385)
  const baseIndex = Math.round(75 + ((baseStat - 350) / 35) * 20);
  const custom = DRIVER_PROFILES[driverId] ?? {};

  return {
    handling: custom.handling ?? Math.min(99, Math.max(65, baseIndex + 2)),
    speed: custom.speed ?? Math.min(99, Math.max(65, baseIndex)),
    accel: custom.accel ?? Math.min(99, Math.max(65, baseIndex + 1)),
    racecraft: custom.racecraft ?? Math.min(99, Math.max(65, baseIndex + 3)),
    agility: custom.agility ?? Math.min(99, Math.max(65, baseIndex + 2)),
  };
}

/** Compute the field average across all registered roster drivers */
export function getFieldAverageMetrics(): DriverMetrics {
  const all = DRIVERS.map((d) => getDriverMetrics(d.id));
  const len = all.length || 1;

  const sum = all.reduce(
    (acc, m) => ({
      handling: acc.handling + m.handling,
      speed: acc.speed + m.speed,
      accel: acc.accel + m.accel,
      racecraft: acc.racecraft + m.racecraft,
      agility: acc.agility + m.agility,
    }),
    { handling: 0, speed: 0, accel: 0, racecraft: 0, agility: 0 },
  );

  return {
    handling: Math.round(sum.handling / len),
    speed: Math.round(sum.speed / len),
    accel: Math.round(sum.accel / len),
    racecraft: Math.round(sum.racecraft / len),
    agility: Math.round(sum.agility / len),
  };
}

/** Recharts-formatted dataset comparing selected driver against the field average */
export function getDriverComparisonData(driverId: string): MetricComparison[] {
  const driver = getDriverMetrics(driverId);
  const avg = getFieldAverageMetrics();

  const metrics: { key: keyof DriverMetrics; label: string }[] = [
    { key: 'handling', label: 'Handling' },
    { key: 'speed', label: 'Speed' },
    { key: 'accel', label: 'Acceleration' },
    { key: 'racecraft', label: 'Racecraft' },
    { key: 'agility', label: 'Agility' },
  ];

  return metrics.map(({ key, label }) => {
    const dVal = driver[key];
    const aVal = avg[key];
    const diff = dVal - aVal;
    const diffSign = diff > 0 ? `+${diff}` : `${diff}`;
    const pct = `${diffSign}%`;

    return {
      subject: label,
      driver: dVal,
      fieldAvg: aVal,
      delta: diff,
      deltaPercent: pct,
    };
  });
}
