import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Modal,
  NativeSelect,
  Paper,
  Progress,
  ScrollArea,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import {
  IconArrowDown,
  IconArrowUp,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import { useEffect, useState } from "react";
import type {
  ChecklistModel,
  ChecklistModels,
  MonthlyChecklist,
} from "../../../backend/accounts/checklist";
import { ChecklistStatusControl } from "./ChecklistStatusControl";
import classes from "./Checklists.module.css";

interface DialogProps {
  onClose: () => void;
  errorText: (error: unknown) => string;
}

export function ChecklistModelsDialog({ onClose, errorText }: DialogProps) {
  const [catalog, setCatalog] = useState<ChecklistModels>();
  const [selected, setSelected] = useState(0);
  const [draft, setDraft] = useState<ChecklistModel>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    void window.ipcRenderer
      .invoke<ChecklistModels>("accounts:checklist-models")
      .then(
        (data) => {
          if (!active) return;
          setCatalog(data);
          setSelected(0);
          setLoading(false);
        },
        (failure: unknown) => {
          if (!active) return;
          setError(errorText(failure));
          setLoading(false);
        },
      );
    return () => {
      active = false;
    };
  }, [errorText, reload]);

  function reloadCatalog() {
    setCatalog(undefined);
    setError(undefined);
    setLoading(true);
    setReload((value) => value + 1);
  }

  function moveItem(index: number, offset: -1 | 1) {
    if (!draft) return;
    const items = [...draft.items];
    [items[index], items[index + offset]] = [
      items[index + offset],
      items[index],
    ];
    setDraft({ ...draft, items });
  }

  async function save() {
    if (!catalog || !draft) return;
    setSaving(true);
    setError(undefined);
    const models = [...catalog.models];
    models[selected] = draft;
    try {
      const result = await window.ipcRenderer.invoke<ChecklistModels>(
        "accounts:save-checklist-models",
        models,
        catalog.revision,
      );
      setCatalog(result);
      setDraft(undefined);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setSaving(false);
    }
  }

  const model = catalog?.models[selected];
  return (
    <Modal
      opened
      onClose={onClose}
      title="Gerenciar modelos de checklist"
      size="xl"
      scrollAreaComponent={ScrollArea.Autosize}
      withCloseButton={!draft}
      closeOnClickOutside={!draft}
      closeOnEscape={!draft}
    >
      <Stack>
        <Text size="sm" c="dimmed">
          Mudanças nos modelos valem para os próximos vínculos. Os checklists já
          vinculados ficam como estão.
        </Text>
        {error && (
          <Alert color="red" role="alert">
            {error}
          </Alert>
        )}
        {loading ? (
          <Loader size="sm" aria-label="Carregando modelos" />
        ) : !catalog ? (
          <Button variant="light" onClick={reloadCatalog}>
            Recarregar modelos
          </Button>
        ) : draft ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <Stack>
              <TextInput
                label="Nome do modelo"
                required
                maxLength={100}
                disabled={saving}
                value={draft.name}
                onChange={(event) =>
                  setDraft({ ...draft, name: event.currentTarget.value })
                }
              />
              <Stack gap="xs">
                {draft.items.map((item, index) => (
                  <Group key={index} align="flex-end" gap={4} wrap="nowrap">
                    <TextInput
                      label={`Item ${index + 1}`}
                      value={item}
                      required
                      maxLength={240}
                      disabled={saving}
                      style={{ flex: 1, minWidth: 0 }}
                      onChange={(event) => {
                        const items = [...draft.items];
                        items[index] = event.currentTarget.value;
                        setDraft({ ...draft, items });
                      }}
                    />
                    <ActionIcon
                      size={36}
                      variant="subtle"
                      aria-label={`Subir item ${index + 1}`}
                      disabled={saving || index === 0}
                      onClick={() => moveItem(index, -1)}
                    >
                      <IconArrowUp size={17} />
                    </ActionIcon>
                    <ActionIcon
                      size={36}
                      variant="subtle"
                      aria-label={`Descer item ${index + 1}`}
                      disabled={saving || index === draft.items.length - 1}
                      onClick={() => moveItem(index, 1)}
                    >
                      <IconArrowDown size={17} />
                    </ActionIcon>
                    <ActionIcon
                      size={36}
                      variant="subtle"
                      color="red"
                      aria-label={`Remover item ${index + 1}`}
                      disabled={saving || draft.items.length === 1}
                      onClick={() =>
                        setDraft({
                          ...draft,
                          items: draft.items.filter((_, i) => i !== index),
                        })
                      }
                    >
                      <IconTrash size={17} />
                    </ActionIcon>
                  </Group>
                ))}
              </Stack>
              <Button
                variant="light"
                leftSection={<IconPlus size={16} />}
                style={{ alignSelf: "start" }}
                disabled={saving || draft.items.length >= 100}
                onClick={() =>
                  setDraft({ ...draft, items: [...draft.items, ""] })
                }
              >
                Adicionar item
              </Button>
              <Group justify="flex-end">
                <Button
                  variant="default"
                  disabled={saving}
                  onClick={() => {
                    if (!model) setSelected(0);
                    setDraft(undefined);
                    setError(undefined);
                  }}
                >
                  Cancelar edição
                </Button>
                <Button type="submit" loading={saving}>
                  Salvar modelo
                </Button>
              </Group>
            </Stack>
          </form>
        ) : (
          <>
            <NativeSelect
              label="Modelo"
              value={String(selected)}
              onChange={(event) =>
                setSelected(Number(event.currentTarget.value))
              }
              data={catalog.models.map((entry, index) => ({
                value: String(index),
                label: entry.name,
              }))}
            />
            {model && (
              <Paper withBorder p="sm">
                <Text size="sm" component="ol" my={0} pl="md">
                  {model.items.map((item, index) => (
                    <li key={index}>{item}</li>
                  ))}
                </Text>
              </Paper>
            )}
            <Group justify="space-between">
              <Button variant="subtle" onClick={reloadCatalog}>
                Recarregar
              </Button>
              <Group gap="xs">
                <Button
                  variant="default"
                  disabled={!model}
                  onClick={() => setDraft(model)}
                >
                  Editar modelo
                </Button>
                <Button
                  disabled={catalog.models.length >= 50}
                  onClick={() => {
                    setSelected(catalog.models.length);
                    setDraft({ name: "", items: [""] });
                  }}
                >
                  Novo modelo
                </Button>
              </Group>
            </Group>
          </>
        )}
      </Stack>
    </Modal>
  );
}

type MonthData =
  | { checklist: MonthlyChecklist }
  | { catalog: ChecklistModels; selected: string };

type ChecklistAction =
  | { kind: "unlink" }
  | { kind: "replace"; catalog: ChecklistModels; selected: string };

export function MonthlyChecklistDialog({
  year,
  month,
  label,
  onClose,
  errorText,
  onSaved,
}: DialogProps & {
  year: string;
  month: string;
  label: string;
  onSaved: (checklist: MonthlyChecklist | null) => void;
}) {
  const [data, setData] = useState<MonthData>();
  const [action, setAction] = useState<ChecklistAction>();
  const [loadingModels, setLoadingModels] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const checklist =
          await window.ipcRenderer.invoke<MonthlyChecklist | null>(
            "accounts:checklist",
            year,
            month,
          );
        if (!active) return;
        if (checklist) {
          setData({ checklist });
        } else {
          const catalog = await window.ipcRenderer.invoke<ChecklistModels>(
            "accounts:checklist-models",
          );
          if (active)
            setData({ catalog, selected: catalog.models[0]?.name ?? "" });
        }
      } catch (failure) {
        if (active) setError(errorText(failure));
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [errorText, month, reload, year]);

  function reloadChecklist() {
    setData(undefined);
    setAction(undefined);
    setError(undefined);
    setLoading(true);
    setReload((value) => value + 1);
  }

  async function chooseReplacement(currentModel: string) {
    setLoadingModels(true);
    setError(undefined);
    try {
      const catalog = await window.ipcRenderer.invoke<ChecklistModels>(
        "accounts:checklist-models",
      );
      setAction({
        kind: "replace",
        catalog: {
          ...catalog,
          models: catalog.models.filter(({ name }) => name !== currentModel),
        },
        selected: "",
      });
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setLoadingModels(false);
    }
  }

  async function save(channel: string, ...args: unknown[]) {
    setSaving(true);
    setError(undefined);
    try {
      const checklist =
        await window.ipcRenderer.invoke<MonthlyChecklist | null>(
          channel,
          year,
          month,
          ...args,
        );
      if (checklist) {
        setData({ checklist });
        setAction(undefined);
      } else {
        reloadChecklist();
      }
      onSaved(checklist);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setSaving(false);
    }
  }

  const checklist = data && "checklist" in data ? data.checklist : undefined;
  const total = checklist?.items.length ?? 0;
  const pending =
    checklist?.items.filter(({ status }) => status === "pending").length ?? 0;
  return (
    <Modal
      opened
      onClose={onClose}
      title={`Checklist do mês — ${label}`}
      size="xl"
      scrollAreaComponent={ScrollArea.Autosize}
      closeOnClickOutside={!saving}
      closeOnEscape={!saving}
      withCloseButton={!saving}
    >
      <Stack>
        {error && (
          <Alert color="red" role="alert">
            <Stack gap="xs" align="flex-start">
              {error}
              <Button
                variant="default"
                size="xs"
                disabled={saving || loadingModels}
                onClick={reloadChecklist}
              >
                Recarregar
              </Button>
            </Stack>
          </Alert>
        )}
        {loading && <Loader size="sm" aria-label="Carregando checklist" />}
        {data && "catalog" in data && (
          <>
            <Text size="sm" c="dimmed">
              Escolha o modelo que será copiado para a pasta deste mês.
            </Text>
            <NativeSelect
              label="Modelo de checklist"
              value={data.selected}
              disabled={saving}
              data={data.catalog.models.map(({ name }) => name)}
              onChange={(event) =>
                setData({ ...data, selected: event.currentTarget.value })
              }
            />
            <Group justify="flex-end">
              <Button
                loading={saving}
                disabled={!data.selected}
                onClick={() =>
                  void save(
                    "accounts:link-checklist",
                    data.selected,
                    data.catalog.revision,
                  )
                }
              >
                Vincular checklist
              </Button>
            </Group>
          </>
        )}
        {checklist && action && (
          <Stack gap="sm">
            {action.kind === "unlink" ? (
              <Alert color="orange" title="Desvincular checklist deste mês?">
                O checklist e as marcações deste mês serão removidos. O modelo e
                os demais arquivos serão mantidos.
              </Alert>
            ) : action.catalog.models.length ? (
              <>
                <Alert color="orange" title="Trocar o checklist deste mês">
                  As marcações atuais serão apagadas. Os itens do novo modelo
                  começarão como pendentes.
                </Alert>
                <NativeSelect
                  label="Novo modelo de checklist"
                  value={action.selected}
                  disabled={saving}
                  data={[
                    {
                      value: "",
                      label: "Selecione outro modelo",
                      disabled: true,
                    },
                    ...action.catalog.models.map(({ name }) => name),
                  ]}
                  onChange={(event) =>
                    setAction({
                      ...action,
                      selected: event.currentTarget.value,
                    })
                  }
                />
              </>
            ) : (
              <Text size="sm">
                Não há outro modelo disponível. Crie um em Gerenciar modelos de
                checklist e volte a este mês para fazer a troca.
              </Text>
            )}
            <Group justify="flex-end">
              <Button
                variant="default"
                disabled={saving}
                onClick={() => {
                  setAction(undefined);
                  setError(undefined);
                }}
              >
                {action.kind === "replace" && !action.catalog.models.length
                  ? "Voltar"
                  : "Cancelar"}
              </Button>
              {action.kind === "unlink" ? (
                <Button
                  color="red"
                  loading={saving}
                  onClick={() =>
                    void save("accounts:unlink-checklist", checklist.revision)
                  }
                >
                  Confirmar desvínculo
                </Button>
              ) : (
                action.catalog.models.length > 0 && (
                  <Button
                    loading={saving}
                    disabled={!action.selected}
                    onClick={() =>
                      void save(
                        "accounts:link-checklist",
                        action.selected,
                        action.catalog.revision,
                        checklist.revision,
                      )
                    }
                  >
                    Confirmar troca
                  </Button>
                )
              )}
            </Group>
          </Stack>
        )}
        {checklist && !action && (
          <>
            <Group justify="space-between">
              <Text size="sm" fw={600}>
                {checklist.model}
              </Text>
              <Badge color={pending ? "gray" : "teal"}>
                {pending
                  ? `${pending} de ${total} pendentes`
                  : "Pronto para fechar"}
              </Badge>
            </Group>
            <Progress
              value={(100 * (total - pending)) / total}
              aria-label="Progresso da conferência"
            />
            <Group gap="xs">
              <Button
                size="xs"
                variant="light"
                disabled={saving}
                loading={loadingModels}
                onClick={() => void chooseReplacement(checklist.model)}
              >
                Trocar modelo
              </Button>
              <Button
                size="xs"
                color="red"
                variant="subtle"
                disabled={saving || loadingModels}
                onClick={() => {
                  setError(undefined);
                  setAction({ kind: "unlink" });
                }}
              >
                Desvincular checklist
              </Button>
            </Group>
            <ul className={classes.monthlyItems}>
              {checklist.items.map(({ label: item, status }, index) => (
                <li key={index} className={classes.monthlyItem}>
                  <Text size="sm" className={classes.itemLabel}>
                    {item}
                  </Text>
                  <ChecklistStatusControl
                    label={`Situação do item ${index + 1}: ${item}`}
                    value={status}
                    saving={saving || loadingModels}
                    onChange={(nextStatus) =>
                      void save(
                        "accounts:update-checklist",
                        checklist.revision,
                        index,
                        nextStatus,
                      )
                    }
                  />
                </li>
              ))}
            </ul>
            <Text size="xs" c="dimmed" role="status">
              {saving
                ? "Salvando…"
                : "As mudanças são salvas no .config.json da unidade."}
            </Text>
          </>
        )}
      </Stack>
    </Modal>
  );
}
