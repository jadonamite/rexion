import type { Metadata } from "next";
import { AppShell } from "../../ui/app/AppShell";
import { OpenClient } from "../../ui/app/OpenClient";

export const metadata: Metadata = { title: "Open your house · Rexion", robots: { index: false, follow: false } };

export default function Open() {
  return (
    <AppShell>
      <OpenClient />
    </AppShell>
  );
}
