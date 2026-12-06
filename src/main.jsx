import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import "./index.css";

// Firebase's configured local authentication domain is localhost.
if (import.meta.env.DEV && window.location.hostname === "127.0.0.1") {
  const url = new URL(window.location.href);
  url.hostname = "localhost";
  window.location.replace(url.href);
} else ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
