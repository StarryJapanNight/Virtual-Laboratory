import { computeShellSurfaceCharges, evaluateConcentricSpheres } from './physics.js';
import { renderMathEl } from './mathRender.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}, text = '') {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  if (text) el.textContent = text;
  return el;
}

export class HollowSphereProfile {
  constructor(svgElRef, subElRef) {
    this.svg = svgElRef;
    this.subEl = subElRef;
    this.lastSignature = '';
  }

  update(sphereCount, charges, showE, showV, expanded = false) {
    const count = Math.max(1, Math.min(3, sphereCount));
    const qSlice = charges.slice(0, count);
    const sig = `${count}|${qSlice.join(',')}|${showE ? 1 : 0}|${showV ? 1 : 0}|${expanded ? 1 : 0}`;
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;

    const shells = computeShellSurfaceCharges(count, qSlice);
    const qTotal = shells[count - 1].qOut;
    const totalStr = qTotal > 0 ? `+${qTotal}` : String(qTotal);
    const shellsLabel = `${count}\\text{ Shell${count > 1 ? 's' : ''}}`;
    renderMathEl(this.subEl, `${shellsLabel} \\cdot Q_{\\text{tot}} = ${totalStr}`, `${count} Shell${count > 1 ? 's' : ''} · Q_tot = ${totalStr}`);
    this.svg.textContent = '';

    const vbW = expanded ? 460 : 196;
    const vbH = expanded ? 276 : 150;
    this.svg.setAttribute('viewBox', `0 0 ${vbW} ${vbH}`);

    const left = expanded ? 40 : 24;
    const right = expanded ? 444 : 188;
    const w = right - left;
    const rMax = 2.45;
    const xOfR = (r) => left + (r / rMax) * w;

    // Sample bounds cleanly across each gap & exterior region for auto-scaling E and V
    let eAbsMax = 1.0;
    const eRegions = [];
    for (let i = 0; i < count; i++) {
      const sh = shells[i];
      const qEnc = sh.qOut;
      const rStart = sh.rOut;
      const rEnd = i < count - 1 ? shells[i + 1].rIn : rMax;
      eRegions.push({ rStart, rEnd, qEnc });
      if (Math.abs(qEnc) > 0) {
        const edgeE = Math.abs(qEnc) / (rStart * rStart);
        if (edgeE > eAbsMax) eAbsMax = edgeE;
      }
    }
    eAbsMax = Math.min(18, eAbsMax);

    let vMin = 0;
    let vMax = 0;
    for (let k = 0; k <= 64; k++) {
      const r = (rMax * k) / 64;
      const v = evaluateConcentricSpheres(r, count, qSlice).potential;
      if (v > vMax) vMax = v;
      if (v < vMin) vMin = v;
    }
    const vAbsMax = Math.max(0.8, Math.max(Math.abs(vMax), Math.abs(vMin)));

    const drawGridGuides = (yTop, yBottom, midY, label, active, labelColor, titleText) => {
      // Shaded innermost cavity r < R_1_in
      this.svg.appendChild(svgEl('rect', {
        x: left,
        y: yTop - 2,
        width: xOfR(shells[0].rIn) - left,
        height: yBottom - yTop + 4,
        rx: 2,
        fill: 'rgba(148, 163, 184, 0.06)',
      }));

      // Shaded metal conductor walls [rIn, rOut] (E = 0, V = const plateaus)
      for (const sh of shells) {
        const x0 = xOfR(sh.rIn);
        const x1 = xOfR(sh.rOut);
        this.svg.appendChild(svgEl('rect', {
          x: x0.toFixed(1),
          y: yTop - 2,
          width: Math.max(2, x1 - x0).toFixed(1),
          height: yBottom - yTop + 4,
          fill: 'rgba(100, 116, 139, 0.26)',
        }));
      }

      if (expanded) {
        for (const frac of [-0.44, 0.44]) {
          const gy = midY - frac * (yBottom - yTop);
          this.svg.appendChild(svgEl('line', {
            x1: left,
            y1: gy.toFixed(1),
            x2: right,
            y2: gy.toFixed(1),
            stroke: 'rgba(148, 163, 184, 0.14)',
            'stroke-width': 1,
            'stroke-dasharray': '3 3',
          }));
        }
        this.svg.appendChild(svgEl('text', {
          x: left + 4,
          y: yTop + 9,
          fill: active ? labelColor : 'rgba(148, 163, 184, 0.55)',
          'font-size': 10,
          'font-weight': 700,
          'font-family': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        }, titleText));
        this.svg.appendChild(svgEl('text', {
          x: left - 6,
          y: midY + 3,
          'text-anchor': 'end',
          fill: 'rgba(148, 163, 184, 0.68)',
          'font-size': 9.5,
          'font-family': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        }, '0'));
      }

      // Zero axis
      this.svg.appendChild(svgEl('line', {
        x1: left,
        y1: midY,
        x2: right,
        y2: midY,
        stroke: 'rgba(148, 163, 184, 0.4)',
        'stroke-width': expanded ? 1.2 : 1,
      }));

      this.svg.appendChild(svgEl('text', {
        x: expanded ? 12 : 6,
        y: midY + 4,
        fill: active ? labelColor : 'rgba(148, 163, 184, 0.5)',
        'font-size': expanded ? 12 : 10,
        'font-weight': 700,
        'font-family': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      }, label));
    };

    // 1. E(r) plot (0 in cavity & inside each conducting wall, Q_enc/r^2 in air gaps)
    const eTop = expanded ? 14 : 14;
    const eBot = expanded ? 120 : 66;
    const eMid = (eTop + eBot) * 0.5;
    const eHalf = (eBot - eTop) * (expanded ? 0.42 : 0.44);
    drawGridGuides(eTop, eBot, eMid, 'E', showE, '#4ade80', 'E(r) = Q_enc(r) / (4πε₀ r²)');

    const ePts = [`${left.toFixed(1)},${eMid.toFixed(1)}`];
    for (let i = 0; i < count; i++) {
      const sh = shells[i];
      // Conductor wall: E = 0 across [rIn, rOut]
      ePts.push(`${xOfR(sh.rIn).toFixed(1)},${eMid.toFixed(1)}`);
      ePts.push(`${xOfR(sh.rOut).toFixed(1)},${eMid.toFixed(1)}`);

      const reg = eRegions[i];
      const steps = expanded ? 20 : 14;
      for (let s = 0; s <= steps; s++) {
        const r = reg.rStart + ((reg.rEnd - reg.rStart) * s) / steps;
        const val = reg.qEnc / (r * r);
        const clamped = Math.max(-eAbsMax, Math.min(eAbsMax, val));
        const y = eMid - (clamped / eAbsMax) * eHalf;
        ePts.push(`${xOfR(r).toFixed(1)},${y.toFixed(1)}`);
      }
      if (i < count - 1) {
        ePts.push(`${xOfR(reg.rEnd).toFixed(1)},${eMid.toFixed(1)}`);
      }
    }
    this.svg.appendChild(svgEl('polyline', {
      points: ePts.join(' '),
      fill: 'none',
      stroke: '#4ade80',
      'stroke-width': expanded ? 2.6 : 2.0,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: showE ? 1 : 0.28,
    }));

    if (expanded) {
      this.svg.appendChild(svgEl('text', {
        x: ((left + xOfR(shells[0].rIn)) * 0.5).toFixed(1),
        y: eMid - 8,
        'text-anchor': 'middle',
        fill: '#94a3b8',
        'font-size': 9.5,
        'font-family': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      }, 'E=0'));

      for (let i = 0; i < eRegions.length; i++) {
        const reg = eRegions[i];
        const midX = xOfR(0.5 * (reg.rStart + reg.rEnd));
        const qTxt = reg.qEnc > 0 ? `+${reg.qEnc}` : String(reg.qEnc);
        this.svg.appendChild(svgEl('text', {
          x: midX.toFixed(1),
          y: reg.qEnc >= 0 ? eTop + 22 : eBot - 8,
          'text-anchor': 'middle',
          fill: reg.qEnc === 0 ? '#94a3b8' : '#86efac',
          'font-size': 9.5,
          'font-weight': 700,
          'font-family': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        }, `Q_enc=${qTxt}`));
      }
    }

    // 2. V(r) plot (flat plateaus in cavity and conducting walls)
    const vTop = expanded ? 144 : 80;
    const vBot = expanded ? 248 : 132;
    const vMid = (vTop + vBot) * 0.5;
    const vHalf = (vBot - vTop) * (expanded ? 0.42 : 0.44);
    const v0 = evaluateConcentricSpheres(0, count, qSlice).potential;
    const vCol = v0 > 0.05 ? '#fb7185' : v0 < -0.05 ? '#60a5fa' : '#cbd5e1';
    drawGridGuides(vTop, vBot, vMid, 'V', showV, vCol, 'V(r) = Σ q_i / (4πε₀ max(r, R_i))');

    const vPts = [];
    const vSamples = expanded ? 96 : 72;
    for (let k = 0; k <= vSamples; k++) {
      const r = (rMax * k) / vSamples;
      const v = evaluateConcentricSpheres(r, count, qSlice).potential;
      const y = vMid - (v / vAbsMax) * vHalf;
      vPts.push(`${xOfR(r).toFixed(1)},${y.toFixed(1)}`);
    }
    this.svg.appendChild(svgEl('polyline', {
      points: vPts.join(' '),
      fill: 'none',
      stroke: vCol,
      'stroke-width': expanded ? 2.6 : 2.1,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: showV ? 1 : 0.28,
    }));

    // Bottom shell mid-radius labels S1, S2, S3 (and Cavity / Exterior labels when expanded)
    const labelY = expanded ? 267 : 146;
    if (expanded) {
      this.svg.appendChild(svgEl('text', {
        x: ((left + xOfR(shells[0].rIn)) * 0.5).toFixed(1),
        y: labelY,
        'text-anchor': 'middle',
        fill: '#94a3b8',
        'font-size': 9.5,
      }, 'Cavity'));
      const lastOut = shells[count - 1].rOut;
      this.svg.appendChild(svgEl('text', {
        x: ((xOfR(lastOut) + right) * 0.5).toFixed(1),
        y: labelY,
        'text-anchor': 'middle',
        fill: '#94a3b8',
        'font-size': 9.5,
      }, 'Exterior'));
    }

    for (let i = 0; i < count; i++) {
      const rMid = 0.5 * (shells[i].rIn + shells[i].rOut);
      this.svg.appendChild(svgEl('text', {
        x: xOfR(rMid).toFixed(1),
        y: labelY,
        'text-anchor': 'middle',
        fill: '#cbd5e1',
        'font-size': expanded ? 10 : 8.5,
        'font-weight': 700,
        'font-family': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      }, expanded ? `Shell ${i + 1}` : `S${i + 1}`));
    }
  }
}
