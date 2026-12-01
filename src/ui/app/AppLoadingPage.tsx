import { AppLoader } from "./AppLoader";
import "./app.css";

// Shown while a product page loads on the server.
export function AppLoadingPage({ label }: { label: string }) {
  return <div className="ap ap-loading"><div className="ap-loading-in"><AppLoader label={label} /></div></div>;
}
