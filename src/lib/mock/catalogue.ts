import championsJson from "@/data/champions.json";
import { catalogue, playersOf } from "@/lib/players";

export { catalogue };

export const championXIs = {
  arjun: playersOf(championsJson.arjun),
  meera: playersOf(championsJson.meera),
  ravi: playersOf(championsJson.ravi),
};
