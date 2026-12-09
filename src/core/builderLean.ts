// The builder lean, shared by the edition and the emailed brief. Builders make
// things with AI (engineers, founders, students with projects): models,
// infrastructure, tools, research and startups move up; consumer features,
// culture, jobs and general politics move down. Each caller scales it so it
// nudges and never filters (see GLOSSARY.md).

const BY_SECTION: Record<string, number> = { hood: 2, lab: 1, drops: 1, money: 1, rulebook: -1 };
const BY_TOPIC: Record<string, number> = {
  models: 2,
  agents: 2,
  chips: 1,
  business: 1,
  safety: 1,
  policy: -1,
  everyday: -2,
  work: -2,
  culture: -2,
};

// From -3 (a culture piece in Rulebook) to +4 (an agents post in Under the
// Hood). A story saved before sections existed is filed under Fresh Drops.
export function builderLean(story: { section?: string | null; topic?: string | null }): number {
  return (BY_SECTION[story.section ?? 'drops'] ?? 0) + (BY_TOPIC[story.topic ?? ''] ?? 0);
}
