import { createTheme, MantineProvider } from "@mantine/core";
import {
  Navigate,
  Route,
  HashRouter as Router,
  Routes,
} from "react-router-dom";
import { AppLayout } from "./components/Layout";
import { AccountsPage } from "./pages/accounts";

const theme = createTheme({ primaryColor: "teal", defaultRadius: "md" });

function App() {
  return (
    <MantineProvider theme={theme} defaultColorScheme="auto">
      <Router>
        <AppLayout>
          <Routes>
            <Route path="/contas" element={<AccountsPage />} />
            <Route path="*" element={<Navigate to="/contas" replace />} />
          </Routes>
        </AppLayout>
      </Router>
    </MantineProvider>
  );
}

export default App;
