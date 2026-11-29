import React, { useEffect, useRef } from 'react';
import { sound } from '../game/sound';
import {
  GamePhase,
  HudSnapshot,
  RunResult,
  StageSpec,
  UpgradeKey,
  VehicleSpec,
} from '../game/types';

export interface ClimbControlsRef {
  gas: boolean;
  brake: boolean;
  nitro: boolean;
}

interface ClimbCanvasProps {
  phase: GamePhase;
  runKey: number;
  vehicle: VehicleSpec;
  stage: StageSpec;
  upgrades: Record<UpgradeKey, number>;
  bestDistanceM: number;
  controlsRef: React.MutableRefObject<ClimbControlsRef>;
  onHudUpdate: (hud: HudSnapshot) => void;
  onGameOver: (result: RunResult) => void;
}

interface WorldCoin {
  x: number;
  y: number;
  value: number;
  collected: boolean;
}

interface WorldFuel {
  x: number;
  y: number;
  collected: boolean;
}

interface WorldCrate {
  x: number;
  y: number;
  smashed: boolean;
}

interface WorldBoostPad {
  x: number;
  y: number;
  angle: number;
  cooldown: number;
}

interface WorldMagnet {
  x: number;
  y: number;
  collected: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  isBox?: boolean;
}

const PX_PER_METER = 18;

function terrainHeightAt(x: number, stage: StageSpec): number {
  if (x <= 120) return 380;
  const dx = x - 120;
  const ease = Math.min(1, dx / 420);
  const progress = 1 + Math.min(1.15, dx / 18000);
  const amp = stage.hillAmp * ease * progress;

  return (
    380 -
    (Math.sin(dx * 0.0046) * 46 * amp +
      Math.sin(dx * 0.0118 + 0.8) * 26 * amp +
      Math.sin(dx * 0.0245 + 1.9) * 11 * amp +
      Math.cos(dx * 0.0019) * 34 * amp)
  );
}

function terrainSlopeAt(x: number, stage: StageSpec): number {
  const h1 = terrainHeightAt(x - 4, stage);
  const h2 = terrainHeightAt(x + 4, stage);
  return (h2 - h1) / 8;
}

export const ClimbCanvas: React.FC<ClimbCanvasProps> = ({
  phase,
  runKey,
  vehicle,
  stage,
  upgrades,
  bestDistanceM,
  controlsRef,
  onHudUpdate,
  onGameOver,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const propsRef = useRef({
    phase,
    vehicle,
    stage,
    upgrades,
    bestDistanceM,
    onHudUpdate,
    onGameOver,
  });
  propsRef.current = {
    phase,
    vehicle,
    stage,
    upgrades,
    bestDistanceM,
    onHudUpdate,
    onGameOver,
  };

  const runSignalRef = useRef(0);
  useEffect(() => {
    runSignalRef.current = runKey;
  }, [runKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const keys = { gas: false, brake: false, nitro: false };

    let viewW = 1280;
    let viewH = 720;
    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      viewW = Math.max(1, parent.clientWidth);
      viewH = Math.max(1, parent.clientHeight);
      canvas.width = Math.floor(viewW * dpr);
      canvas.height = Math.floor(viewH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    let carX = 90;
    let carY = 330;
    let carVx = 0;
    let carVy = 0;
    let carAngle = 0;
    let carAngVel = 0;
    let wheelRot = 0;
    let suspFront = 0;
    let suspRear = 0;

    let fuel = 100;
    let nitro = 100;
    let magnetTimer = 0;
    let coinsRun = 0;
    let flipsTotal = 0;
    let jumpFlips = 0;
    let cratesSmashed = 0;
    let nextMilestoneM = 500;
    let airTime = 0;
    let wheelieTime = 0;
    let airRotAccum = 0;
    let outOfFuelWait = 0;
    let shake = 0;
    let camX = 0;
    let camY = 0;
    let popupSeq = 1;
    let activePopup: HudSnapshot['trickPopup'] = null;
    let popupTimer = 0;
    let generatedUpToX = 0;
    let nextFuelX = 2200;
    let gameOverFired = false;
    let lastHandledRunKey = runKey;
    let hudAccum = 0;
    let demoTime = 0;

    const coins: WorldCoin[] = [];
    const fuels: WorldFuel[] = [];
    const crates: WorldCrate[] = [];
    const boostPads: WorldBoostPad[] = [];
    const magnets: WorldMagnet[] = [];
    const particles: Particle[] = [];

    const triggerPopup = (label: string, reward: string) => {
      activePopup = { id: ++popupSeq, label, reward };
      popupTimer = 1.5;
    };

    const spawnParticles = (
      x: number,
      y: number,
      vxBase: number,
      vyBase: number,
      count: number,
      color: string,
      sizeBase = 4,
      isBox = false,
    ) => {
      for (let i = 0; i < count; i++) {
        if (particles.length > 260) particles.shift();
        particles.push({
          x,
          y,
          vx: vxBase + (Math.random() - 0.5) * 140,
          vy: vyBase - Math.random() * 110,
          size: sizeBase + Math.random() * 3.5,
          life: 0.45 + Math.random() * 0.35,
          maxLife: 0.8,
          color,
          isBox,
        });
      }
    };

    const populateChunkAhead = (targetX: number, curStage: StageSpec) => {
      while (generatedUpToX < targetX) {
        const startX = generatedUpToX + 340;
        const endX = startX + 820;

        const coinCount = 5 + Math.floor(Math.random() * 4);
        const arcStep = 46;
        for (let i = 0; i < coinCount; i++) {
          const cx = startX + i * arcStep;
          const gy = terrainHeightAt(cx, curStage);
          const arcLift = Math.sin((i / Math.max(1, coinCount - 1)) * Math.PI) * 58 + 26;
          coins.push({
            x: cx,
            y: gy - arcLift,
            value: i === Math.floor(coinCount / 2) ? 25 : 10,
            collected: false,
          });
        }

        // Wooden Supply Crates
        if (Math.random() < 0.72) {
          const crateX = startX + 340 + Math.random() * 240;
          const cy = terrainHeightAt(crateX, curStage);
          crates.push({ x: crateX, y: cy - 16, smashed: false });
        }

        // Turbo Boost Pads on uphill/launch crests
        if (Math.random() < 0.48) {
          const padX = startX + 140 + Math.random() * 420;
          const padY = terrainHeightAt(padX, curStage);
          const padSlope = terrainSlopeAt(padX, curStage);
          boostPads.push({
            x: padX,
            y: padY,
            angle: Math.atan(padSlope),
            cooldown: 0,
          });
        }

        // Coin Magnet Orbs
        if (Math.random() < 0.28) {
          const magX = startX + 520 + Math.random() * 180;
          const magY = terrainHeightAt(magX, curStage) - 34;
          magnets.push({ x: magX, y: magY, collected: false });
        }

        // Fuel Cans
        if (endX >= nextFuelX) {
          const fx = nextFuelX;
          const fy = terrainHeightAt(fx, curStage) - 24;
          fuels.push({ x: fx, y: fy, collected: false });
          const spacing = 2400 + Math.min(1300, fx * 0.045);
          nextFuelX += spacing;
        }

        generatedUpToX = endX;
      }
    };

    const resetRun = () => {
      const cur = propsRef.current;
      carX = 90;
      carY = terrainHeightAt(90, cur.stage) - cur.vehicle.wheelRadius - 20;
      carVx = 0;
      carVy = 0;
      carAngle = 0;
      carAngVel = 0;
      wheelRot = 0;
      suspFront = 0;
      suspRear = 0;

      fuel = 100;
      nitro = 100;
      magnetTimer = 0;
      coinsRun = 0;
      flipsTotal = 0;
      jumpFlips = 0;
      cratesSmashed = 0;
      nextMilestoneM = 500;
      airTime = 0;
      wheelieTime = 0;
      airRotAccum = 0;
      outOfFuelWait = 0;
      shake = 0;
      activePopup = null;
      popupTimer = 0;
      gameOverFired = false;

      coins.length = 0;
      fuels.length = 0;
      crates.length = 0;
      boostPads.length = 0;
      magnets.length = 0;
      particles.length = 0;
      generatedUpToX = 280;
      nextFuelX = 2150;
      populateChunkAhead(3200, cur.stage);

      camX = carX - viewW * 0.34;
      camY = carY - viewH * 0.56;
    };

    resetRun();

    const finishRun = (reason: 'crash' | 'out_of_fuel') => {
      if (gameOverFired) return;
      gameOverFired = true;
      sound.stopEngine();
      if (reason === 'crash') {
        sound.playCrash();
        shake = 1.0;
        spawnParticles(carX, carY - 15, carVx * 0.3, -120, 26, '#f97316', 5, true);
      }

      const cur = propsRef.current;
      const distM = Math.max(0, Math.floor((carX - 90) / PX_PER_METER));
      const distBonus = Math.floor(distM * 0.85);
      cur.onGameOver({
        reason,
        stageId: cur.stage.id,
        vehicleId: cur.vehicle.id,
        distanceM: distM,
        coinsEarned: coinsRun + distBonus,
        flips: flipsTotal,
        cratesSmashed,
        isNewBest: distM > cur.bestDistanceM,
      });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.gas = true;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.brake = true;
      if (
        e.code === 'Space' ||
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight' ||
        e.code === 'ArrowUp' ||
        e.code === 'KeyW'
      ) {
        if (propsRef.current.phase === 'playing') e.preventDefault();
        keys.nitro = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.gas = false;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.brake = false;
      if (
        e.code === 'Space' ||
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight' ||
        e.code === 'ArrowUp' ||
        e.code === 'KeyW'
      ) {
        keys.nitro = false;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const drawVehicle = (
      vx: number,
      vy: number,
      angle: number,
      spec: VehicleSpec,
      wRot: number,
      sRear: number,
      sFront: number,
      boosting: boolean,
      stageId: string,
      hasMagnet: boolean,
    ) => {
      ctx.save();
      ctx.translate(vx, vy);

      // Magnet Aura Circle
      if (hasMagnet) {
        const pulse = 54 + Math.sin(demoTime * 8) * 6;
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, -12, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.rotate(angle);

      const halfBase = spec.wheelBase * 0.5;
      const bodyLift = -spec.chassisHeight * 0.55;

      // Headlight Beam on Darker Biomes (Arctic / Moon)
      if (stageId === 'arctic' || stageId === 'moon') {
        const beamGrad = ctx.createLinearGradient(halfBase, bodyLift, halfBase + 190, bodyLift + 16);
        beamGrad.addColorStop(0, 'rgba(254, 240, 138, 0.34)');
        beamGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(halfBase + 4, bodyLift - 2);
        ctx.lineTo(halfBase + 195, bodyLift - 34);
        ctx.lineTo(halfBase + 195, bodyLift + 42);
        ctx.closePath();
        ctx.fill();
      }

      // Suspension Struts
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-halfBase * 0.72, bodyLift + 4);
      ctx.lineTo(-halfBase, sRear);
      ctx.moveTo(halfBase * 0.72, bodyLift + 4);
      ctx.lineTo(halfBase, sFront);
      ctx.stroke();

      // Nitro Flame
      if (boosting) {
        const flLen = 30 + Math.random() * 20;
        const grad = ctx.createLinearGradient(-halfBase - 8, bodyLift, -halfBase - 8 - flLen, bodyLift);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.35, '#38bdf8');
        grad.addColorStop(1, 'rgba(56,189,248,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-halfBase - 6, bodyLift - 8);
        ctx.lineTo(-halfBase - 6 - flLen, bodyLift);
        ctx.lineTo(-halfBase - 6, bodyLift + 8);
        ctx.closePath();
        ctx.fill();
      }

      // Driver Torso + Helmet + Scarf (Hidden inside armored Cyber-Tank)
      if (spec.style !== 'tank') {
        ctx.save();
        ctx.translate(-4, bodyLift - 16);
        ctx.strokeStyle = spec.accentColor;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-6, -4);
        ctx.quadraticCurveTo(
          -18,
          -6 + Math.sin(demoTime * 16) * 4,
          -28,
          -2 + Math.cos(demoTime * 14) * 5,
        );
        ctx.stroke();

        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-7, -2, 14, 15);
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(1, -9, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0ea5e9';
        ctx.beginPath();
        ctx.arc(4, -9, 5.5, -0.5, 0.8);
        ctx.lineTo(4, -9);
        ctx.fill();
        ctx.restore();
      }

      // Vehicle Body Style
      ctx.fillStyle = spec.bodyColor;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.5;

      if (spec.style === 'tank') {
        // Armored Hover-Tank Hull + Turret Cannon
        ctx.beginPath();
        ctx.moveTo(-halfBase - 8, bodyLift + 10);
        ctx.lineTo(-halfBase + 4, bodyLift - 10);
        ctx.lineTo(halfBase - 6, bodyLift - 10);
        ctx.lineTo(halfBase + 12, bodyLift + 6);
        ctx.lineTo(halfBase - 4, bodyLift + 14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Turret dome
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.roundRect(-22, bodyLift - 25, 42, 16, 6);
        ctx.fill();
        // Plasma barrel
        ctx.fillStyle = spec.accentColor;
        ctx.fillRect(14, bodyLift - 20, 34, 6);
        // Side armor neon strip
        ctx.fillRect(-halfBase + 6, bodyLift, spec.wheelBase - 12, 4);
      } else if (spec.style === 'moto') {
        ctx.beginPath();
        ctx.moveTo(-halfBase + 4, bodyLift + 8);
        ctx.lineTo(-10, bodyLift - 10);
        ctx.lineTo(18, bodyLift - 12);
        ctx.lineTo(halfBase - 2, bodyLift + 2);
        ctx.lineTo(10, bodyLift + 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = spec.accentColor;
        ctx.fillRect(-14, bodyLift - 8, 22, 6);
      } else if (spec.style === 'monster') {
        ctx.beginPath();
        ctx.roundRect(-halfBase - 6, bodyLift - 14, spec.wheelBase + 12, 24, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = spec.accentColor;
        ctx.beginPath();
        ctx.roundRect(-18, bodyLift - 28, 36, 16, 4);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(-halfBase, bodyLift - 4, spec.wheelBase, 5);
      } else if (spec.style === 'rover') {
        ctx.beginPath();
        ctx.moveTo(-halfBase - 6, bodyLift + 8);
        ctx.lineTo(-halfBase + 6, bodyLift - 12);
        ctx.lineTo(20, bodyLift - 14);
        ctx.lineTo(halfBase + 10, bodyLift + 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = spec.accentColor;
        ctx.fillRect(-20, bodyLift - 6, 44, 6);
      } else {
        ctx.beginPath();
        ctx.moveTo(-halfBase - 4, bodyLift + 8);
        ctx.lineTo(-halfBase + 8, bodyLift - 6);
        ctx.lineTo(halfBase + 8, bodyLift + 2);
        ctx.lineTo(halfBase, bodyLift + 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = spec.accentColor;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-24, bodyLift);
        ctx.lineTo(-10, bodyLift - 24);
        ctx.lineTo(14, bodyLift - 24);
        ctx.lineTo(24, bodyLift + 2);
        ctx.stroke();
      }

      // Draw Wheels (Tank gets extra middle bogie!)
      const wheelList: Array<[number, number]> =
        spec.style === 'tank'
          ? [
              [-halfBase, sRear],
              [0, (sRear + sFront) * 0.5],
              [halfBase, sFront],
            ]
          : [
              [-halfBase, sRear],
              [halfBase, sFront],
            ];

      for (const [wx, wy] of wheelList) {
        ctx.save();
        ctx.translate(wx, wy);
        ctx.rotate(wRot);

        ctx.fillStyle = '#18181b';
        ctx.beginPath();
        ctx.arc(0, 0, spec.wheelRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#09090b';
        const lugs = 10;
        for (let i = 0; i < lugs; i++) {
          const a = (i / lugs) * Math.PI * 2;
          ctx.save();
          ctx.rotate(a);
          ctx.fillRect(spec.wheelRadius - 3, -3, 4.5, 6);
          ctx.restore();
        }

        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath();
        ctx.arc(0, 0, spec.wheelRadius * 0.56, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = spec.accentColor;
        ctx.lineWidth = 2.5;
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * -spec.wheelRadius * 0.52, Math.sin(a) * -spec.wheelRadius * 0.52);
          ctx.lineTo(Math.cos(a) * spec.wheelRadius * 0.52, Math.sin(a) * spec.wheelRadius * 0.52);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.restore();
    };

    const drawScene = (curStage: StageSpec, curVehicle: VehicleSpec, boosting: boolean) => {
      // Sky Gradient
      const skyGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      skyGrad.addColorStop(0, curStage.skyTop);
      skyGrad.addColorStop(1, curStage.skyBottom);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, viewW, viewH);

      // Stars on Night Biomes / Soft Clouds on Daytime Biomes
      if (curStage.id === 'moon' || curStage.id === 'arctic') {
        for (let i = 0; i < 36; i++) {
          const sx = ((i * 197 - camX * 0.04) % (viewW + 40) + viewW + 40) % (viewW + 40) - 20;
          const sy = (i * 89) % (viewH * 0.52);
          const alpha = 0.4 + 0.5 * Math.sin(demoTime * 2.5 + i);
          ctx.fillStyle = `rgba(248, 250, 252, ${alpha.toFixed(2)})`;
          ctx.fillRect(sx, sy, 2.5, 2.5);
        }
      } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
        for (let i = 0; i < 6; i++) {
          const cx = ((i * 280 - camX * 0.07) % (viewW + 240) + viewW + 240) % (viewW + 240) - 120;
          const cy = 55 + (i % 3) * 44;
          ctx.beginPath();
          ctx.ellipse(cx, cy, 52, 18, 0, 0, Math.PI * 2);
          ctx.ellipse(cx - 24, cy + 5, 32, 13, 0, 0, Math.PI * 2);
          ctx.ellipse(cx + 26, cy + 6, 30, 13, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Sun / Moon Disc + Glow
      const sunX = viewW * 0.78;
      const sunY = viewH * 0.22;
      const sunGlow = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, 150);
      sunGlow.addColorStop(0, curStage.sunColor);
      sunGlow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sunGlow;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 150, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = curStage.sunColor;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 34, 0, Math.PI * 2);
      ctx.fill();

      // Parallax Far Hills
      ctx.fillStyle = curStage.farHillColor;
      ctx.beginPath();
      ctx.moveTo(0, viewH);
      for (let sx = 0; sx <= viewW + 40; sx += 36) {
        const wx = sx + camX * 0.16;
        const hy = viewH * 0.58 - Math.sin(wx * 0.004) * 52 - Math.cos(wx * 0.009) * 24;
        ctx.lineTo(sx, hy);
      }
      ctx.lineTo(viewW, viewH);
      ctx.closePath();
      ctx.fill();

      // Parallax Mid Hills
      ctx.fillStyle = curStage.midHillColor;
      ctx.beginPath();
      ctx.moveTo(0, viewH);
      for (let sx = 0; sx <= viewW + 40; sx += 28) {
        const wx = sx + camX * 0.36;
        const hy = viewH * 0.7 - Math.sin(wx * 0.0065 + 1.4) * 44 - Math.cos(wx * 0.014) * 18;
        ctx.lineTo(sx, hy);
      }
      ctx.lineTo(viewW, viewH);
      ctx.closePath();
      ctx.fill();

      // World Space Transform
      ctx.save();
      const shakeX = shake > 0 ? (Math.random() - 0.5) * shake * 12 : 0;
      const shakeY = shake > 0 ? (Math.random() - 0.5) * shake * 10 : 0;
      ctx.translate(-camX + shakeX, -camY + shakeY);

      const leftBound = camX - 80;
      const rightBound = camX + viewW + 80;

      // Terrain Body Fill
      ctx.fillStyle = curStage.groundFill;
      ctx.beginPath();
      ctx.moveTo(leftBound, camY + viewH + 220);
      for (let x = leftBound; x <= rightBound; x += 12) {
        ctx.lineTo(x, terrainHeightAt(x, curStage));
      }
      ctx.lineTo(rightBound, camY + viewH + 220);
      ctx.closePath();
      ctx.fill();

      // Top Terrain Ribbon
      ctx.strokeStyle = curStage.groundTop;
      ctx.lineWidth = 12;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let x = leftBound; x <= rightBound; x += 12) {
        const y = terrainHeightAt(x, curStage);
        if (x === leftBound) ctx.moveTo(x, y + 4);
        else ctx.lineTo(x, y + 4);
      }
      ctx.stroke();

      // Distance Marker Posts every 100m
      const firstMarkerM = Math.max(100, Math.floor((leftBound - 90) / PX_PER_METER / 100) * 100);
      const lastMarkerM = Math.ceil((rightBound - 90) / PX_PER_METER / 100) * 100;
      for (let m = firstMarkerM; m <= lastMarkerM; m += 100) {
        const mx = 90 + m * PX_PER_METER;
        const my = terrainHeightAt(mx, curStage);
        ctx.fillStyle = '#475569';
        ctx.fillRect(mx - 2, my - 34, 4, 34);
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.roundRect(mx - 24, my - 52, 48, 20, 4);
        ctx.fill();
        ctx.fillStyle = m % 500 === 0 ? '#22d3ee' : '#fbbf24';
        ctx.font = 'bold 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${m}m`, mx, my - 38);
      }

      // Draw Turbo Boost Pads
      for (const bp of boostPads) {
        if (bp.x < leftBound || bp.x > rightBound) continue;
        ctx.save();
        ctx.translate(bp.x, bp.y - 4);
        ctx.rotate(bp.angle);
        ctx.fillStyle = '#0ea5e9';
        ctx.strokeStyle = '#67e8f9';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-24, -5, 48, 10, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 11px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('>>>', 0, 3);
        ctx.restore();
      }

      // Draw Wooden Supply Crates
      for (const cr of crates) {
        if (cr.smashed || cr.x < leftBound || cr.x > rightBound) continue;
        ctx.save();
        ctx.translate(cr.x, cr.y);
        ctx.fillStyle = '#b45309';
        ctx.strokeStyle = '#451a03';
        ctx.lineWidth = 2;
        ctx.fillRect(-16, -16, 32, 32);
        ctx.strokeRect(-16, -16, 32, 32);
        ctx.beginPath();
        ctx.moveTo(-14, -14);
        ctx.lineTo(14, 14);
        ctx.moveTo(14, -14);
        ctx.lineTo(-14, 14);
        ctx.stroke();
        ctx.restore();
      }

      // Draw Magnet Power-Ups
      for (const mg of magnets) {
        if (mg.collected || mg.x < leftBound || mg.x > rightBound) continue;
        const bob = Math.sin(demoTime * 5) * 5;
        ctx.save();
        ctx.translate(mg.x, mg.y + bob);
        ctx.fillStyle = 'rgba(34, 211, 238, 0.25)';
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#06b6d4';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 11px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('M', 0, 1);
        ctx.restore();
      }

      // Draw Coins
      for (const c of coins) {
        if (c.collected || c.x < leftBound || c.x > rightBound) continue;
        const bob = Math.sin(demoTime * 5 + c.x * 0.05) * 3;
        ctx.save();
        ctx.translate(c.x, c.y + bob);
        ctx.fillStyle = c.value >= 25 ? '#f59e0b' : '#fbbf24';
        ctx.beginPath();
        ctx.arc(0, 0, c.value >= 25 ? 14 : 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = '#78350f';
        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(c.value), 0, 1);
        ctx.restore();
      }

      // Draw Fuel Jerry Cans
      for (const f of fuels) {
        if (f.collected || f.x < leftBound || f.x > rightBound) continue;
        const bob = Math.sin(demoTime * 4) * 4;
        ctx.save();
        ctx.translate(f.x, f.y + bob);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ef4444';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(-14, -18, 28, 34, 5);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 9px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('FUEL', 0, 5);
        ctx.restore();
      }

      // Draw Particles
      for (const pt of particles) {
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        if (pt.isBox) {
          ctx.fillRect(pt.x - pt.size * 0.5, pt.y - pt.size * 0.5, pt.size, pt.size);
        } else {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      drawVehicle(
        carX,
        carY,
        carAngle,
        curVehicle,
        wheelRot,
        suspRear,
        suspFront,
        boosting,
        curStage.id,
        magnetTimer > 0,
      );

      ctx.restore();

      // Subtle Speed Lines at High Velocity or Boost
      if (boosting || carVx > 490) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 6; i++) {
          const ly = ((i * 119 + demoTime * 80) % viewH);
          const lx = viewW - ((demoTime * 1100 + i * 240) % (viewW + 180));
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.lineTo(lx + 75, ly);
          ctx.stroke();
        }
      }
    };

    let disposed = false;
    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      demoTime += dt;

      const cur = propsRef.current;

      if (runSignalRef.current !== lastHandledRunKey) {
        lastHandledRunKey = runSignalRef.current;
        resetRun();
      }

      let isBoosting = false;

      if (cur.phase === 'garage') {
        sound.stopEngine();
        carX += 120 * dt;
        const slope = terrainSlopeAt(carX, cur.stage);
        carAngle = Math.atan(slope);
        carY = terrainHeightAt(carX, cur.stage) - cur.vehicle.wheelRadius - 2;
        wheelRot += 5.5 * dt;
        populateChunkAhead(carX + viewW + 600, cur.stage);

        camX = carX - viewW * 0.36;
        camY = carY - viewH * 0.54;
      } else if (cur.phase === 'playing') {
        const ctrl = controlsRef.current;
        const wantGas = keys.gas || ctrl.gas;
        const wantBrake = keys.brake || ctrl.brake;
        const wantNitro = (keys.nitro || ctrl.nitro) && nitro > 2 && fuel > 0;
        isBoosting = wantNitro;

        const up = cur.upgrades;
        const torque = cur.vehicle.baseTorque * (1 + up.engine * 0.14);
        const maxSpd = cur.vehicle.baseMaxSpeed * (1 + up.engine * 0.08);
        const grip = cur.vehicle.baseGrip * cur.stage.gripMult * (1 + up.tires * 0.12);
        const suspMul = cur.vehicle.springStiff * (1 + up.suspension * 0.12);
        const fuelCap = cur.vehicle.fuelCapacity * (1 + up.nitro * 0.14);
        const nitroPower = 1 + up.nitro * 0.15;

        populateChunkAhead(carX + viewW + 900, cur.stage);

        if (magnetTimer > 0) magnetTimer = Math.max(0, magnetTimer - dt);

        const subSteps = 3;
        const subDt = dt / subSteps;
        let groundedWheelsThisFrame = 0;
        let rearOnlyGrounded = false;

        for (let s = 0; s < subSteps; s++) {
          carVy += cur.stage.gravity * subDt;

          const cosA = Math.cos(carAngle);
          const sinA = Math.sin(carAngle);
          const halfBase = cur.vehicle.wheelBase * 0.5;

          const rx = carX - cosA * halfBase;
          const ry = carY - sinA * halfBase;
          const fx = carX + cosA * halfBase;
          const fy = carY + sinA * halfBase;

          const grR = terrainHeightAt(rx, cur.stage) - cur.vehicle.wheelRadius;
          const grF = terrainHeightAt(fx, cur.stage) - cur.vehicle.wheelRadius;

          const penR = ry - grR;
          const penF = fy - grF;

          const touchR = penR > -2;
          const touchF = penF > -2;

          if (touchR) groundedWheelsThisFrame++;
          if (touchF) groundedWheelsThisFrame++;
          if (touchR && !touchF) rearOnlyGrounded = true;

          suspRear = touchR ? -Math.min(10, Math.max(0, penR * 0.45)) : 5;
          suspFront = touchF ? -Math.min(10, Math.max(0, penF * 0.45)) : 5;

          if (penR > 0 || penF > 0) {
            const maxPen = Math.max(penR, penF);
            carY -= maxPen * 0.78;
            if (carVy > 0) {
              if (carVy > 260) shake = Math.max(shake, Math.min(0.6, carVy / 700));
              carVy *= Math.max(0, 0.22 - up.suspension * 0.03);
            }

            const desiredAngle = Math.atan2(grF - grR, cur.vehicle.wheelBase * cosA || 1);
            let diff = desiredAngle - carAngle;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;

            if (touchR && touchF) {
              carAngVel += diff * 55 * suspMul * subDt;
              carAngVel *= Math.pow(0.08, subDt);
            } else {
              carAngVel += diff * 24 * suspMul * subDt;
              carAngVel *= Math.pow(0.25, subDt);
            }

            const slope = terrainSlopeAt(carX, cur.stage);
            const tLen = Math.hypot(1, slope);
            const tx = 1 / tLen;
            const ty = slope / tLen;

            if (wantBrake) {
              // Full brake lock: stop the vehicle completely without reversing
              carVx *= Math.pow(0.0002, subDt);
              if (Math.abs(carVx) < 50) {
                carVx = 0;
              }
              carVy = Math.min(carVy, 0);
            } else if (fuel > 0 && (wantGas || wantNitro)) {
              if (wantGas) {
                const accel = 580 * torque * grip;
                carVx += tx * accel * subDt;
                carVy += ty * accel * subDt;
                if (!touchF && touchR) carAngVel -= 1.4 * subDt;
              }
              if (wantNitro) {
                const boostAccel = 960 * nitroPower;
                carVx += cosA * boostAccel * subDt;
                carVy += sinA * boostAccel * subDt;
              }
              carVx *= 1 - 0.55 * subDt;
            } else {
              // No gas/nitro pressed: park smoothly and never move on its own
              carVx *= Math.pow(0.025, subDt);
              if (Math.abs(carVx) < 35) {
                carVx = 0;
              }
              if (touchR && touchF && carVy > 0) {
                carVy = 0;
              }
            }
          } else {
            if (wantGas) carAngVel -= cur.vehicle.airSpinRate * 4.4 * subDt;
            if (wantBrake) carAngVel += cur.vehicle.airSpinRate * 4.4 * subDt;
            if (wantNitro) {
              carVx += cosA * 560 * nitroPower * subDt;
              carVy += sinA * 560 * nitroPower * subDt;
            }
            carAngVel *= 1 - 1.2 * subDt;
          }

          const speedCap = wantNitro ? maxSpd * 1.42 : maxSpd * 1.15;
          carVx = Math.max(0, Math.min(speedCap, carVx));
          carX = Math.max(40, carX + carVx * subDt);
          carY += carVy * subDt;
          carAngle += carAngVel * subDt;

          const headX = carX - sinA * (cur.vehicle.chassisHeight + 16);
          const headY = carY - cosA * (cur.vehicle.chassisHeight + 16);
          const headGround = terrainHeightAt(headX, cur.stage);
          if (Math.cos(carAngle) < -0.25 && headY >= headGround - 4) {
            finishRun('crash');
            break;
          }
        }

        wheelRot += (carVx / Math.max(12, cur.vehicle.wheelRadius)) * dt;

        const isDriving = wantGas || wantNitro || Math.abs(carVx) > 25;
        const fuelDrain = (wantGas ? 4.4 : isDriving ? 1.8 : 0.35) * (100 / fuelCap);
        fuel = Math.max(0, fuel - fuelDrain * dt);

        if (wantNitro) {
          nitro = Math.max(0, nitro - 28 * dt);
          spawnParticles(
            carX - Math.cos(carAngle) * 38,
            carY - Math.sin(carAngle) * 38 - 10,
            -carVx * 0.25,
            20,
            2,
            '#38bdf8',
            4.5,
          );
        } else {
          nitro = Math.min(100, nitro + 4.8 * dt);
        }

        if (groundedWheelsThisFrame > 0 && wantGas && Math.abs(carVx) > 80 && Math.random() < 0.65) {
          spawnParticles(
            carX - Math.cos(carAngle) * cur.vehicle.wheelBase * 0.48,
            carY + 12,
            -carVx * 0.22,
            -35,
            1,
            cur.stage.groundTop,
            4,
          );
        }

        // Air Stunts with Multi-Flip Multiplier!
        if (groundedWheelsThisFrame === 0) {
          airTime += dt;
          airRotAccum += carAngVel * dt;

          if (airRotAccum <= -Math.PI * 1.72) {
            airRotAccum += Math.PI * 2;
            flipsTotal += 1;
            jumpFlips += 1;
            const bonus = 250 * jumpFlips;
            coinsRun += bonus;
            nitro = Math.min(100, nitro + 35);
            sound.playTrick();
            triggerPopup(
              jumpFlips >= 2 ? `${jumpFlips}x BACKFLIP!` : 'BACKFLIP!',
              `+${bonus} COINS · +NITRO`,
            );
          } else if (airRotAccum >= Math.PI * 1.72) {
            airRotAccum -= Math.PI * 2;
            flipsTotal += 1;
            jumpFlips += 1;
            const bonus = 250 * jumpFlips;
            coinsRun += bonus;
            nitro = Math.min(100, nitro + 35);
            sound.playTrick();
            triggerPopup(
              jumpFlips >= 2 ? `${jumpFlips}x FRONTFLIP!` : 'FRONTFLIP!',
              `+${bonus} COINS · +NITRO`,
            );
          }
        } else {
          if (airTime >= 1.35 && Math.cos(carAngle) > 0.3) {
            const bonus = Math.round(airTime * 95);
            coinsRun += bonus;
            nitro = Math.min(100, nitro + 20);
            sound.playTrick();
            triggerPopup('BIG AIR!', `+${bonus} COINS`);
          }
          airTime = 0;
          airRotAccum = 0;
          jumpFlips = 0;
        }

        if (rearOnlyGrounded && Math.abs(carVx) > 110) {
          wheelieTime += dt;
          if (wheelieTime >= 1.2) {
            wheelieTime = 0;
            coinsRun += 75;
            sound.playCoin();
            triggerPopup('WHEELIE!', '+75 COINS');
          }
        } else {
          wheelieTime = 0;
        }

        // Check 500m Milestones
        const distMNow = Math.max(0, Math.floor((carX - 90) / PX_PER_METER));
        if (distMNow >= nextMilestoneM) {
          const bonus = Math.round(nextMilestoneM * 0.4);
          coinsRun += bonus;
          sound.playFuel();
          triggerPopup(`${nextMilestoneM}m REACHED!`, `+${bonus} MILESTONE COINS`);
          nextMilestoneM += 500;
        }

        if (fuel <= 0 && Math.abs(carVx) < 28) {
          outOfFuelWait += dt;
          if (outOfFuelWait > 1.8) {
            finishRun('out_of_fuel');
          }
        } else {
          outOfFuelWait = 0;
        }

        // Turbo Boost Pads
        for (const bp of boostPads) {
          if (bp.cooldown > 0) bp.cooldown -= dt;
          if (bp.cooldown <= 0 && Math.hypot(carX - bp.x, carY - bp.y) < 42) {
            bp.cooldown = 1.5;
            carVx = Math.max(carVx + 260, 680);
            carVy -= 190;
            nitro = Math.min(100, nitro + 25);
            coinsRun += 100;
            sound.playBoostPad();
            triggerPopup('TURBO RAMP!', '+100 COINS · SPEED SURGE');
            spawnParticles(bp.x, bp.y - 10, 60, -140, 14, '#22d3ee', 4.5);
          }
        }

        // Magnet Pickups
        for (const mg of magnets) {
          if (mg.collected) continue;
          if (Math.hypot(carX - mg.x, carY - 12 - mg.y) < cur.vehicle.wheelBase * 0.6 + 22) {
            mg.collected = true;
            magnetTimer = 12;
            sound.playMagnet();
            triggerPopup('COIN MAGNET!', '12s AUTO-COLLECT');
            spawnParticles(mg.x, mg.y, 0, -60, 12, '#22d3ee', 4);
          }
        }

        // Collect Coins (with Magnet Pull!)
        const pullRadius = magnetTimer > 0 ? 220 : 0;
        for (const c of coins) {
          if (c.collected) continue;
          const dx = carX - c.x;
          const dy = carY - 12 - c.y;
          const dist = Math.hypot(dx, dy);
          if (pullRadius > 0 && dist < pullRadius && dist > 1) {
            c.x += (dx / dist) * 520 * dt;
            c.y += (dy / dist) * 520 * dt;
          }
          if (dist < cur.vehicle.wheelBase * 0.56 + 18) {
            c.collected = true;
            coinsRun += c.value;
            nitro = Math.min(100, nitro + 3);
            sound.playCoin();
            spawnParticles(c.x, c.y, 0, -40, 6, '#fbbf24', 3.5);
          }
        }

        // Collect Fuel Cans (with slight magnet assist too!)
        for (const f of fuels) {
          if (f.collected) continue;
          const dx = carX - f.x;
          const dy = carY - 12 - f.y;
          const dist = Math.hypot(dx, dy);
          if (magnetTimer > 0 && dist < 160 && dist > 1) {
            f.x += (dx / dist) * 340 * dt;
            f.y += (dy / dist) * 340 * dt;
          }
          if (dist < cur.vehicle.wheelBase * 0.58 + 22) {
            f.collected = true;
            fuel = 100;
            nitro = Math.min(100, nitro + 30);
            coinsRun += 50;
            sound.playFuel();
            triggerPopup('FUEL REFILLED!', '+50 COINS');
            spawnParticles(f.x, f.y, 0, -60, 10, '#ef4444', 4);
          }
        }

        // Smash Supply Crates
        for (const cr of crates) {
          if (cr.smashed) continue;
          if (Math.hypot(carX - cr.x, carY - 10 - cr.y) < cur.vehicle.wheelBase * 0.55 + 22) {
            cr.smashed = true;
            cratesSmashed += 1;
            coinsRun += 40;
            sound.playCrateSmash();
            shake = Math.max(shake, 0.3);
            spawnParticles(cr.x, cr.y, carVx * 0.35, -90, 12, '#d97706', 5, true);
          }
        }

        // Update Particles
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.life -= dt;
          p.vy += 320 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.life <= 0) particles.splice(i, 1);
        }

        if (shake > 0) shake = Math.max(0, shake - dt * 2.8);
        if (popupTimer > 0) {
          popupTimer -= dt;
          if (popupTimer <= 0) activePopup = null;
        }

        const lookAhead = Math.min(viewW * 0.13, Math.max(0, carVx * 0.13));
        const anchorX = viewW < 640 ? viewW * 0.35 : viewW * 0.32;
        const targetCamX = carX - anchorX + lookAhead;
        const targetCamY = carY - viewH * 0.56;
        camX += (targetCamX - camX) * Math.min(1, dt * 11);
        const minCarScreenX = Math.max(76, viewW * 0.21);
        camX = Math.min(camX, carX - minCarScreenX);
        camY += (targetCamY - camY) * Math.min(1, dt * 6);

        const rpmVal = wantGas ? Math.min(1.2, Math.abs(carVx) / 480 + 0.25) : 0.08;
        sound.updateEngine(rpmVal, isBoosting, fuel > 0);

        hudAccum += dt;
        if (hudAccum >= 0.045) {
          hudAccum = 0;
          const nextF = fuels.find((f) => !f.collected && f.x > carX);
          const nextFuelM = nextF ? Math.max(1, Math.round((nextF.x - carX) / PX_PER_METER)) : 99;
          cur.onHudUpdate({
            distanceM: distMNow,
            bestDistanceM: cur.bestDistanceM,
            coinsRun,
            fuel: Math.round(fuel),
            nitro: Math.round(nitro),
            magnetSec: Math.ceil(magnetTimer),
            speedKmh: Math.round((Math.abs(carVx) / PX_PER_METER) * 3.6),
            rpm: Math.min(1, Math.abs(carVx) / maxSpd),
            flips: flipsTotal,
            airTimeSec: Number(airTime.toFixed(1)),
            nextFuelDistM: nextFuelM,
            lowFuel: fuel < 28,
            trickPopup: activePopup,
          });
        }
      } else {
        sound.stopEngine();
      }

      drawScene(cur.stage, cur.vehicle, isBoosting);
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      disposed = true;
      sound.stopEngine();
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <canvas
      ref={canvasRef}
      onContextMenu={(e) => e.preventDefault()}
      className="w-full h-full block select-none touch-none"
    />
  );
};
