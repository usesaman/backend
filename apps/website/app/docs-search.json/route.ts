import { searchIndex } from '../../components/docs/markdown';

export const dynamic = 'force-static';

export function GET() {
  return Response.json(searchIndex());
}
