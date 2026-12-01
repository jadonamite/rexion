"use client";
import { useEffect, useState } from "react";
import { PillLink } from "../kit/PillButton";
import { EggChip } from "./EggChip";
import { lastHouse } from "../app/houseKey";

// The main button on the landing page: back into the house this phone opened last, or set one up.
export function HouseCta({ className }: { className?: string }) {
  const [home, setHome] = useState<string | null>(null);
  useEffect(() => { const s = lastHouse(); if (s) setHome(`/h/${s.slug}`); }, []);
  return home
    ? <PillLink href={home} className={className} mark={<EggChip />}>Open my house</PillLink>
    : <PillLink href="/setup" className={className} mark={<EggChip />}>Set up your house</PillLink>;
}

// A quiet second way in, for a phone that has not opened the house before.
export function OpenLink({ className = "", label = "Already set up? Open your house" }: { className?: string; label?: string }) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => { setHidden(lastHouse() !== null); }, []);
  return hidden ? null : <a className={`open-link ${className}`} href="/open">{label}</a>;
}
