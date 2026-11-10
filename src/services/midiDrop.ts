import type { MidiLibraryImport } from "./midiLibrary";

export async function readMidiDrop(dataTransfer: DataTransfer): Promise<MidiLibraryImport> {
  const files: File[] = [];
  const folders: FileSystemDirectoryEntry[] = [];
  const items = Array.from(dataTransfer.items).filter((item) => item.kind === "file");
  if (items.length === 0) return { files: Array.from(dataTransfer.files), folders: [] };

  // Drag items are only accessible while the drop event is being dispatched.
  for (const item of items) {
    const entry = item.webkitGetAsEntry?.();
    if (entry?.isDirectory) {
      folders.push(entry as FileSystemDirectoryEntry);
    } else {
      const file = item.getAsFile();
      if (file) files.push(file);
    }
  }

  const importedFolders: MidiLibraryImport["folders"] = [];
  for (const folder of folders) {
    const files: File[] = [];
    await readDirectoryFiles(folder, files);
    importedFolders.push({ name: folder.name, files });
  }
  return { files, folders: importedFolders };
}

async function readDirectoryFiles(directory: FileSystemDirectoryEntry, files: File[]): Promise<void> {
  const reader = directory.createReader();
  while (true) {
    const entries = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (entries.length === 0) return;

    for (const entry of entries) {
      if (entry.isDirectory) {
        await readDirectoryFiles(entry as FileSystemDirectoryEntry, files);
      } else if (entry.isFile) {
        const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
        files.push(file);
      }
    }
  }
}
