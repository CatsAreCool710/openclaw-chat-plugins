import { formatStatus, SystemStatus, parseNvidiaSmi } from "../packages/chat-utils/lib/sysinfo.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const sample = {
  cpu: 19, threads: 20, totalKB: 49949432, freeKB: 18328792, uptimeSec: 98000,
  disks: [
    { DeviceID: "C:", DriveType: 3, VolumeName: "", Size: 3999712407552, FreeSpace: 1455284625408 },
    { DeviceID: "G:", DriveType: 3, VolumeName: "Google Drive", Size: 2199023255552, FreeSpace: 1382520393728 },
    { DeviceID: "E:", DriveType: 2, VolumeName: "USB", Size: 32e9, FreeSpace: 1e9 },
    { DeviceID: "H:", DriveType: 3, VolumeName: "OneDrive", Size: 1e12, FreeSpace: 5e11 },
    { DeviceID: "D:", DriveType: 3, VolumeName: "Data", Size: 1e12, FreeSpace: 4e11 },
  ],
};
console.log("system status");
const s = formatStatus(sample);
console.log("   ", s);
ok(s.startsWith("CPU 19% across 20 threads"), "CPU load and threads");
ok(/RAM 30\.1? ?GB|RAM 30 GB/.test(s) && s.includes("of 48 GB used (63%)"), "RAM used of total with percent");
ok(s.includes("C: 2.3 TB of 3.6 TB used (64%, 1.3 TB free)"), "C: drive in TB");
ok(!s.includes("G:"), "Google Drive (cloud label) left out");
ok(!s.includes("E:"), "removable USB left out");
ok(!s.includes("H:"), "cloud-labelled drive left out");
ok(s.includes("D: 559 GB of 931 GB used"), "other local disks included");
ok(s.endsWith("up 1 day 3 hours"), "uptime");
ok(!formatStatus({ ...sample, disks: sample.disks[0] }).includes("G:"), "single-disk object shape works");

console.log("gpu");
const g = parseNvidiaSmi("NVIDIA GeForce RTX 4050 Laptop GPU, 1362, 6141, 7\n");
ok(g && g.name === "RTX 4050 Laptop GPU" && g.usedMiB === 1362 && g.totalMiB === 6141 && g.util === 7, "parses nvidia-smi csv");
ok(parseNvidiaSmi("") === null && parseNvidiaSmi("garbage") === null, "no GPU or junk output gives null");
ok(Number.isNaN(parseNvidiaSmi("Some GPU, 100, 2048, [N/A]").util), "missing utilisation is tolerated");
const sg = formatStatus({ ...sample, gpu: g });
console.log("   ", sg);
ok(sg.includes("RAM ") && sg.includes("; GPU (RTX 4050 Laptop GPU) 1.3 of 6.0 GB memory used (22%), 7% busy; C:"), "GPU line sits after RAM, before disks");
ok(!formatStatus(sample).includes("GPU"), "no GPU line without a GPU");
const noGpu = await new SystemStatus({ snapshot: async () => ({ ...sample }), gpuSnap: async () => { throw new Error("no nvidia-smi"); } }).get();
ok(!noGpu.includes("GPU") && noGpu.includes("CPU 19%"), "a failing GPU read doesn't break the status");
const off = await new SystemStatus({ snapshot: async () => ({ ...sample }), gpu: false, gpuSnap: async () => g }).get();
ok(!off.includes("GPU"), "gpu: false turns it off");
const on = await new SystemStatus({ snapshot: async () => ({ ...sample }), gpuSnap: async () => g }).get();
ok(on.includes("GPU (RTX 4050"), "GPU reading added to the live status");

let runs = 0, t = 0;
const st = new SystemStatus({ snapshot: async () => { runs++; return sample; }, now: () => t, gpu: false });
const a = await st.get(); t += 5000; await st.get();
ok(a.startsWith("Host right now: CPU 19%") && runs === 1, "cached for 15 seconds");
t += 20000; await st.get();
ok(runs === 2, "refreshes after cache expires");

console.log(fails ? `${fails} FAILED` : "all sysinfo tests passed");
process.exit(fails ? 1 : 0);
