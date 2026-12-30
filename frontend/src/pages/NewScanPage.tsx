import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Box,
  CheckCircle2,
  Cpu,
  ImagePlus,
  Loader2,
  Play,
  ShieldAlert,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { StatusBadge } from '../components/ui/StatusBadge';
import { api } from '../lib/api';
import { formatBytes } from '../lib/format';
import { useAppStore } from '../store/useAppStore';
import type { ProjectImage, ProjectReadinessReport, ReconstructionJob } from '../types/api';

const CATEGORIES = [
  'General Engineering',
  'Aerospace & Turbomachinery',
  'Mechanical Transmission',
  'Consumer Hardware',
  'Industrial Tooling',
  'Cultural & Artifact Archival',
];

const WORKFLOW_STEPS = [
  'Project Details',
  'Upload Photos',
  'Validate Files',
  'Image Gallery',
  'Readiness Check',
  'Start Engine',
  'Job Progress',
];

export const NewScanPage: React.FC = () => {
  const { projectId: routeProjectId } = useParams<{ projectId?: string }>();
  const navigate = useNavigate();
  const pushToast = useAppStore((s) => s.pushToast);
  const systemStatus = useAppStore((s) => s.systemStatus);

  const [projectId, setProjectId] = useState<string | null>(routeProjectId || null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [creating, setCreating] = useState(false);

  const [images, setImages] = useState<ProjectImage[]>([]);
  const [readiness, setReadiness] = useState<ProjectReadinessReport | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [qualityPreset, setQualityPreset] = useState<'fast' | 'balanced' | 'high'>('balanced');
  const [sampleKey, setSampleKey] = useState<'turbine' | 'gearbox'>('turbine');
  const [activeJob, setActiveJob] = useState<ReconstructionJob | null>(null);
  const [submittingJob, setSubmittingJob] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!routeProjectId) return;
    setProjectId(routeProjectId);
    api
      .getProject(routeProjectId)
      .then((proj) => {
        setName(proj.name);
        setDescription(proj.description);
        setCategory(proj.category);
        setImages(proj.images || []);
        if ((proj.jobs || []).length > 0) {
          setActiveJob(proj.jobs[0]);
        }
        return api.getProjectImages(routeProjectId);
      })
      .then((res) => {
        setImages(res.images || []);
        setReadiness(res.readiness || null);
      })
      .catch(() => {
        pushToast({ type: 'error', title: 'Project not found' });
      });
  }, [routeProjectId, pushToast]);

  // Poll active job while queued/validating/processing
  useEffect(() => {
    if (!activeJob) return;
    if (activeJob.status === 'completed' || activeJob.status === 'failed') return;

    const timer = setInterval(async () => {
      try {
        const updated = await api.getJobStatus(activeJob.id);
        setActiveJob(updated);
      } catch {
        // ignore transient poll error
      }
    }, 900);
    return () => clearInterval(timer);
  }, [activeJob]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      pushToast({ type: 'warning', title: 'Enter a project name (at least 2 characters).' });
      return;
    }
    setCreating(true);
    try {
      const created = await api.createProject({
        name: name.trim(),
        description: description.trim(),
        category,
      });
      setProjectId(created.id);
      const imgRes = await api.getProjectImages(created.id);
      setImages(imgRes.images);
      setReadiness(imgRes.readiness);
      pushToast({ type: 'success', title: 'Scan project created', description: created.name });
      navigate(`/scan/${created.id}`, { replace: true });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Could not create project',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setCreating(false);
    }
  };

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    if (!projectId) return;
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setUploading(true);
    setUploadPct(0);
    setUploadError(null);

    try {
      const res = await api.uploadProjectImagesWithProgress(projectId, files, (pct) => {
        setUploadPct(pct);
      });
      setImages(res.images);
      setReadiness(res.readiness);
      pushToast({
        type: 'success',
        title: `Validated ${files.length} photograph(s)`,
        description: `Readiness score: ${res.readiness.readiness_score}/100`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Image validation failed.';
      setUploadError(msg);
      pushToast({ type: 'error', title: 'Upload Rejected', description: msg });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDeleteImage = async (imageId: string) => {
    if (!projectId) return;
    try {
      const res = await api.deleteProjectImage(projectId, imageId);
      setImages(res.images);
      setReadiness(res.readiness);
      pushToast({ type: 'info', title: 'Image removed from capture set' });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Failed to remove image',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleStartJob = async (mode: 'photogrammetry' | 'sample_demo') => {
    if (!projectId) return;
    setSubmittingJob(true);
    try {
      const job = await api.startReconstruction(projectId, {
        mode,
        sample_asset_key: sampleKey,
        quality_preset: qualityPreset,
      });
      // Immediately fetch once in case background task completed synchronously in fast mode
      const fresh = await api.getJobStatus(job.id);
      setActiveJob(fresh);
      if (fresh.status === 'completed') {
        pushToast({ type: 'success', title: '3D Model Ready in Studio' });
      } else if (fresh.status === 'failed') {
        pushToast({
          type: 'warning',
          title: 'Reconstruction Stopped',
          description: fresh.error || 'Engine check failed.',
        });
      }
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Failed to start job',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmittingJob(false);
    }
  };

  const currentStepIndex = !projectId
    ? 0
    : activeJob
      ? 6
      : readiness?.ready_for_reconstruction
        ? 5
        : images.length > 0
          ? 3
          : 1;

  const engineAvailable = systemStatus?.reconstruction_engine.available ?? false;

  return (
    <AppShell
      title="New Object Scan Pipeline"
      subtitle="Guided multi-view photo validation, readiness scoring, and 3D reconstruction."
    >
      <div className="mx-auto max-w-6xl space-y-6">
        {/* 7-Step Stepper Header */}
        <div className="mm-panel rounded-xl p-4 overflow-x-auto">
          <div className="flex items-center justify-between gap-2 min-w-[680px]">
            {WORKFLOW_STEPS.map((label, idx) => {
              const done = idx < currentStepIndex || (idx === 6 && activeJob?.status === 'completed');
              const active = idx === currentStepIndex;
              return (
                <div key={label} className="flex items-center gap-2">
                  <div
                    className={`flex h-6 w-6 items-center justify-center rounded-full font-mono-tech text-[11px] font-semibold ${
                      done
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : active
                          ? 'bg-blue-600 text-white'
                          : 'bg-white/5 text-slate-400 border border-white/10'
                    }`}
                  >
                    {idx + 1}
                  </div>
                  <span
                    className={`text-xs whitespace-nowrap ${
                      active ? 'font-semibold text-white' : done ? 'text-emerald-300' : 'text-slate-400'
                    }`}
                  >
                    {label}
                  </span>
                  {idx < WORKFLOW_STEPS.length - 1 && (
                    <div className="mx-1 h-px w-5 bg-white/10" />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Step 1: Project Details */}
        <section className="mm-panel rounded-xl p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-100">
              Step 1 · Project Details
            </h2>
            {projectId && (
              <span className="font-mono-tech text-[11px] text-emerald-400">
                Project ID: {projectId.slice(0, 8)}...
              </span>
            )}
          </div>

          <form onSubmit={handleCreateProject} className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Object / Scan Name *
              </label>
              <input
                type="text"
                required
                disabled={Boolean(projectId)}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., CNC Aluminum Valve Housing"
                className="w-full rounded-lg border border-white/10 bg-slate-950/75 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500/60 focus:outline-none disabled:opacity-65"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Engineering Category
              </label>
              <select
                disabled={Boolean(projectId)}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-slate-950/75 px-3 py-2 text-sm text-slate-100 focus:border-blue-500/60 focus:outline-none disabled:opacity-65"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c} className="bg-slate-900">
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Capture Notes / Object Description
              </label>
              <textarea
                rows={2}
                disabled={Boolean(projectId)}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe lighting conditions, camera distance, or target inspection goals..."
                className="w-full rounded-lg border border-white/10 bg-slate-950/75 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500/60 focus:outline-none disabled:opacity-65"
              />
            </div>

            {!projectId && (
              <div className="sm:col-span-2 flex justify-end">
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-60"
                >
                  {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
                  Create Scan Project &amp; Continue
                </button>
              </div>
            )}
          </form>
        </section>

        {/* Steps 2 - 5: Upload, Validate, Gallery & Readiness */}
        {projectId && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-6">
              {/* Step 2: Drag & Drop Upload */}
              <section className="mm-panel rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-semibold text-slate-100">
                    Steps 2–3 · Upload &amp; Validate Photographs
                  </h2>
                  <span className="font-mono-tech text-[11px] text-slate-400">
                    JPEG / PNG / WEBP · Min 3 photos
                  </span>
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    if (e.dataTransfer.files?.length) {
                      handleFilesSelected(e.dataTransfer.files);
                    }
                  }}
                  className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-7 text-center transition ${
                    dragActive
                      ? 'border-blue-400 bg-blue-500/10'
                      : 'border-white/15 bg-slate-950/50 hover:border-blue-500/40'
                  }`}
                >
                  <UploadCloud className="h-8 w-8 text-blue-400" />
                  <p className="mt-2 text-sm font-medium text-slate-200">
                    Drag and drop multi-angle object photos here
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Each upload runs magic-byte security checks, Pillow integrity, and OpenCV sharpness/ORB scoring.
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    onChange={(e) => e.target.files && handleFilesSelected(e.target.files)}
                    className="sr-only"
                    id="mm-photo-upload"
                  />
                  <label
                    htmlFor="mm-photo-upload"
                    className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white/10 px-4 py-2 text-xs font-semibold text-slate-100 transition hover:bg-white/15"
                  >
                    <ImagePlus className="h-4 w-4" />
                    Select Photographs
                  </label>
                </div>

                {uploading && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between font-mono-tech text-xs text-blue-300">
                      <span>Uploading &amp; running OpenCV inspection...</span>
                      <span>{uploadPct}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full bg-blue-500 transition-all"
                        style={{ width: `${uploadPct}%` }}
                      />
                    </div>
                  </div>
                )}

                {uploadError && (
                  <div className="flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-950/25 p-3 text-xs text-rose-200">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                    <span>{uploadError}</span>
                  </div>
                )}
              </section>

              {/* Step 4: Validated Image Gallery */}
              <section className="mm-panel rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-semibold text-slate-100">
                    Step 4 · Validated Image Gallery ({images.length})
                  </h2>
                </div>

                {images.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No photographs uploaded yet. Upload 3+ overlapping views to preview sharpness and ORB keypoints.
                  </p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                    {images.map((img) => {
                      const sharp = img.quality_metrics.sharpness_score ?? 0;
                      const kps = img.quality_metrics.orb_keypoints ?? 0;
                      const grade = img.quality_metrics.quality_grade ?? 'good';
                      return (
                        <div
                          key={img.id}
                          className="group overflow-hidden rounded-lg border border-white/10 bg-slate-950/75"
                        >
                          <div className="relative h-28 bg-slate-900">
                            <img
                              src={img.thumbnail_url}
                              alt={img.original_filename}
                              className="h-full w-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => handleDeleteImage(img.id)}
                              title={`Remove ${img.original_filename}`}
                              aria-label={`Remove ${img.original_filename}`}
                              className="absolute right-1.5 top-1.5 rounded-md bg-slate-950/85 p-1 text-slate-300 hover:bg-rose-600 hover:text-white"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="p-2.5 text-[11px] space-y-1">
                            <p className="truncate font-medium text-slate-200">
                              {img.original_filename}
                            </p>
                            <div className="flex items-center justify-between font-mono-tech text-slate-400">
                              <span>{img.width}×{img.height}</span>
                              <span>{formatBytes(img.file_size_bytes)}</span>
                            </div>
                            <div className="flex items-center justify-between pt-0.5 font-mono-tech">
                              <span className="text-blue-300">Sharp {sharp}</span>
                              <span className="text-violet-300">{kps} ORB</span>
                              <span className="uppercase text-emerald-300">{grade}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* Steps 5 - 7: Readiness, Start Reconstruction, Job Progress */}
            <div className="lg:col-span-5 space-y-6">
              {/* Step 5: Readiness */}
              <section className="mm-panel rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-semibold text-slate-100">
                    Step 5 · Reconstruction Readiness
                  </h2>
                  <span className="font-mono-tech text-sm font-bold text-blue-300">
                    {readiness?.readiness_score ?? 0}/100
                  </span>
                </div>

                {readiness && (
                  <>
                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <div className="rounded-lg border border-white/10 bg-slate-950/60 p-2.5">
                        <div className="text-slate-400">Photo Count</div>
                        <div className="mt-1 font-mono-tech font-semibold text-slate-100">
                          {readiness.image_count} / {readiness.recommended_images} rec.
                        </div>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-slate-950/60 p-2.5">
                        <div className="text-slate-400">Feature Overlap</div>
                        <div className="mt-1 font-mono-tech font-semibold text-slate-100">
                          {readiness.feature_overlap_score}%
                        </div>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-slate-950/60 p-2.5">
                        <div className="text-slate-400">Avg Sharpness</div>
                        <div className="mt-1 font-mono-tech font-semibold text-slate-100">
                          {readiness.average_sharpness}
                        </div>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-slate-950/60 p-2.5">
                        <div className="text-slate-400">Avg Keypoints</div>
                        <div className="mt-1 font-mono-tech font-semibold text-slate-100">
                          {readiness.average_keypoints} ORB
                        </div>
                      </div>
                    </div>

                    {readiness.issues.length > 0 && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-200 space-y-1">
                        {readiness.issues.map((issue, i) => (
                          <p key={i} className="flex items-start gap-1.5">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                            <span>{issue}</span>
                          </p>
                        ))}
                      </div>
                    )}

                    {readiness.ready_for_reconstruction && (
                      <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-3 text-xs text-emerald-200">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                        <span>Image capture set passes minimum photogrammetry validation gates.</span>
                      </div>
                    )}
                  </>
                )}
              </section>

              {/* Step 6: Start Reconstruction */}
              <section className="mm-panel rounded-xl p-5 space-y-4">
                <h2 className="font-display text-base font-semibold text-slate-100">
                  Step 6 · Start 3D Reconstruction
                </h2>

                <div className="rounded-lg border border-white/10 bg-slate-950/60 p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
                      <Cpu className="h-3.5 w-3.5 text-blue-400" />
                      COLMAP Photogrammetry Engine
                    </span>
                    <span
                      className={`font-mono-tech text-[11px] ${
                        engineAvailable ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {engineAvailable ? 'AVAILABLE' : 'NOT INSTALLED'}
                    </span>
                  </div>
                  {!engineAvailable && (
                    <p className="text-slate-400 leading-relaxed">
                      COLMAP is not installed on this host. Attempting photogrammetry will fail
                      explicitly with dependency diagnostics—or attach a clearly labeled{' '}
                      <strong className="text-amber-300">Demo Sample</strong> asset below to test
                      the 3D Studio.
                    </p>
                  )}
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <label className="text-slate-300">Quality Preset</label>
                    <select
                      value={qualityPreset}
                      onChange={(e) => setQualityPreset(e.target.value as 'fast' | 'balanced' | 'high')}
                      className="rounded-md border border-white/10 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
                    >
                      <option value="fast">Fast Preview</option>
                      <option value="balanced">Balanced SfM</option>
                      <option value="high">High Feature Density</option>
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleStartJob('photogrammetry')}
                    disabled={submittingJob}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-55"
                  >
                    {submittingJob ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                    Run COLMAP Photogrammetry
                  </button>

                  <div className="border-t border-white/10 pt-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-300">Demo Sample Model</span>
                      <select
                        aria-label="Sample 3D model selection"
                        value={sampleKey}
                        onChange={(e) => setSampleKey(e.target.value as 'turbine' | 'gearbox')}
                        className="rounded-md border border-white/10 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
                      >
                        <option value="turbine">Micro-Turbine Assembly (Demo)</option>
                        <option value="gearbox">Planetary Gear Carrier (Demo)</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleStartJob('sample_demo')}
                      disabled={submittingJob}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-amber-400/35 bg-amber-500/12 px-4 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-55"
                    >
                      <Box className="h-4 w-4" />
                      Attach Labeled Demo Sample Asset
                    </button>
                  </div>
                </div>
              </section>

              {/* Step 7: Processing Progress */}
              {activeJob && (
                <section className="mm-panel rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-base font-semibold text-slate-100">
                      Step 7 · Processing Status
                    </h2>
                    <StatusBadge
                      status={activeJob.status}
                      isDemo={activeJob.mode === 'sample_demo'}
                      compact
                    />
                  </div>

                  <div>
                    <div className="flex justify-between font-mono-tech text-xs text-slate-300 mb-1">
                      <span>Stage: {activeJob.stage}</span>
                      <span>{Math.round(activeJob.progress)}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full transition-all ${
                          activeJob.status === 'failed'
                            ? 'bg-rose-500'
                            : activeJob.status === 'completed'
                              ? 'bg-emerald-500'
                              : 'bg-blue-500'
                        }`}
                        style={{ width: `${Math.max(8, activeJob.progress)}%` }}
                      />
                    </div>
                  </div>

                  {activeJob.error && (
                    <div className="rounded-lg border border-rose-500/30 bg-rose-950/25 p-3 text-xs text-rose-200">
                      <p className="font-semibold">
                        {activeJob.error_code || 'PIPELINE_ERROR'}
                      </p>
                      <p className="mt-1 leading-relaxed">{activeJob.error}</p>
                    </div>
                  )}

                  {activeJob.logs_json.length > 0 && (
                    <div className="max-h-36 overflow-y-auto rounded-lg border border-white/10 bg-slate-950/80 p-2.5 font-mono-tech text-[11px] text-slate-300 space-y-1">
                      {activeJob.logs_json.map((entry, idx) => (
                        <div key={idx}>
                          <span className="text-slate-500">[{entry.stage}]</span> {entry.message}
                        </div>
                      ))}
                    </div>
                  )}

                  {activeJob.status === 'completed' && (
                    <button
                      type="button"
                      onClick={() => navigate(`/studio/${projectId}`)}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-500"
                    >
                      Open in 3D Reconstruction Studio
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  )}
                </section>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
};
