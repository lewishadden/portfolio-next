import content from '../content/content.json';

/**
 * Numbers the copy quotes about itself. content.json writes them as {projectCount} and
 * {skillCount}, so adding a project or a skill can't leave a page saying the old number.
 */
const counts: Record<string, number> = {
  projectCount: content.projects.items.length,
  skillCount: content.skills.icons.length,
};

/** Fills the counts into every string of a piece of content. Server only: it reads all of content.json */
export const fillCounts = <T>(value: T): T =>
  JSON.parse(
    JSON.stringify(value).replace(/\{(\w+Count)\}/g, (token, name) => String(counts[name] ?? token))
  );
