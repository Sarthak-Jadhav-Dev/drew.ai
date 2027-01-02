import { useEffect, useId, useState } from 'react';

let mermaidConfigured = false;

async function getMermaid() {
  const mod = await import('mermaid');
  const mermaid = mod.default;
  if (!mermaidConfigured) {
    mermaid.initialize({
      startOnLoad: false,
      theme: 'neutral',
      securityLevel: 'strict',
      fontFamily: '"DM Sans", "Poppins", sans-serif',
      flowchart: {
        useMaxWidth: true,
        curve: 'basis',
      },
      sequence: { useMaxWidth: true },
    });
    mermaidConfigured = true;
  }
  return mermaid;
}

/**
 * Compile every `<pre class="mermaid">` inside a same-origin preview iframe into inline SVG.
 * Keeps `sandbox="allow-same-origin"` (no scripts enabled inside the iframe).
 */
export async function compileMermaidInDocument(doc: Document | null): Promise<void> {
  if (!doc) return;
  const nodes = Array.from(doc.querySelectorAll('pre.mermaid'));
  if (nodes.length === 0) return;

  const mermaid = await getMermaid();
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const code = (node.textContent || '').trim();
    if (!code) continue;

    try {
      const renderId = `drew-preview-mermaid-${Date.now()}-${i}`;
      const { svg } = await mermaid.render(renderId, code);
      const wrapper = doc.createElement('div');
      wrapper.className = 'mermaid-svg-wrap';
      wrapper.innerHTML = svg;
      const svgEl = wrapper.querySelector('svg');
      if (svgEl) {
        svgEl.style.maxWidth = '100%';
        svgEl.style.height = 'auto';
        svgEl.style.display = 'block';
        svgEl.style.margin = '0 auto';
      }
      node.replaceWith(wrapper);
    } catch {
      const fallback = doc.createElement('div');
      fallback.className = 'diagram-placeholder';
      const caption = node.closest('figure')?.querySelector('figcaption')?.textContent?.trim();
      fallback.textContent = caption ? `[diagram: ${caption}]` : '[diagram could not be compiled]';
      node.replaceWith(fallback);
    }
  }
}

/**
 * Inline Mermaid SVG renderer for the Notes tab Markdown blocks.
 */
export function MermaidBlock({ code }: { code: string }) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSvg(null);
    setFailed(false);

    (async () => {
      try {
        const mermaid = await getMermaid();
        const { svg: rendered } = await mermaid.render(`drew-note-mermaid-${reactId}`, code.trim());
        if (!cancelled) setSvg(rendered);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [code, reactId]);

  if (failed) {
    return (
      <div className="my-3 rounded-lg border border-dashed border-border bg-surface-2/60 px-3 py-2 text-xs italic text-muted">
        Diagram could not be compiled.
      </div>
    );
  }

  if (!svg) {
    return (
      <div className="my-3 h-24 animate-pulse rounded-lg border border-border bg-surface-2/60" />
    );
  }

  return (
    <figure className="my-3 overflow-hidden rounded-xl border border-border bg-white p-3">
      <div
        className="flex justify-center [&_svg]:h-auto [&_svg]:max-w-full"
        // Output is sanitized by Mermaid with `securityLevel: 'strict'`
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    </figure>
  );
}
