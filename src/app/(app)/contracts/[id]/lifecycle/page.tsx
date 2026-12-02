import { ContractLifecycle } from '@/components/lifecycle/contract-lifecycle';

export default async function ContractLifecyclePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ContractLifecycle id={id} />;
}
