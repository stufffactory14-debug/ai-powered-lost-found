const STORAGE_KEY = "recovery-desk-preferred-location";
export const ALL_LOCATIONS = { stateId: "", city: "" };

export function getPreferredLocation() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (typeof value?.stateId === "string" && typeof value?.city === "string") {
      return value;
    }
  } catch {
    // Browsing works even when storage is unavailable or contains stale data.
  }
  return ALL_LOCATIONS;
}

export function savePreferredLocation(location) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(location));
  } catch {
    // The selected location still applies to the current page.
  }
}

export function locationParams({ stateId, city }) {
  if (!stateId) return {};
  return city.trim() ? { stateId, city: city.trim() } : { stateId };
}

export function locationKey({ stateId, city }) {
  return JSON.stringify([stateId, city]);
}
