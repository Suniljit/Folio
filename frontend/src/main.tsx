import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/index.css";
import "./styles/dashboard.css";
import { applyTheme, savedTheme } from "./theme";
import App from "./App.tsx";

// Before the first paint, so a light-mode user never sees a dark flash.
applyTheme(savedTheme());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
