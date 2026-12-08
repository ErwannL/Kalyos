import { deflateSync } from "node:zlib";

/** Outils de test : construit une archive CR1 (sans dépendance au reste de l'app, utilisable aussi par les e2e). */

function fstring(s: string): Buffer {
  if (s === "") return Buffer.alloc(4);
  const body = Buffer.from(s + "\0", "latin1");
  const len = Buffer.alloc(4);
  len.writeInt32LE(body.length);
  return Buffer.concat([len, body]);
}

const int32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeInt32LE(n);
  return b;
};

export interface TestFile {
  name: string;
  data: Buffer | string;
}

export function buildCr1(
  files: TestFile[],
  opts: { layout?: "A" | "B"; directoryName?: string; fileName?: string; declaredSize?: number; fileCount?: number } = {},
): Buffer {
  const parts: Buffer[] = [];
  files.forEach((f, i) => {
    const data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data, "utf8");
    parts.push(int32(i), fstring(f.name), int32(data.length), data);
  });
  const body = Buffer.concat(parts);
  const size = opts.declaredSize ?? body.length;
  const dir = fstring(opts.directoryName ?? "UE4CC-Windows-0123456789ABCDEF");
  const file = fstring(opts.fileName ?? "UE4CC-Windows-0123456789ABCDEF.ue4crash");
  const count = int32(opts.fileCount ?? files.length);
  const header =
    opts.layout === "B"
      ? Buffer.concat([dir, file, int32(size), count])
      : Buffer.concat([int32(size), dir, file, count]);
  return Buffer.concat([Buffer.from("CR1", "latin1"), header, deflateSync(body)]);
}

export interface TestContext {
  guid?: string;
  gameName?: string;
  buildVersion?: string;
  crashType?: string;
  errorMessage?: string;
  /** Lignes de PCallStack. */
  callStack?: string[];
}

export const defaultStack = (base: string, offset: string) => [
  `UnrealEditor-Core ${base} + ${offset}`,
  `UnrealEditor-Core ${base} + 5a7e10`,
  `UnrealEditor-Engine ${base} + 11c0de`,
  `KalyosGame-Win64-Shipping ${base} + 4f2a`,
  `KalyosGame-Win64-Shipping ${base} + 77b0`,
  `KalyosGame-Win64-Shipping ${base} + 9a01`,
];

/** CrashContext.runtime-xml réaliste (structure FGenericCrashContext d'UE5). */
export function crashContextXml(c: TestContext = {}): string {
  const stack = (c.callStack ?? defaultStack("0x00007ff6a1b20000", "1a2b3c")).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<FGenericCrashContext>
\t<RuntimeProperties>
\t\t<CrashVersion>3</CrashVersion>
\t\t<ExecutionGuid>7C1E5B7B4D3A0F2E8A8B90B4C1D2E3F4</ExecutionGuid>
\t\t<CrashGUID>${c.guid ?? "UE4CC-Windows-0123456789ABCDEF_0000"}</CrashGUID>
\t\t<ProcessId>4242</ProcessId>
\t\t<IsInternalBuild>false</IsInternalBuild>
\t\t<IsEnsure>false</IsEnsure>
\t\t<IsAssert>false</IsAssert>
\t\t<CrashType>${c.crashType ?? "Crash"}</CrashType>
\t\t<SecondsSinceStart>73</SecondsSinceStart>
\t\t<GameName>UE4-${c.gameName ?? "KalyosGame"}</GameName>
\t\t<ExecutableName>KalyosGame</ExecutableName>
\t\t<BuildConfiguration>Shipping</BuildConfiguration>
\t\t<PlatformName>WindowsNoEditor</PlatformName>
\t\t<PlatformNameIni>Windows</PlatformNameIni>
\t\t<EngineMode>Game</EngineMode>
\t\t<EngineVersion>5.4.2-34101514+++UE5+Release-5.4</EngineVersion>
\t\t<BuildVersion>${c.buildVersion ?? "1.2.0"}</BuildVersion>
\t\t<CommandLine/>
\t\t<LanguageLCID>1036</LanguageLCID>
\t\t<ErrorMessage>${c.errorMessage ?? "Access violation - code c0000005 (first/second chance not available)"}</ErrorMessage>
\t\t<PCallStack>${stack}</PCallStack>
\t</RuntimeProperties>
\t<PlatformProperties>
\t\t<PlatformIsRunningWindows>1</PlatformIsRunningWindows>
\t</PlatformProperties>
</FGenericCrashContext>
`;
}

/** Archive complète : contexte, log et faux minidump. */
export function sampleCrashArchive(c: TestContext = {}): Buffer {
  return buildCr1([
    { name: "CrashContext.runtime-xml", data: crashContextXml(c) },
    { name: "KalyosGame.log", data: "LogInit: Display: Starting\nLogWindows: Error: Fatal error!\n" },
    { name: "UEMinidump.dmp", data: Buffer.from("MDMP\u0093\u0000\u0000\u0000fake", "latin1") },
  ]);
}
