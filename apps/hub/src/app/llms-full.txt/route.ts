import { llmsFullTxt } from '@/seo/llms';

export function GET() {
  return new Response(llmsFullTxt(), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
}
