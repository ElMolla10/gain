const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isAutoInternalGroupRefusal } = require('./testflight-verify.cjs');
const refusal = new Error('ASC POST /v1/builds/x/relationships/betaGroups: 422 {\n  "errors" : [ {\n    "title" : "Builds cannot be assigned to this internal group.",\n    "detail" : "Cannot add internal group to a build."\n  } ]\n}');
const auto = { attributes: { name: 'Team (Expo)', isInternalGroup: true, hasAccessToAllBuilds: true } };
test('422 for an internal group with access to all builds is not a failure', () => assert.equal(isAutoInternalGroupRefusal(refusal, auto), true));
test('422 for a group without all-builds access still fails', () => assert.equal(isAutoInternalGroupRefusal(refusal, { attributes: { isInternalGroup: true, hasAccessToAllBuilds: false } }), false));
test('other errors still fail', () => {
  assert.equal(isAutoInternalGroupRefusal(new Error('ASC POST /x: 403 forbidden'), auto), false);
  assert.equal(isAutoInternalGroupRefusal(new Error('ASC POST /x: 422 some other problem'), auto), false);
});
