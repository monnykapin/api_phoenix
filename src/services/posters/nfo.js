const fs = require("fs");
const path = require("path");

// Escape characters that are special in XML
function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// Function to create a Plex-compatible NFO
function createNFOXML(folderName, metadata) {
  const code = (metadata && metadata.code) || folderName;
  const title = (metadata && metadata.title) || folderName;
  const originalTitle = (metadata && metadata.originalTitle) || title;
  const year = (metadata && metadata.year) || "";
  const plot = (metadata && metadata.plot) || "";
  const studio = (metadata && metadata.studio) || "";
  const series = (metadata && metadata.series) || "";
  const director = (metadata && metadata.director) || "";

  const tags = (metadata && (metadata.tags || [])) || [];
  const tagElements = tags.map((t) => `  <tag>${escapeXml(t)}</tag>`).join("\n");
  const genreElements = tags.map((t) => `  <genre>${escapeXml(t)}</genre>`).join("\n");

  const actors = (metadata && (metadata.cast || [])) || [];
  const actorElements = actors
    .map(
      (a) =>
        `  <actor>\n    <name>${escapeXml(a)}</name>\n    <role>Actor</role>\n  </actor>`,
    )
    .join("\n");

  // Plex expects XML NFO format
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<movie>
  <title>${escapeXml(title)}</title>
  <originaltitle>${escapeXml(originalTitle)}</originaltitle>
  <sorttitle>${escapeXml(code)}</sorttitle>
  <uniqueid type="num" default="true">${escapeXml(code)}</uniqueid>
  <set>${escapeXml(series)}</set>
  <year>${escapeXml(year)}</year>
  <plot>${escapeXml(plot)}</plot>
  <director>${escapeXml(director)}</director>
${genreElements}
${tagElements}
  <rating></rating>
  <studio>${escapeXml(studio)}</studio>
  <thumb>poster.jpg</thumb>
  <art>poster.jpg</art>
${actorElements}
</movie>`;
}

function nfoPathFor(folderPath) {
  return path.join(folderPath, `${path.basename(folderPath)}.nfo`);
}

// Process each folder
function generateNfoFile(folderPath, metadata = null) {
  const folderName = path.basename(folderPath);
  const nfoPath = nfoPathFor(folderPath);
  const existed = fs.existsSync(nfoPath);

  if (existed && !metadata) {
    return `✔ NFO already exists: ${folderName}`;
  }

  const nfoContent = createNFOXML(folderName, metadata);
  fs.writeFileSync(nfoPath, nfoContent, "utf8");
  if (existed) return `✅ Updated NFO: ${folderName}`;
  return metadata
    ? `✅ Created NFO: ${folderName}`
    : `✅ Created basic NFO: ${folderName}`;
}

module.exports = {
  generateNfoFile,
  nfoPathFor,
};
