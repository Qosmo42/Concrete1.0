# IIBXNG webshop 2.0

Next.js 16, React 19, Three.js. Nederlands en Engels. Alles wordt statisch gegenereerd, het 3D-model laadt alleen in het Custom Lab.

## Starten

    npm install
    npm run dev            # http://localhost:3000
    npm run build && npm start
    npm run build:demo     # dezelfde winkel als losse map demo-dist/, zonder server

Tests (Chrome nodig): `node tests/e2e.mjs http://localhost:3000/nl` en `node tests/schema.mjs`.

## Online zetten op Vercel

Zet deze map in een GitHub-repo en importeer die in Vercel, of draai `npx vercel` in de map. Instellingen zijn niet nodig.

| Variabele | Betekenis |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Definitieve domeinnaam, voor canonical, hreflang en sitemap |
| `NEXT_PUBLIC_ALLOW_INDEXING` | Pas op `true` zetten bij livegang. Standaard blokkeert de site zoekmachines |

## Waar zit wat

| Bestand | Inhoud |
| --- | --- |
| `src/lib/catalog.ts` | Producten, varianten, prijzen en collecties |
| `src/lib/design.ts` | Ontwerpmodel, palet, voorbeeldtarieven, bestandscontrole, ontwerpcode |
| `src/lib/store.tsx` | Winkelwagen, bewaarde ontwerpen en testbestellingen (in de browser) |
| `src/lib/seo.ts` | Titels, omschrijvingen en structured data |
| `src/lab/` | 3D-weergave, kleurkiezer, upload en editor |
| `src/ui/Mine.tsx` | Mijn ontwerpen: 360-weergave, bewerken, dupliceren, bestellen |
| `tools/build_apparel.py` | Bouwt broekje, trainingspak, shirt en varsity jacket |
| `tools/build_glove.py` | Bouwt het demonstratiemodel; daarna `tools/compress_glb.mjs` |
| `supabase/migrations/0001_init.sql` | Databaseschema met rollen en toegangsregels, nog nergens uitgevoerd |

## Nog in te vullen voor livegang

- Foto's in `public/img` zijn schermopnames van de huidige site; `src/ui/logo.ts` is overgetrokken.
- `CUSTOM` (basisprijzen, maten, materialen), `RATES` en `PALETTE` in `src/lib/design.ts` zijn voorbeelden. De zonebreedtes zijn gemeten op de demomodellen.
- De checkout simuleert een betaling. Een echte checkout moet prijzen op de server berekenen.
- Uploads worden in de browser gecontroleerd. De server moet dat herhalen zodra bestanden worden opgeslagen.
- Voorwaarden, privacyverklaring en cookiebeleid ontbreken.

## Een productiegetrouw 3D-model of nieuw product toevoegen

Elk product staat als één regel in `CUSTOM` in `src/lib/design.ts`. Lever een GLB waarvan de meshnamen gelijk zijn aan de sleutels onder `parts`, met drukzones `zone_<naam>` (UV 0-1), zet hem in `public/models` en pas de regel aan. Customize, Mijn ontwerpen, winkelwagen en productiebon volgen vanzelf.
