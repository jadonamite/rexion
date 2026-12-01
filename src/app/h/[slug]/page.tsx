import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "../../../ui/app/AppShell";
import { HouseByName } from "../../../ui/app/HouseByName";
import { validSlug } from "../../../core/slug";

export const metadata: Metadata = { title: "Your house · Rexion", robots: { index: false, follow: false } };

export default async function HouseLink({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!validSlug(slug)) notFound();
  return (
    <AppShell art="/film/d/b011.webp" artPosition="60% 60%">
      <HouseByName slug={slug} />
    </AppShell>
  );
}
