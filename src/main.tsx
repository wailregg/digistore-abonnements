import { Component, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { App } from "./App";

/** A bug in one screen shows a way out instead of a white page. Nothing already saved is lost. */
class Safe extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="center">
        <h2>صرا مشكل في هذي الصفحة</h2>
        <p className="small">المعلومات تاعك محفوظة، ما راح والو.</p>
        <button
          className="btn btn-y"
          onClick={() => {
            location.hash = "#/";
            location.reload();
          }}
        >
          ارجع للرئيسية
        </button>
      </div>
    );
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Safe>
      <App />
    </Safe>
  </StrictMode>,
);

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register(import.meta.env.BASE_URL + "sw.js");
  });
}
