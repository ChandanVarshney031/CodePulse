/**
 * Exported Symbol Reachability Graph Analyzer [AST-ANALYZER-05]
 * Identifies exported symbols that are never imported by any module from entrypoints.
 */

export interface ModuleExportsInfo {
  exports: string[];
  imports: Array<{ from: string; symbols: string[] }>;
}

export class DeadExportReachabilityService {
  public findUnusedExports(modules: Record<string, ModuleExportsInfo>): Record<string, string[]> {
    const referenced = new Map<string, Set<string>>();
    for (const info of Object.values(modules)) {
      for (const imp of info.imports) {
        let set = referenced.get(imp.from);
        if (!set) {
          set = new Set<string>();
          referenced.set(imp.from, set);
        }
        for (const sym of imp.symbols) set.add(sym);
      }
    }

    const unused: Record<string, string[]> = {};
    for (const [modName, info] of Object.entries(modules)) {
      const used = referenced.get(modName) ?? new Set<string>();
      const dead = info.exports.filter((sym) => !used.has(sym));
      if (dead.length > 0) unused[modName] = dead;
    }
    return unused;
  }
}
