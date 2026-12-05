import championsJson from "@/data/champions.json";
import practiceJson from "@/data/practice.json";
import { playersOf } from "@/lib/players";
import type { Player } from "@/lib/types";

/** The champion the game starts with. */
export const ARJUN = { id: "arjun", name: "Arjun", teamName: "Arjun’s Invincibles", xi: playersOf(championsJson.arjun), strength: 50, ground: "belter" as const };

/** Teams anyone can practise against. They have never held the crown. */
export type PracticeXI = { id: string; name: string; teamName: string; xi: Player[]; strength: number };
const team = (t: { id: string; teamName: string; xi: string[]; strength: number }): PracticeXI => ({ ...t, name: t.teamName, xi: playersOf(t.xi) });
export const netsTeam = team(practiceJson.nets);
/** Easiest first, after the nets. */
export const practiceTeams = [netsTeam, ...practiceJson.teams.map(team).sort((a, b) => a.strength - b.strength)];
