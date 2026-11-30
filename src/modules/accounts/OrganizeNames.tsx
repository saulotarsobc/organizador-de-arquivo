import {
  DragDropContext,
  Draggable,
  Droppable,
  type DropResult,
} from "@hello-pangea/dnd";
import {
  ActionIcon,
  Alert,
  Button,
  Checkbox,
  Group,
  Modal,
  NativeSelect,
  Popover,
  Stack,
  Table,
  Text,
  TextInput,
  UnstyledButton,
} from "@mantine/core";
import { DatePicker } from "@mantine/dates";
import { IconCalendar, IconEye, IconGripVertical } from "@tabler/icons-react";
import dayjs from "dayjs";
import "dayjs/locale/pt-br";
import { useState } from "react";
import type { AccountsDocument } from "../../../backend/accounts/archive";
import type {
  NameDraft,
  NamePreview,
  RenameResult,
} from "../../../backend/accounts/rename";
import { documentTypes } from "./document-types";
import { DocumentPreview } from "./DocumentPreview";
import { FileTypeIcon } from "./FileTypeIcon";

type Review = NamePreview & { id: string | null };

function draftFor(document: AccountsDocument): NameDraft {
  const extension = document.extension;
  const base = extension
    ? document.name.slice(0, -extension.length)
    : document.name;
  const description = document.number ? base.replace(/^\d+\s+-\s+/, "") : base;
  const type =
    documentTypes.find(
      (option) =>
        description === option || description.startsWith(`${option} - `),
    ) ??
    document.suggestedType ??
    "";
  const detail =
    description === type
      ? ""
      : description.startsWith(`${type} - `)
        ? description.slice(type.length + 3)
        : description;
  return { source: document.name, type, detail };
}

function IssueList({ issues }: { issues: string[] }) {
  if (!issues.length) return null;
  return (
    <Alert color="orange" title="Confira antes de continuar">
      <ul className="accounts-rename-issues">
        {issues.map((issue, index) => (
          <li key={index}>{issue}</li>
        ))}
      </ul>
    </Alert>
  );
}

function NameDetailInput({
  name,
  value,
  disabled,
  calendarOpened,
  onCalendarChange,
  onChange,
}: {
  name: string;
  value: string;
  disabled: boolean;
  calendarOpened: boolean;
  onCalendarChange: (opened: boolean) => void;
  onChange: (value: string) => void;
}) {
  const date = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value);
  const isoDate = date ? `${date[3]}-${date[2]}-${date[1]}` : null;
  const selectedDate =
    isoDate && dayjs(isoDate).format("YYYY-MM-DD") === isoDate ? isoDate : null;

  return (
    <Group gap={4} wrap="nowrap">
      <TextInput
        size="xs"
        flex={1}
        miw={0}
        classNames={{ input: "accounts-name-detail-input" }}
        placeholder="Opcional"
        value={value}
        readOnly={disabled}
        aria-label={`Complemento de ${name}`}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
      <Popover
        opened={calendarOpened && !disabled}
        onDismiss={() => onCalendarChange(false)}
        position="bottom-end"
        shadow="md"
        trapFocus
        returnFocus
        portalProps={{ target: ".accounts-organize-content" }}
        floatingStrategy="fixed"
      >
        <Popover.Target>
          <ActionIcon
            size="input-xs"
            variant="default"
            disabled={disabled}
            aria-label={`Escolher data para o complemento de ${name}`}
            title="Escolher data"
            onClick={() => onCalendarChange(!calendarOpened)}
          >
            <IconCalendar size={16} aria-hidden="true" />
          </ActionIcon>
        </Popover.Target>
        <Popover.Dropdown>
          <DatePicker
            locale="pt-br"
            firstDayOfWeek={0}
            size="sm"
            highlightToday
            value={selectedDate}
            defaultDate={selectedDate ?? undefined}
            getDayAriaLabel={(day) =>
              dayjs(day).locale("pt-br").format("D [de] MMMM [de] YYYY")
            }
            ariaLabels={{
              monthLevelControl: "Escolher mês",
              yearLevelControl: "Escolher ano",
              nextMonth: "Próximo mês",
              previousMonth: "Mês anterior",
              nextYear: "Próximo ano",
              previousYear: "Ano anterior",
              nextDecade: "Próxima década",
              previousDecade: "Década anterior",
            }}
            onChange={(day) => {
              if (day) onChange(dayjs(day).format("DD-MM-YYYY"));
              onCalendarChange(false);
            }}
          />
        </Popover.Dropdown>
      </Popover>
    </Group>
  );
}

export function OrganizeNames({
  documents,
  year,
  month,
  label,
  onClose,
  onChanged,
  openExternally,
  errorText,
}: {
  documents: AccountsDocument[];
  year: string;
  month: string;
  label: string;
  onClose: () => void;
  onChanged: () => void;
  openExternally: (name: string) => Promise<void>;
  errorText: (error: unknown) => string;
}) {
  const [orderedDocuments, setOrderedDocuments] = useState(() => documents);
  const [nameEdits, setNameEdits] = useState<Map<string, NameDraft>>(
    () => new Map(),
  );
  const [review, setReview] = useState<Review>();
  const [previewName, setPreviewName] = useState<string>();
  const [calendarName, setCalendarName] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const [outcome, setOutcome] = useState<RenameResult>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();

  function toggle(document: AccountsDocument, checked: boolean) {
    setFailure(undefined);
    setNameEdits((previous) => {
      const next = new Map(previous);
      if (checked) next.set(document.name, draftFor(document));
      else next.delete(document.name);
      return next;
    });
  }

  function update(source: string, field: "type" | "detail", value: string) {
    setFailure(undefined);
    setNameEdits((previous) => {
      const draft = previous.get(source);
      return draft
        ? new Map(previous).set(source, { ...draft, [field]: value })
        : previous;
    });
  }

  function reorder({ source, destination }: DropResult) {
    setDragging(false);
    if (!destination || source.index === destination.index) return;
    setFailure(undefined);
    setOrderedDocuments((previous) => {
      const next = [...previous];
      const [moved] = next.splice(source.index, 1);
      next.splice(destination.index, 0, moved);
      return next;
    });
  }

  async function reviewNames() {
    setBusy(true);
    setFailure(undefined);
    try {
      setReview(
        await window.ipcRenderer.invoke<Review>(
          "accounts:review-names",
          year,
          month,
          orderedDocuments.map(
            (document) =>
              nameEdits.get(document.name) ?? {
                source: document.name,
                type: null,
                detail: "",
              },
          ),
        ),
      );
    } catch (error) {
      setFailure(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function confirmNames() {
    if (!review?.id) return;
    setBusy(true);
    setFailure(undefined);
    try {
      const result = await window.ipcRenderer.invoke<RenameResult>(
        "accounts:apply-names",
        review.id,
      );
      setOutcome(result);
      if (result.changed.length) onChanged();
    } catch (error) {
      setReview(undefined);
      setFailure(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  const changes = outcome?.changed ?? review?.changes ?? [];
  const issues = outcome?.issues ?? review?.issues ?? [];

  return (
    <Modal.Stack>
      <Modal
        opened
        fullScreen
        stackId="organize-names"
        onClose={() => {
          if (calendarName) setCalendarName(undefined);
          else if (!busy && !dragging && !previewName) onClose();
        }}
        withCloseButton={!busy}
        closeOnClickOutside={false}
        transitionProps={{ transition: "fade" }}
        padding="lg"
        classNames={{
          content: "accounts-organize-content",
          body: "accounts-organize-body",
          header: "accounts-organize-header",
          title: "accounts-organize-title",
        }}
        title="Organizar nomes"
      >
        <Stack gap="sm" className="accounts-organize-layout">
          <Text size="sm" c="dimmed">
            {label} · {year}
          </Text>
          {failure && <Alert color="red">{failure}</Alert>}
          {review ? (
            <>
              {outcome ? (
                <Alert
                  color={issues.length ? "orange" : "teal"}
                  title={
                    issues.length ? "Lote interrompido" : "Nomes atualizados"
                  }
                >
                  {changes.length
                    ? `${changes.length} ${changes.length === 1 ? "arquivo renomeado" : "arquivos renomeados"}.`
                    : "Nenhum arquivo foi renomeado."}
                </Alert>
              ) : (
                <Text size="sm">
                  Confira os nomes abaixo. Os arquivos só serão alterados após
                  confirmar.
                </Text>
              )}
              <IssueList issues={issues} />
              {changes.length > 0 ? (
                <Table.ScrollContainer
                  type="native"
                  minWidth={500}
                  className="accounts-scroll accounts-organize-list"
                  tabIndex={0}
                  role="region"
                  aria-label="Comparação de nomes"
                >
                  <Table stickyHeader style={{ tableLayout: "fixed" }}>
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>Nome atual</Table.Th>
                        <Table.Th>Novo nome</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {changes.map(({ source, target }) => (
                        <Table.Tr key={source}>
                          <Table.Td className="accounts-name-wrap">
                            {source}
                          </Table.Td>
                          <Table.Td className="accounts-name-wrap">
                            {target}
                          </Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </Table.ScrollContainer>
              ) : (
                !issues.length && (
                  <Text size="sm" c="dimmed">
                    Os arquivos já estão com os nomes e a ordem propostos.
                  </Text>
                )
              )}
              <Group justify="flex-end" className="accounts-organize-actions">
                {outcome ? (
                  <Button onClick={onClose}>Fechar</Button>
                ) : (
                  <>
                    <Button
                      variant="default"
                      disabled={busy}
                      onClick={() => setReview(undefined)}
                    >
                      Voltar à edição
                    </Button>
                    {review.id && (
                      <Button
                        loading={busy}
                        onClick={() => void confirmNames()}
                      >
                        Confirmar renomeação
                      </Button>
                    )}
                  </>
                )}
              </Group>
            </>
          ) : (
            <>
              <Text size="sm">
                Clique no nome para ver o documento. Arraste para mudar a
                numeração e marque <strong>Editar</strong> para alterar o tipo
                ou o complemento.
              </Text>
              <DragDropContext
                onBeforeDragStart={() => setDragging(true)}
                onDragEnd={reorder}
                dragHandleUsageInstructions="Pressione espaço para pegar o arquivo, use as setas para mover e pressione espaço para soltar. Pressione Escape para cancelar."
              >
                <Table.ScrollContainer
                  type="native"
                  minWidth={680}
                  className="accounts-scroll accounts-organize-list"
                  tabIndex={0}
                  role="region"
                  aria-label="Edição dos nomes"
                >
                  <Table stickyHeader style={{ tableLayout: "fixed" }}>
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th w={40} aria-label="Reordenar" />
                        <Table.Th w={54}>Nº</Table.Th>
                        <Table.Th>Arquivo atual</Table.Th>
                        <Table.Th w={48}>
                          <Text span size="xs" c="dimmed">
                            Editar
                          </Text>
                        </Table.Th>
                        <Table.Th w="23%">Tipo</Table.Th>
                        <Table.Th w="24%">Complemento</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Droppable
                      droppableId="accounts-name-order"
                      direction="vertical"
                    >
                      {(list) => (
                        <Table.Tbody
                          ref={list.innerRef}
                          {...list.droppableProps}
                        >
                          {orderedDocuments.map((document, index) => {
                            const draft = nameEdits.get(document.name);
                            return (
                              <Draggable
                                key={document.name}
                                draggableId={document.name}
                                index={index}
                                isDragDisabled={
                                  busy || orderedDocuments.length < 2
                                }
                              >
                                {(row, snapshot) => (
                                  <Table.Tr
                                    ref={row.innerRef}
                                    {...row.draggableProps}
                                    className={
                                      snapshot.isDragging
                                        ? "accounts-name-dragging"
                                        : undefined
                                    }
                                  >
                                    <Table.Td w={40}>
                                      <span
                                        {...row.dragHandleProps}
                                        className="accounts-name-grip"
                                        aria-label={`Reordenar ${document.name}`}
                                        title="Arraste para reordenar"
                                      >
                                        <IconGripVertical
                                          size={18}
                                          aria-hidden="true"
                                        />
                                      </span>
                                    </Table.Td>
                                    <Table.Td w={54}>
                                      <Text
                                        size="sm"
                                        fw={600}
                                        c="teal"
                                        className="accounts-position-number"
                                      >
                                        {String(index + 1).padStart(3, "0")}
                                      </Text>
                                    </Table.Td>
                                    <Table.Td className="accounts-name-wrap">
                                      <Group
                                        gap="xs"
                                        align="flex-start"
                                        wrap="nowrap"
                                      >
                                        <FileTypeIcon
                                          extension={document.extension}
                                        />
                                        {document.canPreview ? (
                                          <UnstyledButton
                                            disabled={busy || dragging}
                                            className="accounts-preview-link accounts-organize-file"
                                            title={document.name}
                                            aria-label={`Visualizar ${document.name}`}
                                            onClick={() =>
                                              setPreviewName(document.name)
                                            }
                                          >
                                            <Text size="sm" lineClamp={2}>
                                              {document.name}
                                            </Text>
                                            <IconEye
                                              size={16}
                                              className="accounts-organize-eye"
                                              aria-hidden="true"
                                            />
                                          </UnstyledButton>
                                        ) : (
                                          <Text
                                            size="sm"
                                            lineClamp={2}
                                            title={document.name}
                                          >
                                            {document.name}
                                          </Text>
                                        )}
                                      </Group>
                                    </Table.Td>
                                    <Table.Td w={48}>
                                      <Checkbox
                                        size="sm"
                                        checked={Boolean(draft)}
                                        disabled={busy}
                                        aria-label={`Editar texto de ${document.name}`}
                                        onChange={(event) =>
                                          toggle(
                                            document,
                                            event.currentTarget.checked,
                                          )
                                        }
                                      />
                                    </Table.Td>
                                    <Table.Td w="23%">
                                      <NativeSelect
                                        size="xs"
                                        data={[
                                          { value: "", label: "Escolher tipo" },
                                          ...documentTypes,
                                        ]}
                                        value={
                                          draft?.type ??
                                          document.suggestedType ??
                                          ""
                                        }
                                        disabled={busy || !draft}
                                        aria-label={`Tipo de ${document.name}`}
                                        onChange={(event) =>
                                          update(
                                            document.name,
                                            "type",
                                            event.currentTarget.value,
                                          )
                                        }
                                      />
                                    </Table.Td>
                                    <Table.Td w="24%">
                                      <NameDetailInput
                                        name={document.name}
                                        value={
                                          draft?.detail ??
                                          draftFor(document).detail
                                        }
                                        disabled={busy || !draft}
                                        calendarOpened={
                                          calendarName === document.name
                                        }
                                        onCalendarChange={(opened) =>
                                          setCalendarName((current) =>
                                            opened
                                              ? document.name
                                              : current === document.name
                                                ? undefined
                                                : current,
                                          )
                                        }
                                        onChange={(value) =>
                                          update(document.name, "detail", value)
                                        }
                                      />
                                    </Table.Td>
                                  </Table.Tr>
                                )}
                              </Draggable>
                            );
                          })}
                          {list.placeholder}
                        </Table.Tbody>
                      )}
                    </Droppable>
                  </Table>
                </Table.ScrollContainer>
              </DragDropContext>
              <Group justify="flex-end" className="accounts-organize-actions">
                <Button variant="default" disabled={busy} onClick={onClose}>
                  Cancelar
                </Button>
                <Button loading={busy} onClick={() => void reviewNames()}>
                  Revisar nomes
                </Button>
              </Group>
            </>
          )}
        </Stack>
      </Modal>
      <DocumentPreview
        stackId="organize-document-preview"
        name={previewName}
        year={year}
        period={month}
        onClose={() => setPreviewName(undefined)}
        openExternally={openExternally}
        errorText={errorText}
      />
    </Modal.Stack>
  );
}
