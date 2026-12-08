import { createRoot } from "react-dom/client";
import App from "./App";
import OfflineAppUpdateNotice from "./components/OfflineAppUpdateNotice";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <>
    <App />
    <OfflineAppUpdateNotice />
  </>,
);
