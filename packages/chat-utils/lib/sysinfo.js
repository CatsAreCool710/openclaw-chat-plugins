// Host status for a chat bot: CPU load, RAM, NVIDIA GPU memory (when there is one) and local disk use.
// Modes: "linux" reads /proc and df; "windows-host" asks Windows through PowerShell (for a bot
// running in WSL that should report the Windows machine); "auto" picks windows-host under WSL
// when PowerShell is reachable, otherwise linux. Fixed commands only, no user input.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";

export const PS_PATH = "/mnt/c/WINDOWS/System32/WindowsPowerShell/v1.0/powershell.exe";
const PS_SCRIPT = [
  "$os = Get-CimInstance Win32_OperatingSystem",
  "$p = Get-CimInstance Win32_Processor",
  "$cpu = ($p | Measure-Object -Property LoadPercentage -Average).Average",
  "$threads = ($p | Measure-Object -Property NumberOfLogicalProcessors -Sum).Sum",
  "$d = Get-CimInstance Win32_LogicalDisk | Select-Object DeviceID, DriveType, VolumeName, Size, FreeSpace",
  "[pscustomobject]@{ cpu=$cpu; threads=$threads; totalKB=$os.TotalVisibleMemorySize; freeKB=$os.FreePhysicalMemory; " +
    "uptimeSec=[int]((Get-Date) - $os.LastBootUpTime).TotalSeconds; disks=@($d) } | ConvertTo-Json -Compress -Depth 3",
].join("; ");
const CLOUD = /google drive|onedrive|dropbox|icloud|box drive|mega/i;

const gb = (bytes) => bytes / 1024 ** 3;
const size = (bytes) => (gb(bytes) >= 1000 ? `${(gb(bytes) / 1024).toFixed(1)} TB` : `${gb(bytes).toFixed(gb(bytes) < 10 ? 1 : 0)} GB`);
function uptime(sec) {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return d ? `${d} day${d > 1 ? "s" : ""} ${h} hour${h === 1 ? "" : "s"}` : h ? `${h} hour${h === 1 ? "" : "s"} ${m} min` : `${m} min`;
}

const normDrive = (x) => {
  const s = String(x ?? "").trim();
  return /^[a-z]:?$/i.test(s) ? s.toUpperCase().replace(/:?$/, ":") : s;
};

// j: { cpu, threads, totalKB, freeKB, uptimeSec, disks: [{ DeviceID, DriveType, VolumeName, Size, FreeSpace }] }
export function formatStatus(j, { excludeDrives = [] } = {}) {
  const skip = new Set(excludeDrives.map(normDrive));
  const totalB = Number(j.totalKB) * 1024, freeB = Number(j.freeKB) * 1024, usedB = totalB - freeB;
  const parts = [
    `CPU ${Math.round(Number(j.cpu) || 0)}%${j.threads ? ` across ${j.threads} threads` : ""}`,
    `RAM ${size(usedB)} of ${size(totalB)} used (${Math.round((usedB / totalB) * 100)}%)`,
  ];
  const disks = (Array.isArray(j.disks) ? j.disks : [j.disks]).filter(
    (d) => d && d.DriveType === 3 && d.Size > 0 && !skip.has(normDrive(d.DeviceID)) && !CLOUD.test(String(d.VolumeName ?? "")),
  );
  for (const d of disks) {
    const used = d.Size - d.FreeSpace;
    parts.push(`${d.DeviceID} ${size(used)} of ${size(d.Size)} used (${Math.round((used / d.Size) * 100)}%, ${size(d.FreeSpace)} free)`);
  }
  if (j.gpu) {
    const { name, usedMiB, totalMiB, util } = j.gpu;
    const gib = (m) => (m / 1024).toFixed(1);
    parts.splice(2, 0, `GPU${name ? ` (${name})` : ""} ${gib(usedMiB)} of ${gib(totalMiB)} GB memory used (${Math.round((usedMiB / totalMiB) * 100)}%)`
      + (Number.isFinite(util) ? `, ${Math.round(util)}% busy` : ""));
  }
  if (j.uptimeSec) parts.push(`up ${uptime(Number(j.uptimeSec))}`);
  return parts.join("; ");
}

// One NVIDIA GPU from `nvidia-smi --query-gpu=name,memory.used,memory.total,utilization.gpu --format=csv,noheader,nounits`
export function parseNvidiaSmi(text) {
  const line = String(text ?? "").split("\n").map((l) => l.trim()).find(Boolean);
  if (!line) return null;
  const [name, used, total, util] = line.split(",").map((x) => x.trim());
  const usedMiB = Number(used), totalMiB = Number(total);
  if (!Number.isFinite(usedMiB) || !(totalMiB > 0)) return null;
  return { name: name.replace(/^NVIDIA\s+/i, "").replace(/^GeForce\s+/i, ""), usedMiB, totalMiB, util: util === "" || util === "[N/A]" ? NaN : Number(util) };
}

// WSL keeps nvidia-smi outside the usual PATH, and a systemd service may not have it on PATH at all.
const NVIDIA_SMI = ["/usr/lib/wsl/lib/nvidia-smi", "/usr/bin/nvidia-smi", "nvidia-smi"];
export async function gpuSnapshot({ index = 0, paths = NVIDIA_SMI } = {}) {
  for (const bin of paths) {
    if (bin.startsWith("/") && !fs.existsSync(bin)) continue;
    const out = await run(bin, ["-i", String(index), "--query-gpu=name,memory.used,memory.total,utilization.gpu", "--format=csv,noheader,nounits"], { timeout: 10_000 }).catch(() => "");
    const gpu = parseNvidiaSmi(out);
    if (gpu) return gpu;
  }
  return null;
}

const run = (cmd, args, opts = {}) => new Promise((resolve, reject) =>
  execFile(cmd, args, { timeout: 20_000, maxBuffer: 2 * 1024 * 1024, ...opts }, (err, out) => (err && !out ? reject(err) : resolve(String(out)))));

function cpuTimes() {
  const line = fs.readFileSync("/proc/stat", "utf8").split("\n")[0].trim().split(/\s+/).slice(1).map(Number);
  const idle = line[3] + (line[4] || 0);
  return { idle, total: line.reduce((a, b) => a + b, 0) };
}

// Native Linux reading: CPU sampled over 500 ms, /proc/meminfo, df for real filesystems.
export async function linuxSnapshot({ sampleMs = 500 } = {}) {
  const a = cpuTimes();
  await new Promise((r) => setTimeout(r, sampleMs));
  const b = cpuTimes();
  const cpu = 100 * (1 - (b.idle - a.idle) / Math.max(1, b.total - a.total));
  const mem = Object.fromEntries(fs.readFileSync("/proc/meminfo", "utf8").split("\n").filter(Boolean).map((l) => {
    const [k, v] = l.split(":");
    return [k, Number.parseInt(v, 10)];
  }));
  const df = await run("df", ["-B1", "-x", "tmpfs", "-x", "devtmpfs", "-x", "overlay", "-x", "squashfs", "-x", "efivarfs", "--output=target,size,avail"]).catch(() => "");
  const seen = new Set();
  const disks = df.split("\n").slice(1).map((l) => l.trim().split(/\s+/)).filter((c) => c.length === 3 && c[0].startsWith("/"))
    .filter(([t]) => !/^\/(boot|snap|run|sys|proc|dev|init|mnt\/wsl|usr\/lib\/wsl)/.test(t) && !/^\/mnt\/[a-z]$/.test(t))
    .map(([t, s, f]) => ({ DeviceID: t, DriveType: 3, VolumeName: "", Size: Number(s), FreeSpace: Number(f) }))
    .filter((d) => d.Size > 1e9 && !seen.has(d.Size) && seen.add(d.Size));
  return { cpu, threads: os.cpus().length, totalKB: mem.MemTotal, freeKB: mem.MemAvailable ?? mem.MemFree, uptimeSec: os.uptime(), disks };
}

export function detectMode() {
  try {
    if (/microsoft/i.test(fs.readFileSync("/proc/version", "utf8")) && fs.existsSync(PS_PATH)) return "windows-host";
  } catch {
    /* not linux */
  }
  return os.platform() === "linux" ? "linux" : "unsupported";
}

export class SystemStatus {
  constructor({ mode = "auto", psPath = PS_PATH, excludeDrives = [], cacheMs = 15_000, now = () => Date.now(), snapshot, label = "Host",
    gpu = true, gpuIndex = 0, gpuSnap } = {}) {
    this.mode = mode === "auto" ? detectMode() : mode;
    this.gpuSnap = gpu ? (gpuSnap ?? (() => gpuSnapshot({ index: gpuIndex }))) : null;
    this.excludeDrives = excludeDrives;
    this.cacheMs = cacheMs;
    this.now = now;
    this.label = label;
    this.last = null;
    this.snapshot = snapshot ?? (async () => {
      if (this.mode === "windows-host") {
        const raw = await run(psPath, ["-NoProfile", "-NonInteractive", "-Command", PS_SCRIPT], { cwd: "/tmp" });
        return JSON.parse(raw.slice(raw.indexOf("{")));
      }
      if (this.mode === "linux") return linuxSnapshot();
      throw new Error(`host status isn't supported on ${os.platform()} yet`);
    });
  }
  async get() {
    if (this.last && this.now() - this.last.t < this.cacheMs) return this.last.text;
    const [j, gpu] = await Promise.all([this.snapshot(), this.gpuSnap ? this.gpuSnap().catch(() => null) : null]);
    if (gpu) j.gpu = gpu;
    const text = `${this.label} right now: ${formatStatus(j, { excludeDrives: this.excludeDrives })}.`;
    this.last = { t: this.now(), text };
    return text;
  }
}
