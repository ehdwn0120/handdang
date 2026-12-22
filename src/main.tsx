import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { captureInstallEvents } from "./lib/install";
import { captureInvite } from "./sync/sync";

captureInstallEvents();
captureInvite();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
