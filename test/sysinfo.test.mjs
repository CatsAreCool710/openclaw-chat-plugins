import { formatStatus, SystemStatus } from "../packages/chat-utils/lib/sysinfo.js";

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

let runs = 0, t = 0;
const st = new SystemStatus({ snapshot: async () => { runs++; return sample; }, now: () => t });
const a = await st.get(); t += 5000; await st.get();
ok(a.startsWith("Host right now: CPU 19%") && runs === 1, "cached for 15 seconds");
t += 20000; await st.get();
ok(runs === 2, "refreshes after cache expires");

console.log(fails ? `${fails} FAILED` : "all sysinfo tests passed");
process.exit(fails ? 1 : 0);
