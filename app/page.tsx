import Experience from "@/components/Experience";
import { getAssets } from "@/lib/assets";

export default function Page() {
  return <Experience assets={getAssets()} />;
}
