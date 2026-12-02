import { CompanyCommercial } from '@/components/lifecycle/company-commercial';

export default async function CompanyCommercialPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CompanyCommercial id={id} />;
}
