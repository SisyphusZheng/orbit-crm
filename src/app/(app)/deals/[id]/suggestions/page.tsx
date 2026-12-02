import { MinutesWorkspace } from '@/components/ai-suggestions/minutes-workspace';

export default async function SuggestionsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MinutesWorkspace opportunityId={id} />;
}
