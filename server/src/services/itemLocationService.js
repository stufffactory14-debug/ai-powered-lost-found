const geonames = require("../data/indiaLocations.json");

const MAX_CITY_LENGTH = 80;
const MAX_AREA_LENGTH = 120;
const cityNamePattern = /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} .’'-]*$/u;

function cityKey(name) {
  return name.toLowerCase().normalize("NFKD")
    .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/-+$/, "")
    .normalize("NFC");
}

// Keep common alternate spellings scoped to their state. The stored ID is
// derived from the canonical name for both catalog entries and manual cities.
const aliases = {
  "in-10": { gurgaon: "Gurugram" },
  "in-13": { cochin: "Kochi", trivandrum: "Thiruvananthapuram" },
  "in-16": { bombay: "Mumbai", poona: "Pune", aurangabad: "Chhatrapati Sambhajinagar" },
  "in-19": { bangalore: "Bengaluru", mangalore: "Mangaluru", mysore: "Mysuru" },
  "in-25": { madras: "Chennai" },
  "in-28": { calcutta: "Kolkata" },
  "in-36": { allahabad: "Prayagraj" },
};

function aliasFor(stateId, city) {
  const stateAliases = aliases[stateId];
  const key = cityKey(city);
  return stateAliases && Object.hasOwn(stateAliases, key) ? stateAliases[key] : city;
}

const states = new Map(geonames.map(({ id, name, cities }) => [
  id,
  { name, cities: new Map(cities.map((city) => {
    const canonical = aliasFor(id, city);
    return [cityKey(canonical), canonical];
  })) },
]));

const locationCatalog = [...states].map(([id, { name, cities }]) => ({
  id,
  name,
  cities: [...cities.values()].sort((left, right) => left.localeCompare(right, "en")),
}));

function parseLocationSelection({ stateId, city, cityId }) {
  if (stateId === undefined && city === undefined && cityId === undefined) return { fields: {} };
  const id = typeof stateId === "string" ? stateId.trim().toLowerCase() : "";
  const state = states.get(id);
  if (!state) return { error: "Select a valid Indian state or union territory." };
  if (cityId !== undefined) {
    if (city !== undefined) return { error: "Provide either city or cityId." };
    if (typeof cityId !== "string" || cityId.length > 160 || !/\p{L}/u.test(cityId)
      || cityKey(aliasFor(id, cityId)) !== cityId) {
      return { error: "Invalid normalized city identifier." };
    }
    return { fields: { stateId: id, cityId }, state: state.name };
  }
  if (city === undefined) return { fields: { stateId: id }, state: state.name };

  const label = typeof city === "string" && city.length <= MAX_CITY_LENGTH
    ? city.normalize("NFKC").trim().replace(/\s+/g, " ")
    : "";
  if (!label || label.length > MAX_CITY_LENGTH || !cityNamePattern.test(label) || !/\p{L}/u.test(label)) {
    return { error: "Enter a city or town name of 80 characters or fewer." };
  }

  const canonical = aliasFor(id, label);
  const normalizedId = cityKey(canonical);
  return { fields: { stateId: id, cityId: normalizedId }, state: state.name, city: state.cities.get(normalizedId) || canonical };
}

function parseReportLocation({ location, stateId, city, area }) {
  // Older clients may still submit the original text-only field.
  if ([stateId, city, area].every((field) => field === undefined)) {
    return typeof location === "string" && location.trim()
      ? { fields: { location: location.trim() } }
      : { error: "Location is required." };
  }

  const selection = parseLocationSelection({ stateId, city });
  if (selection.error) return selection;
  if (!selection.city) return { error: "City or town is required." };
  if (typeof area !== "string" || !area.trim() || area.length > MAX_AREA_LENGTH) {
    return { error: "Enter an area or landmark of 120 characters or fewer." };
  }
  const trimmedArea = area.trim();
  return {
    fields: {
      ...selection.fields,
      state: selection.state,
      city: selection.city,
      area: trimmedArea,
      location: `${trimmedArea}, ${selection.city}, ${selection.state}`,
    },
  };
}

function locationMetadata({ stateId, cityId }) {
  if (!stateId || !cityId) return {};
  return { stateId, cityId };
}

function vectorMetadata(item, kind) {
  const revision = item[`${kind}IndexRevision`];
  return {
    type: item.type,
    category: item.category,
    ...(kind === "text" ? { location: item.location } : {}),
    ...locationMetadata(item),
    ...(revision ? { revision } : {}),
  };
}

function chromaLocationFilter({ stateId, cityId, category }) {
  const filters = Object.entries({ stateId, cityId, category })
    .filter(([, value]) => value)
    .map(([key, value]) => ({ [key]: { $eq: value } }));
  if (!filters.length) return {};
  return { where: filters.length > 1 ? { $and: filters } : filters[0] };
}

module.exports = { locationCatalog, parseLocationSelection, parseReportLocation, locationMetadata, vectorMetadata, chromaLocationFilter };
