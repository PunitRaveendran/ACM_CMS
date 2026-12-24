import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Toaster } from "sonner";
import { useTheme } from "./theme";
import App from "./App";
import { AuthProvider } from "./auth";
import "./index.css";

function ThemedToaster() {
  const [theme] = useTheme();
  return <Toaster position="top-right" richColors theme={theme} />;
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
        <ThemedToaster />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
