/**
 * Deterministic trigonometry: the same bits on every JavaScript engine.
 *
 * The spec lets Math.sin, Math.cos and Math.atan2 differ by an ulp between
 * engines (and Node vs Chrome really do), and game physics amplifies an ulp
 * into a different rally within seconds. These versions use only + - * / and
 * Math.round, which IEEE 754 makes identical everywhere, so game rules built
 * on them replay exactly in any browser, in Node, and in the RL runner.
 * Accuracy is within about 1e-15 of Math for |x| up to about 1e5.
 *
 * Polynomials and constants are from fdlibm (Sun Microsystems, freely
 * redistributable).
 */

const INV_PIO2 = 6.36619772367581382433e-1;
const PIO2_1 = 1.57079632673412561417e0;
const PIO2_1T = 6.07710050650619224932e-11;

const S1 = -1.66666666666666324348e-1;
const S2 = 8.33333333332248946124e-3;
const S3 = -1.98412698298579493134e-4;
const S4 = 2.75573137070700676789e-6;
const S5 = -2.50507602534068634195e-8;
const S6 = 1.58969099521155010221e-10;

const C1 = 4.16666666666666019037e-2;
const C2 = -1.38888888888741095749e-3;
const C3 = 2.48015872894767294178e-5;
const C4 = -2.75573143513906633035e-7;
const C5 = 2.0875723212981748279e-9;
const C6 = -1.13596475577881948265e-11;

/** sin on [-pi/4, pi/4]. */
function kSin(x: number): number {
  const z = x * x;
  const r = S2 + z * (S3 + z * (S4 + z * (S5 + z * S6)));
  return x + z * x * (S1 + z * r);
}

/** cos on [-pi/4, pi/4]. */
function kCos(x: number): number {
  const z = x * x;
  const r = z * (C1 + z * (C2 + z * (C3 + z * (C4 + z * (C5 + z * C6)))));
  return 1 - (0.5 * z - z * r);
}

/** x = n * pi/2 + r with |r| <= pi/4; returns [n mod 4, r]. */
function reduce(x: number): [number, number] {
  const n = Math.round(x * INV_PIO2);
  const r = x - n * PIO2_1 - n * PIO2_1T;
  return [((n % 4) + 4) % 4, r];
}

/** Deterministic Math.sin. */
export function dsin(x: number): number {
  if (!Number.isFinite(x)) return NaN;
  const [q, r] = reduce(x);
  return q === 0 ? kSin(r) : q === 1 ? kCos(r) : q === 2 ? -kSin(r) : -kCos(r);
}

/** Deterministic Math.cos. */
export function dcos(x: number): number {
  if (!Number.isFinite(x)) return NaN;
  const [q, r] = reduce(x);
  return q === 0 ? kCos(r) : q === 1 ? -kSin(r) : q === 2 ? -kCos(r) : kSin(r);
}

const ATAN_HI = [4.63647609000806093515e-1, 7.85398163397448278999e-1, 9.82793723247329054082e-1, 1.570796326794896558e0];
const ATAN_LO = [2.26987774529616870924e-17, 3.06161699786838301793e-17, 1.39033110312309984516e-17, 6.12323399573676603587e-17];
const AT = [
  3.33333333333329318027e-1, -1.99999999998764832476e-1, 1.42857142725034663711e-1, -1.1111110405462355788e-1, 9.09088713343650656196e-2,
  -7.69187620504482999495e-2, 6.66107313738753120669e-2, -5.83357013379057348645e-2, 4.97687799461593236017e-2, -3.6531572744216915527e-2,
  1.62858201153657823623e-2,
];

/** Deterministic Math.atan. */
export function datan(x: number): number {
  if (Number.isNaN(x)) return NaN;
  const sign = x < 0 ? -1 : 1;
  let ax = Math.abs(x);
  if (ax === Infinity) return sign * ATAN_HI[3]!;
  let id = -1;
  if (ax >= 2.4375) {
    id = 3;
    ax = -1 / ax;
  } else if (ax >= 1.1875) {
    id = 2;
    ax = (ax - 1.5) / (1 + 1.5 * ax);
  } else if (ax >= 0.6875) {
    id = 1;
    ax = (ax - 1) / (ax + 1);
  } else if (ax >= 0.4375) {
    id = 0;
    ax = (2 * ax - 1) / (2 + ax);
  }
  const z = ax * ax;
  const w = z * z;
  const s1 = z * (AT[0]! + w * (AT[2]! + w * (AT[4]! + w * (AT[6]! + w * (AT[8]! + w * AT[10]!)))));
  const s2 = w * (AT[1]! + w * (AT[3]! + w * (AT[5]! + w * (AT[7]! + w * AT[9]!))));
  if (id < 0) return sign * (ax - ax * (s1 + s2));
  return sign * (ATAN_HI[id]! - (ax * (s1 + s2) - ATAN_LO[id]! - ax));
}

/** Deterministic Math.atan2. */
export function datan2(y: number, x: number): number {
  if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
  if (x > 0) return datan(y / x);
  if (x < 0) return y >= 0 ? datan(y / x) + Math.PI : datan(y / x) - Math.PI;
  return y > 0 ? Math.PI / 2 : y < 0 ? -Math.PI / 2 : 0;
}

/** Deterministic Math.hypot for two values (Math.hypot may differ by an ulp across engines; sqrt may not). */
export function dhypot(x: number, y: number): number {
  return Math.sqrt(x * x + y * y);
}
