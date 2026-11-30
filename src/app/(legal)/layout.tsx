import { Footer } from "../../ui/Footer";
import "../../ui/legal.css";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="legal-head"><a href="/">Rexion</a></header>
      <main className="legal">{children}</main>
      <Footer />
    </>
  );
}
