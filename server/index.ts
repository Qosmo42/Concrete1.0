import "./instrument.js";
import { createApp } from "./app.js";

const port = Number(process.env.PORT || 8787);
const host = "0.0.0.0";

const app = createApp();
app.listen(port, host, () => {
  console.log(`Rubric Room listening on ${host}:${port}`);
});
