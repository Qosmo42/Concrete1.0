import { useMemo } from "react";
import ProjectMap from "@/components/ProjectMap";
import { isCoordinates, LIMITS, LOCATION_CATEGORIES, type LocationCategory, type ProjectLocation } from "@/lib/content";
import CardListForm from "./CardListForm";
import CoordinatesField from "./CoordinatesField";
import { ChoiceField, TextField, type SectionProps } from "./shared";

const CATEGORY_OPTIONS = (Object.keys(LOCATION_CATEGORIES) as LocationCategory[]).map((id) => ({
  value: id,
  content: <><span className={`legend-dot ${id}`} />{LOCATION_CATEGORIES[id]}</>,
}));

function MapPreview({ locations, index }: { locations: ProjectLocation[]; index: number }) {
  const placed = useMemo(() => locations.filter((location) => isCoordinates(location.coordinates)), [locations]);
  return <ProjectMap locations={placed} selectedIndex={placed.indexOf(locations[index])} />;
}

export default function LocationsSection(props: SectionProps) {
  return (
    <CardListForm<ProjectLocation>
      {...props}
      field="locations"
      pick={(content) => content.locations}
      noun="lokasi"
      limits={LIMITS.locations}
      newCard={{ title: "", location: "", category: "water", role: "", description: "", coordinates: [NaN, NaN] }}
      note={(card) => card.location}
      preview={(locations, index) => <MapPreview locations={locations} index={index} />}
      widePreview
      icon={(card) => <span className={`legend-dot ${card.category}`} />}
    >
      {(card, update) => (
        <>
          <TextField label="Nama proyek" value={card.title} max={LIMITS.locationTitle} onChange={(title) => update({ title })} />
          <TextField
            label="Wilayah"
            hint="Misalnya: Banten, Indonesia"
            value={card.location}
            max={LIMITS.locationPlace}
            onChange={(location) => update({ location })}
          />
          <CoordinatesField value={card.coordinates} onChange={(coordinates) => update({ coordinates })} />
          <ChoiceField
            label="Kategori"
            hint="Menentukan warna titik dan filter di peta."
            value={card.category}
            options={CATEGORY_OPTIONS}
            onChange={(category) => update({ category })}
          />
          <TextField label="Peran" value={card.role} max={LIMITS.locationRole} onChange={(role) => update({ role })} />
          <TextField
            label="Deskripsi"
            multiline
            value={card.description}
            max={LIMITS.locationDescription}
            onChange={(description) => update({ description })}
          />
        </>
      )}
    </CardListForm>
  );
}
