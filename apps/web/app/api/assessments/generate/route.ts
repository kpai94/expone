import { NextResponse } from "next/server";
import { createGeneratedAssessment } from "@/lib/data";

export async function POST() {
  const assessment = await createGeneratedAssessment();

  return NextResponse.json({ assessment });
}
