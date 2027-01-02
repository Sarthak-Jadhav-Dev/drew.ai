import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NOTE_TAKER_CONFIG,
  runNoteTakerPipeline,
  type LectureInput,
} from '../src/modules/note-taker/index.js';
import {
  DeterministicLocalProvider,
  normalizeWorkerBlocksResponse,
} from '../src/modules/note-taker/llmProvider.js';
import {
  isFillerOrGreetingSentence,
  isTranscriptFragmentHeading,
  normalizeTranscriptForPrompt,
} from '../src/modules/note-taker/utils.js';
import { previewRenderedLecture } from '../src/modules/renderer/index.js';

const HARNESS_SAMPLE_LECTURE: LectureInput = {
  video_id: 'harnessQual01',
  title: 'What is Harness Engineering (Beginner to Advanced)',
  course: 'AI Systems',
  transcript: [
    {
      start: 0,
      duration: 15,
      text: "Hello everyone, how's it going? Welcome back to the channel. Let's get started.",
    },
    {
      start: 16,
      duration: 28,
      text: 'Harness engineering was coined in February 2026 and popularized by agent engineering teams building reliable systems.',
    },
    {
      start: 45,
      duration: 30,
      text: 'Harness engineering is the practice of wrapping an LLM with tools, state management, and guardrails so multi-step tasks complete reliably.',
    },
    {
      start: 76,
      duration: 35,
      text: 'Compare prompt engineering vs context engineering vs harness engineering. Prompt engineering shapes the instruction sent to the model. Context engineering supplies relevant background data. Harness engineering manages execution loops, tools, and guardrails.',
    },
    {
      start: 112,
      duration: 30,
      text: "Okay? Let's move forward. With this, we look at runtime behavior. When asked about order status, the agent selects a tool, executes the lookup, and responds with a formatted summary.",
    },
    {
      start: 143,
      duration: 28,
      text: 'First create a folder for the project, activate the venv, and pip install the SDK to set up your environment.',
    },
    {
      start: 172,
      duration: 14,
      text: "Thanks for watching! Don't forget to like and subscribe. See you next time.",
    },
  ],
};

describe('Note-Generation Pipeline Quality Fixes (Issues 1–9)', () => {
  it('Issue 1: detects and strips greetings, intros, sign-offs, and filler transitions', () => {
    expect(isFillerOrGreetingSentence("Hello everyone, how's it going?")).toBe(true);
    expect(isFillerOrGreetingSentence("Okay? Let's move forward.")).toBe(true);
    expect(isFillerOrGreetingSentence("Thanks for watching! Don't forget to subscribe.")).toBe(true);
    expect(
      normalizeTranscriptForPrompt(
        "Hello everyone, how's it going? Harness engineering wraps an LLM with tools. Thanks for watching!"
      )
    ).toBe('Harness engineering wraps an LLM with tools.');
  });

  it('Issue 7: flags literal transcript-opening and truncated headings', () => {
    expect(isTranscriptFragmentHeading("Okay? Let's move forward. With this, we")).toBe(true);
    expect(isTranscriptFragmentHeading('Harness Engineering: Origin & Terminology')).toBe(false);
    expect(isTranscriptFragmentHeading('Prompt vs Context vs Harness Engineering')).toBe(false);
  });

  it('accepts { concept_outline, blocks } worker format, preserves block_type, drops filler blocks, and repairs bad headings', () => {
    const blocks = normalizeWorkerBlocksResponse(
      {
        concept_outline: ['Harness Engineering: Origin', 'Runtime Behavior'],
        blocks: [
          {
            topic: 'Intro',
            cue: 'Intro?',
            block_type: 'continuation',
            notes: ["Hello everyone, how's it going?"],
          },
          {
            topic: 'Harness Engineering: Origin & Terminology',
            cue: 'Harness origin?',
            block_type: 'history',
            notes: ['Coined in Feb 2026 and popularized by agent teams.'],
            key_terms: ['harness engineering'],
          },
          {
            topic: "Okay? Let's move forward. With this, we",
            cue: 'Tool routing?',
            block_type: 'behavior',
            notes: ['When asked for order status, agent selects lookup tool and returns formatted summary.'],
            key_terms: ['tool routing', 'agent'],
          },
        ],
      },
      1
    );

    expect(blocks).not.toBeNull();
    expect(blocks).toHaveLength(2);
    expect(blocks![0].block_type).toBe('history');
    expect(blocks![1].block_type).toBe('behavior');
    expect(isTranscriptFragmentHeading(blocks![1].topic)).toBe(false);
  });

  it('runs end-to-end fixing Issues 1–8 without enrichment, and adds Issue 9 only when enableEnrichment=true', async () => {
    const coreOnly = await runNoteTakerPipeline(HARNESS_SAMPLE_LECTURE, {
      config: { ...DEFAULT_NOTE_TAKER_CONFIG, enableEnrichment: false },
      provider: new DeterministicLocalProvider(),
    });

    const sectionsCore = coreOnly.render_document.sections;
    const allCoreText = sectionsCore.map((s) => `${s.heading}\n${s.content_markdown}`).join('\n');

    // Issue 1: zero greeting/sign-off text leaks into notes
    expect(allCoreText).not.toMatch(/hello everyone/i);
    expect(allCoreText).not.toMatch(/thanks for watching/i);
    expect(allCoreText).not.toMatch(/don't forget to like/i);

    // Issue 4 & 5: history, definition, behavior, procedure properly separated (NOT all definition!)
    const types = sectionsCore.map((s) => s.type);
    expect(types).toContain('history');
    expect(types).toContain('definition');
    expect(types).toContain('procedure');
    expect(types).toContain('behavior');

    // Issue 3: comparison rendered as Markdown table
    expect(allCoreText).toMatch(/\| Item \| What it does \| When to use \|/);

    // Issue 6: procedural setup condensed to 1 short line
    const procSection = sectionsCore.find((s) => s.type === 'procedure')!;
    expect(procSection.content_markdown.split('\n').length).toBeLessThanOrEqual(2);
    expect(procSection.content_markdown.length).toBeLessThan(200);

    // Issue 7: no literal transition headings
    for (const s of sectionsCore) {
      expect(isTranscriptFragmentHeading(s.heading)).toBe(false);
    }

    // Issue 9 OFF: no 💡 Tip or ⚠ Common Pitfall appended
    expect(allCoreText).not.toContain('💡 Tip:');
    expect(allCoreText).not.toContain('⚠ Common Pitfall:');

    // Issue 9 ON: optional enrichment strictly appends tips/pitfalls/diagrams without mutating headings/types
    const enriched = await runNoteTakerPipeline(HARNESS_SAMPLE_LECTURE, {
      config: { ...DEFAULT_NOTE_TAKER_CONFIG, enableEnrichment: true },
      provider: new DeterministicLocalProvider(),
    });

    const sectionsEnriched = enriched.render_document.sections;
    expect(sectionsEnriched.map((s) => s.heading)).toEqual(sectionsCore.map((s) => s.heading));
    expect(sectionsEnriched.map((s) => s.type)).toEqual(sectionsCore.map((s) => s.type));

    const allEnrichedText = sectionsEnriched.map((s) => s.content_markdown).join('\n');
    expect(allEnrichedText).toMatch(/💡 Tip:|⚠ Common Pitfall:/);

    // Concept-Map Sidebar HTML preview renders table + new pill classes cleanly
    const preview = previewRenderedLecture(enriched.render_document, 'concept-map-sidebar');
    expect(preview.html).toContain('<table>');
    expect(preview.html).toContain('pill-history');
    expect(preview.html).toContain('pill-procedure');
    expect(preview.html).toContain('pill-behavior');
  });

  it('skips worker LLM calls on pure-greeting pages (zero wasted tokens)', async () => {
    const pureFiller: LectureInput = {
      video_id: 'fillerOnly01',
      title: 'Intro Only',
      transcript: [
        { start: 0, duration: 5, text: "Hello everyone, how's it going?" },
        { start: 6, duration: 5, text: "Thanks for watching, don't forget to subscribe!" },
      ],
    };

    const provider = new DeterministicLocalProvider();
    const res = await runNoteTakerPipeline(pureFiller, { provider });
    // Worker call should have been skipped completely (0 calls!)
    expect(provider.getTotalCalls()).toBe(0);
    expect(res.render_document.sections).toHaveLength(1);
    expect(res.render_document.sections[0].heading).toBe('No Substantive Content Extracted');
  });
});
