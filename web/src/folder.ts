// Reads the folder the user picked or dropped, into { path, bytes } pairs.
// Paths are made relative to the chosen folder: "mysite/css/a.css" becomes "css/a.css".
import type { SiteFile } from "../../relayer/src/lib/site/checkSite";

const isHidden = (path: string) => path.split("/").some((part) => part.startsWith("."));

/** Drops the first folder name, when every path starts with the same one. */
const stripTopFolder = (files: SiteFile[]): SiteFile[] => {
  const tops = new Set(files.map((f) => f.path.split("/")[0]));
  const allNested = files.every((f) => f.path.includes("/"));
  if (tops.size !== 1 || !allNested) return files;
  return files.map((f) => ({ ...f, path: f.path.slice(f.path.indexOf("/") + 1) }));
};

const read = async (file: File, path: string): Promise<SiteFile> => ({ path, bytes: new Uint8Array(await file.arrayBuffer()) });

/** From <input type="file" webkitdirectory>. */
export const fromPicker = async (list: FileList): Promise<SiteFile[]> => {
  const files = await Promise.all(
    Array.from(list)
      .filter((f) => !isHidden(f.webkitRelativePath || f.name))
      .map((f) => read(f, f.webkitRelativePath || f.name)),
  );
  return stripTopFolder(files);
};

/** From a drag and drop of a folder (or of loose files). */
export const fromDrop = async (items: DataTransferItemList): Promise<SiteFile[]> => {
  const out: SiteFile[] = [];
  const walk = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    if (entry.name.startsWith(".")) return;
    if (entry.isFile) {
      const file = await new Promise<File>((ok, fail) => (entry as FileSystemFileEntry).file(ok, fail));
      out.push(await read(file, prefix + entry.name));
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((ok, fail) => reader.readEntries(ok, fail));
        if (batch.length === 0) break; // readEntries returns results in batches
        for (const child of batch) await walk(child, `${prefix}${entry.name}/`);
      }
    }
  };
  const entries = Array.from(items)
    .map((i) => i.webkitGetAsEntry())
    .filter((e): e is FileSystemEntry => e !== null);
  for (const e of entries) await walk(e, "");
  return stripTopFolder(out);
};
