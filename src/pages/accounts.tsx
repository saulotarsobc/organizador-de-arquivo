import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  NativeSelect,
  NavLink,
  Paper,
  Stack,
  Table,
  Text,
  Title,
  UnstyledButton,
} from "@mantine/core";
import {
  IconCalendarMonth,
  IconClipboardCheck,
  IconExternalLink,
  IconFolderOpen,
  IconPencil,
  IconRefresh,
} from "@tabler/icons-react";
import { useEffect, useState } from "react";
import type {
  AccountsArchive,
  AccountsDocument,
  AccountsPeriod,
  ServiceYear,
} from "../../backend/accounts/archive";
import { OrganizeNames } from "../modules/accounts/OrganizeNames";
import { DocumentPreview } from "../modules/accounts/DocumentPreview";
import { FileTypeIcon } from "../modules/accounts/FileTypeIcon";
import {
  ChecklistModelsDialog,
  MonthlyChecklistDialog,
} from "../modules/accounts/Checklists";
import "./accounts.css";

const date = new Date();
const monthNumber = date.getMonth() + 1;
const currentServiceYear = date.getFullYear() + (monthNumber >= 9 ? 1 : 0);
const currentPeriod = `${date.getFullYear()}-${String(monthNumber).padStart(2, "0")}`;
const monthFormatter = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function periodLabel(period: AccountsPeriod) {
  if (period.kind === "audit") return period.name;
  const label = monthFormatter.format(new Date(`${period.name}-01T00:00:00Z`));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function errorText(error: unknown) {
  const message =
    error instanceof Error
      ? error.message.replace(
          /^Error invoking remote method '[^']+': Error: /,
          "",
        )
      : "";
  if (/^(ENOENT|ENOTDIR)\b/.test(message))
    return "A pasta não está acessível. Confira se o Google Drive está aberto ou selecione a pasta novamente.";
  if (/^(EACCES|EPERM)\b/.test(message))
    return "O app não conseguiu acessar a pasta. Confira as permissões no Windows.";
  return message || "Não foi possível carregar as contas.";
}

type LoadResult<T> = { data: T } | { error: string };

function useAccountsData<T>(
  channel: string,
  refresh: number,
  year: string,
  period?: string,
) {
  const [result, setResult] = useState<LoadResult<T> | null>(null);
  useEffect(() => {
    let active = true;
    void window.ipcRenderer.invoke<T>(channel, year, period).then(
      (data) => {
        if (active) setResult({ data });
      },
      (error: unknown) => {
        if (active) setResult({ error: errorText(error) });
      },
    );
    return () => {
      active = false;
    };
  }, [channel, refresh, year, period]);
  return result;
}

function Loading() {
  return (
    <Center mih={100}>
      <Loader size="sm" aria-label="Carregando documentos" />
    </Center>
  );
}

function Documents({
  year,
  period,
  refresh,
}: {
  year: ServiceYear;
  period: AccountsPeriod;
  refresh: number;
}) {
  const [nameRefresh, setNameRefresh] = useState(0);
  const result = useAccountsData<AccountsDocument[]>(
    "accounts:documents",
    refresh + nameRefresh,
    year.name,
    period.name,
  );
  const [organizing, setOrganizing] = useState(false);
  const [checking, setChecking] = useState(false);
  const [previewName, setPreviewName] = useState<string>();
  const [openError, setOpenError] = useState<string>();

  function openExternally(name: string) {
    return window.ipcRenderer.invoke<void>(
      "accounts:open-document",
      year.name,
      period.name,
      name,
    );
  }

  async function openDocument(name: string) {
    setOpenError(undefined);
    try {
      await openExternally(name);
    } catch (error) {
      setOpenError(errorText(error));
    }
  }

  const count = result && "data" in result ? result.data.length : null;
  return (
    <Paper withBorder p="lg" className="accounts-panel">
      <Stack gap="md" className="accounts-panel-content">
        <Group justify="space-between">
          <div>
            <Title order={2} size="h3">
              {periodLabel(period)}
            </Title>
            <Text size="sm" c="dimmed">
              {year.name}
            </Text>
          </div>
          <Group gap="xs">
            {count !== null && (
              <Badge variant="light">
                {count} {count === 1 ? "documento" : "documentos"}
              </Badge>
            )}
            {period.kind === "month" && (
              <Button
                size="xs"
                variant="light"
                leftSection={<IconClipboardCheck size={15} />}
                onClick={() => setChecking(true)}
              >
                Checklist do mês
              </Button>
            )}
            {Boolean(count) && period.kind === "month" && (
              <Button
                size="xs"
                variant="light"
                leftSection={<IconPencil size={15} />}
                onClick={() => setOrganizing(true)}
              >
                Organizar nomes
              </Button>
            )}
          </Group>
        </Group>
        {openError && <Alert color="red">{openError}</Alert>}
        {!result ? (
          <Loading />
        ) : "error" in result ? (
          <Alert color="red">{result.error}</Alert>
        ) : !result.data.length ? (
          <Center mih={130}>
            <Text c="dimmed">Nenhum documento nesta pasta.</Text>
          </Center>
        ) : (
          <Table.ScrollContainer
            type="native"
            minWidth={450}
            className="accounts-scroll"
            tabIndex={0}
            role="region"
            aria-label="Tabela de documentos"
          >
            <Table
              highlightOnHover
              stickyHeader
              verticalSpacing="sm"
              style={{ tableLayout: "fixed" }}
            >
              <Table.Thead>
                <Table.Tr>
                  <Table.Th w={62}>Nº</Table.Th>
                  <Table.Th>Nome do arquivo</Table.Th>
                  <Table.Th w="27%">Tipo sugerido</Table.Th>
                  <Table.Th w={80}>
                    <Text span size="xs" c="dimmed">
                      Abrir fora
                    </Text>
                  </Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {result.data.map((document) => (
                  <Table.Tr key={document.name}>
                    <Table.Td>
                      <Text
                        size="sm"
                        c={document.number ? undefined : "dimmed"}
                        title={
                          document.number ? undefined : "Sem prefixo numérico"
                        }
                      >
                        {document.number ?? "—"}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Group gap="xs" align="flex-start" wrap="nowrap">
                        <FileTypeIcon extension={document.extension} />
                        {document.canPreview ? (
                          <UnstyledButton
                            className="accounts-preview-link accounts-name-wrap"
                            aria-label={`Visualizar ${document.name}`}
                            onClick={() => setPreviewName(document.name)}
                          >
                            {document.name}
                          </UnstyledButton>
                        ) : (
                          <Text
                            size="sm"
                            fw={500}
                            className="accounts-name-wrap"
                          >
                            {document.name}
                          </Text>
                        )}
                      </Group>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm" c="dimmed">
                        {document.suggestedType ?? "Não identificado"}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      {document.canOpen && (
                        <ActionIcon
                          variant="subtle"
                          title="Abrir no visualizador do sistema"
                          aria-label={`Abrir ${document.name} externamente`}
                          onClick={() => void openDocument(document.name)}
                        >
                          <IconExternalLink size={17} />
                        </ActionIcon>
                      )}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Stack>
      {checking && (
        <MonthlyChecklistDialog
          year={year.name}
          month={period.name}
          label={periodLabel(period)}
          onClose={() => setChecking(false)}
          errorText={errorText}
        />
      )}
      {previewName && (
        <DocumentPreview
          key={previewName}
          name={previewName}
          year={year.name}
          period={period.name}
          onClose={() => setPreviewName(undefined)}
          openExternally={openExternally}
          errorText={errorText}
        />
      )}
      {organizing && result && "data" in result && (
        <OrganizeNames
          documents={result.data}
          year={year.name}
          month={period.name}
          label={periodLabel(period)}
          onClose={() => setOrganizing(false)}
          onChanged={() => setNameRefresh((value) => value + 1)}
          openExternally={openExternally}
          errorText={errorText}
        />
      )}
    </Paper>
  );
}

function YearArchive({
  years,
  year,
  refresh,
  onYearChange,
}: {
  years: ServiceYear[];
  year: ServiceYear;
  refresh: number;
  onYearChange: (name: string) => void;
}) {
  const result = useAccountsData<AccountsPeriod[]>(
    "accounts:periods",
    refresh,
    year.name,
  );
  const [periodName, setPeriodName] = useState<string>();
  const periods = result && "data" in result ? result.data : [];
  const active =
    periods.find((item) => item.name === periodName) ??
    periods.find((item) => item.name === currentPeriod) ??
    periods[0];

  const groups = [
    { kind: "month", label: "Meses", icon: IconCalendarMonth },
    { kind: "audit", label: "Auditorias", icon: IconClipboardCheck },
  ] as const;

  return (
    <div className="accounts-grid">
      <Paper withBorder p="md" className="accounts-panel">
        <Stack gap="md" className="accounts-panel-content">
          <NativeSelect
            label="Ano de serviço"
            value={year.name}
            onChange={(event) => onYearChange(event.currentTarget.value)}
            data={years.map((item) => ({
              value: item.name,
              label: String(item.year),
            }))}
          />
          <Text size="xs" c="dimmed">
            Setembro de {year.year - 1} a agosto de {year.year}
          </Text>
          <nav
            className="accounts-scroll accounts-periods"
            tabIndex={0}
            aria-label="Meses e auditorias"
          >
            {groups.map(({ kind, label, icon: Icon }) => {
              const entries = periods.filter((item) => item.kind === kind);
              return (
                entries.length > 0 && (
                  <section key={kind} aria-label={label}>
                    <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={4}>
                      {label}
                    </Text>
                    {entries.map((item) => (
                      <NavLink
                        component="button"
                        type="button"
                        key={item.name}
                        label={periodLabel(item)}
                        active={item.name === active?.name}
                        aria-current={
                          item.name === active?.name ? "true" : undefined
                        }
                        leftSection={<Icon size={17} />}
                        onClick={() => setPeriodName(item.name)}
                      />
                    ))}
                  </section>
                )
              );
            })}
          </nav>
        </Stack>
      </Paper>
      {!result ? (
        <Loading />
      ) : "error" in result ? (
        <Alert color="red">{result.error}</Alert>
      ) : active ? (
        <Documents
          key={active.name}
          year={year}
          period={active}
          refresh={refresh}
        />
      ) : (
        <Alert>
          Nenhuma pasta mensal ou de auditoria encontrada nesse ano.
        </Alert>
      )}
    </div>
  );
}

export function AccountsPage() {
  const [archive, setArchive] = useState<AccountsArchive | null | undefined>(
    undefined,
  );
  const [error, setError] = useState<string>();
  const [choosing, setChoosing] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [preferredYear, setPreferredYear] = useState<string>();
  const [managingModels, setManagingModels] = useState(false);

  useEffect(() => {
    if (!window.ipcRenderer) return;
    let active = true;
    void window.ipcRenderer
      .invoke<AccountsArchive | null>("accounts:archive")
      .then(
        (data) => {
          if (active) setArchive(data);
        },
        (failure: unknown) => {
          if (!active) return;
          setError(errorText(failure));
          setArchive(null);
        },
      );
    return () => {
      active = false;
    };
  }, [refresh]);

  async function chooseDirectory() {
    setChoosing(true);
    setError(undefined);
    try {
      const selection = await window.ipcRenderer.invoke<AccountsArchive | null>(
        "accounts:choose-directory",
      );
      if (selection) {
        setPreferredYear(undefined);
        setArchive(selection);
      }
    } catch (selectionError) {
      setError(errorText(selectionError));
    } finally {
      setChoosing(false);
    }
  }

  const year =
    archive?.years.find((item) => item.name === preferredYear) ??
    archive?.years.find((item) => item.year === currentServiceYear) ??
    archive?.years[0];

  return (
    <Stack gap="lg" h="100%" className="accounts-page">
      <Group justify="space-between" align="flex-start">
        <Stack gap={4}>
          <Title order={1}>Contas</Title>
          <Text c="dimmed">
            Documentos mensais e auditorias por ano de serviço.
          </Text>
        </Stack>
        {window.ipcRenderer && (
          <Group gap="xs">
            {archive && (
              <Button
                variant="default"
                leftSection={<IconClipboardCheck size={18} />}
                disabled={choosing}
                onClick={() => setManagingModels(true)}
              >
                Gerenciar modelos
              </Button>
            )}
            {archive && (
              <ActionIcon
                size="lg"
                variant="default"
                title="Atualizar a listagem"
                aria-label="Atualizar a listagem"
                onClick={() => {
                  setError(undefined);
                  setRefresh((value) => value + 1);
                }}
              >
                <IconRefresh size={18} />
              </ActionIcon>
            )}
            <Button
              variant={archive ? "default" : "filled"}
              leftSection={<IconFolderOpen size={18} />}
              disabled={archive === undefined}
              loading={choosing}
              onClick={() => void chooseDirectory()}
            >
              {archive ? "Trocar pasta" : "Selecionar pasta de contas"}
            </Button>
          </Group>
        )}
      </Group>

      {error && <Alert color="red">{error}</Alert>}
      {!window.ipcRenderer ? (
        <Alert>
          Abra o aplicativo desktop para acessar as pastas do computador.
        </Alert>
      ) : archive === undefined ? (
        <Loading />
      ) : !archive ? (
        <Paper withBorder p="xl">
          <Title order={2} size="h4">
            Conecte a pasta de contas
          </Title>
          <Text size="sm" c="dimmed" mt="xs">
            Escolha a pasta que contém os anos de serviço. Os nomes dos arquivos
            só mudam após a sua confirmação.
          </Text>
        </Paper>
      ) : (
        <>
          <Group gap="xs" wrap="nowrap" title={archive.root}>
            <IconFolderOpen
              size={16}
              aria-hidden="true"
              style={{ flexShrink: 0 }}
            />
            <Text size="sm" c="dimmed" truncate>
              {archive.root}
            </Text>
          </Group>
          {year ? (
            <YearArchive
              key={`${archive.root}/${year.name}`}
              years={archive.years}
              year={year}
              refresh={refresh}
              onYearChange={setPreferredYear}
            />
          ) : (
            <Alert>Nenhuma pasta de ano de serviço encontrada.</Alert>
          )}
        </>
      )}
      {managingModels && (
        <ChecklistModelsDialog
          onClose={() => setManagingModels(false)}
          errorText={errorText}
        />
      )}
    </Stack>
  );
}
