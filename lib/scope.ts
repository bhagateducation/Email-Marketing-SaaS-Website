import { cookies } from "next/headers";
import { KINDS, type CourseKind } from "./pure";

export const SCOPE_COOKIE = "scope_kind";
/** The product type the person chose in the top bar ("" = everything combined). */
export async function readScope(): Promise<CourseKind | ""> {
  const v = (await cookies()).get(SCOPE_COOKIE)?.value;
  return KINDS.find(([k]) => k === v)?.[0] ?? "";
}
