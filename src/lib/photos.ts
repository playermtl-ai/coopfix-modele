import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const PHOTO_BUCKET = "ticket-photos";
export const MAX_START_PHOTOS = 2;
export const MAX_COMMENTS_WITH_PHOTO = 3;

export interface TicketPhoto {
  id: string;
  ticket_id: string;
  comment_id: string | null;
  uploaded_by: string;
  path: string;
  created_at: string;
  url: string | null;
}

const MAX_SIDE = 1600;
const JPEG_QUALITY = 0.8;

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Image illisible"));
    };
    img.src = url;
  });
}

/** Réduit la photo (1600 px max, JPEG) pour un envoi rapide et léger. */
export async function compressPhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Choisissez une image");
  const img = await loadImage(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Image illisible");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
  if (!blob) throw new Error("Image illisible");
  return blob;
}

/**
 * Déclare la photo dans la base (qui vérifie les limites), puis envoie le fichier.
 * Si l'envoi du fichier échoue, la déclaration est retirée.
 */
export async function uploadTicketPhoto(
  file: File,
  { ticketId, commentId }: { ticketId: string; commentId?: string | null }
) {
  const blob = await compressPhoto(file);
  const path = `${ticketId}/${crypto.randomUUID()}.jpg`;
  const { error: rowError } = await supabase
    .from("ticket_photos")
    .insert({ ticket_id: ticketId, comment_id: commentId ?? null, path });
  if (rowError) throw rowError;
  const { error: fileError } = await supabase.storage
    .from(PHOTO_BUCKET)
    .upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (fileError) {
    await supabase.from("ticket_photos").delete().eq("path", path);
    throw fileError;
  }
}

/** Photos d'un billet, avec des liens temporaires (1 h) pour les afficher. */
export function useTicketPhotos(ticketId: string | undefined) {
  return useQuery({
    queryKey: ["ticket-photos", ticketId],
    enabled: !!ticketId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ticket_photos")
        .select("id, ticket_id, comment_id, uploaded_by, path, created_at")
        .eq("ticket_id", ticketId!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      const rows = data ?? [];
      if (rows.length === 0) return [] as TicketPhoto[];
      const { data: signed } = await supabase.storage
        .from(PHOTO_BUCKET)
        .createSignedUrls(rows.map((r) => r.path), 3600);
      const urls = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
      return rows.map((r) => ({ ...r, url: urls.get(r.path) ?? null })) as TicketPhoto[];
    },
  });
}
