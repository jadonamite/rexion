import type { Metadata } from "next";
import { Lost } from "../ui/lost/Lost";

export const metadata: Metadata = { title: "Not found · Rexion" };

export default function NotFound() {
  return <Lost title="There is nothing here" line="The link may be wrong or out of date." />;
}
