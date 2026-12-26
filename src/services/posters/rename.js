const fs = require("fs");
const path = require("path");

// Videos, plus the files that must share the video's name (subtitles etc.)
const RENAMABLE = /\.(mp4|mkv|avi|wmv|mov|m4v|ts|iso|srt|ass|ssa|vtt|sub|idx|subtrans)$/i;

// New name for one file, or null if the file does not mention this code.
// Text before the code is dropped; text after it (-LTX, -cd1, .ja.srt) is kept.
function newName(fileName, code, addLtx) {
  const [, prefix, number] = code.match(/^([a-z]+)-?(\d+)$/i);
  const pattern = new RegExp(
    `(?<![a-z])${prefix}[-_ ]?0*${Number(number)}(?!\\d)`,
    "i",
  );
  const found = fileName.match(pattern);
  if (!found) return null;

  const rest = fileName.slice(found.index + found[0].length);
  const ltx = addLtx && !/ltx/i.test(rest) ? "-LTX" : "";
  return `${prefix.toUpperCase()}-${number}${ltx}${rest}`;
}

// Rename the files directly inside a movie folder. Never overwrites.
function renameFiles(folderPath, code, { preview = false, log = console.log, undoLog } = {}) {
  const files = fs
    .readdirSync(folderPath, { withFileTypes: true })
    .filter((f) => f.isFile() && !f.name.startsWith(".") && RENAMABLE.test(f.name))
    .map((f) => f.name);

  // Take LTX from the folder name only if no file says which one is the LTX copy
  const addLtx =
    /ltx/i.test(path.basename(folderPath)) && !files.some((f) => /ltx/i.test(f));

  const taken = new Set(files.map((f) => f.toLowerCase()));

  for (const file of files) {
    const target = newName(file, code, addLtx);
    if (!target) {
      log(`⚠ Not renamed (no ${code} in its name): ${file}`);
      continue;
    }
    if (target === file) continue;

    const from = path.join(folderPath, file);
    const to = path.join(folderPath, target);
    const caseOnly = target.toLowerCase() === file.toLowerCase();
    if (!caseOnly && (taken.has(target.toLowerCase()) || fs.existsSync(to))) {
      log(`⚠ Not renamed, ${target} already exists: ${file}`);
      continue;
    }
    taken.add(target.toLowerCase());

    if (preview) {
      log(`👀 Would rename: ${file} → ${target}`);
      continue;
    }
    try {
      fs.renameSync(from, to);
      log(`✏ Renamed: ${file} → ${target}`);
    } catch (err) {
      log(`❌ Could not rename ${file}: ${err.message}`);
      continue;
    }
    if (!undoLog) continue;
    try {
      fs.appendFileSync(undoLog, `${from}\t${to}\n`);
    } catch (err) {
      log(`⚠ Renamed, but not written to the undo log: ${err.message}`);
    }
  }
}

module.exports = { newName, renameFiles };
