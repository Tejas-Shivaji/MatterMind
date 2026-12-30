import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Box, Sparkles } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { ObjectIntelligencePanel } from '../components/intelligence/ObjectIntelligencePanel';
import { SkeletonBlock } from '../components/ui/Skeleton';
import { api } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import type { ProjectDetail, ProjectSummary } from '../types/api';

export const IntelligencePage: React.FC = () => {
  const systemStatus = useAppStore((s) => s.systemStatus);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [selectedDetail, setSelectedDetail] = useState<ProjectDetail | null>(null);
  const [loadingList, setLoadingList] = useState(true);

  useEffect(() => {
    api
      .listProjects({ page_size: 30, sort: 'updated_desc' })
      .then((res) => {
        setProjects(res.items);
        if (res.items.length > 0) {
          setSelectedId(res.items[0].id);
        }
        setLoadingList(false);
      })
      .catch(() => setLoadingList(false));
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setSelectedDetail(null);
      return;
    }
    api
      .getProject(selectedId)
      .then((detail) => setSelectedDetail(detail))
      .catch(() => setSelectedDetail(null));
  }, [selectedId]);

  return (
    <AppShell
      title="Object Intelligence"
      subtitle="Multimodal object inspection, component breakdown, and grounded Q&A."
    >
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="mm-panel flex flex-wrap items-center justify-between gap-4 rounded-xl p-4">
          <div className="flex items-center gap-3">
            <Sparkles className="h-5 w-5 text-violet-400" />
            <div>
              <p className="text-xs font-semibold text-slate-100">Active Inspection Project</p>
              <p className="text-[11px] text-slate-400">
                Select any project to run Gemini multimodal analysis or deterministic geometry inspection.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Select project for intelligence"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="rounded-lg border border-white/15 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id} className="bg-slate-900">
                  {p.name} {p.is_demo ? '[Demo Sample]' : ''}
                </option>
              ))}
            </select>
            {selectedDetail?.has_model && (
              <Link
                to={`/studio/${selectedDetail.id}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/5"
              >
                Open 3D Studio
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        </div>

        {loadingList && <SkeletonBlock className="h-64 rounded-xl" />}

        {!loadingList && !selectedDetail && (
          <div className="mm-panel rounded-xl p-8 text-center">
            <Box className="mx-auto h-8 w-8 text-slate-500" />
            <p className="mt-3 text-sm font-semibold text-slate-200">
              No projects available for inspection
            </p>
            <Link
              to="/scan/new"
              className="mt-4 inline-block rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Create New Scan
            </Link>
          </div>
        )}

        {selectedDetail && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-4 space-y-4">
              <div className="mm-panel overflow-hidden rounded-xl">
                <div className="h-44 bg-slate-950 border-b border-white/10">
                  {selectedDetail.thumbnail_url ? (
                    <img
                      src={selectedDetail.thumbnail_url}
                      alt={selectedDetail.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-slate-600">
                      <Box className="h-8 w-8" />
                    </div>
                  )}
                </div>
                <div className="p-4 space-y-2 text-xs">
                  <h3 className="font-display text-sm font-semibold text-slate-100">
                    {selectedDetail.name}
                  </h3>
                  <p className="text-slate-400 leading-relaxed">{selectedDetail.description}</p>
                  <div className="pt-2 font-mono-tech text-[11px] text-slate-400 space-y-1">
                    <div>Images: {selectedDetail.images.length}</div>
                    <div>Annotations: {selectedDetail.annotations.length}</div>
                    <div>
                      Source:{' '}
                      {selectedDetail.is_demo ? 'Demo Sample Reference' : 'User Capture'}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-8">
              <ObjectIntelligencePanel
                project={selectedDetail}
                geminiConfigured={systemStatus?.gemini_configured ?? false}
              />
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
};
