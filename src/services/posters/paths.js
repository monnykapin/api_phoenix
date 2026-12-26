const fs = require("fs");
const path = require("path");

// True if target is root or somewhere below it. Both must be real paths.
function isInside(root, target) {
  const relative = path.relative(root, target);
  return (
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

// Real path of MEDIA_ROOT, or null if unset or not available (share unmounted)
function mediaRoot() {
  if (!process.env.MEDIA_ROOT) return null;
  try {
    return fs.realpathSync(process.env.MEDIA_ROOT);
  } catch (_) {
    return null;
  }
}

// Real path of a folder inside root, or null. Links are followed first, so
// neither ".." nor a symlink can reach outside.
function resolveFolder(root, requested = "") {
  if (typeof requested !== "string") return null;
  try {
    const real = fs.realpathSync(path.resolve(root, requested));
    return isInside(root, real) && fs.statSync(real).isDirectory()
      ? real
      : null;
  } catch (_) {
    return null;
  }
}

module.exports = { isInside, mediaRoot, resolveFolder };
