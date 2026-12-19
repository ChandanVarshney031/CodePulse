import { NextRequest, NextResponse } from "next/server";
import {
  getLiveTelemetry,
  updateLiveTelemetry,
} from "@/lib/topography/telemetry-store";
import type { LiveTelemetryPayload } from "@/types/topography";

export async function GET() {
  return NextResponse.json(getLiveTelemetry(), { status: 200 });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as LiveTelemetryPayload;
    const telemetry = updateLiveTelemetry(body);
    return NextResponse.json({ ok: true, telemetry }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Invalid telemetry payload" },
      { status: 400 },
    );
  }
}
