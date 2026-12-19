"use client";

import { useParams } from "next/navigation";
import { ListingForm } from "@/components/products/ListingForm";

export default function EditListingPage() {
  const { id } = useParams<{ id: string }>();
  return <ListingForm key={id} productId={id} />;
}
