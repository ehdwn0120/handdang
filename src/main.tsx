import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { DialogRoot } from "./lib/Dialog";
import { captureInstallEvents } from "./lib/install";
import { captureErrors } from "./lib/diag";
import { Crash } from "./ui/Crash";
import { captureInvite } from "./sync/sync";
import { keepFresh } from "./lib/update";

captureErrors();
captureInstallEvents();
captureInvite();
keepFresh();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Crash><App /></Crash>
    <DialogRoot />
  </StrictMode>,
);
