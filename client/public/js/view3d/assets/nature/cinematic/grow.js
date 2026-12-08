/**
 * A generative tree for the Cinematic level: a species is a set of growth rules, an individual is a seed.
 *
 * How a broadleaf grows, as code: a short, thick trunk with a root flare forks into a few heavy scaffold limbs
 * that spread wide; every limb forks again and throws side branches that seek the light at the crown's surface;
 * the youngest twigs end in sprays of leaves. Leaves live only in the crown's outer shell (inside it they would
 * get no light), so the crown reads as a dome of foliage with wood visible beneath it.
 *
 * The crown's space is a dome (an ellipsoid with a flatter underside) with lobes on its surface; the seed moves
 * and resizes them, so every individual has its own outline. Low-poly look: faceted tubes, folded leaves with a
 * midrib, flat shading, vertex colours.
 *
 * Same contract as the real-time plants (`assets/nature/asset.js`): `parts(options) -> {near, far}`, plain
 * geometry and materials, every resource through `own`. Not meant for real time: tens of thousands of leaves.
 */
import * as THREE from "../../../../three.js";
import { seededRandom } from "../../../../world/noise.js";
import { createSharedUniforms, translucent } from "../../materials.js";

const UP = new THREE.Vector3(0, 1, 0);
const GOLDEN = 2.39996;

/**
 * @typedef {object} GrowthRules
 * @property {number} crownRadius metres from the crown's axis to its rim
 * @property {number} crownHeight metres from the crown's underside to its top
 * @property {number} crownBase metres above ground where the crown's underside hangs
 * @property {number} lobes bumps on the crown's surface
 * @property {number} lobeSize a bump's radius relative to the crown's radius
 * @property {number} crownVariation how much the crown changes from seed to seed (0–0.6)
 * @property {number} trunkHeight metres to the first fork
 * @property {number} trunkRadius metres at breast height
 * @property {number} rootFlare how much wider the trunk is at the ground
 * @property {number} lean how far the trunk may lean (0–0.3)
 * @property {number} scaffolds limbs out of the trunk's fork
 * @property {number} [lowLimbs] limbs that leave the trunk below the fork
 * @property {number} scaffoldAngle degrees from vertical the limbs leave at
 * @property {number} leader chance of a central limb carrying on upward (0–1)
 * @property {number} levels branch generations after the trunk
 * @property {number} forkAngle degrees between a fork's branches and their parent
 * @property {number} children side branches per branch
 * @property {number} splitAngle degrees a side branch leaves at
 * @property {number} lengthRatio a child's length relative to its parent
 * @property {number} upward phototropism (0–1)
 * @property {number} outward how strongly branches seek the crown's surface (0–1)
 * @property {number} droop gravity on the outer, thinner branches (0–1)
 * @property {number} wobble how crooked the branches are (0–1)
 * @property {number} sprayLeaves leaves in a twig's end spray
 * @property {number} leafDensity all leaf counts, relative (0–3)
 * @property {number} leafSize leaf length relative (0.4–2)
 * @property {number} leafLength metres, before leafSize
 * @property {number} leafAspect width / length
 * @property {number} leafHang how much leaves hang down (0–1)
 * @property {number} shell how deep the leafy outer shell reaches, as a share of the crown (0.15–1)
 * @property {number} cores size of the dark foliage core inside each spray (0 = none)
 * @property {string} bark
 * @property {{light: string, shade: string}} tint the leaves' colour at the sunny top and in the shade
 * @property {Record<string, string[]|null>} palette leaf colours by season, null bare
 */

/** Crown outlines by height (0 at the crown's underside, 1 at its top): radius as a share of the widest. */
const PROFILES = {
  cone: (h) => (1 - h) ** 1.05 * (0.55 + 0.45 * Math.min(1, h * 5)),
  column: (h) => Math.sin(Math.PI * (0.06 + 0.94 * h)) ** 0.55 * (1 - 0.15 * h),
  flame: (h) => Math.sin(Math.PI * (0.1 + 0.9 * h)) ** 0.7 * (1 - 0.3 * h),
  oval: (h) => Math.sin(Math.PI * (0.04 + 0.96 * h)) ** 0.75,
};

/** A crown that is a solid of revolution round the trunk (conifers, columns, ovals), its edge rippled by the seed. */
function profileCrown(rules, random) {
  const v = rules.crownVariation;
  const j = (a) => (random() - 0.5) * 2 * a;
  const R0 = rules.crownRadius * (1 + j(v * 0.25));
  const H = rules.crownHeight * (1 + j(v * 0.15));
  const base = rules.crownBase * (1 + j(v * 0.2));
  const profile = PROFILES[rules.shape];
  const ph = [random() * 6.28, random() * 6.28, random() * 6.28];
  const lean = [j(v * 0.25), j(v * 0.25)];
  const tierPhase = rules.tierHeight ? random() * 0.3 : 0;
  const axis = (y) => [(lean[0] * (y - base) * R0) / H, (lean[1] * (y - base) * R0) / H];
  const radiusAt = (y, az) => {
    const h = (y - base) / H;
    if (h < -0.04 || h > 1) return 0;
    const k = Math.min(1, Math.max(0, h));
    const ripple = 1 + v * 0.35 * Math.sin(az * 3 + ph[0] + k * 5) * Math.sin(k * 9 + ph[1]) + v * 0.2 * Math.sin(az * 2 + ph[2]);
    // Tiers (spruces): each tier widest at its foot and drawn in toward the next, a stack of skirts.
    const tier = rules.tierHeight ? 1 - rules.tierDepth * ((((y - base) / rules.tierHeight + tierPhase) % 1 + 1) % 1) : 1;
    return R0 * Math.max(0.04, profile(k)) * ripple * tier;
  };
  const rel = (p) => {
    const [ax, az] = axis(p.y);
    const dx = p.x - ax, dz = p.z - az;
    return { d: Math.hypot(dx, dz), r: radiusAt(p.y, Math.atan2(dz, dx)), h: (p.y - base) / H };
  };
  const inside = (p, grow = 1) => { const { d, r } = rel(p); return d < r * grow; };
  const gap = rules.reachGap ?? 1.5;
  const exit = (p, d, max = 20) => {
    const q = new THREE.Vector3();
    let entered = false;
    for (let t = 0; t < max; t += 0.12) {
      const inNow = inside(q.copy(p).addScaledVector(d, t));
      if (inNow) entered = true;
      else if (entered || t > gap) return entered ? t : 0;
    }
    return max;
  };
  const outerness = (p) => { const { d, r, h } = rel(p); return Math.min(1, Math.max(r > 0 ? d / r : 1, (h - 0.88) / 0.12)); };
  const c = new THREE.Vector3(0, base + H * 0.5, 0);
  return { c, rx: R0, rz: R0, top: H * 0.5, bottom: H * 0.5, lobes: [], inside, exit, outerness, reach: R0 * 1.2, base, height: H, topY: base + H };
}

/** A hedge's crown: a long box with a rounded top, its sides and top rippled by the seed. */
function boxCrown(rules, random) {
  const ph = [random() * 6.28, random() * 6.28, random() * 6.28];
  const v = rules.crownVariation;
  const L = rules.length, W = rules.width, H = rules.crownHeight, base = rules.crownBase;
  const rel = (p) => {
    const half = (W / 2) * (1 + v * 0.3 * Math.sin(p.x * 2.3 + ph[0]));
    const h = H * (1 + v * 0.25 * Math.sin(p.x * 1.7 + ph[1]) * Math.sin(p.x * 0.9 + ph[2]));
    return { u: Math.abs(p.z) / half, w: (p.y - base) / h, x: Math.abs(p.x) / (L / 2) };
  };
  const inside = (p, grow = 1) => { const { u, w, x } = rel(p); return x < grow && w > -0.05 && u ** 3 + Math.max(0, w) ** 3 < grow ** 3; };
  const gap = rules.reachGap ?? 1.5;
  const exit = (p, d, max = 8) => {
    const q = new THREE.Vector3();
    let entered = false;
    for (let t = 0; t < max; t += 0.08) {
      const inNow = inside(q.copy(p).addScaledVector(d, t));
      if (inNow) entered = true;
      else if (entered || t > gap) return entered ? t : 0;
    }
    return max;
  };
  const outerness = (p) => { const { u, w, x } = rel(p); return Math.min(1, Math.max(u, w, x ** 4)); };
  return { c: new THREE.Vector3(0, base + H / 2, 0), rx: L / 2, rz: W / 2, top: H / 2, bottom: H / 2, lobes: [], inside, exit, outerness, reach: Math.max(L / 2, W), topY: base + H };
}

/** The individual's crown: the species' dome, stretched and lobed by the seed. */
function crownOf(rules, random) {
  if (rules.shape === "box") return boxCrown(rules, random);
  if (rules.shape && rules.shape !== "dome") return profileCrown(rules, random);
  const v = rules.crownVariation;
  const j = (a) => (random() - 0.5) * 2 * a;
  const rx = rules.crownRadius * (1 + j(v * 0.3));
  const rz = rx * (1 + j(v * 0.35));
  const h = rules.crownHeight * (1 + j(v * 0.25));
  const c = new THREE.Vector3(j(v * 0.8), rules.crownBase + h * 0.45, j(v * 0.8));
  const top = h * 0.55, bottom = h * 0.45;
  const lobes = [];
  const count = Math.round(rules.lobes * (1 + j(v * 0.6)));
  for (let i = 0; i < count; i++) {
    const az = i * GOLDEN + j(0.5), el = THREE.MathUtils.degToRad(-15 + random() * 85);
    const dir = new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    const surf = new THREE.Vector3(c.x + dir.x * rx, c.y + dir.y * (dir.y > 0 ? top : bottom), c.z + dir.z * rz);
    const r = rules.lobeSize * rx * (0.7 + random() * 0.55);
    lobes.push({ x: surf.x - dir.x * r * 0.45, y: surf.y - dir.y * r * 0.45, z: surf.z - dir.z * r * 0.45, r });
  }
  /** 0 at the crown's centre, 1 on the dome's surface (more out in the lobes). */
  const rho = (p) => {
    const dy = p.y - c.y;
    return Math.hypot((p.x - c.x) / rx, dy / (dy > 0 ? top : bottom), (p.z - c.z) / rz);
  };
  const inLobe = (p, grow) => lobes.some((l) => (p.x - l.x) ** 2 + (p.y - l.y) ** 2 + (p.z - l.z) ** 2 < (l.r * grow) ** 2);
  const inside = (p, grow = 1) => rho(p) < grow || inLobe(p, grow);
  /** How far from p along d until the crown is left behind; from outside, the far side of where the ray enters. */
  const gap = rules.reachGap ?? 1.5;
  const exit = (p, d, max = 12) => {
    const q = new THREE.Vector3();
    let entered = false;
    for (let t = 0; t < max; t += 0.12) {
      const inNow = inside(q.copy(p).addScaledVector(d, t));
      if (inNow) entered = true;
      else if (entered || t > gap) return entered ? t : 0;
    }
    return max;
  };
  const outerness = (p) => (inLobe(p, 1) ? Math.max(0.85, rho(p)) : Math.min(1, rho(p)));
  return { c, rx, rz, top, bottom, lobes, inside, exit, outerness, reach: Math.max(rx, rz) + rules.lobeSize * rx, topY: c.y + top };
}

function perpendicular(d, out = new THREE.Vector3()) {
  out.set(1, 0, 0);
  if (Math.abs(d.x) > 0.8) out.set(0, 0, 1);
  return out.cross(d).normalize();
}

function spread(d, angle, phi) {
  const a = perpendicular(d);
  const b = new THREE.Vector3().crossVectors(d, a);
  const side = a.multiplyScalar(Math.cos(phi)).addScaledVector(b, Math.sin(phi));
  return d.clone().multiplyScalar(Math.cos(angle)).addScaledVector(side, Math.sin(angle)).normalize();
}

/**
 * Grows the skeleton, the leaves and the foliage cores of one individual.
 * @param {GrowthRules} rules
 * @param {number} seed
 * @param {string} season
 */
export function growTree(rules, seed, season = "summer") {
  const random = seededRandom(seed * 7919 + 13);
  const R = (a, b) => a + random() * (b - a);
  const crown = crownOf(rules, random);
  const branches = [], leaves = [], cores = [];
  const leafy = rules.palette[season] !== null;
  const maxLevel = Math.round(rules.levels);
  const leafLen = rules.leafLength * rules.leafSize * (season === "spring" ? 0.82 : 1);
  const minShell = 1 - rules.shell;
  const radial = new THREE.Vector3(), wob = new THREE.Vector3();
  const perMetre = rules.leavesPerMetre ?? 14;
  const clip = rules.clipLeaves ?? true;
  const perMetreInner = rules.leavesPerMetre ? rules.leavesPerMetre * 0.43 : 6;
  const blossomOn = Boolean(rules.blossom && rules.blossom.season === season);
  // A curved trunk (the umbrella pine's): the bend's direction is the individual's.
  const bendDir = rules.trunkBend ? new THREE.Vector3(R(-1, 1), 0, R(-1, 1)).normalize() : null;

  /**
   * @param {THREE.Vector3} start
   * @param {THREE.Vector3} dir
   * @param {number} length
   * @param {number} radius the branch's own radius just past its base
   * @param {number} level
   * @param {number} baseRadius the radius it starts with inside its parent (the flare of the joint)
   */
  function addBranch(start, dir, length, radius, level, baseRadius = radius) {
    if (branches.length > 12000) return;
    const segs = Math.max(level === 0 ? 7 : 3, Math.min(12, Math.round(length / (level === 0 ? 0.35 : level === 1 ? 0.4 : 0.3))));
    const terminal = level >= maxLevel;
    const tipRadius = Math.max(0.006, radius * (terminal ? 0.3 : 0.62));
    const pts = [start.clone()], radii = [baseRadius];
    const d = dir.clone(), p = start.clone();
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      wob.set(R(-1, 1), R(-1, 1), R(-1, 1)).multiplyScalar(rules.wobble * (level === 0 ? 0.08 : 0.3));
      d.add(wob);
      if (level === 0) { d.addScaledVector(UP, 0.05); if (bendDir) d.addScaledVector(bendDir, rules.trunkBend * 0.07 * (0.3 + t)); }
      else {
        radial.set(p.x - crown.c.x, (p.y - crown.c.y) * 0.4, p.z - crown.c.z);
        if (radial.lengthSq() > 1e-4) d.addScaledVector(radial.normalize(), rules.outward * 0.09);
        d.addScaledVector(UP, rules.upward * 0.1 - rules.droop * 0.2 * (level / maxLevel) ** 1.4 * t);
      }
      d.normalize();
      p.addScaledVector(d, length / segs);
      pts.push(p.clone());
      // The joint's flare fades over the first segment; then the branch tapers to its tip.
      const own = radius + (tipRadius - radius) * t;
      radii.push(i === 1 ? (baseRadius + own) / 2 : own);
    }
    branches.push({ pts, radii, level, terminal });
    const at = (t) => {
      const f = Math.min(segs - 1e-6, t * segs), i = Math.floor(f), k = f - i;
      return { p: pts[i].clone().lerp(pts[i + 1], k), d: pts[i + 1].clone().sub(pts[i]).normalize(), r: radii[i] + (radii[i + 1] - radii[i]) * k };
    };

    if (leafy && level >= (rules.foliageFrom ?? maxLevel - 1)) addFoliage(at, length, level, d);
    if (terminal) return;

    // Side branches: none low on the trunk, then along each limb, turned outward toward the light.
    const sideCount = level === 0 ? 0 : Math.round(rules.children * R(0.7, 1.3));
    for (let i = 0; i < sideCount; i++) {
      const t = R(0.22, 0.9);
      const s = at(t);
      const cd = spread(s.d, THREE.MathUtils.degToRad(rules.splitAngle * R(0.75, 1.2)), i * GOLDEN + R(-0.5, 0.5));
      radial.set(s.p.x - crown.c.x, 0, s.p.z - crown.c.z);
      if (radial.lengthSq() > 0.01) cd.addScaledVector(radial.normalize(), rules.outward * 0.5).normalize();
      const room = crown.exit(s.p, cd);
      if (room < 0.25) continue;
      const len = Math.min(length * rules.lengthRatio * R(0.6, 1.0) * (1 - t * 0.3), room * R(0.8, 1.0));
      const r = Math.max(0.008, s.r * R(0.42, 0.58));
      addBranch(s.p, cd, Math.max(0.3, len), r, level + 1, Math.min(s.r * 0.9, r * 1.6));
    }

    // The fork at the end: the trunk's scaffold limbs, then smaller forks along every limb.
    const tip = at(level === 0 ? 0.9 : 0.97);
    if (level === 0) {
      // Low limbs: a few heavy branches leave the trunk below the fork and spread out wide under the crown.
      const lows = Math.round((rules.lowLimbs ?? 0) * R(0.7, 1.3));
      const lowAz0 = R(0, Math.PI * 2);
      for (let i = 0; i < lows; i++) {
        const s = at(R(0.62, 0.84));
        const az = lowAz0 + (i * Math.PI * 2) / Math.max(1, lows) + R(-0.4, 0.4), el = THREE.MathUtils.degToRad(R(58, 72));
        const cd = new THREE.Vector3(Math.sin(el) * Math.cos(az), Math.cos(el), Math.sin(el) * Math.sin(az));
        const room = crown.exit(s.p, cd);
        const r = s.r * R(0.36, 0.46);
        addBranch(s.p, cd, Math.max(1.4, room * R(0.55, 0.7)), r, 1, Math.min(s.r * 0.85, r * 1.6));
      }
      const n = Math.max(2, Math.round(rules.scaffolds + R(-0.6, 0.9)));
      const az0 = R(0, Math.PI * 2);
      const limbs = [];
      for (let i = 0; i < n; i++) limbs.push({ az: az0 + (i * Math.PI * 2) / n + R(-0.35, 0.35), el: THREE.MathUtils.degToRad(rules.scaffoldAngle * R(0.8, 1.2)) });
      if (random() < rules.leader) limbs.push({ az: R(0, 6.28), el: THREE.MathUtils.degToRad(R(4, 14)), leader: true });
      const share = Math.sqrt(limbs.length);
      for (const limb of limbs) {
        const cd = new THREE.Vector3(Math.sin(limb.el) * Math.cos(limb.az), Math.cos(limb.el), Math.sin(limb.el) * Math.sin(limb.az)).normalize();
        const room = crown.exit(tip.p, cd);
        const len = Math.max(rules.minLimb ?? 1.2, room * (limb.leader ? R(0.68, 0.8) : R(0.55, 0.72)));
        const r = (tip.r / share) * R(1.0, 1.15) * (limb.leader ? 0.85 : 1);
        addBranch(tip.p, cd, len, r, 1, Math.min(tip.r * 0.95, r * 1.55));
      }
      return;
    }
    const n = random() < 0.7 ? 2 : 3;
    const phi0 = R(0, Math.PI * 2);
    let grown = 0;
    for (let i = 0; i < n; i++) {
      const lead = i === 0 && random() < 0.55;
      const cd = spread(tip.d, THREE.MathUtils.degToRad((lead ? 0.3 : 1) * rules.forkAngle * R(0.8, 1.2)), phi0 + (i * Math.PI * 2) / n + R(-0.4, 0.4));
      const room = crown.exit(tip.p, cd);
      // A branch never just stops: when no fork finds room, the last one carries on, short, as a twig.
      if (room < 0.2 && (grown > 0 || i < n - 1)) continue;
      const len = room < 0.2 ? length * rules.lengthRatio * 0.5 : Math.min(length * rules.lengthRatio * R(0.85, 1.15), room * R(0.8, 1.0));
      const r = Math.max(0.008, (tip.r / Math.sqrt(n)) * R(0.95, 1.08));
      addBranch(tip.p, room < 0.2 ? tip.d.clone() : cd, Math.max(0.25, len), r, level + 1, Math.min(tip.r * 0.92, r * 1.45));
      grown += 1;
    }
  }

  /** Leaves along the young wood, a spray of them at each twig's end, and a dark core inside the spray. */
  function addFoliage(at, length, level, endDir) {
    // The branch the leaves grow on (just pushed): the sprays a card tree draws are grouped by it.
    const twig = branches.length - 1;
    const along = Math.round((length * (level === maxLevel ? perMetre : perMetreInner)) * rules.leafDensity);
    for (let i = 0; i < along; i++) {
      const s = at(R(0.3, 1));
      if (crown.outerness(s.p) < minShell || (clip && !crown.inside(s.p, 1.1))) continue;
      addLeaf(s.p, spread(s.d, THREE.MathUtils.degToRad(R(45, 80)), i * GOLDEN), s.r, twig);
    }
    if (level !== maxLevel) return;
    const tip = at(1);
    if (clip && crown.outerness(tip.p) < minShell * 0.9) return;
    const sprayR = leafLen * R(1.3, 1.9);
    const centre = tip.p.clone().addScaledVector(endDir, sprayR * 0.35);
    const n = Math.round(rules.sprayLeaves * rules.leafDensity * R(0.7, 1.25));
    let placed = 0;
    for (let i = 0; i < n; i++) {
      // Leaves round the spray's centre, more on its outer, sunny side.
      const u = new THREE.Vector3(R(-1, 1), R(-0.6, 1), R(-1, 1)).normalize().addScaledVector(endDir, 0.5).normalize();
      const p = centre.clone().addScaledVector(u, sprayR * Math.sqrt(R(0.15, 1)));
      if (clip && !crown.inside(p, 1.12)) continue;
      addLeaf(p, u, 0.004, twig);
      placed += 1;
    }
    // A core only where its spray is full enough to hide it.
    if (rules.cores > 0 && placed >= n * 0.6) cores.push({ p: centre.clone().addScaledVector(endDir, -sprayR * 0.3), r: sprayR * 0.5 * rules.cores * (season === "autumn" ? 0.6 : 1), outer: crown.outerness(centre), tone: random() });
  }

  function addLeaf(p, out, twigRadius, twig) {
    const f = out.clone().lerp(new THREE.Vector3(0, -1, 0), rules.leafHang * R(0.2, 0.7)).add(new THREE.Vector3(R(-1, 1), R(-1, 1), R(-1, 1)).multiplyScalar(0.3)).normalize();
    const n = UP.clone().addScaledVector(f, -UP.dot(f));
    if (n.lengthSq() < 1e-4) perpendicular(f, n);
    n.normalize().applyAxisAngle(f, R(-0.6, 0.6));
    const base = p.clone().addScaledVector(out, twigRadius + 0.015);
    const top = THREE.MathUtils.clamp((base.y - crown.c.y) / crown.top * 0.5 + 0.5, 0, 1);
    const flower = blossomOn && random() < rules.blossom.share;
    leaves.push({ p: base, f, n, size: leafLen * R(0.75, 1.2) * (flower ? rules.blossom.size : 1), outer: crown.outerness(base), top, tone: random(), flower, twig });
  }

  const lean = new THREE.Vector3(R(-1, 1), 0, R(-1, 1)).multiplyScalar(rules.lean);
  const r0 = rules.trunkRadius * R(0.92, 1.1);
  if (rules.form === "excurrent") growExcurrent(lean, r0);
  else if (rules.stems > 1) {
    // Several stems from the ground (a hedge's row of plants), each forking like a small trunk.
    for (let i = 0; i < rules.stems; i++) {
      const x = (i / (rules.stems - 1) - 0.5) * rules.stemSpread + R(-0.12, 0.12);
      const tilt = new THREE.Vector3(R(-1, 1), 0, R(-1, 1)).multiplyScalar(0.15);
      addBranch(new THREE.Vector3(x, -0.15, R(-0.08, 0.08)), UP.clone().add(tilt).normalize(), rules.trunkHeight * R(0.7, 1.3) + 0.15, r0 * R(0.8, 1.15), 0, r0);
    }
  }
  // The trunk: a little lean, then the fork.
  else addBranch(new THREE.Vector3(0, -0.2, 0), UP.clone().add(lean).normalize(), rules.trunkHeight * R(0.9, 1.1) + 0.2, r0, 0, r0);
  /**
   * The conifers' and columns' way: one leader runs straight to the top, and branches leave it in whorls (or a
   * spiral) all the way up, each as long as the crown is wide at its height; every branch then forks and throws
   * side shoots like any other.
   */
  function growExcurrent(lean, r0) {
    const top = crown.topY * R(0.95, 0.98);
    const pts = [], radii = [];
    const d = UP.clone().add(lean).normalize(), p = new THREE.Vector3(0, -0.2, 0);
    const segs = Math.max(8, Math.round((top + 0.2) / (rules.leaderSegment ?? 0.45)));
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      if (i > 0) {
        wob.set(R(-1, 1), 0, R(-1, 1)).multiplyScalar(rules.wobble * 0.05);
        d.add(wob).addScaledVector(UP, 0.08);
        if (bendDir) d.addScaledVector(bendDir, rules.trunkBend * 0.05);
        d.normalize();
        p.addScaledVector(d, (top + 0.2) / segs);
      }
      pts.push(p.clone());
      radii.push(Math.max(0.012, r0 * (1 - t) ** 0.85));
    }
    branches.push({ pts, radii, level: 0, terminal: true });
    const leaderAt = (y) => {
      const f = Math.min(segs - 1e-6, Math.max(0, ((y + 0.2) / (top + 0.2)) * segs)), i = Math.floor(f), k = f - i;
      return { p: pts[i].clone().lerp(pts[i + 1], k), r: radii[i] + (radii[i + 1] - radii[i]) * k };
    };
    let y = rules.crownBase * R(0.9, 1.1) + R(0, rules.spacing), k = 0;
    while (y < top - 0.3) {
      const h = Math.min(1, Math.max(0, (y - rules.crownBase) / (top - rules.crownBase)));
      const whorl = Math.max(1, Math.round(rules.whorl * R(0.7, 1.35)));
      const az0 = k * GOLDEN + R(0, 6.28);
      for (let i = 0; i < whorl; i++) {
        const az = az0 + (i * Math.PI * 2) / whorl + R(-0.3, 0.3);
        const el = THREE.MathUtils.degToRad((rules.branchAngle + (rules.branchAngleTop - rules.branchAngle) * h) * R(0.9, 1.1));
        const cd = new THREE.Vector3(Math.sin(el) * Math.cos(az), Math.cos(el), Math.sin(el) * Math.sin(az));
        const s = leaderAt(y);
        const room = crown.exit(s.p, cd);
        if (room < 0.2) continue;
        const r = Math.max(0.012, s.r * R(0.3, 0.45) * (rules.branchThickness ?? 1));
        addBranch(s.p, cd, room * R(0.78, 1.0) * (rules.branchReach ?? 1), r, 1, Math.min(s.r * 0.8, r * 1.5));
      }
      y += rules.spacing * R(0.8, 1.2);
      k += 1;
    }
    // The leader's own tip: a last shoot that carries leaves (or needles) like any twig.
    const from = Math.round(segs * 0.9);
    if (leafy) addBranch(pts[from].clone(), pts[segs].clone().sub(pts[from]).normalize(), Math.max(0.4, top * 0.1), radii[from], maxLevel, radii[from]);
  }

  return { branches, leaves, cores, crown, random };
}

// ---------- geometry ----------

const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

const BIRCH_MARK = new THREE.Color("#2a2420"), BIRCH_FOOT = new THREE.Color("#4a4540");

/**
 * The bark's colour on one face. `plain`: the species' bark, a little light play. `birch`: white, dark lenticel
 * marks, a dark, cracked foot, twigs in `twigBark`. `plates`: the stone pine's orange-brown plates.
 */
function barkColour(out, rules, bark, twig, level, ring, side, bi, y, random) {
  const style = rules.barkStyle ?? "plain";
  if (style === "birch" && level <= 1) {
    // The foot: dark, cracked bark up to half a metre, thinning out into the white by a metre.
    if (level === 0 && (y < 0.5 || (y < 1.0 && hash(side, ring) < (1.0 - y) / 0.5 - 0.15))) return out.copy(BIRCH_FOOT).multiplyScalar(0.9 + hash(ring, side) * 0.15);
    // Lenticels: short dark dashes across two faces of one (short) ring, softened into the white.
    if (hash(Math.floor((side + (ring % 2)) / 2) + ring * 7, bi + 3) > 0.9) return out.copy(bark).lerp(BIRCH_MARK, 0.78);
    return out.copy(bark).multiplyScalar(0.95 + hash(ring, side + bi) * 0.05);
  }
  if (twig && level >= 2) return out.copy(twig).multiplyScalar(0.85 + hash(ring, bi) * 0.2);
  // Plates: long vertical slabs (two rings tall), a little lighter or darker than their neighbours.
  if (style === "plates" && level <= 1) { const k = hash(side * 3 + Math.floor(ring / 3) * 5, bi); return out.copy(bark).offsetHSL((k - 0.5) * 0.01, 0, (k - 0.5) * 0.035); }
  return out.copy(bark).multiplyScalar(0.84 + random() * 0.16 + Math.min(0.15, 0.035 * level));
}

/**
 * Faceted tubes along every branch, closed at both ends; the trunk with a root flare and bark ridges. `maxSides`
 * caps the facets (the real-time card trees' limbs).
 */
export function branchGeometry(branches, barkHex, rules, random, maxSides = Infinity) {
  const pos = [], col = [];
  const bark = new THREE.Color(barkHex), c = new THREE.Color();
  const twig = rules.twigBark ? new THREE.Color(rules.twigBark) : null;
  const gnarl = rules.gnarl ?? 0;
  const perFace = rules.barkStyle && rules.barkStyle !== "plain";
  const t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  const push = (v) => { pos.push(v.x, v.y, v.z); col.push(c.r, c.g, c.b); };
  branches.forEach(({ pts, radii, level, terminal }, bi) => {
    const sides = Math.min(maxSides, level === 0 ? 10 : level === 1 ? 8 : level === 2 ? 6 : level === 3 ? 5 : 4);
    let normal = null;
    const rings = [];
    for (let i = 0; i < pts.length; i++) {
      t.copy(pts[Math.min(i + 1, pts.length - 1)]).sub(pts[Math.max(i - 1, 0)]).normalize();
      if (!normal) normal = perpendicular(t);
      else normal.addScaledVector(t, -normal.dot(t)).normalize();
      a.copy(normal);
      b.crossVectors(t, a);
      let r = radii[i];
      if (level === 0) r *= 1 + (rules.rootFlare - 1) * Math.max(0, 1 - Math.max(0, pts[i].y) / 0.9) ** 2;
      const ring = [];
      for (let s = 0; s < sides; s++) {
        const ang = (s / sides) * Math.PI * 2 + bi * 0.37 + (level <= 1 ? i * 0.22 * gnarl : 0);
        // Bark ridges, deeper at the foot where the roots run out.
        const ridge = level <= 1 ? 1 + (hash(s, bi) - 0.5) * 0.12 + (level === 0 ? 0.22 * Math.max(0, 1 - pts[i].y / 0.8) * (hash(s, 7) - 0.3) : 0) + gnarl * 0.5 * (hash(s + i * 3, bi) - 0.5) : 1;
        ring.push(pts[i].clone().addScaledVector(a, Math.cos(ang) * r * ridge).addScaledVector(b, Math.sin(ang) * r * ridge));
      }
      rings.push(ring);
    }
    for (let i = 0; i + 1 < rings.length; i++) {
      if (!perFace && !twig) c.copy(bark).multiplyScalar(0.84 + random() * 0.16 + Math.min(0.15, 0.035 * level));
      else if (!perFace) barkColour(c, rules, bark, twig, level, i, 0, bi, pts[i].y, random);
      for (let s = 0; s < sides; s++) {
        if (perFace) barkColour(c, rules, bark, twig, level, i, s, bi, pts[i].y, random);
        const p0 = rings[i][s], p1 = rings[i][(s + 1) % sides], q0 = rings[i + 1][s], q1 = rings[i + 1][(s + 1) % sides];
        push(p0); push(p1); push(q1); push(p0); push(q1); push(q0);
      }
    }
    // Closed ends: a point at a twig's tip, a low cap where a limb forks (it sits inside its children's flares).
    const last = rings.length - 1, dir = pts[last].clone().sub(pts[last - 1]).normalize();
    const apex = pts[last].clone().addScaledVector(dir, terminal ? radii[last] * 2.5 : radii[last] * 0.5);
    for (let s = 0; s < sides; s++) { push(rings[last][s]); push(rings[last][(s + 1) % sides]); push(apex); }
    const foot = pts[0].clone().addScaledVector(dir.copy(pts[1]).sub(pts[0]).normalize(), -radii[0] * 0.4);
    for (let s = 0; s < sides; s++) { push(rings[0][(s + 1) % sides]); push(rings[0][s]); push(foot); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Each leaf an ovate blade: eight triangles round a midrib, widest a third of the way up, the sides folded up
 * and the tip curled down. Colour from the season's palette, warmer and lighter at the sunny top of the crown,
 * cooler and darker in the shade beneath and inside.
 */
const SNOW = new THREE.Color("#f2f6fb");

/** A leaf's colour: palette, sun-and-shade tint, a little hue play; snow on the upward faces of evergreens in winter. */
export function leafColour(c, leaf, colours, light, shade, snow, hsl) {
  c.copy(colours[Math.floor(leaf.tone * colours.length) % colours.length]);
  c.lerp(light, Math.max(0, leaf.top - 0.45) * 0.55 * leaf.outer).lerp(shade, (1 - leaf.top) * 0.35 + (1 - leaf.outer) * 0.5);
  c.getHSL(hsl);
  c.setHSL(hsl.h + (((leaf.tone * 13.7) % 1) - 0.5) * 0.025, hsl.s, hsl.l * (0.92 + ((leaf.tone * 7.3) % 1) * 0.16));
  // Snow lies in patches on the upward-facing tops of the outer foliage, not on every needle.
  if (snow) c.lerp(SNOW, Math.max(0, Math.min(1, (leaf.n.y - 0.7) / 0.25)) * (((leaf.tone * 31.7) % 1) > 0.42 ? 0.85 : 0.1) * leaf.outer ** 2);
  return c;
}

/** Needle tufts: three thin blades fanning out from one point (pines, spruces). */
export function needleGeometry(leaves, palette, tint, snow, width = 0.07) {
  const pos = new Float32Array(leaves.length * 9 * 3), col = new Float32Array(leaves.length * 9 * 3);
  const colours = palette.map((h) => new THREE.Color(h));
  const light = new THREE.Color(tint.light), shade = new THREE.Color(tint.shade), c = new THREE.Color(), hsl = {};
  const r = new THREE.Vector3(), dir = new THREE.Vector3(), tip = new THREE.Vector3();
  let o = 0;
  const put = (v, k) => { pos[o * 3] = v.x; pos[o * 3 + 1] = v.y; pos[o * 3 + 2] = v.z; col[o * 3] = k.r; col[o * 3 + 1] = k.g; col[o * 3 + 2] = k.b; o++; };
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (const leaf of leaves) {
    r.crossVectors(leaf.f, leaf.n).normalize();
    leafColour(c, leaf, colours, light, shade, snow, hsl);
    const w = leaf.size * width;
    for (const ang of [-0.38, 0, 0.38]) {
      dir.copy(leaf.f).multiplyScalar(Math.cos(ang)).addScaledVector(r, Math.sin(ang));
      tip.copy(leaf.p).addScaledVector(dir, leaf.size).addScaledVector(leaf.n, -leaf.size * 0.08);
      a.copy(leaf.p).addScaledVector(r, -w).addScaledVector(leaf.n, w * 0.5);
      b.copy(leaf.p).addScaledVector(r, w).addScaledVector(leaf.n, w * 0.5);
      put(a, c); put(b, c); put(tip, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Blossoms: five cupped petals round a darker heart (the almond's spring). */
export function flowerGeometry(flowers, colours, heartHex) {
  const pos = new Float32Array(flowers.length * 15 * 3), col = new Float32Array(flowers.length * 15 * 3);
  const petals = colours.map((h) => new THREE.Color(h)), heart = new THREE.Color(heartHex);
  const r = new THREE.Vector3(), C = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
  let o = 0;
  const put = (v, k) => { pos[o * 3] = v.x; pos[o * 3 + 1] = v.y; pos[o * 3 + 2] = v.z; col[o * 3] = k.r; col[o * 3 + 1] = k.g; col[o * 3 + 2] = k.b; o++; };
  const edge = (out, f, ang, s, lift) => out.copy(C).addScaledVector(r, Math.cos(ang) * s).addScaledVector(f.f, Math.sin(ang) * s).addScaledVector(f.n, lift);
  for (const fl of flowers) {
    r.crossVectors(fl.f, fl.n).normalize();
    C.copy(fl.p).addScaledVector(fl.n, 0.01);
    const s = fl.size * 0.5, petal = petals[Math.floor(fl.tone * petals.length) % petals.length], spin = fl.tone * 6.28;
    for (let k = 0; k < 5; k++) {
      const a0 = spin + (k / 5) * Math.PI * 2;
      edge(A, fl, a0 - 0.5, s, s * 0.35);
      edge(B, fl, a0 + 0.5, s, s * 0.35);
      put(C, heart); put(A, petal); put(B, petal);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

export function leafGeometry(leaves, palette, aspect, tint, snow = false) {
  const per = 24;
  const pos = new Float32Array(leaves.length * per * 3), col = new Float32Array(leaves.length * per * 3);
  const colours = palette.map((h) => new THREE.Color(h));
  const light = new THREE.Color(tint.light), shade = new THREE.Color(tint.shade);
  const c = new THREE.Color(), mid = new THREE.Color(), hsl = {};
  const r = new THREE.Vector3();
  const V = Array.from({ length: 8 }, () => new THREE.Vector3());
  const at = (leaf, x, y, z, out) => out.copy(leaf.p).addScaledVector(r, x).addScaledVector(leaf.n, y).addScaledVector(leaf.f, z);
  let o = 0;
  for (const leaf of leaves) {
    r.crossVectors(leaf.f, leaf.n).normalize();
    const L = leaf.size, w = L * aspect * 0.5, fold = w * 0.3;
    const [B, A1, A2, T, A1r, A2r, M1, M2] = V;
    at(leaf, 0, 0, 0, B);
    at(leaf, -w, fold, L * 0.36, A1);
    at(leaf, -w * 0.62, fold * 0.7, L * 0.72, A2);
    at(leaf, 0, -L * 0.1, L, T);
    at(leaf, w, fold, L * 0.36, A1r);
    at(leaf, w * 0.62, fold * 0.7, L * 0.72, A2r);
    at(leaf, 0, -fold * 0.2, L * 0.36, M1);
    at(leaf, 0, -fold * 0.15, L * 0.72, M2);
    leafColour(c, leaf, colours, light, shade, snow, hsl);
    mid.copy(c).multiplyScalar(0.86);
    const tris = [[B, A1, M1], [M1, A1, A2], [M1, A2, M2], [M2, A2, T], [B, M1, A1r], [M1, A2r, A1r], [M1, M2, A2r], [M2, T, A2r]];
    for (const tri of tris) for (const v of tri) {
      pos[o * 3] = v.x; pos[o * 3 + 1] = v.y; pos[o * 3 + 2] = v.z;
      const k = v === M1 || v === M2 || v === B ? mid : c;
      col[o * 3] = k.r; col[o * 3 + 1] = k.g; col[o * 3 + 2] = k.b;
      o++;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Low-poly lumps of shade inside the sprays, so the crown reads full without seeing through it. */
export function coreGeometry(cores, palette, tint, squash = 0.78) {
  const base = new THREE.IcosahedronGeometry(1, 0);
  const bp = base.attributes.position;
  const pos = new Float32Array(cores.length * bp.count * 3), col = new Float32Array(cores.length * bp.count * 3);
  const shade = new THREE.Color(tint.shade), c = new THREE.Color();
  const avg = palette.reduce((sum, h) => sum.add(new THREE.Color(h)), new THREE.Color(0, 0, 0)).multiplyScalar(1 / palette.length);
  let o = 0;
  for (const core of cores) {
    c.copy(avg).lerp(shade, 0.55).multiplyScalar(0.62 + 0.25 * core.outer);
    const sy = squash, rot = core.tone * 6.28, cs = Math.cos(rot), sn = Math.sin(rot);
    for (let i = 0; i < bp.count; i++) {
      const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i);
      pos[o * 3] = core.p.x + (x * cs - z * sn) * core.r;
      pos[o * 3 + 1] = core.p.y + y * core.r * sy;
      pos[o * 3 + 2] = core.p.z + (x * sn + z * cs) * core.r;
      col[o * 3] = c.r; col[o * 3 + 1] = c.g; col[o * 3 + 2] = c.b;
      o++;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Fallen leaves under the crown (autumn). */
function fallenLeaves(crown, palette, random, size, tint) {
  const list = [];
  for (let i = 0; i < 1400; i++) {
    const a = random() * Math.PI * 2, d = Math.sqrt(random()) * crown.reach * 1.05;
    const n = new THREE.Vector3(random() * 0.3 - 0.15, 1, random() * 0.3 - 0.15).normalize();
    const f = new THREE.Vector3(Math.cos(random() * 6.28), 0, Math.sin(random() * 6.28)).addScaledVector(n, -0.0).normalize();
    f.addScaledVector(n, -f.dot(n)).normalize();
    list.push({ p: new THREE.Vector3(crown.c.x * 0.5 + Math.cos(a) * d, 0.02 + random() * 0.012, crown.c.z * 0.5 + Math.sin(a) * d), f, n, size: size * (0.8 + random() * 0.4), outer: 0.85 + random() * 0.15, top: 0.55, tone: random() });
  }
  return leafGeometry(list, palette, 0.7, tint);
}

/**
 * The species as an asset with the plants' contract.
 * @param {{id: string, name: string, description: string}} info
 * @param {GrowthRules} species
 */
export function generativeTree(info, species) {
  const build = ({ season = "summer", seed = 1, rules = {}, uniforms = createSharedUniforms(), own = (x) => x } = {}) => {
    const all = { ...species, ...rules };
    const grown = growTree(all, seed, season);
    const barkMat = own(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0 }));
    const near = [{ geometry: own(branchGeometry(grown.branches, all.bark, all, grown.random)), material: barkMat }];
    const palette = all.palette[season];
    const snow = season === "winter" && Boolean(all.evergreen);
    let leafCount = 0;
    if (palette) {
      const leafMat = own(translucent(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, roughness: 0.7, metalness: 0 }), 0.5, uniforms));
      const blades = grown.leaves.filter((l) => !l.flower), flowers = grown.leaves.filter((l) => l.flower);
      const bladeGeometry = all.leafShape === "needle" ? needleGeometry(blades, palette, all.tint, snow, all.needleWidth) : leafGeometry(blades, palette, all.leafAspect, all.tint, snow);
      near.push({ geometry: own(bladeGeometry), material: leafMat, leaves: true });
      if (flowers.length) near.push({ geometry: own(flowerGeometry(flowers, all.blossom.colours, all.blossom.heart)), material: leafMat, leaves: true });
      if (grown.cores.length) near.push({ geometry: own(coreGeometry(grown.cores, palette, all.tint, all.coreSquash)), material: own(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0 })) });
      leafCount = grown.leaves.length;
      if (season === "autumn") near.push({ geometry: own(fallenLeaves(grown.crown, palette, grown.random, all.leafLength * all.leafSize, all.tint)), material: leafMat, leaves: true, ground: true });
    }
    return { near, far: [], stats: { branches: grown.branches.length, leaves: leafCount }, grown };
  };
  return Object.freeze({ meta: Object.freeze({ ...info, category: "nature", generative: true }), parts: build, species: Object.freeze({ ...species }) });
}
