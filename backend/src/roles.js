const LEGACY_USER_ROLES = new Set(['legal', 'finance', 'viewer']);

function normalizeRole(role) {
  if (role === 'admin' || role === 'user') return role;
  if (LEGACY_USER_ROLES.has(role)) return 'user';
  return null;
}

function hasRoleAccess(role, requiredRoles = []) {
  const normalizedRole = normalizeRole(role);
  if (!normalizedRole) return false;
  if (requiredRoles.length === 1 && requiredRoles[0] === 'admin') {
    return normalizedRole === 'admin';
  }
  if (normalizedRole === 'admin') return true;
  return requiredRoles.some((allowed) => normalizeRole(allowed) === normalizedRole);
}

module.exports = { normalizeRole, hasRoleAccess };
