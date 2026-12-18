import { TWO_PI } from './physics.js?v=18';

function addVertex(out, x, y, z, nx, ny, nz) {
  out.push(x, y, z, nx, ny, nz);
}

function addTri(out, ax, ay, az, anx, any, anz, bx, by, bz, bnx, bny, bnz, cx, cy, cz, cnx, cny, cnz) {
  addVertex(out, ax, ay, az, anx, any, anz);
  addVertex(out, bx, by, bz, bnx, bny, bnz);
  addVertex(out, cx, cy, cz, cnx, cny, cnz);
}

function uploadVbo(gl, data, floatsPerVertex) {
  const arr = new Float32Array(data);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
  return {
    vbo,
    vertexCount: arr.length / floatsPerVertex,
  };
}

export function buildArrowMesh(gl, shaftRadius = 0.055, headRadius = 0.145, shaftLength = 0.62, segments = 12) {
  const out = [];
  for (let i = 0; i < segments; i++) {
    const a0 = (TWO_PI * i) / segments;
    const a1 = (TWO_PI * (i + 1)) / segments;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const x0 = shaftRadius * c0, z0 = shaftRadius * s0;
    const x1 = shaftRadius * c1, z1 = shaftRadius * s1;

    addTri(out, x0, 0, z0, c0, 0, s0, x1, 0, z1, c1, 0, s1, x1, shaftLength, z1, c1, 0, s1);
    addTri(out, x0, 0, z0, c0, 0, s0, x1, shaftLength, z1, c1, 0, s1, x0, shaftLength, z0, c0, 0, s0);
    addTri(out, 0, 0, 0, 0, -1, 0, x1, 0, z1, 0, -1, 0, x0, 0, z0, 0, -1, 0);
  }

  const headHeight = 1 - shaftLength;
  const slopeLen = Math.hypot(headRadius, headHeight);
  const ny = headRadius / slopeLen;
  const nr = headHeight / slopeLen;

  for (let i = 0; i < segments; i++) {
    const a0 = (TWO_PI * i) / segments;
    const a1 = (TWO_PI * (i + 1)) / segments;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const aMid = (a0 + a1) * 0.5;
    const cMid = Math.cos(aMid), sMid = Math.sin(aMid);
    const x0 = headRadius * c0, z0 = headRadius * s0;
    const x1 = headRadius * c1, z1 = headRadius * s1;

    addTri(out, x0, shaftLength, z0, c0 * nr, ny, s0 * nr, x1, shaftLength, z1, c1 * nr, ny, s1 * nr, 0, 1, 0, cMid * nr, ny, sMid * nr);
    addTri(out, 0, shaftLength, 0, 0, -1, 0, x1, shaftLength, z1, 0, -1, 0, x0, shaftLength, z0, 0, -1, 0);
  }

  return uploadVbo(gl, out, 6);
}

export function buildCylinderMesh(gl, segments = 32) {
  const out = [];
  for (let i = 0; i < segments; i++) {
    const a0 = (TWO_PI * i) / segments;
    const a1 = (TWO_PI * (i + 1)) / segments;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);

    addTri(out, c0, -0.5, s0, c0, 0, s0, c1, -0.5, s1, c1, 0, s1, c1, 0.5, s1, c1, 0, s1);
    addTri(out, c0, -0.5, s0, c0, 0, s0, c1, 0.5, s1, c1, 0, s1, c0, 0.5, s0, c0, 0, s0);
    addTri(out, 0, 0.5, 0, 0, 1, 0, c0, 0.5, s0, 0, 1, 0, c1, 0.5, s1, 0, 1, 0);
    addTri(out, 0, -0.5, 0, 0, -1, 0, c1, -0.5, s1, 0, -1, 0, c0, -0.5, s0, 0, -1, 0);
  }
  return uploadVbo(gl, out, 6);
}

export function buildOpenCylinderMesh(gl, segments = 44) {
  const out = [];
  for (let i = 0; i < segments; i++) {
    const a0 = (TWO_PI * i) / segments;
    const a1 = (TWO_PI * (i + 1)) / segments;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);

    addTri(out, c0, 0.5, s0, c0, 0, s0, c1, -0.5, s1, c1, 0, s1, c0, -0.5, s0, c0, 0, s0);
    addTri(out, c0, 0.5, s0, c0, 0, s0, c1, 0.5, s1, c1, 0, s1, c1, -0.5, s1, c1, 0, s1);
  }
  return uploadVbo(gl, out, 6);
}

export function buildSphereMesh(gl, stacks = 10, slices = 16) {
  const out = [];
  for (let i = 0; i < stacks; i++) {
    const phi0 = (Math.PI * i) / stacks;
    const phi1 = (Math.PI * (i + 1)) / stacks;
    const y0 = Math.cos(phi0), r0 = Math.sin(phi0);
    const y1 = Math.cos(phi1), r1 = Math.sin(phi1);

    for (let j = 0; j < slices; j++) {
      const th0 = (TWO_PI * j) / slices;
      const th1 = (TWO_PI * (j + 1)) / slices;
      const c0 = Math.cos(th0), s0 = Math.sin(th0);
      const c1 = Math.cos(th1), s1 = Math.sin(th1);

      const ax = r0 * c0, az = r0 * s0;
      const bx = r1 * c0, bz = r1 * s0;
      const cx = r1 * c1, cz = r1 * s1;
      const dx = r0 * c1, dz = r0 * s1;

      addTri(out, ax, y0, az, ax, y0, az, bx, y1, bz, bx, y1, bz, cx, y1, cz, cx, y1, cz);
      addTri(out, ax, y0, az, ax, y0, az, cx, y1, cz, cx, y1, cz, dx, y0, dz, dx, y0, dz);
    }
  }
  return uploadVbo(gl, out, 6);
}

export function buildTorusRingMesh(gl, tubeRadius = 0.0045, ringSegments = 56, tubeSegments = 6, majorRadius = 1.0) {
  const out = [];
  for (let i = 0; i < ringSegments; i++) {
    const u0 = (TWO_PI * i) / ringSegments;
    const u1 = (TWO_PI * (i + 1)) / ringSegments;
    const cu0 = Math.cos(u0), su0 = Math.sin(u0);
    const cu1 = Math.cos(u1), su1 = Math.sin(u1);

    for (let j = 0; j < tubeSegments; j++) {
      const v0 = (TWO_PI * j) / tubeSegments;
      const v1 = (TWO_PI * (j + 1)) / tubeSegments;
      const cv0 = Math.cos(v0), sv0 = Math.sin(v0);
      const cv1 = Math.cos(v1), sv1 = Math.sin(v1);

      const r00 = majorRadius + tubeRadius * cv0, y00 = tubeRadius * sv0;
      const r01 = majorRadius + tubeRadius * cv1, y01 = tubeRadius * sv1;

      const ax = r00 * cu0, az = r00 * su0, anx = cv0 * cu0, any = sv0, anz = cv0 * su0;
      const bx = r00 * cu1, bz = r00 * su1, bnx = cv0 * cu1, bny = sv0, bnz = cv0 * su1;
      const cx = r01 * cu1, cz = r01 * su1, cnx = cv1 * cu1, cny = sv1, cnz = cv1 * su1;
      const dx = r01 * cu0, dz = r01 * su0, dnx = cv1 * cu0, dny = sv1, dnz = cv1 * su0;

      addTri(out, ax, y00, az, anx, any, anz, bx, y00, bz, bnx, bny, bnz, cx, y01, cz, cnx, cny, cnz);
      addTri(out, ax, y00, az, anx, any, anz, cx, y01, cz, cnx, cny, cnz, dx, y01, dz, dnx, dny, dnz);
    }
  }
  return uploadVbo(gl, out, 6);
}

export function buildWireframeCylinderMesh(
  gl,
  radius = 0.177,
  height = 4.4,
  radialSegments = 12,
  verticalSegments = 20,
  ringSubdivisions = 24
) {
  const out = [];
  const halfH = height * 0.5;
  for (let i = 0; i < radialSegments; i++) {
    const a = (TWO_PI * i) / radialSegments;
    const x = radius * Math.cos(a);
    const z = radius * Math.sin(a);
    out.push(x, -halfH, z, x, halfH, z);
  }
  for (let j = 0; j <= verticalSegments; j++) {
    const y = -halfH + height * (j / verticalSegments);
    for (let k = 0; k < ringSubdivisions; k++) {
      const a0 = (TWO_PI * k) / ringSubdivisions;
      const a1 = (TWO_PI * (k + 1)) / ringSubdivisions;
      out.push(
        radius * Math.cos(a0), y, radius * Math.sin(a0),
        radius * Math.cos(a1), y, radius * Math.sin(a1)
      );
    }
  }
  return uploadVbo(gl, out, 3);
}

export function freeMesh(gl, mesh) {
  if (mesh && mesh.vbo) {
    gl.deleteBuffer(mesh.vbo);
  }
}

function computeCurveFrames(points, closed) {
  const n = points.length;
  const tangents = new Array(n);
  const normals = new Array(n);
  const binormals = new Array(n);

  for (let i = 0; i < n; i++) {
    const prev = closed ? points[(i - 1 + n) % n] : points[Math.max(0, i - 1)];
    const next = closed ? points[(i + 1) % n] : points[Math.min(n - 1, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, ty, tz) || 1;
    tangents[i] = { x: tx / len, y: ty / len, z: tz / len };
  }

  const t0 = tangents[0];
  const ref = Math.abs(t0.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
  let nx = t0.y * ref.z - t0.z * ref.y;
  let ny = t0.z * ref.x - t0.x * ref.z;
  let nz = t0.x * ref.y - t0.y * ref.x;
  let nLen = Math.hypot(nx, ny, nz) || 1;
  normals[0] = { x: nx / nLen, y: ny / nLen, z: nz / nLen };
  binormals[0] = {
    x: t0.y * normals[0].z - t0.z * normals[0].y,
    y: t0.z * normals[0].x - t0.x * normals[0].z,
    z: t0.x * normals[0].y - t0.y * normals[0].x,
  };

  for (let i = 1; i < n; i++) {
    const ti = tangents[i];
    const pn = normals[i - 1];
    const dot = pn.x * ti.x + pn.y * ti.y + pn.z * ti.z;
    nx = pn.x - ti.x * dot;
    ny = pn.y - ti.y * dot;
    nz = pn.z - ti.z * dot;
    nLen = Math.hypot(nx, ny, nz) || 1;
    normals[i] = { x: nx / nLen, y: ny / nLen, z: nz / nLen };
    binormals[i] = {
      x: ti.y * normals[i].z - ti.z * normals[i].y,
      y: ti.z * normals[i].x - ti.x * normals[i].z,
      z: ti.x * normals[i].y - ti.y * normals[i].x,
    };
  }

  return { tangents, normals, binormals };
}

export function buildTubeMeshFromPath(gl, points, radius, radialSegments = 14, closed = false) {
  const n = points.length;
  if (n < 2) return null;
  const { normals, binormals } = computeCurveFrames(points, closed);
  const out = [];
  const segCount = closed ? n : n - 1;

  for (let i = 0; i < segCount; i++) {
    const iNext = (i + 1) % n;
    const p0 = points[i], p1 = points[iNext];
    const n0 = normals[i], b0 = binormals[i];
    const n1 = normals[iNext], b1 = binormals[iNext];

    for (let j = 0; j < radialSegments; j++) {
      const a0 = (TWO_PI * j) / radialSegments;
      const a1 = (TWO_PI * (j + 1)) / radialSegments;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);

      const n00x = c0 * n0.x + s0 * b0.x, n00y = c0 * n0.y + s0 * b0.y, n00z = c0 * n0.z + s0 * b0.z;
      const n01x = c1 * n0.x + s1 * b0.x, n01y = c1 * n0.y + s1 * b0.y, n01z = c1 * n0.z + s1 * b0.z;
      const n10x = c0 * n1.x + s0 * b1.x, n10y = c0 * n1.y + s0 * b1.y, n10z = c0 * n1.z + s0 * b1.z;
      const n11x = c1 * n1.x + s1 * b1.x, n11y = c1 * n1.y + s1 * b1.y, n11z = c1 * n1.z + s1 * b1.z;

      const ax = p0.x + radius * n00x, ay = p0.y + radius * n00y, az = p0.z + radius * n00z;
      const bx = p0.x + radius * n01x, by = p0.y + radius * n01y, bz = p0.z + radius * n01z;
      const cx = p1.x + radius * n11x, cy = p1.y + radius * n11y, cz = p1.z + radius * n11z;
      const dx = p1.x + radius * n10x, dy = p1.y + radius * n10y, dz = p1.z + radius * n10z;

      // Outward CCW winding
      addTri(out, ax, ay, az, n00x, n00y, n00z, bx, by, bz, n01x, n01y, n01z, cx, cy, cz, n11x, n11y, n11z);
      addTri(out, ax, ay, az, n00x, n00y, n00z, cx, cy, cz, n11x, n11y, n11z, dx, dy, dz, n10x, n10y, n10z);
    }
  }
  return uploadVbo(gl, out, 6);
}

export function buildWireframeTubeFromPath(gl, points, radius, radialSegments = 10, ringStep = 2, closed = false) {
  const n = points.length;
  if (n < 2) return null;
  const { normals, binormals } = computeCurveFrames(points, closed);
  const out = [];
  const segCount = closed ? n : n - 1;

  // Longitudinal ribs
  for (let i = 0; i < segCount; i++) {
    const iNext = (i + 1) % n;
    const p0 = points[i], p1 = points[iNext];
    const n0 = normals[i], b0 = binormals[i];
    const n1 = normals[iNext], b1 = binormals[iNext];
    for (let j = 0; j < radialSegments; j++) {
      const a = (TWO_PI * j) / radialSegments;
      const c = Math.cos(a), s = Math.sin(a);
      out.push(
        p0.x + radius * (c * n0.x + s * b0.x), p0.y + radius * (c * n0.y + s * b0.y), p0.z + radius * (c * n0.z + s * b0.z),
        p1.x + radius * (c * n1.x + s * b1.x), p1.y + radius * (c * n1.y + s * b1.y), p1.z + radius * (c * n1.z + s * b1.z)
      );
    }
  }

  // Circumferential rings
  const ringSub = 18;
  for (let i = 0; i < n; i += ringStep) {
    const p = points[i];
    const ni = normals[i], bi = binormals[i];
    for (let k = 0; k < ringSub; k++) {
      const a0 = (TWO_PI * k) / ringSub;
      const a1 = (TWO_PI * (k + 1)) / ringSub;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      out.push(
        p.x + radius * (c0 * ni.x + s0 * bi.x), p.y + radius * (c0 * ni.y + s0 * bi.y), p.z + radius * (c0 * ni.z + s0 * bi.z),
        p.x + radius * (c1 * ni.x + s1 * bi.x), p.y + radius * (c1 * ni.y + s1 * bi.y), p.z + radius * (c1 * ni.z + s1 * bi.z)
      );
    }
  }
  return uploadVbo(gl, out, 3);
}

export function buildRevolvedSurfaceMesh(gl, contourSegments, radialSegments = 36) {
  // contourSegments is an array of [{r0, y0, r1, y1}, ...] in the meridian plane (r >= 0)
  if (!contourSegments || contourSegments.length === 0) return null;
  const out = [];
  for (const seg of contourSegments) {
    const dr = seg.r1 - seg.r0;
    const dy = seg.y1 - seg.y0;
    const len = Math.hypot(dr, dy) || 1;
    // Perpendicular normal in (r, y) plane
    const nr = dy / len;
    const ny = -dr / len;

    for (let k = 0; k < radialSegments; k++) {
      const a0 = (TWO_PI * k) / radialSegments;
      const a1 = (TWO_PI * (k + 1)) / radialSegments;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);

      const ax = seg.r0 * c0, az = seg.r0 * s0;
      const bx = seg.r0 * c1, bz = seg.r0 * s1;
      const cx = seg.r1 * c1, cz = seg.r1 * s1;
      const dx = seg.r1 * c0, dz = seg.r1 * s0;

      const anx = nr * c0, anz = nr * s0;
      const bnx = nr * c1, bnz = nr * s1;

      addTri(out, ax, seg.y0, az, anx, ny, anz, bx, seg.y0, bz, bnx, ny, bnz, cx, seg.y1, cz, bnx, ny, bnz);
      addTri(out, ax, seg.y0, az, anx, ny, anz, cx, seg.y1, cz, bnx, ny, bnz, dx, seg.y1, dz, anx, ny, anz);
    }
  }
  return uploadVbo(gl, out, 6);
}

export function buildRevolvedWireframeMesh(gl, contourSegments, lonCount = 16, ringSubdivs = 48) {
  if (!contourSegments || contourSegments.length === 0) return null;
  const out = [];
  for (let li = 0; li < lonCount; li++) {
    const a = (TWO_PI * li) / lonCount;
    const c = Math.cos(a);
    const s = Math.sin(a);
    for (const seg of contourSegments) {
      out.push(seg.r0 * c, seg.y0, seg.r0 * s, seg.r1 * c, seg.y1, seg.r1 * s);
    }
  }
  const ringTarget = 9;
  const segCount = contourSegments.length;
  const ringIndices = new Set([0, segCount]);
  for (let k = 1; k < ringTarget - 1; k++) {
    ringIndices.add(Math.round((k * segCount) / (ringTarget - 1)));
  }
  for (const idx of ringIndices) {
    const r = idx < segCount ? contourSegments[idx].r0 : contourSegments[segCount - 1].r1;
    const y = idx < segCount ? contourSegments[idx].y0 : contourSegments[segCount - 1].y1;
    for (let k = 0; k < ringSubdivs; k++) {
      const a0 = (TWO_PI * k) / ringSubdivs;
      const a1 = (TWO_PI * (k + 1)) / ringSubdivs;
      out.push(r * Math.cos(a0), y, r * Math.sin(a0), r * Math.cos(a1), y, r * Math.sin(a1));
    }
  }
  return uploadVbo(gl, out, 3);
}

export function buildBoxMesh(gl) {
  // Unit cube [-0.5, +0.5]^3 with outward CCW triangles & face normals
  const out = [];
  const faces = [
    { n: [0, 0, 1],  v: [[-0.5,-0.5, 0.5], [ 0.5,-0.5, 0.5], [ 0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
    { n: [0, 0, -1], v: [[ 0.5,-0.5,-0.5], [-0.5,-0.5,-0.5], [-0.5, 0.5,-0.5], [ 0.5, 0.5,-0.5]] },
    { n: [1, 0, 0],  v: [[ 0.5,-0.5, 0.5], [ 0.5,-0.5,-0.5], [ 0.5, 0.5,-0.5], [ 0.5, 0.5, 0.5]] },
    { n: [-1, 0, 0], v: [[-0.5,-0.5,-0.5], [-0.5,-0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5,-0.5]] },
    { n: [0, 1, 0],  v: [[-0.5, 0.5, 0.5], [ 0.5, 0.5, 0.5], [ 0.5, 0.5,-0.5], [-0.5, 0.5,-0.5]] },
    { n: [0, -1, 0], v: [[-0.5,-0.5,-0.5], [ 0.5,-0.5,-0.5], [ 0.5,-0.5, 0.5], [-0.5,-0.5, 0.5]] },
  ];
  for (const f of faces) {
    const [a, b, c, d] = f.v;
    const [nx, ny, nz] = f.n;
    addTri(out, a[0], a[1], a[2], nx, ny, nz, b[0], b[1], b[2], nx, ny, nz, c[0], c[1], c[2], nx, ny, nz);
    addTri(out, a[0], a[1], a[2], nx, ny, nz, c[0], c[1], c[2], nx, ny, nz, d[0], d[1], d[2], nx, ny, nz);
  }
  return uploadVbo(gl, out, 6);
}

export function buildWireframeBoxMesh(gl) {
  const out = [];
  const x = 0.5, y = 0.5, z = 0.5;
  for (const sx of [-x, x]) {
    for (const sz of [-z, z]) {
      out.push(sx, -y, sz, sx, y, sz);
    }
  }
  for (const sy of [-y, y]) {
    out.push(-x, sy, -z, x, sy, -z);
    out.push(x, sy, -z, x, sy, z);
    out.push(x, sy, z, -x, sy, z);
    out.push(-x, sy, z, -x, sy, -z);
  }
  return uploadVbo(gl, out, 3);
}

export function buildFloorGrid(gl, halfExtent = 2.2, step = 0.55, yLevel = -2.25) {
  const out = [];
  for (let v = -halfExtent; v <= halfExtent + 0.001; v += step) {
    out.push(v, yLevel, -halfExtent, v, yLevel, halfExtent);
    out.push(-halfExtent, yLevel, v, halfExtent, yLevel, v);
  }
  return uploadVbo(gl, out, 3);
}

export function buildWireframeSphereMesh(gl, radius = 1.0, latRings = 5, lonRings = 8, subdivs = 36) {
  const out = [];
  for (let i = 1; i <= latRings; i++) {
    const phi = (Math.PI * i) / (latRings + 1);
    const y = radius * Math.cos(phi);
    const r = radius * Math.sin(phi);
    for (let k = 0; k < subdivs; k++) {
      const a0 = (TWO_PI * k) / subdivs;
      const a1 = (TWO_PI * (k + 1)) / subdivs;
      out.push(r * Math.cos(a0), y, r * Math.sin(a0), r * Math.cos(a1), y, r * Math.sin(a1));
    }
  }
  for (let j = 0; j < lonRings; j++) {
    const th = (Math.PI * j) / lonRings;
    const c = Math.cos(th);
    const s = Math.sin(th);
    for (let k = 0; k < subdivs; k++) {
      const p0 = (TWO_PI * k) / subdivs;
      const p1 = (TWO_PI * (k + 1)) / subdivs;
      const r0 = radius * Math.sin(p0), y0 = radius * Math.cos(p0);
      const r1 = radius * Math.sin(p1), y1 = radius * Math.cos(p1);
      out.push(r0 * c, y0, r0 * s, r1 * c, y1, r1 * s);
    }
  }
  return uploadVbo(gl, out, 3);
}

export function buildAnnulusMeshXY(gl, rInner, rOuter, segments = 72) {
  const out = [];
  for (let i = 0; i < segments; i++) {
    const a0 = (TWO_PI * i) / segments;
    const a1 = (TWO_PI * (i + 1)) / segments;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const ix0 = rInner * c0, iy0 = rInner * s0;
    const ox0 = rOuter * c0, oy0 = rOuter * s0;
    const ix1 = rInner * c1, iy1 = rInner * s1;
    const ox1 = rOuter * c1, oy1 = rOuter * s1;
    addTri(out, ix0, iy0, 0, 0, 0, 1, ox0, oy0, 0, 0, 0, 1, ox1, oy1, 0, 0, 0, 1);
    addTri(out, ix0, iy0, 0, 0, 0, 1, ox1, oy1, 0, 0, 0, 1, ix1, iy1, 0, 0, 0, 1);
  }
  return uploadVbo(gl, out, 6);
}

export function buildCircleLineMeshXY(gl, radius = 1.0, segments = 72) {
  const out = [];
  for (let i = 0; i < segments; i++) {
    const a0 = (TWO_PI * i) / segments;
    const a1 = (TWO_PI * (i + 1)) / segments;
    out.push(
      radius * Math.cos(a0), radius * Math.sin(a0), 0,
      radius * Math.cos(a1), radius * Math.sin(a1), 0
    );
  }
  return uploadVbo(gl, out, 3);
}

export function buildContourLineMeshXY(gl, contourSegments, rotateToXAxis = false, zPlane = 0.008) {
  const out = [];
  for (const seg of contourSegments) {
    if (rotateToXAxis) {
      out.push(seg.y0, seg.r0, zPlane, seg.y1, seg.r1, zPlane);
      out.push(seg.y0, -seg.r0, zPlane, seg.y1, -seg.r1, zPlane);
    } else {
      out.push(seg.r0, seg.y0, zPlane, seg.r1, seg.y1, zPlane);
      out.push(-seg.r0, seg.y0, zPlane, -seg.r1, seg.y1, zPlane);
    }
  }
  return uploadVbo(gl, out, 3);
}

/**
 * Thick hollow coaxial cylindrical shell spanning [startAngle, endAngle] around +Y,
 * with solid top/bottom annular rims and capped radial cutaway walls.
 */
export function buildHollowCylinderArcMesh(gl, rInner, rOuter, halfH, startAngle, endAngle, segments = 48) {
  const out = [];
  const span = endAngle - startAngle;
  for (let i = 0; i < segments; i++) {
    const a0 = startAngle + (span * i) / segments;
    const a1 = startAngle + (span * (i + 1)) / segments;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);

    const ix0 = rInner * c0, iz0 = rInner * s0;
    const ix1 = rInner * c1, iz1 = rInner * s1;
    const ox0 = rOuter * c0, oz0 = rOuter * s0;
    const ox1 = rOuter * c1, oz1 = rOuter * s1;

    // Outer wall
    addTri(out, ox0, -halfH, oz0, c0, 0, s0, ox1, -halfH, oz1, c1, 0, s1, ox1, halfH, oz1, c1, 0, s1);
    addTri(out, ox0, -halfH, oz0, c0, 0, s0, ox1, halfH, oz1, c1, 0, s1, ox0, halfH, oz0, c0, 0, s0);

    // Inner wall
    addTri(out, ix0, -halfH, iz0, -c0, 0, -s0, ix1, halfH, iz1, -c1, 0, -s1, ix1, -halfH, iz1, -c1, 0, -s1);
    addTri(out, ix0, -halfH, iz0, -c0, 0, -s0, ix0, halfH, iz0, -c0, 0, -s0, ix1, halfH, iz1, -c1, 0, -s1);

    // Top annular ring
    addTri(out, ix0, halfH, iz0, 0, 1, 0, ox0, halfH, oz0, 0, 1, 0, ox1, halfH, oz1, 0, 1, 0);
    addTri(out, ix0, halfH, iz0, 0, 1, 0, ox1, halfH, oz1, 0, 1, 0, ix1, halfH, iz1, 0, 1, 0);

    // Bottom annular ring
    addTri(out, ix0, -halfH, iz0, 0, -1, 0, ox1, -halfH, oz1, 0, -1, 0, ox0, -halfH, oz0, 0, -1, 0);
    addTri(out, ix0, -halfH, iz0, 0, -1, 0, ix1, -halfH, iz1, 0, -1, 0, ox1, -halfH, oz1, 0, -1, 0);
  }

  // Radial cutaway wall caps at startAngle and endAngle
  const addEndCap = (angle, flipSign) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    const nx = flipSign * -s, nz = flipSign * c;
    const ix = rInner * c, iz = rInner * s;
    const ox = rOuter * c, oz = rOuter * s;
    addTri(out, ix, -halfH, iz, nx, 0, nz, ox, -halfH, oz, nx, 0, nz, ox, halfH, oz, nx, 0, nz);
    addTri(out, ix, -halfH, iz, nx, 0, nz, ox, halfH, oz, nx, 0, nz, ix, halfH, iz, nx, 0, nz);
  };
  addEndCap(startAngle, -1);
  addEndCap(endAngle, 1);

  return uploadVbo(gl, out, 6);
}

/**
 * Open cutaway cylindrical surface for 3D coaxial equipotential shells.
 */
export function buildOpenCylinderArcMesh(gl, radius, halfH, startAngle, endAngle, segments = 48) {
  const out = [];
  const span = endAngle - startAngle;
  for (let i = 0; i < segments; i++) {
    const a0 = startAngle + (span * i) / segments;
    const a1 = startAngle + (span * (i + 1)) / segments;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const x0 = radius * c0, z0 = radius * s0;
    const x1 = radius * c1, z1 = radius * s1;
    addTri(out, x0, -halfH, z0, c0, 0, s0, x1, -halfH, z1, c1, 0, s1, x1, halfH, z1, c1, 0, s1);
    addTri(out, x0, -halfH, z0, c0, 0, s0, x1, halfH, z1, c1, 0, s1, x0, halfH, z0, c0, 0, s0);
  }
  return uploadVbo(gl, out, 6);
}

/**
 * Wireframe edge outline for the thick cutaway outer cylindrical shell.
 */
export function buildHollowCylinderArcOutlineMesh(gl, rInner, rOuter, halfH, startAngle, endAngle, segments = 48) {
  const out = [];
  const span = endAngle - startAngle;
  for (let i = 0; i < segments; i++) {
    const a0 = startAngle + (span * i) / segments;
    const a1 = startAngle + (span * (i + 1)) / segments;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    for (const r of [rInner, rOuter]) {
      for (const y of [-halfH, halfH]) {
        out.push(r * c0, y, r * s0, r * c1, y, r * s1);
      }
    }
  }
  for (const angle of [startAngle, endAngle]) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const ix = rInner * c, iz = rInner * s;
    const ox = rOuter * c, oz = rOuter * s;
    out.push(ix, -halfH, iz, ix, halfH, iz);
    out.push(ox, -halfH, oz, ox, halfH, oz);
    out.push(ix, halfH, iz, ox, halfH, oz);
    out.push(ix, -halfH, iz, ox, -halfH, oz);
  }
  return uploadVbo(gl, out, 3);
}
