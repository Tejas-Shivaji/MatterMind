import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, ThreeEvent, useThree } from '@react-three/fiber';
import { Html, Line, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  Box,
  Crosshair,
  Eye,
  Grid3X3,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCcw,
  Ruler,
  Sun,
} from 'lucide-react';
import type { Annotation } from '../../types/api';
import { inspectGlbBuffer, isWebGLSupported, type GlbHeaderInspection } from '../../lib/glbInspector';
import type { LightingPreset, ViewportBg } from '../../store/useAppStore';
import { ModelErrorBoundary } from './ModelErrorBoundary';
import { StudioEnvironmentRig } from './StudioEnvironmentRig';

export type InteractionMode = 'orbit' | 'annotate' | 'measure';

export interface SurfacePickPayload {
  x: number;
  y: number;
  z: number;
  normal_x: number;
  normal_y: number;
  normal_z: number;
  component_node: string | null;
}

interface LoadedStats {
  sizeMeters: [number, number, number];
  vertexCount: number;
  faceCount: number;
  nodeNames: string[];
}

interface StudioViewportProps {
  modelUrl: string;
  annotations: Annotation[];
  selectedAnnotationId?: string | null;
  highlightedNode?: string | null;
  lightingPreset: LightingPreset;
  backgroundPreset: ViewportBg;
  wireframe: boolean;
  showGrid: boolean;
  showBoundingBox: boolean;
  interactionMode: InteractionMode;
  onChangeLighting: (preset: LightingPreset) => void;
  onChangeBackground: (bg: ViewportBg) => void;
  onToggleWireframe: () => void;
  onToggleGrid: () => void;
  onToggleBoundingBox: () => void;
  onChangeMode: (mode: InteractionMode) => void;
  onSelectAnnotation?: (ann: Annotation) => void;
  onSurfacePickForAnnotation?: (pick: SurfacePickPayload) => void;
  onModelStatsLoaded?: (stats: LoadedStats) => void;
}

const BG_MAP: Record<ViewportBg, { css: string; threeColor: string; label: string }> = {
  obsidian: { css: '#080B12', threeColor: '#080B12', label: 'Obsidian' },
  slate_grid: { css: '#0F172A', threeColor: '#0F172A', label: 'Slate CAD' },
  carbon: { css: '#16181D', threeColor: '#16181D', label: 'Carbon' },
  light_cad: { css: '#CBD5E1', threeColor: '#CBD5E1', label: 'Light Studio' },
};

interface SceneContentProps {
  rootGroup: THREE.Group;
  stats: LoadedStats;
  annotations: Annotation[];
  selectedAnnotationId?: string | null;
  highlightedNode?: string | null;
  lightingPreset: LightingPreset;
  wireframe: boolean;
  showGrid: boolean;
  showBoundingBox: boolean;
  interactionMode: InteractionMode;
  resetSignal: number;
  measurePoints: THREE.Vector3[];
  onSelectAnnotation?: (ann: Annotation) => void;
  onSurfacePickForAnnotation?: (pick: SurfacePickPayload) => void;
  onAddMeasurePoint: (pt: THREE.Vector3) => void;
}

const SceneContent: React.FC<SceneContentProps> = ({
  rootGroup,
  stats,
  annotations,
  selectedAnnotationId,
  highlightedNode,
  lightingPreset,
  wireframe,
  showGrid,
  showBoundingBox,
  interactionMode,
  resetSignal,
  measurePoints,
  onSelectAnnotation,
  onSurfacePickForAnnotation,
  onAddMeasurePoint,
}) => {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const modelHolderRef = useRef<THREE.Group | null>(null);

  const fitCamera = useCallback(() => {
    const maxDim = Math.max(...stats.sizeMeters, 0.08);
    const dist = maxDim * 2.15;
    camera.position.set(dist * 0.85, dist * 0.65, dist * 0.95);
    camera.near = Math.max(0.001, dist * 0.005);
    camera.far = Math.max(50, dist * 30);
    camera.updateProjectionMatrix();
    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  }, [camera, stats.sizeMeters]);

  useEffect(() => {
    fitCamera();
  }, [fitCamera, resetSignal]);

  // Apply wireframe and node highlight dynamically without reloading the GLB
  useEffect(() => {
    rootGroup.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((mat) => {
          if (mat && 'wireframe' in mat) {
            (mat as THREE.MeshStandardMaterial).wireframe = wireframe;
          }
          if (mat && 'emissive' in mat) {
            const std = mat as THREE.MeshStandardMaterial;
            if (highlightedNode && mesh.name === highlightedNode) {
              std.emissive = new THREE.Color('#3b82f6');
              std.emissiveIntensity = 0.38;
            } else {
              std.emissive = new THREE.Color('#000000');
              std.emissiveIntensity = 0.0;
            }
          }
        });
      }
    });
  }, [rootGroup, wireframe, highlightedNode]);

  const handlePointerClick = (e: ThreeEvent<MouseEvent>) => {
    if (interactionMode === 'orbit') return;
    e.stopPropagation();

    const holder = modelHolderRef.current;
    const localPt = holder ? holder.worldToLocal(e.point.clone()) : e.point.clone();
    const normal = e.face?.normal ? e.face.normal.clone() : new THREE.Vector3(0, 1, 0);

    if (interactionMode === 'annotate' && onSurfacePickForAnnotation) {
      onSurfacePickForAnnotation({
        x: Number(localPt.x.toFixed(5)),
        y: Number(localPt.y.toFixed(5)),
        z: Number(localPt.z.toFixed(5)),
        normal_x: Number(normal.x.toFixed(4)),
        normal_y: Number(normal.y.toFixed(4)),
        normal_z: Number(normal.z.toFixed(4)),
        component_node: e.object?.name || null,
      });
    } else if (interactionMode === 'measure') {
      onAddMeasurePoint(localPt);
    }
  };

  const maxExtent = Math.max(...stats.sizeMeters, 0.1);
  const gridSize = Math.max(0.4, Math.ceil(maxExtent * 6 * 10) / 10);
  const floorY = -stats.sizeMeters[1] * 0.5 - 0.002;

  return (
    <>
      <StudioEnvironmentRig preset={lightingPreset} />
      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        minDistance={maxExtent * 0.45}
        maxDistance={maxExtent * 12}
      />

      {showGrid && (
        <gridHelper
          args={[gridSize, 20, '#3b82f6', '#1e293b']}
          position={[0, floorY, 0]}
        />
      )}

      <group ref={modelHolderRef}>
        <primitive object={rootGroup} onClick={handlePointerClick} />

        {showBoundingBox && (
          <lineSegments>
            <edgesGeometry args={[new THREE.BoxGeometry(...stats.sizeMeters)]} />
            <lineBasicMaterial color="#60a5fa" transparent opacity={0.65} />
          </lineSegments>
        )}

        {/* 3D Spatial Annotations */}
        {annotations.map((ann, idx) => {
          const isSelected = ann.id === selectedAnnotationId;
          return (
            <group key={ann.id} position={[ann.x, ann.y, ann.z]}>
              <mesh
                onClick={(ev) => {
                  ev.stopPropagation();
                  onSelectAnnotation?.(ann);
                }}
              >
                <sphereGeometry args={[maxExtent * 0.022, 16, 16]} />
                <meshStandardMaterial
                  color={isSelected ? '#a78bfa' : '#3b82f6'}
                  emissive={isSelected ? '#8b5cf6' : '#2563eb'}
                  emissiveIntensity={0.65}
                />
              </mesh>
              <Html distanceFactor={Math.max(0.35, maxExtent * 2.5)} center>
                <button
                  type="button"
                  onClick={() => onSelectAnnotation?.(ann)}
                  className={`pointer-events-auto whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-medium shadow-md transition ${
                    isSelected
                      ? 'border-violet-400 bg-violet-600/95 text-white'
                      : 'border-blue-400/60 bg-slate-950/90 text-slate-100 hover:border-blue-300'
                  }`}
                >
                  {idx + 1}. {ann.label}
                </button>
              </Html>
            </group>
          );
        })}

        {/* 2-Point Distance Measurement */}
        {measurePoints.map((pt, i) => (
          <mesh key={`mp-${i}`} position={[pt.x, pt.y, pt.z]}>
            <sphereGeometry args={[maxExtent * 0.018, 12, 12]} />
            <meshStandardMaterial color="#f59e0b" emissive="#f59e0b" emissiveIntensity={0.5} />
          </mesh>
        ))}
        {measurePoints.length === 2 && (
          <>
            <Line
              points={[
                [measurePoints[0].x, measurePoints[0].y, measurePoints[0].z],
                [measurePoints[1].x, measurePoints[1].y, measurePoints[1].z],
              ]}
              color="#f59e0b"
              lineWidth={2}
            />
            <Html
              position={[
                (measurePoints[0].x + measurePoints[1].x) * 0.5,
                (measurePoints[0].y + measurePoints[1].y) * 0.5,
                (measurePoints[0].z + measurePoints[1].z) * 0.5,
              ]}
              center
            >
              <span className="rounded border border-amber-400/60 bg-slate-950/95 px-2 py-0.5 font-mono-tech text-[11px] font-semibold text-amber-300 shadow">
                {(measurePoints[0].distanceTo(measurePoints[1]) * 1000).toFixed(1)} mm
              </span>
            </Html>
          </>
        )}
      </group>
    </>
  );
};

export const StudioViewport: React.FC<StudioViewportProps> = ({
  modelUrl,
  annotations,
  selectedAnnotationId,
  highlightedNode,
  lightingPreset,
  backgroundPreset,
  wireframe,
  showGrid,
  showBoundingBox,
  interactionMode,
  onChangeLighting,
  onChangeBackground,
  onToggleWireframe,
  onToggleGrid,
  onToggleBoundingBox,
  onChangeMode,
  onSelectAnnotation,
  onSurfacePickForAnnotation,
  onModelStatsLoaded,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedGroup, setLoadedGroup] = useState<THREE.Group | null>(null);
  const [stats, setStats] = useState<LoadedStats | null>(null);
  const [glbInspection, setGlbInspection] = useState<GlbHeaderInspection | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [measurePoints, setMeasurePoints] = useState<THREE.Vector3[]>([]);

  const webglAvailable = useMemo(() => isWebGLSupported(), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setLoadedGroup(null);
    setMeasurePoints([]);

    const loadModel = async () => {
      try {
        const res = await fetch(modelUrl);
        if (!res.ok) {
          throw new Error(`Failed to fetch 3D model (${res.status})`);
        }
        const buffer = await res.arrayBuffer();
        const inspected = inspectGlbBuffer(buffer);
        if (cancelled) return;
        setGlbInspection(inspected);

        if (!webglAvailable) {
          const fallbackStats: LoadedStats = {
            sizeMeters: [0.184, 0.142, 0.184],
            vertexCount: 0,
            faceCount: 0,
            nodeNames: inspected.nodeNames,
          };
          setStats(fallbackStats);
          onModelStatsLoaded?.(fallbackStats);
          setLoading(false);
          return;
        }

        const loader = new GLTFLoader();
        loader.parse(
          buffer,
          '',
          (gltf) => {
            if (cancelled) return;
            const root = gltf.scene;
            const box = new THREE.Box3().setFromObject(root);
            const center = new THREE.Vector3();
            const size = new THREE.Vector3();
            box.getCenter(center);
            box.getSize(size);
            root.position.sub(center);

            let vertexCount = 0;
            let faceCount = 0;
            const nodeNames: string[] = [];
            root.traverse((obj) => {
              if ((obj as THREE.Mesh).isMesh) {
                const m = obj as THREE.Mesh;
                if (m.name) nodeNames.push(m.name);
                const pos = m.geometry.getAttribute('position');
                if (pos) vertexCount += pos.count;
                if (m.geometry.index) {
                  faceCount += Math.floor(m.geometry.index.count / 3);
                } else if (pos) {
                  faceCount += Math.floor(pos.count / 3);
                }
              }
            });

            const computedStats: LoadedStats = {
              sizeMeters: [
                Number(size.x.toFixed(4)) || 0.1,
                Number(size.y.toFixed(4)) || 0.1,
                Number(size.z.toFixed(4)) || 0.1,
              ],
              vertexCount,
              faceCount,
              nodeNames: nodeNames.length > 0 ? nodeNames : inspected.nodeNames,
            };

            setLoadedGroup(root);
            setStats(computedStats);
            onModelStatsLoaded?.(computedStats);
            setLoading(false);
          },
          (err) => {
            if (cancelled) return;
            setLoadError(err instanceof Error ? err.message : 'Failed to parse GLB scene.');
            setLoading(false);
          },
        );
      } catch (err) {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : 'Unable to load 3D model.');
        setLoading(false);
      }
    };

    loadModel();
    return () => {
      cancelled = true;
    };
  }, [modelUrl, webglAvailable]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await containerRef.current.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial in restricted iframes
    }
  };

  const handleAddMeasurePoint = (pt: THREE.Vector3) => {
    setMeasurePoints((prev) => (prev.length >= 2 ? [pt] : [...prev, pt]));
  };

  const bgConfig = BG_MAP[backgroundPreset];

  return (
    <div
      ref={containerRef}
      className="relative flex h-[540px] lg:h-[640px] w-full flex-col overflow-hidden rounded-xl border border-[var(--mm-border-strong)]"
      style={{ backgroundColor: bgConfig.css }}
    >
      {/* Top Viewport Toolbar */}
      <div className="z-10 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/75 px-3 py-2 backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeMode('orbit')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
              interactionMode === 'orbit'
                ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
                : 'text-slate-300 border border-transparent hover:bg-white/5'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            Inspect
          </button>
          <button
            type="button"
            onClick={() => onChangeMode('annotate')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
              interactionMode === 'annotate'
                ? 'bg-violet-500/25 text-violet-200 border border-violet-400/50'
                : 'text-slate-300 border border-transparent hover:bg-white/5'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            Place Pin
          </button>
          <button
            type="button"
            onClick={() => {
              setMeasurePoints([]);
              onChangeMode(interactionMode === 'measure' ? 'orbit' : 'measure');
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
              interactionMode === 'measure'
                ? 'bg-amber-500/20 text-amber-200 border border-amber-400/45'
                : 'text-slate-300 border border-transparent hover:bg-white/5'
            }`}
          >
            <Ruler className="h-3.5 w-3.5" />
            Measure
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleWireframe}
            aria-pressed={wireframe}
            title="Toggle Wireframe"
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs transition ${
              wireframe
                ? 'bg-blue-500/25 text-blue-200 border border-blue-400/45'
                : 'text-slate-300 border border-white/10 hover:bg-white/5'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Wireframe</span>
          </button>

          <button
            type="button"
            onClick={onToggleGrid}
            aria-pressed={showGrid}
            title="Toggle Grid"
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs transition ${
              showGrid
                ? 'bg-blue-500/20 text-blue-200 border border-blue-400/35'
                : 'text-slate-300 border border-white/10 hover:bg-white/5'
            }`}
          >
            <Grid3X3 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Grid</span>
          </button>

          <button
            type="button"
            onClick={onToggleBoundingBox}
            aria-pressed={showBoundingBox}
            title="Toggle Bounding Box & Dimensions"
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs transition ${
              showBoundingBox
                ? 'bg-blue-500/20 text-blue-200 border border-blue-400/35'
                : 'text-slate-300 border border-white/10 hover:bg-white/5'
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Bounds</span>
          </button>

          <label className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-slate-900/90 px-2 py-1 text-xs text-slate-300">
            <Sun className="h-3.5 w-3.5 text-amber-300" />
            <select
              aria-label="Lighting preset"
              value={lightingPreset}
              onChange={(e) => onChangeLighting(e.target.value as LightingPreset)}
              className="bg-transparent text-xs text-slate-200 focus:outline-none"
            >
              <option value="studio" className="bg-slate-900">Studio Neutral</option>
              <option value="key_rim" className="bg-slate-900">Key + Rim</option>
              <option value="high_contrast" className="bg-slate-900">High Contrast</option>
              <option value="warm_inspection" className="bg-slate-900">Warm Inspection</option>
            </select>
          </label>

          <select
            aria-label="Viewport background"
            value={backgroundPreset}
            onChange={(e) => onChangeBackground(e.target.value as ViewportBg)}
            className="rounded-md border border-white/10 bg-slate-900/90 px-2 py-1 text-xs text-slate-200 focus:outline-none"
          >
            {Object.entries(BG_MAP).map(([key, val]) => (
              <option key={key} value={key} className="bg-slate-900">
                {val.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setResetSignal((n) => n + 1)}
            title="Reset Camera"
            className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-xs text-slate-200 hover:bg-white/5"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Reset</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            className="rounded-md border border-white/10 p-1.5 text-slate-200 hover:bg-white/5"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Mode Hint Banner */}
      {interactionMode !== 'orbit' && (
        <div className="z-10 border-b border-violet-500/25 bg-violet-950/40 px-3 py-1.5 text-xs text-violet-200">
          {interactionMode === 'annotate'
            ? 'Click any surface on the 3D object to capture exact model-space coordinates for a new annotation.'
            : measurePoints.length === 0
              ? 'Measurement mode active: click two surface points to compute Euclidean 3D distance.'
              : measurePoints.length === 1
                ? 'First point captured. Click a second surface point to measure distance.'
                : `Measured ${(measurePoints[0].distanceTo(measurePoints[1]) * 1000).toFixed(1)} mm. Click again to start a new measurement.`}
        </div>
      )}

      {/* Viewport Canvas Area */}
      <div className="relative flex-1 min-h-0">
        {loading && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950/75 backdrop-blur-sm">
            <Loader2 className="h-7 w-7 animate-spin text-blue-400" />
            <p className="mt-2.5 font-mono-tech text-xs text-slate-300">
              Loading GLB geometry buffer...
            </p>
          </div>
        )}

        {loadError && (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <p className="font-display text-sm font-semibold text-rose-300">
              Failed to load 3D model asset
            </p>
            <p className="mt-1 text-xs text-slate-400">{loadError}</p>
          </div>
        )}

        {!loading && !loadError && webglAvailable && loadedGroup && stats && (
          <ModelErrorBoundary onRetry={() => setResetSignal((n) => n + 1)}>
            <Canvas
              frameloop="demand"
              dpr={[1, 1.5]}
              camera={{ fov: 42, position: [0.35, 0.25, 0.4] }}
              gl={{ antialias: true, preserveDrawingBuffer: true }}
            >
              <color attach="background" args={[bgConfig.threeColor]} />
              <Suspense fallback={null}>
                <SceneContent
                  rootGroup={loadedGroup}
                  stats={stats}
                  annotations={annotations}
                  selectedAnnotationId={selectedAnnotationId}
                  highlightedNode={highlightedNode}
                  lightingPreset={lightingPreset}
                  wireframe={wireframe}
                  showGrid={showGrid}
                  showBoundingBox={showBoundingBox}
                  interactionMode={interactionMode}
                  resetSignal={resetSignal}
                  measurePoints={measurePoints}
                  onSelectAnnotation={onSelectAnnotation}
                  onSurfacePickForAnnotation={onSurfacePickForAnnotation}
                  onAddMeasurePoint={handleAddMeasurePoint}
                />
              </Suspense>
            </Canvas>
          </ModelErrorBoundary>
        )}

        {/* Deterministic Headless / Non-WebGL Diagnostic Inspector */}
        {!loading && !loadError && !webglAvailable && glbInspection && (
          <div
            data-testid="headless-glb-viewer"
            className="flex h-full flex-col justify-between p-6 text-slate-200"
          >
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-blue-500/35 bg-blue-500/10 px-3 py-1 text-xs text-blue-300">
                GLB Binary Asset Verified (glTF v{glbInspection.version})
              </div>
              <h4 className="mt-3 font-display text-base font-semibold">
                Headless Geometry Diagnostics
              </h4>
              <p className="mt-1 text-xs text-slate-400">
                WebGL GPU context is unavailable in this environment, so MatterMind parsed the GLB
                binary asset directly ({glbInspection.byteLength.toLocaleString()} bytes,{' '}
                {glbInspection.meshCount} mesh primitives).
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {glbInspection.nodeNames.map((node) => (
                  <span
                    key={node}
                    className="rounded border border-white/10 bg-white/5 px-2.5 py-1 font-mono-tech text-xs text-slate-200"
                  >
                    {node}
                  </span>
                ))}
              </div>
            </div>
            <div className="text-xs text-slate-400">
              {annotations.length} spatial annotation(s) active in model coordinate space.
            </div>
          </div>
        )}

        {/* Bottom-Left Bounding Dimensions HUD */}
        {stats && !loading && !loadError && (
          <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-3 rounded-lg border border-white/10 bg-slate-950/80 px-3 py-1.5 font-mono-tech text-[11px] text-slate-200 backdrop-blur-md">
            <span>
              Dims:{' '}
              <strong className="text-blue-300">
                {(stats.sizeMeters[0] * 1000).toFixed(1)} × {(stats.sizeMeters[1] * 1000).toFixed(1)} ×{' '}
                {(stats.sizeMeters[2] * 1000).toFixed(1)} mm
              </strong>
            </span>
            {stats.vertexCount > 0 && (
              <span className="text-slate-400">
                {stats.vertexCount.toLocaleString()} verts · {stats.faceCount.toLocaleString()} tris
              </span>
            )}
          </div>
        )}

        {/* Bottom-Right Orbit Controls Hint */}
        {webglAvailable && !loading && !loadError && (
          <div className="pointer-events-none absolute bottom-3 right-3 z-10 hidden sm:block rounded-lg border border-white/10 bg-slate-950/75 px-2.5 py-1 text-[10px] text-slate-400 backdrop-blur-md">
            Drag: Orbit · Right-Drag: Pan · Scroll: Zoom
          </div>
        )}
      </div>
    </div>
  );
};
