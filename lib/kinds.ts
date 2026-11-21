// Browser-safe product types (no Node imports), so client components can use them.
export type CourseKind = "course" | "test" | "digital" | "other";
/** Product types: tiles, filters and automations are separated by these. "other" is set by hand on a course. */
export const KINDS: [CourseKind, string][] = [["course", "Courses & batches"], ["test", "Test series"], ["digital", "Digital products"], ["other", "Other"]];
