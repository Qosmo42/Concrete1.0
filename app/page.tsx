import { Hero, Navbar } from "@/components/sections/hero";
import { CountryExplorer } from "@/components/sections/country-explorer";
import { WorldMap } from "@/components/sections/world-map";
import { ChristmasPassport } from "@/components/sections/christmas-passport";
import { Footer } from "@/components/sections/footer";
import { CountryDetails } from "@/components/experience/country-details";
import { ChristmasCursor } from "@/components/ui/christmas-cursor";

export default function Home() {
  return <><Navbar/><main id="main-content"><Hero/><CountryExplorer/><WorldMap/><ChristmasPassport/></main><Footer/><CountryDetails/><ChristmasCursor/></>;
}
