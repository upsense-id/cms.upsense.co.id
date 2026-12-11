import { detail } from "../../../../api/blog-posts";
export { OPTIONS } from "../../../../api/http";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return detail(slug);
}
