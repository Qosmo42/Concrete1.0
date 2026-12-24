import { ArrowUp, Heart } from "lucide-react";
import Link from "next/link";
import { countries } from "@/lib/countries";
import { photoBySlug } from "@/lib/photos";
import { Wordmark } from "./hero";
export function Footer({ fullCredits = true }: { fullCredits?: boolean }) {
  return <footer className="site-footer"><div className="content-width">
    <div className="footer-main"><div><Wordmark/><p>Different traditions. The same magic.</p></div><a href="#top">Back to top <ArrowUp size={16}/></a></div>
    {fullCredits ? <details id="credits"><summary>Cultural sources & photography</summary><p>Destination photographs are from Wikimedia Commons. The winter hero is original generated artwork. Map data is from Natural Earth. Photographs are resized, reformatted and cropped for display.</p>
      <ul>{countries.map(c => {
        const photo = photoBySlug[c.slug];
        return <li key={c.slug}>{c.name} · <a href={photo.source}>{photo.credit} · {photo.license}</a> · <a href={`/explore/${c.slug}`}>Cultural sources</a></li>;
      })}</ul>
    </details> : <p className="footer-love"><Link href="/#credits">Atlas photography and credits</Link></p>}
    <p className="footer-love">Built with <Heart size={13}/> for Christmas</p>
  </div></footer>;
}
