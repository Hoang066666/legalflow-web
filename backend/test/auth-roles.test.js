const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeRole, hasRoleAccess } = require('../src/roles');

test('the role model exposes only admin and user', () => {
  assert.equal(normalizeRole('admin'), 'admin');
  assert.equal(normalizeRole('user'), 'user');
  assert.equal(normalizeRole('legal'), 'user');
  assert.equal(normalizeRole('finance'), 'user');
  assert.equal(normalizeRole('viewer'), 'user');
  assert.equal(normalizeRole('unexpected-role'), null);
});

test('admin-only actions reject users while business actions allow both roles', () => {
  assert.equal(hasRoleAccess('admin', ['admin']), true);
  assert.equal(hasRoleAccess('user', ['admin']), false);
  assert.equal(hasRoleAccess('user', ['user']), true);
  assert.equal(hasRoleAccess('user', ['admin', 'user']), true);
  assert.equal(hasRoleAccess('admin', ['admin', 'legal']), true);
  assert.equal(hasRoleAccess('user', ['admin', 'legal']), true);
  assert.equal(hasRoleAccess('user', ['admin', 'legal', 'finance']), true);
  assert.equal(hasRoleAccess('unexpected-role', ['admin', 'legal']), false);
});
