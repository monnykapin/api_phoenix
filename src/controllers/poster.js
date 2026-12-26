const fs = require("fs");
const path = require("path");
const asyncWrapper = require("../middleware/async");
const { createCustomError } = require("../error/custom-error");
const { mediaRoot, resolveFolder } = require("../services/posters/paths");
const scanJob = require("../services/posters/scanJob");

const unavailable = () =>
  createCustomError("Media folder is not configured or not available", 503);

const badFolder = () =>
  createCustomError("Not a folder inside the media folder", 400);

const browse = asyncWrapper(async (req, res, next) => {
  const root = mediaRoot();
  if (!root) return next(unavailable());

  const folder = resolveFolder(root, req.query.path);
  if (!folder) return next(badFolder());

  const current = path.relative(root, folder);
  const directories = fs
    .readdirSync(folder)
    .sort()
    .filter(
      (name) =>
        !name.startsWith(".") && resolveFolder(root, path.join(folder, name)),
    )
    .map((name) => ({ name, path: path.join(current, name) }));

  res.status(200).json({
    currentPath: current,
    parentPath: current ? path.relative(root, path.dirname(folder)) : null,
    directories,
  });
});

const startScan = asyncWrapper(async (req, res, next) => {
  const root = mediaRoot();
  if (!root) return next(unavailable());

  const { directory, createNfo, updateNfo, rename, preview } = req.body;
  // "" is the whole media folder, but it has to be asked for
  if (typeof directory !== "string") {
    return next(createCustomError("Please provide directory", 400));
  }
  const folder = resolveFolder(root, directory);
  if (!folder) return next(badFolder());

  const started = scanJob.start(root, folder, {
    createNfo: createNfo === true,
    updateNfo: updateNfo === true,
    rename: rename === true,
    // Renaming for real has to be asked for explicitly
    preview: preview !== false,
  });
  if (!started) {
    return next(createCustomError("A scan is already running", 409));
  }
  res.status(202).json({ msg: "Scan started" });
});

const getScan = (req, res) => {
  res.status(200).json(scanJob.status(Number(req.query.since) || 0));
};

const stopScan = (req, res) => {
  const stopping = scanJob.stop();
  res.status(200).json({ msg: stopping ? "Stopping" : "No scan running" });
};

module.exports = { browse, startScan, getScan, stopScan };
