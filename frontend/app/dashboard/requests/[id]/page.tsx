import { Workspace } from "@/components/procurement/Workspace";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string }>;
}) {
  const { id } = await params;
  return <Workspace key={id} id={id} quality={(await searchParams).edit === "quality"} />;
}
