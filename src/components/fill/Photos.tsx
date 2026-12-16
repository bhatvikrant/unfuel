import { Camera, Download, ImagePlus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PHOTO_MAX_COUNT } from "@convex/lib/fuelRead";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useOffline } from "@/lib/convex";
import { errorText } from "@/lib/format";
import { useFocusBack } from "@/lib/focus";
import { cn } from "@/lib/utils";

/**
 * Save photos to the device as `name-1.jpg`, `name-2.jpg`… A stored photo is on another host, where a plain
 * download link opens it instead, so its bytes are fetched first and saved from here.
 */
export async function downloadPhotos(urls: string[], name: string) {
  try {
    for (const [i, url] of urls.entries()) {
      const res = await fetch(url);
      if (!res.ok) throw new Error("That photo could not be downloaded");
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      Object.assign(document.createElement("a"), { href, download: `${name}${urls.length > 1 ? `-${i + 1}` : ""}.${blob.type.split("/")[1]?.replace("jpeg", "jpg") || "jpg"}` }).click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    }
  } catch (e) {
    toast.error(errorText(e));
  }
}

/**
 * Thumbnails that open full size. `onRemove` puts a cross on each (a photo not saved yet). `count`: how many photos there
 * are while their addresses are still on the way; each has its empty box until then, so the strip is as tall (one row or two)
 * as it will be and nothing under it moves. `downloadName`: the full-size view has a Download, saving the photo under that name.
 */
export function PhotoStrip({ urls, count = 0, onRemove, downloadName, className }: { urls: string[]; count?: number; onRemove?: (i: number) => void; downloadName?: string; className?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const back = useFocusBack(!!open);
  if (!urls.length && !count) return null;
  return (
    <>
      <ul className={cn("flex flex-wrap gap-2", className)}>
        {urls.map((url, i) => (
          <li key={url} className={cn("relative", onRemove && "pop-in")}>
            <button type="button" onClick={() => setOpen(url)} className="block size-20 overflow-hidden rounded-lg border bg-muted" aria-label={`Photo ${i + 1}, open full size`}>
              <img src={url} alt="" className="size-full object-cover" />
            </button>
            {/* on touch the cross answers over its own photo, and stops 1px short of the next photo and of the row above */}
            {onRemove ? (
              <button type="button" onClick={() => onRemove(i)} aria-label={`Remove photo ${i + 1}`} className="absolute -top-1.5 -right-1.5 flex size-6 pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5 pointer-coarse:after:-top-[2px] pointer-coarse:after:-right-[2px] items-center justify-center rounded-full border bg-background shadow-card">
                <X className="size-3.5" />
              </button>
            ) : null}
          </li>
        ))}
        {Array.from({ length: Math.max(0, count - urls.length) }, (_, i) => <li key={`waiting${i}`} aria-hidden="true" className="size-20 rounded-lg border bg-muted" />)}
      </ul>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-[min(96vw,48rem)] p-2" onCloseAutoFocus={back}>
          <DialogTitle className="sr-only">Photo</DialogTitle>
          <DialogDescription className="sr-only">The photo at full size.</DialogDescription>
          {open ? <img src={open} alt="The photo at full size" className="max-h-[80dvh] w-full rounded-md object-contain" /> : null}
          {open && downloadName ? <Button type="button" variant="outline" className="justify-self-end" onClick={() => void downloadPhotos([open], `${downloadName}-${urls.indexOf(open) + 1}`)}><Download />Download</Button> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Two ways to add photos: the camera, and the gallery (several at once). Hidden file inputs: no camera permission of our own. */
export function PhotoButtons({ count, onFiles, disabled, quiet }: { count: number; onFiles: (files: File[]) => void; disabled?: boolean; /** beside a form's own Save button, where the camera is not the main thing to do */ quiet?: boolean }) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const full = count >= PHOTO_MAX_COUNT;
  const take = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = ""; // the same photo can be picked again after it is removed
    if (files.length) onFiles(files);
  };
  return (
    <div className="grid grid-cols-2 gap-3">
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={take} data-testid="camera-input" />
      <input ref={gallery} type="file" accept="image/*" multiple className="hidden" onChange={take} data-testid="gallery-input" />
      <Button type="button" size="lg" variant={quiet ? "outline" : "default"} className="h-12 gap-2 pointer-coarse:after:-right-[7px]" disabled={full || disabled} onClick={() => camera.current?.click()}><Camera className="size-5" />{count ? "Take another" : "Take photo"}</Button>
      <Button type="button" size="lg" variant="outline" className="h-12 gap-2 pointer-coarse:after:-left-[6px]" disabled={full || disabled} onClick={() => gallery.current?.click()}><ImagePlus className="size-5" />From gallery</Button>
    </div>
  );
}

/** Addresses for photos still waiting on this device (a fill-up made offline), from the offline store. */
export function useLocalPhotos(keys: string[] | undefined): string[] {
  const { store } = useOffline();
  const [urls, setUrls] = useState<string[]>([]);
  const id = (keys ?? []).join(",");
  useEffect(() => {
    let alive = true;
    const made: string[] = [];
    void Promise.all((keys ?? []).map((k) => store.getBlob(k))).then((blobs) => {
      for (const b of blobs) if (b) made.push(URL.createObjectURL(b));
      if (alive) setUrls(made);
      else made.forEach((u) => URL.revokeObjectURL(u));
    });
    return () => { alive = false; made.forEach((u) => URL.revokeObjectURL(u)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, store]);
  return urls;
}
