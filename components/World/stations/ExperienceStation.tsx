'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { easing } from 'maath';
import {
  BufferGeometry,
  Color,
  Group,
  MathUtils,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector3,
} from 'three';

import { onClimb } from '../climb';
import { hardwareMaterials, assemble } from '../hardware';
import { Mast } from '../Mast';
import { Model } from '../Model';
import { NavLights, SolarArray, Spin } from '../parts';
import { spawnPing } from '../Pings';
import { StationScope, stationPower } from '../power';
import {
  createReaction,
  easeInOut,
  stepReaction,
  trickProgress,
  useReactionHandlers,
} from '../reaction';
import { stationInRange, useLite } from '../stationHooks';
import { StationHull } from '../StationHull';
import { heroUrl, isWideViewport, stationPositions } from '../stations';
import { roleLight, roleStops, towerShot } from '../tower';
import { focusOnPage, setWorldHover, worldTip } from '../worldStore';

import {
  aerials,
  armHand,
  armLink,
  berth,
  bracket,
  collar,
  deck,
  dish,
  half,
  inspectionBoom,
  lampLenses,
  lampRig,
  mastAt,
  radiator,
  signPlate,
  signSize,
  signTexture,
} from './towerHardware';
import {
  createLit,
  dressModule,
  litHardware,
  placeLamps,
  setRackTime,
  setTowerTheme,
  turnTo,
} from './towerModules';

import type { ThreeEvent } from '@react-three/fiber';
import type { Object3D } from 'three';
import type { NavLight } from '../parts';
import type { TowerShot } from '../tower';
import type { WorldTip } from '../worldStore';
import type { WorldContent } from '../types';
import type { WorldTheme } from '../utils';
import type { Livery, Lit } from './towerModules';

const satelliteTip = { label: 'Survey satellite', sub: 'Click to call the tower' };
/** Seconds the satellite's roll takes, and the tower's answer: its lamps, top to bottom */
const rollTime = 1.6;
const answerTime = 2.6;

/** A module's height: they stand end to end, a collar's gap apart */
const moduleHeight = 4;

/** Each employer's modules: the scan, its paint, and how it is turned */
const liveries: Livery[] = [
  { model: 'module-power', stripe: '#c8581c' },
  { model: 'module-data', stripe: '#1e7a5a' },
  { model: 'module-power', stripe: '#8f2f2a', silver: true },
  { model: 'module-data', stripe: '#1d4c8f' },
];
/** Where successive modules' fronts look, radians round from the page: no two quite alike */
const facings = [-0.08, -0.85, 0.3, -0.5, 0.24, 0.12, 0.34, 0.2];

interface Role {
  title: string;
  company: string;
  years: string;
}

/** A role's place on the tower: what it is built as, and its state from frame to frame */
interface Berth {
  y: number;
  livery: Livery;
  facing: number;
  /** Which level of its employer's run it is, counted from the first role (1), and how many there are */
  level: number;
  levels: number;
  lit: Lit;
  tip: WorldTip;
  prepare: (model: Object3D) => void;
  /** Its collars, brackets, lamps and kit in one geometry, and what the lamps' lenses are */
  kit: BufferGeometry;
  lenses: BufferGeometry;
  metal: MeshStandardMaterial;
  lens: MeshBasicMaterial;
  sign: MeshStandardMaterial;
}

const at = (geometry: BufferGeometry, x: number, y: number, z: number, turn = 0, tilt = 0) =>
  geometry.rotateZ(tilt).rotateY(turn).translate(x, y, z);

/** What an employer's run of roles has bolted on, by how far up it the role is */
function kitFor(company: number, level: number, levels: number, lite: boolean) {
  const parts: BufferGeometry[] = [];
  switch (company % liveries.length) {
    case 1:
      // Radiators, folded out behind
      parts.push(at(radiator(1.2, 1.15, 3), -0.72, 0.95, -0.62, 2.45, 0.05));
      parts.push(at(radiator(1.2, 1.15, 3), -0.72, -0.75, -0.62, 2.45, -0.03));
      break;
    case 2:
      if (level === levels) parts.push(at(aerials(), 0.25, 1.95, 0.55));
      break;
    case 3:
      if (level === 1) parts.push(at(inspectionBoom(1.4), -0.85, -0.55, 0.6, 2.9, 0.1));
      if (level === 3) parts.push(at(aerials(), -0.75, 1.72, 0.62, 0.6));
      parts.push(at(deck(lite), 0, -half, 0));
      break;
    default:
  }
  return parts;
}

function buildBerths(roles: Role[], lite: boolean): Berth[] {
  const stops = roleStops(roles.map((role) => role.company));
  const companies = [...new Set(roles.map((role) => role.company))];
  const [ox, oy, oz] = stationPositions.experience;
  return roles.map((role, i) => {
    const run = roles.filter((other) => other.company === role.company);
    const levels = run.length;
    const level = levels - run.indexOf(role);
    const company = companies.indexOf(role.company);
    const y = stops[i];
    const lit = createLit();
    placeLamps(lit, [ox, oy + y, oz]);
    const centre = new Vector3(ox, oy + y, oz);
    const livery = liveries[company % liveries.length];
    const facing = facings[i % facings.length];
    const kit = [
      ...kitFor(company, level, levels, lite),
      at(collar(lite), 0, -half, 0),
      at(bracket(), 0, -half, 0),
      lampRig(lite),
    ];
    // The top of a run has nothing above it to share a collar with
    if (level === levels && i > 0) {
      kit.push(at(collar(lite), 0, half, 0), at(bracket(), 0, half, 0));
    }
    const map = signTexture(role.years.match(/\d{4}/)?.[0] ?? '', level, levels);
    const metal = litHardware(lit);
    return {
      y,
      livery,
      facing,
      level,
      levels,
      lit,
      tip: { label: `${role.title} · ${role.company}`, sub: 'Click to read more' },
      prepare: (model) => dressModule(model, { livery, facing, lit, centre }),
      kit: assemble(kit),
      lenses: lampLenses(lite),
      metal,
      lens: new MeshBasicMaterial({ toneMapped: false }),
      sign: new MeshStandardMaterial({
        map,
        emissiveMap: map,
        emissive: '#ffffff',
        roughness: 0.6,
        metalness: 0.1,
      }),
    };
  });
}

function disposeBerths(berths: Berth[]) {
  for (const { kit, lenses, metal, lens, sign } of berths) {
    kit.dispose();
    lenses.dispose();
    metal.dispose();
    lens.dispose();
    sign.map?.dispose();
    sign.dispose();
  }
}

const lensOff = new Color('#3a3630');
const lensOn: Record<WorldTheme, Color> = {
  dark: new Color('#ffdcae').multiplyScalar(5),
  light: new Color('#fff0d8').multiplyScalar(2.2),
};
const signGlow: Record<WorldTheme, [number, number]> = { dark: [0.05, 0.34], light: [0.12, 0.3] };

/** Brings a module's lamps, lenses and sign to `light` */
function setLight({ lit, lens, sign }: Berth, light: number, theme: WorldTheme) {
  lit.uLit.value = light;
  lens.color.lerpColors(lensOff, lensOn[theme], light);
  const [off, on] = signGlow[theme];
  sign.emissiveIntensity = MathUtils.lerp(off, on, light);
}

/** Which module the pointer is over (-1 for none): it lights as if it were being read */
type Hovered = { current: number };

function hoverModule(
  e: ThreeEvent<PointerEvent>,
  tip: WorldTip,
  on: boolean,
  hovered: Hovered,
  index: number
) {
  if (on) {
    e.stopPropagation();
    setWorldHover(true);
    worldTip.set(tip);
    hovered.current = index;
  } else {
    setWorldHover(false);
    if (worldTip.get() === tip) worldTip.set(null);
    if (hovered.current === index) hovered.current = -1;
  }
}

/** The arm on top of the mast: links' lengths, and the three joints it works */
const arm = { lower: 2.1, upper: 1.8 };

function moveArm(shoulder: Group, elbow: Group, wrist: Group, t: number) {
  // Reaching over the open berth, down and back, as slowly as something with mass
  const reach = Math.sin(t * 0.16) * 0.5 + 0.5;
  shoulder.rotation.y = 2.7 + Math.sin(t * 0.11) * 0.16;
  shoulder.rotation.z = -0.28 - reach * 0.26;
  elbow.rotation.z = -1.75 + reach * 0.42;
  wrist.rotation.z = -1.02 - reach * 0.12;
}

/**
 * Where the satellite keeps station, as the camera sees it: how far beyond
 * the tower, how high above the point it looks at, and how far across.
 * Wide, that is a quarter of the way from the middle of the view to its
 * right-hand edge: off the tower's shoulder and clear of the copy, however
 * far back the shot is taken from and whichever way it has swung
 */
const escort = { beyond: 6.5, wideUp: 0.43, narrowUp: 2.4, narrowAcross: 1.7 };
/** Half the width of a wide view at one unit away, and how far across it the tower stands (stations.ts) */
const halfView = 0.62;
const towerAcross = 0.324;

function moveSatellite(
  satellite: Group,
  shot: TowerShot,
  wide: boolean,
  t: number,
  roll: number,
  yaw: number,
  amount: number,
  dt: number,
  instant: boolean
) {
  const across = wide
    ? 0.25 * halfView * (shot.distance + escort.beyond) - towerAcross * shot.distance
    : escort.narrowAcross;
  const above = wide ? escort.wideUp * shot.distance : escort.narrowUp;
  const height = shot.y + above + Math.sin(t * 0.21) * 0.25;
  if (instant) satellite.position.y = height;
  else easing.damp(satellite.position, 'y', height, 0.9, dt, 24);
  const x = across + Math.sin(t * 0.13) * 0.4;
  const z = -escort.beyond + Math.cos(t * 0.13) * 0.5;
  satellite.position.x = x * Math.cos(shot.yaw) + z * Math.sin(shot.yaw);
  satellite.position.z = z * Math.cos(shot.yaw) - x * Math.sin(shot.yaw);
  // Its sensors stay on the tower and whoever is reading it; clicked, it rolls
  satellite.rotation.y = -0.5 + Math.sin(t * 0.17) * 0.22 + yaw * 0.3 * amount;
  satellite.rotation.x = 0.16 + Math.sin(t * 0.23) * 0.06;
  satellite.rotation.z =
    -0.32 + Math.sin(t * 0.19) * 0.08 + (roll >= 0 ? easeInOut(roll) * Math.PI * 2 : 0);
}

const invisible = new MeshBasicMaterial();

/**
 * `/experience`: the ascent tower. A lattice mast carries a module for every
 * role, the first at its foot and the latest at the top, dressed alike for
 * each employer. The camera rides it with the page (tower.ts): the role
 * being read has its lamps on and its racks lit, the rest stand by. Hover a
 * module for its role, click it to go to that role on the page.
 */
export function ExperienceStation({
  theme,
  roles,
}: {
  theme: WorldTheme;
  roles: WorldContent['roles'];
}) {
  const lite = useLite();
  const invalidate = useThree((s) => s.invalidate);
  const still = useThree((s) => s.frameloop === 'demand');
  const companies = useMemo(() => roles.map((role) => role.company), [roles]);
  const berths = useMemo(() => buildBerths(roles, lite), [roles, lite]);
  useEffect(() => () => disposeBerths(berths), [berths]);
  const foot = berths[berths.length - 1].y - half;
  const top = berths[0].y + half;

  const shared = useMemo(
    () => ({
      berth: berth(lite),
      dish: dish(0.92, lite),
      small: dish(0.5, lite),
      lower: armLink(arm.lower, 0.1, lite ? 12 : 20),
      upper: armLink(arm.upper, 0.08, lite ? 12 : 20),
      hand: armHand(lite ? 12 : 20),
      plate: signPlate(),
    }),
    [lite]
  );
  useEffect(() => () => Object.values(shared).forEach((geometry) => geometry.dispose()), [shared]);
  const { metal } = hardwareMaterials();

  const groupRef = useRef<Group>(null);
  const satelliteRef = useRef<Group>(null);
  const shoulderRef = useRef<Group>(null);
  const elbowRef = useRef<Group>(null);
  const wristRef = useRef<Group>(null);
  const hovered = useRef(-1);
  const levels = useRef<number[]>([]);
  const reaction = useRef(createReaction());
  const handlers = useReactionHandlers(reaction, satelliteTip, rollTime);

  useEffect(() => setTowerTheme(theme), [theme]);
  // The stepped replay changes roles without a scroll: drawn on demand, it needs a frame
  useEffect(() => onClimb(() => invalidate()), [invalidate]);

  const lights = useMemo<NavLight[]>(
    () => [
      { position: [mastAt.x, top + 0.55, mastAt.z], kind: 'white' },
      { position: [mastAt.x + 0.36, 0.2, mastAt.z + 0.36], kind: 'red' },
      { position: [mastAt.x + 0.36, foot * 0.36, mastAt.z + 0.36], kind: 'red', phase: 0.5 },
      { position: [mastAt.x + 0.36, foot * 0.7, mastAt.z + 0.36], kind: 'green' },
      { position: [mastAt.x + 0.36, foot + 0.4, mastAt.z + 0.36], kind: 'white', phase: 0.8 },
      // Round the open berth
      { position: [0.79, top + 0.12, 0.1], kind: 'green', phase: 0.2 },
      { position: [-0.45, top + 0.12, 0.65], kind: 'green', phase: 0.6 },
      { position: [-0.4, top + 0.12, -0.68], kind: 'green', phase: 1 },
    ],
    [foot, top]
  );

  useFrame(({ camera, clock, size }, delta) => {
    if (!stationInRange(groupRef.current, camera, 'experience')) return;
    const t = clock.elapsedTime;
    const dt = Math.min(delta, 1 / 20);
    const r = reaction.current;
    stepReaction(r, t, dt);
    setRackTime(t);

    const power = stationPower.experience.windows.value;
    // The tower answers a call from the satellite: its lamps run down it, one by one
    const answer = trickProgress(r, answerTime);
    berths.forEach((module, i) => {
      let light = roleLight(i, companies);
      if (hovered.current === i) light = Math.max(light, 0.8);
      if (answer >= 0)
        light = Math.max(light, 1 - Math.min(1, Math.abs(answer * (berths.length + 1) - 1 - i)));
      light *= power;
      const now = levels.current[i] ?? 0;
      levels.current[i] = still ? light : MathUtils.damp(now, light, light > now ? 5 : 2.6, dt);
      setLight(module, levels.current[i], theme);
    });

    if (shoulderRef.current && elbowRef.current && wristRef.current)
      moveArm(shoulderRef.current, elbowRef.current, wristRef.current, t);
    if (satelliteRef.current)
      moveSatellite(
        satelliteRef.current,
        towerShot(),
        isWideViewport(size.width, size.height),
        t,
        trickProgress(r, rollTime),
        r.yaw,
        r.amount,
        dt,
        still
      );
  });

  const heroes = { data: heroUrl('module-data', lite), power: heroUrl('module-power', lite) };
  const mastFoot = foot - 1.6;

  return (
    <StationScope station="experience">
      <group ref={groupRef} position={stationPositions.experience}>
        <Mast
          position={[mastAt.x, mastFoot, mastAt.z]}
          length={top + 0.45 - mastFoot}
          size={mastAt.size}
          bay={0.62}
        />

        {berths.map((module, i) => (
          <group key={module.y} position={[0, module.y, 0]}>
            <group rotation={[0, turnTo(module.facing), 0]}>
              <Model
                url={module.livery.model === 'module-data' ? heroes.data : heroes.power}
                height={moduleHeight}
                facing={0}
                whole
                theme={theme}
                placeholder={false}
                prepare={module.prepare}
                envIntensity={0.9}
              />
            </group>
            <mesh geometry={module.kit} material={module.metal} castShadow receiveShadow />
            <mesh geometry={module.lenses} material={module.lens} />
            <group position={[mastAt.x + 0.12, -0.25, mastAt.z + 0.6]} rotation={[0, -0.42, 0]}>
              <mesh geometry={shared.plate} material={module.metal} castShadow />
              <mesh material={module.sign} receiveShadow>
                <planeGeometry args={[signSize.width, signSize.height]} />
              </mesh>
            </group>
            {/* Never drawn: what the pointer finds, as testing a scan's every triangle costs too much */}
            <mesh
              visible={false}
              material={invisible}
              onPointerOver={(e) => hoverModule(e, module.tip, true, hovered, i)}
              onPointerOut={(e) => hoverModule(e, module.tip, false, hovered, i)}
              onClick={(e) => {
                e.stopPropagation();
                spawnPing(e.point);
                focusOnPage(`role:${i}`);
              }}
            >
              <cylinderGeometry args={[1.25, 1.25, moduleHeight, 12]} />
            </mesh>
          </group>
        ))}

        {/* The latest has wings of its own */}
        <group position={[0, berths[0].y + 1.15, 0]} rotation={[0, -0.82, 0]}>
          <SolarArray
            position={[0.95, 0, 0]}
            rotation={[0.85, 0, 0]}
            length={3.1}
            width={1.35}
            panels={3}
          />
          <group position={[-0.95, 0, 0]} rotation={[0, Math.PI, 0]}>
            <SolarArray rotation={[-0.85, 0, 0]} length={3.1} width={1.35} panels={3} />
          </group>
        </group>

        {/* Dishes, sweeping for a signal */}
        {berths.map((module, i) => {
          const relay = module.livery.silver;
          const crowned = module.levels > 2 && module.level === module.levels;
          if (!relay && !crowned) return null;
          return (
            <Spin
              key={module.y}
              position={[relay ? -0.95 : -0.98, module.y + (crowned ? 0.95 : 0.35), 0.62]}
              rotation={[0, -0.75, 0]}
              speed={0.05}
              sweep={0.35}
              phase={i}
            >
              <group rotation={[-0.35, -0.85, 0]}>
                <mesh
                  geometry={relay && module.level === 1 ? shared.dish : shared.small}
                  // White, and square on to the sun: work lamps as well would burn it out
                  material={metal}
                  castShadow
                  receiveShadow
                />
              </group>
            </Spin>
          );
        })}

        {/* At the top, an open berth, and the arm that will fill it */}
        <mesh
          geometry={shared.berth}
          material={metal}
          position={[0, top, 0]}
          castShadow
          receiveShadow
        />
        <group ref={shoulderRef} position={[mastAt.x, top + 0.55, mastAt.z]}>
          <mesh geometry={shared.lower} material={metal} castShadow />
          <group ref={elbowRef} position={[0, arm.lower, 0]}>
            <mesh geometry={shared.upper} material={metal} castShadow />
            <group ref={wristRef} position={[0, arm.upper, 0]}>
              <mesh geometry={shared.hand} material={metal} castShadow />
            </group>
          </group>
        </group>

        <NavLights lights={lights} size={0.042} />

        {/* What it all stands on */}
        <group position={[0.6, mastFoot - 2.6, -0.4]} rotation={[0, 0.5, 0]}>
          <StationHull station="experience" height={6.4} theme={theme} />
        </group>

        <group ref={satelliteRef} position={[-1, 4.4, -escort.beyond]} {...handlers}>
          {/* The lite build everywhere: it is only ever seen in the distance */}
          <Model
            url={heroUrl('satellite', true)}
            height={0.78}
            facing={0}
            whole
            theme={theme}
            placeholder={false}
            envIntensity={0.9}
          />
        </group>
      </group>
    </StationScope>
  );
}
