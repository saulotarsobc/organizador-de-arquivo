import { createTheme, MantineProvider } from "@mantine/core";
import {
  Navigate,
  Route,
  HashRouter as Router,
  Routes,
} from "react-router-dom";
import { AppLayout } from "./components/Layout";
import { useUpdateStatus } from "./hooks/useUpdateStatus";
import { AccountsPage } from "./pages/accounts";
import { HomePage } from "./pages/home";

const theme = createTheme({ primaryColor: "teal", defaultRadius: "md" });

function App() {
  const updateStatus = useUpdateStatus();
  return (
    <MantineProvider theme={theme} defaultColorScheme="auto">
      <Router>
        <Routes>
          <Route
            path="/"
            element={
              <AppLayout updateStatus={updateStatus}>
                <HomePage />
              </AppLayout>
            }
          />
          <Route
            path="/contas"
            element={<AccountsPage updateStatus={updateStatus} />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Router>
    </MantineProvider>
  );
}

export default App;
