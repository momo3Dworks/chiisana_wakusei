import * as THREE from 'three/webgpu'

export const R = 10 // planet radius (sea level)
export const ATMO_R = R * 1.22

// ---- Solar system. The hero planet sits at the world origin (the camera follows it), so the
// whole heliocentric system is expressed relative to it: the sun and the other planets move.
export const SUN_RADIUS = 30
export const HERO_ORBIT = 400 // distance hero planet ↔ sun
export const HERO_ORBIT_SPEED = 0.011 // rad / s
export const SUN_COLOR = new THREE.Color(1.0, 0.93, 0.82)

// World-space direction TOWARDS the sun and its position. Mutated in place every frame by updateSolar().
export const SUN_DIR = new THREE.Vector3(0.86, 0.3, 0.22).normalize()
export const SUN_POS = SUN_DIR.clone().multiplyScalar(HERO_ORBIT)

// Ecliptic frame (heliocentric): X = A, Y = N (orbit normal), Z = B.
const _n0 = new THREE.Vector3(-0.3, 0.92, -0.22).normalize()
export const ECL_A = SUN_DIR.clone().negate() // hero position at t = 0, seen from the sun
export const ECL_N = _n0.addScaledVector(ECL_A, -_n0.dot(ECL_A)).normalize()
export const ECL_B = new THREE.Vector3().crossVectors(ECL_A, ECL_N).normalize()
export const ECL_MATRIX = new THREE.Matrix4().makeBasis(ECL_A, ECL_N, ECL_B)

export function updateSolar(t) {
  const a = t * HERO_ORBIT_SPEED
  // sun = -(hero position relative to the sun)
  SUN_POS.copy(ECL_A).multiplyScalar(-Math.cos(a) * HERO_ORBIT).addScaledVector(ECL_B, -Math.sin(a) * HERO_ORBIT)
  SUN_DIR.copy(SUN_POS).normalize()
}

// Far away singularity.
export const BLACK_HOLE_POS = new THREE.Vector3(-1070, -215, -2370).setLength(9500)
export const BLACK_HOLE_SCALE = 760
// Galactic plane = plane of the accretion disc. The solar system floats ~7° above it, so from home
// the whole spiral is seen as a vast tilted disc with the singularity at its core.
export const GALAXY_QUAT = (() => {
  const toUs = BLACK_HOLE_POS.clone().negate().normalize()
  const n = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(0.32, 0.4, -0.22))
  n.addScaledVector(toUs, -n.dot(toUs)).normalize()
  const e = 0 // the solar system lies exactly in the galactic plane, inside one of the arms
  n.multiplyScalar(Math.cos(e)).addScaledVector(toUs, Math.sin(e)).normalize()
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n)
})()

// Feature directions, in planet-local space.
const d = (x, y, z) => new THREE.Vector3(x, y, z).normalize()
export const VILLAGE_DIR = d(0.12, 0.78, 0.62)
export const POND_DIR = d(-0.42, 0.5, 0.76)
export const FOREST_DIR = d(0.82, 0.28, 0.5)
export const AUTUMN_DIR = d(-0.2, 0.1, -0.97)
export const OCEAN_DIR = d(-0.55, -0.42, 0.72)
export const MOUNTAIN_DIR = d(0.45, -0.62, 0.64)

export const PLANET_SPIN = 0.018 // rad / s

// Tangent frame at the village (planet-local).
export const VILLAGE_E1 = new THREE.Vector3(1, 0, 0).sub(VILLAGE_DIR.clone().multiplyScalar(VILLAGE_DIR.x)).normalize()
export const VILLAGE_E2 = new THREE.Vector3().crossVectors(VILLAGE_DIR, VILLAGE_E1).normalize()

export function mulberry32(a) {
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
