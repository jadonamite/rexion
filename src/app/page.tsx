import type { Metadata } from "next";
import { FrontPage } from "../ui/front/FrontPage";
import { Footer } from "../ui/Footer";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default function Home() {
  return (
    <main>
      <FrontPage />
      <Footer landing />
    </main>
  );
}
