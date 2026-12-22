/*
  server.js: the Express application.

  - serves the website from the public/ folder
  - /api/... routes read and write MongoDB Atlas (through Mongoose) and call Gemini
  - secrets come from environment variables (.env on your computer, Project Settings on Vercel)

  Run locally:  npm start      (then open http://localhost:3000)
  On Vercel the exported app runs as a serverless function.
*/
require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const path = require("path");
const { seedIfEmpty } = require("./lib/seed");

const app = express();

app.use(express.json({ limit: "20kb" })); // read JSON bodies, refuse big ones
app.use(express.static(path.join(__dirname, "public"))); // the website

// ----- database connection -----
// A serverless function can start many times, so we connect once and reuse the connection.
let connecting = null;

function connectDatabase() {
  if (mongoose.connection.readyState === 1) {
    return Promise.resolve();
  }
  if (connecting === null) {
    connecting = mongoose
      .connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 })
      .then(function () {
        return seedIfEmpty(); // first run: copy the starting recipes into the database
      })
      .catch(function (error) {
        connecting = null; // try again on the next request
        throw error;
      });
  }
  return connecting;
}

// Every /api request first makes sure the database is connected
app.use("/api", async function (req, res, next) {
  try {
    await connectDatabase();
    next();
  } catch (error) {
    console.error("database connection failed:", error.message);
    res.status(500).json({ error: "The database is not available right now." });
  }
});

app.use("/api/recipes", require("./routes/recipes"));
app.use("/api/saved", require("./routes/saved"));
app.use("/api/messages", require("./routes/messages"));
app.use("/api/suggest", require("./routes/suggest"));

// Unknown /api addresses
app.use("/api", function (req, res) {
  res.status(404).json({ error: "Not found." });
});

// Broken JSON from the browser and any other unexpected error
app.use(function (error, req, res, next) {
  console.error("error:", error.message);
  res.status(error.status || 500).json({ error: "Something went wrong." });
});

// Start listening only when run with "node server.js". Vercel imports the app instead.
if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, function () {
    console.log("PantryPal is running on http://localhost:" + port);
  });
}

module.exports = app;
