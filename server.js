require("dotenv").config({ path: "./src/config/.env" });
const app = require("./app");
const connectDB = require("./src/config/connect");
const { startRentalStatusCron } = require("./src/jobs/rental-status");
const { version: appVersion } = require("./package.json");

const port = process.env.PORT || 3001;

//Connection String
const connectString = process.env.MONGOURL;

const getDatabaseHost = (uri) => {
  if (!uri) return "not configured";

  try {
    return new URL(uri).host;
  } catch (error) {
    // Fallback parser for unexpected connection-string formats.
    const match = uri.match(/@?([^/?]+)/);
    return match?.[1] || "unknown";
  }
};

const start = async () => {
  try {
    await connectDB(connectString);
    const environment = process.env.NODE_ENV || "development";
    const databaseHost = getDatabaseHost(connectString);
    const buildNumber = process.env.BUILD_NUMBER || "dev";

    app.listen(port, () => {
      console.log(`Server is listening on port ${port}`);
      console.log(`App version: ${appVersion}`);
      console.log(`Build number: ${buildNumber}`);
      console.log(`Environment: ${environment}`);
      console.log(`Database host: ${databaseHost}`);
    });

    // Daily job: send the Telegram payment-status alert at REPORT_HOUR.
    startRentalStatusCron();
  } catch (error) {
    console.log(error);
  }
};

start();
