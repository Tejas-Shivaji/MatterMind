import type {
  AIAnalysisRecord,
  AIAnalyzeResponse,
  AIAskResponse,
  Annotation,
  HealthResponse,
  ProjectDetail,
  ProjectImagesResponse,
  ProjectListResponse,
  ProjectSummary,
  ReconstructionJob,
  SystemStatusResponse,
} from '../types/api';

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...init?.headers,
    },
    ...init,
  });

  if (!response.ok) {
    let detail = `Request failed with status ${response.status}`;
    try {
      const parsed = await response.json();
      if (parsed?.detail) {
        detail = typeof parsed.detail === 'string' ? parsed.detail : JSON.stringify(parsed.detail);
      }
    } catch {
      // ignore non-JSON body
    }
    throw new ApiError(response.status, detail);
  }

  return response.json() as Promise<T>;
}

export const api = {
  getHealth: () => request<HealthResponse>('/api/health'),
  getSystemStatus: () => request<SystemStatusResponse>('/api/system/status'),

  listProjects: (params?: {
    search?: string;
    status?: string;
    sort?: string;
    page?: number;
    page_size?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.sort) qs.set('sort', params.sort);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.page_size) qs.set('page_size', String(params.page_size));
    const queryStr = qs.toString();
    return request<ProjectListResponse>(`/api/projects${queryStr ? `?${queryStr}` : ''}`);
  },

  createProject: (payload: { name: string; description: string; category: string }) =>
    request<ProjectSummary>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  restoreDemos: () =>
    request<ProjectSummary[]>('/api/projects/restore-demos', { method: 'POST' }),

  getProject: (projectId: string) => request<ProjectDetail>(`/api/projects/${projectId}`),

  deleteProject: (projectId: string) =>
    request<{ deleted: boolean; project_id: string }>(`/api/projects/${projectId}`, {
      method: 'DELETE',
    }),

  getProjectImages: (projectId: string) =>
    request<ProjectImagesResponse>(`/api/projects/${projectId}/images`),

  uploadProjectImagesWithProgress: (
    projectId: string,
    files: File[],
    onProgress?: (pct: number) => void,
  ): Promise<ProjectImagesResponse> => {
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      files.forEach((f) => formData.append('files', f));

      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/projects/${projectId}/images`);

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && onProgress) {
          onProgress(Math.round((ev.loaded / ev.total) * 100));
        }
      };

      xhr.onload = () => {
        try {
          const body = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(body as ProjectImagesResponse);
          } else {
            reject(new ApiError(xhr.status, body?.detail || `Upload failed (${xhr.status})`));
          }
        } catch {
          reject(new ApiError(xhr.status, `Upload failed with status ${xhr.status}`));
        }
      };

      xhr.onerror = () => reject(new ApiError(0, 'Network error during file upload.'));
      xhr.send(formData);
    });
  },

  deleteProjectImage: (projectId: string, imageId: string) =>
    request<ProjectImagesResponse>(`/api/projects/${projectId}/images/${imageId}`, {
      method: 'DELETE',
    }),

  startReconstruction: (
    projectId: string,
    payload: {
      mode: 'photogrammetry' | 'sample_demo';
      sample_asset_key?: 'turbine' | 'gearbox';
      quality_preset?: 'fast' | 'balanced' | 'high';
    },
  ) =>
    request<ReconstructionJob>(`/api/projects/${projectId}/reconstruct`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getJobStatus: (jobId: string) => request<ReconstructionJob>(`/api/jobs/${jobId}`),

  listProjectJobs: (projectId: string) =>
    request<ReconstructionJob[]>(`/api/projects/${projectId}/jobs`),

  listAnnotations: (projectId: string) =>
    request<Annotation[]>(`/api/projects/${projectId}/annotations`),

  createAnnotation: (
    projectId: string,
    payload: {
      label: string;
      description: string;
      category: string;
      component_node?: string | null;
      x: number;
      y: number;
      z: number;
      normal_x?: number;
      normal_y?: number;
      normal_z?: number;
    },
  ) =>
    request<Annotation>(`/api/projects/${projectId}/annotations`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteAnnotation: (annotationId: string) =>
    request<{ deleted: boolean; annotation_id: string }>(`/api/annotations/${annotationId}`, {
      method: 'DELETE',
    }),

  analyzeObject: (projectId: string, focus?: string) =>
    request<AIAnalyzeResponse>('/api/ai/analyze', {
      method: 'POST',
      body: JSON.stringify({ project_id: projectId, focus }),
    }),

  askQuestion: (projectId: string, question: string) =>
    request<AIAskResponse>('/api/ai/ask', {
      method: 'POST',
      body: JSON.stringify({ project_id: projectId, question }),
    }),

  listAiHistory: (projectId: string) =>
    request<AIAnalysisRecord[]>(`/api/projects/${projectId}/ai-history`),
};
