import {
  ActionIcon,
  AppShell,
  Box,
  Container,
  Group,
  Text,
  Title,
  Tooltip,
} from "@mantine/core";
import { IconHome } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { UpdateStatus } from "../../types/update";
import { ColorSchemeToggle } from "../ColorSchemeToggle/ColorSchemeToggle";
import { UpdateBanner } from "../UpdateBanner/UpdateBanner";

interface AppLayoutProps {
  children: ReactNode;
  updateStatus: UpdateStatus | null;
  moduleHeader?: { title: string; subtitle?: string; actions?: ReactNode };
}

export function AppLayout({
  children,
  updateStatus,
  moduleHeader,
}: AppLayoutProps) {
  return (
    <AppShell
      header={{ height: moduleHeader ? 64 : 48 }}
      footer={{ height: 48, collapsed: !updateStatus }}
    >
      <AppShell.Header>
        <Container size="xl" h="100%">
          <Group h="100%" gap="xs" justify="space-between" wrap="nowrap">
            {moduleHeader ? (
              <Group gap="xs" wrap="nowrap" miw={0}>
                <Tooltip
                  label="Voltar aos módulos"
                  position="bottom"
                  openDelay={1000}
                >
                  <ActionIcon
                    component={Link}
                    to="/"
                    variant="default"
                    size={30}
                    style={{ flexShrink: 0 }}
                    aria-label="Voltar aos módulos"
                  >
                    <IconHome size={16} aria-hidden="true" />
                  </ActionIcon>
                </Tooltip>
                <Box miw={0}>
                  <Title order={1} size="h4" lh={1.25}>
                    {moduleHeader.title}
                  </Title>
                  {moduleHeader.subtitle && (
                    <Text
                      size="xs"
                      c="dimmed"
                      truncate
                      title={moduleHeader.subtitle}
                    >
                      {moduleHeader.subtitle}
                    </Text>
                  )}
                </Box>
              </Group>
            ) : (
              <Group gap="xs" wrap="nowrap">
                <img
                  src={`${import.meta.env.BASE_URL}icon.svg`}
                  alt=""
                  width={26}
                  height={26}
                />
                <Text fw={550} size="sm">
                  Arquivo da Congregação
                </Text>
              </Group>
            )}
            <Group gap="xs" wrap="nowrap" style={{ flexShrink: 0 }}>
              {moduleHeader?.actions}
              <ColorSchemeToggle />
            </Group>
          </Group>
        </Container>
      </AppShell.Header>
      <AppShell.Main
        h="100dvh"
        bg="var(--mantine-color-default-hover)"
        style={{ overflow: "clip" }}
      >
        <Container
          size="xl"
          h="100%"
          py={moduleHeader ? "md" : { base: "md", sm: "xl" }}
        >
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
