import {
  RenderDocumentSchema,
  RenderValidationError,
  type RenderDocument,
  type RenderSectionType,
  type StageASelectionResult,
  type TemplateId,
  type TemplateMetadata,
} from '../types.js';

export const TEMPLATE_LIBRARY: TemplateMetadata[] = [
  {
    id: 'cornell',
    name: 'Cornell Notes',
    description: 'Classic two-column layout with a crisp cue/citation margin and spacious main notes column.',
    best_for: 'Balanced lectures mixing definitions, explanations, examples, and instructor asides.',
    page_size: 'A4',
  },
  {
    id: 'outline',
    name: 'Outline / Worked-Example',
    description: 'Strict hierarchical structure with generous whitespace for step-by-step worked examples and dense STEM notes.',
    best_for: 'Problem-solving lectures with a high proportion of worked examples and formulas.',
    page_size: 'A4',
  },
  {
    id: 'concept-map-sidebar',
    name: 'Reference / Concept-Map Sidebar',
    description: 'Main lecture column paired with a persistent right-hand glossary sidebar highlighting linked terms.',
    best_for: 'Definition-heavy reference lectures where instant term lookup aids exam review.',
    page_size: 'A4',
  },
];

/**
 * Strictly validate a Render Document (rejects invalid input, never silently coerces).
 */
export function validateRenderDocument(raw: unknown): RenderDocument {
  const result = RenderDocumentSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => ({
      field: issue.path.length > 0 ? issue.path.join('.') : 'root',
      message: issue.message,
    }));
    throw new RenderValidationError(
      `Render Document validation failed on: ${issues.map((i) => `${i.field} (${i.message})`).join('; ')}`,
      issues
    );
  }
  return result.data;
}

/**
 * Stage A — Template Selection.
 * 100% deterministic rule-based heuristic (zero LLM calls).
 * Always exposes the heuristic choice and allows explicit user override.
 */
export function runStageASelectTemplate(
  rawDocument: unknown,
  userTemplateOverride?: TemplateId
): StageASelectionResult {
  const document = validateRenderDocument(rawDocument);

  const typeCounts: Record<RenderSectionType, number> = {
    definition: 0,
    history: 0,
    behavior: 0,
    example: 0,
    procedure: 0,
    aside: 0,
    correction: 0,
    continuation: 0,
  };

  for (const section of document.sections) {
    typeCounts[section.type] += 1;
  }

  const total = Math.max(1, document.sections.length);
  const exampleRatio = typeCounts.example / total;
  const definitionRatio = typeCounts.definition / total;

  let heuristicTemplateId: TemplateId = 'cornell';
  let heuristicReason =
    'Balanced lecture composition — selected Cornell two-column layout as the default fallback.';

  if (exampleRatio >= 0.35) {
    heuristicTemplateId = 'outline';
    heuristicReason = `High proportion of worked examples (${Math.round(exampleRatio * 100)}%) — recommended Outline / Worked-Example template for step-by-step clarity.`;
  } else if (definitionRatio >= 0.35 && document.glossary.length > 0) {
    heuristicTemplateId = 'concept-map-sidebar';
    heuristicReason = `High proportion of definitions (${Math.round(definitionRatio * 100)}%) with ${document.glossary.length} glossary term(s) — recommended Reference / Concept-Map Sidebar template.`;
  } else if (definitionRatio >= 0.45) {
    heuristicTemplateId = 'concept-map-sidebar';
    heuristicReason = `Definition-heavy lecture (${Math.round(definitionRatio * 100)}%) — recommended Reference / Concept-Map Sidebar template.`;
  }

  const chosenTemplateId = userTemplateOverride ?? heuristicTemplateId;

  return {
    template_id: chosenTemplateId,
    heuristic_template_id: heuristicTemplateId,
    heuristic_reason: heuristicReason,
    overridden_by_user: Boolean(userTemplateOverride && userTemplateOverride !== heuristicTemplateId),
    type_counts: typeCounts,
    document,
  };
}
