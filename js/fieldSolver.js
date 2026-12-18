import {
  BOTTLE_COIL_HALF_GAP,
  BOTTLE_COIL_RADIUS,
  BOTTLE_COIL_TUBE_RADIUS,
  CAPACITOR_HALF_DEPTH,
  CAPACITOR_HALF_GAP,
  CAPACITOR_HALF_THICKNESS,
  CAPACITOR_HALF_WIDTH,
  CYL_CAP_HALF_HEIGHT,
  CYL_CAP_INNER_RADIUS,
  CYL_CAP_OUTER_INNER_RADIUS,
  CYL_CAP_OUTER_OUTER_RADIUS,
  FLAT_DISK_HALF_THICKNESS,
  FLAT_DISK_RADIUS,
  TWO_PI,
  WireShape,
} from './physics.js?v=16';

export function buildWirePath(shape) {
  if (shape === WireShape.LOOP) {
    const n = 56;
    const R = 1.32;
    const points = [];
    for (let i = 0; i < n; i++) {
      const th = (TWO_PI * i) / n;
      points.push({ x: R * Math.cos(th), y: 0, z: -R * Math.sin(th) });
    }
    return { points, closed: true, wireRadius: 0.135 };
  }

  if (shape === WireShape.COIL) {
    const n = 260;
    const R = 0.92;
    const height = 3.1;
    const turns = 10;
    const points = [];
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      const th = turns * TWO_PI * f;
      points.push({
        x: R * Math.cos(th),
        y: -height * 0.5 + height * f,
        z: -R * Math.sin(th),
      });
    }
    return { points, closed: false, wireRadius: 0.082 };
  }

  if (shape === WireShape.TOROID) {
    const n = 640;
    const majorR = 1.25;
    const minorR = 0.42;
    const turns = 32;
    const points = [];
    for (let i = 0; i < n; i++) {
      const phi = (TWO_PI * i) / n;
      const psi = turns * phi;
      const rho = majorR + minorR * Math.cos(psi);
      points.push({
        x: rho * Math.cos(phi),
        y: minorR * Math.sin(psi),
        z: -rho * Math.sin(phi),
      });
    }
    return { points, closed: true, wireRadius: 0.036 };
  }

  return null;
}

export function samplePathAt(points, u, closed) {
  const n = points.length;
  const wrapped = ((u % 1) + 1) % 1;
  const maxIdx = closed ? n : n - 1;
  const f = wrapped * maxIdx;
  const i0 = Math.floor(f) % n;
  const i1 = closed ? (i0 + 1) % n : Math.min(n - 1, i0 + 1);
  const frac = f - Math.floor(f);
  const p0 = points[i0];
  const p1 = points[i1];
  const pos = {
    x: p0.x + (p1.x - p0.x) * frac,
    y: p0.y + (p1.y - p0.y) * frac,
    z: p0.z + (p1.z - p0.z) * frac,
  };
  const tx = p1.x - p0.x;
  const ty = p1.y - p0.y;
  const tz = p1.z - p0.z;
  const len = Math.hypot(tx, ty, tz) || 1;
  return {
    pos,
    tangent: { x: tx / len, y: ty / len, z: tz / len },
  };
}

export function buildSegments(points, closed) {
  const n = points.length;
  const count = closed ? n : n - 1;
  const segs = new Array(count);
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    segs[i] = {
      mx: 0.5 * (a.x + b.x),
      my: 0.5 * (a.y + b.y),
      mz: 0.5 * (a.z + b.z),
      dx,
      dy,
      dz,
      len: Math.hypot(dx, dy, dz),
    };
  }
  return segs;
}

export function evaluateUnitB(x, y, z, segs, softSq = 0.025) {
  let bx = 0, by = 0, bz = 0;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const rx = x - s.mx;
    const ry = y - s.my;
    const rz = z - s.mz;
    const d2 = rx * rx + ry * ry + rz * rz + softSq;
    const inv = 1 / (d2 * Math.sqrt(d2));
    bx += (s.dy * rz - s.dz * ry) * inv;
    by += (s.dz * rx - s.dx * rz) * inv;
    bz += (s.dx * ry - s.dy * rx) * inv;
  }
  return { x: bx, y: by, z: bz, mag: Math.hypot(bx, by, bz) };
}

export function evaluateUnitE(x, y, z, segs, softSq = 0.025) {
  let ex = 0, ey = 0, ez = 0;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const rx = x - s.mx;
    const ry = y - s.my;
    const rz = z - s.mz;
    const d2 = rx * rx + ry * ry + rz * rz + softSq;
    const inv = s.len / (d2 * Math.sqrt(d2));
    ex += rx * inv;
    ey += ry * inv;
    ez += rz * inv;
  }
  return { x: ex, y: ey, z: ez, mag: Math.hypot(ex, ey, ez) };
}

export function evaluateUnitV(x, y, z, segs, softSq = 0.025) {
  let v = 0;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const rx = x - s.mx;
    const ry = y - s.my;
    const rz = z - s.mz;
    v += s.len / Math.sqrt(rx * rx + ry * ry + rz * rz + softSq);
  }
  return v;
}

function minDistanceToSegments(x, y, z, segs) {
  let minD2 = Infinity;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const dx = x - s.mx;
    const dy = y - s.my;
    const dz = z - s.mz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < minD2) minD2 = d2;
  }
  return Math.sqrt(minD2);
}

function integrateStreamline(seed, evalFn, stepLen, maxSteps, maxR, maxY, segs, minWireDist, stopNearStart, stopFn = null) {
  const pts = [{ x: seed.x, y: seed.y, z: seed.z, mag: evalFn(seed.x, seed.y, seed.z).mag }];
  let x = seed.x, y = seed.y, z = seed.z;

  for (let step = 0; step < maxSteps; step++) {
    const f1 = evalFn(x, y, z);
    if (f1.mag < 1e-6) break;
    const ux1 = f1.x / f1.mag, uy1 = f1.y / f1.mag, uz1 = f1.z / f1.mag;
    const mx = x + 0.5 * stepLen * ux1;
    const my = y + 0.5 * stepLen * uy1;
    const mz = z + 0.5 * stepLen * uz1;
    const f2 = evalFn(mx, my, mz);
    if (f2.mag < 1e-6) break;
    const ux2 = f2.x / f2.mag, uy2 = f2.y / f2.mag, uz2 = f2.z / f2.mag;

    x += stepLen * ux2;
    y += stepLen * uy2;
    z += stepLen * uz2;

    if (Math.hypot(x, z) > maxR || Math.abs(y) > maxY) break;
    if (minWireDist > 0 && minDistanceToSegments(x, y, z, segs) < minWireDist) break;

    const fEnd = evalFn(x, y, z);
    pts.push({ x, y, z, mag: fEnd.mag });

    if (stopFn && stopFn(x, y, z)) break;

    if (stopNearStart && step > 16) {
      const closeTol = Math.max(stepLen * 1.35, 0.12);
      const distStart = Math.hypot(x - seed.x, y - seed.y, z - seed.z);
      if (distStart < closeTol) {
        pts.push({ x: seed.x, y: seed.y, z: seed.z, mag: pts[0].mag });
        break;
      }
    }
  }
  return pts;
}

function buildBidirectionalLine(seed, evalFn, stepLen, maxSteps, maxR, maxY, segs, minWireDist, stopFn = null) {
  // Trace forward; if it closes into a loop, return directly, otherwise trace backward too and join
  const fwd = integrateStreamline(seed, evalFn, stepLen, maxSteps, maxR, maxY, segs, minWireDist, !stopFn, stopFn);
  const first = fwd[0];
  const last = fwd[fwd.length - 1];
  const closed = !stopFn && fwd.length > 12 && Math.hypot(last.x - first.x, last.y - first.y, last.z - first.z) < stepLen * 1.6;
  if (closed) {
    return { pts: fwd, closed: true };
  }
  const bwd = integrateStreamline(
    seed,
    (px, py, pz) => {
      const f = evalFn(px, py, pz);
      return { x: -f.x, y: -f.y, z: -f.z, mag: f.mag };
    },
    stepLen,
    stopFn ? maxSteps : Math.floor(maxSteps * 0.6),
    maxR,
    maxY,
    segs,
    minWireDist,
    false,
    stopFn
  );
  bwd.reverse();
  bwd.pop();
  return { pts: bwd.concat(fwd), closed: false };
}

function annotateArcLengths(pts) {
  let total = 0;
  pts[0].s = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z);
    pts[i].s = total;
  }
  return total;
}

export function sampleStreamlineAt(line, dist) {
  const pts = line.pts;
  const total = line.totalLen;
  if (total <= 1e-5 || pts.length < 2) return null;
  let target = ((dist % total) + total) % total;

  let lo = 0;
  let hi = pts.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].s <= target) lo = mid;
    else hi = mid;
  }
  const p0 = pts[lo];
  const p1 = pts[lo + 1];
  const segLen = p1.s - p0.s || 1e-5;
  const f = (target - p0.s) / segLen;
  const tx = p1.x - p0.x;
  const ty = p1.y - p0.y;
  const tz = p1.z - p0.z;
  const tLen = Math.hypot(tx, ty, tz) || 1;
  return {
    x: p0.x + tx * f,
    y: p0.y + ty * f,
    z: p0.z + tz * f,
    dx: tx / tLen,
    dy: ty / tLen,
    dz: tz / tLen,
    mag: p0.mag + (p1.mag - p0.mag) * f,
    normMag: p0.normMag !== undefined ? p0.normMag + (p1.normMag - p0.normMag) * f : 0,
  };
}

function normalizeFieldLines(lines) {
  let minLog = Infinity, maxLog = -Infinity;
  for (const line of lines) {
    for (const p of line.pts) {
      const lm = Math.log1p(p.mag);
      if (lm < minLog) minLog = lm;
      if (lm > maxLog) maxLog = lm;
    }
  }
  const span = Math.max(1e-4, maxLog - minLog);
  for (const line of lines) {
    for (const p of line.pts) {
      p.normMag = Math.max(0, Math.min(1, (Math.log1p(p.mag) - minLog) / span));
    }
  }
}

function normalizeGridItems(arr) {
  let minL = Infinity, maxL = -Infinity;
  for (const item of arr) {
    const lm = Math.log1p(item.mag);
    if (lm < minL) minL = lm;
    if (lm > maxL) maxL = lm;
  }
  const span = Math.max(1e-4, maxL - minL);
  for (const item of arr) {
    item.normMag = Math.max(0, Math.min(1, (Math.log1p(item.mag) - minL) / span));
  }
}

function extractContourSegments(grid, rVals, yVals, threshold) {
  const nr = rVals.length;
  const ny = yVals.length;
  const segs = [];

  const interp = (r0, y0, v0, r1, y1, v1) => {
    const denom = v1 - v0;
    const t = Math.abs(denom) < 1e-6 ? 0.5 : (threshold - v0) / denom;
    return {
      r: r0 + (r1 - r0) * t,
      y: y0 + (y1 - y0) * t,
    };
  };

  for (let iy = 0; iy < ny - 1; iy++) {
    for (let ir = 0; ir < nr - 1; ir++) {
      const v00 = grid[iy * nr + ir];
      const v10 = grid[iy * nr + (ir + 1)];
      const v11 = grid[(iy + 1) * nr + (ir + 1)];
      const v01 = grid[(iy + 1) * nr + ir];

      const b0 = v00 >= threshold ? 1 : 0;
      const b1 = v10 >= threshold ? 2 : 0;
      const b2 = v11 >= threshold ? 4 : 0;
      const b3 = v01 >= threshold ? 8 : 0;
      const code = b0 | b1 | b2 | b3;
      if (code === 0 || code === 15) continue;

      const r0 = rVals[ir], r1 = rVals[ir + 1];
      const y0 = yVals[iy], y1 = yVals[iy + 1];

      const pts = [];
      if ((b0 !== 0) !== (b1 !== 0)) pts.push(interp(r0, y0, v00, r1, y0, v10)); // bottom
      if ((b1 !== 0) !== (b2 !== 0)) pts.push(interp(r1, y0, v10, r1, y1, v11)); // right
      if ((b2 !== 0) !== (b3 !== 0)) pts.push(interp(r1, y1, v11, r0, y1, v01)); // top
      if ((b3 !== 0) !== (b0 !== 0)) pts.push(interp(r0, y1, v01, r0, y0, v00)); // left

      if (pts.length >= 2) {
        segs.push({ r0: pts[0].r, y0: pts[0].y, r1: pts[1].r, y1: pts[1].y });
      }
      if (pts.length === 4) {
        segs.push({ r0: pts[2].r, y0: pts[2].y, r1: pts[3].r, y1: pts[3].y });
      }
    }
  }
  return segs;
}

/**
 * Computes cached 3D streamlines, arrow grid points, and revolved isosurface contours
 * for Loop and Coil shapes.
 */
export function buildCurvedShapeFieldData(shape, densityScale, currentMagNorm, volumeScale = 1.0) {
  const pathInfo = buildWirePath(shape);
  if (!pathInfo) return null;

  const { points, closed, wireRadius } = pathInfo;
  const segs = buildSegments(points, closed);
  const density = Math.max(0.5, Math.min(2.5, densityScale));
  const vol = Math.max(1.0, Math.min(2.5, volumeScale));

  const evalB = (x, y, z) => evaluateUnitB(x, y, z, segs, shape === WireShape.TOROID ? 0.012 : 0.025);
  const evalE = (x, y, z) => evaluateUnitE(x, y, z, segs, 0.025);

  // 1. Magnetic Streamlines
  const bLines = [];
  const numAz = Math.max(4, Math.min(10, Math.round(6 * (0.65 + 0.35 * density))));
  if (shape === WireShape.TOROID) {
    // Coaxial closed toroidal core loops strictly confined inside the windings (B ~ 1/r)
    const coreSeeds = [
      { r: 0.97, y: 0 },
      { r: 1.11, y: 0 },
      { r: 1.25, y: 0 },
      { r: 1.39, y: 0 },
      { r: 1.53, y: 0 },
      { r: 1.15, y: 0.17 },
      { r: 1.35, y: 0.17 },
      { r: 1.15, y: -0.17 },
      { r: 1.35, y: -0.17 },
    ];
    const segsRing = 96;
    for (const cs of coreSeeds) {
      const mag = 1.25 / cs.r;
      const normMag = Math.max(0.55, Math.min(1.0, 0.97 / cs.r));
      const pts = [];
      for (let k = 0; k <= segsRing; k++) {
        const theta = (TWO_PI * k) / segsRing;
        pts.push({
          x: cs.r * Math.cos(theta),
          y: cs.y,
          z: cs.r * Math.sin(theta),
          mag,
          normMag,
        });
      }
      bLines.push({
        pts,
        closed: true,
        totalLen: annotateArcLengths(pts),
        inPlane2D: Math.abs(cs.y) < 1e-4,
      });
    }
  } else {
    const bRadiiSeeds = shape === WireShape.LOOP
      ? [0.06, 0.12, 0.22, 0.40, 0.64, 0.92]
      : [0.08, 0.15, 0.32, 0.62];

    const bMaxSteps = Math.round(165 * vol * 1.45);
    const bMaxR = 4.0 * vol;
    const bMaxY = 3.6 * vol;
    for (const rs of bRadiiSeeds) {
      for (let ai = 0; ai < numAz; ai++) {
        const phi = (TWO_PI * ai) / numAz;
        const seed = { x: rs * Math.cos(phi), y: 0, z: -rs * Math.sin(phi) };
        const line = buildBidirectionalLine(seed, evalB, 0.11, bMaxSteps, bMaxR, bMaxY, segs, wireRadius * 0.9);
        if (line.pts.length >= 6) {
          line.totalLen = annotateArcLengths(line.pts);
          line.inPlane2D = Math.abs(Math.sin(phi)) < 1e-4;
          bLines.push(line);
        }
      }
    }
    const axisLine = buildBidirectionalLine({ x: 0, y: 0, z: 0 }, evalB, 0.11, bMaxSteps, bMaxR, bMaxY, segs, wireRadius * 0.9);
    if (axisLine.pts.length >= 6) {
      axisLine.totalLen = annotateArcLengths(axisLine.pts);
      axisLine.inPlane2D = true;
      bLines.push(axisLine);
    }
  }

  // 2. Electric Streamlines
  const eLines = [];
  const eAz = Math.max(8, Math.min(24, Math.round(12 * (0.6 + 0.4 * density))));
  const eMaxR = 2.6 * vol;
  const eMaxY = 2.25 * vol;
  if (shape === WireShape.TOROID) {
    const majorR = 1.25;
    const minorR = 0.42;
    const poloidalAngles = [-1.25, -0.4, 0, 0.4, 1.25, Math.PI];
    for (let ai = 0; ai < eAz; ai++) {
      const phi = (TWO_PI * ai) / eAz;
      const cx = Math.cos(phi), sz = -Math.sin(phi);
      for (const alpha of poloidalAngles) {
        const rr = majorR + (minorR + wireRadius + 0.08) * Math.cos(alpha);
        const yy = (minorR + wireRadius + 0.08) * Math.sin(alpha);
        const seed = { x: rr * cx, y: yy, z: rr * sz };
        const pts = integrateStreamline(seed, evalE, 0.11, Math.round(18 * vol), eMaxR, eMaxY, segs, wireRadius * 0.95, false);
        if (pts.length >= 4) {
          const totalLen = annotateArcLengths(pts);
          const inPlane2D = Math.abs(alpha) < 1e-4 || Math.abs(Math.abs(alpha) - Math.PI) < 1e-4;
          eLines.push({ pts, closed: false, totalLen, inPlane2D });
        }
      }
    }
  } else if (shape === WireShape.LOOP) {
    const R = 1.32;
    const loopEAz = Math.max(12, Math.min(36, Math.round(eAz * 1.5)));
    const poloidalAngles = density >= 1.6 ? [-2.2, -1.1, 0, 1.1, 2.2, Math.PI] : [-1.8, -0.6, 0.6, 1.8, Math.PI];
    for (let ai = 0; ai < loopEAz; ai++) {
      const phi = (TWO_PI * ai) / loopEAz;
      const cx = Math.cos(phi), sz = -Math.sin(phi);
      for (const alpha of poloidalAngles) {
        const rr = R + (wireRadius + 0.08) * Math.cos(alpha);
        const yy = (wireRadius + 0.08) * Math.sin(alpha);
        const seed = { x: rr * cx, y: yy, z: rr * sz };
        const pts = integrateStreamline(seed, evalE, 0.11, Math.round(22 * vol), eMaxR, eMaxY, segs, wireRadius * 0.95, false);
        if (pts.length >= 4) {
          const totalLen = annotateArcLengths(pts);
          eLines.push({ pts, closed: false, totalLen, inPlane2D: Math.abs(Math.sin(phi)) < 1e-4 });
        }
      }
    }
  } else {
    // Coil: seed outward from 6 axial levels along the 10-turn coil
    const seedLevels = 6;
    const stepPts = Math.floor(points.length / seedLevels);
    for (let ti = 0; ti < seedLevels; ti++) {
      const baseIdx = Math.min(points.length - 1, Math.floor((ti + 0.5) * stepPts));
      const pTurn = points[baseIdx];
      const rad = Math.hypot(pTurn.x, pTurn.z) || 1;
      for (let ai = 0; ai < eAz; ai++) {
        const phi = (TWO_PI * ai) / eAz;
        const ux = Math.cos(phi), uz = -Math.sin(phi);
        const seed = { x: (rad + wireRadius + 0.10) * ux, y: pTurn.y, z: (rad + wireRadius + 0.10) * uz };
        const pts = integrateStreamline(seed, evalE, 0.11, Math.round(18 * vol), eMaxR, eMaxY, segs, wireRadius * 0.95, false);
        if (pts.length >= 4) {
          const totalLen = annotateArcLengths(pts);
          eLines.push({ pts, closed: false, totalLen, inPlane2D: Math.abs(Math.sin(phi)) < 1e-4 });
        }
      }
    }
  }

  if (shape !== WireShape.TOROID) {
    normalizeFieldLines(bLines);
  }
  normalizeFieldLines(eLines);

  // 3. 3D Vector Arrow Grid points
  const gridYCount = Math.max(3, Math.min(7, Math.round(4 * density)));
  const gridRCount = Math.max(2, Math.min(5, Math.round(3 * density)));
  const gridAzCount = Math.max(6, Math.min(12, Math.round(8 * (0.65 + 0.35 * density))));
  const yMaxGrid = shape === WireShape.COIL ? 1.85 : 1.45;
  const rGridMax = shape === WireShape.COIL ? 1.75 : 2.05;

  const bGrid = [];
  const eGrid = [];
  for (let iy = 0; iy < gridYCount; iy++) {
    const y = -yMaxGrid + (2 * yMaxGrid * iy) / Math.max(1, gridYCount - 1);
    for (let ir = 0; ir < gridRCount; ir++) {
      const r = (rGridMax * ir) / Math.max(1, gridRCount - 1);
      const azCount = r < 0.1 ? 1 : gridAzCount;
      for (let ia = 0; ia < azCount; ia++) {
        const phi = (TWO_PI * ia) / azCount + (iy % 2) * (Math.PI / azCount);
        const x = r * Math.cos(phi);
        const z = -r * Math.sin(phi);
        if (minDistanceToSegments(x, y, z, segs) < wireRadius + 0.16) continue;

        const b = evalB(x, y, z);
        if (b.mag > 1e-5) {
          bGrid.push({ x, y, z, dx: b.x / b.mag, dy: b.y / b.mag, dz: b.z / b.mag, mag: b.mag });
        }
        const e = evalE(x, y, z);
        if (e.mag > 1e-5) {
          eGrid.push({ x, y, z, dx: e.x / e.mag, dy: e.y / e.mag, dz: e.z / e.mag, mag: e.mag });
        }
      }
    }
  }
  normalizeGridItems(bGrid);
  normalizeGridItems(eGrid);

  // 4. Magnitude Isosurface Contours in (r, y) meridian plane
  const nr = 26, ny = 34;
  const rMaxIso = 2.35, yMaxIso = 2.15;
  const rVals = Array.from({ length: nr }, (_, i) => (rMaxIso * i) / (nr - 1));
  const yVals = Array.from({ length: ny }, (_, j) => -yMaxIso + (2 * yMaxIso * j) / (ny - 1));

  const buildIsoContours = (isMagnetic) => {
    const grid = new Float32Array(nr * ny);
    let minV = Infinity, maxV = -Infinity;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nr; i++) {
        const r = rVals[i], y = yVals[j];
        // Sample average over 2 azimuths for clean axisymmetric shell on Coil as well
        const fA = isMagnetic ? evalB(r, y, 0) : evalE(r, y, 0);
        const fB = shape === WireShape.COIL
          ? (isMagnetic ? evalB(0, y, r) : evalE(0, y, r))
          : fA;
        const mag = 0.5 * (fA.mag + fB.mag);
        const v = Math.log1p(mag);
        grid[j * nr + i] = v;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
    }

    const effectiveD = isMagnetic
      ? Math.max(0.45, Math.min(2.8, density * (0.5 + 1.0 * currentMagNorm)))
      : density;
    const shellCount = Math.max(2, Math.min(7, Math.round(3 * effectiveD)));
    const shells = [];
    for (let k = 0; k < shellCount; k++) {
      const norm = (k + 0.35) / (shellCount + 0.15);
      const frac = 0.14 + 0.72 * norm;
      const threshold = minV + (maxV - minV) * frac;
      const contourSegs = extractContourSegments(grid, rVals, yVals, threshold);
      if (contourSegs.length > 0) {
        shells.push({ magNorm: k / Math.max(1, shellCount - 1), contourSegs });
      }
    }
    return shells;
  };

  const buildVContours = () => {
    const grid = new Float32Array(nr * ny);
    let minV = Infinity, maxV = -Infinity;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nr; i++) {
        const r = rVals[i], y = yVals[j];
        const vA = evaluateUnitV(r, y, 0, segs, 0.025);
        const vB = shape === WireShape.COIL
          ? evaluateUnitV(0, y, r, segs, 0.025)
          : shape === WireShape.TOROID
            ? evaluateUnitV(r * Math.cos(Math.PI / 32), y, -r * Math.sin(Math.PI / 32), segs, 0.025)
            : vA;
        const v = Math.log1p(0.5 * (vA + vB));
        grid[j * nr + i] = v;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
    }
    const shellCount = Math.max(2, Math.min(7, Math.round(3 * density)));
    const shells = [];
    for (let k = 0; k < shellCount; k++) {
      const norm = (k + 0.35) / (shellCount + 0.15);
      const threshold = minV + (maxV - minV) * (0.14 + 0.72 * norm);
      const contourSegs = extractContourSegments(grid, rVals, yVals, threshold);
      if (contourSegs.length > 0) {
        shells.push({ magNorm: 0.35 + 0.65 * (k / Math.max(1, shellCount - 1)), contourSegs });
      }
    }
    return shells;
  };

  return {
    pathInfo,
    bLines,
    eLines,
    bGrid,
    eGrid,
    bIsoshells: buildIsoContours(true),
    eIsoshells: buildIsoContours(false),
    vIsoshells: buildVContours(),
  };
}

export const TWO_CHARGE_SEPARATION = 1.05;
export const TWO_CHARGE_RADIUS = 0.2;

export function buildTwoChargesFieldData(pairType, densityScale, volumeScale = 1.0) {
  const sep = TWO_CHARGE_SEPARATION;
  const q1 = pairType.q1;
  const q2 = pairType.q2;
  const density = Math.max(0.5, Math.min(2.5, densityScale));
  const vol = Math.max(1.0, Math.min(2.5, volumeScale));

  const evalE = (x, y, z) => {
    const dx1 = x + sep;
    const d1Sq = dx1 * dx1 + y * y + z * z + 0.015;
    const inv1 = q1 / (d1Sq * Math.sqrt(d1Sq));
    const dx2 = x - sep;
    const d2Sq = dx2 * dx2 + y * y + z * z + 0.015;
    const inv2 = q2 / (d2Sq * Math.sqrt(d2Sq));
    const ex = dx1 * inv1 + dx2 * inv2;
    const ey = y * inv1 + y * inv2;
    const ez = z * inv1 + z * inv2;
    return { x: ex, y: ey, z: ez, mag: Math.hypot(ex, ey, ez) };
  };

  const traceChargeLine = (seed, dirSign) => {
    const stepLen = 0.075;
    const maxSteps = Math.round(95 * vol);
    const stopR = TWO_CHARGE_RADIUS * 1.02;
    const pts = [{ x: seed.x, y: seed.y, z: seed.z, mag: evalE(seed.x, seed.y, seed.z).mag }];
    let x = seed.x, y = seed.y, z = seed.z;

    for (let step = 0; step < maxSteps; step++) {
      const f1 = evalE(x, y, z);
      if (f1.mag < 1e-4) break;
      const ux1 = (f1.x / f1.mag) * dirSign;
      const uy1 = (f1.y / f1.mag) * dirSign;
      const uz1 = (f1.z / f1.mag) * dirSign;
      const mx = x + 0.5 * stepLen * ux1;
      const my = y + 0.5 * stepLen * uy1;
      const mz = z + 0.5 * stepLen * uz1;
      const f2 = evalE(mx, my, mz);
      if (f2.mag < 1e-4) break;
      const ux2 = (f2.x / f2.mag) * dirSign;
      const uy2 = (f2.y / f2.mag) * dirSign;
      const uz2 = (f2.z / f2.mag) * dirSign;

      x += stepLen * ux2;
      y += stepLen * uy2;
      z += stepLen * uz2;

      if (Math.abs(x) > 2.65 * vol || Math.hypot(y, z) > 2.35 * vol) break;
      const mag = evalE(x, y, z).mag;
      pts.push({ x, y, z, mag });
      if (step > 2 && (Math.hypot(x + sep, y, z) < stopR || Math.hypot(x - sep, y, z) < stopR)) {
        break;
      }
    }
    if (dirSign < 0) pts.reverse();
    return pts;
  };

  // 1. Electric Streamlines
  const eLines = [];
  const numAz = Math.max(8, Math.min(20, Math.round(12 * (0.65 + 0.35 * density))));
  const seedR = TWO_CHARGE_RADIUS + 0.035;

  const pushShellLines = (cx, polarAngles, axisDir, traceSign) => {
    for (let ai = 0; ai < numAz; ai++) {
      const phi = (TWO_PI * ai) / numAz;
      const cy = Math.cos(phi);
      const sz = Math.sin(phi);
      for (const alpha of polarAngles) {
        const sinA = Math.sin(alpha);
        const seed = {
          x: cx + axisDir * seedR * Math.cos(alpha),
          y: seedR * sinA * cy,
          z: seedR * sinA * sz,
        };
        const pts = traceChargeLine(seed, traceSign);
        if (pts.length >= 4) {
          eLines.push({ pts, closed: false, totalLen: annotateArcLengths(pts), inPlane2D: Math.abs(Math.sin(phi)) < 1e-4 });
        }
      }
    }
  };

  if (q1 !== q2) {
    const fwdAngles = density >= 1.5
      ? [0.28, 0.54, 0.84, 1.18, 1.58, 2.08, 2.64]
      : density <= 0.7
        ? [0.42, 1.05, 1.85]
        : [0.30, 0.72, 1.18, 1.68, 2.35];
    pushShellLines(-sep, fwdAngles, 1, 1);
    const outerNegAngles = density >= 1.5 ? [0.34, 0.86, 1.38] : [0.40, 1.02];
    pushShellLines(sep, outerNegAngles, 1, -1);
  } else {
    const angles = density >= 1.5
      ? [0.34, 0.78, 1.25, 1.78, 2.35, 2.82]
      : density <= 0.7
        ? [0.48, 1.35, 2.35]
        : [0.38, 0.92, 1.55, 2.25, 2.78];
    pushShellLines(-sep, angles, 1, q1);
    pushShellLines(sep, angles, -1, q2);
  }
  normalizeFieldLines(eLines);

  // 2. Electric Grid
  const eGrid = [];
  const xCount = Math.max(4, Math.min(7, Math.round(4.5 * density)));
  const rCount = Math.max(2, Math.min(4, Math.round(2.5 * density)));
  for (let ix = 0; ix < xCount; ix++) {
    const x = -2.0 + (4.0 * ix) / (xCount - 1);
    for (let ir = 0; ir < rCount; ir++) {
      const r = 0.35 + (1.45 * ir) / Math.max(1, rCount - 1);
      for (let ia = 0; ia < numAz; ia++) {
        const phi = (TWO_PI * ia) / numAz + (ix % 2) * (Math.PI / numAz);
        const y = r * Math.cos(phi);
        const z = r * Math.sin(phi);
        if (Math.hypot(x + sep, y, z) < 0.36 || Math.hypot(x - sep, y, z) < 0.36) continue;
        const e = evalE(x, y, z);
        if (e.mag > 1e-4) {
          eGrid.push({ x, y, z, dx: e.x / e.mag, dy: e.y / e.mag, dz: e.z / e.mag, mag: e.mag });
        }
      }
    }
  }
  normalizeGridItems(eGrid);

  // 3. Revolved |E| = const Magnitude Isosurfaces (in (r_perp, x_along) meridian plane)
  const nr = 32;
  const nx = 44;
  const rMax = 2.25;
  const xMax = 2.45;
  const rVals = Array.from({ length: nr }, (_, i) => (rMax * i) / (nr - 1));
  const xVals = Array.from({ length: nx }, (_, j) => -xMax + (2 * xMax * j) / (nx - 1));
  const isoGrid = new Float32Array(nr * nx);
  let minV = Infinity, maxV = -Infinity;
  for (let j = 0; j < nx; j++) {
    for (let i = 0; i < nr; i++) {
      const v = Math.log1p(evalE(xVals[j], rVals[i], 0).mag);
      isoGrid[j * nr + i] = v;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
  }

  const shellCount = Math.max(2, Math.min(7, Math.round(3 * density)));
  const eIsoshells = [];
  for (let k = 0; k < shellCount; k++) {
    const norm = (k + 0.35) / (shellCount + 0.15);
    const threshold = minV + (maxV - minV) * (0.14 + 0.68 * norm);
    const contourSegs = extractContourSegments(isoGrid, rVals, xVals, threshold);
    if (contourSegs.length > 0) {
      eIsoshells.push({ magNorm: k / Math.max(1, shellCount - 1), contourSegs });
    }
  }

  // 4. Revolved V = const Equipotential Surfaces in (r_perp, x_along) meridian plane
  const vGrid = new Float32Array(nr * nx);
  for (let j = 0; j < nx; j++) {
    for (let i = 0; i < nr; i++) {
      const x = xVals[j], r = rVals[i];
      const d1 = Math.sqrt((x + sep) * (x + sep) + r * r + 0.015);
      const d2 = Math.sqrt((x - sep) * (x - sep) + r * r + 0.015);
      vGrid[j * nr + i] = q1 / d1 + q2 / d2;
    }
  }

  const vIsoshells = [];
  if (q1 !== q2) {
    const halfCount = Math.max(1, Math.min(3, Math.round(density)));
    const posVals = halfCount === 1
      ? [0.78]
      : halfCount === 2
        ? [0.48, 1.32]
        : [0.36, 0.88, 1.65];
    const entries = [{ threshold: 0, signedNorm: 0 }];
    posVals.forEach((val, idx) => {
      const strength = 0.4 + 0.6 * (idx / Math.max(1, posVals.length - 1));
      entries.push({ threshold: val, signedNorm: strength });
      entries.push({ threshold: -val, signedNorm: -strength });
    });
    for (const ent of entries) {
      const contourSegs = extractContourSegments(vGrid, rVals, xVals, ent.threshold);
      if (contourSegs.length > 0) {
        vIsoshells.push({ signedNorm: ent.signedNorm, contourSegs });
      }
    }
  } else {
    for (let k = 0; k < shellCount; k++) {
      const t = k / Math.max(1, shellCount - 1);
      const absV = 0.82 + (3.15 - 0.82) * t;
      const contourSegs = extractContourSegments(vGrid, rVals, xVals, q1 * absV);
      if (contourSegs.length > 0) {
        vIsoshells.push({ signedNorm: q1 * (0.35 + 0.65 * t), contourSegs });
      }
    }
  }

  return { eLines, eGrid, eIsoshells, vIsoshells };
}

export const BAR_MAGNET_WIDTH = 0.56;
export const BAR_MAGNET_HEIGHT = 2.4;
export const BAR_MAGNET_DEPTH = 0.34;

let cachedBarMagnetSegs = null;

function getBarMagnetSegments() {
  if (cachedBarMagnetSegs) return cachedBarMagnetSegs;
  // Model uniformly magnetized rectangular bar via closed rectangular azimuthal current loops strictly inside the magnet
  const rings = 26;
  const rx = BAR_MAGNET_WIDTH * 0.5 - 0.05;
  const rz = BAR_MAGNET_DEPTH * 0.5 - 0.04;
  const hSol = BAR_MAGNET_HEIGHT - 0.12;
  const subPts = [
    [rx, 0], [rx, -rz], [0, -rz], [-rx, -rz],
    [-rx, 0], [-rx, rz], [0, rz], [rx, rz],
  ];
  const segs = [];
  for (let ri = 0; ri < rings; ri++) {
    const y = -hSol * 0.5 + (hSol * ri) / (rings - 1);
    for (let ai = 0; ai < subPts.length; ai++) {
      const [p0x, p0z] = subPts[ai];
      const [p1x, p1z] = subPts[(ai + 1) % subPts.length];
      const dx = p1x - p0x;
      const dz = p1z - p0z;
      segs.push({
        mx: 0.5 * (p0x + p1x),
        my: y,
        mz: 0.5 * (p0z + p1z),
        dx,
        dy: 0,
        dz,
        len: Math.hypot(dx, dz),
      });
    }
  }
  cachedBarMagnetSegs = segs;
  return segs;
}

export function evaluateBarMagnetB(x, y, z, orientationSign = 1) {
  const segs = getBarMagnetSegments();
  const f = evaluateUnitB(x, y, z, segs, 0.015);
  return {
    x: f.x * orientationSign,
    y: f.y * orientationSign,
    z: f.z * orientationSign,
    mag: f.mag,
  };
}

export function buildBarMagnetFieldData(densityScale, volumeScale = 1.0) {
  const density = Math.max(0.5, Math.min(2.5, densityScale));
  const vol = Math.max(1.0, Math.min(2.5, volumeScale));
  const segs = getBarMagnetSegments();
  const evalB = (x, y, z) => evaluateUnitB(x, y, z, segs, 0.015);

  const halfW = BAR_MAGNET_WIDTH * 0.5 + 0.01;
  const halfH = BAR_MAGNET_HEIGHT * 0.5 + 0.01;
  const halfD = BAR_MAGNET_DEPTH * 0.5 + 0.01;
  const insideMagnet = (x, y, z) => Math.abs(x) < halfW && Math.abs(y) < halfH && Math.abs(z) < halfD;

  const bLines = [];
  const numAz = 6;
  const sideRadii = [1.02, 1.52, 2.02, 2.74, 3.46, 4.18, 4.90];

  const maxSteps = Math.round(220 * vol * 1.45);
  const maxR = 4.2 * vol;
  const maxY = 3.5 * vol;

  // Clean 3D closed dipole loops exiting top N (+Y), arching widely around magnet, and entering bottom S (-Y)
  for (const rs of sideRadii) {
    for (let ai = 0; ai < numAz; ai++) {
      const phi = (TWO_PI * ai) / numAz;
      const seed = { x: rs * Math.cos(phi), y: 0, z: -rs * Math.sin(phi) };
      const line = buildBidirectionalLine(seed, evalB, 0.085, maxSteps, maxR, maxY, segs, 0, insideMagnet);
      if (line.pts.length >= 6) {
        line.totalLen = annotateArcLengths(line.pts);
        line.inPlane2D = Math.abs(Math.sin(phi)) < 1e-4;
        bLines.push(line);
      }
    }
  }

  // Symmetric polar axis & tight inner polar plumes exiting top N and entering bottom S
  const poleAz = 4;
  const poleSteps = Math.round(15 * vol);
  for (let ai = 0; ai < poleAz; ai++) {
    const phi = (TWO_PI * ai) / poleAz;
    const inPlane2D = Math.abs(Math.sin(phi)) < 1e-4;
    const pr = 0.11;
    const seedN = { x: pr * Math.cos(phi), y: halfH + 0.04, z: -pr * Math.sin(phi) };
    const ptsN = integrateStreamline(seedN, evalB, 0.085, poleSteps, maxR, maxY, segs, 0, false, insideMagnet);
    if (ptsN.length >= 4) {
      bLines.push({ pts: ptsN, closed: false, totalLen: annotateArcLengths(ptsN), inPlane2D });
    }

    const seedS = { x: pr * Math.cos(phi), y: -(halfH + 0.04), z: -pr * Math.sin(phi) };
    const ptsS = integrateStreamline(
      seedS,
      (px, py, pz) => {
        const f = evalB(px, py, pz);
        return { x: -f.x, y: -f.y, z: -f.z, mag: f.mag };
      },
      0.085,
      poleSteps,
      maxR,
      maxY,
      segs,
      0,
      false,
      insideMagnet
    );
    ptsS.reverse();
    if (ptsS.length >= 4) {
      bLines.push({ pts: ptsS, closed: false, totalLen: annotateArcLengths(ptsS), inPlane2D });
    }
  }

  // Central polar axis exiting N and entering S
  const axisSteps = Math.round(13 * vol);
  const axisN = integrateStreamline({ x: 0, y: halfH + 0.04, z: 0 }, evalB, 0.085, axisSteps, maxR, maxY, segs, 0, false, insideMagnet);
  if (axisN.length >= 4) bLines.push({ pts: axisN, closed: false, totalLen: annotateArcLengths(axisN), inPlane2D: true });

  const axisS = integrateStreamline(
    { x: 0, y: -(halfH + 0.04), z: 0 },
    (px, py, pz) => {
      const f = evalB(px, py, pz);
      return { x: -f.x, y: -f.y, z: -f.z, mag: f.mag };
    },
    0.085,
    axisSteps,
    maxR,
    maxY,
    segs,
    0,
    false,
    insideMagnet
  );
  axisS.reverse();
  if (axisS.length >= 4) bLines.push({ pts: axisS, closed: false, totalLen: annotateArcLengths(axisS), inPlane2D: true });

  normalizeFieldLines(bLines);
  return { bLines, eLines: [], bGrid: [], eGrid: [], bIsoshells: [], eIsoshells: [], vIsoshells: [] };
}

let cachedMagneticBottleSegs = null;

function getMagneticBottleSegments() {
  if (cachedMagneticBottleSegs) return cachedMagneticBottleSegs;
  const R = BOTTLE_COIL_RADIUS;
  const H = BOTTLE_COIL_HALF_GAP;
  const nPhi = 36;
  const segs = [];
  for (const yc of [-H, H]) {
    for (let i = 0; i < nPhi; i++) {
      const a0 = (TWO_PI * i) / nPhi;
      const a1 = (TWO_PI * (i + 1)) / nPhi;
      const p0x = R * Math.cos(a0);
      const p0z = -R * Math.sin(a0);
      const p1x = R * Math.cos(a1);
      const p1z = -R * Math.sin(a1);
      const dx = p1x - p0x;
      const dz = p1z - p0z;
      segs.push({
        mx: 0.5 * (p0x + p1x),
        my: yc,
        mz: 0.5 * (p0z + p1z),
        dx,
        dy: 0,
        dz,
        len: Math.hypot(dx, dz),
      });
    }
  }
  cachedMagneticBottleSegs = segs;
  return segs;
}

export function evaluateMagneticBottleB(x, y, z, orientationSign = 1) {
  const segs = getMagneticBottleSegments();
  const f = evaluateUnitB(x, y, z, segs, 0.018);
  const scale = orientationSign * 1.45;
  return {
    x: f.x * scale,
    y: f.y * scale,
    z: f.z * scale,
    mag: f.mag * 1.45,
  };
}

export function buildMagneticBottleFieldData(volumeScale = 2.5) {
  const vol = Math.max(1.0, Math.min(2.5, volumeScale));
  const segs = getMagneticBottleSegments();
  const evalB = (x, y, z) => evaluateUnitB(x, y, z, segs, 0.018);

  const R = BOTTLE_COIL_RADIUS;
  const H = BOTTLE_COIL_HALF_GAP;
  const stopDist = BOTTLE_COIL_TUBE_RADIUS + 0.025;
  const insideBottleCoils = (x, y, z) => {
    const rho = Math.hypot(x, z);
    return Math.hypot(rho - R, Math.abs(y) - H) < stopDist;
  };

  const bLines = [];
  const numAz = 8;
  const bellyRadii = [0.26, 0.54, 0.84, 1.16, 1.48];
  const maxSteps = Math.round(280 * vol * 1.45);
  const maxR = 4.2 * vol;
  const maxY = 4.4 * vol;

  for (const rs of bellyRadii) {
    for (let ai = 0; ai < numAz; ai++) {
      const phi = (TWO_PI * ai) / numAz;
      const inPlane2D = Math.abs(Math.sin(phi)) < 1e-4;
      const seed = { x: rs * Math.cos(phi), y: 0, z: -rs * Math.sin(phi) };
      const line = buildBidirectionalLine(seed, evalB, 0.085, maxSteps, maxR, maxY, segs, 0, insideBottleCoils);
      if (line.pts.length >= 6) {
        line.totalLen = annotateArcLengths(line.pts);
        line.inPlane2D = inPlane2D;
        bLines.push(line);
      }
    }
  }

  // Central axis streamline along Y passing cleanly through both mirror throats
  const axisLine = buildBidirectionalLine({ x: 0, y: 0, z: 0 }, evalB, 0.085, Math.round(62 * vol), maxR, maxY, segs, 0, insideBottleCoils);
  if (axisLine.pts.length >= 6) {
    axisLine.totalLen = annotateArcLengths(axisLine.pts);
    axisLine.inPlane2D = true;
    bLines.push(axisLine);
  }

  // Trace the symmetric magnetic flux containment envelope connecting the two mirror throats
  const rThroat = R - BOTTLE_COIL_TUBE_RADIUS - 0.015;
  const halfPts = [{ r: rThroat, y: H }];
  let rx = rThroat;
  let ry = H;
  const surfStep = 0.065;
  for (let s = 0; s < 75; s++) {
    const f1 = evalB(rx, ry, 0);
    if (f1.mag < 1e-6) break;
    const bx1 = -f1.x / f1.mag;
    const by1 = -f1.y / f1.mag;
    const mx = rx + 0.5 * surfStep * bx1;
    const my = ry + 0.5 * surfStep * by1;
    const f2 = evalB(mx, my, 0);
    if (f2.mag < 1e-6) break;
    const bx2 = -f2.x / f2.mag;
    const by2 = -f2.y / f2.mag;
    const nx = rx + surfStep * bx2;
    const ny = ry + surfStep * by2;
    if (ny <= 0) {
      const denom = ry - ny;
      const frac = denom > 1e-6 ? ry / denom : 0.5;
      halfPts.push({ r: rx + frac * (nx - rx), y: 0 });
      break;
    }
    rx = nx;
    ry = ny;
    halfPts.push({ r: rx, y: ry });
  }
  const fullPts = [];
  for (let i = 0; i < halfPts.length - 1; i++) {
    fullPts.push({ r: halfPts[i].r, y: -halfPts[i].y });
  }
  for (let i = halfPts.length - 1; i >= 0; i--) {
    fullPts.push(halfPts[i]);
  }
  const bottleSurfaceSegs = [];
  for (let i = 0; i < fullPts.length - 1; i++) {
    bottleSurfaceSegs.push({
      r0: fullPts[i].r,
      y0: fullPts[i].y,
      r1: fullPts[i + 1].r,
      y1: fullPts[i + 1].y,
    });
  }

  normalizeFieldLines(bLines);
  return { bLines, eLines: [], bGrid: [], eGrid: [], bIsoshells: [], eIsoshells: [], vIsoshells: [], bottleSurfaceSegs };
}

export function buildFlatDiskFieldData(volumeScale = 2.5) {
  const vol = Math.max(1.0, Math.min(2.5, volumeScale));
  const R = FLAT_DISK_RADIUS;
  const rings = 16;
  const ringAz = 28;
  const diskSamples = [];
  let sumWeight = 0;
  for (let ri = 0; ri < rings; ri++) {
    sumWeight += (ri + 0.5) / rings;
  }
  for (let ri = 0; ri < rings; ri++) {
    const r = (R * (ri + 0.5)) / rings;
    const w = ((ri + 0.5) / rings / sumWeight) / ringAz;
    for (let ai = 0; ai < ringAz; ai++) {
      const th = (TWO_PI * ai) / ringAz;
      diskSamples.push({ x: r * Math.cos(th), z: -r * Math.sin(th), w });
    }
  }

  const softSq = 0.028;
  const scaleV = 12.0;
  const smoothstepDisk = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const evalVRaw = (x, y, z) => {
    let v = 0;
    for (let i = 0; i < diskSamples.length; i++) {
      const p = diskSamples[i];
      const rx = x - p.x;
      const ry = y;
      const rz = z - p.z;
      v += p.w / Math.sqrt(rx * rx + ry * ry + rz * rz + softSq);
    }
    return scaleV * v;
  };
  const evalV = (x, y, z) => {
    const rho = Math.hypot(x, z);
    if (rho < 1e-8) return evalVRaw(0, y, 0);
    const scale = 0.12 + 0.88 * smoothstepDisk(0.68 * R, 1.15 * R, rho);
    return evalVRaw(x * scale, y, z * scale);
  };
  const evalE = (x, y, z) => {
    const h = 0.015;
    const ex = -(evalV(x + h, y, z) - evalV(x - h, y, z)) / (2 * h);
    const ey = -(evalV(x, y + h, z) - evalV(x, y - h, z)) / (2 * h);
    const ez = -(evalV(x, y, z + h) - evalV(x, y, z - h)) / (2 * h);
    return { x: ex, y: ey, z: ez, mag: Math.hypot(ex, ey, ez) };
  };

  const insideDisk = (x, y, z) => Math.hypot(x, z) < R + 0.02 && Math.abs(y) < FLAT_DISK_HALF_THICKNESS + 0.02;

  const eLines = [];
  const eAz = 12;
  const seedRadii = [0.22 * R, 0.44 * R, 0.66 * R, 0.84 * R, 0.96 * R];
  const maxSteps = Math.round(24 * vol);
  const maxR = Math.max(2.6 * vol, R + 1.8 * vol);
  const maxY = Math.max(2.35 * vol, R * 1.5 * vol);

  for (const rs of seedRadii) {
    for (let ai = 0; ai < eAz; ai++) {
      const phi = (TWO_PI * ai) / eAz;
      const inPlane2D = Math.abs(Math.sin(phi)) < 1e-4;
      const cx = Math.cos(phi), sz = -Math.sin(phi);
      for (const ySign of [1, -1]) {
        const seed = { x: rs * cx, y: ySign * (FLAT_DISK_HALF_THICKNESS + 0.045), z: rs * sz };
        const pts = integrateStreamline(seed, evalE, 0.10, maxSteps, maxR, maxY, [], 0, false, insideDisk);
        if (pts.length >= 4) {
          eLines.push({ pts, closed: false, totalLen: annotateArcLengths(pts), inPlane2D });
        }
      }
    }
  }

  for (const ySign of [1, -1]) {
    const pts = integrateStreamline({ x: 0, y: ySign * (FLAT_DISK_HALF_THICKNESS + 0.045), z: 0 }, evalE, 0.10, maxSteps, maxR, maxY, [], 0, false, insideDisk);
    if (pts.length >= 4) {
      eLines.push({ pts, closed: false, totalLen: annotateArcLengths(pts), inPlane2D: true });
    }
  }

  for (let ai = 0; ai < eAz; ai++) {
    const phi = (TWO_PI * ai) / eAz;
    const inPlane2D = Math.abs(Math.sin(phi)) < 1e-4;
    const seed = { x: (R + 0.08) * Math.cos(phi), y: 0, z: -(R + 0.08) * Math.sin(phi) };
    const pts = integrateStreamline(seed, evalE, 0.10, maxSteps, maxR, maxY, [], 0, false, insideDisk);
    if (pts.length >= 4) {
      eLines.push({ pts, closed: false, totalLen: annotateArcLengths(pts), inPlane2D });
    }
  }

  normalizeFieldLines(eLines);

  const nr = 44;
  const ny = 52;
  const rMax = Math.max(3.2, R * 1.9);
  const yMax = Math.max(3.1, R * 1.75);
  const rVals = Array.from({ length: nr }, (_, i) => (rMax * i) / (nr - 1));
  const yVals = Array.from({ length: ny }, (_, j) => -yMax + (2 * yMax * j) / (ny - 1));
  const vGrid = new Float32Array(nr * ny);
  let maxV = 0;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nr; i++) {
      const val = evalV(rVals[i], yVals[j], 0);
      vGrid[j * nr + i] = val;
      if (val > maxV) maxV = val;
    }
  }
  const vIsoshells = [];
  const levels = [0.40, 0.56, 0.72, 0.88];
  levels.forEach((frac, idx) => {
    const contourSegs = extractContourSegments(vGrid, rVals, yVals, maxV * frac);
    if (contourSegs.length > 0) {
      vIsoshells.push({ magNorm: 0.35 + 0.65 * (idx / (levels.length - 1)), contourSegs });
    }
  });

  return { bLines: [], eLines, bGrid: [], eGrid: [], bIsoshells: [], eIsoshells: [], vIsoshells };
}

export function buildCapacitorFieldData(volumeScale = 2.5) {
  const vol = Math.max(1.0, Math.min(2.5, volumeScale));
  const W = CAPACITOR_HALF_WIDTH;
  const D = CAPACITOR_HALF_DEPTH;
  const halfGap = CAPACITOR_HALF_GAP;
  const halfT = CAPACITOR_HALF_THICKNESS;
  const nx = 18;
  const nz = 12;
  const diskSamples = [];
  const wCell = 1.0 / (nx * nz);
  for (let ix = 0; ix < nx; ix++) {
    const px = -W + (2 * W * (ix + 0.5)) / nx;
    for (let iz = 0; iz < nz; iz++) {
      const pz = -D + (2 * D * (iz + 0.5)) / nz;
      diskSamples.push({ x: px, z: pz, w: wCell });
    }
  }

  const softSq = 0.012;
  const scaleV = 12.0;
  const smoothstepDisk = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const evalDiskVRaw = (x, dy, z) => {
    let v = 0;
    for (let i = 0; i < diskSamples.length; i++) {
      const p = diskSamples[i];
      const rx = x - p.x;
      const rz = z - p.z;
      v += p.w / Math.sqrt(rx * rx + dy * dy + rz * rz + softSq);
    }
    return v;
  };
  const evalV = (x, y, z) => {
    const ux = Math.abs(x) / W;
    const uz = Math.abs(z) / D;
    const up = Math.pow(Math.pow(ux, 6) + Math.pow(uz, 6), 1 / 6);
    const scale = up < 1e-8 ? 0.12 : 0.12 + 0.88 * smoothstepDisk(0.75, 1.15, up);
    return scaleV * (evalDiskVRaw(x * scale, y - halfGap, z * scale) - evalDiskVRaw(x * scale, y + halfGap, z * scale));
  };
  const evalE = (x, y, z) => {
    const h = 0.015;
    const ex = -(evalV(x + h, y, z) - evalV(x - h, y, z)) / (2 * h);
    const ey = -(evalV(x, y + h, z) - evalV(x, y - h, z)) / (2 * h);
    const ez = -(evalV(x, y, z + h) - evalV(x, y, z - h)) / (2 * h);
    return { x: ex, y: ey, z: ez, mag: Math.hypot(ex, ey, ez) };
  };

  const insidePlates = (x, y, z) =>
    Math.abs(x) < W + 0.08 &&
    Math.abs(z) < D + 0.08 &&
    (Math.abs(y - halfGap) < halfT + 0.036 || Math.abs(y + halfGap) < halfT + 0.036);

  const eLines = [];
  const maxSteps = 90;
  const maxR = Math.max(3.8, W * 2.0) + 1.2 * vol;
  const maxY = Math.max(3.2, W * 1.65) + 1.0 * vol;

  // Interior gap rectangular grid lines (uniform vertical in core, gentle fringe near edges)
  const xGapFracs = [-0.93, -0.72, -0.48, -0.24, 0, 0.24, 0.48, 0.72, 0.93];
  const zGapFracs = [-0.68, 0, 0.68];
  for (const xf of xGapFracs) {
    for (const zf of zGapFracs) {
      const inPlane2D = zf === 0;
      const seed = { x: xf * W, y: halfGap - halfT - 0.03, z: zf * D };
      const pts = integrateStreamline(seed, evalE, 0.075, maxSteps, maxR, maxY, [], 0, false, insidePlates);
      if (pts.length >= 4) {
        eLines.push({ pts, closed: false, totalLen: annotateArcLengths(pts), inPlane2D });
      }
    }
  }
  for (const zf of [-0.90, 0.90]) {
    for (const xf of [-0.48, 0, 0.48]) {
      const seed = { x: xf * W, y: halfGap - halfT - 0.03, z: zf * D };
      const pts = integrateStreamline(seed, evalE, 0.075, maxSteps, maxR, maxY, [], 0, false, insidePlates);
      if (pts.length >= 4) {
        eLines.push({ pts, closed: false, totalLen: annotateArcLengths(pts), inPlane2D: false });
      }
    }
  }

  // Outer rim edge fringing arcs curving around all 4 rectangular plate edges
  for (const sx of [-1, 1]) {
    for (const zf of [-0.68, 0, 0.68]) {
      const inPlane2D = zf === 0;
      const edgeSeeds = [
        { x: sx * (W + 0.09), y: halfGap, z: zf * D },
        { x: sx * (W - 0.02), y: halfGap + halfT + 0.042, z: zf * D },
      ];
      for (const seed of edgeSeeds) {
        const pts = integrateStreamline(seed, evalE, 0.08, maxSteps, maxR, maxY, [], 0, false, insidePlates);
        if (pts.length >= 4) {
          eLines.push({ pts, closed: false, totalLen: annotateArcLengths(pts), inPlane2D });
        }
      }
    }
  }
  for (const sz of [-1, 1]) {
    for (const xf of [-0.52, 0, 0.52]) {
      const edgeSeeds = [
        { x: xf * W, y: halfGap, z: sz * (D + 0.09) },
        { x: xf * W, y: halfGap + halfT + 0.042, z: sz * (D - 0.02) },
      ];
      for (const seed of edgeSeeds) {
        const pts = integrateStreamline(seed, evalE, 0.08, maxSteps, maxR, maxY, [], 0, false, insidePlates);
        if (pts.length >= 4) {
          eLines.push({ pts, closed: false, totalLen: annotateArcLengths(pts), inPlane2D: false });
        }
      }
    }
  }

  // Outer perpendicular E-field lines above top plate (+) and below bottom plate (-)
  const extStartY = halfGap + halfT + 0.055;
  const extSteps = 22;
  const extStepLen = 0.085;
  const evalNegE = (px, py, pz) => {
    const f = evalE(px, py, pz);
    return { x: -f.x, y: -f.y, z: -f.z, mag: f.mag };
  };
  const extXFracs = [-0.72, -0.48, -0.24, 0, 0.24, 0.48, 0.72];
  const extZFracs = [-0.62, 0, 0.62];
  for (const xf of extXFracs) {
    for (const zf of extZFracs) {
      const inPlane2D = zf === 0;
      const sx = xf * W;
      const sz = zf * D;
      const topPts = integrateStreamline(
        { x: sx, y: extStartY, z: sz },
        evalE,
        extStepLen,
        extSteps,
        maxR,
        maxY,
        [],
        0,
        false,
        insidePlates
      );
      if (topPts.length >= 4) {
        eLines.push({ pts: topPts, closed: false, totalLen: annotateArcLengths(topPts), inPlane2D });
      }
      const botPts = integrateStreamline(
        { x: sx, y: -extStartY, z: sz },
        evalNegE,
        extStepLen,
        extSteps,
        maxR,
        maxY,
        [],
        0,
        false,
        insidePlates
      );
      botPts.reverse();
      if (botPts.length >= 4) {
        eLines.push({ pts: botPts, closed: false, totalLen: annotateArcLengths(botPts), inPlane2D });
      }
    }
  }

  normalizeFieldLines(eLines);

  const nr = 44;
  const ny = 52;
  const rMax = Math.max(3.8, W * 2.0);
  const yMax = Math.max(3.0, W * 1.55);
  const rVals = Array.from({ length: nr }, (_, i) => (rMax * i) / (nr - 1));
  const yVals = Array.from({ length: ny }, (_, j) => -yMax + (2 * yMax * j) / (ny - 1));
  const vGrid = new Float32Array(nr * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nr; i++) {
      vGrid[j * nr + i] = evalV(rVals[i], yVals[j], 0);
    }
  }
  const vMax = Math.max(0.5, evalV(0, halfGap - halfT - 0.02, 0));
  const vIsoshells = [];
  const levels = [-0.66, -0.33, 0, 0.33, 0.66];
  for (const frac of levels) {
    const contourSegs = extractContourSegments(vGrid, rVals, yVals, vMax * frac);
    if (contourSegs.length > 0) {
      vIsoshells.push({
        magNorm: Math.max(0.25, Math.abs(frac)),
        signedNorm: frac,
        contourSegs,
      });
    }
  }

  return { bLines: [], eLines, bGrid: [], eGrid: [], bIsoshells: [], eIsoshells: [], vIsoshells };
}

export function buildCylindricalCapacitorFieldData(volumeScale = 2.5) {
  const vol = Math.max(1.0, Math.min(2.5, volumeScale));
  const a = CYL_CAP_INNER_RADIUS;
  const bIn = CYL_CAP_OUTER_INNER_RADIUS;
  const bOut = CYL_CAP_OUTER_OUTER_RADIUS;
  const H = CYL_CAP_HALF_HEIGHT;

  // Discretized coaxial shells (+Q on inner cylinder r = a, -Q on outer cylinder r = bIn)
  const ny = 26;
  const nPhi = 20;
  const samples = [];
  const wRing = 1.0 / (ny * nPhi);
  for (let iy = 0; iy < ny; iy++) {
    const sy = -H + (2 * H * (iy + 0.5)) / ny;
    for (let ip = 0; ip < nPhi; ip++) {
      const phi = (TWO_PI * ip) / nPhi;
      const c = Math.cos(phi);
      const s = Math.sin(phi);
      samples.push({ x: a * c, y: sy, z: a * s, q: wRing });
      samples.push({ x: bIn * c, y: sy, z: bIn * s, q: -wRing });
    }
  }

  const softSq = 0.015;
  const scaleV = 11.0;
  const evalV = (x, y, z) => {
    let v = 0;
    for (let i = 0; i < samples.length; i++) {
      const p = samples[i];
      const dx = x - p.x;
      const dy = y - p.y;
      const dz = z - p.z;
      v += p.q / Math.sqrt(dx * dx + dy * dy + dz * dz + softSq);
    }
    return scaleV * v;
  };
  const evalE = (x, y, z) => {
    const h = 0.014;
    const ex = -(evalV(x + h, y, z) - evalV(x - h, y, z)) / (2 * h);
    const ey = -(evalV(x, y + h, z) - evalV(x, y - h, z)) / (2 * h);
    const ez = -(evalV(x, y, z + h) - evalV(x, y, z - h)) / (2 * h);
    return { x: ex, y: ey, z: ez, mag: Math.hypot(ex, ey, ez) };
  };

  const insideCyls = (x, y, z) => {
    const rho = Math.hypot(x, z);
    const inInner = rho < a + 0.025 && Math.abs(y) < H + 0.025;
    const inOuter = rho > bIn - 0.025 && rho < bOut + 0.025 && Math.abs(y) < H + 0.025;
    return inInner || inOuter;
  };

  const eLines = [];
  const maxSteps = 90;
  const maxR = Math.max(3.6, bOut * 2.1) + 1.1 * vol;
  const maxY = Math.max(3.0, H * 2.1) + 1.0 * vol;

  // Radial coaxial interior lines (7 vertical slices x 12 azimuths; y=0 marked inPlane2D)
  const yLevels = [-1.56, -1.04, -0.52, 0, 0.52, 1.04, 1.56];
  const nAz = 12;
  for (const y0 of yLevels) {
    const inPlane2D = y0 === 0;
    for (let k = 0; k < nAz; k++) {
      const phi = (TWO_PI * k) / nAz;
      const seed = { x: (a + 0.036) * Math.cos(phi), y: y0, z: (a + 0.036) * Math.sin(phi) };
      const pts = integrateStreamline(seed, evalE, 0.05, maxSteps, maxR, maxY, [], 0, false, insideCyls);
      if (pts.length >= 4) {
        eLines.push({ pts, closed: false, totalLen: annotateArcLengths(pts), inPlane2D });
      }
    }
  }

  // Top & bottom rim fringing arcs curving over the ends of the cylinders
  const nRim = 8;
  for (const sy of [-1, 1]) {
    for (let k = 0; k < nRim; k++) {
      const phi = (TWO_PI * k) / nRim + 0.2;
      const c = Math.cos(phi);
      const s = Math.sin(phi);
      const rimSeeds = [
        { x: (a + 0.032) * c, y: sy * (H - 0.04), z: (a + 0.032) * s },
        { x: (a * 0.78) * c, y: sy * (H + 0.042), z: (a * 0.78) * s },
      ];
      for (const seed of rimSeeds) {
        const pts = integrateStreamline(seed, evalE, 0.072, maxSteps, maxR, maxY, [], 0, false, insideCyls);
        if (pts.length >= 4) {
          eLines.push({ pts, closed: false, totalLen: annotateArcLengths(pts), inPlane2D: false });
        }
      }
    }
  }

  normalizeFieldLines(eLines);

  // Analytical 3D cutaway shells & 2D circles are rendered directly for smooth coaxial symmetry.
  return { bLines: [], eLines, bGrid: [], eGrid: [], bIsoshells: [], eIsoshells: [], vIsoshells: [] };
}
