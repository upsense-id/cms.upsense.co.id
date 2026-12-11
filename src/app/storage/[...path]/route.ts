import { legacyMediaResponse } from "../../../media/server";

export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  return legacyMediaResponse((await params).path);
}
