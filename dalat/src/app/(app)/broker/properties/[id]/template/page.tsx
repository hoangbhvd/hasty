import { requireUser } from "@/lib/session";
import { TemplatePage } from "@/components/template-page";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  return <TemplatePage userId={user.id} propertyId={id} backHref={`/broker/properties/${id}`} />;
}
