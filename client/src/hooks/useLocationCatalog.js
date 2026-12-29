import { useEffect, useState } from "react";
import api from "../lib/axios";

let catalogRequest;

function getCatalog() {
  catalogRequest ||= api.get("/items/locations")
    .then(({ data }) => {
      if (!Array.isArray(data?.locations)) throw new Error("Invalid location catalog.");
      return data.locations;
    })
    .catch((error) => {
      catalogRequest = undefined;
      throw error;
    });
  return catalogRequest;
}

export default function useLocationCatalog() {
  const [catalog, setCatalog] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    getCatalog()
      .then((locations) => { if (current) setCatalog(locations); })
      .catch(() => { if (current) setError(true); });
    return () => { current = false; };
  }, [attempt]);

  function retry() {
    setError(false);
    setAttempt((count) => count + 1);
  }
  return { catalog, error, retry };
}
