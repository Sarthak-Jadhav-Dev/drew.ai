import { track } from '../../../utils/stageTimer.js';
import type { LLMProvider } from '../llmProvider.js';
import type { NoteTakerConfig, PageHeading, PageNote } from '../types.js';
import {
  sanitizeMermaidCode,
  type EnrichmentBlockInput,
  type WorkerBlockType,
} from '../workerTypes.js';

const ELIGIBLE_TYPES = new Set<WorkerBlockType>([
  'definition',
  'behavior',
  'example',
  'procedure',
]);

export interface OptionalEnrichmentResult {
  page_notes: PageNote[];
  enriched_blocks: number;
  tips_added: number;
  pitfalls_added: number;
  diagrams_added: number;
  skipped: boolean;
}

/**
 * Step 2 — Optional Additive Enrichment Layer.
 *
 * Runs AFTER the core pipeline produces clean, concept-based, properly classified blocks.
 * Strictly ADDITIVE:
 * - Never modifies existing block headings, block types, or original note text.
 * - Only appends non-obvious `💡 Tip` / `⚠ Common Pitfall` callouts and optional
 *   Mermaid flow diagrams on eligible blocks (skipping history/aside/filler/short notes).
 * - Completely skippable via `config.enableEnrichment = false` (zero extra tokens/latency).
 * - Fails open cleanly if the LLM call errors, preserving core notes intact.
 */
export async function runOptionalEnrichmentPass(params: {
  pageNotes: PageNote[];
  provider: LLMProvider;
  config: NoteTakerConfig;
}): Promise<OptionalEnrichmentResult> {
  const { pageNotes, provider, config } = params;

  if (!config.enableEnrichment || !provider.runEnrichmentCall) {
    return {
      page_notes: pageNotes,
      enriched_blocks: 0,
      tips_added: 0,
      pitfalls_added: 0,
      diagrams_added: 0,
      skipped: true,
    };
  }

  // Collect references to eligible blocks ONLY (compact, targeted pass)
  const targets: Array<{ heading: PageHeading; input: EnrichmentBlockInput }> = [];

  for (const page of pageNotes) {
    for (const h of page.headings) {
      const kind = (h.section_kind ?? 'continuation') as WorkerBlockType;
      if (!ELIGIBLE_TYPES.has(kind)) continue;
      if (h.content_markdown.trim().length < 28) continue;

      const idx = targets.length;
      targets.push({
        heading: h,
        input: {
          block_index: idx,
          heading: h.heading,
          block_type: kind,
          content_markdown: h.content_markdown.slice(0, 800),
          has_mermaid: /```mermaid/i.test(h.content_markdown),
        },
      });
    }
  }

  if (targets.length === 0) {
    return {
      page_notes: pageNotes,
      enriched_blocks: 0,
      tips_added: 0,
      pitfalls_added: 0,
      diagrams_added: 0,
      skipped: false,
    };
  }

  // Run one lightweight batched call (or bounded chunks for very large lectures)
  const chunkSize = 12;
  let tipsAdded = 0;
  let pitfallsAdded = 0;
  let diagramsAdded = 0;
  const enrichedSet = new Set<number>();

  await track('optional_enrichment', async () => {
    const batches: EnrichmentBlockInput[][] = [];
    for (let i = 0; i < targets.length; i += chunkSize) {
      batches.push(targets.slice(i, i + chunkSize).map((t) => t.input));
    }

    const batchResults = await Promise.all(
      batches.map((batch) =>
        provider.runEnrichmentCall!(batch).catch((err) => {
          console.warn(
            '[enrichment] Batch skipped due to error:',
            err instanceof Error ? err.message : err
          );
          return [];
        })
      )
    );

    for (const suggestions of batchResults) {
      for (const s of suggestions) {
        const target = targets[s.block_index];
        if (!target) continue;

        const additions: string[] = [];
        const tip = typeof s.tip === 'string' ? s.tip.trim() : '';
        const pitfall = typeof s.pitfall === 'string' ? s.pitfall.trim() : '';
        const mermaidCode = !target.input.has_mermaid ? sanitizeMermaidCode(s.mermaid_code) : null;

        if (tip) {
          additions.push(`> **💡 Tip:** ${tip}`);
          tipsAdded += 1;
        }
        if (pitfall) {
          additions.push(`> **⚠ Common Pitfall:** ${pitfall}`);
          pitfallsAdded += 1;
        }
        if (mermaidCode) {
          const caption = typeof s.diagram_caption === 'string' && s.diagram_caption.trim()
            ? s.diagram_caption.trim()
            : `Process flow: ${target.heading.heading}`;
          additions.push(`> **Diagram:** ${caption}\n\n\`\`\`mermaid\n${mermaidCode}\n\`\`\``);
          diagramsAdded += 1;
        }

        if (additions.length > 0) {
          // STRICTLY append — never mutate existing heading, type, or original content_markdown
          target.heading.content_markdown = `${target.heading.content_markdown}\n\n${additions.join('\n\n')}`;
          enrichedSet.add(s.block_index);
        }
      }
    }
  });

  return {
    page_notes: pageNotes,
    enriched_blocks: enrichedSet.size,
    tips_added: tipsAdded,
    pitfalls_added: pitfallsAdded,
    diagrams_added: diagramsAdded,
    skipped: false,
  };
}
