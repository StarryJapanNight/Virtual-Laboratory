export const CameraPreset = {
  ISOMETRIC: { label: '3D', yawDeg: 34, pitchDeg: 22, distance: 7.2 },
  END_ON: { label: 'End-On', yawDeg: 0, pitchDeg: 84, distance: 6.4 },
  SIDE: { label: 'Side', yawDeg: 0, pitchDeg: 0, distance: 7.2 },
};

export const ChargePolarity = {
  POSITIVE: { id: 'POSITIVE', sign: 1, symbol: '+', label: 'Positive (+)' },
  NEGATIVE: { id: 'NEGATIVE', sign: -1, symbol: '−', label: 'Negative (−)' },
};

export const VisualizationMode = {
  COMBINED: 'COMBINED',
};

export const WireShape = {
  STRAIGHT: 'STRAIGHT',
  LOOP: 'LOOP',
  COIL: 'COIL',
  TOROID: 'TOROID',
  BAR_MAGNET: 'BAR_MAGNET',
  MAGNETIC_BOTTLE: 'MAGNETIC_BOTTLE',
  HOLLOW_SPHERE: 'HOLLOW_SPHERE',
  FLAT_DISK: 'FLAT_DISK',
  CAPACITOR: 'CAPACITOR',
  CYLINDRICAL_CAPACITOR: 'CYLINDRICAL_CAPACITOR',
  POINT_CHARGE: 'POINT_CHARGE',
  TWO_CHARGES: 'TWO_CHARGES',
  UNIFORM_FIELD: 'UNIFORM_FIELD',
};

export const FLAT_DISK_RADIUS = 2.175;
export const FLAT_DISK_HALF_THICKNESS = 0.045;

export const CAPACITOR_HALF_WIDTH = 1.95;
export const CAPACITOR_HALF_DEPTH = 1.25;
export const CAPACITOR_HALF_GAP = 0.72;
export const CAPACITOR_HALF_THICKNESS = 0.045;

export const CYL_CAP_INNER_RADIUS = 0.42;
export const CYL_CAP_OUTER_INNER_RADIUS = 1.01;
export const CYL_CAP_OUTER_OUTER_RADIUS = 1.10;
export const CYL_CAP_HALF_HEIGHT = 2.10;

export const BOTTLE_COIL_RADIUS = 0.72;
export const BOTTLE_COIL_HALF_GAP = 1.875;
export const BOTTLE_COIL_TUBE_RADIUS = 0.095;

export const CONCENTRIC_SHELLS = [
  { rIn: 0.44, rOut: 0.60 },
  { rIn: 0.96, rOut: 1.12 },
  { rIn: 1.50, rOut: 1.66 },
];
export const CONCENTRIC_RADII = CONCENTRIC_SHELLS.map((s) => s.rOut);

export function computeShellSurfaceCharges(sphereCount, charges) {
  const count = Math.max(1, Math.min(3, sphereCount));
  const out = [];
  let qBelow = 0;
  for (let i = 0; i < count; i++) {
    const qNet = charges[i] || 0;
    const qIn = -qBelow;
    const qOut = qBelow + qNet;
    out.push({
      rIn: CONCENTRIC_SHELLS[i].rIn,
      rOut: CONCENTRIC_SHELLS[i].rOut,
      qNet,
      qIn,
      qOut,
    });
    qBelow += qNet;
  }
  return out;
}

export function evaluateConcentricSpheres(r, sphereCount, charges) {
  const shells = computeShellSurfaceCharges(sphereCount, charges);
  const count = shells.length;
  const outerShell = shells[count - 1];
  const qTotal = outerShell.qOut;

  if (r >= outerShell.rOut) {
    return {
      qEnc: qTotal,
      er: qTotal / (r * r),
      potential: qTotal / r,
      inConductor: false,
    };
  }

  let vBoundary = qTotal / outerShell.rOut;
  for (let i = count - 1; i >= 0; i--) {
    const sh = shells[i];
    if (r >= sh.rIn) {
      return { qEnc: 0, er: 0, potential: vBoundary, inConductor: true };
    }
    if (i === 0) {
      return { qEnc: 0, er: 0, potential: vBoundary, inConductor: false };
    }
    const prev = shells[i - 1];
    const qGap = prev.qOut;
    if (r >= prev.rOut) {
      const potential = vBoundary + qGap * (1 / r - 1 / sh.rIn);
      return {
        qEnc: qGap,
        er: qGap / (r * r),
        potential,
        inConductor: false,
      };
    }
    vBoundary += qGap * (1 / prev.rOut - 1 / sh.rIn);
  }
  return { qEnc: 0, er: 0, potential: vBoundary, inConductor: false };
}

export const MagnetOrientation = {
  NORTH_UP: { id: 'NORTH_UP', sign: 1, label: 'N ↑ / S ↓' },
  SOUTH_UP: { id: 'SOUTH_UP', sign: -1, label: 'S ↑ / N ↓' },
};

export const MagnetEFieldDir = {
  DOWN_Y: { id: 'DOWN_Y', x: 0, y: -1, z: 0, label: '↓ −Y' },
  RIGHT_X: { id: 'RIGHT_X', x: 1, y: 0, z: 0, label: '→ +X' },
  OUT_Z: { id: 'OUT_Z', x: 0, y: 0, z: 1, label: '⊙ +Z' },
};

export const HorizontalFieldDir = {
  RIGHT_X: { id: 'RIGHT_X', x: 1, y: 0, z: 0, label: '→ +X' },
  LEFT_X: { id: 'LEFT_X', x: -1, y: 0, z: 0, label: '← −X' },
  OUT_Z: { id: 'OUT_Z', x: 0, y: 0, z: 1, label: '⊙ +Z' },
  IN_Z: { id: 'IN_Z', x: 0, y: 0, z: -1, label: '⊗ −Z' },
};

export const DropVelocityDir = {
  REST: { id: 'REST', x: 0, y: 0, z: 0, label: 'Rest (0)' },
  PLUS_X: { id: 'PLUS_X', x: 1, y: 0, z: 0, label: '→ +X' },
  MINUS_Y: { id: 'MINUS_Y', x: 0, y: -1, z: 0, label: '↓ −Y' },
  PLUS_Z: { id: 'PLUS_Z', x: 0, y: 0, z: 1, label: '⊙ +Z' },
};

export const TwoChargePair = {
  DIPOLE: { id: 'DIPOLE', q1: 1, q2: -1, label: 'Dipole (+ / −)' },
  BOTH_POSITIVE: { id: 'BOTH_POSITIVE', q1: 1, q2: 1, label: 'Both (+ / +)' },
  BOTH_NEGATIVE: { id: 'BOTH_NEGATIVE', q1: -1, q2: -1, label: 'Both (− / −)' },
};

export const TWO_PI = Math.PI * 2;
const MU0_OVER_2PI_MICROTESLA = 0.2;
const K_E_NC_PER_M = 17.975103;

export function magneticFieldMicroTesla(currentAmps, radiusMeters) {
  return (MU0_OVER_2PI_MICROTESLA * Math.abs(currentAmps)) / radiusMeters;
}

export function electricFieldVoltsPerMeter(chargeDensityNcPerM, radiusMeters) {
  return (K_E_NC_PER_M * Math.abs(chargeDensityNcPerM)) / radiusMeters;
}

export function circlePoint(r, thetaRad, y) {
  return {
    x: r * Math.cos(thetaRad),
    y,
    z: -r * Math.sin(thetaRad),
  };
}

export function circleTangent(thetaRad, currentSign) {
  return {
    x: -Math.sin(thetaRad) * currentSign,
    y: 0,
    z: -Math.cos(thetaRad) * currentSign,
  };
}

export function magneticLogNorm(relMag, k = 12) {
  const m = Math.max(0, relMag);
  return Math.min(1, Math.log1p(k * m) / Math.log1p(k));
}

export function magneticFieldColor(magNorm, outRgb) {
  const v = Math.max(0, Math.min(1, magNorm));
  // Shades of blue: 0.0 = deep cobalt blue (low) -> azure -> 1.0 = bright sky-cyan blue (high)
  if (v < 0.5) {
    const f = v / 0.5;
    outRgb[0] = 0.1 * (1 - f) + 0.18 * f;
    outRgb[1] = 0.3 * (1 - f) + 0.62 * f;
    outRgb[2] = 0.78 * (1 - f) + 0.98 * f;
  } else {
    const f = (v - 0.5) / 0.5;
    outRgb[0] = 0.18 * (1 - f) + 0.45 * f;
    outRgb[1] = 0.62 * (1 - f) + 0.92 * f;
    outRgb[2] = 0.98 * (1 - f) + 1.0 * f;
  }
}

export function electricFieldColor(magNorm, outRgb) {
  const v = Math.max(0, Math.min(1, magNorm));
  // Shades of green: 0.0 = deep forest green (low) -> emerald -> 1.0 = bright mint-lime green (high)
  if (v < 0.5) {
    const f = v / 0.5;
    outRgb[0] = 0.08 * (1 - f) + 0.14 * f;
    outRgb[1] = 0.44 * (1 - f) + 0.8 * f;
    outRgb[2] = 0.22 * (1 - f) + 0.38 * f;
  } else {
    const f = (v - 0.5) / 0.5;
    outRgb[0] = 0.14 * (1 - f) + 0.52 * f;
    outRgb[1] = 0.8 * (1 - f) + 1.0 * f;
    outRgb[2] = 0.38 * (1 - f) + 0.58 * f;
  }
}

export function equipotentialColor(signedNorm, outRgb) {
  const s = Math.max(-1, Math.min(1, signedNorm));
  // Blue (-V, matching negative charge 0.26, 0.44, 0.98) -> neutral -> Red (+V, matching positive charge 0.96, 0.22, 0.24)
  if (Math.abs(s) < 0.06) {
    outRgb[0] = 0.84;
    outRgb[1] = 0.88;
    outRgb[2] = 0.95;
    return;
  }
  if (s > 0) {
    const f = Math.min(1, s);
    outRgb[0] = 0.78 * (1 - f) + 0.96 * f;
    outRgb[1] = 0.24 * (1 - f) + 0.22 * f;
    outRgb[2] = 0.26 * (1 - f) + 0.24 * f;
  } else {
    const f = Math.min(1, -s);
    outRgb[0] = 0.24 * (1 - f) + 0.26 * f;
    outRgb[1] = 0.36 * (1 - f) + 0.44 * f;
    outRgb[2] = 0.78 * (1 - f) + 0.98 * f;
  }
}
