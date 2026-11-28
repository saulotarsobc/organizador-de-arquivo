import { AppShell, Container, Group, Text, ThemeIcon } from "@mantine/core";
import { IconArchive } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { ColorSchemeToggle } from "../ColorSchemeToggle/ColorSchemeToggle";
import { useUpdateStatus } from "../../hooks/useUpdateStatus";
import { UpdateBanner } from "../UpdateBanner/UpdateBanner";

export function AppLayout({ children }: { children: ReactNode }) {
  const updateStatus = useUpdateStatus();

  return (
    <AppShell
      header={{ height: 64 }}
      footer={{ height: 48, collapsed: !updateStatus }}
    >
      <AppShell.Header>
        <Container size="xl" h="100%">
          <Group h="100%" justify="space-between" wrap="nowrap">
            <Group gap="sm" wrap="nowrap">
              <ThemeIcon size="lg" variant="light" aria-hidden="true">
                <IconArchive size={21} />
              </ThemeIcon>
              <Text fw={650}>Arquivo da Congregação</Text>
            </Group>
            <ColorSchemeToggle />
          </Group>
        </Container>
      </AppShell.Header>
      <AppShell.Main
        h="100dvh"
        bg="var(--mantine-color-default-hover)"
        style={{ overflow: "clip" }}
      >
        <Container size="xl" h="100%" py={{ base: "md", sm: "xl" }}>
          {children}
        </Container>
      </AppShell.Main>
      {updateStatus && (
        <AppShell.Footer>
          <UpdateBanner status={updateStatus} />
        </AppShell.Footer>
      )}
    </AppShell>
  );
}
