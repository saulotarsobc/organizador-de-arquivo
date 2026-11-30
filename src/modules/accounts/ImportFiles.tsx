import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Modal,
  NativeSelect,
  Paper,
  ScrollArea,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { IconFilePlus, IconX } from "@tabler/icons-react";
import { useState } from "react";
import type {
  ImportResult,
  ImportSelection,
} from "../../../backend/accounts/import-files";
import { documentTypes, importTarget } from "./document-types";
import { FileTypeIcon } from "./FileTypeIcon";

export function ImportFiles({
  selection,
  destination,
  onClose,
  onSaved,
  errorText,
}: {
  selection: ImportSelection;
  destination: string;
  onClose: () => void;
  onSaved: (count: number) => void;
  errorText: (error: unknown) => string;
}) {
  const [files, setFiles] = useState(() =>
    selection.files.map((file) => ({
      ...file,
      type: "",
      issue: undefined as string | undefined,
    })),
  );
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const count = files.length;

  function change(id: number, value: { base: string } | { type: string }) {
    setFiles((previous) =>
      previous.map((file) => ({
        ...file,
        ...(file.id === id ? value : {}),
        issue: undefined,
      })),
    );
  }

  async function save() {
    setBusy(true);
    setFailure(undefined);
    try {
      const result = await window.ipcRenderer.invoke<ImportResult>(
        "accounts:save-import",
        selection.id,
        files.map(({ id, base, type }) => ({ id, base, type })),
      );
      if (result.saved.length) onSaved(result.saved.length);
      if (!result.issues.length) {
        onClose();
        return;
      }
      const saved = new Set(result.saved);
      const issues = new Map(
        result.issues.map(({ id, message }) => [id, message]),
      );
      setFiles((previous) =>
        previous.flatMap((file) =>
          saved.has(file.id) ? [] : [{ ...file, issue: issues.get(file.id) }],
        ),
      );
      setFailure(
        result.saved.length
          ? "Os arquivos sem erro foram salvos. Confira os que ficaram pendentes."
          : "Nenhum arquivo foi salvo. Confira os avisos abaixo.",
      );
    } catch (error) {
      setFailure(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      opened
      onClose={onClose}
      title="Adicionar arquivos"
      size={680}
      centered
      withCloseButton={!busy}
      closeOnClickOutside={!busy}
      closeOnEscape={!busy}
      scrollAreaComponent={ScrollArea.Autosize}
    >
      <Stack gap="md">
        <div>
          <Text size="sm" fw={600}>
            {destination}
          </Text>
          <Text size="sm" c="dimmed" mt={4}>
            Revise os nomes antes de salvar. O formato é mantido e os arquivos
            originais ficam onde estão.
          </Text>
        </div>
        {failure && (
          <Alert color="red" role="alert">
            {failure}
          </Alert>
        )}
        {files.map(({ id, name, base, extension, type, issue }) => (
          <Paper key={id} withBorder p="sm" radius="md">
            <Stack gap="sm">
              <Group gap="xs" wrap="nowrap">
                <FileTypeIcon extension={extension} />
                <Text
                  size="sm"
                  fw={600}
                  flex={1}
                  className="accounts-name-wrap"
                >
                  {name}
                </Text>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  aria-label={`Remover ${name} da seleção`}
                  disabled={busy}
                  onClick={() =>
                    setFiles((previous) =>
                      previous
                        .filter((file) => file.id !== id)
                        .map((file) => ({ ...file, issue: undefined })),
                    )
                  }
                >
                  <IconX size={16} />
                </ActionIcon>
              </Group>
              <Group grow align="flex-start">
                <TextInput
                  label="Nome do arquivo"
                  aria-label={`Nome do arquivo ${name}`}
                  value={base}
                  onChange={(event) =>
                    change(id, { base: event.currentTarget.value })
                  }
                  disabled={busy}
                  required
                />
                <NativeSelect
                  label="Tipo de documento (opcional)"
                  aria-label={`Tipo de documento para ${name}`}
                  data={[{ value: "", label: "Sem tipo" }, ...documentTypes]}
                  value={type}
                  onChange={(event) =>
                    change(id, { type: event.currentTarget.value })
                  }
                  disabled={busy}
                />
              </Group>
              <Text size="xs" c="dimmed" className="accounts-name-wrap">
                Nome final{" "}
                <Text span size="xs" fw={600} c="var(--mantine-color-text)">
                  {base.trim() ? importTarget(base, type, extension) : "—"}
                </Text>
              </Text>
              {issue && (
                <Text size="sm" c="red" role="alert">
                  {issue}
                </Text>
              )}
            </Stack>
          </Paper>
        ))}
        {!count && (
          <Text size="sm" c="dimmed">
            Nenhum arquivo selecionado.
          </Text>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button
            leftSection={<IconFilePlus size={16} />}
            onClick={() => void save()}
            loading={busy}
            disabled={!count || files.some(({ base }) => !base.trim())}
          >
            {count > 1 ? `Salvar ${count} arquivos` : "Salvar arquivo"}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
