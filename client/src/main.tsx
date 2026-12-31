import {ExperienceProvider} from "./experience/Experience";
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { AuthProvider } from "./auth";
import { ToastProvider } from "./ui";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter><AuthProvider><ToastProvider><ExperienceProvider><App /></ExperienceProvider></ToastProvider></AuthProvider></BrowserRouter>
  </React.StrictMode>
);
