import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { App } from "./App";
import { IntroGate, introEnv, shouldShowIntro } from "./components/Intro";
import "./index.css";

const root = document.getElementById("root")!;
if (location.pathname === "/admin" || location.pathname.startsWith("/admin/")) {
  // the operator back office: a separate chunk, loaded only here
  void import("./admin/mount").then((m) => m.mountAdmin(root));
} else {
  if (shouldShowIntro(introEnv())) document.documentElement.classList.add("cf-intro-pending"); // dark from the first paint, so there is no white flash before the logo
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <QueryClientProvider client={new QueryClient()}>
        <BrowserRouter><IntroGate><App /></IntroGate></BrowserRouter>
      </QueryClientProvider>
    </React.StrictMode>,
  );
}
