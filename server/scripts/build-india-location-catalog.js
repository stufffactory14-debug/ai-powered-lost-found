const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

// GeoNames cities5000.txt and admin1CodesASCII.txt, CC BY 4.0.
const [citiesPath, statesPath] = process.argv.slice(2);
if (!citiesPath || !statesPath) {
  throw new Error("Usage: node scripts/build-india-location-catalog.js <cities5000.txt> <admin1CodesASCII.txt>");
}

const rows = (path) => readFileSync(path, "utf8").split(/\r?\n/).map((line) => line.split("\t"));
const states = new Map(rows(statesPath).filter(([code]) => /^IN\.\d{2}$/.test(code))
  .map(([code, name]) => [code.slice(3), { id: code.toLowerCase().replace(".", "-"), name, cities: new Set() }]));

for (const row of rows(citiesPath)) {
  if (row[8] !== "IN" || row[6] !== "P") continue;
  const state = states.get(row[10]);
  const city = row[2]?.trim();
  if (state && city) state.cities.add(city);
}

const byName = (left, right) => left.localeCompare(right, "en");
const catalog = [...states.values()].sort((left, right) => byName(left.name, right.name))
  .map((state) => ({ ...state, cities: [...state.cities].sort(byName) }));
const cityCount = catalog.reduce((total, state) => total + state.cities.length, 0);
if (catalog.length !== 36 || cityCount < 1000) {
  throw new Error("Unexpected catalog coverage. Check the source files before replacing the snapshot.");
}
const output = join(__dirname, "../src/data/indiaLocations.json");
writeFileSync(output, `[\n${catalog.map((state) => `  ${JSON.stringify(state)}`).join(",\n")}\n]\n`);
console.log(`Wrote ${catalog.length} states and territories with ${cityCount} city labels.`);
