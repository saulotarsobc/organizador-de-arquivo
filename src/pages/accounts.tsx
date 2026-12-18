import {
  ActionIcon,
  Alert,
  Box,
  Button,
  Center,
  Group,
  Loader,
  NativeSelect,
  NavLink,
  Paper,
  Progress,
  Stack,
  Table,
  Text,
  Title,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import {
  IconCalendarMonth,
  IconClipboardCheck,
  IconExternalLink,
  IconFilePlus,
  IconFolderOpen,
  IconPencil,
  IconRefresh,
  IconUpload,
} from "@tabler/icons-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
} from "react";
import type {
  AccountsArchive,
  AccountsDocument,
  AccountsPeriod,
  ServiceYear,
} from "../../backend/accounts/archive";
import type {
  ChecklistProgress,
  MonthlyChecklist,
} from "../../backend/accounts/checklist";
import type { ImportSelection } from "../../backend/accounts/import-files";
import { AppLayout } from "../components/Layout";
import {
  ChecklistModelsDialog,
  MonthlyChecklistDialog,
} from "../modules/accounts/Checklists";
import { DocumentPreview } from "../modules/accounts/DocumentPreview";
import { FileTypeIcon } from "../modules/accounts/FileTypeIcon";
import { ImportFiles } from "../modules/accounts/ImportFiles";
import { MonthlyProgressButton } from "../modules/accounts/MonthlyProgressButton";
import { OrganizeNames } from "../modules/accounts/OrganizeNames";
import {
  MonthlyPaymentsButton,
  MonthlyPaymentsDialog,
} from "../modules/payments/MonthlyPayments";
import { useMonthlyPayments } from "../modules/payments/useMonthlyPayments";
import type { UpdateStatus } from "../types/update";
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

function OpenFolderButton({
  label,
  size,
  onClick,
}: {
  label: string;
  size: number;
  onClick: () => void;
}) {
  return (
    <Tooltip label={label} position="bottom" openDelay={1000}>
      <ActionIcon
        size={size}
        variant="default"
        aria-label={label}
        onClick={onClick}
      >
        <IconFolderOpen size={16} aria-hidden="true" />
      </ActionIcon>
    </Tooltip>
  );
}

type LoadResult<T> = { data: T } | { error: string };

function isFileDrag(event: DragEvent | globalThis.DragEvent) {
  return event.dataTransfer?.types.includes("Files") ?? false;
}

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

function usePeriodDocuments(year: string, period: string, refresh: number) {
  const [result, setResult] = useState<LoadResult<AccountsDocument[]> | null>(
    null,
  );

  useEffect(() => {
    let active = true;
    let loading = false;
    let pending = false;

    async function reload() {
      if (!active) return;
      if (loading) {
        pending = true;
        return;
      }
      loading = true;
      do {
        pending = false;
        try {
          const data = await window.ipcRenderer.invoke<AccountsDocument[]>(
            "accounts:documents",
            year,
            period,
          );
          // Document rows are derived from their filenames. Keep the same
          // result if nothing visible changed, so the table doesn't animate.
          if (active)
            setResult((previous) =>
              previous &&
              "data" in previous &&
              previous.data.length === data.length &&
              previous.data.every(
                (item, index) => item.name === data[index].name,
              )
                ? previous
                : { data },
            );
        } catch (error) {
          if (active) {
            const message = errorText(error);
            setResult((previous) =>
              previous && "error" in previous && previous.error === message
                ? previous
                : { error: message },
            );
          }
        }
      } while (active && pending);
      loading = false;
    }

    const update = () => void reload();
    const unwatch = window.ipcRenderer.watchPeriod(year, period, update);
    // Some virtual or network drives can miss native filesystem events.
    const timer = window.setInterval(update, 10_000);
    update();
    return () => {
      active = false;
      window.clearInterval(timer);
      unwatch();
    };
  }, [year, period, refresh]);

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
  checklistProgress,
  onChecklistSaved,
}: {
  year: ServiceYear;
  period: AccountsPeriod;
  refresh: number;
  checklistProgress?: ChecklistProgress;
  onChecklistSaved: (checklist: MonthlyChecklist | null) => void;
}) {
  const [documentRefresh, setDocumentRefresh] = useState(0);
  const result = usePeriodDocuments(
    year.name,
    period.name,
    refresh + documentRefresh,
  );
  const payments = useMonthlyPayments(
    period.kind === "month" ? period.name : undefined,
    refresh,
  );
  const [organizing, setOrganizing] = useState<AccountsDocument[]>();
  const [choosingFiles, setChoosingFiles] = useState(false);
  const [importSelection, setImportSelection] = useState<ImportSelection>();
  const [imported, setImported] = useState(0);
  const [draggingFiles, setDraggingFiles] = useState(false);
  const [monthlyDialog, setMonthlyDialog] = useState<
    "checklist" | "payments"
  >();
  const [previewName, setPreviewName] = useState<string>();
  const [openError, setOpenError] = useState<string>();
  const resultsRef = useRef<HTMLDivElement>(null);
  const dragDepth = useRef(0);
  const canDropFiles =
    !choosingFiles &&
    !importSelection &&
    !organizing &&
    !monthlyDialog &&
    !previewName;

  useLayoutEffect(() => {
    if (
      !result ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;

    const animation = resultsRef.current?.animate(
      [
        { opacity: 0, transform: "translateY(4px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 200, easing: "ease-out" },
    );
    return () => animation?.cancel();
  }, [result]);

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

  async function openPeriodFolder() {
    setOpenError(undefined);
    try {
      await window.ipcRenderer.invoke<void>(
        "accounts:open-folder",
        year.name,
        period.name,
      );
    } catch (error) {
      setOpenError(errorText(error));
    }
  }

  async function chooseImportFiles(files?: File[]) {
    setOpenError(undefined);
    setImported(0);
    setChoosingFiles(true);
    try {
      const selection = files
        ? await window.ipcRenderer.selectDroppedFiles(
            files,
            year.name,
            period.name,
          )
        : await window.ipcRenderer.invoke<ImportSelection | null>(
            "accounts:choose-import-files",
            year.name,
            period.name,
          );
      if (selection) setImportSelection(selection);
    } catch (error) {
      setOpenError(errorText(error));
    } finally {
      setChoosingFiles(false);
    }
  }

  const documents = result && "data" in result ? result.data : undefined;
  const linkedChecklist =
    checklistProgress?.state === "linked" ? checklistProgress : undefined;
  const checklistComplete =
    linkedChecklist && linkedChecklist.resolved === linkedChecklist.total;
  const checklistStatus = linkedChecklist
    ? `${linkedChecklist.resolved} de ${linkedChecklist.total} itens resolvidos${checklistComplete ? ", pronto para fechar" : ""}`
    : progressLabel(checklistProgress);
  const checklistLabel = checklistStatus
    ? `Checklist do mês, ${checklistStatus}`
    : "Checklist do mês";

  return (
    <Paper
      withBorder
      p="lg"
      className="accounts-panel accounts-drop-panel"
      onDragEnter={(event) => {
        if (!isFileDrag(event) || !canDropFiles) return;
        dragDepth.current++;
        setDraggingFiles(true);
      }}
      onDragOver={(event) => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = canDropFiles ? "copy" : "none";
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (!dragDepth.current) setDraggingFiles(false);
      }}
      onDrop={(event) => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        dragDepth.current = 0;
        setDraggingFiles(false);
        const files = Array.from(event.dataTransfer.files);
        if (canDropFiles && files.length) void chooseImportFiles(files);
      }}
    >
      <Stack gap="md" className="accounts-panel-content">
        <Group justify="space-between">
          <div>
            <Group gap="xs" wrap="nowrap">
              <OpenFolderButton
                label={
                  period.kind === "audit"
                    ? "Abrir pasta da auditoria"
                    : "Abrir pasta do mês"
                }
                size={30}
                onClick={() => void openPeriodFolder()}
              />
              <Title order={2} size="h3">
                {periodLabel(period)}
              </Title>
            </Group>
            <Text size="sm" c="dimmed">
              {year.name}
            </Text>
            <Text size="xs" c="dimmed" mt={4}>
              Você também pode arrastar arquivos para cá.
            </Text>
          </div>
          <Group gap="xs">
            {period.kind === "month" && (
              <>
                <MonthlyProgressButton
                  label={checklistLabel}
                  icon={<IconClipboardCheck size={16} aria-hidden="true" />}
                  progress={linkedChecklist}
                  onClick={() => setMonthlyDialog("checklist")}
                />
                <MonthlyPaymentsButton
                  rows={payments.rows}
                  onClick={() => {
                    payments.reload();
                    setMonthlyDialog("payments");
                  }}
                />
              </>
            )}
            <Tooltip
              label="Adicionar arquivos"
              position="bottom"
              openDelay={1000}
            >
              <ActionIcon
                size={30}
                variant="default"
                aria-label="Adicionar arquivos"
                onClick={() => void chooseImportFiles()}
                loading={choosingFiles}
              >
                <IconFilePlus size={16} aria-hidden="true" />
              </ActionIcon>
            </Tooltip>
            {!!documents?.length && period.kind === "month" && (
              <Tooltip
                label="Organizar nomes"
                position="bottom"
                openDelay={1000}
              >
                <ActionIcon
                  size={30}
                  variant="default"
                  aria-label="Organizar nomes"
                  onClick={() => setOrganizing(documents)}
                >
                  <IconPencil size={16} aria-hidden="true" />
                </ActionIcon>
              </Tooltip>
            )}
          </Group>
        </Group>
        {openError && <Alert color="red">{openError}</Alert>}
        {imported > 0 && (
          <Alert color="green" role="status">
            {imported === 1
              ? "1 arquivo adicionado à pasta."
              : `${imported} arquivos adicionados à pasta.`}
          </Alert>
        )}
        {!result ? (
          <div className="accounts-documents-loading">
            <Loading />
          </div>
        ) : "error" in result ? (
          <Alert ref={resultsRef} color="red">
            {result.error}
          </Alert>
        ) : !result.data.length ? (
          <Center ref={resultsRef} mih={130}>
            <Text c="dimmed">Nenhum documento nesta pasta.</Text>
          </Center>
        ) : (
          <Table.ScrollContainer
            ref={resultsRef}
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
      {draggingFiles && canDropFiles && (
        <Center className="accounts-drop-overlay" aria-hidden="true">
          <Stack align="center" gap="xs">
            <IconUpload size={32} stroke={1.7} />
            <Text fw={700} size="lg">
              Solte aqui para adicionar
            </Text>
            <Text size="sm" c="dimmed">
              Você poderá revisar os nomes antes de salvar.
            </Text>
          </Stack>
        </Center>
      )}
      {importSelection && (
        <ImportFiles
          selection={importSelection}
          destination={`${periodLabel(period)} · ${year.name}`}
          errorText={errorText}
          onClose={() => {
            setImportSelection(undefined);
            void window.ipcRenderer
              .invoke("accounts:cancel-import", importSelection.id)
              .catch(() => {});
          }}
          onSaved={(count) => {
            setImported((previous) => previous + count);
            setDocumentRefresh((previous) => previous + 1);
          }}
        />
      )}
      {monthlyDialog === "checklist" && (
        <MonthlyChecklistDialog
          year={year.name}
          month={period.name}
          label={periodLabel(period)}
          onClose={() => setMonthlyDialog(undefined)}
          errorText={errorText}
          onSaved={onChecklistSaved}
        />
      )}
      {monthlyDialog === "payments" && period.kind === "month" && (
        <MonthlyPaymentsDialog
          month={period.name}
          label={periodLabel(period)}
          currentList={payments.currentList}
          reload={payments.reload}
          onClose={() => setMonthlyDialog(undefined)}
          onSettled={() => setDocumentRefresh((previous) => previous + 1)}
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
      {organizing && (
        <OrganizeNames
          documents={organizing}
          year={year.name}
          month={period.name}
          label={periodLabel(period)}
          onClose={() => setOrganizing(undefined)}
          onChanged={() => {
            setDocumentRefresh((value) => value + 1);
            payments.reload();
          }}
          openExternally={openExternally}
          errorText={errorText}
        />
      )}
    </Paper>
  );
}

const auditQuarters = [
  { label: "Setembro a novembro", color: "grape" },
  { label: "Dezembro a fevereiro", color: "green" },
  { label: "Março a maio", color: "pink" },
  { label: "Junho a agosto", color: "orange" },
] as const;

function monthQuarter(month: string) {
  return Math.floor(((Number(month.slice(5)) + 3) % 12) / 3);
}

function progressLabel(progress: ChecklistProgress | undefined) {
  if (!progress) return undefined;
  if (progress.state === "linked")
    return progress.resolved === progress.total
      ? "Pronto para fechar"
      : `${progress.resolved} de ${progress.total} itens resolvidos`;
  return progress.state === "unlinked"
    ? "Sem checklist"
    : "Checklist indisponível";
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
  const [openError, setOpenError] = useState<string>();
  const progressResult = useAccountsData<Record<string, ChecklistProgress>>(
    "accounts:checklist-progress",
    refresh,
    year.name,
  );
  const [savedProgress, setSavedProgress] = useState<{
    refresh: number;
    entries: Record<string, ChecklistProgress>;
  }>();
  const periods = result && "data" in result ? result.data : [];
  const active =
    periods.find((item) => item.name === periodName) ??
    periods.find((item) => item.name === currentPeriod) ??
    periods[0];

  const months = periods.filter(({ kind }) => kind === "month");
  const audits = periods.filter(({ kind }) => kind === "audit");

  async function openYearFolder() {
    setOpenError(undefined);
    try {
      await window.ipcRenderer.invoke<void>("accounts:open-folder", year.name);
    } catch (error) {
      setOpenError(errorText(error));
    }
  }

  function monthProgress(name: string) {
    return (
      (savedProgress?.refresh === refresh
        ? savedProgress.entries[name]
        : undefined) ??
      (progressResult && "data" in progressResult
        ? progressResult.data[name]
        : undefined)
    );
  }

  function saveProgress(month: string, checklist: MonthlyChecklist | null) {
    setSavedProgress((previous) => ({
      refresh,
      entries: {
        ...(previous?.refresh === refresh ? previous.entries : {}),
        [month]: checklist
          ? {
              state: "linked",
              total: checklist.items.length,
              resolved: checklist.items.filter(
                ({ status }) => status !== "pending",
              ).length,
            }
          : { state: "unlinked" },
      },
    }));
  }

  return (
    <div className="accounts-grid">
      <Paper withBorder py="md" px="sm" className="accounts-panel">
        <Stack gap="md" className="accounts-panel-content">
          <Group gap="xs" align="flex-end" wrap="nowrap">
            <NativeSelect
              flex={1}
              label="Ano de serviço"
              value={year.name}
              onChange={(event) => onYearChange(event.currentTarget.value)}
              data={years.map((item) => ({
                value: item.name,
                label: String(item.year),
              }))}
            />
            <OpenFolderButton
              label="Abrir pasta do ano"
              size={36}
              onClick={() => void openYearFolder()}
            />
          </Group>
          {openError && <Alert color="red">{openError}</Alert>}
          <Text size="xs" c="dimmed">
            Setembro de {year.year - 1} a agosto de {year.year}
          </Text>
          <nav
            className="accounts-scroll accounts-periods"
            tabIndex={0}
            aria-label="Meses e auditorias"
          >
            {months.length > 0 && (
              <section aria-label="Meses">
                <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={4}>
                  Meses
                </Text>
                {auditQuarters.map(({ label, color }, quarter) => {
                  const entries = months.filter(
                    ({ name }) => monthQuarter(name) === quarter,
                  );
                  if (!entries.length) return null;
                  return (
                    <div
                      key={label}
                      role="group"
                      aria-label={label}
                      className="accounts-quarter"
                      data-quarter-color={color}
                    >
                      {entries.map((item) => {
                        const progress = monthProgress(item.name);
                        const description = progressLabel(progress);
                        const monthLabel = periodLabel(item);
                        return (
                          <NavLink
                            component="button"
                            type="button"
                            key={item.name}
                            className="accounts-period-link"
                            label={monthLabel}
                            noWrap
                            title={monthLabel}
                            aria-label={
                              description
                                ? `${monthLabel}, ${description}`
                                : monthLabel
                            }
                            active={item.name === active?.name}
                            aria-current={
                              item.name === active?.name ? "true" : undefined
                            }
                            leftSection={<IconCalendarMonth size={15} />}
                            rightSection={
                              progress?.state === "linked" ? (
                                <div
                                  className="accounts-month-progress"
                                  aria-hidden="true"
                                  title={description}
                                >
                                  <span>
                                    {progress.resolved}/{progress.total}
                                  </span>
                                  <Progress
                                    size={3}
                                    value={
                                      (100 * progress.resolved) / progress.total
                                    }
                                    color={
                                      progress.resolved === progress.total
                                        ? "teal"
                                        : color
                                    }
                                  />
                                </div>
                              ) : (
                                progress && (
                                  <span
                                    className="accounts-month-progress accounts-month-progress-placeholder"
                                    aria-hidden="true"
                                    title={description}
                                  >
                                    {progress.state === "unavailable"
                                      ? "!"
                                      : "–"}
                                  </span>
                                )
                              )
                            }
                            onClick={() => setPeriodName(item.name)}
                          />
                        );
                      })}
                    </div>
                  );
                })}
              </section>
            )}
            {audits.length > 0 && (
              <section aria-label="Auditorias">
                <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={4}>
                  Auditorias
                </Text>
                {audits.map((item) => {
                  const match = /^Auditoria\s+0?([1-4])\s*[-–—]\s*(.+)$/iu.exec(
                    item.name,
                  );
                  const quarter = match
                    ? auditQuarters[Number(match[1]) - 1]
                    : undefined;
                  return (
                    <NavLink
                      component="button"
                      type="button"
                      key={item.name}
                      className="accounts-period-link accounts-audit-link"
                      data-quarter-color={quarter?.color}
                      label={match ? match[2] : item.name}
                      title={quarter?.label ?? item.name}
                      active={item.name === active?.name}
                      aria-current={
                        item.name === active?.name ? "true" : undefined
                      }
                      leftSection={<IconClipboardCheck size={15} />}
                      onClick={() => setPeriodName(item.name)}
                    />
                  );
                })}
              </section>
            )}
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
          checklistProgress={monthProgress(active.name)}
          onChecklistSaved={(checklist) => saveProgress(active.name, checklist)}
        />
      ) : (
        <Alert>
          Nenhuma pasta mensal ou de auditoria encontrada nesse ano.
        </Alert>
      )}
    </div>
  );
}

export function AccountsPage({
  updateStatus,
}: {
  updateStatus: UpdateStatus | null;
}) {
  const [archive, setArchive] = useState<AccountsArchive | null | undefined>(
    undefined,
  );
  const [error, setError] = useState<string>();
  const [choosing, setChoosing] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [preferredYear, setPreferredYear] = useState<string>();
  const [managingModels, setManagingModels] = useState(false);

  useEffect(() => {
    function preventFileNavigation(event: globalThis.DragEvent) {
      if (isFileDrag(event)) event.preventDefault();
    }
    window.addEventListener("dragover", preventFileNavigation);
    window.addEventListener("drop", preventFileNavigation);
    return () => {
      window.removeEventListener("dragover", preventFileNavigation);
      window.removeEventListener("drop", preventFileNavigation);
    };
  }, []);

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

  const folderAction = archive ? "Trocar pasta" : "Selecionar pasta de contas";
  const actions = window.ipcRenderer && (
    <>
      {archive && (
        <>
          <Tooltip
            label="Gerenciar modelos de checklist"
            position="bottom"
            openDelay={1000}
          >
            <ActionIcon
              size={30}
              variant="default"
              aria-label="Gerenciar modelos"
              disabled={choosing}
              onClick={() => setManagingModels(true)}
            >
              <IconClipboardCheck size={16} aria-hidden="true" />
            </ActionIcon>
          </Tooltip>
          <Tooltip
            label="Atualizar a listagem"
            position="bottom"
            openDelay={1000}
          >
            <ActionIcon
              size={30}
              variant="default"
              aria-label="Atualizar a listagem"
              disabled={choosing}
              onClick={() => {
                setError(undefined);
                setRefresh((value) => value + 1);
              }}
            >
              <IconRefresh size={16} aria-hidden="true" />
            </ActionIcon>
          </Tooltip>
        </>
      )}
      <Tooltip label={folderAction} position="bottom" openDelay={1000}>
        {archive ? (
          <ActionIcon
            size={30}
            variant="default"
            aria-label={folderAction}
            loading={choosing}
            onClick={() => void chooseDirectory()}
          >
            <IconFolderOpen size={16} aria-hidden="true" />
          </ActionIcon>
        ) : (
          <Button
            size="xs"
            px="xs"
            aria-label={folderAction}
            disabled={archive === undefined}
            loading={choosing}
            onClick={() => void chooseDirectory()}
          >
            <IconFolderOpen size={16} aria-hidden="true" />
            <Box component="span" visibleFrom="sm" ml={7}>
              {folderAction}
            </Box>
          </Button>
        )}
      </Tooltip>
    </>
  );

  return (
    <AppLayout
      updateStatus={updateStatus}
      moduleHeader={{ title: "Contas", subtitle: archive?.root, actions }}
    >
      <Stack gap="md" h="100%" className="accounts-page">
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
              Escolha a pasta que contém os anos de serviço. Os nomes dos
              arquivos só mudam após a sua confirmação.
            </Text>
          </Paper>
        ) : year ? (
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
        {managingModels && (
          <ChecklistModelsDialog
            onClose={() => setManagingModels(false)}
            errorText={errorText}
          />
        )}
      </Stack>
    </AppLayout>
  );
}
