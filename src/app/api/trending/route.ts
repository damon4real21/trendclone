import { connection } from "next/server";
import { ensureTrendingStarted, getTrendingSnapshot, type TrendingCategory } from "@/lib/pumpfun/trending";

export async function GET(req: Request): Promise<Response> {
  await connection();
  await ensureTrendingStarted();
  const raw = new URL(req.url).searchParams.get("category");
  const category: TrendingCategory = raw === "new" ? "new" : "trending";
  return Response.json(await getTrendingSnapshot(category));
}