import {
  BAR_MAGNET_DEPTH,
  BAR_MAGNET_HEIGHT,
  BAR_MAGNET_WIDTH,
  buildBarMagnetFieldData,
  buildCapacitorFieldData,
  buildCurvedShapeFieldData,
  buildCylindricalCapacitorFieldData,
  buildFlatDiskFieldData,
  buildMagneticBottleFieldData,
  buildTwoChargesFieldData,
  evaluateBarMagnetB,
  evaluateMagneticBottleB,
  samplePathAt,
  sampleStreamlineAt,
  TWO_CHARGE_RADIUS,
  TWO_CHARGE_SEPARATION,
} from './fieldSolver.js?v=37';
import { createMat4, invertMat4, lookAt, multiply, perspective, setIdentity, setRotateXMinus90Scale, setRotateZMinus90, setTranslateScale, transformVec4 } from './mat4.js?v=8';
import {
  buildAnnulusMeshXY,
  buildArrowMesh,
  buildBoxMesh,
  buildCircleLineMeshXY,
  buildContourLineMeshXY,
  buildCylinderMesh,
  buildFloorGrid,
  buildHollowCylinderArcMesh,
  buildHollowCylinderArcOutlineMesh,
  buildOpenCylinderArcMesh,
  buildOpenCylinderMesh,
  buildRevolvedSurfaceMesh,
  buildRevolvedWireframeMesh,
  buildSphereMesh,
  buildTorusRingMesh,
  buildTubeMeshFromPath,
  buildWireframeBoxMesh,
  buildWireframeCylinderMesh,
  buildWireframeSphereMesh,
  buildWireframeTubeFromPath,
  freeMesh,
} from './meshes.js?v=17';
import {
  BOTTLE_COIL_HALF_GAP,
  BOTTLE_COIL_RADIUS,
  BOTTLE_COIL_TUBE_RADIUS,
  CameraPreset,
  CAPACITOR_HALF_DEPTH,
  CAPACITOR_HALF_GAP,
  CAPACITOR_HALF_THICKNESS,
  CAPACITOR_HALF_WIDTH,
  ChargePolarity,
  circlePoint,
  circleTangent,
  computeShellSurfaceCharges,
  CONCENTRIC_SHELLS,
  CYL_CAP_HALF_HEIGHT,
  CYL_CAP_INNER_RADIUS,
  CYL_CAP_OUTER_INNER_RADIUS,
  CYL_CAP_OUTER_OUTER_RADIUS,
  DropVelocityDir,
  electricFieldColor,
  equipotentialColor,
  evaluateConcentricSpheres,
  FLAT_DISK_HALF_THICKNESS,
  FLAT_DISK_RADIUS,
  HorizontalFieldDir,
  magneticFieldColor,
  magneticLogNorm,
  MagnetEFieldDir,
  MagnetOrientation,
  TWO_PI,
  TwoChargePair,
  VisualizationMode,
  WireShape,
} from './physics.js?v=18';

export const DEFAULT_DISTANCE = 7.2;
export const MIN_DISTANCE = 3.0;
export const MAX_DISTANCE = 28.8;
export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 2.4;
const MIN_MAGNETIC_STRENGTH = 0.06;
const MIN_ELECTRIC_STRENGTH = 0.06;
const SIM_BOX_HALF_EXTENT = 3.0;

function buildBitReversedIndices(powerOfTwo) {
  const bits = Math.round(Math.log2(powerOfTwo));
  const out = new Array(powerOfTwo);
  for (let i = 0; i < powerOfTwo; i++) {
    let rev = 0;
    let v = i;
    for (let b = 0; b < bits; b++) {
      rev = (rev << 1) | (v & 1);
      v >>= 1;
    }
    out[i] = rev;
  }
  return out;
}

const SLOT_ORDER_32 = buildBitReversedIndices(32);
const SLOT_ORDER_64 = buildBitReversedIndices(64);
const SLOT_ORDER_128 = buildBitReversedIndices(128);
const STRAIGHT_STRAND_ORDER = [0, 2, 1, 3, 4];

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${log}`);
  }
  return shader;
}

function createProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`Program link error: ${log}`);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return program;
}

export class WireEmWebRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { antialias: true, alpha: false });
    if (!gl) {
      throw new Error('WebGL is not supported in this browser.');
    }
    this.gl = gl;

    this.state = {
      currentAmps: 4.0,
      chargeSpeed: 5.0,
      chargePolarity: ChargePolarity.POSITIVE,
      testChargePolarity: ChargePolarity.POSITIVE,
      dropVelocityDir: DropVelocityDir.PLUS_X,
      dropSpeed: 3.0,
      magnetEFieldDir: MagnetEFieldDir.DOWN_Y,
      uniformEDir: HorizontalFieldDir.RIGHT_X,
      uniformBDir: HorizontalFieldDir.OUT_Z,
      twoChargePair: TwoChargePair.DIPOLE,
      magnetOrientation: MagnetOrientation.NORTH_UP,
      concentricSphereCount: 3,
      concentricCharges: [2, -3, 1],
      viewMode: '3D',
      concentricViewMode: '2D',
      wireShape: WireShape.MAGNETIC_BOTTLE,
      visualizationMode: VisualizationMode.COMBINED,
      showElectricField: false,
      showMagneticField: true,
      showEquipotentials: false,
      isPaused: false,
      vectorDensityScale: 1.0,
      fieldVolumeScale: 2.5,
    };

    this.curvedCache = null;
    this.curvedCacheKey = '';
    this.pointChargeY = 0;
    this.pointChargeBIsoCache = null;
    this.pointChargeBIsoCacheKey = '';
    this.magneticRingCache = new Map();
    this.annulusCache = new Map();
    this.droppedParticles = [];
    this.nextParticleId = 1;
    this.hoverDropPoint = null;

    this.yawDeg = CameraPreset.ISOMETRIC.yawDeg;
    this.pitchDeg = CameraPreset.ISOMETRIC.pitchDeg;
    this.distance = CameraPreset.ISOMETRIC.distance;
    this.targetYawDeg = null;
    this.targetPitchDeg = null;
    this.targetDistance = null;

    this.lastTimeMs = 0;
    this.bFlowTime = 0;
    this.eFlowTime = 0;
    this.currentFlowTime = 0;

    this.projMatrix = createMat4();
    this.viewMatrix = createMat4();
    this.vpMatrix = createMat4();
    this.invVpMatrix = createMat4();
    this.modelMatrix = createMat4();
    this.mvpMatrix = createMat4();
    this.camPos = [0, 0, DEFAULT_DISTANCE];
    this.tmpRgb = new Float32Array(3);

    this.initShaders();
    this.initMeshes();

    gl.clearColor(0.043, 0.063, 0.106, 1.0);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  initShaders() {
    const gl = this.gl;
    const litVs = `
      uniform mat4 uMvpMatrix;
      uniform mat4 uModelMatrix;
      attribute vec3 aPosition;
      attribute vec3 aNormal;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = uModelMatrix * vec4(aPosition, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(uModelMatrix) * aNormal);
        gl_Position = uMvpMatrix * vec4(aPosition, 1.0);
      }
    `;
    const litFs = `
      precision mediump float;
      uniform vec4 uColor;
      uniform float uEmissive;
      uniform vec3 uCameraPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 L1 = normalize(vec3(0.55, 0.80, 0.60));
        vec3 L2 = normalize(vec3(-0.60, -0.35, -0.50));
        float diff1 = max(dot(N, L1), 0.0);
        float diff2 = max(dot(N, L2), 0.0) * 0.35;
        vec3 V = normalize(uCameraPos - vWorldPos);
        vec3 H = normalize(L1 + V);
        float spec = pow(max(dot(N, H), 0.0), 28.0) * 0.32;
        float lighting = clamp(0.34 + diff1 * 0.66 + diff2 + uEmissive, 0.0, 1.25);
        vec3 rgb = uColor.rgb * lighting + vec3(spec);
        gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), uColor.a);
      }
    `;
    const litProg = createProgram(gl, litVs, litFs);
    this.litShader = {
      program: litProg,
      aPosition: gl.getAttribLocation(litProg, 'aPosition'),
      aNormal: gl.getAttribLocation(litProg, 'aNormal'),
      uMvpMatrix: gl.getUniformLocation(litProg, 'uMvpMatrix'),
      uModelMatrix: gl.getUniformLocation(litProg, 'uModelMatrix'),
      uColor: gl.getUniformLocation(litProg, 'uColor'),
      uEmissive: gl.getUniformLocation(litProg, 'uEmissive'),
      uCameraPos: gl.getUniformLocation(litProg, 'uCameraPos'),
    };

    const lineVs = `
      uniform mat4 uMvpMatrix;
      attribute vec3 aPosition;
      void main() {
        gl_Position = uMvpMatrix * vec4(aPosition, 1.0);
      }
    `;
    const lineFs = `
      precision mediump float;
      uniform vec4 uColor;
      void main() {
        gl_FragColor = uColor;
      }
    `;
    const lineProg = createProgram(gl, lineVs, lineFs);
    this.lineShader = {
      program: lineProg,
      aPosition: gl.getAttribLocation(lineProg, 'aPosition'),
      uMvpMatrix: gl.getUniformLocation(lineProg, 'uMvpMatrix'),
      uColor: gl.getUniformLocation(lineProg, 'uColor'),
    };
  }

  initMeshes() {
    const gl = this.gl;
    this.arrowMesh = buildArrowMesh(gl);
    this.boxMesh = buildBoxMesh(gl);
    this.cylinderMesh = buildCylinderMesh(gl);
    this.openCylinderMesh = buildOpenCylinderMesh(gl);
    this.torusRingMesh = buildTorusRingMesh(gl);
    this.streamtubeRingMesh = buildTorusRingMesh(gl, 0.014, 64, 8);
    const bottleCirclePts = Array.from({ length: 56 }, (_, i) => {
      const th = (TWO_PI * i) / 56;
      return { x: BOTTLE_COIL_RADIUS * Math.cos(th), y: 0, z: -BOTTLE_COIL_RADIUS * Math.sin(th) };
    });
    this.bottleRingMesh = buildTubeMeshFromPath(gl, bottleCirclePts, BOTTLE_COIL_TUBE_RADIUS, 14, true);
    this.bottleRingCageMesh = buildWireframeTubeFromPath(gl, bottleCirclePts, BOTTLE_COIL_TUBE_RADIUS + 0.004, 8, 2, true);
    this.wireframeRodMesh = buildWireframeCylinderMesh(gl);
    this.wireframeSphereMesh = buildWireframeSphereMesh(gl, 1.0, 5, 8, 36);
    this.unitCircleLineMesh = buildCircleLineMeshXY(gl, 1.0, 80);
    const diskR = FLAT_DISK_RADIUS;
    const diskH = FLAT_DISK_HALF_THICKNESS;
    this.flatDisk2DOutlineMesh = buildContourLineMeshXY(
      gl,
      [
        { r0: 0, y0: diskH, r1: diskR, y1: diskH },
        { r0: 0, y0: -diskH, r1: diskR, y1: -diskH },
        { r0: diskR, y0: -diskH, r1: diskR, y1: diskH },
      ],
      false,
      0.008
    );
    const capW = CAPACITOR_HALF_WIDTH;
    const capH = CAPACITOR_HALF_THICKNESS;
    this.capacitorPlate2DOutlineMesh = buildContourLineMeshXY(
      gl,
      [
        { r0: 0, y0: capH, r1: capW, y1: capH },
        { r0: 0, y0: -capH, r1: capW, y1: -capH },
        { r0: capW, y0: -capH, r1: capW, y1: capH },
      ],
      false,
      0.008
    );
    this.wireframeBoxMesh = buildWireframeBoxMesh(gl);
    const cylStartA = (96 * Math.PI) / 180;
    const cylEndA = (376 * Math.PI) / 180;
    this.cylCapOuterMesh = buildHollowCylinderArcMesh(
      gl,
      CYL_CAP_OUTER_INNER_RADIUS,
      CYL_CAP_OUTER_OUTER_RADIUS,
      CYL_CAP_HALF_HEIGHT,
      cylStartA,
      cylEndA,
      56
    );
    this.cylCapOuterOutlineMesh = buildHollowCylinderArcOutlineMesh(
      gl,
      CYL_CAP_OUTER_INNER_RADIUS,
      CYL_CAP_OUTER_OUTER_RADIUS,
      CYL_CAP_HALF_HEIGHT,
      cylStartA,
      cylEndA,
      56
    );
    this.cylCapIsoMeshes = [0.66, 0.33, 0, -0.33, -0.66].map((s) => {
      const r = CYL_CAP_INNER_RADIUS * Math.pow(CYL_CAP_OUTER_INNER_RADIUS / CYL_CAP_INNER_RADIUS, (1 - s) * 0.5);
      return {
        r,
        s,
        mesh: buildOpenCylinderArcMesh(gl, r, CYL_CAP_HALF_HEIGHT, cylStartA, cylEndA, 48),
      };
    });
    this.sphereMesh = buildSphereMesh(gl);
    this.hiSphereMesh = buildSphereMesh(gl, 20, 32);
    this.floorGridMesh = buildFloorGrid(gl);
    this.trailVbo = gl.createBuffer();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const height = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.gl.viewport(0, 0, width, height);
    perspective(this.projMatrix, 44, width / height, 0.1, 100);
  }

  isXZCutoutShape(shape = this.state.wireShape) {
    return (
      shape === WireShape.STRAIGHT ||
      shape === WireShape.TOROID ||
      shape === WireShape.CYLINDRICAL_CAPACITOR
    );
  }

  isCutout2D() {
    return this.state.viewMode === '2D';
  }

  updateState(partial) {
    const prevShape = this.state.wireShape;
    const prevMode = this.state.viewMode;
    const nextShape = partial.wireShape || prevShape;
    let nextMode = prevMode;
    if (partial.viewMode !== undefined) {
      nextMode = partial.viewMode;
    } else if (partial.concentricViewMode !== undefined) {
      nextMode = partial.concentricViewMode;
    } else if (partial.wireShape && partial.wireShape !== prevShape) {
      nextMode = nextShape === WireShape.HOLLOW_SPHERE ? '2D' : '3D';
    }

    const { resetView, ...stateUpdates } = partial;
    if (resetView || partial.wireShape === WireShape.POINT_CHARGE && prevShape !== WireShape.POINT_CHARGE) {
      this.pointChargeY = 0;
    }
    const isDropShape =
      nextShape === WireShape.BAR_MAGNET ||
      nextShape === WireShape.MAGNETIC_BOTTLE ||
      nextShape === WireShape.UNIFORM_FIELD;
    if (resetView || (partial.wireShape && !isDropShape)) {
      this.droppedParticles.length = 0;
      this.hoverDropPoint = null;
    }
    const nextIsCurved =
      nextShape !== WireShape.STRAIGHT &&
      nextShape !== WireShape.POINT_CHARGE &&
      nextShape !== WireShape.HOLLOW_SPHERE &&
      nextShape !== WireShape.UNIFORM_FIELD;
    if (!nextIsCurved && prevShape !== nextShape) {
      this.freeCurvedCache();
      this.curvedCacheKey = '';
    }
    if (resetView || nextShape !== prevShape || nextMode !== prevMode) {
      if (nextMode === '2D') {
        this.targetYawDeg = 0;
        this.targetPitchDeg = this.isXZCutoutShape(nextShape) ? 85 : 0;
      } else {
        this.targetYawDeg = CameraPreset.ISOMETRIC.yawDeg;
        this.targetPitchDeg = CameraPreset.ISOMETRIC.pitchDeg;
      }
      if (resetView) {
        this.targetDistance = CameraPreset.ISOMETRIC.distance;
      }
    }
    Object.assign(this.state, stateUpdates, { viewMode: nextMode, concentricViewMode: nextMode });
    if (this.state.wireShape === WireShape.BAR_MAGNET || this.state.wireShape === WireShape.MAGNETIC_BOTTLE) {
      this.state.showElectricField = false;
    }
    if (this.state.wireShape === WireShape.MAGNETIC_BOTTLE) {
      this.state.showEquipotentials = false;
    }
  }

  orbitBy(deltaYawDeg, deltaPitchDeg) {
    this.targetYawDeg = null;
    this.targetPitchDeg = null;
    this.targetDistance = null;
    this.yawDeg = (this.yawDeg + deltaYawDeg) % 360;
    this.pitchDeg = Math.max(-85, Math.min(85, this.pitchDeg + deltaPitchDeg));
  }

  zoomBy(scaleFactor) {
    this.targetDistance = null;
    this.distance = Math.max(MIN_DISTANCE, Math.min(MAX_DISTANCE, this.distance / scaleFactor));
    return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, DEFAULT_DISTANCE / this.distance));
  }

  setZoomFactor(zoom) {
    this.targetDistance = null;
    const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
    this.distance = Math.max(MIN_DISTANCE, Math.min(MAX_DISTANCE, DEFAULT_DISTANCE / clamped));
  }

  animateToPreset(preset) {
    this.targetYawDeg = preset.yawDeg;
    this.targetPitchDeg = preset.pitchDeg;
    this.targetDistance = preset.distance;
    return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, DEFAULT_DISTANCE / preset.distance));
  }

  render(nowMs) {
    this.resize();
    const dt = this.lastTimeMs === 0 ? 0.016 : Math.max(0, Math.min(0.05, (nowMs - this.lastTimeMs) / 1000));
    this.lastTimeMs = nowMs;

    const lerp = 1 - Math.exp(-8 * dt);
    if (this.targetYawDeg !== null) {
      const diff = ((this.targetYawDeg - this.yawDeg + 540) % 360) - 180;
      this.yawDeg += diff * lerp;
      if (Math.abs(diff) < 0.1) {
        this.yawDeg = this.targetYawDeg;
        this.targetYawDeg = null;
      }
    }
    if (this.targetPitchDeg !== null) {
      this.pitchDeg += (this.targetPitchDeg - this.pitchDeg) * lerp;
      if (Math.abs(this.targetPitchDeg - this.pitchDeg) < 0.1) {
        this.pitchDeg = this.targetPitchDeg;
        this.targetPitchDeg = null;
      }
    }
    if (this.targetDistance !== null) {
      this.distance += (this.targetDistance - this.distance) * lerp;
      if (Math.abs(this.targetDistance - this.distance) < 0.01) {
        this.distance = this.targetDistance;
        this.targetDistance = null;
      }
    }

    const s = this.state;
    if (!s.isPaused) {
      const isPointCharge = s.wireShape === WireShape.POINT_CHARGE;
      const iSign = Math.abs(s.currentAmps) > 0.05 ? Math.sign(s.currentAmps) : 0;
      const vSign = Math.abs(s.chargeSpeed) > 0.05 ? Math.sign(s.chargeSpeed) : 0;
      const carrierSign = s.wireShape === WireShape.MAGNETIC_BOTTLE ? 1 : iSign * s.chargePolarity.sign;
      const eSign =
        s.wireShape === WireShape.TWO_CHARGES ||
        s.wireShape === WireShape.HOLLOW_SPHERE ||
        s.wireShape === WireShape.UNIFORM_FIELD
          ? 1
          : s.chargePolarity.sign;
      const bSign = isPointCharge
        ? vSign * eSign
        : s.wireShape === WireShape.BAR_MAGNET
          ? s.magnetOrientation.sign
          : s.wireShape === WireShape.MAGNETIC_BOTTLE || s.wireShape === WireShape.UNIFORM_FIELD
            ? 1
            : iSign;
      this.currentFlowTime += dt * carrierSign * 0.65;

      if (isPointCharge) {
        if (vSign !== 0) {
          const span = 1.85;
          const nextY = this.pointChargeY + dt * (s.chargeSpeed * 0.16);
          this.pointChargeY = ((((nextY + span) % (2 * span)) + (2 * span)) % (2 * span)) - span;
        }
      } else {
        this.pointChargeY = 0;
      }

      this.bFlowTime += dt * bSign * 0.9;
      this.eFlowTime += dt * eSign * 0.9;
      if (
        s.wireShape === WireShape.BAR_MAGNET ||
        s.wireShape === WireShape.MAGNETIC_BOTTLE ||
        s.wireShape === WireShape.UNIFORM_FIELD
      ) {
        this.stepDroppedParticles(dt);
      }
    }

    const yawRad = (this.yawDeg * Math.PI) / 180;
    const pitchRad = (this.pitchDeg * Math.PI) / 180;
    const targetY = -0.18;
    const camX = this.distance * Math.cos(pitchRad) * Math.sin(yawRad);
    const camY = targetY + this.distance * Math.sin(pitchRad);
    const camZ = this.distance * Math.cos(pitchRad) * Math.cos(yawRad);
    this.camPos[0] = camX;
    this.camPos[1] = camY;
    this.camPos[2] = camZ;

    lookAt(this.viewMatrix, camX, camY, camZ, 0, targetY, 0, 0, 1, 0);
    multiply(this.vpMatrix, this.projMatrix, this.viewMatrix);

    const gl = this.gl;
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const showStreamtubes = true;
    const showArrowGrid = true;
    const is2D = this.isCutout2D();
    const usesCurvedCache =
      s.wireShape !== WireShape.STRAIGHT &&
      s.wireShape !== WireShape.POINT_CHARGE &&
      s.wireShape !== WireShape.HOLLOW_SPHERE &&
      s.wireShape !== WireShape.UNIFORM_FIELD;

    if (usesCurvedCache) {
      this.ensureCurvedCache();
    }

    // 1. Opaque pass
    gl.depthMask(true);
    this.useLitProgram(camX, camY, camZ);
    const charges = this.collectChargePositions();
    this.drawChargeSymbols(charges, yawRad, pitchRad);
    if (is2D) {
      this.drawCutoutSymbols2D();
    }

    if (s.wireShape === WireShape.STRAIGHT) {
      if (s.showMagneticField && Math.abs(s.currentAmps) > 0.05) {
        if (showStreamtubes) this.drawMagneticStreamtubes(!showArrowGrid);
        if (showArrowGrid) this.drawMagneticFieldArrows(true);
      }
      if (s.showElectricField) {
        if (showStreamtubes) this.drawElectricStreamtubes(!showArrowGrid);
        if (showArrowGrid) this.drawRadialElectricFieldArrows(true);
      }
    } else if (s.wireShape === WireShape.POINT_CHARGE) {
      if (s.showMagneticField && Math.abs(s.chargeSpeed) > 0.05) {
        if (is2D) {
          this.drawPointChargeMagneticCutout2D();
        } else {
          if (showStreamtubes) this.drawPointChargeMagneticStreamtubes(!showArrowGrid);
          if (showArrowGrid) this.drawPointChargeMagneticArrows(true);
        }
      }
      if (s.showElectricField) {
        if (showStreamtubes) this.drawPointChargeStreamtubes(!showArrowGrid);
        if (showArrowGrid) this.drawPointChargeArrows(true);
      }
    } else if (
      s.wireShape === WireShape.TWO_CHARGES ||
      s.wireShape === WireShape.FLAT_DISK ||
      s.wireShape === WireShape.CAPACITOR ||
      s.wireShape === WireShape.CYLINDRICAL_CAPACITOR
    ) {
      if (s.wireShape === WireShape.CAPACITOR) {
        this.drawCapacitorPlates();
      } else if (s.wireShape === WireShape.CYLINDRICAL_CAPACITOR) {
        this.drawCylindricalCapacitor();
      } else if (s.wireShape === WireShape.FLAT_DISK) {
        this.drawFlatDiskPlate();
      }
      if (s.showElectricField) {
        if (showStreamtubes) this.drawCurvedStreamtubes(false, !showArrowGrid);
        if (showArrowGrid) this.drawCurvedArrows(false, true);
      }
    } else if (s.wireShape === WireShape.BAR_MAGNET) {
      this.drawBarMagnet();
      if (s.showMagneticField) {
        if (showStreamtubes) this.drawCurvedStreamtubes(true, !showArrowGrid);
        if (showArrowGrid) this.drawCurvedArrows(true, true);
      }
      if (s.showElectricField) {
        this.drawUniformElectricField(true);
      }
      this.drawDroppedParticleVectors();
    } else if (s.wireShape === WireShape.MAGNETIC_BOTTLE) {
      if (s.showMagneticField) {
        if (showStreamtubes) this.drawCurvedStreamtubes(true, !showArrowGrid);
        if (showArrowGrid) this.drawCurvedArrows(true, true);
      }
      this.drawDroppedParticleVectors();
    } else if (s.wireShape === WireShape.UNIFORM_FIELD) {
      const sameAxis =
        s.showElectricField &&
        s.showMagneticField &&
        Math.abs(s.uniformEDir.x * s.uniformBDir.x + s.uniformEDir.z * s.uniformBDir.z) > 0.5;
      if (s.showMagneticField) {
        if (is2D && Math.abs(s.uniformBDir.z) > 0.5) {
          this.drawUniformCrossSection2D(s.uniformBDir, true, sameAxis);
        } else {
          this.drawUniformField(true, s.uniformBDir, true, is2D, sameAxis ? 0.16 : 0);
        }
      }
      if (s.showElectricField) {
        if (is2D && Math.abs(s.uniformEDir.z) > 0.5) {
          this.drawUniformCrossSection2D(s.uniformEDir, false, sameAxis);
        } else {
          this.drawUniformField(false, s.uniformEDir, true, is2D, sameAxis ? -0.16 : 0);
        }
      }
      this.drawDroppedParticleVectors();
    } else if (s.wireShape === WireShape.HOLLOW_SPHERE) {
      if (s.showElectricField) {
        if (showStreamtubes) this.drawHollowSphereStreamtubes(!showArrowGrid);
        if (showArrowGrid) this.drawHollowSphereArrows(true);
      }
    } else {
      if (s.showMagneticField && Math.abs(s.currentAmps) > 0.05) {
        if (showStreamtubes) this.drawCurvedStreamtubes(true, !showArrowGrid);
        if (showArrowGrid) this.drawCurvedArrows(true, true);
      }
      if (s.showElectricField) {
        if (showStreamtubes) this.drawCurvedStreamtubes(false, !showArrowGrid);
        if (showArrowGrid) this.drawCurvedArrows(false, true);
      }
    }

    // 2. Translucent pass
    gl.depthMask(false);
    this.useLineProgram();
    if (!is2D) {
      this.drawFloorGrid();
    }
    if (
      s.wireShape === WireShape.BAR_MAGNET ||
      s.wireShape === WireShape.MAGNETIC_BOTTLE ||
      s.wireShape === WireShape.UNIFORM_FIELD
    ) {
      this.drawDroppedParticleTrails();
    }
    if (s.wireShape === WireShape.MAGNETIC_BOTTLE && this.curvedCache) {
      const bottleLineMesh = is2D ? this.curvedCache.bottleSurface2DMesh : this.curvedCache.bottleSurfaceWireMesh;
      if (bottleLineMesh) {
        gl.bindBuffer(gl.ARRAY_BUFFER, bottleLineMesh.vbo);
        gl.vertexAttribPointer(this.lineShader.aPosition, 3, gl.FLOAT, false, 12, 0);
        setIdentity(this.modelMatrix);
        multiply(this.mvpMatrix, this.vpMatrix, this.modelMatrix);
        gl.uniformMatrix4fv(this.lineShader.uMvpMatrix, false, this.mvpMatrix);
        gl.uniform4f(this.lineShader.uColor, 0.36, 0.78, 0.98, is2D ? 0.5 : 0.28);
        gl.lineWidth(is2D ? 1.8 : 1.2);
        gl.drawArrays(gl.LINES, 0, bottleLineMesh.vertexCount);
      }
    }
    gl.disableVertexAttribArray(this.lineShader.aPosition);

    this.useLitProgram(camX, camY, camZ);
    if (s.wireShape === WireShape.HOLLOW_SPHERE && is2D) {
      if (s.showEquipotentials) {
        this.drawHollowSphereEquipotentials(1.0);
      }
      this.drawChargeShells(charges);
    } else {
      this.drawChargeShells(charges);
      if (
        s.wireShape === WireShape.BAR_MAGNET ||
        s.wireShape === WireShape.MAGNETIC_BOTTLE ||
        s.wireShape === WireShape.UNIFORM_FIELD
      ) {
        this.drawHoverDropGhost();
      }
      if (s.wireShape === WireShape.MAGNETIC_BOTTLE && !is2D && this.curvedCache && this.curvedCache.bottleSurfaceMesh) {
        gl.disable(gl.CULL_FACE);
        this.bindLitMesh(this.curvedCache.bottleSurfaceMesh);
        setIdentity(this.modelMatrix);
        this.drawLitMesh(this.curvedCache.bottleSurfaceMesh, 0.24, 0.70, 0.98, 0.11, 0.28);
      }

      if (s.showEquipotentials) {
        const vAlphaScale = 1.0;
        if (s.wireShape === WireShape.STRAIGHT) {
          this.drawMagnitudeIsosurfaces(false, vAlphaScale, true);
        } else if (s.wireShape === WireShape.POINT_CHARGE) {
          this.drawPointChargeIsosurfaces(vAlphaScale, true);
        } else if (s.wireShape === WireShape.HOLLOW_SPHERE) {
          this.drawHollowSphereEquipotentials(vAlphaScale);
        } else if (s.wireShape === WireShape.BAR_MAGNET) {
          if (s.showElectricField) {
            this.drawBarMagnetEquipotentials();
          }
        } else if (s.wireShape === WireShape.UNIFORM_FIELD) {
          if (s.showElectricField && !is2D) {
            this.drawUniformFieldEquipotentials3D(s.uniformEDir);
          }
        } else if (!is2D) {
          this.drawCurvedIsosurfaces(false, vAlphaScale, true);
        }
      }
    }

    this.drawWire();
    gl.disableVertexAttribArray(this.litShader.aPosition);
    gl.disableVertexAttribArray(this.litShader.aNormal);

    this.useLineProgram();
    if (is2D && s.showEquipotentials && usesCurvedCache && s.wireShape !== WireShape.BAR_MAGNET && s.wireShape !== WireShape.MAGNETIC_BOTTLE) {
      this.drawCurvedEquipotentials2D();
    }
    if (is2D && s.showEquipotentials && s.wireShape === WireShape.UNIFORM_FIELD && s.showElectricField) {
      this.drawUniformFieldEquipotentials2D(s.uniformEDir);
    }
    this.drawWireframeRod();
    gl.disableVertexAttribArray(this.lineShader.aPosition);
    gl.depthMask(true);
  }

  useLitProgram(camX, camY, camZ) {
    const gl = this.gl;
    gl.useProgram(this.litShader.program);
    gl.uniform3f(this.litShader.uCameraPos, camX, camY, camZ);
    gl.enableVertexAttribArray(this.litShader.aPosition);
    gl.enableVertexAttribArray(this.litShader.aNormal);
  }

  bindLitMesh(mesh) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    gl.vertexAttribPointer(this.litShader.aPosition, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(this.litShader.aNormal, 3, gl.FLOAT, false, 24, 12);
  }

  drawLitMesh(mesh, r, g, b, a, emissive = 0) {
    const gl = this.gl;
    multiply(this.mvpMatrix, this.vpMatrix, this.modelMatrix);
    gl.uniformMatrix4fv(this.litShader.uModelMatrix, false, this.modelMatrix);
    gl.uniformMatrix4fv(this.litShader.uMvpMatrix, false, this.mvpMatrix);
    gl.uniform4f(this.litShader.uColor, r, g, b, a);
    gl.uniform1f(this.litShader.uEmissive, emissive);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);
  }

  useLineProgram() {
    const gl = this.gl;
    gl.useProgram(this.lineShader.program);
    gl.disableVertexAttribArray(this.litShader.aNormal);
    gl.enableVertexAttribArray(this.lineShader.aPosition);
  }

  drawWire() {
    const gl = this.gl;
    const is2D = this.isCutout2D();
    if (
      this.state.wireShape === WireShape.POINT_CHARGE ||
      this.state.wireShape === WireShape.TWO_CHARGES ||
      this.state.wireShape === WireShape.BAR_MAGNET ||
      this.state.wireShape === WireShape.UNIFORM_FIELD ||
      this.state.wireShape === WireShape.CAPACITOR ||
      this.state.wireShape === WireShape.CYLINDRICAL_CAPACITOR ||
      this.state.wireShape === WireShape.FLAT_DISK
    ) {
      return;
    }
    if (this.state.wireShape === WireShape.MAGNETIC_BOTTLE) {
      if (is2D || !this.bottleRingMesh) return;
      this.bindLitMesh(this.bottleRingMesh);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      for (const yCoil of [-BOTTLE_COIL_HALF_GAP, BOTTLE_COIL_HALF_GAP]) {
        setTranslateScale(this.modelMatrix, 0, yCoil, 0, 1, 1, 1);
        this.drawLitMesh(this.bottleRingMesh, 0.94, 0.74, 0.24, 0.20, 0.24);
      }
      gl.disable(gl.CULL_FACE);
      return;
    }
    if (this.state.wireShape === WireShape.HOLLOW_SPHERE) {
      const shells = computeShellSurfaceCharges(
        this.state.concentricSphereCount,
        this.state.concentricCharges
      );
      if (is2D) {
        gl.disable(gl.CULL_FACE);
        for (const sh of shells) {
          const mesh = this.getAnnulusMesh(sh.rIn, sh.rOut);
          this.bindLitMesh(mesh);
          setTranslateScale(this.modelMatrix, 0, 0, 0.002, 1, 1, 1);
          const q = sh.qNet;
          const r = q > 0 ? 0.48 : q < 0 ? 0.30 : 0.36;
          const g = q > 0 ? 0.34 : q < 0 ? 0.38 : 0.44;
          const b = q > 0 ? 0.42 : q < 0 ? 0.56 : 0.56;
          this.drawLitMesh(mesh, r, g, b, 0.64, 0.42);
        }
        return;
      }
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.FRONT);
      this.bindLitMesh(this.hiSphereMesh);
      for (const sh of shells) {
        // Outer wall surface
        const rOutCol = sh.qOut > 0 ? [0.92, 0.34, 0.36] : sh.qOut < 0 ? [0.28, 0.48, 0.94] : [0.68, 0.76, 0.88];
        setTranslateScale(this.modelMatrix, 0, 0, 0, sh.rOut, sh.rOut, sh.rOut);
        this.drawLitMesh(this.hiSphereMesh, rOutCol[0], rOutCol[1], rOutCol[2], 0.08, 0.2);
        // Inner wall surface
        const rInCol = sh.qIn > 0 ? [0.92, 0.34, 0.36] : sh.qIn < 0 ? [0.28, 0.48, 0.94] : [0.62, 0.72, 0.84];
        setTranslateScale(this.modelMatrix, 0, 0, 0, sh.rIn, sh.rIn, sh.rIn);
        this.drawLitMesh(this.hiSphereMesh, rInCol[0], rInCol[1], rInCol[2], 0.06, 0.16);
      }
      gl.cullFace(gl.BACK);
      gl.disable(gl.CULL_FACE);
      return;
    }
    if (this.state.wireShape === WireShape.STRAIGHT) {
      const vol = Math.max(1.0, Math.min(2.5, this.state.fieldVolumeScale || 1.0));
      const wireH = is2D ? 0.025 : 4.4 * Math.max(1.0, vol * 0.85);
      this.bindLitMesh(this.cylinderMesh);
      setTranslateScale(this.modelMatrix, 0, 0, 0, 0.35, wireH, 0.35);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.FRONT);
      this.drawLitMesh(this.cylinderMesh, 0.94, 0.74, 0.24, is2D ? 0.45 : 0.20, 0.24);
      gl.cullFace(gl.BACK);
      gl.disable(gl.CULL_FACE);
      return;
    }
    if (is2D) {
      return;
    }

    const tubeMesh = this.curvedCache && this.curvedCache.wireTubeMesh;
    if (!tubeMesh) return;
    this.bindLitMesh(tubeMesh);
    setIdentity(this.modelMatrix);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    this.drawLitMesh(tubeMesh, 0.94, 0.74, 0.24, 0.20, 0.24);
    gl.disable(gl.CULL_FACE);
  }

  drawWireframeRod() {
    const gl = this.gl;
    const is2D = this.isCutout2D();
    if (
      this.state.wireShape === WireShape.POINT_CHARGE ||
      this.state.wireShape === WireShape.TWO_CHARGES ||
      this.state.wireShape === WireShape.BAR_MAGNET ||
      this.state.wireShape === WireShape.UNIFORM_FIELD
    ) {
      return;
    }
    if (this.state.wireShape === WireShape.MAGNETIC_BOTTLE) {
      if (is2D || !this.bottleRingCageMesh) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bottleRingCageMesh.vbo);
      gl.vertexAttribPointer(this.lineShader.aPosition, 3, gl.FLOAT, false, 12, 0);
      gl.lineWidth(1.5);
      for (const yCoil of [-BOTTLE_COIL_HALF_GAP, BOTTLE_COIL_HALF_GAP]) {
        setTranslateScale(this.modelMatrix, 0, yCoil, 0, 1, 1, 1);
        multiply(this.mvpMatrix, this.vpMatrix, this.modelMatrix);
        gl.uniformMatrix4fv(this.lineShader.uMvpMatrix, false, this.mvpMatrix);
        gl.uniform4f(this.lineShader.uColor, 0.98, 0.80, 0.30, 0.50);
        gl.drawArrays(gl.LINES, 0, this.bottleRingCageMesh.vertexCount);
      }
      return;
    }
    if (this.state.wireShape === WireShape.CAPACITOR) {
      const topSign = this.state.chargePolarity.sign;
      const plates = [
        { y: CAPACITOR_HALF_GAP, col: topSign > 0 ? [0.98, 0.46, 0.48] : [0.44, 0.68, 1.0] },
        { y: -CAPACITOR_HALF_GAP, col: -topSign > 0 ? [0.98, 0.46, 0.48] : [0.44, 0.68, 1.0] },
      ];
      if (is2D) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.capacitorPlate2DOutlineMesh.vbo);
        gl.vertexAttribPointer(this.lineShader.aPosition, 3, gl.FLOAT, false, 12, 0);
        gl.lineWidth(2.0);
        for (const pl of plates) {
          setTranslateScale(this.modelMatrix, 0, pl.y, 0, 1, 1, 1);
          multiply(this.mvpMatrix, this.vpMatrix, this.modelMatrix);
          gl.uniformMatrix4fv(this.lineShader.uMvpMatrix, false, this.mvpMatrix);
          gl.uniform4f(this.lineShader.uColor, pl.col[0], pl.col[1], pl.col[2], 0.86);
          gl.drawArrays(gl.LINES, 0, this.capacitorPlate2DOutlineMesh.vertexCount);
        }
        return;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.wireframeBoxMesh.vbo);
      gl.vertexAttribPointer(this.lineShader.aPosition, 3, gl.FLOAT, false, 12, 0);
      gl.lineWidth(1.5);
      for (const pl of plates) {
        setTranslateScale(
          this.modelMatrix,
          0,
          pl.y,
          0,
          CAPACITOR_HALF_WIDTH * 2,
          CAPACITOR_HALF_THICKNESS * 2,
          CAPACITOR_HALF_DEPTH * 2
        );
        multiply(this.mvpMatrix, this.vpMatrix, this.modelMatrix);
        gl.uniformMatrix4fv(this.lineShader.uMvpMatrix, false, this.mvpMatrix);
        gl.uniform4f(this.lineShader.uColor, pl.col[0], pl.col[1], pl.col[2], 0.72);
        gl.drawArrays(gl.LINES, 0, this.wireframeBoxMesh.vertexCount);
      }
      return;
    }
    if (this.state.wireShape === WireShape.CYLINDRICAL_CAPACITOR) {
      const innerSign = this.state.chargePolarity.sign;
      const innerCol = innerSign > 0 ? [0.98, 0.46, 0.48] : [0.44, 0.68, 1.0];
      const outerCol = -innerSign > 0 ? [0.98, 0.46, 0.48] : [0.44, 0.68, 1.0];
      if (is2D) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.unitCircleLineMesh.vbo);
        gl.vertexAttribPointer(this.lineShader.aPosition, 3, gl.FLOAT, false, 12, 0);
        gl.lineWidth(2.0);
        for (const ring of [
          { r: CYL_CAP_INNER_RADIUS, col: innerCol },
          { r: CYL_CAP_OUTER_INNER_RADIUS, col: outerCol },
          { r: CYL_CAP_OUTER_OUTER_RADIUS, col: outerCol },
        ]) {
          setRotateXMinus90Scale(this.modelMatrix, 0, 0.012, 0, ring.r, ring.r, 1);
          multiply(this.mvpMatrix, this.vpMatrix, this.modelMatrix);
          gl.uniformMatrix4fv(this.lineShader.uMvpMatrix, false, this.mvpMatrix);
          gl.uniform4f(this.lineShader.uColor, ring.col[0], ring.col[1], ring.col[2], 0.88);
          gl.drawArrays(gl.LINES, 0, this.unitCircleLineMesh.vertexCount);
        }
        return;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.unitCircleLineMesh.vbo);
      gl.vertexAttribPointer(this.lineShader.aPosition, 3, gl.FLOAT, false, 12, 0);
      gl.lineWidth(1.6);
      for (const yFace of [-CYL_CAP_HALF_HEIGHT, CYL_CAP_HALF_HEIGHT]) {
        setRotateXMinus90Scale(this.modelMatrix, 0, yFace, 0, CYL_CAP_INNER_RADIUS, CYL_CAP_INNER_RADIUS, 1);
        multiply(this.mvpMatrix, this.vpMatrix, this.modelMatrix);
        gl.uniformMatrix4fv(this.lineShader.uMvpMatrix, false, this.mvpMatrix);
        gl.uniform4f(this.lineShader.uColor, innerCol[0], innerCol[1], innerCol[2], 0.78);
        gl.drawArrays(gl.LINES, 0, this.unitCircleLineMesh.vertexCount);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.cylCapOuterOutlineMesh.vbo);
      gl.vertexAttribPointer(this.lineShader.aPosition, 3, gl.FLOAT, false, 12, 0);
      setIdentity(this.modelMatrix);
      multiply(this.mvpMatrix, this.vpMatrix, this.modelMatrix);
      gl.uniformMatrix4fv(this.lineShader.uMvpMatrix, false, this.mvpMatrix);
      gl.uniform4f(this.lineShader.uColor, outerCol[0], outerCol[1], outerCol[2], 0.76);
      gl.drawArrays(gl.LINES, 0, this.cylCapOuterOutlineMesh.vertexCount);
      return;
    }
    if (this.state.wireShape === WireShape.FLAT_DISK) {
      const sign = this.state.chargePolarity.sign;
      const col = sign > 0 ? [0.98, 0.46, 0.48] : [0.44, 0.68, 1.0];
      if (is2D) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.flatDisk2DOutlineMesh.vbo);
        gl.vertexAttribPointer(this.lineShader.aPosition, 3, gl.FLOAT, false, 12, 0);
        setIdentity(this.modelMatrix);
        multiply(this.mvpMatrix, this.vpMatrix, this.modelMatrix);
        gl.uniformMatrix4fv(this.lineShader.uMvpMatrix, false, this.mvpMatrix);
        gl.uniform4f(this.lineShader.uColor, col[0], col[1], col[2], 0.84);
        gl.lineWidth(2.0);
        gl.drawArrays(gl.LINES, 0, this.flatDisk2DOutlineMesh.vertexCount);
        return;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.unitCircleLineMesh.vbo);
      gl.vertexAttribPointer(this.lineShader.aPosition, 3, gl.FLOAT, false, 12, 0);
      gl.uniform4f(this.lineShader.uColor, col[0], col[1], col[2], 0.56);
      gl.lineWidth(1.5);
      for (const yFace of [-FLAT_DISK_HALF_THICKNESS, FLAT_DISK_HALF_THICKNESS]) {
        setRotateXMinus90Scale(this.modelMatrix, 0, yFace, 0, FLAT_DISK_RADIUS, FLAT_DISK_RADIUS, 1);
        multiply(this.mvpMatrix, this.vpMatrix, this.modelMatrix);
        gl.uniformMatrix4fv(this.lineShader.uMvpMatrix, false, this.mvpMatrix);
        gl.drawArrays(gl.LINES, 0, this.unitCircleLineMesh.vertexCount);
      }
      return;
    }
    if (this.state.wireShape === WireShape.HOLLOW_SPHERE) {
      const shells = computeShellSurfaceCharges(
        this.state.concentricSphereCount,
        this.state.concentricCharges
      );
      const lineMesh = is2D ? this.unitCircleLineMesh : this.wireframeSphereMesh;
      gl.bindBuffer(gl.ARRAY_BUFFER, lineMesh.vbo);
      gl.vertexAttribPointer(this.lineShader.aPosition, 3, gl.FLOAT, false, 12, 0);
      gl.lineWidth(is2D ? 2.0 : 1.4);

      const setRingColor = (q, alphaBase) => {
        if (q > 0) gl.uniform4f(this.lineShader.uColor, 0.98, 0.46, 0.48, alphaBase);
        else if (q < 0) gl.uniform4f(this.lineShader.uColor, 0.44, 0.68, 1.0, alphaBase);
        else gl.uniform4f(this.lineShader.uColor, 0.78, 0.86, 0.98, alphaBase * 0.78);
      };

      for (const sh of shells) {
        // Inner conducting surface rim (rIn)
        setTranslateScale(this.modelMatrix, 0, 0, is2D ? 0.004 : 0, sh.rIn, sh.rIn, sh.rIn);
        multiply(this.mvpMatrix, this.vpMatrix, this.modelMatrix);
        gl.uniformMatrix4fv(this.lineShader.uMvpMatrix, false, this.mvpMatrix);
        setRingColor(sh.qIn, is2D ? 0.75 : 0.34);
        gl.drawArrays(gl.LINES, 0, lineMesh.vertexCount);

        // Outer conducting surface rim (rOut)
        setTranslateScale(this.modelMatrix, 0, 0, is2D ? 0.004 : 0, sh.rOut, sh.rOut, sh.rOut);
        multiply(this.mvpMatrix, this.vpMatrix, this.modelMatrix);
        gl.uniformMatrix4fv(this.lineShader.uMvpMatrix, false, this.mvpMatrix);
        setRingColor(sh.qOut, is2D ? 0.82 : 0.46);
        gl.drawArrays(gl.LINES, 0, lineMesh.vertexCount);
      }
      return;
    }
    if (is2D && this.state.wireShape !== WireShape.STRAIGHT) {
      return;
    }
    const mesh = this.state.wireShape === WireShape.STRAIGHT
      ? this.wireframeRodMesh
      : (this.curvedCache && this.curvedCache.wireMeshCage);
    if (!mesh) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    gl.vertexAttribPointer(this.lineShader.aPosition, 3, gl.FLOAT, false, 12, 0);
    if (this.state.wireShape === WireShape.STRAIGHT) {
      const vol = Math.max(1.0, Math.min(2.5, this.state.fieldVolumeScale || 1.0));
      setTranslateScale(this.modelMatrix, 0, 0, 0, 2.0, is2D ? 0.006 : Math.max(1.0, vol * 0.85), 2.0);
    } else {
      setIdentity(this.modelMatrix);
    }
    multiply(this.mvpMatrix, this.vpMatrix, this.modelMatrix);
    gl.uniformMatrix4fv(this.lineShader.uMvpMatrix, false, this.mvpMatrix);
    gl.uniform4f(this.lineShader.uColor, 0.98, 0.80, 0.30, 0.50);
    gl.lineWidth(1.5);
    gl.drawArrays(gl.LINES, 0, mesh.vertexCount);
  }

  drawFloorGrid() {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.floorGridMesh.vbo);
    gl.vertexAttribPointer(this.lineShader.aPosition, 3, gl.FLOAT, false, 12, 0);
    if (this.state.wireShape === WireShape.STRAIGHT) {
      const vol = Math.max(1.0, Math.min(2.5, this.state.fieldVolumeScale || 1.0));
      const wireScaleY = Math.max(1.0, vol * 0.85);
      const bottomY = -2.2 * wireScaleY - 0.08;
      setTranslateScale(this.modelMatrix, 0, bottomY + 2.25, 0, wireScaleY, 1, wireScaleY);
    } else if (this.state.wireShape === WireShape.CYLINDRICAL_CAPACITOR) {
      setTranslateScale(this.modelMatrix, 0, -0.55, 0, 1, 1, 1);
    } else if (this.state.wireShape === WireShape.MAGNETIC_BOTTLE) {
      setTranslateScale(this.modelMatrix, 0, -0.35, 0, 1, 1, 1);
    } else {
      setIdentity(this.modelMatrix);
    }
    multiply(this.mvpMatrix, this.vpMatrix, this.modelMatrix);
    gl.uniformMatrix4fv(this.lineShader.uMvpMatrix, false, this.mvpMatrix);
    gl.uniform4f(this.lineShader.uColor, 0.58, 0.70, 0.88, 0.52);
    gl.lineWidth(1.5);
    gl.drawArrays(gl.LINES, 0, this.floorGridMesh.vertexCount);
  }

  drawCapacitorPlates() {
    const gl = this.gl;
    const is2D = this.isCutout2D();
    const topSign = this.state.chargePolarity.sign;
    const plates = [
      { y: CAPACITOR_HALF_GAP, sign: topSign },
      { y: -CAPACITOR_HALF_GAP, sign: -topSign },
    ];
    const plateColor = (sign) =>
      sign > 0 ? [0.88, 0.22, 0.26] : [0.22, 0.42, 0.94];

    gl.disable(gl.CULL_FACE);
    this.bindLitMesh(this.boxMesh);
    for (const pl of plates) {
      const col = plateColor(pl.sign);
      setTranslateScale(
        this.modelMatrix,
        0,
        pl.y,
        is2D ? 0.002 : 0,
        CAPACITOR_HALF_WIDTH * 2,
        CAPACITOR_HALF_THICKNESS * 2,
        is2D ? 0.025 : CAPACITOR_HALF_DEPTH * 2
      );
      this.drawLitMesh(this.boxMesh, col[0], col[1], col[2], 1.0, 0.26);
    }
  }

  drawCylindricalCapacitor() {
    const gl = this.gl;
    const is2D = this.isCutout2D();
    const innerSign = this.state.chargePolarity.sign;
    const cylColor = (sign) =>
      sign > 0 ? [0.88, 0.22, 0.26] : [0.22, 0.42, 0.94];
    const inCol = cylColor(innerSign);
    const outCol = cylColor(-innerSign);

    gl.disable(gl.CULL_FACE);
    if (is2D) {
      this.bindLitMesh(this.cylinderMesh);
      setTranslateScale(
        this.modelMatrix,
        0,
        0.002,
        0,
        CYL_CAP_INNER_RADIUS,
        0.025,
        CYL_CAP_INNER_RADIUS
      );
      this.drawLitMesh(this.cylinderMesh, inCol[0], inCol[1], inCol[2], 1.0, 0.26);

      const annulusMesh = this.getAnnulusMesh(CYL_CAP_OUTER_INNER_RADIUS, CYL_CAP_OUTER_OUTER_RADIUS);
      this.bindLitMesh(annulusMesh);
      setRotateXMinus90Scale(this.modelMatrix, 0, 0.002, 0, 1, 1, 1);
      this.drawLitMesh(annulusMesh, outCol[0], outCol[1], outCol[2], 1.0, 0.26);
      return;
    }

    this.bindLitMesh(this.cylinderMesh);
    setTranslateScale(
      this.modelMatrix,
      0,
      0,
      0,
      CYL_CAP_INNER_RADIUS,
      CYL_CAP_HALF_HEIGHT * 2,
      CYL_CAP_INNER_RADIUS
    );
    this.drawLitMesh(this.cylinderMesh, inCol[0], inCol[1], inCol[2], 1.0, 0.26);

    this.bindLitMesh(this.cylCapOuterMesh);
    setIdentity(this.modelMatrix);
    this.drawLitMesh(this.cylCapOuterMesh, outCol[0], outCol[1], outCol[2], 1.0, 0.26);
  }

  drawFlatDiskPlate() {
    const gl = this.gl;
    const is2D = this.isCutout2D();
    const sign = this.state.chargePolarity.sign;
    const col = sign > 0 ? [0.88, 0.22, 0.26] : [0.22, 0.42, 0.94];

    gl.disable(gl.CULL_FACE);
    if (is2D) {
      this.bindLitMesh(this.boxMesh);
      setTranslateScale(
        this.modelMatrix,
        0,
        0,
        0.002,
        FLAT_DISK_RADIUS * 2,
        FLAT_DISK_HALF_THICKNESS * 2,
        0.025
      );
      this.drawLitMesh(this.boxMesh, col[0], col[1], col[2], 1.0, 0.26);
      return;
    }

    this.bindLitMesh(this.cylinderMesh);
    setTranslateScale(
      this.modelMatrix,
      0,
      0,
      0,
      FLAT_DISK_RADIUS,
      FLAT_DISK_HALF_THICKNESS * 2,
      FLAT_DISK_RADIUS
    );
    this.drawLitMesh(this.cylinderMesh, col[0], col[1], col[2], 1.0, 0.26);
  }

  drawBarMagnet() {
    const gl = this.gl;
    const dir = this.state.magnetOrientation.sign;
    const halfH = BAR_MAGNET_HEIGHT * 0.5;
    const quarterH = halfH * 0.5;

    // 1. Solid red (North) and blue (South) bar magnet halves
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    this.bindLitMesh(this.boxMesh);
    // North half (red)
    setTranslateScale(this.modelMatrix, 0, dir * quarterH, 0, BAR_MAGNET_WIDTH, halfH, BAR_MAGNET_DEPTH);
    this.drawLitMesh(this.boxMesh, 0.92, 0.20, 0.24, 1.0, 0.28);
    // South half (blue)
    setTranslateScale(this.modelMatrix, 0, -dir * quarterH, 0, BAR_MAGNET_WIDTH, halfH, BAR_MAGNET_DEPTH);
    this.drawLitMesh(this.boxMesh, 0.22, 0.42, 0.96, 1.0, 0.28);
    gl.disable(gl.CULL_FACE);

    // 2. Crisp white 'N' and 'S' letters on front (+Z) and back (-Z) faces
    this.bindLitMesh(this.cylinderMesh);
    const zOffset = BAR_MAGNET_DEPTH * 0.5 + 0.014;
    const yN = dir * quarterH;
    const yS = -dir * quarterH;
    const strokeR = 0.022;

    for (const faceSign of [1, -1]) {
      const z = faceSign * zOffset;
      // 'N' (left vertical, right vertical, forward-reading diagonal)
      this.setOrientedTransform(-0.08 * faceSign, yN, z, 0, 1, 0, 0.26, strokeR);
      this.drawLitMesh(this.cylinderMesh, 1, 1, 1, 1, 0.85);
      this.setOrientedTransform(0.08 * faceSign, yN, z, 0, 1, 0, 0.26, strokeR);
      this.drawLitMesh(this.cylinderMesh, 1, 1, 1, 1, 0.85);
      this.setOrientedTransform(0, yN, z, 0.16 * faceSign, -0.26, 0, 0.30, strokeR);
      this.drawLitMesh(this.cylinderMesh, 1, 1, 1, 1, 0.85);

      // 'S' (3 horizontal bars + upper-left & lower-right verticals)
      this.setOrientedTransform(0, yS + 0.105, z, 1, 0, 0, 0.18, strokeR);
      this.drawLitMesh(this.cylinderMesh, 1, 1, 1, 1, 0.85);
      this.setOrientedTransform(0, yS, z, 1, 0, 0, 0.18, strokeR);
      this.drawLitMesh(this.cylinderMesh, 1, 1, 1, 1, 0.85);
      this.setOrientedTransform(0, yS - 0.105, z, 1, 0, 0, 0.18, strokeR);
      this.drawLitMesh(this.cylinderMesh, 1, 1, 1, 1, 0.85);
      this.setOrientedTransform(-0.072 * faceSign, yS + 0.052, z, 0, 1, 0, 0.115, strokeR);
      this.drawLitMesh(this.cylinderMesh, 1, 1, 1, 1, 0.85);
      this.setOrientedTransform(0.072 * faceSign, yS - 0.052, z, 0, 1, 0, 0.115, strokeR);
      this.drawLitMesh(this.cylinderMesh, 1, 1, 1, 1, 0.85);
    }
  }

  collectChargePositions() {
    const s = this.state;
    const iMag = Math.max(0, Math.min(1, Math.abs(s.currentAmps) / 10));
    const is2D = this.isCutout2D();
    const charges = [];

    if (s.wireShape === WireShape.BAR_MAGNET || s.wireShape === WireShape.UNIFORM_FIELD) {
      for (const p of this.droppedParticles) {
        charges.push({ x: p.x, y: p.y, z: p.z, radius: 0.145, sign: p.sign });
      }
      return charges;
    }

    if (s.wireShape === WireShape.MAGNETIC_BOTTLE) {
      for (const p of this.droppedParticles) {
        charges.push({ x: p.x, y: p.y, z: p.z, radius: 0.145, sign: p.sign });
      }
      if (!is2D) {
        const ringBalls = 18;
        const ballRadius = BOTTLE_COIL_TUBE_RADIUS * 0.44;
        const flowShift = this.currentFlowTime * 0.22;
        for (let ci = 0; ci < 2; ci++) {
          const yCoil = ci === 0 ? -BOTTLE_COIL_HALF_GAP : BOTTLE_COIL_HALF_GAP;
          const phase = ci * 0.5 / ringBalls;
          for (let i = 0; i < ringBalls; i++) {
            const u = i / ringBalls + phase + flowShift;
            const th = TWO_PI * u;
            charges.push({
              x: BOTTLE_COIL_RADIUS * Math.cos(th),
              y: yCoil,
              z: -BOTTLE_COIL_RADIUS * Math.sin(th),
              radius: ballRadius,
              sign: 1,
            });
          }
        }
      }
      return charges;
    }

    if (s.wireShape === WireShape.CAPACITOR) {
      const topSign = s.chargePolarity.sign;
      const yOffset = CAPACITOR_HALF_THICKNESS + 0.032;
      const topInner = CAPACITOR_HALF_GAP - yOffset;
      const topOuter = CAPACITOR_HALF_GAP + yOffset;
      const botInner = -CAPACITOR_HALF_GAP + yOffset;
      const botOuter = -CAPACITOR_HALF_GAP - yOffset;
      if (is2D) {
        const countX = 11;
        const spanX = CAPACITOR_HALF_WIDTH - 0.16;
        for (let i = 0; i < countX; i++) {
          const x = -spanX + (2 * spanX * i) / (countX - 1);
          charges.push({ x, y: topInner, z: 0.025, radius: 0.042, sign: topSign });
          charges.push({ x, y: topOuter, z: 0.025, radius: 0.042, sign: topSign });
          charges.push({ x, y: botInner, z: 0.025, radius: 0.042, sign: -topSign });
          charges.push({ x, y: botOuter, z: 0.025, radius: 0.042, sign: -topSign });
        }
        return charges;
      }
      const countX = 7;
      const countZ = 5;
      const spanX = CAPACITOR_HALF_WIDTH * 0.86;
      const spanZ = CAPACITOR_HALF_DEPTH * 0.84;
      for (let ix = 0; ix < countX; ix++) {
        const x = -spanX + (2 * spanX * ix) / (countX - 1);
        for (let iz = 0; iz < countZ; iz++) {
          const z = -spanZ + (2 * spanZ * iz) / (countZ - 1);
          charges.push({ x, y: topInner, z, radius: 0.04, sign: topSign });
          charges.push({ x, y: topOuter, z, radius: 0.04, sign: topSign });
          charges.push({ x, y: botInner, z, radius: 0.04, sign: -topSign });
          charges.push({ x, y: botOuter, z, radius: 0.04, sign: -topSign });
        }
      }
      return charges;
    }

    if (s.wireShape === WireShape.CYLINDRICAL_CAPACITOR) {
      const innerSign = s.chargePolarity.sign;
      const outerSign = -innerSign;
      if (is2D) {
        const y2D = 0.028;
        const count = 12;
        for (let i = 0; i < count; i++) {
          const a = (TWO_PI * i) / count;
          const c = Math.cos(a);
          const sn = Math.sin(a);
          charges.push({
            x: (CYL_CAP_INNER_RADIUS + 0.036) * c,
            y: y2D,
            z: (CYL_CAP_INNER_RADIUS + 0.036) * sn,
            radius: 0.04,
            sign: innerSign,
          });
          charges.push({
            x: (CYL_CAP_OUTER_INNER_RADIUS - 0.036) * c,
            y: y2D,
            z: (CYL_CAP_OUTER_INNER_RADIUS - 0.036) * sn,
            radius: 0.04,
            sign: outerSign,
          });
        }
        return charges;
      }

      const yLevels = [-1.6, -0.8, 0, 0.8, 1.6];
      const inAngles = [30, 82, 145, 205, 265, 325].map((d) => (d * Math.PI) / 180);
      const outAngles = [118, 175, 235, 295, 354].map((d) => (d * Math.PI) / 180);
      for (const y of yLevels) {
        for (const a of inAngles) {
          charges.push({
            x: (CYL_CAP_INNER_RADIUS + 0.034) * Math.cos(a),
            y,
            z: (CYL_CAP_INNER_RADIUS + 0.034) * Math.sin(a),
            radius: 0.038,
            sign: innerSign,
          });
        }
        for (const a of outAngles) {
          const c = Math.cos(a);
          const sn = Math.sin(a);
          charges.push({
            x: (CYL_CAP_OUTER_INNER_RADIUS - 0.034) * c,
            y,
            z: (CYL_CAP_OUTER_INNER_RADIUS - 0.034) * sn,
            radius: 0.038,
            sign: outerSign,
          });
          charges.push({
            x: (CYL_CAP_OUTER_OUTER_RADIUS + 0.034) * c,
            y,
            z: (CYL_CAP_OUTER_OUTER_RADIUS + 0.034) * sn,
            radius: 0.038,
            sign: outerSign,
          });
        }
      }
      return charges;
    }

    if (s.wireShape === WireShape.FLAT_DISK) {
      const sign = s.chargePolarity.sign;
      if (is2D) {
        const countX = 13;
        const spanX = FLAT_DISK_RADIUS - 0.16;
        const yOff = FLAT_DISK_HALF_THICKNESS + 0.042;
        for (let i = 0; i < countX; i++) {
          const x = -spanX + (2 * spanX * i) / (countX - 1);
          charges.push({ x, y: yOff, z: 0.025, radius: 0.046, sign });
          charges.push({ x, y: -yOff, z: 0.025, radius: 0.046, sign });
        }
        return charges;
      }
      const rings = [
        { r: 0, n: 1 },
        { r: 0.25 * FLAT_DISK_RADIUS, n: 6 },
        { r: 0.50 * FLAT_DISK_RADIUS, n: 12 },
        { r: 0.72 * FLAT_DISK_RADIUS, n: 18 },
        { r: 0.92 * FLAT_DISK_RADIUS, n: 24 },
      ];
      const yOff = FLAT_DISK_HALF_THICKNESS + 0.03;
      for (const ring of rings) {
        for (let ai = 0; ai < ring.n; ai++) {
          const th = (TWO_PI * ai) / ring.n;
          const x = ring.r * Math.cos(th);
          const z = ring.r * Math.sin(th);
          charges.push({ x, y: yOff, z, radius: 0.042, sign });
          charges.push({ x, y: -yOff, z, radius: 0.042, sign });
        }
      }
      return charges;
    }

    if (s.wireShape === WireShape.HOLLOW_SPHERE) {
      const shells = computeShellSurfaceCharges(s.concentricSphereCount, s.concentricCharges);

      const pushSurfaceCharges = (radius, qVal, shellIdx, isInner) => {
        if (qVal === 0) return;
        const qAbs = Math.abs(qVal);
        const sign = Math.sign(qVal);
        if (is2D) {
          const count2D = Math.max(6, Math.min(20, Math.round(4 + 3 * qAbs + shellIdx * 2)));
          const rPlace = isInner ? radius - 0.012 : radius + 0.012;
          const phase = shellIdx * 0.42 + (isInner ? Math.PI / count2D : 0);
          const ballR = 0.044 + Math.min(0.012, qAbs * 0.0022);
          for (let k = 0; k < count2D; k++) {
            const th = (TWO_PI * k) / count2D + phase;
            charges.push({
              x: rPlace * Math.cos(th),
              y: rPlace * Math.sin(th),
              z: 0.025,
              radius: ballR,
              sign,
            });
          }
          return;
        }

        const numDirs = Math.max(6, Math.min(18, Math.round(4 + 2.4 * qAbs + shellIdx * 2)));
        const dirs = this.buildFibonacciDirections(numDirs);
        const phase = shellIdx * 0.72 + (isInner ? 0.38 : 0);
        const cp = Math.cos(phase);
        const sp = Math.sin(phase);
        const ballR = 0.04 + Math.min(0.012, qAbs * 0.0022);
        for (const d of dirs) {
          const rx = d.x * cp - d.z * sp;
          const rz = d.x * sp + d.z * cp;
          charges.push({
            x: rx * radius,
            y: d.y * radius,
            z: rz * radius,
            radius: ballR,
            sign,
          });
        }
      };

      for (let i = 0; i < shells.length; i++) {
        const sh = shells[i];
        pushSurfaceCharges(sh.rIn, sh.qIn, i, true);
        pushSurfaceCharges(sh.rOut, sh.qOut, i, false);
      }
      return charges;
    }

    if (s.wireShape === WireShape.POINT_CHARGE) {
      charges.push({ x: 0, y: this.pointChargeY, z: 0, radius: 0.22, sign: s.chargePolarity.sign });
      return charges;
    }

    if (s.wireShape === WireShape.TWO_CHARGES) {
      charges.push({ x: -TWO_CHARGE_SEPARATION, y: 0, z: 0, radius: TWO_CHARGE_RADIUS, sign: s.twoChargePair.q1 });
      charges.push({ x: TWO_CHARGE_SEPARATION, y: 0, z: 0, radius: TWO_CHARGE_RADIUS, sign: s.twoChargePair.q2 });
      return charges;
    }

    if (is2D) {
      return charges;
    }

    if (s.wireShape !== WireShape.STRAIGHT) {
      const pathInfo = this.curvedCache && this.curvedCache.data.pathInfo;
      if (!pathInfo) return charges;
      const { points, closed, wireRadius } = pathInfo;
      const isToroid = s.wireShape === WireShape.TOROID;
      const isCoil = s.wireShape === WireShape.COIL;
      const totalSlots = isToroid ? 128 : isCoil ? 64 : 32;
      const minBalls = isToroid ? 32 : isCoil ? 24 : 8;
      const slotOrder = isToroid ? SLOT_ORDER_128 : isCoil ? SLOT_ORDER_64 : SLOT_ORDER_32;
      const numBalls = Math.min(totalSlots, Math.round(minBalls + (totalSlots - minBalls) * iMag));
      const ballRadius = isToroid ? 0.024 : wireRadius * 0.44;
      const speedScale = isToroid ? 0.045 : isCoil ? 0.09 : 0.22;
      const flowShift = this.currentFlowTime * speedScale;
      for (let i = 0; i < numBalls; i++) {
        const u = slotOrder[i] / totalSlots + flowShift;
        const sample = samplePathAt(points, u, closed);
        charges.push({ x: sample.pos.x, y: sample.pos.y, z: sample.pos.z, radius: ballRadius, sign: s.chargePolarity.sign });
      }
      return charges;
    }

    const vol = Math.max(1.0, Math.min(2.5, s.fieldVolumeScale || 1.0));
    const wireScaleY = Math.max(1.0, vol * 0.85);
    const totalSlots = 32;
    const minCharges = 6;
    const numCharges = Math.min(totalSlots, Math.round(minCharges + (totalSlots - minCharges) * iMag));
    const halfSpan = 2.0 * wireScaleY;
    const span = halfSpan * 2.0;
    const activeStrands = iMag >= 0.75 ? 5 : iMag >= 0.25 ? 4 : 2;
    const totalStrands = 5;
    const ballRadius = 0.056;
    const rOrbit = 0.19;
    const flowShift = this.currentFlowTime * 0.16;
    for (let si = 0; si < activeStrands; si++) {
      const k = STRAIGHT_STRAND_ORDER[si];
      const phi = (k * TWO_PI) / totalStrands;
      const px = rOrbit * Math.cos(phi);
      const pz = rOrbit * Math.sin(phi);
      const stagger = k / (totalStrands * totalSlots);
      for (let i = 0; i < numCharges; i++) {
        let u = (SLOT_ORDER_32[i] / totalSlots + stagger + flowShift) % 1;
        if (u < 0) u += 1;
        const y = -halfSpan + u * span;
        charges.push({ x: px, y, z: pz, radius: ballRadius, sign: s.chargePolarity.sign });
      }
    }
    return charges;
  }

  drawChargeSymbols(charges, yawRad, pitchRad) {
    if (charges.length === 0) return;
    // Camera-aligned right and up axes so a single centered '+' or '-' reads clearly from any angle
    const rx = Math.cos(yawRad);
    const rz = -Math.sin(yawRad);
    const ux = -Math.sin(pitchRad) * Math.sin(yawRad);
    const uy = Math.cos(pitchRad);
    const uz = -Math.sin(pitchRad) * Math.cos(yawRad);

    this.bindLitMesh(this.cylinderMesh);
    for (const c of charges) {
      const symLen = c.radius * 1.26;
      const symThick = c.radius * 0.22;
      this.setOrientedTransform(c.x, c.y, c.z, rx, 0, rz, symLen, symThick);
      this.drawLitMesh(this.cylinderMesh, 1, 1, 1, 1, 0.92);
      if (c.sign > 0) {
        this.setOrientedTransform(c.x, c.y, c.z, ux, uy, uz, symLen, symThick);
        this.drawLitMesh(this.cylinderMesh, 1, 1, 1, 1, 0.92);
      }
    }
  }

  drawChargeShells(charges) {
    if (charges.length === 0) return;
    const gl = this.gl;
    const isDiscrete =
      this.state.wireShape === WireShape.POINT_CHARGE ||
      this.state.wireShape === WireShape.TWO_CHARGES ||
      this.state.wireShape === WireShape.BAR_MAGNET ||
      this.state.wireShape === WireShape.UNIFORM_FIELD ||
      this.state.wireShape === WireShape.MAGNETIC_BOTTLE ||
      this.state.wireShape === WireShape.HOLLOW_SPHERE ||
      this.state.wireShape === WireShape.FLAT_DISK ||
      this.state.wireShape === WireShape.CAPACITOR ||
      this.state.wireShape === WireShape.CYLINDRICAL_CAPACITOR;
    const alpha = isDiscrete ? 0.36 : 0.42;

    // buildSphereMesh has inward winding; culling FRONT draws only the front outer semi-transparent shell
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.FRONT);
    this.bindLitMesh(this.sphereMesh);
    for (const c of charges) {
      const isPos = c.sign > 0;
      const ballR = isPos ? 0.96 : 0.26;
      const ballG = isPos ? 0.22 : 0.44;
      const ballB = isPos ? 0.24 : 0.98;
      setTranslateScale(this.modelMatrix, c.x, c.y, c.z, c.radius, c.radius, c.radius);
      this.drawLitMesh(this.sphereMesh, ballR, ballG, ballB, alpha, 0.34);
    }
    gl.cullFace(gl.BACK);
    gl.disable(gl.CULL_FACE);
  }

  effectiveMagneticDensity(magValue = Math.abs(this.state.currentAmps)) {
    const iMag = Math.max(0, Math.min(1, magValue / 10));
    return Math.max(0.45, Math.min(2.8, this.state.vectorDensityScale * (0.5 + 1.0 * iMag)));
  }

  buildYLevels(densityScale) {
    if (this.isCutout2D() && this.state.wireShape === WireShape.STRAIGHT) {
      return [0];
    }
    const vol = Math.max(1.0, Math.min(2.5, this.state.fieldVolumeScale || 1.0));
    const count = Math.max(2, Math.min(13, Math.round(4 * densityScale * (0.55 + 0.45 * vol))));
    const span = 1.55 * vol;
    return Array.from({ length: count }, (_, i) => -span + (2 * span * i) / (count - 1));
  }

  buildIsosurfaceRadii(densityScale) {
    const vol = Math.max(1.0, Math.min(2.5, this.state.fieldVolumeScale || 1.0));
    const count = Math.max(2, Math.min(12, Math.round(3 * densityScale * (0.55 + 0.45 * vol))));
    const rStart = 0.5;
    const rEnd = 0.5 + (1.82 - 0.5) * vol;
    return Array.from({ length: count }, (_, i) => rStart + ((rEnd - rStart) * i) / (count - 1));
  }

  getMagneticRingMesh(majorR, tubeR) {
    const qMajor = Math.round(majorR * 200) / 200;
    const qTube = Math.max(0.003, Math.round(tubeR * 1000) / 1000);
    const key = `${qMajor.toFixed(3)}|${qTube.toFixed(3)}`;
    let mesh = this.magneticRingCache.get(key);
    if (mesh) return mesh;

    if (this.magneticRingCache.size > 160) {
      for (const oldMesh of this.magneticRingCache.values()) {
        freeMesh(this.gl, oldMesh);
      }
      this.magneticRingCache.clear();
    }
    mesh = buildTorusRingMesh(this.gl, qTube, 64, 8, qMajor);
    this.magneticRingCache.set(key, mesh);
    return mesh;
  }

  drawMagneticStreamtubes(drawFlowPulses) {
    const s = this.state;
    const iMag = Math.max(0, Math.min(1, Math.abs(s.currentAmps) / 10));
    const density = Math.max(0.5, Math.min(2.5, s.vectorDensityScale));
    const bDensity = this.effectiveMagneticDensity();
    const yLevels = this.buildYLevels(density);
    const radii = this.buildIsosurfaceRadii(bDensity);

    for (let ri = 0; ri < radii.length; ri++) {
      const r = radii[ri];
      const bLog = magneticLogNorm((0.5 / r) * iMag, 10);
      if (bLog <= MIN_MAGNETIC_STRENGTH) continue;
      const t = ri / Math.max(1, radii.length - 1);
      magneticFieldColor(1 - t, this.tmpRgb);
      const tubeR = 0.0038 + 0.021 * bLog;
      const ringMesh = this.getMagneticRingMesh(r, tubeR);
      this.bindLitMesh(ringMesh);
      for (const y of yLevels) {
        setTranslateScale(this.modelMatrix, 0, y, 0, 1, 1, 1);
        this.drawLitMesh(ringMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 1.0, 0.24 * bLog);
      }
    }

    if (!drawFlowPulses) return;

    this.bindLitMesh(this.sphereMesh);
    for (let ri = 0; ri < radii.length; ri++) {
      const r = radii[ri];
      const bLog = magneticLogNorm((0.5 / r) * iMag, 10);
      if (bLog <= MIN_MAGNETIC_STRENGTH) continue;
      const t = ri / Math.max(1, radii.length - 1);
      magneticFieldColor(1 - t, this.tmpRgb);
      const count = Math.max(3, Math.min(6, 3 + ri));
      const omega = this.bFlowTime;
      const tubeR = 0.0038 + 0.021 * bLog;
      const ballR = Math.max(tubeR * 1.45, 0.016 + 0.036 * bLog);
      for (let yi = 0; yi < yLevels.length; yi++) {
        const y = yLevels[yi];
        const rowOffset = yi * 0.45;
        for (let ai = 0; ai < count; ai++) {
          const theta = (TWO_PI * ai) / count + omega + rowOffset;
          const pos = circlePoint(r, theta, y);
          setTranslateScale(this.modelMatrix, pos.x, pos.y, pos.z, ballR, ballR, ballR);
          this.drawLitMesh(this.sphereMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 1.0, 0.48);
        }
      }
    }
  }

  drawElectricStreamtubes(drawFlowPulses) {
    const s = this.state;
    const sign = s.chargePolarity.sign;
    const density = Math.max(0.5, Math.min(2.5, s.vectorDensityScale));
    const yLevels = this.buildYLevels(density);
    const numAzimuth = Math.max(8, Math.min(28, Math.round(12 * (0.55 + 0.45 * density))));

    this.bindLitMesh(this.cylinderMesh);
    const vol = Math.max(1.0, Math.min(2.5, s.fieldVolumeScale || 1.0));
    const rStartTube = 0.38;
    const rEndTube = 2.04 * vol;
    const segCount = Math.max(8, Math.round(7 * vol));
    const segLen = (rEndTube - rStartTube) / segCount;
    for (let yi = 0; yi < yLevels.length; yi++) {
      const y = yLevels[yi];
      const rayPhaseShift = (yi % 2) * (TWO_PI / (numAzimuth * 2));
      for (let ai = 0; ai < numAzimuth; ai++) {
        const phi = (TWO_PI * ai) / numAzimuth + rayPhaseShift;
        const ux = Math.cos(phi);
        const uz = Math.sin(phi);
        for (let si = 0; si < segCount; si++) {
          const segMidR = rStartTube + (si + 0.5) * segLen;
          const eLog = magneticLogNorm(0.25 / segMidR, 10);
          if (eLog <= MIN_ELECTRIC_STRENGTH) continue;
          const t = Math.max(0, Math.min(1, (segMidR - 0.5) / (rEndTube - 0.5)));
          electricFieldColor(1 - t, this.tmpRgb);
          const tubeR = 0.0038 + 0.019 * eLog;
          this.setOrientedTransform(ux * segMidR, y, uz * segMidR, ux, 0, uz, segLen * 1.02, tubeR);
          this.drawLitMesh(this.cylinderMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 1.0, 0.24 * (0.4 + 0.6 * eLog));
        }
      }
    }

    if (!drawFlowPulses) return;

    this.bindLitMesh(this.sphereMesh);
    const rMin = 0.38;
    const rMax = 2.02 * vol;
    const rSpan = rMax - rMin;
    const pulsesPerRay = Math.max(2, Math.round(2 * vol));
    for (let yi = 0; yi < yLevels.length; yi++) {
      const y = yLevels[yi];
      const rayPhaseShift = (yi % 2) * (TWO_PI / (numAzimuth * 2));
      for (let ai = 0; ai < numAzimuth; ai++) {
        const phi = (TWO_PI * ai) / numAzimuth + rayPhaseShift;
        const ux = Math.cos(phi);
        const uz = Math.sin(phi);
        for (let pi = 0; pi < pulsesPerRay; pi++) {
          let u = (pi / pulsesPerRay + this.eFlowTime / rSpan + yi * 0.13) % 1;
          if (u < 0) u += 1;
          const r = rMin + u * rSpan;
          const eLog = magneticLogNorm(0.25 / r, 10);
          if (eLog <= MIN_ELECTRIC_STRENGTH) continue;
          const t = Math.max(0, Math.min(1, (r - 0.5) / (1.82 - 0.5)));
          electricFieldColor(1 - t, this.tmpRgb);
          const edgeFade = Math.max(0, Math.min(1, Math.min(u / 0.14, (1 - u) / 0.16)));
          const tubeR = 0.0038 + 0.019 * eLog;
          const ballR = Math.max(tubeR * 1.35, (0.016 + 0.03 * eLog) * (0.55 + 0.45 * edgeFade));
          setTranslateScale(this.modelMatrix, ux * r, y, uz * r, ballR, ballR, ballR);
          this.drawLitMesh(this.sphereMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 1.0, 0.46);
        }
      }
    }
  }

  drawMagnitudeIsosurfaces(isMagnetic, alphaScale, isEquipotential = false) {
    const gl = this.gl;
    const density = isMagnetic ? this.effectiveMagneticDensity() : Math.max(0.5, Math.min(2.5, this.state.vectorDensityScale));
    const vSign = this.state.chargePolarity.sign;
    const vol = Math.max(1.0, Math.min(2.5, this.state.fieldVolumeScale || 1.0));
    if (this.isCutout2D() && isEquipotential) {
      gl.disable(gl.CULL_FACE);
      const bands = 20;
      const rMin = 0.36;
      const rMax = 1.66 + 0.8 * vol;
      for (let bi = 0; bi < bands; bi++) {
        const r0 = rMin + ((rMax - rMin) * bi) / bands;
        const r1 = rMin + ((rMax - rMin) * (bi + 1)) / bands;
        const t = (bi + 0.5) / bands;
        equipotentialColor(vSign * (1 - 0.72 * t), this.tmpRgb);
        const absV = Math.max(0.2, 1 - 0.65 * t);
        const alpha = Math.max(0.14, Math.min(0.4, (0.14 + 0.24 * absV) * alphaScale));
        const mesh = this.getAnnulusMesh(r0, r1);
        this.bindLitMesh(mesh);
        setRotateXMinus90Scale(this.modelMatrix, 0, -0.015, 0, 1, 1, 1);
        this.drawLitMesh(mesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], alpha, 0.4 * absV);
      }
      return;
    }
    let radii = this.buildIsosurfaceRadii(density);
    if (isEquipotential) {
      // Equal potential steps V ~ ln(r0/r) correspond to geometric radii
      const count = Math.max(2, Math.min(7, Math.round(3 * density * (0.75 + 0.25 * vol))));
      const rMin = 0.46;
      const rMax = 0.46 + (1.82 - 0.42) * Math.max(1.0, vol * 0.75);
      radii = Array.from({ length: count }, (_, i) => rMin * Math.pow(rMax / rMin, i / (count - 1)));
    }
    const wireScaleY = Math.max(1.0, vol * 0.85);
    const height = 4.4 * wireScaleY;
    const halfH = height * 0.5;
    const strengthScale = isMagnetic ? 0.55 + 0.45 * Math.max(0, Math.min(1, Math.abs(this.state.currentAmps) / 10)) : 0.85;

    const pickColor = (t) => {
      if (isEquipotential) equipotentialColor(vSign * (1 - 0.55 * t), this.tmpRgb);
      else if (isMagnetic) magneticFieldColor(1 - t, this.tmpRgb);
      else electricFieldColor(1 - t, this.tmpRgb);
    };

    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    this.bindLitMesh(this.openCylinderMesh);
    for (let ri = 0; ri < radii.length; ri++) {
      const r = radii[ri];
      const t = ri / Math.max(1, radii.length - 1);
      pickColor(t);
      const shellAlpha = Math.max(0.07, Math.min(0.28, (0.25 - 0.11 * t) * strengthScale * alphaScale));
      setTranslateScale(this.modelMatrix, 0, 0, 0, r, height, r);
      this.drawLitMesh(this.openCylinderMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], shellAlpha, 0.26 * (1 - 0.35 * t));
    }
    gl.disable(gl.CULL_FACE);

    this.bindLitMesh(this.torusRingMesh);
    for (let ri = 0; ri < radii.length; ri++) {
      const r = radii[ri];
      const t = ri / Math.max(1, radii.length - 1);
      pickColor(t);
      const rimAlpha = Math.max(0.24, Math.min(0.78, (0.72 - 0.22 * t) * strengthScale * alphaScale));
      for (const y of [-halfH, halfH]) {
        setTranslateScale(this.modelMatrix, 0, y, 0, r, 1, r);
        this.drawLitMesh(this.torusRingMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], rimAlpha, 0.58);
      }
    }
  }

  drawMagneticFieldArrows(flowing) {
    this.bindLitMesh(this.arrowMesh);
    const current = this.state.currentAmps;
    const sign = current >= 0 ? 1 : -1;
    const iMag = Math.max(0, Math.min(1, Math.abs(current) / 10));
    const iSizeFactor = 0.45 + 0.9 * iMag;
    const density = Math.max(0.5, Math.min(2.5, this.state.vectorDensityScale));
    const bDensity = this.effectiveMagneticDensity();
    const yLevels = this.buildYLevels(density);
    const radii = this.buildIsosurfaceRadii(bDensity);

    for (let ri = 0; ri < radii.length; ri++) {
      const r = radii[ri];
      const bLog = magneticLogNorm((0.5 / r) * iMag, 10);
      if (bLog <= MIN_MAGNETIC_STRENGTH) continue;
      const baseCount = Math.round(3.5 + r * 2.8);
      const count = Math.max(3, Math.min(18, Math.round(baseCount * (0.65 + 0.45 * bDensity))));
      const omega = flowing ? this.bFlowTime : 0;
      const arrowLen = 0.14 + 0.42 * bLog;
      const thickness = 0.13 + 0.31 * bLog;
      const t = ri / Math.max(1, radii.length - 1);
      magneticFieldColor(1 - t, this.tmpRgb);

      for (let yi = 0; yi < yLevels.length; yi++) {
        const y = yLevels[yi];
        const rowOffset = yi * 0.42;
        for (let ai = 0; ai < count; ai++) {
          const theta = (TWO_PI * ai) / count + omega + rowOffset;
          const pos = circlePoint(r, theta, y);
          const dir = circleTangent(theta, sign);
          this.setOrientedTransform(
            pos.x - dir.x * arrowLen * 0.5,
            pos.y - dir.y * arrowLen * 0.5,
            pos.z - dir.z * arrowLen * 0.5,
            dir.x, dir.y, dir.z,
            arrowLen, thickness
          );
          this.drawLitMesh(this.arrowMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 1.0, 0.26 * bLog);
        }
      }
    }
  }

  drawRadialElectricFieldArrows(flowing) {
    this.bindLitMesh(this.arrowMesh);
    const sign = this.state.chargePolarity.sign;
    const lamNorm = 0.65;
    const density = Math.max(0.5, Math.min(2.5, this.state.vectorDensityScale));
    const yLevels = this.buildYLevels(density);
    const numAzimuth = Math.max(8, Math.min(28, Math.round(12 * (0.55 + 0.45 * density))));

    if (!flowing) {
      const radii = this.buildIsosurfaceRadii(density);
      for (let yi = 0; yi < yLevels.length; yi++) {
        const y = yLevels[yi];
        const rayPhaseShift = (yi % 2) * (TWO_PI / (numAzimuth * 2));
        for (let ai = 0; ai < numAzimuth; ai++) {
          const phi = (TWO_PI * ai) / numAzimuth + rayPhaseShift;
          const ux = Math.cos(phi);
          const uz = Math.sin(phi);
          const dx = sign * ux;
          const dz = sign * uz;
          for (let ri = 0; ri < radii.length; ri++) {
            const r = radii[ri];
            const t = ri / Math.max(1, radii.length - 1);
            electricFieldColor(1 - t, this.tmpRgb);
            const falloff = (0.95 / (0.45 + 0.55 * r)) * lamNorm;
            const arrowLen = Math.max(0.14, Math.min(0.52, 0.18 + 0.28 * falloff));
            const thickness = Math.max(0.16, Math.min(0.36, 0.2 + 0.14 * falloff));
            const baseR = r - sign * arrowLen * 0.5;
            this.setOrientedTransform(ux * baseR, y, uz * baseR, dx, 0, dz, arrowLen, thickness);
            this.drawLitMesh(this.arrowMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 0.96, 0.26 * falloff);
          }
        }
      }
      return;
    }

    const vol = Math.max(1.0, Math.min(2.5, this.state.fieldVolumeScale || 1.0));
    const arrowsPerRay = Math.max(2, Math.min(10, Math.round(3 * density * (0.55 + 0.45 * vol))));
    const rMin = 0.4;
    const rMax = 2.05 * vol;
    const rSpan = rMax - rMin;
    for (let yi = 0; yi < yLevels.length; yi++) {
      const y = yLevels[yi];
      const rayPhaseShift = (yi % 2) * (TWO_PI / (numAzimuth * 2));
      for (let ai = 0; ai < numAzimuth; ai++) {
        const phi = (TWO_PI * ai) / numAzimuth + rayPhaseShift;
        const ux = Math.cos(phi);
        const uz = Math.sin(phi);
        const dx = sign * ux;
        const dz = sign * uz;
        for (let pi = 0; pi < arrowsPerRay; pi++) {
          let u = (pi / arrowsPerRay + this.eFlowTime / rSpan + yi * 0.13) % 1;
          if (u < 0) u += 1;
          const r = rMin + u * rSpan;
          const eLog = magneticLogNorm(0.25 / r, 10);
          if (eLog <= MIN_ELECTRIC_STRENGTH) continue;
          const t = Math.max(0, Math.min(1, (r - 0.5) / (rMax - 0.5)));
          electricFieldColor(1 - t, this.tmpRgb);
          const edgeFade = Math.max(0, Math.min(1, Math.min(u / 0.14, (1 - u) / 0.16)));
          const falloff = (0.95 / (0.45 + 0.55 * r)) * lamNorm;
          const arrowLen = Math.max(0.1, Math.min(0.48, (0.16 + 0.24 * eLog) * (0.45 + 0.55 * edgeFade)));
          const thickness = Math.max(0.11, Math.min(0.34, (0.12 + 0.2 * eLog) * (0.55 + 0.45 * edgeFade)));
          const baseR = r - sign * arrowLen * 0.5;
          this.setOrientedTransform(ux * baseR, y, uz * baseR, dx, 0, dz, arrowLen, thickness);
          this.drawLitMesh(this.arrowMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 0.96, 0.26 * falloff);
        }
      }
    }
  }

  isCurvedMagneticLineVisible(line, iScale) {
    const pts = line.pts;
    if (!pts || pts.length < 2) return false;
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
      sum += pts[i].normMag;
    }
    const avgNorm = sum / pts.length;
    return avgNorm * iScale > MIN_MAGNETIC_STRENGTH;
  }

  ensureCurvedCache() {
    const s = this.state;
    const isTwoCharges = s.wireShape === WireShape.TWO_CHARGES;
    const isBarMagnet = s.wireShape === WireShape.BAR_MAGNET;
    const isMagneticBottle = s.wireShape === WireShape.MAGNETIC_BOTTLE;
    const isFlatDisk = s.wireShape === WireShape.FLAT_DISK;
    const isCapacitor = s.wireShape === WireShape.CAPACITOR;
    const isCylCapacitor = s.wireShape === WireShape.CYLINDRICAL_CAPACITOR;
    const vol = Math.max(1.0, Math.min(2.5, s.fieldVolumeScale || 1.0));
    const volKey = vol.toFixed(1);
    const iMag = isBarMagnet || isMagneticBottle ? 1.0 : Math.max(0, Math.min(1, Math.abs(s.currentAmps) / 10));
    const iBucket = Math.round(iMag * 40);
    const key = isTwoCharges
      ? `${s.wireShape}|${s.twoChargePair.id}|${s.vectorDensityScale.toFixed(1)}|${volKey}`
      : isBarMagnet
        ? `${s.wireShape}|${s.vectorDensityScale.toFixed(1)}|${volKey}`
        : isFlatDisk || isCapacitor || isCylCapacitor || isMagneticBottle
          ? `${s.wireShape}|${volKey}`
          : `${s.wireShape}|${s.vectorDensityScale.toFixed(1)}|${iBucket}|${volKey}`;
    if (this.curvedCacheKey === key && this.curvedCache) return;

    this.freeCurvedCache();
    this.curvedCacheKey = key;

    const gl = this.gl;
    const data = isTwoCharges
      ? buildTwoChargesFieldData(s.twoChargePair, s.vectorDensityScale, vol)
      : isBarMagnet
        ? buildBarMagnetFieldData(s.vectorDensityScale, vol)
        : isMagneticBottle
          ? buildMagneticBottleFieldData(vol)
          : isFlatDisk
            ? buildFlatDiskFieldData(vol)
            : isCapacitor
              ? buildCapacitorFieldData(vol)
              : isCylCapacitor
                ? buildCylindricalCapacitorFieldData(vol)
                : buildCurvedShapeFieldData(s.wireShape, s.vectorDensityScale, iMag, vol);
    if (!data) return;

    let wireTubeMesh = null;
    let wireMeshCage = null;
    if (!isTwoCharges && !isBarMagnet && !isMagneticBottle && !isFlatDisk && !isCapacitor && !isCylCapacitor && data.pathInfo) {
      const { points, closed, wireRadius } = data.pathInfo;
      const radialSegs = s.wireShape === WireShape.TOROID ? 10 : 14;
      const ringStep = s.wireShape === WireShape.TOROID ? 5 : s.wireShape === WireShape.COIL ? 4 : 2;
      wireTubeMesh = buildTubeMeshFromPath(gl, points, wireRadius, radialSegs, closed);
      wireMeshCage = buildWireframeTubeFromPath(gl, points, wireRadius + 0.004, 8, ringStep, closed);
    }

    const buildLineChunks = (lines, isMagnetic) => {
      const chunks = [];
      const iScale = magneticLogNorm(iMag, 10);
      for (const line of lines) {
        const pts = line.pts;
        if (pts.length < 2) continue;
        if (isMagnetic && !this.isCurvedMagneticLineVisible(line, iScale)) continue;
        const segGroups = line.closed
          ? Math.min(16, Math.max(4, Math.floor((pts.length - 1) / 8)))
          : Math.min(10, Math.max(2, Math.floor((pts.length - 1) / 3)));
        for (let g = 0; g < segGroups; g++) {
          const start = Math.floor((g * (pts.length - 1)) / segGroups);
          const end = Math.floor(((g + 1) * (pts.length - 1)) / segGroups);
          const sub = pts.slice(start, end + 1);
          if (sub.length < 2) continue;
          const midMag = sub[Math.floor(sub.length / 2)].normMag;
          if (!isMagnetic && midMag <= MIN_ELECTRIC_STRENGTH) continue;
          const bLog = midMag * iScale;
          const tubeR = isMagnetic ? (0.0038 + 0.022 * bLog) : (0.0038 + 0.019 * midMag);
          const mesh = buildTubeMeshFromPath(gl, sub, tubeR, 6, false);
          if (mesh) chunks.push({ mesh, normMag: midMag, inPlane2D: Boolean(line.inPlane2D) });
        }
      }
      return chunks;
    };

    const buildIsoMeshes = (shells) => {
      const out = [];
      for (const sh of shells) {
        const mesh = buildRevolvedSurfaceMesh(gl, sh.contourSegs, 36);
        if (mesh) out.push({ mesh, magNorm: sh.magNorm ?? 0.5, signedNorm: sh.signedNorm ?? sh.magNorm ?? 0 });
      }
      return out;
    };

    const buildVContourMeshes = (shells) => {
      const out = [];
      const rotateToXAxis = s.wireShape === WireShape.TWO_CHARGES;
      for (const sh of shells) {
        const mesh = buildContourLineMeshXY(gl, sh.contourSegs, rotateToXAxis, 0.008);
        if (mesh) out.push({ mesh, magNorm: sh.magNorm ?? 0.5, signedNorm: sh.signedNorm ?? sh.magNorm ?? 0 });
      }
      return out;
    };

    const bottleSurfaceMesh =
      data.bottleSurfaceSegs && data.bottleSurfaceSegs.length > 0
        ? buildRevolvedSurfaceMesh(gl, data.bottleSurfaceSegs, 48)
        : null;
    const bottleSurfaceWireMesh =
      data.bottleSurfaceSegs && data.bottleSurfaceSegs.length > 0
        ? buildRevolvedWireframeMesh(gl, data.bottleSurfaceSegs, 16, 48)
        : null;
    const bottleSurface2DMesh =
      data.bottleSurfaceSegs && data.bottleSurfaceSegs.length > 0
        ? buildContourLineMeshXY(gl, data.bottleSurfaceSegs, false, 0.008)
        : null;

    this.curvedCache = {
      data,
      wireTubeMesh,
      wireMeshCage,
      bottleSurfaceMesh,
      bottleSurfaceWireMesh,
      bottleSurface2DMesh,
      bTubeChunks: data.bLines ? buildLineChunks(data.bLines, true) : [],
      eTubeChunks: buildLineChunks(data.eLines, false),
      bIsosurfaces: data.bIsoshells ? buildIsoMeshes(data.bIsoshells) : [],
      eIsosurfaces: buildIsoMeshes(data.eIsoshells),
      vIsosurfaces: data.vIsoshells ? buildIsoMeshes(data.vIsoshells) : [],
      vContourMeshes: data.vIsoshells ? buildVContourMeshes(data.vIsoshells) : [],
    };
  }

  freeCurvedCache() {
    if (!this.curvedCache) return;
    const gl = this.gl;
    freeMesh(gl, this.curvedCache.wireTubeMesh);
    freeMesh(gl, this.curvedCache.wireMeshCage);
    freeMesh(gl, this.curvedCache.bottleSurfaceMesh);
    freeMesh(gl, this.curvedCache.bottleSurfaceWireMesh);
    freeMesh(gl, this.curvedCache.bottleSurface2DMesh);
    for (const c of this.curvedCache.bTubeChunks) freeMesh(gl, c.mesh);
    for (const c of this.curvedCache.eTubeChunks) freeMesh(gl, c.mesh);
    for (const s of this.curvedCache.bIsosurfaces) freeMesh(gl, s.mesh);
    for (const s of this.curvedCache.eIsosurfaces) freeMesh(gl, s.mesh);
    if (this.curvedCache.vIsosurfaces) {
      for (const s of this.curvedCache.vIsosurfaces) freeMesh(gl, s.mesh);
    }
    if (this.curvedCache.vContourMeshes) {
      for (const s of this.curvedCache.vContourMeshes) freeMesh(gl, s.mesh);
    }
    this.curvedCache = null;
  }

  drawCurvedStreamtubes(isMagnetic, drawFlowPulses) {
    if (!this.curvedCache) return;
    const chunks = isMagnetic ? this.curvedCache.bTubeChunks : this.curvedCache.eTubeChunks;
    const lines = isMagnetic ? this.curvedCache.data.bLines : this.curvedCache.data.eLines;
    const is2D = this.isCutout2D();
    const filter2D = is2D && lines.some((l) => l.inPlane2D);
    const colorFn = isMagnetic ? magneticFieldColor : electricFieldColor;
    const dirSign = isMagnetic
      ? (this.state.wireShape === WireShape.BAR_MAGNET
          ? this.state.magnetOrientation.sign
          : this.state.wireShape === WireShape.MAGNETIC_BOTTLE
            ? 1
            : (this.state.currentAmps >= 0 ? 1 : -1))
      : (this.state.wireShape === WireShape.TWO_CHARGES ? 1 : this.state.chargePolarity.sign);
    const flowDist = isMagnetic ? this.bFlowTime : this.eFlowTime;

    setIdentity(this.modelMatrix);
    for (const chunk of chunks) {
      if (filter2D && !chunk.inPlane2D) continue;
      this.bindLitMesh(chunk.mesh);
      colorFn(chunk.normMag, this.tmpRgb);
      this.drawLitMesh(chunk.mesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 1.0, 0.22 * chunk.normMag);
    }

    if (!drawFlowPulses) return;

    const iMag = isMagnetic
      ? (this.state.wireShape === WireShape.BAR_MAGNET || this.state.wireShape === WireShape.MAGNETIC_BOTTLE
          ? 1.0
          : Math.max(0, Math.min(1, Math.abs(this.state.currentAmps) / 10)))
      : 1.0;
    const iScale = isMagnetic ? magneticLogNorm(iMag, 10) : 1.0;
    this.bindLitMesh(this.sphereMesh);
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      if (filter2D && !line.inPlane2D) continue;
      if (isMagnetic && !this.isCurvedMagneticLineVisible(line, iScale)) continue;
      const pulses = Math.max(1, Math.min(4, Math.floor(line.totalLen / 1.4)));
      for (let pi = 0; pi < pulses; pi++) {
        const dist = (pi / pulses + li * 0.09) * line.totalLen + flowDist;
        const sample = sampleStreamlineAt(line, dist);
        if (!sample) continue;
        if (!isMagnetic && sample.normMag <= MIN_ELECTRIC_STRENGTH) continue;
        const normMag = isMagnetic
          ? Math.max(0, Math.min(1, Math.log1p(sample.mag) / 3.0))
          : sample.normMag;
        colorFn(normMag, this.tmpRgb);
        const ballR = isMagnetic
          ? Math.max(0.018, 0.018 + 0.032 * normMag * (0.35 + 0.65 * iMag))
          : (0.018 + 0.03 * normMag);
        setTranslateScale(this.modelMatrix, sample.x, sample.y, sample.z, ballR, ballR, ballR);
        this.drawLitMesh(this.sphereMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 1.0, 0.48);
      }
    }
  }

  drawCurvedArrows(isMagnetic, flowing) {
    if (!this.curvedCache) return;
    this.bindLitMesh(this.arrowMesh);
    if (flowing) {
      const lines = isMagnetic ? this.curvedCache.data.bLines : this.curvedCache.data.eLines;
      const is2D = this.isCutout2D();
      const filter2D = is2D && lines.some((l) => l.inPlane2D);
      const colorFn = isMagnetic ? magneticFieldColor : electricFieldColor;
      const dirSign = isMagnetic
        ? (this.state.wireShape === WireShape.BAR_MAGNET
            ? this.state.magnetOrientation.sign
            : this.state.wireShape === WireShape.MAGNETIC_BOTTLE
              ? 1
              : (this.state.currentAmps >= 0 ? 1 : -1))
        : (this.state.wireShape === WireShape.TWO_CHARGES ? 1 : this.state.chargePolarity.sign);
      const flowDist = isMagnetic ? this.bFlowTime : this.eFlowTime;

      const iMag = isMagnetic
        ? (this.state.wireShape === WireShape.BAR_MAGNET || this.state.wireShape === WireShape.MAGNETIC_BOTTLE
            ? 1.0
            : Math.max(0, Math.min(1, Math.abs(this.state.currentAmps) / 10)))
        : 1.0;
      const iScale = isMagnetic ? magneticLogNorm(iMag, 10) : 1.0;
      for (let li = 0; li < lines.length; li++) {
        const line = lines[li];
        if (filter2D && !line.inPlane2D) continue;
        if (isMagnetic && !this.isCurvedMagneticLineVisible(line, iScale)) continue;
        const pulses = line.closed
          ? Math.max(4, Math.min(10, Math.floor(line.totalLen / 1.05)))
          : Math.max(2, Math.min(5, Math.floor(line.totalLen / 1.0)));
        for (let pi = 0; pi < pulses; pi++) {
          const dist = (pi / pulses + li * 0.09) * line.totalLen + flowDist;
          const sample = sampleStreamlineAt(line, dist);
          if (!sample) continue;
          if (!isMagnetic && sample.normMag <= MIN_ELECTRIC_STRENGTH) continue;
          const normMag = isMagnetic
            ? Math.max(0, Math.min(1, Math.log1p(sample.mag * iMag * 0.5) / 3.2))
            : sample.normMag;
          colorFn(normMag, this.tmpRgb);
          const arrowLen = isMagnetic ? (0.18 + 0.24 * normMag) : (0.16 + 0.22 * normMag);
          const thickness = isMagnetic ? (0.14 + 0.24 * normMag) : (0.12 + 0.22 * normMag);
          const dx = sample.dx * dirSign;
          const dy = sample.dy * dirSign;
          const dz = sample.dz * dirSign;
          this.setOrientedTransform(
            sample.x - dx * arrowLen * 0.5,
            sample.y - dy * arrowLen * 0.5,
            sample.z - dz * arrowLen * 0.5,
            dx, dy, dz,
            arrowLen, thickness
          );
          this.drawLitMesh(this.arrowMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 1.0, 0.35);
        }
      }
      return;
    }

    const grid = isMagnetic ? this.curvedCache.data.bGrid : this.curvedCache.data.eGrid;
    const colorFn = isMagnetic ? magneticFieldColor : electricFieldColor;
    const dirSign = isMagnetic
      ? (this.state.wireShape === WireShape.BAR_MAGNET
          ? this.state.magnetOrientation.sign
          : this.state.wireShape === WireShape.MAGNETIC_BOTTLE
            ? 1
            : (this.state.currentAmps >= 0 ? 1 : -1))
      : (this.state.wireShape === WireShape.TWO_CHARGES ? 1 : this.state.chargePolarity.sign);
    const iMag = isMagnetic ? (0.45 + 0.75 * Math.max(0, Math.min(1, Math.abs(this.state.currentAmps) / 10))) : 1.0;

    for (const pt of grid) {
      colorFn(pt.normMag, this.tmpRgb);
      const arrowLen = Math.max(0.14, Math.min(0.46, (0.16 + 0.22 * pt.normMag) * iMag));
      const thickness = Math.max(0.16, Math.min(0.36, 0.18 + 0.12 * pt.normMag));
      const dx = pt.dx * dirSign;
      const dy = pt.dy * dirSign;
      const dz = pt.dz * dirSign;
      this.setOrientedTransform(
        pt.x - dx * arrowLen * 0.5,
        pt.y - dy * arrowLen * 0.5,
        pt.z - dz * arrowLen * 0.5,
        dx, dy, dz,
        arrowLen, thickness
      );
      this.drawLitMesh(this.arrowMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 1.0, 0.26 * pt.normMag);
    }
  }

  drawCurvedIsosurfaces(isMagnetic, alphaScale, isEquipotential = false) {
    const gl = this.gl;
    if (isEquipotential && this.state.wireShape === WireShape.CAPACITOR) {
      const vSign = this.state.chargePolarity.sign;
      const W = CAPACITOR_HALF_WIDTH;
      const D = CAPACITOR_HALF_DEPTH;
      const g = CAPACITOR_HALF_GAP;
      const layers = [
        { y: g, w: 2 * (W + 0.22), h: 0.34, d: 2 * (D + 0.22), s: 0.66 },
        { y: g * 0.48, w: 2 * (W + 0.24), h: 0.014, d: 2 * (D + 0.24), s: 0.33 },
        { y: 0, w: 2 * (W + 0.30), h: 0.014, d: 2 * (D + 0.30), s: 0 },
        { y: -g * 0.48, w: 2 * (W + 0.24), h: 0.014, d: 2 * (D + 0.24), s: -0.33 },
        { y: -g, w: 2 * (W + 0.22), h: 0.34, d: 2 * (D + 0.22), s: -0.66 },
      ];
      gl.disable(gl.CULL_FACE);
      this.bindLitMesh(this.boxMesh);
      for (const layer of layers) {
        const sVal = vSign * layer.s;
        equipotentialColor(sVal, this.tmpRgb);
        const absS = Math.abs(sVal);
        const alpha = Math.max(0.10, Math.min(0.24, (absS < 0.06 ? 0.16 : 0.11 + 0.12 * absS) * alphaScale));
        setTranslateScale(this.modelMatrix, 0, layer.y, 0, layer.w, layer.h, layer.d);
        this.drawLitMesh(this.boxMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], alpha, 0.28 * Math.max(0.35, absS));
      }
      return;
    }
    if (isEquipotential && this.state.wireShape === WireShape.CYLINDRICAL_CAPACITOR) {
      const vSign = this.state.chargePolarity.sign;
      gl.disable(gl.CULL_FACE);
      setIdentity(this.modelMatrix);
      for (const layer of this.cylCapIsoMeshes) {
        const sVal = vSign * layer.s;
        equipotentialColor(sVal, this.tmpRgb);
        const absS = Math.abs(sVal);
        const alpha = Math.max(0.10, Math.min(0.24, (absS < 0.06 ? 0.16 : 0.11 + 0.12 * absS) * alphaScale));
        this.bindLitMesh(layer.mesh);
        this.drawLitMesh(layer.mesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], alpha, 0.28 * Math.max(0.35, absS));
      }
      return;
    }
    if (!this.curvedCache) return;
    const surfaces = isEquipotential
      ? this.curvedCache.vIsosurfaces
      : (isMagnetic ? this.curvedCache.bIsosurfaces : this.curvedCache.eIsosurfaces);
    gl.disable(gl.CULL_FACE);
    if (this.state.wireShape === WireShape.TWO_CHARGES) {
      setRotateZMinus90(this.modelMatrix);
    } else {
      setIdentity(this.modelMatrix);
    }
    const isTwo = this.state.wireShape === WireShape.TWO_CHARGES;
    const vSign = this.state.chargePolarity.sign;
    for (const surf of surfaces) {
      this.bindLitMesh(surf.mesh);
      if (isEquipotential) {
        const sVal = isTwo ? surf.signedNorm : vSign * surf.signedNorm;
        equipotentialColor(sVal, this.tmpRgb);
        const absS = Math.abs(sVal);
        const alpha = Math.max(0.1, Math.min(0.28, (absS < 0.06 ? 0.16 : 0.11 + 0.13 * absS) * alphaScale));
        this.drawLitMesh(surf.mesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], alpha, 0.28 * Math.max(0.35, absS));
      } else {
        const colorFn = isMagnetic ? magneticFieldColor : electricFieldColor;
        colorFn(surf.magNorm, this.tmpRgb);
        const alpha = Math.max(0.08, Math.min(0.26, (0.1 + 0.14 * surf.magNorm) * alphaScale));
        this.drawLitMesh(surf.mesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], alpha, 0.28 * surf.magNorm);
      }
    }
  }

  buildFibonacciDirections(count) {
    const dirs = new Array(count);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i++) {
      const y = 1 - (2 * (i + 0.5)) / count;
      const rXZ = Math.sqrt(Math.max(0, 1 - y * y));
      const th = goldenAngle * i;
      dirs[i] = { x: Math.cos(th) * rXZ, y, z: Math.sin(th) * rXZ };
    }
    return dirs;
  }

  drawPointChargeStreamtubes(drawFlowPulses) {
    const s = this.state;
    const cy = this.pointChargeY;
    const density = 1.0;
    const dirCount = Math.max(20, Math.min(88, Math.round(36 * density)));
    const dirs = this.isCutout2D()
      ? this.buildConcentricDirections(dirCount, 0, true)
      : this.buildFibonacciDirections(dirCount);

    // 1. Segmented 3D spherical radial streamtubes in green scale centered at moving charge
    this.bindLitMesh(this.cylinderMesh);
    const vol = Math.max(1.0, Math.min(2.5, s.fieldVolumeScale || 1.0));
    const rStartTube = 0.28;
    const rEndTube = 2.04 * vol;
    const segCount = Math.max(8, Math.round(7 * vol));
    const segLen = (rEndTube - rStartTube) / segCount;
    for (const d of dirs) {
      for (let si = 0; si < segCount; si++) {
        const segMidR = rStartTube + (si + 0.5) * segLen;
        const eLog = magneticLogNorm(0.25 / (segMidR * segMidR), 10);
        if (eLog <= MIN_ELECTRIC_STRENGTH) continue;
        electricFieldColor(eLog, this.tmpRgb);
        const tubeR = 0.0038 + 0.019 * eLog;
        this.setOrientedTransform(d.x * segMidR, cy + d.y * segMidR, d.z * segMidR, d.x, d.y, d.z, segLen * 1.02, tubeR);
        this.drawLitMesh(this.cylinderMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 1.0, 0.24 * (0.35 + 0.65 * eLog));
      }
    }

    if (!drawFlowPulses) return;

    // 2. Flowing green balls moving outward (+) or inward (-) along visible 3D spherical rays
    this.bindLitMesh(this.sphereMesh);
    const rMin = 0.34;
    const rMax = Math.min(2.02 * vol, 4.02);
    const rSpan = rMax - rMin;
    const pulsesPerRay = Math.max(2, Math.round(2 * vol));
    for (let di = 0; di < dirs.length; di++) {
      const d = dirs[di];
      for (let pi = 0; pi < pulsesPerRay; pi++) {
        let u = (pi / pulsesPerRay + this.eFlowTime / rSpan + di * 0.07) % 1;
        if (u < 0) u += 1;
        const r = rMin + u * rSpan;
        const eLog = magneticLogNorm(0.25 / (r * r), 10);
        if (eLog <= MIN_ELECTRIC_STRENGTH) continue;
        electricFieldColor(eLog, this.tmpRgb);
        const edgeFade = Math.max(0, Math.min(1, Math.min(u / 0.14, (1 - u) / 0.16)));
        const tubeR = 0.0038 + 0.019 * eLog;
        const ballR = Math.max(tubeR * 1.35, (0.016 + 0.03 * eLog) * (0.55 + 0.45 * edgeFade));
        setTranslateScale(this.modelMatrix, d.x * r, cy + d.y * r, d.z * r, ballR, ballR, ballR);
        this.drawLitMesh(this.sphereMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 1.0, 0.46);
      }
    }
  }

  drawPointChargeArrows(flowing) {
    this.bindLitMesh(this.arrowMesh);
    const cy = this.pointChargeY;
    const sign = this.state.chargePolarity.sign;
    const density = 1.0;
    const dirCount = Math.max(20, Math.min(88, Math.round(36 * density)));
    const dirs = this.isCutout2D()
      ? this.buildConcentricDirections(dirCount, 0, true)
      : this.buildFibonacciDirections(dirCount);

    if (!flowing) {
      const radii = this.buildIsosurfaceRadii(density);
      for (const d of dirs) {
        const dx = sign * d.x, dy = sign * d.y, dz = sign * d.z;
        for (let ri = 0; ri < radii.length; ri++) {
          const r = radii[ri];
          const t = ri / Math.max(1, radii.length - 1);
          electricFieldColor(1 - t, this.tmpRgb);
          const falloff = (0.45 / (r * r));
          const arrowLen = Math.max(0.14, Math.min(0.52, 0.16 + 0.24 * Math.min(1.4, falloff)));
          const thickness = Math.max(0.16, Math.min(0.36, 0.18 + 0.12 * Math.min(1.4, falloff)));
          const baseR = r - sign * arrowLen * 0.5;
          this.setOrientedTransform(d.x * baseR, cy + d.y * baseR, d.z * baseR, dx, dy, dz, arrowLen, thickness);
          this.drawLitMesh(this.arrowMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 0.96, 0.26 * Math.min(1, falloff));
        }
      }
      return;
    }

    const vol = Math.max(1.0, Math.min(2.5, this.state.fieldVolumeScale || 1.0));
    const pulsesPerRay = Math.max(2, Math.round(2 * vol));
    const rMin = 0.34;
    const rMax = Math.min(2.02 * vol, 4.02);
    const rSpan = rMax - rMin;
    for (let di = 0; di < dirs.length; di++) {
      const d = dirs[di];
      const dx = sign * d.x, dy = sign * d.y, dz = sign * d.z;
      for (let pi = 0; pi < pulsesPerRay; pi++) {
        let u = (pi / pulsesPerRay + this.eFlowTime / rSpan + di * 0.07) % 1;
        if (u < 0) u += 1;
        const r = rMin + u * rSpan;
        const eLog = magneticLogNorm(0.25 / (r * r), 10);
        if (eLog <= MIN_ELECTRIC_STRENGTH) continue;
        electricFieldColor(eLog, this.tmpRgb);
        const edgeFade = Math.max(0, Math.min(1, Math.min(u / 0.14, (1 - u) / 0.16)));
        const arrowLen = Math.max(0.1, Math.min(0.46, (0.14 + 0.26 * eLog) * (0.45 + 0.55 * edgeFade)));
        const thickness = Math.max(0.11, Math.min(0.34, (0.12 + 0.2 * eLog) * (0.55 + 0.45 * edgeFade)));
        const baseR = r - sign * arrowLen * 0.5;
        this.setOrientedTransform(d.x * baseR, cy + d.y * baseR, d.z * baseR, dx, dy, dz, arrowLen, thickness);
        this.drawLitMesh(this.arrowMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 0.96, 0.26 * eLog);
      }
    }
  }

  getAnnulusMesh(rInner, rOuter) {
    const qIn = Math.round(rInner * 1000) / 1000;
    const qOut = Math.round(rOuter * 1000) / 1000;
    const key = `${qIn}|${qOut}`;
    let mesh = this.annulusCache.get(key);
    if (mesh) return mesh;

    if (this.annulusCache.size > 160) {
      for (const oldMesh of this.annulusCache.values()) {
        freeMesh(this.gl, oldMesh);
      }
      this.annulusCache.clear();
    }
    mesh = buildAnnulusMeshXY(this.gl, qIn, qOut, 72);
    this.annulusCache.set(key, mesh);
    return mesh;
  }

  buildConcentricRegions() {
    const vol = Math.max(1.0, Math.min(2.5, this.state.fieldVolumeScale || 1.0));
    const shells = computeShellSurfaceCharges(
      this.state.concentricSphereCount,
      this.state.concentricCharges
    );
    const regions = [];
    for (let i = 0; i < shells.length; i++) {
      const sh = shells[i];
      const qEnc = sh.qOut;
      const rStart = sh.rOut + 0.04;
      const rEnd = i < shells.length - 1 ? shells[i + 1].rIn - 0.04 : 1.66 + 0.9 * vol;
      if (qEnc !== 0 && rEnd > rStart + 0.05) {
        regions.push({ rStart, rEnd, qEnc });
      }
    }
    return regions;
  }

  buildConcentricDirections(dirCount, regionIdx, is2D) {
    if (is2D) {
      const n2d = Math.max(20, Math.min(64, Math.round(dirCount * 0.72)));
      const phase = regionIdx * 0.21;
      const dirs = new Array(n2d);
      for (let i = 0; i < n2d; i++) {
        const th = (TWO_PI * i) / n2d + phase;
        dirs[i] = { x: Math.cos(th), y: Math.sin(th), z: 0 };
      }
      return dirs;
    }
    const raw = this.buildFibonacciDirections(dirCount);
    const phase = regionIdx * 0.35;
    const cp = Math.cos(phase);
    const sp = Math.sin(phase);
    return raw.map((d) => ({
      x: d.x * cp - d.z * sp,
      y: d.y,
      z: d.x * sp + d.z * cp,
    }));
  }

  drawHollowSphereStreamtubes(drawFlowPulses) {
    const density = Math.max(0.5, Math.min(2.5, this.state.vectorDensityScale));
    const regions = this.buildConcentricRegions();
    if (regions.length === 0) return;
    const is2D = this.state.concentricViewMode === '2D';
    const zPlane = is2D ? 0.012 : 0;

    const eRef = 5.0;
    for (let rgi = 0; rgi < regions.length; rgi++) {
      const reg = regions[rgi];
      const qAbs = Math.abs(reg.qEnc);
      const qSign = Math.sign(reg.qEnc);
      const dirCount = Math.max(20, Math.min(88, Math.round((24 + 6.4 * Math.min(6, qAbs)) * density)));
      const dirs = this.buildConcentricDirections(dirCount, rgi, is2D);

      this.bindLitMesh(this.cylinderMesh);
      const rSpan = reg.rEnd - reg.rStart;
      const segCount = Math.max(2, Math.min(8, Math.round(rSpan * 3.5)));
      const segLen = rSpan / segCount;
      for (const d of dirs) {
        for (let si = 0; si < segCount; si++) {
          const segMidR = reg.rStart + (si + 0.5) * segLen;
          const eMag = qAbs / (segMidR * segMidR);
          const eNorm = Math.max(0, Math.min(1, Math.log1p(eMag) / Math.log1p(eRef)));
          if (eNorm <= MIN_ELECTRIC_STRENGTH) continue;
          electricFieldColor(eNorm, this.tmpRgb);
          const tubeR = 0.0038 + 0.019 * eNorm;
          this.setOrientedTransform(d.x * segMidR, d.y * segMidR, zPlane + d.z * segMidR, d.x, d.y, d.z, segLen * 1.02, tubeR);
          this.drawLitMesh(this.cylinderMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 1.0, 0.24 * (0.35 + 0.65 * eNorm));
        }
      }

      if (!drawFlowPulses) continue;

      this.bindLitMesh(this.sphereMesh);
      const pulsesPerRay = rSpan > 0.7 ? 2 : 1;
      const linearStep = (this.eFlowTime * qSign) / rSpan;
      for (let di = 0; di < dirs.length; di++) {
        const d = dirs[di];
        for (let pi = 0; pi < pulsesPerRay; pi++) {
          let u = (pi / pulsesPerRay + linearStep + di * 0.07) % 1;
          if (u < 0) u += 1;
          const r = reg.rStart + u * rSpan;
          const eMag = qAbs / (r * r);
          const eNorm = Math.max(0, Math.min(1, Math.log1p(eMag) / Math.log1p(eRef)));
          if (eNorm <= MIN_ELECTRIC_STRENGTH) continue;
          electricFieldColor(eNorm, this.tmpRgb);
          const edgeFade = Math.max(0, Math.min(1, Math.min(u / 0.14, (1 - u) / 0.16)));
          const tubeR = 0.0038 + 0.019 * eNorm;
          const ballR = Math.max(tubeR * 1.35, (0.016 + 0.028 * eNorm) * (0.55 + 0.45 * edgeFade));
          setTranslateScale(this.modelMatrix, d.x * r, d.y * r, zPlane + d.z * r, ballR, ballR, ballR);
          this.drawLitMesh(this.sphereMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 1.0, 0.46);
        }
      }
    }
  }

  drawHollowSphereArrows(flowing) {
    this.bindLitMesh(this.arrowMesh);
    const density = Math.max(0.5, Math.min(2.5, this.state.vectorDensityScale));
    const regions = this.buildConcentricRegions();
    if (regions.length === 0) return;
    const is2D = this.state.concentricViewMode === '2D';
    const zPlane = is2D ? 0.014 : 0;

    const eRef = 5.0;
    for (let rgi = 0; rgi < regions.length; rgi++) {
      const reg = regions[rgi];
      const qAbs = Math.abs(reg.qEnc);
      const qSign = Math.sign(reg.qEnc);
      const dirCount = Math.max(20, Math.min(88, Math.round((24 + 6.4 * Math.min(6, qAbs)) * density)));
      const dirs = this.buildConcentricDirections(dirCount, rgi, is2D);
      const rSpan = reg.rEnd - reg.rStart;
      const pulsesPerRay = rSpan > 0.7 ? 2 : 1;
      const linearStep = flowing ? (this.eFlowTime * qSign) / rSpan : 0;

      for (let di = 0; di < dirs.length; di++) {
        const d = dirs[di];
        const dx = qSign * d.x;
        const dy = qSign * d.y;
        const dz = qSign * d.z;
        for (let pi = 0; pi < pulsesPerRay; pi++) {
          let u = (pi / pulsesPerRay + linearStep + di * 0.07) % 1;
          if (u < 0) u += 1;
          const r = reg.rStart + u * rSpan;
          const eMag = qAbs / (r * r);
          const eNorm = Math.max(0, Math.min(1, Math.log1p(eMag) / Math.log1p(eRef)));
          if (eNorm <= MIN_ELECTRIC_STRENGTH) continue;
          electricFieldColor(eNorm, this.tmpRgb);
          const edgeFade = Math.max(0, Math.min(1, Math.min(u / 0.14, (1 - u) / 0.16)));
          const maxLen = Math.min(0.36, rSpan * 0.56);
          const arrowLen = Math.max(0.1, Math.min(maxLen, (0.12 + 0.22 * eNorm) * (0.45 + 0.55 * edgeFade)));
          const thickness = Math.max(0.11, Math.min(0.3, (0.12 + 0.18 * eNorm) * (0.55 + 0.45 * edgeFade)));
          const baseR = r - qSign * arrowLen * 0.5;
          this.setOrientedTransform(d.x * baseR, d.y * baseR, zPlane + d.z * baseR, dx, dy, dz, arrowLen, thickness);
          this.drawLitMesh(this.arrowMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 0.96, 0.26 * eNorm);
        }
      }
    }
  }

  drawHollowSphereEquipotentials(alphaScale) {
    const gl = this.gl;
    const density = Math.max(0.5, Math.min(2.5, this.state.vectorDensityScale));
    const count = this.state.concentricSphereCount;
    const qArr = this.state.concentricCharges;
    const is2D = this.state.concentricViewMode === '2D';

    // Normalize potential across [0, 2.5] so mixed +/- concentric shells map smoothly on blue <-> red
    let vAbsMax = 0.5;
    for (let i = 0; i <= 40; i++) {
      const r = (2.5 * i) / 40;
      const v = Math.abs(evaluateConcentricSpheres(r, count, qArr).potential);
      if (v > vAbsMax) vAbsMax = v;
    }

    if (is2D) {
      // 2D Cross-Section potential color bands across cavity, conductor walls, air gaps, and exterior
      const vol = Math.max(1.0, Math.min(2.5, this.state.fieldVolumeScale || 1.0));
      gl.disable(gl.CULL_FACE);
      const bands = Math.round(28 * (0.6 + 0.4 * vol));
      const maxR = 1.66 + 0.8 * vol;
      for (let bi = 0; bi < bands; bi++) {
        const r0 = (maxR * bi) / bands;
        const r1 = (maxR * (bi + 1)) / bands;
        const rMid = 0.5 * (r0 + r1);
        const v = evaluateConcentricSpheres(rMid, count, qArr).potential;
        const normV = v / vAbsMax;
        equipotentialColor(normV, this.tmpRgb);
        const absV = Math.abs(normV);
        const alpha = Math.max(0.14, Math.min(0.42, (0.14 + 0.28 * absV) * alphaScale));
        const mesh = this.getAnnulusMesh(r0, r1);
        this.bindLitMesh(mesh);
        setTranslateScale(this.modelMatrix, 0, 0, -0.015, 1, 1, 1);
        this.drawLitMesh(mesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], alpha, 0.45 * Math.max(0.25, absV));
      }
      return;
    }

    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.FRONT);
    this.bindLitMesh(this.hiSphereMesh);

    // 1. Innermost cavity (r < R_1_in): uniform constant potential V(0)
    const vInner = evaluateConcentricSpheres(0, count, qArr).potential;
    const normInner = vInner / vAbsMax;
    equipotentialColor(normInner, this.tmpRgb);
    const innerR = CONCENTRIC_SHELLS[0].rIn - 0.02;
    setTranslateScale(this.modelMatrix, 0, 0, 0, innerR, innerR, innerR);
    this.drawLitMesh(
      this.hiSphereMesh,
      this.tmpRgb[0],
      this.tmpRgb[1],
      this.tmpRgb[2],
      Math.max(0.14, 0.22 * alphaScale),
      0.34 * Math.max(0.25, Math.abs(normInner))
    );

    // 2. Equipotential shells in each inter-shell air gap and exterior region
    for (let i = 0; i < count; i++) {
      const rStart = CONCENTRIC_SHELLS[i].rOut + 0.06;
      const isOuter = i === count - 1;
      const vol = Math.max(1.0, Math.min(2.5, this.state.fieldVolumeScale || 1.0));
      const rEnd = isOuter ? (1.66 + 0.78 * vol) : CONCENTRIC_SHELLS[i + 1].rIn - 0.06;
      const shellSteps = isOuter
        ? Math.max(2, Math.min(5, Math.round(2.4 * density)))
        : (density >= 1.5 ? 2 : 1);
      for (let si = 0; si < shellSteps; si++) {
        const f = shellSteps === 1 ? 0.5 : si / (shellSteps - 1);
        const r = rStart + (rEnd - rStart) * (isOuter ? f : 0.25 + 0.5 * f);
        const v = evaluateConcentricSpheres(r, count, qArr).potential;
        const normV = v / vAbsMax;
        equipotentialColor(normV, this.tmpRgb);
        const absV = Math.abs(normV);
        const alpha = Math.max(0.07, Math.min(0.19, (0.09 + 0.09 * absV) * alphaScale));
        setTranslateScale(this.modelMatrix, 0, 0, 0, r, r, r);
        this.drawLitMesh(this.hiSphereMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], alpha, 0.28 * Math.max(0.25, absV));
      }
    }

    gl.cullFace(gl.BACK);
    gl.disable(gl.CULL_FACE);
  }

  drawPointChargeIsosurfaces(alphaScale, isEquipotential = false) {
    const gl = this.gl;
    const cy = this.pointChargeY;
    const density = 1.0;
    const vSign = this.state.chargePolarity.sign;
    if (this.isCutout2D() && isEquipotential) {
      const vol = Math.max(1.0, Math.min(2.5, this.state.fieldVolumeScale || 1.0));
      gl.disable(gl.CULL_FACE);
      const bands = 22;
      const rMin = 0.26;
      const rMax = 1.66 + 0.8 * vol;
      for (let bi = 0; bi < bands; bi++) {
        const r0 = rMin + ((rMax - rMin) * bi) / bands;
        const r1 = rMin + ((rMax - rMin) * (bi + 1)) / bands;
        const rMid = 0.5 * (r0 + r1);
        const absV = Math.max(0.14, Math.min(1, 0.44 / rMid));
        equipotentialColor(vSign * absV, this.tmpRgb);
        const alpha = Math.max(0.12, Math.min(0.4, (0.12 + 0.26 * absV) * alphaScale));
        const mesh = this.getAnnulusMesh(r0, r1);
        this.bindLitMesh(mesh);
        setTranslateScale(this.modelMatrix, 0, cy, -0.015, 1, 1, 1);
        this.drawLitMesh(mesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], alpha, 0.4 * absV);
      }
      return;
    }
    let radii = this.buildIsosurfaceRadii(density);
    if (isEquipotential) {
      // Equal potential steps V ~ 1/r space spherical shells denser near the charge
      const count = Math.max(2, Math.min(7, Math.round(3 * density)));
      const invMax = 1 / 0.46;
      const invMin = 1 / 1.85;
      radii = Array.from({ length: count }, (_, i) => 1 / (invMax + (invMin - invMax) * (i / (count - 1))));
    }
    // buildSphereMesh has inward winding, so culling FRONT renders the front-facing outer surface cleanly
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.FRONT);
    this.bindLitMesh(this.sphereMesh);
    for (let ri = 0; ri < radii.length; ri++) {
      const r = radii[ri];
      const t = ri / Math.max(1, radii.length - 1);
      if (isEquipotential) equipotentialColor(vSign * (1 - 0.55 * t), this.tmpRgb);
      else electricFieldColor(1 - t, this.tmpRgb);
      const alpha = Math.max(0.08, Math.min(0.28, (0.25 - 0.11 * t) * alphaScale));
      setTranslateScale(this.modelMatrix, 0, cy, 0, r, r, r);
      this.drawLitMesh(this.sphereMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], alpha, 0.28 * (1 - 0.35 * t));
    }
    gl.cullFace(gl.BACK);
    gl.disable(gl.CULL_FACE);
  }

  drawCrossSectionSymbolXY(x, y, z, radius, symbolDir, rgb, useXZ = false) {
    const tubeR = Math.max(0.011, radius * 0.16);
    const ringMesh = this.getMagneticRingMesh(radius, tubeR);
    this.bindLitMesh(ringMesh);
    if (useXZ) {
      setTranslateScale(this.modelMatrix, x, y, z, 1, 1, 1);
    } else {
      setRotateXMinus90Scale(this.modelMatrix, x, y, z, 1, 1, 1);
    }
    this.drawLitMesh(ringMesh, rgb[0], rgb[1], rgb[2], 1.0, 0.35);

    if (symbolDir > 0) {
      this.bindLitMesh(this.sphereMesh);
      const dotR = Math.max(0.022, radius * 0.34);
      setTranslateScale(this.modelMatrix, x, y, z, dotR, dotR, dotR);
      this.drawLitMesh(this.sphereMesh, rgb[0], rgb[1], rgb[2], 1.0, 0.55);
    } else if (symbolDir < 0) {
      this.bindLitMesh(this.cylinderMesh);
      const armLen = radius * 1.45;
      const armThick = Math.max(0.01, radius * 0.16);
      if (useXZ) {
        this.setOrientedTransform(x, y, z, 1, 0, 1, armLen, armThick);
        this.drawLitMesh(this.cylinderMesh, rgb[0], rgb[1], rgb[2], 1.0, 0.55);
        this.setOrientedTransform(x, y, z, 1, 0, -1, armLen, armThick);
        this.drawLitMesh(this.cylinderMesh, rgb[0], rgb[1], rgb[2], 1.0, 0.55);
      } else {
        this.setOrientedTransform(x, y, z, 1, 1, 0, armLen, armThick);
        this.drawLitMesh(this.cylinderMesh, rgb[0], rgb[1], rgb[2], 1.0, 0.55);
        this.setOrientedTransform(x, y, z, 1, -1, 0, armLen, armThick);
        this.drawLitMesh(this.cylinderMesh, rgb[0], rgb[1], rgb[2], 1.0, 0.55);
      }
    }
  }

  drawCutoutSymbols2D() {
    const s = this.state;
    const iDir = Math.abs(s.currentAmps) > 0.05 ? Math.sign(s.currentAmps) : 0;
    const col = [0.94, 0.78, 0.42];
    if (s.wireShape === WireShape.STRAIGHT) {
      this.drawCrossSectionSymbolXY(0, 0.025, 0, 0.24, iDir, col, true);
      return;
    }
    if (s.wireShape === WireShape.MAGNETIC_BOTTLE) {
      const rSym = BOTTLE_COIL_TUBE_RADIUS * 1.15;
      for (const yCoil of [-BOTTLE_COIL_HALF_GAP, BOTTLE_COIL_HALF_GAP]) {
        this.drawCrossSectionSymbolXY(BOTTLE_COIL_RADIUS, yCoil, 0.02, rSym, -1, col, false);
        this.drawCrossSectionSymbolXY(-BOTTLE_COIL_RADIUS, yCoil, 0.02, rSym, 1, col, false);
      }
      return;
    }
    if (
      s.wireShape !== WireShape.LOOP &&
      s.wireShape !== WireShape.COIL &&
      s.wireShape !== WireShape.TOROID
    ) {
      return;
    }
    const pathInfo = this.curvedCache && this.curvedCache.data && this.curvedCache.data.pathInfo;
    if (!pathInfo || !pathInfo.points || pathInfo.points.length < 2) return;

    const useXZ = s.wireShape === WireShape.TOROID;
    const pts = pathInfo.points;
    const n = pathInfo.closed ? pts.length : pts.length - 1;
    const markers = [];
    for (let i = 0; i < n; i++) {
      const p0 = pts[i];
      const p1 = pts[(i + 1) % pts.length];
      const v0 = useXZ ? p0.y : p0.z;
      const v1 = useXZ ? p1.y : p1.z;
      if ((v0 <= 0 && v1 > 0) || (v0 >= 0 && v1 < 0) || (v0 < 0 && v1 >= 0) || (v0 > 0 && v1 <= 0)) {
        const denom = Math.abs(v1 - v0);
        const t = denom > 1e-6 ? -v0 / (v1 - v0) : 0.5;
        if (t < 0 || t > 1) continue;
        const mx = p0.x + (p1.x - p0.x) * t;
        const my = useXZ ? 0.02 : p0.y + (p1.y - p0.y) * t;
        const mz = useXZ ? p0.z + (p1.z - p0.z) * t : 0.02;
        if (markers.some((m) => Math.hypot(m.x - mx, m.y - my, m.z - mz) < 0.075)) continue;
        const crossSign = Math.sign(v1 - v0) * iDir;
        markers.push({ x: mx, y: my, z: mz, sign: crossSign });
      }
    }
    const rSym = Math.max(0.055, (pathInfo.wireRadius || 0.05) * 1.15);
    for (const m of markers) {
      this.drawCrossSectionSymbolXY(m.x, m.y, m.z, rSym, m.sign, col, useXZ);
    }
  }

  drawPointChargeMagneticCutout2D() {
    const cy = this.pointChargeY;
    const bSign = this.state.chargePolarity.sign * Math.sign(this.state.chargeSpeed);
    const { specs } = this.buildPointChargeMagneticRingSpecs();
    for (const ring of specs) {
      magneticFieldColor(ring.strength, this.tmpRgb);
      const rSym = 0.045 + 0.065 * ring.strength;
      this.drawCrossSectionSymbolXY(ring.rho, cy + ring.dy, 0.025, rSym, -bSign, this.tmpRgb, false);
      this.drawCrossSectionSymbolXY(-ring.rho, cy + ring.dy, 0.025, rSym, bSign, this.tmpRgb, false);
    }
  }

  drawCurvedEquipotentials2D() {
    const gl = this.gl;
    const vSign = this.state.chargePolarity.sign;
    if (this.state.wireShape === WireShape.CYLINDRICAL_CAPACITOR) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.unitCircleLineMesh.vbo);
      gl.vertexAttribPointer(this.lineShader.aPosition, 3, gl.FLOAT, false, 12, 0);
      gl.lineWidth(2.2);
      for (const layer of this.cylCapIsoMeshes) {
        equipotentialColor(vSign * layer.s, this.tmpRgb);
        setRotateXMinus90Scale(this.modelMatrix, 0, 0.014, 0, layer.r, layer.r, 1);
        multiply(this.mvpMatrix, this.vpMatrix, this.modelMatrix);
        gl.uniformMatrix4fv(this.lineShader.uMvpMatrix, false, this.mvpMatrix);
        gl.uniform4f(this.lineShader.uColor, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 0.92);
        gl.drawArrays(gl.LINES, 0, this.unitCircleLineMesh.vertexCount);
      }
      return;
    }
    if (!this.curvedCache || !this.curvedCache.vContourMeshes) return;
    const meshes = this.curvedCache.vContourMeshes;
    if (meshes.length === 0) return;
    const isTwo = this.state.wireShape === WireShape.TWO_CHARGES;
    if (this.isXZCutoutShape()) {
      setRotateXMinus90Scale(this.modelMatrix, 0, 0.012, 0, 1, 1, 1);
    } else {
      setIdentity(this.modelMatrix);
    }
    multiply(this.mvpMatrix, this.vpMatrix, this.modelMatrix);
    gl.uniformMatrix4fv(this.lineShader.uMvpMatrix, false, this.mvpMatrix);
    gl.lineWidth(2.2);
    for (const surf of meshes) {
      const sVal = isTwo ? surf.signedNorm : vSign * surf.signedNorm;
      equipotentialColor(sVal, this.tmpRgb);
      gl.uniform4f(this.lineShader.uColor, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 0.92);
      gl.bindBuffer(gl.ARRAY_BUFFER, surf.mesh.vbo);
      gl.vertexAttribPointer(this.lineShader.aPosition, 3, gl.FLOAT, false, 12, 0);
      gl.drawArrays(gl.LINES, 0, surf.mesh.vertexCount);
    }
  }

  buildPointChargeMagneticRingSpecs() {
    const vMag = Math.max(0, Math.min(1, Math.abs(this.state.chargeSpeed) / 10));
    const bDensity = Math.max(0.45, Math.min(2.8, 0.5 + 1.0 * vMag));
    const ringCount = 8;
    const rhoStart = 0.38;
    const rhoEnd = 2.82;
    const ringRadii = Array.from({ length: ringCount }, (_, i) => rhoStart + ((rhoEnd - rhoStart) * i) / (ringCount - 1));
    const yCount = 8;
    const ySpan = 1.25;
    const dyLevels = Array.from({ length: yCount }, (_, i) => -ySpan + (2 * ySpan * i) / (yCount - 1));
    const specs = [];
    for (let ri = 0; ri < ringRadii.length; ri++) {
      const rho = ringRadii[ri];
      for (let yi = 0; yi < dyLevels.length; yi++) {
        const dy = dyLevels[yi];
        const dist = Math.hypot(rho, dy);
        // Moving point charge |B| ~ |qv| * rho / R^3, log-scaled for thickness & color
        const rawB = (rho / Math.pow(dist, 3)) * 0.145 * vMag;
        const strength = magneticLogNorm(rawB, 12);
        if (strength <= MIN_MAGNETIC_STRENGTH) continue;
        specs.push({ rho, dy, dist, strength, ri, yi });
      }
    }
    return { vMag, bDensity, specs };
  }

  drawPointChargeMagneticStreamtubes(drawFlowPulses) {
    const cy = this.pointChargeY;
    const { specs } = this.buildPointChargeMagneticRingSpecs();

    for (const ring of specs) {
      magneticFieldColor(ring.strength, this.tmpRgb);
      const tubeR = 0.0036 + 0.021 * ring.strength;
      const ringMesh = this.getMagneticRingMesh(ring.rho, tubeR);
      this.bindLitMesh(ringMesh);
      setTranslateScale(this.modelMatrix, 0, cy + ring.dy, 0, 1, 1, 1);
      this.drawLitMesh(ringMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 1.0, 0.26 * ring.strength);
    }

    if (!drawFlowPulses) return;

    this.bindLitMesh(this.sphereMesh);
    for (const ring of specs) {
      magneticFieldColor(ring.strength, this.tmpRgb);
      const count = Math.max(3, Math.min(6, 3 + ring.ri));
      const omega = this.bFlowTime;
      const tubeR = 0.0036 + 0.021 * ring.strength;
      const ballR = Math.max(tubeR * 1.45, 0.016 + 0.036 * ring.strength);
      const rowOffset = ring.yi * 0.45;
      for (let ai = 0; ai < count; ai++) {
        const theta = (TWO_PI * ai) / count + omega + rowOffset;
        const pos = circlePoint(ring.rho, theta, cy + ring.dy);
        setTranslateScale(this.modelMatrix, pos.x, pos.y, pos.z, ballR, ballR, ballR);
        this.drawLitMesh(this.sphereMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 1.0, 0.48);
      }
    }
  }

  drawPointChargeMagneticArrows(flowing) {
    this.bindLitMesh(this.arrowMesh);
    const cy = this.pointChargeY;
    const s = this.state;
    const bSign = s.chargePolarity.sign * Math.sign(s.chargeSpeed);
    const { bDensity, specs } = this.buildPointChargeMagneticRingSpecs();

    for (const ring of specs) {
      const baseCount = Math.round(3.5 + ring.rho * 2.8);
      const count = Math.max(3, Math.min(18, Math.round(baseCount * (0.65 + 0.45 * bDensity))));
      const omega = flowing ? this.bFlowTime : 0;
      const arrowLen = 0.13 + 0.4 * ring.strength;
      const thickness = 0.13 + 0.31 * ring.strength;
      magneticFieldColor(ring.strength, this.tmpRgb);
      const rowOffset = ring.yi * 0.42;

      for (let ai = 0; ai < count; ai++) {
        const theta = (TWO_PI * ai) / count + omega + rowOffset;
        const pos = circlePoint(ring.rho, theta, cy + ring.dy);
        const dir = circleTangent(theta, bSign);
        this.setOrientedTransform(
          pos.x - dir.x * arrowLen * 0.5,
          pos.y - dir.y * arrowLen * 0.5,
          pos.z - dir.z * arrowLen * 0.5,
          dir.x, dir.y, dir.z,
          arrowLen, thickness
        );
        this.drawLitMesh(this.arrowMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 1.0, 0.26 * ring.strength);
      }
    }
  }

  ensurePointChargeBIsoCache() {
    const vMag = Math.max(0, Math.min(1, Math.abs(this.state.chargeSpeed) / 10));
    const vBucket = Math.round(vMag * 10);
    const bDensity = this.effectiveMagneticDensity(Math.abs(this.state.chargeSpeed));
    const key = `${this.state.vectorDensityScale.toFixed(1)}|${vBucket}`;
    if (this.pointChargeBIsoCacheKey === key && this.pointChargeBIsoCache) return;

    if (this.pointChargeBIsoCache) {
      for (const sh of this.pointChargeBIsoCache) freeMesh(this.gl, sh.mesh);
    }
    this.pointChargeBIsoCacheKey = key;

    const eqRadii = this.buildIsosurfaceRadii(bDensity).map((r) => 0.46 + (r - 0.5) * 0.86);
    const thetaSteps = 34;
    const shells = [];
    for (let ri = 0; ri < eqRadii.length; ri++) {
      const rEq = eqRadii[ri];
      const t = ri / Math.max(1, eqRadii.length - 1);
      const contourSegs = [];
      // Pinched |B| = const surface: R(theta) = R_eq * sqrt(sin(theta)), from theta = PI -> 0 for outward normals
      for (let k = 0; k < thetaSteps; k++) {
        const th0 = Math.PI * (1 - k / thetaSteps);
        const th1 = Math.PI * (1 - (k + 1) / thetaSteps);
        const s0 = Math.max(0, Math.sin(th0));
        const s1 = Math.max(0, Math.sin(th1));
        contourSegs.push({
          r0: rEq * Math.pow(s0, 1.5),
          y0: rEq * Math.sqrt(s0) * Math.cos(th0),
          r1: rEq * Math.pow(s1, 1.5),
          y1: rEq * Math.sqrt(s1) * Math.cos(th1),
        });
      }
      const mesh = buildRevolvedSurfaceMesh(this.gl, contourSegs, 36);
      if (mesh) {
        shells.push({
          mesh,
          magNorm: (1 - t) * (0.4 + 0.6 * vMag),
          t,
        });
      }
    }
    this.pointChargeBIsoCache = shells;
  }

  drawPointChargeMagneticIsosurfaces(alphaScale) {
    this.ensurePointChargeBIsoCache();
    if (!this.pointChargeBIsoCache) return;
    const gl = this.gl;
    const cy = this.pointChargeY;
    gl.disable(gl.CULL_FACE);
    setTranslateScale(this.modelMatrix, 0, cy, 0, 1, 1, 1);
    for (const sh of this.pointChargeBIsoCache) {
      this.bindLitMesh(sh.mesh);
      magneticFieldColor(sh.magNorm, this.tmpRgb);
      const alpha = Math.max(0.08, Math.min(0.28, (0.25 - 0.11 * sh.t) * alphaScale));
      this.drawLitMesh(sh.mesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], alpha, 0.28 * (1 - 0.35 * sh.t));
    }
  }

  screenToWorldDropPoint(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    if (!invertMat4(this.invVpMatrix, this.vpMatrix)) return null;

    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
    const n4 = transformVec4(this.invVpMatrix, ndcX, ndcY, -1, 1);
    const f4 = transformVec4(this.invVpMatrix, ndcX, ndcY, 1, 1);
    if (Math.abs(n4[3]) < 1e-6 || Math.abs(f4[3]) < 1e-6) return null;

    const ox = n4[0] / n4[3];
    const oy = n4[1] / n4[3];
    const oz = n4[2] / n4[3];
    const fx = f4[0] / f4[3] - ox;
    const fy = f4[1] / f4[3] - oy;
    const fz = f4[2] / f4[3] - oz;
    const fLen = Math.hypot(fx, fy, fz) || 1;
    const dx = fx / fLen;
    const dy = fy / fLen;
    const dz = fz / fLen;

    // Intersect ray with screen-facing plane through the magnet center (0, 0, 0)
    const nx = this.camPos[0];
    const ny = this.camPos[1] + 0.18;
    const nz = this.camPos[2];
    const nLen = Math.hypot(nx, ny, nz) || 1;
    const pnx = nx / nLen;
    const pny = ny / nLen;
    const pnz = nz / nLen;

    const denom = dx * pnx + dy * pny + dz * pnz;
    if (Math.abs(denom) < 1e-4) return null;
    const t = -(ox * pnx + oy * pny + oz * pnz) / denom;
    if (t <= 0) return null;

    let x = ox + t * dx;
    let y = oy + t * dy;
    let z = oz + t * dz;

    const maxR = 2.7;
    const r = Math.hypot(x, y, z);
    if (r > maxR) {
      const s = maxR / r;
      x *= s;
      y *= s;
      z *= s;
    }

    if (this.state.wireShape === WireShape.BAR_MAGNET) {
      // Ensure spawn point is outside the bar magnet solid box
      const padW = BAR_MAGNET_WIDTH * 0.5 + 0.22;
      const padH = BAR_MAGNET_HEIGHT * 0.5 + 0.22;
      const padD = BAR_MAGNET_DEPTH * 0.5 + 0.22;
      if (Math.abs(x) < padW && Math.abs(y) < padH && Math.abs(z) < padD) {
        const px = padW - Math.abs(x);
        const pz = padD - Math.abs(z);
        if (px <= pz) {
          x = (x >= 0 ? 1 : -1) * padW;
        } else {
          z = (z >= 0 ? 1 : -1) * padD;
        }
      }
    }

    return { x, y, z };
  }

  setHoverDropScreenPos(clientX, clientY) {
    if (
      this.state.wireShape !== WireShape.BAR_MAGNET &&
      this.state.wireShape !== WireShape.MAGNETIC_BOTTLE &&
      this.state.wireShape !== WireShape.UNIFORM_FIELD
    ) {
      this.hoverDropPoint = null;
      return;
    }
    this.hoverDropPoint = this.screenToWorldDropPoint(clientX, clientY);
  }

  clearHoverDrop() {
    this.hoverDropPoint = null;
  }

  computeBarMagnetParticleForce(x, y, z, vx, vy, vz, qSign) {
    const s = this.state;
    const E_ACCEL = 1.45;
    const B_LORENTZ_SCALE = 3.8;
    if (s.wireShape === WireShape.UNIFORM_FIELD) {
      const eDir = s.uniformEDir || HorizontalFieldDir.RIGHT_X;
      const bDir = s.uniformBDir || HorizontalFieldDir.OUT_Z;
      const E_UNIFORM_ACCEL = 1.65;
      const B_UNIFORM_MAG = 1.15;
      const ex = s.showElectricField ? eDir.x * E_UNIFORM_ACCEL : 0;
      const ey = s.showElectricField ? eDir.y * E_UNIFORM_ACCEL : 0;
      const ez = s.showElectricField ? eDir.z * E_UNIFORM_ACCEL : 0;
      const bx = s.showMagneticField ? bDir.x * B_UNIFORM_MAG : 0;
      const by = s.showMagneticField ? bDir.y * B_UNIFORM_MAG : 0;
      const bz = s.showMagneticField ? bDir.z * B_UNIFORM_MAG : 0;
      const ax = qSign * (ex + B_LORENTZ_SCALE * (vy * bz - vz * by));
      const ay = qSign * (ey + B_LORENTZ_SCALE * (vz * bx - vx * bz));
      const az = qSign * (ez + B_LORENTZ_SCALE * (vx * by - vy * bx));
      return { ax, ay, az, bx, by, bz, ex, ey, ez };
    }
    const eDir = s.magnetEFieldDir || { x: 0, y: -1, z: 0 };
    const eActive = false;
    const bActive = s.showMagneticField;

    const ex = eActive ? eDir.x * E_ACCEL : 0;
    const ey = eActive ? eDir.y * E_ACCEL : 0;
    const ez = eActive ? eDir.z * E_ACCEL : 0;

    let bx = 0;
    let by = 0;
    let bz = 0;
    if (bActive) {
      const b = s.wireShape === WireShape.MAGNETIC_BOTTLE
        ? evaluateMagneticBottleB(x, y, z, 1)
        : evaluateBarMagnetB(x, y, z, s.magnetOrientation.sign);
      bx = b.x;
      by = b.y;
      bz = b.z;
    }

    const ax = qSign * (ex + B_LORENTZ_SCALE * (vy * bz - vz * by));
    const ay = qSign * (ey + B_LORENTZ_SCALE * (vz * bx - vx * bz));
    const az = qSign * (ez + B_LORENTZ_SCALE * (vx * by - vy * bx));
    return { ax, ay, az, bx, by, bz, ex, ey, ez };
  }

  dropTestParticleAt(x, y, z) {
    const s = this.state;
    const sign = s.testChargePolarity.sign;
    const vDir = s.dropVelocityDir;
    const worldSpeed = vDir.id === 'REST' ? 0 : Math.max(0, s.dropSpeed) * 0.42;
    const vx = vDir.x * worldSpeed;
    const vy = vDir.y * worldSpeed;
    const vz = vDir.z * worldSpeed;
    const f = this.computeBarMagnetParticleForce(x, y, z, vx, vy, vz, sign);

    const particle = {
      id: this.nextParticleId++,
      x,
      y,
      z,
      vx,
      vy,
      vz,
      sign,
      radius: 0.145,
      trail: [{ x, y, z }],
      fx: f.ax,
      fy: f.ay,
      fz: f.az,
      bx: f.bx,
      by: f.by,
      bz: f.bz,
      ex: f.ex,
      ey: f.ey,
      ez: f.ez,
      escaped: false,
    };

    this.droppedParticles.push(particle);
    if (this.droppedParticles.length > 10) {
      this.droppedParticles.shift();
    }
    return particle;
  }

  dropPresetParticle() {
    const idx = this.droppedParticles.length % 4;
    const offsets = this.state.wireShape === WireShape.MAGNETIC_BOTTLE
      ? [
          { x: 0.22, y: 0.78, z: 0.0 },
          { x: -0.24, y: -0.72, z: 0.10 },
          { x: 0.0, y: 0.52, z: 0.26 },
          { x: 0.26, y: -0.46, z: -0.16 },
        ]
      : this.state.wireShape === WireShape.UNIFORM_FIELD
        ? [
            { x: -0.65, y: 0.45, z: 0.0 },
            { x: 0.0, y: 0.75, z: 0.25 },
            { x: 0.55, y: -0.45, z: -0.25 },
            { x: -0.35, y: -0.70, z: 0.15 },
          ]
        : [
          { x: 1.15, y: 0.45, z: 0.15 },
          { x: -1.15, y: 0.45, z: -0.15 },
          { x: 0.95, y: -0.35, z: 0.55 },
          { x: 0.25, y: 1.65, z: 0.25 },
        ];
    const p = offsets[idx];
    return this.dropTestParticleAt(p.x, p.y, p.z);
  }

  clearDroppedParticles() {
    this.droppedParticles.length = 0;
  }

  getDroppedParticleCount() {
    return this.droppedParticles.length;
  }

  getLatestParticleTelemetry() {
    if (this.droppedParticles.length === 0) return null;
    const p = this.droppedParticles[this.droppedParticles.length - 1];
    return {
      sign: p.sign,
      x: p.x,
      y: p.y,
      z: p.z,
      vx: p.vx,
      vy: p.vy,
      vz: p.vz,
      bx: p.bx,
      by: p.by,
      bz: p.bz,
      speedWorld: Math.hypot(p.vx, p.vy, p.vz),
      bMag: Math.hypot(p.bx, p.by, p.bz),
      eMag: Math.hypot(p.ex, p.ey, p.ez),
      fMag: Math.hypot(p.fx, p.fy, p.fz),
      escaped: p.escaped,
    };
  }

  stepDroppedParticles(dt) {
    if (this.droppedParticles.length === 0 || dt <= 0) return;
    const subSteps = 4;
    const h = dt / subSteps;
    const halfH = 0.5 * h;

    for (let pi = this.droppedParticles.length - 1; pi >= 0; pi--) {
      const p = this.droppedParticles[pi];
      for (let step = 0; step < subSteps; step++) {
        const k1 = this.computeBarMagnetParticleForce(p.x, p.y, p.z, p.vx, p.vy, p.vz, p.sign);

        const x2 = p.x + p.vx * halfH;
        const y2 = p.y + p.vy * halfH;
        const z2 = p.z + p.vz * halfH;
        const vx2 = p.vx + k1.ax * halfH;
        const vy2 = p.vy + k1.ay * halfH;
        const vz2 = p.vz + k1.az * halfH;
        const k2 = this.computeBarMagnetParticleForce(x2, y2, z2, vx2, vy2, vz2, p.sign);

        const x3 = p.x + vx2 * halfH;
        const y3 = p.y + vy2 * halfH;
        const z3 = p.z + vz2 * halfH;
        const vx3 = p.vx + k2.ax * halfH;
        const vy3 = p.vy + k2.ay * halfH;
        const vz3 = p.vz + k2.az * halfH;
        const k3 = this.computeBarMagnetParticleForce(x3, y3, z3, vx3, vy3, vz3, p.sign);

        const x4 = p.x + vx3 * h;
        const y4 = p.y + vy3 * h;
        const z4 = p.z + vz3 * h;
        const vx4 = p.vx + k3.ax * h;
        const vy4 = p.vy + k3.ay * h;
        const vz4 = p.vz + k3.az * h;
        const k4 = this.computeBarMagnetParticleForce(x4, y4, z4, vx4, vy4, vz4, p.sign);

        p.x += (h / 6) * (p.vx + 2 * vx2 + 2 * vx3 + vx4);
        p.y += (h / 6) * (p.vy + 2 * vy2 + 2 * vy3 + vy4);
        p.z += (h / 6) * (p.vz + 2 * vz2 + 2 * vz3 + vz4);
        p.vx += (h / 6) * (k1.ax + 2 * k2.ax + 2 * k3.ax + k4.ax);
        p.vy += (h / 6) * (k1.ay + 2 * k2.ay + 2 * k3.ay + k4.ay);
        p.vz += (h / 6) * (k1.az + 2 * k2.az + 2 * k3.az + k4.az);

        if (this.state.wireShape === WireShape.BAR_MAGNET) {
          // Collide cleanly with the bar magnet solid body
          const hx = BAR_MAGNET_WIDTH * 0.5 + p.radius;
          const hy = BAR_MAGNET_HEIGHT * 0.5 + p.radius;
          const hz = BAR_MAGNET_DEPTH * 0.5 + p.radius;
          if (Math.abs(p.x) < hx && Math.abs(p.y) < hy && Math.abs(p.z) < hz) {
            const ox = hx - Math.abs(p.x);
            const oy = hy - Math.abs(p.y);
            const oz = hz - Math.abs(p.z);
            const restitution = 0.55;
            if (ox <= oy && ox <= oz) {
              p.x = (p.x >= 0 ? 1 : -1) * hx;
              p.vx = -p.vx * restitution;
            } else if (oy <= ox && oy <= oz) {
              p.y = (p.y >= 0 ? 1 : -1) * hy;
              p.vy = -p.vy * restitution;
            } else {
              p.z = (p.z >= 0 ? 1 : -1) * hz;
              p.vz = -p.vz * restitution;
            }
          }
        } else if (this.state.wireShape === WireShape.MAGNETIC_BOTTLE) {
          // Collide cleanly with the two solid torus mirror coils
          const rho = Math.hypot(p.x, p.z);
          const tubeColR = BOTTLE_COIL_TUBE_RADIUS + p.radius;
          for (const yCoil of [-BOTTLE_COIL_HALF_GAP, BOTTLE_COIL_HALF_GAP]) {
            const dr = rho - BOTTLE_COIL_RADIUS;
            const dy = p.y - yCoil;
            const dist = Math.hypot(dr, dy);
            if (dist < tubeColR && dist > 1e-6) {
              const nr = dr / dist;
              const ny = dy / dist;
              const ux = rho > 1e-6 ? p.x / rho : 1;
              const uz = rho > 1e-6 ? p.z / rho : 0;
              const nx = nr * ux;
              const nz = nr * uz;
              p.x += nx * (tubeColR - dist);
              p.y += ny * (tubeColR - dist);
              p.z += nz * (tubeColR - dist);
              const vn = p.vx * nx + p.vy * ny + p.vz * nz;
              if (vn < 0) {
                const factor = 1.65 * vn;
                p.vx -= factor * nx;
                p.vy -= factor * ny;
                p.vz -= factor * nz;
              }
            }
          }
        }
      }

      const fNow = this.computeBarMagnetParticleForce(p.x, p.y, p.z, p.vx, p.vy, p.vz, p.sign);
      p.fx = fNow.ax;
      p.fy = fNow.ay;
      p.fz = fNow.az;
      p.bx = fNow.bx;
      p.by = fNow.by;
      p.bz = fNow.bz;
      p.ex = fNow.ex;
      p.ey = fNow.ey;
      p.ez = fNow.ez;

      const lastPt = p.trail[p.trail.length - 1];
      if (!lastPt || Math.hypot(p.x - lastPt.x, p.y - lastPt.y, p.z - lastPt.z) >= 0.045) {
        p.trail.push({ x: p.x, y: p.y, z: p.z });
        if (p.trail.length > 260) {
          p.trail.shift();
        }
      }

      if (
        Math.abs(p.x) > SIM_BOX_HALF_EXTENT ||
        Math.abs(p.y) > SIM_BOX_HALF_EXTENT ||
        Math.abs(p.z) > SIM_BOX_HALF_EXTENT
      ) {
        this.droppedParticles.splice(pi, 1);
      }
    }
  }

  buildUniformElectricRays() {
    const eDir = this.state.magnetEFieldDir || { id: 'DOWN_Y', x: 0, y: -1, z: 0 };
    const density = Math.max(0.5, Math.min(2.5, this.state.vectorDensityScale));
    const vol = Math.max(1.0, Math.min(2.5, this.state.fieldVolumeScale || 1.0));
    const span = 2.4 * vol;
    const rays = [];

    if (eDir.id === 'DOWN_Y') {
      const coords = density >= 1.6
        ? [-1.75, -1.25, -0.75, -0.25, 0.25, 0.75, 1.25, 1.75]
        : density <= 0.7
          ? [-1.45, -0.5, 0.5, 1.45]
          : [-1.6, -0.96, -0.32, 0.32, 0.96, 1.6];
      for (const x of coords.map((v) => v * (0.6 + 0.4 * vol))) {
        for (const z of coords.map((v) => v * (0.6 + 0.4 * vol))) {
          if (Math.abs(x) < 0.56 && Math.abs(z) < 0.32) continue;
          rays.push({ ox: x, oy: 0, oz: z });
        }
      }
    } else if (eDir.id === 'RIGHT_X') {
      const ys = (density >= 1.6
        ? [-1.75, -1.25, -0.75, -0.25, 0.25, 0.75, 1.25, 1.75]
        : density <= 0.7
          ? [-1.35, -0.45, 0.45, 1.35]
          : [-1.55, -0.93, -0.31, 0.31, 0.93, 1.55]
      ).map((v) => v * (0.6 + 0.4 * vol));
      const zs = (density >= 1.6
        ? [-1.45, -0.87, -0.29, 0.29, 0.87, 1.45]
        : [-1.2, -0.42, 0.42, 1.2]
      ).map((v) => v * (0.6 + 0.4 * vol));
      for (const y of ys) {
        for (const z of zs) {
          rays.push({ ox: 0, oy: y, oz: z });
        }
      }
    } else {
      const xs = (density >= 1.6
        ? [-1.65, -1.1, -0.55, 0, 0.55, 1.1, 1.65]
        : [-1.45, -0.87, -0.29, 0.29, 0.87, 1.45]
      ).map((v) => v * (0.6 + 0.4 * vol));
      const ys = (density >= 1.6
        ? [-1.65, -1.1, -0.55, 0, 0.55, 1.1, 1.65]
        : density <= 0.7
          ? [-1.2, 0, 1.2]
          : [-1.45, -0.48, 0.48, 1.45]
      ).map((v) => v * (0.6 + 0.4 * vol));
      for (const x of xs) {
        for (const y of ys) {
          rays.push({ ox: x, oy: y, oz: 0 });
        }
      }
    }
    return { eDir, span, rays };
  }

  drawUniformElectricField(flowing) {
    const { eDir, span, rays } = this.buildUniformElectricRays();
    const totalLen = span * 2;
    electricFieldColor(0.55, this.tmpRgb);
    const tubeR = 0.011;

    // 1. Uniform green streamtube shafts
    this.bindLitMesh(this.cylinderMesh);
    for (const r of rays) {
      this.setOrientedTransform(r.ox, r.oy, r.oz, eDir.x, eDir.y, eDir.z, totalLen, tubeR);
      this.drawLitMesh(this.cylinderMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 1.0, 0.16);
    }

    // 2. Flowing arrows along each uniform E-field ray at constant linear speed
    const flowDist = flowing ? this.eFlowTime : 0;
    const pulses = 3;
    const arrowLen = 0.25;
    const thickness = 0.25;
    this.bindLitMesh(this.arrowMesh);
    for (let ri = 0; ri < rays.length; ri++) {
      const r = rays[ri];
      for (let pi = 0; pi < pulses; pi++) {
        const raw = ((pi / pulses + ri * 0.11) * totalLen + flowDist);
        const wrapped = ((raw % totalLen) + totalLen) % totalLen;
        const s = -span + wrapped;
        const px = r.ox + eDir.x * s;
        const py = r.oy + eDir.y * s;
        const pz = r.oz + eDir.z * s;
        this.setOrientedTransform(
          px - eDir.x * arrowLen * 0.5,
          py - eDir.y * arrowLen * 0.5,
          pz - eDir.z * arrowLen * 0.5,
          eDir.x,
          eDir.y,
          eDir.z,
          arrowLen,
          thickness
        );
        this.drawLitMesh(this.arrowMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 1.0, 0.22);
      }
    }
  }

  drawBarMagnetEquipotentials() {
    const gl = this.gl;
    const eDir = this.state.magnetEFieldDir || { id: 'DOWN_Y', x: 0, y: -1, z: 0 };
    const levels = [-1.6, -0.8, 0, 0.8, 1.6];
    const plateSize = 4.2;
    const plateThick = 0.018;

    gl.disable(gl.CULL_FACE);
    this.bindLitMesh(this.boxMesh);
    for (const d of levels) {
      // Upstream of E is high potential (+V red), downstream is low potential (-V blue)
      const signedNorm = -d / 1.6;
      equipotentialColor(signedNorm, this.tmpRgb);
      const sx = eDir.id === 'RIGHT_X' ? plateThick : plateSize;
      const sy = eDir.id === 'DOWN_Y' ? plateThick : plateSize;
      const sz = eDir.id === 'OUT_Z' ? plateThick : plateSize;
      setTranslateScale(this.modelMatrix, eDir.x * d, eDir.y * d, eDir.z * d, sx, sy, sz);
      this.drawLitMesh(this.boxMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 0.14, 0.22);
    }
  }

  drawUniformField(isMagnetic, dir, flowing, is2D = false, lateralOffset = 0) {
    const span = 2.6;
    const totalLen = span * 2;
    const rays = [];
    if (is2D) {
      const coords = [-1.5, -0.75, 0, 0.75, 1.5];
      for (const y of coords) {
        rays.push({ ox: 0, oy: y + lateralOffset, oz: 0 });
      }
    } else {
      const coords = [-1.35, -0.45, 0.45, 1.35];
      if (Math.abs(dir.x) > 0.5) {
        for (const y of coords) {
          for (const z of coords) {
            rays.push({ ox: 0, oy: y + lateralOffset, oz: z });
          }
        }
      } else {
        for (const x of coords) {
          for (const y of coords) {
            rays.push({ ox: x + lateralOffset, oy: y, oz: 0 });
          }
        }
      }
    }

    if (isMagnetic) {
      magneticFieldColor(0.62, this.tmpRgb);
    } else {
      electricFieldColor(0.58, this.tmpRgb);
    }
    const tubeR = 0.012;
    this.bindLitMesh(this.cylinderMesh);
    for (const r of rays) {
      this.setOrientedTransform(r.ox, r.oy, r.oz, dir.x, dir.y, dir.z, totalLen, tubeR);
      this.drawLitMesh(this.cylinderMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 1.0, 0.2);
    }

    const flowDist = flowing ? (isMagnetic ? this.bFlowTime : this.eFlowTime) : 0;
    const pulses = 3;
    const arrowLen = 0.24;
    const thickness = 0.24;
    this.bindLitMesh(this.arrowMesh);
    for (let ri = 0; ri < rays.length; ri++) {
      const r = rays[ri];
      for (let pi = 0; pi < pulses; pi++) {
        const raw = (pi / pulses + ri * 0.11) * totalLen + flowDist;
        const wrapped = ((raw % totalLen) + totalLen) % totalLen;
        const s = -span + wrapped;
        const px = r.ox + dir.x * s;
        const py = r.oy + dir.y * s;
        const pz = r.oz + dir.z * s;
        this.setOrientedTransform(
          px - dir.x * arrowLen * 0.5,
          py - dir.y * arrowLen * 0.5,
          pz - dir.z * arrowLen * 0.5,
          dir.x,
          dir.y,
          dir.z,
          arrowLen,
          thickness
        );
        this.drawLitMesh(this.arrowMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 1.0, 0.26);
      }
    }
  }

  drawUniformCrossSection2D(dir, isMagnetic, staggered = false) {
    if (isMagnetic) {
      magneticFieldColor(0.68, this.tmpRgb);
    } else {
      electricFieldColor(0.64, this.tmpRgb);
    }
    const coords = [-1.4, -0.7, 0, 0.7, 1.4];
    const shift = staggered ? 0.18 : 0;
    const symDir = Math.sign(dir.z);
    for (const x of coords) {
      for (const y of coords) {
        this.drawCrossSectionSymbolXY(x + shift, y + shift, 0.02, 0.085, symDir, this.tmpRgb, false);
      }
    }
  }

  drawUniformFieldEquipotentials3D(eDir) {
    const gl = this.gl;
    const levels = [-1.6, -0.8, 0, 0.8, 1.6];
    const plateSize = 3.8;
    const plateThick = 0.018;
    const isX = Math.abs(eDir.x) > 0.5;
    gl.disable(gl.CULL_FACE);
    this.bindLitMesh(this.boxMesh);
    for (const d of levels) {
      const signedNorm = -d / 1.6;
      equipotentialColor(signedNorm, this.tmpRgb);
      const sx = isX ? plateThick : plateSize;
      const sy = plateSize;
      const sz = isX ? plateSize : plateThick;
      setTranslateScale(this.modelMatrix, eDir.x * d, 0, eDir.z * d, sx, sy, sz);
      this.drawLitMesh(this.boxMesh, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 0.14, 0.22);
    }
  }

  drawUniformFieldEquipotentials2D(eDir) {
    if (Math.abs(eDir.x) < 0.5) return;
    const gl = this.gl;
    const levels = [-1.6, -0.8, 0, 0.8, 1.6];
    const spanY = 1.9;
    const dirSign = Math.sign(eDir.x);
    const verts = new Float32Array(6);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.trailVbo);
    gl.vertexAttribPointer(this.lineShader.aPosition, 3, gl.FLOAT, false, 12, 0);
    setIdentity(this.modelMatrix);
    multiply(this.mvpMatrix, this.vpMatrix, this.modelMatrix);
    gl.uniformMatrix4fv(this.lineShader.uMvpMatrix, false, this.mvpMatrix);
    gl.lineWidth(2.2);
    for (const d of levels) {
      const xPos = dirSign * d;
      equipotentialColor(-d / 1.6, this.tmpRgb);
      verts[0] = xPos;
      verts[1] = -spanY;
      verts[2] = 0.012;
      verts[3] = xPos;
      verts[4] = spanY;
      verts[5] = 0.012;
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
      gl.uniform4f(this.lineShader.uColor, this.tmpRgb[0], this.tmpRgb[1], this.tmpRgb[2], 0.9);
      gl.drawArrays(gl.LINES, 0, 2);
    }
  }

  getDroppedParticleVectorSpecs(p) {
    if (this.state.isPaused) {
      const fNow = this.computeBarMagnetParticleForce(p.x, p.y, p.z, p.vx, p.vy, p.vz, p.sign);
      p.fx = fNow.ax;
      p.fy = fNow.ay;
      p.fz = fNow.az;
      p.bx = fNow.bx;
      p.by = fNow.by;
      p.bz = fNow.bz;
    }

    const specs = [];
    const vMag = Math.hypot(p.vx, p.vy, p.vz);
    if (vMag > 0.05) {
      specs.push({
        key: 'V',
        dx: p.vx / vMag,
        dy: p.vy / vMag,
        dz: p.vz / vMag,
        len: Math.min(0.85, 0.28 + vMag * 0.22),
        thickness: 0.32,
        rgb: [0.99, 0.88, 0.28],
        css: '#fde047',
      });
    }

    const bMag = Math.hypot(p.bx, p.by, p.bz);
    if (bMag > 0.02) {
      specs.push({
        key: 'B',
        dx: p.bx / bMag,
        dy: p.by / bMag,
        dz: p.bz / bMag,
        len: Math.min(0.75, 0.28 + Math.min(4, bMag) * 0.11),
        thickness: 0.27,
        rgb: [0.22, 0.74, 0.97],
        css: '#38bdf8',
      });
    }

    const fMag = Math.hypot(p.fx, p.fy, p.fz);
    if (fMag > 0.04) {
      specs.push({
        key: 'F',
        dx: p.fx / fMag,
        dy: p.fy / fMag,
        dz: p.fz / fMag,
        len: Math.min(0.95, 0.26 + Math.min(8, fMag) * 0.1),
        thickness: 0.3,
        rgb: [0.98, 0.44, 0.52],
        css: '#fb7185',
      });
    }
    return specs;
  }

  drawDroppedParticleVectors() {
    if (this.droppedParticles.length === 0) return;
    this.bindLitMesh(this.arrowMesh);
    for (const p of this.droppedParticles) {
      const startDist = p.radius + 0.02;
      for (const vec of this.getDroppedParticleVectorSpecs(p)) {
        this.setOrientedTransform(
          p.x + vec.dx * startDist,
          p.y + vec.dy * startDist,
          p.z + vec.dz * startDist,
          vec.dx,
          vec.dy,
          vec.dz,
          vec.len,
          vec.thickness
        );
        this.drawLitMesh(this.arrowMesh, vec.rgb[0], vec.rgb[1], vec.rgb[2], 1.0, 0.48);
      }
    }
  }

  renderParticleVectorLabels(labelCanvas) {
    if (!labelCanvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = labelCanvas.clientWidth || this.canvas.clientWidth;
    const cssH = labelCanvas.clientHeight || this.canvas.clientHeight;
    if (cssW <= 0 || cssH <= 0) return;

    const width = Math.max(1, Math.floor(cssW * dpr));
    const height = Math.max(1, Math.floor(cssH * dpr));
    if (labelCanvas.width !== width || labelCanvas.height !== height) {
      labelCanvas.width = width;
      labelCanvas.height = height;
    }

    const ctx = labelCanvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const shape = this.state.wireShape;
    const isDropShape =
      shape === WireShape.BAR_MAGNET ||
      shape === WireShape.MAGNETIC_BOTTLE ||
      shape === WireShape.UNIFORM_FIELD;
    if (!isDropShape || this.droppedParticles.length === 0) return;

    const badges = [];
    for (const p of this.droppedParticles) {
      const group = [];
      for (const vec of this.getDroppedParticleVectorSpecs(p)) {
        const tipDist = p.radius + 0.02 + vec.len + 0.16;
        const wx = p.x + vec.dx * tipDist;
        const wy = p.y + vec.dy * tipDist;
        const wz = p.z + vec.dz * tipDist;
        const clip = transformVec4(this.vpMatrix, wx, wy, wz, 1.0);
        if (clip[3] <= 0.001) continue;
        const ndcX = clip[0] / clip[3];
        const ndcY = clip[1] / clip[3];
        const ndcZ = clip[2] / clip[3];
        if (ndcZ < -1 || ndcZ > 1) continue;
        const sx = (ndcX * 0.5 + 0.5) * cssW;
        const sy = (1 - (ndcY * 0.5 + 0.5)) * cssH;
        group.push({ key: vec.key, css: vec.css, sx, sy, ndcZ });
      }

      // Gently separate labels on the same particle if foreshortening brings them close
      const minSep = 21;
      for (let i = 0; i < group.length; i++) {
        for (let j = i + 1; j < group.length; j++) {
          const a = group[i];
          const b = group[j];
          const dx = b.sx - a.sx;
          const dy = b.sy - a.sy;
          const dist = Math.hypot(dx, dy);
          if (dist < minSep) {
            const push = (minSep - dist) * 0.5;
            const nx = dist > 0.01 ? dx / dist : Math.cos((j * 2.1));
            const ny = dist > 0.01 ? dy / dist : Math.sin((j * 2.1));
            a.sx -= nx * push;
            a.sy -= ny * push;
            b.sx += nx * push;
            b.sy += ny * push;
          }
        }
      }

      for (const item of group) badges.push(item);
    }

    // Sort back-to-front so nearer badges render on top
    badges.sort((a, b) => b.ndcZ - a.ndcZ);

    ctx.font = '800 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const badge of badges) {
      ctx.beginPath();
      ctx.arc(badge.sx, badge.sy, 9.5, 0, TWO_PI);
      ctx.fillStyle = 'rgba(11, 16, 27, 0.9)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = badge.css;
      ctx.stroke();

      ctx.fillStyle = badge.css;
      ctx.fillText(badge.key, badge.sx, badge.sy + 0.5);
    }
  }

  drawDroppedParticleTrails() {
    if (this.droppedParticles.length === 0) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.trailVbo);
    gl.vertexAttribPointer(this.lineShader.aPosition, 3, gl.FLOAT, false, 12, 0);
    setIdentity(this.modelMatrix);
    multiply(this.mvpMatrix, this.vpMatrix, this.modelMatrix);
    gl.uniformMatrix4fv(this.lineShader.uMvpMatrix, false, this.mvpMatrix);
    gl.lineWidth(2.0);

    for (const p of this.droppedParticles) {
      if (p.trail.length < 2) continue;
      const verts = new Float32Array(p.trail.length * 3);
      for (let i = 0; i < p.trail.length; i++) {
        verts[i * 3] = p.trail[i].x;
        verts[i * 3 + 1] = p.trail[i].y;
        verts[i * 3 + 2] = p.trail[i].z;
      }
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
      if (p.sign > 0) {
        gl.uniform4f(this.lineShader.uColor, 0.98, 0.45, 0.48, 0.78);
      } else {
        gl.uniform4f(this.lineShader.uColor, 0.45, 0.72, 1.0, 0.78);
      }
      gl.drawArrays(gl.LINE_STRIP, 0, p.trail.length);
    }
  }

  drawHoverDropGhost() {
    const pt = this.hoverDropPoint;
    if (!pt) return;
    const gl = this.gl;
    const isPos = this.state.testChargePolarity.sign > 0;
    const r = isPos ? 0.96 : 0.26;
    const g = isPos ? 0.22 : 0.44;
    const b = isPos ? 0.24 : 0.98;

    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.FRONT);
    this.bindLitMesh(this.sphereMesh);
    setTranslateScale(this.modelMatrix, pt.x, pt.y, pt.z, 0.145, 0.145, 0.145);
    this.drawLitMesh(this.sphereMesh, r, g, b, 0.28, 0.42);
    gl.cullFace(gl.BACK);
    gl.disable(gl.CULL_FACE);

    const vDir = this.state.dropVelocityDir;
    if (vDir.id !== 'REST' && this.state.dropSpeed > 0.05) {
      this.bindLitMesh(this.arrowMesh);
      this.setOrientedTransform(
        pt.x + vDir.x * 0.16,
        pt.y + vDir.y * 0.16,
        pt.z + vDir.z * 0.16,
        vDir.x,
        vDir.y,
        vDir.z,
        0.42,
        0.24
      );
      this.drawLitMesh(this.arrowMesh, 0.99, 0.88, 0.28, 0.52, 0.35);
    }
  }

  setOrientedTransform(px, py, pz, dx, dy, dz, length, thickness) {
    const dLen = Math.hypot(dx, dy, dz) || 1;
    const yx = dx / dLen;
    const yy = dy / dLen;
    const yz = dz / dLen;

    let rx, ry, rz;
    if (Math.abs(yy) < 0.99) {
      const l = Math.hypot(yz, yx) || 1;
      rx = yz / l; ry = 0; rz = -yx / l;
    } else {
      const l = Math.hypot(yz, yy) || 1;
      rx = 0; ry = -yz / l; rz = yy / l;
    }

    const fx = ry * yz - rz * yy;
    const fy = rz * yx - rx * yz;
    const fz = rx * yy - ry * yx;

    const m = this.modelMatrix;
    m[0] = rx * thickness; m[4] = yx * length; m[8] = fx * thickness;  m[12] = px;
    m[1] = ry * thickness; m[5] = yy * length; m[9] = fy * thickness;  m[13] = py;
    m[2] = rz * thickness; m[6] = yz * length; m[10] = fz * thickness; m[14] = pz;
    m[3] = 0;              m[7] = 0;           m[11] = 0;              m[15] = 1;
  }
}
