import React, { Suspense, useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Box, Loader2, Rotate3d } from 'lucide-react';
import { inspectGlbBuffer, isWebGLSupported, type GlbHeaderInspection } from '../../lib/glbInspector';
import { StudioEnvironmentRig } from './StudioEnvironmentRig';
import { ModelErrorBoundary } from './ModelErrorBoundary';

const RotatingSampleMesh: React.FC<{ group: THREE.Group }> = ({ group }) => {
  return <primitive object={group} />;
};

export const HeroModelShowcase: React.FC = () => {
  const [group, setGroup] = useState<THREE.Group | null>(null);
  const [inspection, setInspection] = useState<GlbHeaderInspection | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const webglSupported = useMemo(() => isWebGLSupported(), []);

  useEffect(() => {
    let cancelled = false;
    const loadSample = async () => {
      try {
        const res = await fetch('/api/samples/turbine/model.glb');
        if (!res.ok) throw new Error(`Sample GLB fetch returned ${res.status}`);
        const buf = await res.arrayBuffer();
        const parsed = inspectGlbBuffer(buf);
        if (cancelled) return;
        setInspection(parsed);

        if (!webglSupported) {
          setLoading(false);
          return;
        }

        const loader = new GLTFLoader();
        loader.parse(
          buf,
          '',
          (gltf) => {
            if (cancelled) return;
            const root = gltf.scene;
            const box = new THREE.Box3().setFromObject(root);
            const center = new THREE.Vector3();
            box.getCenter(center);
            root.position.sub(center);
            setGroup(root);
            setLoading(false);
          },
          () => {
            if (!cancelled) {
              setError('Could not initialize 3D mesh');
              setLoading(false);
            }
          },
        );
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Sample showcase unavailable');
          setLoading(false);
        }
      }
    };
    loadSample();
    return () => {
      cancelled = true;
    };
  }, [webglSupported]);

  return (
    <div className="mm-panel relative h-[380px] sm:h-[430px] w-full overflow-hidden rounded-2xl border border-blue-500/20 bg-gradient-to-b from-[#0D1322] to-[#080B10]">
      <div className="absolute left-3.5 top-3.5 z-10 flex items-center gap-2 rounded-full border border-amber-400/35 bg-amber-500/12 px-2.5 py-1 text-[10px] font-mono-tech uppercase tracking-wider text-amber-300 backdrop-blur">
        <Box className="h-3 w-3" />
        Reference Sample GLB
      </div>
      <div className="absolute right-3.5 top-3.5 z-10 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-slate-950/75 px-2.5 py-1 text-[10px] text-slate-300 backdrop-blur">
        <Rotate3d className="h-3 w-3 text-blue-400" />
        Interactive 3D
      </div>

      {loading && (
        <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="h-6 w-6 animate-spin text-blue-400" />
          <span>Loading live sample digital twin...</span>
        </div>
      )}

      {!loading && error && (
        <div className="flex h-full flex-col items-center justify-center px-6 text-center">
          <p className="text-xs text-slate-400">
            Start the MatterMind backend to stream the interactive 3D turbine GLB sample.
          </p>
        </div>
      )}

      {!loading && !error && webglSupported && group && (
        <ModelErrorBoundary>
          <Canvas dpr={[1, 2]} camera={{ position: [0.24, 0.18, 0.28], fov: 40 }}>
            <StudioEnvironmentRig preset="key_rim" />
            <OrbitControls enablePan={false} autoRotate autoRotateSpeed={1.25} />
            <Suspense fallback={null}>
              <RotatingSampleMesh group={group} />
            </Suspense>
          </Canvas>
        </ModelErrorBoundary>
      )}

      {!loading && !error && !webglSupported && inspection && (
        <div className="flex h-full flex-col items-center justify-center p-6 text-center">
          <p className="font-display text-sm font-semibold text-slate-100">
            Precision Micro-Turbine Rotor Assembly
          </p>
          <p className="mt-1 font-mono-tech text-xs text-blue-300">
            Verified glTF v{inspection.version} · {inspection.meshCount} sub-meshes ·{' '}
            {(inspection.byteLength / 1024).toFixed(1)} KB
          </p>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between border-t border-white/10 bg-slate-950/75 px-4 py-2.5 text-xs backdrop-blur-md">
        <span className="font-medium text-slate-200">Micro-Turbine Rotor Assembly</span>
        <span className="font-mono-tech text-[11px] text-slate-400">
          {inspection ? `${inspection.meshCount} CAD components · GLB` : 'GLB Format'}
        </span>
      </div>
    </div>
  );
};
