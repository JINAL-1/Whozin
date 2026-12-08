// Authentication middleware must run before requireAdmin.
function requireAdmin(req, res, next) {
    if (
      !req.user ||
      req.user.role !== 'admin' ||
      req.user.account_status !== 'active'
    ) {
      return res.status(403).json({
        error: 'Administrator access required',
      });
    }
  
    next();
  }
  
  module.exports = { requireAdmin };