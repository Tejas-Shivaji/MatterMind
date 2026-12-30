import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../App';

function buildMinimalGlbBuffer(): ArrayBuffer {
  const gltfJson = JSON.stringify({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'Aerodynamic_Rotor_Blades', mesh: 0 }, { name: 'Base_Mounting_Flange', mesh: 0 }],
    meshes: [{ primitives: [] }],
    materials: [{ name: 'Mat' }],
  });
  const encoder = new TextEncoder();
  const rawJson = encoder.encode(gltfJson);
  const paddedLen = Math.ceil(rawJson.length / 4) * 4;
  const totalLen = 12 + 8 + paddedLen;
  const buf = new ArrayBuffer(totalLen);
  const view = new DataView(buf);
  view.setUint32(0, 0x46546c67, true); // 'glTF'
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLen, true);
  view.setUint32(12, paddedLen, true);
  view.setUint32(16, 0x4e4f534a, true); // 'JSON'
  const bytes = new Uint8Array(buf, 20, paddedLen);
  bytes.fill(0x20);
  bytes.set(rawJson);
  return buf;
}

const SAMPLE_PROJECT = {
  id: 'demo-turbine-1',
  name: 'Precision Micro-Turbine Assembly (Demo Sample)',
  description: 'Reference CAD digital twin sample.',
  category: 'Aerospace & Turbomachinery',
  status: 'completed',
  is_demo: true,
  source_type: 'demo_sample',
  model_format: 'glb',
  has_model: true,
  thumbnail_url: '/api/projects/demo-turbine-1/thumbnail',
  model_url: '/api/projects/demo-turbine-1/model',
  image_count: 4,
  annotation_count: 1,
  metadata_json: {
    vertex_count: 1240,
    face_count: 2480,
    component_nodes: ['Aerodynamic_Rotor_Blades', 'Base_Mounting_Flange'],
    dimensions_mm: { width_x: 184.0, height_y: 142.0, depth_z: 184.0 },
  },
  created_at: '2026-11-28T10:00:00Z',
  updated_at: '2026-11-28T10:00:00Z',
};

const SYSTEM_STATUS = {
  app_name: 'MatterMind',
  version: '1.0.0',
  gemini_configured: false,
  gemini_model: 'gemini-2.5-flash',
  reconstruction_engine: {
    engine_id: 'colmap',
    display_name: 'COLMAP SfM Photogrammetry Engine',
    available: false,
    version: null,
    missing_dependencies: ['COLMAP CLI binary not found'],
    supported_export_formats: ['glb', 'obj', 'ply'],
    gpu_detected: false,
    notes: 'Install COLMAP for live photogrammetry.',
  },
  cv_dependencies: { opencv: true, pillow: true, trimesh: true, scipy: false, open3d: false },
  storage_stats: { total_bytes: 102400, total_mb: 0.1, file_count: 8 },
  limits: { max_upload_size_mb: 20, max_images_per_project: 60, min_images_for_reconstruction: 3 },
  demo_mode_notice: 'Pre-packaged reference assets are labeled Demo Sample.',
};

describe('MatterMind Frontend Integration Suite', () => {
  const annotationsState = [
    {
      id: 'ann-1',
      project_id: 'demo-turbine-1',
      label: 'Impeller Blade Root',
      description: 'Initial sample pin.',
      category: 'component',
      component_node: 'Aerodynamic_Rotor_Blades',
      x: 0.04,
      y: 0.01,
      z: 0.0,
      normal_x: 0,
      normal_y: 1,
      normal_z: 0,
      created_at: '2026-11-28T10:05:00Z',
    },
  ];

  beforeEach(() => {
    const glbBuffer = buildMinimalGlbBuffer();

    class MockXHR {
      status = 201;
      responseText = JSON.stringify({
        project_id: 'scan-1',
        images: [
          {
            id: 'img-1',
            project_id: 'scan-1',
            original_filename: 'angle1.jpg',
            mime_type: 'image/jpeg',
            file_size_bytes: 1200,
            width: 320,
            height: 240,
            quality_metrics: { sharpness_score: 88, orb_keypoints: 140, quality_grade: 'excellent' },
            uploaded_at: '2026-11-28T10:00:00Z',
            file_url: '/api/projects/scan-1/images/img-1/file',
            thumbnail_url: '/api/projects/scan-1/images/img-1/thumbnail',
          },
        ],
        readiness: {
          ready_for_reconstruction: false,
          readiness_score: 35,
          image_count: 1,
          min_required_images: 3,
          recommended_images: 8,
          sharp_images_count: 1,
          average_sharpness: 88,
          average_keypoints: 140,
          feature_overlap_score: 0,
          resolution_consistent: true,
          issues: ['Minimum 3 photographs required (currently 1).'],
          recommendations: [],
        },
      });
      upload: { onprogress?: (ev: ProgressEvent) => void } = {};
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      open() {}
      send() {
        this.upload.onprogress?.({ lengthComputable: true, loaded: 100, total: 100 } as ProgressEvent);
        setTimeout(() => this.onload?.(), 5);
      }
    }
    vi.stubGlobal('XMLHttpRequest', MockXHR);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method || 'GET';

        if (url.includes('/api/system/status')) {
          return new Response(JSON.stringify(SYSTEM_STATUS), { status: 200 });
        }
        if (url.includes('/api/samples/turbine/model.glb') || url.endsWith('/model')) {
          return new Response(glbBuffer, {
            status: 200,
            headers: { 'Content-Type': 'model/gltf-binary' },
          });
        }
        if (url.includes('/api/projects/demo-turbine-1/annotations') && method === 'POST') {
          const body = JSON.parse(String(init?.body || '{}'));
          const created = {
            id: 'ann-2',
            project_id: 'demo-turbine-1',
            ...body,
            normal_x: 0,
            normal_y: 1,
            normal_z: 0,
            created_at: '2026-11-28T10:15:00Z',
          };
          annotationsState.push(created);
          return new Response(JSON.stringify(created), { status: 201 });
        }
        if (url.includes('/api/projects/demo-turbine-1')) {
          return new Response(
            JSON.stringify({
              ...SAMPLE_PROJECT,
              images: [],
              jobs: [],
              annotations: [...annotationsState],
              ai_analyses: [],
            }),
            { status: 200 },
          );
        }
        if (url.includes('/api/projects/scan-1/images')) {
          return new Response(
            JSON.stringify({
              project_id: 'scan-1',
              images: [],
              readiness: {
                ready_for_reconstruction: false,
                readiness_score: 0,
                image_count: 0,
                min_required_images: 3,
                recommended_images: 8,
                sharp_images_count: 0,
                average_sharpness: 0,
                average_keypoints: 0,
                feature_overlap_score: 0,
                resolution_consistent: true,
                issues: ['Upload at least 3 photographs.'],
                recommendations: [],
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes('/api/projects/scan-1')) {
          return new Response(
            JSON.stringify({
              ...SAMPLE_PROJECT,
              id: 'scan-1',
              name: 'Bracket Capture',
              is_demo: false,
              has_model: false,
              status: 'draft',
              images: [],
              jobs: [],
              annotations: [],
              ai_analyses: [],
            }),
            { status: 200 },
          );
        }
        if (url.endsWith('/api/projects') && method === 'POST') {
          return new Response(
            JSON.stringify({
              ...SAMPLE_PROJECT,
              id: 'scan-1',
              name: 'Bracket Capture',
              is_demo: false,
              has_model: false,
              status: 'draft',
            }),
            { status: 201 },
          );
        }
        if (url.includes('/api/projects')) {
          return new Response(
            JSON.stringify({
              items: [SAMPLE_PROJECT],
              total: 1,
              page: 1,
              page_size: 24,
              stats: {
                total_projects: 1,
                completed_models: 1,
                active_processing: 0,
                demo_samples: 1,
              },
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders the Landing Page with tagline and sample showcase', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Bridge the Physical World/i)).toBeInTheDocument();
    expect(screen.getByText(/Launch Studio Workspace/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText(/Micro-Turbine Rotor Assembly/i)).toBeInTheDocument();
    });
  });

  it('renders the Workspace Dashboard with asset KPIs and projects', async () => {
    render(
      <MemoryRouter initialEntries={['/workspace']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Engineering Workspace/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText(/Total Digital Assets/i)).toBeInTheDocument();
      expect(screen.getAllByText(/Precision Micro-Turbine Assembly/i).length).toBeGreaterThan(0);
    });
  });

  it('supports creating a scan project and exposing multi-file upload interaction', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/scan/new']}>
        <AppRoutes />
      </MemoryRouter>,
    );

    const nameInput = screen.getByPlaceholderText(/CNC Aluminum Valve Housing/i);
    await user.type(nameInput, 'Bracket Capture');
    await user.click(screen.getByRole('button', { name: /Create Scan Project/i }));

    await waitFor(() => {
      expect(screen.getByText(/Drag and drop multi-angle object photos here/i)).toBeInTheDocument();
    });

    const fileInput = document.getElementById('mm-photo-upload') as HTMLInputElement;
    expect(fileInput).toBeInTheDocument();
    expect(fileInput.multiple).toBe(true);
    const mockFile = new File(['abc'], 'angle1.jpg', { type: 'image/jpeg' });
    fireEvent.change(fileInput, { target: { files: [mockFile] } });

    await waitFor(() => {
      expect(screen.getByText('angle1.jpg')).toBeInTheDocument();
    });
  });

  it('renders Asset Library project listing and delete confirmation modal', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/library']}>
        <AppRoutes />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Precision Micro-Turbine Assembly/i)).toBeInTheDocument();
    });

    const delBtn = screen.getByRole('button', {
      name: /Delete Precision Micro-Turbine Assembly/i,
    });
    await user.click(delBtn);
    expect(screen.getByText(/Delete Digital Twin Project\?/i)).toBeInTheDocument();
  });

  it('loads the sample GLB asset in Reconstruction Studio and supports adding annotations', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/studio/demo-turbine-1']}>
        <AppRoutes />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('headless-glb-viewer')).toBeInTheDocument();
      expect(screen.getAllByText(/Aerodynamic_Rotor_Blades/i).length).toBeGreaterThan(0);
    });

    // Switch to Pins tab and add an annotation
    await user.click(screen.getByRole('button', { name: /Pins \(1\)/i }));
    const labelInput = screen.getByPlaceholderText(/Annotation label/i);
    await user.type(labelInput, 'Shroud Clearance Pin');
    await user.click(screen.getByRole('button', { name: /Save Pin/i }));

    await waitFor(() => {
      expect(screen.getByText(/2\. Shroud Clearance Pin/i)).toBeInTheDocument();
    });
  });
});
