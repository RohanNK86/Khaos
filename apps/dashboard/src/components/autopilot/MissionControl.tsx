"use client";
import { useState } from "react";
import type { Persona } from "@mcpify/autopilot";
import { FeedPanel } from "./FeedPanel";
import { LifeEventPanel } from "./LifeEventPanel";
import { RadarPanel } from "./RadarPanel";

/** /autopilot: the demo screen. Radar (left), life event (centre), attack log + receipt chain + weather (right). */
export function MissionControl({ personas, liveUrl }: { personas: Persona[]; liveUrl: string }) {
  const [persona, setPersona] = useState<Persona | undefined>(personas[0]);
  const [active, setActive] = useState(false);
  return (
    <div className="grid gap-6 lg:grid-cols-2 2xl:grid-cols-[minmax(320px,1fr)_minmax(440px,1.5fr)_minmax(280px,0.9fr)]">
      <RadarPanel personas={personas} persona={persona} onPersona={setPersona} />
      <LifeEventPanel details={persona?.details ?? {}} personaName={persona?.name} liveUrl={liveUrl} onActive={setActive} />
      <FeedPanel active={active} />
    </div>
  );
}
