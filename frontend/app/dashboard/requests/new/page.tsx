import { Start } from "@/components/procurement/Request";
export default async function Page({ searchParams }: { searchParams: Promise<{ listing?: string }> }) {
  const { listing } = await searchParams;
  return <Start listing={typeof listing === "string" ? listing : null} />;
}
