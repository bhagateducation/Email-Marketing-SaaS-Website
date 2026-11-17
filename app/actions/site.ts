"use server";
import { run } from "@/lib/db";
import { act, clientIp, Fail, rateLimit, s, type Result } from "@/lib/auth";
import { isEmail } from "@/lib/pure";

export const requestDemo = act(async (_p: Result, fd: FormData) => {
  await rateLimit(`demo:${await clientIp()}`, 5, 3600);
  if (s(fd, "website")) return { ok: "Thanks. We will be in touch shortly." }; // bot
  const name = s(fd, "name"), email = s(fd, "email").toLowerCase(), institute = s(fd, "institute");
  if (!name || !institute) throw new Fail("Enter your name and institute.");
  if (!isEmail(email)) throw new Fail("Enter a valid email address.");
  await run("INSERT INTO demo_requests (name, email, phone, institute, message) VALUES (?,?,?,?,?)", [name.slice(0, 120), email, s(fd, "phone").slice(0, 30), institute.slice(0, 160), s(fd, "message").slice(0, 2000)]);
  return { ok: "Thanks. We have your request and will be in touch shortly." };
});
