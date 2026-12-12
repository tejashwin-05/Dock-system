import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { BrowserRouter } from "react-router-dom";
import { store } from "./store/store";
import { ToastProvider } from "./components/Toast";
import App from "./App";
import "./styles.css";

async function start() {
  if (import.meta.env.VITE_USE_MOCK === "true") {
    const { worker } = await import("./mock/browser");
    await worker.start();
  }
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <Provider store={store}>
        <BrowserRouter>
          <ToastProvider>
            <App />
          </ToastProvider>
        </BrowserRouter>
      </Provider>
    </StrictMode>,
  );
}

void start();
