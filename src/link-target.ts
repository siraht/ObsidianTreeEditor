import type {
  LinkedPropertyTarget,
  LinkResolver,
  ResolvedLinkedTarget
} from "./contracts.ts";
import type { ListRowLinks } from "./rows.ts";

export interface ResolvedRowTarget {
  association: LinkedPropertyTarget;
  target: ResolvedLinkedTarget;
}

export function resolveSingleRowTarget(
  row: ListRowLinks,
  sourcePath: string,
  resolver: LinkResolver
): ResolvedRowTarget | null {
  const resolved = row.links.flatMap((link) => {
    const target = resolver.resolve(link.linkPath, sourcePath);
    return target === null ? [] : [{ link, target }];
  });
  if (resolved.length !== 1) {
    return null;
  }

  const match = resolved[0];
  if (match === undefined) {
    return null;
  }
  return {
    association: {
      sourcePath,
      targetPath: match.target.path,
      linkFrom: match.link.from,
      linkTo: match.link.to,
      lineFrom: row.lineFrom,
      lineTo: row.lineTo
    },
    target: match.target
  };
}
