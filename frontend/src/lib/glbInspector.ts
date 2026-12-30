export interface GlbHeaderInspection {
  validGlb: boolean;
  version: number;
  byteLength: number;
  nodeNames: string[];
  meshCount: number;
  materialCount: number;
}

/**
 * Lightweight binary GLB (glTF 2.0) parser for diagnostics and headless/non-WebGL verification.
 */
export function inspectGlbBuffer(buffer: ArrayBuffer): GlbHeaderInspection {
  if (buffer.byteLength < 20) {
    throw new Error('GLB payload is smaller than 20 bytes.');
  }
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  // 0x46546C67 === 'glTF' in little-endian
  if (magic !== 0x46546c67) {
    throw new Error('Invalid GLB binary header (expected glTF magic bytes).');
  }
  const version = view.getUint32(4, true);
  const totalLength = view.getUint32(8, true);
  const jsonChunkLength = view.getUint32(12, true);
  const jsonChunkType = view.getUint32(16, true);
  if (jsonChunkType !== 0x4e4f534a) {
    throw new Error('Missing glTF JSON chunk.');
  }

  const jsonBytes = new Uint8Array(buffer, 20, Math.min(jsonChunkLength, buffer.byteLength - 20));
  const jsonText = new TextDecoder().decode(jsonBytes);
  const gltf = JSON.parse(jsonText) as {
    nodes?: Array<{ name?: string }>;
    meshes?: unknown[];
    materials?: unknown[];
  };

  const nodeNames = (gltf.nodes || [])
    .map((n) => n.name)
    .filter((name): name is string => Boolean(name));

  return {
    validGlb: true,
    version,
    byteLength: totalLength,
    nodeNames,
    meshCount: (gltf.meshes || []).length,
    materialCount: (gltf.materials || []).length,
  };
}

let cachedWebGL: boolean | null = null;

export function isWebGLSupported(): boolean {
  if (cachedWebGL !== null) return cachedWebGL;
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    cachedWebGL = false;
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('experimental-webgl');
    cachedWebGL = Boolean(gl);
  } catch {
    cachedWebGL = false;
  }
  return cachedWebGL;
}
