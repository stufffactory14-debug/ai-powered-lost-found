const assert = require("node:assert/strict");

const mongoosePath = require.resolve("mongoose");
const itemPath = require.resolve("../src/models/Item");
const claimModelPath = require.resolve("../src/models/Claim");
const controllerPath = require.resolve("../src/controllers/claimController");
const userPath = require.resolve("../src/models/User");
require.cache[userPath] = { id: userPath, filename: userPath, loaded: true, exports: {} };

let item = {
  _id: "valid-item",
  type: "FOUND",
  status: "ACTIVE",
  userId: "owner-1",
};
let pendingClaim = null;
const createdClaims = [];
let queue = Promise.resolve();

require.cache[mongoosePath] = {
  id: mongoosePath,
  filename: mongoosePath,
  loaded: true,
  exports: {
    isValidObjectId: (value) => value === "valid-item",
    connection: { transaction(callback) {
      const result = queue.then(() => callback({}));
      queue = result.catch(() => {});
      return result;
    } },
  },
};
require.cache[itemPath] = {
  id: itemPath,
  filename: itemPath,
  loaded: true,
  exports: {
    findById: async () => item,
    findOneAndUpdate: async (filter) => item?.type === filter.type && item.status === filter.status && item.userId !== filter.userId.$ne ? item : null,
  },
};
require.cache[claimModelPath] = {
  id: claimModelPath,
  filename: claimModelPath,
  loaded: true,
  exports: {
    findOne: async () => pendingClaim,
    create: async ([data]) => {
      const claim = {
        _id: "claim-1",
        ...data,
        status: "PENDING",
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        reviewedAt: null,
      };
      createdClaims.push(claim);
      if (data.kind === "RECOVERY_REQUEST") pendingClaim = claim;
      return [claim];
    },
  },
};

const { createClaim } = require(controllerPath);

async function callClaim(body, userId = "claimant-1") {
  const response = { statusCode: 200, body: null };
  const res = {
    status(code) { response.statusCode = code; return this; },
    json(payload) { response.body = payload; return this; },
  };
  await createClaim({ body, userId }, res);
  return response;
}

(async () => {
  pendingClaim = null;
  item = { _id: "valid-item", type: "FOUND", status: "ACTIVE", userId: "owner-1" };
  let response = await callClaim({ itemId: "valid-item", verificationAnswer: "blue mark" });
  assert.equal(response.statusCode, 201);
  assert.equal(response.body.success, true);
  assert.equal(response.body.claim.status, "PENDING");
  assert.equal(response.body.claim.verificationAnswer, undefined);
  assert.equal(createdClaims[0].claimedBy, "claimant-1");

  response = await callClaim({ itemId: "not-an-id", verificationAnswer: "answer" });
  assert.equal(response.statusCode, 400);

  item = null;
  response = await callClaim({ itemId: "valid-item", verificationAnswer: "answer" });
  assert.equal(response.statusCode, 404);

  item = { _id: "valid-item", type: "LOST", status: "ACTIVE", userId: "owner-1" };
  response = await callClaim({ itemId: "valid-item", verificationAnswer: "answer" });
  assert.equal(response.statusCode, 400);

  const recovery = { itemId: "valid-item", kind: "RECOVERY_REQUEST", finderMessage: "Found by the east entrance" };
  const simultaneous = await Promise.all([callClaim(recovery), callClaim(recovery)]);
  assert.deepEqual(simultaneous.map((result) => result.statusCode), [201, 409]);
  assert.equal(simultaneous[0].body.claim.kind, "RECOVERY_REQUEST");
  assert.equal(simultaneous[0].body.claim.finderMessage, undefined);
  assert.equal(createdClaims.at(-1).finderMessage, recovery.finderMessage);
  pendingClaim = null;

  item = { _id: "valid-item", type: "FOUND", status: "RESOLVED", userId: "owner-1" };
  response = await callClaim({ itemId: "valid-item", verificationAnswer: "answer" });
  assert.equal(response.statusCode, 400);

  item = { _id: "valid-item", type: "FOUND", status: "ACTIVE", userId: "claimant-1" };
  response = await callClaim({ itemId: "valid-item", verificationAnswer: "answer" });
  assert.equal(response.statusCode, 400);

  item = { _id: "valid-item", type: "FOUND", status: "ACTIVE", userId: "owner-1" };
  pendingClaim = { _id: "existing-claim", status: "PENDING" };
  response = await callClaim({ itemId: "valid-item", verificationAnswer: "answer" });
  assert.equal(response.statusCode, 409);
  pendingClaim = null;

  response = await callClaim({ itemId: "valid-item", verificationAnswer: "   " });
  assert.equal(response.statusCode, 400);
  response = await callClaim({ itemId: "valid-item", verificationAnswer: "x".repeat(501) });
  assert.equal(response.statusCode, 400);

  item.editRevision = 2;
  for (const reportRevision of [undefined, 1, { $ne: 0 }]) {
    response = await callClaim({ itemId: "valid-item", verificationAnswer: "old answer", reportRevision });
    assert.equal(response.statusCode, 409);
  }
  response = await callClaim({ itemId: "valid-item", verificationAnswer: "new answer", reportRevision: 2 });
  assert.equal(response.statusCode, 201);
  assert.equal(response.body.claim.verificationAnswer, undefined);
  item.type = "LOST";
  assert.equal((await callClaim({ ...recovery, reportRevision: 1 })).statusCode, 409);
  assert.equal((await callClaim({ ...recovery, reportRevision: 2 })).statusCode, 201);

  console.log("Claim submission validation, ownership, duplicate, and safe-response checks passed.");
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
