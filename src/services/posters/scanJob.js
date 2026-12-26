const path = require("path");
const scraper = require("./scraper");

// One scan at a time, kept in memory: this assumes a single API instance
const MAX_LINES = 5000;
let job = { controller: null, logs: [], first: 0, directory: null };
let state = { running: false, stopped: false, error: null };

function addLine(line) {
  job.logs.push(line);
  if (job.logs.length > MAX_LINES) {
    job.logs.shift();
    job.first++;
  }
}

scraper.setLogger(addLine);

// Returns false if a scan is already running
function start(root, directory, options) {
  if (state.running) return false;

  const controller = new AbortController();
  job = {
    controller,
    logs: [],
    first: 0,
    directory: path.relative(root, directory),
  };
  state = { running: true, stopped: false, error: null };

  scraper
    .main(directory, {
      ...options,
      root,
      undoLog: path.join(root, ".rename-log.tsv"),
      signal: controller.signal,
    })
    .catch((err) => {
      state.error = err.message;
      addLine(`❌ Fatal Error: ${err.message}`);
    })
    .finally(() => {
      state.running = false;
      state.stopped = controller.signal.aborted;
    });
  return true;
}

// Returns false if nothing is running
function stop() {
  if (!state.running) return false;
  job.controller.abort();
  return true;
}

// Log lines from number `since` onwards; `next` is the value to pass next time
function status(since = 0) {
  const next = job.first + job.logs.length;
  // A number past the end belongs to an earlier scan, so start over
  const from = since > next ? 0 : Math.max(0, since - job.first);
  return {
    ...state,
    directory: job.directory,
    logs: job.logs.slice(from),
    next,
  };
}

module.exports = { start, stop, status };
