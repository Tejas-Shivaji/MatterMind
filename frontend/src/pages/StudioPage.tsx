import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  Box,
  Download,
  Image as ImageIcon,
  Layers,
  MapPin,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { StatusBadge } from '../components/ui/StatusBadge';
import { SkeletonBlock } from '../components/ui/Skeleton';
import { ObjectIntelligencePanel } from '../components/intelligence/ObjectIntelligencePanel';
import { api } from '../lib/api';
import { formatRelativeDate } from '../lib/format';
import { useAppStore, type LightingPreset, type ViewportBg } from '../store/useAppStore';
import type { Annotation, ProjectDetail } from '../types/api';
import type { InteractionMode, SurfacePickPayload } from '../components/viewer/StudioViewport';

const LazyStudioViewport = lazy(() =>
  import('../components/viewer/StudioViewport').then((m) => ({ default: m.StudioViewport })),
);

type InspectorTab = 'geometry' | 'annotations' | 'intelligence' | 'sources';

export const StudioPage: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const systemStatus = useAppStore((s) => s.systemStatus);
  const defaultLighting = useAppStore((s) => s.defaultLighting);
  const defaultBackground = useAppStore((s) => s.defaultBackground);
  const showGridByDefault = useAppStore((s) => s.showGridByDefault);
  const pushToast = useAppStore((s) => s.pushToast);

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<InspectorTab>('geometry');
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>(defaultLighting);
  const [backgroundPreset, setBackgroundPreset] = useState<ViewportBg>(defaultBackground);
  const [wireframe, setWireframe] = useState(false);
  const [showGrid, setShowGrid] = useState(showGridByDefault);
  const [showBoundingBox, setShowBoundingBox] = useState(true);
  const [interactionMode, setInteractionMode] = useState<InteractionMode>('orbit');
  const [highlightedNode, setHighlightedNode] = useState<string | null>(null);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);

  // Annotation form state (populated either from 3D surface click or manual coordinates)
  const [draftPin, setDraftPin] = useState<SurfacePickPayload | null>(null);
  const [pinLabel, setPinLabel] = useState('');
  const [pinDescription, setPinDescription] = useState('');
  const [pinCategory, setPinCategory] = useState('component');
  const [savingPin, setSavingPin] = useState(false);

  const [liveNodes, setLiveNodes] = useState<string[]>([]);
  const [liveDimsMm, setLiveDimsMm] = useState<[number, number, number] | null>(null);

  const fetchProject = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const data = await api.getProject(projectId);
      setProject(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load project.');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    fetchProject();
  }, [fetchProject]);

  const handleSurfacePick = (pick: SurfacePickPayload) => {
    setDraftPin(pick);
    setActiveTab('annotations');
    setInteractionMode('orbit');
    pushToast({
      type: 'info',
      title: 'Surface Coordinate Captured',
      description: `(${pick.x.toFixed(3)}, ${pick.y.toFixed(3)}, ${pick.z.toFixed(3)})`,
    });
  };

  const handleCreateAnnotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project || !pinLabel.trim()) return;
    const coords = draftPin || {
      x: 0,
      y: 0.02,
      z: 0,
      normal_x: 0,
      normal_y: 1,
      normal_z: 0,
      component_node: highlightedNode,
    };

    setSavingPin(true);
    try {
      const created = await api.createAnnotation(project.id, {
        label: pinLabel.trim(),
        description: pinDescription.trim(),
        category: pinCategory,
        component_node: coords.component_node,
        x: coords.x,
        y: coords.y,
        z: coords.z,
        normal_x: coords.normal_x,
        normal_y: coords.normal_y,
        normal_z: coords.normal_z,
      });
      setProject((prev) =>
        prev ? { ...prev, annotations: [...prev.annotations, created] } : prev,
      );
      setSelectedAnnotationId(created.id);
      setDraftPin(null);
      setPinLabel('');
      setPinDescription('');
      pushToast({ type: 'success', title: 'Spatial annotation saved' });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Failed to save annotation',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSavingPin(false);
    }
  };

  const handleDeleteAnnotation = async (annId: string) => {
    try {
      await api.deleteAnnotation(annId);
      setProject((prev) =>
        prev
          ? { ...prev, annotations: prev.annotations.filter((a) => a.id !== annId) }
          : prev,
      );
      if (selectedAnnotationId === annId) setSelectedAnnotationId(null);
      pushToast({ type: 'info', title: 'Annotation deleted' });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Delete failed',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const nodes = liveNodes.length > 0 ? liveNodes : project?.metadata_json.component_nodes || [];
  const dims = project?.metadata_json.dimensions_mm;

  return (
    <AppShell
      title={project?.name || '3D Reconstruction Studio'}
      subtitle={project?.category || 'Interactive Digital Twin Inspection'}
      actions={
        project?.has_model && (
          <div className="flex flex-wrap items-center gap-2">
            {(['glb', 'obj', 'ply'] as const).map((fmt) => (
              <a
                key={fmt}
                href={`/api/projects/${project.id}/export?format=${fmt}`}
                download
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/10"
              >
                <Download className="h-3.5 w-3.5 text-blue-400" />
                Export .{fmt.toUpperCase()}
              </a>
            ))}
          </div>
        )
      }
    >
      {loading && (
        <div className="mx-auto max-w-7xl grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <SkeletonBlock className="h-[560px] rounded-xl" />
          </div>
          <div className="lg:col-span-4 space-y-3">
            <SkeletonBlock className="h-12 rounded-xl" />
            <SkeletonBlock className="h-64 rounded-xl" />
          </div>
        </div>
      )}

      {!loading && error && (
        <div className="mx-auto max-w-xl mm-panel rounded-xl p-6 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-rose-400" />
          <p className="mt-3 text-sm font-semibold text-slate-100">{error}</p>
          <Link
            to="/library"
            className="mt-4 inline-block rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
          >
            Back to Asset Library
          </Link>
        </div>
      )}

      {!loading && !error && project && (
        <div className="mx-auto max-w-7xl space-y-4">
          {/* Honest Provenance Banner */}
          {project.is_demo && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
              <div className="flex items-center gap-2">
                <Box className="h-4 w-4 text-amber-300 shrink-0" />
                <span>
                  <strong>DEMO SAMPLE ASSET:</strong> This 3D model is a pre-built reference CAD
                  asset for evaluating the studio and annotation tools—not reconstructed from
                  uploaded photographs.
                </span>
              </div>
              <StatusBadge status={project.status} isDemo compact />
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left 8 Cols: 3D Viewport */}
            <div className="lg:col-span-8 space-y-3">
              {project.model_url ? (
                <Suspense fallback={<SkeletonBlock className="h-[560px] rounded-xl" />}>
                  <LazyStudioViewport
                    modelUrl={project.model_url}
                    annotations={project.annotations}
                    selectedAnnotationId={selectedAnnotationId}
                    highlightedNode={highlightedNode}
                    lightingPreset={lightingPreset}
                    backgroundPreset={backgroundPreset}
                    wireframe={wireframe}
                    showGrid={showGrid}
                    showBoundingBox={showBoundingBox}
                    interactionMode={interactionMode}
                    onChangeLighting={setLightingPreset}
                    onChangeBackground={setBackgroundPreset}
                    onToggleWireframe={() => setWireframe((w) => !w)}
                    onToggleGrid={() => setShowGrid((g) => !g)}
                    onToggleBoundingBox={() => setShowBoundingBox((b) => !b)}
                    onChangeMode={setInteractionMode}
                    onSelectAnnotation={(ann: Annotation) => {
                      setSelectedAnnotationId(ann.id);
                      setActiveTab('annotations');
                    }}
                    onSurfacePickForAnnotation={handleSurfacePick}
                    onModelStatsLoaded={(s) => {
                      setLiveNodes(s.nodeNames);
                      setLiveDimsMm([
                        Number((s.sizeMeters[0] * 1000).toFixed(1)),
                        Number((s.sizeMeters[1] * 1000).toFixed(1)),
                        Number((s.sizeMeters[2] * 1000).toFixed(1)),
                      ]);
                    }}
                  />
                </Suspense>
              ) : (
                <div className="mm-panel flex h-[480px] flex-col items-center justify-center rounded-xl p-6 text-center">
                  <Box className="h-10 w-10 text-slate-500" />
                  <h3 className="mt-3 font-display text-base font-semibold text-slate-100">
                    No 3D Mesh Available Yet
                  </h3>
                  <p className="mt-1 max-w-md text-xs text-slate-400">
                    This project does not have a reconstructed GLB mesh yet. Return to the scan
                    pipeline to run photogrammetry or attach a labeled demo sample.
                  </p>
                  <Link
                    to={`/scan/${project.id}`}
                    className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
                  >
                    Open Scan Pipeline
                  </Link>
                </div>
              )}
            </div>

            {/* Right 4 Cols: Inspector Tabs */}
            <div className="lg:col-span-4 flex flex-col gap-3">
              <div className="mm-panel grid grid-cols-4 gap-1 rounded-xl p-1">
                {(
                  [
                    ['geometry', 'Mesh', Layers],
                    ['annotations', `Pins (${project.annotations.length})`, MapPin],
                    ['intelligence', 'AI', Sparkles],
                    ['sources', `Photos (${project.images.length})`, ImageIcon],
                  ] as const
                ).map(([tabKey, label, Icon]) => (
                  <button
                    key={tabKey}
                    type="button"
                    onClick={() => setActiveTab(tabKey)}
                    className={`flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-medium transition ${
                      activeTab === tabKey
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:bg-white/5 hover:text-slate-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                ))}
              </div>

              {/* Tab 1: Geometry & Components */}
              {activeTab === 'geometry' && (
                <div className="mm-panel rounded-xl p-4 space-y-4">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-slate-100">
                      Object Metadata &amp; Bounds
                    </h3>
                    <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                      {project.description}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-lg border border-white/10 bg-slate-950/60 p-2.5">
                      <div className="text-slate-400">Width (X)</div>
                      <div className="mt-0.5 font-mono-tech font-semibold text-slate-100">
                        {liveDimsMm?.[0] ?? dims?.width_x ?? '—'} mm
                      </div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-slate-950/60 p-2.5">
                      <div className="text-slate-400">Height (Y)</div>
                      <div className="mt-0.5 font-mono-tech font-semibold text-slate-100">
                        {liveDimsMm?.[1] ?? dims?.height_y ?? '—'} mm
                      </div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-slate-950/60 p-2.5">
                      <div className="text-slate-400">Depth (Z)</div>
                      <div className="mt-0.5 font-mono-tech font-semibold text-slate-100">
                        {liveDimsMm?.[2] ?? dims?.depth_z ?? '—'} mm
                      </div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-slate-950/60 p-2.5">
                      <div className="text-slate-400">Topology</div>
                      <div className="mt-0.5 font-mono-tech font-semibold text-slate-100">
                        {project.metadata_json.face_count?.toLocaleString() ?? '—'} tris
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold text-slate-200">
                        Mesh Component Nodes ({nodes.length})
                      </span>
                      {highlightedNode && (
                        <button
                          type="button"
                          onClick={() => setHighlightedNode(null)}
                          className="text-[11px] text-blue-400 hover:underline"
                        >
                          Clear Highlight
                        </button>
                      )}
                    </div>
                    <div className="space-y-1.5 max-h-60 overflow-y-auto">
                      {nodes.map((node) => (
                        <button
                          key={node}
                          type="button"
                          onClick={() =>
                            setHighlightedNode((prev) => (prev === node ? null : node))
                          }
                          className={`w-full flex items-center justify-between rounded-lg border px-3 py-2 text-left font-mono-tech text-xs transition ${
                            highlightedNode === node
                              ? 'border-blue-400 bg-blue-500/15 text-blue-200'
                              : 'border-white/10 bg-slate-950/50 text-slate-300 hover:border-white/20'
                          }`}
                        >
                          <span className="truncate">{node}</span>
                          <span className="text-[10px] text-slate-400">
                            {highlightedNode === node ? 'Highlighted' : 'Highlight'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 2: Spatial Annotations */}
              {activeTab === 'annotations' && (
                <div className="mm-panel rounded-xl p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-semibold text-slate-100">
                      Spatial Annotations
                    </h3>
                    <button
                      type="button"
                      onClick={() => setInteractionMode('annotate')}
                      className="inline-flex items-center gap-1 rounded-md border border-violet-400/40 bg-violet-500/15 px-2.5 py-1 text-[11px] font-medium text-violet-200 hover:bg-violet-500/25"
                    >
                      <Plus className="h-3 w-3" />
                      Pick 3D Surface
                    </button>
                  </div>

                  {/* Create Annotation Form */}
                  <form
                    onSubmit={handleCreateAnnotation}
                    className="rounded-lg border border-white/10 bg-slate-950/60 p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>New Pin (Model-Space Coordinates)</span>
                      {draftPin && (
                        <span className="font-mono-tech text-violet-300">
                          [{draftPin.x.toFixed(3)}, {draftPin.y.toFixed(3)}, {draftPin.z.toFixed(3)}]
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      required
                      value={pinLabel}
                      onChange={(e) => setPinLabel(e.target.value)}
                      placeholder="Annotation label (e.g., Flange Bolt Boss)"
                      className="w-full rounded-md border border-white/10 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                    />
                    <textarea
                      rows={2}
                      value={pinDescription}
                      onChange={(e) => setPinDescription(e.target.value)}
                      placeholder="Inspection notes or tolerance observation..."
                      className="w-full rounded-md border border-white/10 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <select
                        value={pinCategory}
                        onChange={(e) => setPinCategory(e.target.value)}
                        className="rounded-md border border-white/10 bg-slate-900 px-2 py-1 text-xs text-slate-200"
                      >
                        <option value="component">Component</option>
                        <option value="fastener">Fastener</option>
                        <option value="measurement">Measurement</option>
                        <option value="defect">Surface Note</option>
                      </select>
                      <button
                        type="submit"
                        disabled={savingPin || !pinLabel.trim()}
                        className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                      >
                        {savingPin ? 'Saving...' : 'Save Pin'}
                      </button>
                    </div>
                  </form>

                  {/* Annotation List */}
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {project.annotations.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        No annotations placed yet. Click "Pick 3D Surface" or save a pin above.
                      </p>
                    ) : (
                      project.annotations.map((ann, idx) => (
                        <div
                          key={ann.id}
                          onClick={() => {
                            setSelectedAnnotationId(ann.id);
                            if (ann.component_node) setHighlightedNode(ann.component_node);
                          }}
                          className={`cursor-pointer rounded-lg border p-3 text-xs transition ${
                            selectedAnnotationId === ann.id
                              ? 'border-violet-400/60 bg-violet-950/25'
                              : 'border-white/10 bg-slate-950/50 hover:border-white/20'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="font-semibold text-slate-100">
                                {idx + 1}. {ann.label}
                              </span>
                              <span className="ml-2 rounded bg-white/5 px-1.5 py-0.5 font-mono-tech text-[10px] uppercase text-slate-400">
                                {ann.category}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                handleDeleteAnnotation(ann.id);
                              }}
                              aria-label={`Delete annotation ${ann.label}`}
                              className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          {ann.description && (
                            <p className="mt-1 text-slate-400">{ann.description}</p>
                          )}
                          <p className="mt-1.5 font-mono-tech text-[10px] text-blue-300">
                            XYZ: ({ann.x.toFixed(3)}, {ann.y.toFixed(3)}, {ann.z.toFixed(3)})
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* Tab 3: Object Intelligence */}
              {activeTab === 'intelligence' && (
                <ObjectIntelligencePanel
                  project={project}
                  geminiConfigured={systemStatus?.gemini_configured ?? false}
                  onAnalysisSaved={fetchProject}
                />
              )}

              {/* Tab 4: Source Photos & Jobs */}
              {activeTab === 'sources' && (
                <div className="mm-panel rounded-xl p-4 space-y-4">
                  <h3 className="font-display text-sm font-semibold text-slate-100">
                    Source Views &amp; Pipeline History
                  </h3>
                  <div className="grid grid-cols-2 gap-2">
                    {project.images.map((img) => (
                      <div
                        key={img.id}
                        className="overflow-hidden rounded-lg border border-white/10 bg-slate-950"
                      >
                        <img
                          src={img.thumbnail_url}
                          alt={img.original_filename}
                          className="h-24 w-full object-cover"
                        />
                        <div className="p-1.5 font-mono-tech text-[10px] text-slate-400 truncate">
                          {img.original_filename}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="border-t border-white/10 pt-3 space-y-2">
                    <p className="text-xs font-semibold text-slate-200">Processing History</p>
                    {project.jobs.map((job) => (
                      <div
                        key={job.id}
                        className="rounded-lg border border-white/10 bg-slate-950/60 p-2.5 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono-tech text-[11px] text-slate-300">
                            {job.engine_name}
                          </span>
                          <StatusBadge status={job.status} compact />
                        </div>
                        <p className="text-[11px] text-slate-400">
                          {formatRelativeDate(job.created_at)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
