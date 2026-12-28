import { Injectable, inject } from '@angular/core';
import { uint8ToBase64 } from '../utils/base64.util';
import { electronLocalFilePath } from '../utils/electron-local-file-path.util';
import {
  pplanCurrentPlanFolderName,
  pplanFolderHasFile,
  pplanJoinPath,
  pplanPathInside,
  pplanSubfolderNames,
} from '../utils/pplan-plan-folder.util';
import { PplanStore } from './pplan.store';
import { StorageService } from './storage.service';

@Injectable({ providedIn: 'root' })
export class PplanPlanFolderService {
  private readonly storage = inject(StorageService);
  private readonly pplanStore = inject(PplanStore);

  rootPath(): string {
    return (this.storage.pplanLibrary().plansRootPath || '').trim();
  }

  workingPath(): string {
    const lib = this.storage.pplanLibrary();
    const root = (lib.plansRootPath || '').trim();
    const name = lib.draft.planFolderName.trim();
    if (root && name) return pplanJoinPath(root, name);
    return lib.draft.outputFolderPath.trim();
  }

  suggestedFolderName(): string {
    const ship = this.storage.ship();
    return pplanCurrentPlanFolderName(ship.voyageNumber, ship.portOfCall, ship.nextPortOfCall);
  }

  async listPlanFolders(): Promise<string[]> {
    const root = (this.storage.pplanLibrary().plansRootPath || '').trim();
    const api = window.electronAPI;
    if (!root || !api) return [];
    if (api.listSubdirectories) {
      try {
        const names = await api.listSubdirectories(root);
        if (Array.isArray(names)) return names;
      } catch {
        /* The open desktop window may still be running the previous folder commands. */
      }
    }
    if (!api.listDirectories) return [];
    try {
      const sep = root.includes('/') && !root.includes('\\') ? '/' : '\\';
      const base = /[\\/]$/.test(root) ? root : `${root}${sep}`;
      return pplanSubfolderNames(root, await api.listDirectories(base));
    } catch {
      return [];
    }
  }

  /** Create the voyage folder under the root and remember it as the working folder. */
  async ensureWorkingFolder(folderName?: string): Promise<string> {
    const api = window.electronAPI;
    const root = (this.storage.pplanLibrary().plansRootPath || '').trim();
    if (!root) return this.workingPath();
    const name = (folderName || this.storage.pplanLibrary().draft.planFolderName || this.suggestedFolderName()).trim();
    if (!name) return '';
    const folder = pplanJoinPath(root, name);
    const ready = await this.folderReady(folder);
    if (!ready) return '';
    this.pplanStore.updateDraft({ planFolderName: name, outputFolderPath: folder });
    return folder;
  }

  private async folderReady(folder: string): Promise<boolean> {
    const api = window.electronAPI;
    if (api?.pathExists && (await api.pathExists(folder))) return true;
    if (!api?.ensureDirectory) return false;
    try {
      const made = await api.ensureDirectory(folder);
      return !!made.ok;
    } catch {
      return !!(api.pathExists && (await api.pathExists(folder)));
    }
  }

  async selectPlanFolder(folderName: string): Promise<string> {
    return this.ensureWorkingFolder(folderName);
  }

  /**
   * Keep a copy of a loaded source in the voyage folder when that file name is not there yet.
   * Files already inside the folder are left as they are.
   */
  async archiveFile(file: File): Promise<void> {
    const folder = await this.ensureWorkingFolder();
    const api = window.electronAPI;
    if (!folder || !api?.writeFileBase64 || !api.listFolderFiles) return;
    const sourcePath = electronLocalFilePath(file);
    if (sourcePath && pplanPathInside(folder, sourcePath)) return;
    let names: string[] = [];
    try {
      names = await api.listFolderFiles(folder);
    } catch {
      return;
    }
    if (pplanFolderHasFile(names, file.name)) return;
    const bytes = new Uint8Array(await file.arrayBuffer());
    await api.writeFileBase64(pplanJoinPath(folder, file.name), uint8ToBase64(bytes));
  }
}
