import { after } from "next/server";
import { askAssistant, assistantFailed, tellUsedUp } from "@/lib/assistant";
import { handle, HttpError } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { siteUrl } from "@/lib/mail";
import { botCheck, clientIp, hit } from "@/lib/ratelimit";

export const maxDuration = 120;

// A visitor's question to the assistant on a brand's page: { brandId, text, chat?, lang }. Answers with the text, the
// button that helps next, and the chat's private key for the next question.
export const POST = handle(async (req: Request) => {
  const body = await req.json();
  botCheck(body);
  const brand = brandById(Number(body.brandId));
  if (!brand || brand.status !== "live") throw new HttpError(404, "Brand not found.");
  // Every answer is paid for, so one person can't use up a page's month.
  const ip = clientIp(req), day = 24 * 60 * 60;
  if (process.env.RATE_LIMITS !== "off" && !(hit(`assistant:${ip}:${brand.id}`, 30, day) && hit(`assistant:${ip}`, 100, day)))
    throw new HttpError(429, "You have asked a lot of questions today. Please write to the business.");
  const { last, ...reply } = await askAssistant(brand, body).catch((e) => assistantFailed(e, "/api/assistant"));
  if (last) after(() => tellUsedUp(brand, siteUrl(req)));
  return Response.json(reply);
});
