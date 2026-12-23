import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import type {
  ExportRecord,
  HealthResponse,
  LectureSummary,
  PreviewResponse,
  StoredLecture,
  TemplateId,
  TemplateMetadata,
} from './types';

type ActiveStep = 'ingest' | 'notetaker' | 'render';
type InspectorTab = 'pages' | 'concepts' | 'audit' | 'renderdoc';

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [templates, setTemplates] = useState<TemplateMetadata[]>([]);
  const [lectures, setLectures] = useState<LectureSummary[]>([]);
  const [activeStep, setActiveStep] = useState<ActiveStep>('ingest');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('pages');
  const [selectedLecture, setSelectedLecture] = useState<StoredLecture | null>(null);

  // Ingest state
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [titleOverride, setTitleOverride] = useState('');
  const [courseOverride, setCourseOverride] = useState('');
  const [rawJson, setRawJson] = useState('');

  // Render state
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateId | undefined>(undefined);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [lastExport, setLastExport] = useState<ExportRecord | null>(null);

  // UI feedback
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refreshLectures = useCallback(async () => {
    try {
      const res = await api.listLectures();
      setLectures(res.lectures);
    } catch {
      // ignore initial connection errors; shown via health
    }
  }, []);

  useEffect(() => {
    api.health().then(setHealth).catch(() => setHealth(null));
    api.templates().then((r) => setTemplates(r.templates)).catch(() => {});
    refreshLectures();
  }, [refreshLectures]);

  const loadPreview = useCallback(
    async (lecture: StoredLecture, templateId?: TemplateId) => {
      try {
        const res = await api.preview({
          lectureId: lecture.id,
          render_document: lecture.render_document,
          template_id: templateId,
        });
        setPreview(res);
        if (!templateId) {
          setSelectedTemplate(res.selection.heuristic_template_id);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Preview failed.');
      }
    },
    []
  );

  const openLecture = async (id: string) => {
    setError(null);
    setBusy(true);
    try {
      const lecture = await api.getLecture(id);
      setSelectedLecture(lecture);
      setSelectedTemplate(undefined);
      setActiveStep('notetaker');
      await loadPreview(lecture);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open lecture.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunSample = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const lecture = await api.runSampleNoteTaker();
      setSelectedLecture(lecture);
      setSelectedTemplate(undefined);
      setNotice(`Processed "${lecture.title}" through Stages 0–7 (${lecture.page_notes.length} page(s), ${lecture.concepts.length} concept(s)).`);
      await refreshLectures();
      setActiveStep('notetaker');
      await loadPreview(lecture);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sample pipeline run failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleYouTubeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!youtubeUrl.trim()) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const lecture = await api.ingestYouTube({
        url: youtubeUrl.trim(),
        title: titleOverride.trim() || undefined,
        course: courseOverride.trim() || undefined,
      });
      setSelectedLecture(lecture);
      setSelectedTemplate(undefined);
      setNotice(`Transcribed (${lecture.transcript_source}) and synthesized "${lecture.title}".`);
      await refreshLectures();
      setActiveStep('notetaker');
      await loadPreview(lecture);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'YouTube transcription failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleJsonSubmit = async () => {
    setError(null);
    setNotice(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      setError('Transcript JSON is not valid JSON.');
      return;
    }
    setBusy(true);
    try {
      const lecture = await api.runJsonNoteTaker(parsed);
      setSelectedLecture(lecture);
      setSelectedTemplate(undefined);
      setNotice(`Synthesized "${lecture.title}" from uploaded JSON.`);
      await refreshLectures();
      setActiveStep('notetaker');
      await loadPreview(lecture);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run Note-Taker on JSON.');
    } finally {
      setBusy(false);
    }
  };

  const handleSelectTemplate = async (templateId: TemplateId) => {
    if (!selectedLecture) return;
    setSelectedTemplate(templateId);
    setError(null);
    await loadPreview(selectedLecture, templateId);
  };

  const handleExportPdf = async (skipCache = false) => {
    if (!selectedLecture) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const rec = await api.exportPdf({
        lectureId: selectedLecture.id,
        render_document: selectedLecture.render_document,
        template_id: selectedTemplate,
        skip_cache: skipCache,
      });
      setLastExport(rec);
      const updated = await api.getLecture(selectedLecture.id);
      setSelectedLecture(updated);
      await refreshLectures();
      setNotice(
        rec.cached
          ? `Cache hit! Reused ${rec.file} (identical Render Document + template).`
          : `Exported ${rec.file} (${rec.page_count_rendered} PDF page(s), Layout QA passed).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">D</div>
          <div>
            <div className="brand-title">drew.ai</div>
            <div className="brand-sub">Transcript → Incremental Note-Taker → Deterministic PDF Renderer</div>
          </div>
        </div>
        <div className="status-pills">
          <span className={`pill ${health?.ok ? 'ok' : ''}`}>
            {health?.ok ? 'API Online' : 'API Offline'}
          </span>
          {health && <span className="pill">DB: {health.database}</span>}
          {health && <span className="pill">LLM: {health.llm_mode}</span>}
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <div className="stage-nav">
            <button
              className={`stage-btn ${activeStep === 'ingest' ? 'active' : ''}`}
              onClick={() => setActiveStep('ingest')}
            >
              <div className="stage-num">Phase 1 · Python</div>
              <div className="stage-label">Transcript Ingestion</div>
              <div className="stage-desc">YouTube captions or ASR fallback</div>
            </button>

            <button
              className={`stage-btn ${activeStep === 'notetaker' ? 'active' : ''}`}
              disabled={!selectedLecture}
              onClick={() => setActiveStep('notetaker')}
            >
              <div className="stage-num">Module 1 · Stages 0–7</div>
              <div className="stage-label">Incremental Note-Taker</div>
              <div className="stage-desc">Pages, Concept Index &amp; Audit</div>
            </button>

            <button
              className={`stage-btn ${activeStep === 'render' ? 'active' : ''}`}
              disabled={!selectedLecture}
              onClick={() => {
                setActiveStep('render');
                if (selectedLecture && !preview) {
                  void loadPreview(selectedLecture, selectedTemplate);
                }
              }}
            >
              <div className="stage-num">Module 2 · Stages A–E</div>
              <div className="stage-label">Render &amp; PDF Export</div>
              <div className="stage-desc">Templates, Layout QA &amp; Versions</div>
            </button>
          </div>

          <div>
            <h3 className="sidebar-section-title">Processed Lectures ({lectures.length})</h3>
            <div className="lecture-list">
              {lectures.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                  No lectures yet. Run the sample lecture or ingest a YouTube URL.
                </div>
              ) : (
                lectures.map((lec) => (
                  <button
                    key={lec.id}
                    className={`lecture-item ${selectedLecture?.id === lec.id ? 'selected' : ''}`}
                    onClick={() => void openLecture(lec.id)}
                  >
                    <div className="lecture-item-title">{lec.title}</div>
                    <div className="lecture-item-meta">
                      {lec.page_count} pages · {lec.concept_count} concepts · {lec.export_count} PDFs
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </aside>

        <main className="main-area">
          {error && (
            <div className="banner error">
              <span>{error}</span>
              <button className="btn" onClick={() => setError(null)}>Dismiss</button>
            </div>
          )}
          {notice && (
            <div className="banner success">
              <span>{notice}</span>
              <button className="btn" onClick={() => setNotice(null)}>Dismiss</button>
            </div>
          )}

          {activeStep === 'ingest' && (
            <>
              <div className="card">
                <h2>Quick Start — Try the Full Pipeline Instantly</h2>
                <p className="muted">
                  Run a built-in Calculus lecture (definitions, exam-relevant asides, step-by-step worked examples, and a live correction) through Stages 0–7 and preview all 3 deterministic PDF templates.
                </p>
                <div className="btn-row">
                  <button className="btn primary" disabled={busy} onClick={() => void handleRunSample()}>
                    {busy ? 'Running Pipeline...' : 'Run Sample Lecture (Chain Rule)'}
                  </button>
                </div>
              </div>

              <div className="grid-2">
                <div className="card">
                  <h2>YouTube URL (Transcript-PRD Pipeline)</h2>
                  <p className="muted">
                    Calls Python <code>Transcript-Pipeline/main.py</code>: fast captions first, automatic local <code>faster-whisper</code> fallback if needed.
                  </p>
                  <form onSubmit={(e) => void handleYouTubeSubmit(e)}>
                    <div className="field">
                      <label>YouTube URL</label>
                      <input
                        type="url"
                        placeholder="https://www.youtube.com/watch?v=..."
                        value={youtubeUrl}
                        onChange={(e) => setYoutubeUrl(e.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label>Lecture Title (optional)</label>
                      <input
                        type="text"
                        placeholder="Lecture 4: The Chain Rule"
                        value={titleOverride}
                        onChange={(e) => setTitleOverride(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label>Course (optional)</label>
                      <input
                        type="text"
                        placeholder="Calculus I"
                        value={courseOverride}
                        onChange={(e) => setCourseOverride(e.target.value)}
                      />
                    </div>
                    <button className="btn primary" type="submit" disabled={busy}>
                      {busy ? 'Transcribing...' : 'Fetch Transcript & Generate Notes'}
                    </button>
                  </form>
                </div>

                <div className="card">
                  <h2>Upload / Paste Transcript JSON</h2>
                  <p className="muted">
                    Accepts Module 1&apos;s Input Contract: <code>{'{ video_id, title, transcript: [{ start, duration, text }] }'}</code>.
                  </p>
                  <div className="field">
                    <label>Lecture JSON</label>
                    <textarea
                      placeholder='{"video_id":"abc123def45","title":"My Lecture","transcript":[{"start":0,"duration":5,"text":"Welcome..."}]}'
                      value={rawJson}
                      onChange={(e) => setRawJson(e.target.value)}
                    />
                  </div>
                  <button
                    className="btn primary"
                    disabled={busy || !rawJson.trim()}
                    onClick={() => void handleJsonSubmit()}
                  >
                    {busy ? 'Processing...' : 'Run Module 1 Note-Taker'}
                  </button>
                </div>
              </div>
            </>
          )}

          {activeStep === 'notetaker' && selectedLecture && (
            <>
              <div className="kpi-grid">
                <div className="kpi">
                  <div className="kpi-val">{selectedLecture.page_notes.length}</div>
                  <div className="kpi-lbl">Segmented Pages (Stage 1)</div>
                </div>
                <div className="kpi">
                  <div className="kpi-val">{selectedLecture.concepts.length}</div>
                  <div className="kpi-lbl">Concept Index Notes (Stage 3/6)</div>
                </div>
                <div className="kpi">
                  <div className="kpi-val">{selectedLecture.corrections.length}</div>
                  <div className="kpi-lbl">Corrections Logged (Stage 2/4/7)</div>
                </div>
                <div className="kpi">
                  <div className="kpi-val">{selectedLecture.drift_reports.length}</div>
                  <div className="kpi-lbl">Checkpoint Drift Reports (Stage 7)</div>
                </div>
              </div>

              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 12 }}>
                  <div>
                    <h2>{selectedLecture.title}</h2>
                    <p className="muted" style={{ marginBottom: 0 }}>
                      {selectedLecture.course} · {selectedLecture.date} · Source: <code>{selectedLecture.transcript_source}</code> · Timestamp confidence: <strong>{selectedLecture.timestamp_confidence}</strong> · LLM mode: <code>{selectedLecture.provider_mode}</code>
                    </p>
                  </div>
                  <button className="btn primary" onClick={() => setActiveStep('render')}>
                    Proceed to Render &amp; PDF →
                  </button>
                </div>

                <div className="tabs">
                  <button className={`tab-btn ${inspectorTab === 'pages' ? 'active' : ''}`} onClick={() => setInspectorTab('pages')}>
                    Page Notes ({selectedLecture.page_notes.length})
                  </button>
                  <button className={`tab-btn ${inspectorTab === 'concepts' ? 'active' : ''}`} onClick={() => setInspectorTab('concepts')}>
                    Concept Index ({selectedLecture.concepts.length})
                  </button>
                  <button className={`tab-btn ${inspectorTab === 'audit' ? 'active' : ''}`} onClick={() => setInspectorTab('audit')}>
                    Revision &amp; Audit ({selectedLecture.corrections.length + selectedLecture.stripped_citations.length})
                  </button>
                  <button className={`tab-btn ${inspectorTab === 'renderdoc' ? 'active' : ''}`} onClick={() => setInspectorTab('renderdoc')}>
                    Render Document Contract
                  </button>
                </div>

                <div style={{ marginTop: 14 }}>
                  {inspectorTab === 'pages' &&
                    selectedLecture.page_notes.map((page) => (
                      <div key={page.page_number} style={{ marginBottom: 18 }}>
                        <h3 style={{ margin: '0 0 8px 0', fontSize: 14 }}>
                          Page {page.page_number}{' '}
                          <span style={{ fontWeight: 400, color: 'var(--ink-muted)', fontSize: 12 }}>
                            ({Math.round(page.timestamp_range[0])}s – {Math.round(page.timestamp_range[1])}s)
                          </span>
                        </h3>
                        {page.headings.map((h, idx) => (
                          <div key={idx} className="note-card">
                            <div className="note-card-head">
                              <span className={`badge ${h.type}`}>{h.type}</span>
                              {h.section_kind && <span className={`badge ${h.section_kind}`}>{h.section_kind}</span>}
                              {h.callout && <span className="badge aside">★ {h.callout}</span>}
                              <strong>{h.heading}</strong>
                              {h.citation_ts && (
                                <span style={{ marginLeft: 'auto', fontSize: 11.5, color: 'var(--ink-muted)' }}>
                                  {h.citation_ts}
                                </span>
                              )}
                            </div>
                            <div style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{h.content_markdown}</div>
                            {h.links.length > 0 && (
                              <div style={{ marginTop: 6, fontSize: 11.5, color: 'var(--accent)' }}>
                                Grounded links: {h.links.map((l) => `${l.relation} → ${l.concept_id} (${l.citation_ts})`).join(', ')}
                              </div>
                            )}
                            {h.supersedes && (
                              <div style={{ marginTop: 6, fontSize: 11.5, color: 'var(--err)' }}>
                                Supersedes {h.supersedes.target_kind} <code>{h.supersedes.target}</code>: {h.supersedes.reason}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ))}

                  {inspectorTab === 'concepts' &&
                    selectedLecture.concepts.map((c) => (
                      <div key={c.concept_id} className="note-card">
                        <div className="note-card-head">
                          <code>{c.concept_id}</code>
                          <span className={`badge ${c.status}`}>{c.status}</span>
                          <strong>{c.title}</strong>
                          <span style={{ marginLeft: 'auto', fontSize: 11.5, color: 'var(--ink-muted)' }}>
                            First seen Page {c.first_page} · Importance {Math.round(c.importance * 100)}%
                          </span>
                        </div>
                        <div style={{ fontSize: 13, marginBottom: 6 }}>{c.description}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                          Keywords: {c.keywords.join(', ') || '—'}
                          {c.superseded_by ? ` · Superseded by: ${c.superseded_by}` : ''}
                        </div>
                        {c.evolution_log.length > 0 && (
                          <div style={{ marginTop: 6, fontSize: 11.5, color: 'var(--warn)' }}>
                            Evolution: {c.evolution_log.map((e) => `Page ${e.page}: ${e.change}`).join(' | ')}
                          </div>
                        )}
                      </div>
                    ))}

                  {inspectorTab === 'audit' && (
                    <>
                      <h4 style={{ margin: '0 0 8px 0' }}>Corrections Log ({selectedLecture.corrections.length})</h4>
                      {selectedLecture.corrections.length === 0 ? (
                        <p className="muted">No corrections logged.</p>
                      ) : (
                        selectedLecture.corrections.map((corr, i) => (
                          <div key={i} className="note-card">
                            <div className="note-card-head">
                              <span className="badge correction">{corr.resolution}</span>
                              <strong>Page {corr.page_number} · supersedes {corr.supersedes}</strong>
                              <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>Cue: &ldquo;{corr.cue_phrase}&rdquo;</span>
                            </div>
                            <div style={{ fontSize: 12.5 }}>{corr.reason}</div>
                          </div>
                        ))
                      )}

                      <h4 style={{ margin: '14px 0 8px 0' }}>Stage 5 Stripped Citations ({selectedLecture.stripped_citations.length})</h4>
                      {selectedLecture.stripped_citations.length === 0 ? (
                        <p className="muted">All emitted citations passed grounding verification.</p>
                      ) : (
                        selectedLecture.stripped_citations.map((s, i) => (
                          <div key={i} className="note-card">
                            <strong>Page {s.page_number} — {s.heading}</strong>: stripped <code>{s.target}</code> ({s.reason})
                          </div>
                        ))
                      )}

                      <h4 style={{ margin: '14px 0 8px 0' }}>Stage 7 Checkpoint Drift Reports ({selectedLecture.drift_reports.length})</h4>
                      {selectedLecture.drift_reports.map((rep, i) => (
                        <div key={i} className="note-card">
                          <div className="note-card-head">
                            <span className={`badge ${rep.status === 'clean' ? 'clean' : 'correction'}`}>{rep.status}</span>
                            <strong>Pages {rep.page_range[0]}–{rep.page_range[1]}</strong>
                          </div>
                          <div style={{ fontSize: 12.5 }}>
                            {rep.findings.length === 0
                              ? 'No incremental drift detected against raw transcript span.'
                              : rep.findings.map((f, j) => <div key={j}>• [{f.kind}] {f.description}</div>)}
                          </div>
                        </div>
                      ))}

                      <h4 style={{ margin: '14px 0 8px 0' }}>Cost &amp; Call Summary</h4>
                      <pre className="code-block">{JSON.stringify(selectedLecture.cost_summary, null, 2)}</pre>
                    </>
                  )}

                  {inspectorTab === 'renderdoc' && (
                    <pre className="code-block">{JSON.stringify(selectedLecture.render_document, null, 2)}</pre>
                  )}
                </div>
              </div>
            </>
          )}

          {activeStep === 'render' && selectedLecture && (
            <>
              <div className="card">
                <h2>Stage A — Template Selection (Deterministic Heuristic)</h2>
                {preview && (
                  <p className="muted">
                    <strong>Heuristic Recommendation:</strong> <code>{preview.selection.heuristic_template_id}</code> — {preview.selection.heuristic_reason}
                  </p>
                )}

                <div className="template-grid">
                  {templates.map((tpl) => {
                    const isRecommended = preview?.selection.heuristic_template_id === tpl.id;
                    const isSelected = (selectedTemplate ?? preview?.selection.template_id) === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        className={`template-card ${isSelected ? 'selected' : ''}`}
                        onClick={() => void handleSelectTemplate(tpl.id)}
                      >
                        <div className="template-card-head">
                          <strong>{tpl.name}</strong>
                          {isRecommended && <span className="rec-tag">Recommended</span>}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginBottom: 4 }}>
                          {tpl.description}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                          Best for: {tpl.best_for}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="btn-row">
                  <button className="btn primary" disabled={busy} onClick={() => void handleExportPdf(false)}>
                    {busy ? 'Rendering & Running Layout QA...' : 'Export Versioned PDF'}
                  </button>
                  <button className="btn" disabled={busy} onClick={() => void handleExportPdf(true)}>
                    Force New Version (Skip Cache)
                  </button>
                  {lastExport && (
                    <a className="btn" href={lastExport.download_url} target="_blank" rel="noreferrer">
                      Open Latest PDF ({lastExport.file}) ↗
                    </a>
                  )}
                </div>
              </div>

              <div className="card">
                <h2>Stage B &amp; C — Live Deterministic HTML Preview</h2>
                <p className="muted">
                  Zero LLM calls. Switching templates re-maps the exact same Render Document contract instantly.
                </p>
                {preview ? (
                  <iframe
                    className="preview-frame"
                    title="Rendered Lecture Preview"
                    srcDoc={preview.html}
                    sandbox="allow-same-origin"
                  />
                ) : (
                  <p className="muted">Loading preview...</p>
                )}
              </div>

              <div className="card">
                <h2>Stage E — Versioned PDF Exports ({selectedLecture.exports?.length ?? 0})</h2>
                {(!selectedLecture.exports || selectedLecture.exports.length === 0) ? (
                  <p className="muted">No PDFs exported for this lecture yet.</p>
                ) : (
                  selectedLecture.exports.map((exp) => (
                    <div key={`${exp.file}-${exp.exported_at}`} className="export-row">
                      <div>
                        <strong>{exp.file}</strong>{' '}
                        <span className="badge active">QA Passed</span>{' '}
                        {exp.cached && <span className="badge definition">Cached</span>}
                        <div className="export-row-meta">
                          Template: <code>{exp.template_id}</code> · {exp.page_count_rendered} pages · {Math.round(exp.size_bytes / 1024)} KB · Hash: <code>{exp.source_render_doc_hash.slice(0, 18)}…</code>
                        </div>
                      </div>
                      <a
                        className="btn"
                        href={exp.download_url || `/api/exports/${encodeURIComponent(exp.file)}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Download PDF
                      </a>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
