"use client";
import { useEffect } from "react";
import { forget } from "./houseKey";

// A house link that no longer exists: drop it from this phone so the landing page stops sending people here.
export function ForgetHouse({ slug }: { slug: string }) {
  useEffect(() => { forget(slug); }, [slug]);
  return null;
}
