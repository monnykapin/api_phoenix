const User = require("../models/User");
const asyncWrapper = require("./async");
const { createCustomError } = require("../error/custom-error");

// Use after authentication. The role is read from the database on each request,
// so removing it takes effect at once.
const requireRole = (...roles) =>
  asyncWrapper(async (req, res, next) => {
    const user = await User.findById(req.user.userId).select("role");
    if (!user || !roles.includes(user.role)) {
      return next(createCustomError("You do not have access to this feature", 403));
    }
    next();
  });

module.exports = requireRole;
