import {
  Alert,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  Stack,
  Text,
} from "@mantine/core";
import { IconExternalLink } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import type { PreviewData } from "../../../backend/accounts/preview";

type PreviewProps = {
  name?: string;
  year: string;
  period: string;
  stackId?: string;
  onClose: () => void;
  openExternally: (name: string) => Promise<void>;
  errorText: (error: unknown) => string;
};

export function DocumentPreview({
  name,
  stackId,
  onClose,
  ...props
}: PreviewProps) {
  return (
    <Modal
      opened={Boolean(name)}
      stackId={stackId}
      onClose={onClose}
      title="Visualizar documento"
      closeButtonProps={{ "aria-label": "Fechar visualização" }}
      size="min(1120px, 96vw)"
      centered
    >
      {name && <PreviewContent key={name} name={name} {...props} />}
    </Modal>
  );
}

function PreviewContent({
  name,
  year,
  period,
  openExternally,
  errorText,
}: Omit<PreviewProps, "name" | "stackId" | "onClose"> & { name: string }) {
  const [preview, setPreview] = useState<{ url: string; isPdf: boolean }>();
  const [previewError, setPreviewError] = useState<string>();
  const [externalError, setExternalError] = useState<string>();

  useEffect(() => {
    let active = true;
    let url: string | undefined;
    void window.ipcRenderer
      .invoke<PreviewData>("accounts:preview-document", year, period, name)
      .then(({ contentType, data }) => {
        if (!active) return;
        url = URL.createObjectURL(new Blob([data], { type: contentType }));
        setPreview({ url, isPdf: contentType === "application/pdf" });
      })
      .catch((error: unknown) => {
        if (active) setPreviewError(errorText(error));
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [errorText, name, period, year]);

  async function handleExternal() {
    setExternalError(undefined);
    try {
      await openExternally(name);
    } catch (error) {
      setExternalError(errorText(error));
    }
  }

  return (
    <Stack gap="sm">
      <Group justify="space-between" wrap="nowrap" align="center">
        <Text size="sm" fw={600} truncate title={name}>
          {name}
        </Text>
        <Button
          size="xs"
          variant="light"
          style={{ flexShrink: 0 }}
          leftSection={<IconExternalLink size={16} />}
          onClick={() => void handleExternal()}
        >
          Abrir externamente
        </Button>
      </Group>
      {externalError && <Alert color="red">{externalError}</Alert>}
      <div
        className="accounts-document-preview"
        aria-busy={!preview && !previewError}
      >
        {previewError ? (
          <Center h="100%" p="md">
            <Alert color="orange">{previewError}</Alert>
          </Center>
        ) : !preview ? (
          <Center h="100%">
            <Loader size="sm" aria-label="Carregando prévia" />
          </Center>
        ) : preview.isPdf ? (
          <iframe
            src={preview.url}
            className="accounts-preview-pdf"
            title={`PDF de ${name}`}
          />
        ) : (
          <img
            src={preview.url}
            className="accounts-preview-image"
            alt={name}
            onError={() =>
              setPreviewError(
                "Não foi possível visualizar esta imagem. Você pode tentar abrir externamente.",
              )
            }
          />
        )}
      </div>
    </Stack>
  );
}
