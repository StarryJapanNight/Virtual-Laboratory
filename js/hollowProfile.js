import {
  CAPACITOR_HALF_GAP,
  CAPACITOR_HALF_THICKNESS,
  computeShellSurfaceCharges,
  CYL_CAP_INNER_RADIUS,
  CYL_CAP_OUTER_INNER_RADIUS,
  CYL_CAP_OUTER_OUTER_RADIUS,
  evaluateConcentricSpheres,
} from './physics.js?v=13';
import { TWO_CHARGE_RADIUS, TWO_CHARGE_SEPARATION } from './fieldSolver.js?v=30';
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

  drawPanelAxes(left, right, yTop, yBottom, midY, label, active, labelColor, titleText, expanded) {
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
  }

  update(sphereCount, charges, showE, showV, expanded = false) {
    const count = Math.max(1, Math.min(3, sphereCount));
    const qSlice = charges.slice(0, count);
    const sig = `hollow|${count}|${qSlice.join(',')}|${showE ? 1 : 0}|${showV ? 1 : 0}|${expanded ? 1 : 0}`;
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;

    const shells = computeShellSurfaceCharges(count, qSlice);
    const qTotal = shells[count - 1].qOut;
    const totalStr = qTotal > 0 ? `+${qTotal}` : String(qTotal);
    const shellsLabel = `${count}\\text{ Shell${count > 1 ? 's' : ''}}`;
    renderMathEl(this.subEl, `${shellsLabel} \\cdot Q_{\\text{tot}} = ${totalStr}`, `${count} Shell${count > 1 ? 's' : ''} · Q_tot = ${totalStr}`);
    this.svg.textContent = '';

    const vbW = expanded ? 460 : 276;
    const vbH = expanded ? 276 : 150;
    this.svg.setAttribute('viewBox', `0 0 ${vbW} ${vbH}`);

    const left = expanded ? 40 : 24;
    const right = expanded ? 444 : 266;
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

      this.drawPanelAxes(left, right, yTop, yBottom, midY, label, active, labelColor, titleText, expanded);
    };

    // 1. E(r) plot (0 in cavity & inside each conducting wall, Q_enc/r^2 in air gaps)
    const eTop = expanded ? 14 : 14;
    const eBot = expanded ? 120 : 66;
    const eMid = (eTop + eBot) * 0.5;
    const eHalf = (eBot - eTop) * (expanded ? 0.42 : 0.44);
    drawGridGuides(eTop, eBot, eMid, 'E', showE, '#4ade80', 'Electric Field E(r)');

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
    drawGridGuides(vTop, vBot, vMid, 'V', showV, vCol, 'Electric Potential V(r)');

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

  updateCapacitor(polaritySign, showE, showV, expanded = false) {
    const sign = polaritySign >= 0 ? 1 : -1;
    const sig = `cap|${sign}|${showE ? 1 : 0}|${showV ? 1 : 0}|${expanded ? 1 : 0}`;
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;

    renderMathEl(
      this.subEl,
      sign > 0 ? '+\\text{Top} / -\\text{Bot}' : '-\\text{Top} / +\\text{Bot}',
      sign > 0 ? '+Top / −Bot' : '−Top / +Bot'
    );
    this.svg.textContent = '';

    const vbW = expanded ? 460 : 276;
    const vbH = expanded ? 276 : 150;
    this.svg.setAttribute('viewBox', `0 0 ${vbW} ${vbH}`);

    const left = expanded ? 40 : 24;
    const right = expanded ? 444 : 266;
    const w = right - left;
    const ySpan = 1.45;
    const xOfY = (y) => left + ((y + ySpan) / (2 * ySpan)) * w;
    const halfGap = CAPACITOR_HALF_GAP;
    const halfT = CAPACITOR_HALF_THICKNESS;
    const botPlateFill = sign > 0 ? 'rgba(96, 165, 250, 0.25)' : 'rgba(251, 113, 133, 0.25)';
    const topPlateFill = sign > 0 ? 'rgba(251, 113, 133, 0.25)' : 'rgba(96, 165, 250, 0.25)';

    const drawGuides = (yTop, yBottom, midY, label, active, labelColor, titleText) => {
      const plates = [
        { y0: -halfGap - halfT, y1: -halfGap + halfT, fill: botPlateFill },
        { y0: halfGap - halfT, y1: halfGap + halfT, fill: topPlateFill },
      ];
      for (const pl of plates) {
        const x0 = xOfY(pl.y0);
        const x1 = xOfY(pl.y1);
        this.svg.appendChild(svgEl('rect', {
          x: x0.toFixed(1),
          y: yTop - 2,
          width: Math.max(4, x1 - x0).toFixed(1),
          height: yBottom - yTop + 4,
          fill: pl.fill,
        }));
      }
      this.svg.appendChild(svgEl('line', {
        x1: xOfY(0).toFixed(1),
        y1: yTop - 2,
        x2: xOfY(0).toFixed(1),
        y2: yBottom + 2,
        stroke: 'rgba(148, 163, 184, 0.24)',
        'stroke-width': 1,
        'stroke-dasharray': '3 3',
      }));
      this.drawPanelAxes(left, right, yTop, yBottom, midY, label, active, labelColor, titleText, expanded);
    };

    // 1. E_y(y): 0 inside solid metal plates, strong uniform (-sign * E0) inside gap, weak finite perpendicular E outside
    const eTop = 14;
    const eBot = expanded ? 120 : 66;
    const eMid = (eTop + eBot) * 0.5;
    const eHalf = (eBot - eTop) * (expanded ? 0.36 : 0.38);
    drawGuides(eTop, eBot, eMid, 'E', showE, '#4ade80', 'Electric Field E_y(y)');

    const xOutL = xOfY(-halfGap - halfT);
    const xGapL = xOfY(-halfGap + halfT);
    const xGapR = xOfY(halfGap - halfT);
    const xOutR = xOfY(halfGap + halfT);
    const eGapY = eMid + sign * eHalf; // +Top/-Bot -> strong downward (-Y) inside gap
    const extFrac = (d) => 0.32 / (1 + d * d * 2.2);
    const ePtsLeft = [];
    const extSteps = expanded ? 16 : 12;
    for (let k = 0; k <= extSteps; k++) {
      const y = -ySpan + ((-halfGap - halfT - (-ySpan)) * k) / extSteps;
      const d = (-halfGap - halfT) - y;
      const eyNorm = sign * extFrac(d);
      ePtsLeft.push(`${xOfY(y).toFixed(1)},${(eMid - eyNorm * eHalf).toFixed(1)}`);
    }
    const ePtsRight = [];
    for (let k = 0; k <= extSteps; k++) {
      const y = (halfGap + halfT) + ((ySpan - (halfGap + halfT)) * k) / extSteps;
      const d = y - (halfGap + halfT);
      const eyNorm = sign * extFrac(d);
      ePtsRight.push(`${xOfY(y).toFixed(1)},${(eMid - eyNorm * eHalf).toFixed(1)}`);
    }
    const ePts = [
      ...ePtsLeft,
      `${xOutL.toFixed(1)},${eMid.toFixed(1)}`,
      `${xGapL.toFixed(1)},${eMid.toFixed(1)}`,
      `${xGapL.toFixed(1)},${eGapY.toFixed(1)}`,
      `${xGapR.toFixed(1)},${eGapY.toFixed(1)}`,
      `${xGapR.toFixed(1)},${eMid.toFixed(1)}`,
      `${xOutR.toFixed(1)},${eMid.toFixed(1)}`,
      ...ePtsRight,
    ];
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
      for (const cx of [(left + xOutL) * 0.5, (xOutR + right) * 0.5]) {
        this.svg.appendChild(svgEl('text', {
          x: cx.toFixed(1),
          y: sign > 0 ? eMid + 14 : eMid - 8,
          'text-anchor': 'middle',
          fill: '#86efac',
          'font-size': 9.0,
          'font-family': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        }, 'Weak E_ext'));
      }
      this.svg.appendChild(svgEl('text', {
        x: xOfY(0).toFixed(1),
        y: sign > 0 ? eGapY - 8 : eGapY + 14,
        'text-anchor': 'middle',
        fill: '#86efac',
        'font-size': 9.5,
        'font-weight': 700,
        'font-family': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      }, sign > 0 ? 'Strong E_y ≈ −σ/ε₀' : 'Strong E_y ≈ +σ/ε₀'));
    }

    // 2. V(y): smooth exterior decay, flat constant at each solid plate, linear ramp through V = 0 across gap
    const vTop = expanded ? 144 : 80;
    const vBot = expanded ? 248 : 132;
    const vMid = (vTop + vBot) * 0.5;
    const vHalf = (vBot - vTop) * (expanded ? 0.38 : 0.40);
    const vColorLeft = sign > 0 ? '#60a5fa' : '#fb7185';
    const vColorRight = sign > 0 ? '#fb7185' : '#60a5fa';
    drawGuides(vTop, vBot, vMid, 'V', showV, vColorRight, 'Electric Potential V(y)');

    const vYBot = vMid + sign * vHalf;
    const vYTop = vMid - sign * vHalf;
    const xZero = xOfY(0);
    const vExtDecay = (d) => 1 / (1 + d * 0.9);
    const vLeftPts = [];
    for (let k = 0; k <= extSteps; k++) {
      const y = -ySpan + ((-halfGap - halfT - (-ySpan)) * k) / extSteps;
      const d = (-halfGap - halfT) - y;
      const val = -sign * vExtDecay(d);
      vLeftPts.push(`${xOfY(y).toFixed(1)},${(vMid - val * vHalf).toFixed(1)}`);
    }
    vLeftPts.push(`${xOutL.toFixed(1)},${vYBot.toFixed(1)}`);
    vLeftPts.push(`${xGapL.toFixed(1)},${vYBot.toFixed(1)}`);
    vLeftPts.push(`${xZero.toFixed(1)},${vMid.toFixed(1)}`);

    const vRightPts = [
      `${xZero.toFixed(1)},${vMid.toFixed(1)}`,
      `${xGapR.toFixed(1)},${vYTop.toFixed(1)}`,
      `${xOutR.toFixed(1)},${vYTop.toFixed(1)}`,
    ];
    for (let k = 0; k <= extSteps; k++) {
      const y = (halfGap + halfT) + ((ySpan - (halfGap + halfT)) * k) / extSteps;
      const d = y - (halfGap + halfT);
      const val = sign * vExtDecay(d);
      vRightPts.push(`${xOfY(y).toFixed(1)},${(vMid - val * vHalf).toFixed(1)}`);
    }
    this.svg.appendChild(svgEl('polyline', {
      points: vLeftPts.join(' '),
      fill: 'none',
      stroke: vColorLeft,
      'stroke-width': expanded ? 2.6 : 2.1,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: showV ? 1 : 0.28,
    }));
    this.svg.appendChild(svgEl('polyline', {
      points: vRightPts.join(' '),
      fill: 'none',
      stroke: vColorRight,
      'stroke-width': expanded ? 2.6 : 2.1,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: showV ? 1 : 0.28,
    }));
    this.svg.appendChild(svgEl('circle', {
      cx: xZero.toFixed(1),
      cy: vMid.toFixed(1),
      r: expanded ? 3.2 : 2.4,
      fill: '#e2e8f0',
      opacity: showV ? 0.92 : 0.28,
    }));

    const labelY = expanded ? 267 : 146;
    const labels = expanded
      ? [
          { y: -halfGap, text: sign > 0 ? 'Bot (−)' : 'Bot (+)', fill: sign > 0 ? '#60a5fa' : '#fb7185' },
          { y: 0, text: 'Mid (0)', fill: '#94a3b8' },
          { y: halfGap, text: sign > 0 ? 'Top (+)' : 'Top (−)', fill: sign > 0 ? '#fb7185' : '#60a5fa' },
        ]
      : [
          { y: -halfGap, text: sign > 0 ? '−d/2 (−)' : '−d/2 (+)', fill: sign > 0 ? '#60a5fa' : '#fb7185' },
          { y: 0, text: '0', fill: '#94a3b8' },
          { y: halfGap, text: sign > 0 ? '+d/2 (+)' : '+d/2 (−)', fill: sign > 0 ? '#fb7185' : '#60a5fa' },
        ];
    for (const item of labels) {
      this.svg.appendChild(svgEl('text', {
        x: xOfY(item.y).toFixed(1),
        y: labelY,
        'text-anchor': 'middle',
        fill: item.fill,
        'font-size': expanded ? 10 : 8.5,
        'font-weight': 700,
        'font-family': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      }, item.text));
    }
  }

  updateTwoCharges(pair, showE, showV, expanded = false) {
    const q1 = pair.q1;
    const q2 = pair.q2;
    const sig = `two|${pair.id}|${showE ? 1 : 0}|${showV ? 1 : 0}|${expanded ? 1 : 0}`;
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;

    const q1Sym = q1 > 0 ? '+' : '-';
    const q2Sym = q2 > 0 ? '+' : '-';
    renderMathEl(
      this.subEl,
      `q_1(${q1Sym})\\ /\\ q_2(${q2Sym})`,
      `q₁(${q1 > 0 ? '+' : '−'}) / q₂(${q2 > 0 ? '+' : '−'})`
    );
    this.svg.textContent = '';

    const vbW = expanded ? 460 : 276;
    const vbH = expanded ? 276 : 150;
    this.svg.setAttribute('viewBox', `0 0 ${vbW} ${vbH}`);

    const left = expanded ? 40 : 24;
    const right = expanded ? 444 : 266;
    const w = right - left;
    const xSpan = 2.45;
    const sep = TWO_CHARGE_SEPARATION;
    const rSphere = TWO_CHARGE_RADIUS;
    const xOf = (x) => left + ((x + xSpan) / (2 * xSpan)) * w;

    const drawGuides = (yTop, yBottom, midY, label, active, labelColor, titleText) => {
      const spheres = [
        { cx: -sep, fill: q1 > 0 ? 'rgba(251, 113, 133, 0.24)' : 'rgba(96, 165, 250, 0.24)' },
        { cx: sep, fill: q2 > 0 ? 'rgba(251, 113, 133, 0.24)' : 'rgba(96, 165, 250, 0.24)' },
      ];
      for (const sp of spheres) {
        const x0 = xOf(sp.cx - rSphere);
        const x1 = xOf(sp.cx + rSphere);
        this.svg.appendChild(svgEl('rect', {
          x: x0.toFixed(1),
          y: yTop - 2,
          width: Math.max(4, x1 - x0).toFixed(1),
          height: yBottom - yTop + 4,
          rx: 2,
          fill: sp.fill,
        }));
      }
      this.svg.appendChild(svgEl('line', {
        x1: xOf(0).toFixed(1),
        y1: yTop - 2,
        x2: xOf(0).toFixed(1),
        y2: yBottom + 2,
        stroke: 'rgba(148, 163, 184, 0.24)',
        'stroke-width': 1,
        'stroke-dasharray': '3 3',
      }));
      this.drawPanelAxes(left, right, yTop, yBottom, midY, label, active, labelColor, titleText, expanded);
    };

    // 1. E_x(x) along the charge axis outside the two charge spheres (log-compressed so midplane E stays readable)
    const eTop = 14;
    const eBot = expanded ? 120 : 66;
    const eMid = (eTop + eBot) * 0.5;
    const eHalf = (eBot - eTop) * (expanded ? 0.42 : 0.44);
    drawGuides(eTop, eBot, eMid, 'E', showE, '#4ade80', 'Electric Field E_x(x)');

    const evalEx = (x) => {
      const dx1 = x + sep;
      const dx2 = x - sep;
      return (q1 * dx1) / Math.pow(Math.abs(dx1), 3) + (q2 * dx2) / Math.pow(Math.abs(dx2), 3);
    };
    const eLogScale = 0.55;
    const eLogMax = Math.log1p(eLogScale * 26);
    const normEx = (val) => Math.max(-1, Math.min(1, (Math.sign(val) * Math.log1p(eLogScale * Math.abs(val))) / eLogMax));

    const eIntervals = [
      [-xSpan, -sep - rSphere],
      [-sep + rSphere, sep - rSphere],
      [sep + rSphere, xSpan],
    ];
    for (const [xa, xb] of eIntervals) {
      const pts = [];
      const steps = expanded ? 28 : 20;
      for (let i = 0; i <= steps; i++) {
        const x = xa + ((xb - xa) * i) / steps;
        const y = eMid - normEx(evalEx(x)) * eHalf;
        pts.push(`${xOf(x).toFixed(1)},${y.toFixed(1)}`);
      }
      this.svg.appendChild(svgEl('polyline', {
        points: pts.join(' '),
        fill: 'none',
        stroke: '#4ade80',
        'stroke-width': expanded ? 2.6 : 2.0,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        opacity: showE ? 1 : 0.28,
      }));
    }

    if (expanded) {
      const eZeroNote = q1 !== q2 ? `E_x(0) > 0` : 'E_x(0) = 0';
      this.svg.appendChild(svgEl('text', {
        x: xOf(0).toFixed(1),
        y: q1 !== q2 ? eTop + 20 : eMid - 8,
        'text-anchor': 'middle',
        fill: '#86efac',
        'font-size': 9.5,
        'font-weight': 700,
        'font-family': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      }, eZeroNote));
    }

    // 2. V(x) continuous softened Coulomb potential colored red (+V) and blue (-V)
    const vTop = expanded ? 144 : 80;
    const vBot = expanded ? 248 : 132;
    const vMid = (vTop + vBot) * 0.5;
    const vHalf = (vBot - vTop) * (expanded ? 0.42 : 0.44);
    const vHeaderCol = q1 === q2 ? (q1 > 0 ? '#fb7185' : '#60a5fa') : '#fb7185';
    drawGuides(vTop, vBot, vMid, 'V', showV, vHeaderCol, 'Electric Potential V(x)');

    const evalV = (x) => {
      const d1 = Math.hypot(x + sep, 0.26);
      const d2 = Math.hypot(x - sep, 0.26);
      return q1 / d1 + q2 / d2;
    };
    const vPeak = Math.max(1.5, Math.abs(evalV(-sep)), Math.abs(evalV(sep)));
    const drawVChunk = (xStart, xEnd, color) => {
      const pts = [];
      const steps = expanded ? 48 : 34;
      for (let i = 0; i <= steps; i++) {
        const x = xStart + ((xEnd - xStart) * i) / steps;
        const val = Math.max(-1, Math.min(1, evalV(x) / vPeak));
        const y = vMid - val * vHalf;
        pts.push(`${xOf(x).toFixed(1)},${y.toFixed(1)}`);
      }
      this.svg.appendChild(svgEl('polyline', {
        points: pts.join(' '),
        fill: 'none',
        stroke: color,
        'stroke-width': expanded ? 2.6 : 2.1,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        opacity: showV ? 1 : 0.28,
      }));
    };

    if (q1 !== q2) {
      drawVChunk(-xSpan, 0, q1 > 0 ? '#fb7185' : '#60a5fa');
      drawVChunk(0, xSpan, q2 > 0 ? '#fb7185' : '#60a5fa');
      this.svg.appendChild(svgEl('circle', {
        cx: xOf(0).toFixed(1),
        cy: vMid.toFixed(1),
        r: expanded ? 3.2 : 2.4,
        fill: '#e2e8f0',
        opacity: showV ? 0.92 : 0.28,
      }));
    } else {
      drawVChunk(-xSpan, xSpan, q1 > 0 ? '#fb7185' : '#60a5fa');
    }

    const labelY = expanded ? 267 : 146;
    const labels = [
      { x: -sep, text: q1 > 0 ? 'q₁ (+)' : 'q₁ (−)', fill: q1 > 0 ? '#fb7185' : '#60a5fa' },
      { x: 0, text: expanded ? 'Mid (0)' : '0', fill: '#94a3b8' },
      { x: sep, text: q2 > 0 ? 'q₂ (+)' : 'q₂ (−)', fill: q2 > 0 ? '#fb7185' : '#60a5fa' },
    ];
    for (const item of labels) {
      this.svg.appendChild(svgEl('text', {
        x: xOf(item.x).toFixed(1),
        y: labelY,
        'text-anchor': 'middle',
        fill: item.fill,
        'font-size': expanded ? 10 : 8.5,
        'font-weight': 700,
        'font-family': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      }, item.text));
    }
  }

  updateCylindricalCapacitor(polaritySign, showE, showV, expanded = false) {
    const sign = polaritySign >= 0 ? 1 : -1;
    const sig = `cyl|${sign}|${showE ? 1 : 0}|${showV ? 1 : 0}|${expanded ? 1 : 0}`;
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;

    renderMathEl(
      this.subEl,
      sign > 0 ? '+\\text{Inner} / -\\text{Outer}' : '-\\text{Inner} / +\\text{Outer}',
      sign > 0 ? '+Inner / −Outer' : '−Inner / +Outer'
    );
    this.svg.textContent = '';

    const vbW = expanded ? 460 : 276;
    const vbH = expanded ? 276 : 150;
    this.svg.setAttribute('viewBox', `0 0 ${vbW} ${vbH}`);

    const left = expanded ? 40 : 24;
    const right = expanded ? 444 : 266;
    const w = right - left;
    const a = CYL_CAP_INNER_RADIUS;
    const bIn = CYL_CAP_OUTER_INNER_RADIUS;
    const bOut = CYL_CAP_OUTER_OUTER_RADIUS;
    const rMax = 1.40;
    const xOfR = (r) => left + (r / rMax) * w;

    const innerFill = sign > 0 ? 'rgba(251, 113, 133, 0.25)' : 'rgba(96, 165, 250, 0.25)';
    const outerFill = sign > 0 ? 'rgba(96, 165, 250, 0.25)' : 'rgba(251, 113, 133, 0.25)';
    const innerColor = sign > 0 ? '#fb7185' : '#60a5fa';
    const outerColor = sign > 0 ? '#60a5fa' : '#fb7185';
    const rMidZero = Math.sqrt(a * bIn);

    const drawGuides = (yTop, yBottom, midY, label, active, labelColor, titleText) => {
      const bands = [
        { r0: 0, r1: a, fill: innerFill },
        { r0: bIn, r1: bOut, fill: outerFill },
      ];
      for (const bd of bands) {
        const x0 = xOfR(bd.r0);
        const x1 = xOfR(bd.r1);
        this.svg.appendChild(svgEl('rect', {
          x: x0.toFixed(1),
          y: yTop - 2,
          width: Math.max(3, x1 - x0).toFixed(1),
          height: yBottom - yTop + 4,
          fill: bd.fill,
        }));
      }
      this.svg.appendChild(svgEl('line', {
        x1: xOfR(rMidZero).toFixed(1),
        y1: yTop - 2,
        x2: xOfR(rMidZero).toFixed(1),
        y2: yBottom + 2,
        stroke: 'rgba(148, 163, 184, 0.24)',
        'stroke-width': 1,
        'stroke-dasharray': '3 3',
      }));
      this.drawPanelAxes(left, right, yTop, yBottom, midY, label, active, labelColor, titleText, expanded);
    };

    // 1. E(r): 0 inside inner metal (r < a), sign*(a/r) in gap (a < r < b), 0 outside (r > b)
    const eTop = 14;
    const eBot = expanded ? 120 : 66;
    const eMid = (eTop + eBot) * 0.5;
    const eHalf = (eBot - eTop) * (expanded ? 0.42 : 0.44);
    drawGuides(eTop, eBot, eMid, 'E', showE, '#4ade80', 'Electric Field E(r)');

    const xA = xOfR(a);
    const xBIn = xOfR(bIn);
    const ePts = [`${left.toFixed(1)},${eMid.toFixed(1)}`, `${xA.toFixed(1)},${eMid.toFixed(1)}`];
    const gapSteps = expanded ? 28 : 20;
    for (let k = 0; k <= gapSteps; k++) {
      const r = a + ((bIn - a) * k) / gapSteps;
      const eNorm = sign * (a / r);
      ePts.push(`${xOfR(r).toFixed(1)},${(eMid - eNorm * eHalf).toFixed(1)}`);
    }
    ePts.push(`${xBIn.toFixed(1)},${eMid.toFixed(1)}`, `${right.toFixed(1)},${eMid.toFixed(1)}`);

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
        x: xOfR(0.5 * (a + bIn)).toFixed(1),
        y: sign > 0 ? eTop + 22 : eBot - 8,
        'text-anchor': 'middle',
        fill: '#86efac',
        'font-size': 9.5,
        'font-weight': 700,
        'font-family': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      }, 'E ∝ 1/r'));
    }

    // 2. V(r): flat inner plateau, logarithmic decay across [a, b], flat outer plateau
    const vTop = expanded ? 144 : 80;
    const vBot = expanded ? 248 : 132;
    const vMid = (vTop + vBot) * 0.5;
    const vHalf = (vBot - vTop) * (expanded ? 0.38 : 0.40);
    drawGuides(vTop, vBot, vMid, 'V', showV, innerColor, 'Electric Potential V(r)');

    const vInY = vMid - sign * vHalf;
    const vOutY = vMid + sign * vHalf;
    const lnRatio = Math.log(bIn / a);

    const vLeftPts = [`${left.toFixed(1)},${vInY.toFixed(1)}`, `${xA.toFixed(1)},${vInY.toFixed(1)}`];
    for (let k = 1; k <= gapSteps; k++) {
      const r = a + ((rMidZero - a) * k) / gapSteps;
      const val = sign * (1 - (2 * Math.log(r / a)) / lnRatio);
      vLeftPts.push(`${xOfR(r).toFixed(1)},${(vMid - val * vHalf).toFixed(1)}`);
    }
    const vRightPts = [`${xOfR(rMidZero).toFixed(1)},${vMid.toFixed(1)}`];
    for (let k = 1; k <= gapSteps; k++) {
      const r = rMidZero + ((bIn - rMidZero) * k) / gapSteps;
      const val = sign * (1 - (2 * Math.log(r / a)) / lnRatio);
      vRightPts.push(`${xOfR(r).toFixed(1)},${(vMid - val * vHalf).toFixed(1)}`);
    }
    vRightPts.push(`${right.toFixed(1)},${vOutY.toFixed(1)}`);

    for (const seg of [
      { pts: vLeftPts, col: innerColor },
      { pts: vRightPts, col: outerColor },
    ]) {
      this.svg.appendChild(svgEl('polyline', {
        points: seg.pts.join(' '),
        fill: 'none',
        stroke: seg.col,
        'stroke-width': expanded ? 2.6 : 2.1,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        opacity: showV ? 1 : 0.28,
      }));
    }
    this.svg.appendChild(svgEl('circle', {
      cx: xOfR(rMidZero).toFixed(1),
      cy: vMid.toFixed(1),
      r: expanded ? 3.2 : 2.4,
      fill: '#e2e8f0',
      opacity: showV ? 0.92 : 0.28,
    }));

    const labelY = expanded ? 267 : 146;
    const labels = [
      { r: a, text: sign > 0 ? 'a (+)' : 'a (−)', fill: innerColor },
      { r: rMidZero, text: expanded ? 'V=0' : '0', fill: '#94a3b8' },
      { r: 0.5 * (bIn + bOut), text: sign > 0 ? 'b (−)' : 'b (+)', fill: outerColor },
    ];
    for (const item of labels) {
      this.svg.appendChild(svgEl('text', {
        x: xOfR(item.r).toFixed(1),
        y: labelY,
        'text-anchor': 'middle',
        fill: item.fill,
        'font-size': expanded ? 10 : 8.5,
        'font-weight': 700,
        'font-family': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      }, item.text));
    }
  }

  updateStraightWire(currentAmps, polaritySign, showE, showB, expanded = false) {
    const sign = polaritySign >= 0 ? 1 : -1;
    const iRounded = Math.round(currentAmps * 10) / 10;
    const sig = `straight|${iRounded.toFixed(1)}|${sign}|${showE ? 1 : 0}|${showB ? 1 : 0}|${expanded ? 1 : 0}`;
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;

    const iText = Math.abs(iRounded) < 0.05
      ? '0.0'
      : `${iRounded > 0 ? '+' : ''}${iRounded.toFixed(1)}`;
    renderMathEl(this.subEl, `I = ${iText}\\ \\text{A}`, `I = ${iText} A`);
    this.svg.textContent = '';

    const vbW = expanded ? 460 : 276;
    const vbH = expanded ? 276 : 150;
    this.svg.setAttribute('viewBox', `0 0 ${vbW} ${vbH}`);

    const left = expanded ? 40 : 24;
    const right = expanded ? 444 : 266;
    const w = right - left;
    const rWire = 0.175;
    const rMax = 1.15;
    const xOfR = (r) => left + (r / rMax) * w;

    const drawGuides = (yTop, yBottom, midY, label, active, labelColor, titleText) => {
      const xR = xOfR(rWire);
      this.svg.appendChild(svgEl('rect', {
        x: left.toFixed(1),
        y: yTop - 2,
        width: Math.max(4, xR - left).toFixed(1),
        height: yBottom - yTop + 4,
        rx: 2,
        fill: 'rgba(148, 163, 184, 0.22)',
      }));
      this.svg.appendChild(svgEl('line', {
        x1: xR.toFixed(1),
        y1: yTop - 2,
        x2: xR.toFixed(1),
        y2: yBottom + 2,
        stroke: 'rgba(148, 163, 184, 0.34)',
        'stroke-width': 1,
        'stroke-dasharray': '3 3',
      }));
      this.drawPanelAxes(left, right, yTop, yBottom, midY, label, active, labelColor, titleText, expanded);
    };

    // 1. E(r): 0 inside conducting wire core [0, R], 1/r radial decay outside [R, rMax]
    const eTop = 14;
    const eBot = expanded ? 120 : 66;
    const eMid = (eTop + eBot) * 0.5;
    const eHalf = (eBot - eTop) * (expanded ? 0.42 : 0.44);
    drawGuides(eTop, eBot, eMid, 'E', showE, '#4ade80', 'Electric Field E(r)');

    const xR = xOfR(rWire);
    const ePts = [`${left.toFixed(1)},${eMid.toFixed(1)}`, `${xR.toFixed(1)},${eMid.toFixed(1)}`];
    const steps = expanded ? 36 : 26;
    for (let k = 0; k <= steps; k++) {
      const r = rWire + ((rMax - rWire) * k) / steps;
      const eNorm = sign * (rWire / r);
      ePts.push(`${xOfR(r).toFixed(1)},${(eMid - eNorm * eHalf).toFixed(1)}`);
    }
    this.svg.appendChild(svgEl('polyline', {
      points: ePts.join(' '),
      fill: 'none',
      stroke: '#4ade80',
      'stroke-width': expanded ? 2.6 : 2.0,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: showE ? 1 : 0.4,
    }));

    if (expanded) {
      this.svg.appendChild(svgEl('text', {
        x: xOfR(0.55).toFixed(1),
        y: sign > 0 ? eTop + 22 : eBot - 8,
        'text-anchor': 'middle',
        fill: '#86efac',
        'font-size': 9.5,
        'font-weight': 700,
        'font-family': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      }, 'E ∝ 1/r'));
    }

    // 2. B(r): linear ramp inside wire core [0, R], 1/r decay outside [R, rMax], scaled by I
    const bTop = expanded ? 144 : 80;
    const bBot = expanded ? 248 : 132;
    const bMid = (bTop + bBot) * 0.5;
    const bHalf = (bBot - bTop) * (expanded ? 0.42 : 0.44);
    drawGuides(bTop, bBot, bMid, 'B', showB, '#38bdf8', 'Magnetic Field B(r)');

    const iNorm = Math.max(-1, Math.min(1, iRounded / 10));
    const bPts = [`${left.toFixed(1)},${bMid.toFixed(1)}`];
    for (let k = 0; k <= steps; k++) {
      const r = rWire + ((rMax - rWire) * k) / steps;
      const bNorm = iNorm * (rWire / r);
      bPts.push(`${xOfR(r).toFixed(1)},${(bMid - bNorm * bHalf).toFixed(1)}`);
    }
    this.svg.appendChild(svgEl('polyline', {
      points: bPts.join(' '),
      fill: 'none',
      stroke: '#38bdf8',
      'stroke-width': expanded ? 2.6 : 2.1,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: showB ? 1 : 0.32,
    }));

    this.svg.appendChild(svgEl('circle', {
      cx: xR.toFixed(1),
      cy: (bMid - iNorm * bHalf).toFixed(1),
      r: expanded ? 3.2 : 2.4,
      fill: '#7dd3fc',
      opacity: showB ? 0.95 : 0.32,
    }));

    if (expanded) {
      this.svg.appendChild(svgEl('text', {
        x: xOfR(0.55).toFixed(1),
        y: iNorm >= 0 ? bTop + 22 : bBot - 8,
        'text-anchor': 'middle',
        fill: '#7dd3fc',
        'font-size': 9.5,
        'font-weight': 700,
        'font-family': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      }, 'B ∝ r (r≤R) · B ∝ 1/r (r>R)'));
    }

    const labelY = expanded ? 267 : 146;
    const labels = [
      { r: 0, text: '0', fill: '#94a3b8' },
      { r: rWire, text: 'R', fill: '#cbd5e1' },
      { r: 0.65, text: expanded ? 'Outside (r > R)' : 'r > R', fill: '#94a3b8' },
    ];
    for (const item of labels) {
      this.svg.appendChild(svgEl('text', {
        x: xOfR(item.r).toFixed(1),
        y: labelY,
        'text-anchor': 'middle',
        fill: item.fill,
        'font-size': expanded ? 10 : 8.5,
        'font-weight': 700,
        'font-family': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      }, item.text));
    }
  }
}
