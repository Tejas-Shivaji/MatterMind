import React, { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, HardDrive, RefreshCw, Shield, Sliders, XCircle } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { api } from '../lib/api';
import {
  useAppStore,
  type LightingPreset,
  type StudioTheme,
  type ViewportBg,
} from '../store/useAppStore';

export const SettingsPage: React.FC = () => {
  const systemStatus = useAppStore((s) => s.systemStatus);
  const refreshSystemStatus = useAppStore((s) => s.refreshSystemStatus);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const defaultLighting = useAppStore((s) => s.defaultLighting);
  const defaultBackground = useAppStore((s) => s.defaultBackground);
  const showGridByDefault = useAppStore((s) => s.showGridByDefault);
  const setViewportDefaults = useAppStore((s) => s.setViewportDefaults);
  const pushToast = useAppStore((s) => s.pushToast);

  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    refreshSystemStatus();
  }, [refreshSystemStatus]);

  const handleRestoreDemos = async () => {
    setRestoring(true);
    try {
      const created = await api.restoreDemos();
      pushToast({
        type: 'success',
        title: created.length > 0 ? `Restored ${created.length} demo sample(s)` : 'Demo samples already present',
      });
      await refreshSystemStatus();
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Restore failed',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setRestoring(false);
    }
  };

  return (
    <AppShell
      title="Studio Settings & Diagnostics"
      subtitle="API configuration status, photogrammetry engine readiness, storage metrics, and preferences."
      actions={
        <button
          type="button"
          onClick={refreshSystemStatus}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Diagnostics
        </button>
      }
    >
      <div className="mx-auto max-w-5xl grid gap-6 lg:grid-cols-2">
        {/* AI & Reconstruction Engine Status */}
        <section className="mm-panel rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-blue-400" />
            <h2 className="font-display text-base font-semibold text-slate-100">
              AI &amp; Photogrammetry Engines
            </h2>
          </div>

          <div className="space-y-3 text-xs">
            <div className="rounded-lg border border-white/10 bg-slate-950/60 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">Gemini Multimodal API</span>
                {systemStatus?.gemini_configured ? (
                  <span className="inline-flex items-center gap-1 text-emerald-400 font-mono-tech">
                    <CheckCircle2 className="h-3.5 w-3.5" /> CONFIGURED
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-300 font-mono-tech">
                    <XCircle className="h-3.5 w-3.5" /> NOT SET
                  </span>
                )}
              </div>
              <p className="text-slate-400">
                Model: <span className="font-mono-tech text-slate-200">{systemStatus?.gemini_model || 'gemini-2.5-flash'}</span>
              </p>
              <p className="text-slate-400 leading-relaxed">
                API keys are strictly read from backend environment variables (`GEMINI_API_KEY`) and
                are never exposed to frontend client bundles.
              </p>
            </div>

            <div className="rounded-lg border border-white/10 bg-slate-950/60 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">
                  {systemStatus?.reconstruction_engine.display_name || 'COLMAP Engine'}
                </span>
                {systemStatus?.reconstruction_engine.available ? (
                  <span className="inline-flex items-center gap-1 text-emerald-400 font-mono-tech">
                    <CheckCircle2 className="h-3.5 w-3.5" /> AVAILABLE
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-300 font-mono-tech">
                    <XCircle className="h-3.5 w-3.5" /> UNAVAILABLE
                  </span>
                )}
              </div>
              <p className="text-slate-400 leading-relaxed">
                {systemStatus?.reconstruction_engine.notes}
              </p>
              {systemStatus && systemStatus.reconstruction_engine.missing_dependencies.length > 0 && (
                <ul className="list-disc pl-4 text-amber-200 space-y-0.5 pt-1">
                  {systemStatus.reconstruction_engine.missing_dependencies.map((dep, i) => (
                    <li key={i}>{dep}</li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border border-white/10 bg-slate-950/60 p-3.5">
              <p className="font-semibold text-slate-200 mb-2">Computer Vision Dependencies</p>
              <div className="flex flex-wrap gap-2">
                {systemStatus &&
                  Object.entries(systemStatus.cv_dependencies).map(([pkg, ok]) => (
                    <span
                      key={pkg}
                      className={`rounded border px-2 py-0.5 font-mono-tech text-[11px] ${
                        ok
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                          : 'border-white/10 bg-white/5 text-slate-400'
                      }`}
                    >
                      {pkg}: {ok ? 'ok' : 'unavailable'}
                    </span>
                  ))}
              </div>
            </div>
          </div>
        </section>

        {/* Preferences & Storage */}
        <div className="space-y-6">
          <section className="mm-panel rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-violet-400" />
              <h2 className="font-display text-base font-semibold text-slate-100">
                Theme &amp; Viewport Preferences
              </h2>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <label className="text-slate-300">Studio Interface Theme</label>
                <select
                  value={theme}
                  onChange={(e) => setTheme(e.target.value as StudioTheme)}
                  className="rounded-md border border-white/15 bg-slate-950 px-3 py-1.5 text-xs text-slate-100"
                >
                  <option value="obsidian">Obsidian Charcoal</option>
                  <option value="blueprint">Deep Blueprint</option>
                </select>
              </div>

              <div className="flex items-center justify-between">
                <label className="text-slate-300">Default Studio Lighting</label>
                <select
                  value={defaultLighting}
                  onChange={(e) =>
                    setViewportDefaults({ defaultLighting: e.target.value as LightingPreset })
                  }
                  className="rounded-md border border-white/15 bg-slate-950 px-3 py-1.5 text-xs text-slate-100"
                >
                  <option value="studio">Studio Neutral</option>
                  <option value="key_rim">Key + Rim</option>
                  <option value="high_contrast">High Contrast</option>
                  <option value="warm_inspection">Warm Inspection</option>
                </select>
              </div>

              <div className="flex items-center justify-between">
                <label className="text-slate-300">Default Viewport Background</label>
                <select
                  value={defaultBackground}
                  onChange={(e) =>
                    setViewportDefaults({ defaultBackground: e.target.value as ViewportBg })
                  }
                  className="rounded-md border border-white/15 bg-slate-950 px-3 py-1.5 text-xs text-slate-100"
                >
                  <option value="obsidian">Obsidian</option>
                  <option value="slate_grid">Slate CAD</option>
                  <option value="carbon">Carbon</option>
                  <option value="light_cad">Light Studio</option>
                </select>
              </div>

              <label className="flex items-center justify-between pt-1 cursor-pointer">
                <span className="text-slate-300">Show Engineering Grid by Default</span>
                <input
                  type="checkbox"
                  checked={showGridByDefault}
                  onChange={(e) => setViewportDefaults({ showGridByDefault: e.target.checked })}
                  className="h-4 w-4 accent-blue-500"
                />
              </label>
            </div>
          </section>

          <section className="mm-panel rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-blue-400" />
              <h2 className="font-display text-base font-semibold text-slate-100">
                Storage &amp; Application Info
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-white/10 bg-slate-950/60 p-3">
                <div className="text-slate-400">Stored Asset Volume</div>
                <div className="mt-1 font-mono-tech text-sm font-semibold text-slate-100">
                  {systemStatus?.storage_stats.total_mb ?? 0} MB
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-slate-950/60 p-3">
                <div className="text-slate-400">Tracked Files</div>
                <div className="mt-1 font-mono-tech text-sm font-semibold text-slate-100">
                  {systemStatus?.storage_stats.file_count ?? 0} files
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-slate-950/60 p-3">
                <div className="text-slate-400">Max Upload Size</div>
                <div className="mt-1 font-mono-tech text-sm font-semibold text-slate-100">
                  {systemStatus?.limits.max_upload_size_mb ?? 20} MB / photo
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-slate-950/60 p-3">
                <div className="text-slate-400">App Version</div>
                <div className="mt-1 font-mono-tech text-sm font-semibold text-slate-100">
                  v{systemStatus?.version || '1.0.0'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                <Shield className="h-3.5 w-3.5 text-emerald-400" />
                UUID Storage + Path-Traversal Guard Active
              </span>
              <button
                type="button"
                onClick={handleRestoreDemos}
                disabled={restoring}
                className="rounded-lg border border-amber-400/35 bg-amber-500/12 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-60"
              >
                {restoring ? 'Restoring...' : 'Restore Demo Samples'}
              </button>
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
};
