import React, { useEffect } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { LightingPreset } from '../../store/useAppStore';

interface StudioEnvironmentRigProps {
  preset: LightingPreset;
}

export const StudioEnvironmentRig: React.FC<StudioEnvironmentRigProps> = ({ preset }) => {
  const { gl, scene } = useThree();

  // Offline-safe procedural IBL using RoomEnvironment (zero external CDN HDR fetches)
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const renderTarget = pmrem.fromScene(roomEnv, 0.04);
    const previousEnv = scene.environment;
    scene.environment = renderTarget.texture;
    return () => {
      scene.environment = previousEnv;
      renderTarget.dispose();
      roomEnv.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);

  if (preset === 'key_rim') {
    return (
      <>
        <ambientLight intensity={0.35} />
        <directionalLight position={[4, 6, 4]} intensity={1.7} color="#ffffff" castShadow />
        <directionalLight position={[-5, 3, -4]} intensity={1.25} color="#60a5fa" />
        <pointLight position={[0, -3, 2]} intensity={0.45} color="#8b5cf6" />
      </>
    );
  }

  if (preset === 'high_contrast') {
    return (
      <>
        <ambientLight intensity={0.2} />
        <directionalLight position={[5, 8, 2]} intensity={2.2} color="#f8fafc" />
        <directionalLight position={[-4, -2, -5]} intensity={0.95} color="#38bdf8" />
      </>
    );
  }

  if (preset === 'warm_inspection') {
    return (
      <>
        <ambientLight intensity={0.5} color="#fff7ed" />
        <directionalLight position={[3, 6, 5]} intensity={1.55} color="#fde68a" />
        <directionalLight position={[-4, 4, -3]} intensity={0.8} color="#93c5fd" />
      </>
    );
  }

  // studio (default)
  return (
    <>
      <ambientLight intensity={0.48} />
      <hemisphereLight args={['#dbeafe', '#1e293b', 0.65]} />
      <directionalLight position={[3.5, 5.5, 4.5]} intensity={1.35} color="#ffffff" />
      <directionalLight position={[-4, 2, -4]} intensity={0.6} color="#a78bfa" />
    </>
  );
};
