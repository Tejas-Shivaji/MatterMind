import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Box,
  Clock,
  Cpu,
  FolderKanban,
  Layers,
  PlusCircle,
  Sparkles,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { StatusBadge } from '../components/ui/StatusBadge';
import { CardSkeleton } from '../components/ui/Skeleton';
import { api } from '../lib/api';
import { formatRelativeDate } from '../lib/format';
import { useAppStore } from '../store/useAppStore';
import type { ProjectSummary } from '../types/api';

export const WorkspacePage: React.FC = () => {
  const navigate = useNavigate();
  const systemStatus = useAppStore((s) => s.systemStatus);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [stats, setStats] = useState({
    total_projects: 0,
    completed_models: 0,
    active_processing: 0,
    demo_samples: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    api
      .listProjects({ page_size: 8, sort: 'updated_desc' })
      .then((res) => {
        if (!mounted) return;
        setProjects(res.items);
        setStats(res.stats);
        setLoading(false);
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const demoSample = projects.find((p) => p.is_demo && p.has_model) || projects.find((p) => p.has_model);

  return (
    <AppShell
      title="Engineering Workspace"
      subtitle="Overview of digital twin assets, photogrammetry status, and recent inspection activity."
      actions={
        <>
          {demoSample && (
            <button
              type="button"
              onClick={() => navigate(`/studio/${demoSample.id}`)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-amber-200 transition hover:bg-amber-500/20"
            >
              <Box className="h-3.5 w-3.5" />
              Open Sample 3D Twin
            </button>
          )}
          <Link
            to="/scan/new"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-500"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            Create New Scan
          </Link>
        </>
      }
    >
      <div className="mx-auto max-w-7xl space-y-6">
        {/* KPI Strip */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="mm-panel rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Total Digital Assets</span>
              <FolderKanban className="h-4 w-4 text-blue-400" />
            </div>
            <div className="mt-2 font-display text-2xl font-bold text-white">
              {stats.total_projects}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              {stats.demo_samples} labeled demo sample(s)
            </div>
          </div>

          <div className="mm-panel rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>3D Models Ready</span>
              <Layers className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 font-display text-2xl font-bold text-white">
              {stats.completed_models}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              GLB / OBJ / PLY inspectable
            </div>
          </div>

          <div className="mm-panel rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Processing Queue</span>
              <Activity className="h-4 w-4 text-violet-400" />
            </div>
            <div className="mt-2 font-display text-2xl font-bold text-white">
              {stats.active_processing}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              {systemStatus?.reconstruction_engine.available
                ? 'COLMAP engine online'
                : 'COLMAP unavailable (demo/validation ready)'}
            </div>
          </div>

          <div className="mm-panel rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>AI Intelligence</span>
              <Cpu className="h-4 w-4 text-blue-400" />
            </div>
            <div className="mt-2 font-display text-lg font-bold text-white">
              {systemStatus?.gemini_configured ? 'Gemini Active' : 'Metadata Mode'}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              {systemStatus?.gemini_configured
                ? systemStatus.gemini_model
                : 'Set GEMINI_API_KEY on backend'}
            </div>
          </div>
        </div>

        {/* Main Grid */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Recent Projects */}
          <div className="lg:col-span-8 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-100">
                Recent Digital Twin Projects
              </h2>
              <Link
                to="/library"
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300"
              >
                View All Assets
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {loading ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <CardSkeleton />
                <CardSkeleton />
              </div>
            ) : projects.length === 0 ? (
              <div className="mm-panel rounded-xl p-8 text-center">
                <Box className="mx-auto h-8 w-8 text-slate-500" />
                <h3 className="mt-3 font-display text-sm font-semibold text-slate-200">
                  No projects found
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Create a new object scan or restore sample assets in Settings.
                </p>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {projects.slice(0, 4).map((project) => (
                  <div
                    key={project.id}
                    className="mm-panel flex flex-col justify-between rounded-xl overflow-hidden transition hover:border-blue-500/40"
                  >
                    <div>
                      <div className="relative h-36 w-full bg-slate-950 border-b border-white/10">
                        {project.thumbnail_url ? (
                          <img
                            src={project.thumbnail_url}
                            alt={project.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-slate-600">
                            <Box className="h-8 w-8" />
                          </div>
                        )}
                        <div className="absolute left-2.5 top-2.5">
                          <StatusBadge status={project.status} isDemo={project.is_demo} compact />
                        </div>
                      </div>
                      <div className="p-4">
                        <h3 className="font-display text-sm font-semibold text-slate-100 truncate">
                          {project.name}
                        </h3>
                        <p className="mt-1 line-clamp-2 text-xs text-slate-400">
                          {project.description || project.category}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-white/10 px-4 py-2.5 text-xs">
                      <span className="font-mono-tech text-[11px] text-slate-400">
                        {project.image_count} img · {project.annotation_count} pins
                      </span>
                      <Link
                        to={project.has_model ? `/studio/${project.id}` : `/scan/${project.id}`}
                        className="inline-flex items-center gap-1 font-medium text-blue-400 hover:text-blue-300"
                      >
                        {project.has_model ? 'Open Studio' : 'Continue Scan'}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right Rail: Processing Status & Recent Activity */}
          <div className="lg:col-span-4 space-y-4">
            <div className="mm-panel rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  Recent Activity
                </h3>
                <Clock className="h-4 w-4 text-slate-400" />
              </div>
              <div className="space-y-2.5">
                {projects.slice(0, 5).map((p) => (
                  <Link
                    key={p.id}
                    to={p.has_model ? `/studio/${p.id}` : `/scan/${p.id}`}
                    className="flex items-start justify-between gap-2 rounded-lg border border-white/5 bg-slate-950/50 p-2.5 text-xs transition hover:border-blue-500/30"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-200">{p.name}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Updated {formatRelativeDate(p.updated_at)}
                      </p>
                    </div>
                    <StatusBadge status={p.status} compact />
                  </Link>
                ))}
              </div>
            </div>

            <div className="mm-panel rounded-xl p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100 font-display">
                <Sparkles className="h-4 w-4 text-violet-400" />
                System Readiness
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                {systemStatus?.demo_mode_notice ||
                  'Sample reference twins are clearly labeled [DEMO SAMPLE].'}
              </p>
              <Link
                to="/settings"
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300"
              >
                Inspect Engine Diagnostics
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
};
