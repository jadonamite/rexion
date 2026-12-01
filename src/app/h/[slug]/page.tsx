import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppFrame } from "../../../ui/app/AppShell";
import { HouseByName } from "../../../ui/app/HouseByName";
import { validSlug } from "../../../core/slug";
import { databaseUrl } from "../../../config";
import { makeDatabase } from "../../../db/queries";
import { Lost } from "../../../ui/lost/Lost";
import { ForgetHouse } from "../../../ui/app/ForgetHouse";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Your house · Rexion", robots: { index: false, follow: false } };

export default async function HouseLink({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!validSlug(slug)) notFound();
  const house = await makeDatabase(databaseUrl()).houseBySlug(slug).catch(() => undefined);
  if (house === null) return <><ForgetHouse slug={slug} /><Lost title="There is nothing here" line="The link may be wrong or out of date." /></>;
  return (
    <AppFrame>
      <HouseByName slug={slug} />
    </AppFrame>
  );
}
