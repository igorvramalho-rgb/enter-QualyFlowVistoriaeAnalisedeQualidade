import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Loader2, Paperclip, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import {
  attachmentUrl,
  fetchAttachments,
  uploadSstAttachment,
  type AttachmentEntityType,
  type SstAttachment,
} from "@/lib/sst-attachments";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

function fileSize(value: number | null): string {
  if (!value) return "—";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export function SstAttachmentPanel({
  companyId,
  entityType,
  entityId,
  canWrite,
  compact = false,
}: {
  companyId: string;
  entityType: AttachmentEntityType;
  entityId: string;
  canWrite: boolean;
  compact?: boolean;
}) {
  const [attachments, setAttachments] = useState<SstAttachment[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await fetchAttachments(companyId, entityType, entityId);
      setAttachments(rows);
      const entries = await Promise.all(
        rows.map(async (row) => [row.storage_path, await attachmentUrl(row.storage_path)] as const),
      );
      setUrls(
        Object.fromEntries(entries.filter((entry): entry is [string, string] => Boolean(entry[1]))),
      );
    } catch (error) {
      toast.error("Não foi possível carregar os anexos", { description: errorMessage(error) });
    } finally {
      setLoading(false);
    }
  }, [companyId, entityType, entityId]);

  useEffect(() => {
    void load();
  }, [load]);

  const upload = async (file: File) => {
    if (file.size > 25 * 1024 * 1024) {
      toast.warning("O anexo deve ter no máximo 25 MB.");
      return;
    }
    setUploading(true);
    try {
      await uploadSstAttachment({ companyId, entityType, entityId, file });
      toast.success("Anexo enviado");
      await load();
    } catch (error) {
      toast.error("Falha ao enviar o anexo", { description: errorMessage(error) });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className={compact ? "space-y-2" : "space-y-3"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-medium text-foreground">
          <Paperclip className="h-3.5 w-3.5 text-primary" />
          Anexos privados ({attachments.length})
        </p>
        {canWrite && (
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-input bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-accent">
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            {uploading ? "Enviando..." : "Anexar arquivo"}
            <input
              type="file"
              className="hidden"
              disabled={uploading}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void upload(file);
                event.target.value = "";
              }}
            />
          </label>
        )}
      </div>
      {loading ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando anexos...
        </p>
      ) : attachments.length === 0 ? (
        <p className="text-xs text-muted-foreground">Nenhum anexo privado vinculado.</p>
      ) : (
        <div className="space-y-1">
          {attachments.map((attachment) => (
            <div
              key={attachment.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/50 px-2 py-1.5 text-xs"
            >
              <span className="min-w-0 truncate text-foreground">{attachment.file_name}</span>
              <span className="flex items-center gap-2 text-muted-foreground">
                <span>{fileSize(attachment.size_bytes)}</span>
                {urls[attachment.storage_path] ? (
                  <a
                    href={urls[attachment.storage_path]}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-primary hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" /> Abrir
                  </a>
                ) : (
                  <span>Indisponível</span>
                )}
              </span>
            </div>
          ))}
        </div>
      )}
      {canWrite && <p className="text-[10px] text-muted-foreground">Armazenamento privado; acesso conforme o vínculo SST.</p>}
    </div>
  );
}
