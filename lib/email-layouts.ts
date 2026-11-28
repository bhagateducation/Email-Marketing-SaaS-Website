import { getSetting } from "./db";
import type { LayoutOverrides } from "./pastel";

/** The platform owner's edits to the Soft Pastel layouts (Admin → Email layouts). Empty means the built-in code. Never throws. */
export const layoutOverrides = () => getSetting<LayoutOverrides>("email_layouts", {}).catch(() => ({} as LayoutOverrides));
