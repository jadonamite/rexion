import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppFrame } from "../../../ui/app/AppShell";
import { HouseClient } from "../../../ui/app/HouseClient";

export const metadata: Metadata = { title: "Your house · Rexion", robots: { index: false, follow: false } };

export default async function House({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  return (
    <AppFrame>
      <HouseClient id={id} />
    </AppFrame>
  );
}
