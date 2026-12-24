import { forward } from "@/lib/backend";

export const dynamic = "force-dynamic";

export function GET() {
  return forward("/api/info");
}
