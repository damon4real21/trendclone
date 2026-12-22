import { connection } from "next/server";
import { getGraduatedSnapshot } from "@/lib/pumpfun/graduated";

export async function GET(): Promise<Response> {
  await connection();
  return Response.json(await getGraduatedSnapshot());
}