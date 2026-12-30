export interface HealthResponse {
  status: string;
  app_name: string;
  version: string;
  database_ok: boolean;
  gemini_configured: boolean;
  reconstruction_engine_available: boolean;
  timestamp: string;
}

export interface EngineDependencyStatus {
  engine_id: string;
  display_name: string;
  available: boolean;
  version: string | null;
  missing_dependencies: string[];
  supported_export_formats: string[];
  gpu_detected: boolean | null;
  notes: string;
}

export interface SystemStatusResponse {
  app_name: string;
  version: string;
  gemini_configured: boolean;
  gemini_model: string;
  reconstruction_engine: EngineDependencyStatus;
  cv_dependencies: Record<string, boolean>;
  storage_stats: {
    total_bytes: number;
    total_mb: number;
    file_count: number;
  };
  limits: {
    max_upload_size_mb: number;
    max_images_per_project: number;
    min_images_for_reconstruction: number;
  };
  demo_mode_notice: string;
}

export interface ImageQualityMetrics {
  laplacian_variance?: number;
  sharpness_score?: number;
  mean_brightness?: number;
  brightness_score?: number;
  contrast_score?: number;
  orb_keypoints?: number;
  is_blurry?: boolean;
  exposure_status?: 'underexposed' | 'balanced' | 'overexposed' | string;
  quality_grade?: 'excellent' | 'good' | 'fair' | 'poor' | string;
  warnings?: string[];
}

export interface ProjectImage {
  id: string;
  project_id: string;
  original_filename: string;
  mime_type: string;
  file_size_bytes: number;
  width: number;
  height: number;
  quality_metrics: ImageQualityMetrics;
  uploaded_at: string;
  file_url: string;
  thumbnail_url: string;
}

export interface ProjectReadinessReport {
  ready_for_reconstruction: boolean;
  readiness_score: number;
  image_count: number;
  min_required_images: number;
  recommended_images: number;
  sharp_images_count: number;
  average_sharpness: number;
  average_keypoints: number;
  feature_overlap_score: number;
  resolution_consistent: boolean;
  issues: string[];
  recommendations: string[];
}

export interface ProjectImagesResponse {
  project_id: string;
  images: ProjectImage[];
  readiness: ProjectReadinessReport;
}

export interface JobLogEntry {
  timestamp: string;
  stage: string;
  level: string;
  message: string;
}

export interface ReconstructionJob {
  id: string;
  project_id: string;
  engine_name: string;
  mode: string;
  status: 'queued' | 'uploading' | 'validating' | 'processing' | 'completed' | 'failed' | string;
  stage: string;
  progress: number;
  error: string | null;
  error_code: string | null;
  logs_json: JobLogEntry[];
  output_metadata: Record<string, unknown>;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface Annotation {
  id: string;
  project_id: string;
  label: string;
  description: string;
  category: string;
  component_node: string | null;
  x: number;
  y: number;
  z: number;
  normal_x: number;
  normal_y: number;
  normal_z: number;
  created_at: string;
}

export interface EpistemicFindings {
  visually_observed_details: string[];
  reasonable_interpretations: string[];
  uncertain_or_unverifiable: string[];
}

export interface AIAnalyzeResponse {
  analysis_id: string;
  project_id: string;
  ai_available: boolean;
  mode: 'gemini_multimodal' | 'deterministic_metadata_fallback';
  model_used: string;
  object_name: string;
  general_description: string;
  visible_components: Array<{
    name: string;
    visual_evidence: string;
    estimated_role: string;
  }>;
  material_observations: string[];
  potential_use_cases: string[];
  epistemic_breakdown: EpistemicFindings;
  limitation_notice: string | null;
  created_at: string;
}

export interface AIAskResponse {
  analysis_id: string;
  project_id: string;
  ai_available: boolean;
  mode: 'gemini_multimodal' | 'deterministic_metadata_fallback';
  model_used: string;
  question: string;
  answer: string;
  epistemic_breakdown: EpistemicFindings;
  confidence_note: string;
  limitation_notice: string | null;
  created_at: string;
}

export interface AIAnalysisRecord {
  id: string;
  project_id: string;
  analysis_type: string;
  model_used: string;
  prompt_question: string | null;
  structured_result: Record<string, unknown>;
  created_at: string;
}

export interface ProjectMetadata {
  source?: string;
  sample_key?: string;
  demo_notice?: string;
  vertex_count?: number;
  face_count?: number;
  component_nodes?: string[];
  dimensions_mm?: {
    width_x: number;
    height_y: number;
    depth_z: number;
  };
  is_watertight?: boolean;
  available_formats?: string[];
  [key: string]: unknown;
}

export interface ProjectSummary {
  id: string;
  name: string;
  description: string;
  category: string;
  status: string;
  is_demo: boolean;
  source_type: 'photogrammetry_scan' | 'demo_sample' | string;
  model_format: string | null;
  has_model: boolean;
  thumbnail_url: string | null;
  model_url: string | null;
  image_count: number;
  annotation_count: number;
  metadata_json: ProjectMetadata;
  created_at: string;
  updated_at: string;
}

export interface ProjectDetail extends ProjectSummary {
  images: ProjectImage[];
  jobs: ReconstructionJob[];
  annotations: Annotation[];
  ai_analyses: AIAnalysisRecord[];
}

export interface ProjectListResponse {
  items: ProjectSummary[];
  total: number;
  page: number;
  page_size: number;
  stats: {
    total_projects: number;
    completed_models: number;
    active_processing: number;
    demo_samples: number;
  };
}
