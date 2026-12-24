// Folders, paths and arguments, with nothing but Bun.
export const join = (...parts: string[]) => normal(parts.filter(Boolean).join("/"));
const normal = (path: string) => (path.startsWith("/") ? resolve(path) : path);

/** The whole path, seen from the current folder. */
export const resolve = (path: string) => Bun.fileURLToPath(Bun.pathToFileURL(path));
/** Next to this file. */
export const beside = (file: string, path: string) => (path.startsWith("/") ? resolve(path) : resolve(`${resolve(file)}/../${path}`));

export const TEMP = Bun.env.TMPDIR?.replace(/\/+$/, "") || "/tmp";
export const tempFolder = async (name: string) => (await Bun.$`mktemp -d ${`${TEMP}/${name}XXXXXXXX`}`.text()).trim();
export const makeFolder = async (path: string): Promise<void> => void (await Bun.$`mkdir -p ${path}`.quiet());
/** Only for whoever runs this. */
export const makePrivateFolder = async (path: string): Promise<void> => void (await Bun.$`mkdir -p ${path} && chmod 700 ${path}`.quiet());
export const remove = async (path: string): Promise<void> => void (await Bun.$`rm -rf ${path}`.quiet());
export const isFolder = async (path: string) => (await Bun.$`test -d ${path}`.nothrow().quiet()).exitCode === 0;

/** Reads `--name value` and `--flag`. What is left is `rest`. */
export function argsOf<const Flag extends string = never>(given: readonly string[], names: readonly string[], flags: readonly Flag[] = []) {
  const values: Record<string, string | undefined> = {};
  const on = new Set<string>();
  const rest: string[] = [];
  for (let index = 0; index < given.length; index++) {
    const arg = given[index]!;
    if (!arg.startsWith("--")) {
      rest.push(arg);
      continue;
    }
    const [name = "", ...parts] = arg.slice(2).split("=");
    if ((flags as readonly string[]).includes(name) && parts.length === 0) on.add(name);
    else if (names.includes(name)) {
      const value = parts.length > 0 ? parts.join("=") : given[++index];
      if (value === undefined || (parts.length === 0 && value.startsWith("--"))) throw new Error(`--${name} needs a value`);
      values[name] = value;
    } else throw new Error(`There is no --${name}`);
  }
  return { values, on, rest };
}
