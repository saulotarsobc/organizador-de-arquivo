import { IconFile, IconPhoto } from "@tabler/icons-react";

const imageExtensions = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".bmp",
  ".gif",
  ".avif",
  ".tif",
  ".tiff",
  ".heic",
  ".heif",
  ".svg",
]);

export function FileTypeIcon({ extension }: { extension: string }) {
  const type = extension.toLowerCase();
  if (type === ".pdf")
    return (
      <span
        className="accounts-file-icon accounts-file-pdf"
        title="PDF"
        aria-hidden="true"
      >
        PDF
      </span>
    );
  if (imageExtensions.has(type))
    return (
      <span
        className="accounts-file-icon accounts-file-image"
        title="Imagem"
        aria-hidden="true"
      >
        <IconPhoto size={12} stroke={2.25} />
      </span>
    );
  return (
    <span
      className="accounts-file-icon accounts-file-generic"
      title={type ? type.slice(1).toUpperCase() : "Arquivo"}
      aria-hidden="true"
    >
      <IconFile size={12} stroke={2.25} />
    </span>
  );
}
