import { Html, OrbitControls, QuadraticBezierLine } from '@react-three/drei';
import { Canvas, type ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { type Building, type City as CityLayout, type District, findBuilding, layoutCity } from './layout.ts';
import { useStore } from './store.ts';
import { ANALYSIS, MARK, type Mark, languageColor, languageLabel, markOf, plural } from './theme.ts';

const SELECT = '#45c8dc';
const DEPENDENT = '#b79bf2';
const GROUND = new THREE.Color('#15181c');
const MAX_ARCS = 150;
const MAX_LABELS = 24;
const DECK = 0.12; // Thickness of one folder level.

const box = new THREE.BoxGeometry(1, 1, 1);
const outline = new THREE.EdgesGeometry(box);
const matrix = new THREE.Matrix4();
const color = new THREE.Color();

/** Height of the ground a building stands on: one deck per folder level. */
function useDecks(city: CityLayout) {
  return useMemo(() => {
    const depths = new Map(city.districts.map((d) => [d.path, d.depth]));
    return (b: Building) => {
      const folder = b.kind === 'cluster' && b.id.startsWith('more:') ? b.path : b.path.includes('/') ? b.path.slice(0, b.path.lastIndexOf('/')) : '';
      return ((depths.get(folder) ?? 0) + 1) * DECK;
    };
  }, [city]);
}

function Districts({ city }: { city: CityLayout }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    city.districts.forEach((d, i) => {
      const height = (d.depth + 1) * DECK;
      matrix.makeScale(d.width, height, d.length).setPosition(d.x, height / 2, d.z);
      mesh.current!.setMatrixAt(i, matrix);
      mesh.current!.setColorAt(i, color.set('#39414c').lerp(new THREE.Color('#6b7889'), Math.min(d.depth, 6) / 6));
    });
    mesh.current!.instanceMatrix.needsUpdate = true;
    if (mesh.current!.instanceColor) mesh.current!.instanceColor.needsUpdate = true;
  }, [city]);
  return (
    <instancedMesh key={city.districts.length} ref={mesh} args={[box, undefined, city.districts.length]} frustumCulled={false}>
      <meshLambertMaterial />
    </instancedMesh>
  );
}

/** Keeps plain page labels over their folders. They sit outside the canvas, so text stays sharp. */
function LabelPositions({ labels, elements }: { labels: District[]; elements: RefObject<(HTMLElement | null)[]> }) {
  const point = useMemo(() => new THREE.Vector3(), []);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [labels, invalidate]);
  useFrame(({ camera, size }) => {
    labels.forEach((d, i) => {
      const el = elements.current[i];
      if (!el) return;
      point.set(d.x, DECK * 2, d.z + d.length / 2).project(camera);
      el.style.visibility = point.z < 1 ? 'visible' : 'hidden';
      el.style.transform = `translate(${((point.x + 1) / 2) * size.width}px, ${((1 - point.y) / 2) * size.height}px) translate(-50%, -50%)`;
    });
  });
  return null;
}

interface Look { color: string; dim: boolean }

function Buildings({ city, deck, look, onHover }: { city: CityLayout; deck: (b: Building) => number; look: (b: Building) => Look; onHover: (b: Building | null) => void }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  const press = useRef({ x: 0, y: 0 });
  useLayoutEffect(() => {
    city.buildings.forEach((b, i) => {
      matrix.makeScale(b.width, b.height, b.width).setPosition(b.x, deck(b) + b.height / 2, b.z);
      mesh.current!.setMatrixAt(i, matrix);
    });
    mesh.current!.instanceMatrix.needsUpdate = true;
    mesh.current!.computeBoundingSphere();
  }, [city, deck]);
  useLayoutEffect(() => {
    city.buildings.forEach((b, i) => {
      const l = look(b);
      color.set(l.color);
      if (l.dim) color.lerp(GROUND, 0.78);
      mesh.current!.setColorAt(i, color);
    });
    if (mesh.current!.instanceColor) mesh.current!.instanceColor.needsUpdate = true;
    invalidate();
  }, [city, look, invalidate]);
  const at = (e: ThreeEvent<PointerEvent | MouseEvent>) => (e.instanceId === undefined ? null : (city.buildings[e.instanceId] ?? null));
  return (
    <instancedMesh
      key={city.buildings.length} ref={mesh} args={[box, undefined, city.buildings.length]} frustumCulled={false}
      onPointerMove={(e) => { e.stopPropagation(); onHover(at(e)); }}
      onPointerOut={() => onHover(null)}
      onPointerDown={(e) => { press.current = { x: e.clientX, y: e.clientY }; }}
      onClick={(e) => {
        e.stopPropagation();
        if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 4) return; // That was a drag.
        const b = at(e);
        if (!b) return;
        if (b.kind === 'file') useStore.getState().select(b.id);
        else if (b.id.startsWith('folder:')) useStore.getState().set({ focus: b.path });
      }}
    >
      <meshLambertMaterial />
    </instancedMesh>
  );
}

const MARK_SHAPES: Record<Mark, THREE.BufferGeometry> = {
  added: new THREE.ConeGeometry(0.34, 0.62, 4), modified: new THREE.SphereGeometry(0.3, 12, 8), problem: new THREE.OctahedronGeometry(0.4),
};

/** A shape above each changed or broken file, so its state does not rest on colour. */
function Marks({ mark, buildings, deck }: { mark: Mark; buildings: Building[]; deck: (b: Building) => number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    buildings.forEach((b, i) => mesh.current!.setMatrixAt(i, matrix.makeTranslation(b.x, deck(b) + b.height + 0.6, b.z)));
    mesh.current!.instanceMatrix.needsUpdate = true;
  }, [buildings, deck]);
  return (
    <instancedMesh key={buildings.length} ref={mesh} args={[MARK_SHAPES[mark], undefined, buildings.length]} frustumCulled={false} raycast={() => null}>
      <meshBasicMaterial color={MARK[mark].color} />
    </instancedMesh>
  );
}

type Point = [number, number, number];

function Arc({ from, to, color: tone }: { from: Point; to: Point; color: string }) {
  const far = Math.hypot(to[0] - from[0], to[2] - from[2]);
  const mid: Point = [(from[0] + to[0]) / 2, Math.max(from[1], to[1]) + 1.2 + far * 0.28, (from[2] + to[2]) / 2];
  const turn = useMemo(() => {
    const direction = new THREE.Vector3(to[0] - mid[0], to[1] - mid[1], to[2] - mid[2]).normalize();
    return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
  }, [from.join(), to.join()]);
  return (
    <>
      <QuadraticBezierLine start={from} end={to} mid={mid} color={tone} lineWidth={2} raycast={() => null} />
      <mesh position={to} quaternion={turn} raycast={() => null}>
        <coneGeometry args={[0.2, 0.6, 8]} />
        <meshBasicMaterial color={tone} />
      </mesh>
    </>
  );
}

function CameraRig({ city, target }: { city: CityLayout; target: THREE.Vector3 | null }) {
  const command = useStore((s) => s.camera);
  const focus = useStore((s) => s.focus);
  const { camera, invalidate, size } = useThree();
  const controls = useThree((s) => s.controls) as { target: THREE.Vector3; update(): void } | null;
  const goal = useRef<{ position: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const latest = useRef({ city, target });
  latest.current = { city, target };
  const ready = controls !== null;

  useEffect(() => {
    if (!controls) return;
    const { city: c, target: t } = latest.current;
    const close = command.command === 'focus' && t !== null;
    const look = close ? t.clone() : new THREE.Vector3(0, 0, 0);
    const span = close ? 16 : Math.max(Math.hypot(c.width, c.length), 12) * Math.max(1, 1.25 / (size.width / size.height));
    goal.current = { target: look, position: look.clone().add(new THREE.Vector3(1, 0.9, 1).normalize().multiplyScalar(span * 1.45)) };
    if (command.at === 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      camera.position.copy(goal.current.position);
      controls.target.copy(look);
      controls.update();
      goal.current = null;
    }
    invalidate();
    // Only a command or a new focus moves the camera. New revisions must not.
  }, [command, focus, ready]);

  useFrame((_, delta) => {
    if (!goal.current || !controls) return;
    const step = 1 - Math.exp(-9 * Math.min(delta, 0.05));
    camera.position.lerp(goal.current.position, step);
    controls.target.lerp(goal.current.target, step);
    controls.update();
    if (camera.position.distanceTo(goal.current.position) < 0.05) goal.current = null;
    else invalidate();
  });
  return <OrbitControls makeDefault maxPolarAngle={Math.PI / 2.1} minDistance={4} maxDistance={2000} enableDamping={false} onStart={() => { goal.current = null; }} />;
}

export function City() {
  const { graph, index, selected, language, colorBy, focus, impact, showImpact, set } = useStore();
  const [hover, setHover] = useState<Building | null>(null);
  const city = useMemo(() => layoutCity(graph?.nodes ?? [], { focus }), [graph, focus]);
  const deck = useDecks(city);
  const byId = useMemo(() => new Map(city.buildings.map((b) => [b.id, b])), [city]);
  const chosen = selected ? findBuilding(byId, selected.slice('file:'.length)) : undefined;
  const topOf = (b: Building): Point => [b.x, deck(b) + b.height, b.z];

  const look = useMemo(() => {
    const reached = new Map(impact && impact.nodeId === selected ? impact.items.map((i) => [i.id, i.depth]) : []);
    const related = new Set(selected ? [...(index?.imports.get(selected) ?? []).map((e) => e.to), ...(index?.dependents.get(selected) ?? []).map((e) => e.from)] : []);
    return (b: Building): Look => {
      if (selected && b.id === selected) return { color: SELECT, dim: false };
      const wrongLanguage = language !== null && b.node?.language !== language;
      if (!b.node) return { color: '#566170', dim: wrongLanguage || (selected !== null && showImpact) };
      const mark = markOf(b.node, index?.errors.has(b.id) ?? false);
      const base = colorBy === 'language' ? languageColor(b.node.language) : mark ? MARK[mark].color : '#4b5561';
      if (wrongLanguage) return { color: base, dim: true };
      if (selected && showImpact) {
        const depth = reached.get(b.id);
        if (depth !== undefined) return { color: depth === 1 ? DEPENDENT : '#7d6cab', dim: false };
        return { color: base, dim: !related.has(b.id) };
      }
      return { color: base, dim: false };
    };
  }, [selected, index, language, colorBy, impact, showImpact]);

  const marks = useMemo(() => {
    const groups: Record<Mark, Building[]> = { added: [], modified: [], problem: [] };
    for (const b of city.buildings) {
      const mark = b.node && markOf(b.node, index?.errors.has(b.id) ?? false);
      if (mark) groups[mark].push(b);
    }
    return groups;
  }, [city, index]);

  const arcs = useMemo(() => {
    if (!selected || !chosen || !index) return [];
    const out = new Map<string, { from: Point; to: Point; color: string }>();
    const add = (other: string, incoming: boolean) => {
      const b = findBuilding(byId, other.slice('file:'.length));
      if (!b || b === chosen || out.size >= MAX_ARCS) return;
      out.set(`${incoming}${b.id}`, incoming ? { from: topOf(b), to: topOf(chosen), color: DEPENDENT } : { from: topOf(chosen), to: topOf(b), color: SELECT });
    };
    for (const e of index.imports.get(selected) ?? []) add(e.to, false);
    for (const e of index.dependents.get(selected) ?? []) add(e.from, true);
    return [...out];
  }, [selected, chosen, index, byId]);

  const labels = useMemo(() => city.districts.filter((d) => d.depth === 1).sort((a, b) => b.width * b.length - a.width * a.length).slice(0, MAX_LABELS), [city]);
  const labelElements = useRef<(HTMLElement | null)[]>([]);
  const hoverNode = hover && byId.get(hover.id);

  return (
    <div className="absolute inset-0" style={{ cursor: hoverNode ? 'pointer' : 'grab' }}>
      <Canvas
        frameloop="demand" dpr={[1, 2]} camera={{ fov: 32, near: 1, far: 5000, position: [60, 55, 60] }}
        aria-label={`3D city of ${plural(city.shownFiles, 'file')}. The list view has the same files as text.`} role="img"
      >
        <color attach="background" args={['#15181c']} />
        <ambientLight intensity={1.5} />
        <directionalLight position={[40, 90, 25]} intensity={2.1} />
        <Districts city={city} />
        <Buildings city={city} deck={deck} look={look} onHover={setHover} />
        {(Object.keys(marks) as Mark[]).map((m) => marks[m].length > 0 && <Marks key={m} mark={m} buildings={marks[m]} deck={deck} />)}
        {chosen && (
          <lineSegments geometry={outline} position={[chosen.x, deck(chosen) + chosen.height / 2, chosen.z]} scale={[chosen.width + 0.16, chosen.height + 0.16, chosen.width + 0.16]} raycast={() => null}>
            <lineBasicMaterial color="#ffffff" />
          </lineSegments>
        )}
        {arcs.map(([key, arc]) => <Arc key={key} {...arc} />)}
        <LabelPositions labels={labels} elements={labelElements} />
        {hoverNode && (
          <Html position={topOf(hoverNode)} zIndexRange={[20, 10]} style={{ pointerEvents: 'none', transform: 'translate(12px, -100%)' }}>
            <div role="tooltip" className="rounded border border-line bg-panel px-2 py-1 whitespace-nowrap shadow-lg">
              <div className="font-mono text-xs">{hoverNode.kind === 'file' ? hoverNode.path : hoverNode.name}</div>
              <div className="text-xs text-muted">
                {hoverNode.node
                  ? `${languageLabel(hoverNode.node.language)}, ${hoverNode.node.loc === undefined ? hoverNode.node.content : plural(hoverNode.node.loc, 'line')}, ${ANALYSIS[hoverNode.node.analysis ?? 'basic']}`
                  : `${plural(hoverNode.files, 'file')}${hoverNode.id.startsWith('folder:') ? '. Click to open this folder.' : ''}`}
              </div>
            </div>
          </Html>
        )}
        <CameraRig city={city} target={chosen ? new THREE.Vector3(chosen.x, chosen.height / 2, chosen.z) : null} />
      </Canvas>
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden data-testid="district-labels">
        {labels.map((d, i) => (
          <span key={d.id} ref={(el) => { labelElements.current[i] = el; }} className="invisible absolute top-0 left-0 rounded-sm bg-ground/80 px-1 font-mono text-[11px] whitespace-nowrap text-muted">{d.name}</span>
        ))}
      </div>
      <div className="absolute top-3 left-3 flex flex-col items-start gap-2">
        {focus && <button className="control" onClick={() => set({ focus: focus.includes('/') ? focus.slice(0, focus.lastIndexOf('/')) : '' })}>Back out of {focus}</button>}
        {city.shownFiles < city.totalFiles && (
          <p className="max-w-72 rounded border border-line bg-panel/90 px-2 py-1 text-xs text-muted">
            Showing {city.shownFiles.toLocaleString()} of {plural(city.totalFiles, 'file')}. Wide grey blocks are closed folders. Click one to open it.
          </p>
        )}
      </div>
    </div>
  );
}
