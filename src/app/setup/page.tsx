import type { Metadata } from "next";
import { AppShell } from "../../ui/app/AppShell";
import { SetupClient } from "../../ui/app/SetupClient";

export const metadata: Metadata = { title: "Set up your house · Rexion", alternates: { canonical: "/setup" } };

export default function Setup() {
  return (
    <AppShell>
      <SetupClient />
    </AppShell>
  );
}
