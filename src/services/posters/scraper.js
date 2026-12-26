const fs = require("fs");
const path = require("path");
const axios = require("axios");
const timers = require("timers/promises");
const { generateNfoFile, nfoPathFor } = require("./nfo");
const { renameFiles } = require("./rename");
const { isInside } = require("./paths");

let log = console.log;

function setLogger(newLogger) {
  log = newLogger;
}

// Normalize code to the dashed form, e.g. adn735 -> ADN-735
function normalizeCode(code) {
  const match = code.match(/^([a-z]+)-?(\d+)$/i);
  return match ? `${match[1]}-${match[2]}`.toUpperCase() : code;
}

const R18_API = "https://r18.dev/videos/vod/movies/detail/-";

const HD_HOST = "https://awsimgsrc.dmm.co.jp/pics_dig/digital/video";

// Image candidates, best first. HD versions do not exist for every title.
function imageUrls(cover, contentId, code) {
  // HD images are filed under the content ID or a zero-padded form of the code
  const match = code.match(/^([a-z]+)-?(\d+)$/i);
  const padded = match && match[1].toLowerCase() + match[2].padStart(5, "0");
  const ids = [...new Set([contentId, padded].filter(Boolean))];
  const hd = (suffix) => ids.map((id) => `${HD_HOST}/${id}/${id}${suffix}.jpg`);

  // Large is the full jacket (...pl.jpg), small is the front cover (...ps.jpg)
  const large = cover ? [cover.replace(/ps\.jpg$/, "pl.jpg")] : [];

  return {
    // HD front cover (portrait), else the large full jacket, else the API's link
    posterUrls: [...new Set([...hd("ps"), ...large, cover].filter(Boolean))],
    fanartUrls: [...hd("pl"), ...large],
  };
}

// r18.dev answers 429 when asked too fast, so space requests out
const REQUEST_GAP_MS = 2000;
const RETRY_WAITS_S = [30, 60, 120];
let lastRequest = 0;

// Rejects at once when the scan is stopped
const sleep = (ms, signal) => timers.setTimeout(ms, undefined, { signal });

async function apiGet(url, signal) {
  for (let attempt = 0; ; attempt++) {
    await sleep(Math.max(0, lastRequest + REQUEST_GAP_MS - Date.now()), signal);
    lastRequest = Date.now();
    try {
      return await axios.get(url, { timeout: 10000, signal });
    } catch (err) {
      const limited = err.response && err.response.status === 429;
      if (!limited || attempt >= RETRY_WAITS_S.length) throw err;
      const asked = Number(err.response.headers?.["retry-after"]);
      const wait = asked > 0 ? asked : RETRY_WAITS_S[attempt];
      log(`⏳ Too many requests. Waiting ${wait}s before trying again...`);
      await sleep(wait * 1000, signal);
    }
  }
}

// Get movie data from the r18.dev JSON API
async function getMovieData(code, signal) {
  try {
    const dvdId = normalizeCode(code).toLowerCase();
    const url = `${R18_API}/dvd_id=${dvdId}/json`;
    log(`\n🔍 Checking: ${url}`);

    const { data: found } = await apiGet(url, signal);
    const { data } = await apiGet(
      `${R18_API}/combined=${found.content_id}/json`,
      signal,
    );

    const names = (list, key) => (list || []).map((x) => x[key]).filter(Boolean);
    const title = data.title_en || data.title_ja || code;

    const metadata = {
      title,
      originalTitle: data.title_ja || title,
      year: (data.release_date || "").slice(0, 4),
      plot: data.comment_en || "",
      tags: names(data.categories, "name_en"),
      cast: names(data.actresses, "name_romaji"),
      studio: data.maker_name_en || "",
      series: data.series_name_en || "",
      director: names(data.directors, "name_romaji").join(", "),
      code: code,
    };

    const { posterUrls, fanartUrls } = imageUrls(
      data.jacket_full_url,
      data.content_id,
      code,
    );

    return { posterUrls, fanartUrls, metadata };
  } catch (err) {
    signal?.throwIfAborted(); // stopped by the user, not a lookup error
    // Still limited after all retries: end the scan rather than keep asking
    if (err.response && err.response.status === 429) {
      throw new Error(
        "r18.dev is still limiting requests. Scan stopped; try again later.",
      );
    }
    if (err.response && err.response.status === 404) {
      log(`❌ Not found on R18.dev: ${code}`);
    } else {
      log(`❌ Error fetching ${code}: ${err.message}`);
    }
    return null;
  }
}

// Process each folder
async function processFolder(folderPath, options = {}) {
  const {
    createNfo = false,
    updateNfo = false,
    rename = false,
    preview = false,
    undoLog,
    signal,
  } = options;
  // Let the server receive a stop request, even when every folder is skipped
  await timers.setImmediate(undefined, { signal });
  const code = extractCode(path.basename(folderPath));
  const posterPath = path.join(folderPath, "poster.jpg");

  // Renaming needs no network, so do it even if the lookup fails later
  if (rename) {
    renameFiles(folderPath, code, { preview, log, undoLog });
  }

  const images = [
    { name: "poster", path: posterPath, urls: "posterUrls" },
    {
      name: "fanart",
      path: path.join(folderPath, "fanart.jpg"),
      urls: "fanartUrls",
    },
  ];
  const missing = images.filter((image) => !fs.existsSync(image.path));
  if (!missing.length) log(`✔ Poster and fanart exist: ${code}`);

  // Create writes a missing NFO, update rewrites an existing one
  const hasNfo = fs.existsSync(nfoPathFor(folderPath));
  const writeNfo = hasNfo ? updateNfo : createNfo;
  if (hasNfo && !updateNfo && createNfo) log(`✔ NFO kept as is: ${code}`);
  if (!missing.length && !writeNfo) return;

  const movie = await getMovieData(code, signal);
  if (!movie) return;

  // 1. Images
  for (const image of missing) {
    let saved = null;
    for (const url of movie[image.urls]) {
      if (await downloadImage(url, image.path, signal)) {
        saved = url.startsWith(HD_HOST) ? "HD" : "standard";
        break;
      }
    }
    log(
      saved
        ? `✅ Downloaded ${image.name}: ${code} (${saved})`
        : `❌ No ${image.name} downloaded: ${code}`,
    );
  }

  // 2. NFO
  if (writeNfo) {
    log(generateNfoFile(folderPath, movie.metadata));
  }
}

// Download image
async function downloadImage(url, filepath, signal) {
  try {
    const response = await axios({
      url,
      method: "GET",
      responseType: "arraybuffer",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
      },
      timeout: 30000,
      signal,
    });

    fs.writeFileSync(filepath, response.data);
    return true;
  } catch (err) {
    signal?.throwIfAborted();
    if (!err.response || err.response.status !== 404) {
      log(`❌ Download failed: ${err.message}`);
    }
    return false;
  }
}

// Get the movie code from a folder name, or null if there is none.
// Accepts ADN735, or ADN-735 followed by extra text (MIDA-855-LTX)
function extractCode(name) {
  if (/^[a-z]+\d+$/i.test(name)) return name;
  const match = name.match(/^\[?([a-z]+-\d+)(?![a-z0-9])/i);
  return match ? match[1] : null;
}

// Stops a scan of something huge like "/" from running away
const MAX_DEPTH = 6;

// Process movie folders below dir. Returns how many were found.
async function scanSubfolders(dir, options, { insideMovie, depth, seen }) {
  let names;
  try {
    names = fs.readdirSync(dir).sort();
  } catch (err) {
    log(`⚠ Cannot read folder: ${dir} (${err.code})`);
    return 0;
  }

  let matched = 0;
  for (const name of names) {
    options.signal?.throwIfAborted();
    if (name.startsWith(".")) continue;
    const fullPath = path.join(dir, name);
    let realPath;
    try {
      if (!fs.statSync(fullPath).isDirectory()) continue;
      realPath = fs.realpathSync(fullPath);
    } catch (_) {
      continue; // broken link or no permission
    }
    // A link must not lead the scan out of the media folder
    if (options.root && !isInside(options.root, realPath)) {
      log(`⚠ Skipped (links outside the media folder): ${fullPath}`);
      continue;
    }
    // Links can point back up the tree, so never visit a folder twice
    if (seen.has(realPath)) continue;
    seen.add(realPath);

    const isMovie = !!extractCode(name);
    if (isMovie) {
      matched++;
      await processFolder(fullPath, options);
    }

    let below = 0;
    if (depth < MAX_DEPTH) {
      below = await scanSubfolders(fullPath, options, {
        insideMovie: insideMovie || isMovie,
        depth: depth + 1,
        seen,
      });
    }
    matched += below;

    // Subfolders of a movie (subtitles etc.) are expected, so stay quiet
    if (!isMovie && !below && !insideMovie) {
      log(`⏭ Skipped (no movie code found): ${fullPath}`);
    }
  }
  return matched;
}

// Main runner
async function main(targetDir, options = {}) {
  if (!targetDir) {
    log("❌ No directory specified.");
    return;
  }

  if (!fs.existsSync(targetDir)) {
    log(`❌ Dir not found: ${targetDir}`);
    return;
  }

  const stat = fs.statSync(targetDir);
  if (!stat.isDirectory()) {
    log(`❌ Not a directory: ${targetDir}`);
    return;
  }

  log(`📂 Scanning: ${targetDir}`);
  let matched = 0;

  try {
    // 1. Check if the root folder itself is a candidate
    const rootName = path.basename(targetDir);
    if (extractCode(rootName)) {
      log(`🔎 Root looks like code: ${rootName}`);
      matched++;
      await processFolder(targetDir, options);
    }

    // 2. Check all subfolders, at every level
    matched += await scanSubfolders(targetDir, options, {
      insideMovie: matched > 0,
      depth: 1,
      seen: new Set([fs.realpathSync(targetDir)]),
    });
  } catch (err) {
    if (!options.signal?.aborted) throw err;
    log("\n⏹ Scan stopped.");
    return;
  }
  if (!matched) {
    log("⚠ No movie code folders found. Expected names like ADN-735.");
  }
  log("\n🏁 Done!");
}

module.exports = {
  setLogger,
  normalizeCode,
  getMovieData,
  processFolder,
  downloadImage,
  extractCode,
  main,
};
