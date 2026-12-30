import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Cpu, HelpCircle, Loader2, Send, Sparkles } from 'lucide-react';
import { api } from '../../lib/api';
import type { AIAnalyzeResponse, AIAskResponse, EpistemicFindings, ProjectDetail } from '../../types/api';

interface ObjectIntelligencePanelProps {
  project: ProjectDetail;
  geminiConfigured: boolean;
  onAnalysisSaved?: () => void;
}

const EpistemicSection: React.FC<{ breakdown: EpistemicFindings }> = ({ breakdown }) => (
  <div className="space-y-2.5 text-xs">
    <div className="rounded-lg border border-emerald-500/25 bg-emerald-950/15 p-3">
      <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Visually Observed / Measured Details
      </div>
      <ul className="mt-1.5 space-y-1 text-slate-300 list-disc pl-4">
        {breakdown.visually_observed_details.length > 0 ? (
          breakdown.visually_observed_details.map((item, i) => <li key={i}>{item}</li>)
        ) : (
          <li>No direct visual observations recorded.</li>
        )}
      </ul>
    </div>

    {breakdown.reasonable_interpretations.length > 0 && (
      <div className="rounded-lg border border-blue-500/25 bg-blue-950/15 p-3">
        <div className="flex items-center gap-1.5 font-semibold text-blue-300">
          <Sparkles className="h-3.5 w-3.5" />
          Reasonable Engineering Interpretations
        </div>
        <ul className="mt-1.5 space-y-1 text-slate-300 list-disc pl-4">
          {breakdown.reasonable_interpretations.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      </div>
    )}

    <div className="rounded-lg border border-amber-500/25 bg-amber-950/15 p-3">
      <div className="flex items-center gap-1.5 font-semibold text-amber-300">
        <HelpCircle className="h-3.5 w-3.5" />
        Uncertain / Unverifiable From Surface Views
      </div>
      <ul className="mt-1.5 space-y-1 text-slate-300 list-disc pl-4">
        {breakdown.uncertain_or_unverifiable.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  </div>
);

export const ObjectIntelligencePanel: React.FC<ObjectIntelligencePanelProps> = ({
  project,
  geminiConfigured,
  onAnalysisSaved,
}) => {
  const [focus, setFocus] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<AIAnalyzeResponse | null>(null);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [qaHistory, setQaHistory] = useState<AIAskResponse[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleAnalyze = async () => {
    setAnalyzing(true);
    setErrorMsg(null);
    try {
      const res = await api.analyzeObject(project.id, focus.trim() || undefined);
      setAnalysis(res);
      onAnalysisSaved?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Object analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || asking) return;
    setAsking(true);
    setErrorMsg(null);
    try {
      const res = await api.askQuestion(project.id, question.trim());
      setQaHistory((prev) => [res, ...prev]);
      setQuestion('');
      onAnalysisSaved?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Question request failed.');
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Configuration Notice */}
      <div
        className={`rounded-xl border p-3.5 text-xs ${
          geminiConfigured
            ? 'border-blue-500/30 bg-blue-500/10 text-blue-200'
            : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
        }`}
      >
        <div className="flex items-start gap-2">
          <Cpu className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">
              {geminiConfigured
                ? 'Gemini Multimodal Intelligence Active (Backend Proxy)'
                : 'Gemini API Not Configured — Deterministic Metadata Mode'}
            </p>
            <p className="mt-1 text-slate-300 leading-relaxed">
              {geminiConfigured
                ? 'Analysis sends project photos and mesh metadata directly from the backend to Gemini and separates direct observations from interpretations.'
                : 'GEMINI_API_KEY is unset on the backend. Running analysis or Q&A will return verified geometric metadata, mesh component lists, and annotations without fabricating AI inference.'}
            </p>
          </div>
        </div>
      </div>

      {/* Run Analysis Card */}
      <div className="mm-panel rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-display text-sm font-semibold text-slate-100">
            Object &amp; Component Inspection
          </h4>
          <span className="font-mono-tech text-[11px] text-slate-400">
            {project.images.length} photo(s) · {project.annotations.length} pin(s)
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
            placeholder="Optional inspection focus (e.g., fastener spacing, rotor wear)..."
            className="flex-1 rounded-lg border border-white/10 bg-slate-950/70 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500/60 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleAnalyze}
            disabled={analyzing}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-60"
          >
            {analyzing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {geminiConfigured ? 'Analyze with Gemini' : 'Inspect Metadata'}
          </button>
        </div>

        {errorMsg && (
          <div className="flex items-center gap-2 rounded-lg border border-rose-500/35 bg-rose-950/20 px-3 py-2 text-xs text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {analysis && (
          <div className="mt-3 space-y-3 border-t border-white/10 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h5 className="font-display text-sm font-semibold text-slate-100">
                  {analysis.object_name}
                </h5>
                <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                  {analysis.general_description}
                </p>
              </div>
              <span className="rounded border border-white/10 bg-white/5 px-2 py-0.5 font-mono-tech text-[10px] text-slate-300">
                {analysis.ai_available ? `AI: ${analysis.model_used}` : 'NON-AI METADATA VIEW'}
              </span>
            </div>

            {analysis.limitation_notice && (
              <p className="rounded-lg border border-amber-500/25 bg-amber-950/20 px-3 py-2 text-xs text-amber-200">
                {analysis.limitation_notice}
              </p>
            )}

            {analysis.visible_components.length > 0 && (
              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Identified Components
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {analysis.visible_components.map((comp, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-white/10 bg-slate-950/60 p-2.5 text-xs"
                    >
                      <p className="font-semibold text-slate-100">{comp.name}</p>
                      <p className="mt-0.5 text-slate-400">{comp.visual_evidence}</p>
                      <p className="mt-1 text-[11px] text-blue-300">{comp.estimated_role}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <EpistemicSection breakdown={analysis.epistemic_breakdown} />
          </div>
        )}
      </div>

      {/* Natural Language Q&A */}
      <div className="mm-panel rounded-xl p-4 space-y-3">
        <h4 className="font-display text-sm font-semibold text-slate-100">
          Object Q&amp;A
        </h4>
        <form onSubmit={handleAsk} className="flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about visible parts, bounding dimensions, or annotations..."
            className="flex-1 rounded-lg border border-white/10 bg-slate-950/70 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-violet-500/60 focus:outline-none"
          />
          <button
            type="submit"
            disabled={asking || question.trim().length < 2}
            className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-violet-500 disabled:opacity-50"
          >
            {asking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            Ask
          </button>
        </form>

        {qaHistory.length > 0 && (
          <div className="space-y-3 pt-1">
            {qaHistory.map((item) => (
              <div
                key={item.analysis_id}
                className="rounded-lg border border-white/10 bg-slate-950/60 p-3 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-blue-300">Q: {item.question}</p>
                  <span className="font-mono-tech text-[10px] text-slate-400">
                    {item.ai_available ? item.model_used : 'METADATA FALLBACK'}
                  </span>
                </div>
                <p className="text-slate-200 leading-relaxed">{item.answer}</p>
                <p className="text-[11px] text-slate-400">{item.confidence_note}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
