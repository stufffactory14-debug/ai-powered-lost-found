import { useState } from "react";
import { ALL_LOCATIONS, locationKey } from "../utils/preferredLocation";
import Icon from "./Icon";
import LocationFields from "./LocationFields";
import useLocationCatalog from "../hooks/useLocationCatalog";

function LocationForm({ value, onChange, source }) {
  const [draft, setDraft] = useState(value);
  const selectedState = source.catalog?.find(({ id }) => id === value.stateId);
  const label = value.stateId ? [value.city, selectedState?.name].filter(Boolean).join(", ") || "Selected state" : "All Locations";

  function apply(event) {
    event.preventDefault();
    onChange(draft.stateId ? { stateId: draft.stateId, city: draft.city.trim() } : ALL_LOCATIONS);
  }

  return (
    <form aria-label="Preferred location" className="surface mb-4 p-3.5 sm:p-4" onSubmit={apply}>
      <p className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-slate-900" role="status"><Icon className="shrink-0 text-indigo-700" name="pin" size={16} /><span className="min-w-0 wrap-break-word">Location: {label}</span></p>
      <LocationFields onChange={setDraft} source={source} value={draft} />
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn-primary" disabled={!source.catalog} type="submit">Apply location</button>
        {value.stateId && <button className="btn-secondary" onClick={() => onChange(ALL_LOCATIONS)} type="button">All Locations</button>}
      </div>
    </form>
  );
}

export default function BrowsingLocation({ value, onChange }) {
  const source = useLocationCatalog();
  return <LocationForm key={locationKey(value)} onChange={onChange} source={source} value={value} />;
}
