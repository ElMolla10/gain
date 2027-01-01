/** Experimental adult female 1RM reference anchors, kg, at bodyweights 40/60/80/100/120 kg.
 * Source: Strength Level exercise-specific female intermediate self-reported community tables.
 * See docs/ideas/CAREER-CARD-PILOT.md. Not percentiles or prescribed training loads.
 * Dumbbell values are per dumbbell; barbell values are total load.
 */
const CURVES: Readonly<Record<string, readonly [number, number, number, number, number]>> = {
  bench_press: [33, 47, 59, 69, 77],
  back_squat: [53, 72, 88, 101, 112],
  deadlift: [65, 86, 102, 116, 128],
  hip_thrust: [83, 100, 114, 125, 135],
  romanian_deadlift: [55, 67, 75, 83, 89],
  db_lunge: [16, 18, 20, 22, 24],
  shoulder_press_db: [11, 15, 17, 20, 22],
  db_row: [17, 21, 24, 27, 29],
  db_curl: [9, 12, 14, 16, 18],
  overhead_press_barbell: [22, 31, 37, 43, 48],
  db_bench: [14, 19, 23, 27, 30],
};
export function femaleReferenceAnchor(key: string, weightKg: number): number | null {
  if (!Object.prototype.hasOwnProperty.call(CURVES, key) || !Number.isFinite(weightKg) || weightKg < 40 || weightKg > 120) return null;
  const curve = CURVES[key]!;
  const index = Math.min(3, Math.floor((weightKg - 40) / 20));
  const fraction = (weightKg - 40 - index * 20) / 20;
  return curve[index]! + fraction * (curve[index+1]! - curve[index]!);
}
