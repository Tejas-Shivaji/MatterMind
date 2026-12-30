import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Box,
  Download,
  PlusCircle,
  Search,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { Modal } from '../components/ui/Modal';
import { CardSkeleton } from '../components/ui/Skeleton';
import { StatusBadge } from '../components/ui/StatusBadge';
import { api } from '../lib/api';
import { formatRelativeDate } from '../lib/format';
import { useAppStore } from '../store/useAppStore';
import type { ProjectSummary } from '../types/api';

export const AssetLibraryPage: React.FC = () => {
  const pushToast = useAppStore((s) => s.pushToast);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sort, setSort] = useState('updated_desc');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listProjects({
        search: search.trim() || undefined,
        status: statusFilter,
        sort,
        page,
        page_size: pageSize,
      });
      setProjects(res.items);
      setTotal(res.total);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Failed to load Asset Library',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, sort, page, pushToast]);

  useEffect(() => {
    const t = setTimeout(loadLibrary, 150);
    return () => clearTimeout(t);
  }, [loadLibrary]);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteProject(deleteTarget.id);
      pushToast({ type: 'success', title: 'Project deleted', description: deleteTarget.name });
      setDeleteTarget(null);
      await loadLibrary();
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Delete failed',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDeleting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <AppShell
      title="Asset Library"
      subtitle={`${total} digital twin project(s) persisted in MatterMind storage.`}
      actions={
        <Link
          to="/scan/new"
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-500"
        >
          <PlusCircle className="h-3.5 w-3.5" />
          New Object Scan
        </Link>
      }
    >
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Search & Filter Toolbar */}
        <div className="mm-panel flex flex-wrap items-center justify-between gap-3 rounded-xl p-3.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search projects by name, category, or notes..."
              className="w-full rounded-lg border border-white/10 bg-slate-950/75 py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-white/10 bg-slate-950/75 px-3 py-2 text-xs text-slate-200 focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="completed">Completed</option>
              <option value="demo">Demo Samples Only</option>
              <option value="ready">Ready for Scan</option>
              <option value="failed">Failed</option>
              <option value="draft">Draft</option>
            </select>

            <select
              aria-label="Sort projects"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="rounded-lg border border-white/10 bg-slate-950/75 px-3 py-2 text-xs text-slate-200 focus:outline-none"
            >
              <option value="updated_desc">Recently Updated</option>
              <option value="created_desc">Newest First</option>
              <option value="created_asc">Oldest First</option>
              <option value="name_asc">Name (A–Z)</option>
            </select>
          </div>
        </div>

        {/* Grid */}
        {loading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <CardSkeleton />
            <CardSkeleton />
            <CardSkeleton />
          </div>
        ) : projects.length === 0 ? (
          <div className="mm-panel rounded-xl p-10 text-center">
            <Box className="mx-auto h-9 w-9 text-slate-500" />
            <h3 className="mt-3 font-display text-base font-semibold text-slate-200">
              No matching digital assets
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Adjust your search filter or create a new object scan project.
            </p>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project) => (
              <div
                key={project.id}
                className="mm-panel flex flex-col justify-between rounded-xl overflow-hidden transition hover:border-blue-500/40"
              >
                <div>
                  <div className="relative h-40 bg-slate-950 border-b border-white/10">
                    {project.thumbnail_url ? (
                      <img
                        src={project.thumbnail_url}
                        alt={project.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-slate-600">
                        <Box className="h-9 w-9" />
                      </div>
                    )}
                    <div className="absolute left-3 top-3">
                      <StatusBadge status={project.status} isDemo={project.is_demo} compact />
                    </div>
                  </div>

                  <div className="p-4 space-y-1.5">
                    <div className="text-[11px] font-mono-tech uppercase tracking-wider text-blue-400">
                      {project.category}
                    </div>
                    <h3 className="font-display text-sm font-semibold text-slate-100 truncate">
                      {project.name}
                    </h3>
                    <p className="line-clamp-2 text-xs text-slate-400">
                      {project.description || 'No project notes added.'}
                    </p>
                    <div className="pt-1 flex items-center justify-between font-mono-tech text-[11px] text-slate-400">
                      <span>{project.image_count} photos · {project.annotation_count} pins</span>
                      <span>{formatRelativeDate(project.updated_at)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-white/10 px-4 py-2.5 bg-slate-950/40">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(project)}
                      aria-label={`Delete ${project.name}`}
                      title="Delete project"
                      className="rounded-md p-1.5 text-slate-400 transition hover:bg-rose-500/20 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    {project.has_model && (
                      <a
                        href={`/api/projects/${project.id}/export?format=glb`}
                        download
                        title="Download GLB"
                        className="rounded-md p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-slate-100"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>

                  <Link
                    to={project.has_model ? `/studio/${project.id}` : `/scan/${project.id}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-600/20 border border-blue-500/35 px-3 py-1.5 text-xs font-medium text-blue-200 transition hover:bg-blue-600/30"
                  >
                    {project.has_model ? 'Open Studio' : 'Resume Scan'}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 disabled:opacity-40"
            >
              Previous
            </button>
            <span className="font-mono-tech text-xs text-slate-400">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Delete Digital Twin Project?"
        description={`This permanently removes "${deleteTarget?.name || ''}", its uploaded photos, 3D model files, and spatial annotations.`}
        onClose={() => !deleting && setDeleteTarget(null)}
        footer={
          <>
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="rounded-lg border border-white/15 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={confirmDelete}
              className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
            >
              {deleting ? 'Deleting...' : 'Delete Permanently'}
            </button>
          </>
        }
      />
    </AppShell>
  );
};
