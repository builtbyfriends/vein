/** Lets `who` sign with this SSH key, and with no other. The other lines stay as they are. */
export async function replaceSigner(file: string, who: string, key: string): Promise<void> {
  const signers = Bun.file(file);
  const text = (await Bun.$`test -e ${file}`.nothrow().quiet()).exitCode === 0 ? await signers.text() : "";
  const others = text.split("\n").filter((line) => line.trim() && line.trim().split(/\s+/)[0] !== who);
  await Bun.write(signers, `${[...others, `${who} ${key.split(/\s+/).slice(0, 2).join(" ")}`].join("\n")}\n`);
}
