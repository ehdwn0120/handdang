import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { DialogRoot, toast } from "./lib/Dialog";
import { backFromApp, captureInstallEvents } from "./lib/install";
import { captureErrors } from "./lib/diag";
import { Crash } from "./ui/Crash";
import { captureInvite } from "./sync/sync";
import { keepFresh } from "./lib/update";

captureErrors();
captureInstallEvents();
const noApp = backFromApp();
captureInvite();
keepFresh();
// 첫 화면은 우리나라 지도
if (!location.hash || location.hash === "#/") history.replaceState(history.state, "", "#/r/KR");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Crash><App /></Crash>
    <DialogRoot />
  </StrictMode>,
);
if (noApp) setTimeout(() => toast("앱이 없어서 웹으로 열었어요"), 600);
