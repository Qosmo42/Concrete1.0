import { Landing } from "@/components/landing";
import { catalogue } from "@/lib/catalogue";
import { recommend } from "@/lib/engine";
import type { Answers } from "@/lib/questions";

// A real engine run for a sample person, worked out once at build time.
const sample: Answers = {
  age: "a20", look: "neutral", skinType: "combination", concerns: ["spots", "dullness"], safety: ["none"], owned: ["none"], budget: "b1000",
  sleepHours: "h7", sleepTime: "t11", water: "g8", exercise: "yes", bathing: "yes", meals: "m3", mealTimes: ["lunch", "dinner"], makeupOff: "often",
  spfOut: "often", spfIn: "rare", fastFood: "sometimes", sugar: "sometimes", spicy: "rare", amCare: "often", pmCare: "sometimes",
  woodenComb: "no", silkPillow: "no", cleanTowel: "yes", touchFace: "no", silkBonnet: "no", supplements: "no", protein: "yes", nutritious: "yes",
  shave: "never", exfoliate: "weekly", weeklyCare: "no",
};
const reel = ["boj-relief-sun", "plum-green-tea", "hyphen-txa", "dotkey-barrier", "cerave-foaming", "boj-glow", "dralthea-345", "minimalist-nia-10", "hyphen-all-i-need"];

export default function Page() {
  const budgets = (["b1000", "b2000", "b4000"] as const).map((budget) => {
    const r = recommend({ ...sample, budget });
    return { id: budget, cap: r.budget.cap!, total: r.budget.total, products: r.picks.map((p) => p.product) };
  });
  return <Landing reel={reel.map((id) => catalogue.find((p) => p.id === id)!)} budgets={budgets} count={catalogue.length} />;
}
