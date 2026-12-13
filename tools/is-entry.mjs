/**
 * Is this module the script node was started with? Compared on resolved paths:
 * a space (%20 in the URL) or a symlinked folder (macOS /tmp and /var) made the
 * plain `file://${argv[1]}` comparison false, so a tool exited 0 having run
 * nothing. Any failure to resolve means "not the entry", so importing a tool
 * never throws and never runs it.
 */
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const isEntry = (moduleUrl, argv1 = process.argv[1]) => {
  try {
    return Boolean(argv1) && moduleUrl === pathToFileURL(realpathSync(argv1)).href;
  } catch {
    return false;
  }
};
