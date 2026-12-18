import { renderMathEl } from './mathRender.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function projectPoint(x, y, z, basis, cx, cy, scale) {
  const sx = x * basis.rx + z * basis.rz;
  const sy = -(x * basis.ux + y * basis.uy + z * basis.uz);
  const sz = x * basis.fx + y * basis.fy + z * basis.fz;
  const persp = 3.8 / (3.8 - sz * 0.7);
  return {
    x: cx + sx * scale * persp,
    y: cy + sy * scale * persp,
    z: sz,
  };
}

function computeCameraBasis(yawDeg, pitchDeg) {
  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;
  return {
    rx: Math.cos(yaw),
    rz: -Math.sin(yaw),
    ux: -Math.sin(pitch) * Math.sin(yaw),
    uy: Math.cos(pitch),
    uz: -Math.sin(pitch) * Math.cos(yaw),
    fx: Math.cos(pitch) * Math.sin(yaw),
    fy: Math.sin(pitch),
    fz: Math.cos(pitch) * Math.cos(yaw),
  };
}

function normalizeVec(v) {
  if (!v) return null;
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len <= 1e-4) return null;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function fmtVec(v) {
  return v ? `${v[0].toFixed(2)},${v[1].toFixed(2)},${v[2].toFixed(2)}` : '0';
}

export class RightHandRuleAxes {
  constructor(svgElRef, eqElRef) {
    this.svg = svgElRef;
    this.eqEl = eqElRef;
    this.lastSignature = '';
  }

  update(yawDeg, pitchDeg, chargeSpeed, polarity) {
    const vSign = Math.abs(chargeSpeed) > 0.05 ? Math.sign(chargeSpeed) : 0;
    this.updateVectors(yawDeg, pitchDeg, [0, vSign, 0], [0, 0, 1], polarity.sign);
  }

  updateVectors(yawDeg, pitchDeg, vRaw, bRaw, qSign = 1) {
    const vVec = normalizeVec(vRaw);
    const bVec = normalizeVec(bRaw);
    const signQ = qSign >= 0 ? 1 : -1;

    let fVec = null;
    let crossMag = 0;
    if (vVec && bVec) {
      const cx = vVec[1] * bVec[2] - vVec[2] * bVec[1];
      const cy = vVec[2] * bVec[0] - vVec[0] * bVec[2];
      const cz = vVec[0] * bVec[1] - vVec[1] * bVec[0];
      crossMag = Math.hypot(cx, cy, cz);
      if (crossMag >= 0.05) {
        fVec = [(signQ * cx) / crossMag, (signQ * cy) / crossMag, (signQ * cz) / crossMag];
      }
    }

    const sig = `${yawDeg.toFixed(1)}|${pitchDeg.toFixed(1)}|${fmtVec(vVec)}|${fmtVec(bVec)}|${signQ}|${fVec ? 1 : 0}`;
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;

    if (!bVec) {
      renderMathEl(this.eqEl, '\\mathbf{F} = 0\\ (B = 0)', 'F = 0 (B = 0)');
    } else if (!vVec) {
      renderMathEl(this.eqEl, '\\mathbf{F} = 0\\ (v = 0)', 'F = 0 (v = 0)');
    } else if (!fVec) {
      renderMathEl(this.eqEl, '\\mathbf{F} = 0\\ (\\mathbf{v} \\parallel \\mathbf{B})', 'F = 0 (v ∥ B)');
    } else if (signQ > 0) {
      renderMathEl(this.eqEl, '\\mathbf{F} = (+q)\\,\\mathbf{v} \\times \\mathbf{B}', 'F = (+q) v × B');
    } else {
      renderMathEl(this.eqEl, '\\mathbf{F} = (-q)\\,\\mathbf{v} \\times \\mathbf{B}', 'F = (−q) v × B');
    }

    const cx = 92;
    const cy = 74;
    const scale = 47;
    const basis = computeCameraBasis(yawDeg, pitchDeg);
    const P = (x, y, z) => projectPoint(x, y, z, basis, cx, cy, scale);

    this.svg.textContent = '';

    // 1. Faint full 3D XYZ reference axes
    const guides = [
      [P(-1.05, 0, 0), P(1.05, 0, 0)],
      [P(0, -1.05, 0), P(0, 1.05, 0)],
      [P(0, 0, -1.05), P(0, 0, 1.05)],
    ];
    for (const [p0, p1] of guides) {
      this.svg.appendChild(svgEl('line', {
        x1: p0.x.toFixed(1),
        y1: p0.y.toFixed(1),
        x2: p1.x.toFixed(1),
        y2: p1.y.toFixed(1),
        stroke: 'rgba(148, 163, 184, 0.24)',
        'stroke-width': 1.1,
        'stroke-dasharray': '2.5 2.5',
      }));
    }

    // 2. Orthogonal 90-degree corner squares + Right-Hand curl arc from V to B
    if (fVec && vVec && bVec) {
      const sq = 0.28;
      const quads = [
        { a: fVec, b: vVec, fill: 'rgba(251, 113, 133, 0.14)', stroke: 'rgba(253, 224, 71, 0.45)' },
        { a: vVec, b: bVec, fill: 'rgba(56, 189, 248, 0.14)', stroke: 'rgba(56, 189, 248, 0.45)' },
        { a: fVec, b: bVec, fill: 'rgba(251, 113, 133, 0.12)', stroke: 'rgba(251, 113, 133, 0.45)' },
      ];
      const o = P(0, 0, 0);
      for (const q of quads) {
        const pA = P(q.a[0] * sq, q.a[1] * sq, q.a[2] * sq);
        const pB = P(q.b[0] * sq, q.b[1] * sq, q.b[2] * sq);
        const pAB = P((q.a[0] + q.b[0]) * sq, (q.a[1] + q.b[1]) * sq, (q.a[2] + q.b[2]) * sq);
        this.svg.appendChild(svgEl('polygon', {
          points: `${o.x.toFixed(1)},${o.y.toFixed(1)} ${pA.x.toFixed(1)},${pA.y.toFixed(1)} ${pAB.x.toFixed(1)},${pAB.y.toFixed(1)} ${pB.x.toFixed(1)},${pB.y.toFixed(1)}`,
          fill: q.fill,
          stroke: q.stroke,
          'stroke-width': 0.9,
        }));
      }

      // Curl arc from V toward B along the shortest great-circle arc (SLERP)
      const dot = Math.max(-1, Math.min(1, vVec[0] * bVec[0] + vVec[1] * bVec[1] + vVec[2] * bVec[2]));
      const theta = Math.acos(dot);
      const sinTheta = Math.sin(theta);
      if (sinTheta >= 0.05) {
        const arcR = 0.54;
        const arcPts = [];
        for (let i = 0; i <= 14; i++) {
          const u = 0.12 + 0.76 * (i / 14);
          const wV = Math.sin((1 - u) * theta) / sinTheta;
          const wB = Math.sin(u * theta) / sinTheta;
          const pt = P(
            arcR * (wV * vVec[0] + wB * bVec[0]),
            arcR * (wV * vVec[1] + wB * bVec[1]),
            arcR * (wV * vVec[2] + wB * bVec[2])
          );
          arcPts.push(`${pt.x.toFixed(1)},${pt.y.toFixed(1)}`);
        }
        this.svg.appendChild(svgEl('polyline', {
          points: arcPts.join(' '),
          fill: 'none',
          stroke: 'rgba(226, 232, 240, 0.55)',
          'stroke-width': 1.25,
          'stroke-dasharray': '2.5 2',
        }));
      }
    }

    // 3. Depth-sorted active 3D axes arrows (B, V, and F when non-zero)
    const activeAxes = [];
    if (bVec) {
      activeAxes.push({ key: 'B', vec: bVec, color: '#38bdf8' });
    }
    if (vVec) {
      activeAxes.push({ key: 'V', vec: vVec, color: '#fde047' });
    }
    if (fVec) {
      activeAxes.push({ key: 'F', vec: fVec, color: '#fb7185' });
    }

    const projected = activeAxes.map((ax) => {
      const origin = P(0, 0, 0);
      const tip = P(ax.vec[0], ax.vec[1], ax.vec[2]);
      const labelPos = P(ax.vec[0] * 1.22, ax.vec[1] * 1.22, ax.vec[2] * 1.22);
      return { ...ax, origin, tip, labelPos };
    });
    projected.sort((a, b) => a.tip.z - b.tip.z);

    for (const ax of projected) {
      const dx = ax.tip.x - ax.origin.x;
      const dy = ax.tip.y - ax.origin.y;
      const len = Math.hypot(dx, dy);

      if (len < 10) {
        // Foreshortened axis pointing toward/away from viewer: physics circle dot/cross
        this.svg.appendChild(svgEl('circle', {
          cx: ax.tip.x.toFixed(1),
          cy: ax.tip.y.toFixed(1),
          r: 6.5,
          fill: 'rgba(11, 16, 27, 0.85)',
          stroke: ax.color,
          'stroke-width': 2,
        }));
        if (ax.tip.z >= 0) {
          this.svg.appendChild(svgEl('circle', {
            cx: ax.tip.x.toFixed(1),
            cy: ax.tip.y.toFixed(1),
            r: 2.3,
            fill: ax.color,
          }));
        } else {
          const r = 3.5;
          this.svg.appendChild(svgEl('line', {
            x1: (ax.tip.x - r).toFixed(1), y1: (ax.tip.y - r).toFixed(1),
            x2: (ax.tip.x + r).toFixed(1), y2: (ax.tip.y + r).toFixed(1),
            stroke: ax.color, 'stroke-width': 1.6,
          }));
          this.svg.appendChild(svgEl('line', {
            x1: (ax.tip.x - r).toFixed(1), y1: (ax.tip.y + r).toFixed(1),
            x2: (ax.tip.x + r).toFixed(1), y2: (ax.tip.y - r).toFixed(1),
            stroke: ax.color, 'stroke-width': 1.6,
          }));
        }
      } else {
        const ux = dx / len;
        const uy = dy / len;
        const nx = -uy;
        const ny = ux;
        const headLen = Math.min(11, len * 0.36);
        const headHalfW = 4.6;
        const baseX = ax.tip.x - ux * headLen;
        const baseY = ax.tip.y - uy * headLen;

        this.svg.appendChild(svgEl('line', {
          x1: ax.origin.x.toFixed(1),
          y1: ax.origin.y.toFixed(1),
          x2: baseX.toFixed(1),
          y2: baseY.toFixed(1),
          stroke: ax.color,
          'stroke-width': 3.0,
          'stroke-linecap': 'round',
        }));

        const p1x = (baseX + nx * headHalfW).toFixed(1);
        const p1y = (baseY + ny * headHalfW).toFixed(1);
        const p2x = (baseX - nx * headHalfW).toFixed(1);
        const p2y = (baseY - ny * headHalfW).toFixed(1);
        this.svg.appendChild(svgEl('polygon', {
          points: `${ax.tip.x.toFixed(1)},${ax.tip.y.toFixed(1)} ${p1x},${p1y} ${p2x},${p2y}`,
          fill: ax.color,
        }));
      }

      // Label badge near axis tip
      const lx = Math.max(12, Math.min(172, ax.labelPos.x));
      const ly = Math.max(12, Math.min(136, ax.labelPos.y));
      this.svg.appendChild(svgEl('circle', {
        cx: lx.toFixed(1),
        cy: ly.toFixed(1),
        r: 9,
        fill: 'rgba(11, 16, 27, 0.88)',
        stroke: ax.color,
        'stroke-width': 1.2,
      }));
      const txt = svgEl('text', {
        x: lx.toFixed(1),
        y: (ly + 3.6).toFixed(1),
        'text-anchor': 'middle',
        fill: ax.color,
        'font-size': 11,
        'font-weight': 800,
        'font-family': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      });
      txt.textContent = ax.key;
      this.svg.appendChild(txt);
    }

    // 4. Center charge dot
    const o = P(0, 0, 0);
    this.svg.appendChild(svgEl('circle', {
      cx: o.x.toFixed(1),
      cy: o.y.toFixed(1),
      r: 4.5,
      fill: signQ > 0 ? '#f5383d' : '#4270fa',
      stroke: '#ffffff',
      'stroke-width': 1.2,
    }));
  }
}
