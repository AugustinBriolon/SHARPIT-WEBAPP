import { llmsFullTxt } from '@/seo/llms';

export function GET() {
  return new Response(llmsFullTxt(), {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      // For answer engines to read, not for search results: Google indexes markdown as empty.
      'X-Robots-Tag': 'noindex',
    },
  });
}
