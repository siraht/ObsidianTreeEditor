import { TFile, type App } from "obsidian";
import type {
  LinkedPropertyCatalog,
  LinkedPropertyReader,
  LinkedPropertyWriter,
  LinkResolver,
  ResolvedLinkedTarget
} from "./contracts.ts";

export class ObsidianLinkResolver implements LinkResolver {
  readonly #app: App;

  constructor(app: App) {
    this.#app = app;
  }

  resolve(linkPath: string, sourcePath: string): ResolvedLinkedTarget | null {
    const file = this.#app.metadataCache.getFirstLinkpathDest(linkPath, sourcePath);
    return file === null ? null : { path: file.path, name: file.basename };
  }
}

export class ObsidianPropertyStore
  implements LinkedPropertyReader, LinkedPropertyWriter, LinkedPropertyCatalog
{
  readonly #app: App;

  constructor(app: App) {
    this.#app = app;
  }

  read(targetPath: string, propertyKey: string): unknown {
    const file = this.#app.vault.getAbstractFileByPath(targetPath);
    if (!(file instanceof TFile)) {
      return undefined;
    }
    return this.#app.metadataCache.getFileCache(file)?.frontmatter?.[propertyKey];
  }

  entries(targetPath: string): Readonly<Record<string, unknown>> {
    const file = this.#app.vault.getAbstractFileByPath(targetPath);
    if (!(file instanceof TFile)) {
      return {};
    }
    const frontmatter = this.#app.metadataCache.getFileCache(file)?.frontmatter as
      | Record<string, unknown>
      | undefined;
    if (frontmatter === undefined) {
      return {};
    }
    const { position: _position, ...properties } = frontmatter;
    return properties;
  }

  async write(targetPath: string, propertyKey: string, value: unknown): Promise<void> {
    const file = this.#app.vault.getAbstractFileByPath(targetPath);
    if (!(file instanceof TFile)) {
      throw new Error(`Linked note no longer exists: ${targetPath}`);
    }
    await this.#app.fileManager.processFrontMatter(file, (frontmatter) => {
      const properties = frontmatter as Record<string, unknown>;
      if (value === undefined) {
        delete properties[propertyKey];
      } else {
        properties[propertyKey] = value;
      }
    });
  }
}

/** @deprecated Use ObsidianPropertyStore. */
export const ObsidianMetadataPropertyReader = ObsidianPropertyStore;
