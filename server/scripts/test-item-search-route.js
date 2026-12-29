const assert = require("node:assert/strict");

const controllerPath = require.resolve("../src/controllers/itemController");
const controllers = {
  createItem: () => {},
  getItems: () => {},
  getItemById: () => {},
  getItemStats: () => {},
  getItemLocationCatalog: () => {},
  searchItems: () => {},
  searchItemsByImage: () => {},
  getMyItems: () => {},
  resolveMyItem: () => {},
  deleteMyItem: () => {},
};

require.cache[controllerPath] = {
  id: controllerPath,
  filename: controllerPath,
  loaded: true,
  exports: controllers,
};

const router = require("../src/routes/itemRoutes");
const routes = router.stack
  .filter((layer) => layer.route)
  .map((layer) => ({
    path: layer.route.path,
    method: Object.keys(layer.route.methods)[0],
    finalHandler: layer.route.stack[layer.route.stack.length - 1].handle,
  }));
const searchRouteIndex = routes.findIndex((route) => route.method === "get" && route.path === "/search");
const idRouteIndex = routes.findIndex((route) => route.method === "get" && route.path === "/:id");
const locationRouteIndex = routes.findIndex((route) => route.method === "get" && route.path === "/locations");

assert.notEqual(searchRouteIndex, -1, "GET /search route was not registered");
assert.notEqual(idRouteIndex, -1, "GET /:id route was not registered");
assert.ok(searchRouteIndex < idRouteIndex, "GET /search must precede GET /:id");
assert.ok(locationRouteIndex >= 0 && locationRouteIndex < idRouteIndex, "GET /locations must precede GET /:id");
assert.equal(routes[searchRouteIndex].finalHandler, controllers.searchItems, "GET /search must use searchItems after rate limiting");
assert.equal(routes[locationRouteIndex].finalHandler, controllers.getItemLocationCatalog, "GET /locations must use the catalog handler");
assert.equal(routes[idRouteIndex].finalHandler, controllers.getItemById, "GET /:id must use getItemById after optional authentication");

const imageSearchRoute = routes.find((route) => route.method === "post" && route.path === "/search/image");
assert.ok(imageSearchRoute, "POST /search/image route was not registered");
assert.equal(imageSearchRoute.finalHandler, controllers.searchItemsByImage, "POST /search/image must use searchItemsByImage");

console.log("Item search route dispatch verified: text and image search handlers are registered safely.");
