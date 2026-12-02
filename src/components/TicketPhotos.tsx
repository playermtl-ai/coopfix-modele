import { useEffect, useMemo, useRef } from "react";
import { Camera, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { TicketPhoto } from "@/lib/photos";

/** Choix des photos avant l'envoi : aperçu, retrait possible tant que rien n'est envoyé. */
export function PhotoPicker({
  files,
  onChange,
  max,
  disabled,
  label = "Ajouter une photo",
}: {
  files: File[];
  onChange: (files: File[]) => void;
  max: number;
  disabled?: boolean;
  label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);
  const remaining = max - files.length;

  return (
    <div className="space-y-2">
      {files.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {previews.map((url, i) => (
            <div key={url} className="relative h-20 w-20 overflow-hidden rounded-xl border border-border">
              <img src={url} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(files.filter((_, j) => j !== i))}
                className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white"
                aria-label="Retirer cette photo"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
      {remaining > 0 && (
        <>
          <input
            ref={input}
            type="file"
            accept="image/*"
            multiple={remaining > 1}
            className="hidden"
            onChange={(e) => {
              const chosen: File[] = Array.from((e.target as HTMLInputElement).files ?? []);
              const picked = chosen.filter((f) => f.type.startsWith("image/"));
              onChange([...files, ...picked].slice(0, max));
              e.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            onClick={() => input.current?.click()}
            className="rounded-full font-bold"
          >
            <Camera className="h-4 w-4" />
            {label}
            {max > 1 ? ` (${remaining} restante${remaining > 1 ? "s" : ""})` : ""}
          </Button>
        </>
      )}
    </div>
  );
}

/** Vignettes cliquables des photos envoyées. */
export function PhotoThumbs({ photos }: { photos: TicketPhoto[] }) {
  if (photos.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {photos.map((photo) =>
        photo.url ? (
          <a
            key={photo.id}
            href={photo.url}
            target="_blank"
            rel="noreferrer"
            className="block h-24 w-24 overflow-hidden rounded-xl border border-border transition-transform hover:scale-[1.03]"
            title="Ouvrir la photo"
          >
            <img src={photo.url} alt="Photo jointe" className="h-full w-full object-cover" loading="lazy" />
          </a>
        ) : (
          <div
            key={photo.id}
            className="flex h-24 w-24 items-center justify-center rounded-xl border border-dashed border-border text-center text-[11px] font-semibold text-muted-foreground"
          >
            Photo non disponible
          </div>
        )
      )}
    </div>
  );
}
