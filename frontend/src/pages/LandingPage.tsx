import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Box,
  Camera,
  CheckCircle2,
  Cpu,
  Download,
  Layers,
  MapPin,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { BrandLogo } from '../components/layout/BrandLogo';
import { HeroModelShowcase } from '../components/viewer/HeroModelShowcase';

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Multi-View Capture & Upload',
    desc: 'Drag and drop multi-angle photographs of any physical hardware, prototype, or artifact.',
    icon: Camera,
  },
  {
    step: '02',
    title: 'OpenCV Quality & Overlap Gate',
    desc: 'Automated Laplacian sharpness, exposure balance, and ORB feature-overlap diagnostics validate capture readiness.',
    icon: CheckCircle2,
  },
  {
    step: '03',
    title: 'COLMAP 3D Reconstruction',
    desc: 'Subprocess Structure-from-Motion pipeline builds GLB, OBJ, and PLY assets with explicit engine diagnostics.',
    icon: Box,
  },
  {
    step: '04',
    title: 'Spatial Studio & Gemini Intelligence',
    desc: 'Inspect dimensions, place 3D model-space annotations, and ask grounded multimodal questions.',
    icon: Sparkles,
  },
];

const FEATURES = [
  {
    title: 'Interactive WebGL Studio',
    desc: 'Orbit, zoom, pan, wireframe inspection, procedural IBL lighting rigs, bounding box telemetry, and 2-point millimeter ruler.',
    icon: Layers,
  },
  {
    title: 'Model-Space Annotations',
    desc: 'Raycast surface pins directly onto 3D mesh geometry with persistent SQLite coordinates and component tagging.',
    icon: MapPin,
  },
  {
    title: 'Grounded Object Intelligence',
    desc: 'Backend-only Gemini multimodal integration separates direct visual observations from interpretations and unverifiable claims.',
    icon: Cpu,
  },
  {
    title: 'Multi-Format Asset Export',
    desc: 'Download verified GLB, Wavefront OBJ, and PLY digital twins ready for downstream CAD, simulation, or web delivery.',
    icon: Download,
  },
  {
    title: 'Honest Pipeline Telemetry',
    desc: 'Explicit dependency checks and transparent [DEMO SAMPLE] badging—MatterMind never fabricates a scan result.',
    icon: ShieldCheck,
  },
  {
    title: 'Persistent Asset Library',
    desc: 'Searchable project archive with rendered 3D previews, photo quality metrics, job logs, and instant studio launch.',
    icon: Box,
  },
];

export const LandingPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-[#090B10] text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#090B10]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-3.5 lg:px-8">
          <Link to="/" className="focus:outline-none">
            <BrandLogo size={32} />
          </Link>
          <nav className="hidden md:flex items-center gap-6 text-sm text-slate-300">
            <a href="#how-it-works" className="hover:text-white transition">How It Works</a>
            <a href="#capabilities" className="hover:text-white transition">Capabilities</a>
            <a href="#architecture" className="hover:text-white transition">Architecture</a>
            <Link to="/library" className="hover:text-white transition">Asset Library</Link>
          </nav>
          <div className="flex items-center gap-2.5">
            <Link
              to="/workspace"
              className="rounded-lg border border-white/15 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/5"
            >
              Open Workspace
            </Link>
            <Link
              to="/scan/new"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-500"
            >
              New Scan
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-white/10 mm-grid-backdrop">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-16 lg:grid-cols-12 lg:items-center lg:px-8 lg:py-22">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 font-mono-tech text-[11px] uppercase tracking-wider text-blue-300">
              AI-Powered 3D Digital Twin Studio
            </div>
            <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.1]">
              Bridge the Physical World and{' '}
              <span className="bg-gradient-to-r from-blue-400 to-violet-400 bg-clip-text text-transparent">
                Digital Intelligence.
              </span>
            </h1>
            <p className="max-w-xl text-base text-slate-300 leading-relaxed">
              Transform multi-angle object photographs into validated, inspectable 3D digital
              assets. Run real OpenCV feature-overlap diagnostics, COLMAP photogrammetry, spatial
              annotations, and grounded Gemini multimodal inspection inside one engineering studio.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/workspace"
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-500"
              >
                Launch Studio Workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/scan/new"
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-medium text-slate-100 transition hover:bg-white/10"
              >
                Start Object Scan
              </Link>
            </div>
            <div className="flex flex-wrap gap-6 pt-2 text-xs text-slate-400 font-mono-tech">
              <span>GLB / OBJ / PLY Export</span>
              <span>OpenCV ORB Readiness</span>
              <span>Model-Space Annotations</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <HeroModelShowcase />
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="mx-auto max-w-7xl px-5 py-16 lg:px-8">
        <div className="max-w-2xl">
          <p className="font-mono-tech text-xs uppercase tracking-widest text-blue-400">
            End-to-End Pipeline
          </p>
          <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-white">
            From Multi-View Photos to Annotated Digital Twin
          </h2>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_STEPS.map(({ step, title, desc, icon: Icon }) => (
            <div key={step} className="mm-panel rounded-xl p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-xs text-blue-400">{step}</span>
                  <div className="rounded-lg border border-white/10 bg-white/5 p-2 text-violet-300">
                    <Icon className="h-4 w-4" />
                  </div>
                </div>
                <h3 className="mt-4 font-display text-base font-semibold text-slate-100">{title}</h3>
                <p className="mt-2 text-xs text-slate-400 leading-relaxed">{desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Features */}
      <section id="capabilities" className="border-y border-white/10 bg-[#0D111A]">
        <div className="mx-auto max-w-7xl px-5 py-16 lg:px-8">
          <div className="max-w-2xl">
            <p className="font-mono-tech text-xs uppercase tracking-widest text-violet-400">
              Engineering Capabilities
            </p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-white">
              Built for Grounded Spatial Inspection
            </h2>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ title, desc, icon: Icon }) => (
              <div key={title} className="mm-panel rounded-xl p-5">
                <div className="inline-flex rounded-lg border border-blue-500/25 bg-blue-500/10 p-2.5 text-blue-400">
                  <Icon className="h-4 w-4" />
                </div>
                <h3 className="mt-4 font-display text-base font-semibold text-slate-100">{title}</h3>
                <p className="mt-2 text-xs text-slate-400 leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Technology Overview */}
      <section id="architecture" className="mx-auto max-w-7xl px-5 py-16 lg:px-8">
        <div className="mm-panel rounded-2xl p-6 sm:p-8 grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7 space-y-3">
            <p className="font-mono-tech text-xs uppercase tracking-widest text-blue-400">
              Technology Stack
            </p>
            <h2 className="font-display text-2xl font-bold text-white">
              Modular Photogrammetry + Multimodal AI Architecture
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              MatterMind pairs a React + Three.js WebGL inspection studio with a FastAPI + SQLAlchemy
              backend, OpenCV/Trimesh geometry tooling, a subprocess-safe COLMAP reconstruction
              adapter, and server-side Gemini multimodal analysis.
            </p>
          </div>
          <div className="lg:col-span-5 grid grid-cols-2 gap-3 font-mono-tech text-xs">
            {[
              ['Frontend', 'React 18 · TypeScript · R3F'],
              ['3D Runtime', 'Three.js · GLTFLoader · IBL'],
              ['Backend API', 'FastAPI · SQLAlchemy · SQLite'],
              ['CV Pipeline', 'OpenCV · Pillow · Trimesh'],
              ['Photogrammetry', 'COLMAP Subprocess Adapter'],
              ['AI Reasoning', 'Gemini API (Server-Side)'],
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg border border-white/10 bg-slate-950/60 p-3">
                <div className="text-[10px] uppercase text-slate-400">{k}</div>
                <div className="mt-1 text-slate-100">{v}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Final CTA */}
        <div className="mt-12 flex flex-col sm:flex-row items-center justify-between gap-4 rounded-2xl border border-blue-500/25 bg-gradient-to-r from-blue-950/35 via-[#10141D] to-violet-950/35 p-6 sm:p-8">
          <div>
            <h3 className="font-display text-xl font-bold text-white">
              Ready to Inspect Your First Digital Twin?
            </h3>
            <p className="mt-1 text-sm text-slate-300">
              Explore pre-loaded CAD sample twins immediately or upload multi-view photographs for
              pipeline validation.
            </p>
          </div>
          <Link
            to="/workspace"
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-500"
          >
            Enter MatterMind Studio
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/10 bg-[#07090D]">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-4 px-5 py-6 text-xs text-slate-400 lg:px-8">
          <BrandLogo size={24} />
          <p>MatterMind — AI-Powered 3D Object Reconstruction &amp; Digital Twin Studio</p>
          <div className="flex items-center gap-4">
            <Link to="/workspace" className="hover:text-slate-200">Workspace</Link>
            <Link to="/library" className="hover:text-slate-200">Library</Link>
            <Link to="/settings" className="hover:text-slate-200">Settings</Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
