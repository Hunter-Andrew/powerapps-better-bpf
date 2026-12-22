// Packs the solution zips into dist/ with "pac solution pack". Needs the Power Platform CLI (pac).
// ProcessPane: the component. ProcessPaneTest: the test table's config and setup page.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { buildConfig } from "./build-config.mjs";
import { root } from "./load-core.mjs";

const VERSION = `${JSON.parse(await readFile(join(root, "package.json"), "utf8")).version}.0`;
const PUBLISHER = { name: "AndrewHunter", prefix: "ach", optionPrefix: 30257 };
const CONTROL = "ach_ach.ProcessPane";
const TYPE = { html: 1, js: 3 };

const XSI = 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"';
const text = (s) => `<LocalizedName description="${s}" languagecode="1033" />`;
/** Stable across builds, so an import updates a web resource instead of clashing with it. */
const idFor = (name) => {
  const h = createHash("sha256").update(`process-pane:${name}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

async function pack({ name, title, webResources, control }) {
  const folder = join(root, "build/solutions", name);
  await rm(folder, { recursive: true, force: true });
  await mkdir(join(folder, "Other"), { recursive: true });

  const components = webResources.map((w) => `<RootComponent type="61" schemaName="${w.name}" behavior="0" />`);
  if (control) components.push(`<RootComponent type="66" schemaName="${CONTROL}" behavior="0" />`);
  await writeFile(
    join(folder, "Other/Solution.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<ImportExportXml version="9.1.0.643" SolutionPackageVersion="9.1" languagecode="1033" generatedBy="CrmLive" ${XSI}>
  <SolutionManifest>
    <UniqueName>${name}</UniqueName>
    <LocalizedNames>${text(title)}</LocalizedNames>
    <Descriptions />
    <Version>${VERSION}</Version>
    <Managed>0</Managed>
    <Publisher>
      <UniqueName>${PUBLISHER.name}</UniqueName>
      <LocalizedNames>${text(PUBLISHER.name)}</LocalizedNames>
      <Descriptions />
      <EMailAddress xsi:nil="true"></EMailAddress>
      <SupportingWebsiteUrl xsi:nil="true"></SupportingWebsiteUrl>
      <CustomizationPrefix>${PUBLISHER.prefix}</CustomizationPrefix>
      <CustomizationOptionValuePrefix>${PUBLISHER.optionPrefix}</CustomizationOptionValuePrefix>
      <Addresses />
    </Publisher>
    <RootComponents>${components.join("")}</RootComponents>
    <MissingDependencies />
  </SolutionManifest>
</ImportExportXml>`,
  );
  await writeFile(
    join(folder, "Other/Customizations.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<ImportExportXml ${XSI}>
  <Entities /><Roles /><Workflows /><FieldSecurityProfiles /><Templates /><EntityMaps /><EntityRelationships /><OrganizationSettings /><optionsets />
  <WebResources />
  <CustomControls />
  <SolutionPluginAssemblies /><EntityDataProviders />
  <Languages><Language>1033</Language></Languages>
</ImportExportXml>`,
  );

  for (const w of webResources) {
    const file = join(folder, "WebResources", w.name);
    const id = idFor(w.name);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, w.content);
    await writeFile(
      `${file}.data.xml`,
      `<?xml version="1.0" encoding="utf-8"?>
<WebResource ${XSI}>
  <WebResourceId>{${id}}</WebResourceId>
  <Name>${w.name}</Name>
  <DisplayName>${w.title}</DisplayName>
  <WebResourceType>${TYPE[w.name.split(".").pop()]}</WebResourceType>
  <IntroducedVersion>${VERSION}</IntroducedVersion>
  <IsEnabledForMobileClient>0</IsEnabledForMobileClient>
  <IsAvailableForMobileOffline>0</IsAvailableForMobileOffline>
  <IsCustomizable>1</IsCustomizable>
  <CanBeDeleted>1</CanBeDeleted>
  <IsHidden>0</IsHidden>
  <FileName>/WebResources/${w.name.replace(/[^a-z0-9_]/gi, "")}${id}</FileName>
</WebResource>`,
    );
  }
  if (control) {
    const folderFor = join(folder, "Controls", CONTROL);
    await cp(join(root, "out/controls/ProcessPane"), folderFor, { recursive: true });
    await writeFile(
      join(folderFor, "ControlManifest.xml.data.xml"),
      `<?xml version="1.0" encoding="utf-8"?>
<CustomControl ${XSI}>
  <Name>${CONTROL}</Name>
  <FileName>/Controls/${CONTROL}/ControlManifest.xml</FileName>
</CustomControl>`,
    );
  }

  const zip = join(root, "dist", `${name}_${VERSION.replaceAll(".", "_")}.zip`);
  await mkdir(dirname(zip), { recursive: true });
  try {
    execFileSync("pac", ["solution", "pack", "--zipfile", zip, "--folder", folder, "--packagetype", "Unmanaged"], { stdio: "pipe" });
  } catch (e) {
    if (e.code === "ENOENT") throw new Error("pac was not found. Install the Power Platform CLI: dotnet tool install --global Microsoft.PowerApps.CLI.Tool");
    throw new Error(`pac failed for ${name}:\n${e.stdout}${e.stderr}`);
  }
  // The packer does not complain about files it did not register, and an import would skip them silently.
  const check = join(root, "build/check", name);
  await rm(check, { recursive: true, force: true });
  execFileSync("pac", ["solution", "unpack", "--zipfile", zip, "--folder", check, "--packagetype", "Unmanaged"], { stdio: "pipe" });
  for (const w of webResources) {
    const read = (path) => readFile(join(path, "WebResources", w.name), "utf8");
    if ((await read(check)) !== (await read(folder)) || !(await readFile(join(check, "WebResources", `${w.name}.data.xml`), "utf8")).includes(w.title))
      throw new Error(`${w.name} did not survive packing.`);
  }
  if (control) await readFile(join(check, "Controls", CONTROL, "ControlManifest.xml.data.xml"));
  console.log(`Wrote dist/${basename(zip)}`);
}

const built = (file) => readFile(join(root, "build", file), "utf8");
const setupScript = await readFile(join(root, "spike/setup.js"), "utf8");
const setupPage = (await readFile(join(root, "spike/setup.html"), "utf8")).replace("/*SCRIPT*/", () => setupScript);

await pack({
  name: "ProcessPane",
  title: "Process Pane",
  control: true,
  webResources: [
    { name: "ach_/processpane/form.js", title: "Process Pane: form script", content: await built("form.js") },
    { name: "ach_/processpane/pane.html", title: "Process Pane: web page version of the pane", content: await built("pane.html") },
  ],
});
await pack({
  name: "ProcessPaneTest",
  title: "Process Pane test",
  webResources: [
    { name: "ach_/processpane/test.config.js", title: "Process Pane: test config", content: await buildConfig(join(root, "config/test.process.json")) },
    { name: "ach_/processpane/setup.html", title: "Process Pane: test table setup", content: setupPage },
  ],
});
