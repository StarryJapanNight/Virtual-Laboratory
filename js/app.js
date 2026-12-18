import {
  ChargePolarity,
  computeShellSurfaceCharges,
  DropVelocityDir,
  HorizontalFieldDir,
  MagnetEFieldDir,
  MagnetOrientation,
  TwoChargePair,
  VisualizationMode,
  WireShape,
} from './physics.js?v=18';
import { MAX_ZOOM, MIN_ZOOM, WireEmWebRenderer } from './renderer.js?v=49';
import { HollowSphereProfile } from './hollowProfile.js?v=23';
import { RightHandRuleAxes } from './rhrAxes.js?v=3';
import { renderFormulaLine, renderMathEl, renderStaticMathElements } from './mathRender.js';
import { SHAPE_OPTIONS } from './shapePreviews.js?v=18';

const canvas = document.getElementById('gl-canvas');
const renderer = new WireEmWebRenderer(canvas);

const state = {
  currentAmps: 4.0,
  chargeSpeed: 5.0,
  chargePolarity: ChargePolarity.POSITIVE,
  testChargePolarity: ChargePolarity.POSITIVE,
  dropVelocityDir: DropVelocityDir.PLUS_X,
  dropSpeed: 3.0,
  magnetEFieldDir: MagnetEFieldDir.DOWN_Y,
  uniformEDir: HorizontalFieldDir.RIGHT_X,
  uniformBDir: HorizontalFieldDir.OUT_Z,
  dropModeActive: true,
  twoChargePair: TwoChargePair.DIPOLE,
  magnetOrientation: MagnetOrientation.NORTH_UP,
  concentricSphereCount: 3,
  concentricCharges: [2, -3, 1],
  viewMode: '3D',
  concentricViewMode: '2D',
  hollowGraphExpanded: false,
  controlsMinimized: false,
  infoMinimized: false,
  wireShape: WireShape.STRAIGHT,
  visualizationMode: VisualizationMode.COMBINED,
  showElectricField: false,
  showMagneticField: true,
  showEquipotentials: false,
  isPaused: false,
  vectorDensityScale: 1.0,
  fieldVolumeScale: 2.5,
  zoomFactor: 1.0,
};

// DOM references
const toggleE = document.getElementById('toggle-e');
const toggleB = document.getElementById('toggle-b');
const toggleV = document.getElementById('toggle-v');
const hudControls = document.getElementById('hud-controls');
const controlsBarTitle = document.getElementById('controls-bar-title');
const btnToggleControls = document.getElementById('btn-toggle-controls');
const btnResetShape = document.getElementById('btn-reset-shape');
const selectShape = document.getElementById('select-shape');
const shapeDropdown = document.getElementById('shape-dropdown');
const shapeDropdownBtn = document.getElementById('shape-dropdown-btn');
const shapeTriggerPreview = document.getElementById('shape-trigger-preview');
const shapeTriggerLabel = document.getElementById('shape-trigger-label');
const shapeDropdownMenu = document.getElementById('shape-dropdown-menu');
const singlePolarityRow = document.getElementById('single-polarity-row');
const pairPolarityRow = document.getElementById('pair-polarity-row');
const magnetPolarityRow = document.getElementById('magnet-polarity-row');
const barMagnetParticlePanel = document.getElementById('bar-magnet-particle-panel');
const uniformFieldDirPanel = document.getElementById('uniform-field-dir-panel');
const uniformEDirRow = document.getElementById('uniform-e-dir-row');
const uniformBDirRow = document.getElementById('uniform-b-dir-row');
const particleForceLegend = document.getElementById('particle-force-legend');
const concentricSpheresPanel = document.getElementById('concentric-spheres-panel');
const sphereQRows = [0, 1, 2].map((i) => document.getElementById(`sphere-q-row-${i}`));
const sphereQSliders = [0, 1, 2].map((i) => document.getElementById(`slider-sphere-q-${i}`));
const sphereQReadouts = [0, 1, 2].map((i) => document.getElementById(`sphere-q-readout-${i}`));
const btnDropMode = document.getElementById('btn-drop-mode');
const btnDropDemo = document.getElementById('btn-drop-demo');
const btnClearParticles = document.getElementById('btn-clear-particles');
const dropSpeedReadout = document.getElementById('drop-speed-readout');
const sliderDropSpeed = document.getElementById('slider-drop-speed');
const magnetEFieldRow = document.getElementById('magnet-efield-row');
const magnetEFieldPills = document.getElementById('magnet-efield-pills');
const magnetEFieldHint = document.getElementById('magnet-efield-hint');
const currentSliderBlock = document.getElementById('current-slider-block');
const speedSliderBlock = document.getElementById('speed-slider-block');
const rhrCard = document.getElementById('rhr-card');
const rhrAxes = new RightHandRuleAxes(
  document.getElementById('rhr-svg'),
  document.getElementById('rhr-eq')
);
const hollowProfileCard = document.getElementById('hollow-profile-card');
const hollowProfileTitle = document.getElementById('hollow-profile-title');
const btnHollowExpand = document.getElementById('btn-hollow-expand');
const hollowProfile = new HollowSphereProfile(
  document.getElementById('hollow-profile-svg'),
  document.getElementById('hollow-profile-sub')
);
const btnPause = document.getElementById('btn-pause');
const pauseIcon = document.getElementById('pause-icon');
const btnInfo = document.getElementById('btn-info');
const infoCard = document.getElementById('physics-info-card');
const btnToggleInfo = document.getElementById('btn-toggle-info');
const carrierLabel = document.getElementById('carrier-label');
const currentReadout = document.getElementById('current-readout');
const speedReadout = document.getElementById('speed-readout');
const sliderCurrent = document.getElementById('slider-current');
const sliderSpeed = document.getElementById('slider-speed');
const currentTicks = document.getElementById('current-ticks');
const currentNotches = document.getElementById('current-notches');
const speedNotches = document.getElementById('speed-notches');

for (let v = -10; v <= 10; v++) {
  const opt = document.createElement('option');
  opt.value = String(v);
  currentTicks.appendChild(opt);
}

function populateSliderNotches(container) {
  for (let v = -10; v <= 10; v++) {
    const item = document.createElement('span');
    const isZero = v === 0;
    const isMajor = v % 5 === 0;
    item.className = `notch-item${isMajor ? ' major' : ''}${isZero ? ' zero' : ''}`;

    const tick = document.createElement('span');
    tick.className = 'notch-tick';
    item.appendChild(tick);

    if (isMajor) {
      const lbl = document.createElement('span');
      lbl.className = 'notch-label';
      lbl.textContent = v > 0 ? `+${v}` : String(v);
      item.appendChild(lbl);
    }
    container.appendChild(item);
  }
}

populateSliderNotches(currentNotches);
populateSliderNotches(speedNotches);
const optionMetaById = new Map(SHAPE_OPTIONS.map((opt) => [opt.id, opt]));

function setShapeMenuOpen(open) {
  shapeDropdownMenu.classList.toggle('hidden', !open);
  shapeDropdownBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function populateShapeDropdown() {
  shapeDropdownMenu.textContent = '';
  for (const opt of SHAPE_OPTIONS) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'shape-option';
    item.dataset.shape = opt.id;
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', opt.id === state.wireShape ? 'true' : 'false');

    const thumb = document.createElement('span');
    thumb.className = 'shape-preview-thumb';
    thumb.innerHTML = opt.svg;

    const textWrap = document.createElement('span');
    textWrap.className = 'shape-option-text';
    const title = document.createElement('span');
    title.className = 'shape-option-title';
    title.textContent = opt.label;
    const hint = document.createElement('span');
    hint.className = 'shape-option-hint';
    hint.textContent = opt.hint;
    textWrap.appendChild(title);
    textWrap.appendChild(hint);

    const check = document.createElement('span');
    check.className = 'shape-option-check';
    check.textContent = '✓';

    item.appendChild(thumb);
    item.appendChild(textWrap);
    item.appendChild(check);
    item.addEventListener('click', () => {
      setShapeMenuOpen(false);
      applyShapeSelection(opt.id);
    });
    shapeDropdownMenu.appendChild(item);
  }
}

populateShapeDropdown();
renderStaticMathElements();

const readoutB = document.getElementById('readout-b');
const readoutE = document.getElementById('readout-e');
const readoutV = document.getElementById('readout-v');
const readoutCarriers = document.getElementById('readout-carriers');

const STATIC_NO_B_SHAPES = new Set([
  WireShape.FLAT_DISK,
  WireShape.CAPACITOR,
  WireShape.CYLINDRICAL_CAPACITOR,
  WireShape.HOLLOW_SPHERE,
  WireShape.TWO_CHARGES,
]);

function syncUiFromState(rendererExtra = null) {
  const isBarMagnet = state.wireShape === WireShape.BAR_MAGNET;
  const isMagneticBottle = state.wireShape === WireShape.MAGNETIC_BOTTLE;
  const isUniformField = state.wireShape === WireShape.UNIFORM_FIELD;
  const isPureBOnly = isBarMagnet || isMagneticBottle;
  const isStaticNoB = STATIC_NO_B_SHAPES.has(state.wireShape);
  const vDisabled = isMagneticBottle || (isUniformField && !state.showElectricField);
  if (isPureBOnly) {
    state.showElectricField = false;
  }
  if (vDisabled) {
    state.showEquipotentials = false;
  }
  if (isStaticNoB) {
    state.showMagneticField = false;
  }
  toggleE.checked = state.showElectricField;
  toggleE.closest('.field-toggle').classList.toggle('active', state.showElectricField);
  toggleB.checked = state.showMagneticField;
  toggleB.disabled = isStaticNoB;
  const toggleBLabel = toggleB.closest('.field-toggle');
  toggleBLabel.classList.toggle('active', state.showMagneticField);
  toggleBLabel.classList.toggle('disabled', isStaticNoB);
  toggleBLabel.title = isStaticNoB ? 'No magnetic field for static charges' : '';
  toggleV.checked = state.showEquipotentials;
  toggleV.disabled = vDisabled;
  const toggleVLabel = toggleV.closest('.field-toggle');
  toggleVLabel.classList.toggle('active', state.showEquipotentials);
  toggleVLabel.classList.toggle('disabled', vDisabled);
  toggleVLabel.title = isMagneticBottle
    ? 'Pure magnetic field (no electric potential)'
    : isUniformField && !state.showElectricField
      ? 'Turn E-Field ON to view equipotentials'
      : '';
  selectShape.value = state.wireShape;

  const activeMeta = optionMetaById.get(state.wireShape);
  if (activeMeta) {
    shapeTriggerPreview.innerHTML = activeMeta.svg;
    shapeTriggerLabel.textContent = activeMeta.label;
  }
  hudControls.classList.toggle('minimized', state.controlsMinimized);
  btnToggleControls.textContent = state.controlsMinimized ? '▴ Options' : '▾ Minimize';
  btnToggleControls.setAttribute('aria-expanded', state.controlsMinimized ? 'false' : 'true');
  infoCard.classList.toggle('minimized', state.infoMinimized);
  btnToggleInfo.textContent = state.infoMinimized ? '▴ Formulas' : '▾ Minimize';
  btnToggleInfo.setAttribute('aria-expanded', state.infoMinimized ? 'false' : 'true');
  if (state.controlsMinimized && activeMeta) {
    const activeFields = [];
    if (state.showElectricField) activeFields.push('E');
    if (state.showMagneticField) activeFields.push('B');
    if (state.showEquipotentials) activeFields.push('V');
    controlsBarTitle.textContent = activeFields.length > 0
      ? `${activeMeta.label} · ${activeFields.join('+')}`
      : activeMeta.label;
  } else {
    controlsBarTitle.textContent = 'Options';
  }
  shapeDropdownMenu.querySelectorAll('.shape-option').forEach((item) => {
    const isSel = item.dataset.shape === state.wireShape;
    item.classList.toggle('active', isSel);
    item.setAttribute('aria-selected', isSel ? 'true' : 'false');
  });

  document.querySelectorAll('.polarity-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.polarity === state.chargePolarity.id);
  });

  document.querySelectorAll('.pair-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.pair === state.twoChargePair.id);
  });

  document.querySelectorAll('.magnet-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.magnet === state.magnetOrientation.id);
  });

  const isPointCharge = state.wireShape === WireShape.POINT_CHARGE;
  const isTwoCharges = state.wireShape === WireShape.TWO_CHARGES;
  const isHollowSphere = state.wireShape === WireShape.HOLLOW_SPHERE;
  const isFlatDisk = state.wireShape === WireShape.FLAT_DISK;
  const isCapacitor = state.wireShape === WireShape.CAPACITOR;
  const isCylCapacitor = state.wireShape === WireShape.CYLINDRICAL_CAPACITOR;
  const isStraight = state.wireShape === WireShape.STRAIGHT;
  const isDropShape = isBarMagnet || isMagneticBottle || isUniformField;
  const hasWire = !isPointCharge && !isTwoCharges && !isDropShape && !isHollowSphere && !isFlatDisk && !isCapacitor && !isCylCapacitor;
  document.querySelectorAll('.view-mode-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.viewMode === state.viewMode);
  });
  toggleE.closest('.field-toggle').classList.toggle('hidden', isPureBOnly);
  singlePolarityRow.classList.toggle('hidden', !isPointCharge && !isFlatDisk && !isCapacitor && !isCylCapacitor);
  pairPolarityRow.classList.toggle('hidden', !isTwoCharges);
  magnetPolarityRow.classList.toggle('hidden', !isBarMagnet);
  uniformFieldDirPanel.classList.toggle('hidden', !isUniformField);
  if (isUniformField) {
    uniformEDirRow.classList.toggle('hidden', !state.showElectricField);
    uniformBDirRow.classList.toggle('hidden', !state.showMagneticField);
    uniformFieldDirPanel.classList.toggle('hidden', !state.showElectricField && !state.showMagneticField);
    document.querySelectorAll('.uniform-e-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.uniformE === state.uniformEDir.id);
    });
    document.querySelectorAll('.uniform-b-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.uniformB === state.uniformBDir.id);
    });
  }
  barMagnetParticlePanel.classList.toggle('hidden', !isDropShape);
  concentricSpheresPanel.classList.toggle('hidden', !isHollowSphere);
  canvas.classList.toggle('drop-cursor', isDropShape && state.dropModeActive);
  currentSliderBlock.classList.toggle('hidden', !hasWire);
  speedSliderBlock.classList.toggle('hidden', !isPointCharge);
  const showRhrCard = isPointCharge || isUniformField;
  rhrCard.classList.toggle('hidden', !showRhrCard);
  if (isPointCharge) {
    rhrAxes.update(renderer.yawDeg, renderer.pitchDeg, state.chargeSpeed, state.chargePolarity);
  } else if (isUniformField) {
    updateUniformFieldRhr();
  }
  if (isHollowSphere) {
    document.querySelectorAll('.sphere-count-btn').forEach((btn) => {
      btn.classList.toggle('active', parseInt(btn.dataset.spheres, 10) === state.concentricSphereCount);
    });
    const shells = computeShellSurfaceCharges(state.concentricSphereCount, state.concentricCharges);
    const fmtQ = (val) => (val > 0 ? `+${val}` : String(val));
    for (let i = 0; i < 3; i++) {
      sphereQRows[i].classList.toggle('hidden', i >= state.concentricSphereCount);
      if (i < shells.length) {
        const sh = shells[i];
        sphereQSliders[i].value = String(sh.qNet);
        sphereQReadouts[i].textContent = `${fmtQ(sh.qNet)} q · in:${fmtQ(sh.qIn)} / out:${fmtQ(sh.qOut)}`;
        sphereQReadouts[i].className = `mono ${sh.qNet > 0 ? 'shell-q-pos' : sh.qNet < 0 ? 'shell-q-neg' : 'shell-q-zero'}`;
      }
    }
  }
  const hasProfileGraph = isHollowSphere || isCapacitor || isCylCapacitor || isTwoCharges || isStraight;
  const showProfileGraph = state.viewMode === '2D' && hasProfileGraph;
  hollowProfileCard.classList.toggle('hidden', !showProfileGraph);
  if (showProfileGraph) {
    hollowProfileCard.classList.toggle('expanded', state.hollowGraphExpanded);
    btnHollowExpand.textContent = state.hollowGraphExpanded ? '⤡' : '⤢';
    btnHollowExpand.title = state.hollowGraphExpanded ? 'Collapse graph' : 'Expand graph';
    btnHollowExpand.setAttribute('aria-expanded', state.hollowGraphExpanded ? 'true' : 'false');
    if (isHollowSphere) {
      hollowProfileTitle.textContent = 'Concentric Spheres';
      hollowProfile.update(
        state.concentricSphereCount,
        state.concentricCharges,
        state.showElectricField,
        state.showEquipotentials,
        state.hollowGraphExpanded
      );
    } else if (isCapacitor) {
      hollowProfileTitle.textContent = 'Rectangular Capacitor';
      hollowProfile.updateCapacitor(
        state.chargePolarity.sign,
        state.showElectricField,
        state.showEquipotentials,
        state.hollowGraphExpanded
      );
    } else if (isCylCapacitor) {
      hollowProfileTitle.textContent = 'Cylindrical Capacitor';
      hollowProfile.updateCylindricalCapacitor(
        state.chargePolarity.sign,
        state.showElectricField,
        state.showEquipotentials,
        state.hollowGraphExpanded
      );
    } else if (isStraight) {
      hollowProfileTitle.textContent = 'Straight Wire';
      hollowProfile.updateStraightWire(
        state.currentAmps,
        state.chargePolarity.sign,
        state.showElectricField,
        state.showMagneticField,
        state.hollowGraphExpanded
      );
    } else {
      hollowProfileTitle.textContent = 'Two Static Charges';
      hollowProfile.updateTwoCharges(
        state.twoChargePair,
        state.showElectricField,
        state.showEquipotentials,
        state.hollowGraphExpanded
      );
    }
  }

  if (isDropShape) {
    btnDropMode.classList.toggle('active', state.dropModeActive);
    btnDropMode.textContent = state.dropModeActive ? 'Click 3D: ON' : 'Click 3D: OFF';
    const pCount = renderer.getDroppedParticleCount();
    btnClearParticles.textContent = `Clear (${pCount})`;

    document.querySelectorAll('.test-polarity-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.testPolarity === state.testChargePolarity.id);
    });
    document.querySelectorAll('.drop-vel-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.velDir === state.dropVelocityDir.id);
    });
    document.querySelectorAll('.efield-dir-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.efieldDir === state.magnetEFieldDir.id);
    });

    const isRest = state.dropVelocityDir.id === 'REST' || state.dropSpeed <= 0.05;
    dropSpeedReadout.textContent = isRest
      ? '0.0 m/s (at rest)'
      : `${state.dropSpeed.toFixed(1)} m/s ${state.dropVelocityDir.label}`;
    sliderDropSpeed.value = String(state.dropVelocityDir.id === 'REST' ? 0 : state.dropSpeed);

    magnetEFieldRow.classList.add('hidden');
    magnetEFieldPills.classList.add('hidden');
    magnetEFieldHint.classList.add('hidden');

    if (isUniformField) {
      if (state.showElectricField && state.showMagneticField) {
        renderMathEl(particleForceLegend, '\\mathbf{F} = q(\\mathbf{E} + \\mathbf{v} \\times \\mathbf{B})', 'F = q(E + v × B)');
      } else if (state.showElectricField) {
        renderMathEl(particleForceLegend, '\\mathbf{F} = q\\mathbf{E}', 'F = qE');
      } else {
        renderMathEl(particleForceLegend, '\\mathbf{F} = q(\\mathbf{v} \\times \\mathbf{B})', 'F = q(v × B)');
      }
    } else {
      renderMathEl(particleForceLegend, '\\mathbf{F} = q(\\mathbf{v} \\times \\mathbf{B})', 'F = q(v × B)');
    }
  }

  const driftDir = state.currentAmps * state.chargePolarity.sign;
  const driftArrow = isPointCharge
    ? (state.chargeSpeed > 0.05 ? '↑ +Y' : state.chargeSpeed < -0.05 ? '↓ -Y' : 'at rest')
    : state.wireShape === WireShape.STRAIGHT
      ? (driftDir > 0.05 ? '↑ +Y' : driftDir < -0.05 ? '↓ -Y' : 'at rest')
      : (driftDir > 0.05 ? 'CCW' : driftDir < -0.05 ? 'CW' : 'at rest');
  carrierLabel.textContent = isPointCharge
    ? `Single Charge (${driftArrow})`
    : isFlatDisk
      ? 'Disk Charge'
      : isCapacitor
        ? 'Top Plate'
        : isCylCapacitor
          ? 'Inner Cylinder'
          : isHollowSphere
            ? 'Shell Charge (Q)'
            : `Flowing Charges (${driftArrow})`;

  const speedDir = state.chargeSpeed > 0.05 ? '↑ +Y' : state.chargeSpeed < -0.05 ? '↓ -Y' : 'At Rest';
  const speedPrefix = state.chargeSpeed >= 0 ? '+' : '';
  speedReadout.textContent = `${speedPrefix}${state.chargeSpeed.toFixed(1)} m/s  ${speedDir}`;
  sliderSpeed.value = String(state.chargeSpeed);

  if (Math.abs(state.currentAmps) < 0.05) {
    currentReadout.textContent = '0.0 A';
  } else {
    const signPrefix = state.currentAmps > 0 ? '+' : '';
    currentReadout.textContent = `${signPrefix}${state.currentAmps.toFixed(1)} A`;
  }
  sliderCurrent.value = String(state.currentAmps);

  pauseIcon.textContent = state.isPaused ? '▶' : '❚❚';

  readoutB.classList.toggle('hidden', isStaticNoB || (isUniformField && !state.showMagneticField));
  readoutE.classList.toggle('hidden', isMagneticBottle || (isUniformField && !state.showElectricField));

  if (state.wireShape === WireShape.UNIFORM_FIELD) {
    if (state.showMagneticField) {
      renderFormulaLine(
        readoutB,
        '\\mathbf{B} = B_0\\,\\hat{\\mathbf{b}}',
        `(${state.uniformBDir.label}, uniform horizontal)`,
        `B = B₀ b̂  (${state.uniformBDir.label})`
      );
    }
    if (state.showElectricField) {
      renderFormulaLine(
        readoutE,
        '\\mathbf{E} = E_0\\,\\hat{\\mathbf{e}}',
        `(${state.uniformEDir.label}, uniform horizontal)`,
        `E = E₀ ê  (${state.uniformEDir.label})`
      );
    }
    const telem = renderer.getLatestParticleTelemetry();
    if (telem) {
      const qLabel = telem.sign > 0 ? '+q' : '−q';
      renderFormulaLine(
        readoutCarriers,
        '',
        `${qLabel} at (${telem.x.toFixed(2)}, ${telem.y.toFixed(2)}, ${telem.z.toFixed(2)}) · |v|=${(telem.speedWorld / 0.42).toFixed(1)} m/s · |F|=${telem.fMag.toFixed(2)}`
      );
    } else {
      renderFormulaLine(
        readoutCarriers,
        '',
        'Click anywhere in the 3D scene (or "+ Drop") to launch a test charge.'
      );
    }
  } else if (state.wireShape === WireShape.BAR_MAGNET || state.wireShape === WireShape.MAGNETIC_BOTTLE) {
    if (state.showMagneticField) {
      if (state.wireShape === WireShape.MAGNETIC_BOTTLE) {
        renderFormulaLine(
          readoutB,
          '\\mathbf{B} = \\mathbf{B}_{\\text{top}} + \\mathbf{B}_{\\text{bot}}',
          '(magnetic mirror trap · strongest at ends)',
          'B = B_top + B_bot  (magnetic mirror trap)'
        );
      } else {
        renderFormulaLine(
          readoutB,
          '\\mathbf{B} = \\dfrac{\\mu_0}{4\\pi}\\dfrac{3(\\mathbf{m}\\cdot\\hat{\\mathbf{r}})\\hat{\\mathbf{r}} - \\mathbf{m}}{r^3}',
          `(${state.magnetOrientation.label})`,
          `B = (μ₀/4π)(3(m·r̂)r̂ − m)/r³  (${state.magnetOrientation.label})`
        );
      }
    } else {
      renderFormulaLine(readoutB, '\\mathbf{B} = 0', '(B-Field toggled off for test charge)', 'B = 0  (B-Field toggled off for test charge)');
    }
    if (state.wireShape === WireShape.BAR_MAGNET) {
      renderFormulaLine(readoutE, '\\mathbf{E} = 0', '(pure magnetic dipole field)', 'E = 0  (pure magnetic dipole field)');
    }
    const telem = renderer.getLatestParticleTelemetry();
    if (telem) {
      const qLabel = telem.sign > 0 ? '+q' : '−q';
      renderFormulaLine(
        readoutCarriers,
        '',
        `${qLabel} at (${telem.x.toFixed(2)}, ${telem.y.toFixed(2)}, ${telem.z.toFixed(2)}) · |v|=${(telem.speedWorld / 0.42).toFixed(1)} m/s · |F|=${telem.fMag.toFixed(2)}`
      );
    } else {
      renderFormulaLine(
        readoutCarriers,
        '',
        state.wireShape === WireShape.MAGNETIC_BOTTLE
          ? 'Click inside the magnetic bottle (or "+ Drop") to launch a test charge.'
          : 'Click anywhere in the 3D scene (or "+ Drop") to release a test charge.'
      );
    }
  } else if (state.wireShape === WireShape.FLAT_DISK) {
    const eDir = state.chargePolarity.id === 'POSITIVE' ? 'away from disk' : 'toward disk';
    renderFormulaLine(
      readoutE,
      'E = \\dfrac{\\sigma}{2\\varepsilon_0}',
      `(${eDir})`,
      `E = σ / (2ε₀)  (${eDir})`
    );
    renderFormulaLine(
      readoutCarriers,
      '',
      state.chargePolarity.id === 'POSITIVE'
        ? 'Red (+) surface charges create symmetric E pointing away from top and bottom faces.'
        : 'Blue (−) surface charges create symmetric E pointing into top and bottom faces.'
    );
  } else if (state.wireShape === WireShape.CAPACITOR) {
    const isPosTop = state.chargePolarity.id === 'POSITIVE';
    const eDir = isPosTop ? 'downward ↓ −Y' : 'upward ↑ +Y';
    renderFormulaLine(
      readoutE,
      'E = \\dfrac{\\sigma}{\\varepsilon_0} = \\dfrac{\\Delta V}{d}',
      `(${eDir}; uniform between plates)`,
      `E = σ/ε₀ = ΔV/d  (${eDir})`
    );
    renderFormulaLine(
      readoutCarriers,
      '',
      isPosTop
        ? 'Top (+) and bottom (−) plates produce strong downward E inside and weaker perpendicular E outside.'
        : 'Top (−) and bottom (+) plates produce strong upward E inside and weaker perpendicular E outside.'
    );
  } else if (state.wireShape === WireShape.CYLINDRICAL_CAPACITOR) {
    const isPosInner = state.chargePolarity.id === 'POSITIVE';
    const eDir = isPosInner ? 'radially outward' : 'radially inward';
    renderFormulaLine(
      readoutE,
      'E(r) = \\dfrac{\\lambda}{2\\pi\\varepsilon_0 r} = \\dfrac{Q}{2\\pi\\varepsilon_0 L\\,r}',
      `(${eDir}, a < r < b; 0 outside)`,
      `E(r) = λ / (2πε₀ r) = Q / (2πε₀ L r)  (${eDir}, a<r<b)`
    );
    renderFormulaLine(
      readoutCarriers,
      '',
      isPosInner
        ? 'Inner (+) cylinder and outer (−) coaxial shell produce 1/r radial E between r = a and r = b.'
        : 'Inner (−) cylinder and outer (+) coaxial shell produce inward 1/r E between r = a and r = b.'
    );
  } else if (state.wireShape === WireShape.HOLLOW_SPHERE) {
    const qSlice = state.concentricCharges.slice(0, state.concentricSphereCount);
    let qRunning = 0;
    const encLabels = qSlice.map((q) => {
      qRunning += q;
      return qRunning > 0 ? `+${qRunning}` : String(qRunning);
    });
    const qSummary = qSlice.map((q, i) => `q_${i + 1} = ${q > 0 ? `+${q}` : q}`).join(',\\; ');
    renderFormulaLine(
      readoutE,
      'E = \\dfrac{1}{4\\pi\\varepsilon_0} \\dfrac{Q_{\\text{enc}}(r)}{r^2}',
      `(r < R₁: 0 · regions: ${encLabels.join(' → ')})`,
      `E = Q_enc(r) / (4πε₀ r²)  (r<R₁: 0 · regions: ${encLabels.join(' → ')})`
    );
    renderFormulaLine(
      readoutCarriers,
      qSummary,
      `(${state.concentricSphereCount} shell${state.concentricSphereCount > 1 ? 's' : ''}; zero E inside R₁ & wherever Q_enc = 0)`,
      `${state.concentricSphereCount} shell${state.concentricSphereCount > 1 ? 's' : ''}: ${qSummary}`
    );
  } else if (state.wireShape === WireShape.TWO_CHARGES) {
    renderFormulaLine(
      readoutE,
      '\\mathbf{E} = \\dfrac{1}{4\\pi\\varepsilon_0} \\sum \\dfrac{q_i\\,\\hat{\\mathbf{r}}_i}{r_i^2}',
      `(${state.twoChargePair.label})`,
      `E = Σ q_i r̂_i / (4πε₀ r_i²)  (${state.twoChargePair.label})`
    );
    renderFormulaLine(
      readoutCarriers,
      '',
      state.twoChargePair.id === 'DIPOLE'
        ? 'Dipole: E-field flows from red (+) on left to blue (−) on right.'
        : state.twoChargePair.id === 'BOTH_POSITIVE'
          ? 'Two red (+) charges produce outward repelling electric field.'
          : 'Two blue (−) charges produce inward converging electric field.'
    );
  } else if (state.wireShape === WireShape.POINT_CHARGE) {
    const eDir = state.chargePolarity.id === 'POSITIVE' ? 'radially outward' : 'radially inward';
    const isMoving = Math.abs(state.chargeSpeed) > 0.05;
    const qvSign = state.chargePolarity.sign * Math.sign(state.chargeSpeed);
    const bLoopDir = qvSign >= 0 ? 'CCW around +Y' : 'CW around +Y';
    if (isMoving) {
      renderFormulaLine(
        readoutB,
        'B = \\dfrac{\\mu_0}{4\\pi}\\dfrac{|qv|\\sin\\theta}{R^2}',
        `(${bLoopDir})`,
        `B = (μ₀/4π)|qv|sinθ / R²  (${bLoopDir})`
      );
    } else {
      renderFormulaLine(readoutB, 'B = 0', '(v = 0, stationary charge)', 'B = 0  (v = 0, stationary charge)');
    }
    renderFormulaLine(
      readoutE,
      'E = \\dfrac{1}{4\\pi\\varepsilon_0}\\dfrac{|q|}{r^2}',
      `(${eDir})`,
      `E = |q| / (4πε₀ r²)  (${eDir})`
    );
    renderFormulaLine(
      readoutCarriers,
      '',
      state.chargePolarity.id === 'POSITIVE'
        ? 'Moving red (+) sphere produces circular B and radial E.'
        : 'Moving blue (−) sphere produces reversed B and inward E.'
    );
  } else if (state.wireShape === WireShape.STRAIGHT) {
    const eDir = state.chargePolarity.id === 'POSITIVE' ? 'outward' : 'inward';
    renderFormulaLine(
      readoutB,
      'B = \\dfrac{\\mu_0 |I|}{2\\pi r}',
      '(Right-Hand Rule)',
      'B = μ₀|I| / (2πr)  (Right-Hand Rule)'
    );
    renderFormulaLine(
      readoutE,
      'E_r = \\dfrac{|\\lambda|}{2\\pi\\varepsilon_0 r}',
      `(${eDir})`,
      `E_r = |λ| / (2πε₀r)  (${eDir})`
    );
    renderFormulaLine(
      readoutCarriers,
      '',
      state.chargePolarity.id === 'POSITIVE'
        ? 'Red (+) spheres flow with conventional current I.'
        : 'Blue (−) spheres flow opposite conventional current I.'
    );
  } else if (state.wireShape === WireShape.LOOP) {
    const bAxisDir = state.currentAmps > 0.05 ? '↑ +Y' : state.currentAmps < -0.05 ? '↓ -Y' : '0';
    renderFormulaLine(
      readoutB,
      'B_{\\text{center}} = \\dfrac{\\mu_0 |I|}{2R}',
      `(${bAxisDir})`,
      `B_center = μ₀|I| / (2R)  (${bAxisDir})`
    );
    renderFormulaLine(
      readoutE,
      '\\mathbf{E}',
      `flows ${state.chargePolarity.id === 'POSITIVE' ? 'outward from' : 'inward to'} charged loop`,
      `E flows ${state.chargePolarity.id === 'POSITIVE' ? 'outward from' : 'inward to'} charged loop`
    );
    renderFormulaLine(
      readoutCarriers,
      '',
      state.chargePolarity.id === 'POSITIVE'
        ? 'Red (+) spheres flow with conventional current I.'
        : 'Blue (−) spheres flow opposite conventional current I.'
    );
  } else if (state.wireShape === WireShape.TOROID) {
    const bDir = state.currentAmps > 0.05 ? 'CCW' : state.currentAmps < -0.05 ? 'CW' : '0';
    renderFormulaLine(
      readoutB,
      'B_{\\text{core}} = \\dfrac{\\mu_0 N |I|}{2\\pi R}',
      `(${bDir})`,
      `B_core = μ₀N|I| / (2πR)  (${bDir})`
    );
    renderFormulaLine(
      readoutE,
      '\\mathbf{E}',
      `flows ${state.chargePolarity.id === 'POSITIVE' ? 'outward from' : 'inward to'} toroid turns`,
      `E flows ${state.chargePolarity.id === 'POSITIVE' ? 'outward from' : 'inward to'} toroid turns`
    );
    renderFormulaLine(
      readoutCarriers,
      '',
      state.chargePolarity.id === 'POSITIVE'
        ? 'Red (+) spheres flow with conventional current I.'
        : 'Blue (−) spheres flow opposite conventional current I.'
    );
  } else {
    const bAxisDir = state.currentAmps > 0.05 ? '↑ +Y' : state.currentAmps < -0.05 ? '↓ -Y' : '0';
    renderFormulaLine(
      readoutB,
      'B_{\\text{core}} \\approx \\mu_0 n |I|',
      `(${bAxisDir})`,
      `B_core ≈ μ₀n|I|  (${bAxisDir})`
    );
    renderFormulaLine(
      readoutE,
      '\\mathbf{E}',
      `flows ${state.chargePolarity.id === 'POSITIVE' ? 'outward from' : 'inward to'} solenoid turns`,
      `E flows ${state.chargePolarity.id === 'POSITIVE' ? 'outward from' : 'inward to'} solenoid turns`
    );
    renderFormulaLine(
      readoutCarriers,
      '',
      state.chargePolarity.id === 'POSITIVE'
        ? 'Red (+) spheres flow with conventional current I.'
        : 'Blue (−) spheres flow opposite conventional current I.'
    );
  }

  readoutV.classList.toggle('hidden', !state.showEquipotentials);
  if (state.showEquipotentials) {
    if (state.wireShape === WireShape.BAR_MAGNET) {
      renderFormulaLine(readoutV, 'V = 0', '(no electric field for bar magnet)', 'V = 0  (no electric field for bar magnet)');
    } else if (state.wireShape === WireShape.UNIFORM_FIELD) {
      renderFormulaLine(
        readoutV,
        'V = -\\mathbf{E}\\cdot\\mathbf{r}',
        '(planar equipotential sheets ⊥ E)',
        'V = −E·r  (planar equipotentials ⊥ E)'
      );
    } else if (state.wireShape === WireShape.FLAT_DISK) {
      renderFormulaLine(
        readoutV,
        'V_y = \\dfrac{\\sigma}{2\\varepsilon_0}\\!\\left(\\sqrt{y^2 + R^2} - |y|\\right)',
        '(equipotential contours wrap flat disk)',
        'V_y = (σ / 2ε₀)(√(y²+R²) − |y|)'
      );
    } else if (state.wireShape === WireShape.CAPACITOR) {
      renderFormulaLine(
        readoutV,
        'V(y) = E\\,y',
        '(+V red plate, V = 0 midplane, −V blue plate)',
        'V(y) = E·y  (+V red, V=0 midplane, −V blue)'
      );
    } else if (state.wireShape === WireShape.CYLINDRICAL_CAPACITOR) {
      renderFormulaLine(
        readoutV,
        '\\Delta V = \\dfrac{\\lambda}{2\\pi\\varepsilon_0}\\ln\\!\\left(\\dfrac{b}{a}\\right)',
        '(coaxial cylindrical equipotential shells)',
        'ΔV = (λ / 2πε₀) ln(b/a)  (coaxial cylindrical equipotential shells)'
      );
    } else if (state.wireShape === WireShape.HOLLOW_SPHERE) {
      renderFormulaLine(
        readoutV,
        'V(r) = \\dfrac{1}{4\\pi\\varepsilon_0} \\sum \\dfrac{q_i}{\\max(r, R_i)}',
        '(constant inside R₁, continuous across shells)',
        'V(r) = Σ q_i / (4πε₀ max(r, R_i))  (constant inside R₁, continuous across shells)'
      );
    } else if (state.wireShape === WireShape.TWO_CHARGES) {
      renderFormulaLine(
        readoutV,
        'V = \\dfrac{1}{4\\pi\\varepsilon_0}\\!\\left(\\dfrac{q_1}{r_1} + \\dfrac{q_2}{r_2}\\right)',
        state.twoChargePair.id === 'DIPOLE'
          ? '(+V red, V=0 neutral plane, −V blue)'
          : '(constant-potential surfaces)',
        'V = (q₁/r₁ + q₂/r₂) / (4πε₀)'
      );
    } else if (state.wireShape === WireShape.POINT_CHARGE) {
      renderFormulaLine(readoutV, 'V = \\dfrac{1}{4\\pi\\varepsilon_0}\\dfrac{q}{r}', '(concentric spherical equipotentials)', 'V = q / (4πε₀ r)  (concentric spherical equipotentials)');
    } else if (state.wireShape === WireShape.STRAIGHT) {
      renderFormulaLine(readoutV, 'V(r) = \\dfrac{\\lambda}{2\\pi\\varepsilon_0}\\ln\\!\\left(\\dfrac{r_0}{r}\\right)', '(cylindrical equipotentials)', 'V(r) = (λ / 2πε₀) ln(r₀ / r)  (cylindrical equipotentials)');
    } else {
      renderFormulaLine(readoutV, 'V = \\dfrac{1}{4\\pi\\varepsilon_0}\\int \\dfrac{dq}{r}', '(equipotential shells perpendicular to E)', 'V = ∫ dq / (4πε₀ r)  (equipotential shells perpendicular to E)');
    }
  }

  renderer.updateState({
    currentAmps: state.currentAmps,
    chargeSpeed: state.chargeSpeed,
    chargePolarity: state.chargePolarity,
    testChargePolarity: state.testChargePolarity,
    dropVelocityDir: state.dropVelocityDir,
    dropSpeed: state.dropSpeed,
    magnetEFieldDir: state.magnetEFieldDir,
    uniformEDir: state.uniformEDir,
    uniformBDir: state.uniformBDir,
    twoChargePair: state.twoChargePair,
    magnetOrientation: state.magnetOrientation,
    concentricSphereCount: state.concentricSphereCount,
    concentricCharges: state.concentricCharges,
    viewMode: state.viewMode,
    concentricViewMode: state.viewMode,
    wireShape: state.wireShape,
    visualizationMode: state.visualizationMode,
    showElectricField: state.showElectricField,
    showMagneticField: state.showMagneticField,
    showEquipotentials: state.showEquipotentials,
    isPaused: state.isPaused,
    vectorDensityScale: state.vectorDensityScale,
    fieldVolumeScale: state.fieldVolumeScale,
    ...(rendererExtra || {}),
  });
}

// Event listeners
toggleE.addEventListener('change', () => {
  const isPureB = state.wireShape === WireShape.BAR_MAGNET || state.wireShape === WireShape.MAGNETIC_BOTTLE;
  state.showElectricField = isPureB ? false : toggleE.checked;
  syncUiFromState();
});

toggleB.addEventListener('change', () => {
  state.showMagneticField = STATIC_NO_B_SHAPES.has(state.wireShape) ? false : toggleB.checked;
  syncUiFromState();
});

toggleV.addEventListener('change', () => {
  const vDisabled =
    state.wireShape === WireShape.MAGNETIC_BOTTLE ||
    (state.wireShape === WireShape.UNIFORM_FIELD && !state.showElectricField);
  state.showEquipotentials = vDisabled ? false : toggleV.checked;
  syncUiFromState();
});

function applyShapeDefaults(targetShape, resetAll = false) {
  if (!optionMetaById.has(targetShape)) return;
  state.wireShape = targetShape;
  state.viewMode = targetShape === WireShape.HOLLOW_SPHERE ? '2D' : '3D';
  state.concentricViewMode = state.viewMode;

  if (resetAll) {
    state.zoomFactor = 1.0;
    state.isPaused = false;
    state.hollowGraphExpanded = false;
  }

  if (targetShape === WireShape.POINT_CHARGE) {
    state.showElectricField = true;
    state.showMagneticField = true;
    state.showEquipotentials = true;
    state.chargeSpeed = 5.0;
    if (resetAll) {
      state.chargePolarity = ChargePolarity.POSITIVE;
    }
  } else if (
    targetShape === WireShape.FLAT_DISK ||
    targetShape === WireShape.CAPACITOR ||
    targetShape === WireShape.CYLINDRICAL_CAPACITOR
  ) {
    state.chargePolarity = ChargePolarity.POSITIVE;
    state.showElectricField = true;
    state.showMagneticField = false;
    state.showEquipotentials = false;
  } else if (targetShape === WireShape.TWO_CHARGES) {
    state.showElectricField = true;
    state.showMagneticField = false;
    state.showEquipotentials = true;
    if (resetAll) {
      state.twoChargePair = TwoChargePair.DIPOLE;
    }
  } else if (targetShape === WireShape.HOLLOW_SPHERE) {
    state.showElectricField = true;
    state.showMagneticField = false;
    state.showEquipotentials = true;
    if (resetAll) {
      state.concentricSphereCount = 3;
      state.concentricCharges = [2, -3, 1];
    }
  } else if (targetShape === WireShape.UNIFORM_FIELD) {
    state.chargePolarity = ChargePolarity.POSITIVE;
    state.showElectricField = true;
    state.showMagneticField = true;
    state.showEquipotentials = false;
    if (resetAll) {
      renderer.clearDroppedParticles();
      state.uniformEDir = HorizontalFieldDir.RIGHT_X;
      state.uniformBDir = HorizontalFieldDir.OUT_Z;
      state.testChargePolarity = ChargePolarity.POSITIVE;
      state.dropVelocityDir = DropVelocityDir.PLUS_X;
      state.dropSpeed = 3.0;
      state.dropModeActive = true;
    }
  } else if (targetShape === WireShape.BAR_MAGNET || targetShape === WireShape.MAGNETIC_BOTTLE) {
    state.chargePolarity = ChargePolarity.POSITIVE;
    state.showElectricField = false;
    state.showMagneticField = true;
    state.showEquipotentials = false;
    if (resetAll) {
      renderer.clearDroppedParticles();
      state.magnetOrientation = MagnetOrientation.NORTH_UP;
      state.testChargePolarity = ChargePolarity.POSITIVE;
      state.dropVelocityDir = DropVelocityDir.PLUS_X;
      state.dropSpeed = 3.0;
      state.magnetEFieldDir = MagnetEFieldDir.DOWN_Y;
      state.dropModeActive = true;
    }
  } else {
    if (resetAll || targetShape === WireShape.STRAIGHT) {
      state.currentAmps = 4.0;
    }
    state.chargePolarity = ChargePolarity.POSITIVE;
    state.showElectricField = false;
    state.showMagneticField = true;
    state.showEquipotentials = false;
  }
  syncUiFromState(resetAll ? { resetView: true } : null);
}

function applyShapeSelection(nextShape) {
  applyShapeDefaults(nextShape, false);
}

function resetCurrentShape() {
  applyShapeDefaults(state.wireShape, true);
}

btnResetShape.addEventListener('click', resetCurrentShape);

selectShape.addEventListener('change', () => applyShapeSelection(selectShape.value));

shapeDropdownBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const isOpen = !shapeDropdownMenu.classList.contains('hidden');
  setShapeMenuOpen(!isOpen);
});

document.addEventListener('click', (e) => {
  if (!shapeDropdown.contains(e.target)) {
    setShapeMenuOpen(false);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    setShapeMenuOpen(false);
    if (state.hollowGraphExpanded) {
      state.hollowGraphExpanded = false;
      syncUiFromState();
    }
  }
});

btnHollowExpand.addEventListener('click', () => {
  state.hollowGraphExpanded = !state.hollowGraphExpanded;
  syncUiFromState();
});

btnToggleControls.addEventListener('click', () => {
  state.controlsMinimized = !state.controlsMinimized;
  if (state.controlsMinimized) {
    setShapeMenuOpen(false);
  }
  syncUiFromState();
});

btnPause.addEventListener('click', () => {
  state.isPaused = !state.isPaused;
  syncUiFromState();
});

btnInfo.addEventListener('click', () => {
  const isNowHidden = infoCard.classList.toggle('hidden');
  btnInfo.classList.toggle('active', !isNowHidden);
});

btnToggleInfo.addEventListener('click', () => {
  state.infoMinimized = !state.infoMinimized;
  syncUiFromState();
});

document.querySelectorAll('.polarity-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const nextPolarity = ChargePolarity[btn.dataset.polarity];
    if (nextPolarity && nextPolarity !== state.chargePolarity) {
      state.chargePolarity = nextPolarity;
      if (
        state.wireShape !== WireShape.POINT_CHARGE &&
        state.wireShape !== WireShape.TWO_CHARGES &&
        state.wireShape !== WireShape.HOLLOW_SPHERE
      ) {
        state.currentAmps = Math.abs(state.currentAmps) > 0.05 ? -state.currentAmps : 0;
      }
      syncUiFromState();
    }
  });
});

document.querySelectorAll('.pair-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const nextPair = TwoChargePair[btn.dataset.pair];
    if (nextPair && nextPair !== state.twoChargePair) {
      state.twoChargePair = nextPair;
      syncUiFromState();
    }
  });
});

document.querySelectorAll('.magnet-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const nextOri = MagnetOrientation[btn.dataset.magnet];
    if (nextOri && nextOri !== state.magnetOrientation) {
      state.magnetOrientation = nextOri;
      syncUiFromState();
    }
  });
});

btnDropMode.addEventListener('click', () => {
  state.dropModeActive = !state.dropModeActive;
  if (!state.dropModeActive) {
    renderer.clearHoverDrop();
  }
  syncUiFromState();
});

btnDropDemo.addEventListener('click', () => {
  renderer.dropPresetParticle();
  syncUiFromState();
});

btnClearParticles.addEventListener('click', () => {
  renderer.clearDroppedParticles();
  syncUiFromState();
});

document.querySelectorAll('.uniform-e-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const next = HorizontalFieldDir[btn.dataset.uniformE];
    if (next) {
      state.uniformEDir = next;
      syncUiFromState();
    }
  });
});

document.querySelectorAll('.uniform-b-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const next = HorizontalFieldDir[btn.dataset.uniformB];
    if (next) {
      state.uniformBDir = next;
      syncUiFromState();
    }
  });
});

document.querySelectorAll('.view-mode-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const nextView = btn.dataset.viewMode;
    if ((nextView === '2D' || nextView === '3D') && nextView !== state.viewMode) {
      state.viewMode = nextView;
      state.concentricViewMode = nextView;
      syncUiFromState();
    }
  });
});

document.querySelectorAll('.sphere-count-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const count = parseInt(btn.dataset.spheres, 10);
    if (count >= 1 && count <= 3 && count !== state.concentricSphereCount) {
      state.concentricSphereCount = count;
      syncUiFromState();
    }
  });
});

sphereQSliders.forEach((slider, idx) => {
  slider.addEventListener('input', () => {
    state.concentricCharges[idx] = parseInt(slider.value, 10);
    syncUiFromState();
  });
});

document.querySelectorAll('.test-polarity-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const nextPol = ChargePolarity[btn.dataset.testPolarity];
    if (nextPol && nextPol !== state.testChargePolarity) {
      state.testChargePolarity = nextPol;
      syncUiFromState();
    }
  });
});

document.querySelectorAll('.drop-vel-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const nextDir = DropVelocityDir[btn.dataset.velDir];
    if (nextDir) {
      state.dropVelocityDir = nextDir;
      if (nextDir.id !== 'REST' && state.dropSpeed <= 0.05) {
        state.dropSpeed = 3.0;
      }
      syncUiFromState();
    }
  });
});

sliderDropSpeed.addEventListener('input', () => {
  const val = Math.round(parseFloat(sliderDropSpeed.value) * 10) / 10;
  state.dropSpeed = val;
  if (val <= 0.05) {
    state.dropVelocityDir = DropVelocityDir.REST;
  } else if (state.dropVelocityDir.id === 'REST') {
    state.dropVelocityDir = DropVelocityDir.PLUS_X;
  }
  syncUiFromState();
});

document.querySelectorAll('.efield-dir-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const nextDir = MagnetEFieldDir[btn.dataset.efieldDir];
    if (nextDir && nextDir !== state.magnetEFieldDir) {
      state.magnetEFieldDir = nextDir;
      syncUiFromState();
    }
  });
});

sliderCurrent.addEventListener('input', () => {
  state.currentAmps = Math.round(parseFloat(sliderCurrent.value) * 10) / 10;
  syncUiFromState();
});

sliderSpeed.addEventListener('input', () => {
  state.chargeSpeed = Math.round(parseFloat(sliderSpeed.value) * 10) / 10;
  syncUiFromState();
});

document.getElementById('btn-speed-flip').addEventListener('click', () => {
  state.chargeSpeed = Math.abs(state.chargeSpeed) > 0.05 ? -state.chargeSpeed : 0;
  syncUiFromState();
});

document.getElementById('btn-speed-zero').addEventListener('click', () => {
  state.chargeSpeed = 0;
  syncUiFromState();
});

function applyZoom(newZoom) {
  const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(newZoom * 20) / 20));
  state.zoomFactor = clamped;
  renderer.setZoomFactor(clamped);
  syncUiFromState();
}

document.getElementById('btn-zoom-out').addEventListener('click', () => applyZoom(state.zoomFactor - 0.2));
document.getElementById('btn-zoom-in').addEventListener('click', () => applyZoom(state.zoomFactor + 0.2));

// Mouse & Touch 3D Orbit / Pinch Zoom
const pointers = new Map();
let lastPinchDist = null;

function pointerDistance() {
  const vals = Array.from(pointers.values());
  if (vals.length < 2) return null;
  return Math.hypot(vals[0].x - vals[1].x, vals[0].y - vals[1].y);
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, {
    x: e.clientX,
    y: e.clientY,
    startX: e.clientX,
    startY: e.clientY,
    moved: false,
    button: e.button,
  });
  if (pointers.size === 2) {
    lastPinchDist = pointerDistance();
    renderer.clearHoverDrop();
  }
});

canvas.addEventListener('pointermove', (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) {
    if (
      pointers.size === 0 &&
      (state.wireShape === WireShape.BAR_MAGNET ||
        state.wireShape === WireShape.MAGNETIC_BOTTLE ||
        state.wireShape === WireShape.UNIFORM_FIELD) &&
      state.dropModeActive
    ) {
      renderer.setHoverDropScreenPos(e.clientX, e.clientY);
    }
    return;
  }
  const dx = e.clientX - prev.x;
  const dy = e.clientY - prev.y;
  const totalMove = Math.hypot(e.clientX - prev.startX, e.clientY - prev.startY);
  if (totalMove >= 5) {
    prev.moved = true;
    renderer.clearHoverDrop();
  }
  prev.x = e.clientX;
  prev.y = e.clientY;

  if (pointers.size === 1) {
    const isDropShape =
      state.wireShape === WireShape.BAR_MAGNET ||
      state.wireShape === WireShape.MAGNETIC_BOTTLE ||
      state.wireShape === WireShape.UNIFORM_FIELD;
    if (prev.moved || !state.dropModeActive || !isDropShape) {
      renderer.orbitBy(-dx * 0.35, dy * 0.3);
    }
  } else if (pointers.size === 2) {
    const dist = pointerDistance();
    if (dist && lastPinchDist && lastPinchDist > 0) {
      state.zoomFactor = renderer.zoomBy(dist / lastPinchDist);
      syncUiFromState();
    }
    lastPinchDist = dist;
  }
});

function handlePointerEnd(e, isCancel) {
  const prev = pointers.get(e.pointerId);
  const wasSingleTap =
    !isCancel &&
    prev &&
    !prev.moved &&
    pointers.size === 1 &&
    (prev.button === 0 || prev.button === undefined) &&
    (state.wireShape === WireShape.BAR_MAGNET ||
      state.wireShape === WireShape.MAGNETIC_BOTTLE ||
      state.wireShape === WireShape.UNIFORM_FIELD) &&
    state.dropModeActive;

  pointers.delete(e.pointerId);
  if (pointers.size < 2) lastPinchDist = null;

  if (wasSingleTap) {
    const pt = renderer.screenToWorldDropPoint(e.clientX, e.clientY);
    if (pt) {
      renderer.dropTestParticleAt(pt.x, pt.y, pt.z);
      syncUiFromState();
    }
  }
}

canvas.addEventListener('pointerup', (e) => handlePointerEnd(e, false));
canvas.addEventListener('pointercancel', (e) => handlePointerEnd(e, true));
canvas.addEventListener('pointerleave', () => renderer.clearHoverDrop());

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const scale = e.deltaY < 0 ? 1.08 : 0.92;
    state.zoomFactor = renderer.zoomBy(scale);
    syncUiFromState();
  },
  { passive: false }
);

// Initial sync & animation loop
syncUiFromState();

function updateUniformFieldRhr() {
  const telem = renderer.getLatestParticleTelemetry();
  const bDir = state.uniformBDir;
  const bVec = state.showMagneticField ? [bDir.x, bDir.y, bDir.z] : [0, 0, 0];
  let vVec;
  let qSign;
  if (telem) {
    vVec = [telem.vx, telem.vy, telem.vz];
    qSign = telem.sign;
  } else {
    const isRest = state.dropVelocityDir.id === 'REST' || state.dropSpeed <= 0.05;
    vVec = isRest
      ? [0, 0, 0]
      : [state.dropVelocityDir.x, state.dropVelocityDir.y, state.dropVelocityDir.z];
    qSign = state.testChargePolarity.sign;
  }
  rhrAxes.updateVectors(renderer.yawDeg, renderer.pitchDeg, vVec, bVec, qSign);
}

function loop(nowMs) {
  renderer.render(nowMs);
  if (state.wireShape === WireShape.POINT_CHARGE) {
    rhrAxes.update(renderer.yawDeg, renderer.pitchDeg, state.chargeSpeed, state.chargePolarity);
  } else if (state.wireShape === WireShape.UNIFORM_FIELD) {
    updateUniformFieldRhr();
  }
  if (
    (state.wireShape === WireShape.BAR_MAGNET ||
      state.wireShape === WireShape.MAGNETIC_BOTTLE ||
      state.wireShape === WireShape.UNIFORM_FIELD) &&
    !infoCard.classList.contains('hidden')
  ) {
    const telem = renderer.getLatestParticleTelemetry();
    if (telem) {
      const qLabel = telem.sign > 0 ? '+q' : '−q';
      renderFormulaLine(
        readoutCarriers,
        '',
        `${qLabel} at (${telem.x.toFixed(2)}, ${telem.y.toFixed(2)}, ${telem.z.toFixed(2)}) · |v|=${(telem.speedWorld / 0.42).toFixed(1)} m/s · |F|=${telem.fMag.toFixed(2)}`
      );
    }
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
