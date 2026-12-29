import { useId } from "react";

export default function LocationFields({ value, onChange, source, required = false }) {
  const id = useId();
  const { catalog, error, retry } = source;
  const state = catalog?.find(({ id: stateId }) => stateId === value.stateId);

  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
      <label className="min-w-0 text-sm font-medium text-slate-700">
        State or union territory
        <select className="field mt-1" disabled={!catalog} onChange={({ target }) => onChange({ stateId: target.value, city: "" })} required={required} value={value.stateId}>
          <option value="">{!catalog ? (error ? "Locations unavailable" : "Loading locations…") : (required ? "Select a state or territory" : "All states and territories")}</option>
          {catalog?.map(({ id: stateId, name }) => <option key={stateId} value={stateId}>{name}</option>)}
        </select>
      </label>
      <label className="min-w-0 text-sm font-medium text-slate-700">
        City or town
        <input aria-describedby={`${id}-help`} className="field mt-1 disabled:opacity-60" disabled={!state} list={`${id}-cities`} maxLength={80} onChange={({ target }) => onChange({ ...value, city: target.value })} placeholder={required ? "Select or enter a city" : "All cities in this state"} required={required} value={value.city} />
        <datalist id={`${id}-cities`}>{state?.cities.map((city) => <option key={city} value={city} />)}</datalist>
      </label>
      <p className="text-xs text-slate-600 sm:col-span-2" id={`${id}-help`}>If a city is missing, enter its official name. Use the same spelling when filtering.</p>
      {error && <div className="flex flex-wrap items-center gap-2 text-sm text-rose-800 sm:col-span-2" role="alert"><span>Could not load the location catalog.</span><button className="font-semibold underline" onClick={retry} type="button">Retry</button></div>}
    </div>
  );
}
