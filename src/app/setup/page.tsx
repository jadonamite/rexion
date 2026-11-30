import type { Metadata } from "next";
import { AppShell } from "../../ui/app/AppShell";
import { SetupClient } from "../../ui/app/SetupClient";

export const metadata: Metadata = { title: "Set up your house · Rexion" };

export default function Setup() {
  return (
    <AppShell art="/film/d/a001.webp" artPosition="50% 55%">
      <SetupClient />
    </AppShell>
  );
}
